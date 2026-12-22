// Fuel Up — trophy cabinet: daily wins, streaks, a goals calendar and the last 5 days.
//
// A day "wins" a goal when:
//   calories: lose mode, eaten <= that day's target (steps and step debt included);
//             gain mode, eaten within 100 cal under to 300 cal over the target
//   protein:  in the perfect zone (1.6 g per kg or more)
//   steps:    steps >= step goal + any step debt carried in
// Today only counts once a goal is already hit; calories wait until the day is over.

const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.round(n).toLocaleString("en-US");
const pad = (n) => String(n).padStart(2, "0");
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dateOf = (k) => new Date(k + "T12:00");
const addDays = (k, n) => { const d = dateOf(k); d.setDate(d.getDate() + n); return keyOf(d); };

const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
};

const DEFAULT_PLAN = { name: "Trevor", calTarget: 1935, stepGoal: 4000, proteinTarget: 140, calPer1k: 40, minCal: 1500 };
const PLAN = { ...DEFAULT_PLAN, ...(store.get("fuelup.plan") || {}) };
const KG = PLAN.weight || PLAN.proteinTarget / 1.9;
const GAIN = PLAN.goal === "gain";
const PROTEIN_WIN = Math.min(PLAN.proteinTarget, Math.round(KG * 1.6));

const targetFor = (d) => Math.max(PLAN.minCal, Math.round(PLAN.calTarget + PLAN.calPer1k * (d.steps - d.debt - PLAN.stepGoal) / 1000) + (d.bonusCal || 0));
const MAINT = PLAN.goal === "maintain";
const calWin = (eaten, target) => MAINT ? Math.abs(eaten - target) <= 150 : GAIN ? eaten >= target - 100 && eaten <= target + 300 : eaten <= target;
const eatenOf = (d) => d.meals.reduce((s, m) => s + m.cal, 0);
const proteinOf = (d) => d.meals.reduce((s, m) => s + m.protein, 0);

const TODAY = keyOf(new Date());

// ---- Sample history so an empty cabinet still shows what's possible ----
function sampleDays() {
  let seed = 7;
  const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  const days = {};
  let debt = 0;
  for (let i = 26; i >= 1; i--) {
    const k = addDays(TODAY, -i);
    if (i === 19 || i === 11) { debt = 0; continue; } // a couple of missed days
    const steps = Math.round((PLAN.stepGoal * (0.6 + rnd() * 0.9)) / 100) * 100;
    const day = { meals: [], steps, debt, carriedCal: 0 };
    const total = targetFor(day) * (MAINT ? 0.9 + rnd() * 0.18 : GAIN ? 0.9 + rnd() * 0.22 : 0.84 + rnd() * 0.26);
    const prot = PROTEIN_WIN * (0.72 + rnd() * 0.45);
    day.meals = [
      { name: "Breakfast", cal: Math.round(total * 0.3), protein: Math.round(prot * 0.3), oil: rnd() > 0.6 ? 1 : 0, photo: rnd() > 0.65 ? "x" : undefined },
      { name: "Lunch", cal: Math.round(total * 0.4), protein: Math.round(prot * 0.4), photo: rnd() > 0.75 ? "x" : undefined },
      { name: "Dinner", cal: Math.round(total * 0.3), protein: Math.round(prot * 0.3), oil: rnd() > 0.5 ? 0.1 : 0 },
    ];
    days[k] = day;
    const over = eatenOf(day) - targetFor(day);
    debt = !GAIN && over > (MAINT ? 300 : 0) ? Math.ceil(over / PLAN.calPer1k * 1000 / 250) * 250 : 0;
  }
  // Today: in progress
  days[TODAY] = { meals: [{ name: "Breakfast", cal: 520, protein: 38 }], steps: 4200, debt: days[addDays(TODAY, -1)]?.debt || 0, carriedCal: 0 };
  return days;
}

const params = new URLSearchParams(location.search);
let days = store.get("fuelup.days") || {};
const logged = Object.keys(days).filter((k) => days[k].meals.length || days[k].steps);
const SAMPLE = params.get("demo") === "1" || logged.length < 2;
if (SAMPLE) days = sampleDays();
$("sampleNote").hidden = !SAMPLE;

// ---- Daily results ----
function resultFor(k) {
  const d = days[k];
  if (!d || (!d.meals.length && !d.steps)) return null;
  const done = k < TODAY;
  const eaten = eatenOf(d), target = targetFor(d), protein = proteinOf(d);
  return {
    cal: done ? d.meals.length > 0 && calWin(eaten, target) : null, // today pending
    prot: protein >= PROTEIN_WIN,
    step: d.steps >= PLAN.stepGoal + d.debt,
    over: eaten - target, eaten, target, protein, steps: d.steps, debt: d.debt,
    meals: d.meals,
  };
}
const keys = Object.keys(days).sort();
const results = Object.fromEntries(keys.map((k) => [k, resultFor(k)]).filter(([, r]) => r));
const rkeys = Object.keys(results).sort();

