// Fuel Up — today screen.
//
// Calories come first. Steps earn (or cost) calories at ~40 cal per 1,000 steps
// above or below your step goal. Go over your calories and the app tells you
// how many steps burn it off. Whatever you don't walk off by midnight rolls into
// tomorrow as a step debt: those steps are paid back first and earn no calories.
// Protein resets every day.

const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.round(n).toLocaleString("en-US");
const params = new URLSearchParams(location.search);
const DEMO = params.get("demo");

// ---- Storage (falls back to memory if the browser blocks it) ----
const mem = {};
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return mem[k] ?? null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { mem[k] = v; } },
  works() { try { localStorage.setItem("fuelup.t", "1"); localStorage.removeItem("fuelup.t"); return true; } catch (e) { return false; } },
};

// ---- Plan (from sign-up) ----
const DEFAULT_PLAN = { name: "Trevor", calTarget: 1935, stepGoal: 4000, proteinTarget: 140, calPer1k: 40, minCal: 1500 };
const savedPlan = store.get("fuelup.plan");
if (!savedPlan && !DEMO && store.works()) location.replace("setup.html");
const PLAN = { ...DEFAULT_PLAN, ...(savedPlan || {}) };
const NICK = PLAN.name.length > 5 ? PLAN.name.slice(0, 4) : PLAN.name;
const MEALS_PER_DAY = 3, MEAL_CAP = 800;
const GAIN = PLAN.goal === "gain"; // weight-gain mode: eat up to target, no step debt
const GAIN_OK_OVER = 300;           // in gain mode, this much over target is still fine
const MAINT = PLAN.goal === "maintain"; // maintenance mode: land in a band around maintenance
const BAND = 150;                   // ±150 cal of target counts as on target
const MAINT_DEBT_OVER = 300;        // only overshooting by more than this becomes step debt

// ---- Rules ----
const round250 = (n) => Math.ceil(n / 250) * 250;
const stepsFor = (cal) => round250((cal / PLAN.calPer1k) * 1000);
function targetFor(day) {
  const earningSteps = day.steps - day.debt; // debt steps are paid back first
  const base = Math.round(PLAN.calTarget + PLAN.calPer1k * (earningSteps - PLAN.stepGoal) / 1000) + (day.bonusCal || 0);
  return Math.max(PLAN.minCal, base);
}
// What the body burns at a given step count: Mifflin-St Jeor x 1.2, plus steps.
function maintenanceFor(steps) {
  const w = PLAN.weight || 74, h = PLAN.height || 164, age = PLAN.age || 29, sex = PLAN.sex || "m";
  const bmr = 10 * w + 6.25 * h - 5 * age + (sex === "m" ? 5 : -161);
  return bmr * 1.2 + (PLAN.calPer1k * steps) / 1000;
}
const eatenOf = (day) => day.meals.reduce((s, m) => s + m.cal, 0);
const proteinOf = (day) => day.meals.reduce((s, m) => s + m.protein, 0);

// ---- Days ----
const pad = (n) => String(n).padStart(2, "0");
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysBetween = (a, b) => Math.round((new Date(b + "T12:00") - new Date(a + "T12:00")) / 86400000);

function loadDays() { return store.get("fuelup.days") || {}; }
function saveDays(days) { if (!DEMO) store.set("fuelup.days", days); }

const shiftKey = (key, n) => { const d = new Date(key + "T12:00"); d.setDate(d.getDate() + n); return keyOf(d); };
const MAX_BACK = 31; // how many days you can rewind to fix things

// What a day inherits from the last logged day before it: overage becomes step debt
// (lose mode), or a shortfall becomes extra calories (gain mode, capped).
function carryFor(key) {
  const prev = Object.keys(days).filter((k) => k < key).sort().pop();
  let debt = 0, carriedCal = 0, bonusCal = 0;
  if (prev) {
    const p = days[prev];
    const over = eatenOf(p) - targetFor(p);
    if (GAIN) {
      if (over < 0 && p.meals.length) bonusCal = Math.min(500, Math.round(-over));
    } else if (MAINT) {
      if (over > MAINT_DEBT_OVER) { carriedCal = over; debt = stepsFor(over); }
    } else if (over > 0) { carriedCal = over; debt = stepsFor(over); }
  }
  return { debt, carriedCal, bonusCal };
}
// Opens today's page in the diary, carrying in whatever yesterday left behind.
function openToday(key) {
  if (!days[key]) { days[key] = { meals: [], steps: 0, ...carryFor(key) }; saveDays(days); }
  return days[key];
}
// After fixing a past day, every later day's carry-over is worked out again, in order.
function recarry(fromKey) {
  Object.keys(days).sort().filter((k) => k > fromKey).forEach((k) => Object.assign(days[k], carryFor(k)));
}

// ---- Sample days for previews (?demo=today|debt|over) ----
const SAMPLE_MEALS = [
  { emoji: "🫓", name: "Chapati, eggs & beans", type: "meal", time: "10:40", cal: 950, protein: 62 },
  { emoji: "🥜", name: "Groundnuts & mala", type: "snack", time: "13:15", cal: 335, protein: 20 },
];
const DEMOS = {
  today: { debt: 0, carriedCal: 0, steps: 3000, meals: [...SAMPLE_MEALS] },
  debt: { debt: 2000, carriedCal: 80, steps: 1500, meals: [...SAMPLE_MEALS] },
  over: { debt: 0, carriedCal: 0, steps: 5000, meals: [...SAMPLE_MEALS, { emoji: "🍛", name: "Pilau & beef fry", type: "meal", time: "19:30", cal: 900, protein: 45 }] },
};

// `today` is the day on screen. Usually that's today, unless you rewound to fix a past day.
let days, todayKey, viewKey = null, today;
const dayFor = (key) => days[key] || { meals: [], steps: 0, ...carryFor(key) };
const inRange = (key) => key && key <= todayKey && daysBetween(key, todayKey) <= MAX_BACK;
function load() {
  todayKey = keyOf(new Date());
  if (!inRange(viewKey)) viewKey = todayKey;
  if (DEMO) { days = { [todayKey]: DEMOS[DEMO] || DEMOS.today }; today = dayFor(viewKey); return; }
  days = loadDays();
  openToday(todayKey);
  today = dayFor(viewKey);
}
// Save a change to the day on screen and update everything after it.
function commit() {
  if (!days[viewKey]) days[viewKey] = today;
  recarry(viewKey);
  saveDays(days); render();
}
function goDay(key) {
  if (!inRange(key)) return;
  viewKey = key; today = dayFor(key);
  render(); window.scrollTo({ top: 0, behavior: "smooth" });
}

// ---- Render ----
function period(h) { return h < 5 ? "night" : h < 12 ? "morning" : h < 17 ? "afternoon" : h < 21 ? "evening" : "night"; }
const GREET = {
  morning: [`Rise & dine, ${PLAN.name}!`, "🌞"],
  afternoon: [`Yo ${NICK}!`, "😎"],
  evening: [`Evening, ${NICK}!`, "🌛"],
  night: [`Night owl ${NICK}!`, "🦉"],
};

