import { icon, ring, bar, esc, sheet, toast } from '../ui.js';
import { fmtNum, addDays, daysBetween, fmtDate, hashStr } from '../core/util.js';
import { readiness, rateCheck, perDay, trendAt } from '../core/model.js';
import { SEASON_WEEKS, TOTAL_WEEKS } from '../core/defaults.js';
import { XP, RUST, PAUSES_PER_SEASON } from '../core/game.js';
import { weekKey, resolveItem } from '../core/program.js';
import { ofType } from '../core/model.js';
import { RUST_LINES, COMEBACK_LINES, SHAME_LINES, DAY_WON_LINES } from '../core/lore.js';
import { thumb } from '../exercise.js';
import * as A from '../actions.js';
import * as db from '../core/db.js';
import { todayMealCard } from './food.js';
import { dueCard, mountDue } from '../checkins.js';

const pick = (list, seed) => list[hashStr(String(seed)) % list.length];

export function render(c) {
  const g = c.game;
  if (g.notStarted) return notStarted(c);
  if (!g.ready) return '<div class="card">Set a start date in More, Profile.</div>';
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
  const boss = g.bosses.find(b => b.kind === 'weight' && b.current) || g.bosses.find(b => b.kind === 'weight' && !b.defeated);
  const trendNow = c.trend.length ? c.trend[c.trend.length - 1] : null;
  const rust = g.rust || { value: 0, level: 'clean' };
  const openShame = (g.shame || []).filter(s => s.redeemedBy == null);
  const paused = wk.paused;
  const phaseLabel = plan.phase === 'home' ? `Home phase, week ${plan.week + 1} of ${Number(c.s.homeWeeks)}`
    : plan.phase === 'calibration' ? 'Gym calibration week' : `Gym, ${plan.style === 'str' ? 'strength block' : 'hypertrophy block'}`;
  const tag = paused ? `<span class="chip">${icon('pause')}Paused week</span>`
    : plan.isDietBreak ? `<span class="chip good">${icon('leaf')}Diet break + deload</span>`
    : plan.isLight ? '<span class="chip">Lighter week</span>' : plan.lowPower ? `<span class="chip warn">${icon('leaf')}Low-power week</span>` : '';

  return `
  <div class="stack">
    <section class="hero ${rust.level !== 'clean' ? 'rusty r-' + rust.level : ''}">
      <div class="row between" style="align-items:flex-start">
        <div class="stack" style="gap:6px;min-width:0">
          <div class="big">Day ${dayNo}<span class="dim" style="font-size:18px;font-weight:650"> of ${TOTAL_WEEKS * 7}</span></div>
          <div class="kicker">Season ${plan.season + 1}, ${esc(g.curSeason.name)}, week ${plan.seasonWeek + 1} of ${SEASON_WEEKS}</div>
          <div class="muted small">${phaseLabel}</div>
          <div class="row wrap" style="margin-top:4px;gap:6px">${tag}
            <span class="chip">${icon('flame')}${g.streak}-week streak</span>
            ${g.shields ? `<span class="chip">${icon('shield')}${g.shields} shield${g.shields > 1 ? 's' : ''}</span>` : ''}
            ${rust.value > 0 ? `<span class="chip ${rust.level === 'light' ? 'warn' : 'bad'}">${icon('rust')}Rust ${rust.value}</span>` : `<span class="chip good">${icon('hammer')}No rust</span>`}
            ${g.hardMode ? `<span class="chip bad">${icon('skull')}Hard mode</span>` : ''}
          </div>
        </div>
        ${ring(weekPct, 86, 9, `<div style="font:800 20px var(--font-d)">${wk.done.length + wk.cardioFilled}<span class="dim" style="font-size:13px">/${slots.length + wk.cardioSlots}</span></div><div class="tiny dim">this week</div>`)}
      </div>
    </section>

    ${openShame.length ? shameCard(g, openShame) : ''}
    ${wk.comeback && !wk.comebackDone && !paused ? comebackCard(wk, slots, c.today) : ''}

    <div class="cols">
      <div class="stack">
        ${missionCard(g, c, next)}

        ${paused ? `<div class="card"><div class="row"><span class="ico-box">${icon('pause')}</span><div class="grow"><h3>This week is paused</h3><div class="small muted">No rust, no penalty, streak frozen. Rest, get well, come back Monday. Anything you still do counts.</div></div></div></div>`
        : next ? `
        <a class="card glow next-card" href="#/workout/${next.key}">
          <div class="row between"><h3>Next session</h3><span class="small dim">about ${estMinutes(next)} min, ${next.items.length} exercises</span></div>
          <div class="row between" style="margin-top:6px;align-items:flex-end">
            <div style="min-width:0"><h2 style="font-size:22px">${esc(next.title)}</h2><div class="muted small">${esc(next.sub)}</div></div>
            <span class="btn primary">${icon('play')} Start</span>
          </div>
          <div class="thumbs">${next.items.slice(0, 6).map(i => thumb(resolveItem(i, ofType(c.recs, 'workout')).exId)).join('')}</div>
          ${rd ? `<div class="row small" style="margin-top:10px;gap:8px"><span class="chip ${rd.level === 'green' ? 'good' : rd.level === 'amber' ? 'warn' : 'bad'}">Readiness ${rd.score}</span><span class="muted">${esc(rd.advice)}</span></div>` : ''}
        </a>` : `
        <div class="card glow">
          <div class="up">Strength</div>
          <h2 style="margin-top:6px">All strength sessions done this week ${icon('check', 'good')}</h2>
          <p class="muted small">${cardioLeft > 0 ? `${cardioLeft} zone-2 session${cardioLeft > 1 ? 's' : ''} left for a perfect week${openShame.length ? ', and a perfect week covers a missed one' : ''}.` : 'Perfect week secured. Recover, walk, sleep.'}</p>
          ${plan.sessions.some(s => s.optional) ? `<a class="btn sm" href="#/workout/BONUS" style="margin-top:8px">${icon('bolt')} Bonus session</a>` : ''}
        </div>`}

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
          <div class="row between"><h3>Weekly quests</h3><span class="chip accent">+${XP.quest} XP each</span></div>
          <div class="stack" style="margin-top:12px;gap:12px">
            ${wk.quests.map(q => `<div class="${q.id === 'comeback' ? 'quest-cb' : ''}">
              <div class="row between small"><span>${q.done ? icon('check', 'good') : q.id === 'comeback' ? icon('flame', 'warn') : ''} ${esc(q.text)}${q.id === 'comeback' ? ` <b class="warn">+${XP.comeback}</b>` : ''}</span><span class="num ${q.done ? 'good' : 'muted'}">${fmtNum(q.value)}/${fmtNum(q.target)}</span></div>
              <div style="margin-top:6px">${bar(q.value / q.target, q.done ? 'good thin' : 'thin')}</div></div>`).join('')}
          </div>
        </div>
      </div>

      <div class="stack">
        ${rust.value > 0 ? rustCard(rust, c.today) : ''}
        <div class="grid g2">
          <div class="kpi"><div class="l">Trend weight</div><div class="v">${trendNow ? fmtNum(trendNow.trend, 1) : '-'}<small>kg</small></div>
            <div class="d ${rc.status === 'on' ? 'good' : rc.status === 'fast' ? 'bad' : rc.status === 'unknown' ? '' : 'warn'}">${rc.rate != null ? `${rc.rate <= 0 ? '' : '+'}${fmtNum(rc.rate, 2)} kg/wk` : 'needs 2 wks'}</div></div>
          <div class="kpi"><div class="l">Eat today</div><div class="v">${en ? fmtNum(en.targetKcal) : '-'}<small>kcal</small></div>
            <div class="d">${en ? `${en.proteinG} g protein${food ? `, <span class="${Math.abs(food.kcal - en.targetKcal) <= en.targetKcal * .1 ? 'good' : 'warn'}">${fmtNum(food.kcal)} logged</span>` : ''}` : 'weigh in first'}</div></div>
          <div class="kpi"><div class="l">Steps</div><div class="v">${steps != null ? fmtNum(steps) : '-'}</div><div class="d">goal ${fmtNum(plan.stepGoal)}</div></div>
          <a class="kpi" href="#/season" style="text-decoration:none;color:inherit"><div class="l">Season tier</div><div class="v">${g.curSeason.tier}<small>/30</small></div><div class="d">${fmtNum(g.curSeason.into)} / 750 XP${g.curSeason.penaltyXp ? `, <span class="bad">${fmtNum(g.curSeason.penaltyXp)}</span>` : ''}</div></a>
        </div>

        <div class="card tight"><div class="small muted">${icon('info')} ${esc(rc.msg)}</div></div>
        ${todayMealCard(c)}
        ${dueCard(c)}

        ${boss ? bossCard(boss) : ''}
        ${rewardCard(g)}

        <div class="card flat">
          <div class="row between" style="align-items:flex-start">
            <div><h3>${plan.lowPower ? 'Low-power week is on' : 'Heavy week?'}</h3>
              <div class="small muted">${plan.lowPower ? 'Two short sessions and one easy walk keep the streak alive.' : 'Overloaded? Shrink the week instead of skipping it. Sick or away? Pause it.'}</div></div>
          </div>
          <div class="row wrap" style="margin-top:10px">
            <button class="btn sm ${plan.lowPower ? '' : 'ghost'}" data-act="lowpower" ${paused ? 'disabled' : ''}>${icon('leaf')} ${plan.lowPower ? 'Full plan again' : 'Low-power'}</button>
            <button class="btn sm ghost" data-act="pause">${icon('pause')} ${paused ? 'Unpause' : `Pause week (${g.pause?.left ?? PAUSES_PER_SEASON} left)`}</button>
          </div>
        </div>
      </div>
    </div>
  </div>`;
}

