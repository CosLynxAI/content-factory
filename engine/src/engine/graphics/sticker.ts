// Sticker icons: animated isometric "slab" stickers. A flat face leaned back on its own plane, a thick ink outline, a slab
// side swept along one fixed screen direction (every side falls the same way, whatever a layer does), crease lines at the
// slab's front corners, flat fills with one highlight, and every layer acting on its own rig (a shackle pops, coins stack,
// a bell rings, a heart beats, a plane flies in). Any icon the film invents: a path, a Lucide icon, a glyph of any face in
// the type library, primitives (stickerRect, stickerPill, stickerEllipse, stickerRing, stickerStar, stickerSpark, stickerPoly),
// or a picture (the brand's logo, die-cut with a white border, never redrawn). Every draw is a pure function of film time.
//
//   sticker(c, t, { x, y, size, icon: 'bell', fill: 'gold', rig: { preset: 'pop', at: 0.2 } });
//   sticker(c, t, { x, y, size, layers: [{ shapes: [{ d: stickerRect(-30, -20, 60, 44, 6), fill: 'main', depth: 1, shine: true }] },
//     { pivot: [20, -20], rig: { preset: 'hinge', at: 0.8 }, shapes: [{ d: 'M-20 -20V-34A20 20 0 0 1 20 -34V-20', tube: 8, fill: 'grey', depth: 0.7 }] }] });
//   for (const s of stickerWall(6, [90, 300, 900, 900])) sticker(c, t, { ...s, ...spec, rig: { preset: 'pop', at: s.at } });
//
// Units: a sticker is 100 units across its `size` px, origin at its centre; outline and slab are in units, so a sticker
// reads the same at any size. Layers paint in order (back first). Draw onto a Layer2D: it is transparent, so a sticker sits
// over footage, a photo or any other kit's picture drawn under it.
//
// The slab, the doubled outline stroke, the crease test and the rounded polygon are ported from Motion-Track's fun-isometric
// runtime (github.com/zayyid123/motion-track src/lib/funIsometric/fun.ts), which adapts the fun-isometric skill
// (github.com/kelvinkn17/skills). Their 24 sticker designs and keyframe tables are not here: the presets below are this
// engine's own pure functions of time.
//
// MIT License. Copyright (c) 2026 Motion-Track contributors. Copyright (c) 2026 kelvinkn17.
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
// rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
// persons to whom the Software is furnished to do so, subject to the following conditions:
// The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
// Software.
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
// WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
// COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
// OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
import { PALETTE, TYPE } from '../../look';
import { mix } from '../palette';
import { textPathCommands } from '../type';
import { LUCIDE, type IconName } from './lucide';
import { mulberry32 } from '../util';
import { floorStrokes } from '../stroke';
import { ride, type Ride } from '../media';

export type Vec = [number, number];
type M = [number, number, number, number, number, number];

/** The sticker roles, every one from look.ts's palette: main, deep, tint and ink, and the hues a coin (gold), a heart (hot) or a tick (ok) wears. */
export interface StickerPalette { main: string; deep: string; tint: string; gold: string; hot: string; ok: string; white: string; grey: string; ink: string }
/** A role of the palette or a '#RRGGBB'. */
export type Swatch = keyof StickerPalette | `#${string}`;

/** The palette from this film's look (the brand kit seeds PALETTE), `over` on top. */
export function stickerPalette(over: Partial<StickerPalette> = {}): StickerPalette {
  return {
    main: PALETTE.signal, deep: PALETTE.blood, tint: mix(PALETTE.signal, '#FFFFFF', 0.72), gold: PALETTE.ember, hot: PALETTE.blood, ok: PALETTE.acid,
    white: '#FFFFFF', grey: mix(PALETTE.ash, '#FFFFFF', 0.45), ink: mix(PALETTE.ink, '#000000', 0.35), ...over,
  };
}

// ---- motion presets ----

export type Preset = 'pop' | 'wobble' | 'spin' | 'stack' | 'ring' | 'pulse' | 'fly' | 'hinge' | 'toggle';
/** One move: `preset` from `at` (film seconds) over `dur`; `amp` scales it; `by` a travel in units (fly: where it comes from; hinge: its lift; toggle: its throw); `pivot` in units. */
export interface Move { preset: Preset; at?: number; dur?: number; amp?: number; by?: Vec; pivot?: Vec }
/** A rig's pose: travel and rotation (deg) in units, scale, opacity 0..1, `on` 0..1 (a toggle's state: a shape's `on` colour). */
export interface Pose { x: number; y: number; rot: number; sx: number; sy: number; o: number; on: number }