function render() {
  const now = new Date();
  const isToday = viewKey === todayKey;
  // A past day is over, so judge it as if it's the end of the day.
  const hour = !isToday ? 23 : params.has("hour") ? Number(params.get("hour")) : now.getHours();
  const p = period(hour);
  const viewDate = new Date(viewKey + "T12:00");

  const target = targetFor(today);
  const eaten = eatenOf(today);
  const protein = proteinOf(today);
  const remaining = target - eaten;
  // In gain mode a little over target is the goal; only a big overshoot counts as "over".
  const over = GAIN ? -remaining > GAIN_OK_OVER : MAINT ? -remaining > BAND : remaining < 0;
  // gain: within 100 cal counts as hit; maintain: within ±150
  const hit = GAIN ? remaining <= 100 : MAINT ? Math.abs(remaining) <= BAND : remaining <= 0;
  const burnSteps = over ? stepsFor(-remaining) : 0;
  const mainMeals = today.meals.filter((m) => m.type === "meal").length;
  const snacks = today.meals.filter((m) => m.type === "snack").length;
  let mealsLeft = Math.max(0, MEALS_PER_DAY - mainMeals);
  if (remaining < MEAL_CAP || snacks > 0) mealsLeft = Math.min(mealsLeft, 1);
  const nextMealBudget = over ? 0 : mealsLeft ? Math.min(MEAL_CAP, Math.floor(remaining / mealsLeft)) : remaining;
  const feastSteps = !over && remaining < MEAL_CAP ? stepsFor(MEAL_CAP - remaining) : 0;
  const proteinLeft = Math.max(0, PLAN.proteinTarget - protein);
  const stepGoal = PLAN.stepGoal + today.debt; // never ask for more than the goal (+ any debt)

  // Hero
  const hero = $("hero");
  hero.className = "hero " + (isToday ? p : "past");
  $("greeting").textContent = isToday ? GREET[p][0] : daysBetween(viewKey, todayKey) === 1 ? "Yesterday, rewound ⏪" : "Rewind mode ⏪";
  $("sky").textContent = isToday ? GREET[p][1] : "🕰️";
  $("date").textContent = isToday ? "Today" : viewDate.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  $("dayPrev").disabled = !inRange(shiftKey(viewKey, -1));
  $("dayNext").disabled = isToday;
  const first = Object.keys(days).sort()[0] || todayKey;
  $("dayChip").textContent = isToday ? `Day ${daysBetween(first, todayKey) + 1} 🔥` : "⏩ Today";
  $("dayChip").classList.toggle("go-today", !isToday);
  const bites = [mainMeals && `${mainMeals} meal${mainMeals > 1 ? "s" : ""}`, snacks && `${snacks} snack${snacks > 1 ? "s" : ""}`].filter(Boolean).join(" + ");
  $("subGreeting").textContent = !isToday
    ? (!today.meals.length ? "Nothing logged here. Forgot something? Add it now." : `${bites} logged. Fix anything and later days update themselves 🪄`)
    : !today.meals.length
    ? (GAIN ? (p === "morning" ? "Empty tank. Time to feed the gains!" : "Nothing logged yet. Gains need food!") : p === "morning" ? "Fresh day, full tank. Let's roll!" : "Nothing logged yet. Hungry?")
    : GAIN ? (over ? `${bites} down. Whoa, big surplus 🐷` : hit ? `${bites} down. Target hit, gains incoming 💪` : `${bites} down. Keep the food coming 🍗`)
    : over ? `${bites} down. Oops, overfilled 🫣`
    : MAINT && hit ? `${bites} down. Right on the money 🎯`
    : `${bites} down. Gauge looks tasty.`;

  // Carry-over banner
  const dayBefore = isToday ? "Yesterday" : "The day before";
  if (GAIN && today.bonusCal) {
    $("debt").hidden = false;
    $("debtTitle").textContent = `Catch-up: +${fmt(today.bonusCal)} cal${isToday ? " today" : ""}`;
    $("debtText").textContent = `${dayBefore} came up ${fmt(today.bonusCal)} cal short, so the target went up. Eat up! 🍽️`;
  } else if (today.debt) {
    const left = Math.max(0, today.debt - today.steps);
    const cal = today.carriedCal || Math.round((today.debt / 1000) * PLAN.calPer1k);
    $("debt").hidden = false;
    $("debtTitle").textContent = left ? `Step debt: ${fmt(left)} to go` : "Debt paid off! 🎉";
    $("debtText").textContent = left
      ? `${dayBefore} ran ${fmt(cal)} cal over, so ${isToday ? "today" : "this day"} starts at −${fmt(cal)} cal and +${fmt(today.debt)} steps.`
      : `You walked off ${dayBefore.toLowerCase()}'s ${fmt(cal)} cal. Steps earn cal again.`;
  } else $("debt").hidden = true;

  // Gauge
  const arc = $("calArc");
  const len = arc.getTotalLength();
  const frac = Math.min(1, eaten / target);
  arc.style.strokeDasharray = len;
  if (!arc.style.strokeDashoffset) arc.style.strokeDashoffset = len;
  arc.classList.toggle("over", over);
  $("calLeftBig").textContent = fmt(Math.abs(remaining));
  $("calLeftBig").classList.toggle("over", over);
  $("calEaten").textContent = fmt(eaten);
  $("calTarget").textContent = fmt(target);
  $("calPill").classList.toggle("over", over);
  if (GAIN) {
    $("hubFace").textContent = over ? "🐷" : hit ? "💪" : frac > 0.6 ? "😋" : "🥺";
    $("calLeftLabel").textContent = remaining < 0 ? "cal over target" : "cal to go";
    $("calPill").textContent = over ? "Easy, tiger!" : hit ? "Target hit! 💪" : frac > 0.85 ? "Almost there" : !eaten ? "Empty tank" : "Keep eating";
  } else if (MAINT) {
    $("hubFace").textContent = over ? "🫣" : hit ? "🎯" : "😋";
    $("calLeftLabel").textContent = remaining < 0 ? (over ? "cal over" : "cal over, still in the zone") : hit ? "cal left, in the zone" : "cal left";
    $("calPill").textContent = over ? "Overfilled!" : hit ? "Bullseye 🎯" : frac > 0.8 ? "Nearly there" : !eaten ? "Full tank" : "Cruisin'";
  } else {
    $("hubFace").textContent = over ? "🫣" : frac > 0.85 ? "😬" : "😋";
    $("calLeftLabel").textContent = over ? "cal over" : "cal left";
    $("calPill").textContent = over ? "Overfilled!" : frac > 0.85 ? "Nearly full" : !eaten ? "Full tank" : "Cruisin'";
  }

  // Action card
  const action = $("actionCard");
  action.classList.toggle("over", over);
  let showAction = over;
  if (GAIN) {
    action.classList.remove("mild", "maint", "surplus");
    showAction = false;
    if (over) {
      showAction = true;
      action.classList.add("maint");
      $("actionEmoji").textContent = "🐷";
      $("actionTitle").textContent = `Easy, tiger: ${fmt(-remaining)} cal over target`;
      $("actionText").textContent = "A little over is fine on a bulk. A lot over mostly turns into belly, not biceps. Ease off for the rest of today.";
    } else if (!hit && hour >= 17 && remaining > 300) {
      showAction = true;
      action.classList.add("mild");
      $("actionEmoji").textContent = "🍗";
      $("actionTitle").textContent = `Eat up! ${fmt(remaining)} cal to go`;
      const maint = maintenanceFor(today.steps);
      const below = Math.round(maint - eaten);
      $("actionText").textContent = below > 0
        ? `Right now you're ${fmt(below)} cal under maintenance, so no gains today unless you eat. Chapati, eggs and a glass of milk would do it 🥛`
        : `You're past maintenance, but not at your surplus yet. One more solid snack and you're there.`;
    }
  } else if (MAINT) {
    action.classList.remove("mild", "maint", "surplus");
    if (over) {
      action.classList.add(-remaining > MAINT_DEBT_OVER ? "surplus" : "maint");
      const toGoal = Math.max(0, stepGoal - today.steps);
      const earn = Math.round((toGoal / 1000) * PLAN.calPer1k);
      $("actionEmoji").textContent = "🚶";
      $("actionTitle").textContent = `${fmt(-remaining)} cal over maintenance`;
      $("actionText").textContent = (toGoal
        ? `Walk your last ${fmt(toGoal)} steps to earn back ${fmt(earn)} cal.`
        : `Walk about ${fmt(burnSteps)} extra steps to burn it off.`) +
        (-remaining > MAINT_DEBT_OVER ? " If it's still 300+ over at midnight, it becomes tomorrow's step debt 🐌" : " Small overs are forgiven at midnight 😇");
    }
  } else if (over) {
    // Where are we vs maintenance (what the body actually burns today)?
    const maint = maintenanceFor(today.steps);
    const gap = Math.round(maint - eaten); // + = still in a deficit, − = surplus
    const kgWeek = (cal) => Math.max(0, (cal * 7) / 7700).toFixed(2).replace(/0$/, "");
    const plannedDef = maintenanceFor(PLAN.stepGoal) - PLAN.calTarget;
    const toGoal = Math.max(0, stepGoal - today.steps);
    const earn = Math.round((toGoal / 1000) * PLAN.calPer1k);
    const afterGap = gap + earn;
    const vsMaint = (g) => g > 25 ? `puts you ${fmt(g)} cal below maintenance 🙌` : g < -25 ? `still leaves you ${fmt(-g)} cal above maintenance 😬` : "puts you right at maintenance 😐";
    const walk = toGoal
      ? ` Walk your last ${fmt(toGoal)} steps to earn back ${fmt(earn)} cal, which ${vsMaint(afterGap)}.`
      : "";
    action.classList.remove("mild", "maint", "surplus");
    action.classList.add(gap > 25 ? "mild" : gap >= -25 ? "maint" : "surplus");
    if (gap > 25) {
      $("actionEmoji").textContent = "😅";
      $("actionTitle").textContent = `Not too bad. Still a deficit!`;
      $("actionText").textContent = `Missed target by ${fmt(-remaining)} cal, so today's pace is ${kgWeek(gap)} kg/week instead of ${kgWeek(plannedDef)}.${walk || " Do better tomorrow 💪"}`;
    } else if (gap >= -25) {
      $("actionEmoji").textContent = "😐";
      $("actionTitle").textContent = "Maintenance mode: no loss today";
      $("actionText").textContent = `You ate what you burn.${walk || " Tomorrow we cut, deal? 🤝"}`;
    } else {
      $("actionEmoji").textContent = "🚨";
      $("actionTitle").textContent = `Surplus alert: ${fmt(-gap)} cal over maintenance`;
      $("actionText").textContent = `${walk ? walk.trim() : "Step goal done ✅"} Whatever's still over target at midnight becomes tomorrow's step debt 🐌`;
    }
  }
  // Only show the action card when there's something to fix.
  action.hidden = !showAction;

  // Protein & steps
  // Protein zones, by grams per kg of body weight:
  // under 1.2 g/kg too low, 1.2 to 1.6 good enough, 1.6+ perfect (benefits level off there).
  const kg = PLAN.weight || PLAN.proteinTarget / 1.9;
  const lowLine = Math.min(PLAN.proteinTarget, Math.round(kg * 1.2));
  const goodLine = Math.min(PLAN.proteinTarget, Math.round(kg * 1.6));
  const zone = protein >= goodLine ? "perfect" : protein >= lowLine ? "good" : "low";
  const ZONES = {
    low: `📞 Your muscles called. They want ${lowLine - protein}g more protein, no excuses.`,
    good: `👍 Good enough: muscle is protected, but it won't grow much. ${goodLine - protein}g more for perfect.`,
    perfect: protein >= PLAN.proteinTarget
      ? `💪 Perfect! Muscle protected and ready to grow. ${GAIN || MAINT ? "Gains locked in 🔒" : "Fat loss, not muscle loss 🔒"}`
      : `💪 Perfect zone! Muscle is protected and can grow. ${PLAN.proteinTarget - protein}g more to max out.`,
  };

  const pct = (g) => Math.min(100, (g / PLAN.proteinTarget) * 100);
  $("protTrack").style.setProperty("--low", pct(lowLine) + "%");
  $("protTrack").style.setProperty("--good", pct(goodLine) + "%");
  $("tickLow").style.left = pct(lowLine) + "%";
  $("tickGood").style.left = pct(goodLine) + "%";
  $("protZone").textContent = ZONES[zone];
  $("protZone").className = "zone-tag " + zone;
  $("protBar").className = "bar-fill zone-" + zone;
  const protMet = protein >= PLAN.proteinTarget;
  $("protEaten").textContent = protein;
  $("protTarget").textContent = PLAN.proteinTarget;
  $("protFoot").textContent = isToday ? "Resets at midnight" : "Protein never carries over";
  $("steps").textContent = fmt(today.steps);
  $("stepFoot").textContent = today.steps >= stepGoal ? "Goal smashed 🎉" : `Goal ${fmt(stepGoal)}`;

  // Coach
  let coach;
  if (!isToday) coach = over && !GAIN
    ? "This day ran over, so the extra rolled into the next day as step debt. Edit it if it's wrong ✏️"
    : "Tap a meal to fix it, or the pink + to add a forgotten one. Then ⏩ back to today.";
  else if (GAIN && over) coach = "Bulk, not blob 😅 Ease up a little for the rest of today.";
  else if (GAIN && hit) coach = "Target smashed! Your muscles are eating good tonight 💪";
  else if (MAINT && hit) coach = "Holding the line 🎯 This is what steady looks like.";
  else if (GAIN && hour >= 19 && remaining > 300) coach = "Don't go to bed hungry, champ. Gains are made in the kitchen 🍳";
  else if (over) coach = "Ate like a king? Walk like a warrior 🗡️";
  else if (today.debt - today.steps > 10000) coach = "That debt's a mountain 🏔️ Chip away with walks and keep plates light today.";
  else if (today.debt > today.steps) coach = "Slow and steady pays the debt. Lace up! 🐌";
  else if (!today.meals.length) coach = p === "morning" ? "Eggs, beans or omena. Start strong!" : "Don't skip! Log your first bite with the pink button.";
  else if (zone === "low" && today.meals.length) coach = "🚨 Your muscles called. They want extra protein, no excuses. Eggs, kuku or omena!";
  else if (proteinLeft > 40) coach = "Protein's lagging. Kuku or samaki next? 🐔🐟";
  else if (!today.steps) coach = "Food's logged. Now tell me your steps, tap the shoe 👟";
  else coach = "You're crushing it. Keep munching smart!";
  $("coach").textContent = coach;

  // Meals
  const list = $("meals");
  list.innerHTML = "";
  $("mealCount").textContent = `${today.meals.length} logged`;
  if (!today.meals.length) {
    list.innerHTML = `<li class="empty tap" role="button" tabindex="0"><div><b>🍽️</b>Empty plate. Tap here to log a bite.</div></li>`;
    tap(list.firstElementChild, () => openMealSheet());
  }
  today.meals.forEach((m) => {
    const li = document.createElement("li");
    li.className = "meal-row";
    li.tabIndex = 0;
    li.setAttribute("aria-label", `Edit ${m.name}`);
    li.innerHTML = `<div class="meal-emoji"></div>
      <div class="meal-info"><div class="meal-name"></div><div class="meal-meta"></div></div>
      <div class="meal-cal">${fmt(m.cal)}</div>
      <button class="meal-del" type="button" aria-label="Delete">🗑️</button>`;
    if (m.photo) li.querySelector(".meal-emoji").style.backgroundImage = `url(${m.photo})`;
    else li.querySelector(".meal-emoji").textContent = m.emoji;
    li.querySelector(".meal-name").textContent = m.name;
    li.querySelector(".meal-meta").textContent = `${m.time} · ${m.protein}g protein${m.oil ? (m.oil < 0.5 ? " · 💨 oil spray" : ` · 🫗 ${m.oil} tbsp oil`) : ""}${m.type === "snack" ? " · snack" : ""}`;
    li.querySelector(".meal-del").addEventListener("click", (e) => {
      e.stopPropagation();
      removeMeal(m);
      toast(`Poof! ${short(m.name)} gone 🪄`, () => { addMeal(m); toast("Back on the plate 🍽️"); });
    });
    li.addEventListener("click", () => openMealSheet(m));
    li.addEventListener("keydown", (e) => e.key === "Enter" && e.target === li && openMealSheet(m));
    list.appendChild(li);
  });
  if (DEMO) $("footNote").textContent = "Preview with sample data · nothing is saved";

  renderWeigh(isToday);
  renderBoard(isToday);

  // Compact tiles (one-screen layout)
  $("tCalNum").textContent = fmt(Math.abs(remaining));
  $("tCalLbl").textContent = remaining < 0 ? `over · ${fmt(eaten)}/${fmt(target)}` : `left · ${fmt(eaten)}/${fmt(target)}`;
  $("tCal").classList.toggle("bad", over);
  $("tCal").classList.toggle("good", hit && !over);
  $("tProtNum").textContent = `${protein}g`;
  $("tProtLbl").textContent = `of ${PLAN.proteinTarget}g · ${zone === "perfect" ? "perfect 💪" : zone === "good" ? "good enough" : "too low"}`;
  $("tProt").className = "tile zone-" + zone + ($("tProt").classList.contains("tap") ? " tap" : "");
  $("tStepsNum").textContent = fmt(today.steps);
  $("tStepsLbl").textContent = today.steps >= stepGoal ? "goal smashed 🎉" : `of ${fmt(stepGoal)}`;
  $("tSteps").classList.toggle("good", today.steps >= stepGoal);
  // Status bar matches the header in the Android app.
  const HERO_BG = { morning: "#FFE45C", afternoon: "#FF9F43", evening: "#FF7AB6", night: "#8B6CFF", past: "#E9E3FF" };
  window.fuelNative && window.fuelNative.statusBar(HERO_BG[isToday ? p : "past"], false);

  // Animate bars and gauge
  requestAnimationFrame(() => setTimeout(() => {
    arc.style.strokeDashoffset = len * (1 - frac);
    $("needle").style.transform = `rotate(${-90 + 180 * frac}deg)`;
    $("protBar").style.width = Math.min(100, (protein / PLAN.proteinTarget) * 100) + "%";
    $("stepBar").style.width = Math.min(100, (today.steps / stepGoal) * 100) + "%";
    $("tCalBar").style.width = frac * 100 + "%";
    $("tProtBar").style.width = Math.min(100, (protein / PLAN.proteinTarget) * 100) + "%";
    $("tStepsBar").style.width = Math.min(100, (today.steps / stepGoal) * 100) + "%";
  }, 250));
}

