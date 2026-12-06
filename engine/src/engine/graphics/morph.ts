// Morph: one outline becomes the next medium's. The word turns into the thing it names, a cut-out's outline
// (alphaOutline) into the figure it is built for, a card into the panel it opens, a dot into the mark: "A IS B", one object kept across the
// change instead of two pictures crossfaded. Outlines are lists of closed contours (screen or sheet px) from
// glyphs (textOutline, opentype through type.ts), SVG path data (svgPts) or primitives (circlePts, rrectPts).
// Each contour is resampled to n points by arc length; contours pair by area (or place), outer with outer and
// hole with hole, and a contour left without a partner shrinks to its own centroid (or grows out of it); each
// pair starts on the offset that fits best (GSAP's shapeIndex), so the shape never crosses over itself on the
// way, and its sharp corners are matched first (cornerPairs), so it never goes blobby mid-way. Points travel straight, or turn about the pair's centroid (GSAP's rotational type), on the motion
// tokens; the fill colour (mixed in linear RGB), the stroke's width and the corners' rounding are tracks of
// the same progress. The correspondence is built once (Morph); a frame only interpolates and draws.
//
//   const m = new Morph(alphaOutline(mediaCanvas(cut)).map((c) => c.map((p) => toScreen(cut, view, p))), textOutline('93', TYPE.claim, 620, { x, y }), { n: 320, map: 'merge' });   // once, in init()
//   m.draw(ctx, tf, said('ninety'), { ...MORPH.place, fill: ['ink2', 'signal'], stroke: ['bone', 'bone'], width: [2, 3] });
//   const path = morphPath(textOutline('chip', F.grotesk(100, 900), 220, { x: 120, y: 900 }), circlePts(540, 820, 160), k);
import { textPathCommands } from '../type';
import { hexToLinear, clamp, lerp } from '../util';
import { EASE } from '../motion';
import { HEX } from '../palette';
import { logEnter } from '../motionlog';

/** A point of an outline, px. */
export type MorphPt = [number, number];
/** An outline: its closed contours (holes included: a letter's counter is a contour inside its body). */
export type MorphOutline = MorphPt[][];

/** How two outlines' contours find their partners (MorphOpts.map). */
export type MorphMap = 'size' | 'position' | 'merge';

/** How a morph is built (Morph, morphPath). */
export interface MorphOpts {
  /** Points per contour after resampling by arc length (default 128; 32-512). */
  n?: number;
  /**
   * How contours pair, outers with outers and holes with holes: 'size' (default) the largest with the largest,
   * 'position' each with the one at the nearest place in its own outline's box (left letter to left island),
   * 'merge' as 'position', but a contour left over merges into its nearest partner instead of shrinking (the
   * letters of a word all gathering into one shape; a shape splitting into several).
   */
  map?: MorphMap;
  /** How a point travels: 'linear' (default) straight; 'rotational' turning about its pair's centroid (no collapse through the middle when the shape turns). */
  type?: 'linear' | 'rotational';
  /** The start offset on each pair's b contour (a number for all, or one per pair; negative runs it backwards), or 'auto' (default): the offset that fits best. */
  shapeIndex?: number | number[] | 'auto';
  /** Match b's contours the other way round (the shape turns over, a mirror path, instead of turning). */
  reverse?: boolean;
  /**
   * Pair corner with corner (default true): each pair's sharp turns (over about 35 degrees) are matched to the
   * other's near the same place on the way round, and both contours resampled between those anchors, so a corner
   * travels to a corner and the mid-shape keeps its corners instead of averaging them into a blob. false: arc
   * length only.
   */
  corners?: boolean;
}

/** How Morph.draw paints it. Colours are palette roles ('bone', 'signal') or '#RRGGBB'. */
export interface MorphDrawOpts {
  /** Seconds (default 0.6) and the curve of 0..1 (default EASE.move): MORPH's presets give both. */
  dur?: number;
  ease?: (x: number) => number;
  /** Fill colour at a and at b, mixed in linear RGB; no fill without it. */
  fill?: [string, string];
  /** Fill opacity at a and at b (default [1, 1]). */
  fillAlpha?: [number, number];
  /** Stroke colour at a and at b, mixed in linear RGB; no stroke without it. */
  stroke?: [string, string];
  /** Stroke width at a and at b, px of the drawing (default [3, 3]). */
  width?: [number, number];
  /** Corner rounding at a and at b, px (default [0, 0]): straight edges stay straight, a right angle rounds to about this radius. */
  radius?: [number, number];
  /** Opacity of the whole (default 1). */
  alpha?: number;
  /**
   * A sweep across the shapes (0..0.9, default 0: every point together): each point leaves by its place from left
   * to right, so mid-way the left part is already the new shape and the right still the old one, both readable,
   * never one blob averaging the two (0.5 for two shapes of different kinds: an animal into a figure).
   */
  sweep?: number;
}

/** A cubic-bezier curve of 0..1 (CSS cubic-bezier(x1, y1, x2, y2)): Newton steps, then bisection where they stall. @internal */
export function bezierEase(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (s: number) => ((ax * s + bx) * s + cx) * s, Y = (s: number) => ((ay * s + by) * s + cy) * s, dX = (s: number) => (3 * ax * s + 2 * bx) * s + cx;
  return (x: number) => {
    if (!(x > 0)) return 0;
    if (x >= 1) return 1;
    let s = x;
    for (let i = 0; i < 8; i++) {
      const e = X(s) - x, d = dX(s);
      if (Math.abs(e) < 1e-7) return Y(s);
      if (Math.abs(d) < 1e-6) break;
      s -= e / d;
    }
    let lo = 0, hi = 1;
    s = x;
    for (let i = 0; i < 40; i++) {
      const v = X(s);
      if (Math.abs(v - x) < 1e-7) break;
      if (v < x) lo = s; else hi = s;
      s = (lo + hi) / 2;
    }
    return Y(s);
  };
}

/**
 * The morph's timings, from the films (spread one into Morph.draw: `{ ...MORPH.place, fill }`). Retype the label
 * about 0.3 s before the morph starts, so the word says what the shape is about to become. Type inside the shape leaves
 * 4 frames before the morph starts and enters 4 frames after it lands: glyphs bent with the outline read as broken.
 */
export const MORPH = {
  /** A shape changing in place: 0.6 s on EASE.move. */
  place: { dur: 0.6, ease: EASE.move },
  /** Landing with velocity into a cut: 0.33 s accelerating in (bezier(0.55, 0, 0.9, 0.55), Tessel's MORPH). */
  cut: { dur: 0.33, ease: bezierEase(0.55, 0, 0.9, 0.55) },
  /** A logo or a container becoming a layout: 0.77 s on an expo in-out (bezier(0.87, 0, 0.13, 1)). */
  layout: { dur: 0.77, ease: bezierEase(0.87, 0, 0.13, 1) },
} as const;

// ---- outline sources ----

