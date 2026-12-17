// Body check-ins: tape measurements, morning blood pressure and monthly
// progress photos. Sheets for logging plus the cards Progress and Today show.

import * as db from './core/db.js';
import * as P from './core/photos.js';
import { config as syncConfig, session as syncSession } from './core/sync.js';
import { SITES, POSES, measures, siteChange, waistToHeight, navyBodyFat, bpReadings, averageReadings, bpCategory, bpWeek, photoSets, checkinsDue, PHOTO_EVERY_DAYS } from './core/body.js';
import { isoDate, num, fmtNum, fmtDate, pad, addDays, daysBetween } from './core/util.js';
import { lineChart } from './charts.js';
import { sheet, toast, icon, esc, formData } from './ui.js';

const validDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && d <= isoDate();
const nowHM = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const dateField = (v = isoDate()) => `<label class="field">Date<input name="date" type="date" required value="${esc(v)}" max="${esc(isoDate())}"></label>`;

// ---------------------------------------------------------------- tape
export function logTape(c) {
  const list = measures(c.recs);
  const prev = list[list.length - 1]?.data || {};
  const ex = db.get(`measure:manual:${isoDate()}`);
  const v = ex && !ex.deleted ? ex.data : {};
  sheet(`
    <h2>Tape check</h2>
    <p class="muted small">Morning, after the weigh-in, on bare skin. Tape snug but not pressing in. Grey numbers are your last check. Only the waist is needed.</p>
    <form class="stack" style="margin-top:12px">
      ${dateField()}
      <div class="grid g2">${SITES.map(([k, l, how], i) => `<label class="field"><span>${l} <span class="dim">(cm)</span></span>
        <input name="${k}" type="number" inputmode="decimal" step="0.1" min="15" max="250" value="${esc(v[k] ?? '')}" placeholder="${esc(prev[k] ?? '')}" ${i === 0 ? 'required' : ''}>
        <span class="tiny dim">${esc(how)}</span></label>`).join('')}</div>
      <button class="btn primary lg block" type="submit">${icon('check')} Save</button>
    </form>`, (el, close) => {
    el.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = formData(el);
      if (!validDay(f.date)) { toast('Pick a valid date, not in the future', 'err'); return; }
      const data = {};
      for (const [k] of SITES) { const n = num(f[k]); if (n != null) { if (n < 15 || n > 250) { toast('A measurement looks off (15 to 250 cm)', 'err'); return; } data[k] = n; } }
      if (!data.waistCm) { toast('Waist is needed', 'err'); return; }
      await db.put({ id: `measure:manual:${f.date}`, type: 'measure', date: f.date, source: 'manual', data });
      close();
      toast(`${icon('check')} Tape check saved`);
    });
  });
}

// ---------------------------------------------------------------- blood pressure
/** Two readings, a minute apart. Shared by the BP sheet and the weigh-in sheet. */
export function bpFields(v = {}) {
  const row = (n, lbl) => `<div class="tiny dim" style="margin-top:2px">${lbl}</div>
    <div class="grid g3">
      <label class="field">Upper<input name="sys${n}" type="number" inputmode="numeric" min="70" max="260" value="${esc(v['sys' + n] ?? '')}" placeholder="mmHg"></label>
      <label class="field">Lower<input name="dia${n}" type="number" inputmode="numeric" min="40" max="160" value="${esc(v['dia' + n] ?? '')}" placeholder="mmHg"></label>
      <label class="field">Pulse<input name="pulse${n}" type="number" inputmode="numeric" min="30" max="220" value="${esc(v['pulse' + n] ?? '')}" placeholder="bpm"></label>
    </div>`;
  return `${row(1, 'Reading 1')}${row(2, 'Reading 2, one minute later (optional)')}`;
}

