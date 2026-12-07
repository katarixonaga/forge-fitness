// The 24-month training program: exercise library, weekly plan generator and
// per-exercise progression (what to lift next time). Pure logic, no DOM.

import { addDays, daysBetween, mondayOf, e1rm, isoDate } from './util.js';
import { SEASON_WEEKS, TOTAL_WEEKS } from './defaults.js';

// ---------------------------------------------------------------- library
// equip: kb = kettlebell, bw = bodyweight, gym = machines/barbell/dumbbells
// kind: reps | time (seconds)   uni: per side   inc: kg jump when progressing
const X = (id, name, equip, group, o = {}) => ({ id, name, equip, group, kind: 'reps', uni: false, inc: 0, main: false, cues: [], ...o });

export const EXERCISES = Object.fromEntries([
  // ---- home: kettlebell + bodyweight
  X('goblet_squat', 'Goblet squat', 'kb', 'legs', { cues: ['Bell tight to the chest', 'Sit between the heels, knees track the toes', 'Drive up through the whole foot'] }),
  X('tempo_goblet_squat', 'Tempo goblet squat 4-2-1', 'kb', 'legs', { cues: ['4 s down', '2 s pause in the hole, stay tight', 'Explode up'] }),
  X('goblet_squat_15', '1.5-rep goblet squat', 'kb', 'legs', { cues: ['Full squat, half up, full down again, then stand = 1 rep'] }),
  X('bw_reverse_lunge', 'Reverse lunge', 'bw', 'legs', { uni: true, cues: ['Long step back', 'Back knee kisses the mat', 'Front heel drives you up'] }),
  X('goblet_reverse_lunge', 'Goblet reverse lunge', 'kb', 'legs', { uni: true, cues: ['Bell at the chest', 'Torso tall', 'Control the step back'] }),
  X('bw_bss', 'Bulgarian split squat', 'bw', 'legs', { uni: true, cues: ['Rear foot on the couch', 'Slight forward lean for glutes', 'Slow 3 s down'] }),
  X('goblet_bss', 'Goblet Bulgarian split squat', 'kb', 'legs', { uni: true, cues: ['Rear foot elevated', 'Bell at the chest', 'Front shin roughly vertical'] }),
  X('kb_rdl', 'Kettlebell Romanian deadlift', 'kb', 'hinge', { cues: ['Soft knees, hips back', 'Bell close to the legs', 'Stop when the hamstrings stretch'] }),
  X('kb_sl_rdl', 'Single-leg RDL', 'kb', 'hinge', { uni: true, cues: ['Bell in the opposite hand', 'Hips square to the floor', 'Reach long through the back heel'] }),
  X('kb_sl_rdl_tempo', 'Tempo single-leg RDL 3-1-1', 'kb', 'hinge', { uni: true, cues: ['3 s lowering', '1 s pause at the bottom', 'Squeeze the glute to stand'] }),
  X('kb_swing', 'Two-hand swing', 'kb', 'hinge', { cues: ['Hike the bell back like a football snap', 'Snap the hips, arms are ropes', 'Plank at the top'] }),
  X('kb_swing_1h', 'One-hand swing', 'kb', 'hinge', { cues: ['Switch hands every set', 'Square shoulders', 'Same hip snap'] }),
  X('incline_pushup', 'Incline push-up', 'bw', 'push', { cues: ['Hands on the couch or table', 'Body in one line', 'Chest to the edge'] }),
  X('pushup', 'Push-up', 'bw', 'push', { cues: ['Hands under the shoulders', 'Elbows ~45 degrees', 'Chest to the floor'] }),
  X('tempo_pushup', 'Tempo push-up 3-1-1', 'bw', 'push', { cues: ['3 s down', '1 s pause above the floor', 'Push hard'] }),
  X('deficit_pushup', 'Deficit push-up', 'bw', 'push', { cues: ['Hands on books or the bell handles', 'Chest below hand level', 'Full lockout'] }),
  X('archer_pushup', 'Archer push-up', 'bw', 'push', { uni: true, cues: ['Wide hands', 'Shift over one arm, other arm straight', 'Alternate sides'] }),
  X('hk_kb_press', 'Half-kneeling KB press', 'kb', 'press', { uni: true, cues: ['Squeeze the down-knee glute', 'Bell in the rack, press up and slightly back', 'Ribs down'] }),
  X('kb_press', 'Standing KB press', 'kb', 'press', { uni: true, cues: ['Squeeze glutes and fist', 'Press in a straight line', 'Lower under control'] }),
  X('pike_pushup', 'Pike push-up', 'bw', 'press', { cues: ['Hips high, inverted V', 'Head travels forward of the hands', 'Elbows track back'] }),
  X('elev_pike_pushup', 'Elevated pike push-up', 'bw', 'press', { cues: ['Feet on the couch', 'Hips stacked over shoulders', 'Head to the mat'] }),
  X('kb_row', 'One-arm KB row', 'kb', 'pull', { uni: true, cues: ['Hand and knee on the couch', 'Pull the elbow to the hip', 'Pause at the top'] }),
  X('kb_row_tempo', 'Tempo one-arm row 1-2-3', 'kb', 'pull', { uni: true, cues: ['Pull fast', 'Hold 2 s at the top', '3 s lowering'] }),
  X('kb_row_15', '1.5-rep one-arm row', 'kb', 'pull', { uni: true, cues: ['Full row, half down, row again, then full down = 1 rep'] }),
  X('kb_pullover', 'Floor KB pullover', 'kb', 'pull', { cues: ['Lie on the mat, bell over the chest', 'Lower behind the head with soft elbows', 'Pull with the lats'] }),
  X('kb_floor_press', 'One-arm KB floor press', 'kb', 'push', { uni: true, cues: ['Upper arm touches the floor', 'Pause, then press', 'Free hand braces'] }),
  X('glute_bridge', 'Glute bridge (bell on hips)', 'kb', 'hinge', { cues: ['Heels close', 'Ribs down', 'Squeeze 1 s at the top'] }),
  X('sl_glute_bridge', 'Single-leg glute bridge', 'bw', 'hinge', { uni: true, cues: ['Drive through the heel', 'Hips level', '1 s squeeze'] }),
  X('sl_hip_thrust', 'Single-leg hip thrust', 'bw', 'hinge', { uni: true, cues: ['Shoulders on the couch', 'Chin tucked', 'Full hip extension'] }),
  X('kb_curl', 'KB curl', 'kb', 'arms', { cues: ['Elbows pinned', 'No swing', '2 s lowering'] }),
  X('kb_oh_ext', 'KB overhead triceps extension', 'kb', 'arms', { cues: ['Both hands on the horns', 'Elbows to the ceiling', 'Deep stretch'] }),
  X('dead_bug', 'Dead bug', 'bw', 'core', { uni: true, cues: ['Low back glued to the mat', 'Exhale as the limbs go long', 'Slow'] }),
  X('hollow_hold', 'Hollow body hold', 'bw', 'core', { kind: 'time', cues: ['Low back down', 'Arms by the ears', 'Breathe shallow'] }),
  X('plank', 'Plank', 'bw', 'core', { kind: 'time', cues: ['Squeeze glutes', 'Elbows under shoulders', 'Long neck'] }),
  X('rkc_plank', 'RKC plank', 'bw', 'core', { kind: 'time', cues: ['Pull elbows to toes', 'Max tension, short holds', 'Glutes locked'] }),
  X('side_plank', 'Side plank', 'bw', 'core', { kind: 'time', uni: true, cues: ['Stacked feet', 'Hips high', 'Straight line'] }),
  X('swing_emom', 'Swing EMOM (10 swings per minute)', 'kb', 'conditioning', { cues: ['Every minute on the minute: 10 crisp swings', 'Rest the remainder', 'Rounds = minutes completed'] }),
  // ---- gym
  X('back_squat', 'Back squat', 'gym', 'legs', { main: true, inc: 5, cues: ['Brace before you descend', 'Hip crease below the knee', 'Bar over mid-foot'] }),
  X('hack_squat', 'Hack squat', 'gym', 'legs', { main: true, inc: 5, cues: ['Feet mid-platform', 'Full depth', 'No lockout bounce'] }),
  X('leg_press', 'Leg press', 'gym', 'legs', { inc: 10, cues: ['Low back stays down', 'Deep, controlled', 'Do not lock the knees'] }),
  X('bss_db', 'DB Bulgarian split squat', 'gym', 'legs', { uni: true, inc: 2, cues: ['Rear foot on the bench', 'Controlled descent', 'Drive through the front heel'] }),
  X('walking_lunge', 'DB walking lunge', 'gym', 'legs', { uni: true, inc: 2, cues: ['Long steps', 'Torso tall', 'Knee kisses the floor'] }),
  X('leg_ext', 'Leg extension', 'gym', 'legs', { inc: 5, cues: ['Pause at the top', '3 s down'] }),
  X('leg_curl', 'Seated leg curl', 'gym', 'hinge', { inc: 5, cues: ['Hips pinned', 'Squeeze 1 s', 'Slow return'] }),
  X('rdl', 'Romanian deadlift', 'gym', 'hinge', { main: true, inc: 5, cues: ['Bar slides down the thighs', 'Hips back, neutral spine', 'Stop at the hamstring stretch'] }),
  X('trap_dl', 'Trap-bar deadlift', 'gym', 'hinge', { main: true, inc: 5, cues: ['Push the floor away', 'Chest up', 'Lock out with glutes'] }),
  X('hip_thrust', 'Barbell hip thrust', 'gym', 'hinge', { main: true, inc: 5, cues: ['Chin tucked', 'Shins vertical at the top', '1 s squeeze'] }),
  X('calf_raise', 'Standing calf raise', 'gym', 'legs', { inc: 5, cues: ['Full stretch at the bottom', '2 s pause', 'Up on the big toe'] }),
  X('bench', 'Bench press', 'gym', 'push', { main: true, inc: 2.5, cues: ['Shoulder blades pinned', 'Bar to the lower chest', 'Feet drive'] }),
  X('incline_db', 'Incline DB press', 'gym', 'push', { main: true, inc: 2, cues: ['30 degree bench', 'Deep stretch', 'Press up and in'] }),
  X('machine_press', 'Machine chest press', 'gym', 'push', { inc: 5, cues: ['Handles at mid-chest', 'Full stretch', 'Smooth reps'] }),
  X('dips', 'Dips (assisted if needed)', 'gym', 'push', { inc: 2.5, cues: ['Slight lean', 'Shoulders down', 'Deep but pain-free'] }),
  X('db_ohp', 'Seated DB shoulder press', 'gym', 'press', { main: true, inc: 2, cues: ['Elbows slightly forward', 'Press to near lockout', 'Control down to ear level'] }),
  X('lat_raise', 'Lateral raise', 'gym', 'press', { inc: 1, cues: ['Lead with the elbows', 'Stop at shoulder height', 'No swing'] }),
  X('rear_delt', 'Rear-delt fly', 'gym', 'pull', { inc: 2.5, cues: ['Arms wide', 'Squeeze the back of the shoulders', 'Slow return'] }),
  X('face_pull', 'Face pull', 'gym', 'pull', { inc: 2.5, cues: ['Rope to the eyes', 'Thumbs back', 'Pause'] }),
  X('lat_pulldown', 'Lat pulldown', 'gym', 'pull', { main: true, inc: 5, cues: ['Chest up', 'Elbows to the ribs', 'Full stretch at the top'] }),
  X('pullup', 'Pull-up (assisted if needed)', 'gym', 'pull', { main: true, inc: 2.5, cues: ['Dead hang start', 'Chest to the bar', 'Controlled lowering'] }),
  X('cable_row', 'Seated cable row', 'gym', 'pull', { main: true, inc: 5, cues: ['Tall chest', 'Elbows past the torso', 'Let the shoulders stretch forward'] }),
  X('cs_row', 'Chest-supported row', 'gym', 'pull', { inc: 2.5, cues: ['Chest glued to the pad', 'Drive the elbows', 'Pause at the top'] }),
  X('pushdown', 'Triceps pushdown', 'gym', 'arms', { inc: 2.5, cues: ['Elbows pinned', 'Full lockout', 'Slow up'] }),
  X('oh_triceps', 'Overhead cable triceps extension', 'gym', 'arms', { inc: 2.5, cues: ['Deep stretch behind the head', 'Elbows fixed'] }),
  X('db_curl', 'DB curl', 'gym', 'arms', { inc: 1, cues: ['Supinate at the top', 'No swing', '2 s down'] }),
  X('hammer_curl', 'Hammer curl', 'gym', 'arms', { inc: 1, cues: ['Neutral grip', 'Elbows still'] }),
  X('cable_crunch', 'Cable crunch', 'gym', 'core', { inc: 5, cues: ['Ribs to pelvis', 'Hips still', 'Exhale hard'] }),
  X('hanging_raise', 'Hanging knee raise', 'gym', 'core', { cues: ['No swing', 'Curl the pelvis up', 'Slow down'] }),
].map(e => [e.id, e]));

