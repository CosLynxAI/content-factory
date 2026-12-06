// The kit's homing (graphics/homing.ts): a picture's pieces found on its flat ground (rules, dashed or not, taken as
// ground; a panel searched inside), read in order, cut with their ground clear, spaced in a chain, posed in each move,
// a chart's bars and their labels told apart, and a sweep's front finding the data under a gridline. The pure paths run
// under bun on synthetic pixels; the scene's header and the kit's registrations are read as text.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
globalThis.document = { createElement: () => ({ getContext: () => ({}) }) };
const { groundOf, findPieces, pieceOrder, pieceAlpha, chainTimes, piecePose, barPieces, tickAt, wordRows, spaceWidth, wholeWords, lineBoxes, inkBounds, fillScale } = await import('./src/engine/graphics/homing.ts');
const r3 = (v) => Math.round(v * 1000) / 1000;
const out = {};
// a W x H picture on an off-white ground; fill(x0, y0, w, h, rgb) paints a block
const pic = (W, H, ground = [250, 248, 244]) => {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) { data[i * 4] = ground[0]; data[i * 4 + 1] = ground[1]; data[i * 4 + 2] = ground[2]; data[i * 4 + 3] = 255; }
  const px = { data, width: W, height: H };
  px.fill = (x0, y0, w, h, c) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) { const i = (y * W + x) * 4; data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; } };
  return px;
};

// ---- ground and pieces: three blocks, a full-width gridline and a dashed one between them stay ground
const p = pic(400, 300);
p.fill(20, 20, 120, 40, [30, 30, 30]);
p.fill(220, 30, 100, 30, [40, 90, 200]);
p.fill(40, 200, 200, 50, [200, 60, 40]);
p.fill(0, 120, 400, 2, [200, 200, 200]);
for (let x = 0; x < 400; x += 10) p.fill(x, 160, 6, 1, [150, 150, 150]);
out.ground = groundOf(p);
const found = findPieces(p, { join: [8, 4] });
out.pieces = found.map((q) => q.box);
out.groundRound = found[0].ground;
// a panel: a big grey card whose own pieces are found when it is searched on its own paper
const card = pic(200, 200);
card.fill(10, 10, 180, 180, [215, 215, 220]);
card.fill(30, 30, 60, 20, [20, 20, 20]);
card.fill(30, 120, 100, 20, [20, 20, 20]);
const outer = findPieces(card);
out.card = { outer: outer.length, inner: findPieces(card, { region: outer[0].box, ground: groundOf(card, outer[0].box, { all: true }) }).map((q) => q.box) };
// reading order: a row's pieces left to right, rows top to bottom
out.order = pieceOrder([{ box: [200, 10, 50, 20] }, { box: [10, 100, 50, 20] }, { box: [10, 12, 50, 20] }]).map((q) => q.box[0] + ',' + q.box[1]);

// ---- alpha: the ground round a bubble is clear, the bubble and the light type inside it kept
const b = pic(60, 40, [255, 255, 255]);
b.fill(5, 5, 50, 30, [230, 230, 235]);
b.fill(20, 15, 10, 10, [255, 255, 255]);
const a = pieceAlpha(b, [0, 0, 60, 40], [255, 255, 255]);
out.alpha = { corner: a[0], bubble: a[8 * 60 + 8], inner: a[18 * 60 + 24] };
// a pale bubble (22 levels off white: ink to findPieces) is cut whole round its type, never left on the page
const pb = pic(60, 40, [255, 255, 255]);
pb.fill(5, 5, 50, 30, [233, 233, 233]);
pb.fill(20, 15, 10, 10, [20, 20, 20]);
out.pale = { found: findPieces(pb).length, bubble: pieceAlpha(pb, [0, 0, 60, 40], [255, 255, 255])[8 * 60 + 8] };
// a tall page fills the width less 48 px a side, smaller only as far as its hero's foot needs, never under its fit
out.fill = [fillScale([0, 0, 1170, 1740], 0.4, null, 800), fillScale([0, 0, 1170, 1740], 0.4, 1000, 600), fillScale([0, 0, 1170, 1740], 0.5, 1700, 400)].map(r3);

// ---- the chain: spaced so the last lands on 'land', clamped; else by step
out.chain = { land: chainTimes(4, 1, 0.5, { land: 2.4 }).map(r3), clamp: chainTimes(3, 0, 0.5, { land: 0.2, min: 0.05 }).map(r3), step: chainTimes(3, 2, 0.5).map(r3) };

