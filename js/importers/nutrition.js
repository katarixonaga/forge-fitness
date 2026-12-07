// Generic food-log CSV importer (Foodvisor has no documented export format, so columns are
// detected by header name in English, German and French). Rows are summed per local date.

import { num } from '../core/util.js';
import { parseCsv } from './csv.js';
import { makeRecord, buildSummary, roundTo, timeParts } from './common.js';

/** lowercase, ß -> ss, accents stripped. */
function fold(h) {
  return String(h ?? '').toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
}
/** Column base name: unit in brackets removed, non-alphanumerics -> "_". "Protéines (g)" -> "proteines". */
function base(h) {
  return fold(h).replace(/[([].*$/, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}
/** Tokens of the full header including the unit, for kJ / gram detection. */
function tokens(h) {
  return fold(h).split(/[^a-z0-9]+/).filter(Boolean);
}

const ALIASES = {
  date: ['date', 'datum', 'jour', 'day', 'start_time', 'datetime', 'date_time', 'timestamp', 'time'],
  kcal: ['calories', 'kcal', 'calorie', 'energy', 'energie', 'kalorien', 'brennwert', 'energy_kcal'],
  proteinG: ['protein', 'proteins', 'eiweiss', 'proteine', 'proteines'],
  carbsG: ['carbs', 'carb', 'carbohydrate', 'carbohydrates', 'kohlenhydrate', 'glucides'],
  fatG: ['fat', 'total_fat', 'fats', 'fett', 'lipides', 'matieres_grasses'],
  fiberG: ['fiber', 'fibre', 'fibers', 'fibres', 'dietary_fiber', 'ballaststoffe'],
  sugarG: ['sugar', 'sugars', 'zucker', 'sucres', 'sucre'],
  sodiumMg: ['sodium', 'natrium'],
  meal: ['meal', 'meal_type', 'meal_name', 'mahlzeit', 'repas'],
};
// Sub-measures that must not be mistaken for the main nutrient on a loose (token) match.
const EXCLUDE = /satur|trans|mono|poly|gesatt|burn|goal|target|ziel|objectif|from_fat|alcohol|added|net_/;

/** Index of the column for one field, or -1. Exact base match first, then whole-token match. */
function findCols(bases, aliases, used) {
  const hits = [];
  for (const a of aliases) {
    bases.forEach((b, i) => { if (!used.has(i) && b === a && !hits.includes(i)) hits.push(i); });
  }
  for (const a of aliases) {
    bases.forEach((b, i) => {
      if (used.has(i) || hits.includes(i) || EXCLUDE.test(b)) return;
      if (`_${b}_`.includes(`_${a}_`)) hits.push(i);
    });
  }
  return hits;
}

function detectColumns(header) {
  const bases = header.map(base);
  const used = new Set();
  const cols = {};
  const take = (field, pick = hits => hits[0]) => {
    const hits = findCols(bases, ALIASES[field], used);
    const i = hits.length ? pick(hits) : undefined;
    if (i != null) { cols[field] = i; used.add(i); }
  };
  take('date');
  // Prefer a kcal column over a kJ one when both exist.
  take('kcal', hits => hits.find(i => !isKj(header[i])) ?? hits[0]);
  for (const f of ['proteinG', 'carbsG', 'fatG', 'fiberG', 'sugarG', 'sodiumMg', 'meal']) take(f);
  return cols;
}

function isKj(h) {
  const t = tokens(h);
  return t.includes('kj') || t.some(x => x.startsWith('kilojoule'));
}

// ---------- dates ----------

const ISO_TZ = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*(Z|[+-]\d{2}:?\d{2})$/i;

/** Parse one date cell into a pending result; slash dates stay ambiguous until the whole file is seen. */
function parseDateCell(v) {
  const s = String(v ?? '').trim();
  if (!s) return null;
  // ISO with an explicit zone: convert to the machine-local date.
  if (ISO_TZ.test(s)) {
    const d = new Date(s.replace(' ', 'T').replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
    return Number.isNaN(d.getTime()) ? null : { date: timeParts(d.getTime()).date };
  }
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:$|[T\s])/.exec(s);
  if (m) return { ymd: [+m[1], +m[2], +m[3]] };
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})(?:$|[\s,T])/.exec(s);
  if (m) return { ymd: [year(m[3]), +m[2], +m[1]] };
  m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})(?:$|[\s,T])/.exec(s);
  if (m) return { slash: [+m[1], +m[2], year(m[3])] };
  return null;
}
function year(s) { return s.length === 2 ? 2000 + Number(s) : Number(s); }

function ymdToIso([y, mo, d]) {
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null;
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCMonth() !== mo - 1) return null; // 31.02. etc.
  return t.toISOString().slice(0, 10);
}

