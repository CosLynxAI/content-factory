// The engine's hand-offs (engine/src/engine/handoff.ts) and the 3D match shot (shots.ts matchShot): the keys that
// carry a carrier out of one scene and into the next at one spot, size and velocity, the pinned element's place,
// each side's measurement and its motion-log line, and the check that pairs the two sides of a cut and names a
// miss. Their pure paths run here under bun; one render proves the renderer reports a miss and writes the verdicts.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { tmp, hasBun, hasChrome, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
const warns = [];
console.warn = (m) => warns.push(String(m));
const THREE = await import('three');
const { Cam2D } = await import('./src/engine/graphics/cam2d.ts');
const { EASE } = await import('./src/engine/util.ts');
const HO = await import('./src/engine/handoff.ts');
const S = await import('./src/engine/shots.ts');
const ML = await import('./src/engine/motionlog.ts');
const r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : String(v));
const p2 = (p) => p.map(r2);
const throws = (fn) => { try { fn(); return ''; } catch (e) { return String(e.message); } };
const out = {};

// ---- the outgoing: two keys that bring the carrier onto the spot at the cut's speed
const h = { id: 'die>heat', t: 3, at: [540, 700], size: 240, v: [0, -1000], zv: 1.2, ratio: 1 };
const blk = [600, 640, 200, 230], mid = [700, 755], z = 240 / 230;
const rectOf = (cam, t, r) => { const a = cam.toScreen(t, [r[0], r[1]]), b = cam.toScreen(t, [r[0] + r[2], r[1] + r[3]]); return [a[0], a[1], b[0] - a[0], b[1] - a[1]]; };
const ex = HO.exitKeys(h, mid, z, { from: 1 });
const camOut = new Cam2D([{ t: 0, x: 540, y: 960, z: 1 }, ...ex]);
const seenOut = (t) => HO.spotOf(rectOf(camOut, t, blk));
const d = 1e-4, a0 = seenOut(3), a1 = seenOut(3 - d);
const flat = { ...h, zv: 0 }, exFlat = HO.exitKeys(flat, mid, z), camFlat = new Cam2D([{ t: 0, x: 540, y: 960, z: 1 }, ...exFlat]);
out.exit = {
  n: ex.length, times: ex.map((k) => r2(k.t)), moves: ex.map((k) => r2(k.move)), easeIsExit: ex[1].ease === EASE.exit,
  at: p2(a0.at), size: r2(a0.size), v: p2([(a0.at[0] - a1.at[0]) / d, (a0.at[1] - a1.at[1]) / d]), zv: r2(Math.log(a0.size / a1.size) / d),
  // (with no growth the first key stands exactly |v| dur / 6.93 back along v: 1,000 px/s over 0.33 s is 47.6 px)
  backFlat: p2(camFlat.toScreen(2.67, mid)), want: r2(700 + (1000 * 0.33) / (10 * Math.LN2)),
  // the last frame's step into the cut and the first frame's step out of it (30 fps)
  stepOut: r2(camFlat.toScreen(3 - 1 / 30, mid)[1] - 700),
  same: JSON.stringify(HO.exitKeys(h, mid, z, { from: 1 })) === JSON.stringify(ex),
  still: (() => { const k = HO.exitKeys({ id: 'm', t: 3, at: [540, 700], size: 240 }, mid, z); return [r2(k[0].x - k[1].x), r2(k[0].y - k[1].y), r2(k[0].z / k[1].z)]; })(),
  roll: (() => { const k = HO.exitKeys(h, mid, z, { r: 0.3 }), c = new Cam2D([{ t: 0, x: 540, y: 960, z: 1, r: 0.3 }, ...k]); const p = c.toScreen(3, mid), q = c.toScreen(3 - d, mid); return [p2(p), p2([(p[0] - q[0]) / d, (p[1] - q[1]) / d])]; })(),
};

