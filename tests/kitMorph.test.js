// The kit's morph (graphics/morph.ts): one outline becoming another. Its outline sources (glyph contours through
// opentype, SVG path data, circles, rounded rects), the arc-length resampling, the start offset that fits best,
// pairing by area or place (outers with outers, holes with holes, a contour without a partner shrinking to its
// centroid or growing out of it, a word's letters merging into one shape), the two ways points travel, the
// tracks (fill mixed in linear RGB, width, corner rounding) and the timings. The pure paths run under bun
// against a Canvas2D stand-in, with the house faces read from disk for the glyph outlines.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");
// where the engine's page finds the house faces (fonts/<file>)
const FONTS = [path.join(ENGINE, "fonts")].map((p) => p.replace(/\\/g, "/"));

const PROBE = String.raw`
import fs from 'node:fs';
let calls = [];
class Path {
  constructor() { this.pts = []; this.subs = 0; }
  moveTo(x, y) { this.pts.push([x, y]); this.subs++; } lineTo(x, y) { this.pts.push([x, y]); } closePath() {}
}
globalThis.Path2D = Path;
class Ctx {
  constructor() { this.font = '10px "x"'; this.fillStyle = '#000'; this.strokeStyle = '#000'; this.lineWidth = 1; this.globalAlpha = 1; this.stack = []; this.lineJoin = 'miter'; }
  measureText(s) { const px = parseFloat(/([\d.]+)px/.exec(this.font)[1]); return { width: Array.from(s).length * px * 0.9, fontBoundingBoxAscent: px * 0.8, fontBoundingBoxDescent: px * 0.2 }; }
  save() { this.stack.push([this.fillStyle, this.strokeStyle, this.lineWidth, this.globalAlpha]); }
  restore() { const s = this.stack.pop(); if (s) [this.fillStyle, this.strokeStyle, this.lineWidth, this.globalAlpha] = s; }
  fill(p, rule) { calls.push(['fill', this.fillStyle, rule, p.pts.length, this.globalAlpha]); }
  stroke(p) { calls.push(['stroke', this.strokeStyle, Math.round(this.lineWidth * 1000) / 1000, p.pts.length]); }
}
globalThis.document = { createElement: () => ({ getContext: () => new Ctx() }), fonts: { add() {}, ready: Promise.resolve() } };
// the house faces, read from disk as the engine's page fetches them (a face not on disk is left empty: unparsed)
const DIRS = ${JSON.stringify(FONTS)};
globalThis.fetch = async (url) => {
  const rel = String(url).replace(/^fonts\//, ''), file = DIRS.map((d) => d + '/' + rel).find((f) => fs.existsSync(f));
  const buf = file ? fs.readFileSync(file) : Buffer.alloc(0);
  return { arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), json: async () => JSON.parse(buf.toString('utf8')) };
};
globalThis.FontFace = class { load() { return Promise.resolve(); } };
const { loadFonts, F } = await import('./src/engine/type.ts');
await loadFonts();
const { Morph, morphPath, MORPH, bezierEase, circlePts, rrectPts, svgPts, textOutline, morphColor, cornerPairs, alphaOutline, lookPixels } = await import('./src/engine/graphics/morph.ts');
const { EASE } = await import('./src/engine/motion.ts');

const r3 = (v) => Math.round(v * 1000) / 1000;
const area = (c) => { let a = 0; for (let i = 0; i < c.length; i++) { const p = c[i], q = c[(i + 1) % c.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const cen = (c) => [c.reduce((s, p) => s + p[0], 0) / c.length, c.reduce((s, p) => s + p[1], 0) / c.length];
const segs = (c) => c.map((p, i) => Math.hypot(c[(i + 1) % c.length][0] - p[0], c[(i + 1) % c.length][1] - p[1]));
const distToRect = ([x, y], [rx, ry, rw, rh]) => Math.min(Math.abs(x - rx), Math.abs(x - rx - rw), Math.abs(y - ry), Math.abs(y - ry - rh));
const out = {};

// ---- the sources
const ci = circlePts(300, 50, 50, 64)[0], sq = rrectPts(0, 0, 100, 100, 0)[0], rr = rrectPts(10, 20, 200, 100, 20, 12)[0];
let per = 0; for (const s of segs(rr)) per += s;
out.sources = {
  circle: [ci.length, r3(Math.max(...ci.map((p) => Math.abs(Math.hypot(p[0] - 300, p[1] - 50) - 50)))), ci[0].map(r3), area(ci) > 0],
  square: sq.map((p) => p.map(r3)),
  rrect: [rr.length, rr.every((p) => p[0] >= 10 - 1e-9 && p[0] <= 210 + 1e-9 && p[1] >= 20 - 1e-9 && p[1] <= 120 + 1e-9), r3(per), area(rr) > 0],
  rrectClamp: rrectPts(0, 0, 40, 10, 99, 4)[0].every((p) => p[1] >= -1e-9 && p[1] <= 10 + 1e-9),
  zero: [rrectPts(5, 5, 0, 0)[0].length, circlePts(0, 0, 0, 8)[0].every((p) => p[0] === 0 && Math.abs(p[1]) < 1e-12)],
};
const svgSquare = svgPts('M0 0 L100 0 L100 100 L0 100 Z'), rel = svgPts('m10 10 h50 v50 h-50 z'), packed = svgPts('M0,0L1e2,0 100-0 100 100-.5 100Z');
const arcs = svgPts('M0 0 A 50 50 0 1 1 100 0 A 50 50 0 1 1 0 0Z', { step: 4 })[0];
const cubic = svgPts('M0 0 C 0 100 100 100 100 0 Z', { step: 2 })[0], quad = svgPts('M0 0 Q 50 100 100 0 T 200 0 Z', { step: 2 })[0];
const two = svgPts('M0 0 h10 v10 h-10 z M20 0 h10 v10 h-10 z'), scaled = svgPts('M0 0 h10 v10 h-10 z', { scale: 3, at: [100, 200] })[0];
out.svg = {
  square: svgSquare.length === 1 && svgSquare[0].length >= 4 && svgSquare[0].every((p) => distToRect(p, [0, 0, 100, 100]) < 1e-9),
  rel: rel[0].every((p) => distToRect(p, [10, 10, 50, 50]) < 1e-9) && Math.min(...rel[0].map((p) => p[0])) === 10,
  packed: packed.length === 1 && Math.min(...packed[0].map((p) => p[0])) === -0.5 && Math.max(...packed[0].map((p) => p[0])) === 100,
  arcs: r3(Math.max(...arcs.map((p) => Math.abs(Math.hypot(p[0] - 50, p[1]) - 50)))),
  cubicPeak: r3(Math.max(...cubic.map((p) => p[1]))),
  quadPeaks: [r3(Math.max(...quad.map((p) => p[1]))), r3(Math.min(...quad.map((p) => p[1])))],
  two: two.length,
  scaled: [Math.min(...scaled.map((p) => p[0])), Math.max(...scaled.map((p) => p[1]))],
  bad: [svgPts('').length, svgPts('hello').length, svgPts('M 1 2').length],
};

// ---- resampling, the ends, the start that fits
const m = new Morph([sq], [ci], { n: 16 });
const a0 = m.at(0)[0], a1 = m.at(1)[0];
const ang = Math.atan2(a1[0][1] - 50, a1[0][0] - 300) * 180 / Math.PI;
out.ends = {
  n: [m.n, a0.length, a1.length, m.contours],
  onA: a0.every((p) => distToRect(p, [0, 0, 100, 100]) < 1e-9),
  onB: r3(Math.max(...a1.map((p) => Math.abs(Math.hypot(p[0] - 300, p[1] - 50) - 50)))),
  even: r3(Math.max(...segs(a0)) / Math.min(...segs(a0))),
  corner: a0[0].map(r3),
  // the square's first point is its top-left corner: the circle's point on its upper-left diagonal answers it
  cornerToDiagonal: Math.abs(ang - -135) < 360 / 16 + 1e-9,
  held: [JSON.stringify(m.at(-1)) === JSON.stringify(m.at(0)), JSON.stringify(m.at(2)) === JSON.stringify(m.at(1)), JSON.stringify(m.at(NaN)) === JSON.stringify(m.at(0))],
  same: JSON.stringify(new Morph([sq], [ci], { n: 16 }).at(0.37)) === JSON.stringify(m.at(0.37)),
  clampN: [new Morph([sq], [ci], { n: 2 }).n, new Morph([sq], [ci], { n: 99999 }).n, new Morph([sq], [ci], { n: NaN }).n],
};
// shapeIndex: a number starts b there (negative: backwards); reverse runs b the other way
const base = new Morph([sq], [ci], { n: 16, shapeIndex: 0 }).at(1)[0], five = new Morph([sq], [ci], { n: 16, shapeIndex: 5 }).at(1)[0], back = new Morph([sq], [ci], { n: 16, shapeIndex: -5 }).at(1)[0];
const rev = new Morph([sq], [ci], { n: 16, reverse: true });
out.index = {
  five: JSON.stringify(five[0]) === JSON.stringify(base[5]) && JSON.stringify(five[1]) === JSON.stringify(base[6]),
  back: JSON.stringify(back[0]) === JSON.stringify(base[11]) && JSON.stringify(back[1]) === JSON.stringify(base[10]),
  revOnB: r3(Math.max(...rev.at(1)[0].map((p) => Math.abs(Math.hypot(p[0] - 300, p[1] - 50) - 50)))),
  revRuns: Math.sign(area(rev.at(1)[0])) !== Math.sign(area(m.at(1)[0])),
};

// ---- pairing: by area, by place, holes with holes, the unpaired shrinking and growing, merging
const big = circlePts(0, 0, 100, 64)[0], small = circlePts(500, 0, 20, 64)[0];
const bySize = new Morph([big, small], [circlePts(800, 800, 10, 64)[0], circlePts(-800, 800, 90, 64)[0]], { n: 32 });
const bySizeEnd = bySize.at(1).map((c) => r3(Math.abs(area(c))));
const startBig = bySize.at(0).findIndex((c) => Math.abs(area(c)) > 20000);
const byPlace = new Morph([circlePts(0, 0, 10, 32)[0], circlePts(100, 0, 40, 32)[0]], [circlePts(1000, 0, 40, 32)[0], circlePts(1100, 0, 10, 32)[0]], { n: 32, map: 'position' });
const leftGoesLeft = byPlace.at(0).findIndex((c) => cen(c)[0] < 50);
const shrink = new Morph([big, small], [circlePts(0, 0, 50, 64)[0]], { n: 32 });
const lone = shrink.at(1).find((c) => r3(Math.abs(area(c))) === 0);
const grow = new Morph([big], [circlePts(0, 0, 50, 64)[0], circlePts(300, 300, 20, 64)[0]], { n: 32 });
const sprout = grow.at(0).find((c) => r3(Math.abs(area(c))) === 0);
const ring = [circlePts(0, 0, 100, 64)[0], circlePts(0, 0, 40, 64)[0]];
const disc = new Morph(ring, circlePts(0, 0, 80, 64), { n: 32 });
const holeAt = disc.at(0).map((c) => Math.sign(area(c))), holeEnd = disc.at(1).map((c) => r3(Math.abs(area(c))));
const letters = [rrectPts(0, 0, 40, 60)[0], rrectPts(50, 0, 40, 60)[0], rrectPts(100, 0, 40, 60)[0]];
const merged = new Morph(letters, circlePts(70, 30, 50, 64), { n: 32, map: 'merge' });
const mergedEnd = merged.at(1);
out.pairs = {
  bySize: [bySize.contours, bySizeEnd.filter((v) => v > 20000).length, r3(Math.abs(area(bySize.at(1)[startBig])) / (Math.PI * 90 * 90))],
  byPlace: byPlace.at(1)[leftGoesLeft] && cen(byPlace.at(1)[leftGoesLeft])[0] < 1050,
  shrinks: !!lone && lone.every((p) => Math.hypot(p[0] - 500, p[1]) < 1e-6),
  grows: !!sprout && sprout.every((p) => Math.hypot(p[0] - 300, p[1] - 300) < 1e-6),
  holes: [holeAt.filter((s) => s > 0).length, holeAt.filter((s) => s < 0).length, holeEnd.filter((v) => v === 0).length],
  merge: [merged.contours, mergedEnd.every((c) => r3(Math.max(...c.map((p) => Math.abs(Math.hypot(p[0] - 70, p[1] - 30) - 50)))) < 2)],
  empty: [new Morph([], [], {}).at(0.5).length, new Morph([], [circlePts(0, 0, 10, 8)[0]], {}).at(0)[0].every((p) => Math.hypot(p[0], p[1]) < 1e-9)],
  junk: new Morph([[[0, 0], [NaN, 1], [10, 0], [10, 10], [0, 10], [0, 0]]], [ci], { n: 8 }).at(0.5)[0].every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])),
  point: new Morph([[[5, 5], [5, 5]]], [ci], { n: 8 }).at(0)[0].every((p) => p[0] === 5 && p[1] === 5),
};

// ---- how points travel: a bar turned a quarter turn (shapeIndex 0 sends each point to its turned self) keeps
// its area turning about its centroid, and pinches to half when its points go straight
const bar = rrectPts(-100, -10, 200, 20)[0], up = [[10, -100], [10, 100], [-10, 100], [-10, -100]];
const mid = (type) => r3(Math.abs(area(new Morph([bar], [up], { n: 64, type, shapeIndex: 0 }).at(0.5)[0])));
out.travel = { linear: mid('linear'), rotational: mid('rotational'), area: r3(Math.abs(area(bar))) };

// ---- the tracks and timings
calls = [];
const ctx = new Ctx(), dm = new Morph([sq], [ci], { n: 16 });
dm.draw(ctx, 0, 1, { fill: ['ink', 'bone'], stroke: ['bone', 'signal'], width: [2, 6] });
dm.draw(ctx, 5, 1, { fill: ['ink', 'bone'], stroke: ['bone', 'signal'], width: [2, 6] });
dm.draw(ctx, 1.3, 1, { ...MORPH.place, fill: ['ink', 'bone'], stroke: ['bone', 'signal'], width: [2, 6] });
dm.draw(ctx, 9, undefined, { fill: ['ink', 'bone'] });
const drawn = calls;
// corners rounded by the radius track: a square's corner pulled in by about r (sqrt 2 - 1)
const corner = new Morph([sq], [rrectPts(0, 0, 100, 100, 0)[0]], { n: 256 }).path(1, { radius: 20 }).pts;
const pull = Math.min(...corner.map((p) => Math.hypot(p[0], p[1])));
const cut = MORPH.cut.ease, lay = MORPH.layout.ease, A = [sq], B = [ci];
out.tracks = {
  drawn,
  mix: [morphColor('#000000', '#FFFFFF', 0.5), morphColor('ink', 'bone', 0), morphColor('ink', 'bone', 1, 0.5), morphColor('nope', 'bone', 0)],
  corner: r3(pull / (20 * (Math.SQRT2 - 1))),
  presets: [MORPH.place.dur, MORPH.place.ease === EASE.move, MORPH.cut.dur, MORPH.layout.dur],
  cut: [0, 0.25, 0.5, 0.75, 1].map((x) => r3(cut(x))),
  layout: [r3(lay(0.5)), r3(lay(0.25) + lay(0.75))],
  monotone: Array.from({ length: 101 }, (_, i) => cut(i / 100)).every((v, i, a) => !i || v >= a[i - 1] - 1e-12),
  bezierEnds: [bezierEase(0.3, 0.1, 0.2, 1)(0), bezierEase(0.3, 0.1, 0.2, 1)(1), bezierEase(0.3, 0.1, 0.2, 1)(NaN)],
  progress: [dm.progress(0, 1), dm.progress(1.3, 1), dm.progress(9, 1), dm.progress(2, undefined), dm.progress(2, NaN)].map(r3),
  cached: [morphPath(A, B, 0.4, { n: 16 }).pts.length, JSON.stringify(morphPath(A, B, 0.4, { n: 16 }).pts) === JSON.stringify(m.path(0.4).pts), morphPath(A, B, 0.4, { n: 32 }).pts.length],
  box: dm.box(0).map(r3),
};

// ---- glyph outlines: a letter's counter is a contour of its own; the word's contours all on the page
if (fs.existsSync(DIRS[0] + '/Anybody-w1000-900.ttf')) {
const o = textOutline('O', F.grotesk(100, 900), 200, { x: 10, y: 300 });
const word = textOutline('Taiwan', F.grotesk(100, 900), 200, { x: 10, y: 300 });
const wm = new Morph(word, circlePts(300, 200, 120, 96), { n: 64, map: 'merge' });
out.glyphs = {
  o: [o.length, o.map((c) => Math.sign(area(c))).sort().join(',')],
  word: [word.length, word.every((c) => c.every((p) => Number.isFinite(p[0]) && p[1] <= 300 + 200 * 0.03 && p[1] > 300 - 200))],
  counters: wm.at(1).filter((c) => r3(Math.abs(area(c))) === 0).length,
  none: [textOutline('', F.grotesk(100, 900), 200).length, textOutline('x', F.grotesk(100, 900), 0).length],
};
}

// ---- a cut-out's own outline: a square with a square hole in it, plus a speck (dropped as too small)
const AW = 64, alpha = new Uint8ClampedArray(AW * AW * 4);
for (let y = 0; y < AW; y++) for (let x = 0; x < AW; x++) {
  const inSq = x >= 10 && x < 50 && y >= 10 && y < 50, hole = x >= 24 && x < 36 && y >= 24 && y < 36, speck = x >= 56 && x < 59 && y >= 56 && y < 59;
  alpha[(y * AW + x) * 4 + 3] = (inSq && !hole) || speck ? 255 : 0;
}
const traced = alphaOutline({ data: alpha, width: AW, height: AW }, { cell: 1 });
const bb = (c) => [Math.min(...c.map((p) => p[0])), Math.min(...c.map((p) => p[1])), Math.max(...c.map((p) => p[0])), Math.max(...c.map((p) => p[1]))].map((v) => Math.round(v));
const every = alphaOutline({ data: alpha, width: AW, height: AW }, { cell: 1, main: false, minArea: 0 });
out.alpha = {
  n: traced.length, outer: bb(traced[0]), hole: bb(traced[1]), signs: traced.map((c) => Math.sign(area(c))),
  // a straight edge simplified to its corners
  few: traced[0].length <= 8,
  all: every.length,
  none: alphaOutline({ data: new Uint8ClampedArray(16 * 4), width: 4, height: 4 }).length,
};

// ---- corner pairs: a square into a rotated, offset square keeps its 4 corners on the other's 4 (dense, aligned input)
const dense = (c, N) => new Morph([c], [c], { n: N, corners: false }).at(0)[0];
const sqA = dense(rrectPts(0, 0, 100, 100, 0)[0], 256), sqB = dense([[220, 10], [300, 30], [280, 110], [200, 90]], 256);
const cp = cornerPairs(sqA, sqB, 40);
const isCorner = (p, cs) => cs.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6);
out.corners = {
  n: cp && [cp[0].length, cp[1].length],
  hit: cp && cp[0].map((p, i) => [p, cp[1][i]]).filter(([p, q]) => isCorner(p, [[0, 0], [100, 0], [100, 100], [0, 100]]) && isCorner(q, [[220, 10], [300, 30], [280, 110], [200, 90]])).length,
  none: [cornerPairs(dense(circlePts(0, 0, 50, 64)[0], 256), sqB, 40), cornerPairs(sqA.slice(0, 4), sqB.slice(0, 4), 40), cornerPairs(sqA, sqB, 4)],
  // the same corner on both mid-way with corners on: a square into a square never rounds
  mid: (() => { const mm = new Morph([rrectPts(0, 0, 100, 100, 0)[0]], [[[200, 0], [300, 0], [300, 100], [200, 100]]], { n: 40 }).at(0.5)[0]; return mm.some((p) => Math.hypot(p[0] - 100, p[1]) < 1e-6) && mm.some((p) => Math.hypot(p[0] - 200, p[1] - 100) < 1e-6); })(),
};

// ---- sweep: with a sweep the left of the shapes is further on than the right mid-way; 0 and the ends are unchanged
const sw = new Morph([rrectPts(0, 0, 100, 100, 0)[0]], [rrectPts(0, 200, 100, 100, 0)[0]], { n: 32 });
const ys = (c, side) => c.filter((p) => (side ? p[0] > 90 : p[0] < 10)).map((p) => p[1]);
const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length;
const half = sw.at(0.5, 0.5)[0];
out.sweep = {
  leftAhead: mean(ys(half, 0)) > mean(ys(half, 1)) + 20,
  zero: JSON.stringify(sw.at(0.5, 0)) === JSON.stringify(sw.at(0.5)),
  ends: [JSON.stringify(sw.at(0, 0.5)) === JSON.stringify(sw.at(0)), JSON.stringify(sw.at(1, 0.5)) === JSON.stringify(sw.at(1))],
};

// ---- relooks on the cut's own pixels: its alpha kept; silhouette flat ink; negative inverted; ink two-tone, darkest share in ink; halftone dots
const LW = 32, pix = new Uint8ClampedArray(LW * LW * 4);
for (let i = 0; i < LW * LW; i++) { const x = i % LW, v = x < 16 ? 30 : 220; pix.set([v, v, v, x >= 4 && x < 28 ? 255 : 0], i * 4); }
const src = { data: pix, width: LW, height: LW };
const sil = lookPixels(src, 'silhouette', { ink: '#102030' }), neg = lookPixels(src, 'negative'), ink = lookPixels(src, 'ink', { ink: '#000000', paper: '#FFFFFF', share: 0.5 }), ht = lookPixels(src, 'halftone', { ink: '#000000', paper: '#FFFFFF', pitch: 4 });
const at = (a, x, y) => Array.from(a.slice((y * LW + x) * 4, (y * LW + x) * 4 + 4));
const meanL = (a, x0, x1) => { let s = 0, n = 0; for (let y = 0; y < LW; y++) for (let x = x0; x < x1; x++) { s += a[(y * LW + x) * 4]; n++; } return s / n; };
out.looks = {
  alphaKept: [sil, neg, ink, ht].every((a) => a.every((v, i) => i % 4 !== 3 || v === pix[i])),
  sil: at(sil, 10, 5), neg: at(neg, 10, 5).slice(0, 3),
  ink: [at(ink, 10, 5)[0], at(ink, 20, 5)[0]],
  // the dark half prints much denser dots than the light half
  ht: [Math.round(meanL(ht, 4, 16)), Math.round(meanL(ht, 16, 28))],
};
console.log(JSON.stringify(out));
`;

