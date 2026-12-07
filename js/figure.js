// Animated exercise figures. A jointed 2D figure posed by keyframes (hip
// position, torso angle, hand/foot targets solved with two-bone IK, or plain
// joint angles), interpolated with easing and drawn as SVG. Original artwork,
// tiny, works offline. Pose data lives in core/poses.js.
//
// Angles: 0 = pointing down, 90 = forward (+x), 180 = up, -90 = backward.

import { FIG, FLOOR } from './core/poses.js';

const L = { neck: 4.5, head: 7.6, torso: 36, ua: 21.5, fa: 20, th: 32.5, sh: 31, ft: 10.5 };
const W = { torso: 15, hip: 13, ua: 8.2, fa: 6.6, th: 11.5, sh: 8, ft: 4.6 }; // stroke widths
const SHOULDER_HALF = 12.5, HIP_HALF = 7.5; // front view

const rad = (d) => d * Math.PI / 180;
const dir = (a) => [Math.sin(rad(a)), Math.cos(rad(a))];
const add = (p, v, k = 1) => [p[0] + v[0] * k, p[1] + v[1] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const r1 = (n) => Math.round(n * 10) / 10;

function ik(root, target, a, b, bend) {
  const dx = target[0] - root[0], dy = target[1] - root[1];
  const d = Math.hypot(dx, dy) || 0.001;
  const ux = dx / d, uy = dy / d;
  const dd = Math.min(Math.max(d, Math.abs(a - b) + 0.01), a + b - 0.01);
  const ang = Math.acos(Math.max(-1, Math.min(1, (a * a + dd * dd - b * b) / (2 * a * dd)))) * (bend || 1);
  const c = Math.cos(ang), s = Math.sin(ang);
  const j = [root[0] + a * (ux * c - uy * s), root[1] + a * (ux * s + uy * c)];
  const ex = target[0] - j[0], ey = target[1] - j[1], e = Math.hypot(ex, ey) || 1;
  return [j, [j[0] + ex / e * b, j[1] + ey / e * b]];
}

// limb spec: { to:[x,y] } world target, { rel:[dx,dy] } target relative to the
// limb root, or { a, b } absolute angles of the two bones. bend: +1 / -1.
function limb(root, spec, la, lb, defBend) {
  if (!spec) return null;
  if (spec.a != null) { const j = add(root, dir(spec.a), la); return [j, add(j, dir(spec.b ?? spec.a), lb)]; }
  const t = spec.to || add(root, spec.rel || [0, la + lb]);
  return ik(root, t, la, lb, spec.bend ?? defBend);
}

/** Interpolate two poses (same structure) at t in 0..1. */
function mix(p, q, t) {
  if (typeof p === 'number' && typeof q === 'number') return lerp(p, q, t);
  if (Array.isArray(p) && Array.isArray(q)) return p.map((v, i) => mix(v, q[i], t));
  if (p && q && typeof p === 'object') { const o = {}; for (const k in p) o[k] = k in q ? mix(p[k], q[k], t) : p[k]; return o; }
  return t < 0.5 ? p : q;
}

/** Solve a pose into joint positions. */
function solve(pose, view) {
  const hip = pose.hip, ta = pose.torso ?? 180;
  const sh = add(hip, dir(ta), L.torso);
  const head = add(sh, dir(ta + (pose.head || 0)), L.neck + L.head);
  const front = dir(ta - 90);
  let shN = sh, shF = sh, hipN = hip, hipF = hip;
  if (view === 'front') {
    const side = dir(ta - 90); // body's left/right in the picture plane
    shN = add(sh, side, SHOULDER_HALF); shF = add(sh, side, -SHOULDER_HALF);
    hipN = add(hip, side, HIP_HALF); hipF = add(hip, side, -HIP_HALF);
  }
  const armN = limb(shN, pose.armN, L.ua, L.fa, 1), armF = limb(shF, pose.armF, L.ua, L.fa, 1);
  const legN = limb(hipN, pose.legN, L.th, L.sh, -1), legF = limb(hipF, pose.legF, L.th, L.sh, -1);
  const foot = (leg, spec) => leg && { ankle: leg[1], toe: add(leg[1], dir(spec?.ft ?? 90), L.ft), heel: add(leg[1], dir((spec?.ft ?? 90) + 180), 2.2) };
  return { hip, sh, head, front, ta, shN, shF, hipN, hipF, armN, armF, legN, legF, footN: foot(legN, pose.legN), footF: foot(legF, pose.legF) };
}

// Which side of a bone faces "front" (quads, biceps, chest...). Uses the bend
// of the joint, falls back to the body's front when the limb is straight.
function frontSide(a, j, e, fallback, flip) {
  const u = sub(j, a), v = sub(e, j);
  const cross = u[0] * v[1] - u[1] * v[0];
  const n = [-u[1], u[0]]; const len = Math.hypot(...n) || 1;
  let s = Math.abs(cross) > 30 ? Math.sign(cross) * (flip ? -1 : 1) : Math.sign(n[0] * fallback[0] + n[1] * fallback[1]) || 1;
  return [n[0] / len * s, n[1] / len * s];
}

function quadHalf(a, b, n, wa, wb) {
  // half of a thick bone on side n: polygon a, b, b + n*wb, a + n*wa
  return [a, b, add(b, n, wb), add(a, n, wa)];
}

const P = (pts) => pts.map(p => `${r1(p[0])},${r1(p[1])}`).join(' ');

/** Build the list of shapes for one frame. Keys are stable across frames. */
function shapes(def, pose, hi) {
  const view = def.view || 'side';
  const s = solve(pose, view);
  const out = [];
  const seg = (k, a, b, w, cls) => out.push({ k, t: 'line', a, b, w, cls });
  const props = (layer) => (def.props || []).forEach((pr, i) => { if ((pr.layer || 'back') === layer) out.push(...propShapes(pr, s, pose, `p${i}`)); });

  props('back');
  const limbSet = (side) => {
    const near = side === 'N';
    const tone = near || view === 'front' ? 'n' : 'f';
    const arm = s['arm' + side], leg = s['leg' + side], ft = s['foot' + side];
    const hipR = s['hip' + side], shR = s['sh' + side];
    return {
      leg: () => {
        if (!leg) return;
        const quad = frontSide(hipR, leg[0], leg[1], view === 'front' ? s.front : [1, 0], false);
        seg(`th${side}`, hipR, leg[0], W.th, `fig-${tone}`);
        if (hi.quads || hi.hip_flexors || hi.adductors) out.push({ k: `thq${side}`, t: 'poly', pts: quadHalf(hipR, leg[0], quad, W.th * 0.5, W.th * 0.42), cls: `fig-hi-${tone}` });
        if (hi.hamstrings) out.push({ k: `thh${side}`, t: 'poly', pts: quadHalf(hipR, leg[0], [-quad[0], -quad[1]], W.th * 0.5, W.th * 0.42), cls: `fig-hi-${tone}` });
        seg(`sh${side}`, leg[0], leg[1], W.sh, `fig-${tone}${hi.calves ? ' fig-hi-s' : ''}`);
        seg(`ft${side}`, ft.heel, ft.toe, W.ft, `fig-${tone}`);
        out.push({ k: `kn${side}`, t: 'circle', c: leg[0], r: W.sh * 0.52, cls: `fig-${tone}` });
      },
      arm: () => {
        if (!arm) return;
        const bi = frontSide(shR, arm[0], arm[1], view === 'front' ? s.front : [1, 0], true);
        seg(`ua${side}`, shR, arm[0], W.ua, `fig-${tone}${hi.front_delts || hi.side_delts || hi.rear_delts ? ' fig-hi-s' : ''}`);
        if (hi.biceps) out.push({ k: `uab${side}`, t: 'poly', pts: quadHalf(shR, arm[0], bi, W.ua * 0.5, W.ua * 0.4), cls: `fig-hi-${tone}` });
        if (hi.triceps) out.push({ k: `uat${side}`, t: 'poly', pts: quadHalf(shR, arm[0], [-bi[0], -bi[1]], W.ua * 0.5, W.ua * 0.4), cls: `fig-hi-${tone}` });
        seg(`fa${side}`, arm[0], arm[1], W.fa, `fig-${tone}${hi.forearms ? ' fig-hi-s' : ''}`);
        out.push({ k: `hd${side}`, t: 'circle', c: arm[1], r: 3.6, cls: `fig-${tone}` });
      },
    };
  };
  const N = limbSet('N'), Fs = limbSet('F');
  Fs.leg(); props('farHand'); Fs.arm();

  // torso: two halves so chest/abs (front) and back muscles can light up separately
  const tdir = sub(s.sh, s.hip); const tl = Math.hypot(...tdir) || 1;
  const tn = [-tdir[1] / tl, tdir[0] / tl];
  const fs = Math.sign(tn[0] * s.front[0] + tn[1] * s.front[1]) || 1;
  const fN = [tn[0] * fs, tn[1] * fs], bN = [-fN[0], -fN[1]];
  const wide = view === 'front' ? 1.9 : 1;
  const ht = W.hip * 0.5 * wide, st = W.torso * 0.5 * wide;
  const frontHi = hi.chest || hi.abs || hi.obliques, backHi = hi.lats || hi.upper_back || hi.lower_back || hi.traps;
  out.push({ k: 'tF', t: 'poly', pts: quadHalf(s.hip, s.sh, fN, ht, st), cls: frontHi ? 'fig-hi-n' : 'fig-t' });
  out.push({ k: 'tB', t: 'poly', pts: quadHalf(s.hip, s.sh, bN, ht, st), cls: backHi ? 'fig-hi-n' : 'fig-t' });
  if (view === 'front') {
    out.push({ k: 'pel', t: 'line', a: s.hipF, b: s.hipN, w: 11, cls: hi.glutes ? 'fig-hi-n' : 'fig-t' });
    out.push({ k: 'shb', t: 'line', a: s.shF, b: s.shN, w: 9, cls: hi.traps || hi.side_delts ? 'fig-hi-n' : 'fig-t' });
  }
  // neck + head with a small face marker showing which way the figure looks
  seg('nk', s.sh, add(s.sh, dir(s.ta + (pose.head || 0)), L.neck + 2), 6, 'fig-t');
  out.push({ k: 'hd', t: 'circle', c: s.head, r: L.head, cls: 'fig-head' });
  if (view !== 'front') out.push({ k: 'face', t: 'circle', c: add(s.head, dir(s.ta + (pose.head || 0) - 90), L.head * 0.62), r: 1.5, cls: 'fig-face' });

  props('mid');
  N.leg();
  if (view !== 'front') out.push({ k: 'gl', t: 'circle', c: add(s.hip, bN, 4), r: 6, cls: hi.glutes ? 'fig-hi-n' : 'fig-t' });
  props('nearHand'); N.arm();
  props('front');
  return out;
}

// ---------------------------------------------------------------- props
function anchor(pr, s, pose) {
  const at = pr.at;
  let p;
  if (!at) p = [0, 0];
  else if (Array.isArray(at)) p = at;
  else if (at === 'handN') p = s.armN?.[1];
  else if (at === 'handF') p = s.armF?.[1];
  else if (at === 'hands') p = s.armN && s.armF ? [(s.armN[1][0] + s.armF[1][0]) / 2, (s.armN[1][1] + s.armF[1][1]) / 2] : s.armN?.[1];
  else if (at === 'hip') p = s.hip;
  else if (at === 'sh') p = s.sh;
  else if (at === 'footN') p = s.footN?.ankle;
  else if (at === 'footF') p = s.footF?.ankle;
  else if (at === 'kneeN') p = s.legN?.[0];
  return add(p || [0, 0], pr.off || [0, 0]);
}

function propShapes(pr, s, pose, k) {
  const p = anchor(pr, s, pose);
  const o = [];
  switch (pr.type) {
    case 'kb': { // kettlebell: handle above, ball below
      const c = add(p, [0, pr.flip ? -7 : 7]);
      o.push({ k: k + 'b', t: 'circle', c, r: 6.6, cls: 'fig-iron' });
      o.push({ k: k + 'h', t: 'path', d: pr.flip ? `M${r1(c[0] - 4)},${r1(c[1] + 4)} Q${r1(c[0])},${r1(c[1] + 13)} ${r1(c[0] + 4)},${r1(c[1] + 4)}` : `M${r1(c[0] - 4)},${r1(c[1] - 4)} Q${r1(c[0])},${r1(c[1] - 13)} ${r1(c[0] + 4)},${r1(c[1] - 4)}`, cls: 'fig-iron-h' });
      break;
    }
    case 'db': o.push({ k: k + 'a', t: 'circle', c: p, r: 5, cls: 'fig-iron' }, { k: k + 'b', t: 'circle', c: p, r: 1.8, cls: 'fig-iron-c' }); break;
    case 'plate': o.push({ k: k + 'a', t: 'circle', c: p, r: pr.r || 13, cls: 'fig-iron' }, { k: k + 'b', t: 'circle', c: p, r: 2.4, cls: 'fig-iron-c' }); break;
    case 'bar': o.push({ k: k + 'a', t: 'line', a: add(p, [-(pr.w || 30), 0]), b: add(p, [pr.w || 30, 0]), w: 2.4, cls: 'fig-prop-l' }); break; // front-view barbell
    case 'rect': o.push({ k, t: 'rect', x: pr.x, y: pr.y, w: pr.w, h: pr.h, rx: pr.rx ?? 2.5, cls: pr.cls || 'fig-prop' }); break;
    case 'poly': o.push({ k, t: 'poly', pts: pr.pts, cls: pr.cls || 'fig-prop' }); break;
    case 'line': o.push({ k, t: 'line', a: pr.a, b: pr.b, w: pr.w || 3, cls: pr.cls || 'fig-prop-l' }); break;
    case 'pulley': o.push({ k: k + 'p', t: 'circle', c: pr.from, r: 3.2, cls: 'fig-prop' }, { k: k + 'c', t: 'line', a: pr.from, b: p, w: 1.2, cls: 'fig-cable' }); break;
    case 'pad': o.push({ k, t: 'circle', c: p, r: pr.r || 4.5, cls: 'fig-prop' }); break;
    case 'platform': { // a plate under/at the feet, rotated
      const d = dir(pr.angle ?? 90); const n = [d[1], -d[0]];
      const a = add(p, d, -(pr.len || 14)), b = add(p, d, pr.len || 14);
      o.push({ k, t: 'line', a: add(a, n, pr.gap ?? -3.5), b: add(b, n, pr.gap ?? -3.5), w: 3.2, cls: 'fig-prop-l' });
      break;
    }
  }
  return o;
}

// ---------------------------------------------------------------- svg
const NS = 'http://www.w3.org/2000/svg';
function attrs(sh) {
  switch (sh.t) {
    case 'line': return { x1: r1(sh.a[0]), y1: r1(sh.a[1]), x2: r1(sh.b[0]), y2: r1(sh.b[1]), 'stroke-width': sh.w };
    case 'circle': return { cx: r1(sh.c[0]), cy: r1(sh.c[1]), r: sh.r };
    case 'poly': return { points: P(sh.pts) };
    case 'path': return { d: sh.d };
    case 'rect': return { x: sh.x, y: sh.y, width: sh.w, height: sh.h, rx: sh.rx };
  }
  return {};
}
const TAG = { line: 'line', circle: 'circle', poly: 'polygon', path: 'path', rect: 'rect' };

function frameSvg(list) {
  return list.map(sh => `<${TAG[sh.t]} class="${sh.cls}" ${Object.entries(attrs(sh)).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('');
}

const box = (def) => def.box || [0, 0, 200, 140];
function sceneSvg(def, inner, extraClass = '') {
  const b = box(def);
  const floor = def.noFloor ? '' : `<line class="fig-floor" x1="${b[0]}" y1="${FLOOR}" x2="${b[0] + b[2]}" y2="${FLOOR}"/>`;
  return `<svg class="fig ${extraClass}" viewBox="${b.join(' ')}" role="img" aria-hidden="true">${floor}<g class="fig-g">${inner}</g></svg>`;
}

function highlights(muscles) { const h = {}; for (const m of muscles || []) h[m] = true; return h; }

function keyPose(def, name) { return def.keys[name] || Object.values(def.keys)[0]; }

/** Static SVG string of one keyframe (thumbnail). */
export function figureSvg(exId, { key, muscles = [], cls = '' } = {}) {
  const def = FIG[exId];
  if (!def) return '';
  const k = key || def.thumb || def.seq?.[1]?.[0] || Object.keys(def.keys)[0];
  return sceneSvg(def, frameSvg(shapes(def, keyPose(def, k), highlights(muscles))), cls);
}

export const _solve = solve;
export const hasFigure = (exId) => !!FIG[exId];

/**
 * Animate a figure inside `el`. Returns a stop() function. Pauses when off
 * screen or the tab is hidden, stops for good once `el` leaves the DOM, and
 * shows a static frame when the user prefers reduced motion.
 */
export function animateFigure(el, exId, { muscles = [], speed = 1 } = {}) {
  const def = FIG[exId];
  if (!def) { el.innerHTML = ''; return () => {}; }
  const hi = highlights(muscles);
  el.innerHTML = sceneSvg(def, '');
  const g = el.querySelector('.fig-g');
  const nodes = new Map();
  const draw = (pose) => {
    const list = shapes(def, pose, hi);
    const seen = new Set();
    for (const sh of list) {
      seen.add(sh.k);
      let n = nodes.get(sh.k);
      if (!n || n.tagName !== TAG[sh.t]) { n?.remove(); n = document.createElementNS(NS, TAG[sh.t]); nodes.set(sh.k, n); }
      if (n.getAttribute('class') !== sh.cls) n.setAttribute('class', sh.cls);
      for (const [a, v] of Object.entries(attrs(sh))) n.setAttribute(a, v);
      g.appendChild(n); // keeps paint order = list order
    }
    for (const [k, n] of nodes) if (!seen.has(k)) { n.remove(); nodes.delete(k); }
  };
  const seq = def.seq || [[Object.keys(def.keys)[0], 1, 1]];
  const total = seq.reduce((a, [, mv, hold]) => a + mv + (hold || 0), 0) / speed;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || seq.length < 2) { draw(keyPose(def, def.thumb || seq[Math.min(1, seq.length - 1)][0])); return () => {}; }

  let raf = 0, visible = true, stopped = false, t0 = performance.now();
  const frame = (now) => {
    if (stopped) return;
    if (!el.isConnected) { stop(); return; }
    let t = ((now - t0) / 1000) % total;
    // find the segment: moving from the previous key into seq[i], then holding
    let prev = seq[seq.length - 1][0], pose = null;
    for (const [name, mv, hold = 0] of seq) {
      const m = mv / speed, h = hold / speed;
      if (t < m) { pose = mix(keyPose(def, prev), keyPose(def, name), ease(t / m)); break; }
      t -= m;
      if (t < h) { pose = keyPose(def, name); break; }
      t -= h; prev = name;
    }
    draw(pose || keyPose(def, seq[0][0]));
    raf = visible && !document.hidden ? requestAnimationFrame(frame) : 0;
  };
  const io = new IntersectionObserver(([e]) => { if (!el.isConnected) { stop(); return; } visible = e.isIntersecting; if (visible && !raf && !stopped) raf = requestAnimationFrame(frame); });
  io.observe(el);
  const onVis = () => { if (!el.isConnected) { stop(); return; } if (!document.hidden && visible && !raf && !stopped) raf = requestAnimationFrame(frame); };
  document.addEventListener('visibilitychange', onVis);
  function stop() { stopped = true; cancelAnimationFrame(raf); io.disconnect(); document.removeEventListener('visibilitychange', onVis); }
  raf = requestAnimationFrame(frame);
  return stop;
}
