// Supabase sync over plain fetch (Auth + PostgREST). No SDK, no build step.
// Login: email link (works with Supabase's default, locked template) or a
// 6-digit code when a custom template includes {{ .Token }}.

import { all, get, dirtyIds, clearDirty, applyRemote, subscribe, wipeLocal } from './db.js';

const CFG_KEY = 'forge.sb';
const SESSION_KEY = 'forge.session';
const CURSOR_KEY = 'forge.cursor';
const PENDING_KEY = 'forge.pendingLogin';
const PENDING_MAX_MS = 2 * 3600_000;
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
export function forgetConfig() { signOut(); localStorage.removeItem(CFG_KEY); localStorage.removeItem(PENDING_KEY); }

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

export function userId() { return session()?.user?.id || null; }

/**
 * Raw request to the private `photos` storage bucket. Bytes in, Response out.
 * Only ever carries encrypted photo files (see photos.js); RLS limits every
 * account to its own folder.
 */
export async function storageReq(method, objPath, body) {
  const c = config();
  if (!c || !session()) { const e = new Error('Sync is not set up.'); e.status = 0; throw e; }
  const path = method === 'GET' ? `/storage/v1/object/authenticated/photos/${objPath}` : `/storage/v1/object/photos/${objPath}`;
  const headers = { apikey: c.anonKey, Authorization: `Bearer ${await accessToken()}` };
  if (body) { headers['Content-Type'] = 'application/octet-stream'; headers['x-upsert'] = 'true'; }
  const res = await fetch(c.url + path, { method, headers, body });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`, code = null;
    try { const j = await res.json(); msg = j.message || j.error || msg; code = j.statusCode || null; } catch { /* not json */ }
    const e = new Error(msg); e.status = Number(code) || res.status; throw e;
  }
  return res;
}

/** Email the sign-in link (and code, if the template has one) and remember the request on this device. */
export async function sendCode(email) {
  const e = email.trim();
  const back = location.origin + location.pathname;
  await call(`/auth/v1/otp?redirect_to=${encodeURIComponent(back)}`, { method: 'POST', auth: false, body: { email: e, create_user: true } });
  localStorage.setItem(PENDING_KEY, JSON.stringify({ email: e, at: Date.now() }));
}

/** The email this device asked a sign-in for, if the request is still fresh. */
export function pendingLogin() {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING_KEY));
    if (p?.email && Date.now() - p.at < PENDING_MAX_MS) return p.email;
  } catch { /* fall through */ }
  localStorage.removeItem(PENDING_KEY);
  return '';
}
export function clearPendingLogin() { localStorage.removeItem(PENDING_KEY); }

export async function verifyCode(email, token) {
  const s = await call('/auth/v1/verify', { method: 'POST', auth: false, body: { type: 'email', email: email.trim(), token: token.trim() } });
  if (!s?.access_token) throw new Error('Login failed.');
  await adopt(toSession(s));
  return s.user;
}

/**
 * Finish a sign-in started by the email link. Supabase redirects back with the
 * session in the URL fragment (#access_token=...). Returns null when the URL is
 * not a sign-in callback, else { ok } or { error }. The fragment is always removed.
 * Only accepted when this device asked for it and the account email matches, so a
 * link someone else crafted can never switch (and wipe) this browser's account.
 */
export async function finishLinkSignIn() {
  const raw = location.hash.replace(/^#\/?/, '');
  if (!/(^|&)(access_token|error_code|error)=/.test(raw)) return null;
  const q = new URLSearchParams(raw);
  history.replaceState(null, '', location.pathname + location.search + '#/more');
  if (!q.get('access_token')) {
    const msg = q.get('error_description') || q.get('error') || 'Sign-in failed.';
    return { error: /expired|invalid/i.test(msg) ? 'That sign-in link has expired or was already used. Send a new one.' : msg };
  }
  if (!config()) return { error: 'Save the Supabase connection on this device first, then send a new link.' };
  const want = pendingLogin();
  if (!want) return { error: 'This device did not ask for that sign-in link. Send a new one from here, and open it in this browser.' };
  const user = await call('/auth/v1/user', { auth: false, headers: { Authorization: `Bearer ${q.get('access_token')}` } });
  if (!user?.id || String(user.email || '').toLowerCase() !== want.toLowerCase()) return { error: 'That link belongs to a different email. Send a new one.' };
  await adopt(toSession({ access_token: q.get('access_token'), refresh_token: q.get('refresh_token'), expires_in: Number(q.get('expires_in')) || 3600, user }));
  return { ok: true, email: user.email };
}

async function adopt(ns) {
  if (!ns.user?.id || !ns.refresh_token) throw new Error('Login failed.');
  // A different account on this browser: start clean so data never crosses accounts.
  const prevUid = localStorage.getItem('forge.uid');
  if (prevUid && prevUid !== ns.user.id) { localStorage.removeItem(CURSOR_KEY); await wipeLocal(); }
  localStorage.setItem('forge.uid', ns.user.id);
  saveSession(ns);
  clearPendingLogin();
  syncState.status = 'idle'; emit();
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