export const REST: Readonly<Pose> = { x: 0, y: 0, rot: 0, sx: 1, sy: 1, o: 1, on: 0 };
/** Seconds each preset takes by default; after it, the pose is constant (at rest). */
export const PRESET_DUR: Record<Preset, number> = { pop: 0.7, wobble: 1.1, spin: 0.9, stack: 0.85, ring: 1.4, pulse: 0.9, fly: 0.9, hinge: 1.3, toggle: 0.6 };
/** Presets the sticker is not on screen before (it arrives with them). */
const ENTERS = new Set<Preset>(['pop', 'stack', 'fly']);
const PIVOT: Partial<Record<Preset, Vec>> = { pop: [0, 40], stack: [0, 40], ring: [0, -44] };

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const back = (k: number, s: number) => 1 + (s + 1) * (k - 1) ** 3 + s * (k - 1) ** 2;
const bounce = (k: number) => {
  const n = 7.5625, d = 2.75;
  if (k < 1 / d) return n * k * k;
  if (k < 2 / d) return n * (k -= 1.5 / d) * k + 0.75;
  if (k < 2.5 / d) return n * (k -= 2.25 / d) * k + 0.9375;
  return n * (k -= 2.625 / d) * k + 0.984375;
};
const bump = (k: number, c: number, w: number) => (Math.abs(k - c) < w ? Math.cos(((k - c) / w) * (Math.PI / 2)) ** 2 : 0);

/** A move's pose at film time t: frame-pure, seek-safe, and exactly at rest (REST, or a toggle thrown) from at + dur on. */
export function movePose(m: Move, t: number): Pose {
  const u = t - (m.at ?? 0), dur = m.dur ?? PRESET_DUR[m.preset], a = m.amp ?? 1, k = clamp01(u / dur), q = 1 - k;
  if (u < 0 && ENTERS.has(m.preset)) return { ...REST, sx: 0, sy: 0, o: 0 };
  const P = { ...REST };
  switch (m.preset) {
    case 'pop': { // springs up from nothing past full size and settles, leaning out of its turn
      const s = 1 - q ** 3 * Math.cos(2.6 * Math.PI * k);
      P.sx = P.sy = 1 + (s - 1) * a; P.rot = -16 * a * q ** 3; break;
    }
    case 'wobble': { const w = q * q * Math.sin(5 * Math.PI * k); P.rot = 12 * a * w; P.sx = 1 + 0.05 * a * w; P.sy = 1 - 0.05 * a * w; break; }
    case 'spin': P.rot = 360 * (back(k, 1.2) - 1); break;
    case 'stack': { // drops in from above and bounces to rest, squashed on the first landing
      P.y = -(m.by?.[1] ?? 70) * a * (1 - bounce(k)); P.o = clamp01(u / 0.06);
      const sq = 0.14 * a * bump(k, 0.37, 0.09); P.sx = 1 + sq; P.sy = 1 - sq; break;
    }
    case 'ring': P.rot = 22 * a * q * q * Math.sin(7 * Math.PI * k); break;
    case 'pulse': { const s = 0.2 * bump(k, 0.18, 0.15) + 0.13 * bump(k, 0.5, 0.15); P.sx = P.sy = 1 + s * a; break; }
    case 'fly': { // in along an arc from `by`, banked into the turn, overshooting its mark a little
      const [fx, fy] = m.by ?? [-150, 70], e = back(k, 0.9);
      P.x = fx * (1 - e); P.y = fy * (1 - e) - 26 * a * Math.sin(Math.PI * clamp01(e)); P.rot = -28 * Math.sign(fx || 1) * (1 - e) * a;
      P.o = clamp01(u / 0.08); break;
    }
    case 'hinge': { // swings open fast, holds, slams shut and rattles to rest
      const h = k < 0.22 ? 1 - (1 - k / 0.22) ** 3 : k < 0.55 ? 1 : k < 0.68 ? 1 - ((k - 0.55) / 0.13) ** 2 : -0.14 * (1 - (k - 0.68) / 0.32) ** 2 * Math.sin(3 * Math.PI * ((k - 0.68) / 0.32));
      const [bx, by] = m.by ?? [0, -12];
      P.rot = -30 * a * h; P.x = bx * h; P.y = by * h; break;
    }
    case 'toggle': { const e = 1 - q ** 3 * Math.cos(2.2 * Math.PI * k), [bx, by] = m.by ?? [36, 0]; P.x = bx * e; P.y = by * e; P.on = clamp01(e * 1.6 - 0.3); break; }
  }
  return P;
}

const moves = (r: Move | Move[] | undefined) => (!r ? [] : Array.isArray(r) ? r : [r]);

/** A rig as one matrix in face units, each move about its own pivot (`at` maps a pivot into the frame it turns in), with its opacity and state. */
function rigMatrix(r: Move | Move[] | undefined, t: number, at: (p: Vec) => Vec = (p) => p): { m: M; o: number; on: number; grow: number } {
  let m: M = [1, 0, 0, 1, 0, 0], o = 1, on = 0, grow = 1;
  for (const mv of moves(r)) {
    const p = movePose(mv, t);
    m = mul(m, posed(p, at(mv.pivot ?? PIVOT[mv.preset] ?? [0, 0])));
    o *= p.o; on = Math.max(on, p.on); grow *= Math.sqrt(Math.abs(p.sx * p.sy));
  }
  return { m, o, on, grow };
}

