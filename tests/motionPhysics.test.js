// The film engine's motion language (engine/src/engine/motion.ts, util.ts keys, graphics/cam2d.ts): the EASE tokens by
// name and value, motion with weight (act, follow, impact, kick), keys and Cam2D paths that pass through
// their keys at speed, a camera's hits and handheld as noise with roll and zoom, a zoom whose
// destination keeps a straight screen path and a `far` jump and an arc. Their pure paths run under bun.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");
const PROBE = String.raw`
const U = await import('./src/engine/util.ts');
const { EASE, DUR, STAGGER, keys, act, follow, kick, impact, arc, spring, springV, springTime, hitPulse, drum, cadence, TWOS } = U;
const { Cam2D } = await import('./src/engine/graphics/cam2d.ts');
const { setMotionScene } = await import('./src/engine/motionlog.ts');
const { FPS, W, H } = await import('./src/format.ts');
const MOTION = (await import('./src/look.ts')).MOTION;
const out = {};
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const speed = (f, t, e = 1e-3) => (f(t + e) - f(t - e)) / (2 * e);

// ---- the tokens
const names = ['cam', 'dolly', 'contact', 'enter', 'enterSoft', 'snap', 'move', 'exit', 'drift', 'fall', 'throw', 'anticipate', 'pop', 'burst', 'whip'];
out.ease = {
  names: names.filter((n) => !(n in EASE)),
  ends: names.map((n) => [n, r4(EASE[n](0)), r4(EASE[n](1))]).filter(([, a, b]) => a !== 0 || b !== 1).map(([n]) => n),
  enterHalf: r4(EASE.enter(0.5)), snapHalf: r4(EASE.snap(0.5)), drift: r4(EASE.drift(0.3)), fall: r4(EASE.fall(0.5)),
  anticMin: r4(Math.min(...Array.from({ length: 101 }, (_, i) => EASE.anticipate(i / 100)))),
  popMax: r4(Math.max(...Array.from({ length: 101 }, (_, i) => EASE.pop(i / 100)))),
  throwMono: Array.from({ length: 100 }, (_, i) => EASE.throw((i + 1) / 100) >= EASE.throw(i / 100)).every(Boolean),
  enterFirstFrame: r4(EASE.enter(1 / (0.25 * FPS))), snapFirstFrame: r4(EASE.snap(1 / (0.25 * FPS))),
  whip: { cut: r4(U.WHIP_CUT), atCut: r4(EASE.whip(U.WHIP_CUT)), fastest: r4(Array.from({ length: 461 }, (_, i) => i / 460).reduce((b, t) => (speed(EASE.whip, t, 1e-4) > speed(EASE.whip, b, 1e-4) ? t : b), 0.01)), early: r4(EASE.whip(4 / 23)), late: r4(EASE.whip(19 / 23)) },
  brandless: MOTION.pace === 1 && Object.values(MOTION.curves).every((c) => c === null), pace: DUR.move,
  stagger: [STAGGER.letter, STAGGER.word, STAGGER.item],
};

// ---- weight
const A = (t) => act(t, 1, 0.4);
const ts = Array.from({ length: 1201 }, (_, i) => 0.9 + i / 600);
const av = ts.map(A);
const jump = Math.max(...av.slice(1).map((v, i) => Math.abs(v - av[i])));
out.act = {
  before: A(0.5), min: r4(Math.min(...av)), peak: r4(Math.max(...av)), end: r4(A(2.9)),
  windFrames: Math.round(ts[av.indexOf(Math.min(...av))] * FPS - 1 * FPS),
  jump: r4(jump), vEnd: [r4(speed(A, 1.4 - 2e-3, 5e-4)), r4(speed(A, 1.4 + 2e-3, 5e-4))],
  noAntic: r4(Math.min(...ts.map((t) => act(t, 1, 0.4, { antic: 0 })))), noOver: r4(Math.max(...ts.map((t) => act(t, 1, 0.4, { over: 0 })))),
  firstReach: r4(ts.find((t, i) => av[i] >= 1) - 1), nan: av.some((v) => !Number.isFinite(v)),
};
out.follow = {
  before: follow(1 + 1 / FPS, 1, 0.4), startsAfter: r4(ts.find((t) => follow(t, 1, 0.4) > 0.001) - 1), end: r4(follow(2.9, 1, 0.4)),
  peak: r4(Math.max(...ts.map((t) => follow(t, 1, 0.4)))), leadPeak: r4(Math.max(...av)),
};
const ks = Array.from({ length: 200 }, (_, i) => 1 + i / (FPS * 8));
const im = ks.map((t) => impact(t, 1));
const mag = (k) => Math.hypot(k.shake[0], k.shake[1]);
const dirOf = (t0) => { let best = [0, 0], m = 0; for (let i = 0; i < 12; i++) { const k = impact(t0 + i / (FPS * 4), t0, { px: 20 }); if (mag(k) > m) { m = mag(k); best = k.shake; } } return Math.atan2(best[1], best[0]); };
out.impact = {
  idle: impact(0.5, 1), at: impact(1, 1), peak: r4(Math.max(...im.map(mag))), after4: r4(Math.max(...ks.filter((t) => t > 1 + 4 / FPS && t < 1 + 5 / FPS).map((t) => mag(impact(t, 1))))),
  after12: r4(Math.max(...ks.filter((t) => t > 1 + 12 / FPS).map((t) => mag(impact(t, 1))))),
  rollMax: r4(Math.max(...im.map((k) => Math.abs(k.roll))) * 180 / Math.PI), zoomMax: r4(Math.max(...im.map((k) => k.zoom))),
  twice: JSON.stringify(impact(1.05, 1)) === JSON.stringify(impact(1.05, 1)), dirs: [r4(dirOf(1)), r4(dirOf(2.3)), r4(dirOf(4.7))],
  px: r4(Math.max(...ks.map((t) => mag(impact(t, 1, { px: 24 }))))), forced: r4(Math.abs(kick(1.02, 1, { px: 10, dir: 0 }).y) / (Math.abs(kick(1.02, 1, { px: 10, dir: 0 }).x) + 1e-9)),
  kickBefore: kick(0.9, 1),
};

// the arc: a quadratic bezier bowed sideways
const a0 = [0, 0], b0 = [100, 0];
out.arc = {
  ends: [arc(0, a0, b0), arc(1, a0, b0)].map((p) => [r4(p.x), r4(p.y)]), mid: (({ x, y }) => [r4(x), r4(y)])(arc(0.5, a0, b0)),
  straight: (({ x, y }) => [r4(x), r4(y)])(arc(0.5, a0, b0, { bend: 0 })), other: arc(0.5, a0, b0, { bend: -0.25 }).y,
  orient: [r4(arc(0, a0, b0, { orient: true }).angle), r4(Math.atan2(-25, 50))], bank: [r4(arc(0, a0, b0, { bank: 0.3 }).angle), r4(arc(0.5, a0, b0, { bank: 0.3 }).angle), r4(arc(1, a0, b0, { bank: 0.3 }).angle)],
  clamped: [arc(-1, a0, b0).x, arc(2, a0, b0).x],
};

// a spring keeps the speed it has (v0), and v0 = 0 is the old spring
const old = (t, z, f) => { const w = 2 * Math.PI * f, wd = w * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + (z / Math.sqrt(1 - z * z)) * Math.sin(wd * t)); };
out.spring = {
  restDiff: r4(Math.max(...[0.05, 0.1, 0.2, 0.4, 0.8].map((t) => Math.abs(spring(t, 0.75, 2.2) - old(t, 0.75, 2.2))))),
  v0: [r4(spring(0, 0.75, 2.2, 3)), r4(springV(0, 0.75, 2.2, 3)), r4(speed((t) => spring(t, 0.75, 2.2, 3), 1e-5, 5e-6)), r4(speed((t) => spring(t, 1, 2.2, 3), 1e-5, 5e-6)), r4(springV(0, 1, 2.2, 3))],
  derivative: r4(Math.max(...[0.03, 0.1, 0.3].map((t) => Math.abs(speed((x) => spring(x, 0.7, 3, 2), t, 1e-5) - springV(t, 0.7, 3, 2))))),
  derivativeCritical: r4(Math.max(...[0.03, 0.1, 0.3].map((t) => Math.abs(speed((x) => spring(x, 1, 3, 2), t, 1e-5) - springV(t, 1, 3, 2))))),
  settled: r4(spring(2, 0.75, 2.2, 3)), before: spring(-1), pace: spring(0.05, 0.75, 2.2),
};

// ---- keys pass through
const sample = (fn, a, b, n) => Array.from({ length: n + 1 }, (_, i) => fn(a + ((b - a) * i) / n));
const three = [[0, 0], [1, 100], [2, 200], [3, 200]];
const v3 = (t) => keys(t, three);
const ramp = [[0, 0], [1, 100], [2, 200], [3, 300]], vr = (t) => keys(t, ramp), vs = sample((t) => speed(vr, t), 0.5, 2.5, 100);
out.keys = {
  atKey1: r4(speed(v3, 1)), atKey2: r4(speed(v3, 2, 1e-4)), rampKey2: r4(speed(vr, 2)), ends: [r4(speed(v3, 0.0005, 1e-4)), r4(speed(v3, 2.9995, 1e-4))],
  minInterior: r4(Math.min(...vs)), monotone: sample(v3, 0, 3, 600).every((v, i, a) => i === 0 || v >= a[i - 1] - 1e-9),
  hold: r4(speed((t) => keys(t, [[0, 0], [1, 100, undefined, true], [2, 200]]), 1, 1e-4)),
  reversal: [r4(speed((t) => keys(t, [[0, 0], [1, 100], [2, 0]]), 1, 1e-4)), r4(Math.max(...sample((t) => keys(t, [[0, 0], [1, 100], [2, 0]]), 0, 2, 400)))],
  eased: [r4(keys(0.5, [[0, 0], [1, 100, EASE.enter], [2, 200]])), r4(speed((t) => keys(t, [[0, 0], [1, 100, EASE.enter], [2, 200]]), 1, 1e-4))],
  one: keys(0.5, [[0, 5]]), none: keys(0.5, []), onTwo: r4(keys(0.5, [[0, 0], [1, 10]])),
  cadence: [cadence(0.0, 2), cadence(1 / FPS, 2), cadence(2 / FPS, 2) * FPS, r4(TWOS * FPS)],
};

// Cam2D on the same: a path of keys is one move, a key stops only when it is marked
setMotionScene('probe', 0, 100);
const cx = (t, cam) => cam.at(t).x;
const path = (extra) => new Cam2D([{ t: 0, x: 500, y: 900, z: 1 }, { t: 1, x: 700, y: 900, z: 1, move: 1, ...(extra[1] ?? {}) }, { t: 2, x: 900, y: 900, z: 1, move: 1, ...(extra[2] ?? {}) }, { t: 3, x: 1100, y: 900, z: 1, move: 1 }], { creep: 0 });
const camSpeed = (cam, t) => speed((u) => cx(u, cam), t, 1e-3);
const through = path({}), still = path({ 1: { still: true } }), held = path({ 1: { hold: true } });
out.cam = {
  through: [r4(camSpeed(through, 1)), r4(camSpeed(through, 2)), r4(Math.min(...sample((t) => camSpeed(through, t), 0.15, 2.85, 120)))],
  still: r4(camSpeed(still, 1 - 1e-3)), held: r4(camSpeed(held, 1)), ends: [r4(camSpeed(through, 1e-3)), r4(camSpeed(through, 3 - 1e-3))],
  endpoints: [r4(cx(0, through)), r4(cx(3, through))], mid: r4(cx(1, through)),
};

// ---- a push keeps its destination on a straight, never-growing screen path
const centre = [W / 2, H / 2];
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const dest = (z, from) => {
  const cam = new Cam2D([{ t: 0, ...from, z: 1 }, { t: 2, x: 640, y: 900, z, move: 2 }], { creep: 0 });
  const pts = sample((t) => cam.toScreen(t, [640, 900]), 0, 2, 120), d = pts.map((p) => dist(p, centre));
  const [p0, p1] = [pts[0], pts[pts.length - 1]], len = dist(p0, p1);
  const off = Math.max(...pts.map((p) => Math.abs((p1[0] - p0[0]) * (p0[1] - p[1]) - (p0[0] - p[0]) * (p1[1] - p0[1])) / (len || 1)));
  const grow = Math.max(...d.slice(1).map((v, i) => v - d[i]));
  return { z, travel: r4(len), bow: r4(len ? off / len : 0), grow: r4(grow), end: r4(d[d.length - 1]), start: r4(d[0]) };
};
out.push = [1.5, 2.7, 4, 10, 30].flatMap((z) => [dest(z, { x: 300, y: 500 }), dest(z, { x: 1100, y: 1700 })]);
out.pull = (() => {
  const cam = new Cam2D([{ t: 0, x: 640, y: 900, z: 10 }, { t: 2, x: 300, y: 500, z: 1, move: 2 }], { creep: 0 });
  const pts = sample((t) => cam.toScreen(t, [300, 500]), 0, 2, 120), d = pts.map((p) => dist(p, centre));
  return { start: r4(d[0]), end: r4(d[d.length - 1]), grow: r4(Math.max(...d.slice(1).map((v, i) => d[i] - v))), mono: d.every((v, i) => i === 0 || v <= d[i - 1] + 1e-6) };
})();
const far = new Cam2D([{ t: 0, x: 200, y: 300, z: 2 }, { t: 3, x: 3000, y: 2800, z: 2, move: 3, far: true }], { creep: 0 });
const farZ = sample((t) => far.at(t).z, 0, 3, 120);
out.far = { ends: [r4(far.at(0).x), r4(far.at(3).x), r4(far.at(3).y), r4(far.at(0).z), r4(far.at(3).z)], zmin: r4(Math.min(...farZ)), zmid: r4(far.at(1.5).z), sameZ: r4(Math.abs(farZ[0] - farZ[farZ.length - 1])) };
const plain = new Cam2D([{ t: 0, x: 200, y: 300, z: 2 }, { t: 3, x: 3000, y: 2800, z: 2, move: 3 }], { creep: 0 });
out.farPlainZ = r4(Math.min(...sample((t) => plain.at(t).z, 0, 3, 120)));
// bend: the move onto a key bows sideways, a share of the travel
const straight = new Cam2D([{ t: 0, x: 0, y: 0, z: 1 }, { t: 2, x: 400, y: 0, z: 1, move: 2 }], { creep: 0 });
const bent = new Cam2D([{ t: 0, x: 0, y: 0, z: 1 }, { t: 2, x: 400, y: 0, z: 1, move: 2, bend: 0.25 }], { creep: 0 });
out.bend = { straightMid: r4(Math.abs(straight.at(1).y)), mid: r4(Math.abs(bent.at(1).y)), ends: [r4(bent.at(0).y), r4(bent.at(2).y), r4(bent.at(2).x)], share: r4(Math.max(...sample((t) => Math.abs(bent.at(t).y), 0, 2, 100)) / 400) };

// ---- a hit is an impulse with a direction, roll and zoom; handheld is multi-octave with roll and zoom
const hit = new Cam2D([{ t: 0, x: 540, y: 960, z: 1 }], { creep: 0 }).shake(1, { px: 24, dir: 0 });
const twiceHit = hit.shake(1, { px: 24, dir: 0 });
const lens = sample((t) => hit.lensAt(t), 1, 1.5, 150);
out.hit = {
  idle: hit.lensAt(0.5), xMax: r4(Math.max(...lens.map((l) => Math.abs(l.x)))), yMax: r4(Math.max(...lens.map((l) => Math.abs(l.y)))),
  roll: r4(Math.max(...lens.map((l) => Math.abs(l.roll))) * 180 / Math.PI), zoom: r4(Math.max(...lens.map((l) => l.zoom))),
  same: twiceHit === hit && hit.lensAt(1.03).x === hit.lensAt(1.03).x,
  sine: (() => { const q = Array.from({ length: 40 }, (_, i) => hit.lensAt(1 + i / FPS / 2).x); let flips = 0; for (let i = 2; i < q.length; i++) if ((q[i] - q[i - 1]) * (q[i - 1] - q[i - 2]) < 0) flips++; return flips; })(),
};
const hand = new Cam2D([{ t: 0, x: 540, y: 960, z: 1 }], { creep: 0, drift: true });
const N = 900, T0 = 5;
const x = Array.from({ length: N }, (_, i) => hand.lensAt(T0 + i / FPS));
const rms = (a) => Math.sqrt(a.reduce((s, v) => s + (v - a.reduce((p, q) => p + q, 0) / a.length) ** 2, 0) / a.length);
// the power spectrum of x(t), Hann-windowed, and its slope between 0.5 and 6 Hz on log-log axes
const psd = (sig) => {
  const m = sig.reduce((a, b) => a + b, 0) / sig.length, w = sig.map((v, i) => (v - m) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (sig.length - 1))));
  const bins = [];
  for (let k = 8; k <= 200; k++) { let re = 0, im = 0; for (let i = 0; i < w.length; i++) { re += w[i] * Math.cos((2 * Math.PI * k * i) / w.length); im -= w[i] * Math.sin((2 * Math.PI * k * i) / w.length); } bins.push([(k * FPS) / w.length, re * re + im * im]); }
  return bins;
};
const slope = (sig) => {
  const p = psd(sig).filter(([f]) => f >= 0.5 && f <= 6).map(([f, v]) => [Math.log(f), Math.log(v + 1e-30)]);
  const mx = p.reduce((a, q) => a + q[0], 0) / p.length, my = p.reduce((a, q) => a + q[1], 0) / p.length;
  return p.reduce((a, q) => a + (q[0] - mx) * (q[1] - my), 0) / p.reduce((a, q) => a + (q[0] - mx) ** 2, 0);
};
out.hand = { slopeX: r4(slope(x.map((l) => l.x))), slopeY: r4(slope(x.map((l) => l.y))), rollRms: r4(rms(x.map((l) => l.roll)) * 180 / Math.PI), zoomRms: r4(rms(x.map((l) => l.zoom))), xRms: r4(rms(x.map((l) => l.x))), xMax: r4(Math.max(...x.map((l) => Math.abs(l.x)))) };
// the lag: moving, the frame trails the camera's own move
const moving = new Cam2D([{ t: 0, x: 500, y: 900, z: 1 }, { t: 2, x: 900, y: 900, z: 1, move: 2 }], { creep: 0, drift: { px: 12 } });
const still0 = new Cam2D([{ t: 0, x: 500, y: 900, z: 1 }], { creep: 0, drift: { px: 12 } });
out.lag = r4(moving.lensAt(1).x - moving.driftAt(1)[0]);
out.noDrift = new Cam2D([{ t: 0, x: 540, y: 960, z: 1 }], { creep: 0 }).lensAt(1);
// ---- the moves ported from claude-launchvideo
out.launch = {
  hit: [hitPulse(0.9, 1), hitPulse(1, 1), r4(hitPulse(1.033, 1)), r4(hitPulse(1.033 + 0.083, 1)), hitPulse(2, 1), hitPulse(1.5, 1, { attack: 0.1, tau: 1 }) > 0.5],
  hitPeak: r4(Math.max(...Array.from({ length: 400 }, (_, i) => hitPulse(1 + i / 4000, 1)))),
  hitMono: Array.from({ length: 60 }, (_, i) => hitPulse(1.033 + (i + 1) / 600, 1) <= hitPulse(1.033 + i / 600, 1) + 1e-9).every(Boolean),
  springHalf: [0.5, 0.97].map((s) => [springTime(0.75, 2.2, s), spring(springTime(0.75, 2.2, s), 0.75, 2.2)]).map(([a, b]) => [r4(a), r4(b)]),
  springPrev: [spring(springTime(0.6, 3, 0.5) - 0.01, 0.6, 3) < 0.5, spring(springTime(1.2, 3, 0.5) + 1e-6, 1.2, 3) >= 0.5],
  springBad: [springTime(0.75, 2.2, 0), springTime(0.75, 2.2, 1), springTime(0.75, 2.2, 1.5)],
  drum: [0, 1, 2, -3.5].map((i) => drum(i, 0)).map((d) => [r4(d.y), r4(d.squash), r4(d.alpha)]),
  drumHalf: [r4(drum(0, 0.5).y), r4(drum(1, 0.5).y)],
  drumBack: drum(8, 0).alpha,
};
console.log('JSON' + JSON.stringify(out));
`;