// ---- Streaks ----
function streak(goal) {
  // current: walk back from today (today counts only if already hit)
  let cur = 0;
  let k = TODAY;
  const t = results[TODAY];
  if (!(t && t[goal] === true)) k = addDays(TODAY, -1);
  while (results[k] && results[k][goal] === true) { cur++; k = addDays(k, -1); }
  // best: longest run of consecutive calendar days
  let best = 0, run = 0, prev = null;
  for (const key of rkeys) {
    const hit = results[key][goal] === true;
    run = hit ? (prev && addDays(prev, 1) === key && run ? run + 1 : 1) : 0;
    if (!hit) run = 0;
    best = Math.max(best, run);
    prev = hit ? key : null;
  }
  return { cur, best: Math.max(best, cur) };
}
const STREAKS = { cal: streak("cal"), prot: streak("prot"), step: streak("step") };
[["stCal", "cal"], ["stProt", "prot"], ["stStep", "step"]].forEach(([id, g]) => {
  const s = STREAKS[g];
  const el = $(id);
  el.querySelector(".st-num").textContent = s.cur;
  el.querySelector(".st-best").textContent = `best ${s.best}`;
  el.classList.toggle("hot", s.cur >= 3);
});

// ---- Header ----
const firstKey = rkeys[0] || TODAY;
const dayCount = Math.round((dateOf(TODAY) - dateOf(firstKey)) / 86400000) + 1;
const crowns = rkeys.filter((k) => results[k].cal && results[k].prot && results[k].step).length;
$("winsSub").textContent = `${rkeys.length} days logged · ${crowns} perfect day${crowns === 1 ? "" : "s"} 👑`;

// Tappable bits: each goal leads to where you fix it.
const GOAL_LINKS = { cal: "index.html", prot: "index.html#log", step: "index.html#steps" };
function link(el, href) {
  el.classList.add("tap");
  el.tabIndex = 0;
  el.setAttribute("role", "link");
  el.addEventListener("click", (e) => { if (!e.target.closest("a, button")) location.href = href; });
  el.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target === el) location.href = href; });
}
link($("stCal"), GOAL_LINKS.cal); link($("stProt"), GOAL_LINKS.prot); link($("stStep"), GOAL_LINKS.step);

// ---- Calendar ----
let view = new Date(); view.setDate(1);
function renderCalendar() {
  $("monthName").textContent = view.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const grid = $("calGrid");
  grid.innerHTML = "";
  const first = new Date(view.getFullYear(), view.getMonth(), 1);
  const lead = (first.getDay() + 6) % 7; // Monday first
  const daysIn = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
  for (let i = 0; i < lead; i++) grid.appendChild(document.createElement("span"));
  for (let d = 1; d <= daysIn; d++) {
    const k = keyOf(new Date(view.getFullYear(), view.getMonth(), d));
    const r = results[k];
    const cell = document.createElement("div");
    cell.className = "cal-day" + (k === TODAY ? " today" : "") + (k > TODAY ? " future" : "");
    const crown = r && r.cal && r.prot && r.step;
    if (crown) cell.classList.add("crown");
    cell.innerHTML = `<span class="cal-num">${crown ? "👑" : d}</span><span class="dots"></span>`;
    if (r) {
      const dots = cell.querySelector(".dots");
      [["cal", r.cal], ["prot", r.prot], ["step", r.step]].forEach(([c, hit]) => {
        const i = document.createElement("i");
        i.className = `dot ${c}` + (hit === true ? "" : hit === null ? " pending" : " miss");
        dots.appendChild(i);
      });
      const label = [`${d}`, r.cal === null ? "calories pending" : r.cal ? "calories hit" : "calories over", r.prot ? "protein hit" : "protein short", r.step ? "steps hit" : "steps short"];
      cell.setAttribute("aria-label", label.join(", "));
    }
    // Days you can still fix open on the home screen.
    if (k <= TODAY && Math.round((dateOf(TODAY) - dateOf(k)) / 86400000) <= 31 && !SAMPLE) link(cell, `index.html#day=${k}`);
    grid.appendChild(cell);
  }
  const now = new Date();
  $("nextMonth").disabled = view.getFullYear() === now.getFullYear() && view.getMonth() === now.getMonth();
}
$("prevMonth").addEventListener("click", () => { view.setMonth(view.getMonth() - 1); renderCalendar(); });
$("nextMonth").addEventListener("click", () => { view.setMonth(view.getMonth() + 1); renderCalendar(); });
renderCalendar();

