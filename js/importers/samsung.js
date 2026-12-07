// Samsung Health export importer ("Download personal data" zip or unpacked folder).
// Input: entries shaped like readZip() output: { path, size, text(), bytes() }.

import { num, addDays } from '../core/util.js';
import { parseCsv } from './csv.js';
import {
  makeRecord, buildSummary, pos, basename, roundTo, timeParts, localTime, utcMs, mapLimit,
} from './common.js';

const SOURCE = 'samsung';
const HRV_DAYS = 400;

// Datatype prefixes. A file matches when its basename is exactly `<prefix>.<digits>.csv`,
// so com.samsung.shealth.exercise.extension.<ts>.csv etc. never match the exercise prefix.
const FILES = {
  exercise: ['com.samsung.shealth.exercise'],
  weight: ['com.samsung.health.weight'],
  sleep: ['com.samsung.shealth.sleep'],
  sleepStage: ['com.samsung.health.sleep_stage', 'com.samsung.shealth.sleep_stage'],
  steps: ['com.samsung.shealth.tracker.pedometer_day_summary'],
  heartRate: ['com.samsung.shealth.tracker.heart_rate'],
  hrv: ['com.samsung.health.hrv'],
  nutrition: ['com.samsung.health.nutrition'],
};

const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const FILE_RES = Object.fromEntries(Object.entries(FILES).map(([k, prefixes]) =>
  [k, prefixes.map(p => new RegExp(`^${escapeRe(p)}\\.\\d+\\.csv$`, 'i'))]));

function filesOf(entries, kind) {
  return entries.filter(e => FILE_RES[kind].some(re => re.test(basename(e.path))));
}

// ---------- CSV table helper ----------

const PREFIX_RE = /^com\.samsung\.s?health\.[\w.]+?\.(\w+)$/;

/** Header names lose their namespace: com.samsung.health.exercise.start_time -> start_time. */
function normHeader(h) {
  const s = String(h).trim();
  const m = PREFIX_RE.exec(s);
  return m ? m[1] : s;
}

/**
 * Parse a Samsung CSV. Line 1 is metadata ("com.samsung.health.weight,6311013,12"),
 * line 2 the header, data from line 3. Data rows carry a trailing comma, which is harmless
 * because columns are looked up by name.
 */
function samsungTable(text) {
  const rows = parseCsv(text, { delimiter: ',' });
  if (!rows.length) return null;
  let h = 0;
  const first = rows[0];
  if (rows.length > 1 && /^com\.samsung\./.test(first[0]) && first.length <= 4 &&
      first.slice(1).every(v => v === '' || /^\d+$/.test(v))) h = 1;
  const idx = new Map();
  rows[h].forEach((raw, i) => {
    const name = normHeader(raw);
    if (!name) return;
    if (!idx.has(name)) idx.set(name, []);
    idx.get(name).push(i);
  });
  return {
    rows: rows.slice(h + 1),
    has: name => idx.has(name),
    /** First non-empty value among the columns that carry this name. */
    get(row, name) {
      const cols = idx.get(name);
      if (!cols) return undefined;
      for (const i of cols) {
        const v = row[i];
        if (v != null && v !== '') return v;
      }
      return undefined;
    },
  };
}

async function loadTables(entries, kind, warnings) {
  const out = [];
  for (const e of filesOf(entries, kind)) {
    try {
      const t = samsungTable(await e.text());
      if (t) out.push(t);
    } catch (err) {
      warnings.push(`Could not read ${basename(e.path)}: ${err.message}`);
    }
  }
  return out;
}

// ---------- Exercise ----------

const CARDIO = {
  1001: 'Walking', 1002: 'Running', 11007: 'Cycling', 13001: 'Hiking', 14001: 'Swimming',
  15001: 'Step machine', 15003: 'Exercise bike', 15004: 'Rowing machine', 15005: 'Treadmill',
  15006: 'Elliptical',
};
const MOBILITY = { 9001: 'Pilates', 9002: 'Yoga', 10001: 'Stretching' };