// Progression ladders for the fixed 12 kg bell: master the top of the rep range
// on every set, and the next variant unlocks.
export const LADDERS = {
  squat: ['goblet_squat', 'tempo_goblet_squat', 'goblet_squat_15'],
  lunge: ['bw_reverse_lunge', 'goblet_reverse_lunge', 'bw_bss', 'goblet_bss'],
  hinge: ['kb_rdl', 'kb_sl_rdl', 'kb_sl_rdl_tempo'],
  swing: ['kb_swing', 'kb_swing_1h'],
  push: ['incline_pushup', 'pushup', 'tempo_pushup', 'deficit_pushup', 'archer_pushup'],
  vpress: ['hk_kb_press', 'kb_press', 'pike_pushup', 'elev_pike_pushup'],
  row: ['kb_row', 'kb_row_tempo', 'kb_row_15'],
  bridge: ['glute_bridge', 'sl_glute_bridge', 'sl_hip_thrust'],
  plank: ['plank', 'rkc_plank'],
  core: ['dead_bug', 'hollow_hold'],
};

// ---------------------------------------------------------------- sessions
// Item: { ex | ladder, sets, min, max, rest, note? }   (min/max = reps or seconds)
const I = (ref, sets, min, max, rest, note) => ({ ...(LADDERS[ref] ? { ladder: ref } : { ex: ref }), sets, min, max, rest, note });

