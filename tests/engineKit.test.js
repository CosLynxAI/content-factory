require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine, hasFfmpeg, tmp } = require("./_fixtures");

// The graphics kit's pure paths, run under bun against a Canvas2D stand-in: text measures half its size a
// character, and every call that leaves a mark (fillText, strokeText, fillRect, stroke, scale) is recorded.
const ENGINE = path.join(__dirname, "..", "engine");
const PROBE = String.raw`
import { rollValue, drawFigure } from './src/engine/graphics/statement.ts';
import { keyWords, keyWordsSaid, drawStatement } from './src/engine/graphics/statement.ts';
import { Chart } from './src/engine/graphics/chart.ts';
import { drawUnits } from './src/engine/graphics/count.ts';
import { captionShade } from './src/engine/spoken.ts';
import { Lyrics } from './src/engine/lyrics.ts';
import { Footage, lumaUnder, place, uprightStraight } from './src/engine/media.ts';
import * as L from './src/engine/legible.ts';
import ExampleAnnotate from './src/scenes/example-annotate.ts';
import { Scene } from './src/engine/scene.ts';
import { label, markerBlend } from './src/engine/graphics/source.ts';
import { inkPrim, sectionLines, bbox } from './src/engine/graphics/ink.ts';
import { wipeEdge } from './src/engine/graphics/statement.ts';

let calls = [];
class Ctx {
  constructor() { this.font = '10px "x"'; this.T = [1, 0, 0, 1, 0, 0]; this.stack = []; }
  measureText(s) { const px = parseFloat(/([\d.]+)px/.exec(this.font)[1]); return { width: Array.from(s).length * px * 0.5, fontBoundingBoxAscent: px * 0.8, fontBoundingBoxDescent: px * 0.2 }; }
  save() { this.stack.push(this.T.slice()); }
  restore() { this.T = this.stack.pop() || [1, 0, 0, 1, 0, 0]; }
  translate(x, y) { const [a, b, c, d, e, f] = this.T; this.T = [a, b, c, d, e + a * x + c * y, f + b * x + d * y]; }
  scale(sx, sy) { calls.push(['scale', sx]); const [a, b, c, d, e, f] = this.T; this.T = [a * sx, b * sx, c * sy, d * sy, e, f]; }
  rotate() {}
  getTransform() { const [a, b, c, d, e, f] = this.T; return { a, b, c, d, e, f }; }
  fillText(s, x, y) { calls.push(['fill', s, x, y]); }
  strokeText(s, x, y) { calls.push(['stroke', s, x, y]); }
  fillRect(x, y, w, h) { calls.push(['rect', x, y, w, h]); }
  createLinearGradient() { return { addColorStop() {} }; }
  stroke() { calls.push(['line']); }
  drawImage(img, x, y, w, h) { this.img = img; }
  getImageData(x, y, w, h) { const d = new Uint8ClampedArray(w * h * 4); for (let r = 0; r < h; r++) for (let q = 0; q < w; q++) d.fill(this.img.at((q + 0.5) / w, (r + 0.5) / h), (r * w + q) * 4, (r * w + q) * 4 + 3); return { data: d }; }
  beginPath() {} moveTo() {} lineTo() {} closePath() {} fill() {} arc() {} rect() {} clip() {} roundRect() {} setLineDash() {} createPattern() { return null; }
}
globalThis.document = { createElement: () => ({ getContext: () => new Ctx() }) };
globalThis.Path2D ??= class { moveTo() {} lineTo() {} closePath() {} rect() {} };
const warns = [];
console.warn = (m) => warns.push(String(m));
const c = new Ctx(), out = {};
const take = () => { const k = calls; calls = []; return k; };
const r2 = (v) => Math.round(v * 100) / 100;
let w0 = 0;

out.roll = [rollValue(0.5, 1, 98), rollValue(1, 1, 98), rollValue(1.3, 1, 98), rollValue(2, 1, 98), rollValue(0.99, 1, 98, { dur: 0 }), rollValue(1, 1, 98, { dur: 0 }), rollValue(0, undefined, 98)].map((v) => (Number.isNaN(v) ? 'NaN' : r2(v)));

const ly = new Lyrics({ lines: [{ text: 'Your phone hears every word, word by word.', start: 0.1, end: 2.7, words: [
  { w: 'Your', start: 0.1, end: 0.3 }, { w: 'phone', start: 0.3, end: 0.7 }, { w: 'hears', start: 0.7, end: 1.0 }, { w: 'every', start: 1.0, end: 1.3 },
  { w: 'word,', start: 1.3, end: 1.6 }, { w: 'word', start: 1.8, end: 2.1 }, { w: 'by', start: 2.1, end: 2.3 }, { w: 'word.', start: 2.3, end: 2.7 }] }] });
const starts = (p) => p.words.map((w) => r2(w.start));
out.said = {
  all: starts(keyWordsSaid('Your phone hears', ly, 0, 3)),
  gap: starts(keyWordsSaid('Your phone always hears', ly, 0, 3)),
  lead: starts(keyWordsSaid('Yes, your phone', ly, 0, 3)),
  twice: starts(keyWordsSaid('word by word', ly, 1.5, 3)),
  none: JSON.stringify(keyWordsSaid('Nothing here', ly, 0, 3)) === JSON.stringify(keyWords('Nothing here', 0.1)),
  silent: starts(keyWordsSaid('Nothing', ly, 2.8, 3.5)),
  outside: starts(keyWordsSaid('phone', ly, 0.5, 3)),
  ends: keyWordsSaid('Your phone', ly, 0, 3).words.map((w) => r2(w.end)),
};
// Scene.said: a word's first saying in the entry's window, from 0.2 s before its start, to its end (not included)
class Probe extends Scene { render() {} }
const entry = (start, end) => new Probe({ lyrics: ly, start, end, params: {} });
out.sceneSaid = [entry(1.6, 3).said('word'), entry(1.45, 3).said('word'), entry(0, 1).said('every'), entry(0, 3).said('phone hears'), entry(0, 3).said(''), entry(0, 3).said(undefined), entry(0, 3).said('never')];

// the hook: it builds word by word as the voice says it, nothing of it on frame 0 (unsaid 'hidden')
const hook = keyWordsSaid('Your phone hears', ly, 0, 3);
const built = { size: 100, x: 90, y: 300, maxWidth: 900, unsaid: 'hidden', emphasis: ['phone'] };
const fills = (t) => { take(); drawStatement(c, hook, t, built); return take().filter((k) => k[0] === 'fill').map((k) => k[1]).join(' '); };
out.hookBuilds = [fills(0), fills(0.2), fills(0.5), fills(1.2)];

L.setMarkScene('');
L.clearMarks();
L.markType({ text: 'Big', box: [90, 300, 600, 390], color: [1, 1, 1] });
out.ownsOneWord = L.typeOwns();
L.markType({ text: 'line', box: [640, 300, 980, 390], color: [1, 1, 1] });
out.ownsLine = L.typeOwns();
out.ownsElsewhere = L.typeOwns((s) => s === 'elsewhere');
L.clearMarks();
L.markType({ text: 'Two', box: [90, 300, 400, 390], color: [1, 1, 1] });
L.markType({ text: 'lines', box: [90, 400, 420, 490], color: [1, 1, 1] });
out.ownsTwoLines = L.typeOwns();
L.clearMarks();
L.markType({ text: 'small', box: [90, 300, 600, 340], color: [1, 1, 1] });
out.ownsSmall = L.typeOwns();
L.setMarkScene('fig'); take();
const box0 = drawFigure(c, rollValue(0, 1, 98), { x: 90, y: 600, size: 200, unit: '%', target: 98 });
out.figHidden = take().filter((k) => k[0] === 'fill' || k[0] === 'stroke').length;
drawFigure(c, NaN, { x: 90, y: 600, size: 200, unit: '%', target: 98, ghost: true });
const ghost = take();
out.figGhost = { stroked: ghost.filter((k) => k[0] === 'stroke').map((k) => k[1]).join(''), filled: ghost.filter((k) => k[0] === 'fill').length };
const box1 = drawFigure(c, 98, { x: 90, y: 600, size: 200, unit: '%', target: 98 });
out.figUp = take().filter((k) => k[0] === 'fill').map((k) => k[1]).join('');
out.figBoxSame = JSON.stringify(box0) === JSON.stringify(box1);
L.setMarkScene('');

const chart = new Chart({ rect: [200, 500, 600, 1100], y: { domain: [0, 100] }, wordsAbove: 1168 });
take();
chart.axes(c, 10, 0);
out.ticks = take().filter((k) => k[0] === 'fill').map((k) => k[1]);
chart.bars(c, 10, [{ label: 'A', value: 90, t0: 0 }, { label: 'B', value: 20, t0: 0 }]);
// (a figure is set a glyph a column, tabular: its glyphs drawn one after another on one baseline spell it)
const spelt = (list, s) => { const f = list.filter((k) => k[0] === 'fill'); for (let i = 0; i < f.length; i++) { let acc = '', j = i; while (j < f.length && acc.length < s.length && f[j][3] === f[i][3]) acc += f[j++][1]; if (acc === s) return f[i]; } };
const bars = take(), at = (s) => r2(spelt(bars, s)[3]);
out.bars = { aFig: at('90'), aLab: at('A'), bFig: at('20'), bLab: at('B'), leaders: bars.filter((k) => k[0] === 'line').length };
// a low reference line's label stands above the band on a leader
chart.ref(c, 10, 20, 'old estimate', 0);
const rf = take();
out.refLabel = { y: r2(rf.find((k) => k[0] === 'fill' && k[1] === 'old estimate 20')[3]), strokes: rf.filter((k) => k[0] === 'line').length };
new Chart({ rect: [200, 500, 600, 500], y: { domain: [0, 100] } }).ref(c, 10, 20, 'held', 0);
out.refFree = { y: take().find((k) => k[0] === 'fill' && k[1] === 'held 20')[3] };
L.setMarkScene('');

// the shade behind key words on footage: the least from 0.5 that holds them at 3:1 (with headroom), at most 0.85
out.scrim = { night: L.shadeFor(0.02, [0.8]), sky: r2(L.shadeFor(0.6, [0.8])), accentOnSnow: L.shadeFor(0.9, [0.8, 0.2]) };
out.scrimHolds = L.contrast(0.8, 0.6 * (1 - L.shadeFor(0.6, [0.8])));
// a picture's light under a screen box, from its bitmap (decoded flipped: its first rows are the picture's foot)
const pic = { tex: { flipY: false, image: { width: 100, height: 200, at: (u, v) => (v < 0.5 ? 0 : 255) } }, w: 100, h: 200, name: 'pic' };
out.luma = {
  top: r2(lumaUnder(pic, {}, [0, 0, 1080, 960])),
  foot: r2(lumaUnder(pic, {}, [0, 960, 1080, 1920])),
  graded: r2(lumaUnder(pic, { grade: { exposure: 0.5 } }, [0, 0, 1080, 960])),
  layered: r2(lumaUnder(pic, [{ grade: { exposure: 0.32 } }, { rect: [0, 0, 1080, 960], fit: 'cover' }], [0, 0, 1080, 1920])),
  upright: r2(lumaUnder({ ...pic, tex: { flipY: true, image: pic.tex.image } }, {}, [0, 0, 1080, 960])),
  gone: lumaUnder({ ...pic, tex: { image: null } }, {}, [0, 0, 1080, 960]),
};

take();
drawUnits(c, [90, 700, 840, 900], 10, { count: 10, key: 'one = 10%', keyAbove: true });
const u1 = take();
out.unitsAbove = { keyY: u1.find((k) => k[0] === 'fill')[3], cellTop: Math.min(...u1.filter((k) => k[0] === 'rect').map((k) => k[2])) };
drawUnits(c, [90, 700, 840, 900], 10, { count: 10, key: 'one = 10%' });
const u2 = take();
out.unitsBelow = { keyY: u2.find((k) => k[0] === 'fill')[3], cellTop: Math.min(...u2.filter((k) => k[0] === 'rect').map((k) => k[2])) };

take();
captionShade(c, 40, 1040);
out.shade = take().filter((k) => k[0] === 'rect');

const clip = Object.create(Footage.prototype);
Object.assign(clip, { dir: 'media/clip', fps: 30, files: Array.from({ length: 10 }, (_, i) => i + '.jpg'), cache: new Map(Array.from({ length: 10 }, (_, i) => [i, { id: i }])), pending: new Map(), warned: false, frozen: false, generation: 0, w: 1, h: 1 });
w0 = warns.length;
clip.at(0.3); clip.at(0.36); clip.at(2, true);
out.frozenBefore = warns.length - w0;
clip.at(0.4); clip.at(0.5);
out.frozen = warns.slice(w0).filter((w) => w.includes('past the clip')).length;
// one Media a frame: a cache kept per Media (a print, parts) holds per frame
out.perFrame = [clip.at(0.1) === clip.at(0.11), clip.at(0.1) === clip.at(0.2)];
// GL's read-back (rows bottom-up, premultiplied) as a canvas's (top-down, straight)
out.upright = Array.from(uprightStraight(new Uint8Array([100, 50, 0, 128, 10, 20, 30, 255]), 1, 2));

// a HyperFrames beat's frames at 120 fps: load reads the rate from the fps.txt beside them (a clip without one is
// the film's 30); prepare loads a film frame either side; the sub-frames of one frame show three frames of it
const realFetch = globalThis.fetch, realEnsure = Footage.prototype.ensure;
globalThis.fetch = async (u) => ({ json: async () => (String(u).includes('hf-beat') ? ['frame_000001.png', 'fps.txt'] : ['0001.jpg']), text: async () => '120' });
Footage.prototype.ensure = function (i) { (this.asked ??= []).push(i); return Promise.resolve(); };
const beat = await Footage.load('media/hf-beat'), found = await Footage.load('media/scout-1a');
beat.files = Array.from({ length: 240 }, (_, i) => i + '.png'); beat.asked = [];
await beat.prepare(1);
const set12 = Array.from({ length: 12 }, (_, k) => (k + 0.5) / 12 - 0.5);
out.hf = { fps: [beat.fps, found.fps, (await Footage.load('media/hf-beat', { fps: 60 })).fps], prepared: [...new Set(beat.asked)].sort((a, b) => a - b), shown: [...new Set(set12.map((u) => beat.index(1 + u * (0.5 / 30))))].sort((a, b) => a - b) };
globalThis.fetch = realFetch; Footage.prototype.ensure = realEnsure;

// the annotate example's card is its crop, in full and nothing of the source around it
const annotate = Object.create(ExampleAnnotate.prototype), map = { tex: {}, w: 1828, h: 868, name: 'map' };
const card = (crop, focus, t = 0) => {
  Object.assign(annotate, { img: map, top: 380.08, ctx: { params: { crop, focus }, start: 0, end: 6, lyrics: { findWords: () => [] } } });
  const v = annotate.view(t), p = place(map, v);
  return { rect: v.rect.map(Math.round), span: p.span.map(Math.round), center: p.center.map(Math.round) };
};
out.card = { tall: card([1000, 100, 600, 868 - 100]), wide: card([600, 0, 1200, 500]), dived: card([1168, 0, 660, 868], [1250, 380, 400, 260], 5) };

// a label's knock plate: 0.82 on the film's own ground, as opaque as the picture drawn under it in this entry asks
const kc = new Ctx(), plates = [];
kc.fillRect = function () { plates.push(this.fillStyle); };
L.clearMarks(); L.setMarkScene('labels');
label(kc, 'flow paths', 100, 700, 5, 0);
L.notePicture((box) => (box[1] < 800 ? 0.9 : null));
label(kc, 'flow paths', 100, 700, 5, 0);
label(kc, 'flow paths', 100, 900, 5, 0);
L.setMarkScene('next');
label(kc, 'flow paths', 100, 700, 5, 0);
out.plates = plates.map((s) => r2(Number(/,\s*([\d.]+)\)$/.exec(s)[1])));
out.plateFor = [L.plateFor(null, 0.818, 0.003), L.plateFor(0.2, 0.818, 0.003), L.plateFor(0.9, 0.818, 0.003), L.plateFor(1.6, 0.818, 0.003), L.plateFor(0.02, 0.003, 0.818)].map(r2);
L.clearMarks();

// the highlighter's own layer over a picture: multiplied on a light page, screened on a dark one
out.marker = [markerBlend(true), markerBlend(false)];

// ink's shapes as data: a shape given as data drawn as its polyline, ruled hatching inside it; the burning title's wipe edge
const box = inkPrim({ rect: [10, 10, 40, 20] }, [0, 0, 100, 60], [0, 1]), ring = inkPrim({ circle: [50, 30, 10] }, [0, 0, 100, 60], [0, 1]);
const curve = inkPrim({ values: [0, 5, 10] }, [0, 50, 100, 20], [0, 10]), hs = sectionLines([box.pts], 4);
out.prims = { box: [box.closed, box.pts.length], ring: [ring.closed, ring.r], curve: curve.pts.map((p) => p.map(r2)), none: inkPrim({}, [0, 0, 1, 1], [0, 1]),
  hatch: [hs.length > 5, hs.every(([a, b]) => [a, b].every(([x, y]) => x >= 9.99 && x <= 50.01 && y >= 9.99 && y <= 30.01))], bbox: bbox(ring.pts).map(Math.round) };
const wp = keyWords('Sparks fly', 1), ws = { size: 100, x: 90, y: 300, maxWidth: 840 };
out.wipe = [wipeEdge(wp, ws, 0.5), !!wipeEdge(wp, ws, 1.1), wipeEdge(wp, ws, 3), wipeEdge(wp, { ...ws, mode: 'slam' }, 1.1)];

console.log(JSON.stringify(out));
`;

