import { icon, esc } from '../ui.js';
import { lineChart, barChart } from '../charts.js';
import { addDays, fmtNum, fmtDate, round } from '../core/util.js';
import { scans, muscleGuard, rateCheck, goalEta, perDay, latestBodyFat } from '../core/model.js';
import * as A from '../actions.js';
import { bodyCards, mountBody } from '../checkins.js';

const RANGES = [['30', '30 d'], ['90', '90 d'], ['365', '1 y'], ['all', 'All']];

export function render(c, args) {
  const range = RANGES.some(r => r[0] === args[0]) ? args[0] : '90';
  const en = c.en;
  const first = c.series[0], tNow = c.trend[c.trend.length - 1];
  const start = c.s.startWeightKg || first?.kg;
  const lost = start && tNow ? start - tNow.trend : null;
  const rc = rateCheck(c.trend, en, c.today);
  const eta = goalEta(c.trend, en, c.today);
  const mg = muscleGuard(c.recs);
  const sc = scans(c.recs);
  const bf = latestBodyFat(c.recs);

  return `<div class="stack">
    <div class="row between wrap"><h1>Progress</h1>
      <div class="seg">${RANGES.map(([k, l]) => `<button data-range="${k}" class="${k === range ? 'on' : ''}">${l}</button>`).join('')}</div></div>

    <div class="grid g4">
      <div class="kpi"><div class="l">Trend</div><div class="v">${tNow ? fmtNum(tNow.trend, 1) : '-'}<small>kg</small></div><div class="d">${lost != null ? `${lost >= 0 ? '−' : '+'}${fmtNum(Math.abs(lost), 1)} kg since start` : 'no weigh-ins yet'}</div></div>
      <div class="kpi"><div class="l">Rate</div><div class="v">${rc.ratePct != null ? fmtNum(rc.ratePct, 2) : '-'}<small>%/wk</small></div><div class="d ${rc.status === 'on' ? 'good' : rc.status === 'fast' ? 'bad' : 'warn'}">${en ? `target ${fmtNum(en.targetRatePct, 2)} %` : ''}</div></div>
      <div class="kpi"><div class="l">Goal ETA</div><div class="v" style="font-size:19px">${eta?.done ? 'Reached' : eta?.date ? fmtDate(eta.date, { month: 'short', year: 'numeric' }) : '-'}</div><div class="d">${eta?.remaining ? `${fmtNum(eta.remaining, 1)} kg to ${fmtNum(en.goal, 1)}` : ''}</div></div>
      <div class="kpi"><div class="l">Body fat</div><div class="v">${bf ? fmtNum(bf.pct, 1) : '-'}<small>%</small></div><div class="d">${bf ? `${bf.src}, ${fmtDate(bf.date)}` : 'scan or smart scale'}</div></div>
    </div>

    <div class="card">
      <div class="row between"><h3>Weight</h3><div class="legend"><span><i style="background:var(--text3)"></i>Daily</span><span><i style="background:var(--a1)"></i>Trend</span><span><i style="background:var(--good)"></i>Goal</span></div></div>
      <div id="ch-weight" style="margin-top:8px"></div>
      <div class="small muted" style="margin-top:6px">${icon('info')} ${esc(rc.msg)}</div>
    </div>

    ${bodyCards(c)}

    <div class="cols">
      <div class="stack">
        <div class="card">
          <h3>Energy</h3>
          ${en ? `<div class="grid g2" style="margin-top:10px">
            <div class="kpi"><div class="l">Burn (TDEE)</div><div class="v">${fmtNum(en.tdee)}<small>kcal</small></div><div class="d">${en.adaptive != null ? `adaptive, ${Math.round(en.confidence * 100)} % data-driven` : 'formula estimate'}</div></div>
            <div class="kpi"><div class="l">Target</div><div class="v">${fmtNum(en.targetKcal)}<small>kcal</small></div><div class="d">${en.dietBreak ? 'maintenance week' : `−${fmtNum(en.deficit)} kcal/day`}</div></div>
          </div>
          <div class="row wrap" style="margin-top:12px;gap:8px">
            <span class="chip">Protein <b style="color:var(--text)">${en.proteinG} g</b></span><span class="chip">Fat <b style="color:var(--text)">${en.fatG} g</b></span><span class="chip">Carbs <b style="color:var(--text)">${en.carbsG} g</b></span>
            ${en.intake7 ? `<span class="chip">7-day intake <b style="color:var(--text)">${fmtNum(en.intake7)}</b></span>` : ''}
          </div>
          <p class="small dim" style="margin-top:10px">${en.foodDays >= 10 ? 'TDEE learns from your logged food vs. how the trend actually moved over 28 days.' : `Log or import food on ${10 - en.foodDays} more days in the last 4 weeks and the burn estimate switches from a formula to your real data.`}</p>` : '<p class="muted small">Weigh in once to unlock your energy targets.</p>'}
        </div>
        <div class="card"><div class="row between"><h3>Calories</h3><span class="dim small">last 21 days</span></div><div id="ch-kcal" style="margin-top:8px"></div></div>
        <div class="card"><div class="row between"><h3>Steps</h3><span class="dim small">last 21 days</span></div><div id="ch-steps" style="margin-top:8px"></div></div>
      </div>
      <div class="stack">
        <div class="card ${mg.status === 'warn' ? 'glow' : ''}">
          <div class="row between"><h3>Muscle guard</h3><span class="chip ${mg.status === 'good' ? 'good' : mg.status === 'warn' ? 'bad' : ''}">${mg.status === 'good' ? 'Protected' : mg.status === 'warn' ? 'Check' : 'Waiting'}</span></div>
          <p class="small muted" style="margin-top:6px">${esc(mg.msg)}</p>
          ${mg.dW != null ? `<div class="grid g3" style="margin-top:10px">
            <div class="kpi"><div class="l">Weight</div><div class="v" style="font-size:18px">${fmtNum(-mg.dW, 1)}</div></div>
            <div class="kpi"><div class="l">Fat</div><div class="v" style="font-size:18px">${mg.dF != null ? fmtNum(-mg.dF, 1) : '-'}</div></div>
            <div class="kpi"><div class="l">Muscle</div><div class="v" style="font-size:18px">${fmtNum(-mg.dM, 1)}</div></div></div>
            <div class="tiny dim" style="margin-top:6px">kg change, ${fmtDate(mg.ref.date)} to ${fmtDate(mg.last.date)}</div>` : ''}
        </div>
        <div class="card">
          <div class="row between"><h3>Body scans</h3><button class="btn sm" data-act="scan">${icon('plus')} Scan</button></div>
          ${sc.length ? `<div class="legend" style="margin-top:8px"><span><i style="background:var(--a1)"></i>Body fat %</span><span><i style="background:var(--info)"></i>Muscle kg</span></div>
            <div id="ch-scan-bf" style="margin-top:6px"></div><div id="ch-scan-mu"></div>
            ${segmental(sc)}
            <div class="scroll-x" style="margin-top:10px"><table class="t"><tr><th>Date</th><th>kg</th><th>BF %</th><th>Muscle</th><th>Visc.</th><th>PhA</th><th></th></tr>
            ${[...sc].reverse().map(s => `<tr><td>${fmtDate(s.date, { day: 'numeric', month: 'short', year: '2-digit' })}${s.data.fasted === false ? ' <span class="warn" title="not fasted">*</span>' : ''}</td><td>${fmtNum(s.data.weightKg, 1)}</td><td>${fmtNum(s.data.bodyFatPct, 1)}</td><td>${fmtNum(s.data.muscleKg, 1)}</td><td>${fmtNum(s.data.visceral)}</td><td>${fmtNum(s.data.phaseAngle, 1)}</td><td><button class="icon-btn" style="width:32px;height:32px" data-edit="${esc(s.id)}" aria-label="Edit scan">${icon('gear')}</button></td></tr>`).join('')}
            </table></div>` : '<p class="muted small" style="margin-top:6px">No scans yet. Fitness First scan = fasted, morning, same conditions every time. Every 4 weeks is plenty.</p>'}
        </div>
        <div class="card"><div class="row between"><h3>Recovery</h3><div class="legend"><span><i style="background:var(--info)"></i>Sleep h</span><span><i style="background:var(--good)"></i>HRV</span><span><i style="background:var(--bad)"></i>RHR</span></div></div>
          <div id="ch-sleep" style="margin-top:8px"></div><div id="ch-hr"></div></div>
      </div>
    </div>
  </div>`;
}