// ---- Scoreboard: one big number, a period toggle, and a race against yourself ----
// A day only counts once something is eaten. Daily score out of 100:
// calories 50 (inside your mode's good zone = full marks, fading out over 500 cal),
// protein 25 and steps 25 (share of target). Eating far under target loses points too,
// so nobody wins by skipping meals.
const KCAL_PER_KG = 7700;
const loggedDay = (k) => days[k] && days[k].meals.length > 0;
function calZone(t) { return GAIN ? [t - 100, t + GAIN_OK_OVER] : MAINT ? [t - BAND, t + BAND] : [t - 400, t]; }
function dayScore(d) {
  const t = targetFor(d), e = eatenOf(d), [lo, hi] = calZone(t);
  const dist = e < lo ? lo - e : e > hi ? e - hi : 0;
  const cal = 50 * Math.max(0, 1 - dist / 500);
  const prot = 25 * Math.min(1, proteinOf(d) / PLAN.proteinTarget);
  const steps = 25 * Math.min(1, d.steps / (PLAN.stepGoal + (d.debt || 0)));
  return Math.round(cal + prot + steps);
}
// Periods: today, yesterday, this week (Monday on), this month. `back` steps to earlier ones.
function periodKeys(p, back = 0) {
  if (p === "today" || p === "yesterday") return [shiftKey(todayKey, -(back + (p === "yesterday" ? 1 : 0)))];
  const d = new Date(todayKey + "T12:00");
  let start, end;
  if (p === "week") {
    start = shiftKey(todayKey, -((d.getDay() + 6) % 7) - 7 * back);
    end = back ? shiftKey(start, 6) : todayKey;
  } else {
    const s = new Date(d.getFullYear(), d.getMonth() - back, 1), e = new Date(d.getFullYear(), d.getMonth() - back + 1, 0);
    start = keyOf(s); end = back ? keyOf(e) : todayKey;
  }
  const keys = [];
  for (let k = start; k <= end; k = shiftKey(k, 1)) keys.push(k);
  return keys;
}
function periodStats(keys) {
  const ks = keys.filter(loggedDay);
  if (!ks.length) return null;
  const sum = (f) => ks.reduce((s, k) => s + f(days[k]), 0);
  const net = sum((d) => targetFor(d) - eatenOf(d));           // + = under target
  const vsMaint = sum((d) => maintenanceFor(d.steps) - eatenOf(d)); // + = real deficit
  return {
    n: ks.length, keys: ks, net, kg: vsMaint / KCAL_PER_KG,
    protAvg: sum(proteinOf) / ks.length, protHits: ks.filter((k) => proteinOf(days[k]) >= PLAN.proteinTarget).length,
    inBand: ks.filter((k) => { const d = days[k], [lo, hi] = calZone(targetFor(d)); const e = eatenOf(d); return e >= lo - (GAIN || MAINT ? 0 : 1e9) && e <= hi; }).length,
    score: Math.round(sum(dayScore) / ks.length),
  };
}
const BOARD_NAMES = { today: "today", yesterday: "yesterday", week: "this week", month: "this month" };
let boardPeriod = (() => { try { return localStorage.getItem("fuelup.board") || "today"; } catch (e) { return "today"; } })();
function renderBoard(isToday) {
  $("board").hidden = !isToday;
  if (!isToday) return;
  const p = boardPeriod;
  document.querySelectorAll("#boardTabs button").forEach((b) => { const on = b.dataset.p === p; b.classList.toggle("on", on); b.setAttribute("aria-selected", on); });
  const st = periodStats(periodKeys(p));
  const when = BOARD_NAMES[p], soFar = p === "today" || p === "week" || p === "month" ? " so far" : "";
  const big = $("boardBig"), main = $("boardMain");
  main.classList.remove("good", "bad");
  if (!st) {
    $("boardLabel").textContent = `nothing logged ${when}`;
    big.textContent = "—";
    $("boardPace").textContent = p === "today" ? "Log a bite and the race begins 🏁" : "No food logged, so this one doesn't count.";
    $("boardProt").textContent = "";
  } else {
    const net = Math.round(st.net), kg = Math.abs(st.kg).toFixed(2).replace(/0$/, "");
    const weeks = p === "week" || p === "month";
    const live = p === "today"; // today is still going, so talk about what's left
    const pace = weeks && st.n >= 2 ? ` · pace ${(Math.abs(st.kg) / st.n * 7).toFixed(1)} kg/wk` : "";
    let good;
    if (MAINT) {
      $("boardLabel").textContent = `cal ${net >= 0 ? "under" : "over"} target ${when}${soFar}`;
      good = Math.abs(net) <= BAND * st.n;
      $("boardPace").textContent = `🎯 ${st.inBand} of ${st.n} day${st.n > 1 ? "s" : ""} in the band · weight drift ≈ ${st.kg > 0 ? "−" : "+"}${kg} kg`;
    } else if (GAIN) {
      $("boardLabel").textContent = live ? (net > 0 ? "cal to go today" : "cal over target today") : `cal ${net > 0 ? "short of" : "over"} target ${when}${soFar}`;
      good = net <= 100 * st.n;
      $("boardPace").textContent = live && st.kg >= 0 ? "🍗 Keep the food coming, gains need a surplus" : st.kg < 0 ? `💪 ≈ ${kg} kg of gains ${when}${pace}${weeks ? ` (goal ${PLAN.loss || 0.25})` : ""}` : `🥺 Under maintenance, so no gains ${when}. Eat up!`;
    } else {
      $("boardLabel").textContent = live ? (net >= 0 ? "cal left today" : "cal over target today") : `cal ${net >= 0 ? "under" : "over"} target ${when}${soFar}`;
      good = net >= 0;
      $("boardPace").textContent = live && st.kg > 0 ? `🔥 Stop eating now and that's ≈ ${kg} kg of fat gone` : st.kg > 0 ? `🔥 ≈ ${kg} kg of fat gone ${when}${pace}${weeks && pace ? ` (goal ${PLAN.loss || 0.5})` : ""}` : `🫣 ≈ ${kg} kg above maintenance ${when}. Walk it off!`;
    }
    big.textContent = fmt(Math.abs(net));
    main.classList.add(good ? "good" : "bad");
    $("boardProt").textContent = st.n === 1
      ? `🥩 Protein ${fmt(st.protAvg)} / ${PLAN.proteinTarget} g`
      : `🥩 Protein avg ${fmt(st.protAvg)} g a day · target hit ${st.protHits}/${st.n} days`;
  }

  // The race: you now vs past you (and a bot). Ranked by average daily score.
  const prev = { today: "Yesterday You", yesterday: "Day-Before You", week: "Last Week You", month: "Last Month You" }[p];
  const rows = [];
  if (st) rows.push({ who: PLAN.name, emoji: "😎", sub: `${st.n} day${st.n > 1 ? "s" : ""} ${p === "today" ? "· live" : ""}`, score: st.score, me: true, day: p === "yesterday" ? st.keys[0] : null });
  const ps = periodStats(periodKeys(p, 1));
  if (ps) rows.push({ who: prev, emoji: "🫥", sub: ps.n === 1 ? fmtDay(ps.keys[0]) : `${ps.n} days`, score: ps.score, day: ps.n === 1 ? ps.keys[0] : null });
  if (p === "today") {
    const lw = periodStats([shiftKey(todayKey, -7)]);
    if (lw) rows.push({ who: "Last-Week You", emoji: "📅", sub: fmtDay(lw.keys[0]), score: lw.score, day: lw.keys[0] });
  }
  // Best past period of the same kind (last 30 days, 8 weeks or 6 months), not the current one.
  const span = p === "week" ? 8 : p === "month" ? 6 : 30;
  let best = null;
  for (let b = 1; b <= span; b++) {
    const s = periodStats(periodKeys(p === "yesterday" ? "today" : p, b + (p === "yesterday" ? 1 : 0)));
    if (s && (!best || s.score > best.score)) best = s;
  }
  if (best && !(ps && best.keys[0] === ps.keys[0])) rows.push({ who: p === "week" ? "Best Week You" : p === "month" ? "Best Month You" : "Best Day You", emoji: "🏆", sub: best.n === 1 ? fmtDay(best.keys[0]) : `${best.n} days`, score: best.score, day: best.n === 1 ? best.keys[0] : null });
  rows.push({ who: "Chapati Bot", emoji: "🫓", sub: "3 chapatis, walks to the kiosk", score: 72, bot: true });
  rows.sort((a, b) => b.score - a.score || (a.me ? -1 : 1));
  const race = $("race");
  race.innerHTML = "";
  rows.forEach((r, i) => {
    const li = document.createElement("li");
    li.className = "race-row" + (r.me ? " me" : "");
    li.innerHTML = `<span class="race-rank">${["🥇", "🥈", "🥉"][i] || i + 1}</span><span class="race-face"></span>
      <span class="race-who"><b></b><small></small></span><span class="race-score"><b>${r.score}</b><small>/100</small></span>`;
    li.querySelector(".race-face").textContent = r.emoji;
    li.querySelector(".race-who b").textContent = r.who;
    li.querySelector(".race-who small").textContent = r.sub;
    if (r.day) tap(li, () => goDay(r.day));
    else if (r.bot) tap(li, () => toast("Chapati Bot never misses chai. Beat 72 🫓"));
    race.appendChild(li);
  });
  const mine = rows.findIndex((r) => r.me);
  $("race").setAttribute("aria-label", mine >= 0 ? `You're number ${mine + 1} of ${rows.length}` : "Race against yourself");
}
const fmtDay = (k) => new Date(k + "T12:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
document.querySelectorAll("#boardTabs button").forEach((b) => b.addEventListener("click", () => {
  boardPeriod = b.dataset.p;
  try { localStorage.setItem("fuelup.board", boardPeriod); } catch (e) { /* per-viewer nicety only */ }
  renderBoard(true);
}));

// ---- Toast ----
// Pass `undo` to show an Undo button (and keep the toast up a bit longer).
let toastTimer;
function toast(msg, undo) {
  const t = $("toast");
  $("toastMsg").textContent = msg;
  $("toastUndo").hidden = !undo;
  $("toastUndo").onclick = undo ? () => { t.classList.remove("show"); undo(); } : null;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), undo ? 4500 : 2200);
}
const short = (name) => (name.length > 16 ? name.slice(0, 15).trim() + "…" : name);
const byTime = (a, b) => a.time.localeCompare(b.time);
function addMeal(m) { today.meals.push(m); today.meals.sort(byTime); commit(); }
function removeMeal(m) { const i = today.meals.indexOf(m); if (i >= 0) today.meals.splice(i, 1); commit(); }