const needs = !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)";
const probe = (() => {
  let got = null;
  return () => {
    if (got) return got;
    const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
    const line = (r.stdout || "").split("\n").find((l) => l.startsWith("JSON"));
    assert.ok(line, `the probe ran: ${(r.stderr || "").slice(-1500)}${(r.stdout || "").slice(-500)}`);
    return (got = JSON.parse(line.slice(4)));
  };
})();
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what || ""}: ${a} is not within ${tol} of ${b}`);

test("hitPulse, springTime and drum (claude-launchvideo's hitPulse, spring timing and reel): a hit peaks one attack after its start and decays, a spring is placed by the time it reaches a share of its travel, items turn round a drum", { skip: needs }, () => {
  const L = probe().launch;
  assert.deepEqual(L.hit.slice(0, 2), [0, 0], "nothing before the hit, and none at its first instant");
  assert.equal(L.hit[2], 1, "the peak is one attack in");
  near(L.hit[3], Math.exp(-1), 0.002, "one tau after the peak it is 1/e");
  assert.equal(L.hit[4], 0, "gone after six taus");
  assert.equal(L.hit[5], true, "a slower hit has a longer attack");
  assert.equal(L.hitPeak, 1);
  assert.equal(L.hitMono, true, "it only falls after the peak");
  // (the time a spring reaches a share is where spring() has that share, and it is the first time)
  near(L.springHalf[0][1], 0.5, 0.002, "the half share");
  near(L.springHalf[1][1], 0.97, 0.002, "the landing share");
  assert.ok(L.springHalf[0][0] < L.springHalf[1][0], "pop before landing");
  assert.deepEqual(L.springPrev, [true, true], "just before it, the spring is short of the share, for an underdamped and a critically damped one");
  assert.deepEqual(L.springBad, [null, null, null]);
  // (the front item stands at the middle, full size; the next turns away round the drum; one behind the drum's side is not seen)
  assert.deepEqual(L.drum[0], [0, 1, 1]);
  assert.ok(L.drum[1][0] > 0 && L.drum[1][1] < 1 && L.drum[1][2] < L.drum[1][1], `the next item: ${L.drum[1]}`);
  assert.ok(L.drum[2][0] > L.drum[1][0], "further down for the second");
  assert.ok(L.drum[3][0] < 0, "an item before the front rises above it");
  assert.deepEqual(L.drumHalf, [-L.drumHalf[1], L.drumHalf[1]].map((v) => Math.round(v * 1e4) / 1e4), "half way between two items, they stand either side of the middle");
  assert.equal(L.drumBack, 0, "past the side of the drum nothing shows");
});

test("the EASE tokens: every name stays, each runs from 0 to 1; enter is out-cubic, snap out-expo, and the new drift, fall, throw and anticipate", { skip: needs }, () => {
  const { ease } = probe();
  assert.deepEqual(ease.names, [], "no token lost its name");
  assert.deepEqual(ease.ends, [], "every curve is 0 at 0 and 1 at 1");
  near(ease.enterHalf, 0.875, 1e-3, "EASE.enter is out-cubic: 1 - 0.5^3");
  near(ease.snapHalf, 1 - 2 ** -5, 1e-3, "EASE.snap is out-expo");
  near(ease.drift, 0.3, 1e-9, "EASE.drift is linear");
  near(ease.fall, 0.25, 1e-9, "EASE.fall is in-quad");
  near(ease.anticMin, -0.045, 0.006, "EASE.anticipate winds up 4.5% back first");
  near(ease.popMax, 1.06, 0.01, "EASE.pop is 6% over");
  near(ease.whip.cut, 15 / 23, 1e-4, "the whip's cut at 15 of 23 frames");
  near(ease.whip.fastest, ease.whip.cut, 0.01, "EASE.whip is fastest at its cut: the swap hides in the peak blur");
  near(ease.whip.atCut, 0.714, 0.002, "71% of the travel by the cut");
  assert.ok(ease.whip.early < 0.02 && ease.whip.late > 0.97, `a slow cubic ramp in, a short settle out (${ease.whip.early} at frame 4, ${ease.whip.late} at frame 19)`);
  assert.ok(ease.throwMono, "EASE.throw never goes back");
  assert.ok(ease.snapFirstFrame > 2 * ease.enterFirstFrame * 0.45 && ease.snapFirstFrame > ease.enterFirstFrame * 1.3, `out-expo takes more of a short move in its first frame (${ease.snapFirstFrame}) than out-cubic (${ease.enterFirstFrame})`);
  assert.ok(ease.brandless, "the engine as shipped has no brand motion: the house curves and pace 1");
  near(ease.pace, 0.35, 1e-9, "DUR.move at pace 1");
});

test("act: a wind-up, the move, an overshoot and a damped settle, with no jump and no jolt at the peak", { skip: needs }, () => {
  const { act } = probe();
  assert.equal(act.before, 0, "at rest before t0");
  near(act.min, -0.05, 0.002, "a 5% wind-up");
  assert.ok(act.windFrames >= 3 && act.windFrames <= 5, `the wind-up bottoms in 3-5 frames: ${act.windFrames}`);
  near(act.peak, 1.08, 0.002, "8% over");
  near(act.end, 1, 0.003, "settled");
  assert.ok(act.jump < 0.025, `no step: two samples 1/600 s apart differ by ${act.jump} (the action's own top speed, 12 a second, is 0.02; a step would be 0.05)`);
  near(act.vEnd[0], 0, 0.3, "the action reaches its peak at rest");
  near(act.vEnd[1], 0, 0.3, "and the settle starts from rest: no jolt");
  near(act.noAntic, 0, 1e-9, "antic 0: no wind-up");
  assert.ok(act.noOver <= 1.0001, `over 0: never past the mark (${act.noOver})`);
  assert.ok(act.firstReach > 0.2 && act.firstReach < 0.4, `it first reaches its mark inside the action: ${act.firstReach}`);
  assert.equal(act.nan, false);
});