/** Parse the bpFields inputs. Returns { data } or { error } or {} when empty. */
export function readBp(f) {
  const rs = [];
  for (const n of [1, 2]) {
    const sys = num(f['sys' + n]), dia = num(f['dia' + n]), pulse = num(f['pulse' + n]);
    if (sys == null && dia == null && pulse == null) continue;
    if (sys == null || dia == null) return { error: `Reading ${n} needs both the upper and the lower number` };
    if (sys < 70 || sys > 260 || dia < 40 || dia > 160 || sys <= dia) return { error: `Reading ${n} looks off. Upper is the bigger number, for example 128 over 82` };
    if (pulse != null && (pulse < 30 || pulse > 220)) return { error: `Pulse ${n} looks off` };
    rs.push({ sys, dia, pulse: pulse ?? undefined });
  }
  if (!rs.length) return {};
  const avg = averageReadings(rs);
  const data = { sys: avg.sys, dia: avg.dia, readings: rs };
  if (avg.pulse != null) data.pulse = avg.pulse;
  return { data };
}

export async function saveBp(date, data) {
  await db.put({ id: `vitals:manual:${date}`, type: 'vitals', date, source: 'manual', data: { ...data, time: date === isoDate() ? nowHM() : '07:00' } });
  const cat = bpCategory(data.sys, data.dia);
  if (cat?.key === 'severe') severeSheet(data);
}

function severeSheet(d) {
  sheet(`<h2 class="bad">${d.sys}/${d.dia} is very high</h2>
    <p class="muted">One high reading is often a measuring problem: talking, a cuff that is too small, coffee or a hard climb just before.</p>
    <ol class="small muted" style="line-height:1.7;padding-left:18px">
      <li>Sit quietly for 5 minutes, back against the chair, arm resting at heart height. Then measure again.</li>
      <li>Still 180/110 or higher: call your GP today, or the out-of-hours service on <b style="color:var(--text)">116117</b>.</li>
      <li>With chest pain, shortness of breath, trouble seeing or speaking, or weakness in an arm or leg: call <b style="color:var(--text)">112</b>.</li>
    </ol>
    <button class="btn primary block" data-close style="margin-top:12px">Got it</button>`);
}

const BP_HOW = 'Before coffee: sit 5 minutes, back supported, feet flat, cuff on the bare upper arm at heart height. No talking. Two readings a minute apart; FORGE averages them.';

export function logBp(c) {
  const ex = db.get(`vitals:manual:${isoDate()}`);
  const v = {};
  (ex && !ex.deleted ? ex.data.readings || [] : []).forEach((r, i) => { v['sys' + (i + 1)] = r.sys; v['dia' + (i + 1)] = r.dia; v['pulse' + (i + 1)] = r.pulse; });
  sheet(`
    <h2>Blood pressure</h2>
    <p class="muted small">${BP_HOW}</p>
    <form class="stack" style="margin-top:12px">
      ${dateField()}
      ${bpFields(v)}
      <button class="btn primary lg block" type="submit">${icon('check')} Save</button>
    </form>`, (el, close) => {
    el.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = formData(el);
      if (!validDay(f.date)) { toast('Pick a valid date, not in the future', 'err'); return; }
      const r = readBp(f);
      if (r.error) { toast(r.error, 'err'); return; }
      if (!r.data) { toast('Enter at least one reading', 'err'); return; }
      close();
      await saveBp(f.date, r.data);
      toast(`${icon('heart')} ${r.data.sys}/${r.data.dia} saved`);
    });
  });
}

/** Should the weigh-in sheet show the BP fields open? Yes once BP was logged in the last two weeks. */
export function bpHabit(c) {
  const rs = bpReadings(c.recs);
  return rs.length > 0 && daysBetween(rs[rs.length - 1].date, c.today) <= 14;
}
export { BP_HOW };

