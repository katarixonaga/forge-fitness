import { icon, ring, bar, esc } from '../ui.js';
import { fmtNum, addDays, daysBetween, fmtDate } from '../core/util.js';
import { readiness, rateCheck, perDay } from '../core/model.js';
import { SEASON_WEEKS, TOTAL_WEEKS } from '../core/defaults.js';
import * as A from '../actions.js';

export function render(c) {
  const g = c.game;
  if (g.notStarted) return notStarted(c);
  if (!g.ready) return '<div class="card">Set a start date in More → Profile.</div>';
  const wk = g.current, plan = wk.plan;
  const slots = plan.sessions.filter(s => s.kind === 'strength' && !s.optional);
  const doneSet = new Set(wk.done);
  const next = slots.find(s => !doneSet.has(s.key));
  const cardioLeft = wk.cardioSlots - wk.cardioFilled;
  const dayNo = daysBetween(c.s.startDate, c.today) + 1;
  const weekPct = (wk.done.length + wk.cardioFilled) / (slots.length + wk.cardioSlots || 1);
  const rd = readiness(c.recs, c.today);
  const rc = rateCheck(c.trend, c.en, c.today);
  const en = c.en;
  const food = perDay(c.recs, 'nutrition').get(c.today)?.data;
  const steps = perDay(c.recs, 'daily').get(c.today)?.data?.steps ?? perDay(c.recs, 'daily').get(addDays(c.today, -1))?.data?.steps;
  const boss = g.bosses.find(b => b.kind === 'weight' && !b.defeated);
  const trendNow = c.trend.length ? c.trend[c.trend.length - 1] : null;
  const weighedToday = c.series.some(p => p.date === c.today);
  const phaseLabel = plan.phase === 'home' ? `Home phase · week ${plan.week + 1} of ${Number(c.s.homeWeeks)}`
    : plan.phase === 'calibration' ? 'Gym calibration week' : `Gym · ${plan.style === 'str' ? 'strength block' : 'hypertrophy block'}`;
  const tag = plan.isDietBreak ? '<span class="chip good">' + icon('leaf') + 'Diet break + deload</span>'
    : plan.isLight ? '<span class="chip">Lighter week</span>' : plan.lowPower ? '<span class="chip warn">' + icon('leaf') + 'Low-power week</span>' : '';

  return `
  <div class="stack">
    <section class="hero">
      <div class="row between" style="align-items:flex-start">
        <div class="stack" style="gap:6px">
          <div class="kicker">Season ${plan.season + 1} · ${esc(g.curSeason.name)} · week ${plan.seasonWeek + 1}/${SEASON_WEEKS}</div>
          <div class="big">Day ${dayNo}<span class="dim" style="font-size:18px;font-weight:650"> / ${TOTAL_WEEKS * 7}</span></div>
          <div class="muted small">${phaseLabel}</div>
          <div class="row wrap" style="margin-top:4px">${tag}
            <span class="chip">${icon('flame')}${g.streak}-week streak</span>
            ${g.shields ? `<span class="chip">${icon('shield')}${g.shields} shield${g.shields > 1 ? 's' : ''}</span>` : ''}
          </div>
        </div>
        ${ring(weekPct, 86, 9, `<div style="font:800 20px var(--font-d)">${wk.done.length + wk.cardioFilled}<span class="dim" style="font-size:13px">/${slots.length + wk.cardioSlots}</span></div><div class="tiny dim">this week</div>`)}
      </div>
    </section>

    <div class="cols">
      <div class="stack">
        ${next ? `
        <a class="card glow" href="#/workout/${next.key}" style="text-decoration:none;color:inherit">
          <div class="up">Next up</div>
          <div class="row between" style="margin-top:6px">
            <div><h2 style="font-size:22px">${esc(next.title)}</h2><div class="muted">${esc(next.sub)} · ${next.items.length} exercises · ~${estMinutes(next)} min</div></div>
            <span class="btn primary">${icon('play')} Start</span>
          </div>
          ${rd ? `<div class="row small" style="margin-top:10px;gap:8px"><span class="chip ${rd.level === 'green' ? 'good' : rd.level === 'amber' ? 'warn' : 'bad'}">Readiness ${rd.score}</span><span class="muted">${esc(rd.advice)}</span></div>` : ''}
        </a>` : `
        <div class="card glow">
          <div class="up">Strength</div>
          <h2 style="margin-top:6px">All strength sessions done this week ${icon('check', 'good')}</h2>
          <p class="muted small">${cardioLeft > 0 ? `${cardioLeft} zone-2 session${cardioLeft > 1 ? 's' : ''} left for a perfect week.` : 'Perfect week secured. Recover, walk, sleep.'}</p>
          ${plan.sessions.some(s => s.optional) ? `<a class="btn sm" href="#/workout/BONUS" style="margin-top:8px">${icon('bolt')} Bonus session</a>` : ''}
        </div>`}

        <div class="grid g4">
          ${quick('scale', weighedToday ? 'Weighed in' : 'Weigh in', 'weight', weighedToday)}
          ${quick('walk', 'Cardio', 'cardio')}
          ${quick('food', food ? 'Food logged' : 'Food', 'food', !!food)}
          ${quick('scan', 'Gym scan', 'scan')}
        </div>

        <div class="card">
          <div class="row between"><h3>This week</h3><a class="small" href="#/train">Plan ${icon('chev')}</a></div>
          <div class="list" style="margin-top:6px">
            ${plan.sessions.filter(s => !s.optional).map(s => {
              const isDone = s.kind === 'strength' ? doneSet.has(s.key) : plan.sessions.filter(x => x.kind === 'cardio').indexOf(s) < wk.cardioFilled;
              const href = s.kind === 'strength' ? `#/workout/${s.key}` : '';
              return `<${href ? `a href="${href}"` : 'div data-cardio="1"'} class="li link">
                <span class="tick ${isDone ? 'on' : ''}">${isDone ? icon('check') : ''}</span>
                <div class="grow"><div class="t">${esc(s.title)}</div><div class="s">${esc(s.sub)}</div></div>${icon(s.kind === 'cardio' ? 'walk' : 'dumbbell', 'dim')}</${href ? 'a' : 'div'}>`;
            }).join('')}
          </div>
        </div>

        <div class="card">
          <div class="row between"><h3>Weekly quests</h3><span class="chip accent">+120 XP each</span></div>
          <div class="stack" style="margin-top:12px;gap:12px">
            ${wk.quests.map(q => `<div>
              <div class="row between small"><span>${q.done ? icon('check', 'good') : ''} ${esc(q.text)}</span><span class="num ${q.done ? 'good' : 'muted'}">${fmtNum(q.value)}/${fmtNum(q.target)}</span></div>
              <div style="margin-top:6px">${bar(q.value / q.target, q.done ? 'good thin' : 'thin')}</div></div>`).join('')}
          </div>
        </div>
      </div>

      <div class="stack">
        <div class="grid g2">
          <div class="kpi"><div class="l">Trend weight</div><div class="v">${trendNow ? fmtNum(trendNow.trend, 1) : '–'}<small>kg</small></div>
            <div class="d ${rc.status === 'on' ? 'good' : rc.status === 'fast' ? 'bad' : rc.status === 'unknown' ? '' : 'warn'}">${rc.rate != null ? `${rc.rate <= 0 ? '' : '+'}${fmtNum(rc.rate, 2)} kg/wk` : 'needs 2 wks'}</div></div>
          <div class="kpi"><div class="l">Eat today</div><div class="v">${en ? fmtNum(en.targetKcal) : '–'}<small>kcal</small></div>
            <div class="d">${en ? `${en.proteinG} g protein${food ? ` · <span class="${Math.abs(food.kcal - en.targetKcal) <= en.targetKcal * .1 ? 'good' : 'warn'}">${fmtNum(food.kcal)} logged</span>` : ''}` : 'weigh in first'}</div></div>
          <div class="kpi"><div class="l">Steps</div><div class="v">${steps != null ? fmtNum(steps) : '–'}</div><div class="d">goal ${fmtNum(plan.stepGoal)}</div></div>
          <div class="kpi"><div class="l">Season tier</div><div class="v">${g.curSeason.tier}<small>/30</small></div><div class="d">${fmtNum(g.curSeason.into)} / 750 XP</div></div>
        </div>

        <div class="card tight"><div class="small muted">${icon('info')} ${esc(rc.msg)}</div></div>

        ${boss ? `<div class="card">
          <div class="row between"><div class="up">Boss fight</div><span class="chip bad">${icon('sword')} ${fmtNum(boss.hp, 1)} kg HP</span></div>
          <h2 style="margin:6px 0 10px">${esc(boss.name)}</h2>
          ${bar(boss.maxHp ? boss.hp / boss.maxHp : 1, 'hp')}
          <div class="small muted" style="margin-top:8px">Defeated when your <b>trend</b> weight drops below ${boss.target} kg.</div>
        </div>` : ''}

        <div class="card flat">
          <div class="row between">
            <div><h3>${plan.lowPower ? 'Low-power week is on' : 'Heavy week?'}</h3>
              <div class="small muted">${plan.lowPower ? 'Two short sessions + one easy walk keep the streak alive.' : 'Work or life overloaded? Shrink the week instead of skipping it. Streak stays safe.'}</div></div>
            <button class="btn sm ${plan.lowPower ? '' : 'ghost'}" data-act="lowpower">${icon('leaf')} ${plan.lowPower ? 'Turn off' : 'Low-power'}</button>
          </div>
        </div>
      </div>
    </div>
  </div>`;
}

function quick(ic, label, act, done = false) {
  return `<button class="kpi" data-act="${act}" style="text-align:left;cursor:pointer;${done ? 'border-color:color-mix(in srgb,var(--good) 45%,var(--line))' : ''}">
    <span class="ico-box" style="width:34px;height:34px;${done ? 'color:var(--good)' : ''}">${icon(done ? 'check' : ic)}</span>
    <div style="margin-top:8px;font-weight:650;font-size:14px">${label}</div></button>`;
}

export function estMinutes(s) {
  if (!s.items) return s.minutes || 30;
  const secs = s.items.reduce((a, i) => a + i.sets * (40 + (i.rest || 60)), 0);
  return Math.round(secs / 60 / 5) * 5 + 5;
}

function notStarted(c) {
  const g = c.game;
  return `<div class="stack">
    <section class="hero">
      <div class="kicker">Season 1 · Ignition</div>
      <div class="big">Starts in ${g.startsIn} day${g.startsIn === 1 ? '' : 's'}</div>
      <div class="muted">${fmtDate(c.s.startDate, { weekday: 'long', day: 'numeric', month: 'long' })}. Use the days before to set your baseline.</div>
    </section>
    <div class="card"><h3>Pre-season checklist</h3>
      <div class="list" style="margin-top:6px">
        <button class="li link" data-act="weight" style="background:none;border:0;border-bottom:1px solid var(--line);text-align:left"><span class="tick ${c.series.length ? 'on' : ''}">${c.series.length ? icon('check') : ''}</span><div class="grow"><div class="t">Weigh in on a few mornings</div><div class="s">Starts the trend line</div></div></button>
        <a class="li link" href="#/more"><span class="tick"></span><div class="grow"><div class="t">Import Samsung Health + scale data</div><div class="s">History makes the energy model smarter from day 1</div></div></a>
        <button class="li link" data-act="scan" style="background:none;border:0;text-align:left"><span class="tick ${c.recs.some(r => r.type === 'scan' && !r.deleted) ? 'on' : ''}">${c.recs.some(r => r.type === 'scan' && !r.deleted) ? icon('check') : ''}</span><div class="grow"><div class="t">Baseline body scan at Fitness First</div><div class="s">Fasted, morning. Unlocks the muscle guard</div></div></button>
      </div>
    </div>
    <a class="btn" href="#/train">${icon('dumbbell')} Preview the plan</a>
  </div>`;
}

export function mount(root, c) {
  root.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => {
    const a = b.dataset.act;
    if (a === 'weight') A.logWeight(c);
    else if (a === 'cardio') A.logCardio(c);
    else if (a === 'food') A.logFood(c);
    else if (a === 'scan') A.logScan(c);
    else if (a === 'lowpower') A.toggleLowPower(c);
  }));
  root.querySelectorAll('[data-cardio]').forEach(b => b.addEventListener('click', () => A.logCardio(c)));
}
