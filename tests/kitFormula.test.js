// The kit's formulas (graphics/formula.ts): a tiny TeX setting a formula (TeX's spaces round an operator and a
// relation, none round a sign; scripts and a fraction's terms smaller, a fraction on the maths axis; a token's id
// its own or its text and which one), written on as it is said, and one formula turning into the next by id. The
// pure paths run under bun against a Canvas2D stand-in that measures half a size a character and records each
// string drawn (the stills are looked at, not checked here).
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
import { formulaLayout, drawFormula, formulaMorph, formulaBox, mathVar, mathNum, mathTokens, mathExpr, mathFmt, QUANTITY } from './src/engine/graphics/index.ts';
import * as L from './src/engine/legible.ts';

const r2 = (v) => Math.round(v * 100) / 100;
let calls = [];
class Ctx {
  constructor() { this.canvas = { width: 1080, height: 1920 }; this.font = '10px "x"'; this.stack = []; this.fillStyle = '#000'; this.strokeStyle = '#000'; this.globalAlpha = 1; this.textAlign = 'left'; this.textBaseline = 'alphabetic'; this.lineWidth = 1; }
  measureText(s) { const px = parseFloat(/([\d.]+)px/.exec(this.font)[1]), w = Array.from(s).length * px * 0.5; return { width: w, actualBoundingBoxLeft: 0, actualBoundingBoxRight: w, actualBoundingBoxAscent: px * 0.7, actualBoundingBoxDescent: 0, fontBoundingBoxAscent: px * 0.8, fontBoundingBoxDescent: px * 0.2 }; }
  save() { this.stack.push([this.fillStyle, this.globalAlpha, this.textAlign, this.textBaseline, this.font]); }
  restore() { const s = this.stack.pop(); if (s) [this.fillStyle, this.globalAlpha, this.textAlign, this.textBaseline, this.font] = s; }
  getTransform() { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; }
  fillText(s, x, y) { calls.push({ s, x: r2(x), y: r2(y), size: parseFloat(/([\d.]+)px/.exec(this.font)[1]), css: this.fillStyle, a: r2(this.globalAlpha) }); }
  strokeText() {}
  beginPath() {} moveTo() {} lineTo(x) { calls.push({ bar: r2(x) }); } stroke() {}
}
globalThis.document = { createElement: () => ({ getContext: () => new Ctx() }) };
console.warn = () => {};
const take = () => { const k = calls; calls = []; return k; };
const out = {};
const item = (g) => [g.text, g.id, r2(g.x), r2(g.y), r2(g.size), g.it];

// A = P(1 + r)^t at 100 px: a character 50 px wide (an italic one 4 px more), the relation 5/18 em each side,
// the operator 4/18, the superscript at 0.6 raised 0.42 em
const A = [mathVar('A'), '=', mathVar('P'), '(', mathNum('1'), '+', mathVar('r', { accent: true }), ')', mathVar('', { sup: 't' })];
const la = formulaLayout(A, 100);
out.law = { items: la.items.map(item), text: la.text, top: r2(la.top), bottom: r2(la.bottom) };
// a sign opening the formula or a group takes no space, a binary minus between terms does
out.signs = [formulaLayout(['−', mathVar('x')], 100), formulaLayout(['(', '−', mathNum('1'), ')'], 100), formulaLayout([mathVar('x'), '−', mathVar('y')], 100)].map((l) => l.items.map((g) => r2(g.x)));
// a fraction: its terms at 0.8 over and under a bar on the axis; a term's own id kept, an auto id the fraction's
const F = [mathVar('t'), '≈', { frac: [[mathNum('72', { id: '72' })], [mathVar('r', { id: 'r' })]] }];
const lf = formulaLayout(F, 100);
out.frac = { items: lf.items.map((g) => [g.text, g.id, r2(g.y), r2(g.size), !!g.bar]), text: lf.text };
out.fracIds = formulaLayout([{ frac: [[mathNum('1')], [mathNum('2')]] }], 100).items.map((g) => g.id);

// written on: nothing before its word; arriving glyphs and no marks part way; each term marked once landed (by its
// own ink: operators and brackets read with them), the formula its line
const c = new Ctx(), s = { x: 90, y: 400, size: 100, t0: 2, on: 'ink' };
drawFormula(c, A, { ...s, t: 1.9 });
out.before = take().length;
L.clearMarks();
drawFormula(c, A, { ...s, t: 2.1 });
L.recordShown(1, () => true);
out.partway = { drawn: take().filter((k) => k.s).length, runs: L.readRuns().length };
L.clearMarks();
const lay = drawFormula(c, A, { ...s, t: 5 });
L.recordShown(10, () => true);
const done = take().filter((k) => k.s);
out.landed = { drawn: done.map((k) => [k.s, k.x, k.y, k.a]), accent: done.find((k) => k.s === 'r').css !== done.find((k) => k.s === 'A').css, keys: [...new Set(L.readRuns().filter((r) => r.from === 10).map((r) => r.key))].sort() };
out.box = [formulaBox(lay, 'r#0').map(r2), formulaBox(lay, 'nope')];

