import * as db from '../core/db.js';
import { icon, esc, toast, formData } from '../ui.js';
import { num, isoDate, nextMonday, mondayOf, fmtDate, round, fmtNum, daysBetween, addDays } from '../core/util.js';
import { TOTAL_WEEKS } from '../core/defaults.js';
import { defaultGoalWeight } from '../core/model.js';
import { XP } from '../core/game.js';
import { importAny, resultsHtml, dropZone, wireDropZone, weightNear, historySpan } from '../importflow.js';
import * as sync from '../core/sync.js';

let results = null;
let draft = null; // form values kept across re-renders while importing

const snap = (d, today) => (d <= today ? mondayOf(d) : nextMonday(d));
const longDate = (d) => fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

// The run is 104 weeks; a start further back than that would leave nothing to play.
const earliestStart = (today) => mondayOf(addDays(today, -(TOTAL_WEEKS - 1) * 7));

function historyCard(span, today) {
  if (!span) return '';
  const first = span.firstWeigh && span.firstWeigh < earliestStart(today) ? earliestStart(today) : span.firstWeigh;
  const clipped = first && first !== span.firstWeigh;
  const parts = [
    span.weighIns && `${fmtNum(span.weighIns)} weigh-ins`, span.workouts && `${fmtNum(span.workouts)} workouts`,
    span.days && `${fmtNum(span.days)} days of steps`, span.sleep && `${fmtNum(span.sleep)} nights`, span.food && `${fmtNum(span.food)} food days`,
  ].filter(Boolean);
  return `<div class="hist">
    <div class="row between wrap"><b>${icon('check', 'good')} History on this device</b><span class="chip">${fmtDate(span.from, { month: 'short', year: 'numeric' })} to ${fmtDate(span.to, { month: 'short', year: 'numeric' })}</span></div>
    <div class="small muted" style="margin-top:4px">${parts.join(' · ') || 'No usable records yet'}</div>
    ${first ? `<button class="btn sm" type="button" id="use-first" data-date="${first}" style="margin-top:10px">${icon('target')} ${clipped ? 'Start the run as early as possible' : 'Start the run at my first weigh-in'} (${fmtDate(first, { day: 'numeric', month: 'short', year: 'numeric' })})</button>
    ${clipped ? `<div class="tiny dim" style="margin-top:6px">Your history goes back further, but a run is 104 weeks, so this is the earliest start that still leaves a current week.</div>` : ''}` : ''}
  </div>`;
}

export function render(c) {
  const s = { ...c.s, ...(draft || {}) };
  const today = isoDate();
  const start = s.startDate || nextMonday(today);
  const span = historySpan(c.recs);
  return `<div class="stack" style="max-width:680px;margin:0 auto">
    <section class="hero">
      <div class="kicker">24 months · 8 seasons · 1 character</div>
      <div class="big">Welcome to <span class="grad-text">FORGE</span></div>
      <p class="muted" style="margin:8px 0 0">Drastic but healthy fat loss, muscle kept, everything turned into a game you can actually stick to. Bring your history if you have it, set your baseline once; imports and the plan do the rest.</p>
    </section>
    ${sync.config() ? '' : `<div class="card tight row between"><span class="small muted">Already set up on another device?</span><a class="btn sm" href="#/more">${icon('cloud')} Connect sync</a></div>`}

    <div class="card" id="import">
      <div class="row between"><h2><span class="stepno">1</span>Bring your history <span class="dim small" style="font-weight:500">optional</span></h2><span class="chip">${icon('shield')} stays on this device</span></div>
      <p class="small muted" style="margin:6px 0 0">Samsung Health, Mi scale (Zepp Life), a food CSV or a FORGE backup. Weight, workouts, steps, sleep and food come in; duplicates are skipped, so you can add more later in Data & settings.</p>
      ${dropZone({ compact: true })}
      <div id="import-out">${results ? resultsHtml(results) : ''}</div>
      ${historyCard(span, today)}
    </div>

    <form class="card stack" id="ob">
      <h2><span class="stepno">2</span>Your baseline</h2>
      <div class="grid g2">
        <label class="field">First name (optional)<input name="name" type="text" maxlength="40" value="${esc(s.name)}"></label>
        <label class="field">Birth year<input name="birthYear" type="number" inputmode="numeric" min="1940" max="2015" value="${esc(s.birthYear ?? '')}" required></label>
        <label class="field">Height (cm)<input name="heightCm" type="number" inputmode="numeric" min="130" max="230" value="${esc(s.heightCm ?? '')}" required></label>
        <label class="field">Season 1 starts<input name="startDate" type="date" value="${esc(start)}" required></label>
        <label class="field"><span id="sw-label">Weight at the start (kg)</span><input name="startWeightKg" type="number" inputmode="decimal" step="0.1" min="40" max="300" value="${esc(s.startWeightKg ?? '')}" required></label>
        <label class="field">Goal weight (kg)<input name="goalWeightKg" type="number" inputmode="decimal" step="0.1" value="${esc(s.goalWeightKg ?? '')}" placeholder="BMI 24 suggestion"></label>
      </div>
      <p class="small dim" id="start-note" style="margin:0"></p>

      <h2 style="margin-top:6px"><span class="stepno">3</span>Home phase</h2>
      <div class="grid g2">
        <label class="field">Kettlebell weight (kg)<input name="kbKg" type="number" step="0.5" value="${esc(s.kbKg)}"></label>
        <label class="field">Weeks at home before the gym<input name="homeWeeks" type="number" min="0" max="26" value="${esc(s.homeWeeks)}"></label>
      </div>

      <h2 style="margin-top:6px"><span class="stepno">4</span>Rules of the forge</h2>
      <ul class="rules">
        <li>${icon('flame')}<span><b>Show up, level up.</b> Sessions, weigh-ins, steps, protein and sleep all pay XP. Your level never goes down.</span></li>
        <li>${icon('rust')}<span><b>Rust.</b> Every missed session rusts your character and dulls its stats. Work grinds it off; a comeback week scrapes off a lot at once.</span></li>
        <li>${icon('skull')}<span><b>Shame cards.</b> An unshielded missed week stays on your record until a perfect week redeems it.</span></li>
        <li>${icon('shield')}<span><b>Shields and pauses.</b> Every 4-week streak earns a shield; sick or away, pause up to 2 weeks per season.</span></li>
        <li>${icon('gift')}<span><b>Real rewards.</b> Tie things you want to levels, bosses or seasons in the Season tab.</span></li>
      </ul>
      <label class="check"><input type="checkbox" name="hardMode" ${s.hardMode !== false ? 'checked' : ''}> <span><b>Hard mode</b> <span class="small muted">· a missed planned session costs ${-XP.missedSession} season XP, a week with zero sessions ${-XP.zeroWeek} more. Recommended.</span></span></label>
      <p class="small dim" style="margin:0">${icon('info')} Rate engine: up to 1 % body weight per week while body fat is high, slowing automatically as you get leaner. Every 13th week is a diet break + deload. Protein 2 g per kg goal weight.</p>
      <button class="btn primary lg block">${icon('flame')} Start the run</button>
    </form>
  </div>`;
}