// ---- the incoming: it opens on the spot at the size times the ratio and carries on at the same speed
ML.setMotionScene('heat', 3, 6);
const blk2 = [300, 500, 180, 200], mid2 = [390, 600];
const en = HO.entryKeys(h, mid2, 240 / 200, { x: 540, y: 960, z: 1 });
const camIn = new Cam2D(en);
ML.setMotionScene('');
const seenIn = (t) => HO.spotOf(rectOf(camIn, t, blk2));
const b0 = seenIn(3), b1 = seenIn(3 + d);
const flatIn = new Cam2D(HO.entryKeys(flat, mid2, 240 / 200));
const scaled = new Cam2D(HO.entryKeys({ ...h, v: [0, 0], zv: -5, ratio: 1.7 }, mid2, 240 / 200));
out.entry = {
  n: en.length, times: en.map((k) => r2(k.t)), easeIsSnap: en[1].ease === EASE.snap, rest: [r2(camIn.at(5).x), r2(camIn.at(5).y), r2(camIn.at(5).z)],
  at: p2(b0.at), size: r2(b0.size), v: p2([(b1.at[0] - b0.at[0]) / d, (b1.at[1] - b0.at[1]) / d]), zv: r2(Math.log(b1.size / b0.size) / d),
  stepIn: r2(700 - flatIn.toScreen(3 + 1 / 30, mid2)[1]),
  // a scale-through cut: it opens 1.7x and pulls back at 5/s, settling at 1.7 exp(-5 0.6 / 6.93)
  scaleOpen: r2(HO.spotOf(rectOf(scaled, 3, blk2)).size), scaleSettled: r2(HO.spotOf(rectOf(scaled, 3.6, blk2)).size / 240),
  matchLogged: warns.some((w) => w.includes('"k":"match"') && w.includes('"t":3') && w.includes('"scene":"heat"')),
  noRest: HO.entryKeys(h, mid2, 1.2).length, restAt: r2(HO.entryKeys(h, mid2, 1.2, { x: 0, y: 0, z: 1, t: 4.5, move: 0.5 })[2].t),
};

// ---- each side measured at the cut and logged once, then the two paired
const w0 = warns.length;
ML.setMotionScene('die', 0, 3);
const mOut = HO.measureHandoff(h, 'out', (t) => rectOf(camOut, t, blk));
HO.measureHandoff(h, 'out', (t) => rectOf(camOut, t, blk));
ML.setMotionScene('heat', 3, 6);
const mIn = HO.measureHandoff(h, 'in', (t) => rectOf(camIn, t, blk2));
ML.setMotionScene('');
const lines = warns.slice(w0).filter((w) => w.startsWith('motion: ') && w.includes('"k":"handoff"')).map((w) => w.slice(8));
const good = HO.checkHandoffs(lines);
out.logged = {
  lines: lines.length, outLine: JSON.parse(lines[0]), seen: [p2(mOut.at), r2(mOut.size), p2(mIn.at), r2(mIn.size)],
  verdict: good.map((v) => ({ id: v.id, ok: v.ok, gap: v.gap, size: v.size, turn: v.turn, speed: v.speed, scale: v.scale, scenes: [v.out.scene, v.in.scene], misses: v.misses })),
  line: HO.handoffLine(good[0]),
  again: JSON.stringify(HO.checkHandoffs(lines)) === JSON.stringify(good),
};

