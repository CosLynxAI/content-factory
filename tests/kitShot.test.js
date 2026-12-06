// The shot in film words (engine/src/engine/shot.ts, ENGINE.md 2.1): the lens presets' order, a photo's planes
// re-spaced by a lens, the colour script eased across its acts, the key light's source and reach, the shot sizes'
// framing and the post's white balance. The pure paths run under bun.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine, tmp } = require("./_fixtures");
const { FRAMES, frameOf } = require("../lib/frame");
const { framedFormat } = require("../lib/filmEngine");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
globalThis.document = { createElement: () => ({ getContext: () => ({}) }) };
const { LENS, lensDepth, lensLayers, gradeAt, keyLight, frameFor, SIZES } = await import('./src/engine/shot.ts');
const { whiteBalance, DEFAULT_POST, GRADE, LENS_LOOK, FILM_GRAIN_MAX } = await import('./src/engine/post.ts');
const { SAFE } = await import('./src/engine/spoken.ts');
const { W, H } = await import('./src/format.ts');
const r3 = (v) => Math.round(v * 1000) / 1000;
const out = { LENS, SIZES, W, H, safe: [SAFE.left, SAFE.right], mid: [(SAFE.left + SAFE.right) / 2, (SAFE.top + SAFE.bottom) / 2] };

// ---- a photo's planes under each lens: far 4, subject 2, near 1
const layers = [{ name: 'far', dist: 4, blur: 0 }, { name: 'subject', dist: 2, blur: 0, subject: true }, { name: 'near', dist: 1, blur: 0 }];
out.layers = Object.fromEntries(Object.entries(LENS).map(([k, L]) => [k, lensLayers(layers, L).map((l) => [r3(l.dist), r3(l.blur)])]));
out.depth = { normal: lensDepth(LENS.normal, 0.6), wide: r3(lensDepth(LENS.wide, 0.6)), long: r3(lensDepth(LENS.long, 0.6)), floor: lensDepth(LENS.wide, -2) };

// ---- the colour script: cold from 0, warm from 2 (eased over 0.6 s), only what an act names
const acts = [{ at: 2, temp: 0.8, split: { shadows: [0, 0, 1], highlights: [1, 0.5, 0], amount: 0.4 } }, { at: 0, temp: -0.7, contrast: 1.1 }];
out.grade = [0, 1, 2, 2.3, 2.6, 5].map((t) => { const g = gradeAt(acts, t); return { t, keys: Object.keys(g).sort(), temp: r3(g.temp), contrast: r3(g.contrast), split: r3(g.split.amount) }; });
out.cut = r3(gradeAt(acts, 2, 0).temp);
out.before = r3(gradeAt(acts, -1).temp);
out.none = gradeAt([], 1);

// ---- the key light: past the frame on its side, reaching the far corner; a lamp in the frame where it says
out.key = { left: keyLight('left'), upper: keyLight('upper left', { ratio: 6, soft: 0.3 }), lamp: keyLight('right', { at: [700, 900], reach: 500 }) };

// ---- a shot size's framing for a subject box
out.frame = { medium: frameFor('medium', [100, 200, 500, 400]), insert: frameFor('insert', [100, 200, 500, 400], [150, 250]) };

// ---- the white balance: neutral at 0, warm reddens, cool blues, the light kept; every new post field neutral by default
out.wb = { zero: whiteBalance(0, 0).map(r3), warm: whiteBalance(0.8, 0).map(r3), cool: whiteBalance(-0.8, 0).map(r3), luma: r3([0.2126, 0.7152, 0.0722].reduce((s, k, i) => s + k * whiteBalance(0.8, 0.3)[i], 0)) };
out.defaults = { temp: DEFAULT_POST.temp, tint: DEFAULT_POST.tint, contrast: DEFAULT_POST.contrast, split: DEFAULT_POST.split, distort: DEFAULT_POST.distort, key: DEFAULT_POST.key };
out.neutral = { tone: DEFAULT_POST.tone, vignette: DEFAULT_POST.vignette, ca: DEFAULT_POST.ca, grain: DEFAULT_POST.grain, grainMotion: DEFAULT_POST.grainMotion, lens: LENS_LOOK, filmGrainMax: FILM_GRAIN_MAX, grade: GRADE };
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

