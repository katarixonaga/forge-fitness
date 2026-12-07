// Game layer. Everything is DERIVED from records on every render, so XP can
// never drift between devices and nothing has to be stored or synced.
// Design rules: reward consistency, never take XP away, low-power weeks count.

import { addDays, daysBetween, isoDate, mean, clamp, rng, hashStr, e1rm, round } from './util.js';
import { SEASON_WEEKS, SEASONS, SEASON_META, TOTAL_WEEKS, ACCENTS } from './defaults.js';
import { planWeek, weekIndex, weekKey, EXERCISES, LADDERS, resolveItem } from './program.js';
import { perDay, ofType, weightSeries, weightTrend, trendAt, energy, latestBodyFat, scans as scanList, live } from './model.js';

export const XP = {
  session: 100, bonus: 80, extraStrength: 50, watchStrength: 60, cardio: 40, extraCardio: 20,
  weighIn: 10, steps: 25, stepsNear: 10, foodLogged: 10, protein: 20, kcalOnTarget: 15, sleep: 10,
  scan: 75, pr: 40, quest: 120, weekComplete: 150, perfectWeek: 250, achievement: 50,
};
export const TIERS = 30;
export const TIER_XP = 750;

export function levelFromXp(xp) {
  const level = Math.floor(Math.sqrt(xp / 60)) + 1;
  const cur = 60 * (level - 1) ** 2, next = 60 * level ** 2;
  return { level, into: xp - cur, need: next - cur, pct: (xp - cur) / (next - cur) };
}

const TITLES = ['Recruit', 'Initiate', 'Grinder', 'Contender', 'Athlete', 'Warrior', 'Vanguard', 'Titan', 'Legend', 'Mythic', 'Ascended'];
export function titleFor(level) { return TITLES[Math.min(TITLES.length - 1, Math.floor((level - 1) / 5))]; }

export function tierReward(season, tier) {
  const name = SEASON_META[season]?.name || 'Season';
  if (tier === TIERS) return { icon: 'trophy', label: `${name} Champion trophy` };
  if (tier === 20) return { icon: 'crown', label: `Title: ${name} Elite` };
  if (tier === 10) return { icon: 'flame', label: `${name} profile flame` };
  if (tier % 5 === 0) return { icon: 'badge', label: `${name} badge ${tier / 5}` };
  return null;
}

// ---------------------------------------------------------------- quests
const QUESTS = [
  { id: 'steps', need: 'daily', text: (c) => `Hit ${c.stepGoal.toLocaleString('en-GB')} steps on ${c.low ? 3 : 5} days`, target: (c) => (c.low ? 3 : 5), value: (c) => c.stepDays },
  { id: 'weigh', need: null, text: (c) => `Weigh in on ${c.low ? 4 : 6} mornings`, target: (c) => (c.low ? 4 : 6), value: (c) => c.weighDays },
  { id: 'protein', need: 'nutrition', text: (c) => `Hit your protein target on ${c.low ? 3 : 5} days`, target: (c) => (c.low ? 3 : 5), value: (c) => c.proteinDays },
  { id: 'food', need: 'nutrition', text: () => 'Log food on 6 days', target: () => 6, value: (c) => c.foodDays },
  { id: 'sleep', need: 'sleep', text: (c) => `Sleep 7 h+ on ${c.low ? 3 : 4} nights`, target: (c) => (c.low ? 3 : 4), value: (c) => c.sleepDays },
  { id: 'z2', need: null, text: (c) => `Bank ${c.low ? 45 : 90} zone-2 minutes`, target: (c) => (c.low ? 45 : 90), value: (c) => c.cardioMin },
  { id: 'pr', need: 'workouts', text: () => 'Set 2 personal records', target: () => 2, value: (c) => c.prs },
  { id: 'all', need: null, text: () => 'Finish every planned strength session', target: (c) => c.slots, value: (c) => c.strengthDone },
  { id: 'early', need: null, text: () => 'Train before noon twice', target: () => 2, value: (c) => c.earlySessions },
];

function pickQuests(wk, available, low) {
  const r = rng(hashStr(wk));
  const pool = QUESTS.filter(q => !q.need || available[q.need]);
  const out = [];
  // The "all sessions" quest is a staple every second week; the rest rotate.
  if (r() < 0.5 || low) out.push(pool.find(q => q.id === 'all'));
  const rest = pool.filter(q => q.id !== 'all');
  while (out.length < 3 && rest.length) out.push(rest.splice(Math.floor(r() * rest.length), 1)[0]);
  return out.filter(Boolean);
}

