// Fuel Up — sign-up: turns body stats + a step goal + a weekly loss or gain goal
// into a daily calorie target and protein target, with honest (goofy) feedback.

const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.round(n).toLocaleString("en-US");
const KCAL_PER_KG = 7700;

let sex = "m", goal = "lose";
document.querySelectorAll("#goal button").forEach((b) =>
  b.addEventListener("click", () => setGoal(b.dataset.v, true))
);
function setGoal(g, fromClick) {
  goal = g;
  document.querySelectorAll("#goal button").forEach((x) => x.classList.toggle("on", x.dataset.v === g));
  const slider = $("loss");
  slider.max = g === "gain" ? "1" : "1.25";
  $("rateCard").hidden = g === "maintain";
  if (fromClick) slider.value = g === "gain" ? "0.25" : "0.5";
  $("rateTitle").textContent = g === "gain" ? "Weekly gain 💪" : "Weekly loss ⚖️";
  $("defLbl").textContent = g === "gain" ? "Surplus" : g === "maintain" ? "Wiggle room" : "Deficit";
  $("weeksUnit").textContent = g === "gain" ? "kg heavier" : g === "maintain" ? "kg, same you" : "kg lighter";
  update();
}
document.querySelectorAll("#sex button").forEach((b) =>
  b.addEventListener("click", () => {
    sex = b.dataset.v;
    document.querySelectorAll("#sex button").forEach((x) => x.classList.toggle("on", x === b));
    update();
  })
);

// Verdict levels: easy (you can do better), good, hard (too much)
function stepsVerdict(s) {
  if (s < 4000) return ["easy", "🥔 Couch potato mode. Your sofa loves you. Your heart doesn't. You can do better than that!"];
  if (s < 7000) return ["easy", "🚶 Warm-up level. Fine for a Sunday. You can do better than that 😏"];
  if (s < 12000) return ["good", "🎯 Sweet spot! Walkable every day, and you'll still have knees at 50."];
  if (s < 16000) return ["good", "🔥 Beast mode. Doable, but that's ~2 hours of walking. Got shoes?"];
  return ["hard", "🐫 That's a part-time job, not a step goal. Your knees just filed a complaint. Too hard!"];
}
function lossVerdict(kg) {
  if (kg === 0) return ["easy", "😴 Zero? That's maintenance, not a mission. You can do better than that!"];
  if (kg < 0.25) return ["easy", "🐌 Snail pace. You'll get there… around 2029. You can do better than that."];
  if (kg <= 0.75) return ["good", "🎯 Sweet spot. Fat goes, muscle stays, and you stay nice to people."];
  if (kg <= 1) return ["good", "🌶️ Spicy! Doable, but you'll stare at other people's chapati."];
  return ["hard", "🦖 Too hard! You'll be hangry, lose muscle, and bite a colleague. Ease up."];
}

function gainVerdict(kg) {
  if (kg === 0) return ["easy", "😴 Zero? That's maintenance, not a bulk. You can do better than that!"];
  if (kg < 0.15) return ["easy", "🐌 Snail gains. Your muscles are bored. You can do better than that."];
  if (kg <= 0.5) return ["good", "🎯 Lean bulk sweet spot. Muscle goes up, the belly stays put."];
  if (kg <= 0.75) return ["good", "🌶️ Spicy bulk! Some of this will land on your belly. Lift hard."];
  return ["hard", "🐷 Too fast! That's mostly fat, not muscle. Your belt is filing a complaint."];
}

function plan() {
  const age = +$("age").value || 29, h = +$("height").value || 164, w = +$("weight").value || 74;
  const maint = goal === "maintain";
  const steps = +$("steps").value, loss = maint ? 0 : +$("loss").value;
  const bmr = 10 * w + 6.25 * h - 5 * age + (sex === "m" ? 5 : -161); // Mifflin-St Jeor
  const calPer1k = Math.round(0.55 * w); // ~40 cal per 1,000 steps at 74 kg
  const maintenance = bmr * 1.2 + (calPer1k * steps) / 1000;
  const minCal = sex === "m" ? 1500 : 1200;
  const wanted = (loss * KCAL_PER_KG) / 7;
  const gain = goal === "gain";
  const raw = maint ? maintenance : gain ? maintenance + wanted : maintenance - wanted;
  const calTarget = Math.max(minCal, Math.round(raw / 5) * 5);
  const deficit = Math.max(0, maintenance - calTarget);
  const surplus = Math.max(0, calTarget - maintenance);
  // Protein: 1.9 g/kg, 2.1 on a hard cut, 1.8 on a bulk (extra food spares protein), 1.6 to maintain.
  const proteinTarget = Math.round((w * (maint ? 1.6 : gain ? 1.8 : loss > 0.75 ? 2.1 : 1.9)) / 5) * 5;
  return { name: $("name").value.trim() || "Champ", sex, age, height: h, weight: w, stepGoal: steps, loss, goal,
    calPer1k, minCal, maintenance, calTarget, deficit, surplus, proteinTarget, floored: !gain && !maint && raw < minCal };
}