// ---- Hit rates ----
const done = rkeys.filter((k) => k < TODAY);
function rate(goal, list) {
  const n = list.length;
  const hit = list.filter((k) => results[k][goal] === true).length;
  return { hit, n, pct: n ? Math.round((hit / n) * 100) : 0 };
}
const RATES = [
  ["🔥", MAINT ? "Calories in the band" : GAIN ? "Calories on target" : "Calories under target", rate("cal", done)],
  ["💪", "Protein in the perfect zone", rate("prot", done)],
  ["👟", "Step goal smashed", rate("step", done)],
];
$("rates").innerHTML = "";
RATES.forEach(([icon, label, r]) => {
  const row = document.createElement("div");
  row.className = "rate";
  row.innerHTML = `<div class="rate-top"><span>${icon} ${label}</span><b>${r.hit}/${r.n}</b></div>
    <div class="bar"><div class="bar-fill" style="width:0"></div></div>`;
  const fill = row.querySelector(".bar-fill");
  fill.classList.add(r.pct >= 70 ? "zone-perfect" : r.pct >= 40 ? "zone-good" : "zone-low");
  setTimeout(() => { fill.style.width = r.pct + "%"; }, 200);
  $("rates").appendChild(row);
  link(row, GOAL_LINKS[["cal", "prot", "step"][RATES.findIndex((x) => x[1] === label)]]);
});

// ---- Last 5 days: target completion, oldest on the left, today on the right ----
function lastFive() {
  const row = $("daysRow");
  row.innerHTML = "";
  for (let i = 4; i >= 0; i--) {
    const k = addDays(TODAY, -i);
    const r = results[k];
    // Real days open on the home screen, ready to fix.
    const card = document.createElement(SAMPLE ? "div" : "a");
    card.className = "day-card";
    if (!SAMPLE) { card.href = `index.html#day=${k}`; card.setAttribute("aria-label", "Open this day"); }
    const label = i === 0 ? "Today" : i === 1 ? "Yesterday" : dateOf(k).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
    if (!r) {
      card.classList.add("empty");
      card.innerHTML = `<div class="dc-head"><b>${label}</b></div><div class="dc-empty">🤷<span>Nothing logged</span></div>`;
      row.appendChild(card);
      continue;
    }
    const stepGoal = PLAN.stepGoal + (r.debt || 0);
    // Today is still in progress: anything not hit yet shows as pending, not missed.
    const live = (v) => (i === 0 && v !== true ? null : v);
    const hits = [r.cal, r.prot, r.step].filter((x) => x === true).length;
    const crown = hits === 3;
    if (crown) card.classList.add("crown");
    const mark = (v) => (v === true ? "✅" : v === null ? "⏳" : "❌");
    const pct = (a, b) => Math.max(0, Math.min(100, Math.round((a / b) * 100)));
    const lines = [
      ["🔥", "Calories", `${fmt(r.eaten)} / ${fmt(r.target)}`, live(r.cal), pct(r.eaten, r.target), GAIN ? "" : r.eaten > r.target + (MAINT ? 150 : 0) ? "over" : ""],
      ["💪", "Protein", `${fmt(r.protein)} / ${fmt(PROTEIN_WIN)}g`, live(r.prot), pct(r.protein, PROTEIN_WIN), ""],
      ["👟", "Steps", `${fmt(r.steps)} / ${fmt(stepGoal)}`, live(r.step), pct(r.steps, stepGoal), ""],
    ];
    card.innerHTML = `<div class="dc-head"><b>${label}</b><span class="dc-score">${crown ? "👑" : `${hits}/3`}</span></div>` +
      lines.map(([icon, name, val, hit, p, cls]) => `
        <div class="dc-line">
          <div class="dc-top"><span>${icon} ${name}</span><span>${mark(hit)}</span></div>
          <div class="dc-val">${val}</div>
          <div class="dc-bar"><i class="${hit === true ? "hit" : hit === null ? "pending" : "miss"} ${cls}" style="width:${p}%"></i></div>
        </div>`).join("");
    row.appendChild(card);
  }
  // Start scrolled to today (the right end).
  requestAnimationFrame(() => { row.scrollLeft = row.scrollWidth; });
}
lastFive();

