// Pure regressions for rfix-a's numeric and repeated-instance fixes.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { hasBun, hasEngine } = require("./_fixtures");
const ENGINE = path.join(__dirname, "..", "engine");
const PROBE = String.raw`
import * as THREE from 'three';
import { spinInstancesAt, apartMoves, arrowOutline, crosses, dense, dialSweep, hollow } from './src/engine/model.ts';
import { Heatmap } from './src/engine/graphics/heatmap.ts';
import { checksMarkSize } from './src/engine/legible.ts';
import { barRect, barFigureY } from './src/engine/graphics/chart.ts';
import { wrap } from './src/engine/graphics/screens.ts';
import { slamBlock } from './src/engine/graphics/statement.ts';
import { postFrameTime } from './src/engine/post.ts';
import { pausedTitleReserve } from './src/engine/graphics/agent.ts';
import { cacheSet } from './src/engine/graphics/ink.ts';
import { surfaceSamples } from './src/engine/particles.ts';
import { relabel } from './src/engine/graphics/rig.ts';
import { Swarm, swarmBars } from './src/engine/graphics/count.ts';
const out = {};
const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 2);
mesh.setMatrixAt(0, new THREE.Matrix4().makeTranslation(3, 0, 0));
mesh.setMatrixAt(1, new THREE.Matrix4().makeTranslation(0, 5, 0));
spinInstancesAt(mesh, new THREE.Vector3(0, 0, 1), Math.PI / 2);
const positions = [], bases = [];
for (let i = 0; i < 2; i++) { const m = new THREE.Matrix4(); mesh.getMatrixAt(i, m); positions.push(m.elements.slice(12, 15)); bases.push(m.elements.slice(0, 4)); }
out.spin = { positions, bases };
out.arrow = { half: arrowOutline([[0, 0], [100, 0], [200, 0]], 0.5, { shaft: 20, head: 40, headWide: 60 }), short: arrowOutline([[0, 0], [10, 0]], 1, { shaft: 20, head: 40, headWide: 60 }).length };
out.crosses = [crosses([0, 0, 100, 100], [40, 40, 60, 60]), crosses([0, 0, 100, 0], [40, 10, 60, 20]), crosses([0, 0, 10, 10], [40, 40, 60, 60]), crosses([0, 0, 100, 0], [40, 2, 60, 20], 4)];
out.dense = dense([[0, 0], [100, 0], [100, 30]], 24);
out.apart = [apartMoves([5, 1, 3, 1], [false, false, true, false], 2, 10), apartMoves([2, 1], [false, false], 1, 0, 1)];
const heatWarnings = [], oldWarn3 = console.warn; console.warn = (s) => heatWarnings.push(String(s));
const heat = new Heatmap({ rect: [0, 0, 200, 100], values: [[1, 1000]], log: true, domain: [0, 1000] });
const emptyHeat = new Heatmap({ rect: [0, 0, 200, 100], values: [[NaN]], log: true });
console.warn = oldWarn3;
out.heat = { domain: heat.dom, emptyDomain: emptyHeat.dom, warnings: heatWarnings };
out.legibility = [checksMarkSize({ own: false }), checksMarkSize({ own: false, size: 40 }), checksMarkSize({ own: true })];
out.chart = [barRect(2, 100, 140, 20), barFigureY(140, 20, 0, true)];
const wrapCtx = { font: '', measureText: (s) => ({ width: Array.from(s).length * 6 }) };
out.wrap = wrap(wrapCtx, 'abcdefghij', 30, 10).words.map((w) => [w.s, w.line]);
out.slam = slamBlock([{ x: 10, width: 30, w: { start: 0 } }, { x: 50, width: 20, w: { start: 0.1 } }], 0.2);
out.postFrameTime = postFrameTime(2.4001);
out.pausedReserve = pausedTitleReserve(180);
const cache = new Map(); for (let i = 0; i < 140; i++) cacheSet(cache, String(i), i);
out.cache = [cache.size, cache.has('0'), cache.has('139')];
const oldWarn2 = console.warn; console.warn = () => {};
const swarm = new Swarm([{ id: 'timed', at: 1, pts: [[100, 100]], flight: [0.5, 0] }, { id: 'later', pts: [[200, 100]] }], { n: 1, seed: 4, scatter: [0, 0, 10, 10] });
console.warn = oldWarn2;
out.swarm = [swarm.at(1.01), swarm.at(2).form, (() => { try { swarmBars([], 0, 0); return false; } catch { return true; } })()];
out.dial = [dialSweep(['950', '960', '970', '980', '990', '1000']), dialSweep('0 1 2 3 4 5 6 7 8 9'.split(' ')), dialSweep(['12', '3', '6', '9']), dialSweep(['STORMY', 'RAIN', 'FAIR'])].map((d) => [+(d.start / Math.PI).toFixed(3), +((d.step * d.steps) / Math.PI).toFixed(3)]);
const shell = hollow(new THREE.BoxGeometry(2, 2, 2), 0.2), sp = shell.getAttribute('position'), sn = shell.getAttribute('normal'), half = sp.count / 2;
shell.computeBoundingBox();
let inward = 0, outward = 0;
for (let i = 0; i < sp.count; i += 3) {
  const c = [0, 1, 2].map((k) => (sp.getComponent(i, k) + sp.getComponent(i + 1, k) + sp.getComponent(i + 2, k)) / 3);
  const a = [0, 1, 2].map((k) => sp.getComponent(i + 1, k) - sp.getComponent(i, k)), b = [0, 1, 2].map((k) => sp.getComponent(i + 2, k) - sp.getComponent(i, k));
  const wind = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const out_ = wind[0] * c[0] + wind[1] * c[1] + wind[2] * c[2] > 0, along = sn.getComponent(i, 0) * c[0] + sn.getComponent(i, 1) * c[1] + sn.getComponent(i, 2) * c[2] > 0;
  if (i < half) { if (out_ && along) outward++; } else if (!out_ && !along) inward++;
}
out.hollow = { tris: sp.count / 3, outward, inward, max: shell.boundingBox.max.x, innerMax: Math.max(...Array.from({ length: half }, (_, j) => sp.getX(half + j))) };
const two = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 10, 0, 0, 13, 0, 0, 10, 3, 0], 3)), pts = surfaceSamples(two, 1000);
const area = [];
for (let i = 6 * 3; i < pts.length; i += 3) area.push(pts[i] >= 10 && pts[i + 1] <= 13 - pts[i] + 1e-4 ? 1 : pts[i] <= 1 && pts[i + 1] <= 1 - pts[i] + 1e-4 ? 0 : -1);
out.samples = { n: pts.length / 3, big: area.filter((x) => x === 1).length, off: area.filter((x) => x < 0).length };
{
  const free = () => () => 0, area = [40, 300, 1040, 1700];
  const lab = (text, x, y) => ({ text, at: [x, y], atLeft: [x, y], atRight: [x, y], lit: false, side: x < 540 ? 'left' : 'right', w: 160 });
  const a = relabel(null, [lab('lid', 400, 600), lab('car', 600, 1000)], free, area, 30);
  const same = relabel(a, [lab('lid', 404, 602), lab('car', 650, 1010)], free, area, 30);
  const moved = relabel(a, [lab('lid', 404, 602), lab('car', 700, 1400)], free, area, 30);
  const row = (p, t) => { const r = p.rows.find((x) => x.text === t); return [r.x, r.y]; };
  out.relabel = { same: same === a, lidKept: JSON.stringify(row(moved, 'lid')) === JSON.stringify(row(a, 'lid')), carMoved: row(moved, 'car')[1] !== row(a, 'car')[1] };
}
{
  // low-severity engine-core fixes: bad input is warned about or refused by name, never drawn wrong in silence
  const warns = [], oldWarn = console.warn; console.warn = (m) => warns.push(String(m));
  const said = (re) => warns.some((w) => re.test(w));
  const fake = new Proxy({ font: '', measureText: (s) => ({ width: Array.from(s).length * 10 }), createLinearGradient: () => ({ addColorStop() {} }), getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) }, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => ((t[k] = v), true) });
  globalThis.document = { createElement: () => ({ getContext: () => fake, width: 1080, height: 1920 }) }; globalThis.Path2D ??= class { addPath() {} rect() {} moveTo() {} lineTo() {} closePath() {} arc() {} };
  const { readRig } = await import('./src/engine/graphics/rig.ts');
  const voice = await import('./src/engine/graphics/voice.ts');
  const homing = await import('./src/engine/graphics/homing.ts');
  const count = await import('./src/engine/graphics/count.ts');
  const { scalePath } = await import('./src/engine/graphics/ink.ts');
  const { Network } = await import('./src/engine/graphics/network.ts');
  const { ContourField } = await import('./src/engine/graphics/fields.ts');
  const { Lyrics } = await import('./src/engine/lyrics.ts');
  const { LineBatch } = await import('./src/engine/lines.ts');
  const { repeatedIds } = await import('./src/engine/util.ts');
  const box = { shape: 'box', at: [0, 0, 0], size: [5, 5, 5] };
  const low = {};
  // the rig: a sample drawn for no parts, a repeated name and a repeat with no placement are each named
  readRig({}, { parts: [{ name: 'd', ...box }] }, true);
  low.rigDemo = said(/sample rig/);
  warns.length = 0;
  const rig = readRig({ parts: [{ name: 'a', ...box }, { name: 'a', ...box, at: [9, 0, 0] }, { name: 'r', ...box, at: [0, 9, 0], repeat: { n: 4 } }] });
  low.rig = { dup: said(/parts\[1\] repeats the name 'a'/), repeat: said(/part 'r' asks for 4 copies with no repeat/), parts: rig.parts.length };
  // text that is wider than its column: a long word is said, and an answer still streaming past its end
  warns.length = 0;
  low.fit = voice.fitTranscript(fake, ['a', 'x'.repeat(30)], 200, 6, 110, 64);
  low.fitWarn = said(/word 'x{30}' is wider than the 200 px column/);
  voice.replyWords('word '.repeat(200), 1, { until: 2 });
  low.late = said(/still streaming at \d/);
  // timing the line cannot give: a chain that cannot land, a form that cannot land, a quoted phrase across a long pause
  warns.length = 0;
  homing.chainTimes(4, 0, 0.85, { land: 1, min: 0.2 });
  low.chain = said(/4 pieces flying 0.85 s cannot land by 1.00 s/);
  warns.length = 0;
  // (the warning comes before the drawing, which this stand-in cannot read back)
  try { count.fillLevel(fake, { width: 10, height: 10 }, [0, 0, 10, 10], 60, 1, undefined, { color: '#000' }); } catch {}
  low.share = said(/fill share 60 is not a fraction/);
  const ly = new Lyrics({ lines: [{ text: 'right', start: 0, end: 1, words: [{ w: 'right', start: 0, end: 1 }] }, { text: 'now', start: 5, end: 6, words: [{ w: 'now', start: 5, end: 6 }] }, { text: 'see now', start: 8, end: 9.5, words: [{ w: 'see', start: 8, end: 8.5 }, { w: 'now', start: 8.6, end: 9.5 }] }] });
  low.phrase = [ly.findWords('right now').length, ly.findWords('see now').length];
  // a graph past its bound, a grid short of its cells, a lowered edge budget
  warns.length = 0;
  low.net = (() => { try { new Network({ nodes: Array.from({ length: 5000 }, (_, i) => ({ id: 'n' + i })), edges: [], rect: [0, 0, 100, 100] }); return ''; } catch (e) { return String(e.message); } })();
  low.grid = (() => { try { new ContourField({ rect: [0, 0, 100, 100], grid: { cols: 10, rows: 10, values: new Array(85).fill(1) }, levels: [0.5] }).range(0); return ''; } catch (e) { return String(e.message); } })();
  warns.length = 0;
  new ContourField({ rect: [0, 0, 100, 100], f: () => 1, levels: { from: 0, to: 1000, step: 1 } });
  low.levels = said(/more than 400 levels asked for/);
  const batch = new LineBatch(2);
  for (let i = 0; i < 5; i++) batch.seg(0, 0, 0, 1, 1, 0, 1, 1, 1, 1);
  low.lines = [batch.count, batch.overflow];
  low.ids = [repeatedIds([{ id: 'a', start: 0, end: 1 }, { id: 'b', start: 1, end: 2 }]), repeatedIds([{ id: 'a', start: 0, end: 1 }, { id: 'a', start: 3, end: 4 }])];
  // a path measured from a viewBox origin lands at 0, 0: absolute points shift, relative ones and an arc's radii do not
  low.path = scalePath('M10 10 L34 34 l2 2 H20 V12 A5 5 0 0 1 30 40', 2, [10, 10]);
  console.warn = oldWarn;
  out.low = low;
}
console.log(JSON.stringify(out));
`;
const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install", timeout: 120000 };
test("a dial's rising scale sweeps 270 degrees from lower left; a register, a clock or words go all the way round from the top; a shell's cavity faces inward", needs, () => {
  const out = probe();
  assert.deepEqual(out.dial, [[0.75, 1.5], [-0.5, 2], [-0.5, 2], [-0.5, 2]]);
  assert.deepEqual([out.hollow.tris, out.hollow.outward, out.hollow.inward, out.hollow.max], [24, 12, 12, 1]);
  assert.ok(Math.abs(out.hollow.innerMax - 0.8) < 1e-6);
});

