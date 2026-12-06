// The kit's circuits (graphics/circuits.ts): a die drawn as its floorplan (blocks, tiles, the I/O ring, the
// levels of detail a dive finds), a board drawn as its layout (buses escaping BGA balls at 0/45/90 degrees),
// the signals run along them, their names and dimensions, and the screen anchors a match cut opens on. The pure
// paths run here under bun against a Canvas2D stand-in (and a Path2D one) that records every mark with its
// colour, opacity and size, so a drawing can be compared call for call.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
import { octilinear, circuitSignal, circuitBus, circuitFrame, circuitMatch, circuitScreenRect, widthMark, ChipDie, chipLayout, Pcb } from './src/engine/graphics/circuits.ts';
import { Cam2D } from './src/engine/graphics/cam2d.ts';
import { swatch } from './src/engine/graphics/swatch.ts';
import { mix } from './src/engine/palette.ts';
import { EASE } from './src/engine/util.ts';

const r3 = (v) => Math.round(v * 1000) / 1000;
let calls = [];
class Path { constructor() { this.ops = []; } moveTo(x, y) { this.ops.push(['M', r3(x), r3(y)]); } lineTo(x, y) { this.ops.push(['L', r3(x), r3(y)]); } closePath() { this.ops.push(['Z']); } arc(x, y, r) { this.ops.push(['A', r3(x), r3(y), r3(r)]); } arcTo(x1, y1, x2, y2, r) { this.ops.push(['T', r3(x1), r3(y1), r3(r)]); } rect(x, y, w, h) { this.ops.push(['R', r3(x), r3(y), r3(w), r3(h)]); } }
globalThis.Path2D = Path;
class Ctx {
  constructor() { this.font = '10px "x"'; this.T = [1, 0, 0, 1, 0, 0]; this.stack = []; this.fillStyle = '#000'; this.strokeStyle = '#000'; this.lineWidth = 1; this.globalAlpha = 1; this.pts = 0; this.textAlign = 'left'; this.textBaseline = 'alphabetic'; this.lineCap = 'butt'; this.lineJoin = 'miter'; }
  measureText(s) { const px = parseFloat(/([\d.]+)px/.exec(this.font)[1]); return { width: Array.from(s).length * px * 0.55, fontBoundingBoxAscent: px * 0.8, fontBoundingBoxDescent: px * 0.2 }; }
  save() { this.stack.push([this.T.slice(), this.fillStyle, this.strokeStyle, this.lineWidth, this.globalAlpha]); }
  restore() { const s = this.stack.pop(); if (s) [this.T, this.fillStyle, this.strokeStyle, this.lineWidth, this.globalAlpha] = s; }
  translate(x, y) { const [a, b, c, d, e, f] = this.T; this.T = [a, b, c, d, e + a * x + c * y, f + b * x + d * y]; }
  scale(sx, sy) { const [a, b, c, d, e, f] = this.T; this.T = [a * sx, b * sx, c * sy, d * sy, e, f]; }
  rotate(r) { const [a, b, c, d, e, f] = this.T, cs = Math.cos(r), sn = Math.sin(r); this.T = [a * cs + c * sn, b * cs + d * sn, c * cs - a * sn, d * cs - b * sn, e, f]; }
  setTransform(a, b, c, d, e, f) { this.T = [a, b, c, d, e, f]; }
  getTransform() { const [a, b, c, d, e, f] = this.T; return { a, b, c, d, e, f }; }
  fillText(s, x, y) { calls.push(['text', s, r3(x), r3(y), this.fillStyle]); }
  strokeText(s) { calls.push(['halo', s]); }
  fillRect(x, y, w, h) { calls.push(['rect', r3(x), r3(y), r3(w), r3(h), this.fillStyle, r3(this.globalAlpha)]); }
  strokeRect() { calls.push(['srect', this.strokeStyle]); }
  fill(p) { calls.push(['fill', this.fillStyle, r3(this.globalAlpha), p && p.ops ? p.ops.length : this.pts, p && p.ops ? JSON.stringify(p.ops) : '']); }
  stroke(p) { calls.push(['stroke', this.strokeStyle, r3(this.lineWidth), r3(this.globalAlpha), p && p.ops ? p.ops.length : this.pts, p && p.ops ? JSON.stringify(p.ops) : '']); }
  beginPath() { this.pts = 0; } moveTo() { this.pts++; } lineTo() { this.pts++; } closePath() {} arc() { this.pts++; } rect() { this.pts++; } ellipse() { this.pts++; } arcTo() { this.pts++; }
  clip() {} roundRect() { this.pts++; } setLineDash() {} createLinearGradient() { return { addColorStop() {} }; } createRadialGradient() { return { addColorStop() {} }; }
  drawImage(img, x, y, w, h) { calls.push(['image', r3(x), r3(y), r3(w), r3(h)]); }
}
let canvases = 0;
globalThis.document = { createElement: () => { canvases++; return { getContext: () => new Ctx() }; } };
const warns = [];
console.warn = (m) => warns.push(String(m));
const take = () => { const k = calls; calls = []; return k; };
const out = {};