// ---------------------------------------------------------------- photos
function passSheet(mode, then) {
  const make = mode === 'none';
  sheet(`
    <h2>${make ? 'Set a photo passphrase' : 'Unlock photos'}</h2>
    ${make ? `<p class="muted small">Photos are encrypted on this device before they are saved or synced. Supabase only ever stores scrambled data. You enter this passphrase once on each device.</p>
      <div class="g-safety" style="margin-top:8px">${icon('alert')}<span>Save it in your password manager now. If it is lost, nobody can recover the photos, not even with database access.</span></div>`
      : '<p class="muted small">Enter the photo passphrase you set on your other device. It stays unlocked on this device until you lock it.</p>'}
    <form class="stack" style="margin-top:12px">
      <label class="field">Passphrase<input name="p1" type="password" autocomplete="${make ? 'new-password' : 'current-password'}" minlength="${make ? 10 : 1}" required></label>
      ${make ? '<label class="field">Repeat it<input name="p2" type="password" autocomplete="new-password" required></label>' : ''}
      <button class="btn primary lg block" type="submit">${icon('shield')} ${make ? 'Set passphrase' : 'Unlock'}</button>
    </form>`, (el, close) => {
    const form = el.querySelector('form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = formData(el);
      if (make && f.p1 !== f.p2) { toast('The two entries do not match', 'err'); return; }
      const btn = form.querySelector('button'); btn.disabled = true; btn.textContent = 'Working…';
      try {
        if (make) await P.setPassphrase(f.p1); else await P.unlock(f.p1);
        close();
        toast(`${icon('shield')} Photos unlocked on this device`);
        then?.();
      } catch (err) { toast(esc(err.message), 'err'); btn.disabled = false; btn.innerHTML = `${icon('shield')} ${make ? 'Set passphrase' : 'Unlock'}`; }
    });
  });
}

/** Open the add-photos sheet, asking for the passphrase first when needed. */
export async function addPhotos(c) {
  const st = await P.lockState();
  if (st !== 'unlocked') { passSheet(st, () => addPhotos(c)); return; }
  sheet(`
    <h2>Progress photos</h2>
    <p class="muted small">Same spot, same light, same time of day, same boxers. Phone at chest height about 2 to 3 m away, on a shelf with the self-timer. Relaxed, arms slightly away from the body.</p>
    <form class="stack" style="margin-top:12px">
      ${dateField()}
      <div class="grid g3">${POSES.map(([k, l]) => `<label class="photo-pick" data-pose="${k}">
        <input class="sr" type="file" name="${k}" accept="image/*">
        <span class="pp-box">${icon('plus')}</span><span class="small">${l}</span></label>`).join('')}</div>
      <p class="tiny dim" style="margin:0">${icon('shield')} Shrunk, stripped of location data and encrypted before saving.</p>
      <button class="btn primary lg block" type="submit">${icon('check')} Save photos</button>
    </form>`, (el, close) => {
    const previews = [];
    el.querySelectorAll('.photo-pick input').forEach(inp => inp.addEventListener('change', () => {
      const box = inp.parentElement.querySelector('.pp-box');
      const file = inp.files[0];
      if (!file) return;
      const u = URL.createObjectURL(file); previews.push(u);
      box.innerHTML = `<img src="${u}" alt="">`;
      inp.parentElement.classList.add('on');
    }));
    el.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = formData(el);
      if (!validDay(f.date)) { toast('Pick a valid date, not in the future', 'err'); return; }
      const picks = POSES.map(([k]) => [k, el.querySelector(`input[name=${k}]`).files[0]]).filter(([, file]) => file);
      if (!picks.length) { toast('Pick at least one photo', 'err'); return; }
      const btn = el.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Encrypting…';
      try {
        for (const [pose, file] of picks) await P.savePhoto(f.date, pose, file);
        previews.forEach(u => URL.revokeObjectURL(u));
        close();
        toast(`${icon('shield')} ${picks.length} photo${picks.length > 1 ? 's' : ''} saved, encrypted`);
      } catch (err) { toast(esc(err.message), 'err'); btn.disabled = false; btn.innerHTML = `${icon('check')} Save photos`; }
    });
  });
}