// ---- geometry (ported: fun.ts poly, rect, pill, ellipse, ring, star, spark) ----

const r2 = (v: number) => +v.toFixed(2);
const pt = (p: Vec) => `${r2(p[0])} ${r2(p[1])}`;
type Corner = readonly [number, number, number, number, number, number];
const corners = new Map<string, readonly Corner[]>();

/** A polygon with rounded corners (r one radius or one a corner) as path data; its convex corners become the slab's crease lines. */
export function stickerPoly(points: readonly Vec[], r: number | readonly number[] = 0) {
  const n = points.length;
  let d = '', area = 0;
  for (let i = 0; i < n; i++) area += points[i][0] * points[(i + 1) % n][1] - points[(i + 1) % n][0] * points[i][1];
  const marks: Corner[] = [];
  for (let i = 0; i < n; i++) {
    const [P, A, B] = [points[i], points[(i + n - 1) % n], points[(i + 1) % n]];
    const rad = typeof r === 'number' ? r : r[i] ?? 0;
    const ua = [A[0] - P[0], A[1] - P[1]], ub = [B[0] - P[0], B[1] - P[1]];
    const la = Math.hypot(ua[0], ua[1]), lb = Math.hypot(ub[0], ub[1]);
    const half = Math.acos(Math.max(-1, Math.min(1, (ua[0] * ub[0] + ua[1] * ub[1]) / (la * lb)))) / 2;
    const t = Math.min(rad && half > 1e-3 ? rad / Math.tan(half) : 0, la / 2, lb / 2), rr = t * Math.tan(half);
    const T1: Vec = [P[0] + (ua[0] / la) * t, P[1] + (ua[1] / la) * t], T2: Vec = [P[0] + (ub[0] / lb) * t, P[1] + (ub[1] / lb) * t];
    const cross = ua[0] * ub[1] - ua[1] * ub[0];
    d += `${i ? 'L' : 'M'}${pt(T1)}A${r2(rr)} ${r2(rr)} 0 0 ${cross < 0 ? 1 : 0} ${pt(T2)}`;
    if (Math.sign(cross) === -Math.sign(area) && !(rad > 0 && t >= Math.min(la, lb) / 2 - 1e-6)) {
      let bx = ua[0] / la + ub[0] / lb, by = ua[1] / la + ub[1] / lb;
      const bl = Math.hypot(bx, by) || 1; bx /= bl; by /= bl;
      const k = half > 1e-3 ? rr / Math.sin(half) - rr : 0;
      const out = (u: number[], l: number): Vec => { const nx = -u[1] / l, ny = u[0] / l; return nx * bx + ny * by > 0 ? [-nx, -ny] : [nx, ny]; };
      const na = out(ua, la), nb = out(ub, lb);
      marks.push([P[0] + bx * k, P[1] + by * k, na[0], na[1], nb[0], nb[1]]);
    }
  }
  d += 'Z';
  if (corners.size > 4000) corners.clear();
  corners.set(d, marks);
  return d;
}
export const stickerRect = (x: number, y: number, w: number, h: number, r = 0) => stickerPoly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], r);
export const stickerPill = (x: number, y: number, w: number, h: number) => stickerRect(x, y, w, h, Math.min(w, h) / 2);
export const stickerEllipse = (cx: number, cy: number, rx: number, ry = rx) =>
  `M${pt([cx - rx, cy])}A${r2(rx)} ${r2(ry)} 0 1 1 ${pt([cx + rx, cy])}A${r2(rx)} ${r2(ry)} 0 1 1 ${pt([cx - rx, cy])}Z`;
/** A disc with a hole (even-odd: fill it with `evenodd` on the shape). */
export const stickerRing = (cx: number, cy: number, r: number, hole: number) =>
  stickerEllipse(cx, cy, r) + `M${pt([cx - hole, cy])}A${r2(hole)} ${r2(hole)} 0 1 0 ${pt([cx + hole, cy])}A${r2(hole)} ${r2(hole)} 0 1 0 ${pt([cx - hole, cy])}Z`;
export const stickerStar = (cx: number, cy: number, r: number, inner = 0.48, n = 5, round = 1) =>
  stickerPoly(Array.from({ length: n * 2 }, (_, i): Vec => { const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2, k = i % 2 ? inner : 1; return [cx + Math.cos(a) * r * k, cy + Math.sin(a) * r * k]; }), round);
