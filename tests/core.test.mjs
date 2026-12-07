import test from 'node:test';
import assert from 'node:assert/strict';
import { planWeek, resolveItem, nextTarget, weekIndex, weekKey, EXERCISES, LADDERS } from '../js/core/program.js';
import { weightTrend, weightSeries, energy, weeklyRate, muscleGuard, rateCheck, readiness } from '../js/core/model.js';
import { computeGame, levelFromXp } from '../js/core/game.js';
import { addDays, daysBetween, num, isoDate } from '../js/core/util.js';
import { DEFAULT_SETTINGS, TOTAL_WEEKS } from '../js/core/defaults.js';

const S = { ...DEFAULT_SETTINGS, heightCm: 182, birthYear: 1990, startDate: '2026-12-14', startWeightKg: 98, goalWeightKg: 80, onboarded: true };
const rec = (type, date, data, source = 'manual', id) => ({ id: id || `${type}:${source}:${date}`, type, date, source, data, updatedAt: 1, deleted: false });

test('util: dates and numbers', () => {
  assert.equal(daysBetween('2026-03-28', '2026-03-30'), 2); // across DST
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(num('1.234,5'), 1234.5);
  assert.equal(num('1,234.5'), 1234.5);
  assert.equal(num('72,4'), 72.4);
  assert.equal(num('null'), null);
  assert.equal(weekKey('2027-01-04'), '2027-W01');
});

test('program: phases, deloads, low-power', () => {
  const w0 = planWeek(S, 0);
  assert.equal(w0.phase, 'home');
  assert.equal(w0.sessions.filter(s => s.kind === 'strength').length, 3);
  assert.ok(w0.sessions.every(s => !s.items || s.items.every(i => i.ex ? EXERCISES[i.ex] : LADDERS[i.ladder])));
  assert.equal(planWeek(S, 8).phase, 'calibration');
  const g = planWeek(S, 9);
  assert.equal(g.phase, 'gym');
  assert.deepEqual(g.sessions.filter(s => s.kind === 'strength' && !s.optional).map(s => s.key), ['UA', 'LA', 'UB', 'LB']);
  assert.ok(planWeek(S, 12).isDietBreak);
  assert.equal(planWeek(S, 13).season, 1);
  assert.equal(planWeek(S, 13).style, 'str');
  assert.equal(planWeek(S, TOTAL_WEEKS + 5).week, TOTAL_WEEKS - 1);
  const lp = planWeek({ ...S, lowPowerWeeks: [weekKey('2026-12-14')] }, 0);
  assert.equal(lp.sessions.filter(s => s.kind === 'strength').length, 2);
  assert.ok(lp.sessions.every(s => !s.items || s.items.length <= 4));
  assert.equal(weekIndex(S, '2026-12-20'), 0);
  assert.equal(weekIndex(S, '2026-12-21'), 1);
  assert.equal(weekIndex(S, '2026-12-10'), -1);
});

test('program: ladders level up and double progression', () => {
  const item = { ladder: 'push', sets: 4, min: 8, max: 20, rest: 60 };
  assert.equal(resolveItem(item, []).exId, 'incline_pushup');
  const w = (exId, reps, date = '2026-12-15', kg) => ({ id: 'w' + date + exId, type: 'workout', date, source: 'app', data: { start: date + 'T18:00', kind: 'strength', exercises: [{ exId, sets: reps.map(r => ({ reps: r, kg, done: true })) }] } });
  const mastered = [w('incline_pushup', [20, 20, 20, 20])];
  const r = resolveItem(item, mastered);
  assert.equal(r.exId, 'pushup');
  assert.ok(r.levelUp);
  // KB: +1 rep per set
  const t = nextTarget({ exId: 'goblet_squat', sets: 3, min: 12, max: 20 }, [w('goblet_squat', [14, 13, 12])], S);
  assert.deepEqual(t.sets.map(s => s.reps), [15, 14, 13]);
  assert.equal(t.sets[0].kg, 12);
  // Gym: top of range -> add weight
  const g = nextTarget({ exId: 'bench', sets: 3, min: 8, max: 12 }, [w('bench', [12, 12, 12], '2027-02-20', 80)], S);
  assert.equal(g.sets[0].kg, 82.5);
  assert.equal(g.sets[0].reps, 8);
});

test('model: trend, adaptive TDEE, rate check', () => {
  // 6 weeks: eat 2500 kcal, lose 0.5 kg/week -> TDEE ~ 2500 + 0.5*7700/7 = 3050
  const recs = [];
  for (let d = 0; d < 42; d++) {
    const date = addDays('2027-01-01', d);
    recs.push(rec('body', date, { weightKg: 98 - (0.5 * d) / 7 + (d % 3 === 0 ? 0.4 : -0.2), time: '07:00' }));
    recs.push(rec('nutrition', date, { kcal: 2500, proteinG: 190 }));
  }
  const today = '2027-02-11';
  const trend = weightTrend(weightSeries(recs));
  const rate = weeklyRate(trend, 21, today);
  assert.ok(rate < -0.35 && rate > -0.65, `rate ${rate}`);
  const en = energy(recs, S, today, { trend });
  assert.ok(en.adaptive > 2850 && en.adaptive < 3250, `adaptive ${en.adaptive}`);
  assert.equal(en.confidence, 1);
  assert.ok(en.targetKcal < en.tdee && en.targetKcal >= 1800);
  assert.equal(en.proteinG, 160); // 2 g x 80 rounded to 5
  assert.ok(['on', 'slow'].includes(rateCheck(trend, en, today).status));
  const br = energy(recs, S, today, { trend, dietBreak: true });
  assert.equal(br.deficit, 0);
});

