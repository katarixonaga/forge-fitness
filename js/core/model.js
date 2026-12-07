// Body + energy engine: weight trend, adaptive TDEE, calorie/protein targets,
// rate and muscle guards, readiness. Pure logic over records.

import { addDays, daysBetween, isoDate, mean, round, slope, clamp, parseDate } from './util.js';

const SOURCE_RANK = { manual: 0, app: 0, samsung: 1, zepp: 2, foodvisor: 2, gymscan: 1, csv: 3 };
const rank = (s) => SOURCE_RANK[s] ?? 5;

export function live(records) { return records.filter(r => !r.deleted); }
export function ofType(records, type) { return live(records).filter(r => r.type === type); }

/** One record per date for a type, picking the best-ranked source. */
export function perDay(records, type) {
  const m = new Map();
  for (const r of ofType(records, type)) {
    const cur = m.get(r.date);
    if (!cur || rank(r.source) < rank(cur.source)) m.set(r.date, r);
  }
  return m;
}

// ---------------------------------------------------------------- weight
/** Daily weigh-ins: the earliest reading of each day (morning weight), scans included. */
export function weightSeries(records) {
  const m = new Map();
  for (const r of live(records)) {
    if (r.type !== 'body' && r.type !== 'scan') continue;
    const kg = r.data?.weightKg;
    if (!Number.isFinite(kg) || kg < 30 || kg > 300 || !/^\d{4}-\d{2}-\d{2}$/.test(r.date || '')) continue;
    const t = r.data.time || (r.type === 'scan' ? '12:00' : '09:00');
    const cur = m.get(r.date);
    if (!cur || t < cur.t) m.set(r.date, { date: r.date, kg, t });
  }
  return [...m.values()].sort((a, b) => a.date.localeCompare(b.date)).map(({ date, kg }) => ({ date, kg }));
}

/** Exponentially smoothed trend (Hacker's Diet style, 10 % per day, gaps carried). */
export function weightTrend(series, alpha = 0.1) {
  if (!series.length) return [];
  const out = [];
  let t = series[0].kg;
  let prev = series[0].date;
  for (const p of series) {
    const gap = Math.max(1, daysBetween(prev, p.date));
    // Over a gap, apply the smoothing as if the missing days held the new value.
    const a = 1 - (1 - alpha) ** gap;
    t = out.length ? t + a * (p.kg - t) : p.kg;
    out.push({ date: p.date, kg: p.kg, trend: t });
    prev = p.date;
  }
  return out;
}

/** Trend value at (or right before) a date. */
export function trendAt(trend, date) {
  let v = null;
  for (const p of trend) { if (p.date <= date) v = p.trend; else break; }
  return v;
}

/** kg per week from a regression over the trend in the last `days` days (negative = losing). */
export function weeklyRate(trend, days = 21, today = isoDate()) {
  const from = addDays(today, -days);
  const pts = trend.filter(p => p.date >= from && p.date <= today).map(p => [daysBetween(from, p.date), p.trend]);
  if (pts.length < 4) return null;
  const s = slope(pts);
  return s == null ? null : s * 7;
}

// ---------------------------------------------------------------- body comp
export function scans(records) {
  return ofType(records, 'scan').sort((a, b) => a.date.localeCompare(b.date));
}

export function latestBodyFat(records) {
  const sc = scans(records).filter(s => Number.isFinite(s.data.bodyFatPct));
  if (sc.length) return { pct: sc[sc.length - 1].data.bodyFatPct, date: sc[sc.length - 1].date, src: 'scan' };
  const scale = ofType(records, 'body').filter(r => Number.isFinite(r.data.bodyFatPct)).sort((a, b) => a.date.localeCompare(b.date));
  // Home scales are noisy: average the last 7 readings.
  if (scale.length) {
    const last = scale.slice(-7);
    return { pct: round(mean(last.map(r => r.data.bodyFatPct)), 1), date: last[last.length - 1].date, src: 'scale' };
  }
  return null;
}

export function ageOn(settings, date = isoDate()) {
  return settings.birthYear ? parseDate(date).getFullYear() - settings.birthYear : 30;
}

export function bmr(settings, weightKg, records = []) {
  const sc = scans(records).filter(s => Number.isFinite(s.data.bmrKcal));
  const last = sc[sc.length - 1];
  // Scan BMR is measured at the scan weight; scale it with weight since then.
  if (last && last.data.weightKg) return last.data.bmrKcal * (0.6 + 0.4 * weightKg / last.data.weightKg);
  if (!settings.heightCm || !weightKg) return null;
  const s = settings.sex === 'female' ? -161 : 5;
  return 10 * weightKg + 6.25 * settings.heightCm - 5 * ageOn(settings) + s; // Mifflin-St Jeor
}