function segmental(sc) {
  const a = sc[0].data, b = sc[sc.length - 1].data;
  if (!Number.isFinite(b.fatTorso) && !Number.isFinite(b.leanTorso)) return '';
  const cell = (k, label) => {
    const f = b['fat' + k], f0 = a['fat' + k], l = b['lean' + k] ?? b['muscle' + k], l0 = a['lean' + k] ?? a['muscle' + k];
    const df = Number.isFinite(f) && Number.isFinite(f0) && sc.length > 1 ? f - f0 : null;
    const dl = Number.isFinite(l) && Number.isFinite(l0) && sc.length > 1 ? l - l0 : null;
    return `<div class="seg-cell"><div class="tiny dim">${label}</div><div class="v">${fmtNum(l, 1)}</div><div class="tiny">lean ${dl != null ? `<span class="${dl >= -0.1 ? 'good' : 'warn'}">${dl >= 0 ? '+' : ''}${fmtNum(dl, 1)}</span>` : ''}</div>
      <div class="tiny" style="margin-top:2px">fat ${fmtNum(f, 1)} ${df != null ? `<span class="${df <= 0 ? 'good' : 'warn'}">${df >= 0 ? '+' : ''}${fmtNum(df, 1)}</span>` : ''}</div></div>`;
  };
  return `<div class="up" style="margin:12px 0 8px">By body part: latest against first scan (kg)</div>
    <div class="bodymap">${cell('ArmR', 'Right arm')}${cell('Torso', 'Torso')}${cell('ArmL', 'Left arm')}<div></div>${cell('LegR', 'Right leg')}${cell('LegL', 'Left leg')}</div>`;
}

