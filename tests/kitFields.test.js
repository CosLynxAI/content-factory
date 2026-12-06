// The kit's contour fields (graphics/fields.ts): isolines from f(x, y, t) or a grid, their bands, labels, key, probe
// and anchors. The pure paths run here under bun against a Canvas2D stand-in that records every mark (fills with
// their colour, strokes, text) so a drawing can be compared call for call.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
import { ContourField, spreadFrom, densityGrid, fieldProbe } from './src/engine/graphics/fields.ts';

let calls = [];
class Path { constructor() { this.n = 0; } moveTo() { this.n++; } lineTo() { this.n++; } closePath() {} arc() { this.n++; } rect() { this.n++; } }
globalThis.Path2D = Path;
class Ctx {
  constructor() { this.font = '10px "x"'; this.T = [1, 0, 0, 1, 0, 0]; this.stack = []; this.fillStyle = '#000'; this.strokeStyle = '#000'; this.lineWidth = 1; this.globalAlpha = 1; this.pts = 0; }
  measureText(s) { const px = parseFloat(/([\d.]+)px/.exec(this.font)[1]); return { width: Array.from(s).length * px * 0.55, fontBoundingBoxAscent: px * 0.8, fontBoundingBoxDescent: px * 0.2 }; }
  save() { this.stack.push([this.T.slice(), this.fillStyle, this.strokeStyle, this.lineWidth, this.globalAlpha]); }
  restore() { const s = this.stack.pop(); if (s) [this.T, this.fillStyle, this.strokeStyle, this.lineWidth, this.globalAlpha] = s; }
  translate(x, y) { const [a, b, c, d, e, f] = this.T; this.T = [a, b, c, d, e + a * x + c * y, f + b * x + d * y]; }
  scale(sx, sy) { const [a, b, c, d, e, f] = this.T; this.T = [a * sx, b * sx, c * sy, d * sy, e, f]; }
  rotate(r) { const [a, b, c, d, e, f] = this.T, cs = Math.cos(r), sn = Math.sin(r); this.T = [a * cs + c * sn, b * cs + d * sn, c * cs - a * sn, d * cs - b * sn, e, f]; }
  setTransform(a, b, c, d, e, f) { this.T = [a, b, c, d, e, f]; }
  getTransform() { const [a, b, c, d, e, f] = this.T; return { a, b, c, d, e, f }; }
  fillText(s, x, y) { calls.push(['text', s, Math.round(x * 100) / 100, Math.round(y * 100) / 100, this.fillStyle]); }
  strokeText(s) { calls.push(['halo', s]); }
  fillRect(x, y, w, h) { calls.push(['rect', Math.round(x), Math.round(y), Math.round(w), Math.round(h), this.fillStyle]); }
  strokeRect() { calls.push(['srect', this.strokeStyle]); }
  fill(p) { calls.push(['fill', this.fillStyle, this.pts + (p && p.n ? p.n : 0)]); }
  stroke(p) { calls.push(['stroke', this.strokeStyle, this.lineWidth, this.pts + (p && p.n ? p.n : 0)]); }
  beginPath() { this.pts = 0; } moveTo() { this.pts++; } lineTo() { this.pts++; } closePath() {} arc() { this.pts++; } rect() { this.pts++; } ellipse() { this.pts++; }
  clip() {} roundRect() {} setLineDash() {} createLinearGradient() { return { addColorStop() {} }; }
}
globalThis.document = { createElement: () => ({ getContext: () => new Ctx() }) };
const warns = [];
console.warn = (m) => warns.push(String(m));
const take = () => { const k = calls; calls = []; return k; };
const r3 = (v) => Math.round(v * 1000) / 1000;
const out = {};
const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// ---- contour fields: a linear ramp's isolines stand exactly at their values
const ramp = new ContourField({ rect: [0, 0, 400, 300], cell: 10, f: (x) => x, levels: { from: 25, to: 375, step: 25 }, index: 2, still: true });
const iso = ramp.isolines(0);
out.ramp = {
  levels: ramp.levels.length, index: iso.filter((l) => l.index).map((l) => l.value),
  exact: iso.filter((l) => l.lines.length).every((l) => l.lines.every((run) => run.every((p) => Math.abs(p[0] - l.value) < 1e-6))),
  runs: iso.map((l) => l.lines.length), closed: iso.some((l) => l.closed.some(Boolean)),
  span: iso.filter((l) => l.lines.length).every((l) => l.lines.every((run) => { const ys = run.map((p) => p[1]); return Math.min(...ys) <= 15 && Math.max(...ys) >= 285; })),
  edge: iso.map((l) => l.value).filter((v) => v < 5 || v > 395).length,
};
// a slanted plane: its lines end on the rect's edge where the line meets it (d3 leaves them on a sample's centre)
const slant = new ContourField({ rect: [0, 0, 400, 300], cell: 10, f: (x, y) => x + 0.5 * y, levels: { from: 20, to: 520, step: 13 }, still: true });
let slantErr = 0, slantEnds = 0;
for (const l of slant.isolines(0)) for (const run of l.lines) for (const p of run) { slantErr = Math.max(slantErr, Math.abs(p[0] + 0.5 * p[1] - l.value) / Math.hypot(1, 0.5)); if (p[0] === 0 || p[0] === 400 || p[1] === 0 || p[1] === 300) slantEnds++; }
out.ramp.slant = [r3(slantErr), slantEnds];
// a cone: its isolines close on themselves, at their radius
const cone = new ContourField({ rect: [0, 0, 400, 400], cell: 4, f: (x, y) => 200 - Math.hypot(x - 200, y - 200), levels: [50, 100, 150], still: true });
out.cone = cone.isolines(0).map((l) => ({ v: l.value, n: l.lines.length, closed: l.closed, err: r3(Math.max(...l.lines[0].map((p) => Math.abs(Math.hypot(p[0] - 200, p[1] - 200) - (200 - l.value))))) }));
// the probe reads f itself; a grid between its samples; the peak of a hill where it is
const hill = new ContourField({ rect: [0, 0, 300, 300], cell: 6, f: (x, y, t) => 20 + 50 * t * Math.exp(-((x - 120) ** 2 + (y - 170) ** 2) / 2000), levels: { from: 25, to: 65, step: 5 }, span: [0, 1] });
const pk = hill.peak(1);
out.probe = {
  exact: hill.probe(77, 91, 1) === 20 + 50 * Math.exp(-((77 - 120) ** 2 + (91 - 170) ** 2) / 2000),
  span: [hill.probe(120, 170, 5), hill.probe(120, 170, 1), hill.probe(120, 170, -3), hill.probe(120, 170, 0)],
  outside: [hill.probe(-1, 5, 1), hill.probe(5, 301, 1)].map(String),
  peak: [r3(near([pk.x, pk.y], [120, 170])), r3(pk.value)],
  range: hill.range(1).map(r3), peakValue: r3(pk.value),
};
const G = new ContourField({ rect: [0, 0, 40, 20], grid: { cols: 4, rows: 2, values: [0, 10, 20, 30, 10, 20, 30, 40] }, levels: [15] });
out.grid = [G.probe(5, 5, 0), G.probe(15, 5, 0), G.probe(10, 5, 0), G.probe(20, 10, 0), G.probe(0, 0, 0), G.probe(40, 20, 0)];
// a field changing with t is sampled again each new t, and once only outside its span (and once in all, still)
let evals = 0;
const counted = new ContourField({ rect: [0, 0, 100, 100], cell: 10, f: (x, y, t) => { evals++; return x + 10 * t; }, levels: [50], span: [1, 2] });
const per = counted.cols * counted.rows;
const at = (t) => { const e0 = evals; counted.isolines(t); return (evals - e0) / per; };
out.cache = { first: at(0), before: at(0.5), inside: at(1.5), again: at(1.5), after: at(3), afterToo: at(9), cols: counted.cols };
let stillEvals = 0;
const still = new ContourField({ rect: [0, 0, 100, 100], cell: 10, f: (x) => { stillEvals++; return x; }, levels: [50], still: true });
still.isolines(0); still.isolines(4); still.isolines(-2);
out.cache.still = stillEvals / (still.cols * still.rows);
// edge cases: no levels, a field of NaN, a constant field, a value of 0, a single level
const empty = new ContourField({ rect: [0, 0, 100, 100], f: (x) => x, levels: [] });
calls = []; empty.draw(new Ctx(), 1, { labels: {} }); out.edge = { noLevels: [take().length, empty.isolines(1).length, empty.drawKey(new Ctx(), 1, { x: 0, y: 0, w: 300 })] };
const nan = new ContourField({ rect: [0, 0, 100, 100], f: () => NaN, levels: [1, 2] });
out.edge.nan = [nan.isolines(0).map((l) => l.lines.length), String(nan.peak(0).value), String(nan.probe(50, 50, 0))];
const flat = new ContourField({ rect: [0, 0, 100, 100], f: () => 0, levels: [0, 1] });
out.edge.zero = flat.isolines(0).map((l) => l.lines.length);
out.edge.badRect = (() => { try { new ContourField({ rect: [0, 0, 0, 10], f: () => 1, levels: [1] }); return 'built'; } catch (e) { return 'threw'; } })();
out.edge.noSource = (() => { try { new ContourField({ rect: [0, 0, 10, 10], levels: [1] }); return 'built'; } catch (e) { return 'threw'; } })();
calls = []; hill.draw(new Ctx(), 0.5, { enter: 1 }); out.edge.beforeEnter = take().length;
const undef = new ContourField({ rect: [0, 0, 100, 100], f: (x) => (x > 50 ? undefined : x), levels: [20] });
out.edge.undefinedValues = undef.isolines(0)[0].lines.length > 0;