const HOME = {
  HA: { title: 'Home A', sub: 'Squat + Push', items: [
    I('squat', 4, 12, 20, 75), I('push', 4, 8, 20, 75, 'Stop 1-2 reps before failure'), I('row', 4, 10, 15, 60),
    I('lunge', 3, 8, 12, 60), I('plank', 3, 30, 60, 45), I('kb_curl', 2, 12, 20, 45),
  ] },
  HB: { title: 'Home B', sub: 'Hinge + Press', items: [
    I('hinge', 4, 8, 12, 75), I('vpress', 4, 6, 12, 75), I('kb_floor_press', 3, 12, 20, 60),
    I('bridge', 3, 10, 20, 45), I('kb_pullover', 3, 12, 20, 45), I('core', 3, 8, 12, 45),
  ] },
  HC: { title: 'Home C', sub: 'Power + Conditioning', items: [
    I('swing', 6, 15, 20, 60), I('lunge', 3, 10, 15, 60), I('push', 3, 8, 20, 60),
    I('row', 3, 12, 15, 45), I('kb_oh_ext', 2, 12, 20, 45), I('side_plank', 2, 30, 45, 30),
    I('swing_emom', 1, 8, 12, 0, 'Rounds = minutes completed, aim 10'),
  ] },
};

const CALIBRATION = {
  FA: { title: 'Gym Calibration A', sub: 'Find your working weights', items: [
    I('back_squat', 3, 8, 8, 150, 'Leave 3 reps in the tank'), I('bench', 3, 8, 8, 150), I('lat_pulldown', 3, 10, 10, 90),
    I('rdl', 3, 10, 10, 120), I('lat_raise', 2, 15, 15, 60), I('plank', 2, 45, 60, 45),
  ] },
  FB: { title: 'Gym Calibration B', sub: 'Find your working weights', items: [
    I('leg_press', 3, 10, 10, 120), I('incline_db', 3, 10, 10, 120), I('cable_row', 3, 10, 10, 90),
    I('leg_curl', 3, 12, 12, 75), I('db_ohp', 2, 10, 10, 90), I('cable_crunch', 2, 12, 12, 60),
  ] },
  FC: { title: 'Gym Calibration C', sub: 'Find your working weights', items: [
    I('trap_dl', 3, 6, 6, 150), I('machine_press', 3, 10, 10, 90), I('pullup', 3, 6, 10, 120),
    I('walking_lunge', 2, 10, 10, 90), I('face_pull', 2, 15, 15, 60), I('hanging_raise', 2, 10, 12, 60),
  ] },
};

