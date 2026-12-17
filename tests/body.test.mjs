import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measures, siteChange, waistToHeight, navyBodyFat, bpCategory, averageReadings, bpWeek, photoSets, checkinsDue, SITES } from '../js/core/body.js';

const rec = (type, date, data, extra = {}) => ({ id: `${type}:manual:${date}${extra.suffix || ''}`, type, date, source: 'manual', data, updatedAt: 1, deleted: !!extra.deleted });

test('tape: first vs latest per site, deleted records ignored', () => {
  const recs = [
    rec('measure', '2026-12-20', { waistCm: 118, neckCm: 43 }),
    rec('measure', '2026-12-13', { waistCm: 120 }),
    rec('measure', '2026-12-27', { waistCm: 116.4 }),
    rec('measure', '2026-12-28', { waistCm: 90 }, { deleted: true }),
  ];
  const m = measures(recs);
  assert.deepEqual(m.map(r => r.date), ['2026-12-13', '2026-12-20', '2026-12-27']);
  const w = siteChange(m, 'waistCm');
  assert.equal(w.first, 120); assert.equal(w.last, 116.4); assert.equal(w.delta, -3.6);
  assert.equal(siteChange(m, 'neckCm').delta, null, 'one value has no change yet');
  assert.equal(siteChange(m, 'hipsCm'), null);
  assert.equal(SITES[0][0], 'waistCm', 'waist comes first and is the required one');
});

test('waist to height and the Navy estimate', () => {
  assert.equal(waistToHeight(97, 194), 0.5);
  assert.equal(waistToHeight(null, 194), null);
  const bf = navyBodyFat({ waistCm: 110, neckCm: 42, heightCm: 195 });
  assert.ok(bf > 26 && bf < 29, `got ${bf}`);
  assert.ok(navyBodyFat({ waistCm: 86, neckCm: 40, heightCm: 195 }) < navyBodyFat({ waistCm: 100, neckCm: 40, heightCm: 195 }), 'smaller waist, lower estimate');
  assert.equal(navyBodyFat({ waistCm: 40, neckCm: 42, heightCm: 195 }), null, 'waist under neck is invalid');
  assert.equal(navyBodyFat({ waistCm: 100, neckCm: 40, heightCm: 180, sex: 'female' }), null, 'female formula needs hips, not supported');
});

test('blood pressure categories use home thresholds', () => {
  assert.equal(bpCategory(118, 68).key, 'normal');
  assert.equal(bpCategory(118, 72).key, 'elevated', 'either number lifts the category');
  assert.equal(bpCategory(134, 84).key, 'elevated');
  assert.equal(bpCategory(135, 80).key, 'high');
  assert.equal(bpCategory(128, 85).key, 'high');
  assert.equal(bpCategory(182, 100).key, 'severe');
  assert.equal(bpCategory(150, 110).key, 'severe');
  assert.equal(bpCategory(null, 80), null);
});

test('readings average, and the 7-day home average', () => {
  assert.deepEqual(averageReadings([{ sys: 131, dia: 85, pulse: 70 }, { sys: 127, dia: 82 }]), { sys: 129, dia: 84, pulse: 70, n: 2 });
  const recs = [
    rec('vitals', '2026-12-10', { sys: 150, dia: 95 }), // older than 7 days: ignored
    rec('vitals', '2026-12-15', { sys: 130, dia: 84, pulse: 66 }),
    rec('vitals', '2026-12-16', { sys: 128, dia: 82, pulse: 64 }),
    rec('vitals', '2026-12-17', { sys: 126, dia: 80 }),
    rec('vitals', '2026-12-18', { sys: 200, dia: 120 }), // after "today": ignored
  ];
  const w = bpWeek(recs, '2026-12-17');
  assert.equal(w.days, 3); assert.equal(w.sys, 128); assert.equal(w.dia, 82); assert.equal(w.pulse, 65);
  assert.equal(w.cat.key, 'elevated');
  assert.equal(bpWeek([], '2026-12-17'), null);
});

test('photo sets group by date and skip deleted or broken records', () => {
  const recs = [
    rec('photo', '2026-12-17', { pose: 'front', key: 'a' }, { suffix: ':front' }),
    rec('photo', '2026-12-17', { pose: 'side', key: 'b' }, { suffix: ':side' }),
    rec('photo', '2027-01-14', { pose: 'front', key: 'c' }, { suffix: ':front' }),
    rec('photo', '2027-01-14', { pose: 'back', key: 'd' }, { suffix: ':back', deleted: true }),
    rec('photo', '2027-01-15', { pose: 'front' }, { suffix: ':front' }),
  ];
  const sets = photoSets(recs);
  assert.deepEqual(sets.map(s => s.date), ['2026-12-17', '2027-01-14']);
  assert.deepEqual(Object.keys(sets[0].poses).sort(), ['front', 'side']);
  assert.deepEqual(Object.keys(sets[1].poses), ['front']);
});

test('check-ins: a first one is always due, then weekly tape and 4-weekly photos', () => {
  let d = checkinsDue([], '2026-12-17');
  assert.equal(d.tape, true); assert.equal(d.photos, true);
  const recs = [rec('measure', '2026-12-13', { waistCm: 120 }), rec('photo', '2026-12-17', { pose: 'front', key: 'a' })];
  d = checkinsDue(recs, '2026-12-19');
  assert.equal(d.tape, false); assert.equal(d.tapeAge, 6);
  assert.equal(d.photos, false);
  d = checkinsDue(recs, '2026-12-20');
  assert.equal(d.tape, true);
  assert.equal(checkinsDue(recs, '2027-01-14').photos, true);
  assert.equal(checkinsDue(recs, '2027-01-13').photos, false);
});