/** A circle as one contour of `n` points (default 96), from its top, clockwise on screen. */
export function circlePts(cx: number, cy: number, r: number, n = 96): MorphOutline {
  const k = Math.max(3, Math.floor(n)), R = Math.max(0, r), out: MorphPt[] = [];
  for (let i = 0; i < k; i++) { const a = -Math.PI / 2 + (i / k) * Math.PI * 2; out.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R]); }
  return [out];
}

/** A rounded rectangle [x, y, w, h] with corners of radius `r` (clamped to half its short side) as one contour, from its top edge's left end, clockwise on screen; `n` points on each corner (default 12). */
export function rrectPts(x: number, y: number, w: number, h: number, r = 0, n = 12): MorphOutline {
  const W0 = Math.max(0, w), H0 = Math.max(0, h), R = clamp(r, 0, Math.min(W0, H0) / 2), k = Math.max(1, Math.floor(n)), out: MorphPt[] = [];
  if (!(R > 0)) return [[[x, y], [x + W0, y], [x + W0, y + H0], [x, y + H0]]];
  const corner = (cx: number, cy: number, a0: number) => {
    for (let i = 0; i <= k; i++) { const a = a0 + (i / k) * (Math.PI / 2); out.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R]); }
  };
  corner(x + W0 - R, y + R, -Math.PI / 2);
  corner(x + W0 - R, y + H0 - R, 0);
  corner(x + R, y + H0 - R, Math.PI / 2);
  corner(x + R, y + R, Math.PI);
  // (from the top edge's left end: the last corner's end, moved to the front)
  const last = out.pop()!;
  return [[last, ...out]];
}

/** A path command, absolute (opentype's, and svgPts' once parsed). */
type Cmd = { type: 'M'; x: number; y: number } | { type: 'L'; x: number; y: number } | { type: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number } | { type: 'Q'; x1: number; y1: number; x: number; y: number } | { type: 'Z' };

/** Commands flattened to contours: curves cut into chords about `step` px long (at least 2, at most 96 each). */
function contoursOf(cmds: Cmd[], step: number): MorphOutline {
  const out: MorphOutline = [];
  let cur: MorphPt[] = [], at: MorphPt = [0, 0];
  const st = Math.max(0.25, step);
  const close = () => { if (cur.length >= 2) out.push(cur); cur = []; };
  const pieces = (len: number) => clamp(Math.ceil(len / st), 2, 96);
  for (const c of cmds) {
    if (c.type === 'M') { close(); at = [c.x, c.y]; cur = [at]; continue; }
    if (c.type === 'Z') { close(); continue; }
    if (!cur.length) cur = [at];
    if (c.type === 'L') { at = [c.x, c.y]; cur.push(at); continue; }
    if (c.type === 'Q') {
      const p0 = at, len = Math.hypot(c.x1 - p0[0], c.y1 - p0[1]) + Math.hypot(c.x - c.x1, c.y - c.y1), m = pieces(len);
      for (let i = 1; i <= m; i++) { const s = i / m, u = 1 - s; cur.push([u * u * p0[0] + 2 * u * s * c.x1 + s * s * c.x, u * u * p0[1] + 2 * u * s * c.y1 + s * s * c.y]); }
      at = [c.x, c.y];
      continue;
    }
    const p0 = at, len = Math.hypot(c.x1 - p0[0], c.y1 - p0[1]) + Math.hypot(c.x2 - c.x1, c.y2 - c.y1) + Math.hypot(c.x - c.x2, c.y - c.y2), m = pieces(len);
    for (let i = 1; i <= m; i++) {
      const s = i / m, u = 1 - s, a = u * u * u, b = 3 * u * u * s, d = 3 * u * s * s, e = s * s * s;
      cur.push([a * p0[0] + b * c.x1 + d * c.x2 + e * c.x, a * p0[1] + b * c.y1 + d * c.y2 + e * c.y]);
    }
    at = [c.x, c.y];
  }
  close();
  return out;
}

/** SVG's arc (endpoint form) as cubic commands (the centre form of SVG 1.1 F.6.5, cut into quarter turns at most). */
function arcCmds(x0: number, y0: number, rx: number, ry: number, rot: number, large: boolean, sweep: boolean, x: number, y: number): Cmd[] {
  if (x0 === x && y0 === y) return [];
  rx = Math.abs(rx); ry = Math.abs(ry);
  if (!rx || !ry) return [{ type: 'L', x, y }];
  const phi = (rot * Math.PI) / 180, cs = Math.cos(phi), sn = Math.sin(phi);
  const dx = (x0 - x) / 2, dy = (y0 - y) / 2, x1 = cs * dx + sn * dy, y1 = -sn * dx + cs * dy;
  const lam = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1, den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  const co = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / Math.max(den, 1e-12)));
  const cx1 = (co * rx * y1) / ry, cy1 = (-co * ry * x1) / rx;
  const cx = cs * cx1 - sn * cy1 + (x0 + x) / 2, cy = sn * cx1 + cs * cy1 + (y0 + y) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const t1 = ang(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let dt = ang((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
  if (!sweep && dt > 0) dt -= Math.PI * 2;
  if (sweep && dt < 0) dt += Math.PI * 2;
  const segs = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-9)), d = dt / segs, k = (4 / 3) * Math.tan(d / 4);
  const pt = (a: number): MorphPt => [cx + rx * Math.cos(a) * cs - ry * Math.sin(a) * sn, cy + rx * Math.cos(a) * sn + ry * Math.sin(a) * cs];
  const tan = (a: number): MorphPt => [-rx * Math.sin(a) * cs - ry * Math.cos(a) * sn, -rx * Math.sin(a) * sn + ry * Math.cos(a) * cs];
  const out: Cmd[] = [];
  for (let i = 0; i < segs; i++) {
    const a0 = t1 + i * d, a1 = a0 + d, p0 = pt(a0), p1 = pt(a1), d0 = tan(a0), d1 = tan(a1);
    out.push({ type: 'C', x1: p0[0] + k * d0[0], y1: p0[1] + k * d0[1], x2: p1[0] - k * d1[0], y2: p1[1] - k * d1[1], x: i === segs - 1 ? x : p1[0], y: i === segs - 1 ? y : p1[1] });
  }
  return out;
}

/**
 * The contours of SVG path data (M L H V C S Q T A Z, absolute and relative), curves flattened into chords about
 * `step` px long (default 3), each subpath a contour (open ones are closed). `scale` and `at` place it: a point
 * (x, y) of the data lands at at + scale * (x, y) (default scale 1, at [0, 0]).
 */