// ---------------------------------------------------------------- cards
function missionCard(g, c, next) {
  const t = g.today;
  if (!t?.items) return '';
  const items = t.items.filter(i => i.need || i.done || i.id === 'protein');
  const need = items.filter(i => i.need);
  const doneN = need.filter(i => i.done).length;
  const act = { weigh: 'weight', food: 'food', protein: 'food', train: next ? 'train' : null, steps: 'steps' };
  const ic = { weigh: 'scale', food: 'food', protein: 'egg', steps: 'foot', train: 'dumbbell' };
  return `<div class="card mission ${t.won ? 'won' : ''}">
    <div class="row between">
      <div><h3>Today's mission</h3><div class="meta">${t.won ? 'Day won' : `${doneN} of ${need.length} done`}</div></div>
      ${ring(need.length ? doneN / need.length : 1, 52, 6, t.won ? icon('check', 'good') : `<b style="font-size:13px">${doneN}/${need.length}</b>`)}
    </div>
    ${t.won ? `<div class="won-line">${icon('star')} ${esc(pick(DAY_WON_LINES, c.today))} <b class="grad-text">+${XP.dayWon} XP</b></div>` : `<div class="small dim" style="margin-top:4px">Do the basics, win the day: +${XP.dayWon} XP.</div>`}
    <div class="mission-list">
      ${items.map(i => `<button class="m-item ${i.done ? 'on' : ''} ${i.need ? '' : 'opt'}" data-m="${act[i.id] || ''}" ${act[i.id] ? '' : 'disabled'}>
        <span class="m-ic">${icon(i.done ? 'check' : ic[i.id] || 'target')}</span>
        <span class="m-t">${esc(i.label)}${i.need ? '' : ' <span class="dim">(bonus)</span>'}</span>
        ${!i.done && act[i.id] && i.id !== 'steps' ? icon('chev', 'dim') : ''}
      </button>`).join('')}
    </div>
  </div>`;
}