// ---- poses
const home = [500, 800];
const stream = (t) => piecePose('stream', t, { at: 1, dur: 1.1, home, i: 1, n: 4 });
const s0 = stream(0.9), s1 = stream(1.5), s2 = stream(3);
out.stream = { before: s0.alpha, midOff: Math.hypot(s1.dx, s1.dy) > 20, midLift: s1.lift > 0, after: [r3(s2.dx), r3(s2.dy), r3(s2.rot), r3(s2.scale), s2.alpha] };
const ar = (t) => piecePose('arrive', t, { at: 1, dur: 0.5, home, i: 0, n: 3 });
out.arrive = { before: ar(0.9).alpha, below: ar(1.05).dy > 0, home: r3(ar(4).dy) };
const ap = (t, i, hero = false) => piecePose('apart', t, { at: 1, dur: 0.75, home, i, n: 5, apart: { open: 1, close: 3, gap: 30, hero } });
out.apart = { rest: ap(0.5, 0).dy, top: r3(ap(2.5, 0).dy), mid: r3(ap(2.5, 2).dy), bottom: r3(ap(2.5, 4).dy), hero: ap(2.5, 2, true).scale > ap(2.5, 2).scale, closed: r3(ap(5, 0).dy), whole: ap(2.5, 0).alpha === 1 };
const gr = (t) => piecePose('grow', t, { at: 1, dur: 0.65, home, i: 0, n: 1 });
out.grow = [gr(0.9).alpha, r3(gr(1.3).grow) > 0 && gr(1.3).grow < 1, gr(2).grow];