test('model: muscle guard and readiness', () => {
  const sc = (date, w, m, f) => rec('scan', date, { weightKg: w, muscleKg: m, bodyFatKg: f, bodyFatPct: (f / w) * 100 }, 'gymscan');
  assert.equal(muscleGuard([sc('2027-01-02', 110, 78, 26), sc('2027-02-06', 105, 77.8, 21.2)]).status, 'good');
  assert.equal(muscleGuard([sc('2027-01-02', 110, 78, 26), sc('2027-02-06', 105, 75.5, 23.5)]).status, 'warn');
  const recs = [];
  for (let i = 1; i <= 14; i++) recs.push(rec('daily', addDays('2027-01-20', -i), { hrvMs: 60, restingHr: 52 }, 'samsung'));
  recs.push(rec('daily', '2027-01-20', { hrvMs: 40, restingHr: 60 }, 'samsung'));
  recs.push(rec('sleep', '2027-01-20', { asleepMin: 300 }, 'samsung'));
  assert.equal(readiness(recs, '2027-01-20').level, 'red');
  assert.equal(readiness([], '2027-01-20'), null);
});

test('game: XP, sessions, streak, quests, determinism', () => {
  const recs = [rec('settings', '1970-01-01', S, 'app', 'settings')];
  // 3 weeks: Mon/Wed/Fri home sessions + 2 walks + daily weigh-ins
  for (let w = 0; w < 3; w++) {
    const mon = addDays('2026-12-14', w * 7);
    ['HA', 'HB', 'HC'].forEach((k, i) => {
      const d = addDays(mon, i * 2);
      recs.push({ id: `workout:app:${d}`, type: 'workout', date: d, source: 'app', updatedAt: 1, deleted: false,
        data: { start: d + 'T07:30', kind: 'strength', activity: k, plan: { week: w, sessionKey: k }, plannedSets: 20, doneSets: 20,
          exercises: [{ exId: 'goblet_squat', sets: [{ reps: 12 + w, kg: 12, done: true }] }] } });
    });
    for (const off of [1, 5]) { const d = addDays(mon, off); recs.push(rec('workout', d, { start: d + 'T17:00', kind: 'cardio', activity: 'Walking', durationMin: 45 }, 'samsung', `workout:samsung:${d}`)); }
    for (let i = 0; i < 7; i++) recs.push(rec('body', addDays(mon, i), { weightKg: 98 - w * 0.7 - i * 0.1, time: '07:00' }));
  }
  const today = '2027-01-03';
  const g = computeGame(recs, S, today);
  assert.ok(g.ready);
  assert.equal(g.weeks.length, 3);
  assert.ok(g.weeks.every(w => w.complete && w.perfect));
  assert.equal(g.streak, 3);
  assert.equal(g.prs.length, 2); // goblet squat 13 then 14 reps
  assert.ok(g.weeks.every(w => w.quests.length === 3));
  assert.ok(g.totalXp > 2000, `xp ${g.totalXp}`);
  assert.ok(g.achievements.find(a => a.id === 'perfect').unlocked);
  assert.deepEqual(computeGame(recs, S, today).totalXp, g.totalXp);
  // a missed week resets the streak (no shield yet)
  const g2 = computeGame(recs, S, '2027-01-11');
  assert.equal(g2.streak, 0);
  assert.equal(levelFromXp(0).level, 1);
  assert.equal(levelFromXp(60).level, 2);
});

test('game: 24-month simulation stays fast', () => {
  const recs = [];
  const start = '2026-12-14';
  for (let d = 0; d < 730; d++) {
    const date = addDays(start, d);
    recs.push(rec('body', date, { weightKg: 98 - d * 0.02, time: '07:00' }, 'zepp', `body:zepp:${date}T07:00`));
    recs.push(rec('daily', date, { steps: 8000 + (d % 5) * 1000, restingHr: 55, hrvMs: 55 }, 'samsung'));
    recs.push(rec('sleep', date, { asleepMin: 420 + (d % 3) * 20 }, 'samsung'));
    recs.push(rec('nutrition', date, { kcal: 2400, proteinG: 185 }, 'samsung'));
    if (d % 2 === 0) recs.push({ id: `workout:app:${date}`, type: 'workout', date, source: 'app', updatedAt: 1, deleted: false, data: { start: date + 'T18:00', kind: 'strength', plannedSets: 18, doneSets: 18, exercises: [{ exId: 'bench', sets: [{ reps: 8, kg: 60 + d / 10, done: true }] }] } });
  }
  const t0 = performance.now();
  const g = computeGame(recs, S, addDays(start, 729));
  const ms = performance.now() - t0;
  assert.equal(g.weeks.length, TOTAL_WEEKS);
  assert.ok(g.level > 20, `level ${g.level}`);
  assert.ok(ms < 3000, `took ${ms} ms`);
  console.log(`24-month sim: ${Math.round(ms)} ms, level ${g.level}, ${g.totalXp} XP, season-1 tier ${g.seasons[0].tier}, season-8 tier ${g.seasons[7].tier}`);
});
