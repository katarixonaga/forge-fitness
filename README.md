# FORGE

A free, open-source, local-first web app that turns a 24-month fat-loss and strength program into a game.
It works on phone and desktop, offline, and installs as an app.

**Setup:** see [SETUP.md](SETUP.md).

## What it does

- **24-month program, 8 seasons of 13 weeks.**
  - Weeks 1 to 8 are at home: one 12 kg kettlebell plus bodyweight, with progression ladders that unlock harder variants.
  - Week 9 is a gym calibration week.
  - Then Upper/Lower four times a week. Hypertrophy and strength rep ranges alternate by season, and there is an optional bonus session.
  - Every 6th week is lighter. Every 13th week is a diet break plus deload.
- **Workout logger.**
  - Targets are prefilled with double progression: one more rep, then more weight.
  - Every exercise has an animated figure (original SVG, drawn in code) with the worked muscles highlighted.
  - Tap it for the full guide: setup, steps, breathing, what you should feel, common mistakes, easier and harder options, and your last sessions.
  - Rest timer with vibration and a beep, and the screen stays awake.
  - The draft survives a reload. PRs are detected when you finish.
- **Energy engine.**
  - Weight trend uses a 10 % exponential moving average.
  - TDEE is adaptive: logged intake compared with how the trend actually moved over 28 days, blended with a formula estimate when data is thin.
  - Calorie and macro targets come from a loss-rate target that scales with body fat: 1.0 / 0.8 / 0.6 / 0.4 % of body weight per week.
- **Guards.**
  - Rate check: too fast, on track, slow, stalled.
  - Muscle guard: what share of the loss came from muscle, between body scans.
  - Readiness: HRV, resting HR and sleep against your 14-day baseline.
- **Game layer**, fully derived from the data, so it can never drift between devices.
  - XP and levels with titles.
  - Season pass: 30 tiers with rewards.
  - 3 weekly quests, rotated deterministically.
  - Weekly streak with shields.
  - Boss fights: every 5 kg of trend weight, body fat and visceral fat.
  - 32 achievements, and accent themes unlocked by level.
  - Character sheet: STR, END, COMP, REC, DISC.
  - Season story: each season has its own chapters, unlocked at tiers 10, 20 and 30.
  - Journey map: all 104 weeks as squares, coloured by how each week went.
  - Today's mission: weigh-in, food, steps and the planned session. Winning the day pays XP.
  - Real rewards: tie things you want to a level, a session count, a season tier or a boss.
  - **Low-power week:** a busy week shrinks to 2 short sessions instead of breaking the streak.
- **Consistency has consequences.**
  - **Rust** (0 to 100) grows with every missed session and dulls all stats. Work grinds it off.
  - **Hard mode** (on by default, can be turned off): a missed planned session costs season XP, a week with zero sessions costs more. Your lifetime level never drops.
  - **Shame cards**: an unshielded missed week stays on Today until a perfect week redeems it.
  - **Comeback quest** after every missed week, and boss **armor plates** that only completed sessions break.
  - **Pause weeks** for sickness or holidays: 2 per season, no obligations.
- **Restart any time.** More → Restart from today: Season 1, day 1, with XP, level, streak, rust and bosses back to zero. No data is deleted; earlier records keep feeding the weight trend but earn nothing.
- **Food plan.** The Food tab runs one cook-once-eat-twice week (16:00 to 21:00 window) for four weeks from the start date you pick: today's meals, recipes, a weekly shopping list you tick off in the store, and a one-tap "ate the plan" log. Long-lasting packs only reappear on the list when they run out.
- **Body check-ins.** A weekly tape check (waist first, plus neck, chest, hips, arm and thigh) with waist-to-height and a Navy-formula body-fat estimate, morning blood pressure next to the weigh-in (two readings averaged, 7-day home average against the 2024 ESC thresholds), and monthly progress photos that are encrypted on the device before they sync. Today shows when a check-in is due.
- **Any start date.** Pick a date in the past and import your history. Weeks before you started using FORGE are grace weeks: they earn XP from imported data but are never punished.
- **Imports, parsed in the browser.** Nothing is uploaded anywhere except your own Supabase project.
  - Samsung Health personal-data export (zip or folder).
  - Zepp Life export (Mi scale).
  - Any food CSV (English, German or French headers).
  - FORGE JSON backups.
- **Sync.** Optional, through your own free Supabase project: Row Level Security, email-code login, last-write-wins per record, soft deletes.

## Tech

- Plain HTML, CSS and ES modules. No build step, no dependencies, no CDN.
- Look and feel: see `DESIGN.md` (soot, iron and heat; the heat scale on progress is the one signature).
- Hand-made SVG charts, and a zip reader built on `DecompressionStream`.
- IndexedDB for local storage, a service worker for offline use.
- Strict CSP: the only network target is `*.supabase.co`.

| Path | Contents |
|---|---|
| `js/core/` | Pure logic: plan, model, game, store, sync. Unit-tested in Node. |
| `js/views/` | Screens. |
| `js/figure.js`, `js/core/poses.js` | Animated exercise figures: a small 2D rig and keyframes for all 66 exercises. |
| `js/core/guides.js`, `js/core/lore.js` | Exercise guides and season story text. |
| `dev/figures.html` | Dev page that shows every figure and its keyframes. |
| `js/importers/` | File parsers. |
| `tests/` | `npm test` (Node 20+). |
| `supabase/schema.sql` | The sync table and its security policies. |

## Health note

FORGE gives training and nutrition structure, not medical advice. The rate engine caps loss at 1 % of body weight per week and never sets targets below roughly your BMR. Get a doctor's check-up before a long cut, especially for blood pressure and blood values.
