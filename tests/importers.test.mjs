// Importer tests: node --test tests/
// All fixtures are synthetic and built here so every export quirk is explicit.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { readZip } from '../js/importers/unzip.js';
import { parseCsv, detectDelimiter } from '../js/importers/csv.js';
import { importSamsung, exerciseKind } from '../js/importers/samsung.js';
import { importZepp } from '../js/importers/zepp.js';
import { importNutritionCsv } from '../js/importers/nutrition.js';
import { importFiles, HEALTH_CONNECT_MSG } from '../js/importers/index.js';

// ---------- helpers ----------

const enc = new TextEncoder();
const BOM = '﻿';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(u8) {
  let c = 0xffffffff;
  for (const b of u8) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
async function deflateRaw(u8) {
  const s = new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/**
 * Tiny ZIP writer for tests. files: [{ name, data, method: 0|8, descriptor?: bool }]
 * descriptor = true writes zero sizes/crc in the local header plus a trailing data descriptor
 * (like streaming zippers do), so the reader must rely on the central directory.
 * zip64 = true marks sizes/offsets as 0xFFFFFFFF, puts the real values in the ZIP64 extra field
 * and writes a ZIP64 end record + locator (what zippers do for archives over 4 GB).
 */
async function makeZip(files, { zip64 = false } = {}) {
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const comp = f.method === 8 ? await deflateRaw(data) : data;
    const crc = crc32(data);
    const name = enc.encode(f.name);
    const flags = 0x800 | (f.descriptor ? 0x8 : 0);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);
    lh.setUint16(6, flags, true);
    lh.setUint16(8, f.method, true);
    lh.setUint32(14, f.descriptor ? 0 : crc, true);
    lh.setUint32(18, f.descriptor ? 0 : comp.length, true);
    lh.setUint32(22, f.descriptor ? 0 : data.length, true);
    lh.setUint16(26, name.length, true);
    const local = [new Uint8Array(lh.buffer), name, comp];
    if (f.descriptor) {
      const dd = new DataView(new ArrayBuffer(16));
      dd.setUint32(0, 0x08074b50, true);
      dd.setUint32(4, crc, true);
      dd.setUint32(8, comp.length, true);
      dd.setUint32(12, data.length, true);
      local.push(new Uint8Array(dd.buffer));
    }
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true);
    ch.setUint16(4, zip64 ? 45 : 20, true);
    ch.setUint16(6, zip64 ? 45 : 20, true);
    ch.setUint16(8, flags, true);
    ch.setUint16(10, f.method, true);
    ch.setUint32(16, crc, true);
    ch.setUint32(20, zip64 ? 0xffffffff : comp.length, true);
    ch.setUint32(24, zip64 ? 0xffffffff : data.length, true);
    ch.setUint16(28, name.length, true);
    ch.setUint32(42, zip64 ? 0xffffffff : offset, true);
    if (zip64) {
      const ex = new DataView(new ArrayBuffer(28));
      ex.setUint16(0, 0x0001, true);
      ex.setUint16(2, 24, true);
      ex.setBigUint64(4, BigInt(data.length), true);
      ex.setBigUint64(12, BigInt(comp.length), true);
      ex.setBigUint64(20, BigInt(offset), true);
      ch.setUint16(30, 28, true);
      central.push(new Uint8Array(ch.buffer), name, new Uint8Array(ex.buffer));
    } else {
      central.push(new Uint8Array(ch.buffer), name);
    }
    for (const c of local) { chunks.push(c); offset += c.length; }
  }
  const cdSize = central.reduce((a, c) => a + c.length, 0);
  const tailParts = [];
  if (zip64) {
    const z = new DataView(new ArrayBuffer(56));
    z.setUint32(0, 0x06064b50, true);
    z.setBigUint64(4, 44n, true);
    z.setUint16(12, 45, true);
    z.setUint16(14, 45, true);
    z.setBigUint64(24, BigInt(files.length), true);
    z.setBigUint64(32, BigInt(files.length), true);
    z.setBigUint64(40, BigInt(cdSize), true);
    z.setBigUint64(48, BigInt(offset), true);
    const loc = new DataView(new ArrayBuffer(20));
    loc.setUint32(0, 0x07064b50, true);
    loc.setBigUint64(8, BigInt(offset + cdSize), true);
    loc.setUint32(16, 1, true);
    tailParts.push(new Uint8Array(z.buffer), new Uint8Array(loc.buffer));
  }
  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0, 0x06054b50, true);
  eocd.setUint16(8, zip64 ? 0xffff : files.length, true);
  eocd.setUint16(10, zip64 ? 0xffff : files.length, true);
  eocd.setUint32(12, zip64 ? 0xffffffff : cdSize, true);
  eocd.setUint32(16, zip64 ? 0xffffffff : offset, true);
  const all = [...chunks, ...central, ...tailParts, new Uint8Array(eocd.buffer)];
  const out = new Uint8Array(all.reduce((a, c) => a + c.length, 0));
  let p = 0;
  for (const c of all) { out.set(c, p); p += c.length; }
  return out;
}

