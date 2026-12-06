// The kit's network (graphics/network.ts): a graph laid out once (a seeded force layout, given places or layers),
// its shortest routes by weight or by hops, a breadth-first wave, a trip timed from the route's weights with the
// hop count and latency read from it, names set where they have room, anchors for a cut, and netMesh's seeded
// mesh. The pure paths run here under bun against a Canvas2D stand-in that records every mark (fills and strokes
// with their colour, width and sub-path starts, rects, text).
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
import { Network, netMesh } from './src/engine/graphics/network.ts';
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
  fillRect(x, y, w, h) { const p = this.at(x, y); calls.push(['rect', p[0], p[1], Math.round(w * 100) / 100, Math.round(h * 100) / 100, this.fillStyle]); }
  strokeRect() { calls.push(['srect', this.strokeStyle]); }
  fill() { calls.push(['fill', typeof this.fillStyle === 'string' ? this.fillStyle : 'gradient', this.subs.map((s) => s[0])]); }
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
const run = (fn) => { calls = []; const v = fn(new Ctx()); return [take(), v]; };
const r3 = (v) => Math.round(v * 1000) / 1000;
const ACC = rgba('signal', 1), EMBER = rgba('ember', 1);
const out = {};

// ---- a known graph, laid out where it is given
//   A - B - C - D in a row (1 ms a link), A - C direct (5 ms), A - E (2 ms) and E - D (9 ms), F on its own
const NODES = [{ id: 'A', at: [150, 400] }, { id: 'B', at: [350, 400] }, { id: 'C', at: [550, 400] }, { id: 'D', at: [750, 400] }, { id: 'E', at: [350, 700], kind: 'switch' }, { id: 'F', at: [850, 900], kind: 'end' }];
const EDGES = [{ from: 'A', to: 'B', weight: 1 }, { from: 'B', to: 'C', weight: 1 }, { from: 'A', to: 'C', weight: 5, width: 2 }, { from: 'C', to: 'D', weight: 1, width: 3 }, { from: 'A', to: 'E', weight: 2 }, { from: 'E', to: 'D', weight: 9 }];
const RECT = [100, 300, 880, 800];
const net = new Network({ nodes: NODES, edges: EDGES, rect: RECT, unit: 'ms', names: { A: 'alpha', D: 'delta' } });
const byW = net.route('A', 'D'), byH = net.route('A', 'D', 'hops');
const hops = Object.fromEntries(net.hops('A'));
const dir = new Network({ nodes: NODES, edges: EDGES, rect: RECT, directed: true });
out.graph = {
  given: net.places().map((p) => [p.id, p.at[0], p.at[1], p.degree]),
  weight: byW, hops: byH, bfs: hops,
  none: [net.route('A', 'F'), net.route('A', 'nope'), net.route('nope', 'A')],
  self: net.route('C', 'C'),
  directed: [dir.route('A', 'D')?.path.join(''), dir.route('D', 'A'), Object.keys(Object.fromEntries(dir.hops('D'))).join('')],
};

// ---- a trip: each leg's time from its weight (value-true), a dwell at each node, a floor at 640 px/s; given times kept
const trip = net.trip(byW, 10, { per: 0.5, dwell: 0.1 });
const slow = net.trip(byH, 10, { per: 0.5, dwell: 0 });
const floor = net.trip(byW, 10, { per: 0.001, dwell: 0 });
// (the packet's speed mid-leg, from its place 5 ms apart)
const speed = (tr, i) => { const m = (tr.leave[i] + tr.arrive[i]) / 2, a = net.readout(tr, m).at, b = net.readout(tr, m + 0.005).at; return Math.hypot(a[0] - b[0], a[1] - b[1]) / 0.005; };
const given = net.trip(byW, [10, undefined, undefined, 13]);
warns.length = 0;
const rush = net.trip(byW, [10, 10.05]);
out.trip = {
  leave: trip.leave.map(r3), arrive: trip.arrive.map(r3),
  ratio: r3((slow.arrive[0] - slow.leave[0]) / (slow.arrive[1] - slow.leave[1])),
  floor: floor.leave.map((_, i) => Math.round(speed(floor, i))),
  given: [r3(given.leave[0]), r3(given.arrive[2]), given.arrive.every((a, i) => i === 0 || a > given.arrive[i - 1])],
  rush: warns.some((w) => /packet runs A -> B/.test(w)),
  untimed: net.trip(byW, undefined),
  defaultPer: (() => { const d = net.trip(byW, 0, { dwell: 0 }); return r3(d.arrive[d.arrive.length - 1] / byW.hops); })(),
};
warns.length = 0;