// ---- drawing: the same t draws the same; the hot band is in the accent only when it is reached; labels
const draw = (F, t, o) => { calls = []; F.draw(new Ctx(), t, o); return take(); };
const accentFill = (k) => k.filter((x) => x[0] === 'fill' && /255,77,18/.test(x[1])).length;
const L = { at: 0, format: (v) => v + 'deg' };
out.draw = {
  same: JSON.stringify(draw(hill, 0.7, { labels: L })) === JSON.stringify(draw(hill, 0.7, { labels: L })),
  hotReached: accentFill(draw(new ContourField({ rect: [0, 0, 300, 300], cell: 6, f: (x, y) => 20 + 50 * Math.exp(-((x - 150) ** 2 + (y - 150) ** 2) / 4000), levels: { from: 25, to: 65, step: 5 }, hot: 60 }), 0, {})),
  hotNot: accentFill(draw(new ContourField({ rect: [0, 0, 300, 300], cell: 6, f: (x, y) => 20 + 30 * Math.exp(-((x - 150) ** 2 + (y - 150) ** 2) / 4000), levels: { from: 25, to: 65, step: 5 }, hot: 60 }), 0, {})),
  noBands: draw(hill, 1, { bands: false }).filter((x) => x[0] === 'fill' && !/255,77,18/.test(x[1])).length,
};
// (a slope rising down the sheet, its lines wavering: index lines 80 px apart, gently curved)
const big = new ContourField({ rect: [0, 0, 800, 800], cell: 8, f: (x, y) => 6 + 0.11 * y + 4 * Math.sin(x / 130), levels: { from: 10, to: 90, step: 2 }, still: true });
// (textAlong sets a label glyph by glyph: the glyphs in order spell the labels)
const texts = (k) => k.filter((x) => x[0] === 'text').map((x) => x[1]);
const words = (k) => [...new Set(texts(k).join('').match(/-?\d+deg/g) ?? [])].join('|');
const placed = draw(big, 2, { labels: { format: (v) => v + 'deg' } });
out.labels = { set: words(placed), halo: placed.some((x) => x[0] === 'halo') };
// a label sits only where its run is long and straight enough, and never under the line words keep above
const lowered = (() => { calls = []; const c = new Ctx(); big.draw(c, 2, { labels: { format: (v) => v + 'deg', wordsAbove: 400 } }); return take(); })();
out.labels.above = words(lowered);
out.labels.within = words(draw(big, 2, { labels: { format: (v) => v + 'deg', within: [0, 0, 800, 380] } }));
out.labels.notYet = texts(draw(big, 2, { labels: { at: 3 } })).length;
out.labels.count = (texts(placed).join('').match(/\d+deg/g) ?? []).length;
out.labels.all = words(draw(big, 2, { labels: { every: 'all', format: (v) => v + 'deg' } })).split('|').length;
// the key: its values at the index levels, inside its width, the unit before the bar; nothing before its word
calls = []; const kb = big.drawKey(new Ctx(), 2, { x: 100, y: 50, w: 700, unit: 'm' }); const keyCalls = take();
out.key = { box: kb, values: texts(keyCalls), inside: keyCalls.filter((x) => x[0] === 'text').every((x) => x[2] >= 100 && x[2] <= 800), before: big.drawKey(new Ctx(), 1, { x: 100, y: 50, w: 700, t0: 2 }) };

