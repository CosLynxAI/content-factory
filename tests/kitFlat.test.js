// The kit's flat pictures (graphics/objects.ts' FlatScene): the subject's own picture built from data for example-handoff's
// `word` cuts. Run under bun against a Canvas2D stand-in: a sparse drawing is fitted up to
// fill the frame and a backdrop never is; a part's anchor (a row's is the copy nearest its middle); the labels laid out
// on their part's side, inside where words are read, never closer than a tag's height; a part it cannot draw warned
// once and left out. The pictures themselves are looked at in the plates, not checked here.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");
const PROBE = String.raw`
class Path { constructor() {} moveTo() {} lineTo() {} closePath() {} arc() {} ellipse() {} rect() {} roundRect() {} addPath() {} }
globalThis.Path2D = Path;
globalThis.DOMMatrix = class { constructor(m) { this.m = m; } };
class Ctx { constructor() { this.font = '10px "x"'; } measureText(s) { const px = parseFloat(/([\d.]+)px/.exec(this.font)[1]); return { width: Array.from(s).length * px * 0.55, actualBoundingBoxAscent: px * 0.8, actualBoundingBoxDescent: px * 0.2, fontBoundingBoxAscent: px * 0.8, fontBoundingBoxDescent: px * 0.2 }; }
  setTransform() {} clearRect() {} fill() {} isPointInPath() { return false; } isPointInStroke() { return false; } getImageData(x, y, w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; } }
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => new Ctx() }), fonts: { check: () => true } };
const warns = [];
console.warn = (m) => warns.push(String(m));
const { FlatScene } = await import('./src/engine/graphics/objects.ts');
const r1 = (v) => Math.round(v * 10) / 10;
const out = {};

// a small drawing in the frame's middle: fitted up about its middle; with a frame-wide backdrop, the backdrop stays as drawn
{
  const small = new FlatScene({ parts: [{ name: 'a', rect: [440, 860, 200, 200] }] });
  const a = small.anchor('a');
  out.fit = { at: a.at.map(r1), r: r1(a.r) };
  const withBack = new FlatScene({ parts: [{ name: 'back', rect: [0, 0, 1080, 1920] }, { name: 'a', rect: [440, 860, 200, 200] }] });
  out.back = { back: withBack.anchor('back').box, a: withBack.anchor('a').at.map(r1) };
  const full = new FlatScene({ parts: [{ rect: [0, 0, 1080, 1920] }, { name: 'a', rect: [60, 200, 960, 1500] }] });
  out.full = full.anchor('a').box.map(r1);
}
// a grid's anchor is the copy nearest its middle, its box the whole grid
{
  const s = new FlatScene({ parts: [{ rect: [0, 0, 1080, 1920] }, { name: 'cells', rect: [100, 300, 60, 60], repeat: { cols: 5, rows: 5, step: [225, 225] } }] });
  const a = s.anchor('cells');
  out.grid = { at: a.at.map(r1), r: r1(a.r), box: a.box.map(r1) };
}
// labels: on their part's side of the frame, inside the reading box, a tag's height apart at least
{
  const parts = [{ rect: [0, 0, 1080, 1920] }, ...[0, 1, 2, 3].map((k) => ({ name: 'left ' + k, label: true, circle: [250, 600 + k * 20, 30] })), { name: 'right', label: true, circle: [850, 1500, 40] }];
  const s = new FlatScene({ parts });
  const tags = s.tags.map((t) => ({ side: t.side, box: t.box.map(r1) }));
  out.tags = tags;
}
// a part with no shape it can draw is warned and left out
{
  warns.length = 0;
  const s = new FlatScene({ parts: [{ name: 'ghost' }, { name: 'ok', circle: [500, 500, 50] }] });
  out.bad = { warned: warns.some((w) => /ghost/.test(w)), ghost: s.anchor('ghost'), ok: !!s.anchor('ok') };
}
// a part written as a box ({ shape, x, y, w, h, color }) is read as the shape it names in that box
{
  const s = new FlatScene({ parts: [{ rect: [0, 0, 1080, 1920] }, { name: 'slab', shape: 'slab', x: 60, y: 200, w: 960, h: 1500, color: '#334455' }, { name: 'oval', shape: 'ellipse', x: 400, y: 600, w: 200, h: 100 }] });
  out.box = { slab: s.anchor('slab').box, oval: s.anchor('oval').at };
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

test("flat fit: a sparse drawing is scaled up (at most 1.7x) about its middle to fill the frame; a backdrop and a full drawing are left as drawn", needs, () => {
  const { fit, back, full } = probe();
  assert.deepEqual(fit.at, [540, 998.4], "its middle moved to the frame's, a little low");
  assert.ok(Math.abs(fit.r - 141.4 * 1.7) < 0.5, `scaled 1.7x: ${fit.r}`);
  assert.deepEqual(back, { back: [0, 0, 1080, 1920], a: [540, 998.4] }, "the backdrop as drawn, the part fitted");
  assert.deepEqual(full, [60, 200, 1020, 1700]);
});

test("flat anchor: a grid is pointed at by its copy nearest the middle; its box is the whole grid", needs, () => {
  const { grid } = probe();
  assert.deepEqual(grid.at, [580, 780]);
  assert.equal(grid.r, 42.4, "a ring the size of one copy");
  assert.deepEqual(grid.box, [100, 300, 1060, 1260]);
});

test("flat labels: each on its part's side, inside x 90..930 and y 260..1150, a tag's height apart", needs, () => {
  const { tags } = probe();
  assert.equal(tags.length, 5);
  for (const t of tags) assert.ok(t.box[0] >= 90 && t.box[2] <= 930 && t.box[1] >= 260 && t.box[3] <= 1150, `in the reading box: ${t.box}`);
  const left = tags.filter((t) => t.side < 0).sort((a, b) => a.box[1] - b.box[1]);
  assert.equal(left.length, 4);
  assert.equal(tags.filter((t) => t.side > 0).length, 1, "the part on the right is named on the right");
  for (let k = 1; k < left.length; k++) assert.ok(left[k].box[1] - left[k - 1].box[1] >= 76 - 1e-6, "stacked a tag's height apart");
});

test("flat parts: one with no shape is warned and left out, the rest drawn", needs, () => {
  const { bad } = probe();
  assert.deepEqual(bad, { warned: true, ghost: null, ok: true });
});

test("flat parts: one written as a box (shape, x, y, w, h, color) is drawn as that shape in that box", needs, () => {
  const { box } = probe();
  assert.deepEqual(box, { slab: [60, 200, 1020, 1700], oval: [500, 650] });
});