// ---- Sheets ----
function openSheet(id) {
  $("scrim").hidden = false;
  $(id).hidden = false;
}
function closeSheets() {
  if (aiCtl) aiCtl.abort();
  editing = null;
  $("scrim").hidden = true;
  $("weighSheet").hidden = true;
  $("mealSheet").hidden = true;
  $("stepSheet").hidden = true;
}
$("scrim").addEventListener("click", closeSheets);
document.addEventListener("keydown", (e) => e.key === "Escape" && closeSheets());

// ---- My food list ----
// Standard portions with rough calories and protein. Oil is added separately in the sheet.
// The list lives on the phone, so you can add, edit, favourite or remove anything.
const STANDARD_FOODS = [
  ["🥚", "Eggs, boiled (2 large)", 145, 12], ["🥣", "Oats with milk (50 g oats)", 290, 14],
  ["🍞", "Bread (2 slices)", 160, 6], ["🥜", "Peanut butter (2 tbsp)", 190, 8],
  ["🫓", "Chapati (1)", 300, 6], ["🍲", "Ugali (1 portion, 300 g)", 360, 8],
  ["🍚", "Rice (1 cup cooked)", 205, 4], ["🍝", "Pasta (1 cup cooked)", 220, 8],
  ["🥔", "Potatoes, boiled (200 g)", 175, 4], ["🍟", "Chips / fries (medium)", 365, 4],
  ["🍗", "Chicken breast (150 g cooked)", 250, 46], ["🍗", "Chicken thigh, skin on (1)", 230, 25],
  ["🥩", "Beef stew (1 cup)", 330, 28], ["🥩", "Beef mince (150 g cooked)", 330, 38],
  ["🐟", "Fish fillet, tilapia (150 g)", 190, 39], ["🐟", "Salmon (150 g)", 310, 34],
  ["🫘", "Beans (1 cup cooked)", 230, 15], ["🫘", "Lentils / ndengu (1 cup)", 230, 18],
  ["🥬", "Greens, cooked (1 cup)", 60, 3], ["🥗", "Salad, no dressing", 50, 2],
  ["🥑", "Avocado (half)", 160, 2], ["🧀", "Cheese (30 g)", 120, 7],
  ["🥛", "Milk (1 glass, 250 ml)", 150, 8], ["🥛", "Greek yoghurt (170 g)", 150, 15],
  ["🥤", "Protein shake (1 scoop, water)", 120, 24], ["☕", "Tea with milk & sugar", 90, 3],
  ["🍌", "Banana (medium)", 105, 1], ["🍎", "Apple (medium)", 95, 0],
  ["🥜", "Nuts (handful, 30 g)", 175, 6], ["🍪", "Biscuits (3)", 210, 3],
  ["🍫", "Chocolate bar (50 g)", 270, 3], ["🍔", "Burger", 550, 28],
  ["🍕", "Pizza (2 slices)", 570, 24], ["🥪", "Chicken sandwich", 400, 25],
  ["🍺", "Beer (500 ml)", 215, 2], ["🥤", "Soda (500 ml)", 210, 0],
].map(([emoji, name, cal, protein]) => ({ emoji, name, cal, protein }));
const SNACK_UNDER = 300; // anything smaller than this counts as a snack
const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