export function mount(root, c) {
  const form = root.querySelector('#ob');
  const goal = form.querySelector('[name=goalWeightKg]');
  const h = form.querySelector('[name=heightCm]');
  const sd = form.querySelector('[name=startDate]');
  const sw = form.querySelector('[name=startWeightKg]');
  const note = root.querySelector('#start-note');
  const swLabel = root.querySelector('#sw-label');
  const today = isoDate();
  let swTouched = !!draft?.startWeightKg;
  sw.addEventListener('input', () => { swTouched = true; });

  const setGoalHint = () => { const g = defaultGoalWeight({ heightCm: num(h.value) }); if (g) goal.placeholder = `${g} (BMI 24)`; };
  h.addEventListener('input', setGoalHint); setGoalHint();

  // Explain what the chosen start date means and pull the weight for that day from the history.
  const onStart = () => {
    if (!sd.value) { note.textContent = ''; return; }
    let start = snap(sd.value, today);
    if (start < earliestStart(today)) { start = earliestStart(today); sd.value = start; }
    const past = start < today;
    const near = weightNear(c.recs, start);
    if (near && (!swTouched || !sw.value)) { sw.value = round(near.kg, 1); swTouched = false; }
    swLabel.textContent = past ? 'Weight at the start (kg)' : 'Weight today (kg)';
    const weeks = Math.floor(daysBetween(start, today) / 7);
    note.innerHTML = `${icon('info')} Season 1 starts <b>${esc(longDate(start))}</b>${start !== sd.value ? ' (the Monday of that week)' : ''}. ` +
      (past ? `That is ${weeks} week${weeks === 1 ? '' : 's'} ago: ${mondayOf(today) < today ? 'those weeks, and this one, are' : 'those are'} <b>grace weeks</b>. Imported workouts, steps and weigh-ins in them still earn XP and count for your streak, but they are never punished. The rules start ${mondayOf(today) < today ? 'next Monday' : 'this week'}.` : 'The days before are for setting your baseline.') +
      (near ? ` Start weight taken from your weigh-in on ${esc(fmtDate(near.date, { day: 'numeric', month: 'short' }))}.` : past ? ' No weigh-in near that date; type it if you know it.' : '');
  };
  sd.addEventListener('change', onStart); onStart();

  root.querySelector('#use-first')?.addEventListener('click', (e) => { sd.value = e.currentTarget.dataset.date; swTouched = false; onStart(); form.scrollIntoView({ behavior: 'smooth', block: 'start' }); });

  wireDropZone(root, async (files) => {
    draft = formData(form); if (!swTouched) delete draft.startWeightKg;
    root.querySelector('#import-out').innerHTML = `<div class="small muted" style="margin-top:12px">${icon('refresh')} Reading ${files.length} file(s)… a large Samsung export can take a minute.</div>`;
    results = await importAny(files);
    c.refresh();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = formData(form);
    let start = f.startDate ? snap(f.startDate, today) : nextMonday(today);
    if (start < earliestStart(today)) start = earliestStart(today);
    const patch = {
      name: f.name.trim(), birthYear: num(f.birthYear), heightCm: num(f.heightCm), startWeightKg: num(f.startWeightKg),
      goalWeightKg: num(f.goalWeightKg) || defaultGoalWeight({ heightCm: num(f.heightCm) }), startDate: start,
      trackingFrom: start < today ? today : null, rulesV2: true, hardMode: !!f.hardMode,
      kbKg: num(f.kbKg) || 12, homeWeeks: Math.max(0, Math.min(26, num(f.homeWeeks) ?? 8)), onboarded: true,
    };
    if (!patch.heightCm || !patch.startWeightKg) { toast('Height and weight are needed', 'err'); return; }
    await db.saveSettings(patch);
    // The baseline weight is also the first data point of the trend, unless the history already has one there.
    const at = start < today ? start : today;
    if (!weightNear(c.recs, at, 3)) await db.put({ id: `body:manual:${at}`, type: 'body', date: at, source: 'manual', data: { weightKg: round(patch.startWeightKg, 2), time: '07:00' } });
    results = null; draft = null;
    toast(`${icon('flame')} Season 1 ${start <= today ? 'started' : 'starts'} ${fmtDate(start, { weekday: 'long', day: 'numeric', month: 'long' })}`);
    c.go('today');
  });
}