function update() {
  const p = plan();
  $("stepsOut").textContent = fmt(p.stepGoal);
  $("lossOut").textContent = (p.goal === "gain" ? "+" : "−") + p.loss.toFixed(2).replace(/0$/, "") + " kg";
  const maint = p.goal === "maintain";
  const sv = stepsVerdict(p.stepGoal), lv = maint ? ["good", ""] : p.goal === "gain" ? gainVerdict(p.loss) : lossVerdict(p.loss);
  $("stepsVerdict").textContent = sv[1]; $("stepsVerdict").className = "verdict " + sv[0];
  $("lossVerdict").textContent = lv[1]; $("lossVerdict").className = "verdict " + lv[0];

  $("calOut").textContent = fmt(p.calTarget);
  $("protOut").textContent = p.proteinTarget + "g";
  const gap = p.goal === "gain" ? p.surplus : p.deficit;
  $("defOut").textContent = maint ? "±150" : (p.goal === "gain" ? "+" : "−") + fmt(gap);
  $("weeksOut").textContent = maint ? "±0" : ((gap * 7 * 12) / 7700).toFixed(1);
  $("mathOut").textContent = maint
    ? `You burn about ${fmt(p.maintenance)} cal a day at ${fmt(p.stepGoal)} steps, so that's your target. Land within 150 cal either side and it's a win. Only going 300+ over turns into step debt.`
    : p.goal === "gain"
    ? `You burn about ${fmt(p.maintenance)} cal a day at ${fmt(p.stepGoal)} steps. Walk more and you need to eat more to keep growing. Protein resets every day.`
    : `You burn about ${fmt(p.maintenance)} cal a day at ${fmt(p.stepGoal)} steps. Walk less and the target shrinks; walk more and you earn snacks. Protein resets every day; calories and steps carry over.`;

  let coach;
  if (p.floored) coach = `🚨 That would put you under ${fmt(p.minCal)} cal. Your body will rage-quit. I've capped it, so walk more or slow the loss.`;
  else if (sv[0] === "hard" || lv[0] === "hard") coach = "Easy, tiger 🐯 Big goals crash by Wednesday. Pick something you'd still do on a rainy Monday.";
  else if (maint) coach = sv[0] === "easy" ? "Holding steady is a fine mission 🧘 But those steps? You can do better than that 😏" : "Steady wins 🧘 Same weight, more energy, zero drama. Let's goooo!";
  else if (sv[0] === "easy" && lv[0] === "easy") coach = "Ha! Nice try 😂 This plan is basically a nap. You can do better than that!";
  else if (sv[0] === "easy" || lv[0] === "easy") coach = "Not bad… but I've seen you. You can do better than that 😏 Nudge a slider!";
  else coach = "Chef's kiss 🤌 Hard enough to work, easy enough to keep. Let's goooo!";
  $("coach").textContent = coach;
}

["name", "age", "height", "weight", "steps", "loss"].forEach((id) => $(id).addEventListener("input", update));

$("go").addEventListener("click", () => {
  const p = plan();
  try { localStorage.setItem("fuelup.plan", JSON.stringify(p)); } catch (e) { /* storage blocked */ }
  location.href = "index.html";
});

// ---- Move my data: a plain-text backup you can copy out and paste in ----
const BACKUP_KEYS = ["fuelup.plan", "fuelup.days", "fuelup.foods", "fuelup.favs", "fuelup.weights"];
function backupText() {
  const data = {};
  BACKUP_KEYS.forEach((k) => { try { const v = localStorage.getItem(k); if (v) data[k] = JSON.parse(v); } catch (e) { /* skip */ } });
  return JSON.stringify({ app: "fuelup", v: 1, at: new Date().toISOString(), data });
}
$("bkCopy").addEventListener("click", async () => {
  const text = backupText(), n = Object.keys(JSON.parse(text).data["fuelup.days"] || {}).length;
  $("bkText").hidden = false; $("bkText").value = text; $("bkRestore").hidden = true;
  try { await navigator.clipboard.writeText(text); $("bkNote").textContent = `Copied! ${n} day${n === 1 ? "" : "s"} of data. Now paste it in the other app 📲`; }
  catch (e) { $("bkText").select(); $("bkNote").textContent = `Your phone blocked auto-copy. The text is selected above, so tap Copy. (${n} day${n === 1 ? "" : "s"})`; }
});
$("bkPaste").addEventListener("click", async () => {
  $("bkText").hidden = false; $("bkRestore").hidden = false; $("bkText").value = "";
  try { $("bkText").value = await navigator.clipboard.readText(); } catch (e) { /* paste by hand */ }
  $("bkNote").textContent = $("bkText").value ? "Got it. Tap Restore to bring it in." : "Long-press the box and Paste, then tap Restore.";
  $("bkText").focus();
});
$("bkRestore").addEventListener("click", () => {
  let b;
  try { b = JSON.parse($("bkText").value.trim()); } catch (e) { b = null; }
  if (!b || b.app !== "fuelup" || !b.data || !b.data["fuelup.plan"]) { $("bkNote").textContent = "🤨 That doesn't look like a Fuel Up backup. Copy it again from the other app."; return; }
  try {
    BACKUP_KEYS.forEach((k) => (k in b.data ? localStorage.setItem(k, JSON.stringify(b.data[k])) : localStorage.removeItem(k)));
  } catch (e) { $("bkNote").textContent = "This phone won't let me save. Is private mode on?"; return; }
  $("bkNote").textContent = `Restored ${Object.keys(b.data["fuelup.days"] || {}).length} days 🎉 Taking you home…`;
  setTimeout(() => { location.href = "index.html"; }, 900);
});