// ---- the check: one change at a time from a cut that meets
const side = (s, o = {}) => ({ k: 'handoff', id: o.id ?? 'a>b', side: s, t: o.t ?? 2, x: 540, y: 700, size: 240, vx: 0, vy: -1000, zv: 1.2, ratio: 1, scene: s === 'out' ? 'a' : 'b', ...o });
const check = (o = {}, i = {}, opt) => { const v = HO.checkHandoffs([side('out', o), side('in', i)], opt)[0]; return v ? { ok: v.ok, misses: v.misses } : null; };
const rot = (deg, k = 1) => { const a = (deg * Math.PI) / 180; return { vx: 1000 * k * Math.sin(a), vy: -1000 * k * Math.cos(a) }; };
out.check = {
  meets: check(),
  gap29: check({}, { x: 569 }), gap46: check({}, { x: 586 }),
  size108: check({}, { size: 259 }), size115: check({}, { size: 276 }),
  through: check({ ratio: 1.7 }, { ratio: 1.7, size: 408 }), throughFlat: check({ ratio: 1.7 }, { ratio: 1.7 }),
  turn15: check({}, rot(15)), turn30: check({}, rot(30)),
  speed085: check({}, { vy: -850 }), speed05: check({}, { vy: -500 }), speed13: check({}, { vy: -1300 }),
  oneRest: check({}, { vx: 0, vy: 0, zv: 1.2 }),
  nothing: check({ vy: 0, zv: 0, ratio: undefined }, { vy: 0, zv: 0, ratio: undefined }),
  match: check({ vy: 0, zv: 0 }, { vy: 0, zv: 0 }), matchOff: check({ vy: 0, zv: 0 }, { vy: 0, zv: 0, y: 760 }),
  scaleTurn: check({ zv: 2 }, { zv: -2 }), scaleHalf: check({ zv: 2 }, { zv: 1 }), scaleNear: check({ zv: 2 }, { zv: 2.2 }),
  creep: check({ zv: 0.03, vy: -20, ratio: 1 }, { zv: 0, vy: 0 }),
  overlay: HO.checkHandoffs([2, 4, 6].flatMap((t) => [side('out', { id: "c" + t, t, vy: 0, zv: 0, x: 510, y: 1128 + t }), side('in', { id: "c" + t, t, vy: 0, zv: 0, x: 510, y: 1128 + t })])),
  overlayTwo: HO.checkHandoffs([2, 4].flatMap((t) => [side('out', { id: "c" + t, t, vy: 0, zv: 0, ratio: undefined }), side('in', { id: "c" + t, t, vy: 0, zv: 0, ratio: undefined })])).map((v) => v.ok),
  overlayMoved: HO.checkHandoffs([2, 4, 6].flatMap((t) => [side('out', { id: "c" + t, t, vy: 0, zv: 0, y: 200 * t }), side('in', { id: "c" + t, t, vy: 0, zv: 0, y: 200 * t })])).map((v) => v.ok),
  lonely: HO.checkHandoffs([side('out')]).map((v) => v.misses), lonelyIn: HO.checkHandoffs([side('in')]).map((v) => v.misses),
  partial: HO.checkHandoffs([side('out')], { partial: true }).length,
  lost: check({}, { lost: true, why: 'its probe gave no shape at the cut', x: undefined, y: undefined, size: undefined }),
  zero: check({ size: 0 }, {}),
  twice: HO.checkHandoffs([side('out'), side('out', { x: 545 }), side('in')])[0].misses,
  twoTimes: check({}, { t: 2.1 }),
  ignored: HO.checkHandoffs([{ k: 'cam', t: 1 }, 'not json', '{"k":"handoff"}', null, 7, side('out', { id: 'x', side: 'up' })]).length,
  sorted: HO.checkHandoffs([side('out', { id: 'late', t: 5 }), side('in', { id: 'late', t: 5 }), side('out', { id: 'early', t: 1 }), side('in', { id: 'early', t: 1 })]).map((v) => v.id),
  okLine: HO.handoffLine(HO.checkHandoffs([side('out'), side('in')])[0]),
  missLine: HO.handoffLine(HO.checkHandoffs([side('out'), side('in', { x: 600 })])[0]),
};

// ---- edge cases: a missing or broken hand-off, a zero-size carrier, a probe that throws
const w1 = warns.length;
ML.setMotionScene('x', 0, 9);
HO.logHandoff(undefined, 'out', [1, 2], 3);
HO.logHandoff({ id: 'q', t: NaN, at: [0, 0], size: 1 }, 'out', [1, 2], 3);
HO.logHandoff(h, 'sideways', [1, 2], 3);
const silent = warns.length - w1;
HO.logHandoff(h, 'in', [NaN, 2], 3);
const lostLine = warns.slice(w1).find((w) => w.includes('"lost":true'));
const threw = HO.measureHandoff(h, 'out', () => { throw new Error('boom'); });
const none = HO.measureHandoff(h, 'out', () => null);
ML.setMotionScene('');
out.edges = {
  silent, lostLine: lostLine ? JSON.parse(lostLine.slice(8)) : null,
  threw: [threw.lost, threw.why], none: [none.lost, none.why], noHandoff: HO.measureHandoff(undefined, 'in', () => [0, 0, 1, 1]),
  exitNone: throws(() => HO.exitKeys(undefined, mid, 1)), exitZero: throws(() => HO.exitKeys({ ...h, size: 0 }, mid, 1)),
  exitNaN: throws(() => HO.exitKeys({ ...h, t: NaN }, mid, 1)), exitZoom: throws(() => HO.exitKeys(h, mid, 240 / 0)),
  exitFrom: throws(() => HO.exitKeys(h, mid, z, { from: 2.8 })), exitPoint: throws(() => HO.exitKeys(h, [NaN, 1], z)),
  entryRest: throws(() => HO.entryKeys(h, mid2, 1.2, { x: 0, y: 0, z: 1, t: 3.2 })), entryRatio: throws(() => HO.entryKeys({ ...h, ratio: 0 }, mid2, 1.2)),
  heldNone: throws(() => HO.heldAt(null, 3)),
};

