// Pure helpers. No DOM access here so everything is testable in Node.

export const DAY_MS = 86400000;

export function pad(n) { return String(n).padStart(2, '0'); }

/** Local YYYY-MM-DD for a Date (default: now). */
export function isoDate(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Parse YYYY-MM-DD as a local-midnight Date. */
export function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s, n) {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return isoDate(d);
}

/** Whole days from a to b (b - a), DST-safe. */
export function daysBetween(a, b) {
  return Math.round((Date.UTC(...ymd(b)) - Date.UTC(...ymd(a))) / DAY_MS);
}
function ymd(s) { const [y, m, d] = s.split('-').map(Number); return [y, m - 1, d]; }

/** Monday-based weekday 0..6 (0 = Monday). */
export function weekday(s) { return (parseDate(s).getDay() + 6) % 7; }

/** Monday of the week containing s. */
export function mondayOf(s) { return addDays(s, -weekday(s)); }

/** Next Monday on or after s. */
export function nextMonday(s) { const w = weekday(s); return w === 0 ? s : addDays(s, 7 - w); }

export function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }

export function round(x, dp = 0) {
  if (x == null || !Number.isFinite(x)) return null;
  const f = 10 ** dp;
  return Math.round(x * f) / f;
}

export function mean(arr) {
  const v = arr.filter(x => x != null && Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

export function sum(arr) { return arr.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0); }

/** Least-squares slope of y over x. Returns null with < 2 points. */
export function slope(points) {
  const p = points.filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  if (p.length < 2) return null;
  const mx = mean(p.map(q => q[0])), my = mean(p.map(q => q[1]));
  let num = 0, den = 0;
  for (const [x, y] of p) { num += (x - mx) * (y - my); den += (x - mx) ** 2; }
  return den === 0 ? null : num / den;
}

/** Number parse that accepts "1.234,5" and "1,234.5" and plain values. Returns null on junk. */
export function num(v) {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v).trim().replace(/\s/g, '');
  if (!s || s === '-' || /^n\/?a$/i.test(s)) return null;
  if (s.includes(',') && s.includes('.')) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (s.includes(',')) {
    s = s.replace(',', '.');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Deterministic small PRNG (mulberry32) so quests are stable per week on every device. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Epley estimated 1RM; reps > 12 get less reliable so we cap. */
export function e1rm(kg, reps) {
  if (!kg || !reps) return null;
  return kg * (1 + Math.min(reps, 12) / 30);
}

export function fmtNum(x, dp = 0) {
  if (x == null || !Number.isFinite(x)) return '-';
  return x.toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp });
}

export function fmtDate(s, opts = { day: 'numeric', month: 'short' }) {
  return parseDate(s).toLocaleDateString('en-GB', opts);
}

export function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}
