// The kit's text mode (graphics/ascii.ts, ported from ascii.rest): the 2x4 glyph match, a picture as cells (shaded and
// as a logo, its palette lifted on the dark page), the fields, the starfield and the fx (glint, scan, glitch,
// dissolve, type-in, reflection), each a pure function of its grid, t and a seed. The pure paths run under bun on
// synthetic pixels; the canvas paths (samplePicture, asciiText, AsciiRelook, draw) are judged on the plates.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
globalThis.document = { createElement: () => ({ getContext: () => ({}) }) };
const A = await import('./src/engine/graphics/ascii.ts');
const out = {};
const txt = (g) => Array.from({ length: g.rows }, (_, r) => String.fromCharCode(...g.chars.slice(r * g.cols, (r + 1) * g.cols))).join('\n');

// ---- the match: blank, solid, a glyph's own blocks give that glyph
out.pick = { blank: A.pickGlyph([0, 0, 0, 0, 0, 0, 0, 0.05]), solid: A.pickGlyph([0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9]),
  under: A.pickGlyph([0, 0, 0, 0, 0, 0, 0.55, 0.55]), slash: A.pickGlyph([0, 0.24, 0.02, 0.63, 0.55, 0.1, 0.41, 0]), offset: A.pickGlyph([9, 0, 0, 0, 0, 0, 0, 0, 0.55, 0.55], 2) };

// ---- a picture: 6 x 3 cells (24 x 24 px); a red disc on clear, shaded and as a logo
const cols = 6, rows = 3, W = cols * 4, H = rows * 8, px = new Uint8ClampedArray(W * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = (y * W + x) * 4, d = Math.hypot(x + 0.5 - 12, y + 0.5 - 12), lit = 1 - d / 12;
  if (d < 11) { px[i] = 120 + 120 * lit; px[i + 1] = 20; px[i + 2] = 20; px[i + 3] = 255; }
}
const shade = A.asciiImage({ data: px, width: W, height: H }, cols, rows);
const logo = A.asciiImage({ data: px, width: W, height: H }, cols, rows, { style: 'logo' });
const sh = String.fromCharCode(...shade.chars), lg = String.fromCharCode(...logo.chars);
out.image = { shadeCentre: sh[1 * cols + 2], shadeCorner: sh[0], ramp: [...sh].every((c) => (' ' + A.RAMPS.shade).includes(c)),
  logoCentre: lg[1 * cols + 2], logoEdge: lg[1 * cols + 0], logoTop: lg.slice(0, cols), colors: shade.colors.length, lifted: shade.lifted[0], red: shade.colors[0][0] > shade.colors[0][1] };
const brighter = A.asciiImage({ data: px, width: W, height: H }, cols, rows, { gamma: 0.5 });
out.image.gamma = [...brighter.chars].reduce((s, c) => s + A.RAMPS.shade.indexOf(String.fromCharCode(c)), 0) >= [...shade.chars].reduce((s, c) => s + A.RAMPS.shade.indexOf(String.fromCharCode(c)), 0);
const floored = A.asciiImage({ data: px, width: W, height: H }, cols, rows, { floor: 4 });
out.image.floor = Math.min(...[...floored.chars].map((c, i) => (floored.cover[i] >= 0.5 ? A.RAMPS.shade.indexOf(String.fromCharCode(c)) : 99)));
out.image.floorFree = Math.min(...[...shade.chars].map((c, i) => (shade.cover[i] >= 0.5 ? A.RAMPS.shade.indexOf(String.fromCharCode(c)) : 99)));
let threw = '';
try { A.asciiImage({ data: px, width: 10, height: 10 }, cols, rows); } catch (e) { threw = String(e.message); }
out.image.size = /4x8 a cell/.test(threw);

// ---- colours: a dark blue lifted to read on the page, a black to the light ink, a grey kept a grey; gain lifts further
const lum = (c) => c.reduce((s, v) => s + v, 0);
out.lift = { blue: A.liftColor([10, 20, 90]), black: A.liftColor([0, 0, 0]), dimBlack: A.liftColor([0, 0, 0], true), more: lum(A.liftColor([90, 10, 10], false, 1.8)) > lum(A.liftColor([90, 10, 10])) };
out.gradient = A.gradientOf(['#000000', '#ffffff'], 3);
out.hash = [A.asciiHash(1, 2, 3), A.asciiHash(1, 2, 3), A.asciiHash(1, 2, 4)];