// First run: start from the standard list, with any old favourites on top.
function loadFoods() {
  const saved = store.get("fuelup.foods");
  if (Array.isArray(saved)) return saved;
  const favs = (store.get("fuelup.favs") || []).map((f) => ({ ...f, fav: true }));
  return [...favs, ...STANDARD_FOODS.filter((f) => !favs.some((x) => sameName(x.name, f.name)))];
}
const saveFoods = (list) => store.set("fuelup.foods", list);
const loadFavs = () => loadFoods().filter((f) => f.fav);
// Favourites first, then A to Z.
const sortedFoods = () => loadFoods().slice().sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || a.name.localeCompare(b.name));
function upsertFood(food, oldName) {
  const list = loadFoods();
  const i = list.findIndex((f) => sameName(f.name, oldName || food.name));
  if (i >= 0) list[i] = { ...list[i], ...food }; else list.unshift(food);
  // If you renamed it onto another item's name, drop the duplicate.
  saveFoods(list.filter((f, j) => j === (i >= 0 ? i : 0) || !sameName(f.name, food.name)));
}
function removeFood(name) { const list = loadFoods(); saveFoods(list.filter((f) => !sameName(f.name, name))); return list; }

let photoData = null, photoFile = null, pickedName = null;
function guessEmoji(name) {
  const n = name.toLowerCase();
  const hit = loadFoods().find((c) => n.includes(c.name.toLowerCase().split(/[ ,(&/]/)[0]));
  return hit ? hit.emoji : "🍽️";
}

// The list panel inside the meal sheet.
function fillPicker() {
  $("foodPanel").hidden = true;
  $("pickBtn").setAttribute("aria-expanded", "false");
  $("foodSearch").value = "";
  closeFoodEdit();
}
function renderFoods() {
  const q = $("foodSearch").value.trim().toLowerCase();
  const foods = sortedFoods().filter((f) => !q || f.name.toLowerCase().includes(q));
  const ul = $("foodList");
  ul.innerHTML = "";
  if (!foods.length) ul.innerHTML = `<li class="fl-empty">Nothing called that yet. Add it with ➕ below.</li>`;
  let lastFav = null;
  foods.forEach((f) => {
    if (lastFav !== !!f.fav) {
      const h = document.createElement("li");
      h.className = "fl-head";
      h.textContent = f.fav ? "⭐ Favourites" : "📋 All foods";
      ul.appendChild(h);
      lastFav = !!f.fav;
    }
    const li = document.createElement("li");
    li.className = "fl-row";
    li.innerHTML = `<button type="button" class="fl-pick"><span class="fl-emoji"></span><span class="fl-text"><b></b><small></small></span></button>
      <button type="button" class="fl-btn star" aria-label="Favourite"></button>
      <button type="button" class="fl-btn" aria-label="Edit">✏️</button>
      <button type="button" class="fl-btn" aria-label="Remove">🗑️</button>`;
    li.querySelector(".fl-emoji").textContent = f.emoji;
    li.querySelector("b").textContent = f.name;
    li.querySelector("small").textContent = `${fmt(f.cal)} cal · ${f.protein}g protein`;
    const [pick, star, edit, del] = li.querySelectorAll("button");
    star.textContent = f.fav ? "⭐" : "☆";
    star.classList.toggle("on", !!f.fav);
    pick.addEventListener("click", () => pickFood(f));
    star.addEventListener("click", () => { upsertFood({ ...f, fav: !f.fav }); renderFoods(); toast(f.fav ? "Unstarred ☆" : "Starred! Top of the list ⭐"); });
    edit.addEventListener("click", () => openFoodEdit(f));
    del.addEventListener("click", () => {
      const before = removeFood(f.name);
      renderFoods();
      toast(`${short(f.name)} binned 🗑️`, () => { saveFoods(before); renderFoods(); toast("Back on the list 📋"); });
    });
    ul.appendChild(li);
  });
}
function pickFood(f) {
  $("fName").value = f.name; setFoodCal(f.cal); $("fProt").value = f.protein;
  updateTotal();
  pickedName = f.name; aiEmoji = f.emoji;
  $("fFav").checked = false;
  $("fFav").parentElement.hidden = !!f.fav;
  $("foodPanel").hidden = true;
  $("pickBtn").setAttribute("aria-expanded", "false");
  setAiNote("");
}
$("pickBtn").addEventListener("click", () => {
  const open = $("foodPanel").hidden;
  $("foodPanel").hidden = !open;
  $("pickBtn").setAttribute("aria-expanded", String(open));
  if (open) { closeFoodEdit(); renderFoods(); }
});
$("foodSearch").addEventListener("input", renderFoods);
$("foodSearch").addEventListener("keydown", (e) => e.key === "Enter" && e.preventDefault());

// Add or edit a food in the list.
let foodEditing = null;
function openFoodEdit(f) {
  foodEditing = f || null;
  $("foodEdit").hidden = false;
  $("foodAdd").hidden = true;
  $("feTitle").textContent = f ? "Edit food ✏️" : "Add a food ➕";
  $("feName").value = f ? f.name : $("foodSearch").value.trim();
  $("feCal").value = f ? f.cal : ""; $("feProt").value = f ? f.protein : "";
  $("feFav").checked = f ? !!f.fav : true;
  $("feDel").hidden = !f;
  $("foodEdit").scrollIntoView({ block: "nearest", behavior: "smooth" });
  setTimeout(() => $("feName").focus(), 50);
}
function closeFoodEdit() { foodEditing = null; $("foodEdit").hidden = true; $("foodAdd").hidden = false; }
$("foodAdd").addEventListener("click", () => openFoodEdit());
$("feCancel").addEventListener("click", closeFoodEdit);
$("feSave").addEventListener("click", () => {
  const name = $("feName").value.trim();
  if (!name) { $("feName").focus(); return toast("Give it a name first 🏷️"); }
  const food = { emoji: foodEditing ? foodEditing.emoji : guessEmoji(name), name,
    cal: Math.max(0, Math.round(+$("feCal").value || 0)), protein: Math.max(0, Math.round(+$("feProt").value || 0)), fav: $("feFav").checked };
  upsertFood(food, foodEditing && foodEditing.name);
  toast(foodEditing ? "Food updated ✏️" : food.fav ? "Added to favourites ⭐" : "Added to the list 📋");
  closeFoodEdit(); $("foodSearch").value = ""; renderFoods();
});
$("feDel").addEventListener("click", () => {
  if (!foodEditing) return;
  const f = foodEditing, before = removeFood(f.name);
  closeFoodEdit(); renderFoods();
  toast(`${short(f.name)} binned 🗑️`, () => { saveFoods(before); renderFoods(); toast("Back on the list 📋"); });
});
document.querySelectorAll("#foodEdit input").forEach((i) => i.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("feSave").click(); } }));