export function svgPts(d: string, o: { step?: number; scale?: number; at?: MorphPt } = {}): MorphOutline {
  const toks = String(d ?? '').match(/[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? [];
  const cmds: Cmd[] = [];
  let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, lc: MorphPt | null = null, lq: MorphPt | null = null;
  const num = () => { const v = Number(toks[i++]); return Number.isFinite(v) ? v : 0; };
  const isNum = (s: string | undefined) => s !== undefined && !/^[A-Za-z]$/.test(s);
  while (i < toks.length) {
    if (!isNum(toks[i])) cmd = toks[i++]!;
    else if (!cmd) { i++; continue; }
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), ox = rel ? x : 0, oy = rel ? y : 0;
    if (C === 'Z') { cmds.push({ type: 'Z' }); x = sx; y = sy; lc = lq = null; continue; }
    if (!isNum(toks[i])) continue;
    if (C === 'M') { x = ox + num(); y = oy + num(); sx = x; sy = y; cmds.push({ type: 'M', x, y }); cmd = rel ? 'l' : 'L'; lc = lq = null; continue; }
    if (C === 'L') { x = ox + num(); y = oy + num(); cmds.push({ type: 'L', x, y }); lc = lq = null; continue; }
    if (C === 'H') { x = ox + num(); cmds.push({ type: 'L', x, y }); lc = lq = null; continue; }
    if (C === 'V') { y = oy + num(); cmds.push({ type: 'L', x, y }); lc = lq = null; continue; }
    if (C === 'C' || C === 'S') {
      const prev: MorphPt | null = lc;
      const [x1, y1]: MorphPt = C === 'C' ? [ox + num(), oy + num()] : prev ? [2 * x - prev[0], 2 * y - prev[1]] : [x, y];
      const x2 = ox + num(), y2 = oy + num(), ex = ox + num(), ey = oy + num();
      cmds.push({ type: 'C', x1, y1, x2, y2, x: ex, y: ey });
      lc = [x2, y2]; lq = null; x = ex; y = ey;
      continue;
    }
    if (C === 'Q' || C === 'T') {
      const prev: MorphPt | null = lq;
      const [x1, y1]: MorphPt = C === 'Q' ? [ox + num(), oy + num()] : prev ? [2 * x - prev[0], 2 * y - prev[1]] : [x, y];
      const ex = ox + num(), ey = oy + num();
      cmds.push({ type: 'Q', x1, y1, x: ex, y: ey });
      lq = [x1, y1]; lc = null; x = ex; y = ey;
      continue;
    }
    if (C === 'A') {
      const rx = num(), ry = num(), rot = num(), large = num() !== 0, sweep = num() !== 0, ex = ox + num(), ey = oy + num();
      cmds.push(...arcCmds(x, y, rx, ry, rot, large, sweep, ex, ey));
      x = ex; y = ey; lc = lq = null;
      continue;
    }
    i++;
  }
  const s = Number.isFinite(o.scale) ? o.scale! : 1, [ax, ay] = o.at ?? [0, 0];
  return contoursOf(cmds, (o.step ?? 3) / Math.max(1e-6, Math.abs(s))).map((c) => c.map(([px, py]): MorphPt => [ax + px * s, ay + py * s]));
}

/**
 * The glyph contours of `text` set in `family` at `size` px, its baseline's left end at (x, y) (default 0, 0),
 * kerned as fillText sets it (type.ts textPathCommands, so the outline lies exactly on the drawn word); curves
 * flattened into chords about `step` px long (default 2). A letter's counter is a contour of its own (a hole).
 * The face must be loaded (the engine loads the house faces before the first scene).
 */
export function textOutline(text: string, family: string, size: number, o: { x?: number; y?: number; tracking?: number; step?: number } = {}): MorphOutline {
  if (!text || !(size > 0)) return [];
  return contoursOf(textPathCommands(text, family, size, o.x ?? 0, o.y ?? 0, o.tracking ?? 0) as Cmd[], o.step ?? 2);
}

// ---- contour geometry ----

/** Signed area (positive when the contour runs clockwise on screen, y down). */
function areaOf(c: MorphPt[]) {
  let a = 0;
  for (let i = 0, n = c.length; i < n; i++) { const p = c[i]!, q = c[(i + 1) % n]!; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}

/** The area centroid (the mean of the points for a contour with no area). */
function centroidOf(c: MorphPt[]): MorphPt {
  const A = areaOf(c), n = Math.max(1, c.length);
  if (Math.abs(A) < 1e-9) return [c.reduce((s, p) => s + p[0], 0) / n, c.reduce((s, p) => s + p[1], 0) / n];
  let x = 0, y = 0;
  for (let i = 0; i < c.length; i++) { const p = c[i]!, q = c[(i + 1) % c.length]!, k = p[0] * q[1] - q[0] * p[1]; x += (p[0] + q[0]) * k; y += (p[1] + q[1]) * k; }
  return [x / (6 * A), y / (6 * A)];
}

function insidePoly(x: number, y: number, c: MorphPt[]) {
  let ins = false;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
    const a = c[i]!, b = c[j]!;
    if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) ins = !ins;
  }
  return ins;
}

/** A contour's finite points, with repeats and a repeated closing point dropped. */
function tidy(c: MorphPt[]): MorphPt[] {
  const out: MorphPt[] = [];
  for (const p of Array.isArray(c) ? c : []) {
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    const q = out[out.length - 1];
    if (q && q[0] === p[0] && q[1] === p[1]) continue;
    out.push([p[0], p[1]]);
  }
  const a = out[0], b = out[out.length - 1];
  if (out.length > 1 && a && b && a[0] === b[0] && a[1] === b[1]) out.pop();
  return out;
}

/** n points along a closed contour, evenly spaced by arc length from its first point (n copies of it if it has no length). */
function resample(c: MorphPt[], n: number): MorphPt[] {
  const m = c.length, L = [0];
  for (let i = 1; i <= m; i++) { const p = c[i - 1]!, q = c[i % m]!; L.push(L[i - 1]! + Math.hypot(q[0] - p[0], q[1] - p[1])); }
  const total = L[m]!;
  if (!(total > 1e-9)) return Array.from({ length: n }, () => [c[0]![0], c[0]![1]] as MorphPt);
  const out: MorphPt[] = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const s = (i / n) * total;
    while (j < m - 1 && L[j + 1]! <= s) j++;
    const p = c[j]!, q = c[(j + 1) % m]!, seg = L[j + 1]! - L[j]!, u = seg > 0 ? (s - L[j]!) / seg : 0;
    out.push([lerp(p[0], q[0], u), lerp(p[1], q[1], u)]);
  }
  return out;
}

/** How many times denser than n a contour is sampled for its corners (index i of the n points is DENSE * i of these). */
const DENSE = 8;

interface Shape { pts: MorphPt[]; dense: MorphPt[]; area: number; c: MorphPt; hole: boolean }

/** An outline's contours, tidied, classed outer or hole (by how many others hold them), outers turned clockwise and holes anticlockwise, resampled (and DENSE times denser, from the same first point). */
function shapesOf(o: MorphOutline, n: number): Shape[] {
  const cs = (Array.isArray(o) ? o : []).map(tidy).filter((c) => c.length > 0);
  return cs.map((c, i) => {
    const probe = c[0]!;
    let depth = 0;
    cs.forEach((d, j) => { if (j !== i && d.length >= 3 && Math.abs(areaOf(d)) > Math.abs(areaOf(c)) && insidePoly(probe[0], probe[1], d)) depth++; });
    const hole = depth % 2 === 1, a = areaOf(c);
    const turned = (hole ? a > 0 : a < 0) ? [...c].reverse() : c;
    return { pts: resample(turned, n), dense: resample(turned, n * DENSE), area: Math.abs(a), c: centroidOf(c), hole };
  });
}

