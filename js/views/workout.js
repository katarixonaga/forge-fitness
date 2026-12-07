// Live workout logger: prefilled targets, one-tap set completion, rest timer,
// draft survives reloads, PR summary on finish.

import * as db from '../core/db.js';
import { icon, esc, sheet, toast } from '../ui.js';
import { planWeek, resolveItem, nextTarget, EXERCISES, bestE1rm, bestReps } from '../core/program.js';
import { ofType } from '../core/model.js';
import { isoDate, pad, uid, num, e1rm, fmtNum } from '../core/util.js';
import { computeGame } from '../core/game.js';
import { exerciseSheet, mountFigures } from '../exercise.js';
import { hasFigure } from '../figure.js';

const DRAFT = 'forge.draft';
const loadDraft = () => { try { return JSON.parse(localStorage.getItem(DRAFT)); } catch { return null; } };
const saveDraft = (d) => localStorage.setItem(DRAFT, JSON.stringify(d));
const localIso = (d = new Date()) => `${isoDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

let tick = null, rest = null, wakeLock = null;

function buildDraft(c, key) {
  const plan = planWeek(c.s, Math.max(0, c.week));
  const s = plan.sessions.find(x => x.key === key && x.items);
  if (!s) return null;
  const workouts = ofType(c.recs, 'workout');
  return {
    key, week: plan.week, title: s.title, sub: s.sub, startedAt: Date.now(),
    items: s.items.map(it => {
      const r = resolveItem(it, workouts);
      const ex = EXERCISES[r.exId];
      const t = nextTarget(r, workouts, c.s);
      return {
        exId: r.exId, name: ex.name, kind: ex.kind, uni: ex.uni, equip: ex.equip, rest: it.rest || 60, min: it.min, max: it.max,
        hint: t.hint, note: it.note || '', level: r.ladder ? `${r.ladderPos + 1}/${r.ladderLen}` : null, levelUp: r.levelUp,
        sets: t.sets.map(x => ({ t: x.reps ?? x.secs, kg: x.kg ?? null, v: null, done: false })),
      };
    }),
  };
}

export function render(c, args) {
  const key = args[0];
  let d = loadDraft();
  if (d && key && d.key !== key) {
    return `<div class="stack"><div class="card"><h2>Workout in progress</h2>
      <p class="muted">You started <b>${esc(d.title)}</b> ${Math.round((Date.now() - d.startedAt) / 60000)} min ago and did not finish it.</p>
      <div class="row wrap" style="margin-top:12px"><a class="btn primary" href="#/workout/${esc(d.key)}">Resume ${esc(d.title)}</a><button class="btn danger" data-discard="${esc(key)}">Discard it, start ${esc(key)}</button></div></div></div>`;
  }
  if (!d) {
    d = buildDraft(c, key);
    if (!d) return `<div class="card"><h2>Session not in this week's plan</h2><a class="btn" href="#/train">Back to the plan</a></div>`;
    saveDraft(d);
  }
  const total = d.items.reduce((a, i) => a + i.sets.length, 0);
  const done = d.items.reduce((a, i) => a + i.sets.filter(s => s.done).length, 0);
  return `<div class="stack">
    <div class="wo-head">
      <div class="row between">
        <div><div class="up">${esc(d.sub)}</div><h2>${esc(d.title)}</h2></div>
        <div class="row"><span class="chip num" id="wo-time">0:00</span><button class="btn sm primary" data-finish>${icon('check')} Finish</button></div>
      </div>
      <div class="bar thin" style="margin-top:10px"><i id="wo-prog" style="width:${(done / total) * 100}%"></i></div>
    </div>
    ${d.items.map((it, xi) => exerciseCard(it, xi)).join('')}
    <div class="row" style="justify-content:center;margin-top:8px"><button class="btn ghost danger" data-cancel>${icon('trash')} Discard workout</button></div>
  </div>`;
}

