// Keyframe poses for the animated exercise figures (rendered by js/figure.js).
// Side view, figure faces right (+x). Floor at y = FLOOR. Angles: 0 = down,
// 90 = forward, 180 = up, -90 = back. Limbs: { to:[x,y] } IK target,
// { rel:[dx,dy] } target relative to the shoulder/hip, or { a, b } bone angles.
// seq: [keyName, secondsToMoveThere, secondsToHold]. Near side = the viewer's
// side (bright), far side darker. view:'front' draws the figure facing us.

export const FLOOR = 132;
const A = FLOOR - 3;                       // ankle height when standing
const ft = (x, f = 90) => ({ to: [x, A], ft: f });
const stand = (x) => ({ legN: ft(x + 4), legF: ft(x) });
const hang = { a: 2, b: 2 };
const hangF = { a: -2, b: -2 };
const lyingFeet = (x) => ({ legN: { to: [x, A], ft: 90 }, legF: { to: [x - 3, A], ft: 90 } }); // on the back, knees up
const TALL = [0, -16, 200, 156];           // viewBox for overhead movements

function mixPose(a, b, t) { // in-between keys
  const m = (p, q) => typeof p === 'number' ? p + (q - p) * t : Array.isArray(p) ? p.map((v, i) => m(v, q[i])) : (p && typeof p === 'object') ? Object.fromEntries(Object.keys(p).map(k => [k, q && k in q ? m(p[k], q[k]) : p[k]])) : p;
  return m(a, b);
}
const with_ = (pose, patch) => ({ ...pose, ...patch });

/** Straight body from an ankle to a shoulder height: hip + torso angle. */
function bodyLine(ankle, shY, legLen = 63.2) {
  const total = legLen + 36, dy = shY - ankle[1], dx = Math.sqrt(Math.max(0, total * total - dy * dy));
  const ux = dx / total, uy = dy / total;
  return { hip: [ankle[0] + ux * legLen, ankle[1] + uy * legLen], torso: Math.atan2(ux, uy) * 180 / Math.PI };
}
const toes = (x = 32, y = 122) => ({ legN: { to: [x, y], ft: 14 }, legF: { to: [x - 2, y], ft: 14 } });
const hands = (x, y = 130) => ({ armN: { to: [x + 1, y] }, armF: { to: [x - 2, y] } });

// standard rep rhythms
const REP = (a, b, down = 1.2, up = 0.9, holdB = 0.2) => [[a, 0.2, 0.45], [b, down, holdB], [a, up, 0.3]];
const TEMPO = (a, b, down, pause, up) => [[a, 0.2, 0.4], [b, down, pause], [a, up, 0.4]];
const ONE_HALF = (a, b, m) => [[a, 0.2, 0.4], [b, 1.2, 0.15], [m, 0.6, 0], [b, 0.6, 0.15], [a, 0.9, 0.4]];
const BREATHE = [['a', 1.6, 0.2], ['b', 1.6, 0.2]];
const move = (props, keys, seq, extra = {}) => ({ props, keys, seq, thumb: seq[1][0], ...extra });

// ---------------------------------------------------------------- props
const kbHands = (layer = 'mid') => [{ type: 'kb', at: 'hands', off: [2, 1], layer }];
const kbNear = [{ type: 'kb', at: 'handN', layer: 'nearHand' }];
const kbFar = [{ type: 'kb', at: 'handF', layer: 'farHand' }];
const dbs = [{ type: 'db', at: 'handF', layer: 'farHand' }, { type: 'db', at: 'handN', layer: 'nearHand' }];
const barHands = (r = 14) => [{ type: 'plate', at: 'hands', r, layer: 'mid' }];
const couch = (x = 46, w = 90, top = 104) => ({ type: 'rect', x, y: top, w, h: FLOOR - top, rx: 4 });
const bench = (x, w, top = 100) => [{ type: 'rect', x, y: top, w, h: 7, rx: 2.5 }, { type: 'rect', x: x + 6, y: top + 7, w: 4, h: FLOOR - top - 7, rx: 1 }, { type: 'rect', x: x + w - 10, y: top + 7, w: 4, h: FLOOR - top - 7, rx: 1 }];
const seat = (x, top, w = 34) => [{ type: 'rect', x, y: top, w, h: 6, rx: 2 }, { type: 'rect', x: x + w / 2 - 2.5, y: top + 6, w: 5, h: FLOOR - top - 6, rx: 1 }];
const back = (x, y1, y2) => ({ type: 'line', a: [x, y1], b: [x, y2], w: 6 });

// ---------------------------------------------------------------- squat
const gobletTop = { hip: [92, 66.6], torso: 178, ...stand(96), armN: { a: 18, b: 150 }, armF: { a: 16, b: 148 } };
const gobletBot = { hip: [80, 103], torso: 146, head: 14, legN: ft(100), legF: ft(96), armN: { a: 25, b: 135 }, armF: { a: 23, b: 133 } };
const goblet = { top: gobletTop, bot: gobletBot, mid: mixPose(gobletTop, gobletBot, 0.5) };