test("LENS: a wide lens stretches the depth and bends the edges, a long one stacks the planes and throws the back softest", needs, () => {
  const { LENS: L } = probe();
  assert.ok(L.wide.fov > L.normal.fov && L.normal.fov > L.macro.fov && L.macro.fov > L.long.fov, "field of view, wide to long");
  assert.ok(L.wide.spread > L.normal.spread && L.normal.spread > L.long.spread, "depth spread, wide to long");
  assert.ok(L.long.backBlur > L.normal.backBlur && L.normal.backBlur > L.wide.backBlur, "the back's softness, long most");
  assert.ok(L.macro.backBlur >= L.long.backBlur && L.macro.frontBlur >= L.long.frontBlur, "macro: a sliver sharp");
  assert.ok(L.wide.distort > 0 && L.normal.distort === 0 && L.long.distort === 0 && L.macro.distort === 0, "only a wide lens bends");
});

test("lensLayers and lensDepth: the subject stays put, the planes re-spaced by the lens's spread and softened by their doublings off it", needs, () => {
  const { layers, depth, LENS: L } = probe();
  for (const k of Object.keys(L)) assert.deepEqual(layers[k][1], [2, 0], `${k}: the subject untouched`);
  assert.deepEqual(layers.normal.map((l) => l[0]), [4, 2, 1], "a normal lens keeps the distances");
  assert.ok(layers.wide[0][0] > 4 && layers.wide[2][0] < 1, "wide: the planes pushed apart");
  assert.ok(layers.long[0][0] < 4 && layers.long[0][0] > 2 && layers.long[2][0] > 1 && layers.long[2][0] < 2, "long: the planes pulled toward the subject");
  for (const k of Object.keys(L)) {
    assert.equal(layers[k][0][1], L[k].backBlur, `${k}: one doubling behind takes the back blur`);
    assert.equal(layers[k][2][1], L[k].frontBlur, `${k}: one doubling in front takes the front blur`);
  }
  assert.equal(depth.normal, 0.6);
  assert.ok(depth.wide < 0.6 && depth.long > 0.6, `a far 2D layer: deeper on a wide lens, nearer on a long one (${depth.wide}, ${depth.long})`);
  assert.equal(depth.floor, 0, "never a negative depth");
});

test("gradeAt: the act in force, eased in from the one before over its blend, and only the keys some act names", needs, () => {
  const { grade, cut, before, none } = probe();
  const at = Object.fromEntries(grade.map((g) => [g.t, g]));
  for (const g of grade) assert.deepEqual(g.keys, ["contrast", "split", "temp"], `t ${g.t}: no saturation or exposure set`);
  assert.equal(at[0].temp, -0.7);
  assert.equal(at[1].temp, -0.7);
  assert.equal(at[2].temp, -0.7, "the turn starts from the act before");
  assert.ok(at[2.3].temp > -0.7 && at[2.3].temp < 0.8, `half-way through its blend (${at[2.3].temp})`);
  assert.equal(at[2.6].temp, 0.8);
  assert.equal(at[5].temp, 0.8);
  assert.equal(at[5].contrast, 1, "an act that names no contrast goes back to neutral");
  assert.equal(at[1].split, 0, "no split before the act that names one");
  assert.equal(at[5].split, 0.4);
  assert.equal(cut, 0.8, "blend 0 cuts on the act");
  assert.equal(before, -0.7, "before the first act, the first act");
  assert.deepEqual(none, {});
});

test("keyLight: the source past the frame on its side, its light reaching past the far corner; a practical where it is", needs, () => {
  const { key, W, H } = probe();
  assert.ok(key.left.at[0] < 0 && key.left.at[1] === H / 2, `left: ${key.left.at}`);
  const far = Math.hypot(W - key.left.at[0], H / 2);
  assert.ok(key.left.reach >= far, "it reaches the far corners");
  assert.equal(key.left.ratio, 3);
  assert.ok(key.upper.at[0] < W / 2 && key.upper.at[1] < H / 2 && key.upper.ratio === 6 && key.upper.soft === 0.3);
  assert.deepEqual(key.lamp.at, [700, 900]);
  assert.equal(key.lamp.reach, 500);
});

