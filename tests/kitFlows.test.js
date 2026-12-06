// The kit's flows (graphics/flows.ts): a Sankey laid out once with d3-sankey, every ribbon and bar as wide as its
// value on one scale, the liquid running in at a constant speed, the hero's share lit in the accent, a key that
// says what a width is worth, and anchors for a cut. The pure paths run here under bun against a Canvas2D
// stand-in that records every mark (fills and strokes with their colour, width and sub-path starts, rects, text).
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
import { Sankey } from './src/engine/graphics/flows.ts';
import { rgba } from './src/engine/palette.ts';
import { SAFE, CAPTIONS } from './src/engine/spoken.ts';

let calls = [];
class Ctx {
  constructor() { this.font = '10px "x"'; this.T = [1, 0, 0, 1, 0, 0]; this.stack = []; this.fillStyle = '#000'; this.strokeStyle = '#000'; this.lineWidth = 1; this.globalAlpha = 1; this.subs = []; this.lineDashOffset = 0; }
  measureText(s) { const px = parseFloat(/([\d.]+)px/.exec(this.font)[1]); return { width: Array.from(s).length * px * 0.55, fontBoundingBoxAscent: px * 0.8, fontBoundingBoxDescent: px * 0.2 }; }
  save() { this.stack.push([this.T.slice(), this.fillStyle, this.strokeStyle, this.lineWidth, this.globalAlpha]); }
  restore() { const s = this.stack.pop(); if (s) [this.T, this.fillStyle, this.strokeStyle, this.lineWidth, this.globalAlpha] = s; }
  translate(x, y) { const [a, b, c, d, e, f] = this.T; this.T = [a, b, c, d, e + a * x + c * y, f + b * x + d * y]; }
  scale(sx, sy) { const [a, b, c, d, e, f] = this.T; this.T = [a * sx, b * sx, c * sy, d * sy, e, f]; }
  rotate(r) { const [a, b, c, d, e, f] = this.T, cs = Math.cos(r), sn = Math.sin(r); this.T = [a * cs + c * sn, b * cs + d * sn, c * cs - a * sn, d * cs - b * sn, e, f]; }
  setTransform(a, b, c, d, e, f) { this.T = [a, b, c, d, e, f]; }
  getTransform() { const [a, b, c, d, e, f] = this.T; return { a, b, c, d, e, f }; }
  at(x, y) { const [a, b, c, d, e, f] = this.T; return [Math.round((a * x + c * y + e) * 100) / 100, Math.round((b * x + d * y + f) * 100) / 100]; }
  fillText(s, x, y) { const p = this.at(x, y); calls.push(['text', s, p[0], p[1], this.fillStyle]); }
  strokeText(s) { calls.push(['halo', s]); }
  fillRect(x, y, w, h) { calls.push(['rect', Math.round(x * 100) / 100, Math.round(y * 100) / 100, Math.round(w * 100) / 100, Math.round(h * 100) / 100, this.fillStyle]); }
  strokeRect() { calls.push(['srect', this.strokeStyle]); }
  fill() { calls.push(['fill', typeof this.fillStyle === 'string' ? this.fillStyle : 'gradient', this.subs.length]); }
  stroke() { calls.push(['stroke', this.strokeStyle, this.lineWidth, this.subs.map((s) => s[0])]); }
  beginPath() { this.subs = []; }
  moveTo(x, y) { this.subs.push([this.at(x, y)]); }
  lineTo(x, y) { if (!this.subs.length) this.subs.push([]); this.subs[this.subs.length - 1].push(this.at(x, y)); }
  bezierCurveTo(a, b, c, d, x, y) { this.lineTo(x, y); } quadraticCurveTo(a, b, x, y) { this.lineTo(x, y); }
  arc(x, y) { this.subs.push([this.at(x, y)]); } rect(x, y) { this.subs.push([this.at(x, y)]); } roundRect(x, y) { this.subs.push([this.at(x, y)]); } ellipse(x, y) { this.subs.push([this.at(x, y)]); }
  closePath() {} clip() {} setLineDash() {} drawImage() {}
  createLinearGradient() { return { addColorStop() {} }; }
}
globalThis.document = { createElement: () => ({ getContext: () => new Ctx() }) };
// (each warning once per film: 'every' keeps them all, 'warns' is emptied between sections; the motion log's entrances apart)
const warns = [], every = [], motion = [];
console.warn = (m) => { const s = String(m); if (s.startsWith('motion: ')) motion.push(JSON.parse(s.slice(8))); else { warns.push(s); every.push(s); } };
const take = () => { const k = calls; calls = []; return k; };
const draw = (s, t, o) => { calls = []; s.draw(new Ctx(), t, o); return take(); };
const r3 = (v) => Math.round(v * 1000) / 1000;
const ACC = rgba('signal', 1);
const out = {};

