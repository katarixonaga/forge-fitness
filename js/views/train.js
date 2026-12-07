import { icon, esc } from '../ui.js';
import { planWeek, resolveItem, nextTarget, EXERCISES, LADDERS, bestE1rm, bestReps } from '../core/program.js';
import { ofType } from '../core/model.js';
import { fmtDate, fmtNum, addDays } from '../core/util.js';
import { SEASON_WEEKS, TOTAL_WEEKS, SEASON_META } from '../core/defaults.js';
import { estMinutes } from './today.js';
import { thumb, exerciseSheet, guide } from '../exercise.js';
import { MUSCLES } from '../core/guides.js';

export function render(c, args) {
  const workouts = ofType(c.recs, 'workout');
  if (args[0] === 'history') return history(c, workouts);
  if (args[0] === 'library') return library(c, workouts);
  const w = args[0] === 'week' ? Math.max(0, Math.min(TOTAL_WEEKS - 1, +args[1] || 0)) : Math.max(0, c.week);
  const plan = planWeek(c.s, w);
  const gw = c.game.weeks?.[w];
  const doneSet = new Set(gw?.done || []);

  return `<div class="stack">
    <div class="row between wrap">
      <div><div class="up">Season ${plan.season + 1} · ${esc(SEASON_META[plan.season].name)}</div><h1>Week ${w + 1}<span class="dim" style="font-size:16px"> of ${TOTAL_WEEKS}</span></h1>
        <div class="muted small">${plan.start ? fmtDate(plan.start) + ' to ' + fmtDate(addDays(plan.start, 6)) : ''} · ${phaseText(plan, c.s)}</div></div>
      <div class="row">
        <a class="icon-btn" href="#/train/week/${Math.max(0, w - 1)}" aria-label="Previous week">${icon('back')}</a>
        ${w !== c.week ? `<a class="btn sm" href="#/train">This week</a>` : ''}
        <a class="icon-btn" href="#/train/week/${Math.min(TOTAL_WEEKS - 1, w + 1)}" aria-label="Next week">${icon('chev')}</a>
      </div>
    </div>
    <div class="pill-steps" aria-label="Season progress">${[...Array(SEASON_WEEKS)].map((_, i) => `<i class="${i <= plan.seasonWeek ? 'on' : ''}"></i>`).join('')}</div>
    ${plan.isDietBreak ? `<div class="card tight"><b class="good">${icon('leaf')} Diet break + deload.</b> <span class="muted small">Eat at maintenance, one set less per exercise. Comes back stronger, hunger hormones reset.</span></div>` : ''}
    <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(300px,1fr))">
      ${plan.sessions.map(s => sessionCard(s, c, workouts, doneSet, w)).join('')}
    </div>
    <div class="grid g2">
      <a class="btn" href="#/train/history">${icon('chart')} Workout history</a>
      <a class="btn" href="#/train/library">${icon('dumbbell')} Exercises & PRs</a>
    </div>
  </div>`;
}

function phaseText(plan, s) {
  if (plan.phase === 'home') return `Home: 12 kg bell + bodyweight (week ${plan.week + 1} of ${s.homeWeeks})`;
  if (plan.phase === 'calibration') return 'First gym week: find working weights at RPE 7';
  return `Upper / Lower x4 · ${plan.style === 'str' ? 'strength rep ranges' : 'hypertrophy rep ranges'}`;
}

function sessionCard(s, c, workouts, doneSet, w) {
  if (s.kind === 'cardio') {
    return `<div class="card"><div class="row"><span class="ico-box">${icon('walk')}</span><div class="grow"><h3>${esc(s.title)}</h3><div class="small muted">${esc(s.sub)} · nose-breathing pace, you could still talk</div></div></div>
      <div class="small dim" style="margin-top:10px">Counts automatically from watch workouts (Samsung import) of 20+ min, or log it on Today.</div></div>`;
  }
  const done = doneSet.has(s.key);
  const items = s.items.map(i => resolveItem(i, workouts));
  return `<div class="card ${done ? '' : ''}">
    <div class="row between"><div><div class="row" style="gap:8px"><h3>${esc(s.title)}</h3>${done ? `<span class="chip good">${icon('check')}done</span>` : ''}${s.optional ? '<span class="chip">optional</span>' : ''}${s.deload ? '<span class="chip good">deload</span>' : ''}</div>
      <div class="small muted">${esc(s.sub)} · ~${estMinutes(s)} min</div></div>
      ${w === c.week ? `<a class="btn sm ${done ? '' : 'primary'}" href="#/workout/${s.key}">${icon('play')}${done ? 'Again' : 'Start'}</a>` : ''}</div>
    <div class="list" style="margin-top:6px">
      ${items.map(i => {
        const ex = EXERCISES[i.exId];
        const t = nextTarget(i, workouts, c.s);
        const unit = ex.kind === 'time' ? 's' : '';
        const tgt = t.sets[0];
        const kg = tgt.kg ? ` @ ${fmtNum(tgt.kg, tgt.kg % 1 ? 1 : 0)} kg` : '';
        return `<button class="li link ex-row" data-ex="${esc(i.exId)}">${thumb(i.exId)}<div class="grow" style="text-align:left"><div class="t" style="font-size:14px">${esc(ex.name)}${i.ladder ? ` <span class="chip" style="padding:1px 7px;font-size:10.5px">L${i.ladderPos + 1}/${i.ladderLen}</span>` : ''}</div>
          <div class="s">${i.sets} × ${i.min}${i.max !== i.min ? '-' + i.max : ''}${unit}${ex.uni ? ' /side' : ''} · next: ${tgt.reps ?? tgt.secs}${unit}${kg}</div></div>${icon('chev', 'dim')}</button>`;
      }).join('')}
    </div></div>`;
}