// Typing a different food clears the picked numbers so they don't stick around.
$("fName").addEventListener("input", () => {
  if (pickedName && $("fName").value.trim() !== pickedName) {
    setFoodCal(""); $("fProt").value = "";
    updateTotal();
    pickedName = null; $("fFav").parentElement.hidden = false;
  }
});

// Photo: shrink it to a small thumbnail so it fits in phone storage.
$("fPhoto").addEventListener("change", (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  photoFile = file;
  const img = new Image();
  img.onload = () => {
    const size = 160, c = document.createElement("canvas");
    const s = Math.min(img.width, img.height);
    c.width = c.height = size;
    c.getContext("2d").drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
    photoData = c.toDataURL("image/jpeg", 0.7);
    $("photoPreview").innerHTML = "";
    $("photoPreview").style.backgroundImage = `url(${photoData})`;
    $("photoHint").textContent = ai ? `Looking good! ${aiName}'s on it 🔍` : "Looking good!";
    $("photoClear").hidden = false;
    URL.revokeObjectURL(img.src);
    if (ai && aiImages) estimate();
  };
  img.src = URL.createObjectURL(file);
});
function clearPhoto() {
  photoData = null; photoFile = null; $("fPhoto").value = "";
  $("photoPreview").style.backgroundImage = ""; $("photoPreview").textContent = "📸";
  $("photoHint").textContent = "Add a photo of your plate";
  $("photoClear").hidden = true;
}
$("photoClear").addEventListener("click", clearPhoto);

// Quick picks: the meals you eat most over the last 2 weeks (favourites get a nudge), top 3.
function quickPicks() {
  const seen = {};
  const bump = (m, w, when) => {
    const id = m.name.trim().toLowerCase();
    const s = seen[id] || (seen[id] = { n: 0, when: "", m });
    s.n += w;
    if (when > s.when) { s.when = when; s.m = m; }
  };
  Object.keys(days).filter((k) => k <= todayKey && daysBetween(k, todayKey) <= 14)
    .forEach((k) => days[k].meals.forEach((m) => bump(m, 1, k + m.time)));
  loadFavs().forEach((f, i) => bump(f, 0.5, "0" + (99 - i)));
  return Object.values(seen).sort((a, b) => b.n - a.n || b.when.localeCompare(a.when)).slice(0, 3).map((s) => s.m);
}
function fillQuick() {
  const picks = quickPicks();
  const row = $("quickRow");
  row.innerHTML = "";
  picks.forEach((src) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "quick-chip";
    b.innerHTML = `<span class="qc-emoji"></span><span class="qc-text"><b></b><small></small></span>`;
    b.querySelector(".qc-emoji").textContent = src.emoji || "🍽️";
    b.querySelector("b").textContent = src.name;
    b.querySelector("small").textContent = `${fmt(src.cal)} cal · ${src.protein}g`;
    b.addEventListener("click", () => quickLog(src));
    row.appendChild(b);
  });
  return picks.length;
}
const nowTime = () => { const n = new Date(); return `${pad(n.getHours())}:${pad(n.getMinutes())}`; };
function quickLog(src) {
  const meal = { emoji: src.emoji || "🍽️", name: src.name, type: src.cal < SNACK_UNDER ? "snack" : "meal",
    time: viewKey === todayKey ? nowTime() : src.time || "13:00", cal: src.cal, protein: src.protein };
  if (src.oil) meal.oil = src.oil;
  closeSheets();
  addMeal(meal);
  toast(`Nom! ${short(meal.name)} 😋`, () => { removeMeal(meal); toast("Un-logged 🪄"); });
}

// The same sheet adds a new meal or edits one you tap on.
let editing = null;
function openMealSheet(meal) {
  editing = meal || null;
  $("mealForm").reset();
  clearPhoto(); fillPicker(); pickedName = null; aiEmoji = null; setAiNote(""); resetAsk(); baseCal = ""; setOil(0);
  $("fFav").parentElement.hidden = false;
  $("mealTitle").textContent = meal ? "Edit this bite ✏️" : viewKey === todayKey ? "What are you having? 😋" : "What did you have? 🕰️";
  $("quick").hidden = !!meal || !fillQuick();
  if (meal) {
    const oil = meal.oil || 0;
    $("fName").value = meal.name; $("fProt").value = meal.protein; $("fTime").value = meal.time;
    setOil(oil); setFoodCal(meal.cal - Math.round(oil * OIL_CAL));
    aiEmoji = meal.emoji;
    if (meal.photo) {
      photoData = meal.photo;
      $("photoPreview").textContent = ""; $("photoPreview").style.backgroundImage = `url(${meal.photo})`;
      $("photoHint").textContent = "Looking good!"; $("photoClear").hidden = false;
    }
  } else $("fTime").value = viewKey === todayKey ? nowTime() : "13:00";
  updateTotal();
  openSheet("mealSheet");
}
$("addBtn").addEventListener("click", () => openMealSheet());
$("mealForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = $("fName").value.trim();
  const oilCal = Math.round(oilTbsp * OIL_CAL);
  const cal = Math.max(0, +$("fCal").value || 0), protein = Math.max(0, +$("fProt").value || 0);
  const pick = loadFoods().find((f) => sameName(f.name, name));
  const emoji = editing && editing.name === name ? editing.emoji : pick ? pick.emoji : aiEmoji || guessEmoji(name);
  const meal = { emoji, name, type: cal < SNACK_UNDER ? "snack" : "meal", time: $("fTime").value || "--:--", cal, protein };
  if (photoData) meal.photo = photoData;
  if (oilTbsp) meal.oil = oilTbsp;
  const wasEditing = editing;
  if (editing && today.meals.includes(editing)) today.meals[today.meals.indexOf(editing)] = meal;
  else today.meals.push(meal);
  today.meals.sort(byTime);
  if ($("fFav").checked) upsertFood({ emoji, name, cal: Math.max(0, cal - oilCal), protein, fav: true });
  closeSheets(); commit();
  const left = targetFor(today) - eatenOf(today);
  if (wasEditing) return toast(`Fixed! ${short(name)} updated ✏️`, () => {
    const i = today.meals.indexOf(meal);
    if (i >= 0) { today.meals[i] = wasEditing; today.meals.sort(byTime); commit(); toast("Change undone ↩️"); }
  });
  toast(MAINT ? (Math.abs(left) <= BAND ? "Nom! Right in the zone 🎯" : left < 0 ? `Nom! …uh-oh, ${fmt(-left)} over 🫣` : `Nom nom! ${fmt(left)} cal left 😋`)
    : GAIN ? (left <= 0 ? "Nom! Target smashed 💪" : `Nom nom! ${fmt(left)} cal to go 🍗`) : left < 0 ? `Nom! …uh-oh, ${fmt(-left)} over 🫣` : $("fFav").checked ? "Nom nom! Saved to favourites ⭐" : `Nom nom! +${fmt(meal.cal)} cal 😋`);
});


