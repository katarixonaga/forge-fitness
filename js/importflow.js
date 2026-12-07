// Shared import flow: the drop zone, the import run and the result list.
// Used by onboarding (bring your history) and by Data & settings.

import * as db from './core/db.js';
import { icon, esc, toast, sheet } from './ui.js';
import { fmtNum, fmtDate, daysBetween } from './core/util.js';

/** Drop zone + folder picker + how-to buttons. Wire with wireDropZone(). */
export function dropZone({ compact = false } = {}) {
  return `<label class="drop" id="drop" style="display:block;margin-top:12px;cursor:pointer">
    ${icon('upload')}
    <div style="font-weight:700;margin-top:6px">Drop files here or tap to choose</div>
    <div class="small muted">Samsung Health export (.zip), Zepp Life export (.zip / BODY csv), food CSV, FORGE backup (.json)</div>
    <input type="file" id="file-in" multiple accept=".zip,.csv,.json,.txt" class="sr">
  </label>
  <div class="row wrap" style="margin-top:10px">
    <label class="btn sm">${icon('upload')} Choose a folder<input type="file" id="dir-in" webkitdirectory class="sr"></label>
    <button class="btn sm" type="button" data-help="samsung">Samsung Health how-to</button>
    <button class="btn sm" type="button" data-help="zepp">Mi scale how-to</button>
    ${compact ? '' : '<button class="btn sm" type="button" data-help="food">Foodvisor how-to</button>'}
  </div>`;
}

export function wireDropZone(root, onFiles) {
  const drop = root.querySelector('#drop');
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => { const f = [...(e.dataTransfer?.files || [])]; if (f.length) onFiles(f); });
  root.querySelector('#file-in').addEventListener('change', e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) onFiles(f); });
  root.querySelector('#dir-in').addEventListener('change', e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) onFiles(f); });
  root.querySelectorAll('[data-help]').forEach(b => b.addEventListener('click', () => sheet(HELP[b.dataset.help] + '<button class="btn block" data-close style="margin-top:12px">Got it</button>')));
}

/** Weigh-in closest to date (within maxDays), from body records and scans. */
export function weightNear(recs, date, maxDays = 10) {
  let best = null;
  for (const r of recs) {
    if (r.deleted || (r.type !== 'body' && r.type !== 'scan') || !r.data?.weightKg) continue;
    const d = Math.abs(daysBetween(r.date, date));
    if (d <= maxDays && (!best || d < best.d || (d === best.d && r.type === 'scan'))) best = { d, date: r.date, kg: r.data.weightKg };
  }
  return best;
}

/** What the imported history covers: first/last date, first weigh-in, counts. */
export function historySpan(recs) {
  const live = recs.filter(r => !r.deleted && r.type !== 'settings' && r.date);
  if (!live.length) return null;
  const dates = live.map(r => r.date).sort();
  const weighs = live.filter(r => (r.type === 'body' || r.type === 'scan') && r.data?.weightKg).map(r => r.date).sort();
  const n = (t) => live.filter(r => r.type === t).length;
  return { from: dates[0], to: dates[dates.length - 1], firstWeigh: weighs[0] || null, weighIns: weighs.length, workouts: n('workout'), days: n('daily'), food: n('nutrition'), sleep: n('sleep') };
}

export function resultsHtml(results) {
  return `<div class="list" style="margin-top:12px">${results.map(r => `<div class="li"><span class="ico-box">${icon(r.error ? 'x' : 'check', r.error ? 'bad' : 'good')}</span>
    <div class="grow"><div class="t">${esc(r.name)}</div>
    <div class="s">${r.error ? `<span class="bad">${esc(r.error)}</span>` : `${Object.entries(r.summary?.counts || {}).map(([t, n]) => `${fmtNum(n)} ${t}`).join(' · ') || 'nothing recognised'}${r.summary?.from ? ` · ${fmtDate(r.summary.from, { month: 'short', year: 'numeric' })} to ${fmtDate(r.summary.to, { month: 'short', year: 'numeric' })}` : ''}${r.changed != null ? ` · <b>${fmtNum(r.changed)} new/updated</b>` : ''}`}</div>
    ${(r.summary?.warnings || []).map(w => `<div class="s warn">${esc(w)}</div>`).join('')}</div></div>`).join('')}</div>`;
}

export const HELP = {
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

/** Import any mix of exports and backups. Returns per-file results; toasts the total. */
export async function importAny(files) {
  const results = [];
  const backups = files.filter(f => /\.json$/i.test(f.name) && !f.webkitRelativePath);
  const rest = files.filter(f => !backups.includes(f));
  for (const f of backups) {
    try { const n = await db.importJson(await f.text()); results.push({ name: f.name, summary: { counts: { records: n } }, changed: n }); }
    catch (e) { results.push({ name: f.name, error: e.message }); }
  }
  if (rest.length) {
    try {
      const { importFiles } = await import('./importers/index.js');
      for (const r of await importFiles(rest)) {
        if (r.records?.length) r.changed = await db.put(r.records, { silent: true });
        if (!r.error && r.summary?.error) r.error = r.summary.error;
        results.push(r);
      }
    } catch (e) { results.push({ name: rest.length === 1 ? rest[0].name : `${rest.length} files`, error: e.message }); }
  }
  const total = results.reduce((a, r) => a + (r.changed || 0), 0);
  toast(total ? `${icon('check')} ${fmtNum(total)} records imported` : 'Nothing new in those files', total ? '' : 'err');
  return results;
}

