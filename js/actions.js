// Quick-log sheets shared by several views. Each writes one record.

import * as db from './core/db.js';
import { isoDate, num, pad, uid, round } from './core/util.js';
import { weekKey } from './core/program.js';
import { scans } from './core/model.js';
import { sheet, toast, icon, esc, formData } from './ui.js';
import { bpFields, readBp, saveBp, bpHabit, BP_HOW } from './checkins.js';

const validDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && d <= isoDate();
const nowHM = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

export function logWeight(c) {
  const last = c.series[c.series.length - 1];
  sheet(`
    <h2>Morning weigh-in</h2>
    <p class="muted small">After the toilet, before coffee. The trend smooths out daily noise, so any number is fine.</p>
    <form class="stack" style="margin-top:14px">
      <div class="grid g2">
        <label class="field">Weight (kg)<input name="kg" type="number" inputmode="decimal" step="0.1" min="30" max="300" placeholder="${esc(last ? last.kg : '')}" required></label>
        <label class="field">Date<input name="date" type="date" required value="${esc(isoDate())}" max="${esc(isoDate())}"></label>
      </div>
      <details class="more" ${bpHabit(c) ? 'open' : ''}><summary>+ Blood pressure (optional)</summary>
        <p class="tiny dim" style="margin:8px 0 4px">${esc(BP_HOW)}</p>
        ${bpFields()}
      </details>
      <details class="more"><summary>+ Scale extras (optional)</summary>
        <div class="grid g2" style="margin-top:10px">
          <label class="field">Body fat %<input name="bf" type="number" inputmode="decimal" step="0.1"></label>
          <label class="field">Muscle kg<input name="mus" type="number" inputmode="decimal" step="0.1"></label>
        </div>
      </details>
      <button class="btn primary lg block" type="submit">${icon('check')} Save</button>
    </form>`, (el, close) => {
    el.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = formData(el);
      if (!validDay(f.date)) { toast('Pick a valid date, not in the future', 'err'); return; }
      const kg = num(f.kg);
      if (!kg || kg < 30 || kg > 300) { toast('Enter a weight between 30 and 300 kg', 'err'); return; }
      const bp = readBp(f);
      if (bp.error) { toast(bp.error, 'err'); return; }
      const data = { weightKg: round(kg, 2), time: f.date === isoDate() ? nowHM() : '07:00' };
      if (num(f.bf)) data.bodyFatPct = num(f.bf);
      if (num(f.mus)) data.muscleKg = num(f.mus);
      await db.put({ id: `body:manual:${f.date}`, type: 'body', date: f.date, source: 'manual', data });
      close();
      if (bp.data) await saveBp(f.date, bp.data);
    });
  });
}

export function logCardio(c, preset = {}) {
  const kinds = [['Walk', 'walk'], ['Bike', 'bike'], ['Run', 'walk'], ['Incline walk', 'walk'], ['Other', 'bolt']];
  sheet(`
    <h2>Log cardio</h2>
    <p class="muted small">Watch workouts arrive with the Samsung Health import; use this for anything else.</p>
    <form class="stack" style="margin-top:14px">
      <div class="seg" role="radiogroup" style="flex-wrap:wrap">${kinds.map(([k], i) => `<button type="button" data-k="${k}" class="${(preset.activity || 'Walk') === k ? 'on' : ''}">${k}</button>`).join('')}</div>
      <div class="grid g2">
        <label class="field">Minutes<input name="min" type="number" inputmode="numeric" min="5" max="600" value="${esc(preset.minutes || 40)}" required></label>
        <label class="field">Date<input name="date" type="date" required value="${esc(isoDate())}" max="${esc(isoDate())}"></label>
      </div>
      <label class="field">Distance km (optional)<input name="km" type="number" inputmode="decimal" step="0.1"></label>
      <button class="btn primary lg block" type="submit">${icon('check')} Save</button>
    </form>`, (el, close) => {
    let act = preset.activity || 'Walk';
    el.querySelectorAll('[data-k]').forEach(b => b.addEventListener('click', () => { act = b.dataset.k; el.querySelectorAll('[data-k]').forEach(x => x.classList.toggle('on', x === b)); }));
    el.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = formData(el);
      if (!validDay(f.date)) { toast('Pick a valid date, not in the future', 'err'); return; }
      const mins = num(f.min);
      if (!mins || mins < 5) { toast('At least 5 minutes', 'err'); return; }
      const start = `${f.date}T${f.date === isoDate() ? nowHM() : '18:00'}`;
      await db.put({ id: `workout:manual:${uid()}`, type: 'workout', date: f.date, source: 'manual',
        data: { start, durationMin: mins, kind: 'cardio', activity: act, distanceKm: num(f.km) || undefined } });
      close();
    });
  });
}

