// integrate, its pure parts: the lift gate's ground fit from a depth map (lib/util/liftguard.js fitGround),
// and the engine's matches (media.ts): levels, the match grade, Immerkaer's noise, the plate's light and the shadow's fall.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const F = require("./_fixtures");
const { fitGround } = require("../lib/util/liftguard");

/** A depth map (near white) of a level ground under a horizon at row hz: inverse depth linear in the row below it. */
function groundMap(w, h, hz, noise = 0) {
  const d = new Uint8Array(w * h);
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * noise;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[y * w + x] = Math.max(0, Math.min(255, Math.round((255 * Math.max(0, y - hz)) / (h - hz) + rnd())));
  return d;
}

test("fitGround finds the horizon of a level ground, even under a subject and noise", () => {
  const w = 300, h = 500, g = fitGround(groundMap(w, h, 150, 12), w, h);
  assert.ok(g && Math.abs(g.horizon - 150) <= 6 && g.fit > 0.95, JSON.stringify(g));
  // a subject in the middle (nearest, white) is left out by its matte
  const d = groundMap(w, h, 150), m = new Uint8Array(w * h);
  for (let y = 250; y < 480; y++) for (let x = 100; x < 200; x++) { d[y * w + x] = 255; m[y * w + x] = 255; }
  const withSubject = fitGround(d, w, h, m);
  assert.ok(withSubject && Math.abs(withSubject.horizon - 150) <= 3, JSON.stringify(withSubject));
});

test("fitGround refuses a picture with no ground: a flat wall, a ceiling falling away", () => {
  const w = 200, h = 300;
  assert.equal(fitGround(new Uint8Array(w * h).fill(90), w, h), null);
  const up = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) up.fill(255 - Math.round((255 * y) / h), y * w, (y + 1) * w);
  assert.equal(fitGround(up, w, h), null);
});

const PROBE = String.raw`
// (a 2D canvas whose pixels are a depth map: data row r is grey 4 r, so read upright, as a decoded bitmap is flipped, the top row is the nearest)
globalThis.document = { createElement: () => ({ getContext: () => ({ drawImage() {}, getImageData: (x, y, w, h) => ({ data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => (i % 4 === 3 ? 255 : 4 * Math.floor(i / 4 / w))) }) }) }) };
const M = await import('./src/engine/media.ts');
const r3 = (v) => Math.round(v * 1000) / 1000;
// a flat grey element against a contrasty warm plate
const cells = (fn, n = 64) => { const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const [r, g, b] = fn(i / (n - 1)); a[i * 3] = r; a[i * 3 + 1] = g; a[i * 3 + 2] = b; } return a; };
const el = M.levelsOf(cells((t) => [0.1 + 0.2 * t, 0.1 + 0.2 * t, 0.1 + 0.2 * t]));
const plate = M.levelsOf(cells((t) => [0.02 + 0.8 * t, 0.015 + 0.6 * t, 0.01 + 0.4 * t]));
const same = M.matchGrade(el, el);
const g = M.matchGrade(el, plate);
// the weights keep only the cells they cover
const half = M.levelsOf(cells((t) => [t, t, t]), Array.from({ length: 64 }, (_, i) => (i < 32 ? 1 : 0)));
// noise: a flat picture has none; a known Gaussian-ish noise is read back
const w = 96; let s = 3; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
const flat = new Float32Array(w * w).fill(0.5), noisy = new Float32Array(w * w);
for (let i = 0; i < w * w; i++) { let v = 0; for (let k = 0; k < 12; k++) v += rnd(); noisy[i] = 0.5 + (v - 6) * 0.02; }
// a textured plate with clean noise: 5 plain patches (sigma 0.02), 4 of fine stripes and edges (the centre one among them)
const tex = (i) => { const p = new Float32Array(w * w); for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) p[y * w + x] = 0.5 + 0.3 * (((x >> 0) + (y >> 1)) % 2 ? 1 : -1) + (i % 3) * 0.01; return p; };
const plain = () => { const p = new Float32Array(w * w); for (let i = 0; i < w * w; i++) { let v = 0; for (let k = 0; k < 12; k++) v += rnd(); p[i] = 0.5 + (v - 6) * 0.02; } return p; };
const patches = [tex(0), plain(), plain(), tex(1), tex(2), plain(), plain(), tex(3), plain()];
// light: a bright patch high on the right of a dim picture; and an even one
const lw = 16, lh = 16, l = new Float32Array(lw * lh).fill(0.05);
for (let y = 1; y < 4; y++) for (let x = 12; x < 15; x++) l[y * lw + x] = 1.5;
const even = new Float32Array(lw * lh).fill(0.2);
// the lens's depth under a point of a full-frame picture (W x H, drawn 1:1): its depth map 64 x 64
const { W: FW, H: FH } = await import('./src/format.ts');
const depth = { tex: { image: { width: 64, height: 64 }, flipY: false }, w: 64, h: 64, name: 'd' }, pic = { tex: {}, w: FW, h: FH, name: 'p' };
console.log(JSON.stringify({
  depth: [M.depthAt(depth, pic, {}, [FW / 2, 4]), M.depthAt(depth, pic, {}, [FW / 2, FH - 4]), M.depthAt(depth, pic, {}, [FW / 2, -10])].map((v) => v === null ? null : r3(v)),
  same: [r3(same.exposure), r3(same.lift)],
  gain: r3(g.exposure), lift: r3(g.lift), tint: g.tint.map(r3), tintAmt: r3(g.tintAmt),
  half: half && r3(half.hi),
  noise: [r3(M.noiseSigma(flat, w, w)), r3(M.noiseSigma(noisy, w, w))],
  median: [r3(M.medianNoise(patches, w)), r3(M.noiseSigma(patches[4], w, w)), r3(M.medianNoise([], w)), r3(M.medianNoise([plain(), tex(0)], w))],
  light: M.plateLight({ w: lw, h: lh, l }), even: M.plateLight({ w: lw, h: lh, l: even }),
  fall: [r3(M.shadowFall(1500, 700, 500, 2000)), r3(M.shadowFall(1500, 1400, 500, 2000)), r3(M.shadowFall(700, 900, 500, 2000))],
}));
`;

