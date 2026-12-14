// Punishment + reward mechanics: hard mode, rust, shame, shields, pauses,
// comeback quests, boss armor, day won, rewards. Generic test values only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { computeGame, pauseAllowance, XP, levelFromXp } from '../js/core/game.js';
import { weekKey } from '../js/core/program.js';
import { addDays } from '../js/core/util.js';
import { DEFAULT_SETTINGS } from '../js/core/defaults.js';

const START = '2026-12-14'; // Monday
const S = { ...DEFAULT_SETTINGS, heightCm: 182, birthYear: 1990, startDate: START, startWeightKg: 98, goalWeightKg: 80, onboarded: true };
const mon = (w) => addDays(START, w * 7);
const rec = (type, date, data, source = 'manual', id) => ({ id: id || `${type}:${source}:${date}`, type, date, source, data, updatedAt: 1, deleted: false });
const session = (d, key) => ({ id: `workout:app:${d}`, type: 'workout', date: d, source: 'app', updatedAt: 1, deleted: false,
  data: { start: d + 'T18:00', kind: 'strength', activity: key, plan: { sessionKey: key }, plannedSets: 20, doneSets: 20 } });
const cardio = (d) => rec('workout', d, { start: d + 'T07:00', kind: 'cardio', activity: 'Walking', durationMin: 45 }, 'samsung', `workout:samsung:${d}`);
/** Home phase week: n of the 3 strength sessions (Mon/Wed/Fri), optional 2 walks (Tue/Sat). */
function week(w, n = 3, walks = true) {
  const out = ['HA', 'HB', 'HC'].slice(0, n).map((k, i) => session(addDays(mon(w), i * 2), k));
  if (walks) out.push(cardio(addDays(mon(w), 1)), cardio(addDays(mon(w), 5)));
  return out;
}
const pen = (g) => g.events.filter(e => e.cat === 'penalty');

test('hard mode: penalty amounts, labels, season XP, lifetime level untouched', () => {
  const recs = [...week(0), ...week(1, 1, false)]; // week 2: nothing
  const today = mon(3);
  const g = computeGame(recs, S, today);
  const soft = computeGame(recs, { ...S, hardMode: false }, today);
  assert.equal(g.hardMode, true);
  assert.deepEqual(g.weeks.map(w => w.status).slice(0, 3), ['perfect', 'missed', 'missed']);
  assert.deepEqual(g.weeks.map(w => w.missed).slice(0, 3), [0, 2, 3]);
  assert.equal(g.weeks[1].penaltyXp, 2 * XP.missedSession);
  assert.equal(g.weeks[2].penaltyXp, 3 * XP.missedSession + XP.zeroWeek);
  assert.equal(g.penaltyXp, -800);
  const p = pen(g);
  assert.equal(p.length, 3);
  assert.equal(p[0].label, 'Missed 2 sessions (hard mode)');
  assert.equal(p[0].date, addDays(mon(1), 6));
  assert.ok(p.every(e => e.xp < 0));
  // lifetime XP and level ignore penalties
  assert.equal(g.totalXp, soft.totalXp);
  assert.equal(g.level, soft.level);
  // season XP includes them
  assert.equal(g.seasons[0].penaltyXp, -800);
  assert.equal(g.seasons[0].grossXp, soft.seasons[0].xp);
  assert.equal(g.seasons[0].xp, Math.max(0, soft.seasons[0].xp - 800));
  // hardMode off: no penalties, but rust and shame still apply
  assert.equal(pen(soft).length, 0);
  assert.equal(soft.penaltyXp, 0);
  assert.equal(soft.shame.length, 2);
  assert.equal(soft.shame[0].penaltyXp, 0);
  assert.ok(soft.rust.value > 0);
});

test('hard mode: season XP floors at 0, level stays', () => {
  const g = computeGame([rec('body', START, { weightKg: 98, time: '07:00' })], S, mon(6));
  assert.equal(g.penaltyXp, 6 * (3 * XP.missedSession + XP.zeroWeek));
  assert.equal(g.seasons[0].xp, 0);
  assert.equal(g.seasons[0].tier, 0);
  assert.ok(g.totalXp > 0);
  assert.equal(g.level, levelFromXp(g.totalXp).level);
});

test('rust: accumulates, clamps at 100, decays with work, dulls stats', () => {
  const recs = [...week(3)]; // weeks 0-2 missed, week 3 perfect + comeback
  const g = computeGame(recs, S, mon(4));
  assert.deepEqual(g.rust.history.map(h => h.value), [45, 90, 100, 5, 5]); // last = current week
  assert.equal(g.rust.value, 5);
  assert.equal(g.rust.level, 'light');
  const r = computeGame([], S, mon(3));
  assert.equal(r.rust.value, 100);
  assert.equal(r.rust.level, 'severe');
  assert.equal(r.stats.rust, 100);
  for (const s of r.stats.list) assert.equal(s.value, Math.round(s.raw * 0.6));
  assert.equal(r.stats.power, Math.round(r.stats.list.reduce((a, s) => a + s.value, 0) / r.stats.list.length));
  assert.equal(computeGame([], S, mon(0)).rust.level, 'clean');
});

