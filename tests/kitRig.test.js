// The kit's rig (engine/src/engine/graphics/rig.ts): a machine from data, so the drawing kit (example-drawing) draws
// any subject's own parts. Run under bun: malformed parts are dropped (never drawn wrong), a concave section extrudes
// on any axis, a part nested in another comes fully out when the assembly comes apart (and one below the parts that
// stay goes down), a group comes apart with weight (a gather, a throw past its mark, a settle) and lands home without
// passing through its seat, a gear in front of a big plate paints after it, a spin turns a part about its axis, a
// story's steps compose in the order they start (a stay holding, a spring compressing, a dial turning its needle, a
// tube holding what sits in its bore), repeated parts come as named copies, a casing is drawn as glass round what it
// holds (never a veil over it), a turn leaves its ghost, the drawing draws itself from the ground up (nothing before
// its time, each part's lines dashed on before its tone, whole once drawn), each sheet's accent stands off its ground,
// and a machine whose moves sweep a million points is still framed.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { hasBun, hasEngine } = require("./_fixtures");

const PROBE = String.raw`
globalThis.Path2D = class { addPath() {} rect() {} moveTo() {} lineTo() {} closePath() {} arc() {} };
const R = await import('./src/engine/graphics/rig.ts');
const k = await import('./src/engine/graphics/iso.ts');
const warns = []; console.warn = (m) => warns.push(String(m));
const out = {};
const spec = R.readRig({ parts: [
  { name: 'body', shape: 'tube', at: [0, 0, 0], r: 40, rIn: 30, length: 100 },
  { name: 'core', shape: 'cylinder', at: [0, 0, 0], r: 20, length: 120, group: 'core' },
  { name: 'gear', shape: 'gear', at: [0, 60, 50], axis: 'y', r: 30, teeth: 12, length: 6 },
  { name: 'nope', shape: 'blob', at: [0, 0, 0] },
  { name: 'flat', shape: 'box', at: [0, 0, 0], size: [10, 0, 10] },
], moves: [{ parts: ['gear'], spin: 1, at: 0 }, { parts: ['ghost'], by: [1, 0, 0] }], pipes: [{ from: 'body', to: 'gear' }, { from: 'body', to: 'ghost' }], apart: { axis: 'z', at: 0.5 } });
out.parts = spec.parts.map((p) => p.name);
out.dropped = warns.length;
out.moves = spec.moves.length; out.pipes = spec.pipes.length;
const strict = R.readRig({ parts: [
  { name: 'default-box', shape: 'box', at: [0, 0, 0] },
  { name: 'default-rod', shape: 'cylinder', at: [0, 0, 0], r: 4 },
  { name: 'real-face', shape: 'box', at: [0, 0, 0], size: [12, 20, 30] },
] }, undefined, true);
out.strictParts = strict.parts.map((p) => p.name);
const rig = new R.IsoRig(spec, { when: (w, share) => share * 10 });
// apart: the core clears the body it sits in
const pose = rig.poseOf(1, 1e4);
out.coreLift = pose.by[2];
// spin: a quarter turn at 0.25 s
const q = rig.poseOf(2, 0.25);
out.spin = Math.round((q.ops[0].a / Math.PI) * 100) / 100;
// a concave section on the y axis
const P = k.fitInto(rig.points(), [0, 0, 1080, 1920]);
const F = { o: [0, 0, 0], a: [0, 1, 0], u: [1, 0, 0], v: [0, 0, 1] };
const S = R.prismAlong(F, R.gearOutline(30, 12), 0, 6, P);
out.prism = [S.fill.length > 0, S.outline.length > 0, S.shades.filter(Boolean).length > 0];
out.teeth = R.gearOutline(30, 12).length;
// order: a thin plate behind (lower y) and a gear just past it in y overlap on screen: the gear paints after
const plate = { lo: [-80, -4, 0], hi: [80, 4, 120] }, gear = { lo: [-40, 4, 40], hi: [-20, 10, 60] };
const box = (b) => ({ ...b, mid: [(b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2, (b.lo[2] + b.hi[2]) / 2], size: [b.hi[0] - b.lo[0], b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]] });
const keys = k.paintKeys([box(gear), box(plate)], P);
out.order = keys[0] > keys[1];
out.depthWouldHide = k.depthOf(box(gear).mid, P) < k.depthOf(box(plate).mid, P);
// the same pair in an IsoList, by their boxes (a solid's paths carry its box): the gear paints after; with no boxes, by centre, before
const listed = (boxes) => { const L = new k.IsoList(P, {}), drawn = []; for (const [name, b] of [['gear', gear], ['plate', plate]]) L.add(box(b).mid, () => drawn.push(name), boxes ? { box: b } : {}); L.paint({ save() {}, restore() {} }); return drawn; };
out.list = { boxed: listed(true), centred: listed(false), slab: k.slabOf({ x: 0, y: 0, w: 10, d: 4, r: 1 }, 2, 3, P).box };
// both ways: with no plate under it, a group below the parts that stay goes down
const two = R.readRig({ base: false, parts: [
  { name: 'barrel', shape: 'tube', at: [0, 0, 20], r: 6, rIn: 4, length: 80 },
  { name: 'nose', shape: 'cone', at: [0, 0, 0], r: 2, r1: 6, length: 20, group: 'nose' },
], apart: { axis: 'z' } });
out.noseDown = new R.IsoRig(two, { when: () => 0 }).poseOf(1, 1e4).by[2] < 0;
// a working stroke repeats: out over its 1 s, a beat, home, a beat, again; it stops at home before a later move of its parts
const work = new R.IsoRig(R.readRig({ base: false, parts: [{ name: 'ram', shape: 'box', at: [0, 0, 0], size: [10, 10, 10] }, { name: 'arm', shape: 'box', at: [20, 0, 0], size: [10, 10, 10] }],
  moves: [{ parts: ['ram'], by: [0, 0, 10], at: 0, dur: 1 }, { parts: ['arm'], by: [10, 0, 0], at: 0, dur: 1 }, { parts: ['arm'], by: [0, 10, 0], at: 0.6, dur: 1 }] }), { when: (w, share) => share * 10 });
out.stroke = [0.5, 1.1, 1.75, 3.0, 3.6].map((t) => Math.round(work.stroke(0, t) * 100) / 100);
out.yields = [work.stroke(1, 3), work.stroke(1, 5.5)];
// labels: each beside its own part in the free space, never on drawing, never on another label, leaders never crossing
const lArea = [60, 340, 1020, 1136], free = () => 0, leftDrawn = (x0) => (x0 < 480 ? 1 : 0);
const pair = R.placeLabels([{ text: 'a', at: [500, 600], lit: false, side: 'left', w: 80 }, { text: 'b', at: [520, 640], lit: true, side: "left", w: 80 }], free, lArea, { h: 30 });
const lbox = (r) => (r.align === 'right' ? [r.x - 88, r.y - 25, r.x + 8, r.y + 9] : [r.x - 8, r.y - 25, r.x + 88, r.y + 9]);
const [la, lb] = pair.map(lbox);
out.placed = { n: pair.length, litFirst: pair[0].text === "b", apart: la[2] <= lb[0] || lb[2] <= la[0] || la[3] <= lb[1] || lb[3] <= la[1], near: pair.every((r) => Math.hypot(r.at[0] - r.x, r.at[1] - r.y) < 200) };
const away = R.placeLabels([{ text: 'c', at: [500, 600], lit: false, side: 'left', w: 80 }], leftDrawn, lArea, { h: 30 });
out.away = { align: away[0].align, clear: lbox(away[0])[0] >= 480 };
const reach = R.placeLabels([{ text: 'up', at: [400, 900], lit: false, side: 'left', w: 80 }, { text: 'low', at: [420, 1250], lit: false, side: 'left', w: 80 }, { text: 'lower', at: [430, 1330], lit: false, side: 'left', w: 80 }], free, lArea, { h: 30 });
out.far = R.placeLabels([{ text: 'far', at: [430, 1800], lit: false, side: 'left', w: 80 }, { text: 'lit', at: [600, 1800], lit: true, side: 'left', w: 80 }], free, lArea, { h: 30 }).map((r) => r.text);
out.reach = reach.map((r) => r.text);
// repeat: a ring of copies, named, each moved by a move naming the part; a fan a part like any other
const rep = R.readRig({ parts: [
  { name: 'hub', shape: 'fan', at: [0, 0, 0], r: 40, length: 10, teeth: 9 },
  { name: 'bolt', shape: 'cylinder', at: [30, 0, 0], r: 3, length: 5, repeat: { n: 4, around: [0, 0, 0] } },
  { name: 'longname', label: 'a very long label for one part', shape: 'sphere', at: [0, 0, 20], r: 5 },
], moves: [{ parts: ['bolt'], by: [0, 0, 5] }] });
out.repeat = rep.parts.map((p) => p.name);
out.ring = rep.parts.filter((p) => p.name.startsWith('bolt')).map((p) => p.at.map(Math.round).join(','));
out.moved = rep.moves[0].parts.length;
out.short = rep.parts.find((p) => p.name === 'longname').label;
out.fanPart = rep.parts.find((p) => p.name === 'hub').shape;
// weight: a group gathers toward its seat, runs past its mark, settles; and homes without passing through its seat
const ap = new R.IsoRig(R.readRig({ parts: [{ name: 'base', shape: 'box', at: [0, 0, 0], size: [20, 20, 20] }, { name: 'lid', shape: 'box', at: [0, 0, 20], size: [20, 20, 4], group: 'lid' }], apart: { axis: 'z', at: 0.1, closeWord: 'shut' } }), { when: (w, share) => (w === 'shut' ? 6 : share * 10) });
const sh = (t) => ap.share('lid', t);
out.weight = { gather: sh(1.08) < 0, past: Math.max(...Array.from({ length: 40 }, (_, i) => sh(1.2 + i * 0.05))) > 1.02, settled: Math.abs(sh(5.5) - 1) < 0.01, home: Array.from({ length: 80 }, (_, i) => sh(6 + i * 0.05)).every((v) => v >= 0), landed: sh(9.9) < 0.01 };
// the drawing draws itself: from the ground up, each part's lines before its tone, whole once drawn
const dr = new R.IsoRig(R.readRig({ parts: [{ name: 'top', shape: 'box', at: [0, 0, 40], size: [20, 20, 10] }, { name: 'foot', shape: 'box', at: [0, 0, 0], size: [40, 40, 40] }], pipes: [{ from: 'top', to: 'foot' }] }), { when: () => 0 });
const end = dr.drawOn(1, 2);
out.drawOn = { before: dr.pen(1, 0.99).line, footFirst: dr.pen(1, 1.1).line > dr.pen(0, 1.1).line, lineBeforeTone: dr.pen(1, 1.2).line > dr.pen(1, 1.2).fill, pipeAfter: dr.pen(0, end - 0.5, true).line <= dr.pen(0, end - 0.5).line, whole: [dr.pen(0, end), dr.pen(1, end), dr.pen(0, end, true)].every((p) => p.line === 1 && p.fill === 1) };
// a sheet's accent line stands 3:1 or more off its ground, whatever the channel's accent
const lum = (hex) => { const n = parseInt(hex.slice(1, 7), 16), ch = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * ch((n >> 16) & 255) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255); };
out.sheets = R.SHEETS.map((s) => { const T = R.sheetTones(s), a = lum(T.accentLine), g = lum(T.ground); return (Math.max(a, g) + 0.05) / (Math.min(a, g) + 0.05) >= 3; });
// a leader's spot: on what of a part shows (red), never on a pipe painted in front of it (black), toward its label
const W = 40, H = 20, img = new Uint8ClampedArray(W * H * 4);
const paint = (x0, x1, y0, y1, rgb) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) img.set([...rgb, 255], (y * W + x) * 4); };
paint(4, 36, 2, 18, [255, 0, 0]); paint(26, 32, 0, 20, [0, 0, 0]);
const right = R.visibleSpot(img, W, H, '#ff0000', 1, 3), left = R.visibleSpot(img, W, H, '#ff0000', -1, 3);
out.spot = { right: right && right[0] < 26, rightOn: right && right[0] > 15, left: left && left[0] < 10 && left[0] > 6, none: R.visibleSpot(img, W, H, '#00ff00', 1, 3) };
const mat = R.readRig({ parts: [{ name: 'a', shape: 'box', at: [0, 0, 0], size: [5, 5, 5], material: 'brass' }, { name: 'b', shape: 'box', at: [9, 0, 0], size: [5, 5, 5], material: 'cheese' }], pipes: [{ from: 'a', to: 'b', material: 'rubber' }] });
const pale = R.sheetTones('vellum');
out.material = { parts: mat.parts.map((p) => p.material), pipe: mat.pipes[0].material, brass: R.materialTones('brass', pale).body('hi').fill !== pale.body('hi').fill, accent: R.materialTones('brass', pale).line.lit === pale.line.lit, none: R.materialTones('', pale) === pale };
// a story: the key slides in and stays; the pin it lifts then turns with the plug about the plug's axis; the spring
// over the pin compresses; a dial turned on its own axis turns its needle, not its face; a stator sits in its frame's bore
const story = new R.IsoRig(R.readRig({ base: false, parts: [
  { name: 'plug', shape: 'cylinder', axis: 'x', at: [0, 0, 0], r: 6, length: 30 },
  { name: 'pin', shape: 'cylinder', at: [10, 0, 2], r: 1.5, length: 5 },
  { name: 'spring', shape: 'spring', at: [10, 0, 7], r: 1.2, length: 10 },
  { name: 'gauge', shape: 'cylinder', axis: 'x', at: [40, 0, 0], r: 10, length: 3, detail: ['ticks'] },
  { name: 'frame', shape: 'tube', at: [0, 30, 0], r: 20, rIn: 17, length: 40 },
  { name: 'stator', shape: 'tube', at: [0, 30, 5], r: 17, rIn: 10, length: 30 },
], moves: [
  { parts: ['pin', 'spring'], by: [0, 0, 3], at: 0, dur: 1, stay: true },
  { parts: ['plug', 'pin'], turn: 90, about: 'x', pivot: [0, 0, 0], at: 0.2, dur: 1, stay: true },
  { parts: ['gauge'], turn: 90, at: 0, dur: 1, stay: true },
] }), { when: (w, share) => share * 10 });
out.stay = [story.stroke(0, 0.5), story.stroke(0, 5), story.stroke(0, 9.9)].map((x) => Math.round(x * 100) / 100);
out.pinTurned = (() => { const q = story.poseOf(1, 9); let v = [10, 0, 2]; for (const t of q.ops) { if ('by' in t) v = v.map((c, i) => c + t.by[i]); else { const [x, y, z] = v.map((c, i) => c - t.o[i]); const c = Math.cos(t.a), s2 = Math.sin(t.a); v = [x + t.o[0], y * c - z * s2 + t.o[1], y * s2 + z * c + t.o[2]]; } } return v.map((c) => Math.round(c)); })();
out.squeeze = story.poseOf(2, 9).squeeze;
const g = story.poseOf(3, 9);
out.needle = [Math.round((g.needle / Math.PI) * 100) / 100, g.ops.length];
out.bore = story.holds.get(4) ?? [];
// what a canvas is asked to do: each fill and stroke with its alpha and dash
const rec = () => {
  const ev = [], stack = []; let a = 1, dash = '';
  const c = new Proxy({}, { get: (_t, key) => key === 'globalAlpha' ? a : (...args) => { if (key === 'fill') ev.push({ op: 'fill', a }); if (key === 'stroke') ev.push({ op: 'stroke', a, dash }); if (key === 'setLineDash') dash = args[0].join(','); if (key === 'save') stack.push([a, dash]); if (key === 'restore') [a, dash] = stack.pop() ?? [1, '']; if (key === 'createLinearGradient') return { addColorStop() {} }; }, set: (_t, key, v) => { if (key === 'globalAlpha') a = v; return true; } });
  return { c, ev };
};
const tones = R.sheetTones('vellum'), built = (rig) => { rig.build(k.fitInto(rig.points(), [0, 0, 1080, 1920]), tones); return rig; };
const cased = built(new R.IsoRig(R.readRig({ base: false, parts: [{ name: 'case', shape: 'box', at: [0, 0, 0], size: [60, 60, 60] }, { name: 'core', shape: 'cylinder', at: [0, 0, 10], r: 10, length: 30, material: 'brass' }] }), { when: () => 0 }));
const gl = rec(); cased.paint(gl.c, 0);
const solidAt = gl.ev.findIndex((e) => e.op === 'fill' && e.a === 1);
out.glass = { back: gl.ev.slice(0, solidAt).some((e) => e.op === 'fill' && e.a < 1), veil: gl.ev.slice(solidAt).some((e) => e.op === 'fill' && e.a < 1) };
const lever = (move) => { const r = built(new R.IsoRig(R.readRig({ base: false, parts: [{ name: 'post', shape: 'box', at: [0, 0, 0], size: [10, 10, 40] }, { name: 'arm', shape: 'box', at: [0, 0, 40], size: [80, 8, 8] }], moves: [move] }), { when: (w, share) => share * 10 })); const x = rec(); r.paint(x.c, 1); return x.ev.some((e) => e.op === 'stroke' && e.dash === '5,5'); };
out.ghost = { turn: lever({ parts: ['arm'], turn: 40, about: 'y', pivot: [0, 0, 44], at: 0, dur: 2, stay: true }), spin: lever({ parts: ['arm'], spin: 1, at: 0 }) };
// a busy machine's frame, and a million points fitted at once (spread into Math.min, they overflowed the stack)
const busy = R.readRig({ parts: Array.from({ length: 120 }, (_, i) => ({ name: 'p' + i, shape: 'box', at: [(i % 12) * 20, Math.floor(i / 12) * 20, 0], size: [10, 10, 10] })),
  moves: Array.from({ length: 8 }, (_, j) => ({ parts: ['p' + j], spin: 0.05, at: j * 0.1 })), pipes: Array.from({ length: 10 }, (_, j) => ({ from: 'p' + j, to: 'p' + (119 - j), via: [[50, 50, 40], [120, 90, 60], [200, 150, 40]] })) }, undefined, true);
const tryIt = (f) => { try { return f(); } catch (e) { return String(e); } };
out.busy = tryIt(() => new R.RigShot(busy, { when: (w, share) => share * 10, start: 0, top: 420, bottom: 1156, sheet: 'vellum' }).rig.screenBox('rest', false, false).every(Number.isFinite));
out.million = tryIt(() => k.fitProjection(Array.from({ length: 1200000 }, (_, i) => [i % 1000, (i * 7) % 1000, i % 300]), 1080, 1920).scale > 0);
console.log(JSON.stringify(out));
`;

