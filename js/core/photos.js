// Progress photos, encrypted on this device before they are stored or synced.
//
// - A passphrase is turned into an AES-GCM key with PBKDF2 (SHA-256, 600k rounds).
//   The key is kept on each unlocked device as a non-extractable CryptoKey; the
//   passphrase itself is never stored and never leaves the device.
// - Photos are shrunk and re-encoded to JPEG first (this also drops EXIF data such
//   as GPS position), then encrypted: file = [1 version byte][12 byte IV][ciphertext].
// - Encrypted files live in a local IndexedDB cache and, when sync is on, in the
//   private Supabase bucket `photos` under <user id>/<random key>. The server only
//   ever sees ciphertext. Metadata (date, pose, size) syncs as a normal record.
// - Salt and a check value live in their own record ('photo-crypto'), separate from
//   settings, so a settings save on an outdated device can never erase them.

import * as db from './db.js';
import { storageReq, userId, config, session, syncNow } from './sync.js';
import { uid } from './util.js';

const IDB_NAME = 'forge-photos', BLOBS = 'blobs', KEYS = 'keys';
const UP_KEY = 'forge.photoUp', DEL_KEY = 'forge.photoDel';
const ITER = 600000;
const CHECK_TEXT = 'forge-photo-check-v1';
const CRYPTO_ID = 'photo-crypto';
const MAX_SIDE = 1600;

export const photoSync = { pending: 0, error: null };

// ---------------------------------------------------------------- local store
let pdb = null;
function idb() {
  if (pdb) return pdb;
  pdb = new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains(BLOBS)) d.createObjectStore(BLOBS);
      if (!d.objectStoreNames.contains(KEYS)) d.createObjectStore(KEYS);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { pdb = null; reject(req.error); };
  });
  return pdb;
}
async function op(store, mode, fn) {
  const d = await idb();
  return new Promise((resolve, reject) => {
    const t = d.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => resolve(req?.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('IndexedDB transaction aborted'));
  });
}
const idbGet = (s, k) => op(s, 'readonly', st => st.get(k));
const idbPut = (s, k, v) => op(s, 'readwrite', st => st.put(v, k));
const idbDel = (s, k) => op(s, 'readwrite', st => st.delete(k));
const idbKeys = (s) => op(s, 'readonly', st => st.getAllKeys());

const readQ = (k) => { try { return new Set(JSON.parse(localStorage.getItem(k)) || []); } catch { return new Set(); } };
const writeQ = (k, set) => localStorage.setItem(k, JSON.stringify([...set]));
function queue(k, v) { const q = readQ(k); q.add(v); writeQ(k, q); }
function unqueue(k, v) { const q = readQ(k); q.delete(v); writeQ(k, q); }

// ---------------------------------------------------------------- crypto
const b64 = (u8) => { let s = ''; u8.forEach(b => { s += String.fromCharCode(b); }); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), ch => ch.charCodeAt(0));

async function derive(pass, salt, iter) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function seal(key, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
  const out = new Uint8Array(13 + ct.length);
  out[0] = 1; out.set(iv, 1); out.set(ct, 13);
  return out;
}
async function unseal(key, buf) {
  const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (u[0] !== 1) throw new Error('Unknown photo file format.');
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(1, 13) }, key, u.slice(13));
}

/** Salt and check value for this account, from the synced record or this device's copy. */
async function cryptoParams() {
  const r = db.get(CRYPTO_ID);
  if (r && !r.deleted && r.data?.salt) return r.data;
  const local = await idbGet(KEYS, 'params').catch(() => null);
  return local || null;
}

let keyCache = null; // { key, salt }
async function loadKey() {
  const cs = await cryptoParams();
  if (!cs) return null;
  if (keyCache && keyCache.salt === cs.salt) return keyCache.key;
  const rec = await idbGet(KEYS, 'photo').catch(() => null);
  if (rec && rec.salt === cs.salt) { keyCache = rec; return rec.key; }
  return null;
}
async function remember(key, cs) {
  keyCache = { key, salt: cs.salt };
  await idbPut(KEYS, 'photo', keyCache);
  await idbPut(KEYS, 'params', cs);
}

