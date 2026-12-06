// The kit's heatmap (graphics/heatmap.ts): a matrix of values whose colour is the value, swept by a cursor on the
// spoken words, the line that matters drawn round the cells over it. Its pure parts run here under bun: the cells'
// layout, the value mapping (a ramp even in lightness, on a log scale when asked), the frontier's cell edges for a
// known matrix and the cursor's stops on their words (the stills are looked at, not checked here).
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
import { Heatmap, rampMix, lightnessOf } from './src/engine/graphics/index.ts';
import { LIN } from './src/engine/palette.ts';
import { EASE } from './src/engine/util.ts';

const r2 = (v) => Math.round(v * 100) / 100;
const out = {};

// 4 rows x 5 columns in 1000 x 800: 200 x 200 slots less the gap
{
  const hm = new Heatmap({ rect: [100, 200, 1000, 800], values: Array.from({ length: 4 }, (_, r) => [0, 1, 2, 3, 4].map((c) => r * 5 + c)), gap: 10 });
  out.layout = { size: [hm.rows, hm.cols], first: hm.cell(0, 0), last: hm.cell(3, 4) };
  out.linear = [0, 9.5, 19, 30].map((v) => r2(hm.norm(v)));
  // the fill's lightness rises with the value
  const L = [0, 5, 10, 15, 19].map((v) => { const m = /rgba\((\d+),(\d+),(\d+)/.exec(hm.colour(v)); return Number(m[1]) + Number(m[2]) + Number(m[3]); });
  out.rising = L.every((x, i) => i === 0 || x > L[i - 1]);
  out.masked = [Number.isNaN(new Heatmap({ rect: [0, 0, 100, 100], values: [[1, 2]], mask: (r, c) => c > r }).value(0, 1)), Number.isNaN(hm.value(9, 9))];
}
// a log scale: each decade an even step
{
  const hm = new Heatmap({ rect: [0, 0, 300, 100], values: [[1, 1e3, 1e6]], log: true, domain: [1, 1e6] });
  out.log = [1, 10, 1e3, 1e6, 1e9].map((v) => r2(hm.norm(v)));
  // no finite value and no domain: the ramp falls back to 0..1, never NaN
  out.empty = new Heatmap({ rect: [0, 0, 100, 100], values: [[NaN, NaN]] }).colour(0.5);
}
// the ramp: even steps in L* between its ends (perceptually even), its ends exact
{
  const a = LIN.ink, b = LIN.bone, L0 = lightnessOf(a), L1 = lightnessOf(b);
  out.ramp = [0, 0.25, 0.5, 0.75, 1].map((u) => r2((lightnessOf(rampMix(a, b, u)) - L0) / (L1 - L0)));
}
// the frontier: one cell over the line in the middle is a closed loop of 4 corners; a column split is one open run
{
  const one = new Heatmap({ rect: [0, 0, 300, 300], values: [[0, 0, 0], [0, 1, 0], [0, 0, 0]] }).edges(0.5);
  const split = new Heatmap({ rect: [0, 0, 300, 300], values: [[1, 0, 0], [1, 0, 0], [1, 1, 0]] }).edges(0.5);
  const none = new Heatmap({ rect: [0, 0, 300, 300], values: [[1, 1], [1, 1]] }).edges(0.5);
  out.frontier = { one, split, none };
}
// the cursor: nothing before its first stop; on each word it is 90% of its move there, landed by its end
{
  const hm = new Heatmap({ rect: [0, 0, 500, 700], values: Array.from({ length: 7 }, () => [1, 2, 3, 4, 5]), sweep: { along: 'rows', at: [1, 2, undefined, 4], stops: [0, 3, 5, 6], dur: 0.45 } });
  const at = (t) => { const c = hm.cursor(t); return c && { index: c.index, stop: c.stop, k: r2(c.k), y: r2(c.rect[1]) }; };
  out.cursor = { before: at(0.5), first: at(1.5), word: at(2), landed: at(2.2), unsaid: at(3.5), last: at(5), ease: r2(EASE.move(0.67)) };
}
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

test("heatmap: the cells tile the rect row by row, the gap split round each; masked and missing cells have no value", needs, () => {
  const { layout, masked } = probe();
  assert.deepEqual(layout.size, [4, 5]);
  assert.deepEqual(layout.first, [105, 205, 190, 190]);
  assert.deepEqual(layout.last, [905, 805, 190, 190]);
  assert.deepEqual(masked, [true, true]);
});

test("heatmap: a value's place on the ramp is true to it, linear or by decade, clamped to the domain; the fill lightens with it", needs, () => {
  const { linear, log, ramp, rising, empty } = probe();
  assert.deepEqual(linear, [0, 0.5, 1, 1]);
  assert.deepEqual(log, [0, 0.17, 0.5, 1, 1]);
  assert.deepEqual(ramp, [0, 0.25, 0.5, 0.75, 1], "the ramp is even in lightness");
  assert.ok(rising);
  assert.match(empty, /^rgba\(\d+,\d+,\d+,1\)$/, "a matrix with no values still has a ramp");
});

test("heatmap: the frontier runs on the cell edges between the cells over the line and the rest, never the matrix's border", needs, () => {
  const { frontier } = probe();
  assert.equal(frontier.one.length, 1);
  const loop = frontier.one[0];
  assert.deepEqual(loop[0], loop[loop.length - 1], "a lone cell is a closed loop");
  assert.deepEqual([...new Set(loop.map(String))].sort(), ["1,1", "1,2", "2,1", "2,2"]);
  // the L of cells down the left and along the bottom: one run from the top border to the bottom one, its corners kept
  assert.deepEqual(frontier.split, [[[1, 0], [1, 2], [2, 2], [2, 3]]]);
  assert.deepEqual(frontier.none, []);
});

test("heatmap: the cursor stands still until its first word, is 90% there on each word and landed by its move's end; an unsaid stop is skipped", needs, () => {
  const { cursor } = probe();
  assert.equal(cursor.before, null);
  assert.deepEqual([cursor.first.index, cursor.first.stop, cursor.first.k], [0, 0, 1]);
  assert.deepEqual([cursor.word.index, cursor.word.stop, cursor.word.k], [1, 3, cursor.ease]);
  assert.deepEqual([cursor.landed.stop, cursor.landed.k, cursor.landed.y], [3, 1, 294]);
  assert.deepEqual([cursor.unsaid.index, cursor.unsaid.stop], [1, 3]);
  assert.deepEqual([cursor.last.index, cursor.last.stop, cursor.last.k], [2, 6, 1]);
});
