// The engine's kernel seams (engine/src/engine/seams.ts): the 16 pixel seams of HyperFrames and
// awesome-ai-motion (shader), the cover wipe in the brand's shape, the object pass, the burn and the container morph,
// and the hard swap a scene carries with its own drawing. Run under bun with a stand-in renderer that records the
// uniforms of each pass: each logs `seam` {kind, t0, t1, swap, dir}, swaps where its card says, and is a pure function
// of the frame. Their pictures are proven on the plates (library/craft/cuts/<card>.jpg).
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
const warns = [];
console.warn = (m) => warns.push(String(m));
const S = await import('./src/engine/seams.ts');
const { setMotionScene } = await import('./src/engine/motionlog.ts');
const r3 = (v) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 + 0 : String(v));
const out = {};
setMotionScene('kernels', 0, 100);
const UNDER = { isTexture: true, under: true }, OUT = { out: true, texture: {} };
let snaps = [];
const gl = { setRenderTarget() {}, getRenderTarget() { return null; }, clear() {}, render(scene) {
  const u = scene.children[0]?.material?.uniforms;
  if (!u || !u.q0) return snaps.push({ other: true });
  snaps.push({ kind: u.kind.value, name: u.name.value, p: r3(u.p.value), under: u.a.value === UNDER, mine: !!u.b.value, lay: !!u.lay.value,
    q0: u.q0.value.toArray().map(r3), q1: u.q1.value.toArray().map(r3), q2: u.q2.value.toArray().map(r3), q3: u.q3.value.toArray().map(r3), at: [r3(u.at.value.x), r3(u.at.value.y)], dir: [r3(u.dir.value.x), r3(u.dir.value.y)] });
} };
const fr = (start, L, tin) => ({ t: start + tin * L, start, end: start + 10, lt: tin * L, p: 0, tin, tout: 0, under: tin < 1 ? UNDER : null });
const drawn = (f, call) => { snaps = []; S.seamInto(f, OUT); call(f); return snaps; };
const seams = () => warns.filter((w) => w.startsWith('motion: ')).map((w) => JSON.parse(w.slice(8))).filter((e) => e.k === 'seam');

// shader: every name draws one kernel pass with its own index; the eased progress; an unknown name throws
out.shaders = S.SHADER_SEAMS.map((name, i) => { const s = drawn(fr(10 + i * 2, 0.6, 0.5), (f) => S.shader(gl, f, OUT, { name })); return [name, s.length, s[0].kind, s[0].name, s[0].mine, s[0].under]; });
out.whipP = drawn(fr(50, 0.4, 0.5), (f) => S.shader(gl, f, OUT, { name: 'whip-pan', angle: Math.PI / 2 }))[0];
out.flashP = [0.25, 0.75].map((k) => drawn(fr(52, 0.4, k), (f) => S.shader(gl, f, OUT, { name: 'flash-through-white' }))[0].p);
try { drawn(fr(54, 0.4, 0.5), (f) => S.shader(gl, f, OUT, { name: 'nope' })); out.unknown = 'drawn'; } catch (e) { out.unknown = e.message; }
out.outside = drawn(fr(56, 0.4, 1), (f) => S.shader(gl, f, OUT, { name: 'glitch' })).length;

// cover: the first front covers by the middle, this scene's starts there; bands; the logo needs its mark
const cov = (k, o) => drawn(fr(60, 0.8, k), (f) => S.cover(gl, f, OUT, o))[0];
out.cover = [0, 0.25, 0.5, 0.75, 1 - 1e-6].map((k) => cov(k, { shape: 'pill', colour: ['signal', 'ember'] }).q0);
out.coverOne = cov(0.5, { shape: 'blob' }).q3[0];
out.coverCells = cov(0.3, { shape: 'cells', fill: 'tiles', cells: 7, order: 'scan', angle: Math.PI / 2 });
out.coverLogo = drawn(fr(62, 0.8, 0.5), (f) => S.cover(gl, f, OUT, { shape: 'logo' }))[0].q1[0];
out.coverLogoWarn = warns.some((w) => w.includes('cover: shape "logo" needs'));

// pass: a solid object, its swap measured where it covers the frame; it never covers when too small
const layer = { tex: { isTexture: true }, w: 1080, h: 1920 };
const ps = (k, o = {}) => drawn(fr(70, 0.6, k), (f) => S.pass(gl, f, OUT, { layer, ...o }))[0];
out.pass = [0.1, 0.5, 0.9].map((k) => [ps(k).q0[0], ps(k).q0[2]]);
ps(0.5, { scale: 0.3 });
out.passWarn = warns.some((w) => w.startsWith('pass: the object covers at most'));

// burn: the light rises to the swap and decays; streaks draw lines and the flare beside the kernel
const bn = (k, kind) => drawn(fr(80, 0.5, k), (f) => S.burn(gl, f, OUT, { kind }));
out.burn = [0.1, 0.4, 0.5, 0.75, 0.99].map((k) => bn(k, 'bloom')[0].q0);
out.streaks = bn(0.45, 'streaks').length;

// morph: from the element through the card to the whole frame
const mo = (k) => drawn(fr(90, 1, k), (f) => S.morph(gl, f, OUT, { from: [100, 500, 200, 80], via: [100, 600, 880, 700] }))[0];
out.morph = [0, 0.5, 1 - 1e-6].map((k) => mo(k).q0);
out.morphFill = [0.1, 0.5, 0.9].map((k) => mo(k).q2.slice(1, 3));

// swapCut: a hard swap at its share
out.swap = [0.4, 0.6].map((k) => drawn(fr(95, 1, k), (f) => S.swapCut(gl, f, OUT, { kind: 'scramble' })).length);