/** 'none' = no passphrase yet, 'locked' = passphrase exists but not entered on this device, 'unlocked'. */
export async function lockState() {
  if (!(await cryptoParams())) return 'none';
  return (await loadKey()) ? 'unlocked' : 'locked';
}

export async function setPassphrase(pass) {
  if (String(pass).length < 10) throw new Error('Use at least 10 characters. A few random words work well.');
  // Another device may have set one already: pull before deciding.
  if (config() && session()) await syncNow().catch(() => {});
  if (await cryptoParams()) throw new Error('A photo passphrase already exists. Enter it to unlock instead.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await derive(pass, salt, ITER);
  const cs = { v: 1, salt: b64(salt), iter: ITER, check: b64(await seal(key, new TextEncoder().encode(CHECK_TEXT))) };
  await db.put({ id: CRYPTO_ID, type: 'settings', date: '1970-01-01', source: 'app', data: cs });
  await remember(key, cs);
}

export async function unlock(pass) {
  const cs = await cryptoParams();
  if (!cs) throw new Error('No photo passphrase set yet.');
  const key = await derive(pass, unb64(cs.salt), cs.iter || ITER);
  let ok = false;
  try { ok = new TextDecoder().decode(await unseal(key, unb64(cs.check))) === CHECK_TEXT; } catch { ok = false; }
  if (!ok) throw new Error('Wrong passphrase.');
  await remember(key, cs);
}

/** Forget the key on this device (shared PC). The photos stay; the passphrase unlocks them again. */
export async function lock() {
  keyCache = null;
  await idbDel(KEYS, 'photo');
  urls.forEach(u => URL.revokeObjectURL(u)); urls.clear();
}

// ---------------------------------------------------------------- images
function loadImg(file) {
  return new Promise((resolve, reject) => {
    const u = URL.createObjectURL(file), img = new Image();
    img.onload = () => { URL.revokeObjectURL(u); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(u); reject(new Error('This image format cannot be read here. Use a JPEG or PNG.')); };
    img.src = u;
  });
}

/** Shrink to MAX_SIDE and re-encode as JPEG. Re-encoding drops EXIF (GPS, camera, time). */
async function prepare(file) {
  let src;
  try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { src = await loadImg(file); }
  const W = src.width, H = src.height;
  if (!W || !H) throw new Error('Could not read that image.');
  const sc = Math.min(1, MAX_SIDE / Math.max(W, H));
  const w = Math.round(W * sc), h = Math.round(H * sc);
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  cv.getContext('2d').drawImage(src, 0, 0, w, h);
  src.close?.();
  const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.85));
  if (!blob) throw new Error('Could not convert that image.');
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w, h };
}

// ---------------------------------------------------------------- photos
const urls = new Map(); // key -> object URL of the decrypted JPEG (this session only)

export async function savePhoto(date, pose, file) {
  const key = await loadKey();
  if (!key) throw new Error('Photos are locked on this device.');
  const { bytes, w, h } = await prepare(file);
  const sealed = await seal(key, bytes);
  const k = uid().replace(/[^a-zA-Z0-9-]/g, '');
  queue(UP_KEY, k); // before the file lands, so the cache tidy never sees it as an orphan
  await idbPut(BLOBS, k, sealed);
  const id = `photo:manual:${date}:${pose}`;
  const old = db.get(id);
  await db.put({ id, type: 'photo', date, source: 'manual', data: { pose, key: k, w, h, bytes: sealed.length } });
  if (old && !old.deleted && old.data?.key && old.data.key !== k) await forget(old.data.key);
  flushPhotos();
}

