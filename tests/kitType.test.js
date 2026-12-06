require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

// The type kit (graphics/statement.ts) and the camera's handheld drift (graphics/cam2d.ts), run under bun against a
// Canvas2D stand-in: text measures half its size a character, and every glyph drawn is recorded with its font.
const ENGINE = path.join(__dirname, "..", "engine");
const PROBE = String.raw`
import { keyWords, statementBox, drawStatement, entrySpan, holdSnap, GLITCH, rollValue, drawFigure, typeTag, wordPair, matchGlyphs } from './src/engine/graphics/statement.ts';
import { Cam2D, OVERSCAN } from './src/engine/graphics/cam2d.ts';
import { TYPE } from './src/engine/type.ts';
import { setMotionScene } from './src/engine/motionlog.ts';

let calls = [], ctxN = 0;
class Ctx {
  constructor() { this.font = '10px "x"'; this.filter = 'none'; this.id = ctxN++; this.canvas = { width: 1080, height: 1920 }; }
  drawImage() { calls.push(['img', this.id]); }
  clearRect() {}
  // the mask read back for the flames: a solid block in the lower middle, the rest empty
  getImageData(x, y, w, h) { calls.push(["grid"]); const d = new Uint8ClampedArray(w * h * 4); for (let j = Math.floor(h * 0.5); j < h * 0.8; j++) for (let i = Math.floor(w * 0.2); i < w * 0.8; i++) d[(j * w + i) * 4 + 3] = 255; return { data: d }; }
  quadraticCurveTo() { calls.push(["quad"]); }
  createRadialGradient() { return { addColorStop() {} }; }
  measureText(s) { const px = parseFloat(/([\d.]+)px/.exec(this.font)[1]); return { width: Array.from(s).length * px * 0.5 }; }
  fillText(s, x, y) { calls.push(['fill', s, x, y, this.font]); }
  strokeText(s, x, y) { calls.push(['stroke', s, x, y, this.font]); }
  getTransform() { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; }
  setTransform() {} save() {} restore() {} translate() {} rotate() {} scale() {}
  createLinearGradient() { return { addColorStop() {} }; }
  beginPath() {} moveTo() {} lineTo() {} closePath() {} fill() {} arc() {} rect() {} clip() {} roundRect() {} fillRect() {} stroke() {} setLineDash() {}
}
globalThis.document = { createElement: () => ({ getContext: () => new Ctx() }) };
console.warn = () => {};
const c = new Ctx(), out = {};
const r2 = (v) => Math.round(v * 100) / 100;

// the roles: the stressed word in the key face at the film's keyScale times the rest; at 3 (the gold's 1:3, the seed) the
// rest drop to 0.6 of the size
calls = [];
const p = keyWords('Heat follows the work', 0);
drawStatement(c, p, 2, { size: 100, x: 90, y: 300, maxWidth: 900, emphasis: ['work'] });
out.seed = calls.filter((k) => k[0] === 'fill').map((k) => [k[1], k[4]]);
calls = [];
drawStatement(c, p, 2, { size: 100, x: 90, y: 300, maxWidth: 900, emphasis: ['work'], emphasisScale: 3 });
out.roles = calls.filter((k) => k[0] === 'fill').map((k) => [k[1], k[4]]);
out.box = statementBox(p, { size: 100, x: 90, y: 300, maxWidth: 900, emphasis: ['work'], emphasisScale: 3 }).map(r2);
out.plain = statementBox(p, { size: 100, x: 90, y: 300, maxWidth: 900 }).map(r2);
out.type = TYPE;

// JIZURA's entrances, keyed to the spoken word: what is drawn mid-move (single letters) and at rest (the whole word)
const said = { w: 'Taller', start: 1, end: 1.4 };
out.spans = { glyphs: entrySpan('glyphs', said, 6), stroke: entrySpan('stroke', said, 6), snap: entrySpan('snap', said, 6), wipe: entrySpan('wipe', said, 6), slam: entrySpan('slam', said, 6) };
out.snap = [holdSnap(0), holdSnap(0.85), holdSnap(1), holdSnap(0.5) < holdSnap(0.6)];
const word = keyWords('Taller', 1), st = { size: 100, x: 90, y: 300, maxWidth: 900, unsaid: 'hidden' };
const drawn = (t, extra) => { calls = []; drawStatement(c, word, t, { ...st, ...extra }); return calls.map((k) => [k[0], k[1]]); };
out.motion = {
  glyphsMid: drawn(1.12, { mode: 'glyphs' }), glyphsRest: drawn(2, { mode: 'glyphs' }),
  strokeEarly: drawn(1.1, { mode: 'stroke' }), snapMid: drawn(1.2, { mode: 'snap' }),
  punch: drawn(1.05, { emphasis: ['Taller'] }), settled: drawn(2, { emphasis: ['Taller'] }),
  scatterMid: drawn(3.2, { mode: 'glyphs', exit: 'scatter', outAt: 3 }), scatterGone: drawn(3.6, { mode: 'glyphs', exit: 'scatter', outAt: 3 }),
  sliceMid: drawn(3.15, { exit: 'slice', outAt: 3 }), ghostMid: drawn(3.3, { exit: 'ghost', outAt: 3 }), before: drawn(2.9, { exit: 'ghost', outAt: 3 }),
};

// the glyph surface and the slice-glitch hold: rebuilt from a buffer onto the layer (drawImage), or drawn straight when flat
const imgs = (t, extra, fig) => { calls = []; if (fig) drawFigure(c, 333, { x: 90, y: 600, size: 300, target: 333, t, ...extra }); else drawStatement(c, word, t, { ...st, ...extra }); return calls.filter((k) => k[0] === 'img'); };
out.surface = {
  flat: imgs(2, {}).length, outline: imgs(2, { surface: { outline: 0.05 } }).length, burn: (imgs(2, { surface: { outline: 0.05, burn: 1, halftone: 0.05, shadow: 0.05 } }), calls.filter((k) => k[0] === "quad").length),
  roots: (() => { calls = []; for (const t of [2, 2.1, 2.2]) drawFigure(c, 333, { x: 90, y: 600, size: 300, target: 333, t, surface: { burn: 1 } }); return calls.filter((k) => k[0] === "grid").length; })(),
  figure: imgs(2, { surface: { outline: 0.05 } }, true).length, figFlat: imgs(2, {}, true).length,
  onLayer: imgs(2, { surface: { outline: 0.05 } }).filter((k) => k[1] === c.id).length,
  glitchOn: imgs(1.05, { glitch: true }).filter((k) => k[1] === c.id).length, glitchOff: imgs(1 + GLITCH + 0.05, { glitch: true }).length,
  text: (() => { calls = []; drawStatement(c, word, 2, { ...st, surface: { outline: 0.05 } }); return calls.filter((k) => k[0] === 'fill').map((k) => k[1]); })(),
};
calls = [];
typeTag(c, 'in steel', 100, 500, 2, 1, { keyline: true });
out.keyline = calls.filter((k) => k[0] === 'stroke').map((k) => k[1]);

// rollValue from where the figure stood: geometric between positives, by powers of ten from zero
out.roll = { at: rollValue(1, 1, 1000, { start: 10, dur: 1 }), mid: rollValue(1.5, 1, 1000, { start: 10, dur: 1 }), zero: rollValue(1.5, 1, 999, { start: 0, dur: 1 }),
  down: rollValue(1.5, 1, 10, { start: 1013, dur: 1 }), end: rollValue(2, 1, 10.236, { start: 0, dur: 1 }), before: rollValue(0.5, 1, 10, { start: 0 }) };

// drums: a leading drum stands at a grey 0, a negative figure keeps its minus sign
calls = [];
drawFigure(c, 7, { x: 0, y: 200, size: 100, style: 'drums', minDigits: 3, on: 'bone' });
out.drums = calls.filter((k) => k[0] === 'fill').map((k) => k[1]);
calls = [];
drawFigure(c, -50, { x: 40, y: 200, size: 100, style: 'drums', target: -50 });
out.minus = calls.filter((k) => k[0] === 'fill').map((k) => k[1]);

// tags: nothing before t0, the script tag in TYPE.tag, the sticker's text on it once it has popped
calls = [];
out.tagBefore = typeTag(c, 'in steel', 100, 500, 0.5, 1);
typeTag(c, 'in steel', 100, 500, 2, 1);
out.script = calls.filter((k) => k[0] === 'fill').map((k) => k[4]);
calls = [];
out.sticker = typeTag(c, 'a record', 100, 500, 2, 1, { style: 'sticker' }).map(r2);
out.stickerText = calls.filter((k) => k[0] === 'fill').map((k) => k[1]);
out.pair = wordPair(c, 'plan', 'no', 540, 400, 1.5, 1).hero.map(r2);
out.glyphs = matchGlyphs('listen', 'silent').length;

// the handheld drift, chosen per shot: seeded and pure in t, within its px, off by default, still through a still
// key's hold; none outside a timeline entry, eased in over the entry's first 0.25 s
const outside = new Cam2D([{ t: 0, x: 540, y: 960, z: 1 }], { drift: true });
out.outside = [outside.driftAt(1.234), outside.at(1).z];
setMotionScene('shot', -1, 100);
const cam = new Cam2D([{ t: 0, x: 540, y: 960, z: 1 }], { drift: true });
const off = new Cam2D([{ t: 0, x: 540, y: 960, z: 1 }]);
const still = new Cam2D([{ t: 0, x: 540, y: 960, z: 1 }, { t: 2, x: 540, y: 960, z: 1, still: true, move: 0.5 }, { t: 6, x: 540, y: 960, z: 1, move: 0.5 }], { drift: { px: 12 } });
const ts = Array.from({ length: 200 }, (_, i) => i / 30);
out.drift = {
  max: Math.max(...ts.map((t) => Math.max(...cam.driftAt(t).map(Math.abs)))),
  moves: ts.some((t) => cam.driftAt(t)[0] !== cam.driftAt(0.5)[0]),
  pure: JSON.stringify(cam.driftAt(1.234)) === JSON.stringify(new Cam2D([{ t: 0, x: 540, y: 960, z: 1 }], { drift: true }).driftAt(1.234)),
  edge: [cam.driftAt(-1), cam.driftAt(100)],
  zoom: r2(cam.at(1).z / off.at(1).z), offZoom: off.at(1).z, off: off.driftAt(1.234),
  stillHold: still.driftAt(3.5), stillBefore: still.driftAt(1.2)[0] !== 0, after: still.driftAt(6)[0] !== 0,
  speed: Math.max(...ts.slice(1).map((t, i) => Math.hypot(cam.driftAt(t)[0] - cam.driftAt(ts[i])[0], cam.driftAt(t)[1] - cam.driftAt(ts[i])[1]))),
  overscan: OVERSCAN,
};
console.log(JSON.stringify(out));
`;