function viewer(c, rec) {
  const sets = photoSets(c.recs).filter(s => s.poses[rec.data.pose]);
  const first = sets[0]?.poses[rec.data.pose];
  const compare = first && first.id !== rec.id ? first : null;
  const pose = POSES.find(p => p[0] === rec.data.pose)?.[1] || rec.data.pose;
  sheet(`
    <h2>${esc(pose)}, ${fmtDate(rec.date, { day: 'numeric', month: 'long', year: 'numeric' })}</h2>
    <div class="photo-compare ${compare ? 'two' : ''}">
      ${compare ? `<figure><div class="pv" data-k="${esc(compare.id)}"></div><figcaption class="small dim">First, ${fmtDate(compare.date, { day: 'numeric', month: 'short', year: '2-digit' })}</figcaption></figure>` : ''}
      <figure><div class="pv" data-k="${esc(rec.id)}"></div><figcaption class="small dim">${compare ? 'This one' : 'Your first photo: the next ones compare against it'}</figcaption></figure>
    </div>
    <div class="row wrap" style="margin-top:12px">
      <button class="btn" data-save>${icon('download')} Save to device</button>
      <button class="btn ghost danger" data-del>${icon('trash')} Delete</button>
    </div>`, async (el, close) => {
    for (const box of el.querySelectorAll('.pv')) fillPhoto(box, db.get(box.dataset.k));
    el.querySelector('[data-save]').addEventListener('click', () => P.downloadPhoto(rec).catch(e => toast(esc(e.message), 'err')));
    el.querySelector('[data-del]').addEventListener('click', () => {
      close();
      sheet(`<h2>Delete this photo?</h2><p class="muted small">It is removed from this device, your other devices and the server. This cannot be undone.</p>
        <div class="row" style="margin-top:14px"><button class="btn danger" data-yes>${icon('trash')} Delete</button><button class="btn" data-close>Cancel</button></div>`, (el2, close2) => {
        el2.querySelector('[data-yes]').addEventListener('click', async () => { close2(); await P.deletePhoto(rec.id); toast('Photo deleted'); });
      });
    });
  });
}

async function fillPhoto(box, rec) {
  box.innerHTML = '<span class="tiny dim">Decrypting…</span>';
  try {
    const u = await P.photoUrl(rec);
    box.innerHTML = u ? `<img src="${u}" alt="">` : `<span class="tiny dim">${icon('cloud')} Not on this device yet</span>`;
  } catch (e) {
    box.innerHTML = `<span class="tiny bad">${esc(/HTTP|fetch/i.test(e.message) ? 'Could not download' : e.message)}</span>`;
  }
}