let probed = null;
function probe() {
  if (probed) return probed;
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  probed = JSON.parse(String(r.stdout).trim().split("\n").pop());
  return probed;
}
const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 150000 };

test("sources: a circle from its top, clockwise, on its radius; a rounded rect inside its rect with a true perimeter; zero sizes hold", needs, () => {
  const { sources } = probe();
  assert.deepEqual(sources.circle, [64, 0, [300, 0], true]);
  assert.deepEqual(sources.square, [[0, 0], [100, 0], [100, 100], [0, 100]]);
  assert.equal(sources.rrect[0], 4 * 13);
  assert.equal(sources.rrect[1], true);
  assert.ok(Math.abs(sources.rrect[2] - (600 - (8 - 2 * Math.PI) * 20)) < 1, `perimeter ${sources.rrect[2]}`);
  assert.equal(sources.rrect[3], true, "clockwise on screen");
  assert.equal(sources.rrectClamp, true, "a radius past half the short side is clamped");
  assert.deepEqual(sources.zero, [4, true]);
});

test("svgPts: absolute and relative commands, packed numbers, arcs, curves flattened, several subpaths, scale; nothing from junk", needs, () => {
  const { svg } = probe();
  assert.equal(svg.square, true);
  assert.equal(svg.rel, true);
  assert.equal(svg.packed, true, "1e2, 100-0, -.5 read as numbers");
  assert.ok(svg.arcs < 0.5, `two arcs make the circle (off by ${svg.arcs})`);
  assert.ok(Math.abs(svg.cubicPeak - 75) < 0.5, `a cubic's peak at 3/4 of its control height (${svg.cubicPeak})`);
  assert.ok(Math.abs(svg.quadPeaks[0] - 50) < 0.5 && Math.abs(svg.quadPeaks[1] + 50) < 0.5, `T reflects the control point (${svg.quadPeaks})`);
  assert.equal(svg.two, 2);
  assert.deepEqual(svg.scaled, [100, 230]);
  assert.deepEqual(svg.bad, [0, 0, 0]);
});