const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install", timeout: 120000 };
let probed = null;
function probe() {
  if (probed) return probed;
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 110000 });
  assert.equal(r.status, 0, r.stderr);
  probed = JSON.parse(String(r.stdout).trim().split("\n").pop());
  return probed;
}

test("type roles: the stressed word is set in the key face at keyScale times the rest, the rest in the claim face", needs, () => {
  const { roles, seed, box, plain, type } = probe();
  const face = (s) => /"([^"]+)"/.exec(s)[1], px = (s) => parseFloat(s);
  const pick = (rs) => [rs.find((r) => r[0] === "work"), rs.find((r) => r[0] === "Heat")];
  const [sw, sh] = pick(seed);
  assert.ok(type.keyScale >= 2.5, "the seed is the gold's bold 1:3, a calm lockup one option a film casts");
  assert.equal(px(sw[1]) / px(sh[1]), type.keyScale);
  const [work, heat] = pick(roles);
  assert.equal(face(work[1]), type.key);
  assert.equal(face(heat[1]), type.claim);
  assert.equal(px(work[1]) / px(heat[1]), 3);
  assert.equal(px(heat[1]), 60, "the rest drop to 0.6 of the size at 3");
  assert.equal(Math.round(box[3] - box[1]), Math.round(180 * 0.98), "one line, as tall as its key word (1.8 x the size)");
  assert.ok(plain[3] - plain[1] > 180, "the same words plain wrap to two lines");
});