/** An outline's box [x0, y0, x1, y1] over its shapes' points (a point's box for none). */
function boxOf(shapes: Shape[]): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of shapes) for (const [x, y] of s.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return Number.isFinite(x0) ? [x0, y0, x1, y1] : [0, 0, 0, 0];
}

/** One pair of contours, aligned: point i of `a` travels to point i of `b`. */
interface Pair { a: MorphPt[]; b: MorphPt[]; ca: MorphPt; cb: MorphPt; turn: number; hole: boolean }

/** `b` rolled by `off` (and run backwards with `back`), so its point `off` comes first. */
function rolled(b: MorphPt[], off: number, back: boolean): MorphPt[] {
  const n = b.length, src = back ? [b[0]!, ...b.slice(1).reverse()] : b;
  return Array.from({ length: n }, (_, i) => src[(((i + off) % n) + n) % n]!);
}

/** The offset that fits b's points best to a's, each measured from its own centroid (the least summed squared distance). */
function bestOffset(a: MorphPt[], ca: MorphPt, b: MorphPt[], cb: MorphPt): number {
  const n = a.length;
  let best = 0, err = Infinity;
  for (let s = 0; s < n; s++) {
    let e = 0;
    for (let i = 0; i < n && e < err; i++) {
      const p = a[i]!, q = b[(i + s) % n]!, dx = p[0] - ca[0] - (q[0] - cb[0]), dy = p[1] - ca[1] - (q[1] - cb[1]);
      e += dx * dx + dy * dy;
    }
    if (e < err) { err = e; best = s; }
  }
  return best;
}

/** The turn (radians) that best carries a's points about ca onto b's about cb (Procrustes). */
function turnOf(a: MorphPt[], ca: MorphPt, b: MorphPt[], cb: MorphPt) {
  let cr = 0, dt = 0;
  for (let i = 0; i < a.length; i++) {
    const ux = a[i]![0] - ca[0], uy = a[i]![1] - ca[1], vx = b[i]![0] - cb[0], vy = b[i]![1] - cb[1];
    cr += ux * vy - uy * vx; dt += ux * vx + uy * vy;
  }
  return Math.abs(cr) + Math.abs(dt) > 1e-12 ? Math.atan2(cr, dt) : 0;
}

const wrapAngle = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

/** A contour's corners: [index, signed turn (radians)] of each turn sharper than `min` (default 0.6, about 35 degrees) over a window of about 2% of the way round, the strongest in its neighbourhood, at most 24. */
function cornersOf(c: MorphPt[], min = 0.6): [number, number][] {
  const N = c.length, w = Math.max(2, Math.round(N / 48)), turn = new Float64Array(N);
  if (N < 8) return [];
  for (let i = 0; i < N; i++) {
    const p = c[(i - w + N) % N]!, q = c[i]!, r = c[(i + w) % N]!;
    const ax = q[0] - p[0], ay = q[1] - p[1], bx = r[0] - q[0], by = r[1] - q[1];
    turn[i] = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
  }
  const out: [number, number][] = [];
  for (let i = 0; i < N; i++) {
    const v = Math.abs(turn[i]!);
    if (v < min) continue;
    let peak = true;
    for (let k = -w; k <= w && peak; k++) { const u = Math.abs(turn[(i + k + N) % N]!); if (k && (u > v || (u === v && k < 0))) peak = false; }
    if (peak) out.push([i, turn[i]!]);
  }
  return out.sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, 24).sort((x, y) => x[0] - y[0]);
}

/** A closed contour of N evenly spaced points at u (0..1 of the way round, wrapping), between its points. */
function sampleAt(c: MorphPt[], u: number): MorphPt {
  const N = c.length, x = (((u % 1) + 1) % 1) * N, i = Math.floor(x) % N, f = x - Math.floor(x), p = c[i]!, q = c[(i + 1) % N]!;
  return [lerp(p[0], q[0], f), lerp(p[1], q[1], f)];
}

/**
 * Two aligned dense contours (point i of a goes to point i of b) resampled to n points each so that their matched
 * corners land on one another: a corner of a pairs with b's corner of the same turn's sign within 8% of the way
 * round, nearest first, keeping their order round the contour; the n points are shared out between consecutive
 * anchors by the length each span has on both. Null when no corner pairs (arc length alone is kept then).
 */
export function cornerPairs(a: MorphPt[], b: MorphPt[], n: number): [MorphPt[], MorphPt[]] | null {
  const N = a.length;
  if (N < 8 || b.length !== N) return null;
  const ca = cornersOf(a), cb = cornersOf(b), cand: [number, number, number][] = [];
  const near = (x: number) => Math.abs(x - Math.round(x));
  for (const [i, ti] of ca) for (const [j, tj] of cb) {
    const d = near((j - i) / N);
    if (d <= 0.08 && Math.sign(ti) === Math.sign(tj)) cand.push([d, i, j]);
  }
  cand.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]);
  const ua = new Set<number>(), ub = new Set<number>(), picked: [number, number][] = [];
  for (const [, i, j] of cand) if (!ua.has(i) && !ub.has(j)) { ua.add(i); ub.add(j); picked.push([i / N, i / N + (((j - i) / N + 0.5) % 1 + 1) % 1 - 0.5]); }
  if (!picked.length) return null;
  // (in order round a, b's anchors must run the same way: one that would cross its neighbour is dropped)
  picked.sort((x, y) => x[0] - y[0]);
  const anchors: [number, number][] = [];
  for (const p of picked) { const last = anchors[anchors.length - 1]; if (!last || p[1] > last[1]) anchors.push(p); }
  while (anchors.length > 1 && anchors[anchors.length - 1]![1] >= anchors[0]![1] + 1) anchors.pop();
  if (anchors.length * 2 > n) return null;
  const m = anchors.length, spans = anchors.map((p, k) => {
    const q = anchors[(k + 1) % m]!, wrap = k === m - 1 ? 1 : 0;
    return [q[0] + wrap - p[0], q[1] + wrap - p[1]] as [number, number];
  });
  // (n shared by the spans' mean length, the remainders to the largest, at least one point each)
  const want = spans.map(([la, lb]) => (n * (la + lb)) / 2), cnt = want.map((x) => Math.max(1, Math.floor(x)));
  let left = n - cnt.reduce((s, x) => s + x, 0);
  const order = want.map((x, k) => [x - Math.floor(x), k] as [number, number]).sort((x, y) => y[0] - x[0] || x[1] - y[1]);
  for (let k = 0; left > 0; k = (k + 1) % m, left--) cnt[order[k]![1]]!++;
  for (let k = m - 1; left < 0; k = (k - 1 + m) % m) if (cnt[k]! > 1) { cnt[k]!--; left++; }
  const A: MorphPt[] = [], B: MorphPt[] = [];
  anchors.forEach(([u, v], k) => {
    const [la, lb] = spans[k]!, c = cnt[k]!;
    for (let s = 0; s < c; s++) { A.push(sampleAt(a, u + (la * s) / c)); B.push(sampleAt(b, v + (lb * s) / c)); }
  });
  return [A, B];
}

