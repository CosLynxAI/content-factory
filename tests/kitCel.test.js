// The cel kit (graphics/cel.ts with its stage, celFigure.ts): a place, object or figure painted as an anime background and its one sakuga hit. The
// timing is the medium, so it is checked in frames at 30 fps: twos and threes exact, a shot's drawings held to their
// budget and logged, the hit's phases from its word, the impact frames' letters and the veil after them, the colour
// script switching on its frame. The effects run against a Canvas2D stand-in that records every mark, so a seeded
// field is the same picture every time; the dip seam against a stand-in renderer that records its uniforms (the
// stills are looked at, not checked here).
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
// (a path's points are marks too: ink's brushStroke builds its ribbon as one Path2D)
class Path { constructor() { this.n = 0; } moveTo(x, y) { this.n++; calls.push(['pm', r2(x), r2(y)]); } lineTo(x, y) { this.n++; calls.push(['pl', r2(x), r2(y)]); } closePath() {} arc() { this.n++; } ellipse() { this.n++; } rect() { this.n++; } addPath() { this.n++; } }
globalThis.Path2D = Path;
globalThis.DOMPoint = class { constructor(x, y) { this.x = x; this.y = y; } };
const K = await import('./src/engine/graphics/cel.ts');
const { cadence } = await import('./src/engine/util.ts');
const Fg = await import('./src/engine/graphics/celFigure.ts');
const S = await import('./src/engine/seams.ts');
const { DEFAULT_POST } = await import('./src/engine/post.ts');
const { setMotionScene } = await import('./src/engine/motionlog.ts');
const r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 + 0 : String(v));
const r3 = (v) => Math.round(v * 1000) / 1000;
const out = {};
setMotionScene('cel', 0, 100);
const motion = (k) => warns.filter((w) => w.startsWith('motion: ')).map((w) => JSON.parse(w.slice(8))).filter((e) => e.k === k);
let calls = [];
const grad = () => ({ addColorStop() {} });
class Ctx {
  constructor() { this.canvas = { width: 1080, height: 1920 }; this.font = '10px "x"'; this.fillStyle = '#000'; this.strokeStyle = '#000'; this.lineWidth = 1; this.globalAlpha = 1; this.n = 0; }
  measureText(s) { return { width: s.length * 50 }; }
  save() {} restore() {} translate(x, y) { calls.push(['t', r2(x), r2(y)]); } scale() {} rotate(r) { calls.push(['r', r2(r)]); } setTransform() {} getTransform() { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, transformPoint: (p) => p }; }
  beginPath() {} closePath() {} clip() {} setLineDash() {} drawImage() {} fillText(s) { calls.push(['text', s]); } strokeText() {}
  moveTo(x, y) { calls.push(['m', r2(x), r2(y)]); } lineTo(x, y) { calls.push(['l', r2(x), r2(y)]); } arc(x, y, r) { calls.push(['a', r2(x), r2(y), r2(r)]); } ellipse() {} rect() {}
  fill() { calls.push(['fill', this.fillStyle, r2(this.globalAlpha)]); } stroke() { calls.push(['stroke', this.strokeStyle, r2(this.lineWidth)]); }
  fillRect(x, y, w, h) { calls.push(['rect', r2(x), r2(y), r2(w), r2(h)]); } strokeRect() {} clearRect() {}
  createLinearGradient() { return grad(); } createRadialGradient() { return grad(); } createPattern() { return { setTransform() {} }; }
  createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; } putImageData() {}
}
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => new Ctx() }) };
globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return new Ctx(); } };
const marks = (fn) => { calls = []; fn(new Ctx()); const k = calls; calls = []; return JSON.stringify(k); };

// ---- cadence: on twos and threes, exactly, at 30 fps (every sub-frame of a frame on that frame's step)
out.cadence = { twos: [0, 1, 2, 3, 4, 5].map((f) => r3(cadence(f / 30, 2) * 30)), threes: [0, 1, 2, 3, 4, 5, 6].map((f) => r3(cadence(f / 30, 3) * 30)),
  from: [7, 8, 9, 10].map((f) => r3(cadence(f / 30, 2, 7 / 30) * 30)), sub: r3(cadence(1.01 / 30 + 0.012, 2) * 30) };

