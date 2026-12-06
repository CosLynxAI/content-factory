// The sticker kit (engine/src/engine/graphics/sticker.ts): slab stickers acting on their own rigs. Its motion presets are pure
// functions of film time that end exactly at rest, and a sticker drawn at a time is the same drawing however the film got
// there (seek-safe). Run under bun against a recording Canvas2D, Path2D and DOMMatrix stand-in (the pixels are looked at in
// the plates, not here).
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
const r3 = (v) => Math.round(v * 1000) / 1000;
class Path { constructor(d) { this.ops = d ? [d] : []; } addPath(p, m) { this.ops.push([p.ops, m ? m.v.map(r3) : null]); } }
globalThis.Path2D = Path;
globalThis.DOMMatrix = class { constructor(m = [1, 0, 0, 1, 0, 0]) { this.a = m[0]; this.b = m[1]; this.c = m[2]; this.d = m[3]; this.e = m[4]; this.f = m[5]; } get v() { return [this.a, this.b, this.c, this.d, this.e, this.f]; } };
const S = await import('./src/engine/graphics/sticker.ts');
let log = [];
const ser = (a) => a instanceof Path ? JSON.stringify(a.ops) : typeof a === 'number' ? r3(a) : a;
const ctx = () => new Proxy({ canvas: { width: 1080, height: 1920 } }, {
  get: (o, k) => k in o ? o[k] : (...a) => { log.push([String(k), ...a.map(ser), o.fillStyle, o.strokeStyle, r3(o.lineWidth ?? 0), r3(o.globalAlpha ?? 1)]); },
  set: (o, k, v) => { o[k] = v; return true; },
});
const out = {};

// every preset: finite throughout, at rest from at + dur on, hidden before an entry
const PRESETS = Object.keys(S.PRESET_DUR);
out.presets = PRESETS.map((preset) => {
  const m = { preset, at: 1, by: preset === 'toggle' ? [40, 0] : undefined };
  const end = 1 + S.PRESET_DUR[preset];
  const finite = Array.from({ length: 200 }, (_, i) => S.movePose(m, i * 0.02)).every((p) => Object.values(p).every(Number.isFinite));
  const at = (t) => JSON.stringify(Object.fromEntries(Object.entries(S.movePose(m, t)).map(([k, v]) => [k, r3(v) + 0])));
  return { preset, finite, rest: at(end), later: at(end + 7.3), before: S.movePose(m, 0.5) };
});

// a sticker of every kind of layer, drawn at a time: alone, after a run of earlier times, and after later ones (a seek back)
const lock = { x: 300, y: 400, size: 240, rig: [{ preset: 'pop', at: 0.2 }, { preset: 'wobble', at: 1 }], layers: [
  { pivot: [19, -6], rig: { preset: 'hinge', at: 0.9 }, shapes: [{ d: 'M-19 -4V-24A19 19 0 0 1 19 -24V-4', tube: 9, fill: 'grey', depth: 0.7 }] },
  { shapes: [{ d: S.stickerRect(-33, -10, 66, 50, 8), fill: 'main', depth: 1, shine: true }, { d: S.stickerEllipse(0, 9, 11, 13) }] },
  { rig: { preset: 'toggle', at: 1.2, by: [10, 0] }, shapes: [{ d: S.stickerPill(-20, 30, 40, 10), fill: 'grey', on: 'ok', depth: 1 }] },
] };
const icon = { x: 700, y: 900, size: 200, icon: 'bell', fill: 'gold', rig: [{ preset: 'fly', at: 0.4 }, { preset: 'ring', at: 1.1, pivot: [0, -40] }] };
const draw = (t) => { log = []; const c = ctx(); S.sticker(c, t, lock); S.sticker(c, t, icon); return JSON.stringify(log); };
const fresh = draw(1.37);
for (let t = 0; t < 1.37; t += 1 / 30) draw(t);
const after = draw(1.37);
for (let t = 3; t > 1.4; t -= 0.1) draw(t);
const back = draw(1.37);
out.seek = { same: fresh === after && fresh === back, calls: JSON.parse(fresh).length, differs: draw(1.5) !== fresh };
// at rest: the drawing a second after the last move is the drawing ten seconds after it
out.rest = draw(4) === draw(14);
// before its entry nothing of the sticker is drawn
log = []; S.sticker(ctx(), 0.1, { ...icon, rig: { preset: 'pop', at: 0.5 } }); out.hidden = log.filter((l) => l[0] === 'fill' || l[0] === 'stroke').length;

