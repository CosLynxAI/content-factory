// The vault's real assets composited in the film engine: a .cube LUT read for View.lut (media.ts parseCube, loadLut),
// the blend modes a picture lands with (gl.ts setBlend: View.blend, Compositor), and the cut under a real transition clip
// (seams.ts clipCut). The pure paths run under bun: the blends as the GPU's blend equation computes them from the factors
// setBlend sets, the clip cut against a renderer that records what each draw was given.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
globalThis.document = { createElement: () => ({ getContext: () => ({}) }) };
const THREE = await import('three');
const { parseCube, loadLut, lutDomain } = await import('./src/engine/media.ts');
const { setBlend } = await import('./src/engine/gl.ts');
const { clipCut } = await import('./src/engine/seams.ts');
const half = (v) => Math.round(THREE.DataUtils.fromHalfFloat(v) * 1000) / 1000;
const out = {};
const threw = (fn) => { try { fn(); return ''; } catch (e) { return String(e.message); } };

// ---- a .cube: the identity at size 2 (red fastest), a domain kept as the INPUT's range (outputs as given), comments and titles skipped
const cube = '# a comment\nTITLE "id"\nLUT_3D_SIZE 2\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1\n';
const lut = parseCube(cube, 'id');
const px = (i) => Array.from(lut.tex.image.data.slice(i * 4, i * 4 + 4)).map(half);
out.cube = { size: lut.size, name: lut.name, dims: [lut.tex.image.width, lut.tex.image.height, lut.tex.image.depth], first: px(0), second: px(1), last: px(7), half: lut.tex.type === THREE.HalfFloatType, linear: lut.tex.magFilter === THREE.LinearFilter };
const wide = parseCube('LUT_3D_SIZE 2\nDOMAIN_MIN 0 0 0\nDOMAIN_MAX 2 2 2\n' + '2 2 2\n'.repeat(8));
out.cube.domain = Array.from(wide.tex.image.data.slice(0, 3)).map(half);
out.cube.span = [lutDomain(wide), lutDomain(lut), lutDomain(null)];
// (a LUT over 0..2 that is a curve there: its outputs stay as the file gives them, the shader reads it at in / 2)
const curve = parseCube('LUT_3D_SIZE 2\nDOMAIN_MIN 0 -1 0\nDOMAIN_MAX 2 1 4\n' + '0 0 0\n2 0 0\n0 1 0\n2 1 0\n0 0 3\n2 0 3\n0 1 3\n2 1 3\n');
out.cube.curve = { last: Array.from(curve.tex.image.data.slice(28, 31)).map(half), lo: curve.lo, hi: curve.hi };
out.cube.badDomain = [threw(() => parseCube('LUT_3D_SIZE 2\nDOMAIN_MIN 1 0 0\nDOMAIN_MAX 1 1 1\n' + '0 0 0\n'.repeat(8))), threw(() => parseCube('LUT_3D_SIZE 2\nDOMAIN_MAX 1 1\n' + '0 0 0\n'.repeat(8)))];
out.cube.oneD = threw(() => parseCube('LUT_1D_SIZE 4\n0 0 0\n'));
out.cube.short = threw(() => parseCube('LUT_3D_SIZE 2\n0 0 0\n'));
out.cube.nan = threw(() => parseCube('LUT_3D_SIZE 2\n' + 'x 0 0\n'.repeat(8)));
globalThis.fetch = async (url) => (url === 'luts/ok.cube' ? { ok: true, text: async () => cube } : { ok: false, status: 404 });
out.cube.load = (await loadLut('luts/ok.cube')).size;
out.cube.missing = await loadLut('luts/none.cube').then(() => '', (e) => String(e.message));

// ---- the blends: a premultiplied source (colour c, alpha a) over a destination d, through the factors setBlend sets
const F = new Map([[THREE.ZeroFactor, () => 0], [THREE.OneFactor, () => 1], [THREE.SrcColorFactor, (s) => s.c], [THREE.OneMinusSrcColorFactor, (s) => 1 - s.c],
  [THREE.OneMinusSrcAlphaFactor, (s) => 1 - s.a], [THREE.DstColorFactor, (s, d) => d]]);
const blend = (mode, c, a, d) => {
  const m = new THREE.ShaderMaterial();
  setBlend(m, mode);
  const s = { c: c * a, a };
  const v = s.c * F.get(m.blendSrc)(s, d) + d * F.get(m.blendDst)(s, d);
  return Math.round((m.blendEquation === THREE.AddEquation ? v : NaN) * 1000) / 1000;
};
const d = 0.4;
out.blend = {
  normal: [blend('normal', 0.9, 1, d), blend('normal', 0.9, 0.5, d), blend('normal', 0.9, 0, d)],
  screen: [blend('screen', 0, 1, d), blend('screen', 1, 1, d), blend('screen', 0.5, 1, d)],
  add: [blend('add', 0, 1, d), blend('add', 0.3, 1, d)],
  multiply: [blend('multiply', 1, 1, d), blend('multiply', 0, 1, d), blend('multiply', 0.5, 1, d), blend('multiply', 0.5, 0, d)],
};