// Main lifts switch rep ranges by season style; accessories stay moderate-high.
function gymSessions(style) {
  const m = style === 'str' ? [5, 8] : [8, 12];
  const r = style === 'str' ? 180 : 120;
  return {
    UA: { title: 'Upper A', sub: 'Chest + Back', items: [
      I('bench', 3, m[0], m[1], r), I('lat_pulldown', 3, 8, 12, 120), I('cable_row', 3, 8, 12, 90),
      I('db_ohp', 3, 8, 12, 90), I('lat_raise', 3, 12, 20, 60), I('pushdown', 2, 10, 15, 60), I('db_curl', 2, 10, 15, 60),
    ] },
    LA: { title: 'Lower A', sub: 'Squat focus', items: [
      I('back_squat', 3, m[0], m[1], r), I('rdl', 3, 8, 10, 150), I('leg_press', 2, 10, 15, 120),
      I('leg_curl', 3, 10, 15, 75), I('calf_raise', 3, 10, 15, 60), I('cable_crunch', 3, 10, 15, 60),
    ] },
    UB: { title: 'Upper B', sub: 'Incline + Pull-ups', items: [
      I('incline_db', 3, m[0], m[1], r), I('pullup', 3, 6, 10, 120), I('cs_row', 3, 8, 12, 90),
      I('dips', 2, 8, 12, 90), I('rear_delt', 3, 12, 20, 60), I('oh_triceps', 2, 10, 15, 60), I('hammer_curl', 2, 10, 15, 60),
    ] },
    LB: { title: 'Lower B', sub: 'Hinge focus', items: [
      I('trap_dl', 3, style === 'str' ? 3 : 5, style === 'str' ? 5 : 8, 180), I('bss_db', 3, 8, 12, 90), I('hip_thrust', 3, 8, 12, 90),
      I('leg_ext', 3, 12, 15, 60), I('leg_curl', 2, 10, 15, 60), I('hanging_raise', 3, 10, 15, 60),
    ] },
    BONUS: { title: 'Bonus: Pump + Engine', sub: 'Optional, extra XP', optional: true, items: [
      I('lat_raise', 3, 15, 20, 45), I('face_pull', 3, 15, 20, 45), I('db_curl', 3, 12, 15, 45),
      I('pushdown', 3, 12, 15, 45), I('calf_raise', 3, 12, 15, 45),
    ] },
  };
}