// A = P into 2P = P: P carried, A rewritten as P (crossfading as it travels), 2 arriving over the second half
const from = [mathVar('A', { id: 'lhs' }), '=', mathVar('P', { id: 'P' })], to = [mathNum('2', { id: 'two' }), mathVar('P', { id: 'lhs' }), '=', mathVar('P', { id: 'P' })];
const at = (t) => { take(); L.clearMarks(); formulaMorph(c, from, to, { ...s, t, dur: 1 }); L.recordShown(Math.round(t * 30), () => true); return take().filter((k) => k.s).map((k) => [k.s, k.x, k.a]); };
const runsAt = (f) => [...new Set(L.readRuns().filter((r) => r.from === f || r.to === f).map((r) => r.key))].sort();
out.morph = { before: at(1), beforeKeys: runsAt(30), mid: at(2.5), midKeys: runsAt(75), after: at(3), afterKeys: runsAt(90) };
out.placed = { from: formulaLayout(from, 100).items.map((g) => r2(90 + g.x)), to: formulaLayout(to, 100).items.map((g) => r2(90 + g.x)) };
// a fraction carried into a wider one: its bar ends where the wider fraction's bar does
const narrow = [{ frac: [[mathNum('1')], [mathNum('2')]] }], wide = [{ frac: [[mathNum('12345')], [mathNum('2')]] }];
take(); formulaMorph(c, narrow, wide, { ...s, t: 3, dur: 1 });
const wideBar = formulaLayout(wide, 100).items.find((g) => g.bar);
out.bar = [take().filter((k) => k.bar !== undefined).pop().bar, r2(90 + wideBar.x + wideBar.w)];
// params' tokens and expressions: a quantity's colour from its key, a fraction's colour on its terms and bar
const toks = mathTokens(['=', { v: 'P', q: 'P', sup: 't' }, { n: '2', id: 'two' }, { frac: [[{ n: '1' }], [{ v: 'r', q: 'r' }]], q: 'P' }, 7, { x: 1 }], { P: 'red', r: '#123456' });
out.tokens = toks;
out.fracColors = formulaLayout(toks, 100).items.filter((g) => g.id.startsWith('frac')).map((g) => [g.text, g.color]);
const ev = (src, v = {}) => { try { return r2(mathExpr(src)(v)); } catch (e) { return String(e.message).slice(0, 30); } };
out.expr = [ev('P * (1 + r)^t', { P: 1000, r: 0.07, t: 10 }), ev('-2^2'), ev('2^-1'), ev('2^3^2'), ev('0.5 * g * t**2', { g: 9.8, t: 3 }), ev('sin(pi / 2) + max(1, 3, 2) - ln(e)'), ev('10 − 4 × 2'), ev('missing + 1'), ev('constructor.call(1)'), ev('2 +'), ev('alert(1)')];
out.fmt = [mathFmt(1234.5), mathFmt(-3, 1), mathFmt(0.123456), mathFmt(NaN)];
out.units = formulaLayout([mathNum('900'), mathNum('m'), mathVar('x'), mathNum('2'), mathNum('°')], 100).items.map((g) => [g.text, r2(g.x)]);
out.comma = formulaLayout([mathNum('40'), ',', mathVar('d')], 100).items.map((g) => [g.text, r2(g.x)]);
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

test("formula layout: TeX's thick space round a relation and medium round an operator, a variable italic, its superscript at 0.6 raised; ids by text and count", needs, () => {
  const { law } = probe();
  assert.equal(law.text, "A = P(1 + r)^t");
  assert.deepEqual(law.items, [
    ["A", "A#0", 0, 0, 100, true], ["=", "=#0", 81.78, 0, 100, false], ["P", "P#0", 159.56, 0, 100, true], ["(", "(#0", 213.56, 0, 100, false],
    ["1", "1#0", 263.56, 0, 100, false], ["+", "+#0", 335.78, 0, 100, false], ["r", "r#0", 408, 0, 100, true], [")", ")#0", 462, 0, 100, false], ["t", "t#0", 512, -42, 60, true],
  ]);
  assert.deepEqual([law.top, law.bottom], [-105, 25], "a superscript lifts the formula's top");
});

test("formula layout: a sign opening the formula or a group takes no space; a minus between terms does", needs, () => {
  assert.deepEqual(probe().signs, [[0, 50], [0, 50, 100, 150], [0, 76.22, 148.44]]);
});

