import * as db from '../core/db.js';
import { icon, esc, toast, formData } from '../ui.js';
import { num, isoDate, nextMonday, fmtDate, round } from '../core/util.js';
import { defaultGoalWeight } from '../core/model.js';
import * as sync from '../core/sync.js';

export function render(c) {
  const s = c.s;
  const start = s.startDate || nextMonday(isoDate());
  return `<div class="stack" style="max-width:640px;margin:0 auto">
    <section class="hero">
      <div class="kicker">24 months · 8 seasons · 1 character</div>
      <div class="big">Welcome to <span class="grad-text">FORGE</span></div>
      <p class="muted" style="margin:8px 0 0">Drastic but healthy fat loss, muscle kept, everything turned into a game you can actually stick to. Set your baseline once; imports and the plan do the rest.</p>
    </section>
    ${sync.config() ? '' : `<div class="card tight row between"><span class="small muted">Already set up on another device?</span><a class="btn sm" href="#/more">${icon('cloud')} Connect sync</a></div>`}
    <form class="card stack" id="ob">
      <h2>Your baseline</h2>
      <div class="grid g2">
        <label class="field">First name (optional)<input name="name" type="text" maxlength="40" value="${esc(s.name)}"></label>
        <label class="field">Birth year<input name="birthYear" type="number" inputmode="numeric" min="1940" max="2015" value="${esc(s.birthYear ?? '')}" required></label>
        <label class="field">Height (cm)<input name="heightCm" type="number" inputmode="numeric" min="130" max="230" value="${esc(s.heightCm ?? '')}" required></label>
        <label class="field">Weight today (kg)<input name="startWeightKg" type="number" inputmode="decimal" step="0.1" min="40" max="300" value="${esc(s.startWeightKg ?? '')}" required></label>
        <label class="field">Goal weight (kg)<input name="goalWeightKg" type="number" inputmode="decimal" step="0.1" value="${esc(s.goalWeightKg ?? '')}" placeholder="BMI 24 suggestion"></label>
        <label class="field">Season 1 starts (a Monday)<input name="startDate" type="date" value="${esc(start)}" required></label>
      </div>
      <h2 style="margin-top:6px">Home phase</h2>
      <div class="grid g2">
        <label class="field">Kettlebell weight (kg)<input name="kbKg" type="number" step="0.5" value="${esc(s.kbKg)}"></label>
        <label class="field">Weeks at home before the gym<input name="homeWeeks" type="number" min="0" max="26" value="${esc(s.homeWeeks)}"></label>
      </div>
      <p class="small dim">${icon('info')} Rate engine: up to 1 % body weight per week while body fat is high, slowing automatically as you get leaner. Every 13th week is a diet break + deload. Protein 2 g per kg goal weight.</p>
      <button class="btn primary lg block">${icon('flame')} Start the run</button>
    </form>
  </div>`;
}

export function mount(root, c) {
  const form = root.querySelector('#ob');
  const goal = form.querySelector('[name=goalWeightKg]');
  const h = form.querySelector('[name=heightCm]');
  h.addEventListener('input', () => { const g = defaultGoalWeight({ heightCm: num(h.value) }); if (g) goal.placeholder = `${g} (BMI 24)`; });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = formData(form);
    let start = f.startDate;
    if (start) start = nextMonday(start);
    const patch = {
      name: f.name.trim(), birthYear: num(f.birthYear), heightCm: num(f.heightCm), startWeightKg: num(f.startWeightKg),
      goalWeightKg: num(f.goalWeightKg) || defaultGoalWeight({ heightCm: num(f.heightCm) }), startDate: start,
      kbKg: num(f.kbKg) || 12, homeWeeks: Math.max(0, Math.min(26, num(f.homeWeeks) ?? 8)), onboarded: true,
    };
    if (!patch.heightCm || !patch.startWeightKg) { toast('Height and weight are needed', 'err'); return; }
    await db.saveSettings(patch);
    // The baseline weight is also the first data point of the trend.
    const today = isoDate();
    if (!c.series.some(p => p.date === today)) await db.put({ id: `body:manual:${today}`, type: 'body', date: today, source: 'manual', data: { weightKg: round(patch.startWeightKg, 2), time: '07:00' } });
    toast(`${icon('flame')} Season 1 starts ${fmtDate(start, { weekday: 'long', day: 'numeric', month: 'long' })}`);
    c.go('today');
  });
}