// ---- the pinned element, a shape's spot, a hand-off read off a moving carrier
out.held = {
  at: HO.heldAt(h, 3).map(r2), later: HO.heldAt({ ...h, zv: 0 }, 3.1).map(r2), wide: HO.heldAt({ id: 'p', t: 3, at: [540, 700], size: 100 }, 9, { aspect: 2 }).map(r2),
  pinned: JSON.stringify(HO.heldAt({ id: 'p', t: 3, at: [540, 700], size: 100 }, 0)) === JSON.stringify(HO.heldAt({ id: 'p', t: 3, at: [540, 700], size: 100 }, 7)),
  nan: HO.heldAt(h, NaN).map(r2),
};
const fa = { at: [100, 200], ring: 30, box: [60, 150, 100, 120], poly: [], sheet: [0, 0], z: 1 };
out.spot = {
  rect: HO.spotOf([10, 20, 100, 50]), width: HO.spotOf([10, 20, 100, 50], 'width'), cut: HO.spotOf({ rect: [0, 0, 40, 80], center: [20, 40], segs: [], hull: [] }),
  ring: HO.spotOf(fa), box: HO.spotOf(fa, 'height'), spot: HO.spotOf({ at: [1, 2], size: 3 }),
  empty: [HO.spotOf(null), HO.spotOf(undefined), HO.spotOf([1, 2]), HO.spotOf([NaN, 0, 1, 1]), HO.spotOf({ at: [0, 0], size: -1 })],
  zeroRect: HO.spotOf([5, 5, 0, 0]),
};
const of = HO.handoffOf('a>b', 3, (t) => rectOf(camOut, t, blk), { ratio: 1 });
out.of = { at: p2(of.at), size: r2(of.size), v: p2(of.v), zv: r2(of.zv), ratio: of.ratio, none: HO.handoffOf('x', 3, () => null), nan: HO.handoffOf('x', NaN, () => [0, 0, 1, 1]) };

// ---- the 3D match shot: projected as Stage.look places the camera, the point lands on its spot at its size
const eye = new THREE.PerspectiveCamera(35, 1080 / 1920, 0.05, 2000);
const project = (s, p, size) => {
  eye.fov = s.fov; eye.updateProjectionMatrix(); eye.position.set(...s.pos); eye.up.set(Math.sin(s.roll), Math.cos(s.roll), 0); eye.lookAt(...s.at); eye.updateMatrixWorld();
  const px = (q) => { q.project(eye); return [(q.x * 0.5 + 0.5) * 1080, (0.5 - q.y * 0.5) * 1920]; };
  const right = new THREE.Vector3().setFromMatrixColumn(eye.matrixWorld, 0), c = new THREE.Vector3(...p);
  const a = px(c.clone().addScaledVector(right, -size / 2)), b = px(c.clone().addScaledVector(right, size / 2));
  return [...px(c.clone()), Math.hypot(b[0] - a[0], b[1] - a[1])].map((v) => Math.round(v * 1000) / 1000);
};
const cases = [
  [[1, 0.5, -2], [300, 700], { worldSize: 0.4, px: 250, dir: [0.3, -0.4, -1], roll: 0.1, fov: 30 }],
  [[0, 0, 0], [540, 960], { worldSize: 2, px: 900, dir: [0, 0, -1] }],
  [[-3, 2, 5], [880, 1500], { worldSize: 0.05, px: 40, dir: [1, 0.2, 0.1], roll: -0.4, fov: 60 }],
  [[0, 0, 0], [200, 400], { worldSize: 1, px: 300, dir: [0, -1, 0] }],
];
out.shot = {
  lands: cases.map(([w, s, o]) => project(S.matchShot(2, w, s, o), w, o.worldSize)), want: cases.map(([, s, o]) => [s[0], s[1], o.px]),
  spot: cases.map(([w, s, o]) => { const sp = HO.shotSpot(new S.Shots([S.matchShot(2, w, s, o)], { drift: 0, breathe: 0 }), 2, w, o.worldSize); return [r2(sp.at[0]), r2(sp.at[1]), r2(sp.size)]; }),
  passes: (() => { const s = S.matchShot(4, [0, 0, 0], [540, 960], { worldSize: 1, px: 100, dir: [0, 0, -1], move: 0.8, ease: 'snap' }); return [s.t, s.move, s.ease, s.fov, s.roll]; })(),
  dist: r2(Math.hypot(...S.matchShot(0, [0, 0, 0], [540, 960], { worldSize: 1, px: 1920, dir: [0, 0, -1], fov: 90 }).pos)),
  behind: HO.shotSpot(new S.Shots([{ t: 0, pos: [0, 0, 5], at: [0, 0, 0] }]), 0, [0, 0, 10], 1),
  bad: [throws(() => S.matchShot(0, [0, 0, 0], [540, 960], { worldSize: 0, px: 100, dir: [0, 0, -1] })), throws(() => S.matchShot(0, [0, 0, 0], [540, 960], { worldSize: 1, px: 100, dir: [0, 0, 0] })), throws(() => S.matchShot(NaN, [0, 0, 0], [540, 960], { worldSize: 1, px: 100, dir: [0, 0, -1] }))],
};
console.log(JSON.stringify(out));
`;

let probed = null;
/** The probe's results (run once; on Windows bun is often an npm .cmd shim: the bun.exe it launches, as the factory runs it). */
function probe() {
  if (probed) return probed;
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  probed = JSON.parse(String(r.stdout).trim().split("\n").pop());
  return probed;
}
const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 150000 };
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not within ${tol} of ${b}`);