const NODES = [{ id: 'grid', label: 'from the grid' }, { id: 'servers' }, { id: 'gpu', label: 'GPUs' }, { id: 'cpu', label: 'CPUs' }, { id: 'io' }, { id: 'losses', label: 'lost' }, { id: 'cooling' }];
const LINKS = [
  { from: 'grid', to: 'servers', value: 70 }, { from: 'grid', to: 'losses', value: 5 }, { from: 'grid', to: 'cooling', value: 25 },
  { from: 'servers', to: 'gpu', value: 44 }, { from: 'servers', to: 'cpu', value: 13 }, { from: 'servers', to: 'io', value: 10 }, { from: 'servers', to: 'losses', value: 3 },
];
const RECT = [96, 420, 848, 1290];
const make = (o = {}) => new Sankey({ nodes: NODES, links: LINKS, rect: RECT, unit: 'MW', ...o });
const width = (s, a, b) => { const p = s.point(a, b, 0, -1), q = s.point(a, b, 0, 1); return Math.hypot(p[0] - q[0], p[1] - q[1]); };

// ---- value-true sizes: every ribbon and bar is its value at one scale; a given scale is kept exactly
const s1 = make(), s2 = make(), fixed = make({ scale: 4 }), right = make({ dir: 'right', rect: [96, 300, 848, 800] });
const inside = (b) => b.box[0] >= RECT[0] - 1e-6 && b.box[1] >= RECT[1] - 1e-6 && b.box[0] + b.box[2] <= RECT[0] + RECT[2] + 1e-6 && b.box[1] + b.box[3] <= RECT[1] + RECT[3] + 1e-6;
out.sizes = {
  scale: s1.scale > 0,
  ribbons: LINKS.map((l) => r3(width(s1, l.from, l.to) / (l.value * s1.scale))),
  bars: s1.nodes().map((b) => r3(b.box[2] / (b.value * s1.scale))),
  values: s1.nodes().map((b) => b.value),
  inside: s1.nodes().every(inside),
  fixed: [r3(fixed.scale), ...LINKS.map((l) => r3(width(fixed, l.from, l.to)))],
  right: [...LINKS.map((l) => r3(width(right, l.from, l.to) / (l.value * right.scale))), ...right.nodes().map((b) => r3(b.box[3] / (b.value * right.scale)))],
};

// ---- determinism: a layout baked identically twice; the same t draws the same
const O = { t0: 1, at: { servers: 3.2 }, hero: ['grid', 'cooling'], heroAt: 5.4, dim: 0.55 };
out.same = {
  layout: JSON.stringify(s1.nodes()) === JSON.stringify(s2.nodes()),
  t: JSON.stringify(draw(s1, 4.37, O)) === JSON.stringify(draw(s1, 4.37, O)),
  rebuilt: JSON.stringify(draw(s1, 6.1, O)) === JSON.stringify(draw(s2, 6.1, O)),
  moves: JSON.stringify(draw(s1, 6.1, O)) !== JSON.stringify(draw(s1, 6.3, O)),
};

