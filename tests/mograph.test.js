// The MoGraph layer (engine/src/engine/mograph.ts), its pure parts run under bun: every layout's count and
// rest place; an effect's delay staggered by WHERE a clone is (the centre lands first, a seeded spread, never index order);
// the state a pure function of t (any frame the same seeked cold as after a playthrough); coverflow's pose; the
// audio field's playhead holding what it wrote; a constellation's bake the same twice and its burst landing every label;
// a ribbon drawn on by its draw range; clones handed to a physics bake falling to the floor (Clones.drop). (The rendered strips are looked at, not checked here.)
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");
const PROBE = String.raw`
// a canvas stand-in: the labels' cards measure and draw text
class Ctx { constructor() { this.font = '10px x'; } measureText(s) { return { width: s.length * 6, actualBoundingBoxAscent: 7 }; } createLinearGradient() { return { addColorStop() {} }; } fillRect() {} strokeRect() {} fillText() {} }
globalThis.document = { createElement: () => ({ width: 1, height: 1, getContext: () => new Ctx() }) };
const { clone, fields, coverflow, Constellation, Ribbon } = await import('./src/engine/mograph.ts');
const THREE = await import('three');
const out = {};
out.counts = Object.fromEntries(['grid', 'radial', 'spiral', 'spline', 'surface', 'ring', 'fan', 'stack'].map((l) => [l, clone({ layout: l, n: 12 }).n]));
out.rings = [clone({ layout: 'rings', rings: 3 }).n, clone({ layout: 'rings', rings: 3, gap: 1 }).n];
// the build: from the centre, eased by distance; a 7x7 grid
const g = clone({ layout: 'grid', n: 49, cols: 7, pitch: 1 }).effect(fields.all(), { pos: [0, -2, 0], invert: true, delay: { at: 1, dur: 0.4, from: 'center', span: 1 } });
const landed = (t) => g.at(t).map((s) => s.p[1] > -1e-6);
const firstAt = g.list.map((c) => { for (let t = 1; t < 3; t += 0.01) if (g.at(t)[c.i].p[1] > -1e-3) return t; return 9; });
out.centreFirst = firstAt[24] < Math.min(...firstAt.filter((_, i) => i !== 24));
out.cornerLast = Math.max(...firstAt) === Math.max(firstAt[0], firstAt[6], firstAt[42], firstAt[48]) || Math.max(...firstAt) - Math.max(firstAt[0], firstAt[6], firstAt[42], firstAt[48]) < 0.12;
const ring1 = [16, 17, 18, 23, 25, 30, 31, 32].map((i) => firstAt[i]);
out.ringSpread = Math.max(...ring1) - Math.min(...ring1);
out.allLanded = landed(3).every(Boolean);
// pure in t: frame 1.5 read cold equals 1.5 read after a sweep of other frames
const cold = JSON.stringify(g.at(1.5));
for (let t = 0; t < 3; t += 0.07) g.at(t);
out.seek = cold === JSON.stringify(g.at(1.5));
// coverflow: the focus card square-on and whole, a neighbour turned 45 degrees, pushed back and 0.9 its size
const cf = coverflow(clone({ layout: 'stack', n: 5 }), () => 2, 1).at(0);
out.cover = { focus: [cf[2].p, cf[2].r[1], cf[2].s[0]], next: [cf[3].p[0], cf[3].p[2], Math.round(cf[3].r[1] * 1000) / 1000, cf[3].s[0]] };
// the audio field's playhead: a clone is silent until the head passes it, then holds the level at that second
const level = (t) => (t < 1.2 ? 0.2 : 0.9);
const wave = clone({ layout: 'grid', cols: 3, rows: 1, n: 3, pitch: 1 }).effect(fields.audio(level, { writeAxis: 0, origin: -1, t0: 1, speed: 1 }), { scale: [1, 11, 1] });
out.audio = [0.5, 1.5, 3.5].map((t) => wave.at(t).map((s) => Math.round(s.s[1] * 100) / 100));
// a constellation: the same bake twice, every label off the hub after its burst, none before it
const mk = () => new Constellation(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], { at: 1, family: 'x', seed: 4, box: [1, 2, 1] });
const c1 = mk(), c2 = mk();
out.bake = JSON.stringify(c1.clones.at(4)) === JSON.stringify(c2.clones.at(4));
out.burst = [c1.clones.at(0.9).every((s) => s.on === 0), c1.clones.at(4).every((s) => s.on === 1 && Math.hypot(...s.p) > 0.2)];
out.box = Math.max(...c1.clones.at(6).map((s) => Math.abs(s.p[1])));
// a ribbon drawn on: the draw range follows the share revealed
const rb = new Ribbon([[0, 0, 0], [1, 1, 0], [2, 0, 1]], new THREE.MeshBasicMaterial(), { segments: 100 });
rb.reveal(0.25, 0.75);
out.ribbon = [rb.mesh.geometry.drawRange.start, rb.mesh.geometry.drawRange.count, rb.mesh.geometry.index.count];
// the physics hook: the clones handed to a rigid-body bake fall from where they stood, onto the floor
const { physicsBake } = await import('./src/engine/physics.ts');
const pile = clone({ layout: 'grid', n: 4, cols: 2, pitch: 1.2 }).effect(fields.all(), { pos: [0, 3, 0] });
const bake = await physicsBake({ bodies: pile.bodies(0, [0.4, 0.4, 0.4]), seconds: 2 });
pile.drop(bake, 1);
out.drop = [pile.at(0.5)[0].p[1], pile.at(1)[0].p[1], Math.round(pile.at(3)[0].p[1] * 100) / 100];
console.log(JSON.stringify(out));
`;

test("mograph: layouts, a stagger by place, a pure state, coverflow, the audio playhead, the constellation bake and the ribbon's reveal", { skip: !(hasBun && hasEngine) && "needs bun and the engine's install" }, () => {
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout.trim().split("\n").pop());
  assert.deepEqual(o.counts, { grid: 12, radial: 12, spiral: 12, spline: 12, surface: 12, ring: 12, fan: 12, stack: 12 });
  assert.deepEqual(o.rings, [1 + 8 + 16, 1 + 16 + 32], "rings of 8k cubes; a gap leaves every other ring empty");
  assert.ok(o.centreFirst && o.cornerLast, "the build lands from the centre out to the corners");
  assert.ok(o.ringSpread > 0.01, `one ring's clones land apart (a seeded hand), not as one: ${o.ringSpread}`);
  assert.ok(o.allLanded);
  assert.ok(o.seek, "a frame read cold equals the same frame after a sweep: the state is a pure function of t");
  assert.deepEqual(o.cover.focus, [[0, 0, 0], 0, 1]);
  assert.deepEqual(o.cover.next, [0.95, -0.52, -0.785, 0.9]);
  assert.deepEqual(o.audio, [[1, 1, 1], [3, 1, 1], [3, 10, 10]], "silent before the head, then each bar holds the level of the second it was written");
  assert.ok(o.bake, "the d3 bake is the same twice");
  assert.deepEqual(o.burst, [true, true]);
  assert.ok(Math.abs(o.box - 2) < 1e-6, `the bake fits its box: ${o.box}`);
  assert.deepEqual(o.ribbon, [150, 300, 600]);
  assert.ok(o.drop[0] === 3 && Math.abs(o.drop[1] - 3) < 1e-3 && Math.abs(o.drop[2] - 0.4) < 0.05, `held at 3 until the drop, then at rest on the floor: ${o.drop}`);
});