// ---- octilinear ----
const deg = (pts) => pts.slice(1).map((b, i) => { const a = pts[i]; return r3((((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI) + 360) % 45); });
const zig = octilinear([[0, 0], [10, 6], [3, 14], [20, 20]], { chamfer: 1.5 });
out.oct = {
  full: octilinear([[0, 0], [10, 6]]), capped: octilinear([[0, 0], [10, 6]], { chamfer: 2 }), down: octilinear([[0, 0], [10, 6]], { first: 'v' }),
  straight: octilinear([[0, 0], [5, 0], [9, 0]]), nan: octilinear([[0, 0], [NaN, 1], [5, 0]]), one: octilinear([[2, 3]]), none: octilinear([]),
  zigAngles: deg(zig), zigEnds: [zig[0], zig[zig.length - 1]],
};

// ---- chipLayout ----
const items = [{ id: 'cpu', kind: 'core', share: 4, repeat: [2, 2] }, { id: 'gpu', kind: 'core', share: 3 }, { id: 'npu', kind: 'npu', share: 1.5 }, { id: 'sys', kind: 'logic', share: 1 }, { id: 'slc', kind: 'sram', share: 2 }, { id: 'phy', kind: 'phy', share: 1, side: 'top' }, { id: 'pll', kind: 'analog', share: 0.5, side: 'top' }, { id: 'zero', kind: 'logic', share: 0 }, { id: 'bad', kind: 'logic', share: NaN }];
const lay = chipLayout([20, 16], items, { channel: 0 });
const m = 0.1 + 0.32 + 0.06, core = (20 - 2 * m) * (16 - 2 * m), total = 13;
const inter = (a, b) => Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]));
let overlap = 0;
for (let i = 0; i < lay.length; i++) for (let j = i + 1; j < lay.length; j++) overlap += inter(lay[i].rect, lay[j].rect);
out.layout = {
  ids: lay.map((b) => b.id), shareErr: Math.max(...lay.map((b) => Math.abs((b.rect[2] * b.rect[3]) / core - items.find((it) => it.id === b.id).share / total))),
  overlap: r3(overlap), inside: lay.every((b) => b.rect[0] >= m - 1e-9 && b.rect[1] >= m - 1e-9 && b.rect[0] + b.rect[2] <= 20 - m + 1e-9 && b.rect[1] + b.rect[3] <= 16 - m + 1e-9),
  topStrip: lay.filter((b) => b.id === 'phy' || b.id === 'pll').map((b) => r3(b.rect[1])), repeat: lay.find((b) => b.id === 'cpu').repeat,
  same: JSON.stringify(chipLayout([20, 16], items)) === JSON.stringify(chipLayout([20, 16], items)),
  empty: chipLayout([20, 16], []), allZero: chipLayout([20, 16], [{ id: 'a', kind: 'logic', share: 0 }]),
  single: chipLayout([10, 10], [{ id: 'a', kind: 'logic', share: 2 }], { channel: 0 }).map((b) => b.rect.map(r3)),
  nanSize: chipLayout([NaN, 5], [{ id: 'a', kind: 'logic', share: 1 }]).length,
};