test("labels placed again keep the places of those whose parts stayed: only the moved one is placed anew", needs, () => {
  assert.deepEqual(probe().relabel, { same: true, lidKept: true, carMoved: true });
});

test("an anatomy model's points spread over its faces by area, its corners kept: a big face hides what is behind it", needs, () => {
  const { n, big, off } = probe().samples;
  assert.equal(n, 1006);
  assert.equal(off, 0);
  assert.ok(Math.abs(big / 1000 - 0.9) < 0.03, String(big));
});

function probe() {
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 110000 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(String(r.stdout).trim().split("\n").pop());
}

test("spinning repeated instances keeps each authored position", needs, () => {
  const { spin } = probe();
  assert.deepEqual(spin.positions, [[3, 0, 0], [0, 5, 0]]);
  assert.ok(Math.abs(spin.bases[0][0]) < 1e-8 && Math.abs(spin.bases[0][1] - 1) < 1e-8);
});

test("the exploded view: parts rank by their centre (ties by order), a casing stays, each rank a gap further and 40 ms later", needs, () => {
  const [a, sub] = probe().apart;
  assert.equal(a[2], null);
  assert.deepEqual(a.map((m) => m && m.by), [4, 0, null, 2]);
  assert.deepEqual(a.map((m) => m && Math.round(m.t0 * 100) / 100), [10.08, 10, null, 10.04]);
  assert.deepEqual(sub.map((m) => m.by), [2, 1], "a named subset all moves, the furthest along the most");
});