test("follow and impact: a secondary travels 60% as far 2 frames later; a hit is an impulse along a direction of its own with roll and a zoom kick, gone in 12 frames", { skip: needs }, () => {
  const { follow, impact, arc, spring } = probe();
  assert.equal(follow.before, 0, "nothing within 2 frames of the leader");
  assert.ok(follow.startsAfter >= 2 / 30 - 1e-6, `starts 2 frames after: ${follow.startsAfter}`);
  near(follow.end, 0.6, 0.003, "60% of the travel");
  assert.ok(follow.peak > 0.6 && follow.peak < follow.leadPeak, `overshoots 12% of its own travel (${follow.peak}), the leader 8% of the whole`);
  assert.deepEqual([impact.idle.shake, impact.idle.zoom, impact.idle.roll], [[0, 0], 1, 0], "before the hit: the identity");
  assert.deepEqual(impact.kickBefore, { x: 0, y: 0, roll: 0, zoom: 1 });
  assert.ok(impact.peak >= 1.5 && impact.peak <= 4, `a 2-4 px kick: ${impact.peak}`);
  assert.ok(impact.after4 < impact.peak * 0.4, `down to a third in 4 frames: ${impact.after4}`);
  assert.ok(impact.after12 < 0.1, `gone in 12 frames: ${impact.after12}`);
  assert.ok(impact.rollMax > 0 && impact.rollMax <= 0.6, `a hair of roll, 0.6 degrees at most: ${impact.rollMax}`);
  assert.ok(impact.zoomMax > 1.01 && impact.zoomMax <= 1.02, `a 1.5% punch: ${impact.zoomMax}`);
  assert.ok(impact.twice, "pure in t");
  assert.ok(Math.abs(impact.dirs[0] - impact.dirs[1]) > 0.1 || Math.abs(impact.dirs[1] - impact.dirs[2]) > 0.1, `no two hits are one figure: ${impact.dirs}`);
  assert.ok(impact.px > 6 && impact.px <= 24, `px scales the kick: ${impact.px}`);
  // the arc: a path that deviates from the straight line by 12.5% of its travel, orients and banks
  assert.deepEqual(arc.ends, [[0, 0], [100, 0]]);
  assert.deepEqual(arc.mid, [50, -12.5], "its middle stands 12.5% of the travel off the straight line (the measure asks over 3%)");
  assert.deepEqual(arc.straight, [50, 0], "bend 0 is a straight slide");
  assert.equal(arc.other, 12.5, "negative bows the other way");
  assert.deepEqual(arc.orient, [arc.orient[1], arc.orient[1]], "oriented to face the way it goes");
  assert.deepEqual([arc.bank[0], arc.bank[2]], [0, 0], "no lean at either end");
  assert.ok(arc.bank[1] < -0.29 && arc.bank[1] > -0.31 || arc.bank[1] > 0.29 && arc.bank[1] < 0.31, `leans into the curve at its middle: ${arc.bank[1]}`);
  assert.deepEqual(arc.clamped, [0, 100], "progress is held to 0..1");
  // the spring takes a starting speed
  assert.ok(spring.restDiff < 1e-4, `v0 = 0 is the old spring: ${spring.restDiff}`);
  near(spring.v0[0], 0, 1e-9, "released at 0");
  near(spring.v0[1], 3, 1e-9, "springV at 0 is v0");
  near(spring.v0[2], 3, 0.05, "the numeric speed at 0 is v0, so a retarget never stops dead");
  near(spring.v0[3], 3, 0.05, "also critically damped");
  near(spring.v0[4], 3, 1e-9);
  assert.ok(spring.derivative < 1e-3 && spring.derivativeCritical < 1e-3, `springV is spring's derivative: ${spring.derivative}, ${spring.derivativeCritical}`);
  near(spring.settled, 1, 1e-3, "settles on 1");
  assert.equal(spring.before, 0);
});