// ---- before its word nothing moves and nothing is lit; the liquid runs at one speed; a merge waits for both sides
const before = draw(s1, 0.2, O), still = draw(s1, 0.95, O);
const arr = (s, id, o) => s.arrives(id, o);
out.time = {
  still: JSON.stringify(before) === JSON.stringify(still),
  unlit: before.filter((k) => (k[0] === 'fill' || k[0] === 'stroke') && k[1] === ACC).length,
  litLater: draw(s1, 9, O).filter((k) => k[0] === 'fill' && String(k[1]).startsWith(ACC.slice(0, -2))).length > 0,
  speed: r3((arr(s1, 'servers', { t0: 1 }) - 1) / (arr(s1, 'servers', { t0: 1, speed: 1040 }) - 1)),
  source: arr(s1, 'grid', { t0: 1 }),
  mergeAfter: arr(s1, 'losses', { t0: 1 }) > arr(s1, 'servers', { t0: 1 }),
  mergeWaits: arr(s1, 'losses', { t0: 1, at: { servers: 8 } }) > 8,
  coolingKeeps: arr(s1, 'cooling', { t0: 1, at: { servers: 8 } }) === arr(s1, 'cooling', { t0: 1 }),
  standing: arr(s1, 'servers', {}),
};

// ---- the hero's share: through a split, only the part that feeds the next ribbon is lit (44 of the 70)
const walls = draw(s1, 30, { t0: 1, hero: ['grid', 'servers', 'gpu'], heroAt: 2 }).filter((k) => k[0] === 'stroke' && k[1] === ACC && k[2] === 3);
out.hero = walls.map((k) => r3(Math.hypot(k[3][0][0] - k[3][1][0], k[3][0][1] - k[3][1][1]) / s1.scale));
out.heroWhole = draw(s1, 30, { t0: 1, hero: ['grid', 'cooling'], heroAt: 2 }).filter((k) => k[0] === 'stroke' && k[1] === ACC && k[2] === 3).map((k) => r3(Math.hypot(k[3][0][0] - k[3][1][0], k[3][0][1] - k[3][1][1]) / s1.scale));

// ---- the key: a scale bar exactly its value long; nothing before its word
calls = []; const keyBox = s1.key(new Ctx(), 5, 1, { value: 10, at: [300, 600] }); const keyCalls = take();
calls = []; const keyEarly = s1.key(new Ctx(), 0.5, 1, { value: 10, at: [300, 600] }); const keyEarlyCalls = take();
out.key = {
  cut: keyCalls.filter((k) => k[0] === 'rect' && k[4] === 10).map((k) => r3(k[3] / s1.scale)),
  words: keyCalls.filter((k) => k[0] === 'text').map((k) => k[1]).join(''),
  box: !!keyBox, early: [!!keyEarly, keyEarlyCalls.length],
};