// ---- the readout: hops and latency from the graph, landed hop by hop
const rd = (t) => { const r = net.readout(trip, t); return [r3(r.hops), r3(r.cost), r.leg, r.done, r.at ? 1 : 0]; };
const mid = net.readout(trip, 10.85);
out.readout = { before: rd(9), first: rd(10.2), landed: rd(10.75), done: rd(30), midAt: [mid.at[0] > 350 && mid.at[0] < 550, Math.abs(mid.at[1] - 400) < 30] };

// ---- drawing: the same t draws the same; nothing before t0; the route lit in the accent, the packet riding it
const D = (t, o) => run((c) => net.draw(c, t, o))[0];
const T = (t, o) => run((c) => net.travel(c, t, trip, o))[0];
const W = (t, o) => run((c) => net.wave(c, t, { from: 'A', ...o }));
out.draw = {
  same: JSON.stringify(D(3.3, { t0: 3 })) === JSON.stringify(D(3.3, { t0: 3 })),
  rebuilt: JSON.stringify(D(9, { t0: 3 })) === JSON.stringify(run((c) => new Network({ nodes: NODES, edges: EDGES, rect: RECT, unit: 'ms', names: { A: 'alpha', D: 'delta' } }).draw(c, 9, { t0: 3 }))[0]),
  early: D(2.9, { t0: 3 }).length,
  sweeps: D(3.1, { t0: 3 }).length < D(9, { t0: 3 }).length,
  widths: [...new Set(D(9).filter((k) => k[0] === 'stroke' && k[1] === rgba('bone', 0.2)).map((k) => k[2]))].sort((a, b) => a - b),
  travelEarly: T(9.9).length,
  packet: [T(10.25).filter((k) => k[0] === 'fill' && k[1] === EMBER).length, T(30).filter((k) => k[0] === 'fill' && k[1] === EMBER).length],
  litLegs: [T(10.25).filter((k) => k[0] === 'stroke' && k[1] === ACC && k[2] > 3).length, T(30).filter((k) => k[0] === 'stroke' && k[1] === ACC && k[2] > 3).length],
  chips: [T(10.7, { costs: true }).filter((k) => k[0] === 'text').map((k) => k[1]).join(''), T(30, { costs: true }).filter((k) => k[0] === 'text').map((k) => k[1]).join('')],
};

// ---- the wave: breadth first from its source, each node at its hop count; nothing before its word
const [wEarly, wEarlyEnd] = W(4.9, { at: 5 }), [wNone, wNoneEnd] = W(9, { at: undefined }), [wLate, wEnd] = W(30, { at: 5, numbers: true });
const [wGone] = W(30, { at: 5, numbers: true, until: 20 });
out.wave = {
  end: [r3(wEarlyEnd), wNoneEnd ?? null, r3(wEnd)],
  early: wEarly.length, none: wNone.length,
  numbers: wLate.filter((k) => k[0] === 'text').map((k) => k[1]).sort().join(''),
  gone: wGone.length,
  same: JSON.stringify(W(5.3, { at: 5, numbers: true })[0]) === JSON.stringify(W(5.3, { at: 5, numbers: true })[0]),
};

// ---- names: placed where they have room, inside the safe area, above the captions, clear of every glyph
const low = new Network({ nodes: [{ id: 'p', at: [120, 1150], kind: 'end' }, { id: 'q', at: [500, 1100] }, { id: 's', at: [910, 600], kind: 'switch' }], edges: [{ from: 'p', to: 'q' }, { from: 'q', to: 's' }], rect: [96, 500, 840, 900], names: { p: 'your phone', s: 'the server' } });
const [, boxes] = run((c) => low.names(c, 5, 0));
const glyphs = low.places();
out.names = {
  n: boxes.filter(Boolean).length,
  inside: boxes.every((b) => b[0] >= SAFE.left - 8 && b[2] <= SAFE.right + 8 && b[1] >= SAFE.top && b[3] <= CAPTIONS.top),
  clear: boxes.every((b) => glyphs.every((g) => g.at[0] + 14 < b[0] || g.at[0] - 14 > b[2] || g.at[1] + 14 < b[1] || g.at[1] - 14 > b[3])),
  apart: boxes[0][2] < boxes[1][0] || boxes[1][2] < boxes[0][0] || boxes[0][3] < boxes[1][1] || boxes[1][3] < boxes[0][1],
  lit: run((c) => net.names(c, 5, 0, { accent: ['A'] }))[0].filter((k) => k[0] === 'text' && k[4] !== rgba('bone', 1)).map((k) => k[1]).join(''),
  early: run((c) => net.names(c, 1, 2))[1],
};