// ---- fields: a disc solid in its region only; the plasma and sea as the source draws them, the same frame twice
const g = new A.AsciiGrid(16, 8, 14);
A.asciiField(g, (x, y, t, at) => at.r < 0.5, 0, { region: { x: 4, y: 2, cols: 8, rows: 4 } });
out.field = { inside: g.chars[4 * 16 + 8] !== 32, outside: g.chars[0] === 32, solid: String.fromCharCode(g.chars[4 * 16 + 8]) };
const p1 = new A.AsciiGrid(32, 12, 14), p2 = new A.AsciiGrid(32, 12, 14);
A.asciiField(p1, A.FIELDS.plasma.fn, 1.3, A.FIELDS.plasma); A.asciiField(p2, A.FIELDS.plasma.fn, 1.3, A.FIELDS.plasma);
out.plasma = { same: txt(p1) === txt(p2), drawn: p1.chars.filter((c) => c !== 32).length, loops: (() => { const q = new A.AsciiGrid(32, 12, 14); A.asciiField(q, A.FIELDS.plasma.fn, 1.3 + 8, A.FIELDS.plasma); return txt(q) === txt(p1); })() };
const sea = new A.AsciiGrid(32, 12, 14);
A.asciiField(sea, A.FIELDS.sea.fn, 0, A.FIELDS.sea);
out.sea = { skyEmpty: sea.chars.slice(0, 32).every((c) => c === 32), surface: [...txt(sea)].some((c) => '~/\\'.includes(c)) };
const storm = new A.AsciiGrid(32, 12, 14);
A.asciiField(storm, A.FIELDS.storm.fn, 0, A.FIELDS.storm);
out.storm = [...txt(storm)].every((c) => ' -\\|/\n'.includes(c));
const sky = new A.AsciiGrid(40, 20, 14);
A.asciiStars(sky, 2, { count: 40 });
out.stars = sky.chars.filter((c) => c !== 32).length;

// ---- fx on a small grid: a bar of 8s over two rows
const src = new A.AsciiGrid(12, 4, 14);
for (let x = 2; x < 10; x++) for (const y of [1, 2]) src.put(y * 12 + x, 56, [200, 40, 40]);
const glint = new A.AsciiGrid(12, 4, 14); glint.copyFrom(src); A.asciiGlint(glint, 0.5);
out.glint = { slashes: glint.chars.filter((c) => c === 47).length, lifted: Math.max(...Array.from({ length: 48 }, (_, i) => glint.rgba[i * 4 + 1])) > 40, still: (() => { const q = new A.AsciiGrid(12, 4, 14); q.copyFrom(src); A.asciiGlint(q, 1); return txt(q) === txt(src); })() };
const scan = new A.AsciiGrid(12, 4, 14); A.asciiScan(scan, src, 0.7, { reveal: true });
out.scan = txt(scan).split('\n');
const done = new A.AsciiGrid(12, 4, 14); A.asciiScan(done, src, 1, { reveal: true });
out.scanDone = txt(done) === txt(src);
const gl1 = new A.AsciiGrid(12, 4, 14), gl2 = new A.AsciiGrid(12, 4, 14);
A.asciiGlitch(gl1, src, 0.1, { amount: 1, seed: 2 }); A.asciiGlitch(gl2, src, 0.1, { amount: 1, seed: 2 });
out.glitch = { same: txt(gl1) === txt(gl2), changed: txt(gl1) !== txt(src) };
const ranks = A.dissolveRanks(12, 4, { seed: 1 });
const sorted = Array.from(ranks).sort((a, b) => a - b);
out.ranks = { even: sorted.every((v, i) => Math.abs(v - (i + 0.5) / 48) < 1e-6) };
const dz = (k, leave) => { const q = new A.AsciiGrid(12, 4, 14); A.asciiDissolve(q, src, k, ranks, { leave }); return q.chars.filter((c) => c === 56).length; };
out.dissolve = [dz(0), dz(1), dz(1, true), dz(0, true)];
const typed = new A.AsciiGrid(12, 4, 14); A.asciiTypeIn(typed, src, 3);
out.typed = txt(typed).split('\n')[1];
out.typeSeconds = [A.typeInSeconds(40), A.typeInSeconds(300)];
const refl = new A.AsciiGrid(12, 10, 14), tall = new A.AsciiGrid(12, 10, 14);
for (let x = 2; x < 10; x++) tall.put(1 * 12 + x, 56, [200, 40, 40]), tall.put(2 * 12 + x, 56, [200, 40, 40]);
tall.put(1 * 12 + 2, 112, [200, 40, 40]);
A.asciiReflect(refl, tall, 0, { gap: 1 });
const blocks = new A.AsciiGrid(12, 10, 14); A.asciiReflect(blocks, tall, 0, { gap: 1, char: '░' });
out.reflect = { rows: [4, 5].map((y) => refl.chars.slice(y * 12, y * 12 + 12).filter((c) => c !== 32).length), flipped: refl.chars.includes(98) && !refl.chars.includes(112),
  blocks: blocks.chars.filter((c) => c === 0x2591).length, above: refl.chars.slice(0, 36).every((c) => c === 32) };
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