// ---- helpers: a source's spread, a density grid's mass, the probe mark
out.spreadFrom = [r3(spreadFrom([0, 0, 1000, 1000], 10, 500, 500)), r3(spreadFrom([0, 0, 100, 100], 10, 5000, 50)), r3(spreadFrom([0, 0, 100, 100], 5, 0, 50)), spreadFrom([0, 0, 100, 100], 15, 30, 40) === spreadFrom([0, 0, 100, 100], 15, 70, 60)];
const crowd = Array.from({ length: 400 }, (_, k) => [200 + 120 * Math.cos(k * 2.4) * Math.sqrt(k / 400), 200 + 120 * Math.sin(k * 2.4) * Math.sqrt(k / 400)]);
const dg = densityGrid(crowd, [0, 0, 400, 400], { cell: 8, bandwidth: 16, per: 100 });
out.density = [dg.cols, dg.rows, r3(dg.values.reduce((s, v) => s + v, 0) * (8 * 8) / (100 * 100)), densityGrid([], [0, 0, 100, 100]).values.every((v) => v === 0), densityGrid([[NaN, 1], { x: 50, y: 50, w: 2 }], [0, 0, 100, 100], { per: 1 }).values.some((v) => v > 0)];
calls = []; fieldProbe(new Ctx(), [100, 100], [220, 40], '42 C', 1, 0.5); const pr = take();
calls = []; fieldProbe(new Ctx(), [100, 100], [220, 40], '42 C', 0.4, 0.5); const prBefore = take().length;
calls = []; fieldProbe(new Ctx(), [100, 100], [220, 40], '42 C', 1, undefined); const prNone = take().length;
out.probeMark = { reading: texts(pr), before: prBefore, none: prNone };
// ---- anchors: a field's point on screen, through no view, a function or a camera
const camLike = { toScreen: (t, p) => [p[0] + 100 * t, p[1]] };
const ha = hill.anchor(1), hp = hill.peak(1);
const twice = hill.anchor(1, (p) => [2 * p[0] + 10, 2 * p[1] - 5]), viaCam = hill.anchor(1, camLike);
const ringR = (a) => r3(Math.max(...a.poly.map((p) => Math.hypot(p[0] - 120, p[1] - 170))));
const low = hill.anchor(1, null, { at: [5, 5] }), lvl = hill.anchor(1, null, { level: 45 });
out.anchors = { view: [twice.at.map(r3).join() === [2 * ha.at[0] + 10, 2 * ha.at[1] - 5].map(r3).join(), r3(twice.z), r3(twice.ring / ha.ring), r3(viaCam.at[0] - ha.at[0])] };
out.anchors.field = {
  peak: [r3(ha.at[0] - hp.x), r3(ha.at[1] - hp.y), r3(ha.value - hp.value)],
  hotSpot: [ha.ring > 11 && ha.ring < 16, ringR(ha) < 17],
  level: [ringR(lvl) > 35 && ringR(lvl) < 40, lvl.ring > 33],
  low: [low.poly.length, low.box.map(r3).join(), r3(low.value)],
  outside: hill.anchor(1, null, { at: [-5, 5] }),
  hot: (() => { const H = new ContourField({ rect: [0, 0, 300, 300], cell: 6, f: (x, y) => 20 + 50 * Math.exp(-((x - 150) ** 2 + (y - 150) ** 2) / 4000), levels: { from: 25, to: 65, step: 5 }, hot: 60 }); const a = H.anchor(0); return [r3(Math.max(...a.poly.map((p) => Math.hypot(p[0] - 150, p[1] - 150)))), r3(Math.sqrt(4000 * Math.log(50 / 40)))]; })(),
};
out.warns = warns.filter((w) => !w.startsWith('motion:'));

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