export function mount(root, c, args) {
  const range = RANGES.some(r => r[0] === args[0]) ? args[0] : '90';
  const to = c.today;
  const firstData = c.series[0]?.date || addDays(to, -30);
  const rangeFrom = range === 'all' ? firstData : addDays(to, -Number(range));
  const from = rangeFrom < firstData ? firstData : rangeFrom;
  root.querySelectorAll('[data-range]').forEach(b => b.addEventListener('click', () => c.go('progress/' + b.dataset.range)));
  root.querySelectorAll('[data-act=scan]').forEach(b => b.addEventListener('click', () => A.logScan(c)));
  root.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => A.logScan(c, b.dataset.edit)));
  mountBody(root, c);

  // weight + projection to goal at the current rate
  const tr = c.trend.filter(p => p.date >= from);
  const series = [
    { name: 'Daily', points: c.series.filter(p => p.date >= from).map(p => ({ date: p.date, y: p.kg })), color: 'var(--text3)', dots: true, dotsOnly: true },
    { name: 'Trend', points: tr.map(p => ({ date: p.date, y: p.trend })), color: 'var(--a1)', width: 2.8, area: true },
  ];
  const eta = goalEta(c.trend, c.en, c.today);
  let chartTo = to;
  if (eta?.date && tr.length && range !== '30') {
    const end = eta.date < addDays(to, 400) ? eta.date : addDays(to, 400);
    const last = tr[tr.length - 1];
    const days = Math.max(1, (new Date(end) - new Date(last.date)) / 864e5);
    const endY = last.trend - (eta.remaining * days) / (eta.weeks * 7);
    series.push({ name: 'Projection', points: [{ date: last.date, y: last.trend }, { date: end, y: round(endY, 1) }], color: 'var(--a2)', dash: '6 6', width: 1.8 });
    chartTo = end;
  }
  lineChart(root.querySelector('#ch-weight'), { series, from, to: chartTo, height: 240, yFmt: v => v.toFixed(range === '30' ? 1 : 0), hlines: c.en ? [{ y: c.en.goal, label: `goal ${c.en.goal} kg` }] : [], label: 'Weight trend', empty: 'Weigh in to start the chart.' });

  const days21 = [...Array(21)].map((_, i) => addDays(to, i - 20));
  const food = perDay(c.recs, 'nutrition'), daily = perDay(c.recs, 'daily'), sleep = perDay(c.recs, 'sleep');
  const kcal = days21.map(d => ({ date: d, y: food.get(d)?.data?.kcal ?? 0 }));
  const tk = c.en?.targetKcal;
  barChart(root.querySelector('#ch-kcal'), { points: kcal.some(p => p.y) ? kcal : [], goal: tk, color: 'var(--a2)', label: 'Calories', isGood: (v) => tk && v > 0 && Math.abs(v - tk) <= tk * 0.1 });
  const st = days21.map(d => ({ date: d, y: daily.get(d)?.data?.steps ?? 0 }));
  barChart(root.querySelector('#ch-steps'), { points: st.some(p => p.y) ? st : [], goal: c.plan?.stepGoal || c.s.stepGoal, color: 'var(--info)', label: 'Steps' });

  const sc = scans(c.recs);
  if (sc.length) {
    lineChart(root.querySelector('#ch-scan-bf'), { series: [{ name: 'Body fat %', points: sc.map(s => ({ date: s.date, y: s.data.bodyFatPct })), color: 'var(--a1)', dots: true, dotR: 3.5, dotOpacity: 1 }], height: 130, yFmt: v => v.toFixed(1), label: 'Body fat' });
    lineChart(root.querySelector('#ch-scan-mu'), { series: [{ name: 'Muscle kg', points: sc.map(s => ({ date: s.date, y: s.data.muscleKg })), color: 'var(--info)', dots: true, dotR: 3.5, dotOpacity: 1 }], height: 130, yFmt: v => v.toFixed(1), label: 'Muscle' });
  }
  const roll = (pts) => pts.map((q, i) => { const w = pts.slice(Math.max(0, i - 6), i + 1).map(x => x.y).filter(Number.isFinite); return { date: q.date, y: w.length ? w.reduce((a, b) => a + b, 0) / w.length : null }; });
  const sl = [...sleep.values()].filter(r => r.date >= from).sort((a, b) => a.date.localeCompare(b.date));
  const slPts = sl.map(r => ({ date: r.date, y: (r.data.asleepMin ?? r.data.totalMin) / 60 }));
  lineChart(root.querySelector('#ch-sleep'), { series: [{ name: 'Sleep h', points: slPts, color: 'var(--info)', dots: true, dotsOnly: true }, { name: '7-day avg', points: roll(slPts), color: 'var(--info)', width: 2.4 }], height: 140, from, to, yFmt: v => v.toFixed(1), hlines: [{ y: 7, label: '7 h', color: 'var(--text3)' }], label: 'Sleep', empty: 'Import Samsung Health to see sleep.' });
  const dl = [...daily.values()].filter(r => r.date >= from).sort((a, b) => a.date.localeCompare(b.date));
  lineChart(root.querySelector('#ch-hr'), { series: [
    { name: 'HRV ms', points: dl.map(r => ({ date: r.date, y: r.data.hrvMs })), color: 'var(--good)', dots: true, dotsOnly: true, noTip: true },
    { name: 'HRV 7-day', points: roll(dl.map(r => ({ date: r.date, y: r.data.hrvMs }))), color: 'var(--good)', width: 2.2 },
    { name: 'Resting HR 7-day', points: roll(dl.map(r => ({ date: r.date, y: r.data.restingHr }))), color: 'var(--bad)', width: 2.2 },
  ], height: 140, from, to, label: 'HRV and resting heart rate', empty: 'HRV and resting HR arrive with the Samsung Health import.' });
}