// ---- a chart: five bars on one baseline, a value label over each, a gridline through them
const c = pic(500, 400, [255, 255, 255]);
for (let k = 0; k < 5; k++) { const h = 100 + k * 40; c.fill(40 + k * 90, 350 - h, 60, h, [80, 100, 130]); c.fill(55 + k * 90, 350 - h - 24, 30, 14, [20, 20, 20]); }
c.fill(0, 200, 500, 1, [225, 225, 225]);
c.fill(20, 350, 470, 2, [60, 60, 60]);
const cp = findPieces(c, { join: [8, 4] });
const bars = barPieces(cp, [0, 0, 500, 400]);
out.bars = { n: bars.length, riders: bars.map((x) => x.riders.length), lefts: bars.map((x) => cp[x.bar].box[0]) };
// a thin diagonal stretch standing on the baseline is no bar
const ln = pic(500, 400, [255, 255, 255]);
for (let k = 0; k < 3; k++) for (let y = 150; y < 350; y++) ln.fill(40 + k * 150 + Math.round((y - 150) / 3), y, 3, 1, [200, 40, 40]);
out.lineBars = barPieces(findPieces(ln, { join: [8, 4] }), [0, 0, 500, 400]).length;
// apart from the top: the first row holds, the rest part down
const apTop = (i) => piecePose('apart', 2.5, { at: 1, dur: 0.75, home, i, n: 5, apart: { open: 1, close: 3, gap: 30, top: true } }).dy;
out.apartTop = [r3(apTop(0)), r3(apTop(4))];
// the front's tag: a number read between two ticks of the same words, else the nearest label
const ticks = [{ x: 100, label: 'Year 0' }, { x: 200, label: 'Year 25' }, { x: 300, label: 'Year 50' }];
out.tick = [tickAt(ticks, 50), tickAt(ticks, 240), tickAt(ticks, 400), tickAt([{ x: 0, label: '2003: Flash' }, { x: 100, label: '2013: Solid state' }], 70), tickAt([], 5)];
// a line cut at its word spaces into balanced rows; a line with no space stays whole
const words = [[0, 90], [100, 160], [170, 300], [310, 400]], inkAt = (x) => words.some(([a, b]) => x >= a && x < b);
out.rows = [wordRows(400, 40, 240, (x) => !inkAt(x)), wordRows(400, 40, 1000, (x) => !inkAt(x)), wordRows(400, 40, 100, () => false)];
// letter gaps (1-6 px) are never word spaces, however wide a pair sets them; one kind of gap is all spaces when wide
out.spaces = [spaceWidth([2, 1, 3, 6, 2, 11, 1, 2, 12, 3, 5, 10], 46), spaceWidth([10, 10, 10], 40), spaceWidth([1, 2, 2], 40)];
const letters = [[0, 20], [24, 44], [50, 70], [82, 102], [106, 126], [138, 158], [162, 182]], inLetter = (x) => letters.some(([a, b]) => x >= a && x < b);
out.letterRows = wordRows(182, 40, 120, (x) => !inLetter(x));
// a box that cuts a word at its right edge widens to the word's end
const line = pic(300, 30, [255, 255, 255]);
for (const [a, b] of [[10, 60], [70, 120], [130, 200], [210, 260]]) line.fill(a, 8, b - a, 14, [20, 20, 20]);
out.whole = wholeWords(line, [10, 4, 150, 22], [255, 255, 255], [0, 0, 300, 30]);
// a box reaching over a neighbour's ink marks it as the neighbour's (3), its own ink as 2
const lap = pic(200, 100, [255, 255, 255]);
lap.fill(10, 10, 120, 10, [0, 0, 0]); lap.fill(10, 10, 10, 70, [0, 0, 0]); lap.fill(40, 40, 30, 20, [200, 0, 0]);
const lp = findPieces(lap, { join: [0, 0] }), big = lp.find((q) => q.box[2] > 100), m = big.mask, bw = big.box[2];
out.mask = { own: m[(15 - big.box[1]) * bw + (60 - big.box[0])], other: m[(50 - big.box[1]) * bw + (55 - big.box[0])], none: m[(70 - big.box[1]) * bw + (100 - big.box[0])] };
// a stacked bar: its segments, touching boxes, and the label over them ride it; a short bar on the baseline is a bar too
const st = pic(400, 300, [255, 255, 255]);
for (let k = 0; k < 4; k++) { const x = 40 + k * 60, h = k === 3 ? 6 : 80 + k * 30; st.fill(x, 260 - h, 30, h, [40, 60, 160]); if (k < 3) { st.fill(x, 257 - h - 20, 30, 20, [180, 150, 40]); st.fill(x, 254 - h - 30, 30, 10, [210, 60, 60]); st.fill(x + 8, 240 - h - 30, 14, 10, [20, 20, 20]); } }
const sp = findPieces(st, { join: [0, 0], minArea: 4 }), sb = barPieces(sp, [0, 0, 400, 300]);
out.stack = { n: sb.length, riders: sb.map((x) => x.riders.length) };
// a label's glyphs join into one line; a mark on another row stays apart
out.lines = lineBoxes([[10, 10, 8, 12], [20, 11, 8, 11], [30, 10, 8, 12], [10, 60, 8, 12]]);
// a chart framed by a grey line: its paper is the white inside, and its ink is the block, the frame a margin
const fr = pic(300, 200, [255, 255, 255]);
fr.fill(0, 0, 300, 2, [180, 180, 180]); fr.fill(0, 198, 300, 2, [180, 180, 180]); fr.fill(0, 0, 2, 200, [180, 180, 180]); fr.fill(298, 0, 2, 200, [180, 180, 180]);
fr.fill(100, 50, 60, 40, [40, 60, 160]);
out.framed = { ring: groundOf(fr), all: groundOf(fr, undefined, { all: true }), ink: inkBounds(fr, [0, 0, 300, 200], 16), bare: inkBounds(pic(50, 50), [0, 0, 50, 50]) };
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

test("homing pieces: the ground is the border's colour; blocks are pieces in reading order, gridlines (dashed too) stay ground; a panel is searched on its own paper", needs, () => {
  const o = probe();
  assert.deepEqual(o.ground, [250, 248, 244]);
  assert.deepEqual(o.pieces, [[18, 18, 124, 44], [218, 28, 104, 34], [38, 198, 204, 54]], "three pieces, tight and padded 2 px, no rule among them");
  assert.deepEqual(o.groundRound, [250, 248, 244], "a piece's hole takes the ground round it");
  assert.equal(o.card.outer, 1, "the card is one blob on the page");
  assert.deepEqual(o.card.inner, [[28, 28, 64, 24], [28, 118, 104, 24]], "inside it, its two lines on its own grey");
  assert.deepEqual(o.order, ["10,12", "200,10", "10,100"]);
});

test("homing alpha: the ground reaching in from the edge is clear; the bubble and the light type inside it are kept", needs, () => {
  const { alpha } = probe();
  assert.equal(alpha.corner, 0);
  assert.equal(alpha.bubble, 1);
  assert.equal(alpha.inner, 1, "white type inside a bubble is never taken for the white ground round it");
  const { pale } = probe();
  assert.deepEqual(pale, { found: 1, bubble: 1 }, "a bubble pale enough to be ink to findPieces is cut with its piece");
});