test("contours: a linear ramp's isolines stand exactly at their values, end at the rect (never along it); a cone's close at their radius", needs, () => {
  const { ramp, cone } = probe();
  assert.equal(ramp.levels, 15);
  assert.deepEqual(ramp.index, [50, 100, 150, 200, 250, 300, 350], "every 2nd step an index line, on round values");
  assert.equal(ramp.exact, true);
  assert.ok(ramp.runs.every((n) => n === 1), "one run each");
  assert.equal(ramp.closed, false);
  assert.equal(ramp.span, true, "each runs the rect's full height, edge to edge");
  assert.ok(ramp.slant[0] < 0.01, `a slant's lines true to the end (${ramp.slant[0]} px off)`);
  assert.ok(ramp.slant[1] >= 60, "and they end on the edge");
  for (const c of cone) {
    assert.equal(c.n, 1);
    assert.deepEqual(c.closed, [true]);
    assert.ok(c.err < 1, `isoline ${c.v} within a px of its circle (${c.err})`);
  }
});

test("contours: the probe reads the true value (f, or bilinear on a grid), held outside the span; the peak is found between samples", needs, () => {
  const { probe: p, grid } = probe();
  assert.equal(p.exact, true);
  assert.equal(p.span[0], p.span[1], "after its span the field holds as at its end");
  assert.equal(p.span[2], p.span[3], "before, as at its start");
  assert.deepEqual(p.outside, ["NaN", "NaN"]);
  assert.ok(p.peak[0] < 1.5, `peak within 1.5 px (${p.peak[0]})`);
  assert.ok(Math.abs(p.peak[1] - 70) < 0.05, `the value at the refined peak (${p.peak[1]})`);
  assert.equal(p.range[0], 20);
  assert.ok(p.range[1] > 69.5 && p.range[1] <= p.peakValue, "the range is the samples'; the peak the true top");
  assert.deepEqual(grid, [0, 10, 5, 20, 0, 40], "at a sample, its value; between, bilinear; at the rect's edge, held");
});