test('shame: created per missed week, oldest redeemed by a later perfect week', () => {
  const g = computeGame(week(3), S, mon(4));
  assert.equal(g.shame.length, 3);
  assert.deepEqual(g.shame.map(s => s.w), [0, 1, 2]);
  assert.equal(g.shame[0].redeemedBy, 3);
  assert.equal(g.shame[1].redeemedBy, null);
  assert.equal(g.shameOpen, 2);
  assert.equal(g.shame[0].missed, 3);
  assert.equal(g.shame[0].planned, 3);
  assert.equal(g.shame[0].wk, weekKey(START));
  assert.equal(g.shame[0].start, START);
  assert.equal(g.shame[0].penaltyXp, 3 * XP.missedSession + XP.zeroWeek);
  const red = g.events.filter(e => e.cat === 'redeem');
  assert.equal(red.length, 1);
  assert.equal(red[0].label, 'Redemption · week 1');
  assert.equal(red[0].xp, XP.redemption);
});

test('comeback quest follows a missed week and pays when done', () => {
  const g = computeGame(week(3), S, mon(4));
  assert.equal(g.weeks[0].comeback, false);
  assert.equal(g.weeks[1].comeback, true);
  const q = g.weeks[3].quests.find(x => x.id === 'comeback');
  assert.ok(g.weeks[3].comeback && q && q.done);
  assert.equal(q.target, 3);
  assert.equal(q.text, 'Comeback: finish every planned session this week');
  assert.equal(g.weeks[3].quests.length, 4);
  assert.ok(g.events.some(e => e.cat === 'quest' && e.xp === XP.comeback));
});

test('shield: week is shielded, no shame or penalty, but rust; comeback follows', () => {
  const recs = [...week(0), ...week(1), ...week(2), ...week(3), ...week(5)]; // week 4 empty
  const g = computeGame(recs, S, mon(6));
  const w4 = g.weeks[4];
  assert.equal(w4.status, 'shielded');
  assert.equal(w4.shieldUsed, true);
  assert.equal(w4.missed, 3);
  assert.equal(w4.penaltyXp, 0);
  assert.equal(g.shame.length, 0);
  assert.equal(pen(g).length, 0);
  assert.equal(g.rust.history[4].value, 45);
  assert.equal(g.weeks[5].comeback, true);
  assert.equal(g.streak, 5);
  assert.equal(g.shields, 0);
});

test('pause: max 2 per season, no obligations, streak frozen', () => {
  const keys = [0, 1, 2].map(w => weekKey(mon(w)));
  const S2 = { ...S, pausedWeeks: keys };
  const g = computeGame([], S2, mon(4));
  assert.deepEqual(g.weeks.map(w => w.status).slice(0, 4), ['paused', 'paused', 'missed', 'missed']);
  assert.equal(g.weeks[2].pauseIgnored, true);
  assert.equal(g.weeks[0].missed, 0);
  assert.equal(g.shame.length, 2);
  assert.deepEqual(g.rust.history.map(h => h.value).slice(0, 4), [0, 0, 45, 90]);
  assert.equal(g.weeks[1].comeback, false);
  assert.equal(g.weeks[3].comeback, true);
  assert.equal(pen(g).length, 2 * 2);
  assert.deepEqual(pauseAllowance(S2, 0), { used: 2, left: 0 });
  assert.deepEqual(pauseAllowance(S2, 13), { used: 0, left: 2 });
  assert.deepEqual(g.pause, { used: 2, left: 0 });
  // streak neither grows nor resets through a paused week; XP inside it still counts
  const S3 = { ...S, pausedWeeks: [weekKey(mon(1))] };
  const h = computeGame([...week(0), ...week(1, 1, false), ...week(2)], S3, mon(3));
  assert.equal(h.weeks[1].status, 'paused');
  assert.equal(h.streak, 2);
  assert.equal(h.shame.length, 0);
  assert.ok(h.events.some(e => e.cat === 'train' && e.date === mon(1)));
});

test('low-power week exposes lowPower and plans 2 sessions', () => {
  const g = computeGame([], { ...S, lowPowerWeeks: [weekKey(mon(0))] }, mon(1));
  assert.equal(g.weeks[0].lowPower, true);
  assert.equal(g.weeks[0].planned, 2);
  assert.equal(g.weeks[0].missed, 2);
});

