// The word-props kit (graphics/props.ts): a real thing cut out of a photo printed in black and white beside each key
// word. Run under bun against a Canvas2D stand-in that keeps pixels (so a print can be made and read back) and records
// every mark (so a ground drawn twice can be compared): the halftone the same picture every time and a print of dots,
// not greys; the threshold two tones; the spot under the ink; the entrances' curves (a pop past full size and back, a
// slide in from off the frame, a swing on its pivot, a drop never below its floor) and the exits; a beat per said word;
// the gobo ground seeded; the word pair's modifier tucked on its hero. The stills are looked at, not checked here.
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
// (a path keeps its points, so two fills of different shapes differ)
class Path { constructor() { this.pts = []; } moveTo(...a) { this.pts.push(...a); } lineTo(...a) { this.pts.push(...a); } closePath() {} arc(...a) { this.pts.push(...a); } ellipse(...a) { this.pts.push(...a); } rect(...a) { this.pts.push(...a); } quadraticCurveTo(...a) { this.pts.push(...a); } bezierCurveTo(...a) { this.pts.push(...a); } addPath() {} }
globalThis.Path2D = Path;
const r3 = (v) => Math.round(v * 1000) / 1000;
let calls = [];
const grad = (k) => ({ k, stops: [], addColorStop(o, c) { this.stops.push([o, c]); } });
// a 2D context that keeps its canvas's pixels (drawImage nearest-neighbour, getImageData / putImageData) and records its marks
class Ctx {
  constructor(cv) { this.canvas = cv; this.font = '10px "x"'; this.fillStyle = '#000'; this.strokeStyle = '#000'; this.globalAlpha = 1; this.globalCompositeOperation = 'source-over'; this.lineWidth = 1; this.shadowBlur = 0; this.shadowColor = ''; this.shadowOffsetX = 0; this.shadowOffsetY = 0; }
  measureText(s) { const px = parseFloat(/([\d.]+)px/.exec(this.font)[1]); return { width: Array.from(s).length * px * 0.55, fontBoundingBoxAscent: px * 0.8, fontBoundingBoxDescent: px * 0.2 }; }
  save() { (this.saved ||= []).push(this.globalAlpha); } restore() { this.globalAlpha = this.saved?.pop() ?? this.globalAlpha; } translate() {} rotate() {} scale() {} setTransform() {} getTransform() { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; }
  beginPath() {} closePath() {} clip() {} moveTo() {} lineTo() {} arc() {} ellipse() {} rect() {} quadraticCurveTo() {} setLineDash() {}
  fill(p) { calls.push(['fill', String(this.fillStyle?.k ?? this.fillStyle), this.globalCompositeOperation, this.shadowColor, p?.pts ? p.pts.map((v) => Math.round(v)).join(',') : '']); }
  stroke() {} fillText(s, x, y) { calls.push(['text', s, r3(x), r3(y), this.font, r3(this.globalAlpha)]); } strokeText() {}
  fillRect(x, y, w, h) { calls.push(['rect', String(this.fillStyle?.k ?? this.fillStyle), this.globalCompositeOperation, r3(x), r3(y), r3(w), r3(h)]); }
  createLinearGradient(...a) { const g = grad('linear'); calls.push(['lg', ...a.map(r3)]); return g; }
  createRadialGradient(...a) { const g = grad('radial'); calls.push(['rg', ...a.map(r3)]); return g; }
  createPattern() { return { k: 'pattern', setTransform() {} }; }
  createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; }
  getImageData(x, y, w, h) { return { width: w, height: h, data: new Uint8ClampedArray(this.canvas.px) }; }
  putImageData(img) { this.canvas.px = new Uint8ClampedArray(img.data); }
  drawImage(src, ...a) {
    if (!src.px || !this.canvas.px) return;
    const [sx, sy, sw, sh, dx, dy, dw, dh] = a.length === 8 ? a : [0, 0, src.width, src.height, a[0], a[1], src.width, src.height];
    for (let y = 0; y < Math.round(dh); y++) for (let x = 0; x < Math.round(dw); x++) {
      const X = Math.floor(sx + ((x + 0.5) / dw) * sw), Y = Math.floor(sy + ((y + 0.5) / dh) * sh), tx = Math.round(dx) + x, ty = Math.round(dy) + y;
      if (X < 0 || Y < 0 || X >= src.width || Y >= src.height || tx < 0 || ty < 0 || tx >= this.canvas.width || ty >= this.canvas.height) continue;
      for (let k = 0; k < 4; k++) this.canvas.px[(ty * this.canvas.width + tx) * 4 + k] = src.px[(Y * src.width + X) * 4 + k];
    }
  }
}
class Canvas { constructor() { this._w = 0; this._h = 0; this.px = new Uint8ClampedArray(0); } get width() { return this._w; } set width(v) { this._w = v; this.px = new Uint8ClampedArray(v * this._h * 4); } get height() { return this._h; } set height(v) { this._h = v; this.px = new Uint8ClampedArray(this._w * v * 4); } getContext() { return (this.ctx ||= new Ctx(this)); } }
globalThis.document = { createElement: () => new Canvas() };
// the picture: a 96 px disc lit from the top left (a cut-out: transparent outside it), as a decoded bitmap
const N = 96, src = new Canvas(); src.width = N; src.height = N;
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  const i = (y * N + x) * 4, d = Math.hypot(x - 48, y - 48), v = Math.round(255 * Math.min(1, Math.hypot(x - 20, y - 20) / 100));
  src.px[i] = src.px[i + 1] = src.px[i + 2] = 255 - v; src.px[i + 3] = d < 40 ? 255 : 0;
}
globalThis.fetch = async (u) => (/\.json$/.test(String(u)) ? { ok: false, headers: { get: () => '' } } : { ok: true, headers: { get: () => 'image/png' }, blob: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) });
globalThis.createImageBitmap = async () => Object.assign(Object.create(src), { width: N, height: N, px: src.px, close() {} });