test("JIZURA's entrances: letters one by one on the spoken span, outlines before fills, a tracking snap, the stressed word's punch", needs, () => {
  const { spans, snap, motion: m } = probe();
  const one = (calls, kind) => calls.filter((k) => k[0] === kind).map((k) => k[1]);
  // (6 letters over a 0.4 s word: 0.06 s apart, each popping 0.22 s; an outline 0.2 s then its fill 0.1 s, 0.05 s apart)
  assert.ok(Math.abs(spans.glyphs - (0.06 * 5 + 0.22)) < 1e-9 && Math.abs(spans.stroke - (0.05 * 5 + 0.3)) < 1e-9);
  assert.equal(spans.snap, 0.42); assert.equal(spans.slam, 0.1); assert.ok(Math.abs(spans.wipe - 0.4) < 1e-9);
  assert.deepEqual(snap.slice(0, 3).map((v) => Math.round(v * 1000) / 1000), [0, 0.9, 1]); assert.ok(snap[3]);
  const mid = one(m.glyphsMid, "fill");
  assert.ok(mid.length >= 2 && mid.every((t) => t.length === 1) && mid.length < 6 * 3, "mid-pop: only the first letters, each on its own");
  assert.deepEqual(one(m.glyphsRest, "fill"), ["Taller"], "at rest: the word as one kerned run");
  assert.ok(one(m.strokeEarly, "stroke").length >= 1 && !one(m.strokeEarly, "fill").length, "a stroke-draw starts as outlines, no fill");
  assert.equal(one(m.snapMid, "fill").length, 6, "a tracking snap moves every letter");
  assert.ok(one(m.punch, "stroke").includes("Taller") && !one(m.settled, "stroke").length, "the stressed word lands heavier, then settles");
});