/** Partners between two lists of contours of one class, as index pairs (-1: none, the contour shrinks or grows). */
function partners(A: Shape[], B: Shape[], map: MorphMap, boxA: number[], boxB: number[]): [number, number][] {
  if (map === 'size') {
    const ia = A.map((_, i) => i).sort((x, y) => A[y]!.area - A[x]!.area || x - y), ib = B.map((_, i) => i).sort((x, y) => B[y]!.area - B[x]!.area || x - y);
    const out: [number, number][] = [];
    for (let k = 0; k < Math.max(ia.length, ib.length); k++) out.push([ia[k] ?? -1, ib[k] ?? -1]);
    return out;
  }
  // (places compared inside each outline's own box, so the left of one finds the left of the other)
  const norm = (c: MorphPt, bx: number[]): MorphPt => [(c[0] - bx[0]!) / Math.max(1e-6, bx[2]! - bx[0]!), (c[1] - bx[1]!) / Math.max(1e-6, bx[3]! - bx[1]!)];
  const pa = A.map((s) => norm(s.c, boxA)), pb = B.map((s) => norm(s.c, boxB));
  const d = (i: number, j: number) => Math.hypot(pa[i]![0] - pb[j]![0], pa[i]![1] - pb[j]![1]);
  const all: [number, number, number][] = [];
  A.forEach((_, i) => B.forEach((__, j) => all.push([d(i, j), i, j])));
  all.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]);
  const ua = new Set<number>(), ub = new Set<number>(), out: [number, number][] = [];
  for (const [, i, j] of all) if (!ua.has(i) && !ub.has(j)) { ua.add(i); ub.add(j); out.push([i, j]); }
  for (let i = 0; i < A.length; i++) if (!ua.has(i)) {
    if (map === 'merge' && B.length) { let j = 0; B.forEach((_, q) => { if (d(i, q) < d(i, j)) j = q; }); out.push([i, j]); } else out.push([i, -1]);
  }
  for (let j = 0; j < B.length; j++) if (!ub.has(j)) {
    if (map === 'merge' && A.length) { let i = 0; A.forEach((_, q) => { if (d(q, j) < d(i, j)) i = q; }); out.push([i, j]); } else out.push([-1, j]);
  }
  return out.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
}

/** A colour (a palette role or '#RRGGBB') as linear RGB; bone when it is neither. */
function linearOf(col: string): [number, number, number] {
  const hex = (HEX as Record<string, string>)[col] ?? col;
  return /^#[0-9a-f]{6}$/i.test(hex) ? hexToLinear(hex) : hexToLinear(HEX.bone);
}

/** Two colours mixed by k in linear RGB, as CSS rgba() at alpha a. @internal */
export function morphColor(from: string, to: string, k: number, a = 1): string {
  const x = linearOf(from), y = linearOf(to), u = clamp(k);
  const enc = (l: number) => Math.round(255 * clamp(l <= 0.0031308 ? 12.92 * l : 1.055 * Math.pow(l, 1 / 2.4) - 0.055));
  return `rgba(${enc(lerp(x[0], y[0], u))},${enc(lerp(x[1], y[1], u))},${enc(lerp(x[2], y[2], u))},${clamp(a)})`;
}

/** A contour's corners rounded by about `r` px: each point the mean of the points within 1.17 r of it along the contour (evenly spaced points: straight edges stay straight). */
function rounded(c: MorphPt[], r: number): MorphPt[] {
  const n = c.length;
  if (!(r > 0) || n < 3) return c;
  let len = 0;
  for (let i = 0; i < n; i++) { const p = c[i]!, q = c[(i + 1) % n]!; len += Math.hypot(q[0] - p[0], q[1] - p[1]); }
  const m = Math.min(Math.floor((n - 1) / 2), Math.round((1.17 * r) / Math.max(1e-6, len / n)));
  if (m < 1) return c;
  return c.map((_, i) => {
    let x = 0, y = 0;
    for (let k = -m; k <= m; k++) { const p = c[(((i + k) % n) + n) % n]!; x += p[0]; y += p[1]; }
    return [x / (2 * m + 1), y / (2 * m + 1)] as MorphPt;
  });
}

/**
 * One outline becoming another: the correspondence built once (resampling, pairing, start offsets), then any
 * progress k drawn from it. k 0 is `a` (resampled), 1 is `b`; outside 0..1 it holds.
 */
export class Morph {
  /** Points per contour. */
  readonly n: number;
  private pairs: Pair[] = [];
  private rot: boolean;
  private span: [number, number] = [0, 1];

  constructor(a: MorphOutline, b: MorphOutline, o: MorphOpts = {}) {
    this.n = clamp(Math.round(Number.isFinite(o.n) ? o.n! : 128), 8, 1024);
    this.rot = o.type === 'rotational';
    const map: MorphMap = o.map === 'position' || o.map === 'merge' ? o.map : 'size';
    const A = shapesOf(a, this.n), B = shapesOf(b, this.n), bxA = boxOf(A), bxB = boxOf(B);
    const idx = o.shapeIndex;
    let k = 0;
    for (const hole of [false, true]) {
      const As = A.filter((s) => s.hole === hole), Bs = B.filter((s) => s.hole === hole);
      for (const [i, j] of partners(As, Bs, hole ? (map === 'merge' ? 'position' : map) : map, bxA, bxB)) {
        const sa = As[i], sb = Bs[j];
        // (a contour without a partner travels to, or from, n copies of its own centroid)
        const pa = sa ? sa.pts : Array.from({ length: this.n }, () => [sb!.c[0], sb!.c[1]] as MorphPt);
        const ca = sa ? sa.c : sb!.c;
        const cb = sb ? sb.c : sa!.c;
        let pa2 = pa, pb = sb ? sb.pts : Array.from({ length: this.n }, () => [sa!.c[0], sa!.c[1]] as MorphPt);
        if (sa && sb) {
          const given = Array.isArray(idx) ? idx[k] : typeof idx === 'number' ? idx : undefined;
          // (the start offset and direction found on the n points, applied to the dense ones too: index i is DENSE * i there)
          let off: number, back: boolean;
          if (given !== undefined && Number.isFinite(given)) { off = Math.abs(Math.round(given)); back = given < 0 !== !!o.reverse; }
          else { back = !!o.reverse; off = bestOffset(pa, ca, rolled(pb, 0, back), cb); }
          pb = rolled(pb, off, back);
          const paired = o.corners === false ? null : cornerPairs(sa.dense, rolled(sb.dense, off * DENSE, back), this.n);
          if (paired) [pa2, pb] = paired;
        }
        this.pairs.push({ a: pa2, b: pb, ca, cb, turn: sa && sb ? turnOf(pa2, ca, pb, cb) : 0, hole });
        k++;
      }
    }
    // (the shapes' joint left and right, a sweep's span)
    const xs = this.pairs.flatMap((p) => [...p.a, ...p.b].map((q) => q[0]));
    this.span = xs.length ? [Math.min(...xs), Math.max(...xs)] : [0, 1];
  }