// a Lucide icon: its longest path is the body (with the slab), painted first
out.bell = S.stickerLayers({ icon: 'bell' })[0].shapes.map((s) => ({ long: s.d.length, depth: s.depth }));
try { S.stickerLayers({ icon: 'no-such-icon' }); out.unknown = ''; } catch (e) { out.unknown = e.message; }

// the wall: n slots in the box, never overlapping, cascading out from the middle
out.wall = ['grid', 'scatter'].map((mode) => S.stickerWall(7, [90, 300, 900, 1200], { mode, seed: 3, t0: 1, stagger: 0.1 }));

// flight: waits on its first key, lands on the last and stays there; a hop comes back to rest; spin sums the legs
const { flight } = await import('./src/engine/motion.ts');
const keys = [{ t: 1, at: [-100, 900] }, { t: 1.6, at: [540, 400], bend: 0.3, spin: 360 }, { t: 2.2, at: [800, 700], spin: -90, hop: 60 }];
const path = Array.from({ length: 300 }, (_, i) => flight(i / 60, keys));
out.flight = { before: flight(0.5, keys), mid: flight(1.3, keys), end: flight(4, keys), later: flight(9, keys), finite: path.every((p) => Object.values(p).every(Number.isFinite)),
  up: Math.min(...path.filter((_, i) => i / 60 > 2.2).map((p) => p.y)), settle: flight(1.6, keys.slice(0, 2)) };