test("pickGlyph: blank under 0.1, 8 when every block is over 0.8, else the glyph whose 2x4 ink is nearest", needs, () => {
  const { pick } = probe();
  assert.deepEqual(pick, { blank: " ", solid: "8", under: "_", slash: "/", offset: "_" });
});

test("asciiImage: a shaded disc is dense at its bright centre and lightest at its corner; as a logo, 8 inside and an edge glyph at its rim; the palette lifted; a floor keeps covered cells dense", needs, () => {
  const { image } = probe();
  assert.ok(" .".includes(image.shadeCorner), `the corner's sliver of ink is the lightest shade (${image.shadeCorner})`);
  assert.equal(image.shadeCentre, "@", "the brightest cell takes the ramp's densest");
  assert.equal(image.ramp, true);
  assert.equal(image.logoCentre, "8");
  assert.equal(image.logoEdge, "d", "the left rim matched to the glyph whose ink is on its right");
  assert.equal(image.logoTop, "_p88q,", "the top rim: an underscore and p, q curving in");
  assert.ok(image.colors >= 1 && image.colors <= 8);
  assert.equal(image.red, true);
  assert.equal(image.gamma, true, "gamma under 1 lifts the mid tones");
  assert.ok(image.floorFree < 4 && image.floor >= 4, `floor 4: no covered cell lighter than the ramp's 5th step (${image.floorFree} -> ${image.floor})`);
  assert.equal(image.size, true, "pixels not 4x8 a cell are refused");
});

test("liftColor, gradientOf, asciiHash: a dark colour lifted to read, a black to the page's ink; stops spread; the hash is seeded", needs, () => {
  const { lift, gradient, hash } = probe();
  assert.ok(lift.blue[2] > 90, `lifted (${lift.blue})`);
  assert.deepEqual(lift.black, [232, 235, 239]);
  assert.notDeepEqual(lift.dimBlack, [232, 235, 239], "dim keeps a black a grey");
  assert.equal(lift.more, true, "a gain lifts further");
  // (spread in oklch, palette.ts: the middle of black to white is the perceptual mid grey, L 0.5)
  assert.deepEqual(gradient, [[0, 0, 0], [99, 99, 99], [255, 255, 255]]);
  assert.equal(hash[0], hash[1]);
  assert.notEqual(hash[0], hash[2]);
  assert.ok(hash[0] >= 0 && hash[0] < 1);
});

test("asciiField and FIELDS: a shape drawn only in its region; the plasma the same frame twice and looping on its period; the sea's sky empty over its surface strokes; the storm drawn in wind strokes", needs, () => {
  const { field, plasma, sea, storm } = probe();
  assert.deepEqual(field, { inside: true, outside: true, solid: "@" });
  assert.equal(plasma.same, true);
  assert.equal(plasma.loops, true);
  assert.ok(plasma.drawn > 100, `the plasma fills its grid (${plasma.drawn})`);
  assert.deepEqual(sea, { skyEmpty: true, surface: true });
  assert.equal(storm, true);
});

test("asciiStars: as many stars as asked, at most (their twinkle may blank a few)", needs, () => {
  const { stars } = probe();
  assert.ok(stars > 20 && stars <= 41, `stars (${stars})`);
});

test("the fx: glint turns solid cells in its core to slashes and lifts them, and is the source outside its sweep; scan reveals down to its line; glitch is seeded and breaks the picture", needs, () => {
  const { glint, scan, scanDone, glitch } = probe();
  assert.ok(glint.slashes >= 2 && glint.slashes <= 8, `slashes (${glint.slashes})`);
  assert.equal(glint.lifted, true);
  assert.equal(glint.still, true);
  assert.equal(scan[1], "  88888888  ", "the row above the line revealed");
  assert.equal(scan[2], "  ────────  ", "the line across the ink's own box");
  assert.equal(scanDone, true);
  assert.deepEqual(glitch, { same: true, changed: true });
});

test("dissolve, typeIn, reflect: ranks spread evenly; nothing in at 0, all in at 1, all gone leaving; the first cells typed behind a cursor; the ink mirrored under its box", needs, () => {
  const { ranks, dissolve, typed, typeSeconds, reflect } = probe();
  assert.equal(ranks.even, true);
  assert.deepEqual(dissolve, [0, 16, 0, 16]);
  assert.equal(typed, "  888▌      ");
  assert.deepEqual(typeSeconds, [1, 3]);
  assert.deepEqual(reflect.rows, [8, 8]);
  assert.equal(reflect.flipped, true, "a p mirrored is a b");
  assert.equal(reflect.blocks, 16, "or every cell in the source's block");
  assert.equal(reflect.above, true);
});