  /** How many contours it draws (pairs, and contours that shrink or grow alone). */
  get contours() { return this.pairs.length; }

  /** The outline at progress k (0..1, held outside it). */
  at(k: number, sweep = 0): MorphOutline {
    const K = Number.isFinite(k) ? clamp(k) : 0, s = clamp(sweep, 0, 0.9), [x0, x1] = this.span;
    // (with a sweep each point leaves by its place across the shapes, left first: k at x0, k - s at x1, stretched to end at 1)
    const own = (q: MorphPt) => (s > 0 ? clamp((K - s * clamp((q[0] - x0) / Math.max(1e-6, x1 - x0))) / (1 - s)) : K);
    return this.pairs.map((p) => {
      if (!this.rot) return p.a.map((q, i) => { const u = own(q); return [lerp(q[0], p.b[i]![0], u), lerp(q[1], p.b[i]![1], u)] as MorphPt; });
      // turning about the pair's centroid (itself travelling straight): radius and angle each interpolated,
      // every point by the pair's best-fit turn plus its own remainder, so the points never disagree on the way round
      return p.a.map((q, i) => {
        const u = own(q), cx = lerp(p.ca[0], p.cb[0], u), cy = lerp(p.ca[1], p.cb[1], u);
        const vx = q[0] - p.ca[0], vy = q[1] - p.ca[1], wx = p.b[i]![0] - p.cb[0], wy = p.b[i]![1] - p.cb[1];
        const ra = Math.hypot(vx, vy), rb = Math.hypot(wx, wy);
        const ta = ra > 1e-9 ? Math.atan2(vy, vx) : Math.atan2(wy, wx), tb = rb > 1e-9 ? Math.atan2(wy, wx) : ta;
        const th = ta + u * (p.turn + wrapAngle(tb - ta - p.turn)), r = lerp(ra, rb, u);
        return [cx + Math.cos(th) * r, cy + Math.sin(th) * r] as MorphPt;
      });
    });
  }

  /** The outline at k as one Path2D (fill it with the nonzero rule: outers run clockwise, holes the other way), corners rounded by `radius` px. */
  path(k: number, o: { radius?: number; sweep?: number } = {}): Path2D {
    const p = new Path2D();
    for (const c of this.at(k, o.sweep)) {
      const pts = rounded(c, o.radius ?? 0);
      pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
      if (pts.length) p.closePath();
    }
    return p;
  }

  /** The outline's box at k, [x0, y0, x1, y1] (a label's place beside it). */
  box(k: number): [number, number, number, number] {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const c of this.at(k)) for (const [x, y] of c) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    return Number.isFinite(x0) ? [x0, y0, x1, y1] : [0, 0, 0, 0];
  }

  /** Progress at film time t of a morph starting at t0 (0 before it or without one, 1 once done): `dur` s on `ease`. */
  progress(t: number, t0: number | undefined, o: { dur?: number; ease?: (x: number) => number } = {}): number {
    if (t0 === undefined || !Number.isFinite(t0) || !Number.isFinite(t)) return 0;
    const dur = Number.isFinite(o.dur) && o.dur! > 0 ? o.dur! : MORPH.place.dur;
    return clamp((o.ease ?? MORPH.place.ease)(clamp((t - t0) / dur)));
  }

  /**
   * Draws it at film time t, morphing from t0 (its word; undefined: it stays `a`) over `dur` on `ease`, its fill,
   * stroke, width and rounding each mixed by the same progress. Logged as the shape's entrance.
   */
  draw(c: CanvasRenderingContext2D, t: number, t0: number | undefined, o: MorphDrawOpts = {}) {
    const dur = Number.isFinite(o.dur) && o.dur! > 0 ? o.dur! : MORPH.place.dur;
    logEnter('shape', 'move', t0, (t0 ?? 0) + dur, { via: 'morph' });
    const k = this.progress(t, t0, { dur, ease: o.ease });
    const R = o.radius ?? [0, 0], path = this.path(k, { radius: lerp(R[0], R[1], k), sweep: o.sweep });
    c.save();
    c.globalAlpha *= clamp(o.alpha ?? 1);
    c.lineJoin = 'round';
    if (o.fill) {
      const fa = o.fillAlpha ?? [1, 1];
      c.fillStyle = morphColor(o.fill[0], o.fill[1], k, lerp(fa[0], fa[1], k));
      c.fill(path, 'nonzero');
    }
    if (o.stroke) {
      const wd = o.width ?? [3, 3];
      c.strokeStyle = morphColor(o.stroke[0], o.stroke[1], k);
      c.lineWidth = Math.max(0, lerp(wd[0], wd[1], k));
      if (c.lineWidth > 0) c.stroke(path);
    }
    c.restore();
  }
}

const built = new WeakMap<MorphOutline, WeakMap<MorphOutline, Map<string, Morph>>>();

/**
 * The outline between `a` and `b` at progress k (0..1) as a Path2D (fill it nonzero). The correspondence is built
 * the first time a pair of outlines (the same arrays) and options is asked for, and kept: pass the outlines
 * built once, not new arrays each frame. A Morph does the same and also draws its tracks.
 */
export function morphPath(a: MorphOutline, b: MorphOutline, k: number, o: MorphOpts & { radius?: number } = {}): Path2D {
  const { radius, ...opts } = o;
  const key = JSON.stringify([opts.n, opts.map, opts.type, opts.shapeIndex, opts.reverse]);
  let byB = built.get(a);
  if (!byB) { byB = new WeakMap(); built.set(a, byB); }
  let byO = byB.get(b);
  if (!byO) { byO = new Map(); byB.set(b, byO); }
  let m = byO.get(key);
  if (!m) { m = new Morph(a, b, opts); byO.set(key, m); }
  return m.path(k, { radius });
}

// ---- a real cut-out's own outline, and the held shape's other mediums ----

/** A picture's pixels as ImageData holds them (RGBA, row by row, 0..255): a canvas's getImageData, or a test's own. */
export interface Pixels4 { data: ArrayLike<number>; width: number; height: number }

/** How alphaOutline traces a cut-out. */
export interface AlphaOutlineOpts {
  /** The alpha (0..255) the edge is traced at (default 128: the matte's half-way). */
  threshold?: number;
  /** Source px one traced cell spans (default the long side / 640, at least 1): the trace's grain. */
  cell?: number;
  /** Douglas-Peucker tolerance in source px (default 0.75 of a cell): straight runs keep their ends, curves their bends. */
  simplify?: number;
  /** Only the largest piece and its holes (default true); false keeps every piece. */
  main?: boolean;
  /** Pieces and holes under this share of the largest piece's area are dropped (default 0.002). */
  minArea?: number;
}

const pixelsOf = (src: Pixels4 | HTMLCanvasElement): Pixels4 =>
  'getContext' in src ? src.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, src.width, src.height) : src;