const bsTop = { hip: [92, 66.6], torso: 178, ...stand(96), armN: { a: -30, b: 150 }, armF: { a: -32, b: 148 } };
const bsBot = { hip: [80, 104], torso: 142, head: 22, legN: ft(100), legF: ft(96), armN: { a: -68, b: 112 }, armF: { a: -70, b: 110 } };

// hack squat: back on a sled that slides along a 20 degree back pad
const hackTop = { hip: [86, 72], torso: 196, legN: { to: [108, 125], ft: 100 }, legF: { to: [105, 125], ft: 100 }, armN: { a: 30, b: 160 }, armF: { a: 28, b: 158 } };
const hackBot = { hip: [72, 104], torso: 196, legN: { to: [108, 125], ft: 100 }, legF: { to: [105, 125], ft: 100 }, armN: { a: 30, b: 160 }, armF: { a: 28, b: 158 } };

// leg press: reclined, the sled travels up and to the right
const lpUp = { hip: [70, 108], torso: -125, head: -10, legN: { to: [116, 72], ft: 219 }, legF: { to: [114, 74], ft: 219 }, armN: { a: 60, b: 90 }, armF: { a: 58, b: 88 } };
const lpDown = { hip: [70, 108], torso: -125, head: -10, legN: { to: [98, 92], ft: 219 }, legF: { to: [96, 94], ft: 219 }, armN: { a: 60, b: 90 }, armF: { a: 58, b: 88 } };

// ---------------------------------------------------------------- lunges
const couchBack = couch(24, 38, 100);
const bssTop = { hip: [86, 72], torso: 176, legN: ft(112), legF: { to: [50, 96], ft: -100 } };
const bssBot = { hip: [80, 101], torso: 166, head: 8, legN: ft(112), legF: { to: [50, 96], ft: -100 } };
const lungeTop = { hip: [92, 66.6], torso: 178, ...stand(96) };
const lungeBot = { hip: [82, 100], torso: 176, legN: ft(106), legF: { to: [52, 124], ft: 62 } };
const walkTop = { hip: [80, 66.6], torso: 178, legN: ft(88), legF: ft(84) };
const walkBot = { hip: [96, 100], torso: 176, legN: ft(122), legF: { to: [66, 124], ft: 62 } };

// ---------------------------------------------------------------- hinge
const rdlTop = { hip: [92, 66.6], torso: 178, ...stand(96), armN: { a: 6, b: 4 }, armF: { a: 4, b: 2 } };
const rdlBot = { hip: [74, 72], torso: 112, head: 30, legN: ft(98), legF: ft(94), armN: { a: 0, b: 0 }, armF: { a: -2, b: -2 } };
const slTop = { hip: [92, 66.6], torso: 178, legN: ft(98), legF: { a: -4, b: -6, ft: 90 }, armN: { a: 8, b: 6 }, armF: { a: 4, b: 2 } };
const slBot = { hip: [80, 69], torso: 98, head: 40, legN: ft(98), legF: { a: -82, b: -84, ft: 0 }, armN: { a: 20, b: 16 }, armF: { a: 0, b: 0 } };
const swingHike = { hip: [70, 84], torso: 122, head: 36, legN: ft(98), legF: ft(94), armN: { a: -18, b: -38 }, armF: { a: -20, b: -40 } };
const swingTop = { hip: [90, 67], torso: 182, ...stand(94), armN: { a: 88, b: 90 }, armF: { a: 86, b: 88 } };
const trapTop = { hip: [92, 66.6], torso: 178, ...stand(96), armN: hang, armF: hangF };
const trapBot = { hip: [76, 104], torso: 142, head: 20, legN: ft(100), legF: ft(96), armN: { a: 0, b: 0 }, armF: { a: -1, b: -1 } };

// lying on the back, head left
const bridgeDown = { hip: [96, 124], torso: -90, ...lyingFeet(130), armN: { a: 88, b: 90 }, armF: { a: 88, b: 90 } };
const bridgeUp = { hip: [99, 104], torso: -68, head: -16, ...lyingFeet(130), armN: { a: 80, b: 88 }, armF: { a: 80, b: 88 } };
const benchBack = couch(24, 40, 98);
const thrustDown = { hip: [88, 120], torso: -128, head: 10, legN: { to: [122, A], ft: 90 }, legF: { to: [119, A], ft: 90 }, armN: { a: 60, b: 80 }, armF: { a: 58, b: 78 } };
const thrustUp = { hip: [93, 96], torso: -96, head: -20, legN: { to: [122, A], ft: 90 }, legF: { to: [119, A], ft: 90 }, armN: { a: 40, b: 70 }, armF: { a: 38, b: 68 } };

