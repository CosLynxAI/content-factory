// The kit's parallax from one photo (graphics/parallax.ts): the depth cuts (1-D k-means on the depth histogram), the
// two hole fills (push-pull, the mirrored column fill), the feather, the photo's grain, the bands (the subject in
// none, nearer bands clear over it, the far band the whole frame, holes filled) and the camera keys. The pure paths
// run under bun on synthetic pixels.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
globalThis.document = { createElement: () => ({ getContext: () => ({}) }) };
const { depthCuts, pushPull, mirrorFill, feather, grainOf, bandsOf, parallaxKeys } = await import('./src/engine/graphics/parallax.ts');
const { W, H } = await import('./src/engine/gl.ts');
const r3 = (v) => Math.round(v * 1000) / 1000;
const out = {};

// ---- depth cuts: three clusters split between them; nothing from an empty histogram
const hist = new Float64Array(256); hist[20] = 100; hist[120] = 100; hist[230] = 100;
const two = new Float64Array(256); two[10] = 50; two[200] = 50;
out.cuts = { three: depthCuts(hist, 3).map(r3), two: depthCuts(two, 2).map(r3), empty: depthCuts(new Float64Array(256), 3), one: depthCuts(hist, 1) };

// ---- fills: a hole in a constant field takes the field; a hole in a ramp takes a value between its edges; the
// mirror copies the column's own pixels reflected at the hole's edge; known pixels are kept
const w = 8, h = 8;
const c1 = new Float32Array(w * h).fill(50), k1 = new Float32Array(w * h).fill(1);
for (const i of [27, 28, 35, 36]) { c1[i] = 0; k1[i] = 0; }
pushPull(c1, k1, w, h, 1);
const ramp = Float32Array.from({ length: w * h }, (_, i) => (i % w) * 10), kr = new Float32Array(w * h).fill(1);
for (let y = 0; y < h; y++) { ramp[y * w + 4] = -999; kr[y * w + 4] = 0; }
pushPull(ramp, kr, w, h, 1);
// a column 0..7 down; rows 5..7 a hole touching the bottom: mirrored from rows 4, 3, 2
const col = Float32Array.from({ length: w * h }, (_, i) => Math.floor(i / w) * 10), kc = new Float32Array(w * h).fill(1);
for (let i = 5 * w; i < w * h; i++) { col[i] = -1; kc[i] = 0; }
mirrorFill(col, kc, w, h, 1, 0);
out.fill = {
  flat: [27, 28, 35, 36].map((i) => r3(c1[i])),
  kept: c1[0],
  ramp: ramp.filter((_, i) => i % w === 4).every((v) => v > 30 && v < 50),
  mirror: [5, 6, 7].map((y) => col[y * w]),
  mirrorKept: col[4 * w],
};

// ---- feather: radius 0 is the mask; a step softens symmetrically and keeps its total
const step = Float32Array.from({ length: 32 * 4 }, (_, i) => (i % 32 < 16 ? 1 : 0));
const f = feather(step, 32, 4, 3);
out.feather = { zero: feather(step, 32, 4, 0) === step, mid: [r3(f[15]), r3(f[16])], ends: [r3(f[0]), r3(f[31])], sum: r3(Array.from(f.slice(0, 32)).reduce((s, v) => s + v, 0)) };

// ---- grain: a flat picture has none; a checker of +-20 has it
const px = (W_, H_, fn) => { const d = new Uint8ClampedArray(W_ * H_ * 4); for (let y = 0; y < H_; y++) for (let x = 0; x < W_; x++) { const v = fn(x, y), i = (y * W_ + x) * 4; d[i] = v[0]; d[i + 1] = v[1]; d[i + 2] = v[2]; d[i + 3] = v[3] ?? 255; } return { data: d, width: W_, height: H_ }; };
out.grain = [grainOf(px(16, 16, () => [100, 100, 100])), grainOf(px(16, 16, (x, y) => ((x + y) % 2 ? [120, 120, 120] : [80, 80, 80])))];

// ---- bands: a picture whose depth rises down the frame (far at the top), a subject square in the middle
const S = 48;
const photo = px(S, S, (x, y) => [x * 5, y * 5, 128]);
const depth = px(S, S, (x, y) => { const v = Math.round((y / (S - 1)) * 255); return [v, v, v]; });
const cut = px(S, S, (x, y) => [0, 0, 0, x >= 18 && x < 30 && y >= 18 && y < 30 ? 255 : 0]);
const res = bandsOf(photo, depth, cut, { bands: 3, subjectDepth: 0.5, grain: false, soft: 2 });
const A = (b, x, y) => res.bands[b].rgba[(y * S + x) * 4 + 3];
const C = (b, x, y) => Array.from(res.bands[b].rgba.slice((y * S + x) * 4, (y * S + x) * 4 + 3));
out.bands = {
  n: res.bands.length, cuts: res.cuts.map((v) => r3(v)), subject: res.subject,
  farWhole: Array.from({ length: S * S }, (_, i) => res.bands[0].rgba[i * 4 + 3]).every((a) => a === 255),
  // the far band's colour is the photo's own where it is the far band, and filled (not black) under the subject
  farOwn: C(0, 4, 2), farUnder: C(0, 24, 24).some((v) => v > 0),
  nearTop: A(2, 4, 2), nearBottom: A(2, 4, S - 2),
  nearOverSubject: A(2, 24, 28),
  ranges: res.bands.map((b) => [r3(b.lo), r3(b.hi)]),
  shares: r3(res.bands.reduce((s, b) => s + b.share, 0)),
};
let threw = '';
try { bandsOf(photo, px(8, 8, () => [0, 0, 0]), null); } catch (e) { threw = String(e.message); }
out.bands.size = /one size/.test(threw);