const CARDIO = (key, minutes, title) => ({ key, kind: 'cardio', title, sub: `${minutes} min zone 2`, minutes });

// ---------------------------------------------------------------- calendar
export function weekKey(dateStr) {
  // ISO-8601 week key, e.g. 2027-W05
  const d = new Date(Date.UTC(...dateStr.split('-').map((v, i) => i === 1 ? v - 1 : +v)));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const y = d.getUTCFullYear();
  const wk = Math.ceil(((d - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
  return `${y}-W${String(wk).padStart(2, '0')}`;
}

/** Week index since program start (0-based). Negative before the start. */
export function weekIndex(settings, dateStr = isoDate()) {
  if (!settings.startDate) return 0;
  return Math.floor(daysBetween(mondayOf(settings.startDate), dateStr) / 7);
}

export function weekStart(settings, w) { return addDays(mondayOf(settings.startDate), w * 7); }

/** Full plan for program week w. */
export function planWeek(settings, w) {
  const wc = Math.max(0, Math.min(TOTAL_WEEKS - 1, w));
  const season = Math.floor(wc / SEASON_WEEKS);
  const seasonWeek = wc % SEASON_WEEKS;
  const homeWeeks = settings.homeWeeks ?? 8;
  const phase = wc < homeWeeks ? 'home' : wc === homeWeeks ? 'calibration' : 'gym';
  const isDietBreak = seasonWeek === SEASON_WEEKS - 1;
  const isLight = seasonWeek === 5;
  const style = season % 2 === 0 ? 'hyp' : 'str';
  const start = settings.startDate ? weekStart(settings, wc) : null;
  const lowPower = start ? (settings.lowPowerWeeks || []).includes(weekKey(start)) : false;

  let sessions;
  if (phase === 'home') {
    sessions = [
      { key: 'HA', kind: 'strength', ...HOME.HA }, { key: 'HB', kind: 'strength', ...HOME.HB }, { key: 'HC', kind: 'strength', ...HOME.HC },
      CARDIO('Z1', 40, 'Zone-2 walk or ride'), CARDIO('Z2', 40, 'Zone-2 walk or ride'),
    ];
  } else if (phase === 'calibration') {
    sessions = [
      { key: 'FA', kind: 'strength', ...CALIBRATION.FA }, { key: 'FB', kind: 'strength', ...CALIBRATION.FB }, { key: 'FC', kind: 'strength', ...CALIBRATION.FC },
      CARDIO('Z1', 30, 'Incline walk or bike'), CARDIO('Z2', 30, 'Incline walk or bike'),
    ];
  } else {
    const g = gymSessions(style);
    sessions = ['UA', 'LA', 'UB', 'LB'].map(k => ({ key: k, kind: 'strength', ...g[k] }));
    sessions.push(CARDIO('Z1', 35, 'Incline walk or bike'), CARDIO('Z2', 35, 'Incline walk or bike'));
    if (season >= 1) sessions.push({ key: 'BONUS', kind: 'strength', ...g.BONUS });
  }

  // Deep-clone items so callers can mutate safely, then apply week modifiers.
  sessions = sessions.map(s => ({ ...s, items: s.items ? s.items.map(i => ({ ...i })) : undefined }));
  const trimSets = (n) => sessions.forEach(s => s.items?.forEach(i => { if (i.sets > 1) i.sets = Math.max(2, i.sets - n); }));
  if (isDietBreak && phase !== 'home') { trimSets(1); sessions.forEach(s => { if (s.items) s.deload = true; }); }
  else if (isLight) trimSets(1);
  if (lowPower) {
    const strength = sessions.filter(s => s.kind === 'strength' && !s.optional).slice(0, 2);
    strength.forEach(s => { s.items = s.items.slice(0, 4); s.items.forEach(i => { i.sets = Math.min(i.sets, 3); }); s.sub += ' · low-power'; });
    const cardio = sessions.find(s => s.kind === 'cardio');
    sessions = [...strength, { ...cardio, minutes: 25, sub: '25 min easy' }];
  }

  const stepGoal = wc < 4 ? Math.min(8000, settings.stepGoal || 10000) : (settings.stepGoal || 10000);
  return { week: wc, rawWeek: w, season, seasonWeek, phase, style, isDietBreak, isLight, lowPower, start, sessions, stepGoal };
}

// ---------------------------------------------------------------- progression
/** Flattened history of one exercise from workout records, newest first. */
export function exerciseHistory(workouts, exId) {
  const out = [];
  for (const w of workouts) {
    const ex = w.data?.exercises?.find(e => e.exId === exId);
    if (!ex) continue;
    const sets = (ex.sets || []).filter(s => s.done !== false && (s.reps || s.secs));
    if (sets.length) out.push({ date: w.date, start: w.data.start, sets });
  }
  return out.sort((a, b) => (b.start || b.date).localeCompare(a.start || a.date));
}

/** Did the user hit the top of the range on every prescribed set at least once? */
function mastered(workouts, exId, item) {
  return exerciseHistory(workouts, exId).some(h => {
    const v = h.sets.map(s => (EXERCISES[exId].kind === 'time' ? s.secs : s.reps) || 0);
    return v.length >= Math.min(item.sets, 3) && v.slice(0, item.sets).every(x => x >= item.max);
  });
}

/** Resolve a session item to a concrete exercise (ladders pick the current level). */
export function resolveItem(item, workouts = []) {
  if (item.ex) return { ...item, exId: item.ex, levelUp: false };
  const steps = LADDERS[item.ladder];
  let idx = 0;
  while (idx < steps.length - 1 && mastered(workouts, steps[idx], item)) idx++;
  return { ...item, exId: steps[idx], ladderPos: idx, ladderLen: steps.length, levelUp: idx > 0 && exerciseHistory(workouts, steps[idx]).length === 0 };
}

/**
 * Next target for an exercise (double progression).
 * Returns per-set targets: [{ reps|secs, kg }], plus a short coaching hint.
 */
export function nextTarget(item, workouts = [], settings = {}) {
  const ex = EXERCISES[item.exId];
  const hist = exerciseHistory(workouts, item.exId);
  const last = hist[0];
  const isTime = ex.kind === 'time';
  const kbKg = ex.equip === 'kb' ? (settings.kbKg || 12) : null;
  const mk = (v, kg) => Array.from({ length: item.sets }, () => (isTime ? { secs: v, kg } : { reps: v, kg }));

  if (!last) {
    if (ex.equip === 'gym') return { sets: mk(item.min, null), hint: 'First time: pick a weight you could lift 3 more reps with.' };
    return { sets: mk(item.min, kbKg), hint: item.levelUp ? 'New level unlocked. Start at the bottom of the range.' : 'Start at the bottom of the range, clean reps.' };
  }
  const vals = last.sets.map(s => (isTime ? s.secs : s.reps) || 0);
  const lastKg = Math.max(...last.sets.map(s => s.kg || 0)) || null;
  const allTop = vals.length >= item.sets && vals.slice(0, item.sets).every(v => v >= item.max);

  if (ex.equip === 'gym' && lastKg) {
    if (allTop) return { sets: mk(item.min, lastKg + (ex.inc || 2.5)), hint: `Top of the range hit. +${ex.inc || 2.5} kg.` };
    const per = Array.from({ length: item.sets }, (_, i) => ({ reps: Math.min(item.max, (vals[i] ?? vals[vals.length - 1]) + 1), kg: lastKg }));
    return { sets: per, hint: 'Same weight, one more rep per set.' };
  }
  const step = isTime ? 5 : 1;
  if (allTop) return { sets: mk(item.max, kbKg), hint: 'Range mastered. Next session unlocks the harder variant.' };
  const per = Array.from({ length: item.sets }, (_, i) => {
    const v = Math.min(item.max, Math.max(item.min, (vals[i] ?? vals[vals.length - 1]) + step));
    return isTime ? { secs: v, kg: kbKg } : { reps: v, kg: kbKg };
  });
  return { sets: per, hint: isTime ? '+5 s per hold.' : 'One more rep per set than last time.' };
}

/** Best estimated 1RM per exercise (weighted lifts only) for PR detection and STR stat. */
export function bestE1rm(workouts, exId, beforeStart = null) {
  let best = 0;
  for (const h of exerciseHistory(workouts, exId)) {
    if (beforeStart && (h.start || h.date) >= beforeStart) continue;
    for (const s of h.sets) { const v = e1rm(s.kg, s.reps); if (v && v > best) best = v; }
  }
  return best || null;
}

/** Rep PR for bodyweight / fixed-bell work: most reps in a single set. */
export function bestReps(workouts, exId, beforeStart = null) {
  let best = 0;
  const isTime = EXERCISES[exId]?.kind === 'time';
  for (const h of exerciseHistory(workouts, exId)) {
    if (beforeStart && (h.start || h.date) >= beforeStart) continue;
    for (const s of h.sets) best = Math.max(best, (isTime ? s.secs : s.reps) || 0);
  }
  return best || null;
}