// ---------------------------------------------------------------- progress cards
export function bodyCards(c) {
  const m = measures(c.recs);
  const waist = siteChange(m, 'waistCm');
  const last = m[m.length - 1]?.data || {};
  const whtr = waistToHeight(waist?.last, c.s.heightCm);
  const bf = navyBodyFat({ waistCm: last.waistCm, neckCm: last.neckCm, heightCm: c.s.heightCm, sex: c.s.sex });
  const bw = bpWeek(c.recs, c.today);
  const sets = photoSets(c.recs);
  const due = checkinsDue(c.recs, c.today);
  const sign = (d) => (d == null ? '' : `${d > 0 ? '+' : d < 0 ? '−' : '±'}${fmtNum(Math.abs(d), 1)}`);

  return `<div class="cols">
    <div class="stack">
      <div class="card">
        <div class="row between"><h3>Tape</h3><button class="btn sm" data-ck="tape">${icon('plus')} Tape check</button></div>
        ${waist ? `<div class="grid g3" style="margin-top:10px">
          <div class="kpi"><div class="l">Waist</div><div class="v">${fmtNum(waist.last, 1)}<small>cm</small></div><div class="d ${waist.delta < 0 ? 'good' : ''}">${waist.delta != null ? `${sign(waist.delta)} cm since ${fmtDate(waist.firstDate)}` : 'first check'}</div></div>
          <div class="kpi"><div class="l">Waist / height</div><div class="v">${whtr != null ? fmtNum(whtr, 2) : '-'}</div><div class="d ${whtr != null && whtr < 0.5 ? 'good' : 'warn'}">${whtr != null ? (whtr < 0.5 ? 'under 0.5, healthy' : `0.5 = ${fmtNum(c.s.heightCm / 2, 0)} cm waist`) : 'height missing'}</div></div>
          <div class="kpi"><div class="l">Tape body fat</div><div class="v">${bf != null ? fmtNum(bf, 1) : '-'}<small>%</small></div><div class="d">${bf != null ? 'Navy formula, about ±3 %' : 'add a neck measurement'}</div></div>
        </div>
        <div id="ch-waist" style="margin-top:8px"></div>
        ${m.length > 1 ? `<div class="scroll-x" style="margin-top:8px"><table class="t"><tr><th>Site</th><th>First</th><th>Latest</th><th>Change</th></tr>
          ${SITES.map(([k, l]) => { const s = siteChange(m, k); return s ? `<tr><td>${l}</td><td>${fmtNum(s.first, 1)}</td><td>${fmtNum(s.last, 1)}</td><td class="${s.delta < 0 ? 'good' : ''}">${s.delta != null ? sign(s.delta) : ''}</td></tr>` : ''; }).join('')}
          </table></div>` : ''}`
        : '<p class="muted small" style="margin-top:6px">Once a week, same morning as the weigh-in. The waist shows fat loss when the scale stalls, for example in the first gym weeks.</p>'}
      </div>
      <div class="card" id="photos-card">
        <div class="row between"><h3>Progress photos</h3><button class="btn sm" data-ck="photos">${icon('plus')} Photos</button></div>
        <p class="small muted" style="margin:6px 0 0">${sets.length ? `${sets.length} set${sets.length > 1 ? 's' : ''}, last ${fmtDate(due.lastPhoto, { day: 'numeric', month: 'short' })}. ${due.photos ? 'Next set is due.' : `Next set in ${PHOTO_EVERY_DAYS - due.photoAge} days.`}` : 'Every 4 weeks: front, side, back. Photos show what the scale cannot.'}</p>
        <div id="photo-note" class="tiny warn" style="margin-top:6px"></div>
        ${sets.length ? `<details class="more" id="photo-list" style="margin-top:10px"><summary>${icon('eye')} Show photos</summary>
          <div class="photo-sets" style="margin-top:10px">${[...sets].reverse().map(s => `<div class="photo-set"><div class="small dim">${fmtDate(s.date, { day: 'numeric', month: 'short', year: 'numeric' })}</div>
            <div class="grid g3">${POSES.map(([k, l]) => s.poses[k] ? `<button class="pthumb" data-ph="${esc(s.poses[k].id)}" aria-label="${l}, ${esc(s.date)}"><span class="pv" data-k="${esc(s.poses[k].id)}"></span></button>` : '<span class="pthumb empty"></span>').join('')}</div></div>`).join('')}</div>
          <button class="btn sm ghost" id="photo-lock" style="margin-top:10px">${icon('shield')} Lock photos on this device</button>
        </details>` : ''}
      </div>
    </div>
    <div class="stack">
      <div class="card">
        <div class="row between"><h3>Blood pressure</h3><button class="btn sm" data-ck="bp">${icon('plus')} Reading</button></div>
        ${bw ? `<div class="row between" style="margin-top:10px;align-items:flex-end">
            <div class="kpi" style="flex:1"><div class="l">7-day average</div><div class="v">${bw.sys}/${bw.dia}<small>mmHg</small></div><div class="d">${bw.pulse != null ? `pulse ${bw.pulse}, ` : ''}${bw.days} morning${bw.days > 1 ? 's' : ''}</div></div>
            <span class="chip ${bw.cat.cls}">${bw.cat.label}</span></div>
          <div id="ch-bp" style="margin-top:8px"></div>
          <p class="tiny dim" style="margin-top:6px">${bw.cat.key === 'high' || bw.cat.key === 'severe' ? 'A 7-day home average of 135/85 or more is worth showing your GP, with this chart. ' : ''}Home thresholds after the 2024 ESC guideline. Not a diagnosis.</p>`
        : `<p class="muted small" style="margin-top:6px">${esc(BP_HOW)}</p><div id="ch-bp"></div>`}
      </div>
    </div>
  </div>`;
}