function shameCard(g, open) {
  const total = open.reduce((a, s) => a + (s.penaltyXp || 0), 0);
  return `<div class="card shame">
    <div class="row between"><div class="row" style="gap:10px">${icon('skull')}<div><h3>${open.length} missed week${open.length > 1 ? 's' : ''} on record</h3><div class="meta" style="color:inherit">${g.hardMode && total ? `${fmtNum(total)} season XP lost` : 'No XP lost (hard mode off)'}</div></div></div></div>
    <div class="shame-list">${open.slice(-4).reverse().map(s => `<div class="shame-row"><b>Week ${s.w + 1}</b><span>${s.planned - s.missed} of ${s.planned} sessions</span><span class="num">${s.penaltyXp ? fmtNum(s.penaltyXp) + ' XP' : ''}</span></div>`).join('')}</div>
    <p class="small" style="margin:8px 0 0">${esc(pick(SHAME_LINES, open[open.length - 1].wk))}</p>
    <div class="tiny" style="margin-top:6px;opacity:.85">Each perfect week (every strength session plus the zone-2 walks) covers the oldest card and pays +${XP.redemption} XP.</div>
  </div>`;
}

function comebackCard(wk, slots, today) {
  const done = wk.done.length;
  return `<div class="card comeback">
    <div class="row between"><div class="row" style="gap:10px">${icon('flame')}<div><h3>Comeback week</h3><div class="meta" style="color:inherit">Finish all ${slots.length} sessions: +${XP.comeback} XP, rust -${RUST.comeback}</div></div></div><b class="num">${done}/${slots.length}</b></div>
    <div style="margin-top:10px">${bar(done / (slots.length || 1), 'thin')}</div>
    <p class="small" style="margin:8px 0 0">${esc(pick(COMEBACK_LINES, wk.wk))}</p>
  </div>`;
}