test("a tag's pointer: a segment crosses a box it passes through (or its margin), never one beside it or short of it", needs, () => {
  assert.deepEqual(probe().crosses, [true, false, false, true]);
  // (an arrow's path as points every 24 px at most, its corners and ends kept: the words keep off every stretch of it)
  assert.deepEqual(probe().dense, [[0, 0], [20, 0], [40, 0], [60, 0], [80, 0], [100, 0], [100, 15], [100, 30]]);
});

test("the cutaway's arrow: a shaft to the head's base, a wide head ending at the drawn length, nothing too short for a head", needs, () => {
  const { half, short } = probe().arrow;
  const tip = half.reduce((m, q) => (q[0] > m[0] ? q : m));
  assert.deepEqual(tip, [100, 0], "drawn halfway, its tip is at half the path");
  assert.ok(half.some((q) => q[0] === 60 && q[1] === 30) && half.some((q) => q[0] === 60 && q[1] === -30), "the head's base 40 px back, 60 px wide");
  assert.ok(half.every((q) => Math.abs(q[1]) <= 10 || q[0] >= 60), "the shaft is 20 px wide");
  assert.equal(short, 0);
});

test("log heatmaps clamp invalid endpoints to data and avoid false warnings for empty data", needs, () => {
  const { heat } = probe();
  assert.deepEqual(heat.domain, [0, 3]);
  assert.deepEqual(heat.emptyDomain, [0, 1]);
  assert.deepEqual(heat.warnings, ["Heatmap: log domain must be positive; clamped to smallest positive value 1"]);
});