let probed = null;
/** The probe's results (run once; on Windows bun is often an npm .cmd shim: the bun.exe it launches, as the factory runs it). */
function probe() {
  if (probed) return probed;
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  probed = JSON.parse(String(r.stdout).trim().split("\n").pop());
  return probed;
}
const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 150000 };

test("figures: rollValue is nothing before its word (never a held false number), starts from a whole figure on it, and lands on the value", needs, () => {
  const { roll } = probe();
  assert.equal(roll[0], "NaN", "before its word: not up (a 98% held at 86% is a number it is not)");
  assert.equal(roll[1], 86, "on its word: the drums start from 88% of it, on a whole figure");
  assert.ok(roll[2] > 86 && roll[2] < 98, "rolling");
  assert.equal(roll[3], 98);
  assert.deepEqual(roll.slice(4), ["NaN", 98, 98], "a jump (dur 0) is nothing, then the value; no t0 is the value");
});

test("figures: drawFigure draws nothing before its word, or its true target as a faint outline", needs, () => {
  const { figHidden, figGhost, figUp, figBoxSame } = probe();
  assert.equal(figHidden, 0, "nothing drawn before its word");
  assert.deepEqual(figGhost, { stroked: "98%", filled: 0 }, "a ghost is the true target, outlined, never filled");
  assert.equal(figUp, "98%");
  assert.ok(figBoxSame, "the box it returns before its word is the one it will stand in");
});