function rustCard(rust, today) {
  return `<div class="card rust-card r-${rust.level}">
    <div class="row between"><div class="row" style="gap:10px"><span class="ico-box">${icon('rust')}</span><div><h3>Your stats are down ${Math.round(rust.value / RUST.statDivisor * 100)} %</h3><div class="meta">Rust level: ${rust.level}</div></div></div><b class="num" style="font-size:22px">${rust.value}</b></div>
    <div style="margin-top:10px">${bar(rust.value / RUST.max, 'rust thin')}</div>
    <p class="small muted" style="margin:8px 0 0">${esc(pick(RUST_LINES, today))}</p>
    <div class="tiny dim" style="margin-top:4px">Each planned session scrapes off ${RUST.session}, a zone-2 walk ${RUST.cardio}, a perfect week ${RUST.perfect} more. Each missed session adds ${RUST.miss}.</div>
  </div>`;
}

function bossCard(boss) {
  const armor = boss.armor || 0;
  return `<a class="card boss-card ${boss.staggered ? 'staggered' : ''}" href="#/season">
    <div class="row between"><h3>${boss.staggered ? 'Boss staggered' : 'Boss fight'}</h3><span class="chip bad">${icon('sword')} ${fmtNum(boss.hp, 1)} kg HP</span></div>
    <h2 style="margin:6px 0 10px">${esc(boss.name)}</h2>
    ${bar(boss.maxHp ? boss.hp / boss.maxHp : 1, 'hp')}
    ${armor ? `<div class="plates" title="Armor plates">${[...Array(Math.min(armor, 12))].map(() => `<i>${icon('shield')}</i>`).join('')}${armor > 12 ? `<span class="small">+${armor - 12}</span>` : ''}</div>` : ''}
    <div class="small muted" style="margin-top:8px">${boss.staggered
      ? `Your trend is under ${boss.target} kg, but missed sessions armored it. Break ${armor} plate${armor > 1 ? 's' : ''}: one per completed session. Then +${XP.boss} XP.`
      : armor ? `Missed sessions gave it ${armor} armor plate${armor > 1 ? 's' : ''}. Every completed session breaks one. Trend under ${boss.target} kg and no armor: +${XP.boss} XP.`
      : `Defeated when your trend weight drops below ${boss.target} kg: +${XP.boss} XP.`}</div>
  </a>`;
}