/** A four-pointed sparkle. */
export function stickerSpark(cx: number, cy: number, r: number, pinch = 0.28) {
  const q = r * pinch;
  return `M${pt([cx, cy - r])}Q${pt([cx + q, cy - q])} ${pt([cx + r, cy])}Q${pt([cx + q, cy + q])} ${pt([cx, cy + r])}Q${pt([cx - q, cy + q])} ${pt([cx - r, cy])}Q${pt([cx - q, cy - q])} ${pt([cx, cy - r])}Z`;
}

// ---- the sticker ----

export type View = 'right' | 'left' | 'front' | 'flat';
// (the face's turn in its plane and its lean back, in degrees; the slab's fall in units a 1.0 slab)
const VIEWS: Record<View, { tilt: Vec; ext: Vec }> = {
  right: { tilt: [-18, 36], ext: [-1.2, 5.6] }, left: { tilt: [18, 36], ext: [1.2, 5.6] }, front: { tilt: [0, 30], ext: [0, 5.6] }, flat: { tilt: [0, 0], ext: [0, 3.6] },
};

/**
 * One shape of a layer, its path data in the layer's units. `fill` makes it a body (`depth` > 0 gives it a slab, 1 a full
 * one; `side` the slab's colour, default the fill a shade deeper); no fill draws its path as an ink line. `tube` makes an
 * open path a body of that width (a shackle, a handle). `shine` lays the one highlight inside its upper-left edge. `on` the
 * colour it turns to as the layer's toggle throws. `line` its own outline (units) or false for none.
 */
export interface StickerShape { d: string; fill?: Swatch; side?: Swatch; on?: Swatch; depth?: number; tube?: number; shine?: boolean; line?: number | false; evenodd?: boolean }
/** A layer: shapes in face units (or a picture), its own rig about `pivot` (face units), `flat` for a layer not leaned (sparkles). */
export interface StickerLayer { shapes?: StickerShape[]; image?: CanvasImageSource & { width: number; height: number }; pivot?: Vec; rig?: Move | Move[]; flat?: boolean; at?: Vec; scale?: number }
export interface StickerOpts {
  x: number; y: number; size: number;
  /** The sticker as layers; or one of the sources below (each becomes one layer). */
  layers?: StickerLayer[];
  /** Path data in units (one string is one body). */
  shape?: string | StickerShape[];
  /** SVG path data, one string a path, in `box` [x, y, w, h] (default Lucide's 24 grid): the longest path the body (its slab and highlight), the rest details over it; `parts` override each, by its index in `svg`. */
  svg?: string | string[];
  box?: [number, number, number, number];
  parts?: Partial<StickerShape>[];
  /** A Lucide icon by name (graphics/lucide.ts, 1891 icons), drawn as svg. */
  icon?: IconName;
  /** A glyph or short word set in `family` (a type library face, default the film's claim face): $, %, a letter, a figure. */
  glyph?: string;
  family?: string;
  /** A picture (the brand's logo: mediaCanvas of loadImage(url, { canvas: true })): die-cut with a `border` of white (units), never redrawn. */
  image?: CanvasImageSource & { width: number; height: number };
  border?: number;
  /** The body's colour (default 'main'). */
  fill?: Swatch;
  palette?: Partial<StickerPalette>;
  /** Slab depth (1 the house slab, 0 flat, 2 a deep block). */
  slab?: number;
  /** Ink outline in units (default 1.6: about 5 px at 300 px). */
  outline?: number;
  view?: View;
  /** The whole sticker's rig, over its layers' own. */
  rig?: Move | Move[];
  /** Degrees the sticker is turned this frame: a move's turn that ends at 0 (a sticker never rests at a slant). */
  turn?: number;
  /** The source's body highlight (default true). */
  shine?: boolean;
  /** Rides a point followed through footage (loadFollow): x, y are its place on the follow's own frame. */
  track?: Ride;
}

