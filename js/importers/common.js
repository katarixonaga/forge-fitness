// Shared helpers for the importers. Pure functions, no DOM, testable in Node.

import { pad, num } from '../core/util.js';

/** Drop null / undefined / NaN / Infinity fields so records never carry junk. */
export function clean(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    if (typeof v === 'number' && !Number.isFinite(v)) continue;
    out[k] = v;
  }
  return out;
}

/** Build a record in the DATA_CONTRACT shape. */
export function makeRecord({ id, type, date, source, data, now = Date.now() }) {
  return { id, type, date, source, data: clean(data), updatedAt: now, deleted: false };
}

/** Summary block shared by all importers: counts per type plus the date range. */
export function buildSummary(source, records, warnings = [], extra = {}) {
  const counts = {};
  let from = null, to = null;
  for (const r of records) {
    counts[r.type] = (counts[r.type] || 0) + 1;
    if (!from || r.date < from) from = r.date;
    if (!to || r.date > to) to = r.date;
  }
  return { source, counts, from, to, warnings, ...extra };
}

/** Positive number or null (scales write 0 / 0.0 / "null" for "not measured"). */
export function pos(v) {
  const n = num(v);
  return n != null && n > 0 ? n : null;
}

/** Last path segment, works with / and \ separators. */
export function basename(path) {
  const s = String(path || '');
  return s.slice(Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\')) + 1);
}

export function roundTo(x, dp = 0) {
  if (x == null || !Number.isFinite(x)) return null;
  const f = 10 ** dp;
  return Math.round(x * f) / f;
}

/**
 * Split an epoch ms value into calendar parts.
 * utcFields = true reads the UTC getters (used after we shifted the value by an explicit offset),
 * otherwise the machine timezone is used.
 */
export function timeParts(ms, utcFields = false) {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return null;
  const y = utcFields ? d.getUTCFullYear() : d.getFullYear();
  const mo = (utcFields ? d.getUTCMonth() : d.getMonth()) + 1;
  const da = utcFields ? d.getUTCDate() : d.getDate();
  const h = utcFields ? d.getUTCHours() : d.getHours();
  const mi = utcFields ? d.getUTCMinutes() : d.getMinutes();
  const s = utcFields ? d.getUTCSeconds() : d.getSeconds();
  const date = `${y}-${pad(mo)}-${pad(da)}`;
  const hhmm = `${pad(h)}:${pad(mi)}`;
  return { date, hhmm, hour: h, minute: `${date}T${hhmm}`, iso: `${date}T${hhmm}:${pad(s)}` };
}

/** "UTC+0100", "UTC-05:00", "+0100", "GMT+1" -> offset in ms, or null. */
export function parseOffset(s) {
  if (s == null) return null;
  const m = /^(?:UTC|GMT)?\s*([+-])(\d{1,2}):?(\d{2})?$/i.exec(String(s).trim());
  if (!m) return null;
  const mins = Number(m[2]) * 60 + Number(m[3] || 0);
  return (m[1] === '-' ? -1 : 1) * mins * 60000;
}

const TS_RE = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3})\d*)?)?/;

/** UTC epoch ms from "YYYY-MM-DD HH:MM:SS.mmm" (taken as UTC) or an epoch number (s or ms). */
export function utcMs(v) {
  if (v == null) return null;
  const s = String(v).trim();
  if (!s) return null;
  if (/^\d{9,}(\.\d+)?$/.test(s)) {
    const n = Number(s);
    return n < 1e11 ? n * 1000 : n; // 10-digit values are epoch seconds
  }
  const m = TS_RE.exec(s);
  if (!m) return null;
  const ms = m[7] ? Number(m[7].padEnd(3, '0')) : 0;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0), ms);
  return Number.isFinite(t) ? t : null;
}

/**
 * Samsung style timestamp: UTC value plus a "UTC+0100" offset column.
 * Local time = UTC + offset; without an offset we fall back to the machine timezone.
 * Returns timeParts plus { utc } (the real instant) or null.
 */
export function localTime(value, offset) {
  const utc = utcMs(value);
  if (utc == null) return null;
  const off = parseOffset(offset);
  const parts = off == null ? timeParts(utc, false) : timeParts(utc + off, true);
  return parts && { ...parts, utc };
}

/** Run fn over items with at most `limit` promises in flight. */
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}
