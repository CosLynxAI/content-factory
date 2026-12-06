// The kit's parts of real material (graphics/source.ts): a picture on a flat ground taken apart into its own pixels
// (the parts in reading order, each its pixels with its alpha back-solved over the plate behind it), rebuilt to the
// source at rest (the rebuild check), started in the order the cause sets (arrival, rank-equalised), and a real
// chart's bar regrowing so the counter rolled with it lands on the bar's own frame. The pure paths run under bun on a
// synthetic picture drawn here with anti-aliased edges (the GL drawing is looked at in the stills, not checked here).
// And what the review reads off its motion log: lib/filmCheck.js realNotes and hookRealNotes.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
import { cutParts, rebuildError, arrival, regrowK, readingOrder, inkMap, placeLift, tagAt, stepOf, circle } from './src/engine/graphics/source.ts';
import { rollValue } from './src/engine/graphics/statement.ts';
console.warn = () => {};

// a 240x160 picture: a warm white ground, a dark disc, a blue rounded card with light type in it, a grey bubble with
// dark type, and a thin rule; every edge covered by the share of each pixel its shape covers (4x4 samples)
const W = 240, H = 160, d = new Uint8ClampedArray(W * H * 4);
const ground = [250, 248, 244];
const shapes = [
  { rgb: [20, 22, 30], at: (x, y) => (x - 40) ** 2 + (y - 40) ** 2 <= 15 ** 2 },
  { rgb: [40, 110, 220], at: (x, y) => { const cx = Math.min(Math.max(x, 112), 168), cy = Math.min(Math.max(y, 32), 48); return x >= 100 && x <= 180 && y >= 20 && y <= 60 && (x - cx) ** 2 + (y - cy) ** 2 <= 144; } },
  { rgb: [235, 240, 255], at: (x, y) => x >= 112 && x <= 168 && ((y >= 30 && y <= 33) || (y >= 40 && y <= 43)) && Math.floor((x - 112) / 6) % 2 === 0 },
  { rgb: [226, 226, 230], at: (x, y) => x >= 20 && x <= 120 && y >= 90 && y <= 140 },
  { rgb: [10, 10, 12], at: (x, y) => x >= 30 && x <= 100 && y >= 104 && y <= 108 + ((x * 7) % 5) && Math.floor((x - 30) / 8) % 2 === 0 },
  { rgb: [120, 120, 125], at: (x, y) => x >= 140 && x <= 230 && y >= 120 && y < 121.5 },
];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  let c = ground.map((v) => (v / 255) ** 2.2);
  for (const s of shapes) {
    let k = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if (s.at(x + (i + 0.5) / 4, y + (j + 0.5) / 4)) k++;
    if (k) c = c.map((v, ch) => v * (1 - k / 16) + (s.rgb[ch] / 255) ** 2.2 * (k / 16));
  }
  c.forEach((v, ch) => { d[(y * W + x) * 4 + ch] = Math.round(v ** (1 / 2.2) * 255); });
  d[(y * W + x) * 4 + 3] = 255;
}
const px = { data: d, width: W, height: H };
const out = {};
const blocks = cutParts(px, { join: [8, 8], at: [10, 20] });
out.blocks = blocks.cuts.map((c) => ({ box: c.box, bg: c.bg, ink: c.ink }));
out.ground = blocks.bg;
out.err = blocks.err;
// glyph-level, inside the bubble (its fill the ground): each dark block its own part
const crop = (x0, y0, w, h) => { const o = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) o.set(d.subarray(((y0 + y) * W + x0) * 4, ((y0 + y) * W + x0 + w) * 4), y * w * 4); return { data: o, width: w, height: h }; };
const fine = cutParts(crop(23, 93, 95, 45), { join: [1, 1], minArea: 4 });
out.fine = fine.cuts.length;
out.fineErr = fine.err;
// a hole in the plate is the ground (the plate under the disc), and the sprite at home over its hole is the source
const disc = blocks.cuts.find((c) => c.box[0] < 40);
const centre = ((disc.sprite.height >> 1) * disc.sprite.width + (disc.sprite.width >> 1)) * 4;
out.hole = [...disc.hole.data.slice(centre, centre + 4)];
out.inside = [...disc.sprite.data.slice(centre, centre + 4)];
// the hole is opaque to its box's corner (the ground there), so its filtered edge never shows the part's edge
out.corner = [disc.hole.data[3], disc.sprite.data[3]];
// a sprite moved one px off home no longer rebuilds the source (the check measures what it says)
const moved = { ...disc, spriteBox: [disc.spriteBox[0] + 3, disc.spriteBox[1], disc.spriteBox[2], disc.spriteBox[3]] };
out.movedErr = rebuildError(px, blocks.cuts.map((c) => (c === disc ? moved : c)), [10, 20]);
// a disc with a soft 6 px edge, cut at a high tol (most of that edge under it): its hole is still clean ground, no
// ghost of its outline left in the plate
const sd = new Uint8ClampedArray(60 * 60 * 4);
for (let i = 0; i < 3600; i++) {
  const k = Math.min(1, Math.max(0, (16 - Math.hypot((i % 60) - 30, Math.floor(i / 60) - 30)) / 6 + 0.5));
  for (let c = 0; c < 3; c++) sd[i * 4 + c] = Math.round(ground[c] * (1 - k) + 20 * k);
  sd[i * 4 + 3] = 255;
}
const high = cutParts({ data: sd, width: 60, height: 60 }, { tol: 0.4 }).cuts[0], hd = high.hole.data;
out.ghost = 0;
// (what shows where it was: its hole where the hole is drawn, else the picture itself)
const [gx, gy, gw] = high.spriteBox;
for (let i = 0; i < hd.length; i += 4) {
  const x = gx + ((i / 4) % gw), y = gy + Math.floor(i / 4 / gw), j = (y * 60 + x) * 4;
  out.ghost = Math.max(out.ghost, ...[0, 1, 2].map((c) => Math.abs((hd[i + 3] ? hd[i + c] : sd[j + c]) - ground[c])));
}
// boxes from the capture tool: each box one part, its pixels against its own ground
const boxed = cutParts(px, { boxes: [{ box: [20, 90, 101, 51], role: 'row', bg: '#fafaf4' }, { box: [25, 25, 31, 31], role: 'icon', text: 'dot' }] });
out.boxed = boxed.cuts.map((c) => [c.box, c.role, c.text ?? null]);
out.boxedErr = boxed.err;