const { loadImage } = await import('./src/engine/media.ts');
const K = await import('./src/engine/graphics/props.ts');
const out = {};
const sum = (a) => { let h = 2166136261; for (const v of a) h = Math.imul(h ^ v, 16777619) >>> 0; return h; };

// ---- prints: seeded, of dots, two tones, the spot under the ink
{
  const one = K.propPrint(await loadImage('media/a.png', { canvas: true }));
  const two = K.propPrint(await loadImage('media/a.png', { canvas: true }));
  const alpha = (cv, x, y) => cv.px[(y * cv.width + x) * 4 + 3];
  const inside = []; for (let i = 0; i < one.px.length; i += 4) if (one.px[i + 3] > 200) inside.push(one.px[i]);
  const mid = inside.filter((v) => v > 50 && v < 205).length / inside.length;
  const thr = K.propPrint(await loadImage('media/b.png', { canvas: true }), { screen: 'threshold' });
  const tin = []; for (let i = 0; i < thr.px.length; i += 4) if (thr.px[i + 3] > 200) tin.push(thr.px[i]);
  const spot = K.propPrint(await loadImage('media/c.png', { canvas: true }), { spot: '#F2C230' });
  out.print = { same: sum(one.px) === sum(two.px), size: [one.width, one.height], outside: alpha(one, 2, 2), inside: alpha(one, 48, 48), mid: r3(mid), dark: inside.some((v) => v < 60), light: inside.some((v) => v > 230),
    thrMid: r3(tin.filter((v) => v > 40 && v < 215).length / tin.length), spotted: spot !== K.propPrint(await loadImage('media/c.png', { canvas: true })) };
}