test("homing fills: a tall page takes the frame's width, set smaller only so its hero ends over the captions", needs, () => {
  assert.deepEqual(probe().fill, [0.841, 0.6, 0.5]);
});

test("homing chain: the last piece lands on its word, the spacing clamped; a step without one", needs, () => {
  const { chain } = probe();
  assert.deepEqual(chain.land, [1, 1.3, 1.6, 1.9], "1 + 3 x 0.3 + 0.5 = 2.4");
  assert.deepEqual(chain.clamp, [0, 0.05, 0.1]);
  assert.deepEqual(chain.step, [2, 2.12, 2.24]);
});

test("homing poses: stream and arrive unseen before their launch and home after; apart parts rows about the middle and closes; grow rises", needs, () => {
  const { stream, arrive, apart, grow } = probe();
  assert.equal(stream.before, 0);
  assert.ok(stream.midOff && stream.midLift, "in flight it is off home and lifted");
  assert.deepEqual(stream.after, [0, 0, 0, 1, 1], "landed: home, square, whole");
  assert.equal(arrive.before, 0);
  assert.ok(arrive.below, "it comes up from below");
  assert.equal(arrive.home, 0);
  assert.equal(apart.rest, 0);
  assert.equal(apart.top, -60);
  assert.equal(apart.mid, 0);
  assert.equal(apart.bottom, 60);
  assert.ok(apart.hero, "the hero's row stands out larger");
  assert.ok(apart.whole, "the other rows stay whole: every line still reads while the page is apart");
  assert.equal(apart.closed, 0);
  assert.deepEqual(grow, [0, true, 1]);
});

test("homing chart: bars on one baseline, each with its label riding it", needs, () => {
  const { bars } = probe();
  assert.equal(bars.n, 5);
  assert.deepEqual(bars.riders, [1, 1, 1, 1, 1]);
  assert.deepEqual(bars.lefts, [38, 128, 218, 308, 398], "left to right");
});

test("homing reads true: a line's stretch is no bar; apart can part down from the top; the front's tag reads its x; a hero line breaks at word spaces", needs, () => {
  const { lineBars, apartTop, tick, rows } = probe();
  assert.equal(lineBars, 0, "thin strokes on one baseline are a line chart, drawn on by the sweep");
  assert.deepEqual(apartTop, [0, 120], "the top row holds; the fifth parts 4 gaps down");
  assert.deepEqual(tick, ["Year 0", "Year 35", "Year 50", "2013: Solid state", null], "between 'Year 25' and 'Year 50' at 40% the tag reads Year 35");
  assert.deepEqual(rows[0], [[0, 160], [170, 400]], "two rows, cut at the space nearest half way");
  assert.deepEqual(rows[1], [[0, 400]], "room enough: one row");
  assert.deepEqual(rows[2], [[0, 400]], "no space to cut at: it stays whole");
});

test("homing cuts true: word spaces are told from letter gaps; a box widens to whole words; a box never carries a neighbour's ink; a stacked bar rises whole; a label's glyphs show as one line", needs, () => {
  const { spaces, letterRows, whole, mask, stack, lines } = probe();
  assert.equal(spaces[0], 10, "gaps of 10-12 are spaces, the 1-6 between letters are not (h/8 would take the 6)");
  assert.equal(spaces[1], 10, "all wide: all spaces");
  assert.equal(spaces[2], null, "all narrow: one word, no space (Infinity, which JSON carries as null)");
  assert.deepEqual(letterRows, [[0, 70], [82, 182]], "cut at the 12 px space, never at a 4-6 px letter gap");
  assert.deepEqual(whole, [10, 4, 191, 22], "the box ending inside the third word runs on to that word's end");
  assert.deepEqual(mask, { own: 2, other: 3, none: 0 });
  assert.equal(stack.n, 4, "the short bar on the baseline rises too");
  assert.deepEqual(stack.riders, [3, 3, 3, 0], "two segments and the label over each stack");
  assert.deepEqual(lines, [[10, 10, 28, 12], [10, 60, 8, 12]]);
});

