require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const { periodPeak, PERIOD_MAX } = require("./_period");

// a seeded noise tile, blurred a little so it reads as a surface and not as pixel noise
function tile(n, seed) {
  let s = seed >>> 0;
  const rnd = () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296;
  const raw = Float32Array.from({ length: n * n }, () => rnd() * 255);
  const out = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let v = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) v += raw[((y + dy + n) % n) * n + ((x + dx + n) % n)];
    out[y * n + x] = v / 9;
  }
  return { at: (x, y) => out[(((y % n) + n) % n) * n + (((x % n) + n) % n)], rnd };
}

const W = 720, H = 900, T = 160;

test("periodPeak: a tile repeated across the frame peaks at its period", () => {
  const { at } = tile(T, 1), img = new Float32Array(W * H);
  // (a light falloff on top, as a ground has: the high pass must ignore it)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) img[y * W + x] = at(x, y) * (0.6 + 0.4 * Math.exp(-((x - 360) ** 2 + (y - 450) ** 2) / 2e5));
  const r = periodPeak(img, W, H, { stride: 2 });
  assert.ok(r.peak > 0.8, JSON.stringify(r));
  assert.equal(r.at % T, 0, JSON.stringify(r));
});

test("periodPeak: the same tile turned, mirrored and shifted per cell shows no period", () => {
  const { at, rnd } = tile(T, 1), img = new Float32Array(W * H);
  const cells = new Map();
  const cell = (cx, cy) => {
    const k = `${cx},${cy}`;
    if (!cells.has(k)) cells.set(k, { rot: Math.floor(rnd() * 4), flip: rnd() < 0.5, ox: Math.floor(rnd() * T), oy: Math.floor(rnd() * T) });
    return cells.get(k);
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = cell(Math.floor(x / T), Math.floor(y / T));
    let u = x % T, v = y % T;
    if (c.flip) u = T - 1 - u;
    for (let i = 0; i < c.rot; i++) [u, v] = [v, T - 1 - u];
    img[y * W + x] = at(u + c.ox, v + c.oy);
  }
  const r = periodPeak(img, W, H, { stride: 2 });
  assert.ok(r.peak < PERIOD_MAX, JSON.stringify(r));
});

test("periodPeak: refuses a short buffer", () => {
  assert.throws(() => periodPeak(new Float32Array(10), 100, 100), /values for/);
});