/** A closed polyline simplified to `tol` px (Douglas-Peucker, split at the point farthest from the first). */
function simplifyLoop(c: MorphPt[], tol: number): MorphPt[] {
  const n = c.length;
  if (n < 4 || !(tol > 0)) return c;
  let far = 0, fd = -1;
  for (let i = 1; i < n; i++) { const d = Math.hypot(c[i]![0] - c[0]![0], c[i]![1] - c[0]![1]); if (d > fd) { fd = d; far = i; } }
  const keep = new Uint8Array(n);
  keep[0] = keep[far] = 1;
  const stack: [number, number][] = [[0, far], [far, n]];
  while (stack.length) {
    const [i, j] = stack.pop()!, p = c[i]!, q = c[j % n]!, dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy);
    let best = -1, bd = tol;
    for (let k = i + 1; k < j; k++) {
      const r = c[k]!, d = L > 1e-9 ? Math.abs(dx * (r[1] - p[1]) - dy * (r[0] - p[0])) / L : Math.hypot(r[0] - p[0], r[1] - p[1]);
      if (d > bd) { bd = d; best = k; }
    }
    if (best >= 0) { keep[best] = 1; stack.push([i, best], [best, j]); }
  }
  return c.filter((_, i) => keep[i]);
}

/**
 * A cut-out's own outline, traced from its alpha (a lift gate `<name>.cut.png` loaded with { canvas: true }:
 * mediaCanvas(cut), or any RGBA pixels), in the picture's source px: marching squares on the alpha averaged over
 * cells of `cell` px, each edge placed where the alpha crosses `threshold`, the contours simplified. The largest
 * piece comes first, with its holes (the gap under a leg, between an arm and the body). Map it onto the screen
 * through the picture's View (`outline.map((c) => c.map((p) => toScreen(cut, view, p)))`) and it lies on the
 * drawn cut-out to the pixel: Morph's `a` or `b`, a neon trace, a clip.
 */
export function alphaOutline(src: Pixels4 | HTMLCanvasElement, o: AlphaOutlineOpts = {}): MorphOutline {
  const { data, width: w, height: h } = pixelsOf(src);
  if (!(w > 0 && h > 0)) return [];
  const cell = Math.max(1, Math.round(o.cell ?? Math.max(w, h) / 640));
  const th = clamp((o.threshold ?? 128) / 255, 0.01, 0.99);
  // (each cell's mean alpha, inside a border of empty cells so every contour closes)
  const gw = Math.ceil(w / cell) + 2, gh = Math.ceil(h / cell) + 2, f = new Float32Array(gw * gh);
  for (let y = 0; y < h; y++) { const row = (Math.floor(y / cell) + 1) * gw + 1; for (let x = 0; x < w; x++) f[row + Math.floor(x / cell)]! += data[(y * w + x) * 4 + 3]!; }
  for (let gy = 1; gy < gh - 1; gy++) for (let gx = 1; gx < gw - 1; gx++) {
    const cw = Math.min(cell, w - (gx - 1) * cell), ch = Math.min(cell, h - (gy - 1) * cell);
    f[gy * gw + gx]! /= 255 * Math.max(1, cw * ch);
  }
  if (o.main !== false) {
    // (the largest 4-connected piece over the threshold; the others are emptied)
    const lab = new Int32Array(gw * gh).fill(-1), sizes: number[] = [], q: number[] = [];
    for (let i = 0; i < gw * gh; i++) {
      if (lab[i]! >= 0 || f[i]! < th) continue;
      const id = sizes.length;
      let size = 0;
      lab[i] = id; q.length = 0; q.push(i);
      while (q.length) {
        const j = q.pop()!, x = j % gw;
        size++;
        for (const k of [j - gw, j + gw, x > 0 ? j - 1 : -1, x < gw - 1 ? j + 1 : -1]) if (k >= 0 && k < gw * gh && lab[k]! < 0 && f[k]! >= th) { lab[k] = id; q.push(k); }
      }
      sizes.push(size);
    }
    const best = sizes.reduce((b, s, i) => (s > (sizes[b] ?? -1) ? i : b), 0);
    for (let i = 0; i < gw * gh; i++) if (lab[i]! >= 0 && lab[i] !== best) f[i] = 0;
  }
  // marching squares: a segment per crossed cell between two of its edges (H: the edge right of a sample, V: below it)
  const HV = gw * gh, ends = new Int32Array(2 * HV * 2).fill(-1), seg: number[] = [];
  const at = (gx: number, gy: number) => f[gy * gw + gx]!;
  const link = (e: number, s: number) => { const k = 2 * e; if (ends[k]! < 0) ends[k] = s; else ends[k + 1] = s; };
  const add = (e1: number, e2: number) => { const s = seg.length / 2; seg.push(e1, e2); link(e1, s); link(e2, s); };
  for (let gy = 0; gy < gh - 1; gy++) for (let gx = 0; gx < gw - 1; gx++) {
    const tl = at(gx, gy) >= th, tr = at(gx + 1, gy) >= th, br = at(gx + 1, gy + 1) >= th, bl = at(gx, gy + 1) >= th;
    const c = (tl ? 8 : 0) | (tr ? 4 : 0) | (br ? 2 : 0) | (bl ? 1 : 0);
    if (c === 0 || c === 15) continue;
    const T = gy * gw + gx, B = (gy + 1) * gw + gx, L = HV + gy * gw + gx, R = HV + gy * gw + gx + 1;
    const mid = (at(gx, gy) + at(gx + 1, gy) + at(gx + 1, gy + 1) + at(gx, gy + 1)) / 4 >= th;
    switch (c) {
      case 1: case 14: add(L, B); break;
      case 2: case 13: add(B, R); break;
      case 3: case 12: add(L, R); break;
      case 4: case 11: add(T, R); break;
      case 6: case 9: add(T, B); break;
      case 7: case 8: add(L, T); break;
      case 5: if (mid) { add(T, L); add(B, R); } else { add(T, R); add(L, B); } break;
      case 10: if (mid) { add(T, R); add(L, B); } else { add(L, T); add(B, R); } break;
    }
  }
  // where an edge's crossing lies, in source px (a sample sits at its cell's centre)
  const px = (g: number) => (g - 0.5) * cell;
  const cross = (e: number): MorphPt => {
    const v = e >= HV, i = v ? e - HV : e, gx = i % gw, gy = Math.floor(i / gw);
    const a = at(gx, gy), b = v ? at(gx, gy + 1) : at(gx + 1, gy), k = clamp((th - a) / (b - a || 1e-9));
    return v ? [px(gx), px(gy + k)] : [px(gx + k), px(gy)];
  };
  const used = new Uint8Array(seg.length / 2), loops: MorphPt[][] = [];
  for (let s0 = 0; s0 < used.length; s0++) {
    if (used[s0]) continue;
    const loop: MorphPt[] = [];
    let s = s0, e = seg[2 * s0]!;
    while (s >= 0 && !used[s]) {
      used[s] = 1;
      const next = seg[2 * s] === e ? seg[2 * s + 1]! : seg[2 * s]!;
      loop.push(cross(next));
      e = next;
      const k = 2 * e;
      s = ends[k] === s ? ends[k + 1]! : ends[k]!;
    }
    if (loop.length >= 3) loops.push(loop);
  }
  const tol = o.simplify ?? 0.75 * cell;
  const kept = loops.map((c) => simplifyLoop(c, tol)).map((c) => ({ c, a: Math.abs(areaOf(c)) })).sort((x, y) => y.a - x.a);
  const big = kept[0]?.a ?? 0, min = (o.minArea ?? 0.002) * big;
  const res = kept.filter((k) => k.c.length >= 3 && k.a >= min && k.a > 0);
  // (pieces clockwise, holes anticlockwise, as Morph draws them: a clip or a nonzero fill of it leaves the holes open)
  return res.map(({ c, a }, i) => {
    const depth = res.filter((d, j) => j !== i && d.a > a && insidePoly(c[0]![0], c[0]![1], d.c)).length;
    return (depth % 2 === 1 ? areaOf(c) > 0 : areaOf(c) < 0) ? [...c].reverse() : c;
  });
}