// ---- Weight trend ----
function sampleWeights() {
  const step = GAIN ? 0.25 : MAINT ? 0 : -0.45, base = PLAN.weight || 74;
  return [6, 5, 4, 3, 2, 1, 0].map((w, i) => ({ date: addDays(TODAY, -w * 7), kg: Math.round((base - step * w + (i % 2 ? 0.3 : -0.2)) * 10) / 10 }));
}
function weightTrend() {
  const box = $("weightBox");
  const ws = (SAMPLE ? sampleWeights() : store.get("fuelup.weights") || []).slice().sort((a, b) => a.date.localeCompare(b.date)).slice(-12);
  if (!ws.length) { box.innerHTML = `<p class="w-empty">No weigh-ins yet. Hop on the scale once a week and your trend line moves in here 📈</p>`; return; }
  const first = ws[0], last = ws[ws.length - 1];
  const weeks = Math.max(1, (dateOf(last.date) - dateOf(first.date)) / (7 * 86400000));
  const change = last.kg - first.kg, perWeek = ws.length > 1 ? change / weeks : 0;
  const kg1 = (n) => (Math.round(n * 10) / 10).toFixed(1);
  const sign = (n) => (n > 0.04 ? "+" : n < -0.04 ? "−" : "±") + kg1(Math.abs(n));
  const goalRate = GAIN ? PLAN.loss || 0.25 : MAINT ? 0 : -(PLAN.loss || 0.5);
  let verdict = "";
  if (ws.length > 1) {
    if (MAINT) verdict = Math.abs(perWeek) < 0.2 ? "🧘 Steady as a rock. Maintenance nailed." : `👀 Drifting ${perWeek > 0 ? "up" : "down"} ${kg1(Math.abs(perWeek))} kg a week. Tighten the band.`;
    else if (Math.sign(perWeek) !== Math.sign(goalRate) || Math.abs(perWeek) < 0.05) verdict = `🐢 Not moving the right way yet. Goal: ${sign(goalRate)} kg a week.`;
    else if (Math.abs(perWeek) > Math.abs(goalRate) * 1.5) verdict = `🚀 ${sign(perWeek)} kg a week. Faster than plan (${sign(goalRate)}). Easy, tiger!`;
    else verdict = `🎯 ${sign(perWeek)} kg a week. Right around your goal of ${sign(goalRate)}.`;
  } else verdict = "📍 Baseline set. One more weigh-in and the trend line wakes up.";
  // Tiny line chart
  const W = 300, H = 90, P = 8;
  const lo = Math.min(...ws.map((w) => w.kg)) - 0.5, hi = Math.max(...ws.map((w) => w.kg)) + 0.5;
  const x = (i) => (ws.length === 1 ? W / 2 : P + (i * (W - 2 * P)) / (ws.length - 1));
  const y = (kg) => P + ((hi - kg) * (H - 2 * P)) / (hi - lo);
  const pts = ws.map((w, i) => `${x(i).toFixed(1)},${y(w.kg).toFixed(1)}`).join(" ");
  box.innerHTML = `
    <div class="w-stats">
      <div><span class="w-big">${kg1(last.kg)}</span><small>kg now</small></div>
      <div><span class="w-big">${sign(change)}</span><small>kg in ${ws.length > 1 ? Math.round(weeks) + " wk" : "total"}</small></div>
      <div><span class="w-big">${sign(perWeek)}</span><small>kg / week</small></div>
    </div>
    <svg class="w-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Weight trend, ${ws.length} weigh-ins">
      <polyline points="${pts}" />
      ${ws.map((w, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(w.kg).toFixed(1)}" r="${i === ws.length - 1 ? 6 : 4}"><title>${w.date}: ${kg1(w.kg)} kg</title></circle>`).join("")}
    </svg>
    <p class="w-verdict">${verdict}</p>`;
}
weightTrend();
link($("weightBox"), "index.html#weigh");

// ---- Coach ----
const best = Object.entries(STREAKS).sort((a, b) => b[1].cur - a[1].cur)[0];
const NAMES = { cal: "calorie", prot: "protein", step: "step" };
let coach;
if (!rkeys.length) coach = "Empty cabinet! Log today and I'll start polishing trophies 🧽";
else if (best[1].cur >= 7) coach = `${best[1].cur}-day ${NAMES[best[0]]} streak?! I'm framing this one 🖼️`;
else if (best[1].cur >= 3) coach = `${best[1].cur} days of ${NAMES[best[0]]} wins in a row. Don't you dare break it 😤`;
else if (crowns) coach = `${crowns} perfect day${crowns > 1 ? "s" : ""} so far. Let's make today another 👑`;
else coach = "Every legend starts with day one. Go get a crown today 👑";
$("coach").textContent = coach;