function exerciseCard(it, xi) {
  const unit = it.kind === 'time' ? 'sec' : 'reps';
  const ex = EXERCISES[it.exId];
  const allDone = it.sets.every(x => x.done);
  return `<div class="card ex ${allDone ? 'ex-done' : ''}" data-x="${xi}">
    <div class="ex-h">
      ${hasFigure(it.exId) ? `<button class="ex-fig" data-how="${esc(it.exId)}" aria-label="How to do ${esc(it.name)}"><span data-fig="${esc(it.exId)}"></span></button>` : ''}
      <div class="grow">
        <div class="ex-n">${esc(it.name)} ${it.level ? `<span class="chip" style="font-size:10.5px;padding:1px 7px">Level ${it.level}</span>` : ''}${it.levelUp ? ' <span class="chip accent">New!</span>' : ''}</div>
        <div class="small muted">${it.sets.length} × ${it.min}${it.max !== it.min ? '-' + it.max : ''} ${unit}${it.uni ? ' per side' : ''} · rest ${it.rest}s</div>
        <div class="small" style="margin-top:4px;color:var(--a2)">${esc(it.hint)}${it.note ? ' · ' + esc(it.note) : ''}</div>
        <button class="linkbtn small" data-how="${esc(it.exId)}" style="margin-top:6px">${icon('book')} How to do it</button>
      </div>
    </div>
    ${ex.cues?.length ? `<div class="cue-line">${ex.cues.map(q => `<span>${esc(q)}</span>`).join('')}</div>` : ''}
    <div class="sets">
      <div class="set-h"><span>Set</span><span>kg</span><span>${unit}</span><span></span></div>
      ${it.sets.map((s, si) => setRow(it, xi, s, si)).join('')}
    </div>
    <div class="row" style="margin-top:10px;gap:8px"><button class="btn sm ghost" data-addset="${xi}">${icon('plus')} Set</button>${it.sets.length > 1 ? `<button class="btn sm ghost" data-rmset="${xi}">${icon('minus')} Set</button>` : ''}</div>
  </div>`;
}

function setRow(it, xi, s, si) {
  const kgFixed = it.equip === 'bw';
  return `<div class="set ${s.done ? 'done' : ''}" data-s="${xi}:${si}">
    <span class="n">${si + 1}</span>
    <input type="number" inputmode="decimal" step="0.5" aria-label="kg" data-f="kg" value="${s.kg ?? ''}" placeholder="${kgFixed ? 'BW' : 'kg'}" ${kgFixed ? 'disabled' : ''}>
    <input type="number" inputmode="numeric" aria-label="${it.kind === 'time' ? 'seconds' : 'reps'}" data-f="v" value="${s.v ?? ''}" placeholder="${s.t ?? ''}">
    <button class="ok" data-ok aria-label="Complete set">${icon('check')}</button>
  </div>`;
}

export function mount(root, c, args) {
  clearInterval(tick);
  const d = loadDraft();
  root.querySelector('[data-discard]')?.addEventListener('click', (e) => { localStorage.removeItem(DRAFT); c.go('workout/' + e.currentTarget.dataset.discard); c.refresh(); });
  if (!d || d.key !== args[0]) return;

  const head = root.querySelector('.wo-head');
  head.style.top = (document.getElementById('top')?.offsetHeight || 60) + 'px';
  const timeEl = root.querySelector('#wo-time');
  const upd = () => {
    if (!timeEl.isConnected) { clearInterval(tick); releaseWake(); return; }
    const s = Math.floor((Date.now() - d.startedAt) / 1000);
    timeEl.textContent = `${Math.floor(s / 60)}:${pad(s % 60)}`;
  };
  upd(); tick = setInterval(upd, 1000);
  requestWake();

  const progress = () => {
    const total = d.items.reduce((a, i) => a + i.sets.length, 0);
    const done = d.items.reduce((a, i) => a + i.sets.filter(s => s.done).length, 0);
    root.querySelector('#wo-prog').style.width = `${(done / total) * 100}%`;
  };

  const view = root.firstElementChild; // fresh per render, so listeners never stack up
  mountFigures(view);
  view.addEventListener('input', (e) => {
    const row = e.target.closest('[data-s]'); if (!row) return;
    const [xi, si] = row.dataset.s.split(':').map(Number);
    const s = d.items[xi].sets[si];
    if (e.target.dataset.f === 'kg') {
      s.kg = num(e.target.value);
      // Carry the weight forward into later sets that are not done yet.
      d.items[xi].sets.forEach((o, j) => {
        if (j > si && !o.done) { o.kg = s.kg; const inp = view.querySelector(`[data-s="${xi}:${j}"] [data-f=kg]`); if (inp) inp.value = s.kg ?? ''; }
      });
    } else s.v = num(e.target.value);
    saveDraft(d);
  });

  view.addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.how) { exerciseSheet(c, t.dataset.how); return; }
    if (t.hasAttribute('data-ok')) {
      const row = t.closest('[data-s]');
      const [xi, si] = row.dataset.s.split(':').map(Number);
      const it = d.items[xi], s = it.sets[si];
      s.done = !s.done;
      if (s.done && s.v == null) { s.v = s.t; row.querySelector('[data-f=v]').value = s.t ?? ''; }
      row.classList.toggle('done', s.done);
      t.closest('.ex')?.classList.toggle('ex-done', it.sets.every(x => x.done));
      saveDraft(d); progress();
      if (s.done) { navigator.vibrate?.(15); startRest(it.rest, it.sets.every(x => x.done) ? 'Next exercise' : `Set ${si + 2}`); }
      return;
    }
    if (t.dataset.addset != null) {
      const it = d.items[+t.dataset.addset]; const last = it.sets[it.sets.length - 1];
      it.sets.push({ t: last.t, kg: last.kg, v: null, done: false }); saveDraft(d); rerender(); return;
    }
    if (t.dataset.rmset != null) { const it = d.items[+t.dataset.rmset]; if (it.sets.length > 1) it.sets.pop(); saveDraft(d); rerender(); return; }
    if (t.hasAttribute('data-cancel')) {
      sheet(`<h2>Discard this workout?</h2><p class="muted">Nothing gets saved.</p><div class="row" style="margin-top:14px"><button class="btn danger" data-yes>Discard</button><button class="btn" data-close>Keep going</button></div>`, (el, close) => {
        el.querySelector('[data-yes]').addEventListener('click', () => { close(); localStorage.removeItem(DRAFT); stopRest(); releaseWake(); c.go('train'); });
      });
      return;
    }
    if (t.hasAttribute('data-finish')) finish(c, d);
  });

  function rerender() { const y = scrollY; root.innerHTML = `<div class="view">${render(c, args)}</div>`; mount(root, c, args); scrollTo(0, y); }
}