/** The held shape's mediums (cutLook): the cut-out seen again in another look, in the same pose and pixels. */
export type CutLook = 'silhouette' | 'ink' | 'negative' | 'halftone';

/** How cutLook redraws the cut-out. Colours are palette roles or '#RRGGBB'. */
export interface CutLookOpts {
  /** silhouette's fill, ink's and halftone's ink (default 'ink'). */
  ink?: string;
  /** The paper ink and halftone print on (default 'bone'). */
  paper?: string;
  /** ink: the share of the subject's pixels that go to ink, darkest first (default 0.45). */
  share?: number;
  /** halftone: the dot screen's pitch in source px (default the long side / 160, at least 4) and its angle (default 45 degrees). */
  pitch?: number;
  angle?: number;
}

const rgbOf = (col: string): [number, number, number] => {
  const hex = (HEX as Record<string, string>)[col] ?? col, n = /^#[0-9a-f]{6}$/i.test(hex) ? parseInt(hex.slice(1), 16) : 0xeee9df;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
/** A pixel's grain, 0..1 (an integer hash: cheap enough for every pixel of a photo). */
const grainAt = (x: number, y: number) => { let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h ^= h >>> 12; return (h >>> 0) / 4294967296; };

/**
 * The cut-out's pixels in another medium, its alpha kept (so it registers with the photo and its own outline):
 *  - 'silhouette': flat `ink`, the shape alone;
 *  - 'ink': the darkest `share` of the subject in ink on paper, its threshold broken by a fine grain (an etching's two tones);
 *  - 'negative': every colour inverted (the 1-2 frame flash of a big cut; post `invert` flashes the whole frame);
 *  - 'halftone': ink dots on paper on a screen of `pitch` at `angle`, each dot's area its cell's darkness.
 * Pure: RGBA in, RGBA out (cutLook does it to a canvas).
 */
export function lookPixels(src: Pixels4, mode: CutLook, o: CutLookOpts = {}): Uint8ClampedArray<ArrayBuffer> {
  const { data, width: w, height: h } = src, n = w * h, out = new Uint8ClampedArray(n * 4);
  const ink = rgbOf(o.ink ?? 'ink'), paper = rgbOf(o.paper ?? 'bone');
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) lum[i] = (0.2126 * data[4 * i]! + 0.7152 * data[4 * i + 1]! + 0.0722 * data[4 * i + 2]!) / 255;
  const put = (i: number, c: [number, number, number]) => { out[4 * i] = c[0]; out[4 * i + 1] = c[1]; out[4 * i + 2] = c[2]; out[4 * i + 3] = data[4 * i + 3]!; };
  if (mode === 'silhouette') for (let i = 0; i < n; i++) put(i, ink);
  else if (mode === 'negative') for (let i = 0; i < n; i++) put(i, [255 - data[4 * i]!, 255 - data[4 * i + 1]!, 255 - data[4 * i + 2]!]);
  else if (mode === 'ink') {
    // (the threshold at the subject's own `share` quantile of light, so a pale subject and a dark one both read)
    const hist = new Float64Array(256);
    let tot = 0;
    for (let i = 0; i < n; i++) { const a = data[4 * i + 3]! / 255; hist[Math.min(255, Math.floor(lum[i]! * 256))]! += a; tot += a; }
    let acc = 0, q = 255;
    for (let b = 0; b < 256; b++) { acc += hist[b]!; if (acc >= clamp(o.share ?? 0.45) * tot) { q = b; break; } }
    const thr = (q + 0.5) / 256;
    for (let i = 0; i < n; i++) put(i, lum[i]! < thr + (grainAt(i % w, Math.floor(i / w)) - 0.5) * 0.12 ? ink : paper);
  } else {
    const pitch = Math.max(2, o.pitch ?? Math.max(4, Math.round(Math.max(w, h) / 160))), ang = ((o.angle ?? 45) * Math.PI) / 180, cs = Math.cos(ang), sn = Math.sin(ang);
    // (each screen cell's mean darkness over the subject, then a dot of that area centred in it)
    const dark = new Map<number, [number, number]>(), key = (u: number, v: number) => u * 65536 + v;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, a = data[4 * i + 3]! / 255;
      if (!(a > 0)) continue;
      const X = (x + 0.5) * cs + (y + 0.5) * sn, Y = -(x + 0.5) * sn + (y + 0.5) * cs;
      const k = key(Math.floor(X / pitch), Math.floor(Y / pitch)), d = dark.get(k) ?? [0, 0];
      d[0] += a * (1 - lum[i]!); d[1] += a;
      dark.set(k, d);
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, X = (x + 0.5) * cs + (y + 0.5) * sn, Y = -(x + 0.5) * sn + (y + 0.5) * cs;
      const u = Math.floor(X / pitch), v = Math.floor(Y / pitch), d = dark.get(key(u, v));
      const r = d && d[1] > 0 ? 0.56 * pitch * Math.sqrt(d[0] / d[1]) : 0;
      const k = clamp(r - Math.hypot(X - (u + 0.5) * pitch, Y - (v + 0.5) * pitch) + 0.5);
      put(i, [lerp(paper[0], ink[0], k), lerp(paper[1], ink[1], k), lerp(paper[2], ink[2], k)]);
    }
  }
  return out;
}

/** The cut-out (a canvas: mediaCanvas(cut)) redrawn in `mode` on a canvas of its size (lookPixels): make it media with canvasMedia and draw it with the cut's own View. */
export function cutLook(src: HTMLCanvasElement, mode: CutLook, o: CutLookOpts = {}): HTMLCanvasElement {
  const img = pixelsOf(src), cv = document.createElement('canvas');
  cv.width = img.width; cv.height = img.height;
  cv.getContext('2d')!.putImageData(new ImageData(lookPixels(img, mode, o), img.width, img.height), 0, 0);
  return cv;
}