const mul = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const tr = (x: number, y: number): M => [1, 0, 0, 1, x, y];
const lean = ([spin, by]: Vec): M => { const a = (spin * Math.PI) / 180, k = Math.cos((by * Math.PI) / 180); return [Math.cos(a), Math.sin(a) * k, -Math.sin(a), Math.cos(a) * k, 0, 0]; };
const apply = (m: M, [x, y]: Vec): Vec => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
/** A pose about a pivot (both in the same units). */
function posed(p: Pose, [px, py]: Vec): M {
  const a = (p.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return mul(tr(px + p.x, py + p.y), mul([c * p.sx, s * p.sx, -s * p.sy, c * p.sy, 0, 0], tr(-px, -py)));
}

const paths = new Map<string, Path2D>();
const pathOf = (d: string) => { let p = paths.get(d); if (!p) { if (paths.size > 4000) paths.clear(); p = new Path2D(d); paths.set(d, p); } return p; };

/** A glyph or word's outline as path data and its box, at 100 px. */
function glyphData(text: string, family: string, size = 100, ox = 0, oy = 0): { d: string; box: [number, number, number, number] } {
  let d = '', x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const see = (x: number, y: number) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); return `${r2(x)} ${r2(y)}`; };
  for (const k of textPathCommands(text, family, size, ox, oy) as { type: string; x?: number; y?: number; x1?: number; y1?: number; x2?: number; y2?: number }[]) {
    if (k.type === 'M') d += `M${see(k.x!, k.y!)}`;
    else if (k.type === 'L') d += `L${see(k.x!, k.y!)}`;
    else if (k.type === 'Q') d += `Q${see(k.x1!, k.y1!)} ${see(k.x!, k.y!)}`;
    else if (k.type === 'C') d += `C${see(k.x1!, k.y1!)} ${see(k.x2!, k.y2!)} ${see(k.x!, k.y!)}`;
    else if (k.type === 'Z') d += 'Z';
  }
  if (!d) throw new Error(`sticker: "${text}" has no outline in ${family}`);
  return { d, box: [x0, y0, x1 - x0, y1 - y0] };
}

/** A glyph or short word as path data, centred on (cx, cy) and `h` units tall (a coin's $, a badge's figure). */
export function stickerText(text: string, cx: number, cy: number, h: number, family: string = TYPE.claim) {
  const { box } = glyphData(text, family), k = h / box[3];
  return glyphData(text, family, 100 * k, cx - (box[0] + box[2] / 2) * k, cy - (box[1] + box[3] / 2) * k).d;
}

/** The layers a sticker's source makes. */
export function stickerLayers(o: Omit<StickerOpts, 'x' | 'y' | 'size'>): StickerLayer[] {
  if (o.layers) return o.layers;
  const fill = o.fill ?? 'main', shine = o.shine ?? true;
  if (o.image) return [{ image: o.image }];
  if (o.shape) return [{ shapes: typeof o.shape === 'string' ? [{ d: o.shape, fill, depth: 1, shine }] : o.shape }];
  // (a path in its own box, fitted to 86 units on its long side and centred; its longest path is the body, painted first
  // with the slab, the rest its details over it: a Lucide icon's outline before its strokes)
  const fit = (ds: string[], [bx, by, bw, bh]: [number, number, number, number]): StickerLayer => {
    const k = 86 / Math.max(bw, bh), body = ds.reduce((b, d, i) => (d.length > ds[b].length ? i : b), 0);
    const shapes = ds.map((d, i): StickerShape => ({ d, fill, depth: i === body ? 1 : 0, shine: i === body && shine, ...(o.parts?.[i] ?? {}) }));
    return { shapes: [shapes[body], ...shapes.filter((_, i) => i !== body)], at: [-(bx + bw / 2) * k, -(by + bh / 2) * k], scale: k };
  };
  if (o.glyph) { const g = glyphData(o.glyph, o.family ?? TYPE.claim); return [fit([g.d], g.box)]; }
  const ds = o.icon ? (LUCIDE as Record<string, readonly string[]>)[o.icon] : o.svg;
  if (!ds) throw new Error(`sticker: no source (layers, shape, svg, icon, glyph or image)${o.icon ? `: no Lucide icon "${o.icon}"` : ''}`);
  return [fit(typeof ds === 'string' ? [ds] : [...ds], o.box ?? [0, 0, 24, 24])];
}

// ---- a picture as a die-cut: its silhouette grown by the border (white) and the outline (ink), made once a size ----

type Cut = { face: HTMLCanvasElement; side: HTMLCanvasElement; ink: HTMLCanvasElement; pad: number; w: number; h: number };
const cuts = new WeakMap<object, Map<string, Cut>>();
const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
/** The source's alpha grown by r px, filled in one colour, on a canvas padded by `pad`. */
function grown(src: HTMLCanvasElement, r: number, colour: string, pad: number) {
  const c = canvas(src.width + pad * 2, src.height + pad * 2), g = c.getContext('2d')!;
  const rings = r <= 0 ? [0] : [r, r * 0.66, r * 0.33];
  for (const rr of rings) for (let i = 0, n = rr ? Math.max(12, Math.ceil((rr * Math.PI * 2) / 1.2)) : 1; i < n; i++) g.drawImage(src, pad + Math.cos((i / n) * Math.PI * 2) * rr, pad + Math.sin((i / n) * Math.PI * 2) * rr);
  g.globalCompositeOperation = 'source-in'; g.fillStyle = colour; g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'source-over';
  return c;
}
/** The box of a picture's visible pixels [x, y, w, h] in its own px (the whole picture when it has none). */
function alphaBox(img: CanvasImageSource & { width: number; height: number }): [number, number, number, number] {
  const c = canvas(img.width, img.height), g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3]! > 8) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return x1 < 0 ? [0, 0, img.width, img.height] : [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}