test('boss armor: misses armor the current boss, crossing staggers, plates break, claim pays', () => {
  const weights = [];
  for (let d = 0; d < 28; d++) weights.push(rec('body', addDays(START, d), { weightKg: d < 14 ? 98 : 90, time: '07:00' }));
  // weeks 0-1 missed (6 plates), week 2 breaks 3 and crosses 95 (staggered), week 3 breaks the rest
  const recs = [...weights, ...week(2, 3, false), ...week(3, 3, false)];
  const a = computeGame([...weights, ...week(2, 3, false)], S, mon(3));
  const b0 = a.bosses[0];
  assert.equal(b0.id, 'w95');
  assert.equal(b0.crossed, true);
  assert.equal(b0.armor, 3);
  assert.equal(b0.staggered, true);
  assert.equal(b0.defeated, false);
  assert.equal(b0.current, true);
  assert.equal(a.bosses[1].armor, 0);
  assert.equal(a.bosses[1].current, false);
  assert.ok(!a.events.some(e => e.cat === 'boss'));
  const b = computeGame(recs, S, mon(4));
  assert.equal(b.bosses[0].defeated, true);
  assert.equal(b.bosses[0].claimed, true);
  assert.equal(b.bosses[0].armor, 0);
  assert.equal(b.bosses[0].hp, 0);
  assert.equal(b.bosses[0].date, addDays(mon(3), 6));
  assert.equal(b.bosses[1].current, true);
  const ev = b.events.filter(e => e.cat === 'boss');
  assert.equal(ev.length, 1);
  assert.equal(ev[0].label, 'Boss defeated · Sub-95');
  assert.equal(ev[0].xp, XP.boss);
  // no misses: claimed on the crossing date
  const c = computeGame([...weights, ...week(0), ...week(1), ...week(2)], S, mon(3));
  assert.equal(c.bosses[0].defeated, true);
  assert.equal(c.bosses[0].date, c.bosses[0].crossedDate);
  assert.ok(c.bosses[0].date >= mon(2) && c.bosses[0].date <= addDays(mon(2), 6));
});

test('body-fat boss pays on the first scan that beats it', () => {
  const recs = [rec('scan', '2026-12-20', { weightKg: 98, bodyFatPct: 21 }, 'gymscan'), rec('scan', '2027-01-03', { weightKg: 96, bodyFatPct: 19.5 }, 'gymscan')];
  const g = computeGame(recs, S, mon(3));
  const bf20 = g.bosses.find(x => x.id === 'bf20');
  assert.equal(bf20.defeated, true);
  assert.equal(bf20.date, '2027-01-03');
  assert.ok(g.events.some(e => e.label === 'Boss defeated · Body fat under 20 %' && e.date === '2027-01-03'));
});

test('day won: weigh-in + food + steps, today checklist', () => {
  const recs = [];
  for (const d of [0, 1, 2]) {
    const date = addDays(START, d);
    recs.push(rec('body', date, { weightKg: 98, time: '07:00' }));
    recs.push(rec('daily', date, { steps: 9000 }, 'samsung'));
    if (d !== 1) recs.push(rec('nutrition', date, { kcal: 2200, proteinG: 170 }, 'samsung'));
  }
  const today = addDays(START, 2); // Wednesday
  const g = computeGame(recs, S, today);
  assert.equal(g.daysWon, 2);
  assert.equal(g.events.filter(e => e.cat === 'day').length, 2);
  assert.equal(g.today.won, true);
  assert.equal(g.todayDate, today);
  const it = Object.fromEntries(g.today.items.map(i => [i.id, i]));
  assert.deepEqual(Object.keys(it), ['weigh', 'food', 'protein', 'steps', 'train']);
  assert.ok(it.weigh.done && it.weigh.need);
  assert.ok(it.food.done && it.food.need);
  assert.equal(it.protein.need, false);
  assert.ok(it.steps.done && it.steps.need);
  assert.equal(it.train.done, false);
  assert.equal(it.train.need, false); // 3 sessions left, 5 days left
  // Friday with 3 sessions left: training is needed today
  const fri = computeGame(recs, S, addDays(START, 4));
  assert.equal(fri.today.items.find(i => i.id === 'train').need, true);
  assert.equal(fri.today.won, false);
  // without any daily or nutrition records, only the weigh-in is required
  const only = computeGame([rec('body', START, { weightKg: 98, time: '07:00' })], S, START);
  assert.equal(only.daysWon, 1);
  assert.equal(only.today.items.find(i => i.id === 'steps').need, false);
  assert.equal(only.today.items.find(i => i.id === 'food').need, false);
});

