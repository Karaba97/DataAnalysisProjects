// Fuel Up AI helpers: bring your own key for ChatGPT (OpenAI), Gemini (Google) or Claude (Anthropic).
// The key is saved only on this device (localStorage "fuelup.ai") and is never part of a backup.
// Requests go straight from the phone to the provider you picked; there is no Fuel Up server.
(function () {
  const STORE = "fuelup.ai";
  const PROVIDERS = {
    openai: { label: "ChatGPT (OpenAI)", model: "gpt-5-mini", keyHint: "sk-…", keyUrl: "https://platform.openai.com/api-keys" },
    gemini: { label: "Gemini (Google)", model: "gemini-flash-latest", keyHint: "AIza…", keyUrl: "https://aistudio.google.com/apikey" },
    anthropic: { label: "Claude (Anthropic)", model: "claude-opus-5-6", keyHint: "sk-ant-…", keyUrl: "https://platform.claude.com/settings/keys" },
  };

  function load() {
    try { const s = JSON.parse(localStorage.getItem(STORE)); if (s && PROVIDERS[s.provider] && s.key) return s; } catch (e) { /* none */ }
    return null;
  }
  function save(s) {
    try { s ? localStorage.setItem(STORE, JSON.stringify(s)) : localStorage.removeItem(STORE); } catch (e) { /* storage blocked */ }
  }

  // Shrink a photo to about 1024 px on the long side, as base64 JPEG.
  function imageB64(file) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const max = 1024, k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
        resolve(c.toDataURL("image/jpeg", 0.8).split(",")[1]);
      };
      img.onerror = () => reject(Object.assign(new Error("bad image"), { code: "image_rejected" }));
      img.src = URL.createObjectURL(file);
    });
  }

  // Pull the first {...} object out of a reply, even with ``` fences or chatter around it.
  function parseJson(text) {
    if (!text) return null;
    const t = String(text).replace(/```(?:json)?/gi, "");
    const a = t.indexOf("{"), b = t.lastIndexOf("}");
    if (a < 0 || b <= a) return null;
    try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { return null; }
  }

  function fail(status, body) {
    const msg = (body && body.error && (body.error.message || body.error.status)) || "";
    const code = status === 401 || status === 403 || /api key|apikey|x-api-key|invalid.*key|permission/i.test(msg) ? "bad_key"
      : status === 429 ? "rate_limited"
      : status === 404 || /model/i.test(msg) && status === 400 ? "bad_model"
      : "error";
    return Object.assign(new Error(msg || "HTTP " + status), { code });
  }

  async function call(s, prompt, imgB64, signal) {
    let url, headers = { "content-type": "application/json" }, body;
    if (s.provider === "openai") {
      url = "https://api.openai.com/v1/chat/completions";
      headers.authorization = "Bearer " + s.key;
      const content = [{ type: "text", text: prompt }];
      if (imgB64) content.push({ type: "image_url", image_url: { url: "data:image/jpeg;base64," + imgB64 } });
      body = { model: s.model, messages: [{ role: "user", content }], response_format: { type: "json_object" } };
    } else if (s.provider === "gemini") {
      url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(s.model)}:generateContent`;
      headers["x-goog-api-key"] = s.key;
      const parts = [{ text: prompt }];
      if (imgB64) parts.push({ inline_data: { mime_type: "image/jpeg", data: imgB64 } });
      body = { contents: [{ role: "user", parts }], generationConfig: { responseMimeType: "application/json" } };
    } else {
      url = "https://api.anthropic.com/v1/messages";
      headers["x-api-key"] = s.key;
      headers["anthropic-version"] = "2023-06-01";
      headers["anthropic-dangerous-direct-browser-access"] = "true";
      const content = [];
      if (imgB64) content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: imgB64 } });
      content.push({ type: "text", text: prompt });
      body = { model: s.model, max_tokens: 4000, messages: [{ role: "user", content }], output_config: { effort: "low" } };
      // If a safety check declines, let Anthropic retry on a fallback model (current Opus, Sonnet and Fable models).
      if (/^claude-(opus-5|sonnet-5-[56]|fable-5)/.test(s.model)) { headers["anthropic-beta"] = "server-side-fallback-2026-07-01"; body.fallbacks = "default"; }
    }
    let res;
    try { res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal }); }
    catch (e) { if (e && e.name === "AbortError") throw Object.assign(e, { code: "cancelled" }); throw Object.assign(new Error("offline"), { code: "offline" }); }
    const data = await res.json().catch(() => null);
    if (!res.ok) throw fail(res.status, data);
    let text = "";
    if (s.provider === "openai") text = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    else if (s.provider === "gemini") text = ((data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || []).map((p) => p.text || "").join("");
    else {
      if (data && data.stop_reason === "refusal") throw Object.assign(new Error("refused"), { code: "error" });
      text = ((data && data.content) || []).filter((b) => b.type === "text").map((b) => b.text).join("");
    }
    const r = parseJson(text);
    if (!r) throw Object.assign(new Error("no json"), { code: "error" });
    return r;
  }

  // Same shape as the Claude artifact helper: json(prompt, {signal, images:[File]}).
  function client(s) {
    return {
      provider: s.provider,
      label: PROVIDERS[s.provider].label,
      async json(prompt, opts) {
        opts = opts || {};
        const img = opts.images && opts.images[0] ? await imageB64(opts.images[0]) : null;
        return call(s, prompt, img, opts.signal);
      },
    };
  }

  window.fuelAI = { PROVIDERS, load, save, client, parseJson };
})();