// Prefill from a saved plan
try {
  const saved = JSON.parse(localStorage.getItem("fuelup.plan"));
  if (saved) {
    ["name", "age", "height", "weight"].forEach((k) => saved[k] != null && ($(k).value = saved[k]));
    if (saved.stepGoal) $("steps").value = saved.stepGoal;
    if (saved.loss != null) $("loss").value = saved.loss;
    if (saved.sex) document.querySelector(`#sex [data-v="${saved.sex}"]`).click();
    if (saved.goal) setGoal(saved.goal, false);
  }
} catch (e) { /* ignore */ }

// Screenshot helper: ?steps=…&loss=…
const qs = new URLSearchParams(location.search);
if (qs.has("steps")) $("steps").value = qs.get("steps");
if (qs.has("weight")) $("weight").value = qs.get("weight"); // from a weigh-in: refresh the plan
if (qs.has("goal")) setGoal(qs.get("goal"), false);
if (qs.has("loss")) $("loss").value = qs.get("loss");
update();

// ---- AI estimates: your own key, saved on this device only ----
(function () {
  const A = window.fuelAI;
  if (!A || !$("aiCard")) return;
  let prov = null;
  const saved = A.load();
  function pick(p, keep) {
    prov = p;
    document.querySelectorAll("#aiProv button").forEach((b) => b.classList.toggle("on", b.dataset.p === p));
    $("aiForm").hidden = false;
    const P = A.PROVIDERS[p];
    $("aiKey").placeholder = P.keyHint;
    $("aiKeyLink").href = P.keyUrl;
    if (!keep) { $("aiKey").value = saved && saved.provider === p ? saved.key : ""; $("aiModel").value = saved && saved.provider === p ? saved.model : P.model; }
  }
  document.querySelectorAll("#aiProv button").forEach((b) => b.addEventListener("click", () => pick(b.dataset.p)));
  if (saved) {
    pick(saved.provider);
    $("aiForget").hidden = false;
    $("aiNoteS").textContent = `✅ Connected to ${A.PROVIDERS[saved.provider].label}. Estimates are automatic.`;
  }
  $("aiSave").addEventListener("click", async () => {
    const key = $("aiKey").value.trim(), model = $("aiModel").value.trim() || A.PROVIDERS[prov].model;
    if (!key) { $("aiNoteS").textContent = "Paste your key first 🔑"; return; }
    const s = { provider: prov, key, model };
    $("aiNoteS").textContent = "Testing with a chapati… 🫓";
    $("aiSave").disabled = true;
    try {
      const r = await A.client(s).json('Estimate nutrition for "1 chapati". Reply with only JSON: {"name": string, "cal": number, "protein": number}.');
      A.save(s);
      $("aiForget").hidden = false;
      $("aiNoteS").textContent = `✅ It works! ${A.PROVIDERS[prov].label} says 1 chapati ≈ ${Math.round(+r.cal || 0)} cal. Saved on this phone.`;
    } catch (e) {
      const c = e && e.code;
      $("aiNoteS").textContent = c === "bad_key" ? "🙅 That key didn't work. Copy it again, the whole thing."
        : c === "bad_model" ? "🤔 That model name isn't known. Try the default one."
        : c === "rate_limited" ? "😮‍💨 The key works but the account is out of credit or busy. Check billing, then try again."
        : c === "offline" ? "📵 No internet. Try again when you're online."
        : "🤷 Something went wrong: " + ((e && e.message) || "unknown").slice(0, 120);
    } finally { $("aiSave").disabled = false; }
  });
  $("aiForget").addEventListener("click", () => {
    A.save(null); $("aiKey").value = ""; $("aiForget").hidden = true;
    $("aiNoteS").textContent = "Key forgotten 👋 You can still use \"Ask your AI\" when logging a meal.";
  });
})();