// ---- camera keys: high, down past rest by t0 + 2, trucking right and pushing in to t1
const keys = parallaxKeys(1, 7);
out.keys = keys.map((k) => [k.t, r3(k.x - W / 2), r3(k.y - H / 2), r3(k.z)]);
out.keysShort = parallaxKeys(0, 1).map((k) => k.t);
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

test("depthCuts: k clusters split half-way between their centres, ascending; nothing for an empty histogram or one band", needs, () => {
  const { cuts } = probe();
  assert.deepEqual(cuts.three, [70.5, 175.5]);
  assert.deepEqual(cuts.two, [105.5]);
  assert.deepEqual(cuts.empty, []);
  assert.deepEqual(cuts.one, []);
});

test("fills: push-pull takes the field round a hole and keeps the known; the mirror copies the column reflected at the hole's edge", needs, () => {
  const { fill } = probe();
  assert.deepEqual(fill.flat, [50, 50, 50, 50]);
  assert.equal(fill.kept, 50);
  assert.equal(fill.ramp, true, "a ramp's hole lies between its edges");
  assert.deepEqual(fill.mirror, [40, 30, 20], "rows 5, 6, 7 from rows 4, 3, 2");
  assert.equal(fill.mirrorKept, 40);
});

test("feather and grain: radius 0 is the mask, a step softens about its edge keeping its total; a flat picture has no grain", needs, () => {
  const { feather, grain } = probe();
  assert.equal(feather.zero, true);
  assert.ok(feather.mid[0] > 0.5 && feather.mid[0] < 1 && feather.mid[1] < 0.5 && feather.mid[1] > 0, `soft at the edge (${feather.mid})`);
  assert.ok(Math.abs(feather.mid[0] + feather.mid[1] - 1) < 0.01, "symmetric about it");
  assert.deepEqual(feather.ends, [1, 0]);
  assert.ok(Math.abs(feather.sum - 16) < 0.01, `its total kept (${feather.sum})`);
  assert.equal(grain[0], 0);
  assert.ok(grain[1] >= 30, `a checker's grain (${grain[1]})`);
});

test("bandsOf: the far band the whole frame, its holes filled; nearer bands at their depth and clear over the subject; one size only", needs, () => {
  const { bands } = probe();
  assert.equal(bands.n, 3);
  assert.equal(bands.cuts.length, 2);
  assert.ok(bands.cuts[0] < bands.cuts[1], "far to near");
  assert.equal(bands.subject, 1, "a subject at depth 0.5 sits in the middle band");
  assert.equal(bands.farWhole, true);
  assert.deepEqual(bands.farOwn, [20, 10, 128], "its own pixels where it is the far band");
  assert.equal(bands.farUnder, true, "the hole under the subject is filled");
  assert.equal(bands.nearTop, 0);
  assert.equal(bands.nearBottom, 255);
  assert.equal(bands.nearOverSubject, 0, "a band nearer than the subject's is clear over it");
  assert.deepEqual(bands.ranges[0][0], 0);
  assert.deepEqual(bands.ranges[2][1], 1);
  assert.ok(Math.abs(bands.shares - 1) < 1e-6, "every pixel in one band");
  assert.equal(bands.size, true, "a depth map of another size is refused");
});

test("parallaxKeys: high at t0, down past rest by t0 + 2, trucking right and pushing in to t1; a short shot keeps its keys in order", needs, () => {
  const { keys, keysShort } = probe();
  assert.deepEqual(keys.map((k) => k[0]), [1, 3, 7]);
  assert.ok(keys[0][2] < 0 && keys[1][2] > 0, "from above to just below rest");
  assert.deepEqual([keys[0][1], keys[1][1]], [0, 0]);
  assert.ok(keys[2][1] > 0, "trucks right");
  assert.ok(keys[0][3] === 1 && keys[1][3] > 1 && keys[2][3] > keys[1][3], "pushes in over the shot");
  assert.ok(Math.abs(keys[2][3] - 1.02) < 1e-6);
  assert.deepEqual(keysShort, [0, 1, 1]);
});