export function defaultGoalWeight(settings) {
  return settings.heightCm ? round(24 * (settings.heightCm / 100) ** 2, 1) : null;
}

/** Suggested weekly loss as % body weight: faster when there is more fat to lose. */
export function targetRatePct(bfPct, bmi, settings) {
  let r;
  if (bfPct != null) r = bfPct >= 25 ? 1.0 : bfPct >= 20 ? 0.8 : bfPct >= 15 ? 0.6 : 0.4;
  else r = bmi >= 30 ? 1.0 : bmi >= 27 ? 0.8 : bmi >= 25 ? 0.6 : 0.4;
  return Math.min(r, settings.maxLossPctPerWeek ?? 1.0);
}

/**
 * Adaptive energy model. Uses logged intake + trend change over the last 28 days
 * when enough food data exists, otherwise a formula estimate (BMR x 1.5).
 */
export function energy(records, settings, today = isoDate(), opts = {}) {
  const trend = opts.trend || weightTrend(weightSeries(records));
  const w = trendAt(trend, today) ?? settings.startWeightKg;
  if (!w) return null;
  const b = bmr(settings, w, records);
  const formula = b ? b * 1.5 : null;

  const from = addDays(today, -28);
  const food = [...perDay(records, 'nutrition').values()].filter(r => r.date > from && r.date <= today && Number.isFinite(r.data.kcal) && r.data.kcal > 500);
  let adaptive = null, confidence = 0;
  if (food.length >= 10) {
    const t0 = trendAt(trend, from), t1 = trendAt(trend, today);
    if (t0 != null && t1 != null) {
      const days = 28;
      adaptive = mean(food.map(r => r.data.kcal)) + ((t0 - t1) * 7700) / days;
      confidence = clamp(food.length / 21, 0, 1);
    }
  }
  const tdee = adaptive != null && formula != null ? adaptive * confidence + formula * (1 - confidence) : (adaptive ?? formula);
  if (!tdee) return null;

  const h = settings.heightCm ? settings.heightCm / 100 : null;
  const bmi = h ? w / (h * h) : null;
  const bf = latestBodyFat(records);
  const ratePct = targetRatePct(bf?.pct, bmi, settings);
  const goal = settings.goalWeightKg || defaultGoalWeight(settings) || w;
  const done = w <= goal + 0.3;
  const dietBreak = !!opts.dietBreak;

  let rateKg = done || dietBreak ? 0 : (ratePct / 100) * w;
  let deficit = Math.min(1000, (rateKg * 7700) / 7);
  const floor = Math.max(settings.sex === 'female' ? 1400 : 1800, (b || 0) * 0.9);
  let kcal = Math.max(floor, tdee - deficit);
  deficit = tdee - kcal;
  rateKg = (deficit * 7) / 7700;

  const proteinG = Math.round(((settings.proteinPerKgGoal || 2.0) * goal) / 5) * 5;
  const fatG = Math.round((0.7 * goal) / 5) * 5;
  const carbsG = Math.max(50, Math.round((kcal - proteinG * 4 - fatG * 9) / 4 / 5) * 5);

  const intake7 = mean([...perDay(records, 'nutrition').values()].filter(r => r.date > addDays(today, -7) && r.date <= today).map(r => r.data.kcal));
  const protein7 = mean([...perDay(records, 'nutrition').values()].filter(r => r.date > addDays(today, -7) && r.date <= today).map(r => r.data.proteinG));

  return {
    weight: w, bmi, bf, bmr: b, formula, adaptive, confidence, tdee,
    targetKcal: Math.round(kcal / 10) * 10, deficit: Math.round(deficit), targetRateKg: rateKg, targetRatePct: (rateKg / w) * 100,
    proteinG, fatG, carbsG, goal, done, dietBreak, intake7, protein7, foodDays: food.length,
  };
}

// ---------------------------------------------------------------- guards
/** Is the loss rate healthy? Returns { status, rate, ratePct, msg }. */
export function rateCheck(trend, en, today = isoDate()) {
  const rate = weeklyRate(trend, 21, today);
  if (rate == null || !en) return { status: 'unknown', msg: 'Weigh in most mornings for two weeks to unlock the trend.' };
  const pct = (-rate / en.weight) * 100;
  const tgt = en.targetRatePct;
  if (en.dietBreak) return { status: 'break', rate, ratePct: pct, msg: 'Diet-break week: eat at maintenance, holding weight is the win.' };
  if (pct > 1.25) return { status: 'fast', rate, ratePct: pct, msg: `Losing ${pct.toFixed(1)} % per week. Faster than muscle-safe: add ~200 kcal, mostly carbs around training.` };
  if (pct < 0.15) return { status: 'stalled', rate, ratePct: pct, msg: 'Trend is flat for 3 weeks. Look for one sneaky calorie source, do not slash intake.' };
  if (pct < tgt * 0.6) return { status: 'slow', rate, ratePct: pct, msg: `Losing ${pct.toFixed(2)} % per week, target ${tgt.toFixed(2)} %. Fine if training feels great; otherwise tighten one food habit.` };
  return { status: 'on', rate, ratePct: pct, msg: `On track: ${pct.toFixed(2)} % per week (${(-rate).toFixed(2)} kg).` };
}