// ---- AI estimates: your own ChatGPT / Gemini / Claude key (Plan page), or Claude inside claude.ai ----
let ai = null, aiImages = false, aiCtl = null, aiName = "Claude";
const THINKING = ["Let's see the damage 👀", "Counting the chapatis… 🫓", "Weighing it with my eyes… 👀", "Asking the ugali gods 🙏", "Calculating the regret… 😅", "Sniffing your plate… 👃", "Consulting the chapati council… 🧐"];

function setAiNote(text, kind) {
  $("aiNote").hidden = !text;
  $("aiNote").textContent = text || "";
  $("aiNote").className = "ai-note" + (kind ? " " + kind : "");
}

function estimatePrompt(desc, withImage) {
  return "You estimate nutrition for a calorie tracker used by an adult in Kenya. " +
    (withImage ? "The attached photo shows what they are eating. " : "") +
    `Their description: "${desc || "(none, use the photo)"}". ` +
    "Give your BEST estimate: the most likely value, not the highest or the lowest plausible one. " +
    "Use the amounts in the description when given; otherwise judge the portion from the photo, or assume a typical Kenyan home or local restaurant serving. " +
    "When unsure about size, cut or ingredients, pick the most likely option, without leaning high or low. " +
    "Count fat that is part of the food itself (chicken skin, fatty meat, butter or margarine in chapati, coconut milk, sauces, gravy). " +
    "Give a realistic protein number, not rounded up or down. " +
    "Calibration: 150 g roasted potatoes plus 1.5 roasted skin-on chicken thighs is about 485 kcal and 40 g protein. " +
    "Do NOT include separately added cooking oil; the app asks about oil separately. " +
    "Reply with only a JSON object: " +
    '{"name": short food name, max 40 characters, "cal": whole number of kcal, "protein": whole number of grams, ' +
    '"emoji": one food emoji, "note": one short, playful sentence (max 90 characters) naming the portion you assumed}. ' +
    'If it is not food, reply {"name": "Not food", "cal": 0, "protein": 0, "emoji": "🤨", "note": a playful line saying so}.';
}

// Put an AI answer into the form (used by automatic estimates and by "Ask your AI" paste-back).
function applyEstimate(r, desc) {
  const cal = Math.max(0, Math.round(Number(r && r.cal) || 0));
  const protein = Math.max(0, Math.round(Number(r && r.protein) || 0));
  if (r && r.name && !desc) $("fName").value = String(r.name).slice(0, 60);
  if (r && r.name && desc && /not food/i.test(r.name)) $("fName").value = desc;
  setFoodCal(cal); $("fProt").value = protein;
  updateTotal();
  aiEmoji = r && typeof r.emoji === "string" ? r.emoji.slice(0, 4) : null;
  pickedName = null;
  setAiNote(`🤖 ${fmt(cal)} cal · ${protein}g protein. ${r && r.note ? String(r.note).slice(0, 120) : ""} Tweak if it's off.`, "ok");
}

async function estimate() {
  if (!ai) return;
  const desc = $("fName").value.trim();
  const useImage = !!(photoFile && aiImages);
  if (!desc && !useImage) { setAiNote(""); return; }
  if (aiCtl) aiCtl.abort();
  aiCtl = new AbortController();
  setAiNote(THINKING[Math.floor(Math.random() * THINKING.length)]);
  try {
    const r = await ai.json(estimatePrompt(desc, useImage), { signal: aiCtl.signal, images: useImage ? [photoFile] : undefined });
    applyEstimate(r, desc);
  } catch (e) {
    const c = e && e.code;
    if (c === "cancelled") setAiNote("");
    else if (c === "not_granted" || c === "sampling_disabled" || c === "not_declared") {
      ai = null; showAskBox();
      $("photoHint").textContent = "Looking good!";
    } else if (c === "rate_limited") setAiNote(`${aiName} needs a breather (or your credit ran out). Type the numbers in for now 😮‍💨`, "warn");
    else if (c === "image_rejected") setAiNote("Couldn't read that photo. Try another one 📸", "warn");
    else if (c === "bad_key") setAiNote(`${aiName} didn't accept your key 🔑 Check it on the Plan page.`, "warn");
    else if (c === "bad_model") setAiNote(`${aiName} doesn't know that model name. Fix it on the Plan page 🛠️`, "warn");
    else if (c === "offline") setAiNote("No internet, no robot 📵 Type the numbers in for now.", "warn");
    else setAiNote(`Hmm, ${aiName} fumbled that one. Tweak the words to try again 🤷`, "warn");
  }
}

// No AI connected: copy a ready prompt, paste it (with your photo) into any chatbot, paste the answer back.
function showAskBox() {
  $("aiBox").hidden = false;
  $("askAi").hidden = false;
}
function resetAsk() { $("askPaste").value = ""; $("askPaste").hidden = true; $("askUse").hidden = true; $("askHow").textContent = ""; }
$("askBtn").addEventListener("click", async () => {
  const desc = $("fName").value.trim();
  const text = estimatePrompt(desc, !!photoFile);
  $("askPaste").hidden = false; $("askUse").hidden = false;
  try {
    await navigator.clipboard.writeText(text);
    $("askHow").textContent = `Copied! Paste it into ChatGPT, Gemini or Claude${photoFile ? " with your photo" : ""}, then paste the reply below 👇`;
  } catch (e) {
    $("askPaste").value = text; $("askPaste").select();
    $("askHow").textContent = "Your phone blocked auto-copy. Copy the text in the box, ask your AI, then paste its reply back here.";
  }
});
$("askUse").addEventListener("click", () => {
  const r = window.fuelAI && window.fuelAI.parseJson($("askPaste").value);
  if (!r || (r.cal == null && r.protein == null)) { setAiNote("🤨 I couldn't find the numbers in that. Paste the whole reply.", "warn"); return; }
  applyEstimate(r, $("fName").value.trim());
  resetAsk();
});
let aiEmoji = null;

// Cooking oil: about 120 cal per tablespoon, added on top of the food.
const OIL_CAL = 120;
const OIL_LINES = { 0: "", 0.1: "+12 cal. A little spritz, very fancy 💅", 0.5: "+60 cal. A light drizzle, respect.", 1: "+120 cal. One tablespoon, the honest kind.", 2: "+240 cal. Getting slippery 🫠", 3: "+360 cal. Your chapati went for a swim 🏊" };
let oilTbsp = 0, baseCal = "";
const oilCalNow = () => Math.round(oilTbsp * OIL_CAL);
// The Calories box shows food + oil. baseCal remembers the food part.
function setFoodCal(v) {
  baseCal = v === "" ? "" : Math.max(0, Math.round(+v || 0));
  syncCal();
}
function syncCal() {
  const oil = oilCalNow();
  $("fCal").value = baseCal === "" ? (oil ? oil : "") : baseCal + oil;
  updateTotal();
}
function setOil(t) {
  oilTbsp = t;
  document.querySelectorAll("#oilOpts button").forEach((b) => b.classList.toggle("on", +b.dataset.tbsp === t));
  $("oilAdd").textContent = OIL_LINES[t] || "";
  syncCal();
}
function updateTotal() {
  const total = Math.max(0, +$("fCal").value || 0);
  const oil = oilCalNow();
  $("oilTotal").textContent = oil && total ? `Calories now ${fmt(total)} (includes ${fmt(oil)} from oil)` : "";
  $("gobbleBtn").textContent = editing ? (total ? `Save changes · ${fmt(total)} cal ✏️` : "Save changes ✏️")
    : total ? `Gobble it! ${fmt(total)} cal 🍴` : "Gobble it! 🍴";
}
$("fCal").addEventListener("input", () => {
  const v = $("fCal").value;
  baseCal = v === "" ? "" : Math.max(0, (+v || 0) - oilCalNow());
  updateTotal();
});

document.querySelectorAll("#oilOpts button").forEach((b) => b.addEventListener("click", () => setOil(+b.dataset.tbsp)));
// Estimate automatically once you stop typing (about a second), unless you picked from the list.
let typeTimer;
$("fName").addEventListener("input", () => {
  clearTimeout(typeTimer);
  if (!ai) return;
  const v = $("fName").value.trim();
  if (v.length < 3 || v === pickedName) return;
  typeTimer = setTimeout(estimate, 1100);
});

(async () => {
  const own = window.fuelAI && window.fuelAI.load();
  if (own) {
    ai = window.fuelAI.client(own); aiImages = true; aiName = ai.label.split(" (")[0];
    $("aiBox").hidden = false; return;
  }
  try {
    if (window.claude && window.claude.use) {
      ai = await window.claude.use("sample");
      if (ai) {
        const lim = await ai.limits().catch(() => null);
        aiImages = !!(lim && lim.images);
        $("aiBox").hidden = false; return;
      }
    }
  } catch (e) { ai = null; }
  showAskBox();
})();