test("key words said: each word takes its spoken time in the window, in order; a word not said follows its neighbour; none said land on the voice's first word", needs, () => {
  const { said } = probe();
  assert.deepEqual(said.all, [0.1, 0.3, 0.7]);
  assert.deepEqual(said.gap, [0.1, 0.3, 0.38, 0.7], "'always' is not said: it runs hot one stagger after 'phone'");
  assert.deepEqual(said.lead, [0.1, 0.1, 0.3], "a word before the first said one takes its time");
  assert.deepEqual(said.twice, [1.8, 2.1, 2.3], "a repeated word is found at its next saying, inside the window only");
  assert.ok(said.none, "with no word said in the window it is keyWords on the first word the voice says there (0.1)");
  assert.deepEqual(said.silent, [2.9], "in a window the voice is silent in, from + 0.1");
  assert.deepEqual(said.outside, [0.7], "a word said before the window does not count: it lands as the voice goes on there");
  assert.deepEqual(said.ends, [0.3, 0.7], "a said word ends when the voice ends it");
});

test("Scene.said: the time a word or phrase is said in the entry's window, from 0.2 s before it starts; undefined when it is not", needs, () => {
  const { sceneSaid } = probe();
  // (JSON carries undefined in a list as null)
  assert.deepEqual(sceneSaid, [1.8, 1.3, null, 0.3, null, null, null], "its next saying in the window; a cut's 0.2 s lead; the window's end is not in it; a phrase said in a row; empty, missing or unsaid");
});