// ---- entrances and exits: pure functions of t
{
  const R = [300, 600, 400, 400], P = (t, o) => K.propPose(t, 1, R, { idle: 0, sway: 0, ...o });
  const pop = [0.99, 1, 1.05, 1.15, 1.25, 1.35, 1.5, 2].map((t) => r3(P(t).s));
  const peak = Math.max(...Array.from({ length: 60 }, (_, i) => P(1 + i / 60).s));
  const slide = [1, 1.2, 1.4, 1.6, 2].map((t) => r3(P(t, { in: 'slide', from: 'right' }).dx));
  const under = Math.min(...Array.from({ length: 90 }, (_, i) => P(1 + i / 60, { in: 'slide', from: 'right' }).dx));
  const swing = Array.from({ length: 120 }, (_, i) => P(1 + i / 60, { in: 'swing', turn: -0.9 }).a);
  const drop = Array.from({ length: 90 }, (_, i) => P(1 + i / 60, { in: 'drop' }).dy);
  const life = Array.from({ length: 300 }, (_, i) => K.propPose(3 + i / 30, 1, R, { idle: 5 }).dy);
  out.pose = {
    before: P(0.9).phase, pop, peak: r3(peak), slide, under: r3(under), swing0: r3(swing[0]), swingCross: swing.some((a) => a > 0.02), swingEnd: r3(swing[119]),
    dropTop: r3(drop[0]), dropBelow: drop.some((d) => d > 0.001), dropEnd: r3(drop[89]), bounced: drop.slice(20).some((d, i) => d < drop[20 + i - 1] - 1e-6) && drop.slice(20).some((d, i) => d > drop[20 + i - 1] + 1e-6),
    phase: [P(1.1).phase, P(2).phase], lift: [r3(P(1).lift), r3(P(2).lift)], bob: r3(Math.max(...life.map(Math.abs))),
    cut: [P(2.99, { outAt: 3 }).phase, P(3, { outAt: 3 }).phase], popOut: r3(P(3.1, { outAt: 3, out: 'pop' }).s), slideOut: r3(P(3.18, { outAt: 3, out: 'slide', from: 'left' }).dx), gone: P(3.5, { outAt: 3, out: 'pop' }).phase,
    fall: [0, 0.1, 0.2, 0.32].map((u) => r3(K.dropFall(u))), still: r3(K.dropFall(2)),
  };
  // the prop drawn: nothing before its word, its entrance logged once
  warns.length = 0;
  const pr = K.propPrint(await loadImage('media/d.png', { canvas: true }));
  calls = []; const none = K.prop(new Ctx(new Canvas()), pr, R, 0.5, 1); const nothing = calls.length;
  const pose = K.prop(new Ctx(new Canvas()), pr, R, 1.2, 1, { what: 'clock' });
  K.prop(new Ctx(new Canvas()), pr, R, 1.3, 1, { what: 'clock' });
  out.prop = { none, nothing, phase: pose.phase, logged: warns.filter((w) => w.includes('"enter"') && w.includes('clock')).length };
}

// ---- a beat per said word
{
  const b = K.wordBeats([1, 1.1, undefined, 2, 3.5], 5);
  const shuffled = K.wordBeats([3, 1, 2], 4);
  out.beats = { b: b.map((x) => [x.i, x.words, x.t0, x.t1]), shuffled: shuffled.map((x) => [x.words, x.t0, x.t1]), none: K.wordBeats([undefined, undefined], 5).length,
    spread: K.wordBeats([undefined, undefined, undefined], 5, { start: 1, gap: 0.8 }).map((x) => r3(x.t0)), at: [0.5, 1.05, 2, 4.9, 5].map((t) => K.beatAt(b, t)?.i ?? null) };
}

// ---- word plates: a layout per beat, never one twice running, the grid only on a long beat, the cut-out only from a cut
{
  const beats = K.wordBeats([0.3, 0.6, 0.9, 1.2, 1.5, 2.3, 2.6, 3.2], 3.6, { min: 0.28 });
  const pics = [{}, {}, {}, { cut: true }, {}, {}, {}, {}, {}];
  const plates = K.wordPlates(beats, pics);
  out.plates = { plates: plates.map((p) => [p.layout, p.pictures, r3(p.t1 - p.t0)]), none: K.wordPlates(beats, [{}, {}]).map((p) => p.layout), uncut: K.wordPlates(beats, [{}, {}, {}, {}, {}]).some((p) => p.layout === 'cutout') };
}

// ---- the ground: seeded, its shadow multiplied, none at strength 0
{
  const ground = (o, t = 1) => { calls = []; K.goboGround(new Ctx(new Canvas()), t, o); return JSON.stringify(calls); };
  ground({ kind: 'blinds' }); // (the paper's tile is drawn once, on the first call)
  const blinds = ground({ kind: 'blinds' }), leaves = ground({ kind: 'leaves', seed: 2 });
  out.ground = { blindsAgain: blinds === ground({ kind: 'blinds' }), leavesAgain: leaves === ground({ kind: 'leaves', seed: 2 }), otherSeed: leaves !== ground({ kind: 'leaves', seed: 5 }),
    drifts: blinds !== ground({ kind: 'blinds' }, 4), multiplied: JSON.parse(blinds).some((m) => m[2] === 'multiply'), leafShadow: JSON.parse(leaves).some((m) => m[0] === 'fill' && /rgba\(\d+,\d+,\d+,0\.[1-9]\d*\)/.test(m[3])),
    flat: ground({ kind: 'none', colour: '#FFFFFF', tooth: false }).includes('#FFFFFF'), streak: ground({ kind: 'streak' }).includes('screen'),
    unlit: !ground({ kind: 'blinds', light: false }).includes('multiply') };
  // (the light alone, laid after the props: the same bars the lit ground draws over its fill)
  calls = []; K.goboLight(new Ctx(new Canvas()), 1, { kind: 'blinds' });
  const light = JSON.stringify(calls);
  out.ground.lightAlone = light.includes('multiply') && blinds.endsWith(light.slice(1));
}

