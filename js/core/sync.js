// Supabase sync over plain fetch (Auth + PostgREST). No SDK, no build step.
// Login: 6-digit email code (works inside an installed PWA, unlike magic links).

import { all, get, dirtyIds, clearDirty, applyRemote, subscribe, wipeLocal } from './db.js';

const CFG_KEY = 'forge.sb';
const SESSION_KEY = 'forge.session';
const CURSOR_KEY = 'forge.cursor';
const BATCH = 400;

export const syncState = { status: 'off', lastSync: Number(localStorage.getItem('forge.lastSync')) || null, error: null, busy: false };
const listeners = new Set();
export function onSync(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit() { listeners.forEach(fn => fn(syncState)); }

export function config() { try { return JSON.parse(localStorage.getItem(CFG_KEY)) || null; } catch { return null; } }
export function setConfig(url, anonKey) {
  const u = String(url || '').trim().replace(/\/+$/, '');
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(u)) throw new Error('Project URL should look like https://abcd1234.supabase.co');
  if (!/^ey[\w-]+\.[\w-]+\.[\w-]+$|^sb_publishable_[\w-]+$/.test(String(anonKey || '').trim())) throw new Error('That does not look like the anon / publishable key.');
  localStorage.setItem(CFG_KEY, JSON.stringify({ url: u, anonKey: anonKey.trim() }));
}
export function session() { try { return JSON.parse(localStorage.getItem(SESSION_KEY)) || null; } catch { return null; } }
function saveSession(s) { localStorage.setItem(SESSION_KEY, JSON.stringify(s)); }
export function signOut() { localStorage.removeItem(SESSION_KEY); localStorage.removeItem(CURSOR_KEY); syncState.status = 'off'; emit(); }
export function forgetConfig() { signOut(); localStorage.removeItem(CFG_KEY); }

async function call(path, { method = 'GET', body, auth = true, headers = {} } = {}) {
  const c = config();
  if (!c) throw new Error('Sync is not set up.');
  const h = { apikey: c.anonKey, 'Content-Type': 'application/json', ...headers };
  if (auth) h.Authorization = `Bearer ${await accessToken()}`;
  const res = await fetch(c.url + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  const data = text ? (() => { try { return JSON.parse(text); } catch { return text; } })() : null;
  if (!res.ok) {
    const msg = data?.msg || data?.message || data?.error_description || data?.error || `HTTP ${res.status}`;
    const err = new Error(msg); err.status = res.status; throw err;
  }
  return data;
}

export async function sendCode(email) {
  await call('/auth/v1/otp', { method: 'POST', auth: false, body: { email: email.trim(), create_user: true } });
}

export async function verifyCode(email, token) {
  const s = await call('/auth/v1/verify', { method: 'POST', auth: false, body: { type: 'email', email: email.trim(), token: token.trim() } });
  if (!s?.access_token) throw new Error('Login failed.');
  const ns = toSession(s);
  // A different account on this browser: start clean so data never crosses accounts.
  const prevUid = localStorage.getItem('forge.uid');
  if (prevUid && prevUid !== ns.user.id) { localStorage.removeItem(CURSOR_KEY); await wipeLocal(); }
  localStorage.setItem('forge.uid', ns.user.id);
  saveSession(ns);
  syncState.status = 'idle'; emit();
  return s.user;
}

function toSession(s) {
  return { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: Date.now() + (s.expires_in || 3600) * 1000, user: { id: s.user?.id, email: s.user?.email } };
}

let refreshing = null;
async function accessToken() {
  const s = session();
  if (!s) throw new Error('Not signed in.');
  if (s.expires_at - Date.now() > 60_000) return s.access_token;
  if (!refreshing) {
    refreshing = call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', auth: false, body: { refresh_token: s.refresh_token } })
      .then(n => { const ns = toSession({ ...n, user: n.user || s.user }); saveSession(ns); return ns.access_token; })
      .catch(e => { if (e.status === 400 || e.status === 401) signOut(); throw e; })
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}

const toRow = (r, uid) => ({ user_id: uid, id: r.id, type: r.type, date: r.date, source: r.source, data: r.data, updated_at: r.updatedAt, deleted: !!r.deleted });
const fromRow = (r) => ({ id: r.id, type: r.type, date: r.date, source: r.source, data: r.data || {}, updatedAt: Number(r.updated_at), deleted: !!r.deleted });

/** Push dirty records, then pull everything the server changed since the last cursor. */
export async function syncNow() {
  if (!config() || !session() || syncState.busy) return;
  if (!navigator.onLine) { syncState.status = 'offline'; emit(); return; }
  syncState.busy = true; syncState.status = 'syncing'; syncState.error = null; emit();
  try {
    const uid = session().user.id;
    // push: snapshot each record's version, so an edit made while the request
    // is in flight stays dirty and goes out on the next round.
    const ids = dirtyIds();
    for (let i = 0; i < ids.length; i += BATCH) {
      const chunk = ids.slice(i, i + BATCH).map(get).filter(Boolean);
      if (!chunk.length) { clearDirty(ids.slice(i, i + BATCH)); continue; }
      const pushed = new Map(chunk.map(r => [r.id, r.updatedAt]));
      // return=representation: when the server kept a newer version (last-write-wins
      // lost), we get that version back and adopt it instead of diverging.
      const back = await call('/rest/v1/records?on_conflict=user_id,id', {
        method: 'POST', body: chunk.map(r => toRow(r, uid)),
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      });
      clearDirty([...pushed].filter(([id, v]) => get(id)?.updatedAt === v).map(([id]) => id));
      if (Array.isArray(back)) await applyRemote(back.map(fromRow).filter(r => r.updatedAt > (pushed.get(r.id) ?? Infinity)));
    }
    // pull: 1 s overlap only on the first page (guards late commits); later pages
    // continue strictly after the last row so big imports can never stall paging.
    let cursor = localStorage.getItem(CURSOR_KEY) || '1970-01-01T00:00:00Z';
    let since = new Date(new Date(cursor).getTime() - 1000).toISOString();
    for (let page = 0; page < 500; page++) {
      const rows = await call(`/rest/v1/records?select=*&server_ts=gt.${encodeURIComponent(since)}&order=server_ts.asc&limit=1000`);
      if (!rows.length) break;
      await applyRemote(rows.map(fromRow));
      cursor = rows[rows.length - 1].server_ts;
      localStorage.setItem(CURSOR_KEY, cursor);
      if (rows.length < 1000) break;
      since = cursor;
    }
    syncState.lastSync = Date.now();
    localStorage.setItem('forge.lastSync', String(syncState.lastSync));
    syncState.status = 'idle';
  } catch (e) {
    syncState.error = e.message;
    syncState.status = e.status === 401 ? 'off' : 'error';
  } finally {
    syncState.busy = false; emit();
  }
  // Changes that arrived during this round (their timer fired while busy) go out now.
  if (syncState.status === 'idle' && dirtyIds().length && !syncAgain) { syncAgain = true; setTimeout(() => { syncAgain = false; syncNow(); }, 300); }
}
let syncAgain = false;

/** Auto sync: shortly after local changes, on focus, on reconnect, every 5 min. */
export function startAutoSync() {
  if (config() && session()) syncState.status = 'idle';
  let t = null;
  const soon = (ms = 2500) => { clearTimeout(t); t = setTimeout(syncNow, ms); };
  subscribe(reason => { if (reason === 'local' || reason === 'sync') soon(); });
  addEventListener('online', () => soon(200));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) soon(300); });
  setInterval(() => { if (!document.hidden) syncNow(); }, 5 * 60_000);
  soon(500);
}

export function localCount() { return all().length; }