test("keys and Cam2D: a path of keys is one move that passes its keys at speed; a key stops only when marked, at the ends and at a reversal", { skip: needs }, () => {
  const { keys, cam } = probe();
  near(keys.atKey1, 100, 2, "key 1 is passed at the speed of the segments either side (100 a second)");
  near(keys.atKey2, 0, 1, "a flat run after it stops it there");
  near(keys.rampKey2, 100, 2, "and a rising one passes it at 100 a second");
  assert.ok(keys.ends.every((v) => Math.abs(v) < 1), `the first and the last key are at rest: ${keys.ends}`);
  assert.ok(keys.minInterior > 50, `no stop-go-stop between the keys: the slowest interior speed is ${keys.minInterior}`);
  assert.ok(keys.monotone, "a monotone Hermite never goes back past a key");
  near(keys.hold, 0, 1, "a `hold` key stops");
  near(keys.reversal[0], 0, 1, "a reversal stops");
  assert.ok(keys.reversal[1] <= 100.0001, `and never overshoots its key: ${keys.reversal[1]}`);
  near(keys.eased[0], 87.5, 0.01, "a segment with an ease of its own is that curve, rest to rest");
  near(keys.eased[1], 0, 1);
  assert.equal(keys.one, 5);
  assert.equal(keys.none, 0);
  near(keys.onTwo, 5, 1e-6, "two keys: a smooth S, half way at half time");
  assert.deepEqual(keys.cadence.slice(0, 2), [0, 0], "cadence(t, 2): a drawing held two frames");
  near(keys.cadence[3], 2, 1e-9, "TWOS is two frames");
  assert.ok(cam.through[0] > 100 && cam.through[1] > 100, `Cam2D passes its interior keys at speed: ${cam.through.slice(0, 2)} px a second (a mean of 200)`);
  assert.ok(cam.through[2] > 80, `with no dip between them: ${cam.through[2]}`);
  near(cam.still, 0, 20, "a still key stops");
  near(cam.held, 0, 20, "a hold key stops");
  assert.ok(Math.abs(cam.ends[0]) < 40 && Math.abs(cam.ends[1]) < 40, `rest at the first and last key: ${cam.ends}`);
  assert.deepEqual([cam.endpoints[0], cam.endpoints[1], cam.mid], [500, 1100, 700], "every key is reached exactly");
});