// ---------------------------------------------------------------- main
export function computeGame(records, settings, today = isoDate()) {
  const empty = { ready: false };
  if (!settings?.startDate) return empty;
  const recs = live(records);
  const nowWeek = Math.min(weekIndex(settings, today), TOTAL_WEEKS - 1);
  if (nowWeek < 0) return { ...empty, notStarted: true, startsIn: daysBetween(today, settings.startDate) };

  const events = [];
  const add = (date, xp, label, cat) => { if (xp > 0) events.push({ date, xp, label, cat }); };

  // indexes
  const workouts = ofType(recs, 'workout').sort((a, b) => (a.data.start || a.date).localeCompare(b.data.start || b.date));
  const byDate = new Map();
  for (const w of workouts) { if (!byDate.has(w.date)) byDate.set(w.date, []); byDate.get(w.date).push(w); }
  const daily = perDay(recs, 'daily'), food = perDay(recs, 'nutrition'), sleep = perDay(recs, 'sleep');
  const weighDates = new Set(recs.filter(r => (r.type === 'body' || r.type === 'scan') && r.data?.weightKg).map(r => r.date));
  const trend = weightTrend(weightSeries(recs));
  const available = {
    daily: daily.size > 0, nutrition: food.size > 0, sleep: sleep.size > 0,
    workouts: workouts.some(w => w.source === 'app' && w.data.exercises?.length),
  };

  // PRs: walk app workouts chronologically; improvements over a previous best count.
  const best = new Map(); const prs = [];
  for (const w of workouts.filter(w => w.data.exercises?.length)) {
    for (const ex of w.data.exercises) {
      const def = EXERCISES[ex.exId]; if (!def) continue;
      let v = 0;
      for (const s of ex.sets || []) {
        if (s.done === false) continue;
        const x = def.equip === 'gym' ? e1rm(s.kg, s.reps) : (def.kind === 'time' ? s.secs : s.reps);
        if (x && x > v) v = x;
      }
      if (!v) continue;
      const prev = best.get(ex.exId);
      if (prev != null && v > prev + 1e-9) prs.push({ date: w.date, exId: ex.exId, name: def.name, value: v, prev, unit: def.equip === 'gym' ? 'kg e1RM' : def.kind === 'time' ? 's' : 'reps' });
      if (prev == null || v > prev) best.set(ex.exId, v);
    }
  }
  for (const p of prs) add(p.date, XP.pr, `PR · ${p.name}`, 'pr');

  // ---------------- weeks
  const weeks = [];
  let streak = 0, bestStreak = 0, shields = 0, lowPowerUsed = 0, perfectWeeks = 0;
  for (let w = 0; w <= nowWeek; w++) {
    const plan = planWeek(settings, w);
    const days = [...Array(7)].map((_, i) => addDays(plan.start, i)).filter(d => d <= today);
    const ended = addDays(plan.start, 6) < today;
    const en = energy(recs, settings, addDays(plan.start, -1), { trend, dietBreak: plan.isDietBreak });
    const slots = plan.sessions.filter(s => s.kind === 'strength' && !s.optional);
    const cardioSlots = plan.sessions.filter(s => s.kind === 'cardio');
    const done = new Map(); // sessionKey -> workout id
    let cardioFilled = 0, cardioMin = 0, earlySessions = 0;
    const ctx = { stepGoal: plan.stepGoal, low: plan.lowPower, slots: slots.length, stepDays: 0, weighDays: 0, proteinDays: 0, foodDays: 0, sleepDays: 0, prs: 0 };

    for (const d of days) {
      const list = byDate.get(d) || [];
      const appStrength = list.filter(x => x.source === 'app' && x.data.kind === 'strength');
      for (const x of list) {
        const k = x.data.kind;
        if (k === 'strength' && x.source === 'app') {
          const ratio = x.data.plannedSets ? clamp((x.data.doneSets ?? 0) / x.data.plannedSets, 0, 1) : 1;
          let key = x.data.plan?.sessionKey;
          const isBonus = key === 'BONUS';
          if (!isBonus && (!key || done.has(key) || !slots.some(s => s.key === key))) key = slots.find(s => !done.has(s.key))?.key;
          if (isBonus) add(d, XP.bonus, 'Bonus session', 'train');
          else if (key) { done.set(key, x.id); add(d, ratio >= 0.8 ? XP.session : Math.round(XP.session * ratio), `${x.data.activity || 'Strength session'}`, 'train'); }
          else add(d, XP.extraStrength, 'Extra strength session', 'train');
          if ((x.data.start || '').slice(11, 13) < '12') earlySessions++;
        } else if (k === 'strength' && !appStrength.length) {
          const key = slots.find(s => !done.has(s.key))?.key;
          if (key) { done.set(key, x.id); add(d, XP.watchStrength, 'Strength (from watch)', 'train'); }
        } else if (k === 'cardio' || (k === 'other' && x.data.durationMin >= 20)) {
          const mins = x.data.durationMin || 0;
          if (mins >= 20) {
            cardioMin += mins;
            if (cardioFilled < cardioSlots.length) { cardioFilled++; add(d, XP.cardio, `${x.data.activity || 'Cardio'} ${Math.round(mins)} min`, 'cardio'); }
            else add(d, XP.extraCardio, `Extra ${x.data.activity || 'cardio'}`, 'cardio');
          }
        }
      }
      if (weighDates.has(d)) { ctx.weighDays++; add(d, XP.weighIn, 'Morning weigh-in', 'body'); }
      const st = daily.get(d)?.data?.steps;
      if (st >= plan.stepGoal) { ctx.stepDays++; add(d, XP.steps, `${st.toLocaleString('en-GB')} steps`, 'move'); }
      else if (st >= plan.stepGoal * 0.8) add(d, XP.stepsNear, `${st.toLocaleString('en-GB')} steps`, 'move');
      const f = food.get(d)?.data;
      if (f && f.kcal > 500) {
        ctx.foodDays++; add(d, XP.foodLogged, 'Food logged', 'food');
        if (en && f.proteinG >= en.proteinG * 0.9) { ctx.proteinDays++; add(d, XP.protein, `Protein ${Math.round(f.proteinG)} g`, 'food'); }
        if (en && Math.abs(f.kcal - en.targetKcal) <= en.targetKcal * 0.1) add(d, XP.kcalOnTarget, 'Calories on target', 'food');
      }
      const sl = sleep.get(d)?.data;
      const sm = sl?.asleepMin ?? sl?.totalMin;
      if (sm >= 420) { ctx.sleepDays++; add(d, XP.sleep, 'Slept 7 h+', 'recover'); }
    }
    ctx.cardioMin = cardioMin; ctx.strengthDone = done.size; ctx.earlySessions = earlySessions;
    ctx.prs = prs.filter(p => p.date >= plan.start && p.date <= addDays(plan.start, 6)).length;

    const complete = slots.length > 0 && slots.every(s => done.has(s.key));
    const perfect = complete && cardioFilled >= cardioSlots.length;
    const endDate = addDays(plan.start, 6) <= today ? addDays(plan.start, 6) : today;
    if (perfect) { add(endDate, XP.perfectWeek, 'Perfect week', 'week'); perfectWeeks++; }
    else if (complete) add(endDate, XP.weekComplete, 'Week complete', 'week');

    const wk = weekKey(plan.start);
    const quests = pickQuests(wk, available, plan.lowPower).map(q => {
      const target = q.target(ctx), value = Math.min(q.value(ctx) || 0, target);
      const qd = value >= target;
      if (qd) add(endDate, XP.quest, `Quest · ${q.text(ctx)}`, 'quest');
      return { id: q.id, text: q.text(ctx), target, value, done: qd };
    });

    if (plan.lowPower) lowPowerUsed++;
    if (complete) {
      streak++; bestStreak = Math.max(bestStreak, streak);
      if (streak % 4 === 0) shields = Math.min(2, shields + 1);
    } else if (ended) {
      if (shields > 0) shields--; else streak = 0;
    }
    weeks.push({ w, wk, plan, done: [...done.keys()], doneMap: done, cardioFilled, cardioSlots: cardioSlots.length, ctx, complete, perfect, ended, quests, energy: en });
  }

  // ---------------- achievements (judged on the totals)
  const appStrength = workouts.filter(w => w.data.kind === 'strength');
  const totalSessions = weeks.reduce((a, w) => a + w.done.length, 0) + appStrength.filter(w => w.data.plan?.sessionKey === 'BONUS').length;
  const sc = scanList(recs);
  const tr = trend.length ? trend[trend.length - 1].trend : null;
  const bf = latestBodyFat(recs);
  const stepDays = [...daily.values()].filter(r => r.data.steps >= (settings.stepGoal || 10000)).length;
  const maxSteps = Math.max(0, ...[...daily.values()].map(r => r.data.steps || 0));
  const proteinDays = weeks.reduce((a, w) => a + w.ctx.proteinDays, 0);
  const firstDate = (pred) => { for (const e of events) if (pred(e)) return e.date; return null; };
  const ladderTop = Object.entries(LADDERS).filter(([, steps]) => workouts.some(w => w.data.exercises?.some(e => e.exId === steps[steps.length - 1])));
  const homeDone = weeks.slice(0, settings.homeWeeks ?? 8).filter(w => w.complete).length;
  const visc = Math.min(99, ...sc.map(s => s.data.visceral).filter(Number.isFinite));
  const seasonsDone = Math.floor(nowWeek / SEASON_WEEKS);

  const A = (id, icon, name, desc, ok) => ({ id, icon, name, desc, unlocked: !!ok });
  const achievements = [
    A('first', 'spark', 'First Rep', 'Log your first workout', totalSessions >= 1),
    A('w10', 'dumbbell', 'Ten Down', '10 sessions done', totalSessions >= 10),
    A('w25', 'dumbbell', 'Quarter Century', '25 sessions', totalSessions >= 25),
    A('w50', 'dumbbell', 'Half Hundred', '50 sessions', totalSessions >= 50),
    A('w100', 'dumbbell', 'Centurion', '100 sessions', totalSessions >= 100),
    A('w250', 'dumbbell', 'Iron Habit', '250 sessions', totalSessions >= 250),
    A('perfect', 'star', 'Perfect Week', 'All strength + cardio in one week', perfectWeeks >= 1),
    A('perfect12', 'star', 'Perfectionist', '12 perfect weeks', perfectWeeks >= 12),
    A('s4', 'flame', 'On Fire', '4-week streak', bestStreak >= 4),
    A('s12', 'flame', 'Unbroken', '12-week streak', bestStreak >= 12),
    A('s26', 'flame', 'Half-Year Flame', '26-week streak', bestStreak >= 26),
    A('s52', 'flame', 'Eternal Flame', '52-week streak', bestStreak >= 52),
    A('pr1', 'bolt', 'New Best', 'First personal record', prs.length >= 1),
    A('pr25', 'bolt', 'Record Breaker', '25 personal records', prs.length >= 25),
    A('pr100', 'bolt', 'Limitless', '100 personal records', prs.length >= 100),
    A('ladder', 'ladder', 'Level Up', 'Reach the top variant of a home ladder', ladderTop.length >= 1),
    A('ladders', 'ladder', 'Kettlebell Master', 'Top variant on 5 ladders', ladderTop.length >= 5),
    A('home', 'home', 'Home Base', 'Complete all 8 home weeks', homeDone >= (settings.homeWeeks ?? 8)),
    A('gym', 'gym', 'Doors Open', 'First gym session', workouts.some(w => /^(F[ABC]|UA|UB|LA|LB)$/.test(w.data.plan?.sessionKey || ''))),
    A('scan1', 'scan', 'Baseline', 'First body scan', sc.length >= 1),
    A('scan6', 'scan', 'Data Driven', '6 body scans', sc.length >= 6),
    A('steps15', 'foot', 'Wanderer', '15,000 steps in a day', maxSteps >= 15000),
    A('steps100', 'foot', 'Road Warrior', '100 days at the step goal', stepDays >= 100),
    A('protein30', 'egg', 'Protein Engine', '30 days at the protein target', proteinDays >= 30),
    A('sub100', 'mountain', 'The Wall', 'Trend weight under 100 kg', tr != null && tr < 100 && (settings.startWeightKg ?? 0) >= 100),
    A('bf20', 'drop', 'Leaner', 'Body fat under 20 %', bf && bf.pct < 20),
    A('bf15', 'drop', 'Athletic', 'Body fat under 15 %', bf && bf.pct < 15),
    A('visc5', 'heart', 'Clean Core', 'Visceral fat rating 5 or lower', visc <= 5),
    A('lowpower', 'leaf', 'Shrink to Fit', 'Use a low-power week instead of skipping', lowPowerUsed >= 1),
    A('season1', 'trophy', 'Season One', 'Finish your first season', seasonsDone >= 1),
    A('year1', 'trophy', 'One Year Strong', 'Reach week 52', nowWeek >= 52),
    A('finale', 'crown', 'Legacy', 'Complete all 8 seasons', nowWeek >= TOTAL_WEEKS - 1 && addDays(weeks[weeks.length - 1].plan.start, 6) < today),
  ];
  // Achievement XP counts toward the lifetime level only (it has no single date, so it stays out of season passes).
  const achievementXp = achievements.filter(a => a.unlocked).length * XP.achievement;

  // ---------------- totals, seasons, level
  events.sort((a, b) => a.date.localeCompare(b.date));
  const totalXp = events.reduce((a, e) => a + e.xp, 0) + achievementXp;
  const lvl = levelFromXp(totalXp);
  const seasonOf = (date) => clamp(Math.floor(daysBetween(weeks[0].plan.start, date) / (SEASON_WEEKS * 7)), 0, SEASONS - 1);
  const seasons = SEASON_META.map((m, i) => {
    const start = addDays(weeks[0].plan.start, i * SEASON_WEEKS * 7);
    const xp = events.filter(e => seasonOf(e.date) === i).reduce((a, e) => a + e.xp, 0);
    const tier = Math.min(TIERS, Math.floor(xp / TIER_XP));
    return { index: i, ...m, start, end: addDays(start, SEASON_WEEKS * 7 - 1), xp, tier, into: xp - tier * TIER_XP };
  });
  const curSeason = seasons[clamp(Math.floor(nowWeek / SEASON_WEEKS), 0, SEASONS - 1)];

  // ---------------- character stats (0-100)
  const stats = characterStats({ recs, settings, today, workouts, weeks, bf, trend, daily, sleep });

  // ---------------- bosses
  const bosses = bossList(settings, trend, sc, bf);

  const unlockedAccents = Object.entries(ACCENTS).filter(([, a]) => lvl.level >= a.unlock).map(([k]) => k);

  return {
    ready: true, today, nowWeek, totalXp, achievementXp, ...lvl, title: titleFor(lvl.level),
    events, weeks, current: weeks[weeks.length - 1], seasons, curSeason,
    streak, bestStreak, shields, prs, achievements, stats, bosses, unlockedAccents, totalSessions,
  };
}