// the log: one seam each, with its span, swap and travel
out.log = seams().map((e) => [e.kind, r3(e.t0), r3(e.t1), r3(e.swap), e.dir]);
// deterministic: the same frame draws the same uniforms
out.same = JSON.stringify(cov(0.3, { shape: 'cells', cells: 6 })) === JSON.stringify(cov(0.3, { shape: 'cells', cells: 6 }));
console.log('PROBE' + JSON.stringify(out));
`;

let cached;
const probe = () => {
  if (cached) return cached;
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  const line = String(r.stdout || "").split("\n").find((l) => l.startsWith("PROBE"));
  if (!line) throw new Error(`probe failed: ${String(r.stderr || r.stdout).slice(-2000)}`);
  return (cached = JSON.parse(line.slice(5)));
};
const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 150000 };

test("shader: 16 pixel seams, each one kernel pass over both pictures with its own index; whip-pan on EASE.whip, the flash linear; an unknown name throws; nothing outside the overlap", needs, () => {
  const p = probe();
  assert.equal(p.shaders.length, 16);
  p.shaders.forEach(([name, n, kind, idx, mine, under], i) => assert.deepEqual([n, kind, idx, mine, under], [1, 1, i + 1, true, true], name));
  assert.deepEqual(p.whipP.dir, [0, 1], "whip-pan travels along its angle");
  assert.deepEqual(p.flashP, [0.25, 0.75]);
  assert.match(p.unknown, /shader: "nope" is not one of/);
  assert.equal(p.outside, 0);
});

test("cover: the first band covers by the middle (in-quad), this scene's front starts there (out-quad); 1-3 bands; cells carry their order and the tiles; the logo without a mark is a blob, said", needs, () => {
  const p = probe();
  const [a, b, c, d, e] = p.cover;
  assert.deepEqual(a.slice(0, 3), [0, 0, 0]);
  assert.equal(c[0], 1, "the first band covers by the middle");
  assert.equal(c[2], 0, "this scene has not started at the swap");
  assert.ok(b[0] > 0 && b[0] < 0.5 && b[1] === 0, "in-quad: slow off the mark");
  assert.ok(d[2] > 0.5 && d[2] < 1, "out-quad: fast out of the swap");
  assert.ok(e[2] > 0.99);
  assert.equal(p.coverOne, 1, "one colour band, then this scene");
  assert.deepEqual(p.coverCells.q1, [3, 7, 2, 1]);
  assert.deepEqual(p.coverCells.dir, [0, 1]);
  assert.equal(p.coverLogo, 0, "drawn as a blob");
  assert.ok(p.coverLogoWarn);
});

test("pass: the object crosses the lens, the pictures swapping where it covers the frame most; one too small to cover is said", needs, () => {
  const p = probe();
  const [x0, x1, x2] = p.pass.map((v) => v[0]);
  assert.ok(x0 < x1 && x1 < x2, "left to right");
  assert.deepEqual(p.pass.map((v) => v[1]), [0, 1, 1], "swapped once it covers");
  assert.ok(p.passWarn);
});

test("burn: the light rises to its peak at the swap and decays on this scene; streaks draw their lines and flare beside the kernel", needs, () => {
  const p = probe();
  const e = p.burn.map((q) => q[0]);
  assert.ok(e[0] < e[1] && e[1] < e[2], "rising");
  assert.equal(e[2], 1, "the peak at the swap");
  assert.ok(e[3] < 1 && e[4] < e[3], "decaying");
  assert.deepEqual(p.burn.map((q) => q[3]), [0, 0, 1, 1, 1], "the pictures swap inside the white-out");
  assert.ok(p.streaks >= 3, `the kernel, the streaks and the flare (${p.streaks} passes)`);
});

test("morph: one container from the element through the card to the whole frame; the card fills with this scene as it lands", needs, () => {
  const p = probe();
  assert.deepEqual(p.morph[0], [100, 500, 200, 80]);
  assert.deepEqual(p.morph[1], [100, 600, 880, 700]);
  assert.ok(p.morph[2][2] > 1075 && p.morph[2][3] > 1910);
  assert.ok(p.morphFill[0][1] === 0 && p.morphFill[1][1] === 1 && p.morphFill[2][1] === 1, "this scene inside it from the card on");
});

test("every kernel logs its seam once with its span, swap and travel; the same frame draws the same", needs, () => {
  const p = probe();
  const kinds = p.log.map((e) => e[0]);
  for (const k of ["shader-glitch", "shader-sdf-iris", "shader-whip-pan", "cover-pill", "cover-cells", "pass", "burn-bloom", "burn-streaks", "morph", "scramble"]) assert.ok(kinds.includes(k), k);
  assert.equal(new Set(p.log.map((e) => `${e[0]}|${e[1]}`)).size, p.log.length, "once each");
  for (const [kind, t0, t1, swap, dir] of p.log) {
    assert.ok(t0 <= swap && swap <= t1, `${kind}: its swap inside its span`);
    assert.ok(dir !== undefined, `${kind}: its travel`);
  }
  const iris = p.log.find((e) => e[0] === "shader-sdf-iris");
  assert.equal(iris[4], "out");
  assert.equal(Math.round((iris[3] - iris[1]) / (iris[2] - iris[1]) * 10) / 10, 0.3, "an iris swaps at 0.3 of its overlap");
  assert.deepEqual(p.log.filter((e) => e[0] === "shader-whip-pan").map((e) => e[4]), [0, 90], "its travel in degrees, y down");
  assert.equal(p.swap.length, 2);
  assert.ok(p.same);
});