/**
 * Muscle guard from scans: share of the weight lost that came from muscle.
 * BIA noise is ~1 kg, so we need two scans >= 4 weeks apart and >= 2 kg lost.
 */
export function muscleGuard(records) {
  const sc = scans(records).filter(s => Number.isFinite(s.data.muscleKg) && Number.isFinite(s.data.weightKg));
  if (sc.length < 2) return { status: 'unknown', msg: 'Two body scans 4+ weeks apart unlock the muscle guard.' };
  const last = sc[sc.length - 1];
  const ref = [...sc].reverse().find(s => daysBetween(s.date, last.date) >= 28);
  if (!ref) return { status: 'unknown', msg: 'Next scan at least 4 weeks after the previous one.' };
  const dW = ref.data.weightKg - last.data.weightKg;
  const dM = ref.data.muscleKg - last.data.muscleKg;
  const dF = (ref.data.bodyFatKg ?? null) != null && last.data.bodyFatKg != null ? ref.data.bodyFatKg - last.data.bodyFatKg : null;
  if (dW < 2) return { status: 'unknown', ref, last, dW, dM, dF, msg: 'Less than 2 kg lost between scans, too early to judge.' };
  const share = Math.max(0, dM) / dW;
  if (share > 0.35) return { status: 'warn', ref, last, dW, dM, dF, share, msg: `${Math.round(share * 100)} % of the loss shows as muscle. Slow the rate a bit, keep protein high, keep lifting heavy.` };
  return { status: 'good', ref, last, dW, dM, dF, share, msg: dM <= 0 ? 'Muscle held or gained while losing. Textbook.' : `Only ${Math.round(share * 100)} % of the loss is muscle (BIA noise range). Keep going.` };
}

/** ETA to goal at the current trend rate. */
export function goalEta(trend, en, today = isoDate()) {
  if (!en) return null;
  const rate = weeklyRate(trend, 28, today);
  const remaining = en.weight - en.goal;
  if (remaining <= 0) return { done: true };
  if (rate == null || rate >= -0.05) return { remaining, weeks: null };
  const weeks = remaining / -rate;
  return { remaining, weeks, date: addDays(today, Math.round(weeks * 7)) };
}

// ---------------------------------------------------------------- readiness
/** Readiness from last night's sleep, HRV and resting HR vs the 14-day baseline. */
export function readiness(records, today = isoDate()) {
  const daily = perDay(records, 'daily');
  const sleep = perDay(records, 'sleep');
  const base = (map, key, n = 14) => mean([...Array(n)].map((_, i) => map.get(addDays(today, -1 - i))?.data?.[key]));
  const pick = (map, key) => map.get(today)?.data?.[key] ?? map.get(addDays(today, -1))?.data?.[key] ?? null;

  const hrv = pick(daily, 'hrvMs'), hrvB = base(daily, 'hrvMs');
  const rhr = pick(daily, 'restingHr'), rhrB = base(daily, 'restingHr');
  const slp = sleep.get(today)?.data?.asleepMin ?? sleep.get(today)?.data?.totalMin ?? null;
  if (hrv == null && rhr == null && slp == null) return null;

  let score = 70; const why = [];
  if (hrv != null && hrvB) { const d = (hrv - hrvB) / hrvB; score += clamp(d * 100, -25, 15); why.push(`HRV ${Math.round(hrv)} ms (${d >= 0 ? '+' : ''}${Math.round(d * 100)} % vs 14 d)`); }
  if (rhr != null && rhrB) { const d = rhr - rhrB; score -= clamp(d * 4, -10, 20); why.push(`Resting HR ${Math.round(rhr)} (${d >= 0 ? '+' : ''}${Math.round(d)})`); }
  if (slp != null) { const h = slp / 60; score += clamp((h - 7) * 8, -25, 10); why.push(`Sleep ${Math.floor(h)}h${String(Math.round((h % 1) * 60)).padStart(2, '0')}`); }
  score = Math.round(clamp(score, 0, 100));
  const level = score >= 70 ? 'green' : score >= 45 ? 'amber' : 'red';
  const advice = level === 'green' ? 'Train as planned. Push the progression.'
    : level === 'amber' ? 'Train, but drop the last set of each exercise.'
    : 'Swap today for a zone-2 walk and an early night. It still counts.';
  return { score, level, why, advice };
}