let finishing = false;
async function finish(c, d) {
  if (finishing) return;
  const total = d.items.reduce((a, i) => a + i.sets.length, 0);
  const done = d.items.reduce((a, i) => a + i.sets.filter(s => s.done).length, 0);
  if (done === 0) { toast('Tick at least one set first', 'err'); return; }
  const go = async () => {
    if (finishing) return;
    finishing = true;
    stopRest(); releaseWake(); clearInterval(tick);
    const workouts = ofType(c.recs, 'workout');
    const exercises = d.items.map(it => ({
      exId: it.exId, name: it.name,
      sets: it.sets.filter(s => s.done).map(s => (it.kind === 'time' ? { secs: s.v ?? s.t, kg: s.kg ?? undefined, done: true } : { reps: s.v ?? s.t, kg: s.kg ?? undefined, done: true })),
    })).filter(e => e.sets.length);
    // PRs vs. history before this session
    const prs = [];
    for (const e of exercises) {
      const ex = EXERCISES[e.exId];
      if (ex.equip === 'gym') {
        const prev = bestE1rm(workouts, e.exId); const now = Math.max(...e.sets.map(s => e1rm(s.kg, s.reps) || 0));
        if (prev && now > prev) prs.push(`${ex.name}: ${fmtNum(now, 1)} kg e1RM (+${fmtNum(now - prev, 1)})`);
      } else {
        const prev = bestReps(workouts, e.exId); const now = Math.max(...e.sets.map(s => (ex.kind === 'time' ? s.secs : s.reps) || 0));
        if (prev && now > prev) prs.push(`${ex.name}: ${now} ${ex.kind === 'time' ? 's' : 'reps'} (+${now - prev})`);
      }
    }
    const before = computeGame(db.all(), c.s, c.today);
    const start = new Date(d.startedAt);
    const vol = exercises.reduce((a, e) => a + e.sets.reduce((b, s) => b + (s.kg || 0) * (s.reps || 0), 0), 0);
    await db.put({
      id: `workout:app:${uid()}`, type: 'workout', date: isoDate(start), source: 'app',
      data: { start: localIso(start), durationMin: Math.max(1, Math.round((Date.now() - d.startedAt) / 60000)), kind: 'strength', activity: d.title,
        plan: { week: d.week, sessionKey: d.key }, exercises, plannedSets: total, doneSets: done },
    }, { silent: true }).finally(() => { finishing = false; });
    localStorage.removeItem(DRAFT); // only after the workout is safely stored
    const after = computeGame(db.all(), c.s, c.today);
    const gain = before.ready && after.ready ? after.totalXp - before.totalXp : 0;
    const rustOff = before.ready && after.ready ? Math.max(0, (before.rust?.value || 0) - (after.rust?.value || 0)) : 0;
    const boss = (g) => g.bosses?.find(b => b.kind === 'weight' && b.current);
    const platesOff = before.ready && after.ready && boss(before) && boss(after) && boss(before).id === boss(after).id ? Math.max(0, (boss(before).armor || 0) - (boss(after).armor || 0)) : 0;
    c.go('today');
    c.refresh();
    sheet(`<div style="text-align:center">
      <div style="width:64px;height:64px;margin:0 auto 10px;border-radius:20px;display:grid;place-items:center;background:linear-gradient(135deg,var(--a1),var(--a2));color:#14161c;font-size:30px">${icon('trophy')}</div>
      <h2>${esc(d.title)} complete</h2>
      <p class="muted">${done}/${total} sets · ${Math.round((Date.now() - d.startedAt) / 60000)} min${vol ? ` · ${fmtNum(vol)} kg moved` : ''}</p></div>
      <div class="win-grid">
        ${gain ? `<div class="win"><b class="grad-text">+${fmtNum(gain)}</b><span>XP</span></div>` : ''}
        ${rustOff ? `<div class="win"><b class="good">-${fmtNum(rustOff)}</b><span>rust scraped off</span></div>` : ''}
        ${platesOff ? `<div class="win"><b class="good">${platesOff}</b><span>boss armor plate${platesOff > 1 ? 's' : ''} broken</span></div>` : ''}
        ${prs.length ? `<div class="win"><b class="good">${prs.length}</b><span>new record${prs.length > 1 ? 's' : ''}</span></div>` : ''}
      </div>
      ${prs.length ? `<div class="card flat" style="margin-top:12px"><div class="up">New personal records</div><div class="list">${prs.map(p => `<div class="li small">${icon('bolt', 'good')} ${esc(p)}</div>`).join('')}</div></div>` : ''}
      <button class="btn primary block lg" data-close style="margin-top:16px">Nice</button>`);
  };
  if (done / total < 0.5) {
    sheet(`<h2>Finish early?</h2><p class="muted">${done} of ${total} sets done. Short sessions still count, it is how habits survive busy weeks.</p>
      <div class="row" style="margin-top:14px"><button class="btn primary" data-yes>Finish and save</button><button class="btn" data-close>Keep going</button></div>`, (el, close) => {
      el.querySelector('[data-yes]').addEventListener('click', () => { close(); go(); });
    });
  } else go();
}