test("exitKeys: the carrier crosses the cut's spot at its size, its velocity and its growth, on EASE.exit over the last 0.33 s", needs, () => {
  const { exit } = probe();
  assert.equal(exit.n, 2);
  assert.deepEqual(exit.times, [2.67, 3]);
  assert.deepEqual(exit.moves, [1.67, 0.33], "the first key reached from `from` (1 s) on EASE.move, the exit over 0.33 s");
  assert.equal(exit.easeIsExit, true);
  assert.deepEqual(exit.at, [540, 700]);
  near(exit.size, 240, 0.01, "its size on the cut frame is h.size");
  near(exit.v[0], 0, 2, "vx");
  near(exit.v[1], -1000, 15, "vy (a one-sided step: within 1.5%)");
  near(exit.zv, 1.2, 0.02, "zv");
  assert.deepEqual(exit.backFlat, [540, exit.want], "with no growth the exit starts |v| dur / 6.93 back along v (47.6 px)");
  assert.equal(exit.same, true, "the same hand-off gives the same keys");
  assert.deepEqual(exit.still, [0, 0, 1], "a hand-off at rest holds its framing over the exit");
  assert.deepEqual(exit.roll[0], [540, 700], "a rolled camera still lands the carrier on its spot");
  near(exit.roll[1][1], -1000, 15, "and at its velocity on screen");
});

test("entryKeys: the incoming opens on the spot at size x ratio, carries on at the same speed, brakes on EASE.snap and settles on its rest", needs, () => {
  const { entry, exit } = probe();
  assert.equal(entry.n, 3);
  assert.deepEqual(entry.times, [3, 3.6, 5], "the match on the cut, the settle 0.6 s on, the rest DUR.camera after it");
  assert.equal(entry.easeIsSnap, true);
  // (no handheld drift unless the shot asks for one, so no overscan: graphics/cam2d.ts OVERSCAN)
  assert.deepEqual(entry.rest, [540, 960, 1]);
  assert.deepEqual(entry.at, [540, 700]);
  near(entry.size, 240, 0.01, "ratio 1: the same size");
  near(entry.v[1], -1000, 15, "the same speed out of the cut");
  near(entry.v[0], 0, 2, "and the same direction");
  near(entry.zv, 1.2, 0.02, "growing at the same rate");
  // (the outgoing's last frame and the incoming's first move the carrier by nearly the same step: 24 and 28 px)
  near(entry.stepIn / exit.stepOut, 1, 0.25, `frame steps across the cut ${exit.stepOut} > ${entry.stepIn} px`);
  near(entry.scaleOpen, 408, 0.01, "a scale-through cut opens at 1.7x");
  near(entry.scaleSettled, 1.7 * Math.exp((-5 * 0.6) / (10 * Math.LN2)), 0.01, "and pulls back at 5/s as it settles");
  assert.equal(entry.matchLogged, true, "the incoming camera logs its match on the cut");
  assert.equal(entry.noRest, 2, "no rest: the camera stays where it settles");
  assert.equal(entry.restAt, 4.5, "a rest's own t is kept");
});