// ---- the die ----
const blocks = [
  { id: 'gpc', kind: 'core', rect: [0.6, 0.6, 3.0, 2.6], repeat: [2, 2] }, { id: 'l2', kind: 'sram', rect: [3.8, 0.6, 2.6, 2.0] },
  { id: 'mc', kind: 'logic', rect: [0.6, 3.4, 4.0, 1.4] }, { id: 'pll', kind: 'analog', rect: [4.8, 3.4, 1.6, 1.4] }, { id: 'phy', kind: 'phy', rect: [3.8, 2.8, 2.6, 0.5] },
  { id: 'npu', kind: 'npu', rect: [0.6, 5.0, 5.8, 1.4] }, { id: 'oops', kind: 'logic', rect: [1, NaN, 2, 2] },
];
const mk = (o = {}) => new ChipDie({ size: [7, 7], blocks, at: [100, 200], scale: 10, seed: 3, ...o });
const die = mk();
const w0 = warns.length;
const at = (zoom, cx, cy) => { const c = new Ctx(); c.setTransform(zoom, 0, 0, zoom, 540 - cx * zoom, 960 - cy * zoom); return c; };
const drawn = (d, zoom, cx, cy, t = 5, o = {}) => { take(); d.draw(at(zoom, cx, cy), t, o); return take(); };
// (a surface's tone k: its ground mixed toward its type colour by palette.ts, in oklch)
const swI = swatch('ink'), tone = (k) => mix(swI.ground(1), swI.type(1), k);
// (a cell row's pitch is 0.05 mm: its cells fade in between 7 and 14 px of it on screen, so 140, 200 and 400 screen px a mm are before, during and after; tone 0.21 is a dense cell's)
const tile0 = die.block('gpc:0'), cx = tile0[0] + tile0[2] * 0.5, cy = tile0[1] + tile0[3] * 0.5;
const cellsAt = (ppmm) => { const k = drawn(die, ppmm / 10, cx, cy).filter((q) => q[0] === 'fill' && q[1] === tone(0.21)); return { n: k.length, alpha: [...new Set(k.map((q) => q[2]))] }; };
const wide = drawn(die, 0.5, 135, 235), again = drawn(die, 0.5, 135, 235);
const deepA = drawn(die, 40, cx, cy), elsewhere = drawn(die, 40, cx + 5, cy + 4), deepA2 = drawn(die, 40, cx, cy);
const fresh = mk(), deepFresh = drawn(fresh, 40, cx, cy);
out.die = {
  ids: die.ids, warned: warns.slice(w0).filter((w) => w.includes("'oops'")).length,
  block: die.block('l2'), missing: die.block('nope'), point: die.point('l2', [0, 1]), rect: die.rect, sheet: die.toSheet([1, 2]),
  pad: die.pad('top', 0.5), padY: r3(die.pad('top', 0.5)[1] - 200),
  route: die.route([die.pad('top', 0.2), 'mc', 'nope', 'pll']).map((p) => p.map(r3)),
  routeAngles: deg(die.route([die.pad('top', 0.2), 'mc', 'pll'])),
  wideSame: JSON.stringify(wide) === JSON.stringify(again), wideN: wide.length,
  deepSame: JSON.stringify(deepA) === JSON.stringify(deepA2) && JSON.stringify(deepA) === JSON.stringify(deepFresh), deepN: deepA.length, elsewhereDiffers: JSON.stringify(elsewhere) !== JSON.stringify(deepA),
  seeded: JSON.stringify(drawn(mk({ seed: 4 }), 40, cx, cy)) !== JSON.stringify(deepA),
  cells: { before: cellsAt(120), during: cellsAt(200), after: cellsAt(400) },
  offscreen: drawn(die, 1, -5000, -5000).length,
  hidden: drawn(die, 1, 135, 235, 0, { t0: 1 }).length, faded: drawn(die, 1, 135, 235, 5, { alpha: 0 }).length,
  empty: (() => { const d = new ChipDie({ size: [3, 3], blocks: [], at: [0, 0], scale: 10 }); take(); d.draw(at(1, 15, 15), 1); return { ids: d.ids, n: take().length > 0 }; })(),
  nanDie: (() => { const d = new ChipDie({ size: [NaN, 2], blocks: undefined, at: [NaN, 0], scale: NaN }); return { size: d.size, at: d.at, scale: d.scale }; })(),
};
const textsOf = (k) => k.filter((q) => q[0] === 'text').map((q) => q[1]);
take(); die.measure(at(1, 135, 235), 9, 1); out.die.measure = textsOf(take());
take(); die.measure(at(1, 135, 235), 9, 1, { id: 'gpc:1' }); out.die.measureTile = textsOf(take());
take(); die.measure(at(1, 135, 235), 0.5, 1); out.die.measureEarly = take().length;
take(); die.measure(at(1, 135, 235), 9, 1, { id: 'nope' }); out.die.measureMissing = take().length;
const lit = (t, id = 'gpc:1', t0 = 2, o) => { take(); die.light(at(1, 135, 235), t, id, t0, o); return take(); };
const accent = swI.accent(1);
out.die.light = {
  before: lit(1.9).length, undef: (() => { take(); die.light(at(1, 135, 235), 5, 'gpc:1', undefined); return take().length; })(), unknown: lit(5, 'nope').length,
  outline: lit(5).filter((q) => q[0] === 'stroke' && q[1] === accent).length, ringClosed: (() => { const s = lit(5).find((q) => q[0] === 'stroke'); return s ? s[4] : 0; })(),
  early: (() => { const s = lit(2.01).find((q) => q[0] === 'stroke'); return s ? s[4] : 0; })(), out: lit(9, 'gpc:1', 2, { until: 6 }).length,
};
const lens = (t, o = {}, id = 'gpc:1') => { take(); die.loupe(at(1, 135, 235), t, id, 2, { at: [700, 600], r: 150, lit: 2, ...o }); return take(); };
const c0 = canvases, open1 = lens(4), open2 = lens(4.5);
out.die.loupe = {
  before: lens(1.9).length, unknown: lens(4, {}, 'nope').length, nan: lens(4, { at: [NaN, 3] }).length, closed: lens(9, { until: 6 }).length,
  image: open1.filter((q) => q[0] === 'image'), outline: open1.filter((q) => q[0] === 'stroke' && q[1] === accent).length, glassOnce: canvases - c0,
  same: JSON.stringify(open2) === JSON.stringify(lens(4.5)), opening: lens(2.1).filter((q) => q[0] === 'image').map((q) => q[3]),
};
take(); die.name(at(1, 135, 235), 9, 'l2', 'L2 cache', 1); out.die.name = textsOf(take());
take(); die.name(at(1, 135, 235), 0.5, 'l2', 'L2 cache', 1); out.die.nameEarly = take().length;
take(); die.name(at(1, 135, 235), 9, 'l2', '', 1); out.die.nameEmpty = take().length;
// (a name that would sit in the caption band stands above it)
take(); die.name(at(1, 135, -400), 9, 'npu', 'NPU', 1); out.die.nameAbove = take().filter((q) => q[0] === 'text').map((q) => q[3]);

