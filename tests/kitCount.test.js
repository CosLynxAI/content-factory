// The kit's counts (graphics/count.ts): units you can count, points that are the items flying from the dust or a
// unit grid into bars or places, and numbers as objects (a cut-out multiplying, a crowd with its share lit, a cut-out
// filled to its share of its own area, a stack leaving the frame). Its pure parts run here under bun against a Canvas2D stand-in that records
// rects, text boxes, arcs and images: the Hilbert order, a swarm's determinism and its landing on the word, each
// counted dot keeping its identity from drawUnits' grid into bars, the samplers' slots, the heap's slots, the
// crowd's lit share, a level true to the container's area and a stack's ride (the stills are looked at, not checked here).
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
import { Swarm, swarmBars, swarmAt, hilbert, unitSlots, drawUnits, heapSlots, multiply, crowd, alphaRows, levelAt, barOut } from './src/engine/graphics/index.ts';

const r2 = (v) => Math.round(v * 100) / 100;
// a canvas that fills rects and text (as its measured box: 0.55 em a character, 0.7 em tall) into an alpha mask
class Ctx {
  constructor(w = 1080, h = 1920) { this.canvas = { width: w, height: h }; this.font = '10px "x"'; this.tx = 0; this.ty = 0; this.boxes = []; this.arcs = []; this.globalAlpha = 1; this.fillStyle = '#fff'; }
  px() { return parseFloat(/([\d.]+)px/.exec(this.font)[1]); }
  measureText(s) { const px = this.px(); return { width: Array.from(s).length * px * 0.55, fontBoundingBoxAscent: px * 0.8, fontBoundingBoxDescent: px * 0.2 }; }
  translate(x, y) { this.tx += x; this.ty += y; }
  fillRect(x, y, w, h) { this.boxes.push([x + this.tx, y + this.ty, w, h]); }
  fillText(s, x, y) { const px = this.px(); this.boxes.push([x + this.tx, y + this.ty - px * 0.7, this.measureText(s).width, px * 0.7]); }
  arc(x, y) { this.arcs.push([r2(x + this.tx), r2(y + this.ty)]); }
  // (a picture with a span(v) is its own shape: each px row its opaque span, v 0 at its top)
  drawImage(img, x, y, w, h) { if (!img.span) return void this.boxes.push([x, y, w, h]); for (let j = 0; j < h; j++) { const [u0, u1] = img.span((j + 0.5) / h); this.boxes.push([x + u0 * w, y + j, (u1 - u0) * w, 1]); } }
  isPointInPath(shape, x, y) { return shape.inside(x, y); }
  getImageData(x0, y0, W, H) {
    const data = new Uint8ClampedArray(W * H * 4);
    for (const [x, y, w, h] of this.boxes) for (let j = Math.max(0, Math.floor(y)); j < Math.min(H, Math.ceil(y + h)); j++) for (let i = Math.max(0, Math.floor(x)); i < Math.min(W, Math.ceil(x + w)); i++) data[(j * W + i) * 4 + 3] = 255;
    return { data };
  }
  save() {} restore() {} beginPath() {} fill() {} stroke() {} strokeText() {} roundRect() {} moveTo() {} lineTo() {} closePath() {} setTransform() {} rotate() {} scale() {}
  getTransform() { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; }
}
globalThis.document = { createElement: () => { const cv = { width: 1, height: 1 }; cv.getContext = () => { const c = new Ctx(cv.width, cv.height); return c; }; return cv; } };
console.warn = () => {};
const out = {};
// (the points live in float32, as the GPU reads them: a slot is its float32 place)
const same = (a, b) => Math.fround(a[0]) === Math.fround(b[0]) && Math.fround(a[1]) === Math.fround(b[1]);