let probed = null;
function probe() {
  if (probed) return probed;
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: path.join(__dirname, "..", "engine"), encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  probed = JSON.parse(String(r.stdout).trim().split("\n").pop());
  return probed;
}
const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 150000 };

test("readRig: malformed parts, and moves and pipes naming no part, are dropped with a warning", needs, () => {
  const o = probe();
  assert.deepEqual(o.parts, ["body", "core", "gear"]);
  assert.ok(o.dropped >= 4, "two parts, a move and a pipe");
  assert.deepEqual([o.moves, o.pipes], [1, 1]);
});

test("materials: a part or pipe keeps a known one (Anatomy's), drops an unknown one, and its tones keep the accent", needs, () => {
  assert.deepEqual(probe().material, { parts: ["brass", ""], pipe: "rubber", brass: true, accent: true, none: true });
});

test("readRig strict mode: missing dimensions cannot turn into default solids", needs, () => {
  assert.deepEqual(probe().strictParts, ["real-face"]);
});

test("coming apart: a part nested in another clears it; with no plate under it, one below the parts that stay goes down", needs, () => {
  const o = probe();
  assert.ok(o.coreLift >= 100, `the core (0..120) lifts past the body's top (100): ${o.coreLift}`);
  assert.equal(o.noseDown, true);
});

