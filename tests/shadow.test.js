// Every 2D kit's shadow (engine/src/engine/graphics/shadow.ts): run under bun against a Canvas2D stand-in that
// records each layer's shadow state. A shadow lands in the ground's own hue (within 20 degrees, at least half its
// chroma), never a grey smudge; and every shadow in a frame falls one way (within 25 degrees) whatever each kit's
// transform, because they all read the shot's one light.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
const mul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
let layers = [];
class Ctx {
  constructor() { this.T = [1, 0, 0, 1, 0, 0]; this.stack = []; this.shadowColor = 'transparent'; this.shadowBlur = 0; this.shadowOffsetX = 0; this.shadowOffsetY = 0; this.globalCompositeOperation = 'source-over'; }
  save() { this.stack.push([this.T.slice(), this.shadowColor, this.shadowBlur, this.shadowOffsetX, this.shadowOffsetY, this.globalCompositeOperation]); }
  restore() { [this.T, this.shadowColor, this.shadowBlur, this.shadowOffsetX, this.shadowOffsetY, this.globalCompositeOperation] = this.stack.pop(); }
  translate(x, y) { this.T = mul(this.T, [1, 0, 0, 1, x, y]); }
  scale(x, y) { this.T = mul(this.T, [x, 0, 0, y, 0, 0]); }
  rotate(a) { this.T = mul(this.T, [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]); }
  getTransform() { const [a, b, c, d, e, f] = this.T; return { a, b, c, d, e, f }; }
  beginPath() {} rect() {}
  fill() { layers.push({ colour: this.shadowColor, blur: this.shadowBlur, op: this.globalCompositeOperation, x: this.shadowOffsetX + this.T[4], y: this.shadowOffsetY + this.T[5] }); }
}
const S = await import('./src/engine/graphics/shadow.ts');
const { oklch, parseColour } = await import('./src/engine/palette.ts');
const toLin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const out = { colour: [], frames: [] };
// (colour: each layer multiplied onto its ground, in the canvas's sRGB, compared with the ground in oklch)
for (const ground of ['#2E5BFF', '#E8D9B5', '#7A1F2B', '#1F6F4A', '#C4552D']) {
  S.setShotLight([540, 900], 1000, ground);
  layers = [];
  const c = new Ctx();
  S.castShadow(c, () => c.fill(), { height: 1 });
  const g = parseColour(ground).lin.map(toSrgb), [, Cg, hg] = oklch(parseColour(ground).lin);
  for (const l of layers) {
    const { lin, a } = parseColour(l.colour), s = lin.map(toSrgb);
    const px = g.map((v, i) => v * (1 - a) + v * s[i] * a).map(toLin), [, C, h] = oklch(px);
    let dh = Math.abs(((h - hg) * 180) / Math.PI) % 360; if (dh > 180) dh = 360 - dh;
    out.colour.push({ ground, dh: +dh.toFixed(2), chroma: +(C / Cg).toFixed(3), op: l.op });
  }
}
// (direction: one frame per light, the same shadow cast under different kits' transforms)
for (const at of [[540, 900], [200, 300], [900, 1600], [1000, 200]]) {
  S.setShotLight(at, 1000, '#E8D9B5');
  const angles = [];
  for (const [tx, ty, rot, sc] of [[0, 0, 0, 1], [300, 900, 0.7, 2], [800, 200, -1.4, 0.5], [500, 1500, 3, 4]]) {
    layers = [];
    const c = new Ctx();
    c.translate(tx, ty); c.rotate(rot); c.scale(sc, sc);
    const e0 = c.T[4], f0 = c.T[5];
    S.castShadow(c, () => c.fill(), { height: 0.8 });
    for (const l of layers) angles.push(Math.atan2(l.y - f0, l.x - e0));
    // (type's one-layer shadow state, too)
    S.shadowStyle(c, { height: 0.8 });
    angles.push(Math.atan2(c.shadowOffsetY, c.shadowOffsetX));
  }
  const mean = Math.atan2(angles.reduce((s, a) => s + Math.sin(a), 0), angles.reduce((s, a) => s + Math.cos(a), 0));
  out.frames.push({ at, spread: Math.max(...angles.map((a) => Math.abs(Math.atan2(Math.sin(a - mean), Math.cos(a - mean))) * 180 / Math.PI)) });
}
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

test("a shadow lands in the ground's own hue and keeps at least half its chroma, multiplied", needs, () => {
  const { colour } = probe();
  assert.equal(colour.length, 10, "two layers on each of five grounds");
  for (const l of colour) {
    assert.ok(l.dh <= 20, `${l.ground}: hue ${l.dh} degrees off the ground's`);
    assert.ok(l.chroma >= 0.5, `${l.ground}: chroma ${l.chroma} of the ground's`);
    assert.equal(l.op, "multiply");
  }
});

test("every shadow in a frame falls one way, whatever the kit's transform", needs, () => {
  const { frames } = probe();
  for (const f of frames) assert.ok(f.spread <= 25, `light at ${f.at}: offsets ${f.spread.toFixed(1)} degrees apart`);
});