export function exerciseKind(code, title) {
  if (CARDIO[code]) return { kind: 'cardio', activity: CARDIO[code] };
  if (code === 15002) return { kind: 'strength', activity: 'Weight machine' };
  if (code === 10007) return { kind: 'strength', activity: 'Circuit training' };
  if (code >= 10011 && code <= 10027) return { kind: 'strength', activity: 'Strength' };
  if (MOBILITY[code]) return { kind: 'mobility', activity: MOBILITY[code] };
  return { kind: 'other', activity: title || 'Other' };
}

function importExercise(tables, put) {
  for (const t of tables) {
    for (const row of t.rows) {
      const off = t.get(row, 'time_offset');
      const start = localTime(t.get(row, 'start_time'), off);
      if (!start) continue;
      const endUtc = utcMs(t.get(row, 'end_time'));
      let durMs = pos(t.get(row, 'duration'));
      if (durMs == null && endUtc != null && endUtc > start.utc) durMs = endUtc - start.utc;
      const code = num(t.get(row, 'exercise_type'));
      const title = (t.get(row, 'title') || '').trim();
      const { kind, activity } = exerciseKind(code ?? 0, title);
      const dist = pos(t.get(row, 'distance'));
      put(makeRecord({
        id: `workout:${SOURCE}:${start.minute}`,
        type: 'workout',
        date: start.date,
        source: SOURCE,
        data: {
          start: start.iso,
          durationMin: roundTo(durMs != null ? durMs / 60000 : null, 1),
          kind,
          activity,
          kcal: roundTo(pos(t.get(row, 'calorie')) ?? pos(t.get(row, 'total_calorie')), 0),
          avgHr: roundTo(pos(t.get(row, 'mean_heart_rate')), 0),
          maxHr: roundTo(pos(t.get(row, 'max_heart_rate')), 0),
          distanceKm: roundTo(dist != null ? dist / 1000 : null, 2),
        },
      }));
    }
  }
}

// ---------- Weight / body composition ----------

/** total_body_water may be kg (Samsung default) or already a percentage. */
function waterPct(tbw, weight) {
  if (tbw == null) return null;
  if (weight && tbw < weight) {
    const pct = (tbw / weight) * 100;
    if (pct >= 30 && pct <= 80) return pct;
  }
  if (tbw >= 30 && tbw <= 80) return tbw;
  return null;
}

function importWeight(tables, put) {
  for (const t of tables) {
    for (const row of t.rows) {
      const at = localTime(t.get(row, 'start_time'), t.get(row, 'time_offset'));
      const weightKg = pos(t.get(row, 'weight'));
      if (!at || weightKg == null) continue;
      const heightCm = pos(t.get(row, 'height'));
      put(makeRecord({
        id: `body:${SOURCE}:${at.date}T${at.hhmm}`,
        type: 'body',
        date: at.date,
        source: SOURCE,
        data: {
          weightKg: roundTo(weightKg, 2),
          bodyFatPct: roundTo(pos(t.get(row, 'body_fat')), 1),
          muscleKg: roundTo(pos(t.get(row, 'skeletal_muscle_mass')) ?? pos(t.get(row, 'muscle_mass')), 2),
          waterPct: roundTo(waterPct(pos(t.get(row, 'total_body_water')), weightKg), 1),
          bmrKcal: roundTo(pos(t.get(row, 'basal_metabolic_rate')), 0),
          visceral: roundTo(pos(t.get(row, 'vfa_level')), 1),
          bmi: heightCm && heightCm > 100 ? roundTo(weightKg / (heightCm / 100) ** 2, 1) : null,
          time: at.hhmm,
        },
      }));
    }
  }
}

// ---------- Sleep ----------

const STAGE = { 40001: 'awake', 40002: 'light', 40003: 'deep', 40004: 'rem' };

