// The type craft (graphics/typecraft.ts): the moves a motion designer sets type with. Its pure parts run here under
// bun against a Canvas2D stand-in: a figure's steps (round steps, the near miss one unit short, the value) and their
// times on twos, the decode's scramble seeded and settled, the masked reveal's shutter streak (a moving glyph drawn as
// several copies, a settled one once) and its mask, lit type's ramp and settle, and the colours read off a picture
// (the stills are looked at, not checked here).
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
import { numberSteps, stepTimes, numberReveal, decodeText, maskReveal, situationColour, typeRamp, litOf } from './src/engine/graphics/index.ts';
import { textState, layout } from './src/engine/type.ts';

let texts = [];
// a canvas that records each glyph drawn, and answers getImageData with one flat colour
class Ctx {
  constructor() { this.font = '10px "x"'; this.globalAlpha = 1; this.fillStyle = '#fff'; this.rgb = [0, 0, 0]; }
  px() { return parseFloat(/([\d.]+)px/.exec(this.font)[1]); }
  measureText(s) { const px = this.px(); return { width: Array.from(s).length * px * 0.55, fontBoundingBoxAscent: px * 0.8, fontBoundingBoxDescent: px * 0.2, actualBoundingBoxAscent: px * 0.7, actualBoundingBoxDescent: /[gjpqy]/.test(s) ? px * 0.32 : 0 }; }
  fillText(s, x, y) { texts.push({ s, x: Math.round(x), y: Math.round(y * 10) / 10, a: this.globalAlpha }); }
  getImageData(x, y, w, h) { const d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < d.length; i += 4) { d[i] = this.rgb[0]; d[i + 1] = this.rgb[1]; d[i + 2] = this.rgb[2]; d[i + 3] = 255; } return { data: d }; }
  save() {} restore() {} fillRect() {} drawImage() {} beginPath() {} fill() {} stroke() {} roundRect() {} moveTo() {} lineTo() {} setTransform() {} translate() {} rotate() {} scale() {}
  createLinearGradient() { return { addColorStop() {} }; }
  getTransform() { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; }
}
globalThis.document = { createElement: () => { const cv = { width: 1, height: 1 }; const c = new Ctx(); cv.getContext = () => c; return cv; } };
console.warn = () => {};
const out = {};

out.steps = { whole: numberSteps(400), dec: numberSteps(77, { decimals: 1 }).slice(-2), none: numberSteps(400, { nearMiss: false }).slice(-2), from: numberSteps(400, { from: 380 }), down: numberSteps(0, { from: 100 }).slice(-2) };
const st = numberSteps(400), tt = stepTimes(st, 1);
out.times = { first: tt[0], gaps: tt.slice(1, -1).map((t, i) => Math.round((t - tt[i]) * 1000)), last: Math.round((tt[tt.length - 1] - tt[tt.length - 2]) * 1000) };

// decode: the same frame draws the same scramble; after it settles every glyph is its own
const c = new Ctx();
const draw = (t) => { texts = []; decodeText(c, 'Signal', 100, 500, t, 1, { size: 40 }); return texts.map((g) => g.s).join(''); };
out.decode = { before: draw(0.9), again: draw(1.05) === draw(1.05), settled: draw(3), mid: draw(1.05) };

// reveal: mid-move the glyphs are streaked (several copies of one glyph, each a share of it), settled one copy each
const m = new Ctx();
const reveal = (t) => { texts = []; const box = maskReveal(m, 'Ab', 100, 500, t, 1, { size: 100 }); return { box, n: texts.length, alpha: texts.length ? Math.min(...texts.map((g) => g.a)) : null }; };
out.reveal = { before: reveal(0.5).box, moving: reveal(1.1), settled: reveal(4) };
// the mask holds a descender deeper than the face declares (a j or a p never cut flat)
out.deep = maskReveal(m, 'jp', 100, 500, 4, 1, { size: 100 })[3] - 500;
// a word unit stands apart from its figure, a sign hugs it
const unit = (u) => { texts = []; numberReveal(m, 6, 100, 500, 9, 1, { size: 100, unit: u }); return texts.map((g) => g.s).pop(); };
out.units = { word: unit('pins'), sign: unit('%') };