export function logFood(c) {
  const ex = db.get(`nutrition:manual:${isoDate()}`)?.data || {};
  const en = c.en;
  sheet(`
    <h2>Food for the day</h2>
    <p class="muted small">Totals from Foodvisor's daily summary are enough. ${en ? `Target: <b>${en.targetKcal} kcal</b>, <b>${en.proteinG} g protein</b>.` : ''}</p>
    <form class="stack" style="margin-top:14px">
      <label class="field">Date<input name="date" type="date" required value="${esc(isoDate())}" max="${esc(isoDate())}"></label>
      <div class="grid g2">
        <label class="field">Calories (kcal)<input name="kcal" type="number" inputmode="numeric" value="${esc(ex.kcal ?? '')}" required></label>
        <label class="field">Protein (g)<input name="p" type="number" inputmode="numeric" value="${esc(ex.proteinG ?? '')}"></label>
        <label class="field">Carbs (g)<input name="c" type="number" inputmode="numeric" value="${esc(ex.carbsG ?? '')}"></label>
        <label class="field">Fat (g)<input name="f" type="number" inputmode="numeric" value="${esc(ex.fatG ?? '')}"></label>
      </div>
      <button class="btn primary lg block" type="submit">${icon('check')} Save</button>
    </form>`, (el, close) => {
    el.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = formData(el);
      if (!validDay(f.date)) { toast('Pick a valid date, not in the future', 'err'); return; }
      const kcal = num(f.kcal);
      if (!kcal || kcal < 200 || kcal > 10000) { toast('Calories look off', 'err'); return; }
      const data = { kcal };
      if (num(f.p) != null) data.proteinG = num(f.p);
      if (num(f.c) != null) data.carbsG = num(f.c);
      if (num(f.f) != null) data.fatG = num(f.f);
      await db.put({ id: `nutrition:manual:${f.date}`, type: 'nutrition', date: f.date, source: 'manual', data });
      close();
    });
  });
}

const SCAN_CORE = [
  ['weightKg', 'Weight', 'kg'], ['bodyFatPct', 'Body fat', '%'], ['bodyFatKg', 'Fat mass', 'kg'], ['muscleKg', 'Muscle mass', 'kg'],
  ['visceral', 'Visceral fat', 'level'], ['bmrKcal', 'BMR', 'kcal'], ['phaseAngle', 'Phase angle', '°'], ['bioAge', 'BioAge', 'yrs'],
  ['bodyWaterL', 'Body water', 'L'], ['bodyWaterPct', 'Body water', '%'], ['ecwL', 'Extracellular water', 'L'], ['bmi', 'BMI', ''],
];
const SEGS = [['ArmL', 'Left arm'], ['ArmR', 'Right arm'], ['LegL', 'Left leg'], ['LegR', 'Right leg'], ['Torso', 'Torso']];

export function logScan(c, existingId = null) {
  const all = scans(c.recs);
  const prev = all[all.length - 1]?.data || {};
  const ex = existingId ? db.get(existingId) : null;
  const v = ex?.data || {};
  const f = (k, l, u) => `<label class="field">${l}${u ? ` <span class="dim">(${u})</span>` : ''}<input name="${k}" type="number" inputmode="decimal" step="any" value="${esc(v[k] ?? '')}" placeholder="${esc(prev[k] ?? '')}"></label>`;
  sheet(`
    <h2>Gym body scan</h2>
    <p class="muted small">Copy the numbers from the Fitness First scan (EGYM / seca). Grey placeholders show your last scan. Only weight is required.</p>
    <form class="stack" style="margin-top:12px">
      <div class="grid g2">
        <label class="field">Date<input name="date" type="date" required value="${esc(ex?.date || isoDate())}" max="${esc(isoDate())}"></label>
        <label class="check" style="margin-top:22px"><input type="checkbox" name="fasted" ${v.fasted !== false ? 'checked' : ''}> Fasted, morning</label>
      </div>
      <div class="up">Core</div>
      <div class="grid g2">${SCAN_CORE.map(([k, l, u]) => f(k, l, u)).join('')}</div>
      <details class="more"><summary>+ Segmental values (lean / muscle / fat per limb)</summary>
        ${['lean', 'muscle', 'fat'].map(t => `<div class="up" style="margin:12px 0 6px">${t} mass (kg)</div><div class="grid g2">${SEGS.map(([s, l]) => f(t + s, l, '')).join('')}</div>`).join('')}
      </details>
      <label class="field">Notes<input name="notes" type="text" value="${esc(v.notes || '')}" maxlength="200"></label>
      <button class="btn primary lg block" type="submit">${icon('check')} Save scan</button>
    </form>`, (el, close) => {
    el.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = formData(el);
      if (!validDay(fd.date)) { toast('Pick a valid date, not in the future', 'err'); return; }
      const data = { device: 'EGYM seca', fasted: !!fd.fasted };
      for (const [k] of SCAN_CORE) { const n = num(fd[k]); if (n != null) data[k] = n; }
      for (const t of ['lean', 'muscle', 'fat']) for (const [s] of SEGS) { const n = num(fd[t + s]); if (n != null) data[t + s] = n; }
      if (fd.notes) data.notes = fd.notes.trim();
      if (!data.weightKg) { toast('Weight is required', 'err'); return; }
      if (data.bodyFatPct && !data.bodyFatKg) data.bodyFatKg = round(data.weightKg * data.bodyFatPct / 100, 1);
      if (data.bodyFatKg && !data.bodyFatPct) data.bodyFatPct = round(data.bodyFatKg / data.weightKg * 100, 1);
      const id = `scan:gymscan:${fd.date}`;
      if (existingId && existingId !== id) await db.remove(existingId);
      await db.put({ id, type: 'scan', date: fd.date, source: 'gymscan', data });
      close();
      toast(`${icon('scan')} Scan saved`);
    });
  });
}

export async function toggleLowPower(c) {
  const wk = weekKey(c.plan.start);
  const list = new Set(c.s.lowPowerWeeks || []);
  const on = !list.has(wk);
  if (on) list.add(wk); else list.delete(wk);
  await db.saveSettings({ lowPowerWeeks: [...list] });
  toast(on ? `${icon('leaf')} Low-power week on. Two short sessions = a full week.` : 'Back to the full plan this week.');
}