test("measureHandoff: each side logs one `handoff` line from its carrier at the cut, and a cut built from the keys meets", needs, () => {
  const { logged } = probe();
  assert.equal(logged.lines, 2, "one line a side, however often it is measured");
  const o = logged.outLine;
  assert.deepEqual([o.k, o.id, o.side, o.t, o.x, o.y, o.size, o.vx, o.zv, o.ratio, o.scene], ["handoff", "die>heat", "out", 3, 540, 700, 240, 0, 1.2, 1, "die"]);
  near(o.vy, -1000, 15, "its velocity");
  assert.deepEqual(logged.seen, [[540, 700], 240, [540, 700], 240]);
  const [v] = logged.verdict;
  assert.equal(v.ok, true, v.misses.join("; "));
  assert.deepEqual([v.gap, v.size, v.turn, v.scenes], [0, 1, 0, ["die", "heat"]]);
  near(v.speed, 1, 0.02, "speed ratio");
  near(v.scale, 1, 0.02, "scale speed ratio");
  assert.equal(logged.line, "", "a cut that meets reports nothing");
  assert.equal(logged.again, true, "the check is deterministic");
});

test("the check: centres within 30 px, size within 10% of the ratio, direction within 20 degrees, speed within 0.8-1.25x", needs, () => {
  const { check } = probe();
  assert.deepEqual(check.meets, { ok: true, misses: [] });
  assert.equal(check.gap29.ok, true);
  assert.deepEqual(check.gap46.misses, ["the centres are 46 px apart (at most 30): out [540, 700], in [586, 700]"]);
  assert.equal(check.size108.ok, true);
  assert.match(check.size115.misses.join(), /the incoming is 1\.15x the outgoing's size \(240 px > 276 px; the ratio is 1, within 10%\)/);
  assert.equal(check.through.ok, true, "a scale-through cut at its declared 1.7x meets");
  assert.match(check.throughFlat.misses.join(), /the incoming is 1x the outgoing's size .* the ratio is 1\.7/);
  assert.equal(check.turn15.ok, true);
  assert.deepEqual(check.turn30.misses, ["the motion turns 30 degrees across the cut (at most 20): out [0, -1000] px/s, in [500, -866] px/s"]);
  assert.equal(check.speed085.ok, true);
  assert.deepEqual(check.speed05.misses, ["the speed changes x0.5 across the cut (0.8-1.25): out 1000 px/s, in 500 px/s"]);
  assert.match(check.speed13.misses.join(), /x1\.3/);
  assert.match(check.oneRest.misses.join(), /the outgoing carrier moves at 1000 px\/s and the incoming one is at rest/);
});

test("the check: nothing carried, match cuts, the scale's speed, a creep at rest", needs, () => {
  const { check } = probe();
  assert.equal(check.nothing.ok, true, "both at rest on the spot is a match cut, with or without a declared ratio");
  assert.equal(check.match.ok, true, "both at rest with ratio 1 is a match cut");
  assert.deepEqual(check.overlay.map((v) => v.ok), [false, false, false], "the same spot at rest at 3 cuts is a fixed overlay, whatever ratio it declares");
  assert.equal(check.overlay[0].misses.length, 1);
  assert.match(check.overlay[0].misses[0], /^a fixed overlay: the carrier rests on the same spot \(\[510, 1130\], 240 px\) at 3 cuts \(2\.00 s, 4\.00 s, 6\.00 s\); an element that never moves carries nothing across a cut/);
  assert.deepEqual(check.overlayTwo, [true, true], "a pinned element held across 2 cuts still carries");
  assert.deepEqual(check.overlayMoved, [true, true, true], "match cuts on different spots are not an overlay");
  assert.match(check.matchOff.misses.join(), /60 px apart/, "a match cut still meets on its spot");
  assert.deepEqual(check.scaleTurn.misses, ["the scale turns at the cut: the outgoing pushes in (2/s), the incoming pulls back (-2/s)"]);
  assert.deepEqual(check.scaleHalf.misses, ["the scale speed changes across the cut (0.8-1.25x): out 2/s, in 1/s"]);
  assert.equal(check.scaleNear.ok, true);
  assert.equal(check.creep.ok, true, "a creep (20 px/s, 3%/s) is at rest");
});

test("the check: a side never logged, lost, of no size, logged twice or at another time is a miss; --only skips a lone side", needs, () => {
  const { check } = probe();
  assert.match(check.lonely[0].join(), /only the outgoing side was logged: the entry after the cut logs nothing for it/);
  assert.match(check.lonelyIn[0].join(), /only the incoming side was logged/);
  assert.equal(check.partial, 0, "a render of some entries does not report the side it did not load");
  assert.deepEqual(check.lost.misses, ["the incoming carrier is not on screen at the cut (its probe gave no shape at the cut)"]);
  assert.match(check.zero.misses.join(), /the outgoing carrier has no size at the cut/);
  assert.match(check.twice.join(), /the outgoing side was logged 2 times with different values/);
  assert.match(check.twoTimes.misses.join(), /the two sides declare different cuts \(2\.000 s, 2\.100 s\)/);
  assert.equal(check.ignored, 0, "other events, bad JSON and broken lines are not cuts");
  assert.deepEqual(check.sorted, ["early", "late"], "verdicts in film order");
  assert.equal(check.okLine, "");
  assert.equal(check.missLine, "handoff: a>b at 2.00s (a > b): the centres are 60 px apart (at most 30): out [540, 700], in [600, 700]");
});

test("edge cases: a missing or broken hand-off throws from the camera helpers and logs nothing; a lost carrier is logged as lost", needs, () => {
  const { edges } = probe();
  assert.equal(edges.silent, 0, "no hand-off, a NaN cut or an unknown side: no line, no throw");
  assert.deepEqual([edges.lostLine.k, edges.lostLine.side, edges.lostLine.lost, edges.lostLine.why], ["handoff", "in", true, "its spot is not finite"]);
  assert.deepEqual(edges.threw, [true, "its probe threw: boom"]);
  assert.deepEqual(edges.none, [true, "its probe gave no shape at the cut"]);
  assert.equal(edges.noHandoff, null);
  assert.match(edges.exitNone, /exitKeys: no hand-off \(declare a Handoff beside the cut/);
  assert.match(edges.exitZero, /needs an id, a finite t, at \[x, y\] and a size > 0/);
  assert.match(edges.exitNaN, /needs an id, a finite t/);
  assert.match(edges.exitZoom, /zoom Infinity for hand-off die>heat/);
  assert.match(edges.exitFrom, /from 2\.8 must come before the exit starts \(2\.670 s\)/);
  assert.match(edges.exitPoint, /sheet point/);
  assert.match(edges.entryRest, /rest arrives at 3\.2, before the settle ends \(3\.600 s\)/);
  assert.match(edges.entryRatio, /a ratio > 0/);
  assert.match(edges.heldNone, /heldAt: no hand-off/);
});

test("heldAt, spotOf, handoffOf: the pinned element's rect, any kit shape's spot, a record read off a moving carrier", needs, () => {
  const { held, spot, of } = probe();
  assert.deepEqual(held.at, [420, 580, 240, 240], "centred on the spot at its size on the cut");
  assert.deepEqual(held.later, [420, 480, 240, 240], "carried on by v (0.1 s at 1,000 px/s up)");
  assert.deepEqual(held.wide, [440, 650, 200, 100], "pinned (no v): the same rect at any time, aspect 2");
  assert.equal(held.pinned, true);
  assert.deepEqual(held.nan, held.at, "a time that is not finite is the cut");
  assert.deepEqual(spot.rect, { at: [60, 45], size: 50 }, "a rect: its centre and height");
  assert.deepEqual(spot.width, { at: [60, 45], size: 100 });
  assert.deepEqual(spot.cut, { at: [20, 40], size: 80 }, "a cutaway shape: its centre and its rect's height");
  assert.deepEqual(spot.ring, { at: [100, 200], size: 60 }, "a field anchor: its point and its ring's diameter");
  assert.deepEqual(spot.box, { at: [110, 210], size: 120 }, "or its box");
  assert.deepEqual(spot.spot, { at: [1, 2], size: 3 });
  assert.deepEqual(spot.empty, [null, null, null, null, null]);
  assert.deepEqual(spot.zeroRect, { at: [5, 5], size: 0 }, "a zero-size shape is a spot of size 0 (the check reports it)");
  assert.deepEqual([of.at, of.size, of.zv, of.ratio], [[540, 700], 240, 1.2, 1]);
  near(of.v[1], -1000, 15, "its velocity read off the camera");
  assert.equal(of.none, null);
  assert.equal(of.nan, null);
});

test("matchShot: the world point lands on its screen spot at px across, as Stage.look projects it; shotSpot reads it back", needs, () => {
  const { shot } = probe();
  shot.lands.forEach((got, i) => {
    near(got[0], shot.want[i][0], 0.01, `case ${i} x`);
    near(got[1], shot.want[i][1], 0.01, `case ${i} y`);
    near(got[2], shot.want[i][2], 0.01, `case ${i} size`);
  });
  assert.deepEqual(shot.spot, shot.want, "shotSpot measures what matchShot set (the probe of a 3D side)");
  assert.deepEqual(shot.passes, [4, 0.8, "snap", 35, 0], "move and ease pass through; fov 35 and roll 0 by default");
  near(shot.dist, 0.5, 0.001, "1 world unit over the frame's height at fov 90 stands half a unit back");
  assert.equal(shot.behind, null, "a point behind the camera has no spot");
  shot.bad.forEach((m) => assert.match(m, /matchShot: needs a finite t/));
});

// ---- the render reports a miss and writes the verdicts beside the film's motion events

/** A workspace whose timeline plays example-handoff's carried cut, then `second` (the cut back, wrong or right). */
function cutWorkspace(name, wrong) {
  const filmEngine = require("../lib/filmEngine");
  const ws = path.join(tmp(name), "agent-pdoom");
  filmEngine.prepareEngine(ws);
  filmEngine.writeEngineData(ws, { seconds: 4 });
  fs.writeFileSync(path.join(ws, "src/timeline.ts"), `import type { TimelineEntry } from './engine/engine';
import type { SceneClass } from './engine/scene';
import type { Lyrics } from './engine/lyrics';
import type { AudioData } from './engine/audio';
import type { Handoff } from './engine/handoff';
const modules = import.meta.glob<{ default: SceneClass }>('./scenes/*.ts');
const load = () => modules['./scenes/example-handoff.ts']!();
export function makeTimeline(_ly: Lyrics, au: AudioData): TimelineEntry[] {
  const h: Handoff = { id: 'die>heat', t: 2, at: [540, 700], size: 240, v: [0, -1000], zv: 1.2, ratio: 1 };
  return [
    { id: 'die', load, start: 0, end: h.t, params: { medium: 'die', out: h } },
    { id: 'heat', load, start: h.t, end: au.duration, params: { medium: 'heat', in: ${wrong ? "{ ...h, at: [610, 700], v: [500, -40] }" : "h"} } },
  ];
}
`);
  return ws;
}

test("the render pairs each cut's two sides: a carried cut reports nothing, a missed one a `handoff:` line, and the sidecar keeps the verdicts and each entry's scene file", { skip: !(hasBun && hasChrome && hasEngine) && "needs bun, Google Chrome, the engine's install (npm run engine:install)", timeout: 400000 }, async () => {
  const { runTree } = require("../lib/util/proc");
  const bun = require("../lib/opus").resolveBin("bun");
  const good = cutWorkspace("handoff-good", false);
  const g = await runTree(bun, ["scripts/render.ts", "stills", "--t", "1.95", "--samples", "1", "--out", "out/check"], { cwd: good, timeoutMs: 180000 });
  assert.equal(g.status, 0, String(g.out).slice(-1200));
  assert.doesNotMatch(g.out, /handoff:/, "a cut that meets reports nothing");

  const bad = cutWorkspace("handoff-bad", true);
  const b = await runTree(bun, ["scripts/render.ts", "video", "--samples", "1", "--from", "1.9", "--to", "2.1", "--out", "out/draft.mp4"], { cwd: bad, timeoutMs: 240000 });
  assert.equal(b.status, 0, String(b.out).slice(-1200));
  assert.match(b.out, /handoff: die>heat at 2\.00s \(die > heat\): the centres are 70 px apart \(at most 30\)[^\n]*the motion turns 85 degrees[^\n]*the speed changes x0\.5/);
  const side = JSON.parse(fs.readFileSync(path.join(bad, "out/draft.mp4.json"), "utf8"));
  assert.equal(side.handoffs.length, 1);
  const [v] = side.handoffs;
  assert.deepEqual([v.id, v.t, v.ok, v.gap, v.turn, v.speed, v.out.scene, v.in.scene], ["die>heat", 2, false, 70, 85, 0.5, "die", "heat"]);
  assert.equal(side.motionEvents.filter((e) => e.k === "handoff").length, 2, "both sides are in the motion events too");
  // (each entry's scene file, by the module whose class it played: no name of it in the timeline's literals)
  assert.deepEqual(side.timeline.map((e) => [e.id, e.scene]), [["die", "example-handoff.ts"], ["heat", "example-handoff.ts"]]);
});