test("solids and motion: a gear is a concave prism on any axis; a spin turns its part about its axis", needs, () => {
  const o = probe();
  assert.deepEqual(o.prism, [true, true, true]);
  assert.equal(o.teeth, 60, "five knots a tooth");
  assert.equal(o.spin, 0.5, "a turn a second: half pi at 0.25 s");
});

test("a story's steps compose in order: a step that stays holds, a lifted pin turns with its plug about the plug's axis, a spring compresses, a dial's needle turns over its face, a tube holds what sits in its bore", needs, () => {
  const o = probe();
  assert.deepEqual(o.stay, [0.5, 1, 1], "out over its second, then held for good");
  assert.deepEqual(o.pinTurned, [10, -5, 0], "lifted to z 5, then a quarter turn about x through the origin");
  assert.equal(o.squeeze, 3, "pushed 3 along its axis: its far end stays");
  assert.deepEqual(o.needle, [0.5, 0], "a quarter turn of the needle, the face never moved");
  assert.deepEqual(o.bore, [5], "the stator in the frame's bore");
});

test("a working stroke repeats through the scene, so two moments differ, and yields to a later move of its parts", needs, () => {
  const o = probe();
  assert.deepEqual(o.stroke, [0.5, 1, 0.5, 0.5, 1], "out, held, home, out again, held again");
  assert.ok(o.yields[0] > 0 && o.yields[1] === 0, `the arm works, then rests for its next move: ${o.yields}`);
});