// ---- signals ----
const line = [[0, 0], [100, 0], [100, 100]];
const sig = (t, o) => { const c = new Ctx(); take(); const h = circuitSignal(c, line, t, 1, { dur: 1, ...o }); return { h: h && h.map(r3), n: take().length }; };
const c1 = new Ctx();
out.signal = {
  before: sig(0.99), start: sig(1), quarter: sig(1.25), mid: sig(1.5), end: sig(2), eased: sig(1.25, { ease: EASE.move }), cooled: sig(3), gone: sig(4, { until: 3 }),
  same: (() => { const once = () => { take(); circuitSignal(new Ctx(), line, 1.4, 1, { dur: 1 }); return JSON.stringify(take()); }; return once() === once(); })(),
  undef: circuitSignal(c1, line, 5, undefined), empty: circuitSignal(c1, [], 5, 1), single: circuitSignal(c1, [[3, 3]], 5, 1), nan: circuitSignal(c1, [[0, 0], [NaN, 5]], 5, 1), zero: circuitSignal(c1, [[2, 2], [2, 2]], 5, 1),
  bus: circuitBus(c1, [line, line.map(([x, y]) => [x + 10, y]), line.map(([x, y]) => [x + 20, y])], 1.05, 1, { stagger: 0.04, dur: 1 }).map((h) => (h ? 'on' : null)),
  busEmpty: circuitBus(c1, [], 5, 1), busUndef: circuitBus(c1, [line], 5, undefined),
};
take(); widthMark(new Ctx(), [0, 0], [0, 2], '90 µm', 0.5, 1); out.signal.widthEarly = take().length;
take(); widthMark(new Ctx(), [0, 0], [0, 2], '90 µm', 5, 1); out.signal.width = textsOf(take());

