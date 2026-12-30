# Fuel Up — calorie & step tracker

A playful, mobile-first calorie, protein and step tracker. Built as a PWA first, to be wrapped for iOS/Android later.

## Status
- [x] Step 1: look and feel (time-aware greeting, calorie fuel gauge, protein and steps, coach, next-meal plan) with sample data
- [x] Step 2: manual meal and step logging, saved per day on the phone, midnight reset with carry-over
- [x] Step 3: meal estimates from a photo or text via Claude (inside claude.ai, on the viewer's own account)
- [x] Step 4: trophy cabinet (`wins.html`): streaks, goals calendar, hit rates and a swipeable last-5-days row
- [x] Faster logging: one-tap quick-log chips (your 3 most-eaten meals in the last 2 weeks, favourites get a nudge), tap a meal to edit it, Undo after delete or quick-log
- [x] Day travel: ◀ ▶ on the date chip or swipe the header to rewind up to 31 days and fix a past day. Later days' step debt or catch-up calories are recalculated. Tapping a day in the trophy cabinet's last-5-days row opens it.
- [x] My food list: ~36 standard foods with normal portions (replaces the Kenyan classics). Favourites always sit on top. Search, star, edit, add or remove right in the list, with Undo on remove. Old favourites carry over.
- [x] Maintain mission: target = maintenance at your step goal, ±150 cal counts as on target, only 300+ over becomes step debt, protein 1.6 g/kg
- [x] Weekly weigh-in: a nudge on the home screen when 7+ days have passed, a trend line and kg/week vs goal in the trophy cabinet, and an offer to update targets once you're 2 kg or more from your plan weight
- [x] Everything tappable: gauge, banners and action card open the fix (log food or add steps), protein opens the food list, the Day chip opens Wins; in Wins, streaks, hit rates, calendar days (last 31) and the weight chart jump to the matching screen
- [x] Scoreboard on Home: Today / Yesterday / Week / Month toggle, one big calorie number (under/over target), a fat-loss or gain pace line, protein underneath, and a race against Yesterday You, Last Week You, Best Day You and Chapati Bot (daily score out of 100: calories 50, protein 25, steps 25)
- [x] Move my data (bottom of the Plan page): copy all data as text and paste it into another copy of the app
- [x] Android APK: `.github/workflows/fuelup-apk.yml` wraps the app with Capacitor and attaches `fuel-up.apk` to a GitHub release on every push
- [x] One-screen Home (`native.js` adds `html.compact`): slim header, compact scoreboard (top 3 of the race), calories/protein/steps tiles in one row
- [x] Android app feel: fixed font scaling, status bar matches the header, no bounce or text selection, back button closes sheets then goes back, gauge app icon and splash (`assets/`)
- [x] AI estimates anywhere (`ai.js`): on the Plan page pick ChatGPT, Gemini or Claude and paste your own API key (saved only on that device, never in backups); typed and photo meals are then estimated automatically. No key? "Ask your AI" copies a ready prompt to paste into any chatbot, then reads the pasted reply. Inside claude.ai it still uses Claude with no key.
- [x] Public website: GitHub Pages serves `calorie-tracker/` at https://karaba97.github.io/DataAnalysisProjects/calorie-tracker/
- [ ] Step 5: installable PWA, then Capacitor for mobile

## Sign-up
`setup.html` turns age, height, weight and sex plus a daily step goal and a weekly loss goal into a calorie and protein target (Mifflin-St Jeor × 1.2, plus ~0.55 cal per kg per 1,000 steps, minus loss × 7,700 / 7). Protein is 1.9 g/kg, or 2.1 g/kg above 0.75 kg a week. Calories never go below 1,500 (men) or 1,200 (women). Each slider gives playful feedback: too easy, sweet spot or too hard.

## Lose or gain
Sign-up has a **Your mission** switch. Lose mode works as above. Gain mode adds the weekly gain to maintenance (0.15 to 0.5 kg a week is the lean-bulk sweet spot), sets protein to 1.8 g/kg, treats landing within 100 cal under to 300 cal over the target as a win, nudges you to eat in the evening when you're short, rolls a shortfall (up to 500 cal) into the next day's target instead of step debt, and only warns when you go more than 300 cal over.

## Run it
Open `index.html` in a browser (first visit goes to sign-up). Data is saved in the browser's local storage. Add `?hour=9`, `?hour=14` or `?hour=20` to preview morning, afternoon or evening, and `?demo=debt` or `?demo=over` to preview a step-debt day or an over-budget day.

## Rules
- Daily target = 1,935 + 40 × (steps − 4,000) / 1,000, never below 1,500
- Protein target 140 g
- 3 meals a day, up to 800 cal each; if under 800 cal are left or you've snacked, plan 1 more meal
- Extra steps for an 800-cal meal = (800 − remaining) / 40 × 1,000, rounded up to 250
- Calories come first. Over budget? Walk it off: steps = calories over / 40 × 1,000, rounded up to 250
- Protein resets every day; calories and steps carry over
- Steps not walked by midnight roll into tomorrow as a step debt. Debt steps are paid back first and earn no calories, so tomorrow's target uses (steps − debt)