// ---- anchors for a cut: a node's centre and glyph size, the packet's place and heading, through a view or a camera
const fx = (p) => [p[0] * 2 + 10, p[1] * 2];
const cam = { toScreen: (t, p) => [p[0] + t, p[1]] };
const A = net.anchor('A', 0), E = net.anchor('E', 0), pk = net.anchor(trip, 10.25);
out.anchors = {
  node: [A.x, A.y, A.size, A.angle, A.shown], box: E.size,
  zoomed: (() => { const z = net.anchor('A', 0, { view: fx }); return [z.x, z.y, z.size]; })(),
  cam: net.anchor('A', 7, { view: cam }).x,
  shown: [net.anchor('A', 4, { t0: 5 }).shown, net.anchor('A', 6, { t0: 5 }).shown],
  packet: [pk.x > 150 && pk.x < 350, Math.abs(pk.y - 400) < 30, pk.size, Math.abs(pk.angle) < 0.6, pk.shown],
  ends: [net.anchor(trip, 9).shown, net.anchor(trip, 9).x, net.anchor(trip, 30).shown],
  none: [net.anchor('nope', 0), net.anchor(net.trip(byW, undefined), 0)],
};

// ---- the force layout: baked once, the same seed the same picture; inside its rect; a pinned node stays put
const M = netMesh(24, { rect: [100, 500, 880, 1000], seed: 5 });
const f1 = new Network({ ...M, rect: [100, 500, 880, 1000], seed: 2 }), f2 = new Network({ ...M, rect: [100, 500, 880, 1000], seed: 2 });
const f3 = new Network({ nodes: M.nodes.map((n) => ({ id: n.id })), edges: M.edges, rect: [100, 500, 880, 1000], seed: 3 });
const pinned = new Network({ nodes: [{ id: 'pin', at: [140, 560] }, ...M.nodes], edges: [{ from: 'pin', to: 'r0' }, ...M.edges], rect: [100, 500, 880, 1000] });
out.force = {
  same: JSON.stringify(f1.places()) === JSON.stringify(f2.places()),
  seeded: JSON.stringify(f3.places()) !== JSON.stringify(new Network({ nodes: M.nodes.map((n) => ({ id: n.id })), edges: M.edges, rect: [100, 500, 880, 1000], seed: 4 }).places()),
  inside: [f1, f3, pinned].every((n) => n.places().every((p) => p.at[0] >= 100 && p.at[0] <= 980 && p.at[1] >= 500 && p.at[1] <= 1500)),
  pin: pinned.pos('pin'),
  spread: (() => { const ps = f3.places().map((p) => p.at); let m = Infinity; for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) m = Math.min(m, Math.hypot(ps[i][0] - ps[j][0], ps[i][1] - ps[j][1])); return m > 30; })(),
  layers: new Network({ nodes: [{ id: 'a', layer: 0 }, { id: 'b', layer: 1 }, { id: 'c', layer: 1 }, { id: 'd', layer: 2 }], edges: [], rect: [100, 500, 800, 600], layout: 'layers' }).places().map((p) => p.at),
};

// ---- netMesh: the same seed the same mesh; its links a Gabriel graph (connected, planar); weights and tiers set
const M2 = netMesh(24, { rect: [100, 500, 880, 1000], seed: 5 }), M3 = netMesh(24, { rect: [100, 500, 880, 1000], seed: 6 });
const P = Object.fromEntries(M.nodes.map((n) => [n.id, n.near]));
const gabriel = M.edges.every((e) => { const a = P[e.from], b = P[e.to], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], r2 = ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) / 4; return M.nodes.every((n) => n.id === e.from || n.id === e.to || (n.near[0] - m[0]) ** 2 + (n.near[1] - m[1]) ** 2 >= r2); });
out.mesh = {
  same: JSON.stringify(M) === JSON.stringify(M2), differs: JSON.stringify(M) !== JSON.stringify(M3),
  n: M.nodes.length, gabriel, connected: f1.hops('r0').size,
  degree: [Math.min(...f1.places().map((p) => p.degree)) >= 1, Math.max(...f1.places().map((p) => p.degree)) <= 8],
  weights: M.edges.every((e) => e.weight > 0 && [1, 2, 3].includes(e.width)),
  inside: M.nodes.every((n) => n.near[0] >= 100 && n.near[0] <= 980 && n.near[1] >= 500 && n.near[1] <= 1500),
  small: [netMesh(0, { rect: RECT }).nodes.length, netMesh(1, { rect: RECT }).edges.length, netMesh(2, { rect: RECT }).edges.length, netMesh(NaN, { rect: RECT }).nodes.length],
};