// ---------------------------------------------------------------- push
const PU = {
  up: { ...bodyLine([32, 122], 90), head: 4, ...toes(), ...hands(127) },
  down: { ...bodyLine([32, 122], 117), head: 8, ...toes(), ...hands(127) },
};
const INC = {
  up: { ...bodyLine([28, 124], 66), head: 0, ...toes(28, 124), ...hands(123, 103) },
  down: { ...bodyLine([28, 124], 96), head: 4, ...toes(28, 124), ...hands(123, 103) },
};
const DEF = {
  up: { ...bodyLine([32, 122], 84), head: 4, ...toes(), ...hands(127, 122) },
  down: { ...bodyLine([32, 122], 118), head: 10, ...toes(), ...hands(127, 122) },
};
const pikeUp = { hip: [83, 73], torso: 52, head: 30, legN: { to: [54, A], ft: 60 }, legF: { to: [52, A], ft: 60 }, ...hands(113) };
const pikeDown = { hip: [92, 78], torso: 20, head: 24, legN: { to: [54, A], ft: 60 }, legF: { to: [52, A], ft: 60 }, ...hands(113) };
const epUp = { hip: [99, 54], torso: 10, head: 10, legN: { to: [52, 95], ft: -30 }, legF: { to: [50, 95], ft: -30 }, ...hands(111) };
const epDown = { hip: [103, 72], torso: 6, head: 8, legN: { to: [52, 95], ft: -30 }, legF: { to: [50, 95], ft: -30 }, ...hands(111) };

// presses
const hkBase = { hip: [92, 93.5], torso: 180, legN: { a: 0, b: -90, ft: -90 }, legF: { to: [122, A], ft: 90 } };
const hkRack = with_(hkBase, { armN: { rel: [9, 7] }, armF: { a: 10, b: 160 } });
const hkTop = with_(hkBase, { armN: { a: 178, b: 178 }, armF: { a: 10, b: 160 } });
const stRack = { hip: [92, 66.6], torso: 180, ...stand(96), armN: { rel: [9, 7] }, armF: { a: 10, b: 160 } };
const stTop = with_(stRack, { armN: { a: 178, b: 178 } });
const ohpSeat = { hip: [92, 102], torso: 180, legN: { to: [122, A], ft: 90 }, legF: { to: [119, A], ft: 90 } };
const ohpDown = with_(ohpSeat, { armN: { rel: [6, 2] }, armF: { rel: [4, 2] } });
const ohpUp = with_(ohpSeat, { armN: { rel: [3, -40] }, armF: { rel: [1, -40] } });

// bench press on a flat bench, head left
const benchFlat = { hip: [118, 94], torso: -90, legN: { to: [142, A], ft: 90 }, legF: { to: [139, A], ft: 90 } };
const bpUp = with_(benchFlat, { armN: { a: 178, b: 178 }, armF: { a: 177, b: 177 } });
const bpDown = with_(benchFlat, { armN: { to: [90, 84], bend: -1 }, armF: { to: [89, 84], bend: -1 } });
const incSeat = { hip: [100, 100], torso: 240, head: -6, legN: { to: [130, A], ft: 90 }, legF: { to: [127, A], ft: 90 } };
const incDown = with_(incSeat, { armN: { rel: [8, -2], bend: -1 }, armF: { rel: [7, -2], bend: -1 } });
const incUp = with_(incSeat, { armN: { rel: [10, -40] }, armF: { rel: [9, -40] } });
const mpSeat = { hip: [80, 100], torso: 178, legN: { to: [110, A], ft: 90 }, legF: { to: [107, A], ft: 90 } };
const mpBack = with_(mpSeat, { armN: { rel: [14, 6] }, armF: { rel: [13, 6] } });
const mpFwd = with_(mpSeat, { armN: { rel: [39, 4] }, armF: { rel: [38, 4] } });
const floorLie = { hip: [110, 125], torso: -90, ...lyingFeet(142) };
const fpDown = with_(floorLie, { armN: { a: 90, b: 180 }, armF: { a: 88, b: 90 } });
const fpUp = with_(floorLie, { armN: { a: 180, b: 180 }, armF: { a: 88, b: 90 } });
const dipTop = { hip: [97, 44], torso: 176, legN: { a: 10, b: -40, ft: 0 }, legF: { a: 8, b: -44, ft: 0 }, armN: { to: [101, 50] }, armF: { to: [99, 50] } };
const dipBot = { hip: [90, 70], torso: 162, legN: { a: 20, b: -30, ft: 10 }, legF: { a: 18, b: -34, ft: 10 }, armN: { to: [101, 50] }, armF: { to: [99, 50] } };