test("JIZURA's exits: scattered letters, a word cut in two, an afterimage; nothing once gone", needs, () => {
  const { motion: m } = probe();
  const fills = (calls) => calls.filter((k) => k[0] === "fill").map((k) => k[1]);
  assert.deepEqual(fills(m.before), ["Taller"]);
  assert.ok(fills(m.scatterMid).length === 6 && fills(m.scatterMid).every((t) => t.length === 1), "scatter: each letter on its own path");
  assert.deepEqual(fills(m.scatterGone), [], "gone after its exit");
  assert.deepEqual(fills(m.sliceMid), ["Taller", "Taller"], "slice: the two halves");
  assert.deepEqual(fills(m.ghostMid), ["Taller", "Taller"], "ghost: the word and its afterimage");
});

test("the glyph surface: flat draws straight, a surface rebuilds the letters from a buffer (outline ring, flame tongues, roots read once at rest), a glitch cuts bands for 6 frames", needs, () => {
  const { surface: sf, keyline } = probe();
  assert.equal(sf.flat, 0); assert.equal(sf.figFlat, 0);
  assert.ok(sf.outline >= 17, `the outline is the silhouette stamped round a ring: ${sf.outline}`);
  assert.ok(sf.burn >= 8, `the burn licks tongues off the rim (two curves each, a core in each): ${sf.burn}`);
  assert.equal(sf.roots, 1, "a figure at rest reads its flame roots off the mask once");
  assert.ok(sf.figure >= 17, "a figure takes a surface too");
  assert.equal(sf.onLayer, 1, "the rebuilt letters land on the layer in one blit");
  assert.deepEqual(sf.text, ["Taller"], "the letters themselves are still drawn as text (and checked)");
  assert.ok(sf.glitchOn >= 3, `a glitch hold: bands, each drawn on its own: ${sf.glitchOn}`);
  assert.equal(sf.glitchOff, 0, "clean once its 6 frames have run");
  assert.deepEqual(keyline, ["in steel"], "a keyline under the script tag");
});

test("rollValue from a start counts as an odometer: geometric between figures, by powers of ten from zero", needs, () => {
  const { roll } = probe();
  assert.equal(roll.at, 10);
  // (at outQuint(0.5) = 0.96875 of the roll)
  assert.ok(Math.abs(roll.mid - 10 * 100 ** 0.96875) < 1e-6);
  assert.ok(Math.abs(roll.zero - (10 ** (3 * 0.96875) - 1)) < 1e-6);
  assert.ok(roll.down < 1013 && roll.down > 10);
  assert.equal(roll.end, 10.236);
  assert.equal(roll.before, null, "NaN before its word (JSON null): the figure is not up");
});

test("drums: a leading drum stands at a grey 0, a negative figure keeps its minus", needs, () => {
  const { drums, minus } = probe();
  assert.deepEqual(drums, ["0", "0", "7"]);
  assert.equal(minus[0], "−");
});

test("tags: nothing before their word, the script in TYPE.tag, the sticker's text on its pill", needs, () => {
  const { tagBefore, script, sticker, stickerText, type, pair, glyphs } = probe();
  assert.equal(tagBefore, null);
  assert.ok(script.length && script.every((f) => f.includes(type.tag)));
  assert.deepEqual(stickerText, ["a record"]);
  assert.ok(sticker[2] > sticker[0] && sticker[3] > sticker[1]);
  assert.equal(pair.length, 4);
  assert.equal(glyphs, 6);
});

test("the handheld drift: chosen per shot, within its 12 px, smooth, seeded, off by default and still through a still key's hold", needs, () => {
  const { drift } = probe();
  assert.ok(drift.max <= 12 && drift.max > 6, `max ${drift.max}`);
  assert.ok(drift.moves && drift.pure);
  assert.ok(drift.speed < 6, "a smooth wiggle: under 6 px a frame");
  assert.equal(drift.zoom, drift.overscan, "the view is overscanned so no edge shows");
  assert.equal(drift.offZoom, 1.03, "off by default, the view is the keys' own (a second's 3% creep)");
  assert.deepEqual(drift.off, [0, 0]);
  assert.deepEqual(drift.stillHold, [0, 0]);
  assert.ok(drift.stillBefore && drift.after);
  assert.deepEqual(drift.edge, [[0, 0], [0, 0]], "none at its entry's ends: a cut registers exactly");
  const { outside } = probe();
  assert.deepEqual(outside, [[0, 0], 1.03], "outside an entry: no drift, no overscan");
});