// ---- edge cases: empty, unknown ids and loops, NaN weights, a single node
warns.length = 0;
const empty = new Network({ nodes: [], edges: [], rect: RECT });
out.empty = [run((c) => empty.draw(c, 3, { t0: 1 }))[0].length, empty.route('a', 'b'), empty.hops('a').size, empty.anchor('a', 0), empty.places().length, run((c) => empty.wave(c, 3, { from: 'a', at: 1 }))[0].length];
const odd = new Network({ nodes: [{ id: 'a', at: [200, 400] }, { id: 'b', at: [600, 400] }, { id: 'a', at: [900, 900] }], edges: [{ from: 'a', to: 'b', weight: NaN, width: NaN }, { from: 'a', to: 'zz' }, { from: 'b', to: 'b' }, { from: 'b', to: 'a', weight: 7 }], rect: RECT });
out.odd = { route: odd.route('a', 'b'), places: odd.places().length, warned: warns.filter((w) => /^Network: the edge/.test(w)).length, draws: run((c) => odd.draw(c, 3))[0].length > 0 };
warns.length = 0;
const one = new Network({ nodes: [{ id: 'solo' }], edges: [], rect: RECT });
out.one = { at: one.pos('solo').map((v) => v >= 0), route: one.route('solo', 'solo'), draws: run((c) => one.draw(c, 3))[0].length > 0 };
out.warns = warns;
out.motion = { hops: motion.filter((m) => m.via === 'network hop').length > 0, route: motion.some((m) => m.via === 'network route'), wave: motion.some((m) => m.via === 'network wave') };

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

test("routes: the shortest by weight and by hops, ties to the nodes listed first; breadth-first hop counts; direction kept", needs, () => {
  const { graph } = probe();
  assert.deepEqual(graph.given.map((g) => g[0]), ["A", "B", "C", "D", "E", "F"]);
  assert.deepEqual(graph.given[0], ["A", 150, 400, 3], "given places kept, A's three links");
  assert.deepEqual(graph.weight, { path: ["A", "B", "C", "D"], legs: [1, 1, 1], cost: 3, hops: 3 }, "three 1 ms links beat the 5 ms shortcut");
  assert.deepEqual(graph.hops, { path: ["A", "C", "D"], legs: [5, 1], cost: 6, hops: 2 }, "two hops; via C, listed before E");
  assert.deepEqual(graph.bfs, { A: 0, B: 1, C: 1, E: 1, D: 2 }, "F, unreachable, left out");
  assert.deepEqual(graph.none, [null, null, null]);
  assert.deepEqual(graph.self, { path: ["C"], legs: [], cost: 0, hops: 0 });
  assert.deepEqual(graph.directed, ["ABCD", null, "D"], "one way: nothing leads back from D");
});

test("a trip: each leg takes its weight's share of time, a dwell at each node, never past 640 px/s; given times kept; a rush warns", needs, () => {
  const { trip } = probe();
  assert.deepEqual(trip.leave, [10, 10.6, 11.2]);
  assert.deepEqual(trip.arrive, [10.5, 11.1, 11.7]);
  assert.equal(trip.ratio, 5, "a 5 ms leg takes five times a 1 ms one");
  assert.ok(trip.floor.every((v) => v <= 641 && v > 600), `short legs run at most 640 px/s (${trip.floor})`);
  assert.deepEqual(trip.given, [10, 13, true]);
  assert.equal(trip.rush, true);
  assert.deepEqual(trip.untimed, { route: { path: ["A", "B", "C", "D"], legs: [1, 1, 1], cost: 3, hops: 3 }, leave: [], arrive: [] });
  assert.equal(trip.defaultPer, 0.42, "by default the average leg takes 0.42 s");
});

test("the readout: hops and latency from the graph's weights, each landing hop rolling in; the packet's place", needs, () => {
  const { readout } = probe();
  assert.deepEqual(readout.before, [0, 0, -1, false, 0]);
  assert.deepEqual(readout.first, [0, 0, 0, false, 1], "under way, nothing landed yet");
  assert.deepEqual(readout.landed, [1, 1, 1, false, 1], "one hop landed, its 1 ms counted");
  assert.deepEqual(readout.done, [3, 3, 2, true, 1], "all three hops and 3 ms");
  assert.deepEqual(readout.midAt, [true, true], "between B and C on the second leg");
});