test("homing frames true: a picture's paper is its commonest colour, not a frame round it; a chart is cropped to its ink", needs, () => {
  const { framed } = probe();
  assert.deepEqual(framed.ring, [180, 180, 180], "the ring alone reads the frame");
  assert.deepEqual(framed.all, [255, 255, 255]);
  assert.deepEqual(framed.ink, [84, 34, 92, 72], "the block padded 16 px; the frame line is margin");
  assert.deepEqual(framed.bare, [0, 0, 50, 50], "no ink: the crop as it was");
});

// Homing.of under bun on a no-op canvas: one Homing a picture and options, so a clip's frames (each its own Media)
// are each found from their own pixels, and the same frame twice is found once
const OF_PROBE = String.raw`
const fake = (w = 1, h = 1, px) => {
  const ctx = new Proxy({ canvas: null }, {
    get: (t, k) => k in t ? t[k] : k === 'getImageData' ? (_x, _y, ww, hh) => ({ data: px && ww === w && hh === h ? px : new Uint8ClampedArray(ww * hh * 4), width: ww, height: hh })
      : k === 'createImageData' ? (ww, hh) => ({ data: new Uint8ClampedArray(ww * hh * 4), width: ww, height: hh })
      : k === 'measureText' ? () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }) : () => ({ addColorStop() {} }),
  });
  const cv = { width: w, height: h, getContext: () => ctx };
  ctx.canvas = cv;
  return cv;
};
globalThis.document = { createElement: () => fake() };
globalThis.createImageBitmap = async (cv) => ({ width: cv.width, height: cv.height });
console.log = () => {};
const { canvasMedia } = await import('./src/engine/media.ts');
const { Homing } = await import('./src/engine/graphics/homing.ts');
const frame = () => {
  const W = 200, H = 100, d = new Uint8ClampedArray(W * H * 4).fill(250);
  for (let y = 20; y < 40; y++) for (let x = 20; x < 120; x++) { const i = (y * W + x) * 4; d[i] = d[i + 1] = d[i + 2] = 30; }
  return fake(W, H, d);
};
const a = await canvasMedia(frame(), 'f0'), b = await canvasMedia(frame(), 'f1');
const h = Homing.of(a, { t0: 0 });
process.stdout.write(JSON.stringify([h === Homing.of(a, { t0: 0 }), h === Homing.of(b, { t0: 0 }), h === Homing.of(a, { t0: 1 }), h.pieces.length]));
`;
test("homing reads a clip: one Homing a frame and options, kept", needs, () => {
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", OF_PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), [true, false, false, 1], "same frame kept; another frame or other options found anew");
});

test("homing is a kit: exported, in the lookprint, in its mediums, on plates, with a craft card", () => {
  const root = path.join(__dirname, "..");
  const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
  assert.match(read("engine/src/engine/graphics/index.ts"), /export \{ Homing,[^}]*\} from '\.\/homing'/);
  assert.deepEqual(require("../lib/lookprint").kitOf([read("engine/src/scenes/example-homing.ts")]).filter((k) => k === "homing"), ["homing"]);
  const mediums = require("../lib/mediums").MEDIUMS;
  assert.deepEqual(mediums.filter((m) => /example-homing/.test(m.kit)).map((m) => m.key), ["page", "chart"]);
  const plates = JSON.parse(read("bench/plates/plates.json")).filter((x) => x.scene === "example-homing").map((x) => x.id);
  assert.deepEqual(plates, ["homing", "homing-stream", "homing-apart", "homing-chart"]);
  for (const id of plates) assert.ok(fs.existsSync(path.join(root, "engine/plates", `${id}.jpg`)), `engine/plates/${id}.jpg`);
  // (its header, the comment its scene opens with, documents every param a film agent may give it)
  const header = read("engine/src/scenes/example-homing.ts").split(/\r?\n/).filter((l, i, a) => a.slice(0, i + 1).every((x) => x.startsWith("//"))).join("\n");
  assert.match(header, /image: 'media\/<[^>]+>'/, "it takes real material");
  for (const k of ["mode", "word", "land", "hero", "note", "crop", "count", "join", "from", "gap", "plot", "ticks", "backdrop", "title", "value", "lift"]) assert.match(header, new RegExp(`\\b${k}\\?:`), `its header documents ${k}`);
  const card = JSON.parse(read("library/craft/menu.json")).find((c) => c.id === "eng-homing");
  assert.ok(card && card.source[0] === "engine/src/scenes/example-homing.ts");
});