// ---- labels: every word inside the safe area and above the captions, in a rect that runs to the frame's foot
warns.length = 0;
const tall = make({ rect: [96, 420, 848, 1290] });
const words = draw(tall, 30, { t0: 1 }).filter((k) => k[0] === 'text');
const said = words.map((k) => k[1]).join('');
out.labels = {
  n: words.length,
  above: words.every((k) => k[3] < CAPTIONS.top),
  inside: words.every((k) => k[2] >= SAFE.left - 1 && k[2] <= SAFE.right + 1 && k[3] >= SAFE.top),
  set: NODES.filter((n) => said.includes(n.label ?? n.id)).map((n) => n.id),
  values: ['100MW', '70MW', '25MW', '8MW'].filter((v) => said.includes(v)),
  unset: NODES.filter((n) => every.some((w) => w.includes('no room for the label of "' + n.id + '"'))).map((n) => n.id),
};
warns.length = 0;
// ---- a column standing high: each load's name on (or beside) its own ribbon, nearer it than any other ribbon
const high = new Sankey({ nodes: NODES, links: LINKS, rect: [150, 620, 780, 1090], unit: 'MW', scale: 6, gap: 76, bar: 12, valueSize: 48, stops: [0, 0.27, 1] });
const highWords = draw(high, 30, { t0: 1 }).filter((k) => k[0] === 'text');
const gapTo = (from, to, x, y) => {
  // (the ribbon's middle at the name's height, and its half width there)
  let best = null;
  for (let f = 0; f <= 1.0001; f += 0.005) { const p = high.point(from, to, f, 0); if (!best || Math.abs(p[1] - y) < Math.abs(best[1] - y)) best = p; }
  return Math.abs(best[1] - y) > 4 ? Infinity : Math.max(0, Math.abs(best[0] - x) - width(high, from, to) / 2);
};
out.ownRibbon = ['gpu', 'cpu', 'io'].map((id) => {
  const name = NODES.find((n) => n.id === id).label ?? id, k = highWords.find((w) => w[1] === name);
  if (!k) return [id, 'unset'];
  const x = k[2] + (Array.from(name).length * 40 * 0.55) / 2, y = k[3] + 20, own = gapTo('servers', id, x, y);
  return [id, LINKS.every((l) => l.to === id || gapTo(l.from, l.to, x, y) >= own)];
});
warns.length = 0;

// ---- anchors for a cut: a bar's middle and its value's width; a ribbon's end and its width; through a view
const fx = (p) => [p[0] * 2 + 10, p[1] * 2];
const bar = s1.anchor('grid', 0), end = s1.anchor(['grid', 'cooling'], 0), start = s1.anchor(['grid', 'cooling'], 0, { end: 'start' }), zoomed = s1.anchor(['grid', 'cooling'], 0, { view: fx });
const p0 = s1.point('grid', 'cooling', 0, 0), p1 = s1.point('grid', 'cooling', 1, 0), g = s1.node('grid');
const cam = { toScreen: (t, p) => [p[0] + t, p[1]] };
out.anchors = {
  bar: [r3(bar.size / s1.scale), r3(bar.x - (g.box[0] + g.box[2] / 2)), r3(bar.y - (g.box[1] + g.box[3] / 2)), r3(bar.angle), bar.shown],
  end: [r3(end.size / s1.scale), r3(end.x - p1[0]), r3(end.y - p1[1]), r3(end.angle)],
  start: [r3(start.x - p0[0]), r3(start.y - p0[1]), r3(start.angle)],
  zoomed: [r3(zoomed.size / end.size), r3(zoomed.x - (end.x * 2 + 10)), r3(zoomed.y - end.y * 2)],
  cam: r3(s1.anchor('grid', 7, { view: cam }).x - bar.x),
  shown: [s1.anchor(['grid', 'cooling'], 1.5, { t0: 1 }).shown, s1.anchor(['grid', 'cooling'], 30, { t0: 1 }).shown, s1.anchor(['grid', 'cooling'], 1.5, { t0: 1, end: 'start' }).shown, s1.anchor('servers', 1.2, { t0: 1 }).shown],
  none: [s1.anchor('nope', 0), s1.anchor(['grid', 'gpu'], 0)],
};