test("contours: sampled again for each new t inside the span, once on each side of it, once in all when still", needs, () => {
  const { cache } = probe();
  assert.equal(cache.first, 1);
  assert.equal(cache.before, 0, "before the span: the cached start");
  assert.equal(cache.inside, 1);
  assert.equal(cache.again, 0, "the same t again: cached");
  assert.equal(cache.after, 1);
  assert.equal(cache.afterToo, 0);
  assert.equal(cache.still, 1);
  assert.equal(cache.cols, 10, "a 100 px field at 10 px a cell: 10 columns");
});

test("contours, edge cases: no levels, NaN, a constant 0 field, undefined values, a bad rect, no source, before its entrance", needs, () => {
  const { edge } = probe();
  assert.deepEqual(edge.noLevels, [0, 0, null]);
  assert.deepEqual(edge.nan, [[0, 0], "NaN", "NaN"]);
  assert.deepEqual(edge.zero, [0, 0], "a flat field at a level's value draws no line");
  assert.equal(edge.undefinedValues, true, "missing values are the floor, never a crash");
  assert.equal(edge.badRect, "threw");
  assert.equal(edge.noSource, "threw");
  assert.equal(edge.beforeEnter, 0);
});

test("contour drawing: the same t draws the same; only the band at and above `hot` is in the accent, and only once reached", needs, () => {
  const { draw } = probe();
  assert.equal(draw.same, true);
  assert.ok(draw.hotReached >= 1);
  assert.equal(draw.hotNot, 0);
  assert.equal(draw.noBands, 0);
});