test("drawing: a pure function of t, a rebuilt network identical; nothing before its word; the route and the packet lit as they run", needs, () => {
  const { draw } = probe();
  assert.equal(draw.same, true);
  assert.equal(draw.rebuilt, true);
  assert.equal(draw.early, 0, "nothing before t0");
  assert.equal(draw.sweeps, true, "it sweeps in down the rect");
  assert.deepEqual(draw.widths, [5, 7, 10], "cables as wide as their tier (3, 5, 8 px) with their sheath");
  assert.equal(draw.travelEarly, 0, "nothing before the packet leaves");
  assert.deepEqual(draw.packet, [1, 0], "the packet rides while it is under way");
  assert.deepEqual(draw.litLegs, [1, 3]);
  assert.deepEqual(draw.chips, ["+1 ms", "+1 ms"], "each leg's latency typed where it lands, the one before giving way");
});

test("the wave: each node at its hop count, the last at far x step; nothing before its word or without one; it can give way", needs, () => {
  const { wave } = probe();
  assert.deepEqual(wave.end, [5.44, null, 5.44]);
  assert.equal(wave.early, 0);
  assert.equal(wave.none, 0);
  assert.equal(wave.numbers, "1112", "B, C, E at 1 and D at 2 (the source unnumbered)");
  assert.equal(wave.gone, 0, "faded once `until` has passed");
  assert.equal(wave.same, true);
});

test("names: placed where they have room, inside the safe area and above the captions, clear of every glyph and of each other", needs, () => {
  const { names } = probe();
  assert.equal(names.n, 2);
  assert.equal(names.inside, true);
  assert.equal(names.clear, true);
  assert.equal(names.apart, true);
  assert.equal(names.lit, "alpha", "the accent on the ids asked for");
  assert.deepEqual(names.early, [null, null], "typed from their word");
});

test("anchors: a node's centre and glyph size, the packet's place and heading while it runs, through a view or a camera at t", needs, () => {
  const { anchors } = probe();
  assert.deepEqual(anchors.node, [150, 400, 40, 0, true]);
  assert.equal(anchors.box, 52, "a switch's box: its full width");
  assert.deepEqual(anchors.zoomed, [310, 800, 80]);
  assert.equal(anchors.cam, 157, "a camera's toScreen is read at t");
  assert.deepEqual(anchors.shown, [false, true], "a node once draw() has swept it in");
  assert.deepEqual(anchors.packet, [true, true, 36, true, true]);
  assert.deepEqual(anchors.ends, [false, 150, false], "before it leaves, at its first node; after it lands, not shown");
  assert.deepEqual(anchors.none, [null, null]);
});

test("the force layout: baked once, the same seed the same picture, another seed another; inside its rect; pinned nodes stay", needs, () => {
  const { force } = probe();
  assert.equal(force.same, true);
  assert.equal(force.seeded, true);
  assert.equal(force.inside, true);
  assert.deepEqual(force.pin, [140, 560]);
  assert.equal(force.spread, true, "no two nodes on top of each other");
  assert.deepEqual(force.layers, [[500, 500], [300, 800], [700, 800], [500, 1100]], "layers: rows top to bottom, spread across");
});

test("netMesh: seeded; a Gabriel graph of its points, connected, a few links a router; latencies and tiers set; small counts", needs, () => {
  const { mesh } = probe();
  assert.equal(mesh.same, true);
  assert.equal(mesh.differs, true);
  assert.equal(mesh.n, 24);
  assert.equal(mesh.gabriel, true, "no third router inside the circle across a link");
  assert.equal(mesh.connected, 24, "every router reachable");
  assert.deepEqual(mesh.degree, [true, true]);
  assert.equal(mesh.weights, true);
  assert.equal(mesh.inside, true);
  assert.deepEqual(mesh.small, [0, 0, 1, 0]);
});

test("edge cases: empty, a repeated id, unknown ids and loops (warned, left out), NaN weights, a single node", needs, () => {
  const { empty, odd, one, warns, motion } = probe();
  assert.deepEqual(empty, [0, null, 0, null, 0, 0]);
  assert.deepEqual(odd.route, { path: ["a", "b"], legs: [1], cost: 1, hops: 1 }, "a NaN weight counts 1; the repeated link and id are dropped");
  assert.equal(odd.places, 2);
  assert.equal(odd.warned, 2, "the unknown id and the loop, once each");
  assert.equal(odd.draws, true);
  assert.deepEqual(one, { at: [true, true], route: { path: ["solo"], legs: [], cost: 0, hops: 0 }, draws: true });
  assert.deepEqual(warns, []);
  assert.deepEqual(motion, { hops: true, route: true, wave: true }, "each hop, the route and the wave logged as entrances");
});