// ---------------------------------------------------------------- pull
const rowBase = { hip: [86, 67], torso: 97, head: 20, legN: ft(84), legF: { a: 0, b: -90, ft: -90 }, armF: { to: [123, 103] } };
const rowDown = with_(rowBase, { armN: { a: 0, b: 0 } });
const rowUp = with_(rowBase, { armN: { to: [100, 74], bend: 1 } });
const rowMid = mixPose(rowDown, rowUp, 0.5);
const poLie = { hip: [112, 125], torso: -90, ...lyingFeet(144) };
const poUp = with_(poLie, { armN: { a: 178, b: 172 }, armF: { a: 177, b: 171 } });
const poDown = with_(poLie, { armN: { a: -104, b: -112 }, armF: { a: -105, b: -113 } });
const pdSeat = { hip: [90, 100], torso: 190, legN: { to: [118, A], ft: 90 }, legF: { to: [115, A], ft: 90 } };
const pdUp = with_(pdSeat, { armN: { to: [92, 26] }, armF: { to: [90, 26] } });
const pdDown = with_(pdSeat, { armN: { to: [96, 64], bend: 1 }, armF: { to: [94, 64], bend: 1 } });
const puBot = { hip: [97, 88], torso: 178, legN: { a: 6, b: -14, ft: 30 }, legF: { a: 4, b: -18, ft: 30 }, armN: { to: [100, 8] }, armF: { to: [98, 8] } };
const puTop = { hip: [95, 58], torso: 176, head: -6, legN: { a: 10, b: -12, ft: 30 }, legF: { a: 8, b: -16, ft: 30 }, armN: { to: [100, 8] }, armF: { to: [98, 8] } };
const crSeat = { hip: [68, 110], legN: { to: [118, 106], ft: 180 }, legF: { to: [115, 108], ft: 180 } };
const crFwd = with_(crSeat, { torso: 148, armN: { to: [124, 92] }, armF: { to: [122, 92] } });
const crBack = with_(crSeat, { torso: 184, armN: { to: [92, 94], bend: 1 }, armF: { to: [90, 94], bend: 1 } });
const csBase = { hip: [74, 100], torso: 172, head: 4, legN: { to: [104, A], ft: 90 }, legF: { to: [101, A], ft: 90 } };
const csDown = with_(csBase, { armN: { to: [122, 74] }, armF: { to: [120, 74] } });
const csUp = with_(csBase, { armN: { to: [96, 76], bend: 1 }, armF: { to: [94, 76], bend: 1 } });
const fpStand = { hip: [86, 66.6], torso: 186, ...stand(90) };
const faceStart = with_(fpStand, { armN: { a: 80, b: 82 }, armF: { a: 78, b: 80 } });
const faceEnd = with_(fpStand, { armN: { a: -95, b: 105 }, armF: { a: -97, b: 103 } });

// ---------------------------------------------------------------- arms
const curlBase = { hip: [92, 66.6], torso: 180, ...stand(96) };
const curlDown = with_(curlBase, { armN: { a: 4, b: 6 }, armF: { a: 2, b: 4 } });
const curlUp = with_(curlBase, { armN: { a: 8, b: 160 }, armF: { a: 6, b: 158 } });
const extUp = with_(curlBase, { armN: { a: 172, b: 176 }, armF: { a: 170, b: 174 } });
const extDown = with_(curlBase, { armN: { a: 168, b: -8 }, armF: { a: 166, b: -10 } });
const ocBase = { hip: [94, 66.6], torso: 160, head: -10, legN: ft(116), legF: ft(84) };
const ocUp = with_(ocBase, { armN: { a: 150, b: 154 }, armF: { a: 148, b: 152 } });
const ocDown = with_(ocBase, { armN: { a: 146, b: -30 }, armF: { a: 144, b: -32 } });
const pdnBase = { hip: [90, 66.6], torso: 174, head: 6, ...stand(94) };
const pdnUp = with_(pdnBase, { armN: { a: 6, b: 150 }, armF: { a: 4, b: 148 } });
const pdnDown = with_(pdnBase, { armN: { a: 6, b: 6 }, armF: { a: 4, b: 4 } });