test("the hook: nothing of it on frame 0; each word lands as the voice says it, the whole line up once the last is said", needs, () => {
  const { hookBuilds } = probe();
  assert.deepEqual(hookBuilds, ["", "Your", "Your phone", "Your phone hears"]);
});

test("big type (86 px tall and up) owns a frame across most of its width or on two lines", needs, () => {
  const o = probe();
  assert.equal(o.ownsOneWord, false, "one big word on an empty field does not own the frame");
  assert.equal(o.ownsLine, true, "big type across most of the width owns it");
  assert.equal(o.ownsTwoLines, true, "two lines of big type own it");
  assert.equal(o.ownsSmall, false, "a 40 px label does not own the frame");
  assert.equal(o.ownsElsewhere, false, "only the entries on screen count");
});

test("charts keep their words above the caption band: no tick words; a low block's figure and label stand above it on a leader", needs, () => {
  const { ticks, bars, refLabel, refFree } = probe();
  assert.deepEqual(ticks, [], "the floor draws no tick words");
  assert.ok(bars.aFig < 610, `a tall block: its figure over its top (${bars.aFig})`);
  assert.ok(bars.aLab > 610 && bars.aLab <= 1168, `its label in its foot, kept above the band (${bars.aLab})`);
  assert.ok(bars.bFig <= 1168 && bars.bFig > 1100, `the low block's figure stands just above the band (${bars.bFig})`);
  assert.ok(bars.bLab < bars.bFig - 40, "its label over it");
  assert.equal(bars.leaders, 1, "one leader, down to the low block");
  assert.deepEqual(refLabel, { y: 1168, strokes: 2 }, "a reference line at y 1380: its label at 1168, on a leader");
  assert.deepEqual(refFree, { y: 888 }, "without wordsAbove the label sits over its line");
});

test("footage: the shade behind key words is the least from 0.5 that holds them at 3:1 over the picture's light there, at most 0.85", needs, () => {
  const { scrim, scrimHolds, luma } = probe();
  assert.equal(scrim.night, 0.5, "a dark picture keeps the floor");
  assert.equal(scrim.sky, 0.69, "a bright sky takes more");
  assert.ok(scrimHolds >= 3.5, `with headroom over 3:1 (${scrimHolds})`);
  assert.equal(scrim.accentOnSnow, 0.85, "never past 0.85: the picture would be gone");
  assert.deepEqual(luma, { top: 1, foot: 0, graded: 0.5, layered: 0.25, upright: 0, gone: null }, "read from the bitmap (flipped as texFrom decodes it), graded, the last view holding each point");
});

test("labels: the knock plate is 0.82 on the ground and, over a bright picture drawn in the same entry, as opaque as holds 3:1 on the finished frame (at most 0.96)", needs, () => {
  const { plates, plateFor } = probe();
  // (on its ground; over a white page (mean 0.9); beside that page; in the next entry, which drew no picture)
  assert.deepEqual(plates, [0.82, 0.95, 0.82, 0.82]);
  // (no picture; a dim one; a white page; past white; dark type on a light plate over a dark picture)
  assert.deepEqual(plateFor, [0.82, 0.82, 0.92, 0.96, 0.82]);
});

test("highlighter over a picture: its layer multiplied on a light page (dark words stay dark) and screened at 0.8 on a dark one (light words stay light)", needs, () => {
  const { marker } = probe();
  assert.deepEqual(marker, [{ mode: "multiply", opacity: 1 }, { mode: "screen", opacity: 0.8 }]);
  // the example that marks a picture's own words picks it from the page's light
  assert.match(fs.readFileSync(path.join(ENGINE, "src/scenes", "example-annotate.ts"), "utf8"), /comp\.draw\(r, this\.marker\.texture, out, markerBlend\(this\.light\)\)/);
});

test("annotate: the card is the crop, in full and nothing of the source around it", needs, () => {
  const { card } = probe();
  assert.deepEqual(card.tall, { rect: [174, 380, 731, 936], span: [600, 768], center: [1300, 484] }, "a portrait crop runs down to the safe area's foot, showing exactly the crop");
  assert.deepEqual(card.wide, { rect: [40, 380, 1000, 417], span: [1200, 500], center: [1200, 250] }, "a wide crop sits under the label, showing exactly the crop");
  // (the source's full height, shown smaller than its pixels: the dive pushes in on the focus, its window inside the crop)
  assert.deepEqual(card.dived, { rect: [184, 380, 712, 936], span: [500, 658], center: [1450, 510] }, "the dive's window stays inside the crop");
});

test("units: the key can sit over the grid; the caption shade covers the band behind the captions", needs, () => {
  const { unitsAbove, unitsBelow, shade } = probe();
  assert.equal(unitsAbove.keyY, 700, "the key in the rect's top row");
  assert.ok(unitsAbove.cellTop >= 758, "the grid under it");
  assert.ok(unitsBelow.keyY > 758 && unitsBelow.cellTop < 758, "by default the key is under the grid");
  assert.deepEqual(shade, [["rect", 40, 1336, 1000, 200]], "y 1336..1536 on the band (1366..1496), the picture's own width");
});