test("painter's order: a part past a plate along an axis paints after it, whatever their centres say", needs, () => {
  const o = probe();
  assert.equal(o.depthWouldHide, true, "the case centre depth gets wrong");
  assert.equal(o.order, true);
  assert.deepEqual(o.list.boxed, ["plate", "gear"], "an IsoList orders solids by their boxes");
  assert.deepEqual(o.list.centred, ["gear", "plate"], "by centre alone the plate would cover the gear");
  assert.deepEqual(o.list.slab, { lo: [0, 0, 2], hi: [10, 4, 5] }, "a slab's paths carry its world box");
});

test("labels", needs, () => {
  const o = probe();
  assert.deepEqual(o.placed, { n: 2, litFirst: true, apart: true, near: true }, "the lit label placed first, both beside their parts, never on one another");
  assert.deepEqual(o.away, { align: "left", clear: true }, "a label moves to the side where nothing is drawn");
  assert.deepEqual(o.reach, ["lower", "low", "up"], "parts below the type area are placed first, the farthest first");
  assert.deepEqual(o.far, ["lit", "far"], "every name is kept: one with no near place takes its least bad one, the lit one first");
});

test("a label's leader lands on what is seen of its own part: inset from its outline, toward its label, never on what stands in front", needs, () => {
  assert.deepEqual(probe().spot, { right: true, rightOn: true, left: true, none: null });
});

