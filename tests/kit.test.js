// The film engine's kit: seams on handlesTransition, a clip and a loupe for real media, marks that erase and
// travel, real captures used, and charts that rescale and re-sort. The pure paths run here under bun against a
// Canvas2D stand-in (GL passes are checked by their stills, not here).
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ROOT = path.join(__dirname, "..");
const ENGINE = path.join(ROOT, "engine");

test("kit: over an overlap the engine checks only the type of the entry the frame nearly all shows", () => {
  const engine = fs.readFileSync(path.join(ENGINE, "src/engine/engine.ts"), "utf8");
  // (the share itself is proven below on shownEntries; a layer is drawn whole, so it never takes part in it)
  assert.match(engine, /const live = shownEntries\(on\.filter\(\(e\) => !e\.layer\), t\);/);
  assert.match(engine, /for \(const e of on\) if \(e\.layer\) live\.add\(e\.id\);/);
  assert.match(engine, /checkLegibility\(r, this\.finalRT, t, post\.invert, shown\)/);
  assert.match(engine, /typeOwns\(shown\)/);
});

// ---------------------------------------------------------------- the pure paths, under bun

const PROBE = String.raw`
import { carry, leap, seamInto, seamLeftover, into as intoSeam } from './src/engine/seams.ts';
import { Cam2D, matchKey } from './src/engine/graphics/cam2d.ts';
import { insetGeom } from './src/engine/media.ts';
import { circle, highlight, travel, redact, scrim } from './src/engine/graphics/source.ts';
import { cursorAt, typeTimes, control } from './src/engine/graphics/source.ts';
import { Chart, reorder } from './src/engine/graphics/chart.ts';
import { label, labelWidth } from './src/engine/graphics/source.ts';
import { shownEntries, clearMarks, typeOwns } from './src/engine/legible.ts';
import ExampleLetters from './src/scenes/example-letters.ts';
import ExampleCompare from './src/scenes/example-compare.ts';
import { fitKeyWords, keyWords, statementBox } from './src/engine/graphics/statement.ts';
import { Layer2D, SUBFRAME } from './src/engine/gl.ts';

let calls = [], clips = [];
// (glyphs 0.5 em wide; Commit Mono's 0.6 em, as the film sets code and data, so their room is measured as there)
class Ctx {
  constructor() { this.font = '10px "x"'; this.T = [1, 0, 0, 1, 0, 0]; this.stack = []; this.canvas = { width: 1080, height: 1920 }; }
  measureText(s) { const px = parseFloat(/([\d.]+)px/.exec(this.font)[1]); return { width: Array.from(s).length * px * (/"CommitMono-/.test(this.font) ? 0.6 : 0.5), fontBoundingBoxAscent: px * 0.8, fontBoundingBoxDescent: px * 0.2 }; }
  save() { this.stack.push(this.T.slice()); } restore() { this.T = this.stack.pop() || [1, 0, 0, 1, 0, 0]; }
  translate(x, y) { const [a, b, c, d, e, f] = this.T; this.T = [a, b, c, d, e + a * x + c * y, f + b * x + d * y]; }
  scale(sx, sy) { const [a, b, c, d, e, f] = this.T; this.T = [a * sx, b * sx, c * sy, d * sy, e, f]; }
  rotate() {} getTransform() { const [a, b, c, d, e, f] = this.T; return { a, b, c, d, e, f }; }
  fillText(s) { calls.push(['text', s]); } strokeText() {} fillRect() { calls.push(['rect']); }
  stroke() { calls.push(['stroke']); } fill() { calls.push(['fill']); }
  createLinearGradient() { return { addColorStop() {} }; }
  beginPath() {} moveTo() {} lineTo() {} arc() {} rect() {} clip(rule) { clips.push(rule || 'nonzero'); } roundRect() { calls.push(['roundRect']); } setLineDash() {} closePath() {} ellipse() {}
}
globalThis.document = { createElement: () => ({ getContext: () => new Ctx() }) };
console.warn = () => {};
const c = new Ctx(), out = {}, r2 = (v) => Math.round(v * 100) / 100;
const take = () => { const k = calls; calls = []; return k; };

// seams: a magic move's rect, a relay mark's leap; a match cut's camera
const A = [0, 0, 1080, 1920], B = [100, 500, 800, 600];
out.carry = { before: carry(0.9, 1, A, B), after: carry(3, 1, A, B).map(r2), over: Math.max(...Array.from({ length: 60 }, (_, i) => carry(1 + i / 60, 1, [0, 0, 0, 0], [100, 0, 0, 0])[0])) };
out.leap = { start: leap(1, 1, [0, 0], [100, 0]), end: leap(2, 1, [0, 0], [100, 0]).map(r2), mid: leap(1 + 0.175, 1, [0, 0], [100, 0]).map(r2) };
const cam = new Cam2D([matchKey(5, [300, 900], [700, 400], 1.6)]);
out.match = cam.toScreen(5, [300, 900]).map(r2);
// a frame drawn into the seam's target with no seam called is copied into out whole, once; a seam that ran,
// or a frame outside the overlap, leaves nothing over (a stand-in renderer records where each pass draws)
const drew = [], gl = { setRenderTarget: (rt) => drew.push(rt), render() {}, clear() {} }, OUT = { out: true }, under = { isTexture: true };
const fA = { t: 1, under, tin: 0.4 }, fB = { t: 1.1, under, tin: 0.5 }, fC = { t: 3, under: null, tin: 1 };
const own = seamInto(fA, OUT) !== OUT, copied = seamLeftover(gl, fA, OUT, 'x'), into = drew.length === 1 && drew[0] === OUT;
const again = seamLeftover(gl, fA, OUT, 'x');
seamInto(fB, OUT); intoSeam(gl, fB, OUT);
out.leftover = { own, copied, into, again, afterSeam: seamLeftover(gl, fB, OUT, 'x'), outside: seamInto(fC, OUT) === OUT && !seamLeftover(gl, fC, OUT, 'x'), passes: drew.length };

// the loupe
const page = { tex: {}, w: 2000, h: 3000, name: 'page' }, view = { rect: [90, 300, 900, 1350], fit: 'contain' };
const g = insetGeom(page, view, { spot: [1000, 1500], at: [700, 600], size: 160, mag: 3, t: 5, t0: 4 });
out.inset = { r: r2(g.r), crop: g.crop.map(r2), srcR: r2(g.srcR), none: insetGeom(page, view, { spot: [0, 0], at: [0, 0], t: 1, t0: 2 }) };
const big = insetGeom(page, view, { spot: [1000, 1500], at: [700, 600], size: 160, mag: 9, t: 5, t0: 4 });
out.inset.capped = r2((2 * big.r) / big.crop[2]);

// marks that go and travel
take(); circle(c, 500, 500, 100, 60, 1.2, 1, { until: 2 }); out.ringOn = take().length;
circle(c, 500, 500, 100, 60, 2.5, 1, { until: 2 }); out.ringGone = take().length;
highlight(c, [0, 0, 300, 40], 2.5, 1, { until: 2 }); out.hlGone = take().length;
const rows = [[0, 100, 500, 50], [0, 200, 500, 50], [0, 300, 500, 50]], at = [1, 2, 3];
out.travel = [travel(c, rows, at, 0.5), travel(c, rows, at, 1.5), travel(c, rows, at, 3.5), travel(c, rows, at, 3.5, { until: 3.6 }), travel(c, rows, at, 4, { until: 3.6 })];
take(); redact(c, [10, 10, 200, 40], 0.9, 1); out.redactBefore = take().length;
redact(c, [10, 10, 200, 40], 1.5, 1, { tag: 'WITHHELD' }); out.redactAfter = take().map((k) => k[0]);
clips = []; scrim(c, [100, 100, 200, 200], 2, 1); out.scrim = take().map((k) => k[0]); out.scrimClips = clips;
// (a loupe's lens kept out of the drain: clipped out, the fill and the bracket still drawn)
clips = []; scrim(c, [100, 100, 200, 200], 2, 1, { keep: [[700, 600, 162]] }); out.scrimKeep = { calls: take().map((k) => k[0]), clips };

// captures
const stops = [{ at: [100, 100], t: 1 }, { at: [500, 900], t: 2, click: true }];
out.cursor = [cursorAt(stops, 1.2).at, cursorAt(stops, 2).at, cursorAt(stops, 2.5).click, cursorAt(stops, 1.9).click];
const tt = typeTimes('Hi. Go now', 1, 3);
out.typing = { first: tt[0], last: r2(tt[tt.length - 1]), rising: tt.every((x, i) => !i || x > tt[i - 1]), pause: r2(tt[4] - tt[3]), gap: r2(tt[2] - tt[1]) };

// charts
const ch = new Chart({ rect: [100, 500, 800, 1000], y: { domain: [0, 100], then: { domain: [0, 400], at: 2 } } });
ch.rescaled(1); const y0 = ch.y(100); ch.rescaled(5); const y1 = ch.y(100);
out.rescale = [y0, y1, new Chart({ rect: [100, 500, 800, 1000], y: { domain: [0, 400] } }).y(100)];
const mv = reorder(['a', 'b', 'c'], ['b', 'a', 'c'], 0, 1), mvMid = reorder(['a', 'b', 'c'], ['b', 'a', 'c'], 1.6, 1), mvEnd = reorder(['a', 'b', 'c'], ['b', 'a', 'c'], 3, 1);
out.reorder = { before: mv.map((m) => [m.key, m.slot]), end: mvEnd.map((m) => [m.key, m.slot, m.lift]), arcs: mvMid.map((m) => Math.sign(m.arc)) };

// an overlap's type: the outgoing's as the seam begins, the incoming's as it lands, neither in between; frame 0
// under two entries that start together is the first one's (its hook)
const OA = { id: 'a', start: 0, end: 5 }, OB = { id: 'b', start: 4, end: 9 };
out.overlap = [[[OA], 3], [[OA, OB], 4.03], [[OA, OB], 4.1], [[OA, OB], 4.5], [[OA, OB], 4.9], [[OA, OB], 4.97], [[OB, OA], 4.97], [[OB], 6]].map(([on, t]) => [...shownEntries(on, t)]);
out.frame0 = { live: [...shownEntries([{ id: 'hook', start: 0, end: 3 }, { id: 'bed', start: 0, end: 30 }], 0)] };

// a rescale's length: a new maximum 0.7 s unless told otherwise
const scaled = (then, ts) => { const ch2 = new Chart({ rect: [100, 500, 800, 1000], y: { domain: [1, 100], then: { domain: [1, 1000], at: 2, ...then } } }); return ts.map((t) => r2(ch2.rescaled(t))); };
out.rescaleDur = { linear: scaled({}, [2.5, 2.7]), set: scaled({ dur: 1.1 }, [2.8, 3.1]) };

// the word the footage plays in is key type once it has landed, until a dive begins
const letters = new ExampleLetters({ params: { text: 'window', image: 'x', dive: 'through' }, lyrics: { findWords: (q) => (q === 'through' ? [{ start: 2 }] : []) }, start: 0, end: 4 });
out.letters = [0.1, 0.3, 1, 1.9, 2.5].map((t) => { clearMarks(); letters.letters(new Ctx(), t, 'fill'); return typeOwns(); });

// the divider's labels (the scene's own example) as it crosses the frame 6 px at a time, each with its size,
// alpha and plate (a quarter of its size past the text, as label() draws it); a long one held at 50%
const LB = ['Before 2016', 'After 2023'];
const beside = (labels, d) => ExampleCompare.prototype.labelsAt.call({ ctx: { params: { labels } } }, d).map((l) => {
  const w = labelWidth(l.text, l.size), x0 = l.align === 'right' ? l.x - w : l.x;
  return { text: l.text, size: r2(l.size), alpha: r2(l.alpha), plate: [r2(x0 - l.size / 4), r2(x0 + w + l.size / 4)] };
});
out.labels = { sweep: Array.from({ length: 181 }, (_, i) => [i * 6, beside(LB, i * 6)]), long: beside(['Before Fukushima 2011', 'After 2023'], 540) };
const notes = (params, hook = false) => ExampleCompare.prototype.labelNotes.call({ ctx: { params }, hook });
out.labelNotes = { own: [notes({ labels: LB }, true), notes({ labels: LB, sweep: 'compare' }), notes({ labels: LB })], long: notes({ labels: ['Before Fukushima 2011', 'After 2023'] }, true), squeezed: notes({ labels: ['Before 2016 A.D.', 'After 2023'], sweep: 'compare' }) };
// a label fading is on its way and not checked; up in full it is (two big ones on two lines own the frame)
const twoLabels = (alpha) => { clearMarks(); for (const y of [400, 600]) label(new Ctx(), 'AB', 100, y, 5, 0, { size: 100, alpha }); return typeOwns(); };
out.labelMarks = [twoLabels(0.5), twoLabels(1)];

// key words fitted to their line: a word too long for maxWidth at the caller's size is set smaller (below its
// min, down to 64 px) rather than past its width; a phrase whose words fit keeps the largest size two lines allow
const fitted = (text, emphasis, o) => { const st = { size: 140, x: 90, y: 300, maxWidth: 840, emphasis }, p = keyWords(text, 1), size = fitKeyWords(p, st, o); const b = statementBox(p, { ...st, size }); return { size, width: r2(b[2] - b[0]) }; };
out.keyFit = { long: fitted('Microplastics in you', ['Microplastics'], { lines: 2, min: 112, max: 168 }), short: fitted('Phone knows. Oven waits.', [], { lines: 2, min: 112, max: 168 }), floor: fitted('Electroencephalographically', ['Electroencephalographically'], { lines: 2, min: 112, max: 168 }) };

// a control rebuilt over a capture: a switch's knob travels across on its word (or back, ending off); a button presses for two
// frames, then lands lit with its result
const knob = (t, end) => { const k = new Ctx(); let x = null; k.arc = (cx) => { x = cx; }; control(k, [100, 100, 200, 100], t, 1, { kind: 'switch', end }); return Math.round(x); };
const press = (t) => { const k = new Ctx(), said = []; let s = 1; k.scale = (a) => { s = a; }; k.fillText = (x) => said.push(x); control(k, [100, 100, 200, 100], t, 1, { kind: 'button', label: 'Share', result: 'Shared' }); return [r2(s), said[0]]; };
out.control = { on: [knob(0.5), knob(1.1), knob(2)], off: [knob(0.5, 'off'), knob(2, 'off')], button: [press(0.5), press(1), press(2)] };

// a layer opted in to sub-frame redraws: its time held to 12 even points of the shutter (the adaptive sampler's
// second set); 36 sub-frames share them three each; a frame at one sample draws at its own time
const sub = (u) => Layer2D.prototype.subframe(5 + u * (0.5 / 30));
const set = (n) => Array.from({ length: n }, (_, k) => (k + 0.5) / n - 0.5);
SUBFRAME.k = -1; SUBFRAME.t = 5; SUBFRAME.shutter = 0.5;
out.subframe = { single: sub(0.3) === 5 + 0.3 * (0.5 / 30) };
SUBFRAME.k = 0;
out.subframe.twelve = set(12).every((u) => Math.abs(sub(u) - (5 + u * (0.5 / 30))) < 1e-9);
out.subframe.thirtySix = new Set(set(36).map((u) => sub(u).toFixed(9))).size;
out.subframe.edges = [sub(-0.5), sub(0.5)].map((x) => Math.round((x - 5) * 30 / 0.5 * 24));
SUBFRAME.k = -1; SUBFRAME.t = NaN;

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

test("seams: a magic move lands on its rect with a spring's small overshoot; a leap arcs; a match cut keeps the spot", needs, () => {
  const { carry, leap, match } = probe();
  assert.deepEqual(carry.before, [0, 0, 1080, 1920], "before its release: where the outgoing left it");
  assert.deepEqual(carry.after, [100, 500, 800, 600]);
  assert.ok(carry.over > 100 && carry.over < 103, `2% over at most (${carry.over})`);
  assert.deepEqual(leap.start, [0, 0]);
  assert.deepEqual(leap.end, [100, 0]);
  assert.ok(leap.mid[1] < -1, "bowed to its left (up, travelling right)");
  assert.deepEqual(match, [700, 400], "the shape opens exactly on the outgoing's spot");
});

test("captures: a switch slides on its word, a button presses and shows what it did", needs, () => {
  const { control } = probe();
  assert.deepEqual(control.on, [150, 234, 250], "the knob waits, flies across on EASE.enter (out-cubic), rests at the far end");
  assert.deepEqual(control.off, [250, 150], "ending off, it starts on");
  assert.deepEqual(control.button, [[1, "Share"], [0.94, "Share"], [1, "Shared"]], "up, pressed on its word, then its result");
});

test("a layer opted in to sub-frame redraws is drawn at 12 points of the shutter (the adaptive sampler's second set); at one sample, at its own time", needs, () => {
  const { subframe } = probe();
  assert.equal(subframe.single, true, "one sample: the frame's own time");
  assert.equal(subframe.twelve, true, "the 12 sub-frames of the second set each draw at their own time");
  assert.equal(subframe.thirtySix, 12, "36 sub-frames share 12 drawings");
  assert.deepEqual(subframe.edges, [-11, 11], "the shutter's ends held to the outer points (in 24ths of the shutter)");
});

test("seams: a frame drawn for a seam that never ran is shown whole, never an older frame", needs, () => {
  const { leftover } = probe();
  assert.ok(leftover.own, "inside the overlap the scene draws into the seam's own target");
  assert.equal(leftover.copied, true, "no seam called: its picture is copied into out");
  assert.ok(leftover.into, "the copy is drawn into out");
  assert.equal(leftover.again, false, "once");
  assert.equal(leftover.afterSeam, false, "a seam that ran leaves nothing over");
  assert.ok(leftover.outside, "outside the overlap the scene draws into out itself");
  assert.equal(leftover.passes, 2, "the copy, and the iris: nothing else drawn");
});

test("examples: the drain goes on before the label and keeps the lens; a hard-cut seam draws into out; the divider's hook line builds as it is said", () => {
  const read = (f) => fs.readFileSync(path.join(ENGINE, "src", f), "utf8");
  // (the scrim covers what its layer already holds: drawn after the label, it dimmed the beat's own key words)
  const annotate = read("scenes/example-annotate.ts"), pass = annotate.slice(annotate.indexOf("this.layer.clear();"));
  assert.ok(pass.includes("scrim(c,") && pass.indexOf("scrim(c,") < pass.indexOf("drawStatement(c, this.label"), "the scrim before the label");
  assert.ok(pass.indexOf("scrim(c,") < pass.indexOf("circle(c,") && pass.indexOf("scrim(c,") < pass.indexOf("callout(c,"), "and before the marks");
  assert.match(pass, /= lens \? \[\[lens\.at\[0\], lens\.at\[1\], lens\.r \+ 2\]\] : \[\];/, "the loupe's lens kept out of it");
  // (the highlighter is on a layer of its own under this one, blended with the page: the drain keeps its line too)
  assert.match(pass, /if \(line\) keep\.push\(\[line\[0\] - 8, line\[1\] - 4, line\[2\] \+ 16, line\[3\] \+ 8\]\);/, "the marked line kept out of it");
  assert.match(pass, /highlight\(mc, line, tm, this\.said\(P\.lineWord\)\)/);
  assert.match(read("scenes/example-transition.ts"), /const to = (this\.scales \? out : )?MIXED\.has\(P\.seam\) \? seamInto\(f, out\) : out;/, "a carry, a match or an unknown seam draws into out");
  assert.match(read("engine/engine.ts"), /if \(s\.handlesTransition\) seamLeftover\(r, fr, rt, e\.id\);/);
  // the divider as the hook: both in view from frame 0 and its line building word by word as it is said, as the card says
  const compare = read("scenes/example-compare.ts");
  assert.match(compare, /hold = P\.hold \?\? \(this\.hook \? 0\.5 : 0\)/);
  assert.match(compare, /this\.hook \? keyWordsSaid\(String\(this\.ctx\.params\.line\)/);
  assert.match(compare, /unsaid: 'hidden',\n/);
  assert.doesNotMatch(compare, /\blit\b/);
  // (and so does its card in the library's craft menu)
  const card = JSON.parse(fs.readFileSync(path.join(ROOT, "library/craft/menu.json"), "utf8")).find((e) => e.id === "aam-before-after-divider");
  assert.match(card.inEngine, /keyWordsSaid and unsaid 'hidden'/);
});

test("the loupe: centred on its detail, never enlarging the source past 1.5x, nothing before its word", needs, () => {
  const { inset } = probe();
  assert.equal(inset.r, 160, "open: its full radius");
  assert.equal(inset.none, null);
  // (the page shows the 2000 x 3000 source at 0.45 px a source px: a 3x lens shows 1.35 px a source px)
  assert.deepEqual(inset.crop, [881.48, 1381.48, 237.04, 237.04]);
  assert.equal(inset.srcR, 53.33, "the ring on the page: the lens's radius over its magnification");
  assert.ok(inset.capped <= 1.5, `a 9x lens is held to the source's own px (${inset.capped})`);
});