// ---- the board ----
const parts = [
  { id: 'M1', kind: 'bga', at: [20, 10], size: [14, 12], marking: ['MEM'] },
  { id: 'U1', kind: 'bga', at: [20, 45], size: [30, 30], die: { size: [12, 12], blocks: [{ id: 'core', kind: 'logic', rect: [1, 1, 10, 10] }] } },
  { id: 'M2', kind: 'bga', at: [50, 40], size: [12, 14] },
  { id: 'C1', kind: 'cap', at: [5, 30], array: [1, 4], gap: 1 },
  { id: 'L1', kind: 'choke', at: [50, 65] }, { id: 'Q1', kind: 'qfn', at: [50, 75], size: [5, 6] },
  { id: 'X9', kind: 'warp', at: [1, 1] }, { id: 'H1', kind: 'hole', at: [4, 4] },
];
const routes = [{ id: 'a', from: 'M1', to: 'U1', n: 8 }, { id: 'b', from: 'M2', to: 'U1', n: 6 }, { id: 'c', from: 'M1', to: 'NOPE' }, { id: 'one', from: 'M2', to: 'U1', n: 0, offset: -4 }];
const w1 = warns.length;
const pcb = new Pcb({ size: [70, 85], at: [0, 0], scale: 10, parts, routes, seed: 2 });
const balls = (id, pitch) => { const r = pcb.part(id).map((v) => v / 10), cols = Math.floor(r[2] / pitch - 1.5) + 1, rows = Math.floor(r[3] / pitch - 1.5) + 1; const x0 = r[0] + (r[2] - (cols - 1) * pitch) / 2, y0 = r[1] + (r[3] - (rows - 1) * pitch) / 2; return { x0, y0, cols, rows, pitch }; };
const onBall = (p, g) => { const i = (p[0] / 10 - g.x0) / g.pitch, j = (p[1] / 10 - g.y0) / g.pitch; return Math.abs(i - Math.round(i)) < 1e-6 && Math.abs(j - Math.round(j)) < 1e-6 && i > -0.5 && j > -0.5 && i < g.cols - 0.5 && j < g.rows - 0.5; };
const A = pcb.traces('a'), B = pcb.traces('b'), gM1 = balls('M1', 0.8), gU1 = balls('U1', 1.0), gM2 = balls('M2', 0.8);
// (the spacing of neighbouring traces where the bus crosses the gap's middle: a horizontal cut for a's vertical run)
const crossAt = (tr, y) => { for (let i = 1; i < tr.length; i++) { const p = tr[i - 1], q = tr[i]; if ((p[1] - y) * (q[1] - y) <= 0 && p[1] !== q[1]) return p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0]); } return NaN; };
const midY = (pcb.part('M1')[1] + pcb.part('M1')[3] + pcb.part('U1')[1]) / 2;
const xs = A.map((tr) => crossAt(tr, midY));
const segs = (trs) => trs.flatMap((tr) => tr.slice(1).map((q, i) => [tr[i], q]));
const crosses = (s, t) => { const d = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); const [p1, p2] = s, [p3, p4] = t; return d(p1, p2, p3) * d(p1, p2, p4) < -1e-9 && d(p3, p4, p1) * d(p3, p4, p2) < -1e-9; };
let crossing = 0;
const sa = A.map((tr) => segs([tr]));
for (let i = 0; i < sa.length; i++) for (let j = i + 1; j < sa.length; j++) for (const s of sa[i]) for (const t of sa[j]) if (crosses(s, t)) crossing++;
out.pcb = {
  warned: { part: warns.slice(w1).filter((w) => w.includes("'X9'")).length, route: warns.slice(w1).filter((w) => w.includes("route 'c'")).length },
  ids: ['M1', 'U1', 'C1', 'C2', 'C4', 'C5', 'X9'].map((id) => !!pcb.part(id)),
  counts: [A.length, B.length, pcb.traces('c').length, pcb.traces('one').length],
  angles: [...new Set([...A, ...B].flatMap(deg))], crossing,
  spacing: [...new Set(xs.slice(1).map((x, i) => r3(Math.abs(x - xs[i]) / 10)))],
  startsOnBalls: A.every((tr) => onBall(tr[0], gM1)) && B.every((tr) => onBall(tr[0], gM2)),
  endsOnBalls: A.every((tr) => onBall(tr[tr.length - 1], gU1)) && B.every((tr) => onBall(tr[tr.length - 1], gU1)),
  firstLegs: A.map((tr) => deg([tr[0], tr[1]])[0]),
  edge: pcb.edge('a').map(r3), edgeY: r3(pcb.edge('a')[1] - pcb.part('U1')[1]), edgeNone: pcb.edge('zz'),
  die: !!pcb.die('U1'), dieRect: pcb.die('U1').rect, noDie: pcb.die('M1'), rect: pcb.rect,
};
const board = (p, t, o) => { take(); p.draw(at(0.5, 350, 425), t, o); return take(); };
const b1 = board(pcb, 5), b2 = board(pcb, 5), b3 = board(new Pcb({ size: [70, 85], at: [0, 0], scale: 10, parts, routes, seed: 2 }), 5);
out.pcb.same = JSON.stringify(b1) === JSON.stringify(b2) && JSON.stringify(b1) === JSON.stringify(b3);
out.pcb.n = b1.length;
out.pcb.xray = board(pcb, 5, { xray: [{ id: 'M1', at: 4 }] }).length > b1.length;
out.pcb.hidden = board(pcb, 0.5, { t0: 1 }).length;
out.pcb.bare = (() => { const p = new Pcb({ size: undefined, at: [0, 0], scale: 1, parts: [] }); return { size: p.size, n: board(p, 1).length > 0 }; })();
take(); out.pcb.fillEarly = pcb.fill(at(0.5, 350, 425), 0.5, 'a', 1).every((h) => h === null) && take().filter((q) => q[0] === 'stroke').length === 0;
out.pcb.fillHeads = pcb.fill(at(0.5, 350, 425), 9, 'a', 1).length;
out.pcb.fillMissing = pcb.fill(at(0.5, 350, 425), 9, 'nope', 1).length;
take(); pcb.measure(at(0.5, 350, 425), 9, 'U1', 1); out.pcb.measure = textsOf(take());
take(); pcb.traceWidth(at(0.5, 350, 425), 9, 'a', 1); out.pcb.width = textsOf(take());
take(); pcb.name(at(0.5, 350, 425), 9, 'M1', 'memory', 1); out.pcb.name = textsOf(take());