// ---------------------------------------------------------------- stats
const STANDARDS = { bench: 1.25, back_squat: 1.6, trap_dl: 2.0, rdl: 1.5, lat_pulldown: 1.0, cable_row: 1.0, incline_db: 0.4, db_ohp: 0.3, hip_thrust: 2.0 };

function characterStats({ recs, settings, today, workouts, weeks, bf, trend, daily, sleep }) {
  const bw = trendAt(trend, today) || settings.startWeightKg || 100;
  // STR: gym lifts vs strength standards; home ladders as the early proxy.
  const ratios = [];
  for (const [id, std] of Object.entries(STANDARDS)) {
    let b = 0;
    for (const w of workouts) for (const e of w.data.exercises || []) if (e.exId === id) for (const s of e.sets || []) { const v = e1rm(s.kg, s.reps); if (v > b) b = v; }
    if (b) ratios.push(clamp(b / bw / std, 0, 1.3));
  }
  const ladderPos = Object.values(LADDERS).map(steps => {
    let pos = -1;
    steps.forEach((id, i) => { if (workouts.some(w => w.data.exercises?.some(e => e.exId === id))) pos = i; });
    return pos < 0 ? null : (pos + 1) / steps.length;
  }).filter(v => v != null);
  const gymStr = ratios.length ? mean(ratios) * 80 : 0;
  const homeStr = ladderPos.length ? 15 + mean(ladderPos) * 45 : 0;
  const STR = Math.round(clamp(Math.max(gymStr, homeStr, 10), 0, 100));

  // END: zone-2 minutes over 4 weeks + resting HR.
  const from = addDays(today, -28);
  const mins = workouts.filter(w => w.date > from && (w.data.kind === 'cardio' || w.data.kind === 'other')).reduce((a, w) => a + (w.data.durationMin || 0), 0);
  const rhr = mean([...daily.values()].filter(r => r.date > addDays(today, -14)).map(r => r.data.restingHr));
  const END = Math.round(clamp((mins / 4 / 150) * 65 + (rhr ? clamp((70 - rhr) * 2, 0, 35) : 10), 5, 100));

  // COMP: body fat 30 % -> 0, 10 % -> 100.
  const h = settings.heightCm ? settings.heightCm / 100 : null;
  const bmi = h ? bw / (h * h) : null;
  const COMP = Math.round(clamp(bf ? (30 - bf.pct) * 5 : bmi ? (32 - bmi) * 8 : 30, 5, 100));

  // REC: average sleep over 14 days, 6 h -> 30, 8 h -> 100.
  const sm = mean([...sleep.values()].filter(r => r.date > addDays(today, -14)).map(r => r.data.asleepMin ?? r.data.totalMin));
  const REC = Math.round(sm ? clamp(30 + (sm / 60 - 6) * 35, 5, 100) : 50);

  // DISC: share of planned strength sessions done over the last 8 weeks.
  const recent = weeks.slice(-8);
  const planned = recent.reduce((a, w) => a + w.plan.sessions.filter(s => s.kind === 'strength' && !s.optional).length, 0);
  const did = recent.reduce((a, w) => a + w.done.length, 0);
  const DISC = Math.round(planned ? clamp((did / planned) * 100, 0, 100) : 0);

  const list = [
    { key: 'STR', name: 'Strength', value: STR, hint: 'Lifts vs. strength standards for your body weight' },
    { key: 'END', name: 'Endurance', value: END, hint: 'Zone-2 minutes + resting heart rate' },
    { key: 'COMP', name: 'Composition', value: COMP, hint: 'Body fat % from scans (scale as fallback)' },
    { key: 'REC', name: 'Recovery', value: REC, hint: 'Average sleep over 14 nights' },
    { key: 'DISC', name: 'Consistency', value: DISC, hint: 'Planned sessions done, last 8 weeks' },
  ];
  return { list, power: Math.round(mean(list.map(s => s.value))) };
}