test("footage: a HyperFrames beat plays at the rate beside its frames (120 fps), each motion-blur sub-frame its own frame", needs, () => {
  const { hf } = probe();
  assert.deepEqual(hf.fps, [120, 30, 60], "fps.txt's rate; the film's own without one; a rate given wins");
  assert.deepEqual(hf.prepared, [116, 117, 118, 119, 120, 121, 122, 123, 124], "one film frame either side of clip time 1 s");
  assert.deepEqual(hf.shown, [119, 120, 121], "a frame's 12 sub-frames show three moments of the beat: its moves blur");
});

test("footage: one Media a frame (the same object for the same frame); GL's read-back pixels come out upright with straight alpha", needs, () => {
  const { perFrame, upright } = probe();
  assert.deepEqual(perFrame, [true, false]);
  assert.deepEqual(upright, [10, 20, 30, 255, 199, 100, 0, 128]);
});

test("footage: a shot running past its clip's last frame is reported once (a loop never)", needs, () => {
  const { frozenBefore, frozen } = probe();
  assert.equal(frozenBefore, 0, "within two frames of the end, or looping: no report");
  assert.equal(frozen, 1);
});

// a beat's moves and CUES logged on the film's clock: the entry's start and scene are taken before load awaits its files
const HF_LOG_PROBE = String.raw`
import { setMotionScene } from './src/engine/motionlog.ts';
import { Footage } from './src/engine/media.ts';
const lines = [];
console.warn = (s) => lines.push(String(s));
const files = { 'media/hf-b2': ['frame_000001.png', 'fps.txt', 'tweens.json', 'cues.json'], 'media/hf-b2/tweens.json': [{ start: 0.5, end: 0.8, what: '#card', how: 'move' }], 'media/hf-b2/cues.json': { land: 0.8, late: 9 } };
globalThis.fetch = async (u) => { const k = decodeURIComponent(String(u)).replace(/^\/__list\?dir=/, ''); return { json: async () => files[k], text: async () => '120' }; };
Footage.prototype.ensure = () => Promise.resolve();
setMotionScene('b2', 6, 10);
const loading = Footage.load('media/hf-b2');
setMotionScene('');
await loading;
console.log(JSON.stringify(lines.filter((l) => l.startsWith('motion: ')).map((l) => JSON.parse(l.slice(8)))));
`;

test("footage: a HyperFrames beat's tweens and CUES are logged at its entry's start under its scene, though load awaits its files", needs, () => {
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", HF_LOG_PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  const got = JSON.parse(String(r.stdout).trim().split("\n").pop());
  assert.deepEqual(got.filter((e) => e.k === "enter").map((e) => [e.t0, e.t, e.scene]), [[6.5, 6.8, "b2"]], "the tween at its film second, never film 0 with no scene");
  assert.deepEqual(got.filter((e) => e.k === "cue").map((e) => [e.name, e.t, e.scene]), [["land", 6.8, "b2"]], "a cue past its entry's end is never on screen");
});

// (the render gathers these into its sidecar: tests/render.test.js renders it)
test("engine sources: the export reports type-owned seconds on the frame of each second the factory audits", () => {
  const read = (f) => fs.readFileSync(path.join(ENGINE, f), "utf8");
  const engine = read("src/engine/engine.ts");
  assert.doesNotMatch(engine, /checkFirstFrame/, "the hook builds as it is said: frame 0 carries no key words to check");
  assert.match(engine, /const AUDITED = Math\.ceil\(FPS \/ 2\) - 1;/, "the frame of each second the factory's audit measures");
  assert.match(engine, /frame % FPS === AUDITED && typeOwns\(shown\)\) console\.warn\(`type-owned: \$\{Math\.floor\(frame \/ FPS\)\}`\)/);
});

const MOTION_PROBE = String.raw`
import { logEnter, setMotionScene } from './src/engine/motionlog.ts';
import { Cam2D, matchKey } from './src/engine/graphics/cam2d.ts';
import { Board } from './src/engine/graphics/board.ts';
const lines = [];
console.warn = (s) => lines.push(String(s));
setMotionScene('a', 10, 20);
const cam = new Cam2D([{ t: 10, x: 540, y: 960, z: 1 }, { t: 12, x: 900, y: 960, z: 1, move: 1, ease: 'push' }, { t: 25, x: 0, y: 0, z: 1, move: 1 }]);
logEnter('word', 'type', 3, 4);
logEnter('word', 'type', 11, 11.5);
matchKey(15, [0, 0], [540, 960]);
const board = new Board([{ id: 'a', x: 0, y: 0, at: 10 }, { id: 'b', x: 500, y: 0, at: 11 }, { id: 'c', x: 900, y: 0, at: 30 }]);
setMotionScene('');
const err = (d) => { try { cam.view(11, d); return ''; } catch (e) { return e.message; } };
console.log(JSON.stringify({
  lines, depth: [err(NaN), err(-1), err(0.6)], same: JSON.stringify(cam.view(11.3, 1)) === JSON.stringify(cam.at(11.3)),
  stations: board.stations.map((s) => ({ id: s.id, move: s.move, ease: s.ease, from: s.from, leave: s.leave })),
}));
`;

test("motion log: an entry's events outside its span are never logged; a camera move says when it peaks; a key no camera uses is no match", needs, () => {
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", MOTION_PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  const got = JSON.parse(String(r.stdout).trim().split("\n").pop());
  const events = got.lines.filter((l) => l.startsWith("motion: ")).map((l) => JSON.parse(l.slice(8)));
  const cams = events.filter((e) => e.k === "cam");
  assert.deepEqual(cams.map((e) => e.t).sort((x, y) => x - y), [11, 12], "the board's move and the camera's in-span key; the key at 25 and the station at 30 are past the entry");
  const push = cams.find((e) => e.t === 12);
  assert.equal(push.peak, 11, "an out-quint push is fastest as it leaves");
  assert.ok(push.vmax > 1500 && push.vmax < 2000, `its peak speed, about 5x its average 360 px/s: ${push.vmax}`);
  assert.deepEqual(events.filter((e) => e.k === "enter").map((e) => e.t), [11.5], "a word found elsewhere in the film is not this entry's");
  assert.equal(events.filter((e) => e.k === "match").length, 0);
  assert.ok(got.lines.some((l) => /^Board: station 'c' at 30\.00 s is outside its entry \(10\.00-20\.00 s\)/.test(l)));
  // a station 1 s after the one before: the camera holds 0.35 s, then dives over the rest
  const r3 = (x) => Math.round(x * 1000) / 1000;
  const [a, b, c] = got.stations.map((s) => ({ ...s, move: r3(s.move), from: r3(s.from), leave: s.leave === null ? null : r3(s.leave) }));
  assert.deepEqual(b, { id: "b", move: 0.65, ease: "push", from: 10.35, leave: 28.6 });
  assert.equal(a.leave, 10.35);
  assert.deepEqual([c.move, c.ease], [1.4, "smooth"]);
  assert.match(got.depth[0], /depth NaN/);
  assert.match(got.depth[1], /depth -1/);
  assert.equal(got.depth[2], "");
  assert.ok(got.same, "depth 1 is the camera itself");
});

