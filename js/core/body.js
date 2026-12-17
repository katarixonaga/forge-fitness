// Body check-ins beyond the scale: tape measurements, blood pressure and
// progress-photo cadence. Pure functions, so they are easy to test.

import { live } from './model.js';
import { daysBetween, round } from './util.js';

/** Tape sites: key, label, how to measure. Waist comes first: it is the one that matters most. */
export const SITES = [
  ['waistCm', 'Waist', 'At the navel, relaxed, after a normal breath out'],
  ['neckCm', 'Neck', 'Just below the Adam\'s apple, tape slightly sloping down to the front'],
  ['chestCm', 'Chest', 'Across the nipples, arms down, after a normal breath out'],
  ['hipsCm', 'Hips', 'Widest point of the backside, feet together'],
  ['armCm', 'Upper arm', 'Right arm, relaxed, halfway between shoulder and elbow'],
  ['thighCm', 'Thigh', 'Right leg, standing, the widest part below the backside'],
];

export const TAPE_EVERY_DAYS = 7;
export const PHOTO_EVERY_DAYS = 28;
export const POSES = [['front', 'Front'], ['side', 'Side'], ['back', 'Back']];

const byDate = (a, b) => a.date.localeCompare(b.date);

/** Tape check-ins, oldest first. */
export function measures(records) {
  return live(records).filter(r => r.type === 'measure').sort(byDate);
}

/** First and latest value of one site, with the change. */
export function siteChange(list, key) {
  const has = list.filter(r => Number.isFinite(r.data[key]));
  if (!has.length) return null;
  const a = has[0], b = has[has.length - 1];
  return { first: a.data[key], firstDate: a.date, last: b.data[key], lastDate: b.date, delta: has.length > 1 ? round(b.data[key] - a.data[key], 1) : null };
}

/** Waist-to-height ratio. Under 0.5 is the simple health marker. */
export function waistToHeight(waistCm, heightCm) {
  return Number.isFinite(waistCm) && heightCm ? round(waistCm / heightCm, 2) : null;
}

/**
 * US Navy tape body-fat estimate for men (waist at the navel, neck, height, all cm).
 * Typically within 3 to 4 percentage points of a lab method; the trend is what counts.
 */
export function navyBodyFat({ waistCm, neckCm, heightCm, sex = 'male' }) {
  if (sex === 'female' || !(waistCm > 0 && neckCm > 0 && heightCm > 0) || waistCm <= neckCm) return null;
  const inch = (cm) => cm / 2.54;
  const bf = 86.010 * Math.log10(inch(waistCm) - inch(neckCm)) - 70.041 * Math.log10(inch(heightCm)) + 36.76;
  return Number.isFinite(bf) && bf > 2 && bf < 60 ? round(bf, 1) : null;
}

// ---------------------------------------------------------------- blood pressure
/** Readings, oldest first. One record per morning. */
export function bpReadings(records) {
  return live(records).filter(r => r.type === 'vitals' && Number.isFinite(r.data.sys) && Number.isFinite(r.data.dia)).sort(byDate);
}

/** Average of up to two readings taken a minute apart (the home measuring rule). */
export function averageReadings(rs) {
  const ok = rs.filter(r => Number.isFinite(r.sys) && Number.isFinite(r.dia));
  if (!ok.length) return null;
  const m = (k) => Math.round(ok.reduce((a, r) => a + r[k], 0) / ok.length);
  const pulses = ok.filter(r => Number.isFinite(r.pulse));
  return { sys: m('sys'), dia: m('dia'), pulse: pulses.length ? Math.round(pulses.reduce((a, r) => a + r.pulse, 0) / pulses.length) : null, n: ok.length };
}

/**
 * Category for a home-measured average, after the 2024 ESC guideline
 * (home thresholds: hypertension from 135/85, elevated from 120/70).
 * Not a diagnosis: it tells you when a GP visit is worth it.
 */
export function bpCategory(sys, dia) {
  if (!Number.isFinite(sys) || !Number.isFinite(dia)) return null;
  if (sys >= 180 || dia >= 110) return { key: 'severe', label: 'Very high', cls: 'bad' };
  if (sys >= 135 || dia >= 85) return { key: 'high', label: 'High', cls: 'bad' };
  if (sys >= 120 || dia >= 70) return { key: 'elevated', label: 'Elevated', cls: 'warn' };
  return { key: 'normal', label: 'Normal', cls: 'good' };
}

/** Mean of the readings in the 7 days up to `today`, the number that counts for home blood pressure. */
export function bpWeek(records, today) {
  const rs = bpReadings(records).filter(r => r.date <= today && daysBetween(r.date, today) < 7);
  if (!rs.length) return null;
  const avg = averageReadings(rs.map(r => r.data));
  return { ...avg, days: rs.length, cat: bpCategory(avg.sys, avg.dia) };
}

// ---------------------------------------------------------------- photos
/** Photo sets (one per date), oldest first: { date, poses: { front: rec, side: rec, back: rec } }. */
export function photoSets(records) {
  const map = new Map();
  for (const r of live(records)) {
    if (r.type !== 'photo' || !r.data?.key || !r.data?.pose) continue;
    if (!map.has(r.date)) map.set(r.date, { date: r.date, poses: {} });
    map.get(r.date).poses[r.data.pose] = r;
  }
  return [...map.values()].sort(byDate);
}

/** What is due today: the weekly tape check and the monthly photos. A first one is always due. */
export function checkinsDue(records, today) {
  const m = measures(records).filter(r => Number.isFinite(r.data.waistCm));
  const lastTape = m.length ? m[m.length - 1].date : null;
  const sets = photoSets(records);
  const lastPhoto = sets.length ? sets[sets.length - 1].date : null;
  const age = (d) => (d ? daysBetween(d, today) : null);
  return {
    tape: !lastTape || age(lastTape) >= TAPE_EVERY_DAYS, lastTape, tapeAge: age(lastTape),
    photos: !lastPhoto || age(lastPhoto) >= PHOTO_EVERY_DAYS, lastPhoto, photoAge: age(lastPhoto),
  };
}