// ---- edge cases: empty, a value of 0 / NaN / undefined, a lone node, a single link, a circle
warns.length = 0;
const empty = new Sankey({ nodes: [], links: [], rect: RECT });
out.empty = [empty.scale, empty.nodes().length, draw(empty, 3, { t0: 1 }).length, empty.key(new Ctx(), 3, 1), empty.anchor('a', 0), empty.arrives('a', { t0: 1 })];
const bad = new Sankey({ nodes: NODES, links: [...LINKS, { from: 'grid', to: 'io', value: 0 }, { from: 'cpu', to: 'losses', value: NaN }, { from: 'io', to: 'losses' }, { from: 'grid', to: 'nowhere', value: 4 }], rect: RECT });
out.bad = { widths: LINKS.map((l) => r3(width(bad, l.from, l.to) / (l.value * bad.scale))), dropped: [bad.point('grid', 'io'), bad.point('cpu', 'losses'), bad.point('io', 'losses')], warned: warns.filter((w) => /^Sankey: the link/.test(w)).length, draws: draw(bad, 4, { t0: 1 }).length > 0 };
warns.length = 0;
const lone = new Sankey({ nodes: [{ id: 'a', value: 10 }], links: [], rect: [100, 400, 800, 600] });
const one = new Sankey({ nodes: [{ id: 'a' }, { id: 'b' }], links: [{ from: 'a', to: 'b', value: 5 }], rect: [100, 400, 800, 600] });
out.single = { lone: [r3(lone.node('a').box[2] / (10 * lone.scale)), lone.nodes().length, draw(lone, 3, { t0: 1 }).length > 0], one: [r3(width(one, 'a', 'b') / (5 * one.scale)), one.arrives('b', { t0: 1 }) > 1, draw(one, 3, { t0: 1 }).length > 0], warns: warns.slice() };
warns.length = 0;
const circle = new Sankey({ nodes: [{ id: 'a' }, { id: 'b' }], links: [{ from: 'a', to: 'b', value: 5 }, { from: 'b', to: 'a', value: 5 }], rect: RECT });
out.circle = [circle.scale, draw(circle, 3, { t0: 1 }).length, warns.some((w) => /circle/.test(w))];
warns.length = 0;
out.warns = warns;
out.motion = { flows: new Set(motion.filter((m) => m.what === 'flow' && m.via === 'sankey').map((m) => m.link)).size, labels: motion.some((m) => m.what === 'label'), figures: motion.some((m) => m.what === 'figure') };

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

test("value-true: every ribbon and every bar is exactly its value at the one scale, top to bottom or left to right", needs, () => {
  const { sizes } = probe();
  assert.equal(sizes.scale, true);
  assert.deepEqual(sizes.ribbons, [1, 1, 1, 1, 1, 1, 1], "a ribbon's width over its value is the scale");
  assert.deepEqual(sizes.bars, [1, 1, 1, 1, 1, 1, 1], "a bar's length across the flow over its value is the scale");
  assert.deepEqual(sizes.values, [100, 70, 44, 13, 10, 8, 25], "a merge holds both inflows (5 + 3)");
  assert.equal(sizes.inside, true, "every bar inside the rect");
  assert.deepEqual(sizes.fixed, [4, 280, 20, 100, 176, 52, 40, 12], "a given scale is kept exactly: 70 at 4 px a unit is 280 px");
  assert.deepEqual(sizes.right, Array(14).fill(1), "laid out left to right: the same widths, across the other axis");
});

test("determinism: the layout bakes identically twice; the same t draws the same; the flow moves between t's", needs, () => {
  const { same } = probe();
  assert.deepEqual(same, { layout: true, t: true, rebuilt: true, moves: true });
});

test("timing: nothing moves or lights before its word; the liquid runs at one speed; a merge fills only when both sides land", needs, () => {
  const { time } = probe();
  assert.equal(time.still, true, "before t0 the empty channels stand still");
  assert.equal(time.unlit, 0, "nothing in the accent before its word");
  assert.equal(time.litLater, true);
  assert.equal(time.speed, 2, "twice the speed, half the time to fill");
  assert.equal(time.source, 1, "a source is full as it starts to pour");
  assert.equal(time.mergeAfter, true, "the losses fill after the servers they also drain");
  assert.equal(time.mergeWaits, true, "held back on the servers' word, the merge waits for it");
  assert.equal(time.coolingKeeps, true, "a branch the hold does not feed keeps its time");
  assert.equal(time.standing, undefined, "no t0: the flow stands, nothing to time");
});

