// The charts kit (graphics/chart.ts), run under bun against a Canvas2D stand-in whose '1' is narrower than its other
// digits (a proportional face): figures read as a reader reads them (fmtFigure: separators, compact units, the channel's
// language), a growing bar's figure keeps its right edge still on every frame (tabular columns laid out at the landed
// figure), the source line is drawn under the floor, and a chart that shows data without one is listed; a block rises 6%
// past its value and settles, its figure never reading past the true value.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
import { Chart, fmtFigure } from './src/engine/graphics/index.ts';
import { reports } from './src/engine/legible.ts';

let texts = [];
class Ctx {
  constructor() { this.font = '10px "x"'; this.globalAlpha = 1; this.fillStyle = '#fff'; this.textAlign = 'left'; }
  px() { return parseFloat(/([\d.]+)px/.exec(this.font)[1]); }
  w(s) { return Array.from(s).reduce((a, ch) => a + (ch === '1' ? 0.32 : 0.56), 0) * this.px(); }
  measureText(s) { const px = this.px(); return { width: this.w(s), fontBoundingBoxAscent: px * 0.8, fontBoundingBoxDescent: px * 0.2, actualBoundingBoxAscent: px * 0.7, actualBoundingBoxDescent: 0, actualBoundingBoxLeft: 0, actualBoundingBoxRight: this.w(s) }; }
  fillText(s, x, y) { const w = this.w(s), x0 = this.textAlign === 'center' ? x - w / 2 : this.textAlign === 'right' ? x - w : x; texts.push({ s, x0, x1: x0 + w, y }); }
  save() {} restore() {} fillRect() {} strokeRect() {} drawImage() { texts.push({ img: true }); } beginPath() {} fill() {} stroke() {} rect() {} clip() {} moveTo() {} lineTo() {} closePath() {} arc() {} setLineDash() {} roundRect() {} setTransform() {} translate() {} scale() {}
  createLinearGradient() { return { addColorStop() {} }; }
  createPattern() { return null; }
  getTransform() { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; }
}
let fronts = [];
globalThis.Path2D = class { moveTo() {} lineTo() {} closePath() {} rect(x, y, w, h) { fronts.push(y); } };
globalThis.document = { createElement: () => { const cv = { width: 1, height: 1 }; const c = new Ctx(); cv.getContext = () => c; return cv; } };
console.warn = () => {};
const out = {};

out.fmt = [fmtFigure(146000), fmtFigure(1250000), fmtFigure(3.4e9, { unit: '$' }), fmtFigure(12500), fmtFigure(2016), fmtFigure(0.25, { unit: '%' }), fmtFigure(-1150, { unit: '£' }), fmtFigure(146000, { compact: false }), fmtFigure(146000, { lang: 'de' }), fmtFigure(-0.0001)];

// a bar growing to 146,000: its figure's right edge, frame by frame
const c = new Ctx();
const chart = new Chart({ rect: [100, 400, 800, 700], y: { domain: [0, 160000] }, source: 'Source: IEA, 2024' });
const edges = [], tops = [], read = [];
for (let f = 0; f <= 30; f++) {
  texts = []; fronts = [];
  const [[, settled]] = chart.bars(c, 1 + f / 30, [{ label: 'Data centres', value: 146000, t0: 1 }]);
  const digits = texts.filter((g) => g.s && /^[\d.,K]$/.test(g.s) && g.y < 1100);
  if (digits.length) { edges.push(Math.round(Math.max(...digits.map((g) => g.x1)) * 100) / 100); read.push(parseFloat(digits.sort((a, b) => a.x0 - b.x0).map((g) => g.s).join('').replace(/,/g, ''))); }
  if (fronts.length) tops.push(Math.round((fronts[0] - settled) * 10) / 10);
}
out.edges = edges;
// a block rises past its value and settles on it; its figure never reads past the true value
out.rise = { over: Math.min(...tops), end: tops[tops.length - 1], read: Math.max(...read), reach: Chart.REACH };
// the source line, under the plot once the axes draw; a material bar draws its picture
texts = []; chart.axes(c, 3, 1);
out.source = texts.filter((g) => g.s === 'Source: IEA, 2024').map((g) => g.y > 1100);
texts = []; chart.bars(c, 3, [{ label: 'Data centres', value: 146000, t0: 1, fill: { width: 40, height: 90 } }]);
out.material = texts.some((g) => g.img);
// a chart with data and no source is listed; source null (an illustration) is not
new Chart({ rect: [100, 400, 800, 700], y: { domain: [0, 10] } }).axes(c, 3, 1);
new Chart({ rect: [100, 400, 800, 700], y: { domain: [0, 10] }, source: null }).axes(c, 3, 1);
out.unsourced = reports().filter(([k]) => k.startsWith('s|')).length;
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

test("fmtFigure: separators from five digits, compact units from 100,000, a true minus, a currency sign first, the channel's language", needs, () => {
  const [k, m, b, sep, year, pct, money, full, de, tiny] = probe().fmt;
  assert.equal(k, "146K");
  assert.equal(m, "1.3M");
  assert.equal(b, "$3.4B");
  assert.equal(sep, "12,500");
  assert.equal(year, "2016", "a year keeps its four digits together");
  assert.equal(pct, "0.25%");
  assert.equal(money, "−£1,150");
  assert.equal(full, "146,000");
  assert.match(de, /^146\s?Tsd\.$|^146\.000$/, `German sets its own: ${de}`);
  assert.equal(tiny, "0", "a value that rounds to 0 has no minus");
});

test("a growing bar's figure keeps its right edge still on every frame (tabular columns at the landed figure)", needs, () => {
  const { edges } = probe();
  assert.ok(edges.length >= 10, `the figure drew on ${edges.length} frames`);
  const jitter = Math.max(...edges.slice(1).map((e, i) => Math.abs(e - edges[i])));
  assert.equal(jitter, 0, `frame-to-frame x jitter of the right edge: ${edges.join(", ")}`);
});

test("a block rises with weight: past its value and settling back on it, its figure counting up to the true value and never past it", needs, () => {
  const { rise } = probe();
  assert.ok(rise.over < -10, `it rises past its settled top (${rise.over} px)`);
  assert.equal(rise.end, 0, "and lands exactly on its value");
  assert.ok(rise.read <= 146, `its figure never reads past 146K (${rise.read})`);
  assert.ok(rise.reach > 0.3 && rise.reach < 0.8, `it first reaches its value part way through its rise (${rise.reach})`);
});

test("the source line is set under the plot, a bar can be made of material, and data with no source is listed", needs, () => {
  const p = probe();
  assert.deepEqual(p.source, [true]);
  assert.equal(p.material, true);
  assert.equal(p.unsourced, 1, "the chart without a source is listed once, the illustration (source null) is not");
});