test("marks that go and travel: a ring and a highlight leave after `until`; the list follows its words", needs, () => {
  const p = probe();
  assert.ok(p.ringOn > 0);
  assert.equal(p.ringGone, 0, "erased 0.3 s after until");
  assert.equal(p.hlGone, 0);
  assert.deepEqual(p.travel, [-1, 0, 2, 2, -1], "nothing before the first word; the row said last; gone after until");
  assert.equal(p.redactBefore, 0);
  assert.ok(p.redactAfter.includes("fill") && p.redactAfter.includes("text"), "the bar, then its tag");
  assert.ok(p.scrim.includes("fill") && p.scrim.includes("stroke"), "the scrim and its bracket");
  assert.deepEqual(p.scrimClips, [], "nothing clipped without `keep`");
  assert.deepEqual(p.scrimKeep.clips, ["evenodd"], "the kept regions are clipped out of it");
  assert.ok(p.scrimKeep.calls.includes("fill") && p.scrimKeep.calls.includes("stroke"), "the scrim and its bracket still drawn");
});

test("captures: a pointer glides and clicks; typing keeps a person's pace", needs, () => {
  const { cursor, typing } = probe();
  assert.deepEqual(cursor[0], [100, 100], "it waits at its first stop until its glide");
  assert.deepEqual(cursor[1], [500, 900]);
  assert.equal(cursor[2], 2, "the click's time");
  assert.equal(cursor[3], null, "no click before its time (undefined, as JSON carries it)");
  assert.equal(typing.first, 1);
  assert.ok(typing.rising && typing.last < 3);
  assert.ok(typing.pause > typing.gap * 2, "a pause after a full stop");
});

