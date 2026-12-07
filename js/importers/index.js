// Import router: takes the File objects from a file or folder picker and sends each one to
// the right importer. One bad file never stops the batch; its error lands in the result.

import { readZip } from './unzip.js';
import { importSamsung } from './samsung.js';
import { importZepp } from './zepp.js';
import { importNutritionCsv } from './nutrition.js';
import { basename } from './common.js';

export const HEALTH_CONNECT_MSG =
  'Health Connect export not supported yet, use the Samsung Health export (Samsung Health > Settings > Download personal data) instead.';

const ZEPP_RE = /(^|[\\/])BODY[\\/]|(^|[\\/])BODY_/;

/** Adapt a File (or any {name, size, text(), arrayBuffer()}) to the readZip entry shape. */
function fileEntry(file, path = file.webkitRelativePath || file.name) {
  return {
    path,
    size: file.size,
    text: () => file.text(),
    bytes: async () => new Uint8Array(await file.arrayBuffer()),
  };
}

/** Pick the importer for a set of archive / folder entries by their paths. */
async function routeEntries(entries) {
  if (entries.some(e => e.path.includes('com.samsung.'))) return importSamsung(entries);
  if (entries.some(e => ZEPP_RE.test(e.path))) return importZepp(entries);
  if (entries.some(e => e.path.includes('health_connect_export.db'))) throw new Error(HEALTH_CONNECT_MSG);
  throw new Error('No Samsung Health or Zepp Life data found in this archive / folder');
}

/** A single loose file (not part of a folder upload). */
async function importOne(file) {
  const name = file.name;
  const lower = name.toLowerCase();
  if (lower.endsWith('.zip')) return routeEntries(await readZip(file));
  if (lower.endsWith('.db')) {
    if (lower.includes('health_connect')) throw new Error(HEALTH_CONNECT_MSG);
    throw new Error(`${name}: database files are not supported`);
  }
  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    const text = await file.text();
    const entry = { path: name, size: file.size, text: async () => text, bytes: async () => new TextEncoder().encode(text) };
    if (lower.startsWith('com.samsung.')) return importSamsung([entry]);
    const head = text.slice(0, 2000).split(/\r?\n/, 1)[0];
    if (/fatRate|visceralFat/.test(head)) return importZepp([entry]);
    return importNutritionCsv(text, name);
  }
  throw new Error(`${name}: unsupported file type (expected .zip or .csv)`);
}

function failure(name, err) {
  const msg = err?.message || String(err);
  return { name, records: [], summary: { source: null, counts: {}, from: null, to: null, warnings: [msg] }, error: msg };
}

async function safe(name, fn) {
  try {
    const { records, summary } = await fn();
    return { name, records, summary };
  } catch (err) {
    return failure(name, err);
  }
}

/**
 * Import a batch of files.
 * @param {FileList|File[]} fileList files from <input type=file> (folder uploads carry webkitRelativePath)
 * @returns {Promise<Array<{name:string, records:object[], summary:object, error?:string}>>}
 */
export async function importFiles(fileList) {
  const files = Array.from(fileList || []);
  const results = [];

  // Folder uploads: group by top-level folder and route each group like an unpacked zip.
  const groups = new Map();
  const loose = [];
  for (const f of files) {
    const rel = f.webkitRelativePath || '';
    if (rel.includes('/')) {
      const top = rel.split('/')[0];
      if (!groups.has(top)) groups.set(top, []);
      groups.get(top).push(f);
    } else {
      loose.push(f);
    }
  }

  for (const [top, list] of groups) {
    const entries = list.map(f => fileEntry(f));
    const recognised = entries.some(e => e.path.includes('com.samsung.') || ZEPP_RE.test(e.path) ||
      e.path.includes('health_connect_export.db'));
    if (recognised) {
      results.push(await safe(top, () => routeEntries(entries)));
    } else {
      // A plain folder of CSV / zip files: treat each like a loose file.
      for (const f of list) results.push(await safe(basename(f.webkitRelativePath || f.name), () => importOne(f)));
    }
  }
  for (const f of loose) results.push(await safe(f.name, () => importOne(f)));
  return results;
}