test("formula layout: a fraction's terms at 0.8 over and under its bar on the axis; a term's own id is kept inside it, an auto id becomes the fraction's", needs, () => {
  const { frac, fracIds } = probe();
  assert.equal(frac.text, "t ≈ (72)/(r)");
  const [num, bar, den] = frac.items.slice(2);
  assert.deepEqual(bar, ["/", "frac#0", -27, 100, true]);
  assert.deepEqual([num[0], num[1], num[3]], ["72", "72", 80]);
  assert.ok(num[2] < -27 && den[2] > -27, "over and under the axis");
  assert.deepEqual([den[0], den[1], den[3]], ["r", "r", 80]);
  assert.deepEqual(fracIds, ["frac#0:1#0", "frac#0", "frac#0:2#0"]);
});

test("drawFormula: nothing before its word, unmarked as it arrives, every term marked once landed with the formula as its line; the rate in the accent", needs, () => {
  const { before, partway, landed, box } = probe();
  assert.equal(before, 0);
  assert.ok(partway.drawn > 0 && partway.drawn < 9, `arriving in reading order: ${partway.drawn}`);
  assert.equal(partway.runs, 0, "not up yet: no key words");
  assert.deepEqual(landed.drawn.map((d) => [d[0], d[3]]), ["A", "=", "P", "(", "1", "+", "r", ")", "t"].map((x) => [x, 1]));
  assert.deepEqual(landed.drawn[0].slice(1, 3), [90, 400], "in place on its baseline");
  assert.ok(landed.accent);
  assert.deepEqual(landed.keys, ["|l|A = P(1 + r)^t", "|w|1", "|w|A", "|w|P", "|w|r", "|w|t"], "terms only, each read with its line");
  assert.deepEqual(box[0], [498, 328, 548, 422]);
  assert.equal(box[1], null);
});

test("formulaMorph: a carried term travels to its new place, a rewritten one crossfades on the way, a new one arrives over the second half; each end marked, the middle not", needs, () => {
  const { morph, placed } = probe();
  assert.deepEqual(morph.before, [["A", placed.from[0], 1], ["=", placed.from[1], 1], ["P", placed.from[2], 1]]);
  assert.deepEqual(morph.beforeKeys, ["|l|A = P", "|w|A", "|w|P"]);
  const mid = Object.fromEntries(morph.mid.map(([s, x, a]) => [`${s}@${a}`, x]));
  assert.equal(mid["=@1"], (placed.from[1] + placed.to[2]) / 2, "the relation halfway to its new place");
  assert.ok(mid["A@0.2"] !== undefined && mid["P@0.2"] !== undefined, `the left side rewritten, both faint: ${JSON.stringify(morph.mid)}`);
  assert.ok(!morph.mid.some(([s]) => s === "2"), "the new term is not up until the second half");
  assert.deepEqual(morph.midKeys.filter((k) => k.includes("|w|")), [], "nothing marked in the middle of a turn");
  assert.deepEqual(morph.after.map(([s, x]) => [s, x]).sort((p, q) => p[1] - q[1]), [["2", placed.to[0]], ["P", placed.to[1]], ["=", placed.to[2]], ["P", placed.to[3]]]);
  assert.ok(morph.after.every(([, , a]) => a === 1));
  assert.deepEqual(morph.afterKeys, ["|l|2P = P", "|w|2", "|w|P"]);
  const [drawn, wide] = probe().bar;
  assert.equal(drawn, wide, "a fraction's bar carried into a wider fraction takes its new length");
});

test("mathTokens reads params' tokens, each quantity in its colour (a fraction's on its terms and bar); mathExpr reads expressions with no way into JavaScript; mathFmt sets numbers", needs, () => {
  const { tokens, fracColors, expr, fmt } = probe();
  const red = "#FC6255";
  assert.deepEqual(tokens.slice(0, 3), ["=", { s: "P", it: true, sup: "t", color: red }, { s: "2", it: false, id: "two" }]);
  assert.equal(tokens.length, 4, "a number or an object with no term is left out");
  assert.deepEqual(fracColors, [["1", red], ["/", red], ["r", "#123456"]]);
  assert.deepEqual(expr.slice(0, 8), [1967.15, -4, 0.5, 512, 44.1, 3, 2, 1], "precedence, right-to-left powers, a leading minus, functions, the true minus and times, a missing name as 0");
  for (const bad of expr.slice(8)) assert.match(String(bad), /^mathExpr: /, "a property, a dangling operator or an unknown function throws");
  assert.deepEqual(fmt, ["1,234.5", "−3.0", "0.12", "–"]);
});

test("formula layout: an upright unit after a figure and the term after a comma are set off by a thin space (3/18 em); a variable or a sign that hugs is not", needs, () => {
  const { units, comma } = probe();
  assert.deepEqual(units, [["900", 0], ["m", 166.67], ["x", 216.67], ["2", 270.67], ["°", 320.67]]);
  assert.deepEqual(comma, [["40", 0], [",", 100], ["d", 166.67]]);
});