test("charts: a rescale moves the scale (never a value), rows re-sort by key", needs, () => {
  const { rescale, reorder } = probe();
  assert.equal(rescale[0], 500, "before its word: 100 at the top of [0, 100]");
  assert.equal(rescale[1], rescale[2], "after it: where [0, 400] puts it");
  assert.deepEqual(reorder.before, [["b", 1], ["a", 0], ["c", 2]], "before its word every row keeps its old slot");
  assert.deepEqual(reorder.end, [["b", 0, 0], ["a", 1, 0], ["c", 2, 0]], "landed and set down");
  assert.deepEqual(reorder.arcs, [1, -1, 0], "a swapping pair passes on opposite sides; a row that stays does not move");
});

test("overlaps: the outgoing's type is checked as the seam begins, the incoming's as it lands; frame 0 is its hook's", needs, () => {
  const { overlap, frame0 } = probe();
  assert.deepEqual(overlap, [["a"], ["a"], [], [], [], ["b"], ["b"], ["b"]], "alone, 3% in, 10%, half way, 90%, 97% in (in either order), alone");
  assert.deepEqual(frame0.live, ["hook"], "two entries from 0: the first is what the frame shows");
});

test("charts: a new maximum takes 0.7 s by default, a set dur its own", needs, () => {
  const { rescaleDur } = probe();
  assert.ok(rescaleDur.linear[0] < 1 && rescaleDur.linear[1] === 1, `a new maximum still moving 0.5 s in, landed at 0.7 s (${rescaleDur.linear})`);
  assert.ok(rescaleDur.set[0] < 1 && rescaleDur.set[1] === 1, `a set dur of 1.1 s (${rescaleDur.set})`);
});