// ---- the word pair (the type kit's, statement.ts): the modifier tucked on its hero's corner
{
  const S = await import('./src/engine/graphics/statement.ts');
  const c = new Ctx(new Canvas());
  const before = S.wordPair(c, 'plan', 'no', 540, 400, 0.9, 1);
  const tr = S.wordPair(c, 'plan', 'no', 540, 400, 1.5, 1, { size: 150, corner: 'tr' });
  const br = S.wordPair(c, 'content', 'consistent', 540, 1000, 1.5, 1, { size: 150, corner: 'below' });
  const gone = S.wordPair(c, 'plan', 'no', 540, 400, 1.5, 1, { outAt: 1.2 });
  // (under a caller's fade, both words keep it)
  calls = []; c.globalAlpha = 0.5; S.wordPair(c, 'plan', 'no', 540, 400, 1.5, 1); c.globalAlpha = 1;
  const faded = calls.filter((m) => m[0] === 'text').map((m) => m[5]);
  out.pair = { faded, before, tr: { hero: tr.hero.map(r3), mod: tr.mod.map(r3) }, br: { hero: br.hero.map(r3), mod: br.mod.map(r3) }, gone };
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

test("props print: the halftone is the same picture every time, of dots not greys, lifted off its own transparency; the threshold two tones; a spot is its own print", needs, () => {
  const p = probe().print;
  assert.equal(p.same, true, "the same cut-out prints the same pixels");
  assert.deepEqual(p.size, [91, 91], "cropped to its subject: the 80 px disc and a 6 px margin, its transparent corners cut away");
  assert.equal(p.outside, 0, "outside the cut-out stays transparent");
  assert.equal(p.inside, 255);
  assert.ok(p.mid < 0.3, `a dot screen, not a grey photo: ${p.mid} of the inside is mid-tone`);
  assert.ok(p.dark && p.light, "ink and paper both");
  assert.ok(p.thrMid < 0.08, `the threshold is two tones: ${p.thrMid} mid-tone`);
  assert.equal(p.spotted, true, "a spot print is another canvas, the plain one kept");
});

test("props entrances: a pop past full size and back, a slide in from off the frame, a swing past its rest, a drop that bounces and never sinks; exits; life at rest", needs, () => {
  const p = probe().pose;
  assert.equal(p.before, "before");
  assert.equal(p.pop[1], 0, "a pop starts at nothing on its word");
  assert.ok(p.peak > 1.06 && p.peak < 1.25, `it overshoots full size: ${p.peak}`);
  assert.ok(Math.abs(p.pop[7] - 1) < 0.02, `and settles: ${p.pop[7]}`);
  assert.ok(p.slide[0] >= 1080 - 300, `a slide starts off the frame's right edge: ${p.slide[0]}`);
  assert.ok(Math.abs(p.slide[4]) < 8, `and lands: ${p.slide[4]}`);
  assert.ok(p.under > -0.06 * p.slide[0], `with a slight overshoot only: ${p.under}`);
  assert.equal(p.swing0, -0.9, "a swing starts at its opening angle");
  assert.ok(p.swingCross, "and swings past its rest");
  assert.ok(Math.abs(p.swingEnd) < 0.05, `and settles: ${p.swingEnd}`);
  assert.ok(p.dropTop < -600, `a drop starts above the frame: ${p.dropTop}`);
  assert.equal(p.dropBelow, false, "a drop never sinks below its floor");
  assert.ok(p.bounced, "it bounces");
  assert.ok(Math.abs(p.dropEnd) < 1, `and lands: ${p.dropEnd}`);
  assert.deepEqual(p.fall, [1, 0.902, 0.609, 0], "the fall is gravity's, 0.32 s");
  assert.equal(p.still, 0);
  assert.deepEqual(p.phase, ["in", "idle"]);
  assert.deepEqual(p.lift, [1, 0], "held off the ground arriving, down at rest");
  assert.ok(p.bob > 0.5 && p.bob <= 5, `a bob at rest within its idle: ${p.bob}`);
  assert.deepEqual(p.cut, ["idle", "gone"], "a cut exit is gone on its frame");
  assert.ok(p.popOut < 1 && p.popOut > 0, `a pop exit shrinks: ${p.popOut}`);
  assert.ok(p.slideOut < -50, `a slide exit leaves the way it came: ${p.slideOut}`);
  assert.equal(p.gone, "gone");
  const d = probe().prop;
  assert.equal(d.none, null);
  assert.equal(d.nothing, 0, "nothing drawn before its word");
  assert.equal(d.phase, "in");
  assert.equal(d.logged, 1, "its entrance logged once");
});

test("props beats: a beat per said word, words said within 0.3 s sharing one, an unsaid word none, in time order, each to the next", needs, () => {
  const p = probe().beats;
  assert.deepEqual(p.b, [[0, [0, 1], 1, 2], [1, [3], 2, 3.5], [2, [4], 3.5, 5]]);
  assert.deepEqual(p.shuffled, [[[1], 1, 2], [[2], 2, 3], [[0], 3, 4]]);
  assert.equal(p.none, 0, "no word said, no beat");
  assert.deepEqual(p.spread, [1, 1.8, 2.6], "with a start, unsaid words are spread");
  assert.deepEqual(p.at, [null, 0, 1, 2, null]);
});

test("props word plates: a layout per beat, never the same twice running, a grid only on a beat of 0.5 s or more, a cut-out only from a cut picture, no picture twice in a plate", needs, () => {
  const { plates, none, uncut } = probe().plates;
  assert.equal(plates.length, 8);
  for (let i = 1; i < plates.length; i++) assert.notEqual(plates[i][0], plates[i - 1][0], `plate ${i} repeats its layout`);
  for (const [layout, pictures, dur] of plates) {
    assert.equal(new Set(pictures).size, pictures.length, 'a picture twice in a plate');
    if (layout === 'grid4') assert.ok(dur >= 0.5, 'a grid on a short beat');
    if (layout === 'cutout') assert.deepEqual(pictures, [3], 'a cut-out from a whole photo');
    else assert.ok(!pictures.includes(3), 'the cut-out shown as a whole photo');
  }
  assert.ok(plates.some((p) => p[0] === 'grid4') && plates.some((p) => p[0] === 'cutout'), 'every layout used');
  assert.ok(!none.includes('grid4'), 'two pictures cannot fill a grid');
  assert.equal(uncut, false, 'no cut-out without a cut picture');
});

test("props ground: the gobo seeded and drifting, its shadow multiplied, leaves by their seed, a flat colour with nothing", needs, () => {
  const p = probe().ground;
  assert.equal(p.blindsAgain, true);
  assert.equal(p.leavesAgain, true);
  assert.equal(p.otherSeed, true);
  assert.equal(p.drifts, true, "the light drifts with time");
  assert.equal(p.multiplied, true, "the shadow multiplies the colour");
  assert.equal(p.leafShadow, true, "the leaves land as a soft shadow only");
  assert.equal(p.flat, true);
  assert.equal(p.streak, true, "a streak is light screened over a shade");
  assert.equal(p.unlit, true, "light: false draws the ground alone");
  assert.equal(p.lightAlone, true, "goboLight lays the ground's own light, to fall over the props after them");
});

test("props word pair: nothing before its word, the modifier tucked over the hero's right shoulder or under its foot, gone after its exit", needs, () => {
  const p = probe().pair;
  assert.equal(p.before, null);
  const [hx, hy, hw] = p.tr.hero, [mx, my, mw, mh] = p.tr.mod;
  assert.ok(mx + mw <= hx + hw && mx > hx + hw / 2, "tucked at the right end");
  assert.ok(my + mh <= 400 && my + mh > hy, "on the hero's lowercase, over its baseline, under its cap line");
  assert.ok(p.br.mod[1] >= 1000, "below: under the foot");
  assert.equal(p.gone, null);
  assert.deepEqual(p.faded, [0.5, 0.5], "a caller's fade is kept: the hero and its modifier never draw past it");
});