function importSleep(sleepTables, stageTables, put) {
  // Stage minutes per sleep session (sleep_id joins the session datauuid).
  const stages = new Map();
  for (const t of stageTables) {
    for (const row of t.rows) {
      const id = t.get(row, 'sleep_id');
      const kind = STAGE[num(t.get(row, 'stage'))];
      const s = utcMs(t.get(row, 'start_time'));
      const e = utcMs(t.get(row, 'end_time'));
      if (!id || !kind || s == null || e == null || e <= s) continue;
      if (!stages.has(id)) stages.set(id, { awake: 0, light: 0, deep: 0, rem: 0 });
      stages.get(id)[kind] += (e - s) / 60000;
    }
  }

  // Sessions grouped by wake date (local date of end_time); naps on the same date merge.
  const byDate = new Map();
  for (const t of sleepTables) {
    for (const row of t.rows) {
      const off = t.get(row, 'time_offset');
      const start = localTime(t.get(row, 'start_time'), off);
      const end = localTime(t.get(row, 'end_time'), off);
      if (!start || !end || end.utc <= start.utc) continue;
      const totalMin = (end.utc - start.utc) / 60000;
      const st = stages.get(t.get(row, 'datauuid'));
      const awake = st ? st.awake : null;
      let asleep;
      if (st && st.light + st.deep + st.rem > 0) asleep = st.light + st.deep + st.rem;
      else asleep = pos(t.get(row, 'sleep_duration')) ?? (totalMin - (awake || 0));
      const s = {
        start, end, totalMin, asleep, awake,
        deep: st ? st.deep : null, rem: st ? st.rem : null, light: st ? st.light : null,
        score: pos(t.get(row, 'sleep_score')), efficiency: pos(t.get(row, 'efficiency')),
      };
      if (!byDate.has(end.date)) byDate.set(end.date, []);
      byDate.get(end.date).push(s);
    }
  }

  const sumOf = (list, k) => {
    const v = list.map(x => x[k]).filter(x => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) : null;
  };
  for (const [date, list] of byDate) {
    // Score and efficiency belong to the main (longest) session.
    const main = list.reduce((a, b) => (b.totalMin > a.totalMin ? b : a));
    const first = list.reduce((a, b) => (b.start.utc < a.start.utc ? b : a));
    const last = list.reduce((a, b) => (b.end.utc > a.end.utc ? b : a));
    put(makeRecord({
      id: `sleep:${SOURCE}:${date}`,
      type: 'sleep',
      date,
      source: SOURCE,
      data: {
        start: first.start.iso,
        end: last.end.iso,
        totalMin: roundTo(sumOf(list, 'totalMin'), 0),
        asleepMin: roundTo(sumOf(list, 'asleep'), 0),
        deepMin: roundTo(sumOf(list, 'deep'), 0),
        remMin: roundTo(sumOf(list, 'rem'), 0),
        lightMin: roundTo(sumOf(list, 'light'), 0),
        awakeMin: roundTo(sumOf(list, 'awake'), 0),
        score: roundTo(main.score, 0),
        efficiency: roundTo(main.efficiency, 1),
      },
    }));
  }
}

// ---------- Daily: steps, resting HR, HRV ----------

/** day_time is epoch ms of UTC midnight (older) or a date string (newer exports). */
function dayTimeToDate(v) {
  if (v == null || v === '') return null;
  const s = String(v).trim();
  if (/^\d{9,}(\.\d+)?$/.test(s)) return timeParts(utcMs(s), true)?.date ?? null;
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  return m ? m[1] : null;
}

function collectSteps(tables, daily) {
  const best = new Map(); // date -> row values with the max step_count (several devices per day)
  for (const t of tables) {
    for (const row of t.rows) {
      const date = dayTimeToDate(t.get(row, 'day_time'));
      const steps = num(t.get(row, 'step_count'));
      if (!date || steps == null || steps < 0) continue;
      const prev = best.get(date);
      if (prev && prev.steps >= steps) continue;
      const dist = pos(t.get(row, 'distance'));
      const active = pos(t.get(row, 'active_time'));
      best.set(date, {
        steps,
        distanceKm: roundTo(dist != null ? dist / 1000 : null, 2),
        activeKcal: roundTo(pos(t.get(row, 'calorie')), 0),
        activeMin: roundTo(active != null ? active / 60000 : null, 0),
      });
    }
  }
  for (const [date, v] of best) Object.assign(daily(date), v);
}