// ---------------------------------------------------------------- core
const plankA = { ...bodyLine([32, 122], 107), head: 4, ...toes(), armN: { a: 2, b: 90 }, armF: { a: 0, b: 88 } };
const plankB = { ...bodyLine([32, 122], 106), head: 5, ...toes(), armN: { a: 2, b: 90 }, armF: { a: 0, b: 88 } };
const dbugLie = { hip: [104, 125], torso: -90 };
const dbugA = with_(dbugLie, { armN: { a: 180, b: 180 }, armF: { a: 179, b: 179 }, legN: { a: 180, b: 90, ft: 180 }, legF: { a: 178, b: 88, ft: 178 } });
const dbugB = with_(dbugLie, { armN: { a: -98, b: -98 }, armF: { a: 179, b: 179 }, legN: { a: 180, b: 90, ft: 180 }, legF: { a: 96, b: 96, ft: 170 } });
const hollowA = { hip: [104, 126], torso: -102, head: 8, legN: { a: 100, b: 100, ft: 160 }, legF: { a: 99, b: 99, ft: 159 }, armN: { a: -104, b: -104 }, armF: { a: -105, b: -105 } };
const hollowB = with_(hollowA, { torso: -104, legN: { a: 102, b: 102, ft: 162 }, legF: { a: 101, b: 101, ft: 161 } });
const spA = { hip: [86, 104], torso: 102, head: 0, legN: { to: [25, 127], ft: 90 }, legF: { to: [24, 120], ft: 90 }, armN: { a: 2, b: 90 }, armF: { a: 178, b: 178 } };
const spB = with_(spA, { hip: [86, 102], torso: 103 });
const ccBase = { hip: [100, 96.5], legN: { a: 0, b: -90, ft: -90 }, legF: { a: 1, b: -89, ft: -90 } };
const ccUp = with_(ccBase, { torso: 170, armN: { rel: [6, -6] }, armF: { rel: [5, -6] } });
const ccDown = with_(ccBase, { torso: 100, head: 20, armN: { rel: [13, 3] }, armF: { rel: [12, 3] } });
const hrDown = { hip: [97, 88], torso: 178, legN: { a: 4, b: 2, ft: 20 }, legF: { a: 2, b: 0, ft: 20 }, armN: { to: [100, 8] }, armF: { to: [98, 8] } };
const hrUp = { hip: [99, 86], torso: 190, legN: { a: 100, b: 12, ft: 90 }, legF: { a: 98, b: 10, ft: 90 }, armN: { to: [100, 8] }, armF: { to: [98, 8] } };

// gym machines
const leSeat = { hip: [84, 100], torso: 180 };
const leDown = with_(leSeat, { legN: { a: 90, b: 2, ft: 90 }, legF: { a: 89, b: 1, ft: 89 }, armN: { a: 20, b: 60 }, armF: { a: 18, b: 58 } });
const leUp = with_(leSeat, { legN: { a: 90, b: 84, ft: 176 }, legF: { a: 89, b: 83, ft: 175 }, armN: { a: 20, b: 60 }, armF: { a: 18, b: 58 } });
const lcSeat = { hip: [70, 98], torso: 186 };
const lcUp = with_(lcSeat, { legN: { a: 90, b: 90, ft: 176 }, legF: { a: 89, b: 89, ft: 175 }, armN: { a: 30, b: 70 }, armF: { a: 28, b: 68 } });
const lcDown = with_(lcSeat, { legN: { a: 90, b: -6, ft: 80 }, legF: { a: 89, b: -8, ft: 79 }, armN: { a: 30, b: 70 }, armF: { a: 28, b: 68 } });
const calfDown = { hip: [94, 64], torso: 180, legN: { to: [100, 126], ft: 78 }, legF: { to: [96, 126], ft: 78 }, armN: { rel: [4, -2] }, armF: { rel: [3, -2] } };
const calfUp = { hip: [96, 55], torso: 180, legN: { to: [103, 117], ft: 22 }, legF: { to: [99, 117], ft: 22 }, armN: { rel: [4, -2] }, armF: { rel: [3, -2] } };

// front view
const frontStand = { hip: [100, 66.6], torso: 180, legN: ft(110, 90), legF: ft(90, -90) };
const latDown = with_(frontStand, { armN: { a: 12, b: 8 }, armF: { a: -12, b: -8 } });
const latUp = with_(frontStand, { armN: { a: 88, b: 82 }, armF: { a: -88, b: -82 } });
const rdIn = with_(frontStand, { armN: { to: [96, 50], bend: -1 }, armF: { to: [104, 50], bend: 1 } });
const rdOut = with_(frontStand, { armN: { a: 92, b: 92 }, armF: { a: -92, b: -92 } });