/** The picture's silhouette with its enclosed holes filled, opaque: every clear pixel the frame's edge cannot reach is filled. */
function filled(src: HTMLCanvasElement) {
  const W = src.width + 2, H = src.height + 2, c = canvas(W, H), g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(src, 1, 1);
  const img = g.getImageData(0, 0, W, H), d = img.data, out = new Uint8Array(W * H), stack = [0];
  out[0] = 1;
  while (stack.length) {
    const i = stack.pop()!, x = i % W, y = (i - x) / W;
    for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) if (j >= 0 && !out[j] && d[j * 4 + 3]! < 128) { out[j] = 1; stack.push(j); }
  }
  for (let i = 0; i < W * H; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; d[i * 4 + 3] = out[i] ? d[i * 4 + 3]! : 255; }
  g.putImageData(img, 0, 0);
  const r = canvas(src.width, src.height);
  r.getContext('2d')!.drawImage(c, 1, 1, src.width, src.height, 0, 0, src.width, src.height);
  return r;
}

function dieCut(img: CanvasImageSource & { width: number; height: number }, px: number, border: number, line: number, P: StickerPalette, side: string): Cut {
  const key = `${Math.round(px)}|${r2(border)}|${r2(line)}|${P.white}|${P.ink}|${side}`;
  let m = cuts.get(img); if (!m) cuts.set(img, (m = new Map()));
  let hit = m.get(key);
  if (!hit) {
    // (the mark itself, trimmed to its pixels, fitted to px on its long side; a solid of it with its holes filled, as a die-cut's
    // paper fills the counters of a ring or a letter, so no slab shows through them)
    const [bx, by, bw, bh] = alphaBox(img), k = px / Math.max(bw, bh), w = bw * k, h = bh * k, pad = Math.ceil(border + line + 2);
    const src = canvas(w, h); src.getContext('2d')!.drawImage(img, bx, by, bw, bh, 0, 0, w, h);
    const solid = filled(src);
    const face = grown(solid, border, P.white, pad); face.getContext('2d')!.drawImage(src, pad, pad);
    hit = { face, side: grown(solid, border, side, pad), ink: grown(solid, border + line, P.ink, pad), pad, w, h };
    if (m.size > 8) m.clear();
    m.set(key, hit);
  }
  return hit;
}

const dark = (c: string, ink: string) => mix(c, ink, 0.2);

let scratch: HTMLCanvasElement | null = null;
/**
 * Draws one sticker at film time t: centre (x, y), `size` px across. Returns its box [x, y, w, h] in px at rest.
 * Frame-pure: the same t draws the same pixels whatever was drawn before (paths and die-cuts are cached by value).
 * In a page it is drawn on a scratch canvas the size of its reach and laid on `c` in one drawImage: a Layer2D is a CPU
 * canvas (willReadFrequently), on which the slab's swept strokes rasterise about seven times slower (the plates bench).
 */
export function sticker(c: CanvasRenderingContext2D, t: number, o: StickerOpts): [number, number, number, number] {
  if (o.track) return ride(c, o.track, () => sticker(c, t, { ...o, track: undefined }));
  const box: [number, number, number, number] = [o.x - o.size / 2, o.y - o.size / 2, o.size, o.size];
  const native = typeof CanvasRenderingContext2D !== 'undefined' && typeof document !== 'undefined' && c instanceof CanvasRenderingContext2D ? CanvasRenderingContext2D.prototype : null;
  if (!native) { drawSticker(c, t, o); return box; }
  // (its reach: the body with its overshoot and slab, plus the farthest any of its moves travels, in the canvas's own px)
  const all = [...moves(o.rig), ...stickerLayers(o).flatMap((l) => moves(l.rig))];
  const R = (o.size / 100) * (80 + Math.max(0, ...all.map((m) => (m.preset === 'fly' ? Math.hypot(...(m.by ?? [-150, 70])) + 30 : Math.hypot(...(m.by ?? [0, 0])) * 1.5))));
  // (the context itself: a Layer2D hands out a recording proxy of it, which the native transform calls refuse)
  const raw = c.canvas.getContext('2d') as CanvasRenderingContext2D, T = native.getTransform.call(raw);
  const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => T.transformPoint(new DOMPoint(o.x + a * R, o.y + b * R)));
  const x0 = Math.max(0, Math.floor(Math.min(...pts.map((p) => p.x)))), y0 = Math.max(0, Math.floor(Math.min(...pts.map((p) => p.y))));
  const x1 = Math.min(c.canvas.width, Math.ceil(Math.max(...pts.map((p) => p.x)))), y1 = Math.min(c.canvas.height, Math.ceil(Math.max(...pts.map((p) => p.y))));
  if (x1 <= x0 || y1 <= y0) return box;
  // (its strokes floored as a Layer2D's are: engine/src/engine/stroke.ts)
  if (!scratch) { scratch = document.createElement('canvas'); floorStrokes(scratch.getContext('2d')!); }
  if (scratch.width < x1 - x0 || scratch.height < y1 - y0) { scratch.width = Math.max(scratch.width, x1 - x0); scratch.height = Math.max(scratch.height, y1 - y0); }
  const s = scratch.getContext('2d')!;
  s.setTransform(1, 0, 0, 1, 0, 0);
  s.clearRect(0, 0, x1 - x0, y1 - y0);
  s.setTransform(T.a, T.b, T.c, T.d, T.e - x0, T.f - y0);
  drawSticker(s, t, o);
  c.save();
  (native.setTransform as (this: CanvasRenderingContext2D, ...a: number[]) => void).call(raw, 1, 0, 0, 1, 0, 0);
  c.drawImage(scratch, 0, 0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
  c.restore();
  return box;
}