test("contour labels: values set along index lines on a halo, kept above a screen line and inside a rect, typed from their word", needs, () => {
  const { labels } = probe();
  const set = labels.set.split("|");
  assert.ok(set.length >= 6, `most index lines carry their value (${labels.set})`);
  assert.equal(labels.count, set.length, "each value set once");
  assert.ok(set.every((w) => /^(10|20|30|40|50|60|70|80|90)deg$/.test(w)), "index lines only (every 5th step)");
  assert.equal(labels.halo, true);
  const above = labels.above.split("|").filter(Boolean), within = labels.within.split("|").filter(Boolean);
  assert.ok(above.length < set.length && above.length >= 1, `with words kept above y 400, fewer (${labels.above})`);
  assert.ok(within.length < set.length && within.length >= 1, `inside the top half, fewer (${labels.within})`);
  assert.equal(labels.notYet, 0);
  assert.ok(labels.all > set.length, "every: 'all' labels the in-between lines too");
});

test("the key: the index values inside its width, the unit before the bar; nothing before its word", needs, () => {
  const { key } = probe();
  assert.deepEqual(key.box, [100, 46, 800, 136]);
  assert.ok(key.values.includes("m"));
  assert.ok(["10", "20", "50", "90"].every((v) => key.values.includes(v)));
  assert.equal(key.inside, true);
  assert.equal(key.before, null);
});

test("anchors: a field's point on screen, through the scene's camera, for a cut", needs, () => {
  const { anchors } = probe();
  assert.deepEqual(anchors.view, [true, 2, 2, 100], "a function view maps the point and scales the ring by its zoom; a camera's toScreen is read at t");
  const f = anchors.field;
  assert.deepEqual(f.peak, [0, 0, 0], "by default the peak, with its true value");
  assert.deepEqual(f.hotSpot, [true, true], "the shape round it: the highest level under its value (65: 14.5 px round the top)");
  assert.deepEqual(f.level, [true, true], "or a level asked for (45: 37 px round)");
  assert.deepEqual(f.low, [4, "0,0,300,300", 20], "a point no level holds: the field's own outline");
  assert.equal(f.outside, null);
  assert.ok(Math.abs(f.hot[0] - f.hot[1]) < 1.5, `in the hot band, the hot band's outline (${f.hot})`);
});

test("helpers: a source's spread is 1 deep inside and 0 far off; a density grid keeps its mass; the probe mark reads", needs, () => {
  const { spreadFrom, density, probeMark, warns } = probe();
  assert.deepEqual(spreadFrom, [1, 0, 0.5, true]);
  assert.deepEqual(density.slice(0, 2), [50, 50]);
  assert.ok(Math.abs(density[2] - 400) < 4, `400 people in, ${density[2]} counted`);
  assert.equal(density[3], true);
  assert.equal(density[4], true);
  assert.deepEqual(probeMark.reading, ["42 C"]);
  assert.equal(probeMark.before, 0);
  assert.equal(probeMark.none, 0);
  assert.deepEqual(warns, []);
});