// track: a sticker riding a followed point is the same drawing moved by the point's travel
const follow = { fps: 30, width: 400, height: 300, box: [0, 0, 1, 1], at: 0, drift: { fb: null, loop: 0 }, frames: Array.from({ length: 30 }, (_, i) => ({ at: [100 + i * 4, 150 - i * 2], held: false })) };
const m = { tex: null, w: 400, h: 300, name: 'clip' };
log = []; S.sticker(ctx(), 2, { ...icon, track: { follow, m, view: {}, ct: 0.5 } }); const rode = log;
log = []; S.sticker(ctx(), 2, icon); const still = log;
// (ride's one transform: the follow's similarity, its e and f the travel when the point neither turns nor grows)
const rideAt = rode.findIndex((l) => l[0] === 'transform');
out.track = { moved: rode[rideAt]?.slice(5, 7), same: JSON.stringify(rode.filter((l, k) => k !== rideAt && !['save', 'restore'].includes(l[0])).map((l) => l.slice(0, 2))) === JSON.stringify(still.filter((l) => !['save', 'restore'].includes(l[0])).map((l) => l.slice(0, 2))) };
console.log(JSON.stringify(out));
`;

let probed = null;
function probe() {
  if (probed) return probed;
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  probed = JSON.parse(String(r.stdout).trim().split("\n").pop());
  return probed;
}
const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 150000 };

test("every preset is finite and ends exactly at rest (a toggle thrown), and an entry is hidden before it starts", needs, () => {
  const { presets } = probe();
  assert.equal(presets.length, 9);
  for (const p of presets) {
    assert.ok(p.finite, `${p.preset}: a value is not finite`);
    assert.equal(p.rest, p.later, `${p.preset}: still moving after its duration`);
    const rest = JSON.parse(p.rest);
    if (p.preset === "toggle") assert.deepEqual(rest, { x: 40, y: 0, rot: 0, sx: 1, sy: 1, o: 1, on: 1 });
    else assert.deepEqual(rest, { x: 0, y: 0, rot: 0, sx: 1, sy: 1, o: 1, on: 0 }, `${p.preset}: not at rest`);
    if (["pop", "stack", "fly"].includes(p.preset)) assert.equal(p.before.o, 0, `${p.preset}: shown before its entry`);
  }
});

test("seek-safe: a sticker drawn at a time is the same drawing alone, after the times before it and after a seek back", needs, () => {
  const { seek, rest, hidden } = probe();
  assert.ok(seek.calls > 20, `${seek.calls} draw calls`);
  assert.ok(seek.same, "the drawing depends on what was drawn before");
  assert.ok(seek.differs, "a later time draws the same (nothing moves)");
  assert.ok(rest, "the drawing still changes after every move ended");
  assert.equal(hidden, 0, "a sticker is drawn before its entry");
});

test("sources: a Lucide icon's longest path is its body, painted first with the slab; an unknown icon is named", needs, () => {
  const { bell, unknown } = probe();
  assert.equal(bell[0].depth, 1);
  assert.ok(bell.slice(1).every((s) => s.long < bell[0].long && s.depth === 0));
  assert.match(unknown, /no Lucide icon "no-such-icon"/);
});

test("stickerWall: every slot inside its box, none overlapping, starts cascading out from the middle", needs, () => {
  for (const slots of probe().wall) {
    assert.equal(slots.length, 7);
    for (const s of slots) {
      assert.ok(s.x - s.size / 2 >= 90 - 1e-6 && s.x + s.size / 2 <= 990 + 1e-6 && s.y - s.size / 2 >= 300 - 1e-6 && s.y + s.size / 2 <= 1500 + 1e-6, `slot ${s.i} leaves the box`);
    }
    for (const a of slots) for (const b of slots) if (a.i < b.i) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= (a.size + b.size) / 2 - 1e-6 || Math.abs(a.x - b.x) >= (a.size + b.size) / 2 - 1e-6 || Math.abs(a.y - b.y) >= (a.size + b.size) / 2 - 1e-6, `slots ${a.i} and ${b.i} overlap`);
    const byAt = [...slots].sort((a, b) => a.at - b.at), mid = (s) => Math.hypot(s.x - 540, s.y - 900);
    assert.equal(byAt[0].at, 1);
    for (let k = 1; k < byAt.length; k++) assert.ok(mid(byAt[k]) >= mid(byAt[k - 1]) - 1e-6);
  }
});

test("flight: waits on its first key, arcs, lands on its last and rests there; a hop bounces back to rest; spins sum", needs, () => {
  const { flight: travel } = probe();
  assert.deepEqual([travel.before.x, travel.before.y, travel.before.rot], [-100, 900, 0]);
  assert.ok(travel.finite);
  assert.ok(Math.abs(travel.end.x - 800) < 1e-6 && Math.abs(travel.end.y - 700) < 1e-6 && Math.abs(travel.end.rot - 270) < 1e-6, JSON.stringify(travel.end));
  assert.deepEqual(travel.end, travel.later);
  assert.ok(travel.up < 700 - 30, "the hop leaves the ground");
  // a bend of 0.3 bows the first leg up off the straight line between its keys
  const line = 900 + ((travel.mid.x + 100) / 640) * -500;
  assert.ok(travel.mid.y < line - 20, `mid ${JSON.stringify(travel.mid)} is not above the chord`);
  // act's overshoot: just past the stop the default leg is beyond it along its curve
  assert.ok(travel.settle.x > 540, `no overshoot: ${travel.settle.x}`);
});

test("track: a sticker riding a followed point is the same drawing moved by the point's travel", needs, () => {
  const { track } = probe();
  assert.ok(track.same, "the ridden drawing differs from the sticker's own");
  // the point moved 15 frames: 60 px right, 30 up, through the identity view of a 400x300 clip in the frame
  assert.ok(track.moved[0] > 0 && track.moved[1] < 0, JSON.stringify(track.moved));
});