test("resampling and the ends: n points by arc length, k 0 on a and 1 on b, held outside 0..1, the same twice, the start that fits", needs, () => {
  const { ends } = probe();
  assert.deepEqual(ends.n, [16, 16, 16, 1]);
  assert.equal(ends.onA, true);
  assert.equal(ends.onB, 0);
  assert.ok(ends.even < 1.001, `evenly spaced along the square (${ends.even})`);
  assert.deepEqual(ends.corner, [0, 0]);
  assert.equal(ends.cornerToDiagonal, true, "the corner travels to the circle's point on its diagonal, not across it");
  assert.deepEqual(ends.held, [true, true, true]);
  assert.equal(ends.same, true);
  assert.deepEqual(ends.clampN, [8, 1024, 128]);
});

test("shapeIndex and reverse: a number starts b there, a negative one runs it backwards; reverse lands on b the other way round", needs, () => {
  const { index } = probe();
  assert.equal(index.five, true);
  assert.equal(index.back, true);
  assert.equal(index.revOnB, 0);
  assert.equal(index.revRuns, true);
});

test("pairing: largest with largest, or by place; holes with holes; the unpaired shrink to and grow from their centroid; letters merge", needs, () => {
  const { pairs } = probe();
  assert.deepEqual(pairs.bySize.slice(0, 2), [2, 1]);
  assert.ok(Math.abs(pairs.bySize[2] - 1) < 0.01, "the big circle becomes the big one");
  assert.equal(pairs.byPlace, true, "the left one goes to the left one");
  assert.equal(pairs.shrinks, true);
  assert.equal(pairs.grows, true);
  assert.deepEqual(pairs.holes, [1, 1, 1], "an outer clockwise, its hole anticlockwise, the hole closing into the disc");
  assert.deepEqual(pairs.merge, [3, true]);
  assert.deepEqual(pairs.empty, [0, true]);
  assert.equal(pairs.junk, true, "points that are not numbers are dropped");
  assert.equal(pairs.point, true, "a contour with no length is its point, n times");
});