// the Hilbert curve of order 2: consecutive places are neighbouring cells
{
  const cells = [];
  for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) cells.push({ x, y, d: hilbert((x + 0.5) / 4, (y + 0.5) / 4, 2) });
  cells.sort((a, b) => a.d - b.d);
  out.hilbert = { order1: [[0.25, 0.25], [0.25, 0.75], [0.75, 0.75], [0.75, 0.25]].map(([u, v]) => hilbert(u, v, 1)), ds: cells.map((c) => c.d), steps: cells.slice(1).map((c, i) => Math.abs(c.x - cells[i].x) + Math.abs(c.y - cells[i].y)) };
}

// a swarm into 300 slots of 400 points, landing on t = 3
{
  const slots = Array.from({ length: 300 }, (_, i) => [300 + (i % 20) * 20, 800 + Math.floor(i / 20) * 20]);
  const make = (seed) => new Swarm([{ id: 'grid', at: 3, pts: slots }], { n: 400, seed, scatter: [0, 0, 1080, 1920] });
  const a = make(7), b = make(7), c = make(8);
  const at = (sw, t) => Array.from({ length: 400 }, (_, i) => sw.pos(i, t));
  out.pure = at(a, 2.4).every((p, i) => same(p, b.pos(i, 2.4))) && at(a, 1).every((p, i) => same(p, a.pos(i, 1)));
  out.seeded = at(a, 0).some((p, i) => !same(p, c.pos(i, 0)));
  // (landed: its flight done and on a slot)
  const onSlot = (t) => Array.from({ length: 400 }, (_, i) => a.points.state(i, t)).filter((q) => q.e >= 1 && slots.some((s) => same(q.p, s))).length;
  out.landing = { before: onSlot(3 - 0.16), on: onSlot(3), after: onSlot(4), state: [a.at(0), a.at(3)].map((s) => s && { form: s.form, k: r2(s.k) }) };
  // each slot taken once: the landed points are the slots, the rest still in the dust
  const landed = at(a, 3.5).filter((p) => slots.some((s) => same(p, s))).map(String);
  out.once = new Set(landed).size;
}

// counted dots: drawUnits' grid of 100, 18 lit, into two bars by index; the lit 18 fill the first bar
{
  const rect = [100, 300, 800, 820], o = { count: 100, key: '1 = 1%', keyAbove: true };
  const grid = unitSlots(rect, o), c = new Ctx();
  drawUnits(c, rect, 10, { ...o, shape: 'dot' });
  out.slots = { n: grid.pts.length, same: grid.pts.every((p, i) => same(p.map(r2), c.arcs[i])), size: r2(grid.size), cell: r2(grid.cell) };
  const bars = swarmBars([{ x: 150, w: 250, n: 18 }, { x: 600, w: 250, n: 82 }], 1700, 50);
  out.bars = { n: bars.pts.length, tops: bars.tops, size: r2(bars.size), rowsOf: [...new Set(bars.pts.slice(0, 18).map((p) => p[1]))].length };
  const sw = new Swarm([{ id: 'grid', at: undefined, ...grid }, { id: 'bars', at: 5, pair: 'index', ...bars }], { n: 100, lit: (i) => i < 18 });
  out.identity = { start: grid.pts.every((p, i) => same(sw.pos(i, 1), p)), end: bars.pts.every((p, i) => same(sw.pos(i, 5), p)), litInFirst: Array.from({ length: 18 }, (_, i) => sw.pos(i, 6)[0]).every((x) => x >= 150 && x <= 400) };
  out.solid = [1, 3.6, 5, 5.2].map((t) => r2(sw.solid(t, 'grid')));
}

// places: each place's dots round it, its count true
{
  const at = swarmAt([{ at: [300, 500], n: 40 }, { at: [800, 900], n: 10 }], 20);
  const mean = (ps) => ps.reduce((s, p) => [s[0] + p[0] / ps.length, s[1] + p[1] / ps.length], [0, 0]).map(r2);
  out.places = { n: at.pts.length, first: mean(at.pts.slice(0, 40)).map(Math.round), second: mean(at.pts.slice(40)).map(Math.round) };
}

