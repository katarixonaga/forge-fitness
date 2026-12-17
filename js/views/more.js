import * as db from '../core/db.js';
import * as sync from '../core/sync.js';
import { icon, esc, toast, sheet, formData } from '../ui.js';
import { fmtNum, num, fmtDate, isoDate, mondayOf, nextMonday } from '../core/util.js';
import { XP } from '../core/game.js';
import { defaultGoalWeight, live } from '../core/model.js';
import * as A from '../actions.js';
import { logTape, logBp, addPhotos } from '../checkins.js';
import { forget as forgetPhoto, flushPhotos } from '../core/photos.js';
import { importAny, resultsHtml, dropZone, wireDropZone, weightNear } from '../importflow.js';

let lastResults = null;

export function render(c) {
  const cfg = sync.config(), ses = sync.session(), st = sync.syncState;
  const pendingEmail = sync.pendingLogin();
  const counts = {};
  for (const r of live(c.recs)) { const k = `${r.type}|${r.source}`; counts[k] = (counts[k] || 0) + 1; }
  const s = c.s;

  return `<div class="stack">
    <h1>Data & settings</h1>

    <div class="card" id="import">
      <div class="row between"><h3>Import</h3><span class="chip">${icon('shield')} parsed on this device</span></div>
      ${dropZone()}
      <div id="import-out">${lastResults ? resultsHtml(lastResults) : ''}</div>
    </div>

    <div class="card">
      <h3>Log by hand</h3>
      <div class="grid g4" style="margin-top:10px">
        <button class="btn" data-act="weight">${icon('scale')} Weigh-in</button>
        <button class="btn" data-act="scan">${icon('scan')} Gym scan</button>
        <button class="btn" data-act="food">${icon('food')} Food day</button>
        <button class="btn" data-act="cardio">${icon('walk')} Cardio</button>
        <button class="btn" data-act="tape">${icon('target')} Tape check</button>
        <button class="btn" data-act="bp">${icon('heart')} Blood pressure</button>
        <button class="btn" data-act="photos">${icon('eye')} Photos</button>
      </div>
    </div>

    <div class="card" id="sync">
      <div class="row between"><h3>Cloud sync</h3><span class="chip ${st.status === 'idle' ? 'good' : st.status === 'error' ? 'bad' : ''}">${esc(cfg ? (ses ? st.status : 'signed out') : 'not set up')}</span></div>
      ${!cfg ? `
        <p class="small muted" style="margin-top:6px">Free Supabase project keeps phone and PC in sync. Steps are in SETUP.md in the repo (about 10 minutes, once).</p>
        <form class="stack" id="cfg-form" style="margin-top:10px">
          <label class="field">Project URL<input name="url" type="text" placeholder="https://xxxx.supabase.co" autocomplete="off" required></label>
          <label class="field">Publishable (anon) key<input name="key" type="text" placeholder="sb_publishable_... or eyJ..." autocomplete="off" required></label>
          <button class="btn primary">${icon('cloud')} Save connection</button>
        </form>`
      : !ses ? `
        <form class="stack" id="otp-form" style="margin-top:10px">
          <label class="field">Email<input name="email" type="email" autocomplete="email" value="${esc(pendingEmail)}" required></label>
          ${pendingEmail ? `<p class="small muted">Email sent. Open the <b style="color:var(--text)">sign-in link</b> on this device, in this browser. On the phone: long-press the link, copy it, and paste it into the browser that has FORGE.</p>
          <label class="field">Or the 6-digit code, if your email shows one<input name="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="10"></label>` : `<p class="small muted">You get a sign-in link by email. Open it on this device.</p>`}
          <div class="row wrap"><button class="btn primary" name="go">${pendingEmail ? 'Sign in with code' : 'Email me a sign-in link'}</button>${pendingEmail ? '<button class="btn ghost" type="button" id="resend">Send a new email</button>' : ''}</div>
        </form>
        <button class="btn sm ghost danger" id="forget" style="margin-top:8px">Remove connection</button>`
      : `
        <div class="small muted" style="margin-top:6px">Signed in as <b style="color:var(--text)">${esc(ses.user?.email || '')}</b>. ${st.lastSync ? `Last sync ${new Date(st.lastSync).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}.` : ''} ${db.dirtyIds().length ? `${db.dirtyIds().length} change(s) waiting.` : 'Everything synced.'}</div>
        ${st.error ? `<div class="small bad" style="margin-top:6px">${esc(st.error)}</div>` : ''}
        <div class="row wrap" style="margin-top:10px"><button class="btn primary" id="sync-now">${icon('refresh')} Sync now</button><button class="btn ghost" id="signout">Sign out</button></div>`}
    </div>

    <div class="card">
      <h3>Profile & plan</h3>
      <form class="stack" id="profile" style="margin-top:10px">
        <div class="grid g2">
          <label class="field">Name<input name="name" type="text" value="${esc(s.name)}" maxlength="40"></label>
          <label class="field">Start date (snaps to its Monday)<input name="startDate" type="date" value="${esc(s.startDate || '')}"></label>
          <label class="field">Height (cm)<input name="heightCm" type="number" inputmode="numeric" value="${esc(s.heightCm ?? '')}"></label>
          <label class="field">Birth year<input name="birthYear" type="number" inputmode="numeric" value="${esc(s.birthYear ?? '')}"></label>
          <label class="field">Start weight (kg)<input name="startWeightKg" type="number" step="0.1" inputmode="decimal" value="${esc(s.startWeightKg ?? '')}"></label>
          <label class="field">Goal weight (kg)<input name="goalWeightKg" type="number" step="0.1" inputmode="decimal" value="${esc(s.goalWeightKg ?? '')}" placeholder="${esc(defaultGoalWeight(s) ?? '')}"></label>
          <label class="field">Kettlebell (kg)<input name="kbKg" type="number" step="0.5" value="${esc(s.kbKg)}"></label>
          <label class="field">Home weeks<input name="homeWeeks" type="number" min="0" max="26" value="${esc(s.homeWeeks)}"></label>
          <label class="field">Step goal<input name="stepGoal" type="number" step="500" value="${esc(s.stepGoal)}"></label>
          <label class="field">Protein g per kg goal<input name="proteinPerKgGoal" type="number" step="0.1" min="1.2" max="3" value="${esc(s.proteinPerKgGoal)}"></label>
          <label class="field">Max loss % per week<input name="maxLossPctPerWeek" type="number" step="0.1" min="0.2" max="1.5" value="${esc(s.maxLossPctPerWeek)}"></label>
        </div>
        <label class="check"><input type="checkbox" name="hardMode" ${s.hardMode !== false ? 'checked' : ''}> <span><b>Hard mode</b> <span class="small muted">A missed planned session costs ${-XP.missedSession} season XP, a zero week ${-XP.zeroWeek} more. Your level never drops.</span></span></label>
        ${s.trackingFrom ? `<p class="small dim" style="margin:0">${icon('info')} Weeks before ${fmtDate(s.trackingFrom, { day: 'numeric', month: 'short', year: 'numeric' })} are grace weeks: they earn XP from imported data, never penalties.</p>` : ''}
        <button class="btn primary">${icon('check')} Save profile</button>
      </form>
    </div>

    <div class="card" id="restart">
      <div class="row" style="gap:10px"><span class="ico-box">${icon('refresh')}</span><div><h3>Fresh start</h3><div class="meta">Restart the run from today</div></div></div>
      <p class="small muted" style="margin:8px 0 0">Season 1, day 1. XP, level, streak, rust, shame cards and bosses start from zero. Your weights, workouts and imports stay and keep feeding the weight trend.</p>
      <button class="btn block" id="restart-btn" type="button" style="margin-top:12px">${icon('flame')} Restart from today</button>
    </div>

    <div class="card">
      <h3>Your data</h3>
      <div class="scroll-x" style="margin-top:8px"><table class="t"><tr><th>Type</th><th>Source</th><th>Records</th><th></th></tr>
        ${Object.entries(counts).sort().map(([k, n]) => { const [t, src] = k.split('|'); return `<tr><td>${esc(t)}</td><td>${esc(src)}</td><td>${fmtNum(n)}</td><td>${t !== 'settings' ? `<button class="btn sm ghost danger" data-purge="${esc(k)}">Delete</button>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="4" class="dim">Empty</td></tr>'}
      </table></div>
      <div class="row wrap" style="margin-top:12px">
        <button class="btn" id="export">${icon('download')} Backup (.json)</button>
        <button class="btn ghost danger" id="wipe">${icon('trash')} Wipe this device</button>
      </div>
      <p class="tiny dim" style="margin-top:8px">FORGE is free and open source. Health data never goes into the code repository; it lives in this browser and, if enabled, your own Supabase project.</p>
    </div>
  </div>`;
}

export function mount(root, c) {
  wireDropZone(root, async (files) => {
    const out = root.querySelector('#import-out');
    out.innerHTML = `<div class="small muted" style="margin-top:12px">${icon('refresh')} Reading ${files.length} file(s)…</div>`;
    lastResults = await importAny(files);
    c.refresh();
  });
  root.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => ({ weight: A.logWeight, scan: A.logScan, food: A.logFood, cardio: A.logCardio, tape: logTape, bp: logBp, photos: addPhotos })[b.dataset.act](c)));

  root.querySelector('#cfg-form')?.addEventListener('submit', e => {
    e.preventDefault(); const f = formData(e.target);
    try { sync.setConfig(f.url, f.key); toast('Connection saved. Now sign in.'); c.refresh(); } catch (err) { toast(esc(err.message), 'err'); }
  });
  const otp = root.querySelector('#otp-form');
  otp?.addEventListener('submit', async e => {
    e.preventDefault(); const f = formData(otp);
    const btn = otp.querySelector('[name=go]'); btn.disabled = true;
    try {
      const pendingEmail = sync.pendingLogin();
      if (!pendingEmail || f.email !== pendingEmail || !f.code) {
        if (pendingEmail && f.email === pendingEmail && !f.code) { toast('Open the link from the email, or type the code.', 'err'); return; }
        await sync.sendCode(f.email);
        toast('Sign-in email sent. Check your inbox.'); c.refresh();
      } else {
        await sync.verifyCode(f.email, f.code);
        toast(`${icon('cloud')} Signed in. Syncing…`); c.refresh(); await sync.syncNow();
      }
    } catch (err) { toast(esc(err.message), 'err'); } finally { btn.disabled = false; }
  });
  root.querySelector('#resend')?.addEventListener('click', async () => { try { await sync.sendCode(sync.pendingLogin() || formData(otp).email); toast('New sign-in email sent.'); } catch (err) { toast(esc(err.message), 'err'); } });
  root.querySelector('#forget')?.addEventListener('click', () => { sync.forgetConfig(); c.refresh(); });
  root.querySelector('#sync-now')?.addEventListener('click', () => sync.syncNow());
  root.querySelector('#signout')?.addEventListener('click', () => { sync.signOut(); c.refresh(); });

  // Moving the start date: take the start weight from the weigh-in closest to the new date.
  const pf = root.querySelector('#profile');
  pf.querySelector('[name=startDate]').addEventListener('change', (e) => {
    const d = e.target.value; if (!d) return;
    const near = weightNear(c.recs, d <= isoDate() ? mondayOf(d) : nextMonday(d));
    if (near) { pf.querySelector('[name=startWeightKg]').value = Math.round(near.kg * 10) / 10; toast(`Start weight ${fmtNum(near.kg, 1)} kg from your weigh-in on ${fmtDate(near.date, { day: 'numeric', month: 'short' })}. Save to apply.`); }
  });
  root.querySelector('#profile').addEventListener('submit', async e => {
    e.preventDefault(); const f = formData(e.target);
    const today = isoDate();
    const startDate = f.startDate ? (f.startDate <= today ? mondayOf(f.startDate) : nextMonday(f.startDate)) : null;
    const patch = { name: f.name.trim(), startDate, hardMode: !!f.hardMode };
    // Moving the start into the past: weeks before FORGE judged anything become grace weeks.
    if (startDate && startDate < today && !c.s.trackingFrom && startDate !== c.s.startDate) {
      patch.trackingFrom = c.s.startDate && c.s.startDate <= today ? c.s.startDate : today;
    }
    if (startDate && startDate >= today) patch.trackingFrom = null; // a start from today on needs no grace weeks
    for (const k of ['heightCm', 'birthYear', 'startWeightKg', 'goalWeightKg', 'kbKg', 'homeWeeks', 'stepGoal', 'proteinPerKgGoal', 'maxLossPctPerWeek']) { const n = num(f[k]); patch[k] = n; }
    if (!patch.goalWeightKg) patch.goalWeightKg = defaultGoalWeight({ ...c.s, ...patch });
    if (patch.maxLossPctPerWeek) patch.maxLossPctPerWeek = Math.min(1.5, Math.max(0.2, patch.maxLossPctPerWeek));
    await db.saveSettings(patch); toast(`${icon('check')} Profile saved`);
  });

  root.querySelectorAll('[data-purge]').forEach(b => b.addEventListener('click', () => {
    const [t, src] = b.dataset.purge.split('|');
    const ids = live(c.recs).filter(r => r.type === t && r.source === src).map(r => r.id);
    sheet(`<h2>Delete ${ids.length} ${esc(t)} record(s) from ${esc(src)}?</h2><p class="muted small">Also removed on your other devices at the next sync. You can re-import the file afterwards.</p>
      <div class="row" style="margin-top:14px"><button class="btn danger" data-yes>Delete</button><button class="btn" data-close>Cancel</button></div>`, (el, close) => {
      el.querySelector('[data-yes]').addEventListener('click', async () => {
        close();
        const keys = t === 'photo' ? ids.map(id => db.get(id)?.data?.key).filter(Boolean) : [];
        await db.put(ids.map(id => ({ ...db.get(id), deleted: true, data: {} })));
        for (const k of keys) await forgetPhoto(k);
        if (keys.length) flushPhotos();
        toast(`Deleted ${ids.length} records`);
      });
    });
  }));
  root.querySelector('#export').addEventListener('click', () => {
    const blob = new Blob([db.exportJson()], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `forge-backup-${isoDate()}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
  root.querySelector('#restart-btn').addEventListener('click', () => {
    const today = isoDate();
    const start = mondayOf(today);
    const near = weightNear(c.recs, today, 7);
    const kg = near ? Math.round(near.kg * 10) / 10 : c.s.startWeightKg;
    sheet(`<h2>Restart the run?</h2>
      <p class="muted small">Season 1 starts <b style="color:var(--text)">${fmtDate(start, { weekday: 'long', day: 'numeric', month: 'long' })}</b>${start < today ? ' (this week counts as a grace week)' : ''}. All XP, levels, streaks, rust, shame cards, season tiers and bosses reset to zero. No data is deleted, and your real rewards stay.</p>
      <form class="stack" id="restart-form" style="margin-top:12px">
        <label class="field">Start weight (kg)${near ? ` <span class="dim small">from your weigh-in on ${fmtDate(near.date, { day: 'numeric', month: 'short' })}</span>` : ''}<input name="kg" type="number" step="0.1" inputmode="decimal" min="40" max="300" value="${esc(kg ?? '')}" required></label>
        <div class="row wrap"><button class="btn primary">${icon('flame')} Restart from today</button><button class="btn" type="button" data-close>Cancel</button></div>
      </form>`, (el, close) => {
      el.querySelector('#restart-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const w = num(formData(e.target).kg);
        if (!w) { toast('Start weight is needed', 'err'); return; }
        close();
        await db.saveSettings({ startDate: start, trackingFrom: start < today ? today : null, pausedWeeks: [], startWeightKg: w, rulesV2: true });
        localStorage.removeItem('forge.recap');
        toast(`${icon('flame')} Day 1. The forge is lit.`);
        c.go('today');
      });
    });
  });
  root.querySelector('#wipe').addEventListener('click', () => sheet(`<h2>Wipe this device?</h2><p class="muted small">Removes all FORGE data from this browser only. Data in your Supabase project stays and comes back when you sign in again. Make a backup first if sync is off.</p>
    <div class="row" style="margin-top:14px"><button class="btn danger" data-yes>Wipe</button><button class="btn" data-close>Cancel</button></div>`, (el, close) => {
    el.querySelector('[data-yes]').addEventListener('click', async () => { close(); sync.signOut(); await db.wipeLocal(); location.hash = '#/onboard'; });
  }));
}