/** Drop one encrypted file here and on the server (queued if offline). */
export async function forget(k) {
  if (!k) return;
  unqueue(UP_KEY, k);
  queue(DEL_KEY, k);
  await idbDel(BLOBS, k).catch(() => {});
  if (urls.has(k)) { URL.revokeObjectURL(urls.get(k)); urls.delete(k); }
}

export async function deletePhoto(id) {
  const r = db.get(id);
  if (!r || r.deleted) return;
  await db.remove(id);
  await forget(r.data?.key);
  flushPhotos();
}

/** Object URL of the decrypted photo, or null when locked / not reachable. */
export async function photoUrl(rec) {
  const k = rec?.data?.key;
  if (!k) return null;
  if (urls.has(k)) return urls.get(k);
  const key = await loadKey();
  if (!key) return null;
  let blob = await idbGet(BLOBS, k).catch(() => null);
  if (!blob) {
    if (!config() || !session()) return null;
    const res = await storageReq('GET', `${userId()}/${k}`);
    blob = new Uint8Array(await res.arrayBuffer());
    await idbPut(BLOBS, k, blob).catch(() => {});
  }
  const plain = await unseal(key, blob);
  const u = URL.createObjectURL(new Blob([plain], { type: 'image/jpeg' }));
  urls.set(k, u);
  return u;
}

let flushing = null;
/** Upload new encrypted files, delete removed ones, and tidy the local cache. */
export function flushPhotos() {
  if (flushing) return flushing;
  flushing = (async () => {
    const up = readQ(UP_KEY), del = readQ(DEL_KEY);
    photoSync.pending = up.size;
    if (!config() || !session() || !navigator.onLine) return;
    const owner = userId();
    try {
      for (const k of up) {
        const blob = await idbGet(BLOBS, k).catch(() => null);
        if (blob) await storageReq('POST', `${owner}/${k}`, blob);
        unqueue(UP_KEY, k);
      }
      for (const k of del) {
        try { await storageReq('DELETE', `${owner}/${k}`); } catch (e) { if (e.status !== 404 && e.status !== 400) throw e; }
        unqueue(DEL_KEY, k);
      }
      photoSync.error = null;
    } catch (e) {
      photoSync.error = /bucket not found/i.test(e.message) || e.status === 404
        ? 'Photo storage is not set up yet: run supabase/photos.sql once (see SETUP.md).'
        : e.status === 403 || /row-level security|policy/i.test(e.message) ? 'Photo storage refused the upload: run supabase/photos.sql again (see SETUP.md).'
        : `Photo sync failed: ${e.message}`;
    }
    photoSync.pending = readQ(UP_KEY).size;
    // Cache tidy: encrypted files no live record points to (deleted on another device).
    try {
      const live = new Set(db.all().filter(r => r.type === 'photo' && !r.deleted).map(r => r.data?.key));
      const waiting = readQ(UP_KEY);
      for (const k of await idbKeys(BLOBS)) if (!live.has(k) && !waiting.has(k)) await idbDel(BLOBS, k);
    } catch { /* cache tidy is best effort */ }
  })().finally(() => { flushing = null; });
  return flushing;
}

/** Download the decrypted JPEG (for your own archive). */
export async function downloadPhoto(rec) {
  const u = await photoUrl(rec);
  if (!u) throw new Error('Unlock photos first.');
  const a = document.createElement('a');
  a.href = u; a.download = `forge-${rec.date}-${rec.data.pose}.jpg`; a.click();
}

/** Everything photo-related on this device (wipe / account switch). Server files stay. */
async function wipeDevice() {
  keyCache = null;
  urls.forEach(u => URL.revokeObjectURL(u)); urls.clear();
  localStorage.removeItem(UP_KEY); localStorage.removeItem(DEL_KEY);
  await op(BLOBS, 'readwrite', st => st.clear()).catch(() => {});
  await op(KEYS, 'readwrite', st => st.clear()).catch(() => {});
}
db.subscribe(reason => { if (reason === 'wipe') wipeDevice(); });