test('rewards: unlocked, progress, labels, next reward', () => {
  const rewards = [
    { id: 'r1', text: 'New shoes', kind: 'level', value: 2 },
    { id: 'r2', text: 'Massage', kind: 'sessions', value: 100 },
    { id: 'r3', text: 'Concert', kind: 'sessions', value: 10 },
    { id: 'r4', text: 'Jacket', kind: 'boss', value: 'w95' },
    { id: 'r5', text: 'Dinner', kind: 'season_tier', value: 1 },
  ];
  const g = computeGame([...week(0), ...week(1), ...week(2)], { ...S, rewards }, mon(3));
  const r = Object.fromEntries(g.rewards.map(x => [x.id, x]));
  assert.equal(r.r1.unlocked, true);
  assert.equal(r.r1.label, 'Level 2');
  assert.equal(r.r1.progress, 1);
  assert.equal(r.r2.unlocked, false);
  assert.equal(r.r2.progress, 0.09);
  assert.equal(r.r2.label, '100 sessions');
  assert.equal(r.r3.progress, 0.9);
  assert.equal(r.r4.label, 'Sub-95');
  assert.equal(r.r5.unlocked, g.seasons[0].tier >= 1);
  assert.equal(r.r1.text, 'New shoes');
  const locked = g.rewards.filter(x => !x.unlocked);
  assert.equal(g.nextReward.id, locked.reduce((a, x) => (x.progress > a.progress ? x : a)).id);
  assert.equal(computeGame([], S, mon(1)).nextReward, null);
});

test('no em or en dashes in user-facing game strings', () => {
  const g = computeGame([...week(0), ...week(2)], { ...S, rewards: [{ id: 'x', kind: 'level', value: 3 }] }, mon(4));
  const strings = [
    ...g.events.map(e => e.label), ...g.weeks.flatMap(w => w.quests.map(q => q.text)),
    ...g.today.items.map(i => i.label), ...g.rewards.map(r => r.label), ...g.bosses.map(b => b.name),
  ];
  for (const s of strings) assert.ok(!/[–—]/.test(s), s);
});

test('grace weeks: a past start date earns XP but no penalties, rust, shame or streak reset', () => {
  // Weeks 0-3 happened before FORGE was used (trackingFrom = week 4 Monday).
  const recs = [...week(0), ...week(2), rec('body', mon(1), { weightKg: 97, time: '07:00' })];
  const s = { ...S, trackingFrom: mon(4) };
  const g = computeGame(recs, s, addDays(mon(4), 2));
  assert.deepEqual(g.weeks.slice(0, 5).map(w => w.status), ['perfect', 'grace', 'perfect', 'grace', 'current']);
  assert.ok(g.weeks.slice(0, 4).every(w => w.grace && !w.paused && w.missed === 0 && w.penaltyXp === 0));
  assert.equal(pen(g).length, 0);
  assert.equal(g.shame.length, 0);
  assert.equal(g.rust.value, 0);
  assert.equal(g.weeks[4].comeback, false);
  assert.ok(g.events.some(e => e.label === 'Perfect week' && e.date < mon(4)));
  assert.ok(g.events.some(e => e.label === 'Morning weigh-in' && e.date === mon(1)));
  // From trackingFrom on, the normal rules apply.
  const later = computeGame(recs, s, mon(6));
  assert.equal(later.weeks[4].status, 'missed');
  assert.ok(pen(later).length > 0);
  // Without trackingFrom the same history is judged in full.
  assert.equal(computeGame(recs, S, addDays(mon(4), 2)).weeks[1].status, 'missed');
});

test('DISC ignores grace and paused weeks', () => {
  const s = { ...S, trackingFrom: mon(5) };
  const g = computeGame([...week(5)], s, mon(6)); // weeks 0-4 grace and empty, week 5 complete
  const disc = g.stats.list.find(x => x.key === 'DISC');
  assert.equal(disc.raw ?? disc.value, 100);
});

test('restart: nothing before the start date earns XP, PRs or achievements', () => {
  const before = [...week(-3), ...week(-2), ...week(-1), rec('daily', mon(-1), { steps: 16000 })];
  const fresh = computeGame([], S, mon(0));
  const g = computeGame(before, S, mon(0));
  assert.equal(g.totalXp, fresh.totalXp);
  assert.equal(g.events.length, 0);
  assert.equal(g.achievements.filter(a => a.unlocked).length, 0);
  assert.equal(g.streak, 0);
  // the weight trend still uses the history
  const w = computeGame([rec('body', mon(-2), { weightKg: 99, time: '07:00' }), rec('body', mon(0), { weightKg: 98, time: '07:00' })], S, mon(0));
  assert.ok(w.bosses.length > 0);
});
