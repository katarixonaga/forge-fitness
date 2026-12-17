// Local-first record store: IndexedDB for persistence, an in-memory Map for
// instant reads, and a dirty set so sync knows what to push.

import { DEFAULT_SETTINGS } from './defaults.js';

const DB_NAME = 'forge';
const STORE = 'records';
const DIRTY_KEY = 'forge.dirty';

let db = null;
const cache = new Map();
const listeners = new Set();
let dirty = new Set(JSON.parse(localStorage.getItem(DIRTY_KEY) || '[]'));

function idb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx(mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const s = t.objectStore(STORE);
    fn(s);
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('IndexedDB transaction aborted'));
  });
}

export async function initStore() {
  db = await idb();
  await new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).getAll();
    req.onsuccess = () => { for (const r of req.result) cache.set(r.id, r); resolve(); };
    req.onerror = () => reject(req.error);
  });
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
}

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
let notifyTimer = null;
function notify(reason) {
  clearTimeout(notifyTimer);
  notifyTimer = setTimeout(() => listeners.forEach(fn => fn(reason)), 0);
}

function saveDirty() { localStorage.setItem(DIRTY_KEY, JSON.stringify([...dirty])); }
export function dirtyIds() { return [...dirty]; }
export function clearDirty(ids) { ids.forEach(id => dirty.delete(id)); saveDirty(); }

export function all() { return [...cache.values()]; }
export function get(id) { return cache.get(id) || null; }

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const TYPES = new Set(['body', 'scan', 'nutrition', 'daily', 'sleep', 'workout', 'settings', 'note', 'measure', 'vitals', 'photo']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Guard: a malformed record (bad date, unknown type) would break every chart on every device. */
export function validRecord(r) {
  return r && typeof r.id === 'string' && r.id.length > 0 && r.id.length < 200 && TYPES.has(r.type)
    && typeof r.date === 'string' && DATE_RE.test(r.date) && (r.deleted || (r.data && typeof r.data === 'object' && !Array.isArray(r.data)));
}

/** Upsert records made locally. Unchanged records are skipped, so re-imports cost nothing. */
export async function put(input, { silent = false } = {}) {
  const list = Array.isArray(input) ? input : [input];
  const now = Date.now();
  const changed = [];
  for (const r of list) {
    if (!validRecord(r)) { console.warn('FORGE: skipped invalid record', r?.id); continue; }
    const cur = cache.get(r.id);
    if (cur && !cur.deleted && !r.deleted && cur.type === r.type && cur.date === r.date && same(cur.data, r.data)) continue;
    const rec = { id: r.id, type: r.type, date: r.date, source: r.source || 'app', data: r.data || {}, updatedAt: now, deleted: !!r.deleted };
    cache.set(rec.id, rec);
    dirty.add(rec.id);
    changed.push(rec);
  }
  if (!changed.length) return 0;
  await tx('readwrite', s => changed.forEach(r => s.put(r)));
  saveDirty();
  notify(silent ? 'sync' : 'local'); // 'sync' = push soon without re-rendering
  return changed.length;
}

export async function remove(id) {
  const cur = cache.get(id);
  if (!cur) return;
  await put({ ...cur, deleted: true, data: {} });
}

/** Apply rows from the server (last-write-wins on updatedAt; local unsynced edits that are newer win). */
export async function applyRemote(rows) {
  const apply = [];
  for (const r of rows) {
    if (!validRecord(r)) continue;
    const cur = cache.get(r.id);
    // Same or older version than what we hold (includes the 1 s pull overlap): skip.
    if (cur && cur.updatedAt >= r.updatedAt) continue;
    cache.set(r.id, r);
    dirty.delete(r.id);
    apply.push(r);
  }
  if (apply.length) {
    await tx('readwrite', s => apply.forEach(r => s.put(r)));
    saveDirty();
    notify('remote');
  }
  return apply.length;
}

export async function wipeLocal() {
  cache.clear(); dirty.clear(); saveDirty();
  await tx('readwrite', s => s.clear());
  notify('wipe');
}

// ---------------------------------------------------------------- settings
export function settings() {
  const r = cache.get('settings');
  return { ...DEFAULT_SETTINGS, ...(r && !r.deleted ? r.data : {}) };
}

export async function saveSettings(patch) {
  const next = { ...settings(), ...patch };
  await put({ id: 'settings', type: 'settings', date: '1970-01-01', source: 'app', data: next });
  return next;
}

// ---------------------------------------------------------------- backup
export function exportJson() {
  return JSON.stringify({ app: 'forge', version: 1, exportedAt: new Date().toISOString(), records: all() }, null, 0);
}

/** Restore: keeps each record's own timestamp and only wins where the backup is newer. */
export async function importJson(text) {
  const obj = JSON.parse(text);
  if (obj.app !== 'forge' || !Array.isArray(obj.records)) throw new Error('Not a FORGE backup file.');
  const apply = [];
  for (const r of obj.records) {
    if (!validRecord(r) || !Number.isFinite(r.updatedAt)) continue;
    const cur = cache.get(r.id);
    if (cur && cur.updatedAt >= r.updatedAt) continue;
    const rec = { id: r.id, type: r.type, date: r.date, source: String(r.source || 'app'), data: r.data || {}, updatedAt: Math.min(r.updatedAt, Date.now()), deleted: !!r.deleted };
    cache.set(rec.id, rec); dirty.add(rec.id); apply.push(rec);
  }
  if (apply.length) { await tx('readwrite', s => apply.forEach(r => s.put(r))); saveDirty(); notify('local'); }
  return apply.length;
}