test("Cam2D zoom: the destination keeps a straight screen path and never moves away from the centre, pushing in or pulling out; `far` pulls out and back; `bend` arcs", { skip: needs }, () => {
  const { push, pull, far, farPlainZ, bend } = probe();
  for (const p of push) {
    assert.ok(p.bow <= 0.05, `x${p.z}: the path is straight within 5% of its travel (${p.bow})`);
    assert.ok(p.grow <= 0.5, `x${p.z}: the destination's distance to the centre never grows (${p.grow} px)`);
    assert.ok(p.end < 1e-3, `x${p.z}: it arrives on the centre (${p.end})`);
  }
  assert.ok(pull.mono && pull.end < 1e-3 && pull.start > 0, `a pull back keeps it too: ${JSON.stringify(pull)}`);
  assert.deepEqual(far.ends, [200, 3000, 2800, 2, 2], "a far jump starts and ends where its keys say");
  assert.ok(far.zmin < 2 * 0.8 && far.zmid < 2 * 0.8, `it pulls out for the travel (${far.zmin}) and comes back (${far.sameZ} apart)`);
  assert.ok(farPlainZ >= 2 * 0.99, `a plain move at constant zoom keeps its zoom: ${farPlainZ}`);
  assert.equal(bend.straightMid, 0);
  assert.equal(bend.mid, 50, "a bend of 0.25 puts the middle 12.5% of the travel off the line (50 of 400)");
  assert.deepEqual(bend.ends, [0, 0, 400]);
  assert.ok(bend.share > 0.03, `the arc's deviation is over 3% of its travel: ${bend.share}`);
});