export function mountBody(root, c, from, to) {
  root.querySelectorAll('[data-ck]').forEach(b => b.addEventListener('click', () => ({ tape: logTape, bp: logBp, photos: addPhotos })[b.dataset.ck](c)));
  const m = measures(c.recs).filter(r => Number.isFinite(r.data.waistCm));
  const wEl = root.querySelector('#ch-waist');
  if (wEl && m.length > 1) lineChart(wEl, { series: [{ name: 'Waist cm', points: m.map(r => ({ date: r.date, y: r.data.waistCm })), color: 'var(--a1)', dots: true, dotR: 3.5, dotOpacity: 1, width: 2.4 }], height: 140, yFmt: v => v.toFixed(0), label: 'Waist', hlines: c.s.heightCm ? [{ y: c.s.heightCm / 2, label: 'half your height', color: 'var(--good)' }] : [] });
  const bp = bpReadings(c.recs).filter(r => r.date >= addDays(c.today, -90));
  const bEl = root.querySelector('#ch-bp');
  if (bEl && bp.length > 1) lineChart(bEl, { series: [
    { name: 'Upper', points: bp.map(r => ({ date: r.date, y: r.data.sys })), color: 'var(--a1)', dots: true, width: 2.2 },
    { name: 'Lower', points: bp.map(r => ({ date: r.date, y: r.data.dia })), color: 'var(--info)', dots: true, width: 2.2 },
  ], height: 150, label: 'Blood pressure', hlines: [{ y: 135, label: '135', color: 'var(--text3)' }, { y: 85, label: '85', color: 'var(--text3)' }] });

  const note = root.querySelector('#photo-note');
  const showNote = () => {
    if (!note) return;
    const n = P.photoSync.pending, on = syncConfig() && syncSession();
    note.textContent = P.photoSync.error || (n ? (on ? `${n} photo${n > 1 ? 's' : ''} waiting to upload.` : 'Stored on this device only until cloud sync is on.') : '');
  };
  showNote();
  P.flushPhotos().then(() => { if (note?.isConnected) showNote(); });
  const list = root.querySelector('#photo-list');
  list?.addEventListener('toggle', async () => {
    if (!list.open || list.dataset.loaded) return;
    const st = await P.lockState();
    if (st !== 'unlocked') { list.open = false; passSheet(st, () => { list.open = true; }); return; }
    list.dataset.loaded = '1';
    for (const box of list.querySelectorAll('.pv')) await fillPhoto(box, db.get(box.dataset.k));
  });
  list?.querySelectorAll('[data-ph]').forEach(b => b.addEventListener('click', () => viewer(c, db.get(b.dataset.ph))));
  root.querySelector('#photo-lock')?.addEventListener('click', async () => { await P.lock(); toast(`${icon('shield')} Photos locked on this device`); c.refresh(); });
}

// ---------------------------------------------------------------- today
export function dueCard(c) {
  const d = checkinsDue(c.recs, c.today);
  if (!d.tape && !d.photos) return '';
  return `<div class="card">
    <div class="row between"><h3>Check-in due</h3><span class="small dim">${icon('target')}</span></div>
    <div class="list" style="margin-top:6px">
      ${d.tape ? `<button class="li link" data-ck="tape" style="background:none;border:0;border-bottom:1px solid var(--line);text-align:left"><span class="tick"></span><div class="grow"><div class="t">Tape check</div><div class="s">${d.lastTape ? `Weekly, last one ${d.tapeAge} days ago` : 'First one sets your baseline'}</div></div>${icon('chev', 'dim')}</button>` : ''}
      ${d.photos ? `<button class="li link" data-ck="photos" style="background:none;border:0;text-align:left"><span class="tick"></span><div class="grow"><div class="t">Progress photos</div><div class="s">${d.lastPhoto ? `Every 4 weeks, last set ${d.photoAge} days ago` : 'Front, side and back, encrypted'}</div></div>${icon('chev', 'dim')}</button>` : ''}
    </div>
  </div>`;
}

export function mountDue(root, c) {
  root.querySelectorAll('[data-ck]').forEach(b => b.addEventListener('click', () => ({ tape: logTape, bp: logBp, photos: addPhotos })[b.dataset.ck](c)));
}