// ---- Drawings: held between their keys, a budget, each swap logged once
{
  const d = new K.Drawings([{ id: 'shut', at: 1 }, { id: 'ajar', at: 1.2 }, { id: 'open', at: 1.4 }], { scene: 'cel' });
  out.drawings = { at: [0.5, 1, 1.16, 1.2, 1.35, 1.4, 9].map((t) => d.at(t).id), i: d.at(1.4).i, since: r3(d.at(1.5).since), swaps: d.swaps };
  out.drawingLog = motion('drawing').map((e) => [e.id, e.i, e.t]);
  warns.length = 0;
  const over = new K.Drawings([1, 2, 3, 4, 5].map((n) => ({ id: 'd' + n, at: n })), { scene: 'cel' });
  out.budget = { held: over.at(9).id, warned: warns.filter((w) => w.startsWith('cel:')).length, sakuga: new K.Drawings([1, 2, 3, 4, 5].map((n) => ({ id: 'd' + n, at: n })), { budget: 8 }).at(9).id };
}

// ---- sakuga: from the word at 2 s (frame 60): a 4-frame pause, 3 drawings on twos, a smear, settled, held 15
{
  const ph = (f, o) => { const k = K.sakuga(f / 30, 2, o); return [k.phase, k.drawing, k.black]; };
  out.sakuga = [55, 56, 59, 60, 61, 62, 65, 66, 67, 68, 90].map((f) => ph(f));
  const k = K.sakuga(2, 2);
  out.sakugaTimes = [r3(k.settled * 30), r3(k.cut * 30)];
  out.black = [57, 58, 59, 60].map((f) => ph(f, { black: 3 }));
  out.holdFloor = r3(K.sakuga(2, 2, { hold: 4 }).cut * 30);
  try { K.sakuga(1, undefined); out.sakugaThrows = false; } catch { out.sakugaThrows = true; }
}

// ---- impact frames: letters on threes from the hit, then the white veil halving every 0.08 s
{
  const at = (f, o) => K.impactAt(f / 30, 3, o);
  out.hit = [89, 90, 92, 93, 95, 96].map((f) => { const p = at(f, K.IMPACT.hit); return [p.twoTone ?? null, r2(p.exposure ?? 1), p.flash ?? 0]; });
  out.hitPost = (({ bloom, halation, ca, vignette, twoToneAt }) => ({ bloom, halation, ca, vignette, twoToneAt }))(at(90, { ...K.IMPACT.hit, threshold: 0.3 }));
  out.veil = [96, 98, 100, 101, 102, 120].map((f) => { const b = at(f, K.IMPACT.hit).bloom; return b === undefined ? null : r3(b); });
  out.flip = [85, 86, 89, 90, 91, 92, 93, 94, 95].map((f) => { const p = at(f, K.IMPACT.flip); return [p.twoTone ?? null, r2(p.exposure ?? 1), p.bloom === undefined ? null : r2(p.bloom)]; });
  out.flipLetters = Array.from({ length: 6 }, (_, i) => K.impactFrame((90 + i) / 30, 3, K.IMPACT.flip).letter).join('').replace(/null/g, '.');
  out.strobe = Array.from({ length: 30 }, (_, i) => K.impactFrame((90 + i) / 30, 3, K.IMPACT.strobe).letter).join('').replace(/null/g, '.');
  out.grey = (({ saturation, exposure, twoTone }) => ({ saturation, exposure, twoTone }))(at(90, { pattern: 'G' }));
  out.accent = at(90, K.IMPACT.accent).twoTone;
  out.none = [Object.keys(K.impactAt(1, undefined)).length, Object.keys(at(60, K.IMPACT.hit)).length];
  out.impactLog = motion('impact').map((e) => [e.t, e.t1, e.pattern, e.on]);
  try { K.impactAt(3, 3, { pattern: 'PX' }); out.badLetter = false; } catch { out.badLetter = true; }
  out.postDefault = [DEFAULT_POST.twoTone, DEFAULT_POST.twoToneAt];
}

