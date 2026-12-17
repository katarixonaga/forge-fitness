# FORGE data contract

Every piece of data is one **record**. Records live in IndexedDB (store `records`, keyPath `id`) and sync 1:1 to the Supabase table `records`.

```js
{
  id: string,          // unique + deterministic for imports, so re-importing the same file never duplicates
  type: 'body' | 'scan' | 'nutrition' | 'daily' | 'sleep' | 'workout' | 'settings' | 'note' | 'measure' | 'vitals' | 'photo',
  date: 'YYYY-MM-DD',  // LOCAL calendar date the record belongs to (sleep: the wake-up date)
  source: 'app' | 'manual' | 'samsung' | 'zepp' | 'foodvisor' | 'gymscan' | 'csv',
  data: { ... },       // type-specific payload, see below; omit unknown fields, never write NaN
  updatedAt: number,   // ms epoch of last local change (last-write-wins on sync)
  deleted: boolean     // soft delete (tombstone), so deletes sync too
}
```

## Id rules
- Imports: `${type}:${source}:${date}` for one-per-day types (body from a scale uses the time: `body:zepp:2026-12-07T07:12`).
- Workouts: `workout:${source}:${startISO}` (start time to the minute).
- App-created: `${type}:app:${crypto.randomUUID()}`; settings: `settings`.

## Payloads (all numbers in metric units; null/absent when unknown)
- **body** (scale / manual weigh-in): `weightKg, bodyFatPct, muscleKg, waterPct, boneKg, visceral, bmrKcal, bmi, time ('HH:MM')`
- **scan** (gym full body composition): `weightKg, bmi, bmrKcal, bodyFatKg, bodyFatPct, bodyWaterL, bodyWaterPct, ecwL, phaseAngle, visceral, muscleKg, leanArmL, leanArmR, leanLegL, leanLegR, leanTorso, muscleArmL, muscleArmR, muscleLegL, muscleLegR, muscleTorso, fatArmL, fatArmR, fatLegL, fatLegR, fatTorso, bioAge, fasted (bool), device, notes`
- **nutrition** (one per day): `kcal, proteinG, carbsG, fatG, fiberG, sugarG, sodiumMg, meals: [{name, kcal, proteinG, carbsG, fatG}]?`
- **daily** (activity summary, one per day): `steps, activeKcal, totalKcal, distanceKm, restingHr, hrvMs, floors, activeMin`
- **sleep** (date = wake date): `start (ISO), end (ISO), totalMin, asleepMin, deepMin, remMin, lightMin, awakeMin, score, efficiency`
- **workout**: `start (ISO local), durationMin, kind ('strength' | 'cardio' | 'mobility' | 'other'), activity (string), kcal, avgHr, maxHr, distanceKm, steps, plan: {week, sessionKey}?, exercises: [{exId, name, sets: [{reps, kg, secs, done}]}]?, rpe, notes`
- **settings** (id `settings`): see `js/core/defaults.js`.
- **note**: `text`
- **measure** (tape check, id `measure:manual:${date}`): `waistCm, neckCm, chestCm, hipsCm, armCm, thighCm`
- **vitals** (morning blood pressure, id `vitals:manual:${date}`): `sys, dia, pulse` (mean of the readings), `readings: [{sys, dia, pulse}]`, `time ('HH:MM')`
- **photo** (progress photo metadata, id `photo:manual:${date}:${pose}`): `pose ('front' | 'side' | 'back'), key, w, h, bytes`. The image itself is AES-GCM encrypted on the device and stored in the private storage bucket `photos` at `${userId}/${key}`; never in this table.
- **settings** id `photo-crypto`: `v, salt, iter, check` for the photo passphrase (PBKDF2-SHA-256). Kept apart from `settings` so a settings save can never drop it. Holds no secret.

## Merge rule (multiple sources for the same day)
`body` can exist several times per day (scale + manual); the model takes the **earliest morning reading** per day for the weight trend. `daily`, `nutrition`, `sleep` are one-per-day-per-source; when two sources disagree the model prefers, in order: manual > samsung > zepp > others.