test("hits and handheld: a hit is a decaying impulse along its direction with roll and a zoom kick, one per time; the drift is multi-octave (a spectrum falling steeper than f^-1) with roll, zoom and lag", { skip: needs }, () => {
  const { hit, hand, lag, noDrift } = probe();
  assert.deepEqual(hit.idle, { x: 0, y: 0, roll: 0, zoom: 1 }, "a camera before its hit");
  assert.ok(hit.xMax > 12 && hit.xMax <= 24, `along its direction (x): up to its px: ${hit.xMax}`);
  assert.ok(hit.yMax < hit.xMax * 0.45, `and a little across: ${hit.yMax} against ${hit.xMax}`);
  assert.ok(hit.roll > 0.1 && hit.roll <= 0.6, `roll: ${hit.roll} degrees`);
  assert.ok(hit.zoom > 1.01 && hit.zoom <= 1.02, `a zoom kick: ${hit.zoom}`);
  assert.ok(hit.same, "one hit per time: calling shake again with it replaces it");
  assert.ok(hit.sine >= 2 && hit.sine <= 24, `it wobbles as it dies, shaped by noise (${hit.sine} direction changes in half a second)`);
  assert.ok(hand.slopeX < -1 && hand.slopeY < -1, `handheld's power falls steeper than f^-1 between 0.5 and 6 Hz: ${hand.slopeX}, ${hand.slopeY}`);
  assert.ok(hand.rollRms > 0 && hand.zoomRms > 0, `roll and zoom move too: ${hand.rollRms} degrees, ${hand.zoomRms}`);
  assert.ok(hand.xMax <= 12 * 1.0001 * 1.6, `inside the drift's px (and the lag's half): ${hand.xMax}`);
  assert.ok(Math.abs(lag) > 0.5 && Math.abs(lag) <= 6.001, `moving, the frame trails the camera by 0.06 s (at most half the drift's px): ${lag}`);
  assert.deepEqual(noDrift, { x: 0, y: 0, roll: 0, zoom: 1 }, "no drift, no hit: the identity");
});
