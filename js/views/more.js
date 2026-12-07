import * as db from '../core/db.js';
import * as sync from '../core/sync.js';
import { icon, esc, toast, sheet, formData } from '../ui.js';
import { fmtNum, num, fmtDate, isoDate } from '../core/util.js';
import { defaultGoalWeight, live } from '../core/model.js';
import * as A from '../actions.js';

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
      <label class="drop" id="drop" style="display:block;margin-top:12px;cursor:pointer">
        ${icon('upload')}
        <div style="font-weight:700;margin-top:6px">Drop files here or tap to choose</div>
        <div class="small muted">Samsung Health export (.zip), Zepp Life export (.zip / BODY csv), food CSV, FORGE backup (.json)</div>
        <input type="file" id="file-in" multiple accept=".zip,.csv,.json,.txt" class="sr">
      </label>
      <div class="row wrap" style="margin-top:10px">
        <label class="btn sm">${icon('upload')} Choose a folder<input type="file" id="dir-in" webkitdirectory class="sr"></label>
        <button class="btn sm" data-help="samsung">Samsung Health how-to</button>
        <button class="btn sm" data-help="zepp">Mi scale how-to</button>
        <button class="btn sm" data-help="food">Foodvisor how-to</button>
      </div>
      <div id="import-out">${lastResults ? resultsHtml(lastResults) : ''}</div>
    </div>

    <div class="card">
      <h3>Log by hand</h3>
      <div class="grid g4" style="margin-top:10px">
        <button class="btn" data-act="weight">${icon('scale')} Weigh-in</button>
        <button class="btn" data-act="scan">${icon('scan')} Gym scan</button>
        <button class="btn" data-act="food">${icon('food')} Food day</button>
        <button class="btn" data-act="cardio">${icon('walk')} Cardio</button>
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
          <label class="field">Start date (Monday)<input name="startDate" type="date" value="${esc(s.startDate || '')}"></label>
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
        <button class="btn primary">${icon('check')} Save profile</button>
      </form>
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

function resultsHtml(results) {
  return `<div class="list" style="margin-top:12px">${results.map(r => `<div class="li"><span class="ico-box">${icon(r.error ? 'x' : 'check', r.error ? 'bad' : 'good')}</span>
    <div class="grow"><div class="t">${esc(r.name)}</div>
    <div class="s">${r.error ? `<span class="bad">${esc(r.error)}</span>` : `${Object.entries(r.summary?.counts || {}).map(([t, n]) => `${fmtNum(n)} ${t}`).join(' · ') || 'nothing recognised'}${r.summary?.from ? ` · ${fmtDate(r.summary.from, { month: 'short', year: 'numeric' })} to ${fmtDate(r.summary.to, { month: 'short', year: 'numeric' })}` : ''}${r.changed != null ? ` · <b>${fmtNum(r.changed)} new/updated</b>` : ''}`}</div>
    ${(r.summary?.warnings || []).map(w => `<div class="s warn">${esc(w)}</div>`).join('')}</div></div>`).join('')}</div>`;
}

const HELP = {
  samsung: `<h2>Samsung Health export</h2><ol class="small muted" style="line-height:1.7;padding-left:18px">
    <li>Samsung Health → ☰ / ⋮ → <b>Settings</b> → <b>Download personal data</b> → Download.</li>
    <li>Wait (can take a while). Files land in <b>My Files → Downloads → Samsung Health</b>.</li>
    <li>Long-press the <b>samsunghealth_…</b> folder → <b>Compress</b> to a .zip (or on PC use "Choose a folder").</li>
    <li>Drop the zip here. Workouts, weight, sleep + stages, steps, resting HR, HRV and any nutrition come in. Re-importing is safe: duplicates are skipped.</li></ol>
    <p class="small dim">Tip: in Samsung Health → Settings → Connected services / Health Connect, allow Zepp Life and Foodvisor to write data. Then this one export carries everything.</p>`,
  zepp: `<h2>Mi Body Composition Scale 2</h2><ol class="small muted" style="line-height:1.7;padding-left:18px">
    <li>Zepp Life → <b>Profile</b> → <b>Settings</b> → <b>Account and security</b> → <b>Export data</b> (or request it at user.huami.com/privacy2).</li>
    <li>You get a zip by email. Drop the whole zip here; FORGE reads <b>BODY/BODY_*.csv</b>.</li>
    <li>Weigh-ins from other people on the same scale are filtered out automatically.</li></ol>
    <p class="small dim">Day to day you can also just type the morning weight on Today; it takes 5 seconds.</p>`,
  food: `<h2>Foodvisor calories</h2><p class="small muted" style="line-height:1.7">Foodvisor has no documented CSV export. Three routes, easiest first:</p><ol class="small muted" style="line-height:1.7;padding-left:18px">
    <li><b>Health Connect:</b> Android Settings → Health Connect → App permissions → Foodvisor → allow <i>Nutrition</i>. If Samsung Health reads it, it arrives with the Samsung export.</li>
    <li><b>Daily total by hand:</b> Today → Food. Calories + protein from Foodvisor's day view, 15 seconds.</li>
    <li><b>Any CSV:</b> if you get a file (Foodvisor support / GDPR request), drop it here. FORGE detects date, kcal and macro columns in English, German or French and sums per day.</li></ol>`,
};