// ---- the colour script: switched on its frame, a turn blended a frame at a time
{
  const keys = [{ t: 0, script: K.SCRIPTS.indigo }, { t: 2, script: K.SCRIPTS.eclipse }];
  out.script = [0, 1.98, 2, 5].map((t) => K.scriptAt(t, keys).colors.sky);
  const turn = [{ t: 0, script: K.SCRIPTS.eclipse }, { t: 2, script: K.SCRIPTS.indigo, turn: 0.6 }];
  out.turn = [1.9, 2, 2.3, 2.6, 4].map((t) => K.scriptAt(t, turn).colors.sky);
  out.scripts = Object.keys(K.SCRIPTS);
  try { K.colorScript('x', { sky: '#000000' }); out.scriptThrows = false; } catch { out.scriptThrows = true; }
  out.paint = [K.paint(K.SCRIPTS.indigo, 'sky'), K.paint(K.SCRIPTS.indigo, 'sky', { mix: 'ink', k: 1 })];
}

// ---- seeded fields: the same picture every time, another seed another one, the frame's own step
{
  const s = K.SCRIPTS.indigo, R = [0, 0, 1080, 1920];
  const fields = {
    rain: (seed, t) => (c) => K.rainField(c, s, R, t, { seed }),
    sparks: (seed, t) => (c) => K.sparkField(c, s, [540, 900], t, t - 0.1, { seed }),
    speed: (seed, t) => (c) => K.speedLines(c, s, t, { mode: 'focus', at: [540, 900], seed }),
    cracks: (seed, t) => (c) => K.crackWeb(c, s, [540, 900], 200, t, [1, 1.2, 1.4], { seed, tendrils: 4 }),
    shards: (seed, t) => (c) => K.shards(c, s, [[400, 800], [700, 800], [700, 1000], [400, 1000]], t, 1, { seed }),
    debris: (seed, t) => (c) => K.debris(c, s, [540, 900], t, 1, { seed }),
    smear: (seed) => (c) => K.arcSmear(c, s, [540, 1400], 600, -2.4, -1.4, { seed }),
    ink: (seed) => (c) => K.inkFrame(c, s, { masses: [[[300, 600], [800, 600], [800, 1200], [300, 1200]]], at: [540, 900], clear: 200, seed }),
  };
  out.seeded = Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, { same: marks(f(3, 1.5)) === marks(f(3, 1.5)), other: marks(f(3, 1.5)) !== marks(f(4, 1.5)), drew: marks(f(3, 1.5)).length > 2 }]));
  // the rain falls on ones (a new frame, a new picture) and a sub-frame draws its frame's
  out.rainOnes = [marks(fields.rain(3, 1.5)) !== marks(fields.rain(3, 1.5 + 1 / 30)), marks(fields.rain(3, 1.5)) === marks(fields.rain(3, 1.5 + 0.004))];
  out.beforeSparks = marks((c) => K.sparkField(c, s, [540, 900], 0.9, 1, { seed: 3 })) === '[]';
  // shards slowed by the air hang on through a long aftermath; thrown free they are gone by then
  const sq4 = [[400, 800], [700, 800], [700, 1000], [400, 1000]];
  out.hang = [marks((c) => K.shards(c, s, sq4, 4, 1, { seed: 3, drag: 1.5, fade: 4 })).length > 2, marks((c) => K.shards(c, s, sq4, 4, 1, { seed: 3 })) === '[]'];
  // windows of no size light none (their grid would step by nothing, for ever); the plane still fills
  // an impact drawing: the frame filled in the script's light, the masses in its ink (a paper script's dark line is never its ground)
  const fills = (sc) => JSON.parse(marks((c) => K.inkFrame(c, sc, { masses: [[[300, 600], [800, 600], [800, 1200], [300, 1200]]], at: [540, 900], spikes: 4, splatter: 2 }))).filter((m) => m[0] === 'fill' || m[0] === 'rect');
  out.inkTones = [K.SCRIPTS.indigo, K.SCRIPTS.noon].map((sc) => { const f = fills(sc); return [f[0][0], [...new Set(f.filter((m) => m[0] === 'fill').map((m) => m[1]))]]; });
  // a torn edge: clockwise, every point within its amplitude (and flicks) of the outline; a thin shape torn no more than a sixth of its width
  const sq = [[0, 0], [0, 400], [400, 400], [400, 0]], torn = K.tornEdge(sq, 12, 3), thin = K.tornEdge([[0, 0], [600, 0], [600, 30], [0, 30]], 12, 3);
  const area = (p) => p.reduce((a, q, i) => { const r = p[(i + 1) % p.length]; return a + q[0] * r[1] - r[0] * q[1]; }, 0) / 2;
  out.torn = { clockwise: area(torn) > 0, n: torn.length, maxOut: r2(Math.max(...torn.map(([x, y]) => Math.max(-x, x - 400, -y, y - 400)))), thinMax: r2(Math.max(...thin.map(([, y]) => Math.max(-y, y - 30)))), same: JSON.stringify(torn) === JSON.stringify(K.tornEdge(sq, 12, 3)) };
  // a strike's arc: it starts on from and ends on to
  const A = K.strikeArc([100, 1500], [540, 800], 0.3), on = (a) => [r2(A.at[0] + Math.cos(a) * A.r), r2(A.at[1] + Math.sin(a) * A.r)];
  out.strikeArc = [on(A.a0), on(A.a1)];
  out.noWindows = marks((c) => K.silhouette(c, s, [[0, 0], [400, 0], [400, 300], [0, 300]], { depth: 0.5, windows: { n: 8, seed: 1, size: [0, 16], lit: 1 } })).length > 2;
}