function history(c, workouts) {
  const list = [...workouts].sort((a, b) => (b.data.start || b.date).localeCompare(a.data.start || a.date)).slice(0, 120);
  return `<div class="stack">
    <div class="row"><a class="icon-btn" href="#/train" aria-label="Back">${icon('back')}</a><h1>History</h1></div>
    <div class="card"><div class="list">
      ${list.length ? list.map(w => {
        const d = w.data;
        const sets = d.exercises ? d.exercises.reduce((a, e) => a + e.sets.filter(s => s.done !== false).length, 0) : 0;
        const vol = d.exercises ? d.exercises.reduce((a, e) => a + e.sets.reduce((b, s) => b + (s.done !== false ? (s.kg || 0) * (s.reps || 0) : 0), 0), 0) : 0;
        return `<div class="li"><span class="ico-box">${icon(d.kind === 'strength' ? 'dumbbell' : d.kind === 'cardio' ? 'walk' : 'bolt')}</span>
          <div class="grow"><div class="t">${esc(d.activity || d.kind)}</div><div class="s">${fmtDate(w.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · ${fmtNum(d.durationMin)} min${sets ? ` · ${sets} sets` : ''}${vol ? ` · ${fmtNum(vol)} kg volume` : ''}${d.avgHr ? ` · ♥ ${fmtNum(d.avgHr)}` : ''}${d.kcal ? ` · ${fmtNum(d.kcal)} kcal` : ''}</div></div>
          <span class="chip">${esc(w.source)}</span></div>`;
      }).join('') : '<div class="dim small">No workouts yet.</div>'}
    </div></div></div>`;
}

function library(c, workouts) {
  const used = new Set(workouts.flatMap(w => (w.data.exercises || []).map(e => e.exId)));
  const groups = {};
  for (const ex of Object.values(EXERCISES)) (groups[ex.equip === 'gym' ? 'Gym' : 'Home: kettlebell + bodyweight'] ||= []).push(ex);
  return `<div class="stack">
    <div class="row"><a class="icon-btn" href="#/train" aria-label="Back">${icon('back')}</a><h1>Exercises & PRs</h1></div>
    <p class="small muted" style="margin:-4px 0 0">Tap any exercise for the animated how-to, muscles, mistakes and your history.</p>
    ${Object.entries(groups).map(([g, list]) => `<div class="card"><h3>${g}</h3><div class="lib" style="margin-top:10px">
      ${list.sort((a, b) => used.has(b.id) - used.has(a.id)).map(ex => {
        const pr = ex.equip === 'gym' ? bestE1rm(workouts, ex.id) : bestReps(workouts, ex.id);
        const gd = guide(ex.id);
        return `<button class="lib-card" data-ex="${ex.id}">${thumb(ex.id, 'lib-fig')}
          <div class="lib-n">${esc(ex.name)}</div>
          <div class="lib-m">${gd ? gd.primary.map(m => esc(MUSCLES[m] || m)).join(', ') : esc(ex.group)}</div>
          ${pr ? `<span class="chip accent lib-pr">${ex.equip === 'gym' ? fmtNum(pr, 1) + ' kg' : fmtNum(pr) + (ex.kind === 'time' ? ' s' : ' reps')}</span>` : ''}</button>`;
      }).join('')}</div></div>`).join('')}
  </div>`;
}

export function mount(root, c) {
  root.querySelectorAll('[data-ex]').forEach(b => b.addEventListener('click', () => exerciseSheet(c, b.dataset.ex)));
}
