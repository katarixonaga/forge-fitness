// Meal plan: status, day mapping, shopping carry-over. Generic values only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { planStatus, planDay, weekNeeds, shoppingList, listCost, RECIPES, ITEMS, RHYTHM, WEEK, DAILY } from '../js/core/meals.js';

const MP = { start: '2027-03-01', weeks: 4 }; // a Monday

test('status: none, upcoming, active, done', () => {
  assert.equal(planStatus(null).state, 'none');
  assert.deepEqual(planStatus(MP, '2027-02-20'), { state: 'upcoming', start: '2027-03-01', end: '2027-03-28', weeks: 4, daysTo: 9, week: 0 });
  const a = planStatus(MP, '2027-03-10');
  assert.equal(a.state, 'active'); assert.equal(a.day, 9); assert.equal(a.week, 1);
  assert.equal(planStatus(MP, '2027-03-28').state, 'active');
  assert.equal(planStatus(MP, '2027-03-29').state, 'done');
  // a mid-week start snaps to its Monday
  assert.equal(planStatus({ start: '2027-03-03' }, '2027-03-03').start, '2027-03-01');
});

test('days: week 1 Monday starts fresh, later Mondays eat Sunday\'s bolognese', () => {
  assert.equal(planDay(0, 0).m1Id, 'starter');
  assert.equal(planDay(1, 0).m1Id, 'bolognese');
  // every leftover meal 1 is the previous day's meal 2
  for (let i = 1; i < 7; i++) { const m1 = WEEK[i].m1; if (!RECIPES[m1].leftover) assert.equal(m1, WEEK[i - 1].m2); }
  assert.equal(WEEK[0].m1, WEEK[6].m2);
  for (let w = 0; w < 4; w++) for (let i = 0; i < 7; i++) {
    const d = planDay(w, i);
    assert.ok(d.kcal >= 1650 && d.kcal <= 2000, `kcal ${d.kcal}`);
    assert.ok(d.p >= 145, `protein ${d.p}`);
  }
});

test('shopping: every ingredient is a known item; packs cover the cumulative need', () => {
  for (const r of Object.values(RECIPES)) for (const [id] of r.ingredients) assert.ok(ITEMS[id], id);
  for (const [id] of DAILY) assert.ok(ITEMS[id], id);
  const bought = {}, needed = {};
  for (let w = 0; w < 4; w++) {
    for (const r of shoppingList(w)) bought[r.id] = (bought[r.id] || 0) + r.packs * ITEMS[r.id].pack;
    for (const [id, q] of Object.entries(weekNeeds(w))) {
      needed[id] = (needed[id] || 0) + q;
      if (!ITEMS[id].once) assert.ok(bought[id] >= needed[id] - 1e-9, `week ${w + 1} short on ${id}`);
    }
  }
  // long-lasting packs are not bought every week
  assert.ok(shoppingList(0).some(r => r.id === 'oats'));
  assert.ok(!shoppingList(1).some(r => r.id === 'oats'));
  assert.ok(!shoppingList(1).some(r => r.cat === 'pantry'));
  assert.ok(listCost(shoppingList(0)) > listCost(shoppingList(1)));
});

test('no em or en dashes in plan text', () => {
  const strings = [...Object.values(RECIPES).flatMap(r => [r.name, r.tip || '', ...r.steps]), ...Object.values(ITEMS).map(i => i.name + i.label), ...RHYTHM.flatMap(r => [r.label, r.note])];
  for (const s of strings) assert.ok(!/[–—]/.test(s), s);
});