let probed = null;
function probe() {
  if (probed) return probed;
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: path.join(__dirname, "..", "engine"), encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  probed = JSON.parse(String(r.stdout).trim().split("\n").pop());
  return probed;
}

test("matchGrade carries the element's black and white points toward the plate's, and leaves a match alone", { skip: !F.hasBun && "no bun" }, () => {
  const p = probe();
  assert.deepEqual(p.same, [1, 0]);
  // the plate spans 0.62 of light where the element spans 0.2: the gain is capped at 1.6, then taken 70 % of the way
  assert.equal(p.gain, 1.42);
  assert.ok(p.lift < 0 && p.lift >= -0.03, String(p.lift));
  // the warm plate's cast: red full, blue lower, a little of it laid on
  assert.equal(p.tint[0], 1);
  assert.ok(p.tint[2] < 0.6 && p.tintAmt > 0.1 && p.tintAmt <= 0.175, JSON.stringify(p));
  assert.ok(p.half < 0.55, String(p.half));
});

test("noiseSigma reads a flat picture as clean and a known noise back", { skip: !F.hasBun && "no bun" }, () => {
  const [flat, noisy] = probe().noise;
  assert.equal(flat, 0);
  // 12 uniforms summed: sigma 1, times 0.02
  assert.ok(Math.abs(noisy - 0.02) < 0.003, String(noisy));
});

test("medianNoise reads a textured picture's own noise: patches of fine texture are outvoted, a lone one is no worse than the old centre read", { skip: !F.hasBun && "no bun" }, () => {
  const [med, centre, none, pair] = probe().median;
  // (the centre patch, the old single read, takes the stripes for a noise of tens of times the real one)
  assert.ok(centre > 0.2, String(centre));
  assert.ok(Math.abs(med - 0.02) < 0.004, `the median of nine: ${med}`);
  assert.equal(none, 0);
  assert.ok(pair > 0.02 && pair < centre, String(pair));
});

test("plateLight finds a hard source high on the right; an even plate is soft and lit from the camera", { skip: !F.hasBun && "no bun" }, () => {
  const { light, even } = probe();
  assert.ok(light.x > 0.6 && light.z > 0 && light.hard > 0.9, JSON.stringify(light));
  assert.ok(even.hard === 0 && even.z < 0, JSON.stringify(even));
});

test("depthAt reads the lens's depth map under a screen point, as the shader does; none off the picture", { skip: !F.hasBun && "no bun" }, () => {
  const [top, foot, off] = probe().depth;
  // (data row 63, grey 252, at the top; row 0 at the foot)
  assert.ok(Math.abs(top - 252 / 255) < 0.01, String(top));
  assert.ok(foot < 0.01, String(foot));
  assert.equal(off, null);
});

test("shadowFall foreshortens the shadow toward the horizon, and never past it", { skip: !F.hasBun && "no bun" }, () => {
  const [far, nearHorizon, above] = probe().fall;
  // (1500 - 700) / (2000 + 500)
  assert.equal(far, 0.32);
  assert.equal(nearHorizon, 0.04);
  assert.equal(above, 0.02);
});