function drawSticker(c: CanvasRenderingContext2D, t: number, o: StickerOpts) {
  const P = stickerPalette(o.palette), colour = (s: Swatch) => (s[0] === '#' ? s : P[s as keyof StickerPalette]);
  const S = o.size / 100, view = VIEWS[o.view ?? 'right'], slab = o.slab ?? 1, W = o.outline ?? 1.6;
  const ext: Vec = [view.ext[0] * slab * S, view.ext[1] * slab * S], elen = Math.hypot(ext[0], ext[1]);
  const L = lean(view.tilt), g = rigMatrix(o.rig, t);
  const turn = ((o.turn ?? 0) * Math.PI) / 180;
  const base = mul(mul(tr(o.x, o.y), [S * Math.cos(turn), S * Math.sin(turn), -S * Math.sin(turn), S * Math.cos(turn), 0, 0]), g.m);
  const step = new DOMMatrix();
  c.save();
  c.miterLimit = 4;
  for (const layer of stickerLayers(o)) {
    const face = layer.flat ? ([1, 0, 0, 1, 0, 0] as M) : L;
    const r = rigMatrix(layer.rig, t, (p) => apply(face, p)), alpha = g.o * r.o, grow = g.grow * r.grow, pose = { on: r.on };
    if (alpha <= 0 || grow === 0) continue;
    const pre: M = layer.scale ? [layer.scale, 0, 0, layer.scale, layer.at?.[0] ?? 0, layer.at?.[1] ?? 0] : tr(layer.at?.[0] ?? 0, layer.at?.[1] ?? 0);
    const m = mul(mul(base, r.m), face);
    c.globalAlpha = Math.min(1, alpha);
    if (layer.image) { drawCut(c, layer.image, mul(m, pre), o, P, W * S, ext); continue; }
    const det = m[0] * m[3] - m[1] * m[2], dm = new DOMMatrix(mul(m, pre));
    for (const sh of layer.shapes ?? []) {
      const path = new Path2D(); path.addPath(pathOf(sh.d), dm);
      const lw = sh.line === false ? 0 : (sh.line ?? W) * S * grow, rule: CanvasFillRule = sh.evenodd ? 'evenodd' : 'nonzero';
      const body = sh.fill ? (sh.on ? mix(colour(sh.fill), colour(sh.on), pose.on) : colour(sh.fill)) : '';
      const tube = sh.tube ? sh.tube * S * grow * (layer.scale ?? 1) : 0;
      c.lineCap = c.lineJoin = 'round';
      const paint = (p: Path2D, top: boolean) => {
        if (tube) {
          if (lw) { c.strokeStyle = P.ink; c.lineWidth = tube + lw * 2; c.stroke(p); }
          c.strokeStyle = top ? body : sh.side ? colour(sh.side) : dark(body, P.ink); c.lineWidth = tube; c.stroke(p);
        } else {
          if (lw) { c.strokeStyle = P.ink; c.lineWidth = lw * 2; c.stroke(p); }
          c.fillStyle = top ? body : sh.side ? colour(sh.side) : dark(body, P.ink); c.fill(p, rule);
        }
      };
      const depth = sh.depth ?? 0;
      if (depth && body && elen > 0) {
        // the slab: the face swept along the fall, outlined as one, then the creases at its front corners (copies a little
        // under the outline's width apart: their ink strokes overlap into one envelope, and the side's fills cover their insides)
        const vx = ext[0] * depth, vy = ext[1] * depth, n = Math.min(64, Math.max(2, Math.ceil(Math.hypot(vx, vy) / Math.max(1, (lw || tube) * 0.9))));
        const sweep = new Path2D();
        for (let j = n; j >= 0; j--) { step.e = (vx * j) / n; step.f = (vy * j) / n; sweep.addPath(path, step); }
        paint(sweep, false);
        const marks = corners.get(sh.d);
        if (lw && marks?.length && !tube) {
          const pm = mul(m, pre), vl = Math.hypot(vx, vy) || 1;
          const faces = (nx: number, ny: number) => { const wx = (pm[3] * nx - pm[1] * ny) * Math.sign(det), wy = (pm[0] * ny - pm[2] * nx) * Math.sign(det); return (wx * vx + wy * vy) / (Math.hypot(wx, wy) * vl) > 0.05; };
          c.strokeStyle = P.ink; c.lineWidth = lw; c.beginPath();
          for (const [cx, cy, ax, ay, bx, by] of marks) if (faces(ax, ay) && faces(bx, by)) { const [px, py] = apply(pm, [cx, cy]); c.moveTo(px, py); c.lineTo(px + vx, py + vy); }
          c.stroke();
        }
      }
      if (body) {
        paint(path, true);
        if (sh.shine && !tube) {
          // the one highlight: the face in white, then itself again pushed down-right, leaving a crescent inside its upper-left edge
          const k = 2.4 * S * grow, inner = new Path2D(); inner.addPath(path, new DOMMatrix([1, 0, 0, 1, k * 0.55, k]));
          c.save(); c.clip(path, rule); c.fillStyle = mix(body, '#FFFFFF', 0.75); c.fill(path, rule); c.fillStyle = body; c.fill(inner, rule); c.restore();
        }
      } else if (lw) { c.strokeStyle = P.ink; c.lineWidth = lw; c.stroke(path); }
    }
  }
  c.restore();
}