/** Resting HR proxy: 5th percentile of the day's readings, only for days with >= 20 readings. */
function collectRestingHr(tables, daily) {
  const perDay = new Map();
  for (const t of tables) {
    for (const row of t.rows) {
      const hr = num(t.get(row, 'heart_rate'));
      if (hr == null || hr < 25 || hr > 230) continue;
      const at = localTime(t.get(row, 'start_time'), t.get(row, 'time_offset'));
      if (!at) continue;
      if (!perDay.has(at.date)) perDay.set(at.date, []);
      perDay.get(at.date).push(hr);
    }
  }
  for (const [date, vals] of perDay) {
    if (vals.length < 20) continue;
    vals.sort((a, b) => a - b);
    const p5 = vals[Math.max(0, Math.ceil(0.05 * vals.length) - 1)]; // nearest-rank
    daily(date).restingHr = Math.round(p5);
  }
}

async function collectHrv(entries, tables, daily, warnings) {
  // Index candidate JSON sidecars by file name once (an export has ~17k files).
  const byName = new Map();
  for (const e of entries) {
    if (!/\.json$/i.test(e.path)) continue;
    const name = basename(e.path);
    const prev = byName.get(name);
    // Prefer the documented location jsons/com.samsung.health.hrv/<c>/<file>.
    if (!prev || (!/com\.samsung\.health\.hrv/.test(prev.path) && /com\.samsung\.health\.hrv/.test(e.path))) {
      byName.set(name, e);
    }
  }

  const jobs = [];
  for (const t of tables) {
    for (const row of t.rows) {
      const file = (t.get(row, 'binning_data') || '').trim();
      const off = t.get(row, 'time_offset');
      const at = localTime(t.get(row, 'start_time'), off);
      if (file && at) jobs.push({ file: basename(file), off, date: at.date });
    }
  }
  if (!jobs.length) return;
  const latest = jobs.reduce((m, j) => (j.date > m ? j.date : m), jobs[0].date);
  const cutoff = addDays(latest, -HRV_DAYS);
  const recent = jobs.filter(j => j.date >= cutoff);

  let missing = 0, broken = 0;
  const perDay = new Map(); // date -> { night: [], all: [] }
  await mapLimit(recent, 8, async job => {
    const entry = byName.get(job.file);
    if (!entry) { missing++; return; }
    let arr;
    try {
      arr = JSON.parse(await entry.text());
    } catch {
      broken++;
      return;
    }
    if (!Array.isArray(arr)) { broken++; return; }
    for (const it of arr) {
      const rmssd = num(it?.rmssd);
      if (rmssd == null || rmssd <= 0 || rmssd > 400) continue;
      const at = localTime(it.start_time, job.off);
      if (!at) continue;
      if (!perDay.has(at.date)) perDay.set(at.date, { night: [], all: [] });
      const d = perDay.get(at.date);
      d.all.push(rmssd);
      if (at.hour >= 0 && at.hour < 7) d.night.push(rmssd);
    }
  });
  if (missing) warnings.push(`${missing} HRV detail file(s) referenced by the HRV CSV were not found`);
  if (broken) warnings.push(`${broken} HRV detail file(s) could not be parsed`);
  for (const [date, { night, all }] of perDay) {
    const vals = night.length ? night : all;
    daily(date).hrvMs = roundTo(vals.reduce((a, b) => a + b, 0) / vals.length, 1);
  }
}

// ---------- Nutrition ----------

const MEALS = { 100001: 'Breakfast', 100002: 'Lunch', 100003: 'Dinner', 100004: 'Snack', 100005: 'Snack', 100006: 'Snack' };