test("the hero: through a split only its share is lit (44 of the servers' 70), a whole ribbon when it is all of it", needs, () => {
  const { hero, heroWhole } = probe();
  assert.deepEqual(hero, [44, 44], "grid -> servers lit 44 wide (what goes on to the GPUs), servers -> GPUs all 44");
  assert.deepEqual(heroWhole, [25]);
});

test("the key: a scale bar exactly its value long, its words beside it; nothing drawn before its word", needs, () => {
  const { key } = probe();
  assert.deepEqual(key.cut, [10]);
  assert.match(key.words, /10/);
  assert.match(key.words, /MW/);
  assert.equal(key.box, true);
  assert.deepEqual(key.early, [true, 0], "its box is known before its word, nothing is drawn");
});

test("labels: every value and name inside the safe area and above the captions, though the flow runs to the foot", needs, () => {
  const { labels } = probe();
  assert.ok(labels.n > 0);
  assert.equal(labels.above, true, "nothing to read under the captions' top");
  assert.equal(labels.inside, true);
  assert.deepEqual(labels.values, ["100MW", "70MW", "25MW", "8MW"], "the totals rolled in with their unit, the merge's 8 (5 + 3) among them");
  assert.deepEqual([...labels.set, ...labels.unset].sort(), ["cooling", "cpu", "gpu", "grid", "io", "losses", "servers"], "each node is labelled, or warned as having no room above the captions (the scene sets it itself)");
  assert.ok(labels.set.includes("losses") && labels.set.includes("grid"));
});

test("labels: a load is named on (or right beside) its own ribbon, nearer it than any other, never up another's on a hairline", needs, () => {
  const { ownRibbon } = probe();
  assert.deepEqual(ownRibbon, [["gpu", true], ["cpu", true], ["io", true]]);
});

test("anchors: a bar's middle and value width, a ribbon's ends and width, through a view or a camera at t, shown by the run", needs, () => {
  const { anchors } = probe();
  assert.deepEqual(anchors.bar, [100, 0, 0, 1.571, true]);
  assert.deepEqual(anchors.end, [25, 0, 0, 1.571], "where it meets cooling, 25 wide, running down");
  assert.deepEqual(anchors.start, [0, 0, 1.571]);
  assert.deepEqual(anchors.zoomed, [2, 0, 0], "a view that doubles the sheet doubles the size");
  assert.equal(anchors.cam, 7, "a camera's toScreen is read at t");
  assert.deepEqual(anchors.shown, [false, true, true, false], "the end once the liquid lands; the start as it leaves; a bar once full");
  assert.deepEqual(anchors.none, [null, null]);
});

test("edge cases: empty, values of 0 / NaN / undefined, unknown ids, a lone node, a single link, a circle", needs, () => {
  const { empty, bad, single, circle, warns } = probe();
  assert.deepEqual(empty, [0, 0, 0, null, null, null], "nothing laid out, drawn, keyed or anchored; no time to arrive (undefined)");
  assert.deepEqual(bad.widths, [1, 1, 1, 1, 1, 1, 1], "the good ribbons keep their widths");
  assert.deepEqual(bad.dropped, [null, null, null], "a ribbon of 0, NaN or nothing is left out");
  assert.equal(bad.warned, 4, "each one warned once, with the unknown id");
  assert.equal(bad.draws, true);
  assert.deepEqual(single.lone, [1, 1, true], "a lone node with a value: one bar its value wide");
  assert.deepEqual(single.one, [1, true, true]);
  assert.deepEqual(single.warns, []);
  assert.deepEqual(circle, [0, 0, true], "a flow in a circle warns and draws nothing");
  assert.deepEqual(warns, []);
});

test("the motion log: each ribbon's run, each label typed and each figure rolled is logged as an entrance", needs, () => {
  const { motion } = probe();
  assert.ok(motion.flows >= 7, `every ribbon's run logged (${motion.flows})`);
  assert.equal(motion.labels, true);
  assert.equal(motion.figures, true);
});