// numbers as objects: the heap's slots, a cut-out multiplying on its steps, a crowd's lit share, a level by area, a stack's ride
{
  const heap = heapSlots(64, { aspect: 1.6, ar: 0.6 }), keys = new Set(heap.map((q) => q.x + ',' + q.y));
  const wide = (h) => Math.max(...h.map((q) => q.x)) - Math.min(...h.map((q) => q.x));
  out.heap = { n: heap.length, unique: keys.size, first: heap.slice(0, 2).map((q) => [r2(q.x), q.y]), wider: wide(heap) > wide(heapSlots(64, { aspect: 0.5, ar: 0.6 })) };
  const img = { width: 100, height: 60 }, rect = [90, 400, 840, 700], steps = [{ n: 1, at: undefined }, { n: 4, at: 2 }, { n: 16, at: 4 }];
  // (no cast shadow here: each copy is one drawImage, so the boxes count the copies)
  const run = (t) => { const c = new Ctx(); const r = multiply(c, img, rect, t, { steps, shadow: false }); return { n: r.n, drawn: c.boxes.length, box: r.box.map(Math.round) }; };
  out.multiply = [1, 2.1, 3, 6].map(run);
  // a crowd of 10, 2 lit: every copy drawn, then the other 8 drained (a silhouette drawn over each); the lit ones inside the rect
  const cimg = { width: 200, height: 100 }, crect = [0, 600, 1080, 900];
  const crun = (t) => { const c = new Ctx(); const r = crowd(c, cimg, crect, t, { n: 10, lit: 2, at: 0, litAt: 2, ink: '#000', shadow: false }); return { lit: r.lit, drawn: c.boxes.length, box: r.box }; };
  out.crowd = [1, 3].map(crun);
  // one lit: the hero, drawn last, the largest copy and the furthest forward; a 16-copy heap's last copy lies loose in front
  const hc = new Ctx(); crowd(hc, cimg, crect, 3, { n: 10, lit: 1, at: 0, litAt: 2, ink: '#000', shadow: false });
  const mc = new Ctx(); multiply(mc, img, rect, 6, { steps, shadow: false });
  const last = (b) => b.boxes[b.boxes.length - 1], foot = (q) => q[1] + q[3];
  out.hero = { widest: last(hc)[2] >= Math.max(...hc.boxes.map((q) => q[2])), front: foot(last(hc)) >= Math.max(...hc.boxes.map(foot)) - 1, looseFront: foot(last(mc)) >= Math.max(...mc.boxes.map(foot)) - 1 };
  // a rectangle fills evenly; a triangle standing on its base holds half its area in its lowest 29%
  const rect2 = { width: 200, height: 400, span: () => [0, 1] }, tri = { width: 200, height: 400, span: (v) => [0.5 - 0.5 * v, 0.5 + 0.5 * v] };
  const box = [100, 100, 200, 400], rows = (m) => alphaRows(m, 200, 400);
  out.level = { rows: r2(rows(rect2).reduce((s, v) => s + v, 0)), rect: Math.round(levelAt(rows(rect2), box, 0.5)), tri: Math.round(levelAt(rows(tri), box, 0.5)), full: levelAt(rows(tri), box, 1), none: levelAt(rows(tri), box, 0) };
  const bc = new Ctx();
  out.bar = [barOut(bc, [100, 200], 1700, 1800, 1, 9, 0, { color: '#000' }), barOut(bc, [400, 200], 1700, 5, 1, 9, 0, { color: '#000' }), barOut(bc, [700, 200], 1700, 1800, 1, -1, 0, { color: '#000' }), barOut(bc, [100, 200], 1700, 5, 40, 9, 0, { color: '#000', img: { width: 100, height: 60 } })].map((b) => ({ ...b, v: r2(b.v) }));
}
// a lit part's sweep (litAt) and a light ground: slots 0..9 turn to the accent at t = 4, 10..19 at 5; at rest a dot holds still on bone
{
  const slots = Array.from({ length: 20 }, (_, i) => [200 + i * 30, 900]);
  const sw = new Swarm([{ id: 'row', at: 2, pts: slots, litAt: (s) => (s < 10 ? 4 : 5) }], { n: 20, seed: 5, on: 'bone' });
  const segs = (t) => Array.from({ length: 20 }, (_, i) => { const s = sw.points.state(i, t); return { col: s.color.map((v) => Math.round(v * 1e4)), a: s.alpha }; });
  const ink = String(segs(2.5)[0].col), accent = (t) => segs(t).filter((s) => String(s.col) !== ink).length;
  out.litAt = { before: accent(3.9), half: accent(4.5), all: accent(5.5), still: segs(6).map((s) => s.a).join() === segs(6.7).map((s) => s.a).join() };
}
// the most a swarm takes, 200k points, into 150k slots: its boxes and landings found without spreading them as arguments (the stack holds ~125k)
{
  const n = 200000, slots = Array.from({ length: 150000 }, (_, i) => [100 + (i % 400) * 2, 300 + Math.floor(i / 400) * 2]);
  // (bun's engine takes any number of arguments; the browser's V8 throws past ~125k, as these do)
  const [min, max] = [Math.min, Math.max], capped = (f) => (...a) => { if (a.length > 125000) throw new RangeError('Maximum call stack size exceeded'); return f(...a); };
  Math.min = capped(min); Math.max = capped(max);
  try {
    const sw = new Swarm([{ id: 'big', at: 3, pts: slots }], { n, seed: 4 });
    const keys = new Set(slots.map(String));
    out.big = { box: sw.anchor(4, 'big').box, landed: Array.from({ length: n }, (_, i) => sw.pos(i, 4)).filter((p) => keys.has(String(p))).length };
  } catch (e) { out.big = String(e.message); } finally { Math.min = min; Math.max = max; }
}
console.log(JSON.stringify(out));
`;

let probed;
function probe() {
  if (probed) return probed;
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  probed = JSON.parse(String(r.stdout).trim().split("\n").pop());
  return probed;
}
const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 150000 };

test("swarm: the Hilbert order walks neighbouring cells, so paired points keep their neighbours", needs, () => {
  const { hilbert } = probe();
  assert.deepEqual(hilbert.order1, [0, 1, 2, 3]);
  assert.deepEqual(hilbert.ds, Array.from({ length: 16 }, (_, i) => i));
  assert.ok(hilbert.steps.every((s) => s === 1), `steps ${hilbert.steps}`);
});

test("swarm: a pure function of t from its seed; every point lands in the window before its word, each slot taken once", needs, () => {
  const { pure, seeded, landing, once } = probe();
  assert.ok(pure, "the same seed draws the same points, in any order of calls");
  assert.ok(seeded, "another seed scatters another dust");
  assert.equal(landing.before, 0, "nothing has landed 0.16 s before the word");
  assert.equal(landing.on, 300, "every slot is taken on the word");
  assert.equal(landing.after, 300);
  assert.equal(once, 300);
  assert.equal(landing.state[0], null);
  assert.deepEqual(landing.state[1], { form: "grid", k: 1 });
});

test("swarm: counted dots leave drawUnits' own grid and keep their identity into bars, the lit share filling the first bar", needs, () => {
  const { slots, bars, identity, solid } = probe();
  assert.equal(slots.n, 100);
  assert.ok(slots.same, "unitSlots puts each dot where drawUnits draws it");
  assert.ok(slots.size > 0 && slots.size < slots.cell);
  assert.equal(bars.n, 100);
  // 5 across (250 / 50): 18 dots in 4 rows, 82 in 17
  assert.deepEqual(bars.tops, [1700 - 4 * 50, 1700 - 17 * 50]);
  assert.equal(bars.rowsOf, 4);
  assert.ok(identity.start && identity.end && identity.litInFirst, JSON.stringify(identity));
  // the grid stands solid until its dots leave (the scene draws it), gives way to them in flight
  assert.equal(solid[0], 1);
  assert.equal(solid[2], 0);
});

test("swarm: the samplers' slots: clusters true to their counts round their places", needs, () => {
  const { places } = probe();
  assert.equal(places.n, 50);
  // (a sunflower's centre is its place to within a few px)
  for (const [got, want] of [[places.first, [300, 500]], [places.second, [800, 900]]]) assert.ok(Math.hypot(got[0] - want[0], got[1] - want[1]) <= 3, `${got} round ${want}`);
});

test("count: a heap of copies has a slot each, the first two side by side at its centre, its rows as wide as the rect asks", needs, () => {
  const { heap } = probe();
  assert.equal(heap.n, 64);
  assert.equal(heap.unique, 64);
  assert.deepEqual(heap.first, [[-0.43, 0], [0.43, 0]]);
  assert.ok(heap.wider, "a wide rect lays a wider heap than a tall one");
});

test("count: a cut-out multiplies on its steps, each copy counted once it lands, the full heap across the rect", needs, () => {
  const { multiply } = probe();
  assert.deepEqual(multiply.map((m) => m.n), [1, 1, 4, 16]);
  assert.deepEqual(multiply.map((m) => m.drawn), [1, 2, 4, 16]);
  const [x0, , x1] = multiply[3].box;
  assert.ok(x0 >= 89 && x1 <= 931, `the full heap fits across: ${multiply[3].box}`);
});

test("count: a crowd stands whole, then all but its share drain on their word, the same copies lit throughout", needs, () => {
  const { crowd } = probe();
  assert.equal(crowd[0].drawn, 10, "every copy drawn before the word, none drained");
  assert.equal(crowd[1].drawn, 18, "the 8 that are not the share each take a silhouette over them");
  assert.deepEqual(crowd[0].lit, crowd[1].lit);
  assert.equal(crowd[1].lit.length, 2);
  assert.deepEqual(probe().hero, { widest: true, front: true, looseFront: true }, "one lit stands in front, grown; a heap's loose copy lies before it");
  const [x0, , x1] = crowd[1].box;
  assert.ok(x0 < 1080 && x1 > 0, `${crowd[1].box}`);
});

test("count: a level stands where the container holds its share of the area, not of its height", needs, () => {
  const { level } = probe();
  assert.equal(level.rows, 1);
  assert.equal(level.rect, 300);
  // (half a triangle's area lies under 500 - 400 * (1 - 1 / sqrt 2); its rows are 4 px)
  assert.ok(Math.abs(level.tri - 383) <= 5, `${level.tri}`);
  // (full is the last 4 px row that holds any area: the apex's tip is thinner than a sample)
  assert.ok(level.full >= 100 && level.full < 108.5, `${level.full}`);
  assert.equal(level.none, 500);
});

test("count: a stack taller than the frame leaves its top, its figure held below the words; a short one rides its top, a stack of copies its last copy's", needs, () => {
  const { bar } = probe();
  assert.deepEqual(bar[0], { v: 1800, ride: 300, out: true });
  assert.deepEqual(bar[1], { v: 5, ride: 1695, out: false });
  assert.deepEqual(bar[2], { v: 0, ride: 1700, out: false });
  // (5 units of 40 px: its top at 1500; a copy 120 px tall stands 80 px over its unit)
  assert.deepEqual(bar[3], { v: 5, ride: 1420, out: false });
});

test("swarm: a form's lit part turns to the accent slot by slot at its litAt; on a light ground a landed dot holds still", needs, () => {
  const { litAt } = probe();
  assert.deepEqual([litAt.before, litAt.half, litAt.all], [0, 10, 20]);
  assert.ok(litAt.still, "no shimmer on bone: it would read as grey dots");
});

test("swarm: 200k points into 150k slots build and land (no argument spread over the points)", needs, () => {
  const { big } = probe();
  assert.equal(typeof big, "object", big);
  assert.deepEqual(big.box, [100, 300, 798, 748]);
  assert.equal(big.landed, 150000, "every slot taken by its word");
});