// ---- the dip: covers in, holds while the pictures swap, uncovers; kind 10; its seam logged at the cut
{
  const UNDER = { isTexture: true }, OUT = { out: true };
  let snaps = [];
  const gl = { setRenderTarget() {}, clear() {}, render(scene) { const u = scene.children[0].material.uniforms; snaps.push({ kind: u.kind.value, p0: u.p0.value.toArray().map(r2), c0: u.c0.value.toArray().map(r2) }); } };
  const fr = (tin) => ({ t: 5 + tin * 0.65, start: 5, end: 15, lt: tin * 0.65, p: 0, tin, tout: 0, under: tin < 1 ? UNDER : null });
  out.dip = [0, 0.2, 0.4, 0.42, 0.5, 0.75, 0.999].map((tin) => { snaps = []; const f = fr(tin); S.seamInto(f, OUT); S.dip(gl, f, OUT, { fill: '#101628' }); return snaps[0] ? [snaps[0].kind, snaps[0].p0[0], snaps[0].p0[1]] : null; });
  out.dipFill = (() => { snaps = []; const f = fr(0.4); S.seamInto(f, OUT); S.dip(gl, f, OUT, { fill: 'ink' }); return snaps.length; })();
  try { S.dip(gl, fr(0.4), OUT, { fill: 'nope' }); out.dipThrows = false; } catch { out.dipThrows = true; }
  out.dipLog = motion('seam').filter((e) => e.kind === 'dip').map((e) => [e.t0, e.t]);
}
// ---- figures and staging: key drawings in frames round the hit, held between keys, placed on the ground or the hold; seeded marks
{
  const fr = (keys) => keys.map((k) => Math.round(k.at * 30));
  out.swingKeys = fr(Fg.figureAction('swing', 2));
  const leap = Fg.figureAction('leap', 2);
  out.leapKeys = fr(leap);
  out.leapLift = leap.filter((k) => k.pose && typeof k.pose === 'object').map((k) => r2(k.pose.lift ?? 0));
  const sw = Fg.figureAction('swing', 2);
  out.held = [JSON.stringify(Fg.poseAt(sw, 55 / 30)) === JSON.stringify(Fg.poseAt(sw, 54 / 30)), JSON.stringify(Fg.poseAt(sw, 55 / 30, { smooth: true })) !== JSON.stringify(Fg.poseAt(sw, 54 / 30, { smooth: true }))];
  const sk = Fg.skeleton(Fg.poseOf('stand'), [540, 1400], 700, 1), hung = Fg.skeleton(Fg.poseOf('climb-hang'), [600, 700], 700, 1, { hang: true });
  out.onGround = r2(Math.max(...[...sk.legN, ...sk.legF].map((p) => p[1])) - 1400);
  out.onHold = hung.armF[3].map(r2);
  try { Fg.figureAction('dance', 2); out.badAction = false; } catch { out.badAction = true; }
  const L = { at: [700, 790], r: 270, dir: 2.4, side: 1 }, spec = { outfit: 'apron', hair: 'chef', prop: 'pan', scarf: true };
  const fig = (ink) => (c) => Fg.celFigure(c, K.SCRIPTS.festival, spec, sk, { ...L, ink }, { t: 1, speed: 400 });
  out.figure = { same: marks(fig(false)) === marks(fig(false)), drew: marks(fig(false)).length > 200, inkTones: [...new Set(JSON.parse(marks(fig(true))).filter((m) => m[0] === 'fill').map((m) => m[1]))] };
  const shapeAt = (t) => [[400 + 600 * t, 800], [500 + 600 * t, 800], [500 + 600 * t, 900], [400 + 600 * t, 900]];
  const sm = (seed, echo) => (c) => K.motionSmear(c, K.SCRIPTS.indigo, shapeAt, 1, { seed, echo });
  out.smear = { same: marks(sm(3)) === marks(sm(3)), other: marks(sm(3)) !== marks(sm(4)), echo: marks(sm(3, '#808080')) !== marks(sm(3)), still: marks((c) => K.motionSmear(c, K.SCRIPTS.indigo, () => shapeAt(0), 1)) === '[]' };
  out.hull = K.hullOf([[0, 0], [10, 0], [10, 10], [0, 10], [5, 5]]).length;
  const stage = (seed) => (c) => K.celStage(c, K.SCRIPTS.indigo, { place: 'city', t: 1, seed }, () => {});
  out.stage = { same: marks(stage(7)) === marks(stage(7)), other: marks(stage(7)) !== marks(stage(8)), places: K.CEL_PLACES.length };
  try { K.celStage(new Ctx(), K.SCRIPTS.indigo, { place: 'moon', t: 1 }, () => {}); out.badPlace = false; } catch { out.badPlace = true; }
  // celObject's cache is keyed by the script's colours: a turning script keeps one id over every blended frame
  {
    let drew = 0;
    Ctx.prototype.getImageData = (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
    const turning = (k) => K.scriptAt(1 + k / 30, [{ t: 0, script: K.SCRIPTS.indigo }, { t: 1, script: K.SCRIPTS.eclipse, turn: 0.6 }]);
    for (const k of [3, 3, 6]) K.celObject(new Ctx(), turning(k), 'lock', () => { drew++; });
    out.celObject = { sameId: turning(3).id === turning(6).id, drew };
  }
  out.blink = [-1, 0, 1, 2].map((f) => Fg.blinkAt(f / 30));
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

test("cel cadence: twos and threes land on exact frames at 30 fps, from any start, a sub-frame on its frame's step", needs, () => {
  const p = probe().cadence;
  assert.deepEqual(p.twos, [0, 0, 2, 2, 4, 4]);
  assert.deepEqual(p.threes, [0, 0, 0, 3, 3, 3, 6]);
  assert.deepEqual(p.from, [7, 7, 9, 9]);
  assert.equal(p.sub, 0);
});

test("cel drawings: each held to the next key, a shot's budget refusing the rest with a warning, every swap logged", needs, () => {
  const p = probe();
  assert.deepEqual(p.drawings.at, ["shut", "shut", "shut", "ajar", "ajar", "open", "open"]);
  assert.equal(p.drawings.i, 2);
  assert.equal(p.drawings.since, 0.1);
  assert.deepEqual(p.drawingLog, [["shut", 0, 1], ["ajar", 1, 1.2], ["open", 2, 1.4]]);
  assert.equal(p.budget.held, "d3", "past the 3 a shot holds, the last allowed drawing stays up");
  assert.equal(p.budget.warned, 1);
  assert.equal(p.budget.sakuga, "d5", "a sakuga's budget of 8 takes all five");
});

test("cel sakuga: a held pause before the word, the action's drawings on twos, the smear, settled, held at least 15 frames", needs, () => {
  const p = probe();
  assert.deepEqual(p.sakuga, [
    ["before", 0, false], ["pause", 0, false], ["pause", 0, false], ["action", 1, false], ["action", 1, false], ["action", 2, false],
    ["action", 3, false], ["smear", 3, false], ["settle", 4, false], ["hold", 4, false], ["hold", 4, false],
  ]);
  assert.deepEqual(p.sakugaTimes, [67, 82]);
  assert.deepEqual(p.black, [["pause", 0, true], ["pause", 0, true], ["pause", 0, true], ["action", 1, false]], "black frames are the pause");
  assert.equal(p.holdFloor, 82, "a hold under 15 frames is raised to 15");
  assert.equal(p.sakugaThrows, true, "a word not found needs its fallback");
});

test("cel impact frames: positive then negative on threes, the post's glow off under them, the cut back to colour in a surge of bloom", needs, () => {
  const p = probe();
  assert.deepEqual(p.hit, [[null, 1, 0], [1, 1, 0], [1, 1, 0], [-1, 1, 0], [-1, 1, 0], [null, 1.18, 0]], "never an additive white wash: the colour comes back on its own exposure");
  assert.deepEqual(p.hitPost, { bloom: 0, halation: 0, ca: 0, vignette: 0, twoToneAt: 0.3 });
  assert.deepEqual(p.veil, [2.8, 1.52, 1.059, 0.956, null, null], "the bloom surge: up 2x on the cut back to colour, x0.6 a frame, gone after 6 frames");
  assert.equal(p.flipLetters, "NPNCN", "five frames on ones, then nothing");
  assert.deepEqual(p.flip[0], [null, 1, null], "before the anticipation: untouched");
  assert.deepEqual(p.flip[1], [null, 0.7, null], "the anticipation's 4 frames held darker");
  assert.deepEqual(p.flip[2], [null, 0.7, null]);
  assert.deepEqual(p.flip.slice(3, 6).map((x) => x[0]), [-1, 1, -1]);
  assert.deepEqual(p.flip[6], [null, 1.25, 3.2], "the colour frame in its burst of bloom");
  assert.equal(p.flip[7][0], -1);
  assert.deepEqual(p.flip[8], [null, 1.18, 2.8]);
  assert.equal(p.strobe, "PPPPPPNNNPPPGGGNNNGGGNNNGGGPPP");
  assert.deepEqual(p.grey, { saturation: 0.08, exposure: 1.35 });
  assert.equal(p.accent, 2);
  assert.deepEqual(p.none, [0, 0], "no hit, or before it: nothing changes");
  assert.deepEqual(p.impactLog[0], [3, 3.2, "PN", 3]);
  assert.equal(p.badLetter, true);
  assert.deepEqual(p.postDefault, [0, 0.5], "two-tone is off unless a hit asks: every other scene's pixels unchanged");
});

test("cel colour script: switched on its frame, a turn blended over its seconds, closed to its six roles", needs, () => {
  const p = probe();
  assert.deepEqual(p.script, ["#1b2d6b", "#1b2d6b", "#2a1016", "#2a1016"]);
  assert.equal(p.turn[0], "#2a1016");
  assert.equal(p.turn[4], "#1b2d6b");
  assert.ok(p.turn[2] !== p.turn[0] && p.turn[2] !== p.turn[4], "half way through the turn: between the two");
  assert.deepEqual(p.scripts, ["indigo", "eclipse", "noon", "festival"]);
  assert.equal(p.scriptThrows, true);
  assert.deepEqual(p.paint, ["#1b2d6b", "#101628"]);
});

test("cel effects: seeded, the same marks every time and other marks for another seed; rain on ones", needs, () => {
  const p = probe();
  for (const [k, v] of Object.entries(p.seeded)) assert.deepEqual(v, { same: true, other: true, drew: true }, k);
  assert.deepEqual(p.rainOnes, [true, true]);
  assert.equal(p.beforeSparks, true, "no sparks before their moment");
  assert.deepEqual(p.hang, [true, true], "shards with drag hang through a long fade; without it they are gone");
  assert.equal(p.noWindows, true, "a silhouette with windows of no size draws, and returns");
});

test("cel impact drawing, torn edges and strike arcs: two tones whatever the script, a torn edge bounded and seeded, an arc between its ends", needs, () => {
  const p = probe();
  assert.deepEqual(p.inkTones, [["rect", ["#101628"]], ["rect", ["#241c16"]]], "the ground filled first, the masses and spikes all in the script's darkest role");
  assert.equal(p.torn.clockwise, true);
  assert.ok(p.torn.n > 100, "resampled along the outline");
  assert.ok(p.torn.maxOut > 4 && p.torn.maxOut < 12 * 3.2, `a torn edge strays ${p.torn.maxOut} px`);
  assert.ok(p.torn.thinMax <= 5 * 3.2, `a 30 px band strays ${p.torn.thinMax} px`);
  assert.equal(p.torn.same, true);
  assert.deepEqual(p.strikeArc, [[100, 1500], [540, 800]]);
});

test("dip seam: covers in over its first 0.25 s, swaps under the full cover, uncovers; a role or a hex; logged at the cut", needs, () => {
  const p = probe();
  const [k0, k1, k2, k3, k4, k5, k6] = p.dip;
  assert.equal(k0[0], 10);
  assert.deepEqual([k0[1], k0[2]], [0, 0]);
  assert.ok(k1[2] > 0 && k1[2] < 1 && k1[1] === 0, "covering: the outgoing still under it");
  assert.deepEqual([k2[1], k2[2]], [0, 1], "full cover at the cut, before the swap");
  assert.deepEqual([k3[1], k3[2]], [0, 1]);
  assert.equal(k4[1], 1, "swapped under the cover");
  assert.ok(k5[2] > 0 && k5[2] < 1 && k5[1] === 1, "uncovering this scene");
  assert.ok(k6[2] < 0.01);
  assert.equal(p.dipFill, 1);
  assert.equal(p.dipThrows, true);
  assert.deepEqual(p.dipLog, [[5, 5.25]]);
});

test("cel figures and staging: key drawings on frames round the hit, a leap's arc, held between keys, placed on its ground or hold; seeded marks", needs, () => {
  const p = probe();
  assert.deepEqual(p.swingKeys, [-30, 50, 54, 56, 58, 60, 66, 96], "ready, anticipation 10 frames before, in-betweens on twos, contact on the word, follow 6 after, ready after the hold");
  assert.deepEqual(p.leapKeys.slice(5, 14), [60, 62, 64, 66, 68, 70, 72, 74, 76], "a leap's arc drawn on twos through its 16 frames off the ground");
  assert.ok(Math.max(...p.leapLift) > 0.3, `the leap rises ${Math.max(...p.leapLift)} of the figure`);
  assert.deepEqual(p.held, [true, true], "held between key drawings; with smooth the pose on its way (for a smear)");
  assert.ok(p.onGround < 0 && p.onGround > -25, `the lowest foot ${p.onGround} px off its ground line`);
  assert.deepEqual(p.onHold, [600, 700], "a hanging figure's hand on the hold");
  assert.equal(p.badAction, true);
  assert.deepEqual(p.figure.inkTones.filter((t) => t !== "#000" && t !== "#fff"), [], "the impact frame's figure in ink and paper only");
  assert.equal(p.figure.same && p.figure.drew, true);
  assert.deepEqual(p.smear, { same: true, other: true, echo: true, still: true });
  assert.equal(p.hull, 4, "a hull keeps the corners only");
  assert.deepEqual(p.stage, { same: true, other: true, places: 13 });
  assert.equal(p.badPlace, true);
  assert.deepEqual(p.celObject, { sameId: true, drew: 2 }, "a turning script's blended frames each turn the object to their own colours, a frame again from the cache");
  assert.deepEqual(p.blink, [false, true, true, false], "a blink is the period's first two frames, none before the film's start");
});