function importNutrition(tables, put) {
  const days = new Map();
  for (const t of tables) {
    for (const row of t.rows) {
      const at = localTime(t.get(row, 'start_time'), t.get(row, 'time_offset'));
      if (!at) continue;
      const v = {
        kcal: num(t.get(row, 'calorie')),
        proteinG: num(t.get(row, 'protein')),
        carbsG: num(t.get(row, 'carbohydrate')),
        fatG: num(t.get(row, 'total_fat')),
        fiberG: num(t.get(row, 'dietary_fiber')),
        sugarG: num(t.get(row, 'sugar')),
        sodiumMg: num(t.get(row, 'sodium')),
      };
      if (Object.values(v).every(x => x == null)) continue;
      if (!days.has(at.date)) days.set(at.date, { totals: {}, meals: [] });
      const d = days.get(at.date);
      for (const [k, x] of Object.entries(v)) if (x != null) d.totals[k] = (d.totals[k] || 0) + x;
      const title = (t.get(row, 'title') || '').trim();
      d.meals.push({
        name: title || MEALS[num(t.get(row, 'meal_type'))] || 'Meal',
        kcal: roundTo(v.kcal, 0),
        proteinG: roundTo(v.proteinG, 1),
        carbsG: roundTo(v.carbsG, 1),
        fatG: roundTo(v.fatG, 1),
      });
    }
  }
  for (const [date, { totals, meals }] of days) {
    put(makeRecord({
      id: `nutrition:${SOURCE}:${date}`,
      type: 'nutrition',
      date,
      source: SOURCE,
      data: {
        kcal: roundTo(totals.kcal, 0),
        proteinG: roundTo(totals.proteinG, 1),
        carbsG: roundTo(totals.carbsG, 1),
        fatG: roundTo(totals.fatG, 1),
        fiberG: roundTo(totals.fiberG, 1),
        sugarG: roundTo(totals.sugarG, 1),
        sodiumMg: roundTo(totals.sodiumMg, 0),
        meals: meals.map(m => Object.fromEntries(Object.entries(m).filter(([, x]) => x != null))),
      },
    }));
  }
}

// ---------- Entry point ----------

/**
 * Import a Samsung Health export.
 * @param {Array<{path:string,size:number,text:()=>Promise<string>,bytes:()=>Promise<Uint8Array>}>} entries
 * @returns {Promise<{records: object[], summary: {source:'samsung', counts:object, from:string|null, to:string|null, warnings:string[]}}>}
 */
export async function importSamsung(entries) {
  const warnings = [];
  const out = new Map(); // id -> record, last wins
  const put = r => out.set(r.id, r);

  const known = Object.keys(FILES).filter(k => filesOf(entries, k).length);
  if (!known.length) warnings.push('No supported Samsung Health CSV files found');

  importExercise(await loadTables(entries, 'exercise', warnings), put);
  importWeight(await loadTables(entries, 'weight', warnings), put);
  importSleep(await loadTables(entries, 'sleep', warnings), await loadTables(entries, 'sleepStage', warnings), put);
  importNutrition(await loadTables(entries, 'nutrition', warnings), put);

  // One daily record per date, built from steps + resting HR + HRV.
  const dailyMap = new Map();
  const daily = date => {
    if (!dailyMap.has(date)) dailyMap.set(date, {});
    return dailyMap.get(date);
  };
  collectSteps(await loadTables(entries, 'steps', warnings), daily);
  collectRestingHr(await loadTables(entries, 'heartRate', warnings), daily);
  await collectHrv(entries, await loadTables(entries, 'hrv', warnings), daily, warnings);
  for (const [date, data] of dailyMap) {
    const rec = makeRecord({ id: `daily:${SOURCE}:${date}`, type: 'daily', date, source: SOURCE, data });
    if (Object.keys(rec.data).length) put(rec);
  }

  const records = [...out.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { records, summary: buildSummary(SOURCE, records, warnings) };
}
