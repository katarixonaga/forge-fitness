// Zepp Life (Mi Fit) export importer. Only the smart-scale data (BODY/BODY_<epochms>.csv) is used.

import { parseCsv } from './csv.js';
import { makeRecord, buildSummary, pos, basename, roundTo, timeParts, parseOffset } from './common.js';

const SOURCE = 'zepp';
const BODY_RE = /(^|[\\/])BODY[\\/][^\\/]*\.csv$|(^|[\\/])BODY_[^\\/]*\.csv$/i;
const OUTLIER = 0.25; // rows more than 25 % from the file median are another family member

/**
 * "2025-01-05 12:58:51+0000" (UTC) or an epoch value (s or ms) -> epoch ms.
 * Returns null on junk.
 */
function zeppMs(v) {
  if (v == null) return null;
  const s = String(v).trim();
  if (/^\d{9,}$/.test(s)) {
    const n = Number(s);
    return n < 1e11 ? n * 1000 : n;
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*(Z|[+-]\d{2}:?\d{2})?$/i.exec(s);
  if (!m) return null;
  const off = !m[7] || /z/i.test(m[7]) ? 0 : parseOffset(m[7]);
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) - (off || 0);
  return Number.isFinite(t) ? t : null;
}

function median(vals) {
  const a = [...vals].sort((x, y) => x - y);
  const mid = a.length >> 1;
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

function importBodyCsv(text, fileName, put, warnings) {
  const rows = parseCsv(text);
  if (rows.length < 2) return;
  const header = rows[0].map(h => h.trim());
  const col = name => header.findIndex(h => h.toLowerCase() === name.toLowerCase());
  const iTime = col('time') >= 0 ? col('time') : col('timestamp');
  const iWeight = col('weight');
  if (iTime < 0 || iWeight < 0) {
    warnings.push(`${fileName}: no time/weight column (headers: ${header.join(', ')})`);
    return;
  }
  const get = (row, name) => { const i = col(name); return i >= 0 ? row[i] : undefined; };

  const parsed = [];
  for (const row of rows.slice(1)) {
    const ms = zeppMs(row[iTime]);
    const weightKg = pos(row[iWeight]);
    if (ms == null || weightKg == null) continue;
    parsed.push({ ms, weightKg, row });
  }
  if (!parsed.length) return;

  const med = median(parsed.map(p => p.weightKg));
  const keep = parsed.filter(p => Math.abs(p.weightKg - med) / med <= OUTLIER);
  const dropped = parsed.length - keep.length;
  if (dropped) {
    warnings.push(`${fileName}: dropped ${dropped} reading(s) more than 25 % away from the median weight (${roundTo(med, 1)} kg), probably another person on the scale`);
  }

  for (const { ms, weightKg, row } of keep) {
    // No offset column in Zepp exports, so local time = machine timezone.
    const at = timeParts(ms, false);
    put(makeRecord({
      id: `body:${SOURCE}:${at.date}T${at.hhmm}`,
      type: 'body',
      date: at.date,
      source: SOURCE,
      data: {
        weightKg: roundTo(weightKg, 2),
        bmi: roundTo(pos(get(row, 'bmi')), 1),
        bodyFatPct: roundTo(pos(get(row, 'fatRate')), 1),
        waterPct: roundTo(pos(get(row, 'bodyWaterRate')), 1),
        boneKg: roundTo(pos(get(row, 'boneMass')), 2),
        bmrKcal: roundTo(pos(get(row, 'metabolism')), 0),
        muscleKg: roundTo(pos(get(row, 'muscleRate')), 2), // muscleRate is muscle MASS in kg
        visceral: roundTo(pos(get(row, 'visceralFat')), 1),
        time: at.hhmm,
      },
    }));
  }
}

/**
 * Import a Zepp Life export.
 * Entries matching BODY/BODY_*.csv are used; if none match (a loose CSV), every .csv entry is tried.
 * @param {Array<{path:string,text:()=>Promise<string>}>} entries
 * @returns {Promise<{records: object[], summary: object}>}
 */
export async function importZepp(entries) {
  const warnings = [];
  const out = new Map();
  const put = r => out.set(r.id, r);

  let files = entries.filter(e => BODY_RE.test(e.path));
  if (!files.length) files = entries.filter(e => /\.csv$/i.test(e.path));
  if (!files.length) warnings.push('No Zepp Life BODY CSV found (only scale data is imported)');

  for (const e of files) {
    try {
      importBodyCsv(await e.text(), basename(e.path), put, warnings);
    } catch (err) {
      warnings.push(`Could not read ${basename(e.path)}: ${err.message}`);
    }
  }
  const records = [...out.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { records, summary: buildSummary(SOURCE, records, warnings) };
}