test("glass: a casing's body paints behind what it holds and only its edges in front, never a veil over it", needs, () => {
  assert.deepEqual(probe().glass, { back: true, veil: false });
});

test("a turn leaves its parts' dashed ghost where they stood, as a slide does; a spin, which never leaves its place, does not", needs, () => {
  assert.deepEqual(probe().ghost, { turn: true, spin: false });
});

test("a busy machine is framed, and a million points fit, without overflowing the stack", needs, () => {
  const o = probe();
  assert.equal(o.busy, true);
  assert.equal(o.million, true);
});

test("repeat and fan: copies named and moved together, a ring round its centre, labels cut at a word", needs, () => {
  const o = probe();
  assert.deepEqual(o.repeat, ["hub", "bolt", "bolt#2", "bolt#3", "bolt#4", "longname"]);
  assert.deepEqual(o.ring, ["30,0,0", "0,30,0", "-30,0,0", "0,-30,0"]);
  assert.equal(o.moved, 4);
  assert.ok(o.short.length <= 18 && "a very long label for one part".startsWith(o.short) && !o.short.endsWith(" "), o.short);
  assert.equal(o.fanPart, "fan");
});

test("weight: a group gathers, is thrown past its mark and settles; it lands home with a bounce, never through its seat", needs, () => {
  assert.deepEqual(probe().weight, { gather: true, past: true, settled: true, home: true, landed: true });
});

test("the drawing draws itself: nothing before its time, the foot before the top, lines before tone, a pipe after its parts, whole once drawn", needs, () => {
  assert.deepEqual(probe().drawOn, { before: 0, footFirst: true, lineBeforeTone: true, pipeAfter: true, whole: true });
});

test("every sheet's accent line stands 3:1 off its ground", needs, () => {
  assert.deepEqual(probe().sheets, [true, true, true]);
});