async function runImport(files, c, root) {
  const out = root.querySelector('#import-out');
  out.innerHTML = `<div class="small muted" style="margin-top:12px">${icon('refresh')} Reading ${files.length} file(s)…</div>`;
  const results = [];
  const backups = files.filter(f => /\.json$/i.test(f.name) && !f.webkitRelativePath);
  const rest = files.filter(f => !backups.includes(f));
  for (const f of backups) {
    try { const n = await db.importJson(await f.text()); results.push({ name: f.name, summary: { counts: { records: n } }, changed: n }); }
    catch (e) { results.push({ name: f.name, error: e.message }); }
  }
  if (rest.length) {
    try {
      const { importFiles } = await import('../importers/index.js');
      for (const r of await importFiles(rest)) {
        if (r.records?.length) r.changed = await db.put(r.records, { silent: true });
        if (!r.error && r.summary?.error) r.error = r.summary.error;
        results.push(r);
      }
    } catch (e) { results.push({ name: rest.length === 1 ? rest[0].name : `${rest.length} files`, error: e.message }); }
  }
  lastResults = results;
  c.refresh();
  const total = results.reduce((a, r) => a + (r.changed || 0), 0);
  toast(total ? `${icon('check')} ${fmtNum(total)} records imported` : 'Nothing new in those files', total ? '' : 'err');
}

export function mount(root, c) {
  const drop = root.querySelector('#drop');
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => { const f = [...(e.dataTransfer?.files || [])]; if (f.length) runImport(f, c, root); });
  root.querySelector('#file-in').addEventListener('change', e => { const f = [...e.target.files]; if (f.length) runImport(f, c, root); });
  root.querySelector('#dir-in').addEventListener('change', e => { const f = [...e.target.files]; if (f.length) runImport(f, c, root); });
  root.querySelectorAll('[data-help]').forEach(b => b.addEventListener('click', () => sheet(HELP[b.dataset.help] + '<button class="btn block" data-close style="margin-top:12px">Got it</button>')));
  root.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => ({ weight: A.logWeight, scan: A.logScan, food: A.logFood, cardio: A.logCardio })[b.dataset.act](c)));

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

  root.querySelector('#profile').addEventListener('submit', async e => {
    e.preventDefault(); const f = formData(e.target);
    const patch = { name: f.name.trim(), startDate: f.startDate || null };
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
        close(); await db.put(ids.map(id => ({ ...db.get(id), deleted: true, data: {} }))); toast(`Deleted ${ids.length} records`);
      });
    });
  }));
  root.querySelector('#export').addEventListener('click', () => {
    const blob = new Blob([db.exportJson()], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `forge-backup-${isoDate()}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
  root.querySelector('#wipe').addEventListener('click', () => sheet(`<h2>Wipe this device?</h2><p class="muted small">Removes all FORGE data from this browser only. Data in your Supabase project stays and comes back when you sign in again. Make a backup first if sync is off.</p>
    <div class="row" style="margin-top:14px"><button class="btn danger" data-yes>Wipe</button><button class="btn" data-close>Cancel</button></div>`, (el, close) => {
    el.querySelector('[data-yes]').addEventListener('click', async () => { close(); sync.signOut(); await db.wipeLocal(); location.hash = '#/onboard'; });
  }));
}