function rewardCard(g) {
  const r = g.nextReward;
  if (!r) return `<a class="card flat reward-cta" href="#/season/rewards"><div class="row"><span class="ico-box">${icon('gift')}</span><div class="grow"><h3>Set a real reward</h3><div class="small muted">New running shoes at level 10? A trip when sub-100 falls? Put it on the line.</div></div>${icon('chev', 'dim')}</div></a>`;
  return `<a class="card reward" href="#/season/rewards">
    <div class="row between"><h3>Next reward</h3><span class="small dim">${esc(r.label)}</span></div>
    <div class="row" style="margin-top:6px"><span class="ico-box">${icon('gift')}</span><h3 class="grow">${esc(r.text)}</h3><b class="num">${Math.round(r.progress * 100)}%</b></div>
    <div style="margin-top:10px">${bar(r.progress, 'thin')}</div>
  </a>`;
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
      <div class="big">Starts in ${g.startsIn} day${g.startsIn === 1 ? '' : 's'}</div>
      <div class="kicker">Season 1, Ignition</div>
      <div class="muted">${fmtDate(c.s.startDate, { weekday: 'long', day: 'numeric', month: 'long' })}. Use the days before to set your baseline.</div>
    </section>
    <div class="card"><h3>Pre-season checklist</h3>
      <div class="list" style="margin-top:6px">
        <button class="li link" data-act="weight" style="background:none;border:0;border-bottom:1px solid var(--line);text-align:left"><span class="tick ${c.series.length ? 'on' : ''}">${c.series.length ? icon('check') : ''}</span><div class="grow"><div class="t">Weigh in on a few mornings</div><div class="s">Starts the trend line</div></div></button>
        <a class="li link" href="#/more"><span class="tick"></span><div class="grow"><div class="t">Import Samsung Health + scale data</div><div class="s">History makes the energy model smarter from day 1</div></div></a>
        <button class="li link" data-act="scan" style="background:none;border:0;border-bottom:1px solid var(--line);text-align:left"><span class="tick ${c.recs.some(r => r.type === 'scan' && !r.deleted) ? 'on' : ''}">${c.recs.some(r => r.type === 'scan' && !r.deleted) ? icon('check') : ''}</span><div class="grow"><div class="t">Baseline body scan at Fitness First</div><div class="s">Fasted, morning. Unlocks the muscle guard</div></div></button>
        <a class="li link" href="#/season/rewards"><span class="tick ${(c.s.rewards || []).length ? 'on' : ''}">${(c.s.rewards || []).length ? icon('check') : ''}</span><div class="grow"><div class="t">Set your first real reward</div><div class="s">Something you actually want, tied to a milestone</div></div></a>
      </div>
    </div>
    <a class="btn" href="#/train">${icon('dumbbell')} Preview the plan</a>
  </div>`;
}

// ---------------------------------------------------------------- weekly recap
function recapSheet(c) {
  const g = c.game;
  const w = g.weeks[g.weeks.length - 2];
  if (!w || !w.ended) return;
  const key = 'forge.recap';
  if (localStorage.getItem(key) === w.wk) return;
  localStorage.setItem(key, w.wk);
  const start = w.plan.start, end = addDays(start, 6);
  const xp = g.events.filter(e => e.date >= start && e.date <= end).reduce((a, e) => a + e.xp, 0);
  const t0 = trendAt(c.trend, addDays(start, -1)), t1 = trendAt(c.trend, end);
  const rustPrev = g.weeks[g.weeks.length - 3]?.rust ?? 0;
  const qDone = w.quests.filter(q => q.done).length;
  const head = { perfect: ['Perfect week', 'good', 'star'], complete: ['Week complete', 'good', 'check'], paused: ['Paused week', '', 'pause'], shielded: ['Saved by a shield', 'warn', 'shield'], missed: ['Missed sessions', 'bad', 'skull'], grace: ['Grace week (before FORGE)', '', 'book'] }[w.status] || ['Week done', '', 'check'];
  sheet(`
    <div class="recap-head ${head[1]}">${icon(head[2])}<div><h2>${head[0]}</h2><div class="meta">Week ${w.w + 1} report, ${fmtDate(start, { day: 'numeric', month: 'short' })} to ${fmtDate(end, { day: 'numeric', month: 'short' })}</div></div></div>
    <div class="win-grid" style="margin-top:12px">
      <div class="win"><b class="num">${w.done.length}/${w.planned}</b><span>strength sessions</span></div>
      <div class="win"><b class="num">${w.cardioFilled}/${w.cardioSlots}</b><span>zone-2 walks</span></div>
      <div class="win"><b class="num ${xp >= 0 ? 'grad-text' : 'bad'}">${xp >= 0 ? '+' : ''}${fmtNum(xp)}</b><span>XP</span></div>
      <div class="win"><b class="num">${qDone}/${w.quests.length}</b><span>quests</span></div>
      ${t0 && t1 ? `<div class="win"><b class="num ${t1 <= t0 ? 'good' : 'warn'}">${t1 - t0 <= 0 ? '' : '+'}${fmtNum(t1 - t0, 2)}</b><span>kg trend</span></div>` : ''}
      <div class="win"><b class="num ${w.rust > rustPrev ? 'bad' : 'good'}">${w.rust}</b><span>rust (${w.rust - rustPrev >= 0 ? '+' : ''}${w.rust - rustPrev})</span></div>
    </div>
    ${w.penaltyXp ? `<div class="g-safety" style="margin-top:12px">${icon('skull')}<span>Hard mode took ${fmtNum(-w.penaltyXp)} season XP for ${w.missed} missed session${w.missed > 1 ? 's' : ''}. A perfect week covers it.</span></div>` : ''}
    ${w.status === 'missed' ? `<p class="small muted" style="margin-top:10px">This week brings a comeback quest: finish every planned session for +${XP.comeback} XP and ${RUST.comeback} rust off.</p>` : ''}
    <button class="btn primary block lg" data-close style="margin-top:16px">${w.status === 'missed' ? 'Make it right this week' : 'Next week'}</button>`);
}

// ---------------------------------------------------------------- actions
async function togglePause(c) {
  const g = c.game, wk = g.current;
  const key = weekKey(wk.plan.start);
  const list = new Set(c.s.pausedWeeks || []);
  if (list.has(key)) { list.delete(key); await db.saveSettings({ pausedWeeks: [...list] }); toast('Week unpaused. Full plan again.'); return; }
  if ((g.pause?.left ?? 0) <= 0) { toast(`No pauses left this season (${PAUSES_PER_SEASON} per season)`, 'err'); return; }
  sheet(`<h2>Pause this week?</h2>
    <p class="muted">For sickness, injury or travel. Training while sick slows recovery, so this is the honest choice when you are ill.</p>
    <ul class="small muted" style="line-height:1.7;padding-left:18px"><li>No rust, no hard-mode penalty, no missed-week card</li><li>Streak is frozen, not broken</li><li>${g.pause?.left} of ${PAUSES_PER_SEASON} pauses left this season</li></ul>
    <div class="row" style="margin-top:14px"><button class="btn primary" data-yes>${icon('pause')} Pause week</button><button class="btn" data-close>Cancel</button></div>`, (el, close) => {
    el.querySelector('[data-yes]').addEventListener('click', async () => { close(); list.add(key); await db.saveSettings({ pausedWeeks: [...list] }); toast(`${icon('pause')} Week paused. Get well.`); });
  });
}

export function mount(root, c) {
  root.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => {
    const a = b.dataset.act;
    if (a === 'weight') A.logWeight(c);
    else if (a === 'cardio') A.logCardio(c);
    else if (a === 'food') A.logFood(c);
    else if (a === 'scan') A.logScan(c);
    else if (a === 'lowpower') A.toggleLowPower(c);
    else if (a === 'pause') togglePause(c);
  }));
  root.querySelectorAll('[data-m]').forEach(b => b.addEventListener('click', () => {
    const a = b.dataset.m;
    const next = c.game.current?.plan.sessions.find(s => s.kind === 'strength' && !s.optional && !c.game.current.done.includes(s.key));
    if (a === 'weight') A.logWeight(c);
    else if (a === 'food') A.logFood(c);
    else if (a === 'train' && next) c.go('workout/' + next.key);
  }));
  root.querySelectorAll('[data-cardio]').forEach(b => b.addEventListener('click', () => A.logCardio(c)));
  mountDue(root, c);
  if (c.game.ready && !document.querySelector('.scrim')) setTimeout(() => { if (root.isConnected && (location.hash.startsWith('#/today') || location.hash === '' || location.hash === '#/')) recapSheet(c); }, 400);
}
