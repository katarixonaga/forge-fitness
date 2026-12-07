// Exercise guide sheet + figure helpers shared by the logger, the plan and the library.

import { EXERCISES, bestE1rm, bestReps } from './core/program.js';
import { GUIDES, MUSCLES } from './core/guides.js';
import { ofType } from './core/model.js';
import { animateFigure, figureSvg, hasFigure } from './figure.js';
import { sheet, icon, esc } from './ui.js';
import { fmtNum, fmtDate } from './core/util.js';

export const guide = (exId) => GUIDES[exId] || null;
const prim = (exId) => GUIDES[exId]?.primary || [];

/** Small static figure for lists. */
export function thumb(exId, cls = 'thumb') {
  if (!hasFigure(exId)) return `<span class="${cls} empty">${icon('dumbbell')}</span>`;
  return `<span class="${cls}">${figureSvg(exId, { muscles: prim(exId) })}</span>`;
}

/** Animate every [data-fig] element inside root (value = exercise id). */
export function mountFigures(root) {
  root.querySelectorAll('[data-fig]').forEach(el => animateFigure(el, el.dataset.fig, { muscles: prim(el.dataset.fig) }));
}

/** Turn backtick ids in guide text into links that open that exercise. */
function linkify(text) {
  return esc(text).replace(/`([a-z0-9_]+)`/g, (m, id) => EXERCISES[id] ? `<button class="linkbtn" data-ex="${id}">${esc(EXERCISES[id].name)}</button>` : esc(id));
}

function historyFor(c, exId) {
  const ex = EXERCISES[exId];
  const rows = [];
  for (const w of ofType(c.recs, 'workout')) {
    const e = (w.data.exercises || []).find(x => x.exId === exId);
    if (!e) continue;
    const sets = (e.sets || []).filter(s => s.done !== false);
    if (!sets.length) continue;
    const txt = sets.map(s => ex.kind === 'time' ? `${s.secs}s` : `${s.reps}${s.kg ? '×' + fmtNum(s.kg, s.kg % 1 ? 1 : 0) : ''}`).join(' · ');
    rows.push({ date: w.date, txt });
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
}

/** Full how-to sheet for one exercise. */
export function exerciseSheet(c, exId) {
  const ex = EXERCISES[exId];
  if (!ex) return;
  const g = guide(exId);
  const workouts = ofType(c.recs, 'workout');
  const pr = ex.equip === 'gym' ? bestE1rm(workouts, exId) : bestReps(workouts, exId);
  const hist = historyFor(c, exId);
  const chips = (list, cls) => list.map(m => `<span class="chip ${cls}">${esc(MUSCLES[m] || m)}</span>`).join('');
  const sec = (title, ic, body) => body ? `<div class="g-sec"><div class="g-h">${icon(ic)}${title}</div>${body}</div>` : '';
  const ol = (list) => list?.length ? `<ol class="g-steps">${list.map(x => `<li>${linkify(x)}</li>`).join('')}</ol>` : '';
  const equip = ex.equip === 'kb' ? 'Kettlebell' : ex.equip === 'bw' ? 'Bodyweight' : 'Gym';

  sheet(`
    <div class="g-top">
      <div class="g-fig" data-fig="${exId}"></div>
      <div class="g-meta">
        <div class="up">${equip} · ${esc(ex.group)}${ex.uni ? ' · per side' : ''}</div>
        <h2>${esc(ex.name)}</h2>
        ${g ? `<p class="muted small" style="margin:6px 0 0">${linkify(g.summary)}</p>` : ''}
        ${g ? `<div class="row wrap" style="margin-top:10px;gap:6px">${chips(g.primary, 'accent')}${chips(g.secondary || [], '')}</div>` : ''}
        ${pr ? `<div class="g-pr">${icon('bolt')} Your best: <b>${ex.equip === 'gym' ? fmtNum(pr, 1) + ' kg e1RM' : fmtNum(pr) + (ex.kind === 'time' ? ' s' : ' reps')}</b></div>` : ''}
      </div>
    </div>
    ${g ? `
      ${g.safety ? `<div class="g-safety">${icon('alert')}<span>${linkify(g.safety)}</span></div>` : ''}
      ${sec('Set up', 'target', ol(g.setup))}
      ${sec('The movement', 'play', ol(g.steps))}
      <div class="grid g2" style="gap:10px">
        ${sec('Breathe', 'drop', `<p class="small">${linkify(g.breathe)}</p>`)}
        ${sec('Feel it', 'heart', `<p class="small">${linkify(g.feel)}</p>`)}
      </div>
      ${sec('Common mistakes', 'x', `<ul class="g-miss">${g.mistakes.map(m => { const [a, ...b] = m.split(':'); return `<li>${b.length ? `<b>${esc(a)}:</b>${linkify(b.join(':'))}` : linkify(m)}</li>`; }).join('')}</ul>`)}
      <div class="grid g2" style="gap:10px">
        ${sec('Too hard?', 'minus', `<p class="small">${linkify(g.easier)}</p>`)}
        ${sec('Too easy?', 'plus', `<p class="small">${linkify(g.harder)}</p>`)}
      </div>`
    : `<ul class="cues">${ex.cues.map(q => `<li>${esc(q)}</li>`).join('')}</ul>`}
    ${ex.cues?.length ? sec('Quick cues', 'spark', `<div class="row wrap" style="gap:6px">${ex.cues.map(q => `<span class="chip">${esc(q)}</span>`).join('')}</div>`) : ''}
    ${hist.length ? sec('Your last sessions', 'chart', `<div class="list">${hist.map(h => `<div class="li" style="padding:7px 0"><span class="small dim" style="width:86px">${fmtDate(h.date, { day: 'numeric', month: 'short' })}</span><span class="small num">${esc(h.txt)}</span></div>`).join('')}</div>`) : ''}
    <button class="btn block" data-close style="margin-top:14px">Got it</button>`, (el) => {
    mountFigures(el);
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-ex]');
      if (!b) return;
      el.closest('.scrim')?._close?.();
      exerciseSheet(c, b.dataset.ex);
    });
  });
}