test("travel: a bar turned a quarter turn keeps its area with the rotational type; straight lines pinch it to half on the way", needs, () => {
  const { travel } = probe();
  assert.ok(Math.abs(travel.rotational / travel.area - 1) < 0.02, `rotational keeps the bar (${travel.rotational} of ${travel.area})`);
  assert.ok(Math.abs(travel.linear / travel.area - 0.5) < 0.02, `linear pinches it (${travel.linear})`);
});

test("tracks and timings: fill and stroke mixed in linear RGB, width lerped, rounding, the presets and their curves", needs, () => {
  const { tracks } = probe();
  const [beforeFill, beforeStroke, afterFill, afterStroke, midFill, midStroke, noWord] = tracks.drawn;
  assert.deepEqual(beforeFill.slice(0, 3), ["fill", "rgba(10,10,11,1)", "nonzero"]);
  assert.deepEqual(beforeStroke.slice(0, 3), ["stroke", "rgba(216,220,211,1)", 2]);
  assert.deepEqual(afterFill.slice(0, 2), ["fill", "rgba(216,220,211,1)"]);
  assert.deepEqual(afterStroke.slice(0, 3), ["stroke", "rgba(255,77,18,1)", 6]);
  assert.ok(midStroke[2] > 2 && midStroke[2] < 6, "the width between its ends mid-way");
  assert.notEqual(midFill[1], beforeFill[1]);
  assert.deepEqual(noWord.slice(0, 2), ["fill", "rgba(10,10,11,1)"], "without a word it stays a");
  assert.deepEqual(tracks.mix, ["rgba(188,188,188,1)", "rgba(10,10,11,1)", "rgba(216,220,211,0.5)", "rgba(216,220,211,1)"]);
  assert.ok(Math.abs(tracks.corner - 1) < 0.15, `a corner pulled in by r(sqrt 2 - 1) (x${tracks.corner})`);
  assert.deepEqual(tracks.presets, [0.6, true, 0.33, 0.77]);
  assert.deepEqual(tracks.cut, [0, 0.04, 0.173, 0.435, 1]);
  assert.deepEqual(tracks.layout, [0.5, 1]);
  assert.equal(tracks.monotone, true);
  assert.deepEqual(tracks.bezierEnds, [0, 1, 0]);
  assert.deepEqual(tracks.progress, [0, 0.5, 1, 0, 0]);
  assert.deepEqual(tracks.cached, [16, true, 32], "the same outlines and options: the same correspondence; other options: another");
  assert.deepEqual(tracks.box, [0, 0, 100, 100]);
});