/** Decide DD/MM vs MM/DD for all slash dates of a file. */
function slashOrder(list, warnings) {
  if (!list.length) return 'dmy';
  if (list.some(([a]) => a > 12)) return 'dmy';
  if (list.some(([, b]) => b > 12)) return 'mdy';
  // Fully ambiguous: choose the reading whose dates are closest together (a food log is
  // usually a run of consecutive days); a tie goes to DD/MM (European default).
  const span = order => {
    const ts = list.map(([a, b, y]) => (order === 'dmy' ? Date.UTC(y, b - 1, a) : Date.UTC(y, a - 1, b)));
    return Math.max(...ts) - Math.min(...ts);
  };
  const order = span('mdy') < span('dmy') ? 'mdy' : 'dmy';
  warnings.push(`Ambiguous dates (all day and month values <= 12), read as ${order === 'dmy' ? 'DD/MM/YYYY' : 'MM/DD/YYYY'}`);
  return order;
}

// ---------- main ----------

/**
 * Import an unknown-format food log CSV.
 * @param {string} text CSV content
 * @param {string} filename used in messages and the summary
 * @param {string} [source='foodvisor']
 * @returns {{records: object[], summary: object}}
 */
export function importNutritionCsv(text, filename, source = 'foodvisor') {
  const rows = parseCsv(text);
  if (!rows.length) throw new Error(`${filename}: file is empty`);

  // The header is usually row 0, but allow a few preamble lines (title, export date, ...).
  let h = -1, cols = null;
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const c = detectColumns(rows[i]);
    if (c.date != null && c.kcal != null) { h = i; cols = c; break; }
  }
  if (h < 0) {
    const c = detectColumns(rows[0]);
    const missing = [c.date == null && 'date', c.kcal == null && 'calories'].filter(Boolean).join(' and ');
    throw new Error(`${filename}: could not find a ${missing} column. Headers seen: ${rows[0].map(x => x.trim()).join(', ')}`);
  }
  const header = rows[h];
  const warnings = [];
  const kcalFactor = isKj(header[cols.kcal]) ? 1 / 4.184 : 1;
  const sodiumFactor = cols.sodiumMg != null && tokens(header[cols.sodiumMg]).includes('g') &&
    !tokens(header[cols.sodiumMg]).includes('mg') ? 1000 : 1;

  // Pass 1: parse dates (slash dates need the whole file to decide the order).
  const data = rows.slice(h + 1);
  const parsed = data.map(r => parseDateCell(r[cols.date]));
  const order = slashOrder(parsed.filter(p => p?.slash).map(p => p.slash), warnings);

  const fields = ['kcal', 'proteinG', 'carbsG', 'fatG', 'fiberG', 'sugarG', 'sodiumMg'];
  const days = new Map();
  let badDates = 0;
  data.forEach((row, k) => {
    const p = parsed[k];
    let date = null;
    if (p?.date) date = p.date;
    else if (p?.ymd) date = ymdToIso(p.ymd);
    else if (p?.slash) {
      const [a, b, y] = p.slash;
      date = ymdToIso(order === 'dmy' ? [y, b, a] : [y, a, b]);
    }
    const vals = {};
    for (const f of fields) {
      if (cols[f] == null) continue;
      let v = num(row[cols[f]]);
      if (v == null) continue;
      if (f === 'kcal') v *= kcalFactor;
      if (f === 'sodiumMg') v *= sodiumFactor;
      vals[f] = v;
    }
    if (!Object.keys(vals).length) return; // blank or summary row without numbers
    if (!date) { badDates++; return; }
    if (!days.has(date)) days.set(date, { totals: {}, meals: new Map() });
    const d = days.get(date);
    for (const [f, v] of Object.entries(vals)) d.totals[f] = (d.totals[f] || 0) + v;
    if (cols.meal != null) {
      const name = String(row[cols.meal] ?? '').trim() || 'Other';
      if (!d.meals.has(name)) d.meals.set(name, {});
      const m = d.meals.get(name);
      for (const f of ['kcal', 'proteinG', 'carbsG', 'fatG']) if (vals[f] != null) m[f] = (m[f] || 0) + vals[f];
    }
  });
  if (badDates) warnings.push(`${badDates} row(s) skipped because the date could not be read`);

  const records = [...days.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([date, { totals, meals }]) => makeRecord({
      id: `nutrition:${source}:${date}`,
      type: 'nutrition',
      date,
      source,
      data: {
        kcal: roundTo(totals.kcal, 0),
        proteinG: roundTo(totals.proteinG, 1),
        carbsG: roundTo(totals.carbsG, 1),
        fatG: roundTo(totals.fatG, 1),
        fiberG: roundTo(totals.fiberG, 1),
        sugarG: roundTo(totals.sugarG, 1),
        sodiumMg: roundTo(totals.sodiumMg, 0),
        meals: meals.size ? [...meals].map(([name, m]) => ({
          name,
          ...Object.fromEntries(Object.entries({
            kcal: roundTo(m.kcal, 0), proteinG: roundTo(m.proteinG, 1),
            carbsG: roundTo(m.carbsG, 1), fatG: roundTo(m.fatG, 1),
          }).filter(([, x]) => x != null)),
        })) : null,
      },
    }));

  if (!records.length) warnings.push(`${filename}: no rows with a readable date and values`);
  const columns = Object.fromEntries(Object.entries(cols).map(([f, i]) => [f, header[i].trim()]));
  return { records, summary: buildSummary(source, records, warnings, { file: filename, columns }) };
}