test("kit legibility uses explicit mark sizes and always checks marked placement", needs, () => {
  assert.deepEqual(probe().legibility, [false, true, true]);
});

test("negative chart bars keep positive rectangles and figures below their end", needs, () => {
  assert.deepEqual(probe().chart, [[2, 100, 20, 40], 174]);
});

test("every chunk of an overlong screen word starts on its own line", needs, () => {
  assert.deepEqual(probe().wrap, [["abcde", 0], ["fghij", 1]]);
});

test("slam scales a line around its shared centre", needs, () => {
  const { slam } = probe();
  assert.equal(slam.center, 40);
  assert.ok(slam.scale > 1);
});

test("post grain time is stable across sub-frame samples", needs, () => {
  assert.equal(probe().postFrameTime, 2.4);
});

test("paused title reserves its measured label", needs, () => {
  const { pausedReserve } = probe();
  assert.equal(pausedReserve, 240);
});

test("handwriting caches stay capped", needs, () => {
  const { cache } = probe();
  assert.deepEqual(cache, [128, false, true]);
});

test("an untimed swarm form follows a timed form and swarmBars rejects invalid pitch", needs, () => {
  assert.deepEqual(probe().swarm, [{ form: "timed", k: 1 }, "later", true]);
});

test("low-severity core fixes: a rig, a text fit, a timing and a size that cannot be honoured are said by name", needs, () => {
  const { low } = probe();
  assert.deepEqual([low.rigDemo, low.rig], [true, { dup: true, repeat: true, parts: 3 }]);
  assert.deepEqual([low.fit, low.fitWarn, low.late, low.chain, low.share], [64, true, true, true, true]);
  assert.deepEqual(low.phrase, [0, 1]);
  assert.deepEqual([low.net.slice(0, 40), low.grid.slice(0, 40), low.levels, low.lines, low.path], ["Network: 5000 nodes and 0 edges are past", "ContourField: the grid has 85 values for", true, [2, 3], "M0 0 L48 48 l4 4 H20 V4 A10 10 0 0 1 40 60"]);
  assert.match(low.ids[1], /'a' is used 2 times \(0.00-1.00 s, 3.00-4.00 s\)/);
  assert.equal(low.ids[0], "");
});