test("glyph outlines: a counter is its own contour, the word sits on its baseline, its counters close as it merges; nothing for no text", needs, () => {
  const { glyphs } = probe();
  assert.deepEqual(glyphs.o, [2, "-1,1"]);
  assert.ok(glyphs.word[0] >= 8, `six letters and the a's counters (${glyphs.word[0]})`);
  assert.equal(glyphs.word[1], true);
  assert.equal(glyphs.counters, 2);
  assert.deepEqual(glyphs.none, [0, 0]);
});

test("alphaOutline: a cut-out's largest piece first with its hole, on its edges, straight runs simplified; specks dropped; nothing from no alpha", needs, () => {
  const { alpha } = probe();
  assert.equal(alpha.n, 2, "the square and its hole; the speck dropped");
  assert.deepEqual(alpha.outer, [10, 10, 50, 50]);
  assert.deepEqual(alpha.hole, [24, 24, 36, 36]);
  assert.equal(alpha.signs[0] !== alpha.signs[1], true, "the hole runs the other way");
  assert.equal(alpha.few, true, "a straight edge keeps only its ends");
  assert.equal(alpha.all, 3, "main: false, minArea 0 keeps the speck");
  assert.equal(alpha.none, 0);
});

test("cornerPairs: a square's four corners land on a turned square's four; no pairs from a circle, short input or too few points; a square morph keeps its corners mid-way", needs, () => {
  const { corners } = probe();
  assert.deepEqual(corners.n, [40, 40]);
  assert.equal(corners.hit, 4);
  assert.deepEqual(corners.none, [null, null, null]);
  assert.equal(corners.mid, true);
});

test("sweep: the left of the shapes runs ahead of the right mid-way; sweep 0 and the ends are unchanged", needs, () => {
  const { sweep } = probe();
  assert.equal(sweep.leftAhead, true);
  assert.equal(sweep.zero, true);
  assert.deepEqual(sweep.ends, [true, true]);
});

test("lookPixels: every look keeps the cut's alpha; silhouette is flat ink, negative inverts, ink splits at its share, halftone darker where the subject is", needs, () => {
  const { looks } = probe();
  assert.equal(looks.alphaKept, true);
  assert.deepEqual(looks.sil, [16, 32, 48, 255]);
  assert.deepEqual(looks.neg, [225, 225, 225]);
  assert.deepEqual(looks.ink, [0, 255]);
  assert.ok(looks.ht[0] < looks.ht[1] - 60, `dense dots on the dark half (${looks.ht})`);
});