// colour from the situation: a dark region takes white type and the first candidate that reads on it
const dark = new Ctx(); dark.rgb = [12, 14, 20];
const light = new Ctx(); light.rgb = [235, 235, 230];
const cv = (ctx) => ({ getContext: () => ctx });
out.colour = { dark: situationColour(cv(dark), [0, 0, 10, 10], ['#222222', '#67CEE1']), light: situationColour(cv(light), [0, 0, 10, 10], ['#F2F2F2', '#B8231D']) };
// the text animator: each glyph's landing time (its offset gone) by where it stands, from the centre and from the start
const L = layout('MONUMENTAL', 'x', 100);
const lands = (stagger) => {
  const an = [{ at: 0, dur: 0.3, stagger, props: { y: 1 } }], rest = textState({ L, x: 0, y: 500 }, 9, an);
  const out = rest.map(() => null);
  for (let t = 0; t <= 2; t += 1 / 240) textState({ L, x: 0, y: 500 }, t, an).forEach((g, i) => { if (out[i] === null && Math.abs(g.y - rest[i].y) < 0.5) out[i] = Math.round(t * 1000); });
  return out;
};
out.lands = { centre: lands({ from: 'center', span: 0.5 }), start: lands({ from: 'start', span: 0.5 }), again: JSON.stringify(lands({ from: 'center', span: 0.5 })) === JSON.stringify(lands({ from: 'center', span: 0.5 })) };
// the range selector: only its first half moves; a word unit turns as one about its centre
const half = textState({ L, x: 0, y: 500 }, 0, [{ select: { start: 0, end: 0.5 }, props: { y: 1 } }]);
out.select = half.map((g) => Math.round(g.y - 500));
const W2 = layout('ab cd', 'x', 100), words = textState({ L: W2, x: 0, y: 500 }, 0, [{ by: 'word', props: { rot: 0.5 } }]);
out.words = words.map((g) => Math.round(g.rot * 10));
// a variable axis relays the run from its anchor; tracking opens it about its middle
const opened = textState({ L, x: 500, y: 500, align: 'center' }, 0, [{ props: { tracking: 0.2 } }]);
out.tracking = Math.round((opened[0].x + opened[opened.length - 1].x) / 2);
// lit type: a ramp of one tone, light at the top; the tone read off a picture's own light, none off a grey one; a lit
// line still streaks while it moves and settles to one glyph each, its settle carrying it past its mark first
const warm = new Ctx(); warm.rgb = [230, 150, 60];
const lit = litOf('#E8A94E'), lr = (t) => { texts = []; maskReveal(m, 'Ab', 100, 500, t, 1, { size: 100, lit, settle: true }); return texts; };
out.lit = { ramp: typeRamp('#E8A94E'), own: situationColour(cv(warm), [0, 0, 10, 10]).light, grey: situationColour(cv(dark), [0, 0, 10, 10]).light, settled: lr(4).length, over: Math.min(...lr(1.55).map((g) => g.y)) };
console.log(JSON.stringify(out));
`;

let probed;
function probe() {
  if (probed) return probed;
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  probed = JSON.parse(String(r.stdout).trim().split("\n").pop());
  return probed;
}
const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 150000 };

test("numberSteps: round steps up to the value, the near miss one unit short before it, in any direction", needs, () => {
  const { steps } = probe();
  assert.deepEqual(steps.whole.slice(-3), [350, 399, 400]);
  assert.ok(steps.whole.length >= 8 && steps.whole.length <= 24, String(steps.whole.length));
  assert.ok(steps.whole.every((v, i) => i === 0 || v > steps.whole[i - 1]), "rising");
  assert.deepEqual(steps.dec, [76.9, 77]);
  assert.deepEqual(steps.none, [350, 400]);
  assert.equal(steps.from[0] > 380, true);
  assert.deepEqual(steps.from.slice(-2), [399, 400]);
  assert.deepEqual(steps.down, [1, 0]);
});

test("stepTimes: the plate's cover first, a step every two frames, the near miss held two frames longer", needs, () => {
  const { times } = probe();
  assert.equal(times.first, 1.2);
  assert.ok(times.gaps.every((g) => g === 83), times.gaps.join(","));
  assert.equal(times.last, 150);
});

test("decodeText: nothing before its time, a seeded scramble the same on every render, its own letters once settled", needs, () => {
  const { decode } = probe();
  assert.equal(decode.before, "");
  assert.equal(decode.again, true);
  assert.equal(decode.settled, "Signal");
  assert.notEqual(decode.mid, "Signal");
});

test("maskReveal: a moving glyph leaves its shutter streak, a settled one is drawn once", needs, () => {
  const { reveal } = probe();
  assert.equal(reveal.before, null);
  assert.ok(reveal.moving.n > 2 && reveal.moving.alpha < 1, JSON.stringify(reveal.moving));
  assert.equal(reveal.settled.n, 2);
  assert.equal(reveal.settled.alpha, 1);
});

test("maskReveal's mask holds a deep descender; numberReveal spaces a word unit, not a sign", needs, () => {
  const { deep, units } = probe();
  assert.ok(deep >= 32, String(deep));
  assert.deepEqual(units, { word: "6 pins", sign: "6%" });
});

test("textState: starts spread by where each glyph stands, eased and seeded, never a linear index order", needs, () => {
  const { lands } = probe();
  const c = lands.centre, mid = Math.floor(c.length / 2);
  assert.ok(c[mid] < c[0] && c[mid - 1] < c[c.length - 1], `from the centre the middle lands first: ${c}`);
  assert.equal(lands.again, true, "the same landing times every render");
  const s = lands.start, gaps = s.slice(1).map((v, i) => v - s[i]);
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length, sd = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length);
  assert.ok(sd / Math.abs(mean) > 0.15, `from the start the gaps are not one constant: ${gaps}`);
});

test("textState: the range selector takes its range only, a word turns as one, tracking opens a run about its middle", needs, () => {
  const { select, words, tracking } = probe();
  assert.deepEqual(select.slice(5), [0, 0, 0, 0, 0]);
  assert.ok(select.slice(0, 5).every((v) => v === 100), String(select));
  assert.deepEqual(words, [5, 5, 5, 5, 5]);
  assert.equal(tracking, 500);
});

test("lit type: its ramp light high in the letters and the tone low, the tone the picture's own light, a settle past the mark", needs, () => {
  const { lit } = probe();
  const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  assert.equal(lit.ramp.length, 4);
  assert.ok(lit.ramp.every((c, i) => i === 0 || lum(c) < lum(lit.ramp[i - 1])), `light to dark: ${lit.ramp}`);
  assert.equal(lit.own, "#E6963C", "a picture's own light, unadjusted");
  assert.equal(lit.grey, null, "a grey picture has no light of its own");
  assert.equal(lit.settled, 2, "settled: each glyph drawn once");
  assert.ok(lit.over < 500, `mid-settle a glyph stands over its baseline: ${lit.over}`);
});

test("situationColour: light type on a dark picture, dark on a light one, the first candidate that reads there", needs, () => {
  const { colour } = probe();
  assert.equal(colour.dark.type, "#F5F5F2");
  assert.equal(colour.dark.accent, "#67CEE1");
  assert.equal(colour.light.type, "#0E0E10");
  assert.equal(colour.light.accent, "#B8231D");
});