// ---------------------------------------------------------------- bosses
function bossList(settings, trend, sc, bf) {
  const start = settings.startWeightKg || (trend[0]?.kg ?? null);
  const goal = settings.goalWeightKg;
  const cur = trend.length ? trend[trend.length - 1].trend : start;
  const out = [];
  if (start && goal) {
    const marks = [];
    for (let m = Math.floor(start / 5) * 5; m > goal + 1; m -= 5) if (m < start - 1) marks.push(m);
    marks.push(round(goal, 1));
    let prevMark = start;
    for (const m of marks) {
      const name = m === 100 ? 'The Wall (sub-100)' : m === round(goal, 1) ? `Final boss: ${m} kg` : `Sub-${m}`;
      const maxHp = prevMark - m;
      const hp = clamp((cur ?? start) - m, 0, maxHp);
      const defeated = cur != null && cur <= m;
      const hit = defeated ? trend.find(p => p.trend <= m)?.date : null;
      out.push({ id: `w${m}`, kind: 'weight', name, target: m, hp: round(hp, 1), maxHp: round(maxHp, 1), defeated, date: hit });
      prevMark = m;
    }
  }
  const bfNow = bf?.pct;
  for (const t of [20, 15, 12]) out.push({ id: `bf${t}`, kind: 'bf', name: `Body fat under ${t} %`, target: t, hp: bfNow != null ? round(Math.max(0, bfNow - t), 1) : null, maxHp: bfNow != null ? round(Math.max(1, (sc[0]?.data.bodyFatPct ?? bfNow) - t), 1) : null, defeated: bfNow != null && bfNow < t });
  const visc = sc.length ? sc[sc.length - 1].data.visceral : null;
  out.push({ id: 'visc5', kind: 'visc', name: 'Visceral fat 5 or lower', target: 5, hp: visc != null ? Math.max(0, visc - 5) : null, maxHp: sc[0]?.data.visceral ? Math.max(1, sc[0].data.visceral - 5) : null, defeated: visc != null && visc <= 5 });
  return out;
}