/** A picture's die-cut: the ink grown swept along the fall, the side swept over it, the ink again at the top, then the face. */
function drawCut(c: CanvasRenderingContext2D, img: CanvasImageSource & { width: number; height: number }, m: M, o: StickerOpts, P: StickerPalette, w: number, ext: Vec) {
  // (made at the size it is drawn at rest, 86 units on the long side: one canvas px is 1/S units)
  const S = o.size / 100, cut = dieCut(img, 86 * S, (o.border ?? 3.2) * S, Math.max(1, w), P, dark(P.white, P.ink));
  const place = mul(m, [1 / S, 0, 0, 1 / S, -(cut.w / 2 + cut.pad) / S, -(cut.h / 2 + cut.pad) / S]);
  const n = Math.min(32, Math.max(2, Math.ceil(Math.hypot(ext[0], ext[1]) / 1.5)));
  const at = (src: HTMLCanvasElement, j: number) => { c.save(); c.translate((ext[0] * j) / n, (ext[1] * j) / n); c.transform(...place); c.drawImage(src, 0, 0); c.restore(); };
  for (let j = n; j >= 0; j--) at(cut.ink, j);
  for (let j = n; j >= 1; j--) at(cut.side, j);
  at(cut.ink, 0);
  at(cut.face, 0);
}

// ---- icon walls ----

export interface WallSlot { x: number; y: number; size: number; at: number; i: number }
/**
 * Where n stickers sit in a box [x, y, w, h]: `grid` rows and columns that best fill it (or `cols`), or `scatter` the same
 * cells jittered and sized by `seed` (never turned: a sticker rests straight), never overlapping. `at`: each slot's start for an entry rig, `stagger` s apart
 * outward from the middle from `t0`. `fill`: a sticker's share of its cell (default 0.78).
 */
export function stickerWall(n: number, [bx, by, bw, bh]: [number, number, number, number], o: { mode?: 'grid' | 'scatter'; cols?: number; seed?: number; t0?: number; stagger?: number; fill?: number } = {}): WallSlot[] {
  if (n <= 0) return [];
  let cols = o.cols ?? 1;
  if (!o.cols) { let best = -1; for (let k = 1; k <= n; k++) { const rows = Math.ceil(n / k), s = Math.min(bw / k, bh / rows); if (s > best + 1e-6) { best = s; cols = k; } } }
  const rows = Math.ceil(n / cols), cw = bw / cols, ch = bh / rows, cell = Math.min(cw, ch), rnd = mulberry32(o.seed ?? 7), scatter = o.mode === 'scatter';
  const slots = Array.from({ length: n }, (_, i): WallSlot => {
    const r = Math.floor(i / cols), inRow = r === rows - 1 ? n - r * cols : cols, col = i - r * cols;
    let x = bx + (bw - inRow * cw) / 2 + (col + 0.5) * cw, y = by + (r + 0.5) * ch, size = cell * (o.fill ?? 0.78);
    if (scatter) { const k = 0.82 + rnd() * 0.3; size *= k; x += (rnd() - 0.5) * (cw - size) * 0.9; y += (rnd() - 0.5) * (ch - size) * 0.9; }
    return { x, y, size, at: 0, i };
  });
  const cx = bx + bw / 2, cy = by + bh / 2;
  [...slots].sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy) || a.i - b.i).forEach((s, k) => { s.at = (o.t0 ?? 0) + k * (o.stagger ?? 0.09); });
  return slots;
}
