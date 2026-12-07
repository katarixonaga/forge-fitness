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
  - **Low-power week:** a busy week shrinks to 2 short sessions instead of breaking the streak. XP is never taken away.
- **Imports, parsed in the browser.** Nothing is uploaded anywhere except your own Supabase project.
  - Samsung Health personal-data export (zip or folder).
  - Zepp Life export (Mi scale).
  - Any food CSV (English, German or French headers).
  - FORGE JSON backups.
- **Sync.** Optional, through your own free Supabase project: Row Level Security, email-code login, last-write-wins per record, soft deletes.

## Tech

- Plain HTML, CSS and ES modules. No build step, no dependencies, no CDN.
- Hand-made SVG charts, and a zip reader built on `DecompressionStream`.
- IndexedDB for local storage, a service worker for offline use.
- Strict CSP: the only network target is `*.supabase.co`.

| Path | Contents |
|---|---|
| `js/core/` | Pure logic: plan, model, game, store, sync. Unit-tested in Node. |
| `js/views/` | Screens. |
| `js/importers/` | File parsers. |
| `tests/` | `npm test` (Node 20+). |
| `supabase/schema.sql` | The sync table and its security policies. |

## Health note

FORGE gives training and nutrition structure, not medical advice. The rate engine caps loss at 1 % of body weight per week and never sets targets below roughly your BMR. Get a doctor's check-up before a long cut, especially for blood pressure and blood values.