/** In-memory entries in the readZip shape. */
function entries(map) {
  return Object.entries(map).map(([path, content]) => ({
    path,
    size: content.length,
    text: async () => content,
    bytes: async () => enc.encode(content),
  }));
}

/** "YYYY-MM-DD HH:MM:SS.mmm" in UTC, the Samsung timestamp format. */
const ts = ms => new Date(ms).toISOString().replace('T', ' ').replace('Z', '');

/** Samsung CSV: BOM, metadata line, header line, rows with a trailing comma. */
function samsungCsv(type, headers, rows) {
  return BOM + `${type},6311013,${headers.length}\r\n` + headers.join(',') + '\r\n' +
    rows.map(r => r.join(',') + ',').join('\r\n') + '\r\n';
}

/** Local date + HH:MM of an instant in the machine timezone (Zepp uses the machine zone). */
function machineLocal(ms) {
  const d = new Date(ms);
  const p = n => String(n).padStart(2, '0');
  return { date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, hhmm: `${p(d.getHours())}:${p(d.getMinutes())}` };
}

function assertClean(records) {
  for (const r of records) {
    assert.equal(typeof r.id, 'string');
    assert.match(r.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(r.deleted, false);
    assert.equal(typeof r.updatedAt, 'number');
    for (const [k, v] of Object.entries(r.data)) {
      assert.ok(v !== undefined && v !== null, `${r.id}.${k} is ${v}`);
      if (typeof v === 'number') assert.ok(Number.isFinite(v), `${r.id}.${k} is not finite`);
    }
  }
}

const byId = records => Object.fromEntries(records.map(r => [r.id, r]));

// ---------- CSV ----------

test('parseCsv: BOM, quotes, escaped quotes, CRLF, embedded newline', () => {
  const rows = parseCsv(BOM + 'a,b,c\r\n1,"x, ""y""",3\r\n"multi\nline",,\r\n');
  assert.deepEqual(rows, [['a', 'b', 'c'], ['1', 'x, "y"', '3'], ['multi\nline', '', '']]);
});

test('parseCsv: delimiter auto-detection', () => {
  assert.equal(detectDelimiter('Datum;Kalorien;Fett'), ';');
  assert.equal(detectDelimiter('date\tkcal\tfat'), '\t');
  assert.equal(detectDelimiter('"a;b",c,d'), ',');
  assert.deepEqual(parseCsv('a;b\n1,5;2\n'), [['a', 'b'], ['1,5', '2']]);
  assert.deepEqual(parseCsv('a\tb\n1\t2'), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(parseCsv('x,y', { delimiter: ';' }), [['x,y']]);
});

// ---------- ZIP ----------

test('readZip: stored, deflated, data descriptor, UTF-8 names, lazy entries', async () => {
  const big = 'line of repeated text\n'.repeat(500);
  const zip = await makeZip([
    { name: 'stored.txt', data: 'hello stored', method: 0 },
    { name: 'dir/deflated.csv', data: big, method: 8 },
    { name: 'dir/streamed.json', data: '{"a":1}', method: 8, descriptor: true },
    { name: 'dir/stored-dd.txt', data: 'stored with descriptor', method: 0, descriptor: true },
    { name: 'umlaut/Größe.txt', data: BOM + 'ä', method: 8 },
  ]);

  for (const input of [zip, zip.buffer, new Blob([zip])]) {
    const list = await readZip(input);
    const m = Object.fromEntries(list.map(e => [e.path, e]));
    assert.deepEqual(Object.keys(m), ['stored.txt', 'dir/deflated.csv', 'dir/streamed.json', 'dir/stored-dd.txt', 'umlaut/Größe.txt']);
    assert.equal(await m['stored.txt'].text(), 'hello stored');
    assert.equal(await m['dir/deflated.csv'].text(), big);
    assert.equal(m['dir/deflated.csv'].size, big.length);
    assert.ok(m['dir/deflated.csv'].compressedSize < big.length);
    assert.deepEqual(JSON.parse(await m['dir/streamed.json'].text()), { a: 1 });
    assert.equal(await m['dir/stored-dd.txt'].text(), 'stored with descriptor');
    assert.equal(await m['umlaut/Größe.txt'].text(), 'ä'); // BOM dropped by the decoder
    assert.ok((await m['stored.txt'].bytes()) instanceof Uint8Array);
  }
});

test('readZip: ZIP64 end record and extra fields', async () => {
  const zip = await makeZip([
    { name: 'a.txt', data: 'first', method: 0 },
    { name: 'b/c.csv', data: 'x,y\n1,2\n'.repeat(50), method: 8 },
  ], { zip64: true });
  const list = await readZip(new Blob([zip]));
  assert.deepEqual(list.map(e => [e.path, e.size]), [['a.txt', 5], ['b/c.csv', 400]]);
  assert.equal(await list[0].text(), 'first');
  assert.equal(await list[1].text(), 'x,y\n1,2\n'.repeat(50));
});

test('readZip: rejects non-zip input', async () => {
  await assert.rejects(readZip(enc.encode('definitely not a zip file at all, no sir')), /Not a ZIP/);
  await assert.rejects(readZip(new Uint8Array(5)), /too small/);
});

// ---------- Samsung ----------

const DIR = 'samsunghealth_user_20261201120000/';
const T = (y, mo, d, h, mi, s = 0) => Date.UTC(y, mo - 1, d, h, mi, s);

function samsungFixture() {
  const files = {};

  // Exercise: prefixed headers. Row 1 starts 23:30 UTC = 00:30 next day local (UTC+0100).
  const exH = ['com.samsung.health.exercise.exercise_type', 'com.samsung.health.exercise.start_time',
    'com.samsung.health.exercise.end_time', 'com.samsung.health.exercise.time_offset',
    'com.samsung.health.exercise.duration', 'com.samsung.health.exercise.calorie',
    'com.samsung.health.exercise.distance', 'com.samsung.health.exercise.mean_heart_rate',
    'com.samsung.health.exercise.max_heart_rate', 'title', 'total_calorie', 'com.samsung.health.exercise.datauuid'];
  files[`${DIR}com.samsung.shealth.exercise.20261201120000.csv`] = samsungCsv('com.samsung.shealth.exercise', exH, [
    [1002, ts(T(2026, 3, 10, 23, 30)), ts(T(2026, 3, 11, 0, 0)), 'UTC+0100', 1800000, 300.5, 5000.0, 150.2, 175, '', 320, 'ex1'],
    [10015, ts(T(2026, 3, 12, 17, 0)), ts(T(2026, 3, 12, 18, 0)), 'UTC+0100', 3600000, '', 0, 0, 0, '', 410, 'ex2'],
    [0, ts(T(2026, 3, 13, 9, 0)), ts(T(2026, 3, 13, 10, 30)), 'UTC-0500', '', 500, '', '', '', 'Climbing', '', 'ex3'],
    [9002, 'NaN', 'NaN', 'UTC+0100', 1000, 10, '', '', '', '', '', 'bad'],
  ]);
  // Sibling files that share the exercise prefix and must be ignored.
  for (const sib of ['exercise.extension', 'exercise.weather', 'exercise.hr_zone', 'exercise.recovery_heart_rate', 'exercise.periodization_training_program']) {
    files[`${DIR}com.samsung.shealth.${sib}.20261201120000.csv`] = samsungCsv(`com.samsung.shealth.${sib}`,
      ['start_time', 'time_offset', 'exercise_type', 'duration'],
      [[ts(T(2026, 1, 1, 8, 0)), 'UTC+0100', 1002, 60000]]);
  }

  files[`${DIR}com.samsung.health.weight.20261201120000.csv`] = samsungCsv('com.samsung.health.weight',
    ['start_time', 'time_offset', 'weight', 'height', 'body_fat', 'body_fat_mass', 'fat_free_mass',
      'skeletal_muscle_mass', 'muscle_mass', 'basal_metabolic_rate', 'total_body_water', 'vfa_level', 'datauuid'], [
      [ts(T(2026, 3, 11, 6, 10)), 'UTC+0100', 96.4, 180, 28.5, 32, 80.4, 40.2, 75.0, 2100, 58.1, 14, 'w1'],
      [ts(T(2026, 3, 12, 6, 0)), 'UTC+0100', 111.6, '', '', '', '', '', 74.0, '', 52.0, '', 'w2'],
      [ts(T(2026, 3, 13, 6, 0)), 'UTC+0100', 'NaN', '', '', '', '', '', '', '', '', '', 'w3'],
    ]);

  // Sleep: main night (S1) + nap (S2) both waking on 2026-03-11 local.
  files[`${DIR}com.samsung.shealth.sleep.20261201120000.csv`] = samsungCsv('com.samsung.shealth.sleep',
    ['com.samsung.health.sleep.start_time', 'com.samsung.health.sleep.end_time', 'com.samsung.health.sleep.time_offset',
      'com.samsung.health.sleep.datauuid', 'sleep_score', 'efficiency', 'sleep_duration'], [
      [ts(T(2026, 3, 10, 22, 30)), ts(T(2026, 3, 11, 5, 30)), 'UTC+0100', 'S1', 82, 91.5, 400],
      [ts(T(2026, 3, 11, 13, 0)), ts(T(2026, 3, 11, 13, 30)), 'UTC+0100', 'S2', '', '', 25],
    ]);
  // Stages split over the new and the old file name to cover both.
  const st = (s, mins, stage) => [ts(s), ts(s + mins * 60000), stage, 'S1'];
  const s0 = T(2026, 3, 10, 22, 30);
  files[`${DIR}com.samsung.health.sleep_stage.20261201120000.csv`] = samsungCsv('com.samsung.health.sleep_stage',
    ['start_time', 'end_time', 'stage', 'sleep_id'], [st(s0, 80, 40003), st(s0 + 80 * 60000, 120, 40004)]);
  files[`${DIR}com.samsung.shealth.sleep_stage.20261201120000.csv`] = samsungCsv('com.samsung.shealth.sleep_stage',
    ['start_time', 'end_time', 'stage', 'sleep_id'], [st(s0 + 200 * 60000, 200, 40002), st(s0 + 400 * 60000, 20, 40001)]);

  // Pedometer: two devices on 03-11 (epoch day_time), one string day_time on 03-12.
  files[`${DIR}com.samsung.shealth.tracker.pedometer_day_summary.20261201120000.csv`] = samsungCsv(
    'com.samsung.shealth.tracker.pedometer_day_summary',
    ['day_time', 'step_count', 'distance', 'calorie', 'active_time', 'deviceuuid'], [
      [T(2026, 3, 11, 0, 0), 8000, 6000, 300, 3600000, 'phone'],
      [T(2026, 3, 11, 0, 0), 12000, 9000, 450.4, 5400000, 'watch'],
      ['2026-03-12 00:00:00.000', 5000, 3500, 200, 1800000, 'watch'],
    ]);

  // Heart rate: 25 readings 23:30..23:54 UTC on 03-10 = 00:30.. local on 03-11; 10 readings on 03-12.
  const hr = [];
  for (let i = 0; i < 25; i++) hr.push([ts(T(2026, 3, 10, 23, 30 + i)), 'UTC+0100', 50 + i]);
  for (let i = 0; i < 10; i++) hr.push([ts(T(2026, 3, 12, 10, i)), 'UTC+0100', 60]);
  files[`${DIR}com.samsung.shealth.tracker.heart_rate.20261201120000.csv`] = samsungCsv(
    'com.samsung.shealth.tracker.heart_rate',
    ['com.samsung.health.heart_rate.start_time', 'com.samsung.health.heart_rate.time_offset', 'com.samsung.health.heart_rate.heart_rate'], hr);

  // HRV: CSV references JSON sidecars; one is missing.
  files[`${DIR}com.samsung.health.hrv.20261201120000.csv`] = samsungCsv('com.samsung.health.hrv',
    ['start_time', 'end_time', 'time_offset', 'binning_data'], [
      [ts(T(2026, 3, 10, 23, 0)), ts(T(2026, 3, 11, 11, 0)), 'UTC+0100', 'abc-1.binning_data.json'],
      [ts(T(2026, 3, 12, 23, 0)), ts(T(2026, 3, 13, 6, 0)), 'UTC+0100', 'zzz-9.binning_data.json'],
    ]);
  files[`${DIR}jsons/com.samsung.health.hrv/a/abc-1.binning_data.json`] = JSON.stringify([
    { start_time: String(T(2026, 3, 11, 0, 0)), end_time: String(T(2026, 3, 11, 0, 5)), sdnn: '55.1', rmssd: '40' }, // 01:00 local
    { start_time: String(T(2026, 3, 11, 2, 0)), end_time: String(T(2026, 3, 11, 2, 5)), sdnn: '60', rmssd: '50' },   // 03:00 local
    { start_time: String(T(2026, 3, 11, 11, 0)), end_time: String(T(2026, 3, 11, 11, 5)), sdnn: '70', rmssd: '90' }, // 12:00 local, ignored
  ]);

  // Nutrition: one row at 23:30 UTC on 03-10 belongs to 03-11 local.
  files[`${DIR}com.samsung.health.nutrition.20261201120000.csv`] = samsungCsv('com.samsung.health.nutrition',
    ['start_time', 'time_offset', 'meal_type', 'title', 'calorie', 'protein', 'carbohydrate', 'total_fat',
      'dietary_fiber', 'sugar', 'sodium'], [
      [ts(T(2026, 3, 10, 23, 30)), 'UTC+0100', 100004, '', 200, 10, 20, 8, 2, 12, 150],
      [ts(T(2026, 3, 11, 6, 30)), 'UTC+0100', 100001, '', 500, 30, 50, 20, 5, 10, 400],
      [ts(T(2026, 3, 11, 11, 30)), 'UTC+0100', 100002, 'Chicken bowl', 700, 55.5, 60, 25, 8, 6, 900],
    ]);
  return files;
}

test('Samsung: exercise mapping, offsets, prefixed headers, sibling files ignored', async () => {
  const { records, summary } = await importSamsung(entries(samsungFixture()));
  assertClean(records);
  const r = byId(records);
  const workouts = records.filter(x => x.type === 'workout');
  assert.equal(workouts.length, 3, 'only the main exercise file, NaN row skipped');

  const run = r['workout:samsung:2026-03-11T00:30'];
  assert.ok(run, '23:30 UTC + 1h lands on the next local date');
  assert.equal(run.date, '2026-03-11');
  assert.deepEqual(run.data, {
    start: '2026-03-11T00:30:00', durationMin: 30, kind: 'cardio', activity: 'Running',
    kcal: 301, avgHr: 150, maxHr: 175, distanceKm: 5,
  });

  const lift = r['workout:samsung:2026-03-12T18:00'];
  assert.equal(lift.data.kind, 'strength');
  assert.equal(lift.data.activity, 'Strength');
  assert.equal(lift.data.kcal, 410, 'falls back to total_calorie');
  assert.equal(lift.data.distanceKm, undefined);
  assert.equal(lift.data.avgHr, undefined);

  const climb = r['workout:samsung:2026-03-13T04:00'];
  assert.equal(climb.data.kind, 'other');
  assert.equal(climb.data.activity, 'Climbing');
  assert.equal(climb.data.durationMin, 90, 'duration from end - start when missing');

  assert.equal(summary.source, 'samsung');
  assert.equal(summary.counts.workout, 3);
});

test('Samsung: exerciseKind table', () => {
  assert.deepEqual(exerciseKind(1001), { kind: 'cardio', activity: 'Walking' });
  assert.deepEqual(exerciseKind(15002), { kind: 'strength', activity: 'Weight machine' });
  assert.deepEqual(exerciseKind(10007), { kind: 'strength', activity: 'Circuit training' });
  assert.deepEqual(exerciseKind(10027), { kind: 'strength', activity: 'Strength' });
  assert.deepEqual(exerciseKind(10001), { kind: 'mobility', activity: 'Stretching' });
  assert.deepEqual(exerciseKind(12345), { kind: 'other', activity: 'Other' });
});

test('Samsung: weight to body records', async () => {
  const { records } = await importSamsung(entries(samsungFixture()));
  const r = byId(records);
  const b1 = r['body:samsung:2026-03-11T07:10'];
  assert.deepEqual(b1.data, {
    weightKg: 96.4, bodyFatPct: 28.5, muscleKg: 40.2, waterPct: 60.3, bmrKcal: 2100,
    visceral: 14, bmi: 29.8, time: '07:10',
  });
  const b2 = r['body:samsung:2026-03-12T07:00'];
  assert.equal(b2.data.muscleKg, 74, 'muscle_mass when skeletal is missing');
  assert.equal(b2.data.waterPct, 46.6, '52 kg of 111.6 kg');
  assert.equal(records.filter(x => x.type === 'body').length, 2, 'NaN weight skipped');
});

test('Samsung: sleep stages join + nap merge on wake date', async () => {
  const { records } = await importSamsung(entries(samsungFixture()));
  const s = byId(records)['sleep:samsung:2026-03-11'];
  assert.ok(s);
  assert.deepEqual(s.data, {
    start: '2026-03-10T23:30:00', end: '2026-03-11T14:30:00',
    totalMin: 450, asleepMin: 425, deepMin: 80, remMin: 120, lightMin: 200, awakeMin: 20,
    score: 82, efficiency: 91.5,
  });
  assert.equal(records.filter(x => x.type === 'sleep').length, 1);
});

test('Samsung: daily = max-device steps + resting HR + night HRV', async () => {
  const { records, summary } = await importSamsung(entries(samsungFixture()));
  const r = byId(records);
  assert.deepEqual(r['daily:samsung:2026-03-11'].data, {
    steps: 12000, distanceKm: 9, activeKcal: 450, activeMin: 90, restingHr: 51, hrvMs: 45,
  });
  const d12 = r['daily:samsung:2026-03-12'].data;
  assert.equal(d12.steps, 5000, 'string day_time');
  assert.equal(d12.restingHr, undefined, 'fewer than 20 readings');
  assert.ok(summary.warnings.some(w => /HRV detail file/.test(w)), 'missing sidecar warned');
  assert.equal(records.filter(x => x.type === 'daily').length, 2);
});

test('Samsung: nutrition aggregated per local date with meals', async () => {
  const { records } = await importSamsung(entries(samsungFixture()));
  const n = byId(records)['nutrition:samsung:2026-03-11'];
  assert.equal(n.source, 'samsung');
  assert.equal(n.data.kcal, 1400);
  assert.equal(n.data.proteinG, 95.5);
  assert.equal(n.data.carbsG, 130);
  assert.equal(n.data.fatG, 53);
  assert.equal(n.data.fiberG, 15);
  assert.equal(n.data.sugarG, 28);
  assert.equal(n.data.sodiumMg, 1450);
  assert.deepEqual(n.data.meals.map(m => m.name), ['Snack', 'Breakfast', 'Chicken bowl']);
  assert.deepEqual(n.data.meals[2], { name: 'Chicken bowl', kcal: 700, proteinG: 55.5, carbsG: 60, fatG: 25 });
});

test('Samsung: no offset falls back to machine timezone; duplicate ids last wins', async () => {
  const start = T(2026, 5, 1, 7, 15);
  const csv = samsungCsv('com.samsung.health.weight', ['start_time', 'time_offset', 'weight'], [
    [ts(start), '', 100],
    [ts(start), '', 101],
  ]);
  const { records } = await importSamsung(entries({ 'com.samsung.health.weight.1.csv': csv }));
  const loc = machineLocal(start);
  assert.equal(records.length, 1);
  assert.equal(records[0].id, `body:samsung:${loc.date}T${loc.hhmm}`);
  assert.equal(records[0].data.weightKg, 101);
});

// ---------- Zepp ----------

function zeppBody(rowsMs) {
  return BOM + 'time,weight,height,bmi,fatRate,bodyWaterRate,boneMass,metabolism,muscleRate,visceralFat\n' +
    rowsMs.map(([ms, w, extra]) => {
      const t = new Date(ms).toISOString().replace('T', ' ').replace(/\.\d+Z$/, '+0000');
      return `${t},${w},180.0,${extra ?? '29.5,30.1,50.2,3.4,2150.0,72.3,13.0'}`;
    }).join('\n') + '\n';
}

test('Zepp: BODY csv, machine local time, null/0 missing, family outliers dropped', async () => {
  const t1 = T(2025, 1, 5, 12, 58, 51);
  const t2 = T(2025, 1, 6, 6, 30);
  const t3 = T(2025, 1, 7, 6, 31);
  const t4 = T(2025, 1, 8, 6, 40);
  const kid = T(2025, 1, 8, 19, 0);
  const files = {
    'ACTIVITY/ACTIVITY_1736000000000.csv': 'date,steps\n2025-01-05,1000\n',
    'BODY/BODY_1736000000000.csv': zeppBody([
      [t1, 112.3],
      [t2, 111.9, 'null,0.0,null,0.0,null,0.0,null'],
      [t3, 111.5],
      [t4, 111.2],
      [kid, 62.0],
    ]),
  };
  const { records, summary } = await importZepp(entries(files));
  assertClean(records);
  assert.equal(records.length, 4);
  assert.equal(summary.source, 'zepp');
  assert.ok(summary.warnings.some(w => /dropped 1 reading/.test(w)));

  const l1 = machineLocal(t1);
  const r1 = byId(records)[`body:zepp:${l1.date}T${l1.hhmm}`];
  assert.deepEqual(r1.data, {
    weightKg: 112.3, bmi: 29.5, bodyFatPct: 30.1, waterPct: 50.2, boneKg: 3.4, bmrKcal: 2150,
    muscleKg: 72.3, visceral: 13, time: l1.hhmm,
  });
  const l2 = machineLocal(t2);
  assert.deepEqual(byId(records)[`body:zepp:${l2.date}T${l2.hhmm}`].data, { weightKg: 111.9, time: l2.hhmm });
});

test('Zepp: older "timestamp" header with impedance column', async () => {
  const ms = T(2024, 6, 1, 5, 0);
  const csv = 'timestamp,weight,height,bmi,fatRate,bodyWaterRate,boneMass,metabolism,muscleRate,visceralFat,impedance\n' +
    `${Math.round(ms / 1000)},90.5,180,27.9,22.0,55.0,3.1,1900,65.0,9.0,480\n`;
  const { records } = await importZepp(entries({ 'BODY/BODY_1717218000000.csv': csv }));
  assert.equal(records.length, 1);
  assert.equal(records[0].data.weightKg, 90.5);
  assert.equal(records[0].data.time, machineLocal(ms).hhmm);
});

// ---------- Nutrition CSV ----------

test('Nutrition: German ; file with decimal commas, aggregated per day, saturated fat ignored', () => {
  const csv = BOM + [
    'Datum;Mahlzeit;Lebensmittel;Kalorien (kcal);Eiweiß (g);Kohlenhydrate (g);Fett (g);Gesättigte Fettsäuren (g);Ballaststoffe (g);Zucker (g)',
    '11.03.2026 08:15;Frühstück;Haferflocken;350,5;12,4;58,1;6,2;1,1;9,8;1,2',
    '11.03.2026;Mittagessen;"Hähnchen; Reis";1.200,0;45;20,5;30;8;2;3',
    '12.03.2026;Frühstück;Skyr;150;25;8;0,5;0,2;0;8',
    ';;Summe;;;;;;;',
  ].join('\r\n');
  const { records, summary } = importNutritionCsv(csv, 'foodvisor_de.csv');
  assertClean(records);
  assert.equal(records.length, 2);
  const d = byId(records)['nutrition:foodvisor:2026-03-11'];
  assert.equal(d.source, 'foodvisor');
  assert.equal(d.data.kcal, 1551);
  assert.equal(d.data.proteinG, 57.4);
  assert.equal(d.data.carbsG, 78.6);
  assert.equal(d.data.fatG, 36.2);
  assert.equal(d.data.fiberG, 11.8);
  assert.equal(d.data.sugarG, 4.2);
  assert.deepEqual(d.data.meals.map(m => m.name), ['Frühstück', 'Mittagessen']);
  assert.equal(summary.columns.fatG, 'Fett (g)');
  assert.equal(summary.from, '2026-03-11');
  assert.equal(summary.to, '2026-03-12');
});

test('Nutrition: kJ energy column converts to kcal', () => {
  const csv = 'date,food,Energy (kJ),protein,carbs,fat\n2026-03-11,a,4184,10,10,10\n2026-03-11 19:00,b,2092,5,5,5\n';
  const { records } = importNutritionCsv(csv, 'kj.csv', 'csv');
  assert.equal(records.length, 1);
  assert.equal(records[0].id, 'nutrition:csv:2026-03-11');
  assert.equal(records[0].data.kcal, 1500);
  assert.equal(records[0].data.proteinG, 15);
});

test('Nutrition: prefers kcal over kJ when both exist; French accents', () => {
  const csv = 'Jour,Énergie (kJ),Calories,Protéines,Glucides,Lipides,Fibres\n2026-03-11,4184,1000,50,100,30,10\n';
  const { records } = importNutritionCsv(csv, 'fr.csv');
  assert.deepEqual(records[0].data, { kcal: 1000, proteinG: 50, carbsG: 100, fatG: 30, fiberG: 10 });
});

test('Nutrition: slash dates DD/MM vs MM/DD disambiguation', () => {
  const dmy = importNutritionCsv('date,kcal\n13/03/2026,100\n02/03/2026,200\n', 'a.csv');
  assert.deepEqual(dmy.records.map(r => r.date), ['2026-03-02', '2026-03-13']);
  const mdy = importNutritionCsv('date,kcal\n03/13/2026,100\n03/02/2026,200\n', 'b.csv');
  assert.deepEqual(mdy.records.map(r => r.date), ['2026-03-02', '2026-03-13']);
  // Ambiguous: a run of consecutive days reads as DD/MM (Dec 1-3), not Jan/Feb/Mar 12.
  const amb = importNutritionCsv('date,kcal\n01/12/2026,1\n02/12/2026,1\n03/12/2026,1\n', 'c.csv');
  assert.deepEqual(amb.records.map(r => r.date), ['2026-12-01', '2026-12-02', '2026-12-03']);
  assert.ok(amb.summary.warnings.some(w => /Ambiguous/.test(w)));
});

test('Nutrition: missing date/kcal column throws with the headers seen', () => {
  assert.throws(() => importNutritionCsv('food,protein\napple,1\n', 'x.csv'), err =>
    /date and calories/.test(err.message) && /Headers seen: food, protein/.test(err.message));
});

// ---------- Router ----------

class FakeFolderFile {
  constructor(rel, content) {
    this.webkitRelativePath = rel;
    this.name = rel.split('/').pop();
    this.blob = new Blob([content]);
    this.size = this.blob.size;
  }
  text() { return this.blob.text(); }
  arrayBuffer() { return this.blob.arrayBuffer(); }
  slice(...a) { return this.blob.slice(...a); }
}

test('importFiles: routes zip, loose CSVs, folder upload; errors stay per file', async () => {
  const fx = samsungFixture();
  const zipFiles = Object.entries(fx).map(([name, data], i) => ({ name, data, method: i % 2 ? 0 : 8 }));
  const samsungZip = new File([await makeZip(zipFiles)], 'samsung_export.zip');
  const zeppZip = new File([await makeZip([
    { name: 'BODY/BODY_1.csv', data: zeppBody([[T(2025, 1, 5, 6, 0), 100]]), method: 8 },
  ])], 'zepp.zip');
  const hcZip = new File([await makeZip([{ name: 'health_connect_export.db', data: 'SQLite', method: 0 }])], 'hc.zip');
  const weightCsv = new File([fx[`${DIR}com.samsung.health.weight.20261201120000.csv`]], 'com.samsung.health.weight.20261201120000.csv');
  const zeppCsv = new File([zeppBody([[T(2025, 1, 5, 6, 0), 100]])], 'my_scale.csv');
  const foodCsv = new File(['Date;Calories;Protein\n11.03.2026;1800;150\n'], 'food.csv');
  const badCsv = new File(['foo,bar\n1,2\n'], 'mystery.csv');
  const pdf = new File(['%PDF'], 'scan.pdf');
  const folder = Object.entries(fx).map(([p, c]) => new FakeFolderFile(p, c));

  const res = await importFiles([samsungZip, zeppZip, hcZip, weightCsv, zeppCsv, foodCsv, badCsv, pdf, ...folder]);
  const m = Object.fromEntries(res.map(r => [r.name, r]));

  assert.equal(m['samsung_export.zip'].summary.source, 'samsung');
  assert.equal(m['samsung_export.zip'].summary.counts.workout, 3);
  assert.equal(m['samsung_export.zip'].error, undefined);
  assert.equal(m['zepp.zip'].summary.source, 'zepp');
  assert.equal(m['zepp.zip'].records.length, 1);
  assert.equal(m['hc.zip'].error, HEALTH_CONNECT_MSG);
  assert.deepEqual(m['hc.zip'].summary.warnings, [HEALTH_CONNECT_MSG]);
  assert.equal(m['com.samsung.health.weight.20261201120000.csv'].summary.counts.body, 2);
  assert.equal(m['my_scale.csv'].summary.source, 'zepp');
  assert.equal(m['food.csv'].records[0].id, 'nutrition:foodvisor:2026-03-11');
  assert.equal(m['food.csv'].records[0].data.proteinG, 150);
  assert.match(m['mystery.csv'].error, /Headers seen: foo, bar/);
  assert.match(m['scan.pdf'].error, /unsupported file type/);

  const folderRes = m['samsunghealth_user_20261201120000'];
  assert.ok(folderRes, 'folder upload grouped by top folder');
  assert.deepEqual(folderRes.summary.counts, m['samsung_export.zip'].summary.counts);
  assert.equal(res.length, 9);
});