// ---- the clip cut: a renderer that records each draw's pass, its seam phase and the clip frame drawn over it
const draws = [];
const renderer = { setRenderTarget() {}, clear() {}, render(scene) { const m = scene.children[0].material, u = m.uniforms; draws.push(u.kind ? { seam: u.kind.value, swapped: u.p0.value.x } : { clip: u.tex.value?.name, blendDst: m.blendDst, opacity: u.opacity.value }); } };
const clip = { seconds: 1.2, at: (tau) => ({ tex: { name: 'k' + Math.round(tau * 30) }, w: 1080, h: 1920, name: 'burn' }) };
const target = new THREE.WebGLRenderTarget(4, 4);
const frame = (t) => ({ t, start: 10, end: 20, tin: (t - 10) / 1.2, under: new THREE.Texture(), dt: 1 / 30, lt: t - 10, p: 0, seeked: false, preroll: false, beat: 0, bar: 0, beatPhase: 0, barPhase: 0, a: {}, tout: 0 });
const run = (t, o) => { draws.length = 0; clipCut(renderer, frame(t), target, clip, o); return draws.slice(); };
out.clip = {
  before: run(10.3, { swap: 0.5, view: { blend: 'screen' } }),
  after: run(10.9, { swap: 0.5, view: { blend: 'screen' } }),
  middle: run(10.5),
  outside: (draws.length = 0, clipCut(renderer, { ...frame(12), tin: 1 }, target, clip), draws.length),
  screen: THREE.OneMinusSrcColorFactor,
};
console.log(JSON.stringify(out));
`;

let probe = null;
const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)" };
function probed() {
  if (probe) return probe;
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 60000 });
  if (r.status !== 0) throw new Error(`probe failed: ${r.stderr || r.stdout}`);
  probe = JSON.parse(r.stdout.trim().split("\n").pop());
  return probe;
}

test("a .cube LUT: red runs fastest, the input domain is kept for the shader (outputs as given), half floats filtered linearly; a 1D LUT, a short or broken table refused", needs, () => {
  const c = probed().cube;
  assert.deepEqual([c.size, c.name, c.dims], [2, "id", [2, 2, 2]]);
  assert.deepEqual([c.first, c.second, c.last], [[0, 0, 0, 1], [1, 0, 0, 1], [1, 1, 1, 1]]);
  assert.ok(c.half && c.linear);
  assert.deepEqual(c.domain, [2, 2, 2], "a table's outputs are kept as the file gives them, whatever its input domain");
  assert.deepEqual(c.span, [{ lo: [0, 0, 0], span: [2, 2, 2] }, { lo: [0, 0, 0], span: [1, 1, 1] }, { lo: [0, 0, 0], span: [1, 1, 1] }], "the input domain goes to the shader: a 0..1 table is read as before");
  assert.deepEqual(c.curve, { last: [2, 1, 3], lo: [0, -1, 0], hi: [2, 1, 4] }, "per-channel domain bounds, the last row's outputs unscaled");
  for (const e of c.badDomain) assert.match(e, /DOMAIN_MIN and DOMAIN_MAX must be 3 numbers each, the max above the min/);
  assert.match(c.oneD, /a 1D LUT; only 3D \.cube files are read/);
  assert.match(c.short, /expected 8 rows of 3 numbers for LUT_3D_SIZE 2, read 1/);
  assert.match(c.nan, /expected 8 rows/);
  assert.equal(c.load, 2);
  assert.match(c.missing, /lut luts\/none\.cube: 404/);
});

test("blend modes: normal lays the picture over by its alpha; screen and add drop a black source out, multiply a white one", needs, () => {
  const b = probed().blend;
  assert.deepEqual(b.normal, [0.9, 0.65, 0.4], "opaque replaces, half mixes, transparent leaves the ground");
  assert.deepEqual(b.screen, [0.4, 1, 0.7], "black leaves the ground, white lights it, mid grey 1 - (1 - a)(1 - b)");
  assert.deepEqual(b.add, [0.4, 0.7]);
  assert.deepEqual(b.multiply, [0.4, 0, 0.2, 0.4], "white leaves the ground, black inks it, a transparent source none");
});

test("the clip cut: the clip plays over both pictures from the overlap's start, the pictures swap at `swap` (half the clip by default), in the clip's own blend; nothing outside the overlap", needs, () => {
  const c = probed().clip;
  assert.deepEqual(c.before, [{ seam: 10, swapped: 0 }, { clip: "k9", blendDst: c.screen, opacity: 1 }], "0.3 s in: the outgoing still under the clip's frame 9");
  assert.deepEqual(c.after.map((d) => d.swapped ?? d.clip), [1, "k27"]);
  assert.deepEqual(c.middle.map((d) => d.swapped ?? d.clip), [0, "k15"], "0.5 s of a 1.2 s clip: before its middle");
  assert.equal(c.outside, 0);
});