// ---------------------------------------------------------------- figures
export const FIG = {
  // squat
  goblet_squat: move(kbHands(), goblet, REP('top', 'bot', 1.3, 1.0)),
  tempo_goblet_squat: move(kbHands(), goblet, TEMPO('top', 'bot', 4, 2, 0.8)),
  goblet_squat_15: move(kbHands(), goblet, ONE_HALF('top', 'bot', 'mid')),
  back_squat: move([{ type: 'plate', at: 'sh', off: [-6, 1], r: 11, layer: 'mid' }], { top: bsTop, bot: bsBot }, REP('top', 'bot', 1.4, 1.0)),
  hack_squat: move([{ type: 'line', a: [50, 136], b: [100, 22], w: 3 }, { type: 'line', a: [96, 132], b: [118, 112], w: 4 }, { type: 'platform', at: 'hip', angle: 196, len: 22, gap: 9, layer: 'back', off: [-4, -16] }], { top: hackTop, bot: hackBot }, REP('top', 'bot', 1.4, 1.0)),
  leg_press: move([{ type: 'poly', pts: [[40, 132], [86, 132], [80, 112], [54, 66], [44, 70], [58, 112]] }, { type: 'platform', at: 'footN', angle: 219, len: 16, gap: -6, layer: 'front' }, { type: 'line', a: [96, 132], b: [150, 60], w: 3 }], { top: lpUp, bot: lpDown }, [['top', 0.2, 0.4], ['bot', 1.4, 0.2], ['top', 1.0, 0.3]]),

  // lunges
  bw_reverse_lunge: move([], { top: lungeTop, bot: lungeBot }, REP('top', 'bot', 1.1, 0.9)),
  goblet_reverse_lunge: move(kbHands(), { top: with_(lungeTop, { armN: gobletTop.armN, armF: gobletTop.armF }), bot: with_(lungeBot, { armN: { a: 18, b: 150 }, armF: { a: 16, b: 148 } }) }, REP('top', 'bot', 1.1, 0.9)),
  bw_bss: move([couchBack], { top: with_(bssTop, { armN: hang, armF: hangF }), bot: with_(bssBot, { armN: { a: 10, b: 8 }, armF: { a: 8, b: 6 } }) }, REP('top', 'bot', 1.6, 0.9)),
  goblet_bss: move([couchBack, ...kbHands()], { top: with_(bssTop, { armN: { a: 18, b: 150 }, armF: { a: 16, b: 148 } }), bot: with_(bssBot, { armN: { a: 22, b: 145 }, armF: { a: 20, b: 143 } }) }, REP('top', 'bot', 1.5, 0.9)),
  bss_db: move([...bench(16, 46, 98), ...dbs], { top: with_(bssTop, { armN: hang, armF: hangF }), bot: with_(bssBot, { armN: { a: 8, b: 6 }, armF: { a: 6, b: 4 } }) }, REP('top', 'bot', 1.4, 0.9)),
  walking_lunge: move(dbs, { top: with_(walkTop, { armN: hang, armF: hangF }), bot: with_(walkBot, { armN: { a: 2, b: 2 }, armF: { a: 0, b: 0 } }) }, REP('top', 'bot', 1.1, 0.9)),
  leg_ext: move([...seat(56, 104, 46), back(58, 62, 104), { type: 'pad', at: 'footN', off: [4, -3], layer: 'front' }], { top: leDown, bot: leUp }, [['top', 0.2, 0.4], ['bot', 0.9, 1], ['top', 2.6, 0.2]]),
  leg_curl: move([...seat(44, 102, 40), back(46, 58, 102), { type: 'pad', at: 'footN', off: [-1, 6], layer: 'front' }, { type: 'pad', at: [102, 90], r: 5 }], { top: lcUp, bot: lcDown }, [['top', 0.2, 0.4], ['bot', 1.0, 1], ['top', 1.8, 0.2]]),
  calf_raise: move([{ type: 'rect', x: 100, y: 128, w: 40, h: 4, rx: 1 }, { type: 'pad', at: 'sh', off: [0, -6], r: 5, layer: 'front' }], { top: calfDown, bot: calfUp }, [['top', 0.2, 1], ['bot', 0.8, 1], ['top', 1.6, 0.2]]),

  // hinge
  kb_rdl: move(kbHands(), { top: rdlTop, bot: rdlBot }, REP('top', 'bot', 1.5, 1.0)),
  rdl: move(barHands(), { top: rdlTop, bot: rdlBot }, REP('top', 'bot', 1.6, 1.0)),
  trap_dl: move(barHands(), { top: trapTop, bot: trapBot }, [['bot', 0.2, 0.5], ['top', 1.2, 0.4], ['bot', 1.2, 0.2]], { thumb: 'bot' }),
  kb_sl_rdl: move(kbFar, { top: slTop, bot: slBot }, REP('top', 'bot', 1.6, 1.1)),
  kb_sl_rdl_tempo: move(kbFar, { top: slTop, bot: slBot }, TEMPO('top', 'bot', 3, 1, 1)),
  kb_swing: move(kbHands(), { hike: swingHike, top: swingTop }, [['hike', 0.55, 0.05], ['top', 0.45, 0.15]], { thumb: 'top' }),
  kb_swing_1h: move(kbNear, { hike: with_(swingHike, { armF: { a: -6, b: -20 } }), top: with_(swingTop, { armF: { a: 20, b: 60 } }) }, [['hike', 0.55, 0.05], ['top', 0.45, 0.15]], { thumb: 'top' }),
  swing_emom: move(kbHands(), { hike: swingHike, top: swingTop }, [['hike', 0.5, 0.05], ['top', 0.42, 0.12]], { thumb: 'top' }),
  glute_bridge: move([{ type: 'kb', at: 'hip', off: [0, -19], layer: 'front' }], { down: bridgeDown, up: bridgeUp }, [['down', 0.2, 0.3], ['up', 0.8, 1], ['down', 1.0, 0.2]]),
  sl_glute_bridge: move([], { down: with_(bridgeDown, { legF: { a: 120, b: 120, ft: 170 } }), up: with_(bridgeUp, { legF: { a: 104, b: 104, ft: 160 } }) }, [['down', 0.2, 0.3], ['up', 0.8, 1], ['down', 1.0, 0.2]]),
  sl_hip_thrust: move([benchBack], { down: with_(thrustDown, { legF: { a: 150, b: 90, ft: 180 } }), up: with_(thrustUp, { legF: { a: 150, b: 90, ft: 180 } }) }, [['down', 0.2, 0.3], ['up', 0.9, 1], ['down', 1.1, 0.2]]),
  hip_thrust: move([benchBack, { type: 'plate', at: 'hip', off: [2, -17], r: 13, layer: 'front' }], { down: thrustDown, up: thrustUp }, [['down', 0.2, 0.3], ['up', 0.9, 1], ['down', 1.1, 0.2]]),

  // push
  incline_pushup: move([couch(116, 44, 104)], INC, REP('up', 'down')),
  pushup: move([], PU, REP('up', 'down')),
  tempo_pushup: move([], PU, TEMPO('up', 'down', 3, 1, 0.8)),
  deficit_pushup: move([{ type: 'rect', x: 118, y: 124, w: 18, h: 8, rx: 1.5 }], DEF, REP('up', 'down', 1.4, 1.0)),
  archer_pushup: move([], { up: with_(PU.up, { armF: { a: 36, b: 36 } }), down: with_(PU.down, { armF: { a: 72, b: 72 } }) }, REP('up', 'down', 1.5, 1.0)),
  pike_pushup: move([], { up: pikeUp, down: pikeDown }, REP('up', 'down', 1.3, 1.0)),
  elev_pike_pushup: move([couch(24, 40, 100)], { up: epUp, down: epDown }, REP('up', 'down', 1.4, 1.0)),
  hk_kb_press: move([{ type: 'kb', at: 'handN', off: [-2, -6], flip: true, layer: 'nearHand' }], { rack: hkRack, top: hkTop }, [['rack', 0.2, 0.5], ['top', 1.0, 0.3], ['rack', 1.4, 0.2]], { box: TALL }),
  kb_press: move([{ type: 'kb', at: 'handN', off: [-2, -6], flip: true, layer: 'nearHand' }], { rack: stRack, top: stTop }, [['rack', 0.2, 0.5], ['top', 1.0, 0.3], ['rack', 1.4, 0.2]], { box: TALL }),
  db_ohp: move([...seat(76, 104, 30), back(78, 60, 104), ...dbs], { down: ohpDown, up: ohpUp }, REP('down', 'up', 1.0, 1.4)),
  bench: move([...bench(60, 76, 100), { type: 'plate', at: 'hands', r: 14, layer: 'front' }], { up: bpUp, down: bpDown }, REP('up', 'down', 1.5, 1.0)),
  incline_db: move([{ type: 'line', a: [106, 104], b: [56, 76], w: 7 }, ...seat(92, 104, 22), ...dbs], { up: incUp, down: incDown }, REP('up', 'down', 1.5, 1.0)),
  machine_press: move([...seat(66, 104, 30), back(68, 58, 104), { type: 'pad', at: 'handN', r: 3.5, layer: 'front' }], { back: mpBack, fwd: mpFwd }, REP('back', 'fwd', 1.0, 1.5)),
  kb_floor_press: move([{ type: 'kb', at: 'handN', off: [0, -2], flip: true, layer: 'nearHand' }], { down: fpDown, up: fpUp }, [['down', 0.2, 0.6], ['up', 1.0, 0.3], ['down', 1.6, 0.2]], { thumb: 'up' }),
  dips: move([{ type: 'rect', x: 106, y: 48, w: 4, h: 84, rx: 1 }, { type: 'pad', at: [100, 51], r: 3 }], { top: dipTop, bot: dipBot }, REP('top', 'bot', 1.5, 1.0), { box: TALL }),

  // pull
  kb_row: move([couch(46, 90, 104), ...kbNear], { down: rowDown, up: rowUp }, REP('down', 'up', 0.9, 1.4)),
  kb_row_tempo: move([couch(46, 90, 104), ...kbNear], { down: rowDown, up: rowUp }, [['down', 0.2, 0.4], ['up', 0.8, 2], ['down', 3, 0.3]]),
  kb_row_15: move([couch(46, 90, 104), ...kbNear], { down: rowDown, up: rowUp, mid: rowMid }, [['down', 0.2, 0.4], ['up', 0.9, 0.2], ['mid', 0.6, 0], ['up', 0.6, 0.2], ['down', 1.2, 0.3]]),
  kb_pullover: move(kbHands('front'), { up: poUp, down: poDown }, REP('up', 'down', 2, 1.2)),
  lat_pulldown: move([...seat(74, 104, 30), { type: 'pad', at: [112, 90], r: 5 }, { type: 'pulley', from: [91, -8], at: 'hands', layer: 'back' }], { up: pdUp, down: pdDown }, REP('up', 'down', 1.0, 1.6), { box: TALL }),
  pullup: move([{ type: 'line', a: [100, 8], b: [100, -14], w: 3 }, { type: 'pad', at: [99, 8], r: 3 }], { bot: puBot, top: puTop }, [['bot', 0.2, 0.5], ['top', 1.1, 0.3], ['bot', 1.6, 0.2]], { box: TALL, thumb: 'top', noFloor: true }),
  cable_row: move([...seat(48, 112, 40), { type: 'rect', x: 120, y: 96, w: 6, h: 36, rx: 1 }, { type: 'pulley', from: [140, 100], at: 'hands', layer: 'back' }], { fwd: crFwd, back: crBack }, REP('fwd', 'back', 1.0, 1.4)),
  cs_row: move([...seat(58, 104, 30), { type: 'rect', x: 92, y: 60, w: 6, h: 34, rx: 2 }, { type: 'rect', x: 93.5, y: 94, w: 3, h: 38, rx: 1 }, { type: 'pad', at: 'handN', r: 3.5, layer: 'front' }], { down: csDown, up: csUp }, REP('down', 'up', 0.9, 1.4)),
  face_pull: move([{ type: 'pulley', from: [176, 26], at: 'hands', layer: 'back' }, { type: 'rect', x: 172, y: 10, w: 8, h: 122, rx: 2 }], { start: faceStart, end: faceEnd }, REP('start', 'end', 1.0, 1.4)),
  rear_delt: move([{ type: 'pad', at: 'handN', r: 3.5, layer: 'front' }, { type: 'pad', at: 'handF', r: 3.5, layer: 'front' }], { in: rdIn, out: rdOut }, REP('in', 'out', 1.0, 1.6), { view: 'front' }),
  lat_raise: move(dbs, { down: latDown, up: latUp }, REP('down', 'up', 1.0, 1.6), { view: 'front' }),

  // arms
  kb_curl: move(kbHands('front'), { down: curlDown, up: curlUp }, REP('down', 'up', 0.9, 2.0)),
  db_curl: move(dbs, { down: curlDown, up: curlUp }, REP('down', 'up', 0.9, 2.0)),
  hammer_curl: move(dbs, { down: curlDown, up: curlUp }, REP('down', 'up', 0.9, 2.0)),
  kb_oh_ext: move([{ type: 'kb', at: 'hands', off: [0, -2], flip: true, layer: 'back' }], { up: extUp, down: extDown }, REP('up', 'down', 1.6, 1.0), { box: TALL }),
  oh_triceps: move([{ type: 'pulley', from: [26, 120], at: 'hands', layer: 'back' }, { type: 'rect', x: 18, y: 20, w: 8, h: 112, rx: 2 }], { up: ocUp, down: ocDown }, REP('up', 'down', 1.6, 1.0)),
  pushdown: move([{ type: 'pulley', from: [126, 10], at: 'hands', layer: 'back' }, { type: 'rect', x: 130, y: 4, w: 8, h: 128, rx: 2 }], { up: pdnUp, down: pdnDown }, REP('up', 'down', 0.9, 1.6)),

  // core
  dead_bug: move([], { a: dbugA, b: dbugB }, [['a', 0.2, 0.4], ['b', 1.6, 0.5], ['a', 1.4, 0.3]]),
  hollow_hold: move([], { a: hollowA, b: hollowB }, BREATHE),
  plank: move([], { a: plankA, b: plankB }, BREATHE),
  rkc_plank: move([], { a: plankA, b: with_(plankB, { armN: { a: 4, b: 84 } }) }, [['a', 1, 0.2], ['b', 1, 0.2]]),
  side_plank: move([], { a: spA, b: spB }, BREATHE, { view: 'front' }),
  cable_crunch: move([{ type: 'pulley', from: [116, 6], at: 'hands', layer: 'back' }], { up: ccUp, down: ccDown }, REP('up', 'down', 1.0, 1.4)),
  hanging_raise: move([{ type: 'line', a: [100, 8], b: [100, -14], w: 3 }, { type: 'pad', at: [99, 8], r: 3 }], { down: hrDown, up: hrUp }, REP('down', 'up', 0.9, 1.6), { box: TALL, noFloor: true }),
};