// arrival: reading order, distance from a cause, rank-equalised (equal keys share a time), or by the key itself
const parts = [{ home: [0, 0], area: 10 }, { home: [30, 0], area: 50 }, { home: [10, 0], area: 20 }, { home: [10, 0], area: 5 }, { home: [100, 0], area: 1 }];
out.reading = arrival(parts, { t0: 1, t1: 2 });
out.distance = arrival(parts, { t0: 1, t1: 2, by: 'distance', from: [0, 0] });
out.wave = arrival(parts, { t0: 1, t1: 2, by: 'distance', from: [0, 0], even: false });
out.size = arrival(parts, { t0: 0, t1: 4, by: 'size' });
out.order = readingOrder([[100, 10, 20, 20], [10, 12, 20, 18], [10, 50, 20, 20], [60, 0, 20, 40]]);

// regrow: the bar and a counter rolled from 0 with it reach their value on the same frame, never before
const at = 2, dur = 0.5, v = 146, f = (n) => n / 30;
out.regrow = [59, 60, 61, 75, 76, 77].map((n) => [n, regrowK(f(n), at, dur), rollValue(f(n), at, v, { from: 0, dur })]);

// partsOf's cache: two keep closures of one source over other values are two cuts; the same closure again is the cached one
{
  globalThis.fetch = async (url) => ({ ok: !String(url).endsWith('.json'), headers: { get: () => 'image/png' }, blob: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) });
  globalThis.createImageBitmap = async () => ({ width: W, height: H });
  globalThis.document = { createElement: () => { const cv = { width: 1, height: 1 }; cv.getContext = () => ({ translate() {}, scale() {}, drawImage() {}, getImageData: (x, y, w, h) => crop(x, y, w, h) }); return cv; } };
  const { loadImage } = await import('./src/engine/media.ts');
  const { partsOf } = await import('./src/engine/graphics/source.ts');
  const m = await loadImage('media/x.png', { canvas: true });
  const over = (n) => (c) => c.area > n, big = over(1000), a = partsOf(m, { keep: big }), b = partsOf(m, { keep: over(10) });
  out.keepKey = [a.parts.length, b.parts.length, partsOf(m, { keep: big }) === a];
}
// lifting: a 240x240 page, paper in a dark margin, rows of dark type (nearly the margin's colour) every 30 px, down to
// y 130 (open) or all down it (packed); where a lifted row goes, its tag's corners, a bar's step
{
  const page = (full) => {
    const S = 240, d = new Uint8ClampedArray(S * S * 4), paper = [241, 238, 230], margin = [52, 48, 44], type = [47, 44, 39];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const on = x >= 20 && x < 220 && y >= 10 && y < 230, row = on && x >= 30 && x < 210 && y >= 30 && (y - 30) % 30 < 10 && y < (full ? 220 : 130);
      d.set([...(row ? type : on ? paper : margin), 255], (y * S + x) * 4);
    }
    return { data: d, width: S, height: S };
  };
  const sum = (m, [x, y, w, h]) => { const c0 = Math.floor(x / m.cell), r0 = Math.floor(y / m.cell), c1 = Math.ceil((x + w) / m.cell), r1 = Math.ceil((y + h) / m.cell), W1 = m.cols + 1, s = m.strong; return s[r1 * W1 + c1] - s[r0 * W1 + c1] - s[r1 * W1 + c0] + s[r0 * W1 + c0]; };
  const grounds = [[241, 238, 230], [52, 48, 44]], open = page(false), packed = page(true);
  const half = inkMap(open, grounds), full = inkMap(packed, grounds);
  out.ink = { row: sum(half, [40, 90, 160, 10]), margin: sum(half, [0, 60, 18, 120]), edge: sum(half, [14, 140, 12, 60]), paper: sum(half, [40, 150, 160, 60]) };
  const clean = (px) => (y) => { for (let x = 20; x < 220; x++) for (const dy of [-1, 1]) if (px.data[(y * 240 + x) * 4] !== px.data[((y + dy) * 240 + x) * 4]) return false; return true; };
  const o = { size: [190, 22], tag: [80, 16], bounds: [0, 0, 240, 240], card: [20, 10, 200, 220], gap: 6 };
  out.open = placeLift({ ...o, home: [26, 116, 188, 18], ink: half, clean: clean(open) });
  out.packed = placeLift({ ...o, home: [26, 86, 188, 18], ink: full, clean: clean(packed) });
  out.tagAt = ['top-right', 'top-left', 'bottom-right', 'bottom-left'].map((c) => tagAt([100, 100, 50, 20], [40, 16], c));
  const bar = (box) => ({ box });
  out.step = [stepOf({ axis: 'y' }, bar([10, 60, 20, 40]), bar([40, 30, 20, 70])), stepOf({ axis: 'y' }, bar([40, 30, 20, 70]), bar([10, 60, 20, 40])), stepOf({ axis: 'x' }, bar([0, 0, 50, 10]), bar([0, 20, 80, 10]))];
}
// a hand ring: whole when drawn, retracting from its start once taken away (its first point moves on), gone after
{
  const pen = () => { const pts = []; return { pts, save() {}, restore() {}, beginPath() {}, stroke() {}, moveTo(x, y) { pts.push([x, y]); }, lineTo(x, y) { pts.push([x, y]); }, set strokeStyle(v) {}, set lineWidth(v) {}, set lineCap(v) {}, set lineJoin(v) {}, globalAlpha: 1 }; };
  const ring = (t) => { const c = pen(); circle(c, 100, 100, 60, 40, t, 0, { until: 1, color: '#f00' }); return c.pts; };
  const full = ring(0.9), half = ring(1.06), gone = ring(1.4);
  out.ring = { full: full.length, half: half.length, moved: Math.hypot(half[0][0] - full[0][0], half[0][1] - full[0][1]), end: Math.hypot(half.at(-1)[0] - full.at(-1)[0], half.at(-1)[1] - full.at(-1)[1]), gone: gone.length };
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

test("cutParts: a flat ground's parts in reading order, each box tight on its own pixels in source px (the region's origin added)", needs, () => {
  const { blocks, ground } = probe();
  assert.deepEqual(ground, [250, 248, 244]);
  const boxes = blocks.map((b) => b.box);
  assert.equal(boxes.length, 4, JSON.stringify(boxes));
  // the disc and the card share the top row (disc first), then the bubble, then the rule
  assert.deepEqual(boxes.map((b) => b.slice(0, 2)), [[35, 45], [110, 40], [30, 110], [150, 140]]);
  assert.ok(Math.abs(boxes[0][2] - 31) <= 1 && Math.abs(boxes[0][3] - 31) <= 1, `the disc is 31 px across: ${boxes[0]}`);
  assert.ok(blocks[0].ink.every((c) => c < 40), "the disc's ink is its own dark");
  assert.deepEqual(blocks[1].bg, [250, 248, 244], "the ground under the card");
});

test("cutParts: every part composited back at home over its plate rebuilds the source (8-bit premultiplied, linear light)", needs, () => {
  const { err, fineErr, boxedErr } = probe();
  for (const e of [err, fineErr, boxedErr]) {
    assert.ok(e.mean <= 1 / 255, `mean ${e.mean * 255}/255`);
    assert.ok(e.off <= 0.002, `off ${e.off}`);
  }
});

test("cutParts: the hole under a part is the ground, inside a part its own colour at full alpha; a part one px off home fails the check", needs, () => {
  const { hole, inside, movedErr } = probe();
  assert.deepEqual(hole.slice(3), [255]);
  assert.ok(hole.slice(0, 3).every((v, i) => Math.abs(v - [250, 248, 244][i]) <= 2), `${hole}`);
  assert.equal(inside[3], 255);
  assert.deepEqual(probe().corner, [255, 0], "the hole opaque at its box's corner, the sprite clear");
  assert.ok(inside.slice(0, 3).every((v) => v < 40));
  assert.ok(movedErr.off > 0.002, `a moved part is caught: ${JSON.stringify(movedErr)}`);
  assert.ok(probe().ghost <= 6, `cut at a high tol, the hole keeps no ghost of the edge: ${probe().ghost}/255`);
});

test("cutParts: a glyph-level join inside a bubble takes its type apart; the capture tool's boxes are the parts, with their roles and words", needs, () => {
  const { fine, boxed } = probe();
  assert.equal(fine, 5, "the bubble's five blocks of type");
  assert.deepEqual(boxed.map((b) => [b[1], b[2]]), [["icon", "dot"], ["row", null]], "in reading order");
  assert.ok(boxed[1][0][0] >= 19 && boxed[1][0][2] <= 103, `the row inside its box: ${boxed[1][0]}`);
});

test("arrival: reading order spaced evenly; by distance from the cause, rank-equalised with ties sharing a time, or as a wave at one speed", needs, () => {
  const { reading, distance, wave, size, order } = probe();
  assert.deepEqual(reading, [1, 1.25, 1.5, 1.75, 2]);
  assert.deepEqual(distance, [1, 1.75, 1.375, 1.375, 2]);
  assert.deepEqual(wave.map((x) => Math.round(x * 100) / 100), [1, 1.3, 1.1, 1.1, 2]);
  assert.deepEqual(size, [2, 0, 1, 3, 4], "largest first");
  assert.deepEqual(order, [1, 3, 0, 2], "rows by overlap, then left to right");
});

test("regrowK: a bar and the counter rolled from 0 with it land on the same frame, and neither before it", needs, () => {
  const rows = probe().regrow;
  for (const [n, k, v] of rows) {
    if (n < 60) assert.equal(k, 0);
    else if (n < 75) { assert.ok(k < 1); assert.ok(v < 146); assert.ok(Math.abs(v - 146 * k) < 1e-9, `the counter reads the bar at f${n}`); }
    else { assert.equal(k, 1, `f${n}`); assert.equal(v, 146); }
  }
});

// realNotes and the hook's: read from the sidecar's `real` events (what logReal writes), no render needed
const { realNotes, hookRealNotes } = require("../lib/filmCheck");
const real = (scene, what, o) => ({ k: "real", what, via: "assemble", scene, read: 4, t: o.t0 ?? o.t1, ...o });
const SIDE = {
  timeline: [{ id: "s0", start: 0, end: 4 }, { id: "s1", start: 4, end: 9 }, { id: "s2", start: 9, end: 12 }],
  motionEvents: [
    // the hook opens on the thread apart, then holds it whole from 1.5 s
    real("s0", "media/thread.png", { open: true, t1: 1.5, read: 8 }),
    // the fees taken apart from 4.2 s, back at 6, apart again from 7 and never back
    real("s1", "media/fees.png", { t0: 4.2, t1: 6 }),
    real("s1", "media/fees.png", { t0: 7, stays: true }),
    // the chart apart to its cut, which a seam draws
    real("s2", "media/chart.png", { t0: 10.5, stays: true }),
    { k: "seam", t: 12, t0: 11.6, t1: 12.4 },
  ],
};

test("realNotes: a line that never holds its picture whole for its reading time, and one left in pieces at its end; a seam's cut carries it", () => {
  const notes = realNotes(SIDE, { lines: [{ start: 0, end: 4 }, { start: 4, end: 9 }, { start: 9, end: 12 }] });
  assert.equal(notes.length, 2, notes.join("\n"));
  // (fees: rests of 0.2, 1 s; it needs max(0.8, 0.3 x 4) = 1.2 s)
  assert.match(notes[0], /^4 s: \[s1\] takes fees\.png apart and never holds it whole and still for 1\.2 s .*longest rest 1\.0 s/);
  assert.match(notes[1], /^8 s: \[s1\] leaves fees\.png in pieces at the line's end \(9\.00 s\)/);
  // without lines each entry is its line; a line ending mid-entry is checked at its own end
  assert.equal(realNotes(SIDE).length, 2);
  assert.ok(realNotes(SIDE, { lines: [{ start: 0, end: 4 }, { start: 4, end: 5 }, { start: 5, end: 12 }] }).some((n) => /^4 s: \[s1\] leaves fees\.png in pieces at the line's end \(5\.00 s\)/.test(n)));
  assert.deepEqual(realNotes({}), []);
});

test("hookRealNotes measures frame 0 a plate half built, and a hook never whole after the claim starts (the cover)", () => {
  const h = hookRealNotes(SIDE);
  assert.equal(h.length, 1, "whole from 1.5 s, after the claim's start");
  assert.match(h[0], /^0 s: \[s0\] opens with thread\.png already apart/);
  const never = hookRealNotes({ timeline: SIDE.timeline, motionEvents: [real("s0", "media/thread.png", { t0: 0.8, stays: true })] });
  assert.equal(never.length, 1);
  assert.match(never[0], /^1 s: \[s0\] never holds thread\.png whole after 1\.2 s/);
});

test("partsOf: two keep closures of the same source over other values cut apart differently; the same closure is cached", needs, () => {
  const [big, all, cached] = probe().keepKey;
  assert.ok(big < all, `${big} parts over 1000 px, ${all} over 10`);
  assert.equal(cached, true);
});

test("inkMap: dark type on a page is ink though it is nearly the margin's colour; the margin, bare paper and the page's edge are not", needs, () => {
  const { ink } = probe();
  assert.ok(ink.row > 0, "a row of type");
  assert.deepEqual([ink.margin, ink.edge, ink.paper], [0, 0, 0]);
});

test("placeLift: a row lifts into the bare paper below it (its card clear of every row, the tag under it); with none in reach the page opens under it", needs, () => {
  const { open, packed } = probe();
  assert.equal(open.sheet, null);
  const top = 116 + 9 + open.to[1] - 11;
  assert.ok(top >= 130 && open.to[1] <= 40, `the card's top at ${top}, clear of the last row (ends 130), near home`);
  assert.equal(open.corner, "bottom-right", "its tag below it (a row sits on top)");
  assert.ok(packed.sheet && packed.sheet.dir === 1 && packed.sheet.d > 0, JSON.stringify(packed));
  assert.ok(packed.sheet.cut >= 104 && packed.sheet.cut < 120, `the page cut on the clean row under its home: ${packed.sheet.cut}`);
});

test("circle: one hand stroke drawn whole, retracting from where it began once taken away, then gone", needs, () => {
  const { ring } = probe();
  assert.ok(ring.full > 100, `the whole ring: ${ring.full} points`);
  assert.ok(ring.half < ring.full && ring.moved > 20 && ring.end < 1, JSON.stringify(ring));
  assert.equal(ring.gone, 0);
});

test("tagAt: a tag pinned over a card's corner, past its side and onto it by an eighth of its height; stepOf: the longer bar's part past the shorter", needs, () => {
  const { tagAt, step } = probe();
  assert.deepEqual(tagAt, [[112, 86, 40, 16], [98, 86, 40, 16], [112, 118, 40, 16], [98, 118, 40, 16]]);
  assert.deepEqual(step, [[38, 28, 24, 32], null, [50, 18, 32, 14]]);
});