// ---- frames and screen anchors ----
const fr = circuitFrame([100, 200, 400, 300], { fill: 1, at: [540, 800] });
const camF = new Cam2D([{ t: 0, ...fr }]), sr = circuitScreenRect(camF, 0, [100, 200, 400, 300]);
const block = die.block('gpc:1'), coin = [300, 640, 480, 0];
coin[3] = (480 * block[3]) / block[2];
const camM = new Cam2D([circuitMatch(2, block, coin), { t: 2 + 0.5 + 1.4, x: 540, y: 960, z: 1, move: 1.4 }]);
out.anchor = {
  frame: sr.map(r3), match: circuitScreenRect(camM, 2, block).map(r3), coin: coin.map(r3), after: circuitScreenRect(camM, 5, block).map(r3),
  part: circuitScreenRect(new Cam2D([circuitMatch(0, pcb.part('U1'), [100, 100, 600, 600])]), 0, pcb.part('U1')).map(r3),
  zeroW: circuitMatch(0, [0, 0, 0, 10], [0, 0, 100, 100]).z, nanW: circuitMatch(0, [0, 0, 10, 10], [0, 0, NaN, 100]).z,
};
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

test("octilinear: a turn between two points runs across (or down) then turns once, its corner cut at 45 degrees as far as the legs or the chamfer allow", needs, () => {
  const { oct } = probe();
  assert.deepEqual(oct.full, [[0, 0], [4, 0], [10, 6]]);
  assert.deepEqual(oct.capped, [[0, 0], [8, 0], [10, 2], [10, 6]]);
  assert.deepEqual(oct.down, [[0, 0], [6, 6], [10, 6]]);
  assert.deepEqual(oct.straight, [[0, 0], [9, 0]]);
  assert.deepEqual(oct.nan, [[0, 0], [5, 0]]);
  assert.deepEqual(oct.one, [[2, 3]]);
  assert.deepEqual(oct.none, []);
  assert.ok(oct.zigAngles.every((a) => a === 0 || a === 45), String(oct.zigAngles));
  assert.deepEqual(oct.zigEnds, [[0, 0], [20, 20]]);
});

test("chipLayout is value-true: each block's area is its share of the core, side items share a strip on their edge, nothing overlaps or leaves the ring", needs, () => {
  const { layout } = probe();
  assert.deepEqual([...layout.ids].sort(), ["cpu", "gpu", "npu", "phy", "pll", "slc", "sys"]);
  assert.ok(layout.shareErr < 1e-9, String(layout.shareErr));
  assert.equal(layout.overlap, 0);
  assert.ok(layout.inside);
  assert.deepEqual(layout.topStrip, [0.48, 0.48]);
  assert.deepEqual(layout.repeat, [2, 2]);
  assert.ok(layout.same);
  assert.deepEqual(layout.empty, []);
  assert.deepEqual(layout.allZero, []);
  assert.deepEqual(layout.single, [[0.48, 0.48, 9.04, 9.04]]);
  assert.equal(layout.nanSize, 1);
});