test("frameFor: the subject given its shot size's share of the frame, its focal point on the safe area's centre (an insert on the part it holds)", needs, () => {
  const { frame, mid, W, H, SIZES } = probe();
  const near = (a, b) => Math.abs(a - b) < 1e-6;
  const on = (k, [x, y]) => [(x - k.x) * k.z + W / 2, (y - k.y) * k.z + H / 2];
  assert.ok(on(frame.medium, [300, 300]).every((v, i) => near(v, mid[i])), "the subject's centre on the safe area's");
  assert.ok(Math.abs(frame.medium.z - (0.7 * W) / 400) < 1e-9, "its share of the whole frame");
  assert.ok(on(frame.insert, [150, 250]).every((v, i) => near(v, mid[i])), "an insert's part on the safe area's centre");
  assert.ok(frame.insert.z > frame.medium.z);
  assert.ok(SIZES["extreme wide"] < SIZES.wide && SIZES.wide < SIZES.medium && SIZES.medium < SIZES.close && SIZES.close < SIZES.insert);
});

test("frameFor: a close-up fits the subject to the whole frame in every frame, a tall one by its height and a wide one by its width", needs, () => {
  // the engine's own modules beside each frame's src/format.ts, as a workspace of that frame holds them
  const src = path.join(ENGINE, "src/engine");
  for (const f of Object.keys(FRAMES)) {
    const dir = tmp("frame-shot");
    fs.mkdirSync(path.join(dir, "src/engine"), { recursive: true });
    for (const x of fs.readdirSync(src).filter((n) => n.endsWith(".ts"))) fs.copyFileSync(path.join(src, x), path.join(dir, "src/engine", x));
    fs.copyFileSync(path.join(ENGINE, "src/look.ts"), path.join(dir, "src/look.ts"));
    fs.writeFileSync(path.join(dir, "src/format.ts"), framedFormat(f));
    const code = "const { frameFor } = await import('./src/engine/shot.ts'); console.log(JSON.stringify([[0, 0, 100, 400], [0, 0, 400, 100]].map((b) => frameFor('close', b).z)));";
    const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", code], { cwd: dir, encoding: "utf8", windowsHide: true, timeout: 60000 });
    assert.equal(r.status, 0, r.stderr);
    const [tall, wide] = JSON.parse(String(r.stdout).trim().split("\n").pop()), { w: sw, h: sh } = frameOf(f);
    const near = (a, b) => Math.abs(a - b) < 1e-9;
    assert.ok(100 * tall <= sw + 1e-9 && 400 * tall <= sh + 1e-9, `${f}: the tall subject inside the frame`);
    assert.ok(400 * wide <= sw + 1e-9 && 100 * wide <= sh + 1e-9, `${f}: the wide subject inside the frame`);
    assert.ok(near(400 * tall, sh) || near(100 * tall, sw), `${f}: the tall subject fills the tighter side`);
    assert.ok(near(400 * wide, sw) || near(100 * wide, sh), `${f}: the wide subject fills the tighter side`);
    if (f === "16:9") assert.ok(near(400 * tall, sh), "16:9: a tall subject is fitted by its height");
  }
});

test("the post's grade: white balance neutral at 0, warm reddens and cool blues at the same light; every new field off by default", needs, () => {
  const { wb, defaults } = probe();
  assert.deepEqual(wb.zero, [1, 1, 1]);
  assert.ok(wb.warm[0] > 1 && wb.warm[2] < 1, `warm: ${wb.warm}`);
  assert.ok(wb.cool[0] < 1 && wb.cool[2] > 1, `cool: ${wb.cool}`);
  assert.equal(wb.luma, 1, "the light kept");
  assert.deepEqual(defaults, { temp: 0, tint: 0, contrast: 1, split: null, distort: 0, key: null });
});

test("the default post is neutral: no tone curve, vignette, fringe or grain, grain held when asked for, the lens look a named preset, the film's grade neutral as seeded", needs, () => {
  const { neutral } = probe();
  assert.deepEqual([neutral.tone, neutral.vignette, neutral.ca, neutral.grain, neutral.grainMotion], [0, 0, 0, 0, "held"]);
  assert.ok(neutral.lens.vignette > 0 && neutral.lens.ca > 0 && neutral.lens.halation > 0 && neutral.lens.distort > 0, "the lens look is the preset a shot asks for");
  assert.ok(neutral.filmGrainMax <= 0.02, "per-frame grain stays under 0.02");
  assert.deepEqual(neutral.grade, { temp: 0, tint: 0, contrast: 1, saturation: 1, split: null, black: null, white: null, lut: null, lutMix: 1 });
});