test("type-owned seconds describe the frame the factory's audit measures: ffmpeg's fps=1 keeps frame 30·s + 14 of each second", { skip: !hasFfmpeg && "needs ffmpeg", timeout: 60000 }, () => {
  // a 30 fps clip whose frame n has luma 2n, sampled as lib/filmCheck.js auditFilm samples a film
  const clip = path.join(tmp("fps1"), "n.mp4");
  const ff = (args) => spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", ...args], { windowsHide: true, timeout: 30000, maxBuffer: 1 << 20 });
  const made = ff(["-y", "-f", "lavfi", "-i", "nullsrc=s=16x16:r=30:d=3,format=gray,geq=lum='2*N'", "-c:v", "libx264", "-qp", "0", "-pix_fmt", "yuv420p", clip]);
  assert.equal(made.status, 0, String(made.stderr));
  const got = ff(["-i", clip, "-vf", "fps=1,format=gray", "-f", "rawvideo", "-"]);
  assert.equal(got.status, 0, String(got.stderr));
  assert.deepEqual(Array.from({ length: got.stdout.length / 256 }, (_, i) => got.stdout[i * 256] / 2), [14, 44, 74], "engine.ts AUDITED (14 at 30 fps)");
  assert.match(fs.readFileSync(path.join(__dirname, "..", "lib", "filmCheck.js"), "utf8"), /function auditFilm[\s\S]*?`fps=1,/, "the audit still samples a second with fps=1");
});

// reading time (readCheck.ts readNotes, on runs as legible.ts recordShown notes them), and the every-string trace
// (legible.ts traceText): a scene module under a temporary src/scenes/ draws through a 2D context stand-in, its
// call not in tail position (bun's engine drops a tail call's frame, Chrome's does not)
const READ_PROBE = (scene) => String.raw`
import { readNotes, READ_TIME, typeRows, TYPE_ROWS } from './src/engine/readCheck.ts';
import * as L from './src/engine/legible.ts';
import { SHOWN } from './src/engine/gl.ts';
const B = [100, 500, 300, 560], FAR = [600, 900, 800, 960];
const run = (key, from, to, box = B) => { const [scene, , text] = key.split('|'); return { key, text, scene, words: text.split(/\s+/).length, from, to, box0: box, box1: box }; };
const notes = (runs, o = {}) => readNotes(runs, { fps: 30, first: 0, last: 899, ...o });
const out = { time: READ_TIME };
out.pages = notes([run('a|w|hold', 10, 20), run('a|w|hold', 21, 40)]);
out.flash = notes([run('a|w|flash', 50, 60)]);
out.rolling = notes([run('n|w|0.0ms', 100, 115), run('n|w|6.0ms', 116, 131), run('n|w|9.7ms', 132, 160)]);
out.typed = notes([run('n|w|1 byte', 80, 160, [100, 500, 300, 700]), run('n|w|1', 120, 121, [100, 640, 120, 700])]);
out.elsewhere = notes([run('n|w|0.0ms', 100, 115), run('n|w|6.0ms', 116, 180, FAR)]);
out.joined = notes([run('n|w|1,000', 0, 30), run('n|w|+1', 25, 28, [150, 510, 200, 550])]);
out.again = notes([run('c|w|struct', 200, 260), run('c|w|struct', 300, 305)]);
out.open = [notes([run('a|w|flash', 0, 10)], { open: { start: true, end: false } }), notes([run('a|w|flash', 889, 899)], { open: { start: false, end: true } }), notes([run('a|w|flash', 0, 10)])];
out.line = notes([run('a|w|one', 0, 300), run('a|l|one two three four', 0, 30)]);
out.many = notes(['p', 'q', 'r', 's'].map((w, i) => run('b|w|' + w, i * 100, i * 100 + 5)));
// the type table: a line's own words are its row, a run across two pages one row, a flash none; capped, earliest first
out.rows = typeRows([run('a|l|one two', 0, 30), run('a|w|one', 0, 30), run('a|w|two', 0, 30), run('a|w|46%', 40, 60), run('a|w|46%', 61, 80, FAR), run('a|w|blip', 90, 95), run('b|w|one', 0, 30)], { fps: 30, first: 0, last: 899 });
out.capped = typeRows(Array.from({ length: 250 }, (_, i) => run('c|w|w' + i, i * 10, i * 10 + 9)), { fps: 30, first: 0, last: 2999 }).map((r) => r.text);
out.typeRows = TYPE_ROWS;

// recordShown: label marks inside the frame, by word and by line, a run each unbroken showing
const mark = (text, box, o = {}) => L.markType({ text, box, color: [1, 1, 1], kind: 'label', scene: 'a', line: 'Hello world', ...o });
for (const f of [10, 11, 12, 20]) {
  L.clearMarks();
  mark('Hello', [100, 500, 300, 560]);
  if (f !== 12) mark('world', [320, 500, 500, 560]);
  mark('said', [100, 600, 300, 660], { kind: 'narration', line: undefined });
  mark('off', [1200, 500, 1300, 560], { line: undefined });
  L.recordShown(f, () => true);
}
out.runs = L.readRuns().map((r) => [r.key, r.from, r.to, r.words]).sort();

// every string a scene draws itself, on a canvas the frame shows
let drawn = 0;
class Ctx2D {
  constructor(w = 1080, h = 1920) { this.canvas = { width: w, height: h }; this.font = '24px "Inter"'; this.fillStyle = '#ffffff'; this.strokeStyle = '#ffffff'; this.globalAlpha = 1; }
  measureText(s) { const px = parseFloat(/([\d.]+)px/.exec(this.font)[1]); return { width: s.length * px * 0.5, actualBoundingBoxLeft: 0, actualBoundingBoxRight: s.length * px * 0.5, actualBoundingBoxAscent: px * 0.7, actualBoundingBoxDescent: px * 0.2 }; }
  getTransform() { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; }
  fillText() { drawn++; }
  strokeText() { drawn++; }
}
globalThis.CanvasRenderingContext2D = Ctx2D;
const warns = [];
console.warn = (m) => warns.push(String(m));
L.traceText();
const { draw } = await import(${JSON.stringify(scene)});
const on = new Ctx2D(), work = new Ctx2D(), faint = new Ctx2D(), small = new Ctx2D(200, 100);
for (const c of [on, faint, small]) SHOWN.add(c.canvas);
faint.globalAlpha = 0.5;
L.clearMarks();
L.setTracing(true);
draw(on, 'Scene words'); draw(work, 'Work canvas'); draw(faint, 'Faint words'); draw(small, 'Small canvas'); draw(on, 'x');
on.fillText('Probe words', 200, 800);
L.setTracing(false);
draw(on, 'Untraced words');
L.checkLegibility({ readRenderTargetPixels: (rt, x, y, w, h, buf) => buf.fill(0) }, {}, 1, 0, () => true);
out.traced = warns.filter((w) => w.includes('legibility'));
out.drawn = drawn;
// the strings a scene drew are lines of the type table: up on frame 40, with their face and size
L.recordShown(40, () => true);
out.tracedRuns = L.readRuns().filter((r) => r.key.startsWith('|l|')).map((r) => [r.key, r.family, r.size]).sort();
out.owns = L.typeOwns();
// kinds: texture is decoration (no size, edge or reading time), a monument is cropped past the edge on purpose, a label is neither
L.clearMarks();
const kit = (text, box, kind, o = {}) => L.markType({ text, box, color: [1, 1, 1], kind, size: 12, scene: 'k', ...o });
kit('1.5355230321', [100, 300, 500, 330], 'texture');
kit('MONUMENT', [-60, 400, 1200, 700], 'monument', { size: 300 });
kit('CROPPED', [-60, 800, 700, 860], 'label', { size: 60 });
kit('tiny', [100, 900, 300, 930], 'label');
L.recordShown(50, () => true);
out.kinds = { runs: L.readRuns().filter((r) => r.scene === 'k').map((r) => [r.key, r.kind]).sort() };
L.checkLegibility({ readRenderTargetPixels: (rt, x, y, w, h, buf) => buf.fill(0) }, {}, 3, 0, () => true);
out.kinds.reports = L.reports().filter(([key]) => /^[ezs]\|k/.test(key) || key.includes('|k|')).map(([key]) => key).sort();
// two stacked lines whose upper one ends on a word that belongs to the next, and a possessive
L.clearMarks();
L.markType({ text: 'MADE BY A', box: [100, 1000, 700, 1100], color: [1, 1, 1], kind: 'label', scene: 'u', size: 110 });
L.markType({ text: 'GENERATOR', box: [100, 1110, 800, 1210], color: [1, 1, 1], kind: 'label', scene: 'u', size: 110 });
L.markType({ text: 'Content Factory’s', box: [100, 1400, 800, 1460], color: [1, 1, 1], kind: 'label', scene: 'v', size: 60 });
L.markType({ text: 'film', box: [100, 1470, 300, 1530], color: [1, 1, 1], kind: 'label', scene: 'v', size: 60 });
L.markType({ text: 'ONE LINE OF', box: [100, 1600, 900, 1700], color: [1, 1, 1], kind: 'label', scene: 'w', size: 100 });
L.checkLegibility({ readRenderTargetPixels: (rt, x, y, w, h, buf) => buf.fill(0) }, {}, 4, 0, () => true);
out.breaks = L.reports().filter(([key]) => key.startsWith('b|')).map(([, , line]) => line);
out.fn = ['A', 'a', 'Factory’s', "users'", 'film', 'the'].map((w) => [w, L.FUNCTION_WORD.test(w)]);
// one word under 3:1 at two places: a report a place, one problem
L.clearMarks();
for (const x of [100, 600]) L.markType({ text: 'Twice', box: [x, 300, x + 200, 360], color: [1, 1, 1], kind: 'label', scene: 'p' });
L.checkLegibility({ readRenderTargetPixels: (rt, x, y, w, h, buf) => buf.fill(0) }, {}, 2, 0, () => true);
const twice = L.reports().filter(([key]) => key.includes('Twice'));
out.twice = { keys: twice.length, problems: new Set(twice.map(([, problem]) => problem)).size, line: twice[0]?.[2] };
console.log(JSON.stringify(out));
`;

let readProbed = null;
function readProbe() {
  if (readProbed) return readProbed;
  const scene = path.join(tmp("scenes"), "src", "scenes", "probe.ts");
  fs.mkdirSync(path.dirname(scene), { recursive: true });
  fs.writeFileSync(scene, "export function draw(c, text) { c.fillText(text, 200, 600); }\n");
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", READ_PROBE(scene)], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  readProbed = JSON.parse(String(r.stdout).trim().split("\n").pop());
  return readProbed;
}

test("reading time: 0.3 s a word, never under 0.7 s; a run cut by a page's chunk is one showing; one under it is told with its time", needs, () => {
  const o = readProbe();
  assert.deepEqual(o.time, { min: 0.7, perWord: 0.3 });
  assert.deepEqual(o.pages, [], "frames 10-40 across two pages: 1.03 s");
  assert.deepEqual(o.flash, ['legibility: "flash" in [a] is up for 0.37 s, from t=1.67: a muted viewer reads a word in 0.7 s (0.3 s a word, never under 0.7 s): hold it longer, land it sooner, or cut it']);
  assert.equal(o.line.length, 1, "a line needs its words' time, its own words up the while");
  assert.match(o.line[0], /^legibility: "one two three four" in \[a\] is up for 1\.03 s, from t=0\.00: a muted viewer reads 4 words in 1\.2 s/);
});

test("reading time: a figure rolling or a word typed on in place is one showing, one replaced elsewhere is not; the longest showing counts; a showing the range cuts is not measured", needs, () => {
  const o = readProbe();
  assert.deepEqual(o.rolling, [], "0.0ms -> 6.0ms -> 9.7ms on one spot: 2 s");
  assert.deepEqual(o.typed, [], "a second '1 byte' typed on while the first stands goes on as it");
  assert.equal(o.elsewhere.length, 1);
  assert.match(o.elsewhere[0], /"0\.0ms" in \[n\] is up for 0\.53 s/);
  assert.deepEqual(o.joined, [], "a figure up 1 s that a chip joins on its spot late is still up 1 s, from its own start");
  assert.deepEqual(o.again, [], "read in its first 2 s showing: the 0.2 s one after does not count");
  assert.deepEqual(o.open.slice(0, 2), [[], []], "cut at the range's start or end: not measured");
  assert.equal(o.open[2].length, 1, "the film's own first frame is no cut");
  assert.deepEqual(o.many, ['legibility: "p" (0.20 s), "q" (0.20 s), "r" (0.20 s) and 1 more in [b] are up too briefly to read, from t=0.00: a muted viewer reads 0.3 s a word, never under 0.7 s: hold them longer, land them sooner, or cut them'], "one note a scene");
});

test("the type table (the sidecar's typeCells): each key word or line up 0.3 s or more, a line's words its row, runs across pages one row with the union of its boxes; earliest first, 240 at most", needs, () => {
  const o = readProbe();
  assert.deepEqual(o.typeRows, { max: 240, min: 0.3 });
  assert.deepEqual(o.rows, [
    { text: "one", scene: "b", from: 0, to: 1.03, box: [100, 500, 300, 560] },
    { text: "one two", scene: "a", from: 0, to: 1.03, box: [100, 500, 300, 560] },
    { text: "46%", scene: "a", from: 1.33, to: 2.7, box: [100, 500, 800, 960] },
  ], "the words of [a]'s line are its row; [b]'s word has no line; a 0.2 s blip is no row");
  assert.equal(o.capped.length, 240);
  assert.deepEqual([o.capped[0], o.capped[239]], ["w0", "w239"], "the earliest kept");
});

test("type the scenes draw themselves: a string a scene traced is a line of the type table and counts to what owns the frame; texture and monument kinds, and a break on a function word", needs, () => {
  const o = readProbe();
  assert.deepEqual(o.tracedRuns, [["|l|Scene words", "Inter", 24]], "a hand-written scene's string is a type row with its face and size; a work canvas, a faint string and a one-letter one are not");
  assert.equal(o.owns, false, "two 24 px strings own nothing");
  assert.deepEqual(o.kinds.runs, [["k|w|MONUMENT", "monument"], ["k|w|CROPPED", "label"], ["k|w|tiny", "label"]].sort(), "a texture mark is no reading-time row");
  assert.deepEqual(o.kinds.reports.filter((k) => k.startsWith("e|")), ["e|k|CROPPED"], "the edge cuts a label, never a monument or texture");
  assert.deepEqual(o.kinds.reports.filter((k) => k.startsWith("z|")), ["z|k"], "a 12 px label is small, a 12 px texture string is not");
  assert.equal(o.breaks.length, 2, o.breaks.join(" | "));
  assert.match(o.breaks[0], /"MADE BY A" in \[u\] .*ends on "A": break before it/);
  assert.match(o.breaks[1], /"Content Factory’s" in \[v\] .*ends on "Factory’s"/);
  assert.deepEqual(o.fn, [["A", true], ["a", true], ["Factory’s", false], ["users'", false], ["film", false], ["the", true]], "FUNCTION_WORD is the pager's words; possessives are tested apart");
});

test("reading time: each exported frame notes its key words (labels inside the frame) and their lines, a run each unbroken showing", needs, () => {
  assert.deepEqual(readProbe().runs, [
    ["a|l|Hello world", 10, 12, 2], ["a|l|Hello world", 20, 20, 2], ["a|w|Hello", 10, 12, 1], ["a|w|Hello", 20, 20, 1], ["a|w|world", 10, 11, 1], ["a|w|world", 20, 20, 1],
  ].sort(), "narration and type off the frame are not key words; the line stands while any of its words does");
  const engine = fs.readFileSync(path.join(ENGINE, "src/engine/engine.ts"), "utf8");
  assert.match(engine, /if \(CHECK_TYPE\) traceText\(\);/);
  assert.match(engine, /setTracing\(CHECK_TYPE\);[\s\S]*setTracing\(false\);[\s\S]*if \(!toScreen\) recordShown\(frame, shown\);/, "strings traced on every exported frame, every exported frame's key words and strings noted");
});

test("every string: the type a scene draws itself on a canvas the frame shows is checked like the kit's; a work canvas, a faint or one-letter string, the probe's own call and an untraced frame are not", needs, () => {
  const { traced, drawn } = readProbe();
  assert.equal(drawn, 7, "every call still draws");
  assert.ok(traced.some((w) => /"Scene words" \(24 px\).*type under 39 px/.test(w)), traced.join("\n"));
  assert.ok(traced.some((w) => /"Scene words" at t=1\.00 \(box 200,583,332,605\) has 1\.0:1 contrast/.test(w)), "its own colour against what is behind it");
  assert.ok(!traced.some((w) => /Work canvas|Faint words|Small canvas|Probe words|Untraced words|"x"/.test(w)), traced.join("\n"));
});

test("ink shapes as data: a circle, a rectangle or a curve given as data is the polyline its pen draws; 45° hatching stays inside it; the wipe's edge only while a word is being lit", needs, () => {
  const { prims, wipe } = probe();
  assert.deepEqual(prims.box, [true, 5]);
  assert.deepEqual(prims.ring, [true, 10]);
  assert.deepEqual(prims.curve, [[0, 50], [50, 60], [100, 70]], "values run across the plot, the range up its height");
  assert.equal(prims.none, null);
  assert.deepEqual(prims.hatch, [true, true]);
  assert.deepEqual(prims.bbox, [40, 20, 60, 40]);
  assert.deepEqual([wipe[0], wipe[1], wipe[2], wipe[3]], [null, true, null, null]);
});

test("legibility reports: a page's reports by key, a word's contrast at each place one problem; the render counts each problem once, whichever pages met it", needs, () => {
  const { twice } = readProbe();
  assert.deepEqual([twice.keys, twice.problems], [2, 1], "two places, one problem");
  assert.match(twice.line, /^legibility: "Twice" in \[p\] at t=2\.00 \(box 100,300,300,360\) has 1\.0:1 contrast/);
});

test("the sidecar's scene files: a module with no class for its default (a <piece>-kit.ts) names no scene, and an entry whose scene did not load has none", () => {
  const main = fs.readFileSync(path.join(ENGINE, "src/main.ts"), "utf8");
  assert.match(main, /if \(typeof cls === 'function'\) files\.set\(cls, key\.slice\('\.\/scenes\/'\.length\)\);/, "an undefined default would match every entry that did not load");
  assert.match(main, /if \(cls && files\.has\(cls\)\) out\[e\.id\] = files\.get\(cls\)!;/);
});