test("the die: its blocks, tiles and core parts by id, on the sheet to scale; a block without a rect is left out and reported", needs, () => {
  const { die } = probe();
  for (const id of ["gpc", "gpc:0", "gpc:3", "gpc:0/rf", "gpc:0/l1", "gpc:0/tc", "l2", "mc", "pll", "phy", "npu"]) assert.ok(die.ids.includes(id), id);
  assert.ok(!die.ids.includes("oops"));
  assert.equal(die.warned, 1);
  assert.deepEqual(die.block, [138, 206, 26, 20]);
  assert.equal(die.missing, null);
  assert.deepEqual(die.point, [138, 226]);
  assert.deepEqual(die.rect, [100, 200, 70, 70]);
  assert.deepEqual(die.sheet, [110, 220]);
  assert.ok(die.padY > 1 && die.padY < 4.2, String(die.padY));
  assert.ok(die.routeAngles.every((a) => a === 0 || a === 45), String(die.routeAngles));
  assert.equal(die.route[0][1], Math.round((200 + die.padY) * 1000) / 1000);
  assert.deepEqual(die.route[die.route.length - 1], [156, 241]);
  assert.deepEqual(die.empty, { ids: [], n: true });
  assert.deepEqual(die.nanDie, { size: [1, 1], at: [0, 0], scale: 1 });
});

test("the die is a pure function of the view: the same frame draws the same, tiles built for one view never change another, a seed changes it", needs, () => {
  const { die } = probe();
  assert.ok(die.wideSame);
  assert.ok(die.deepSame, "a deep view drawn again, after another view built its tiles, and on a fresh die is the same");
  assert.ok(die.elsewhereDiffers);
  assert.ok(die.seeded);
  assert.ok(die.wideN > 0 && die.deepN > 0);
  assert.equal(die.offscreen, 0);
  assert.equal(die.hidden, 0);
  assert.equal(die.faded, 0);
});

test("levels of detail fade in by their size on screen: standard cells are absent below 7 px a row, part-drawn between, in full from 14", needs, () => {
  const { die } = probe();
  assert.equal(die.cells.before.n, 0);
  assert.ok(die.cells.during.n > 0);
  // (smoothstep(7, 14, 10) for a 0.05 mm row at 200 px a mm)
  assert.deepEqual(die.cells.during.alpha, [0.394]);
  assert.ok(die.cells.after.n > 0);
  assert.deepEqual(die.cells.after.alpha, [1]);
});

test("the die's words: its true width in mm, a tile's to two decimals; a name on its block, lifted above the caption band; nothing before its word", needs, () => {
  const { die } = probe();
  assert.ok(die.measure.includes("7.0 mm") || die.measure.includes("7 mm"), String(die.measure));
  assert.ok(die.measureTile.includes("1.47 mm"), String(die.measureTile));
  assert.equal(die.measureEarly, 0);
  assert.equal(die.measureMissing, 0);
  assert.deepEqual(die.name, ["L2 cache"]);
  assert.equal(die.nameEarly, 0);
  assert.equal(die.nameEmpty, 0);
  assert.ok(die.nameAbove.length === 1 && die.nameAbove[0] < 1340 - 24, String(die.nameAbove));
});

test("a lit block: nothing before its word, for an unknown id or with no word; its outline draws round on its word and closes; it goes out after `until`", needs, () => {
  const { die } = probe();
  assert.equal(die.light.before, 0);
  assert.equal(die.light.undef, 0);
  assert.equal(die.light.unknown, 0);
  assert.equal(die.light.outline, 1);
  assert.equal(die.light.ringClosed, 5);
  assert.equal(die.light.early, 2);
  assert.equal(die.light.out, 0);
});