test("examples: the word the footage plays in is checked once landed, until its dive", needs, () => {
  const { letters } = probe();
  assert.deepEqual(letters, [false, false, true, true, false], "before its time, landing, landed, just before the dive, diving");
});

test("key words: a word too long for its line at the caller's size is set smaller, down to 64 px, never past the line's width", needs, () => {
  const { keyFit } = probe();
  assert.deepEqual(keyFit.short, { size: 152, width: 834.48 }, "words that fit: the largest size two lines allow");
  // (a hook of "Instagram" or "WhatsApp" at example-footage's 168 px runs past x 930; emphasised, off the frame)
  assert.ok(keyFit.long.width <= 840, `the long word inside its width (${keyFit.long.width} px at ${keyFit.long.size} px)`);
  // (its key word in the key face at 1.8x the size: the gold's 1:3 pair, TYPE.keyScale 3 seeded)
  assert.equal(keyFit.long.size, 72, "below the caller's min when that is what fits");
  assert.equal(keyFit.floor.size, 64, "never under 64 px: a word longer than that at 64 px is the writer's to shorten");
});

test("examples: the divider's labels give way as it passes (shrinking, then fading: never a pop) inside the safe area; a long one is warned of", needs, () => {
  const { labels, labelNotes, labelMarks } = probe();
  for (const [d, shown] of labels.sweep) for (const l of shown) assert.ok(l.plate[0] >= 90 && l.plate[1] <= 930, `"${l.text}" at ${d}: its plate ${l.plate} inside the safe area`);
  for (const text of ["Before 2016", "After 2023"]) {
    const run = labels.sweep.map(([d, shown]) => [d, shown.find((l) => l.text === text) ?? { size: 0, alpha: 0 }]);
    for (let i = 1; i < run.length; i++) {
      const [d, l] = run[i], [, p] = run[i - 1];
      assert.ok(Math.abs(l.alpha - p.alpha) <= 0.15, `"${text}" at ${d}: alpha ${p.alpha} -> ${l.alpha} in 6 px is a pop`);
      if (l.alpha && p.alpha) assert.ok(Math.abs(l.size - p.size) <= 1.5, `"${text}" at ${d}: ${p.size} -> ${l.size} px in 6 px`);
    }
    // the 'compare' sweep (35 -> 65%, both kept in view): up in full at 28 px or more all the way
    for (const [d, l] of run.filter(([d]) => d >= 378 && d <= 702)) assert.ok(l.alpha === 1 && l.size >= 28, `"${text}" at ${d}: ${l.size} px, alpha ${l.alpha}`);
  }
  const at = (d) => labels.sweep.find(([x]) => x === d)[1].map((l) => [l.text, l.size, l.alpha]);
  assert.deepEqual(at(540), [["After 2023", 40, 1], ["Before 2016", 40, 1]], "held at 50%: both at their own size");
  assert.deepEqual(at(0), [["Before 2016", 40, 1]], "the before alone, its plate at the safe area's edge");
  assert.deepEqual(at(1080), [["After 2023", 40, 1]]);
  const long = labels.long.find((l) => l.text === "Before Fukushima 2011");
  assert.ok(long && long.alpha === 1 && long.size >= 28 && long.size < 40, `21 characters at 50%: set smaller, never dropped (${JSON.stringify(long)})`);
  assert.deepEqual(labelNotes.own, [[], [], []], "the scene's own labels: nothing to say on the hook, the compare sweep or a reveal");
  assert.equal(labelNotes.long.length, 1);
  assert.match(labelNotes.long[0], /before label "Before Fukushima 2011" is set at 34 px, not 40, with the divider at 50%: 17 characters fit there at 40 px/);
  assert.equal(labelNotes.squeezed.length, 1);
  assert.match(labelNotes.squeezed[0], /before label "Before 2016 A\.D\." fades out \(24 px\) with the divider at 65%: 14 characters fit there at 28 px/);
  assert.deepEqual(labelMarks, [false, true], "a fading label is not checked; one up in full is");
});