// Step sheet
function openSteps() {
  const isToday = viewKey === todayKey;
  $("stepTitle").textContent = isToday ? "How many steps so far? 👟" : "How many steps that day? 👟";
  $("stepSub").textContent = isToday ? "Check your phone or watch and pop in today's total." : "Check your phone's history and pop in that day's total.";
  $("sTotal").value = today.steps || "";
  openSheet("stepSheet");
  setTimeout(() => $("sTotal").focus(), 50);
}
$("stepsCard").addEventListener("click", openSteps);
$("stepsCard").addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), openSteps()));
document.querySelectorAll("#stepSheet [data-add]").forEach((b) =>
  b.addEventListener("click", () => { $("sTotal").value = (+$("sTotal").value || 0) + +b.dataset.add; })
);
$("stepForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const before = today.steps;
  today.steps = Math.max(0, Math.round(+$("sTotal").value || 0));
  closeSheets(); commit();
  const earned = Math.round(((today.steps - before) / 1000) * PLAN.calPer1k);
  toast(earned > 0 ? `Stompin'! +${fmt(earned)} cal earned 🦶` : "Steps saved 👟");
});

$("winsBtn").addEventListener("click", () => { location.href = "wins.html"; });

// ---- Everything tappable goes somewhere useful ----
// Makes a non-button element act like one (tap, Enter or Space), and look pressable.
function tap(el, fn) {
  el.classList.add("tap");
  if (!el.hasAttribute("tabindex")) el.tabIndex = 0;
  if (!el.hasAttribute("role")) el.setAttribute("role", "button");
  el.addEventListener("click", (e) => { if (!e.target.closest("button, a, input") || e.target === el) fn(e); });
  el.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target === el) { e.preventDefault(); fn(e); } });
}
// Over target? Walking fixes it. Under? Log food. (Gain mode: eating fixes it.)
const isOver = () => { const r = targetFor(today) - eatenOf(today); return GAIN ? -r > GAIN_OK_OVER : MAINT ? -r > BAND : r < 0; };
tap($("boardMain"), () => { location.href = "wins.html"; });
tap($("gaugeCard"), () => (!GAIN && isOver() ? openSteps() : openMealSheet()));
tap($("actionCard"), () => (GAIN && !isOver() ? openMealSheet() : openSteps()));
tap($("debt"), () => (GAIN ? openMealSheet() : openSteps()));
tap($("tCal"), () => (!GAIN && isOver() ? openSteps() : openMealSheet()));
tap($("tProt"), () => { openMealSheet(); $("pickBtn").click(); });
tap($("tSteps"), () => openSteps());
window.closeSheets = closeSheets; // for the Android back button
tap($("protCard"), () => { openMealSheet(); $("pickBtn").click(); });
tap($("weighCard"), () => $("weighBtn").click());
$("dayChip").addEventListener("click", () => { if (viewKey === todayKey) location.href = "wins.html"; });
$("todayTab").addEventListener("click", () => { if (viewKey !== todayKey) goDay(todayKey); else window.scrollTo({ top: 0, behavior: "smooth" }); });
$("mealCount").addEventListener("click", () => openMealSheet());
$("mealCount").classList.add("tap");

// ---- Weekly weigh-in ----
// Weigh-ins live in fuelup.weights as [{ date, kg }], one per day at most.
const WEIGH_EVERY = 7, RETARGET_KG = 2;
const loadWeights = () => (store.get("fuelup.weights") || []).slice().sort((a, b) => a.date.localeCompare(b.date));
const kg1 = (n) => (Math.round(n * 10) / 10).toFixed(1);
function renderWeigh(isToday) {
  const card = $("weighCard");
  const ws = loadWeights(), last = ws[ws.length - 1];
  const since = last ? daysBetween(last.date, todayKey) : Infinity;
  const drift = last && PLAN.weight ? last.kg - PLAN.weight : 0;
  card.hidden = DEMO || !isToday;
  if (card.hidden) return;
  if (since >= WEIGH_EVERY) {
    $("weighEmoji").textContent = "🛁";
    $("weighTitle").textContent = last ? "Weigh-in day!" : "First weigh-in?";
    $("weighText").textContent = last ? `It's been ${since} days. The scale misses you 🥺` : "Once a week is all it takes. Let's set a baseline.";
    $("weighBtn").textContent = "Weigh in";
    $("weighBtn").onclick = openWeigh;
  } else if (Math.abs(drift) >= RETARGET_KG) {
    $("weighEmoji").textContent = "🔄";
    $("weighTitle").textContent = `${drift < 0 ? "Down" : "Up"} ${kg1(Math.abs(drift))} kg since your plan`;
    $("weighText").textContent = "New body, new numbers. Your targets are out of date.";
    $("weighBtn").textContent = "Update";
    $("weighBtn").onclick = () => { location.href = `setup.html?weight=${kg1(last.kg)}`; };
  } else card.hidden = true;
}
function openWeigh() {
  const last = loadWeights().pop();
  $("wKg").value = last ? kg1(last.kg) : PLAN.weight || "";
  openSheet("weighSheet");
  setTimeout(() => $("wKg").select(), 50);
}
document.querySelectorAll("#weighSheet [data-kg]").forEach((b) =>
  b.addEventListener("click", () => { $("wKg").value = kg1((+$("wKg").value || PLAN.weight || 70) + +b.dataset.kg); })
);
$("weighForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const kg = Math.round((+$("wKg").value || 0) * 10) / 10;
  if (kg < 25 || kg > 300) return toast("That's not a human weight 🤨");
  const ws = loadWeights();
  const prev = ws.filter((w) => w.date < todayKey).pop();
  store.set("fuelup.weights", [...ws.filter((w) => w.date !== todayKey), { date: todayKey, kg }]);
  closeSheets(); render();
  const d = prev ? Math.round((kg - prev.kg) * 10) / 10 : null;
  const want = GAIN ? 1 : MAINT ? 0 : -1;
  const steady = d !== null && Math.abs(d) < 0.3;
  toast(d === null ? `Baseline set: ${kg1(kg)} kg 📍`
    : steady ? (MAINT ? "Rock steady ⚖️ Perfect maintaining!" : `${d >= 0 ? "+" : "−"}${kg1(Math.abs(d))} kg. Holding still. Patience 🐢`)
    : Math.sign(d) === want ? `${d > 0 ? "Up" : "Down"} ${kg1(Math.abs(d))} kg! The scale likes you ${d > 0 ? "📈" : "📉"}`
    : `${d > 0 ? "Up" : "Down"} ${kg1(Math.abs(d))} kg. Probably water. Probably 💧`);
});

// ---- Day travel: arrows, the date chip, or a swipe on the header ----
$("dayPrev").addEventListener("click", () => goDay(shiftKey(viewKey, -1)));
$("dayNext").addEventListener("click", () => goDay(shiftKey(viewKey, 1)));
$("date").addEventListener("click", () => viewKey !== todayKey && goDay(todayKey));
$("dayChip").addEventListener("click", () => viewKey !== todayKey && goDay(todayKey));
let swipe = null;
$("hero").addEventListener("touchstart", (e) => { const t = e.touches[0]; swipe = { x: t.clientX, y: t.clientY }; }, { passive: true });
$("hero").addEventListener("touchend", (e) => {
  if (!swipe) return;
  const t = e.changedTouches[0], dx = t.clientX - swipe.x, dy = t.clientY - swipe.y;
  swipe = null;
  if (Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx) * 0.6) return;
  goDay(shiftKey(viewKey, dx > 0 ? -1 : 1)); // swipe right = go back in time
});

// ---- Go ----
const wantDay = (location.hash.match(/^#day=(\d{4}-\d{2}-\d{2})$/) || [])[1];
if (wantDay) viewKey = wantDay;
load();
render();
// Coming from the trophy cabinet: open the meal sheet or the weigh-in, or jump to the day you tapped.
if (location.hash === "#log") { history.replaceState(null, "", location.pathname + location.search); $("addBtn").click(); }
if (location.hash === "#steps") { history.replaceState(null, "", location.pathname + location.search); openSteps(); }
if (location.hash === "#weigh") { history.replaceState(null, "", location.pathname + location.search); openWeigh(); }
if (wantDay) history.replaceState(null, "", location.pathname + location.search);

// Midnight rollover: if the date changes while the app is open, start a fresh day.
function rollover() {
  if (DEMO || keyOf(new Date()) === todayKey) return false;
  if (viewKey === todayKey) viewKey = null; // follow today into the new day
  load(); render(); return true;
}
setInterval(() => { if (rollover()) toast("New day! Tank refilled ⛽"); }, 30000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) rollover(); });