test("the loupe: nothing before its word, for an unknown block or a bad spot; its glass is drawn once and placed at its size, the lit block's outline in it; it closes after `until`", needs, () => {
  const { die } = probe();
  assert.equal(die.loupe.before, 0);
  assert.equal(die.loupe.unknown, 0);
  assert.equal(die.loupe.nan, 0);
  assert.equal(die.loupe.closed, 0);
  assert.deepEqual(die.loupe.image, [["image", 550, 450, 300, 300]]);
  assert.equal(die.loupe.outline, 1);
  assert.equal(die.loupe.glassOnce, 1);
  assert.ok(die.loupe.same);
  // (it opens from 60% of its size)
  assert.ok(die.loupe.opening[0] >= 180 && die.loupe.opening[0] < 300, String(die.loupe.opening));
});

test("signals: nothing before t0, the head at the path's start on it, running at one speed (a quarter of the path at a quarter of its time), at the end when it lands; a bus staggers its traces", needs, () => {
  const { signal } = probe();
  assert.deepEqual(signal.before, { h: null, n: 0 });
  assert.deepEqual(signal.start.h, [0, 0]);
  assert.deepEqual(signal.quarter.h, [50, 0]);
  assert.deepEqual(signal.eased.h, [6.25, 0]);
  assert.deepEqual(signal.mid.h, [100, 0]);
  assert.deepEqual(signal.end.h, [100, 100]);
  assert.ok(signal.cooled.n < signal.end.n, "the hot head goes out once it lands");
  assert.deepEqual(signal.gone, { h: null, n: 0 });
  assert.ok(signal.same);
  for (const k of ["undef", "empty", "single", "nan", "zero"]) assert.equal(signal[k], null, k);
  assert.deepEqual(signal.bus, ["on", "on", null]);
  assert.deepEqual(signal.busEmpty, []);
  assert.deepEqual(signal.busUndef, [null]);
  assert.equal(signal.widthEarly, 0);
  assert.deepEqual(signal.width, ["90 µm"]);
});

test("board buses: every trace runs from a ball of one BGA to a ball of the other at 0/45/90 degrees, at its pitch, crossing none of its neighbours", needs, () => {
  const { pcb } = probe();
  assert.equal(pcb.warned.part, 1);
  assert.equal(pcb.warned.route, 1);
  assert.deepEqual(pcb.ids, [true, true, true, true, true, false, false]);
  assert.deepEqual(pcb.counts, [8, 6, 0, 1]);
  assert.ok(pcb.angles.every((a) => a === 0 || a === 45), String(pcb.angles));
  assert.equal(pcb.crossing, 0);
  // (a bus leaves a 0.8 mm BGA two traces to a pair of balls: 0.4 mm apart)
  assert.deepEqual(pcb.spacing, [0.4]);
  assert.ok(pcb.startsOnBalls);
  assert.ok(pcb.endsOnBalls);
  assert.ok(pcb.firstLegs.every((a) => a === 0 || a === 45));
  assert.equal(pcb.edgeY, 0);
  assert.equal(pcb.edgeNone, null);
  assert.ok(pcb.die);
  assert.deepEqual(pcb.dieRect, [140, 390, 120, 120]);
  assert.equal(pcb.noDie, undefined);
  assert.deepEqual(pcb.rect, [0, 0, 700, 850]);
});

test("the board is a pure function of t: the same t draws the same, a rebuilt board is identical; an x-ray adds the footprint; nothing before its build", needs, () => {
  const { pcb } = probe();
  assert.ok(pcb.same);
  assert.ok(pcb.n > 0);
  assert.ok(pcb.xray);
  assert.equal(pcb.hidden, 0);
  assert.deepEqual(pcb.bare, { size: [100, 100], n: true });
  assert.ok(pcb.fillEarly);
  assert.equal(pcb.fillHeads, 8);
  assert.equal(pcb.fillMissing, 0);
  assert.deepEqual(pcb.measure, ["30 mm"]);
  assert.deepEqual(pcb.width, ["100 µm"]);
  assert.deepEqual(pcb.name, ["memory"]);
});

test("screen anchors: circuitFrame fills its width; circuitMatch opens the camera with a block exactly on the outgoing's screen rect, then its own framing", needs, () => {
  const { anchor } = probe();
  assert.deepEqual(anchor.frame.map(Math.round), [120, 485, 840, 630]);
  assert.deepEqual(anchor.match, anchor.coin);
  assert.notDeepEqual(anchor.after, anchor.coin);
  assert.deepEqual(anchor.part, [100, 100, 600, 600]);
  assert.equal(anchor.zeroW, 1);
  assert.equal(anchor.nanW, 1);
});