// ---------------------------------------------------------------- rest timer
function startRest(secs, label) {
  stopRest();
  if (!secs) return;
  const end = Date.now() + secs * 1000;
  const el = document.createElement('div');
  el.className = 'rest';
  el.innerHTML = `<div><div class="tiny dim">REST · ${esc(label)}</div><div class="t num">0:00</div></div><div class="bar"><i></i></div>
    <button class="icon-btn" data-plus aria-label="Add 15 seconds">+15</button><button class="icon-btn" data-skip aria-label="Skip rest">${icon('x')}</button>`;
  document.body.appendChild(el);
  let until = end, total = secs * 1000;
  const t = el.querySelector('.t'), b = el.querySelector('.bar i');
  el.querySelector('[data-plus]').onclick = () => { until += 15000; total += 15000; };
  el.querySelector('[data-skip]').onclick = stopRest;
  const loop = () => {
    if (!el.isConnected) { rest = null; return; } // removed by navigation: stop silently
    const left = Math.max(0, until - Date.now());
    t.textContent = `${Math.floor(Math.ceil(left / 1000) / 60)}:${pad(Math.ceil(left / 1000) % 60)}`;
    b.style.width = `${(left / total) * 100}%`;
    if (left <= 0) { beep(); navigator.vibrate?.([120, 80, 120]); stopRest(); return; }
    rest.raf = setTimeout(loop, 250);
  };
  rest = { el, raf: null };
  loop();
}
function stopRest() { if (rest) { clearTimeout(rest.raf); rest.el.remove(); rest = null; } }

function beep() {
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.value = 880; g.gain.value = 0.08;
    o.connect(g); g.connect(ac.destination); o.start();
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.35);
    o.stop(ac.currentTime + 0.36);
  } catch { /* audio not allowed: vibration still fires */ }
}

async function requestWake() { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* not critical */ } }
function releaseWake() { try { wakeLock?.release(); } catch { /* ignore */ } wakeLock = null; }
