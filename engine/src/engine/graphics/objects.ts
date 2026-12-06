// Everyday objects (ENGINE.md section 6): the phone in a hand, the laptop, the card, the router, the receipt... drawn
// to their real proportions (every dimension in mm, taken from the real thing: DIMS) in two renderings:
//   'fill'  a clean illustration with its material: an aluminium edge, glass catching the light, skin, glaze, a soft
//           contact shadow, and the paper's tooth on a paper ground (`tooth: true`)
//   'line'  technical line work: structure lines (3 px), fine detail (2 px), hatching on the shadow side (1.5 px),
//           every solid knocked out of the ground, for the print and blueprint grounds (`on`)
// Each call draws one object at (x, y), `size` px for the dimension its DIMS entry names first, and returns its
// anchors in screen px: a device's screen rect (draw a capture or a UI into it, or pass `content`), a hand's
// fingertip, a lid's hinge, a slot. Every state is a parameter (a lid's angle, a shackle, a level, a press): time it
// with tapPress and blink here, or util's keys(); nothing is kept between frames.
//
//   const mm = 820 / DIMS.phone.h;                          // one scale for every object in the shot: true sizes
//   const ph = phone(c, 540, 860, 820, { lit: keys(tf, [[tap, 0], [tap + 0.25, 1]]), content: (c, r) => ui(c, r) });
//   hand(c, 610, 1010, DIMS.hand.l * mm, { pose: 'tap', press: tapPress(tf, tap), angle: -0.3 });
import { swatch, type Surface, type Swatch } from './swatch';
import { paper } from './props';
import { castShadow } from './shadow';
import { sectionLines, PENS, crosses } from './ink';
import { HEX, rgba, mix, shade as dark, light } from '../palette';
import { F, font, layout } from '../type';
import { clamp, lerp, mulberry32, noise1, hexToLinear, TAU, EASE } from '../util';
import { W, H } from '../../format';
import { markCanvas } from '../legible';
import { logEnter } from '../motionlog';

type P = [number, number];
type Rect = [number, number, number, number];
type RGB = [number, number, number];
type Paint = string | CanvasGradient | CanvasPattern;
const DEG = Math.PI / 180;
/** The elevation the front views of a laptop, a case and a router are seen from (a little above). */
const EL = 20 * DEG;

/** The real sizes, in mm. Draw several objects at one scale (px per mm) and they keep their true sizes together. */
export const DIMS = {
  phone: { h: 147.6, w: 71.6, d: 7.8 },
  hand: { l: 190, w: 84 },
  laptop: { w: 304, d: 215, lid: 212 },
  watch: { h: 41, w: 35, band: 20 },
  budsCase: { w: 60.6, h: 45.2, d: 21.7 },
  bud: { h: 30.9, w: 21.8 },
  router: { w: 240, h: 38, d: 150, antenna: 165 },
  charger: { h: 38, w: 28 },
  cable: { d: 3.2 },
  cell: { AA: { h: 50.5, w: 14.5 }, '18650': { h: 65.2, w: 18.6 } },
  level: { w: 27.4, h: 12 },
  card: { w: 85.6, h: 53.98, r: 3.18 },
  key: { l: 56 },
  envelope: { w: 220, h: 110 },
  receipt: { w: 80 },
  mug: { h: 95, w: 82 },
  lamp: { h: 310 },
  parcel: { w: 300, h: 200, d: 200 },
  bottle: { bottle: { h: 200, w: 66 }, jar: { h: 110, w: 84 }, pump: { h: 175, w: 44 }, dropper: { h: 130, w: 40 } },
} as const;

/** How an object is drawn. */
export type ObjectLook = 'fill' | 'line';
export interface ObjectOpts {
  /** 'fill' (default): an illustration with its material; 'line': technical line work. */
  look?: ObjectLook;
  /** The ground under it: 'bone' a light one (default), 'ink' a dark one, 'print' a PrintPlate's ink layer (line look). */
  on?: Surface;
  /** A turn about its position, radians. */
  angle?: number;
  /** Its shadow: the lift of a thing lying on the sheet (0 none; each object has its default), or a standing thing's contact shadow's strength. */
  shadow?: number;
  /** Fill look: the paper's tooth over its surfaces (on a paper ground). */
  tooth?: boolean;
  alpha?: number;
  /** Line look: the structure lines' px (default 3; detail two thirds of it, hatching half). */
  weight?: number;
}
export interface ObjectAnchors {
  /** Its bounding box on screen, px. */
  box: Rect;
  /** Screen px per real mm (draw the next object at the same scale). */
  mm: number;
  /** Where it was placed. */
  at: P;
}

// ---- colour ----

function rgbOf(s: string): RGB {
  const v = (HEX as Record<string, string>)[s] ?? s;
  const h = /^#[0-9a-f]{3}$/i.test(v) ? '#' + [...v.slice(1)].map((ch) => ch + ch).join('') : v;
  if (!/^#[0-9a-f]{6}$/i.test(h)) throw new Error(`objects: "${s}" is not a palette role or a #RRGGBB colour`);
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const css = (c: RGB, a = 1) => `rgba(${Math.round(clamp(c[0], 0, 255))},${Math.round(clamp(c[1], 0, 255))},${Math.round(clamp(c[2], 0, 255))},${a})`;

// ---- the frame: an object's own mm, placed and turned ----

interface Fr {
  c: CanvasRenderingContext2D; k: number; line: boolean; sw: Swatch; o: ObjectOpts;
  x: number; y: number; cos: number; sin: number; flip: number; ox: number; oy: number; sy: number;
}

/** Opens an object's frame: its mm at (x, y), turned by o.angle, `k` px a mm, mirrored by `flip`, `origin` (mm) on (x, y). */
function open(c: CanvasRenderingContext2D, x: number, y: number, k: number, o: ObjectOpts, at: { flip?: boolean; origin?: P; sy?: number } = {}): Fr {
  const a = o.angle ?? 0, flip = at.flip ? -1 : 1, [ox, oy] = at.origin ?? [0, 0], sy = at.sy ?? 1;
  c.save();
  c.translate(x, y);
  if (a) c.rotate(a);
  c.scale(k * flip, k * sy);
  if (ox || oy) c.translate(-ox, -oy);
  if (o.alpha !== undefined) c.globalAlpha *= clamp(o.alpha);
  c.lineJoin = 'round'; c.lineCap = 'round';
  return { c, k, line: o.look === 'line', sw: swatch(o.on ?? 'bone'), o, x, y, cos: Math.cos(a), sin: Math.sin(a), flip, ox, oy, sy };
}
const close = (f: Fr) => f.c.restore();
/** A point of the object (mm) on screen (px). */
function pt(f: Fr, [mx, my]: P): P {
  const u = f.flip * (mx - f.ox) * f.k, v = (my - f.oy) * f.sy * f.k;
  return [f.x + f.cos * u - f.sin * v, f.y + f.sin * u + f.cos * v];
}
/** A rect of the object (mm) as its box on screen (px): exact when it is upright. */
function box(f: Fr, [x, y, w, h]: Rect): Rect {
  const q = [pt(f, [x, y]), pt(f, [x + w, y]), pt(f, [x, y + h]), pt(f, [x + w, y + h])];
  const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys);
  return [x0, y0, Math.max(...xs) - x0, Math.max(...ys) - y0];
}
/** What the line look knocks a solid out with: the ground, or on a dark one its raised sheet's tone (pure black reads as a hole); opaque, so no inner part shows through. */
const knock = (f: Fr) => (f.o.on === 'ink' ? rgba('ink2', 1) : f.sw.ground());
/** Screen px as the frame's mm. */
const px = (f: Fr, v: number) => v / f.k;
/**
 * How far (mm) from `from` a limb must run to leave the canvas whichever way it points: to the canvas's farthest
 * corner, in the frame's mm (the context's transform undone). A forearm runs this far, so its end is never seen.
 */
function offCanvas(f: Fr, from: P): number {
  const m = f.c.getTransform(), { width, height } = f.c.canvas, det = m.a * m.d - m.b * m.c;
  let far = 0;
  for (const [X, Y] of [[0, 0], [width, 0], [0, height], [width, height]] as P[]) {
    const dx = X - m.e, dy = Y - m.f;
    far = Math.max(far, Math.hypot((m.d * dx - m.c * dy) / det - from[0], (m.a * dy - m.b * dx) / det - from[1]));
  }
  return far;
}
/** A line look's width (mm): the structure weight times m (detail 0.67, hatching 0.5). */
// (the line look is ink's technical pen: its structure width, detail and hatch at its fractions)
const wt = (f: Fr, m = 1) => px(f, (f.o.weight ?? PENS.technical.width) * m);

// ---- paths ----

function rr(x: number, y: number, w: number, h: number, r: number | number[], d = new Path2D()) {
  const lim = Math.max(0, Math.min(Math.abs(w), Math.abs(h)) / 2);
  d.roundRect(x, y, w, h, Array.isArray(r) ? r.map((v) => clamp(v, 0, lim)) : clamp(r, 0, lim));
  return d;
}
/** A rect with elliptical corners (a rounded rect seen from above or below). */
function rrXY(x: number, y: number, w: number, h: number, rx: number, ry: number, d = new Path2D()) {
  rx = clamp(rx, 0, w / 2); ry = clamp(ry, 0.001, h / 2);
  d.moveTo(x + rx, y); d.lineTo(x + w - rx, y);
  d.ellipse(x + w - rx, y + ry, rx, ry, 0, -Math.PI / 2, 0); d.lineTo(x + w, y + h - ry);
  d.ellipse(x + w - rx, y + h - ry, rx, ry, 0, 0, Math.PI / 2); d.lineTo(x + rx, y + h);
  d.ellipse(x + rx, y + h - ry, rx, ry, 0, Math.PI / 2, Math.PI); d.lineTo(x, y + ry);
  d.ellipse(x + rx, y + ry, rx, ry, 0, Math.PI, Math.PI * 1.5);
  d.closePath();
  return d;
}
/** A rounded rect with continuous corners (a device's): each corner eases in over 1.25 r, its apex where a circle of radius r would be. */
function squircle(x: number, y: number, w: number, h: number, r: number, d = new Path2D()) {
  const s = Math.min(r * 1.25, w / 2, h / 2), a = 0.29 * s;
  d.moveTo(x + s, y);
  d.lineTo(x + w - s, y); d.bezierCurveTo(x + w - a, y, x + w, y + a, x + w, y + s);
  d.lineTo(x + w, y + h - s); d.bezierCurveTo(x + w, y + h - a, x + w - a, y + h, x + w - s, y + h);
  d.lineTo(x + s, y + h); d.bezierCurveTo(x + a, y + h, x, y + h - a, x, y + h - s);
  d.lineTo(x, y + s); d.bezierCurveTo(x, y + a, x + a, y, x + s, y);
  d.closePath();
  return d;
}
/** A tapered capsule from a (radius ra) to b (rb), wound as arcs are (so capsules, arcs and rects unite under nonzero). */
function capsule(a: P, b: P, ra: number, rb: number, d = new Path2D()) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
  if (L < 1e-6) { d.moveTo(a[0] + Math.max(ra, rb), a[1]); d.arc(a[0], a[1], Math.max(ra, rb), 0, TAU); return d; }
  const th = Math.atan2(dy, dx), be = Math.acos(clamp((ra - rb) / L, -0.999, 0.999));
  d.moveTo(b[0] + rb * Math.cos(th - be), b[1] + rb * Math.sin(th - be));
  d.arc(b[0], b[1], rb, th - be, th + be);
  d.arc(a[0], a[1], ra, th + be, th + TAU - be);
  d.closePath();
  return d;
}
const circle = (x: number, y: number, r: number, d = new Path2D()) => { d.moveTo(x + r, y); d.arc(x, y, r, 0, TAU); return d; };
const ellipse = (x: number, y: number, rx: number, ry: number, rot = 0, d = new Path2D()) => { d.moveTo(x + rx * Math.cos(rot), y + rx * Math.sin(rot)); d.ellipse(x, y, rx, ry, rot, 0, TAU); return d; };
function poly(pts: P[], closed = true, d = new Path2D()) {
  pts.forEach(([x, y], i) => (i ? d.lineTo(x, y) : d.moveTo(x, y)));
  if (closed) d.closePath();
  return d;
}
/** A smooth closed curve through `pts` (Catmull-Rom), wound as arcs are. */
function spline(pts: P[], d = new Path2D()) {
  let area = 0;
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]!; area += p[0] * q[1] - q[0] * p[1]; });
  const q = area < 0 ? [...pts].reverse() : pts, n = q.length, at = (i: number) => q[(i + n) % n]!;
  d.moveTo(q[0]![0], q[0]![1]);
  for (let i = 0; i < n; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    d.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]);
  }
  d.closePath();
  return d;
}
/** A closed outline through `pts` with its corners rounded (each corner a curve between its edges' midpoints): straight runs stay straight. */
function soft(pts: P[], d = new Path2D()) {
  const n = pts.length, mid = (i: number): P => { const a = pts[i % n]!, b = pts[(i + 1) % n]!; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  d.moveTo(...mid(n - 1));
  for (let i = 0; i < n; i++) { const m = mid(i); d.quadraticCurveTo(pts[i]![0], pts[i]![1], m[0], m[1]); }
  d.closePath();
  return d;
}
const union = (ds: Path2D[]) => { const d = new Path2D(); for (const p of ds) d.addPath(p); return d; };

// ---- the painter ----

function lg(c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, stops: [number, string][]) {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  for (const [s, col] of stops) g.addColorStop(clamp(s), col);
  return g;
}
function rg(c: CanvasRenderingContext2D, x: number, y: number, r0: number, r1: number, stops: [number, string][]) {
  const g = c.createRadialGradient(x, y, r0, x, y, r1);
  for (const [s, col] of stops) g.addColorStop(clamp(s), col);
  return g;
}

interface SolidOpts {
  /** Fill look: an edge stroked round it (and its px). */
  edge?: string; ew?: number;
  /** Line look: the outline's weight (1 structure, 0.67 detail, 0 none), hatching over `hatch` (mm) every `gap` px. */
  lw?: number; hatch?: Rect; gap?: number; ang?: number;
  /** Line look: false leaves what is under it showing (a glass, an opening). */
  knock?: boolean;
}
/** A solid part: filled with its material (fill look), or knocked out of the ground and outlined (line look). */
function solid(f: Fr, d: Path2D, paint: Paint, s: SolidOpts = {}) {
  const c = f.c;
  if (f.line) {
    if (s.knock !== false) { c.fillStyle = knock(f); c.fill(d); }
    if (s.hatch) hatch(f, d, s.hatch, s.gap, s.ang);
    if ((s.lw ?? 1) > 0) { c.strokeStyle = f.sw.type(); c.lineWidth = wt(f, s.lw ?? 1); c.stroke(d); }
    return;
  }
  c.fillStyle = paint; c.fill(d);
  if (s.edge) { c.strokeStyle = s.edge; c.lineWidth = px(f, s.ew ?? 1); c.stroke(d); }
}
/** Parallel hatching inside d over `box` (mm), every `gap` screen px, at `ang`. */
function hatch(f: Fr, d: Path2D, [x, y, w, h]: Rect, gap = 7, ang = -Math.PI / 4, a = 0.9) {
  const c = f.c;
  c.save();
  c.clip(d);
  c.beginPath();
  // (ink's ruled hatch, the technical pen's section lines, over the box, clipped to the part)
  for (const [a0, a1] of sectionLines([[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]], px(f, gap), (-ang * 180) / Math.PI)) { c.moveTo(a0[0], a0[1]); c.lineTo(a1[0], a1[1]); }
  c.strokeStyle = f.sw.rule(a); c.lineWidth = wt(f, 0.5); c.stroke();
  c.restore();
}
/** Type set in mm, shaped at its size on screen (a font of a few px scaled up keeps that size's hinted spacing: its glyphs collide). */
function say(f: Fr, s: string, x: number, y: number) {
  const c = f.c, m = c.getTransform(), z = Math.hypot(m.a, m.b) || 1, ft = c.font;
  c.save(); c.translate(x, y); c.scale(1 / z, 1 / z); c.font = ft.replace(/([\d.]+)px/, (_, n: string) => `${Number(n) * z}px`); c.fillText(s, 0, 0); c.restore();
}
/** A detail line: the line look's ink (weight m), or in the fill look `colour` at `w` px. */
function detail(f: Fr, d: Path2D, colour: string, w = 1, m = 0.67) {
  const c = f.c;
  c.strokeStyle = f.line ? f.sw.type() : colour;
  c.lineWidth = f.line ? wt(f, m) : px(f, w);
  c.stroke(d);
}
/** A fill-look-only touch (shading, a highlight): skipped in line work. */
function tone(f: Fr, d: Path2D, paint: Paint) {
  if (f.line) return;
  f.c.fillStyle = paint; f.c.fill(d);
}
/**
 * The shadow a thing lying on the sheet casts from `lift` (0 flat on it .. 1 held above it): the shared castShadow
 * (shadow.ts), its layers sized in screen px at any scale, not in the frame's mm.
 */
function shadow(f: Fr, d: Path2D, lift: number) {
  if (f.line || !(lift > 0)) return;
  const c = f.c;
  c.save();
  c.scale(1 / f.k, 1 / f.k);
  castShadow(c, () => { c.save(); c.scale(f.k, f.k); c.fill(d); c.restore(); }, { height: lift });
  c.restore();
}
/** The contact shadow of a thing standing on a surface (fill), or the ground line it stands on (line). */
function floor(f: Fr, cx: number, cy: number, rx: number, ry: number, a = 0.3) {
  const c = f.c;
  if (f.line) {
    c.beginPath(); c.moveTo(cx - rx * 1.2, cy); c.lineTo(cx + rx * 1.2, cy);
    c.strokeStyle = f.sw.rule(0.9); c.lineWidth = wt(f, 0.5); c.stroke();
    return;
  }
  const s = a * (f.o.shadow ?? 1);
  if (!(s > 0)) return;
  c.save();
  c.translate(cx, cy); c.scale(1, ry / rx);
  c.fillStyle = rg(c, 0, 0, 0, rx, [[0, `rgba(22,14,6,${s})`], [0.45, `rgba(22,14,6,${s * 0.55})`], [1, 'rgba(22,14,6,0)']]);
  c.beginPath(); c.arc(0, 0, rx, 0, TAU); c.fill();
  c.restore();
}
/** Fill look on a paper ground: the paper's tooth multiplied over the object (its fibres at the sheet's own scale). */
function tooth(f: Fr, d: Path2D) {
  if (f.line || !f.o.tooth) return;
  const c = f.c, pat = paper(c, 'white');
  pat.setTransform(new DOMMatrix().scale(1 / f.k));
  c.save(); c.globalCompositeOperation = 'multiply'; c.globalAlpha *= 0.7; c.fillStyle = pat; c.fill(d); c.restore();
  pat.setTransform(new DOMMatrix());
}
/**
 * A scene's own drawing inside a screen: `draw(c, rect)` in the scene's px (rect: the screen upright, before the
 * object's turn, which the context carries), clipped to the screen, at `alpha`. `squash` {s, yb}: a screen seen
 * tilted (a laptop's lid): drawn upright and pressed to s of its height about its foot (rect is the upright one).
 */
function contentIn(f: Fr, clip: Path2D, r: Rect, draw: ((c: CanvasRenderingContext2D, rect: Rect) => void) | undefined, alpha: number, squash?: { s: number }) {
  if (!draw || !(alpha > 0)) return;
  const c = f.c, s = squash?.s ?? 1;
  if (s < 0.04) return;
  c.save();
  c.clip(clip);
  c.globalAlpha *= alpha;
  c.translate(f.ox, f.oy); c.scale(1 / (f.k * f.flip), 1 / (f.k * f.sy)); c.translate(-f.x, -f.y);
  const X = f.x + (r[0] - f.ox) * f.k, W = r[2] * f.k, yb = f.y + (r[1] + r[3] - f.oy) * f.k * f.sy, H = (r[3] * f.k * f.sy) / s;
  if (s !== 1) { c.translate(0, yb); c.scale(1, s); c.translate(0, -yb); }
  draw(c, [X, yb - H, W, H]);
  c.restore();
}

// ---- screens ----

const WALL: [string, string] = ['#24406f', '#6a7fb8'];
interface ScreenOpts {
  /** 0 off .. 1 on (default 1): the wallpaper and the content fade in with it. */
  lit?: number;
  /** The lit screen's gradient, top to bottom. */
  wallpaper?: [string, string];
  /** The scene's own picture in the screen: a capture, a UI, drawMedia (see contentIn). */
  content?: (c: CanvasRenderingContext2D, screen: Rect) => void;
}
/** A display: dark glass, the wallpaper as it lights, the scene's content, then the glass's reflection over it. */
function display(f: Fr, d: Path2D, r: Rect, o: ScreenOpts, squash?: { s: number }) {
  const c = f.c, [x, y, w, h] = r, lit = clamp(o.lit ?? 1);
  if (f.line) {
    c.fillStyle = knock(f); c.fill(d);
    if (lit > 0 && !o.content) { c.fillStyle = f.sw.accent(0.1 * lit); c.fill(d); }
  } else {
    c.fillStyle = lg(c, x, y, x + w * 0.4, y + h, [[0, '#1b1e23'], [1, '#0a0b0e']]); c.fill(d);
    if (lit > 0) {
      const [w0, w1] = o.wallpaper ?? WALL;
      c.save(); c.globalAlpha *= lit; c.fillStyle = lg(c, x, y, x + w * 0.3, y + h, [[0, w0], [1, w1]]); c.fill(d); c.restore();
    }
  }
  contentIn(f, d, r, o.content, lit, squash);
  glare(f, d, r, 1 - 0.5 * lit);
  if (f.line) detail(f, d, '', 1, 0.67);
}
/** Glass: a soft sheen and one reflection band (fill), or three short strokes across a corner (line). */
function glare(f: Fr, d: Path2D, [x, y, w, h]: Rect, k = 1) {
  const c = f.c;
  c.save();
  c.clip(d);
  if (f.line) {
    const s = Math.min(w, h), g = new Path2D();
    for (let i = 0; i < 3; i++) { const A = s * (0.14 + i * 0.075), m = s * 0.06; g.moveTo(x + w - A, y + m); g.lineTo(x + w - m, y + A); }
    c.strokeStyle = f.sw.rule(0.9); c.lineWidth = wt(f, 0.5); c.stroke(g);
  } else {
    c.fillStyle = lg(c, x, y, x + w, y + h * 0.7, [[0, `rgba(255,255,255,${0.09 * k})`], [0.5, `rgba(255,255,255,${0.025 * k})`], [1, 'rgba(255,255,255,0)']]);
    c.fillRect(x, y, w, h);
    c.beginPath();
    c.moveTo(x + w * 0.58, y - 1); c.lineTo(x + w + 1, y - 1); c.lineTo(x + w + 1, y + h * 0.1); c.lineTo(x - 1, y + h * 0.56); c.lineTo(x - 1, y + h * 0.4);
    c.closePath();
    c.fillStyle = `rgba(255,255,255,${0.04 * k})`; c.fill();
  }
  c.restore();
}

// ---- finishes ----

/** A device's metal and back: 'graphite', 'silver', 'blue', 'gold', or any colour (its tones made from it). */
export type Finish = 'graphite' | 'silver' | 'blue' | 'gold' | (string & {});
const FINISH: Record<string, [string, string, string, string]> = {
  graphite: ['#a2a5ab', '#55585e', '#232529', '#3a3c41'],
  silver: ['#f6f7f8', '#c8cbcf', '#868b91', '#e7e5e0'],
  blue: ['#b0bdcf', '#5b6b83', '#2a3444', '#4d5d76'],
  gold: ['#f6e8cc', '#d0b689', '#8c7149', '#efe3cb'],
};
/** [highlight, mid, shade, back] of a finish. */
function finishOf(name: string): [string, string, string, string] {
  const fin = FINISH[name];
  if (fin) return fin;
  const b = rgbOf(name);
  return [css(light(b, 0.5)), css(b), css(dark(b, 0.55)), css(b)];
}
const metal = (f: Fr, fin: string[], x0: number, y0: number, x1: number, y1: number) => lg(f.c, x0, y0, x1, y1, [[0, fin[0]!], [0.45, fin[1]!], [1, fin[2]!]]);
/** A rim of light along an edge (fill look): the top left catching it, fading round. */
function rim(f: Fr, d: Path2D, x0: number, y0: number, x1: number, y1: number, a = 0.6, w = 1.1) {
  if (f.line) return;
  const c = f.c;
  c.strokeStyle = lg(c, x0, y0, x1, y1, [[0, `rgba(255,255,255,${a})`], [1, 'rgba(255,255,255,0)']]);
  c.lineWidth = px(f, w); c.stroke(d);
}

// ---- the phone ----

export interface PhoneOpts extends ObjectOpts, ScreenOpts {
  /** 'front' (default: the screen), 'back' (the cameras) or 'side' (its 7.8 mm edge, the buttons on it). */
  view?: 'front' | 'back' | 'side';
  /** The front's camera cutout (default 'island'). */
  cutout?: 'island' | 'notch' | 'punch' | 'none';
  finish?: Finish;
}
export interface PhoneAnchors extends ObjectAnchors {
  /** The display, px (null in the back and side views); its corner radius `radius`. */
  screen: Rect | null; radius: number;
  /** The island, notch or punch hole, px. */
  island: Rect | null;
  top: P; bottom: P;
  /** The side button. */
  button: P;
}

/**
 * A phone, `size` px tall (DIMS.phone: 71.6 x 147.6 x 7.8 mm, its corners continuous, 12.2 mm): its metal band,
 * buttons standing proud of it, the black glass with the display set 3.3 mm in, the island 19.6 x 5.8 mm, the
 * glass's reflection over the screen; the back's camera plateau; the side's buttons and antenna bands.
 */
export function phone(c: CanvasRenderingContext2D, x: number, y: number, size: number, o: PhoneOpts = {}): PhoneAnchors {
  const D = DIMS.phone, view = o.view ?? 'front', H = D.h, W = view === 'side' ? D.d : D.w, k = size / H;
  const f = open(c, x, y, k, o), fin = finishOf(o.finish ?? 'graphite');
  const body = view === 'side' ? rr(-W / 2, -H / 2, W, H, 3.6) : squircle(-W / 2, -H / 2, W, H, 12.2);
  let screen: Rect | null = null, island: Rect | null = null;
  shadow(f, body, o.shadow ?? 0.25);
  // the buttons stand proud of the band: action and volume on the left, the side button on the right (mirrored on the back)
  if (view !== 'side') {
    const s = view === 'back' ? -1 : 1, B = new Path2D();
    for (const [y0, y1] of [[26, 33], [41, 52], [56, 67]] as const) rr(s < 0 ? W / 2 - 1.2 : -W / 2 - 0.55, -H / 2 + y0, 1.75, y1 - y0, 0.6, B);
    rr(s < 0 ? -W / 2 - 0.55 : W / 2 - 1.2, -H / 2 + 44, 1.75, 19, 0.6, B);
    solid(f, B, metal(f, fin, -W / 2, -H / 2, W / 2, H / 2), { lw: 0.67 });
  }
  if (view === 'side') {
    solid(f, body, lg(c, -W / 2, 0, W / 2, 0, [[0, fin[2]], [0.3, fin[0]], [0.62, fin[1]], [1, fin[2]]]), { edge: 'rgba(0,0,0,0.35)', ew: 0.8 });
    // the glass's edges front and back, the antenna bands, then the buttons on this face
    const g = new Path2D();
    for (const sx of [-W / 2 + 0.9, W / 2 - 0.9]) { g.moveTo(sx, -H / 2 + 3); g.lineTo(sx, H / 2 - 3); }
    for (const sy of [-H / 2 + 14, H / 2 - 14]) { g.moveTo(-W / 2, sy); g.lineTo(W / 2, sy); }
    detail(f, g, 'rgba(0,0,0,0.4)', 0.8, 0.5);
    const B = new Path2D();
    for (const [y0, y1] of [[26, 33], [41, 52], [56, 67]] as const) rr(-1.3, -H / 2 + y0, 2.6, y1 - y0, 1.3, B);
    solid(f, B, lg(c, -1.3, 0, 1.3, 0, [[0, fin[1]], [0.4, fin[0]], [1, fin[2]]]), { edge: 'rgba(0,0,0,0.45)', ew: 0.8, lw: 0.67 });
    rim(f, body, -W / 2, -H / 2, W / 2, 0);
  } else {
    solid(f, body, metal(f, fin, -W / 2, -H / 2, W / 2, H / 2));
    const glass = squircle(-W / 2 + 0.8, -H / 2 + 0.8, W - 1.6, H - 1.6, 11.4);
    if (view === 'front') {
      if (f.line) detail(f, glass, '', 1, 0.5); else { c.fillStyle = '#07080a'; c.fill(glass); }
      const sr: Rect = [-W / 2 + 3.3, -H / 2 + 3.3, W - 6.6, H - 6.6], disp = squircle(sr[0], sr[1], sr[2], sr[3], 9);
      display(f, disp, sr, o);
      screen = sr;
      const cut = o.cutout ?? 'island', top = sr[1], ink = f.line ? f.sw.type() : '#000';
      let hole: Path2D | null = null, lens: P | null = null;
      if (cut === 'island') { island = [-9.8, top + 1.9, 19.6, 5.8]; hole = rr(-9.8, top + 1.9, 19.6, 5.8, 2.9); lens = [6.5, top + 4.8]; }
      else if (cut === 'notch') {
        const w = 26.8, dep = 5.4, s = 1.2, r = 2.4;
        island = [-w / 2, top, w, dep];
        hole = new Path2D();
        hole.moveTo(-w / 2 - s, top - 0.3); hole.lineTo(-w / 2 - s, top); hole.quadraticCurveTo(-w / 2, top, -w / 2, top + s);
        hole.lineTo(-w / 2, top + dep - r); hole.quadraticCurveTo(-w / 2, top + dep, -w / 2 + r, top + dep);
        hole.lineTo(w / 2 - r, top + dep); hole.quadraticCurveTo(w / 2, top + dep, w / 2, top + dep - r);
        hole.lineTo(w / 2, top + s); hole.quadraticCurveTo(w / 2, top, w / 2 + s, top); hole.lineTo(w / 2 + s, top - 0.3); hole.closePath();
        lens = [5.2, top + 2.6];
      } else if (cut === 'punch') { island = [-1.8, top + 1.1, 3.6, 3.6]; hole = circle(0, top + 2.9, 1.8); lens = [0, top + 2.9]; }
      if (hole) { c.fillStyle = ink; c.fill(hole); }
      if (lens && !f.line) { c.fillStyle = rg(c, lens[0] - 0.3, lens[1] - 0.3, 0, 1.3, [[0, '#3a4766'], [0.6, '#141a28'], [1, '#05060a']]); c.fill(circle(lens[0], lens[1], 1.25)); }
    } else {
      const b = rgbOf(fin[3]);
      solid(f, glass, lg(c, -W / 2, -H / 2, W / 2, H / 2, [[0, css(light(b, 0.14))], [0.55, css(b)], [1, css(dark(b, 0.14))]]), { lw: 0.5 });
      // the camera plateau: two lenses on its diagonal, the flash, raised from the glass
      const bx = -W / 2 + 5, by = -H / 2 + 5, s = 31.5, plate = squircle(bx, by, s, s, 7.6);
      shadow(f, plate, 0.06);
      solid(f, plate, lg(c, bx, by, bx + s, by + s, [[0, css(light(b, 0.22))], [1, css(dark(b, 0.1))]]), { edge: css(dark(b, 0.3), 0.6), ew: 0.8, hatch: [bx, by, s, s], gap: 9 });
      for (const [lx, ly] of [[bx + 8.7, by + 8.7], [bx + 22.8, by + 22.8]] as P[]) {
        solid(f, circle(lx, ly, 6.9), metal(f, fin, lx - 7, ly - 7, lx + 7, ly + 7), { lw: 0.67 });
        solid(f, circle(lx, ly, 5.9), '#0b0c0f', { lw: 0.5 });
        if (!f.line) { c.fillStyle = rg(c, lx - 1, ly - 1, 0, 4.4, [[0, '#33405e'], [0.55, '#111726'], [1, '#030407']]); c.fill(circle(lx, ly, 4.3)); c.fillStyle = 'rgba(255,255,255,0.55)'; c.fill(circle(lx - 1.6, ly - 1.7, 0.7)); }
        else { c.fillStyle = f.sw.type(); c.fill(circle(lx, ly, 2.2)); }
      }
      solid(f, circle(bx + 22.8, by + 8.7, 2.7), lg(c, 0, by + 6, 0, by + 11.4, [[0, '#fbf6ea'], [1, '#d8cfbd']]), { edge: 'rgba(0,0,0,0.35)', ew: 0.6, lw: 0.5 });
      solid(f, circle(bx + 8.7, by + 22.8, 0.9), '#15171a', { lw: 0.5 });
    }
    rim(f, body, -W / 2, -H / 2, 0, 0);
  }
  tooth(f, body);
  const out: PhoneAnchors = {
    box: box(f, [-W / 2 - 0.6, -H / 2, W + 1.2, H]), mm: k, at: [x, y],
    screen: screen ? box(f, screen) : null, radius: 9 * k, island: island ? box(f, island) : null,
    top: pt(f, [0, -H / 2]), bottom: pt(f, [0, H / 2]), button: pt(f, [W / 2 + 0.5, -H / 2 + 53]),
  };
  close(f);
  return out;
}

// ---- the hand ----

export type HandPose = 'point' | 'tap' | 'swipe' | 'pinch';
/** Skin: a tone by name, or any colour. */
export type Skin = 'light' | 'fair' | 'medium' | 'olive' | 'brown' | 'deep' | (string & {});
const SKIN: Record<string, string> = { light: '#F2CDB1', fair: '#E4B490', medium: '#C88E63', olive: '#AD7A4E', brown: '#87573A', deep: '#5B3823' };
interface Tones { base: RGB; hi: RGB; lo: RGB; edge: RGB; nail: RGB; crease: RGB; palm: RGB }
function tonesOf(s: string): Tones {
  const b = rgbOf(SKIN[s] ?? s);
  return { base: b, hi: light(b, 0.2), lo: mix(b, [92, 34, 24], 0.32), edge: mix(b, [48, 20, 12], 0.55), nail: mix(light(b, 0.42), [255, 214, 206], 0.35), crease: mix(b, [66, 28, 16], 0.5), palm: mix(b, [255, 200, 186], 0.14) };
}
const SLEEVE = '#3E4B5E';

export interface HandOpts extends ObjectOpts {
  /** 'point' (default), 'tap' (a point that presses: `press`), 'swipe' (a point carried along a path) or 'pinch' (`spread`). */
  pose?: HandPose;
  /** A tap's press, 0..1 (tapPress): the hand pushes in, the fingertip flexes, its shadow closes up. */
  press?: number;
  /** A pinch's spread, 0 (the tips close) .. 1 (wide apart, default). */
  spread?: number;
  skin?: Skin;
  /** 'right' (default) or 'left' (mirrored). */
  side?: 'right' | 'left';
  /** The sleeve's colour, or false for a bare forearm (either runs off the canvas: its end is never seen). */
  sleeve?: string | false;
}
export interface HandAnchors extends ObjectAnchors {
  /** The index fingertip (where it is placed, but for a pinch: the midpoint of the tips). */
  tip: P;
  /** The thumb's tip. */
  thumb: P;
  wrist: P;
  /** The index's knuckle. */
  knuckle: P;
}

// the fingers of a right hand seen from the back, fingers up, the wrist crease at 0 (mm): each knuckle (MCP), its
// three bones and its radius at the knuckle, the two joints and the tip
const FINGERS: { mcp: P; len: [number, number, number]; r: [number, number, number, number]; lean: number }[] = [
  { mcp: [-24, -97], len: [41, 24, 19], r: [9.6, 8.9, 8.2, 7.6], lean: -2 },
  { mcp: [-5, -102], len: [46, 28, 20], r: [9.8, 9.1, 8.3, 7.7], lean: 0 },
  { mcp: [13, -98], len: [43, 27, 19], r: [9.1, 8.5, 7.8, 7.2], lean: 4 },
  { mcp: [29, -88], len: [33, 19, 17], r: [8.1, 7.5, 6.9, 6.4], lean: 9 },
];
// the thumb from its base joint (CMC) at the side of the palm: its metacarpal is the heel of the hand's thumb side
// (merged with it), the two bones past its knuckle are the short thick thumb itself
const THUMB = { cmc: [-28, -28] as P, len: [40, 30, 24], r: [15, 13, 11.6, 10] };
// the back of the hand (wrist right, up the little finger's side, over the knuckles, down the thumb's side)
const PALM: P[] = [[29, 6], [34, -20], [39, -55], [39.5, -78], [34, -92], [22, -100], [13, -105], [4, -106], [-5, -109], [-14, -106], [-24, -104], [-33, -98], [-36, -80], [-34, -55], [-30, -25], [-29, 6]];

type Pose = { fingers: [number, number, number, number][]; thumb: [number, number, number] };
function poseOf(pose: HandPose, press: number, spread: number): Pose {
  const curl = (s: number): [number, number, number, number] => [80 + s, 95, 40, s * 0.4];
  // (a pinch's thumb past its knuckle is solved to meet the index tip: these are its open angles)
  if (pose === 'pinch') {
    const s = spread;
    return { fingers: [[lerp(45, 8, s), lerp(42, 8, s), lerp(25, 4, s), lerp(-26, 2, s)], curl(0), curl(3), curl(6)], thumb: [lerp(-8, -34, s), -30, -14] };
  }
  // the thumb angles in across the hand from its knuckle, toward the curled middle finger, over the index's root
  if (pose === 'swipe') return { fingers: [[6, 10, 6, -3], [58, 75, 30, 1], [66, 85, 35, 4], [72, 90, 38, 8]], thumb: [-30, 8, 36] };
  return { fingers: [[0, 4 + 6 * press, 2 + 24 * press, -2], curl(0), curl(2), curl(5)], thumb: [-26, 14, 44] };
}
interface Bone { a: P; b: P; ra: number; rb: number; dir: P; foreshort: number }
/** A finger's visible bones in projection: each bone's length times the cosine of the flex so far, hidden past 85 degrees. */
function bones(mcp: P, len: number[], r: number[], dirDeg: number, flex: number[]): Bone[] {
  const dir: P = [Math.sin(dirDeg * DEG), -Math.cos(dirDeg * DEG)], out: Bone[] = [];
  let p = mcp, cum = 0;
  for (let j = 0; j < 3; j++) {
    cum += flex[j]!;
    if (cum >= 85) {
      // the bone turns away: what shows is its joint's rounded end, a little past the last
      const c = Math.max(0, Math.cos(cum * DEG)) + 0.08;
      const q: P = [p[0] + dir[0] * len[j]! * c, p[1] + dir[1] * len[j]! * c];
      out.push({ a: p, b: q, ra: r[j]!, rb: r[j]! * 0.98, dir, foreshort: c });
      break;
    }
    const c = Math.cos(cum * DEG), q: P = [p[0] + dir[0] * len[j]! * c, p[1] + dir[1] * len[j]! * c];
    out.push({ a: p, b: q, ra: r[j]!, rb: r[j + 1]!, dir, foreshort: c });
    p = q;
  }
  return out;
}
const tipOf = (bs: Bone[]): P => { const b = bs[bs.length - 1]!; return [b.b[0] + b.dir[0] * b.rb, b.b[1] + b.dir[1] * b.rb]; };
/** The thumb's bones from its base, each at its angle from straight up (degrees). */
function thumbBones(ang: number[]): Bone[] {
  const out: Bone[] = [];
  let p = THUMB.cmc;
  for (let j = 0; j < 3; j++) {
    const dir: P = [Math.sin(ang[j]! * DEG), -Math.cos(ang[j]! * DEG)], q: P = [p[0] + dir[0] * THUMB.len[j]!, p[1] + dir[1] * THUMB.len[j]!];
    out.push({ a: p, b: q, ra: THUMB.r[j]!, rb: THUMB.r[j + 1]!, dir, foreshort: 1 });
    p = q;
  }
  return out;
}
/** The thumb past its knuckle bent to put its tip on T (two bones, the joint bulging out, away from the fingers); as near as it reaches. */
function thumbTo(bs: Bone[], T: P): Bone[] {
  const M = bs[0]!.b, L1 = THUMB.len[1]!, L2 = THUMB.len[2]! + THUMB.r[3]!, dx = T[0] - M[0], dy = T[1] - M[1];
  const d = clamp(Math.hypot(dx, dy), Math.abs(L1 - L2) + 1e-3, L1 + L2 - 1e-3), base = Math.atan2(dy, dx);
  const a = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
  const js = [base + a, base - a].map((g): P => [M[0] + Math.cos(g) * L1, M[1] + Math.sin(g) * L1]);
  const J = js[0]![0] < js[1]![0] ? js[0]! : js[1]!, u: P = [(J[0] - M[0]) / L1, (J[1] - M[1]) / L1];
  const e = Math.hypot(T[0] - J[0], T[1] - J[1]) || 1, v: P = [(T[0] - J[0]) / e, (T[1] - J[1]) / e];
  return [bs[0]!, { ...bs[1]!, a: M, b: J, dir: u }, { ...bs[2]!, a: J, b: [J[0] + v[0] * THUMB.len[2]!, J[1] + v[1] * THUMB.len[2]!], dir: v }];
}

/** A finger's nail: along `dir` ending `gap` mm short of the tip `tip`, `len` long, `w` wide. */
function nail(f: Fr, tn: Tones, tip: P, dir: P, len: number, w: number, blanch = 0, gap = 1.4) {
  if (len < 1) return;
  const c = f.c, ang = Math.atan2(dir[1], dir[0]);
  c.save();
  c.translate(tip[0] - dir[0] * (gap + len), tip[1] - dir[1] * (gap + len));
  c.rotate(ang);
  const d = rr(0, -w / 2, len, w, [w * 0.42, w * 0.5, w * 0.5, w * 0.42]);
  if (f.line) { c.strokeStyle = f.sw.type(); c.lineWidth = wt(f, 0.5); c.stroke(d); c.restore(); return; }
  c.fillStyle = css(mix(tn.nail, [255, 248, 244], blanch * 0.5)); c.fill(d);
  // the free edge, a highlight down its side, the cuticle
  c.save(); c.clip(d);
  c.fillStyle = css(light(tn.nail, 0.3 + blanch * 0.35)); c.fillRect(len - 1.4, -w, 3, w * 2);
  c.fillStyle = 'rgba(255,255,255,0.4)'; c.fill(rr(len * 0.18, -w * 0.32, len * 0.6, w * 0.16, w * 0.08));
  c.restore();
  c.strokeStyle = css(tn.edge, 0.55); c.lineWidth = px(f, 0.9); c.stroke(d);
  const cu = new Path2D(); cu.moveTo(-0.6, -w * 0.42); cu.quadraticCurveTo(-1.6, 0, -0.6, w * 0.42);
  c.strokeStyle = css(tn.crease, 0.45); c.lineWidth = px(f, 1); c.stroke(cu);
  c.restore();
}
/** Knuckle wrinkles across a finger at p: n short arcs, bulging toward the tip. */
function wrinkles(f: Fr, tn: Tones, p: P, dir: P, r: number, n: number) {
  const d = new Path2D(), nx = -dir[1], ny = dir[0];
  for (let i = 0; i < n; i++) {
    const o = (i - (n - 1) / 2) * 1.7, w = r * (0.55 - Math.abs(i - (n - 1) / 2) * 0.12), cx = p[0] + dir[0] * o, cy = p[1] + dir[1] * o;
    d.moveTo(cx - nx * w, cy - ny * w); d.quadraticCurveTo(cx + dir[0] * 1.1, cy + dir[1] * 1.1, cx + nx * w, cy + ny * w);
  }
  if (f.line) { f.c.strokeStyle = f.sw.type(0.8); f.c.lineWidth = wt(f, 0.4); f.c.stroke(d); return; }
  f.c.strokeStyle = css(tn.crease, 0.38); f.c.lineWidth = px(f, 0.9); f.c.stroke(d);
}
/** A gradient across a bone (light on the side toward the light, up and left; shade on the other). */
function across(f: Fr, b: Bone, tn: Tones, a = 1) {
  const n: P = [-b.dir[1], b.dir[0]], m: P = [(b.a[0] + b.b[0]) / 2, (b.a[1] + b.b[1]) / 2], r = Math.max(b.ra, b.rb);
  const s = n[0] + n[1] > 0 ? -1 : 1;
  return lg(f.c, m[0] + n[0] * r * s, m[1] + n[1] * r * s, m[0] - n[0] * r * s, m[1] - n[1] * r * s, [[0, css(tn.hi, 0.55 * a)], [0.32, css(tn.hi, 0)], [0.66, css(tn.lo, 0)], [1, css(tn.lo, 0.42 * a)]]);
}
/** The sleeve over a forearm from y0 down to y1 (mm), `w0` wide at its cuff. */
function sleeve(f: Fr, colour: string, cx: number, y0: number, y1: number, w0: number, w1: number) {
  const c = f.c, b = rgbOf(colour), d = new Path2D();
  d.moveTo(cx - w0 / 2, y0); d.quadraticCurveTo(cx, y0 + 5, cx + w0 / 2, y0); d.lineTo(cx + w1 / 2, y1); d.lineTo(cx - w1 / 2, y1); d.closePath();
  solid(f, d, lg(c, cx - w0 / 2, 0, cx + w0 / 2, 0, [[0, css(light(b, 0.12))], [0.4, css(b)], [1, css(dark(b, 0.35))]]), { edge: css(dark(b, 0.5)), ew: 1.2 });
  const cuff = new Path2D(); cuff.moveTo(cx - w0 / 2 + 0.6, y0 + 12); cuff.quadraticCurveTo(cx, y0 + 17, cx + w0 / 2 + 0.4, y0 + 12);
  const folds = new Path2D(); folds.moveTo(cx - w0 * 0.22, y0 + 26); folds.quadraticCurveTo(cx - w0 * 0.05, y0 + 34, cx - w0 * 0.18, y0 + 52); folds.moveTo(cx + w0 * 0.24, y0 + 22); folds.quadraticCurveTo(cx + w0 * 0.32, y0 + 38, cx + w0 * 0.2, y0 + 46);
  detail(f, cuff, css(dark(b, 0.45)), 1.2, 0.5);
  detail(f, folds, css(dark(b, 0.3), 0.8), 1.1, 0.4);
}

/**
 * A hand (`size` px from the wrist crease to the middle fingertip: DIMS.hand.l, 190 mm), seen from the back as the
 * viewer sees a hand reaching into the frame, placed by its index fingertip at (x, y) (a pinch: the midpoint of its
 * tips) and pointing up, turned by `angle`. The bones are a real hand's lengths and widths, each finger's knuckles
 * foreshortened by its flex; the curled fingers show their knuckles, the extended one its nail and its joints'
 * wrinkles. `press` (a tap) pushes the hand in, flexes the fingertip and closes up its shadow.
 */
export function hand(c: CanvasRenderingContext2D, x: number, y: number, size: number, o: HandOpts = {}): HandAnchors {
  const pose = o.pose ?? 'point', press = clamp(o.press ?? 0), spread = clamp(o.spread ?? 1), tn = tonesOf(o.skin ?? 'medium');
  const P0 = poseOf(pose, press, spread);
  // a finger curled into the palm (flexed past a right angle by its middle joint) shows only its first bone's back,
  // foreshortened beyond the knuckle, its far end the middle joint; the others show each bone that faces the viewer
  const curled = P0.fingers.map((q) => q[0] + q[1] >= 90);
  const fingers = FINGERS.map((d, i) => {
    const q = P0.fingers[i]!;
    if (!curled[i]) return bones(d.mcp, d.len, d.r, d.lean + q[3], [q[0], q[1], q[2]]);
    const dir: P = [Math.sin((d.lean + q[3]) * DEG), -Math.cos((d.lean + q[3]) * DEG)], L = Math.max(3, d.len[0] * Math.cos(q[0] * DEG));
    return [{ a: d.mcp, b: [d.mcp[0] + dir[0] * L, d.mcp[1] + dir[1] * L] as P, ra: d.r[0] * 1.1, rb: d.r[1] * 1.12, dir, foreshort: L / d.len[0] }];
  });
  const index = fingers[0]!, iTip = tipOf(index);
  let thumb = thumbBones(P0.thumb);
  if (pose === 'pinch') {
    // the second contact: closed, its tip meets the index tip; opening, it swings out to its open angles
    const M = thumb[0]!.b, g = Math.hypot(M[0] - iTip[0], M[1] - iTip[1]) || 1, meet: P = [iTip[0] + ((M[0] - iTip[0]) / g) * 2, iTip[1] + ((M[1] - iTip[1]) / g) * 2];
    thumb = thumbTo(thumb, lerp2(meet, tipOf(thumb), spread));
  }
  const tTip = tipOf(thumb);
  const anchor: P = pose === 'pinch' ? [(iTip[0] + tTip[0]) / 2, (iTip[1] + tTip[1]) / 2] : iTip;
  const k = (size / DIMS.hand.l) * (1 - 0.035 * press);
  const f = open(c, x, y, k, o, { flip: o.side === 'left', origin: anchor }), arm = offCanvas(f, [0, 0]);
  // the curled fingers lie behind; the back of the hand, the thumb and the extended finger are one silhouette
  const stubs = fingers.filter((_, i) => curled[i]).map((bs) => bs[0]!);
  const flat = fingers.filter((_, i) => !curled[i]);
  const palmSmooth = spline([...PALM, [-30, 30], [-32, arm], [33, arm], [31, 30]]);
  const cap = (b: Bone) => capsule(b.a, b.b, b.ra, b.rb), free = thumb.slice(1), freePaths = free.map(cap), flatPaths = flat.flat().map(cap);
  // (a pinch's thumb meets the index tip behind the bent finger; any other lies across the back of the hand)
  const behind = pose === 'pinch', one = [palmSmooth, cap(thumb[0]!), ...flatPaths, ...(behind ? [] : freePaths)];
  const stubPaths = stubs.map((b) => capsule(b.a, b.b, b.ra, b.rb));
  const sil = union([...one, ...freePaths, ...stubPaths]);
  shadow(f, sil, lerp(0.6, 0.1, press));
  const edge = css(tn.edge), ew = 1.4;
  // the thumb past its knuckle with its own outline (none across its knuckle)
  const shade = (bs: Bone[], ds: Path2D[]) => {
    c.strokeStyle = f.line ? f.sw.type() : edge; c.lineWidth = f.line ? wt(f) * 2 : px(f, ew * 2);
    for (const d of ds) c.stroke(d);
    c.fillStyle = f.line ? knock(f) : css(tn.base);
    for (const d of ds) c.fill(d);
    if (f.line) return;
    c.save(); c.clip(union(ds));
    c.fillStyle = lg(c, -40, 0, 42, 0, [[0, css(tn.hi, 0.4)], [0.4, css(tn.hi, 0)], [0.7, css(tn.lo, 0.08)], [1, css(tn.lo, 0.5)]]); c.fillRect(-90, -240, 180, 260);
    for (const b of bs) { c.fillStyle = across(f, b, tn); c.fill(cap(b)); }
    c.restore();
  };
  const M = thumb[0]!.b, u = free[0]!.dir;
  const thumbOn = () => {
    c.save(); c.beginPath(); c.moveTo(M[0] - u[1] * 90 - u[0] * 1.5, M[1] + u[0] * 90 - u[1] * 1.5); c.lineTo(M[0] + u[1] * 90 - u[0] * 1.5, M[1] - u[0] * 90 - u[1] * 1.5);
    c.lineTo(M[0] + u[1] * 90 + u[0] * 200, M[1] - u[0] * 90 + u[1] * 200); c.lineTo(M[0] - u[1] * 90 + u[0] * 200, M[1] + u[0] * 90 + u[1] * 200); c.closePath(); c.clip();
    shade(free, freePaths);
    c.restore();
  };
  // the curled fingers: their backs turned away (darker toward the knuckle row), each with its outline
  for (let i = stubPaths.length - 1; i >= 0; i--) {
    const b = stubs[i]!, d = stubPaths[i]!;
    if (f.line) { solid(f, d, '', { lw: 0.67, hatch: [b.a[0] - 12, b.a[1] - 25, 24, 34], gap: 6 }); continue; }
    c.strokeStyle = edge; c.lineWidth = px(f, ew * 2); c.stroke(d);
    c.fillStyle = css(mix(tn.base, tn.lo, 0.22)); c.fill(d);
    c.fillStyle = across(f, b, tn, 0.8); c.fill(d);
    // (the back of the bone turns away from the knuckle: lit there, darker toward its far joint)
    c.fillStyle = lg(c, b.a[0], b.a[1], b.b[0] + b.dir[0] * b.rb, b.b[1] + b.dir[1] * b.rb, [[0, css(tn.hi, 0.3)], [0.55, css(tn.hi, 0)], [1, css(tn.lo, 0.38)]]); c.fill(d);
  }
  if (behind) thumbOn();
  // the silhouette: every part's outline, then every part's fill over the inner ones
  if (f.line) {
    c.strokeStyle = f.sw.type(); c.lineWidth = wt(f) * 2;
    for (const d of one) c.stroke(d);
    c.fillStyle = knock(f);
    for (const d of one) c.fill(d);
    // the shadow side: hatching down the little finger's edge
    c.save(); c.beginPath(); c.rect(24, -110, 40, arm + 110); c.clip();
    hatch(f, union(one), [24, -110, 40, arm + 110], 7);
    c.restore();
  } else {
    c.strokeStyle = edge; c.lineWidth = px(f, ew * 2);
    for (const d of one) c.stroke(d);
    c.fillStyle = css(tn.base);
    for (const d of one) c.fill(d);
    const all = union(one);
    // the light from the top left: across the back of the hand, down the forearm, along each bone
    c.save(); c.clip(all);
    c.fillStyle = lg(c, -40, 0, 42, 0, [[0, css(tn.hi, 0.4)], [0.4, css(tn.hi, 0)], [0.7, css(tn.lo, 0.08)], [1, css(tn.lo, 0.5)]]); c.fillRect(-60, -220, 120, arm + 240);
    // (darkest a forearm's length past the wrist, however far the arm runs on)
    c.fillStyle = lg(c, 0, 10, 0, 170, [[0, css(tn.lo, 0)], [1, css(tn.lo, 0.35)]]); c.fillRect(-60, 10, 120, arm);
    for (const b of [thumb[0]!, ...flat.flat()]) { c.fillStyle = across(f, b, tn); c.fill(cap(b)); }
    // the knuckles of the back of the hand, lit
    for (const fd of FINGERS) { c.fillStyle = rg(c, fd.mcp[0] - 1.5, fd.mcp[1] - 3, 0, 9, [[0, css(tn.hi, 0.38)], [1, css(tn.hi, 0)]]); c.fillRect(fd.mcp[0] - 10, fd.mcp[1] - 13, 20, 20); }
    c.restore();
  }
  if (!behind) thumbOn();
  // the crease where the thumb leaves the hand, the extended fingers' joints and nails, the thumb's nail seen from its side
  // (it runs on from the thumb's inner edge where its outline stops, at its knuckle, down into the palm)
  const d0 = thumb[0]!.dir, nU: P = u[1] < 0 ? [-u[1], u[0]] : [u[1], -u[0]], S: P = [M[0] + nU[0] * THUMB.r[1]! - u[0] * 1.5, M[1] + nU[1] * THUMB.r[1]! - u[1] * 1.5];
  const fold = new Path2D();
  fold.moveTo(S[0], S[1]);
  fold.quadraticCurveTo(S[0] - u[0] * 9, S[1] - u[1] * 9, S[0] - u[0] * 9 - d0[0] * 12, S[1] - u[1] * 9 - d0[1] * 12);
  if (!behind) detail(f, fold, css(tn.crease, 0.5), 1.1, 0.5);
  for (const bs of flat) {
    if (bs.length >= 2) wrinkles(f, tn, bs[0]!.b, bs[0]!.dir, bs[0]!.rb, 3);
    if (bs.length >= 3) wrinkles(f, tn, bs[1]!.b, bs[1]!.dir, bs[1]!.rb, 2);
    if (bs.length === 3) { const b = bs[2]!; nail(f, tn, tipOf(bs), b.dir, 10.5 * b.foreshort + 0.6, b.rb * 1.5, bs === index ? press : 0); }
  }
  // (the thumb is turned a quarter to the hand: its nail is a sliver along its outer edge)
  { const b = thumb[2]!, n: P = [-b.dir[1], b.dir[0]], out = n[0] + n[1] > 0 ? -1 : 1, t = tipOf(thumb); nail(f, tn, [t[0] + n[0] * b.rb * 0.62 * out, t[1] + n[1] * b.rb * 0.62 * out], b.dir, 8, b.rb * 0.4); }
  wrinkles(f, tn, thumb[1]!.b, thumb[1]!.dir, thumb[1]!.rb, 2);
  if (o.sleeve !== false) sleeve(f, o.sleeve ?? SLEEVE, 0, 38, arm + 26, 76, 86);
  tooth(f, sil);
  const xs = [...PALM.map((p) => p[0]), iTip[0], tTip[0], -45, 45], top = Math.min(iTip[1], tTip[1], -112) - 8;
  const out: HandAnchors = {
    box: box(f, [Math.min(...xs) - 10, top, Math.max(...xs) - Math.min(...xs) + 20, arm - top]), mm: k, at: [x, y],
    tip: pt(f, anchor), thumb: pt(f, tTip), wrist: pt(f, [0, 0]), knuckle: pt(f, FINGERS[0]!.mcp),
  };
  close(f);
  return out;
}

// ---- a phone in the hand ----

export interface HeldPhoneOpts extends PhoneOpts {
  skin?: Skin;
  side?: 'right' | 'left';
  /** The thumb: 0 resting along the edge (default) .. 1 reaching onto the screen (time a tap with it). */
  thumb?: number;
  sleeve?: string | false;
}
export interface HeldPhoneAnchors extends PhoneAnchors {
  /** The thumb's tip. */
  thumb: P;
}

/**
 * A phone held in one hand, `size` px tall (the hand at the phone's own scale): the palm and wrist below and behind
 * it, the four fingertips curled round its left edge, the thumb over its right edge (`thumb` reaches it onto the
 * screen). The phone's own options pass through.
 */
export function heldPhone(c: CanvasRenderingContext2D, x: number, y: number, size: number, o: HeldPhoneOpts = {}): HeldPhoneAnchors {
  const k = size / DIMS.phone.h, tn = tonesOf(o.skin ?? 'medium'), flip = o.side === 'left', W = DIMS.phone.w, H = DIMS.phone.h, reach = clamp(o.thumb ?? 0);
  // a right hand in the phone's own mm (mirrored for the left): the palm cradling its foot, all of it behind the
  // phone hidden; the four fingertips curled round its left edge, index highest; the thumb along its right edge
  // (the thumb: its heel in the palm, short and thick past its knuckle at the phone's edge, bent at its joint)
  const tb: P[] = [[52, 84], [42, 54], lerp2([37, 29], [26, 33], reach), lerp2([33, 10], [8, 22], reach)];
  const tbones: Bone[] = [0, 1, 2].map((j) => {
    const a = tb[j]!, b = tb[j + 1]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return { a, b, ra: [14, 12.2, 11][j]!, rb: [12.2, 11, 9.4][j]!, dir: [(b[0] - a[0]) / L, (b[1] - a[1]) / L] as P, foreshort: 1 };
  });
  // (each tip reaches 3.6 mm over the edge; its knuckle stands 12 mm out from it)
  const tips: [number, number][] = [[6, 8.4], [23, 8.6], [40, 8.2], [56, 7.2]];
  const fingers = tips.map(([fy, r]) => ({ a: [-W / 2 - 12, fy + 3] as P, b: [-W / 2 + 3.6 - r, fy] as P, r }));
  // the phone (its own shadow off: it is held up), then the hand over it, casting its shadow onto it
  const ph = phone(c, x, y, size, { ...o, view: 'front', shadow: o.shadow ?? 0 });
  const f = open(c, x, y, k, o, { flip });
  // (the wrist and forearm run on off the canvas: their end is never seen)
  const end = Math.max(262, offCanvas(f, [33, 0]));
  const palm = spline([[-30, 50], [-30, 78], [-24, 98], [-12, 116], [-4, 150], [0, end], [66, end], [62, 150], [56, 116], [57, 90], [54, 60], [46, 36], [30, 30], [0, 40]]);
  const bodyD = squircle(-W / 2, -H / 2, W, H, 12.2), outside = new Path2D();
  outside.rect(-400, -400, 800, end + 430); outside.addPath(bodyD);
  const thumbPaths = tbones.map((b) => capsule(b.a, b.b, b.ra, b.rb)), fingerPaths = fingers.map(({ a, b, r }) => capsule(a, b, r * 1.04, r));
  shadow(f, union([...thumbPaths, ...fingerPaths]), 0.16);
  const edge = css(tn.edge), ew = 1.3;
  // the palm (outside the phone) and the thumb as one silhouette: every outline, then every fill
  if (f.line) { c.strokeStyle = f.sw.type(); c.lineWidth = wt(f) * 2; } else { c.strokeStyle = edge; c.lineWidth = px(f, ew * 2); }
  c.save(); c.clip(outside, 'evenodd'); c.stroke(palm); c.restore();
  for (const d of thumbPaths) c.stroke(d);
  c.save(); c.clip(outside, 'evenodd');
  c.fillStyle = f.line ? knock(f) : css(tn.palm); c.fill(palm);
  if (!f.line) {
    c.save(); c.clip(palm);
    c.fillStyle = lg(c, -30, 0, 66, 0, [[0, css(tn.hi, 0.35)], [0.45, css(tn.hi, 0)], [1, css(tn.lo, 0.45)]]); c.fillRect(-60, 0, 140, end + 8);
    c.fillStyle = lg(c, 0, H / 2, 0, H / 2 + 18, [[0, 'rgba(40,18,10,0.2)'], [1, 'rgba(40,18,10,0)']]); c.fillRect(-60, H / 2, 140, 18);
    c.fillStyle = lg(c, 0, 130, 0, 262, [[0, css(tn.lo, 0)], [1, css(tn.lo, 0.35)]]); c.fillRect(-60, 130, 140, end - 122);
    c.restore();
  }
  const creases = new Path2D();
  creases.moveTo(14, H / 2 + 2); creases.bezierCurveTo(18, 96, 30, 110, 42, 118);
  creases.moveTo(-4, 121); creases.quadraticCurveTo(26, 127, 57, 120); creases.moveTo(-2, 128); creases.quadraticCurveTo(26, 133, 58, 127);
  detail(f, creases, css(tn.crease, 0.4), 1.1, 0.4);
  c.restore();
  c.fillStyle = f.line ? knock(f) : css(tn.base);
  for (const d of thumbPaths) c.fill(d);
  if (!f.line) for (const b of tbones) { c.fillStyle = across(f, b, tn); c.fill(capsule(b.a, b.b, b.ra, b.rb)); }
  const tTip = tipOf(tbones), tl = tbones[2]!;
  nail(f, tn, tTip, tl.dir, 10, tl.rb * 1.45);
  wrinkles(f, tn, tbones[1]!.b, tbones[1]!.dir, tbones[1]!.rb, 2);
  // the fingertips, the little finger's first so each above lies over it
  for (let i = fingers.length - 1; i >= 0; i--) {
    const { a, b, r } = fingers[i]!, d = fingerPaths[i]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), dir: P = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    if (f.line) solid(f, d, '', { lw: 0.67 });
    else {
      c.strokeStyle = edge; c.lineWidth = px(f, ew * 2); c.stroke(d);
      c.fillStyle = css(tn.base); c.fill(d);
      c.fillStyle = across(f, { a, b, ra: r, rb: r, dir, foreshort: 1 }, tn); c.fill(d);
    }
    nail(f, tn, [b[0] + dir[0] * r, b[1] + dir[1] * r], dir, 6, r * 1.2, 0, 0.9);
  }
  if (o.sleeve !== false) sleeve(f, o.sleeve ?? SLEEVE, 31, 160, end + 28, 74, 84);
  const out: HeldPhoneAnchors = { ...ph, box: box(f, [-W / 2 - 22, -H / 2, W + 90, H / 2 + end]), thumb: pt(f, tTip) };
  close(f);
  return out;
}
const lerp2 = (a: P, b: P, k: number): P => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];

// ---- the laptop ----

export interface LaptopOpts extends ObjectOpts, ScreenOpts {
  /** 'front' (default: seen from a little above, the screen, the keyboard and the trackpad) or 'side' (the lid's angle). */
  view?: 'front' | 'side';
  /** The lid's angle from the base, degrees: 0 shut, 90 upright (default 110). */
  lid?: number;
  finish?: Finish;
  /** Side view: the way the screen faces (default 'left'). */
  facing?: 'left' | 'right';
}
export interface LaptopAnchors extends ObjectAnchors {
  /** The display as seen (px), null shut, in the side view, or turned away. */
  screen: Rect | null;
  /** The middle of the hinge (where it is placed). */
  hinge: P;
  /** The middle of the lid's top edge. */
  tip: P;
  keyboard: Rect | null;
  trackpad: Rect | null;
  /** The lid's angle, degrees. */
  lid: number;
}
// the keyboard's rows: [height in mm, [key widths in units of 18.7 mm]]
const KEYROWS: [number, number[]][] = [
  [9.4, Array<number>(14).fill(14.5 / 14)],
  [17.2, [...Array<number>(13).fill(1), 1.5]],
  [17.2, [1.5, ...Array<number>(13).fill(1)]],
  [17.2, [1.75, ...Array<number>(11).fill(1), 1.75]],
  [17.2, [2.25, ...Array<number>(10).fill(1), 2.25]],
  [17.2, [1, 1, 1, 1.25, 5, 1.25, 1, 1, 1, 1]],
];

/**
 * A laptop (DIMS.laptop: 304 x 215 mm, its lid 212 mm), `size` px for its width (front) or its depth (side), placed
 * by the middle of its hinge. Front: seen from 20 degrees above, the lid foreshortened by its angle (`lid`), its
 * display with the scene's `content` drawn upright and pressed to the lid's tilt, the lid's top edge, the base with
 * its six rows of keys, the trackpad and the scoop to open it; shut, the lid's back lies over the base. Side: the
 * base, its feet, the lid's slab turning on its hinge, its glass along the inside.
 */
export function laptop(c: CanvasRenderingContext2D, x: number, y: number, size: number, o: LaptopOpts = {}): LaptopAnchors {
  const L = DIMS.laptop, lidDeg = clamp(o.lid ?? 110, 0, 180), a = lidDeg * DEG, fin = finishOf(o.finish ?? 'silver');
  const W = L.w, Dp = L.d, Ll = L.lid, Tb = 7.6, Tl = 3.9, b = rgbOf(fin[1]);
  if (o.view === 'side') {
    const k = size / Dp, f = open(c, x, y, k, o, { flip: o.facing === 'right' });
    floor(f, -Dp / 2, Tb + 1.3, Dp * 0.56, 4, 0.35);
    const base = rr(-Dp, 0, Dp, Tb, [3.4, 1.4, 1.4, 3.4]);
    const feet = union([rr(-Dp + 14, Tb - 0.4, 14, 1.7, 0.8), rr(-28, Tb - 0.4, 14, 1.7, 0.8)]);
    solid(f, feet, '#2a2b2e', { lw: 0.67 });
    solid(f, base, lg(c, 0, 0, 0, Tb, [[0, fin[0]], [0.35, fin[1]], [1, fin[2]]]), { edge: css(dark(b, 0.5), 0.7), ew: 0.8 });
    const d: P = [-Math.cos(a), -Math.sin(a)], n: P = [Math.sin(a), -Math.cos(a)];
    const P1: P = [d[0] * Ll, d[1] * Ll], lid = poly([[0, 0], P1, [P1[0] + n[0] * Tl, P1[1] + n[1] * Tl], [n[0] * Tl, n[1] * Tl]]);
    solid(f, lid, lg(c, 0, 0, n[0] * Tl * 3 + 0.01, n[1] * Tl * 3, [[0, fin[0]], [1, fin[2]]]), { edge: css(dark(b, 0.5), 0.7), ew: 0.8 });
    // the glass along the lid's inside, lit when the screen is
    const g = poly([[n[0] * 0.15, n[1] * 0.15], [P1[0] + n[0] * 0.15, P1[1] + n[1] * 0.15], [P1[0] + n[0] * 1.1, P1[1] + n[1] * 1.1], [n[0] * 1.1, n[1] * 1.1]]);
    solid(f, g, css(mix([22, 26, 32], [142, 186, 220], clamp(o.lit ?? 1))), { lw: 0.5, knock: false });
    solid(f, circle(n[0] * Tl / 2, n[1] * Tl / 2 + 0.6, 2.6), '#2e2f33', { lw: 0.5 });
    rim(f, base, -Dp, 0, -Dp / 2, Tb);
    tooth(f, union([base, lid]));
    const tip: P = [P1[0] + n[0] * Tl / 2, P1[1] + n[1] * Tl / 2];
    const xs = [-Dp, 0, P1[0], P1[0] + n[0] * Tl, n[0] * Tl], ys = [Tb + 1.3, 0, P1[1], P1[1] + n[1] * Tl, n[1] * Tl];
    const out: LaptopAnchors = { box: box(f, [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]), mm: k, at: [x, y], screen: null, hinge: pt(f, [0, 0]), tip: pt(f, tip), keyboard: null, trackpad: null, lid: lidDeg };
    close(f);
    return out;
  }
  const k = size / W, f = open(c, x, y, k, o), se = Math.sin(EL), ce = Math.cos(EL);
  const yF = Dp * se, yB = yF + Tb * ce, rx = 10, ry = rx * se;
  const sil = rrXY(-W / 2, 0, W, yB, rx, ry), top = rrXY(-W / 2, 0, W, yF, rx, ry);
  shadow(f, sil, o.shadow ?? 0.12);
  solid(f, sil, lg(c, 0, yF, 0, yB, [[0, fin[1]], [1, fin[2]]]));
  solid(f, top, lg(c, 0, 0, 0, yF, [[0, css(dark(b, 0.08))], [1, css(light(b, 0.25))]]), { lw: 0.67 });
  // the scoop to open it, in the front edge's middle
  solid(f, ellipse(0, yF + 0.2, 15, 1.6), css(dark(b, 0.35)), { lw: 0.5 });
  // the keyboard: its well, then its keys row by row
  const u = 18.7, kx0 = (-14.5 * u) / 2;
  let z = 14;
  const keysD = new Path2D();
  for (const [h, row] of KEYROWS) {
    let kx = kx0;
    for (const w of row) { rr(kx + 0.8, (z + 0.8) * se, w * u - 1.6, (h - 1.6) * se, Math.min(1.6, ((h - 1.6) * se) / 2), keysD); kx += w * u; }
    z += h + 1.5;
  }
  tone(f, rrXY(kx0 - 2, 12 * se, 14.5 * u + 4, (z - 12 + 1) * se, 3, 3 * se), css(dark(b, 0.18), 0.55));
  if (f.line) detail(f, keysD, '', 1, 0.4);
  else { c.fillStyle = '#1f2023'; c.fill(keysD); c.strokeStyle = 'rgba(255,255,255,0.08)'; c.lineWidth = px(f, 0.7); c.stroke(keysD); }
  const kb: Rect = [kx0, 14 * se, 14.5 * u, (z - 14) * se];
  const tpR: Rect = [-67, 128 * se, 134, 78 * se], tp = rrXY(tpR[0], tpR[1], tpR[2], tpR[3], 6, 6 * se);
  solid(f, tp, lg(c, 0, tpR[1], 0, tpR[1] + tpR[3], [[0, css(dark(b, 0.06))], [1, css(light(b, 0.12))]]), { edge: css(dark(b, 0.3), 0.6), ew: 0.8, lw: 0.67 });
  // the hinge's barrel
  solid(f, rr(-W / 2 + 26, -2.4, W - 52, 3.4, 1.4), '#2b2c30', { lw: 0.5 });
  let screen: Rect | null = null, tipY = 0;
  if (a > EL + 0.002) {
    const s = Math.sin(a - EL), hL = Ll * s, edgeH = Tl * Math.max(0, Math.cos(a - EL));
    tipY = -hL - edgeH / 2;
    if (edgeH > 0.05) solid(f, rrXY(-W / 2 + 1.5, -hL - edgeH, W - 3, edgeH + 1, 8, Math.min(edgeH, 8 * s) / 2 + 0.01), lg(c, 0, -hL - edgeH, 0, -hL, [[0, fin[0]], [1, fin[1]]]), { lw: 0.5 });
    const lid = rrXY(-W / 2, -hL, W, hL + 0.01, 10, Math.max(0.01, 10 * s));
    solid(f, lid, metal(f, fin, -W / 2, -hL, W / 2, 0));
    const bez = rrXY(-W / 2 + 1.4, -hL + 1.4 * s, W - 2.8, hL - 1.4 * s, 8.6, Math.max(0.01, 8.6 * s));
    if (f.line) detail(f, bez, '', 1, 0.5); else { c.fillStyle = '#0a0b0d'; c.fill(bez); }
    const sr: Rect = [-144, -203 * s, 288, 187 * s], disp = rr(sr[0], sr[1], sr[2], sr[3], Math.min(2.5, sr[3] / 2));
    display(f, disp, sr, o, { s });
    if (!f.line) { c.fillStyle = '#1a2233'; c.fill(circle(0, -208 * s, 1.1)); }
    screen = sr;
  } else {
    // shut (or nearly): the lid's back lies over the base
    const hL = Ll * Math.sin(EL - a), lidBack = rrXY(-W / 2, 0, W, Math.max(0.5, hL), rx, Math.min(ry, hL / 2 + 0.01));
    solid(f, lidBack, lg(c, -W / 2, 0, W / 2, hL, [[0, css(light(b, 0.3))], [0.6, fin[1]], [1, css(dark(b, 0.12))]]), { edge: css(dark(b, 0.4), 0.6), ew: 0.8 });
    tipY = hL;
  }
  rim(f, top, -W / 2, 0, 0, yF, 0.5);
  tooth(f, sil);
  const topY = screen ? screen[1] - 20 : Math.min(0, tipY);
  const out: LaptopAnchors = {
    box: box(f, [-W / 2, Math.min(topY, tipY) - 4, W, yB - Math.min(topY, tipY) + 4]), mm: k, at: [x, y],
    screen: screen ? box(f, screen) : null, hinge: pt(f, [0, 0]), tip: pt(f, [0, tipY]), keyboard: a > EL ? box(f, kb) : null, trackpad: a > EL ? box(f, tpR) : null, lid: lidDeg,
  };
  close(f);
  return out;
}

// ---- the smartwatch ----

export interface WatchOpts extends ObjectOpts, ScreenOpts {
  finish?: Finish;
  /** The strap's colour. */
  strap?: string;
  /** How far each strap runs from the case, mm (default 34). */
  band?: number;
  /** The default face's time (with no content): "10:09". */
  time?: string;
}
export interface WatchAnchors extends ObjectAnchors { screen: Rect; radius: number; crown: P }

/**
 * A smartwatch from the front, `size` px for its case's height (DIMS.watch: 35 x 41 mm, corners 10.8 mm): the case,
 * the black glass with the display 2.4 mm in, the crown with its knurl and the side button, the straps (20 mm) with
 * a pin's holes; lit with no `content`, it shows the time.
 */
export function smartwatch(c: CanvasRenderingContext2D, x: number, y: number, size: number, o: WatchOpts = {}): WatchAnchors {
  const Dm = DIMS.watch, W = Dm.w, H = Dm.h, k = size / H, f = open(c, x, y, k, o), fin = finishOf(o.finish ?? 'graphite');
  const band = o.band ?? 34, sb = rgbOf(o.strap ?? '#2d3340'), lit = clamp(o.lit ?? 1);
  const caseD = squircle(-W / 2, -H / 2, W, H, 10.8);
  const straps = union([rr(-10, -H / 2 - band, 20, band + 8, [6, 6, 0, 0]), rr(-10, H / 2 - 8, 20, band + 8, [0, 0, 6, 6])]);
  shadow(f, union([caseD, straps]), o.shadow ?? 0.18);
  solid(f, straps, lg(c, -10, 0, 10, 0, [[0, css(light(sb, 0.1))], [0.45, css(sb)], [1, css(dark(sb, 0.35))]]), { edge: css(dark(sb, 0.5)), ew: 0.9 });
  const holes = new Path2D();
  for (let i = 0; i < 4; i++) circle(0, H / 2 + 12 + i * 6, 0.9, holes);
  solid(f, holes, css(dark(sb, 0.55)), { lw: 0.5 });
  // the crown (knurled) and the side button, proud of the case's right side
  solid(f, union([rr(W / 2 - 1, -12.6, 3.9, 7.6, 1.3), rr(W / 2 - 1, -1, 1.9, 11, 0.8)]), metal(f, fin, W / 2, -13, W / 2 + 4, 10), { lw: 0.67 });
  const knurl = new Path2D();
  for (let i = 0; i < 6; i++) { knurl.moveTo(W / 2 + 0.6 + i * 0.5, -12); knurl.lineTo(W / 2 + 0.6 + i * 0.5, -5.6); }
  detail(f, knurl, 'rgba(0,0,0,0.35)', 0.6, 0.35);
  solid(f, caseD, metal(f, fin, -W / 2, -H / 2, W / 2, H / 2));
  const glass = squircle(-W / 2 + 1.1, -H / 2 + 1.1, W - 2.2, H - 2.2, 9.8);
  if (f.line) detail(f, glass, '', 1, 0.5); else { c.fillStyle = '#060708'; c.fill(glass); }
  const sr: Rect = [-W / 2 + 2.4, -H / 2 + 2.4, W - 4.8, H - 4.8], disp = squircle(sr[0], sr[1], sr[2], sr[3], 8.6);
  const face = o.content ?? (lit > 0 ? (cc: CanvasRenderingContext2D, r: Rect) => {
    const s = r[2] / 30.2;
    cc.textAlign = 'center'; cc.textBaseline = 'alphabetic';
    cc.fillStyle = f.line ? f.sw.type() : '#ffffff';
    cc.font = font(F.grotesk(88, 700), 11.5 * s); cc.fillText(o.time ?? '10:09', r[0] + r[2] / 2, r[1] + r[3] * 0.62);
    cc.fillStyle = f.line ? f.sw.accent() : HEX.signal;
    cc.font = font(F.grotesk(100, 700), 3.2 * s); cc.fillText('FRI 17', r[0] + r[2] / 2, r[1] + r[3] * 0.3);
  } : undefined);
  display(f, disp, sr, { ...o, wallpaper: o.wallpaper ?? ['#000000', '#05070b'], content: face });
  rim(f, caseD, -W / 2, -H / 2, 0, 0);
  tooth(f, union([caseD, straps]));
  const out: WatchAnchors = { box: box(f, [-W / 2, -H / 2 - band, W + 3, H + band * 2]), mm: k, at: [x, y], screen: box(f, sr), radius: 8.6 * k, crown: pt(f, [W / 2 + 3, -8.8]) };
  close(f);
  return out;
}

// ---- earbuds and their case ----

export interface BudsCaseOpts extends ObjectOpts {
  /** The lid, 0 shut (default) .. 1 open (105 degrees). */
  open?: number;
  /** Its status light: 'green', 'amber' or 'off' (default). */
  light?: 'green' | 'amber' | 'off';
  colour?: string;
}
export interface BudsCaseAnchors extends ObjectAnchors { light: P; buds: [P, P]; hinge: P }

/**
 * An earbuds case seen from the front and a little above, `size` px for its height (DIMS.budsCase: 60.6 x 45.2 x
 * 21.7 mm): the glossy shell, its seam, the status light, and as `open` turns the lid back on its hinge, the two buds
 * lying in their wells.
 */
export function earbudsCase(c: CanvasRenderingContext2D, x: number, y: number, size: number, o: BudsCaseOpts = {}): BudsCaseAnchors {
  const B = DIMS.budsCase, W = B.w, H = B.h, d = B.d, Hs = 31.5, k = size / H, se = Math.sin(EL), ce = Math.cos(EL);
  // (y up and z toward the viewer, in mm, to screen y down; the shut case centred)
  const Y = (yy: number, zz: number) => -yy * ce + zz * se;
  const y0 = (Y(H, -d / 2) + Y(0, d / 2)) / 2;
  const f = open(c, x, y, k, o, { origin: [0, y0] });
  const col = rgbOf(o.colour ?? '#f4f4f1'), th = clamp(o.open ?? 0) * 105 * DEG, R = 13;
  const white = (y1: number, y2: number) => lg(c, -W / 2, y1, W / 2, y2, [[0, css(light(col, 0.6))], [0.5, css(col)], [1, css(dark(col, 0.2))]]);
  const yS = Y(Hs, d / 2), yFoot = Y(0, d / 2);
  floor(f, 0, yFoot - 1, W * 0.56, 4.2, 0.32);
  const baseD = rr(-W / 2, yS - 6, W, yFoot - yS + 6, [0, 0, R, R]);
  solid(f, baseD, white(yS, yFoot));
  // the wells and the buds in them (seen once the lid lifts)
  const w0 = Y(Hs, -d / 2), w1 = yS, buds: [P, P] = [[-14, (w0 + w1) / 2], [14, (w0 + w1) / 2]];
  if (th > 0.01) {
    solid(f, rr(-W / 2 + 0.6, w0, W - 1.2, w1 - w0, Math.min(R, (w1 - w0) / 2)), css(light(col, 0.3)), { lw: 0.67 });
    solid(f, rr(-W / 2 + 6, w0 + 1.2, W - 12, w1 - w0 - 2.4, 3), css(dark(col, 0.2)), { lw: 0.5, hatch: [-W / 2, w0, W, w1 - w0], gap: 6 });
    for (const [bx, by] of buds) {
      solid(f, ellipse(bx, by, 8.2, 3.6), lg(c, bx - 8, by - 4, bx + 8, by + 4, [[0, '#ffffff'], [1, css(dark(col, 0.12))]]), { edge: css(dark(col, 0.35), 0.7), ew: 0.7, lw: 0.67 });
      solid(f, ellipse(bx + (bx < 0 ? 2.2 : -2.2), by - 0.3, 3, 1.5), '#cfd0cd', { lw: 0.5 });
      solid(f, ellipse(bx - (bx < 0 ? 3.2 : -3.2), by + 0.2, 1.6, 0.8), '#2b2d31', { lw: 0.4 });
    }
  }
  // the lid: its corners turned back about the hinge (the back of the seam), seen as the band they span
  const rot = (zz: number, yy: number): number => { const dz = zz + d / 2, dy = yy - Hs; return Y(Hs + dz * Math.sin(th) + dy * Math.cos(th), -d / 2 + dz * Math.cos(th) - dy * Math.sin(th)); };
  const fb = rot(d / 2, Hs), ft = rot(d / 2, H), bt = rot(-d / 2, H), hg = rot(-d / 2, Hs);
  const lo = Math.min(fb, ft, bt, hg), hi = Math.max(fb, ft, bt, hg);
  const lid = rr(-W / 2, lo, W, hi - lo, th > 0.01 ? [R, R, R * 0.4, R * 0.4] : [R, R, 0, 0]);
  solid(f, lid, white(lo, hi));
  if (ft > bt + 0.3) tone(f, rr(-W / 2 + 2, bt + 0.5, W - 4, ft - bt - 1, Math.min(R - 2, (ft - bt) / 2)), lg(c, 0, bt, 0, ft, [[0, 'rgba(255,255,255,0.55)'], [1, 'rgba(255,255,255,0.1)']]));
  if (fb < hg - 0.5) solid(f, rr(-W / 2 + 3, fb + 0.6, W - 6, hg - fb - 1.2, Math.min(R - 3, (hg - fb) / 2)), css(dark(col, 0.12)), { lw: 0.5 });
  if (th <= 0.01) detail(f, poly([[-W / 2 + 0.6, yS], [W / 2 - 0.6, yS]], false), css(dark(col, 0.35)), 0.9, 0.5);
  const lp: P = [0, Y(16, d / 2)], lc = o.light === 'green' ? '#39d86a' : o.light === 'amber' ? '#ffae34' : null;
  if (lc && !f.line) { c.fillStyle = rg(c, lp[0], lp[1], 0, 4, [[0, lc], [0.35, css(rgbOf(lc), 0.5)], [1, css(rgbOf(lc), 0)]]); c.fill(circle(lp[0], lp[1], 4)); }
  if (f.line) { c.fillStyle = lc ? f.sw.accent() : knock(f); c.fill(circle(lp[0], lp[1], 1)); detail(f, circle(lp[0], lp[1], 1), '', 1, 0.4); }
  else { c.fillStyle = lc ?? css(dark(col, 0.3)); c.fill(circle(lp[0], lp[1], 0.95)); }
  const sil = union([baseD, lid]);
  rim(f, lid, -W / 2, lo, 0, lo + 20);
  tooth(f, sil);
  const top = Math.min(lo, Y(H, -d / 2));
  const out: BudsCaseAnchors = { box: box(f, [-W / 2, top, W, yFoot - top]), mm: k, at: [x, y], light: pt(f, lp), buds: [pt(f, buds[0]), pt(f, buds[1])], hinge: pt(f, [0, Y(Hs, -d / 2)]) };
  close(f);
  return out;
}

export interface BudOpts extends ObjectOpts { side?: 'right' | 'left'; colour?: string }
export interface BudAnchors extends ObjectAnchors { tip: P; stem: P }

/** One earbud, `size` px tall (DIMS.bud: 21.8 x 30.9 mm): its head, the silicone tip, the vent, the stem with its contact. */
export function earbud(c: CanvasRenderingContext2D, x: number, y: number, size: number, o: BudOpts = {}): BudAnchors {
  const k = size / DIMS.bud.h, f = open(c, x, y, k, o, { flip: o.side === 'left' }), col = rgbOf(o.colour ?? '#f4f4f1');
  const head = ellipse(0.5, -8.2, 10.6, 9.2, -0.18), stem = rr(-0.6, -4, 6.6, 20.4, 3.3), tipD = ellipse(-8.6, -10.2, 5.2, 6.4, 0.35);
  shadow(f, union([head, stem, tipD]), o.shadow ?? 0.3);
  const white = lg(c, -10, -16, 10, 16, [[0, css(light(col, 0.6))], [0.5, css(col)], [1, css(dark(col, 0.22))]]);
  solid(f, tipD, lg(c, -13, -15, -4, -5, [[0, '#d9dad7'], [1, '#a9aaa7']]), { edge: 'rgba(0,0,0,0.25)', ew: 0.7, lw: 0.67 });
  solid(f, ellipse(-10.6, -11, 1.8, 2.6, 0.35), '#5d5f62', { lw: 0.4 });
  solid(f, stem, white, { edge: css(dark(col, 0.3), 0.7), ew: 0.7 });
  solid(f, head, white, { edge: css(dark(col, 0.3), 0.7), ew: 0.7 });
  solid(f, rr(-0.6, 14.2, 6.6, 2.2, [0, 0, 3.3, 3.3]), lg(c, 0, 14, 0, 16.4, [[0, '#d2d4d7'], [1, '#8d9196']]), { lw: 0.5 });
  solid(f, ellipse(4.2, -13.2, 2.6, 1.3, -0.5), '#2c2e31', { lw: 0.4 });
  rim(f, head, -10, -17, 2, -6);
  tooth(f, union([head, stem]));
  const out: BudAnchors = { box: box(f, [-14, -18, 25, 35]), mm: k, at: [x, y], tip: pt(f, [-11, -11]), stem: pt(f, [2.7, 16.4]) };
  close(f);
  return out;
}

// ---- the wireless router ----

export interface RouterOpts extends ObjectOpts {
  /** How many antennas (0, 2, 3 or 4; default 4). */
  antennas?: number;
  /** Each antenna's tilt from upright, degrees (default fanned out). */
  tilt?: number[];
  /** Each status light, 0 off .. 1 on (default five, all on); blink() makes one blink. */
  lights?: number[];
  /** Seconds: the radio waves rising from it, their phase (omit for none). */
  waves?: number;
  colour?: string;
}
export interface RouterAnchors extends ObjectAnchors { antennas: P[]; lights: P[]; top: P }

/**
 * A wireless router seen from the front and a little above, `size` px wide (DIMS.router: 240 x 38 x 150 mm, antennas
 * 165 mm): the top with its vents, the antennas on their hinges along the back edge, the status lights along the
 * front, its feet; `waves` sends arcs up from it in the accent.
 */
export function wifiRouter(c: CanvasRenderingContext2D, x: number, y: number, size: number, o: RouterOpts = {}): RouterAnchors {
  const R = DIMS.router, W = R.w, k = size / W, f = open(c, x, y, k, o), se = Math.sin(EL), ce = Math.cos(EL);
  const col = rgbOf(o.colour ?? '#26292e'), fh = R.h * ce, tDepth = R.d * se, yT = -fh / 2 - tDepth, Lh = R.antenna * ce;
  const n = o.antennas ?? 4, xs = n === 2 ? [-92, 92] : n === 3 ? [-92, 0, 92] : n === 4 ? [-100, -36, 36, 100] : [];
  const tilts = o.tilt ?? (n === 4 ? [-14, -5, 5, 14] : n === 3 ? [-12, 0, 12] : [-10, 10]);
  floor(f, 0, fh / 2 + 2, W * 0.55, 6, 0.32);
  const tips: P[] = [];
  xs.forEach((ax, i) => {
    const t = (tilts[i] ?? 0) * DEG, base: P = [ax, yT + 4], cs = Math.cos(t), sn = Math.sin(t);
    const at = (u: number, v: number): P => [base[0] + u * cs - v * sn, base[1] + u * sn + v * cs];
    const blade = new Path2D();
    const b0 = at(-6.5, 0), b1 = at(-5.4, -Lh + 5.5), bq = at(0, -Lh - 1.5), b2 = at(5.4, -Lh + 5.5), b3 = at(6.5, 0);
    blade.moveTo(b0[0], b0[1]); blade.lineTo(b1[0], b1[1]); blade.quadraticCurveTo(bq[0], bq[1], b2[0], b2[1]); blade.lineTo(b3[0], b3[1]); blade.closePath();
    solid(f, blade, lg(c, b0[0], b0[1], b3[0], b3[1], [[0, css(light(col, 0.18))], [0.4, css(col)], [1, css(dark(col, 0.5))]]), { edge: css(dark(col, 0.6)), ew: 0.9 });
    const s0 = at(0, -12), s1 = at(0, -Lh + 10);
    detail(f, poly([s0, s1], false), 'rgba(255,255,255,0.1)', 1, 0.3);
    const kn = new Path2D(), q = [at(-8.5, -9), at(8.5, -9), at(8.5, 4), at(-8.5, 4)];
    poly(q, true, kn);
    solid(f, kn, lg(c, q[0]![0], q[0]![1], q[1]![0], q[1]![1], [[0, css(light(col, 0.2))], [1, css(dark(col, 0.45))]]), { edge: css(dark(col, 0.6)), ew: 0.8, lw: 0.67 });
    tips.push(pt(f, at(0, -Lh)));
  });
  const topD = rrXY(-W / 2, yT, W, tDepth + 8, 10, 10 * se), front = rr(-W / 2, -fh / 2, W, fh, [0, 0, 7, 7]);
  solid(f, topD, lg(c, 0, yT, 0, -fh / 2, [[0, css(dark(col, 0.1))], [1, css(light(col, 0.14))]]));
  const vents = new Path2D();
  for (let r = 0; r < 4; r++) for (let i = 0; i < 9; i++) { const vy = yT + tDepth * (0.3 + r * 0.14), vx = -86 + i * 19.5; vents.moveTo(vx, vy); vents.lineTo(vx + 11, vy); }
  detail(f, vents, css(dark(col, 0.65)), 1.4, 0.4);
  solid(f, front, lg(c, 0, -fh / 2, 0, fh / 2, [[0, css(light(col, 0.06))], [1, css(dark(col, 0.35))]]));
  solid(f, union([rr(-W / 2 + 18, fh / 2 - 1, 22, 3, 1.2), rr(W / 2 - 40, fh / 2 - 1, 22, 3, 1.2)]), '#141518', { lw: 0.5 });
  const lights = o.lights ?? [1, 1, 1, 1, 1], pts: P[] = [];
  lights.forEach((v, i) => {
    const lx = lights.length > 1 ? -60 + (120 * i) / (lights.length - 1) : 0, ly = 2, on = clamp(v), pill = rr(lx - 3.2, ly - 1.1, 6.4, 2.2, 1.1);
    pts.push(pt(f, [lx, ly]));
    if (f.line) { c.fillStyle = on > 0.5 ? f.sw.accent() : knock(f); c.fill(pill); detail(f, pill, '', 1, 0.4); return; }
    if (on > 0) { c.fillStyle = rg(c, lx, ly, 0, 9, [[0, `rgba(80,232,140,${0.5 * on})`], [1, 'rgba(80,232,140,0)']]); c.fill(circle(lx, ly, 9)); }
    c.fillStyle = css(mix([58, 62, 68], [110, 246, 160], on)); c.fill(pill);
  });
  rim(f, topD, -W / 2, yT, 0, -fh / 2, 0.35);
  tooth(f, union([topD, front]));
  const top: P = [0, yT - 14];
  if (o.waves !== undefined && Number.isFinite(o.waves)) {
    for (let i = 0; i < 3; i++) {
      const ph = (((o.waves * 0.7 + i / 3) % 1) + 1) % 1, r = 24 + ph * 150;
      c.strokeStyle = f.sw.accent(0.9 * Math.sin(Math.PI * ph)); c.lineWidth = wt(f, 1.2);
      c.beginPath(); c.arc(top[0], top[1], r, -2.4, -0.74); c.stroke();
    }
  }
  const up = xs.length ? Lh : 0;
  const out: RouterAnchors = { box: box(f, [-W / 2, yT - up, W, fh / 2 + 3 - yT + up]), mm: k, at: [x, y], antennas: tips, lights: pts, top: pt(f, top) };
  close(f);
  return out;
}

// ---- the charger, the cable and its plugs ----

export type Connector = 'usbc' | 'lightning' | 'usba';
const STEEL: [number, string][] = [[0, '#eef0f2'], [0.38, '#bcc1c7'], [0.7, '#868c93'], [1, '#c9cdd2']];
/** A plug pointing along +x, its tip at the frame's origin (mm), the cable entering its strain relief from -x. */
function plugBody(f: Fr, kind: Connector, col: RGB) {
  const c = f.c, w = (h: number) => lg(c, 0, -h / 2, 0, h / 2, [[0, css(light(col, 0.5))], [0.45, css(col)], [1, css(dark(col, 0.3))]]);
  const edge = { edge: css(dark(col, 0.45), 0.8), ew: 0.8 };
  if (kind === 'usba') {
    solid(f, poly([[-38, -2.2], [-30, -4.8], [-30, 4.8], [-38, 2.2]]), w(9.6), edge);
    solid(f, rr(-30, -8, 18.4, 16, 2.6), w(16), edge);
    solid(f, rr(-12, -6, 12, 12, 0.6), lg(c, 0, -6, 0, 6, STEEL), { lw: 0.67, edge: 'rgba(0,0,0,0.35)', ew: 0.7 });
    solid(f, union([rr(-8.6, -3.8, 2.6, 2.4, 0.3), rr(-8.6, 1.4, 2.6, 2.4, 0.3)]), '#2a2c30', { lw: 0.4 });
  } else if (kind === 'lightning') {
    solid(f, poly([[-30, -2], [-22, -3.6], [-22, 3.6], [-30, 2]]), w(7.2), edge);
    solid(f, rr(-22, -4, 15.4, 8, 2.6), w(8), edge);
    solid(f, rr(-7.4, -3.35, 7.4, 6.7, [0, 3.2, 3.2, 0]), lg(c, 0, -3.35, 0, 3.35, STEEL), { lw: 0.67, edge: 'rgba(0,0,0,0.35)', ew: 0.7 });
    const pads = new Path2D();
    for (let i = 0; i < 4; i++) rr(-5.6, -2.5 + i * 1.45, 2.6, 0.9, 0.3, pads);
    solid(f, pads, '#d9b25a', { lw: 0.4 });
  } else {
    solid(f, poly([[-32, -2], [-24, -4.4], [-24, 4.4], [-32, 2]]), w(8.8), edge);
    solid(f, rr(-24, -6.2, 17.4, 12.4, 3), w(12.4), edge);
    solid(f, rr(-6.6, -4.15, 6.6, 8.3, [0.6, 1.4, 1.4, 0.6]), lg(c, 0, -4.15, 0, 4.15, STEEL), { lw: 0.67, edge: 'rgba(0,0,0,0.35)', ew: 0.7 });
    detail(f, poly([[-4.6, -3.2], [-4.6, 3.2]], false), 'rgba(0,0,0,0.25)', 0.7, 0.4);
  }
}
const PLUG_LEN: Record<Connector, number> = { usbc: 32, lightning: 30, usba: 38 };

export interface ConnectorOpts extends ObjectOpts { kind?: Connector; colour?: string }
/** A cable's plug alone, `size` px long, its tip at (x, y), pointing along `angle` (0: right): 'usbc' (default), 'lightning', 'usba'. */
export function connector(c: CanvasRenderingContext2D, x: number, y: number, size: number, o: ConnectorOpts = {}): ObjectAnchors & { tip: P } {
  const kind = o.kind ?? 'usbc', k = size / PLUG_LEN[kind], f = open(c, x, y, k, o);
  plugBody(f, kind, rgbOf(o.colour ?? '#f2f2ef'));
  const out = { box: box(f, [-PLUG_LEN[kind], -8, PLUG_LEN[kind], 16]), mm: k, at: [x, y] as P, tip: [x, y] as P };
  close(f);
  return out;
}

export interface CableOpts extends ObjectOpts {
  /** The cable's own thickness, px (default 7: a 3.2 mm cable; its plugs scale with it). */
  width?: number;
  /** How far it sags under its weight, px (default 0.22 of its span). */
  sag?: number;
  /** The way it leaves a and the way it enters b, radians (default straight from a to b). */
  from?: number; to?: number;
  /** Its plugs at a and at b (default 'usbc' at both; 'none' a bare end). */
  ends?: [Connector | 'none', Connector | 'none'];
  /** Seconds: charge running along it in the accent, from a to b (omit for none). */
  flow?: number;
  colour?: string;
}
export interface CableAnchors {
  path: Path2D;
  /** Its length, px. */
  length: number;
  /** The point s (0..1) along it, by length. */
  at: (s: number) => P;
  box: Rect;
}

/** A cable as a curve between any two points (in the scene's px), sagging under its weight, its plugs at its ends pointing out along it. */
export function cable(c: CanvasRenderingContext2D, a: P, b: P, o: CableOpts = {}): CableAnchors {
  const w = o.width ?? 7, span = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, sag = o.sag ?? 0.22 * span;
  const a0 = o.from ?? Math.atan2(b[1] - a[1], b[0] - a[0]), a1 = o.to ?? a0;
  const c1: P = [a[0] + Math.cos(a0) * span * 0.38, a[1] + Math.sin(a0) * span * 0.38 + sag];
  const c2: P = [b[0] - Math.cos(a1) * span * 0.38, b[1] - Math.sin(a1) * span * 0.38 + sag];
  const bez = (t: number): P => { const u = 1 - t; return [u * u * u * a[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * b[0], u * u * u * a[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * b[1]]; };
  const pts: P[] = [], cum = [0];
  for (let i = 0; i <= 96; i++) { pts.push(bez(i / 96)); if (i) cum.push(cum[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1])); }
  const length = cum[96]!;
  const at = (s: number): P => {
    const L = clamp(s) * length;
    let i = 1;
    while (i < 96 && cum[i]! < L) i++;
    const k = (L - cum[i - 1]!) / Math.max(1e-9, cum[i]! - cum[i - 1]!);
    return [lerp(pts[i - 1]![0], pts[i]![0], k), lerp(pts[i - 1]![1], pts[i]![1], k)];
  };
  const path = new Path2D();
  path.moveTo(a[0], a[1]); path.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], b[0], b[1]);
  const col = rgbOf(o.colour ?? '#f2f2ef'), sw = swatch(o.on ?? 'bone'), lineLook = o.look === 'line';
  c.save();
  if (o.alpha !== undefined) c.globalAlpha *= clamp(o.alpha);
  c.lineCap = 'round'; c.lineJoin = 'round';
  if (lineLook) {
    c.strokeStyle = sw.type(); c.lineWidth = w; c.stroke(path);
    c.strokeStyle = o.on === 'ink' ? rgba('ink2', 1) : sw.ground(); c.lineWidth = Math.max(0.6, w - 2 * (o.weight ?? 3) * 0.67); c.stroke(path);
  } else {
    if ((o.shadow ?? 1) > 0) { c.save(); c.translate(w * 0.3, w * 0.55); c.strokeStyle = `rgba(22,14,6,${0.16 * (o.shadow ?? 1)})`; c.lineWidth = w * 1.25; c.stroke(path); c.restore(); }
    c.strokeStyle = css(dark(col, 0.42)); c.lineWidth = w + 1.6; c.stroke(path);
    c.strokeStyle = css(col); c.lineWidth = w; c.stroke(path);
    c.save(); c.translate(-w * 0.14, -w * 0.18); c.strokeStyle = css(light(col, 0.75), 0.75); c.lineWidth = w * 0.26; c.stroke(path); c.restore();
  }
  if (o.flow !== undefined && Number.isFinite(o.flow)) {
    c.setLineDash([w * 1.8, w * 4.2]); c.lineDashOffset = -o.flow * w * 26;
    c.strokeStyle = sw.accent(0.95); c.lineWidth = Math.max(1.5, w * 0.42); c.stroke(path);
    c.setLineDash([]);
  }
  c.restore();
  const [e0, e1] = o.ends ?? ['usbc', 'usbc'];
  if (e0 !== 'none') connector(c, a[0], a[1], (w / DIMS.cable.d) * PLUG_LEN[e0], { ...o, kind: e0, angle: Math.atan2(a[1] - c1[1], a[0] - c1[0]) });
  if (e1 !== 'none') connector(c, b[0], b[1], (w / DIMS.cable.d) * PLUG_LEN[e1], { ...o, kind: e1, angle: Math.atan2(b[1] - c2[1], b[0] - c2[0]) });
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = Math.min(...xs) - w, y0 = Math.min(...ys) - w;
  return { path, length, at, box: [x0, y0, Math.max(...xs) + w - x0, Math.max(...ys) + w - y0] };
}

export interface ChargerOpts extends ObjectOpts {
  /** 'side' (default: its prongs out to the left, the cable's face to the right) or 'front' (the port face). */
  view?: 'side' | 'front';
  prongs?: 'us' | 'eu';
  colour?: string;
}
export interface ChargerAnchors extends ObjectAnchors { port: P; prongs: P }

/** A wall charger, `size` px tall (DIMS.charger: 38 x 28 mm, its port a USB-C 8.4 x 2.6 mm): its prongs, seam and port; `port` is where its cable starts. */
export function charger(c: CanvasRenderingContext2D, x: number, y: number, size: number, o: ChargerOpts = {}): ChargerAnchors {
  const k = size / DIMS.charger.h, f = open(c, x, y, k, o), col = rgbOf(o.colour ?? '#f3f3f0');
  const white = (x0: number, x1: number) => lg(c, x0, -19, x1, 19, [[0, css(light(col, 0.6))], [0.5, css(col)], [1, css(dark(col, 0.24))]]);
  let port: P, prongs: P, bx: Rect;
  if (o.view === 'front') {
    const body = rr(-19, -19, 38, 38, 7);
    shadow(f, body, o.shadow ?? 0.2);
    solid(f, body, white(-19, 19), { edge: css(dark(col, 0.35), 0.8), ew: 0.8 });
    solid(f, rr(-4.2, -1.3, 8.4, 2.6, 1.3), '#1b1c1f', { lw: 0.67 });
    tone(f, rr(-3, -0.35, 6, 0.7, 0.3), '#5d6066');
    rim(f, body, -19, -19, 0, 0);
    tooth(f, body);
    port = [0, 0]; prongs = [0, 0]; bx = [-19, -19, 38, 38];
  } else {
    const us = o.prongs !== 'eu', body = rr(-14, -19, 28, 38, 6);
    shadow(f, body, o.shadow ?? 0.2);
    const pr = new Path2D();
    if (us) for (const py of [-6.35, 6.35]) rr(-30.4, py - 0.8, 17, 1.6, 0.4, pr);
    else for (const py of [-9.5, 9.5]) rr(-33.4, py - 2.4, 20, 4.8, [2.4, 0, 0, 2.4], pr);
    solid(f, pr, lg(c, 0, -10, 0, 10, STEEL), { edge: 'rgba(0,0,0,0.4)', ew: 0.7, lw: 0.67 });
    solid(f, body, white(-14, 14), { edge: css(dark(col, 0.35), 0.8), ew: 0.8 });
    detail(f, poly([[10.5, -17.6], [10.5, 17.6]], false), css(dark(col, 0.3)), 0.8, 0.4);
    solid(f, rr(13.2, -4.15, 1.2, 8.3, 0.5), '#1b1c1f', { lw: 0.5 });
    rim(f, body, -14, -19, 0, 0);
    tooth(f, body);
    port = [14.4, 0]; prongs = [us ? -30.4 : -33.4, 0]; bx = [us ? -30.4 : -33.4, -19, us ? 44.4 : 47.4, 38];
  }
  const out: ChargerAnchors = { box: box(f, bx), mm: k, at: [x, y], port: pt(f, port), prongs: pt(f, prongs) };
  close(f);
  return out;
}

// ---- the battery ----

export interface BatteryOpts extends ObjectOpts {
  /** 'level' (default: an app's battery, `size` px wide) or 'cell' (a real cell standing, `size` px tall). */
  kind?: 'level' | 'cell';
  /** Its charge, 0..1 (default 1): time a drain with util's keys(). */
  level?: number;
  charging?: boolean;
  /** The level's figure inside it ('level'). */
  percent?: boolean;
  /** Which cell (default 'AA': 14.5 x 50.5 mm; '18650': 18.6 x 65.2 mm). */
  cell?: 'AA' | '18650';
  /** The cell's wrap. */
  tint?: string;
}
export interface BatteryAnchors extends ObjectAnchors { terminal: P; level: P }

const GREEN = '#34C759', RED = '#FF3B30';
const bolt = (cx: number, cy: number, s: number) => poly([[1.2, -5.2], [-3, 0.9], [-0.2, 0.9], [-1.2, 5.2], [3, -0.9], [0.2, -0.9]].map(([a, b]) => [cx + a! * s, cy + b! * s] as P));

/**
 * A battery: 'level', an app's battery glyph (DIMS.level: its body 24.6 x 12, the nub, the fill red at 20% and
 * under, green while charging, the figure inside with `percent`); or 'cell', a real cell standing (its steel can,
 * the positive nub, its wrap showing the charge from the foot up, a level line where it stands).
 */
export function battery(c: CanvasRenderingContext2D, x: number, y: number, size: number, o: BatteryOpts = {}): BatteryAnchors {
  const lv = clamp(o.level ?? 1), lowC = lv <= 0.2;
  if ((o.kind ?? 'level') === 'level') {
    const k = size / DIMS.level.w, f = open(c, x, y, k, o), ty = f.sw.type, col = lowC ? RED : o.charging ? GREEN : ty();
    const body = rr(-13.6 + 0.55, -5.45, 24.6 - 1.1, 10.9, 3.3);
    c.strokeStyle = f.line ? ty() : ty(0.4); c.lineWidth = f.line ? wt(f) : 1.1; c.stroke(body);
    c.fillStyle = ty(f.line ? 1 : 0.4); c.fill(rr(11.8, -2.3, 1.8, 4.6, [0, 1, 1, 0]));
    const fillW = (24.6 - 4) * lv;
    if (fillW > 0.2) { c.fillStyle = f.line && lowC ? f.sw.accent() : col; c.fill(rr(-11.6, -4, fillW, 8, Math.min(2, fillW / 2))); }
    if (o.percent) {
      c.font = font(F.grotesk(100, 900), 7.6); c.textAlign = 'center'; c.textBaseline = 'middle';
      // (in the type's colour, knocked out where the level runs under it)
      const fig = String(Math.round(lv * 100)), under = new Path2D(); under.rect(-11.6, -6, fillW, 12);
      c.fillStyle = ty(); say(f, fig, -1.3, 0.4);
      if (fillW > 0.2) { c.save(); c.clip(under); c.fillStyle = knock(f); say(f, fig, -1.3, 0.4); c.restore(); }
    } else if (o.charging) {
      const d = bolt(-1.3, 0, 0.85);
      c.strokeStyle = knock(f); c.lineWidth = 1.4; c.stroke(d); c.fillStyle = ty(); c.fill(d);
    }
    const out: BatteryAnchors = { box: box(f, [-13.6, -6, 27.2, 12]), mm: k, at: [x, y], terminal: pt(f, [13.6, 0]), level: pt(f, [-11.6 + fillW, 0]) };
    close(f);
    return out;
  }
  const dims = DIMS.cell[o.cell ?? 'AA'], w = dims.w, h = dims.h, k = size / h, f = open(c, x, y, k, o);
  const nubW = o.cell === '18650' ? 7.2 : 5.5, nubH = o.cell === '18650' ? 0.9 : 1.3, top = -h / 2 + nubH;
  const can = rr(-w / 2, top, w, h - nubH, 1.3), nub = rr(-nubW / 2, -h / 2, nubW, nubH + 0.8, [0.7, 0.7, 0, 0]);
  floor(f, 0, h / 2, w * 0.8, 1.8, 0.35);
  const steel = lg(c, -w / 2, 0, w / 2, 0, [[0, '#6f757c'], [0.24, '#f3f5f7'], [0.5, '#b8bdc3'], [1, '#62676e']]);
  solid(f, nub, steel, { edge: 'rgba(0,0,0,0.35)', ew: 0.6, lw: 0.67 });
  solid(f, can, steel, { edge: 'rgba(0,0,0,0.35)', ew: 0.6 });
  const l0 = top + 2.4, l1 = h / 2 - 1.4, wrap = rr(-w / 2, l0, w, l1 - l0, 0.4), lvY = l1 - (l1 - l0) * lv, tint = rgbOf(o.tint ?? '#2a2d33');
  const charge = lowC ? RED : GREEN;
  if (f.line) {
    solid(f, wrap, '', { lw: 0.67 });
    if (lv > 0) { c.fillStyle = f.sw.accent(0.85); c.fill(rr(-w / 2, lvY, w, l1 - lvY, 0.4)); }
  } else {
    c.fillStyle = css(tint); c.fill(wrap);
    if (lv > 0) { c.fillStyle = charge; c.fill(rr(-w / 2, lvY, w, l1 - lvY, 0.4)); }
    c.fillStyle = lg(c, -w / 2, 0, w / 2, 0, [[0, 'rgba(0,0,0,0.38)'], [0.22, 'rgba(255,255,255,0.3)'], [0.4, 'rgba(255,255,255,0)'], [0.75, 'rgba(0,0,0,0.12)'], [1, 'rgba(0,0,0,0.5)']]);
    c.fill(wrap);
  }
  if (lv > 0 && lv < 1) detail(f, poly([[-w / 2, lvY], [w / 2, lvY]], false), 'rgba(255,255,255,0.85)', 1.2, 0.67);
  const plus = new Path2D(); plus.moveTo(-1.6, l0 + 4); plus.lineTo(1.6, l0 + 4); plus.moveTo(0, l0 + 2.4); plus.lineTo(0, l0 + 5.6);
  detail(f, plus, 'rgba(255,255,255,0.85)', Math.max(1, 0.5 * k), 0.5);
  if (o.charging) { const d = bolt(0, (l0 + l1) / 2, w / 9); if (!f.line) { c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 0.8; c.stroke(d); } c.fillStyle = f.line ? f.sw.type() : '#ffffff'; c.fill(d); }
  tooth(f, union([can, nub]));
  const out: BatteryAnchors = { box: box(f, [-w / 2, -h / 2, w, h]), mm: k, at: [x, y], terminal: pt(f, [0, -h / 2]), level: pt(f, [0, lvY]) };
  close(f);
  return out;
}

// ---- the bank card ----

export interface CardOpts extends ObjectOpts {
  face?: 'front' | 'back';
  /** Its colour (default a deep navy). */
  tint?: string;
  /** The last four digits shown (default '4021'). */
  last4?: string;
  /** 0 flat facing the viewer .. 1 tipped away to meet a reader (foreshortened, darker). */
  lean?: number;
  /** Seconds since it touched a reader: the contactless waves rising from its mark (omit for none). */
  waves?: number;
}
export interface CardAnchors extends ObjectAnchors { chip: P; contactless: P }

/**
 * A bank card, `size` px wide (DIMS.card: ISO 7810 ID-1, 85.6 x 53.98 mm, corners 3.18 mm): its colour's sheen and
 * edge, the EMV chip with its contact pads (11.6 x 9.4 mm, 10.2 mm in), the contactless mark beside it, the number
 * embossed; the back's magnetic stripe (12.7 mm) and signature panel. No network's mark: a scene adds a brand.
 */
export function bankCard(c: CanvasRenderingContext2D, x: number, y: number, size: number, o: CardOpts = {}): CardAnchors {
  const D = DIMS.card, W = D.w, H = D.h, k = size / W, lean = clamp(o.lean ?? 0), sy = Math.max(0.08, Math.cos(lean * 65 * DEG));
  const f = open(c, x, y, k, o, { sy }), tint = rgbOf(o.tint ?? '#1d2a46');
  const body = rr(-W / 2, -H / 2, W, H, D.r), L = -W / 2, T = -H / 2;
  shadow(f, body, o.shadow ?? 0.18 + lean * 0.4);
  solid(f, body, lg(c, L, T, -L, -T, [[0, css(light(tint, 0.18))], [0.5, css(tint)], [1, css(dark(tint, 0.3))]]));
  tone(f, body, lg(c, L, T, -L * 0.2, -T, [[0, 'rgba(255,255,255,0)'], [0.5, 'rgba(255,255,255,0.09)'], [0.62, 'rgba(255,255,255,0)']]));
  const chipP: P = [L + 10.2 + 5.8, T + 17.7 + 4.7], clP: P = [L + 31, T + 22.4];
  const ink = (a: number) => (f.line ? f.sw.type(a) : `rgba(255,255,255,${a})`);
  if ((o.face ?? 'front') === 'front') {
    const chip = rr(L + 10.2, T + 17.7, 11.6, 9.4, 1.7);
    solid(f, chip, lg(c, L + 10, T + 17, L + 22, T + 27, [[0, '#f1dc9c'], [0.5, '#d0ad62'], [1, '#a9853f']]), { edge: 'rgba(90,60,20,0.6)', ew: 0.7, lw: 0.67 });
    const pads = new Path2D(), cx = L + 16, cy = T + 22.4;
    pads.moveTo(L + 10.2, cy); pads.lineTo(L + 13.4, cy); pads.moveTo(L + 18.6, cy); pads.lineTo(L + 21.8, cy);
    pads.moveTo(L + 13.4, T + 17.7); pads.lineTo(L + 13.4, T + 27.1); pads.moveTo(L + 18.6, T + 17.7); pads.lineTo(L + 18.6, T + 27.1);
    pads.moveTo(L + 10.2, cy - 2.6); pads.lineTo(L + 13.4, cy - 2.6); pads.moveTo(L + 10.2, cy + 2.6); pads.lineTo(L + 13.4, cy + 2.6);
    pads.moveTo(L + 18.6, cy - 2.6); pads.lineTo(L + 21.8, cy - 2.6); pads.moveTo(L + 18.6, cy + 2.6); pads.lineTo(L + 21.8, cy + 2.6);
    rr(cx - 2.6, cy - 2.2, 5.2, 4.4, 1, pads);
    detail(f, pads, 'rgba(110,78,28,0.75)', 0.8, 0.4);
    // the contactless mark: four arcs opening to the right
    const cl = new Path2D();
    for (let i = 0; i < 4; i++) { const r = 1.5 + i * 1.45; cl.moveTo(clP[0] + r * Math.cos(-0.75), clP[1] + r * Math.sin(-0.75)); cl.arc(clP[0], clP[1], r, -0.75, 0.75); }
    c.strokeStyle = ink(0.85); c.lineWidth = f.line ? wt(f, 0.5) : 0.75; c.stroke(cl);
    // the number, embossed (a dark shadow under, a light face)
    const num = `••••  ••••  ••••  ${(o.last4 ?? '4021').slice(-4)}`;
    c.font = font(F.mono(500), 4.4); c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    if (!f.line) { c.fillStyle = 'rgba(0,0,0,0.45)'; say(f, num, L + 10.4, T + 40.4); }
    c.fillStyle = ink(0.92); say(f, num, L + 10.2, T + 40.1);
    c.fillStyle = ink(0.6); c.font = font(F.mono(400), 2.6); say(f, 'VALID THRU  09/29', L + 10.2, T + 47);
  } else {
    solid(f, rr(L, T + 4.6, W, 12.7, 0), '#17181b', { lw: 0.67, hatch: [L, T + 4.6, W, 12.7], gap: 5 });
    const panel = rr(L + 7, T + 24, 52, 9, 0.8);
    solid(f, panel, '#f1eee6', { lw: 0.67 });
    const stripes = new Path2D();
    for (let i = 0; i < 18; i++) { stripes.moveTo(L + 8 + i * 3, T + 33); stripes.lineTo(L + 11 + i * 3, T + 24); }
    c.save(); c.clip(panel); detail(f, stripes, 'rgba(120,150,190,0.35)', 0.6, 0.3); c.restore();
  }
  if (!f.line) { c.strokeStyle = lg(c, L, T, -L, -T, [[0, 'rgba(255,255,255,0.45)'], [1, 'rgba(255,255,255,0.05)']]); c.lineWidth = px(f, 1.1); c.stroke(body); }
  if (lean > 0) tone(f, body, `rgba(0,0,0,${0.22 * lean})`);
  if (o.waves !== undefined && o.waves >= 0 && o.waves < 1.4) {
    // three rings a beat apart, spreading at an even pace (an expo ease would bunch them into one)
    for (let i = 0; i < 3; i++) {
      const u = clamp((o.waves - i * 0.2) / 1);
      if (u <= 0 || u >= 1) continue;
      c.strokeStyle = f.sw.accent(0.9 * (1 - u)); c.lineWidth = wt(f, 1);
      c.beginPath(); c.arc(clP[0], clP[1], 8 + EASE.dolly(u) * 30, -0.8, 0.8); c.stroke();
    }
  }
  tooth(f, body);
  const out: CardAnchors = { box: box(f, [L, T, W, H]), mm: k, at: [x, y], chip: pt(f, chipP), contactless: pt(f, clP) };
  close(f);
  return out;
}

// ---- the key ----

export interface KeyOpts extends ObjectOpts {
  /** Its turn about its own length, 0 flat .. 1 a quarter turn (seen edge on). */
  turn?: number;
  /** 'brass' (default), 'nickel', or any colour. */
  finish?: 'brass' | 'nickel' | (string & {});
  /** Its cuts (a seed). */
  seed?: number;
}
export interface KeyAnchors extends ObjectAnchors { tip: P; bow: P }

/** A pin-tumbler key lying flat, its tip to the right, `size` px long (DIMS.key: 56 mm): the bow and its hole, the shoulder, the blade with its five cuts and its groove. */
export function doorKey(c: CanvasRenderingContext2D, x: number, y: number, size: number, o: KeyOpts = {}): KeyAnchors {
  const turn = clamp(o.turn ?? 0), sy = Math.max(0.12, Math.cos(turn * Math.PI / 2)), k = size / DIMS.key.l, f = open(c, x, y, k, o, { sy });
  const fin = o.finish ?? 'brass', g = fin === 'brass' ? ['#f6e1a2', '#d1aa58', '#97702e'] : fin === 'nickel' ? ['#f4f5f6', '#c3c7cc', '#7e848b'] : (() => { const b = rgbOf(fin); return [css(light(b, 0.4)), css(b), css(dark(b, 0.45))]; })();
  const rnd = mulberry32(o.seed ?? 7), cuts = [3, 8, 13, 18, 23].map((cx) => [cx, 0.6 + rnd() * 2.4] as P);
  const d = new Path2D();
  rr(-28, -11, 22, 22, 8.5, d);
  rr(-7.5, -6.4, 5, 12.8, 1.2, d);
  const blade: P[] = [[-3, -4.2]];
  for (const [cx, dep] of cuts) blade.push([cx - 2.1, -4.2], [cx, -4.2 + dep], [cx + 2.1, -4.2]);
  blade.push([25.4, -4.2], [28, 0.4], [26, 3.8], [-3, 3.8]);
  poly(blade, true, d);
  const hole = circle(-22.4, 0, 2.7), body = d;
  shadow(f, d, o.shadow ?? 0.1);
  // its hole cut through (what is under it shows), then the groove down the blade
  const outside = new Path2D(); outside.rect(-40, -20, 80, 40); outside.addPath(hole);
  c.save(); c.clip(outside, 'evenodd');
  if (f.line) { c.fillStyle = knock(f); c.fill(body); c.strokeStyle = f.sw.type(); c.lineWidth = wt(f); c.stroke(body); }
  else { c.fillStyle = lg(c, -28, -11, 28, 11, [[0, g[0]!], [0.5, g[1]!], [1, g[2]!]]); c.fill(body); c.strokeStyle = 'rgba(60,40,10,0.55)'; c.lineWidth = px(f, 0.8); c.stroke(body); }
  c.restore();
  detail(f, hole, 'rgba(60,40,10,0.55)', 0.8, 0.67);
  detail(f, poly([[-2, 0.6], [24, 0.6]], false), 'rgba(60,40,10,0.45)', 1, 0.4);
  if (turn > 0) tone(f, body, `rgba(0,0,0,${0.25 * turn})`);
  rim(f, body, -28, -11, -10, 0, 0.55);
  const out: KeyAnchors = { box: box(f, [-28, -11, 56, 22]), mm: k, at: [x, y], tip: pt(f, [28, 0.4]), bow: pt(f, [-17, 0]) };
  close(f);
  return out;
}

// ---- the envelope ----

export interface EnvelopeOpts extends ObjectOpts {
  /** 'back' (default: the flap's side) or 'front' (the address and the stamp). */
  side?: 'back' | 'front';
  /** The flap, 0 shut (default) .. 1 open, laid flat above it. */
  open?: number;
  /** The letter sliding out, 0 inside (default) .. 1 out to its foot. */
  letter?: number;
  /** The paper's colour, and the flap's lining. */
  tint?: string; liner?: string;
}
export interface EnvelopeAnchors extends ObjectAnchors { slot: P; flap: P; letter: Rect | null }

/**
 * An envelope, `size` px wide (DIMS.envelope: DL, 220 x 110 mm): from the back, its pocket's three folded panels and
 * the V flap turning up on its fold (`open`), its lining showing, a letter sliding out of it (`letter`); from the
 * front, the stamp with its perforations, the postmark and the address lines.
 */
export function envelope(c: CanvasRenderingContext2D, x: number, y: number, size: number, o: EnvelopeOpts = {}): EnvelopeAnchors {
  const E = DIMS.envelope, W = E.w, H = E.h, k = size / W, f = open(c, x, y, k, o), pc = rgbOf(o.tint ?? '#F1ECE1');
  const body = rr(-W / 2, -H / 2, W, H, 1.2), T = -H / 2;
  shadow(f, body, o.shadow ?? 0.2);
  const pap = (k0: number, k1: number, x0 = -W / 2, y0 = T, x1 = W / 2, y1 = -T) => lg(c, x0, y0, x1, y1, [[0, css(light(pc, k0))], [1, css(dark(pc, k1))]]);
  let letter: Rect | null = null, tip: P = [0, T];
  if (o.side === 'front') {
    solid(f, body, pap(0.3, 0.08));
    const st = rr(W / 2 - 34, T + 8, 24, 28, 0);
    solid(f, st, '#fbfaf6', { lw: 0.67 });
    const perf = new Path2D();
    for (let i = 0; i <= 12; i++) { circle(W / 2 - 34 + i * 2, T + 8, 0.7, perf); circle(W / 2 - 34 + i * 2, T + 36, 0.7, perf); }
    for (let i = 0; i <= 14; i++) { circle(W / 2 - 34, T + 8 + i * 2, 0.7, perf); circle(W / 2 - 10, T + 8 + i * 2, 0.7, perf); }
    c.fillStyle = f.line ? knock(f) : css(light(pc, 0.3)); c.fill(perf);
    solid(f, rr(W / 2 - 31, T + 11, 18, 22, 0), f.line ? '' : css(rgbOf('signal'), 0.85), { lw: 0.5, hatch: [W / 2 - 31, T + 11, 18, 22], gap: 5 });
    const pm = new Path2D();
    circle(W / 2 - 42, T + 22, 9, pm);
    for (let i = 0; i < 4; i++) { pm.moveTo(W / 2 - 64, T + 16 + i * 4); pm.bezierCurveTo(W / 2 - 54, T + 12 + i * 4, W / 2 - 46, T + 20 + i * 4, W / 2 - 30, T + 16 + i * 4); }
    detail(f, pm, 'rgba(40,40,60,0.45)', 1, 0.4);
    const addr = new Path2D();
    [[-24, 6, 70], [-24, 16, 84], [-24, 26, 58]].forEach(([ax, ay, aw]) => rr(ax!, ay! - 1.6, aw!, 3.2, 1.6, addr));
    if (f.line) detail(f, addr, '', 1, 0.4); else { c.fillStyle = 'rgba(52,50,58,0.55)'; c.fill(addr); }
  } else {
    const th = clamp(o.open ?? 0) * Math.PI, ct = Math.cos(th), fh = 62, tipY = T + fh * ct;
    tip = [0, tipY];
    const flap = new Path2D(), sg = ct >= 0 ? 1 : -1;
    flap.moveTo(-W / 2, T); flap.lineTo(W / 2, T); flap.lineTo(12, tipY - 3.4 * sg); flap.quadraticCurveTo(0, tipY, -12, tipY - 3.4 * sg); flap.closePath();
    const drawFlap = () => {
      if (Math.abs(ct) < 0.03) { detail(f, poly([[-W / 2, T], [W / 2, T]], false), css(dark(pc, 0.3)), 1.2, 0.67); return; }
      const inside = ct < 0, lin = rgbOf(o.liner ?? (inside ? css(dark(pc, 0.06)) : css(pc)).replace(/rgba\((\d+),(\d+),(\d+),[^)]*\)/, (_, r, g, b) => '#' + [r, g, b].map((v: string) => Number(v).toString(16).padStart(2, '0')).join('')));
      if (!inside) shadow(f, flap, 0.08);
      solid(f, flap, lg(c, 0, T, 0, tipY, [[0, css(inside ? dark(lin, 0.1) : light(lin, 0.25))], [1, css(inside ? lin : dark(pc, 0.04))]]), { edge: css(dark(pc, 0.28), 0.8), ew: 0.8 });
    };
    if (ct < 0) drawFlap();
    // the inside of the back, then the letter, then the pocket's panels over its foot
    solid(f, body, lg(c, 0, T, 0, -T, [[0, css(dark(pc, 0.22))], [0.5, css(dark(pc, 0.12))], [1, css(dark(pc, 0.08))]]), { hatch: [-W / 2, T, W, 40], gap: 8 });
    const lt = clamp(o.letter ?? 0), ly = T + 5 - lt * 98;
    if (lt > 0) {
      const sheet = rr(-101, ly, 202, 100, 0.8);
      shadow(f, sheet, 0.05);
      solid(f, sheet, lg(c, 0, ly, 0, ly + 100, [[0, '#fdfcf8'], [1, '#efebe2']]), { lw: 0.67 });
      const lines = new Path2D();
      rr(-84, ly + 10, 60, 3.4, 1.7, lines);
      for (let i = 0; i < 9; i++) rr(-84, ly + 22 + i * 7.4, i === 8 ? 90 : 168 - ((i * 37) % 30), 2.6, 1.3, lines);
      if (f.line) detail(f, lines, '', 1, 0.35); else { c.fillStyle = 'rgba(60,62,72,0.42)'; c.fill(lines); }
      letter = [-101, ly, 202, 100];
    }
    const left = poly([[-W / 2, T], [-W / 2, -T], [-6, 3]]), right = poly([[W / 2, T], [W / 2, -T], [6, 3]]), bottom = poly([[-W / 2, -T], [W / 2, -T], [0, -6]]);
    solid(f, left, pap(0.2, 0.04, -W / 2, 0, 0, 0), { lw: 0.67 });
    solid(f, right, pap(0.06, 0.12, 0, 0, W / 2, 0), { lw: 0.67 });
    solid(f, bottom, pap(0.24, 0.06, 0, -6, 0, -T), { lw: 0.67 });
    if (!f.line) {
      const folds = new Path2D(); folds.moveTo(-W / 2, -T); folds.lineTo(0, -6); folds.lineTo(W / 2, -T); folds.moveTo(-W / 2, T); folds.lineTo(-6, 3); folds.moveTo(W / 2, T); folds.lineTo(6, 3);
      c.strokeStyle = css(dark(pc, 0.3), 0.55); c.lineWidth = px(f, 1); c.stroke(folds);
      c.save(); c.translate(0, 0.6); c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = px(f, 0.8); c.stroke(folds); c.restore();
    }
    if (ct >= 0) drawFlap();
  }
  if (f.line) detail(f, body, '', 1, 1);
  tooth(f, body);
  const out: EnvelopeAnchors = { box: box(f, [-W / 2, Math.min(T, tip[1], letter ? letter[1] : T), W, -T - Math.min(T, tip[1], letter ? letter[1] : T)]), mm: k, at: [x, y], slot: pt(f, [0, T]), flap: pt(f, tip), letter: letter ? box(f, letter) : null };
  close(f);
  return out;
}

// ---- the receipt ----

/** A receipt's row: [item, amount], a line of its own, or '-' (a dashed rule). */
export type ReceiptRow = string | [string, string];
export interface ReceiptOpts extends ObjectOpts {
  title?: string;
  rows?: ReceiptRow[];
  total?: [string, string];
  footer?: string;
  /** How much of it has printed, 0..1 (default 1): the paper grows from the top, its rows with it. */
  shown?: number;
  seed?: number;
}
export interface ReceiptAnchors extends ObjectAnchors { rows: Rect[]; total: Rect | null; edge: P }

/**
 * A till receipt hanging from its top edge at (x, y), `size` px wide (DIMS.receipt: 80 mm thermal paper): its `title` (only when given),
 * rows of items and amounts in a till's mono, dashed rules, the total in bold, a footer, the foot torn; `shown`
 * prints it out from the top. Each row's box is an anchor (mark one with highlight()).
 */
export function receipt(c: CanvasRenderingContext2D, x: number, y: number, size: number, o: ReceiptOpts = {}): ReceiptAnchors {
  const W = DIMS.receipt.w, k = size / W, f = open(c, x, y, k, o), M = 6;
  const rows: ReceiptRow[] = o.rows ?? ['17.10.2026      09:41', '-', ['Flat white', '3.40'], ['Croissant', '2.80'], ['Sparkling water', '1.90'], '-'];
  const total = o.total ?? (o.rows ? null : ['TOTAL', '8.10']);
  // the layout down the paper (mm)
  const lay: { kind: 'title' | 'row' | 'rule' | 'total' | 'foot'; y: number; row?: ReceiptRow }[] = [];
  let cy = 9;
  if (o.title) { lay.push({ kind: 'title', y: cy + 4 }); cy += 10; }
  for (const r of rows) { if (r === '-') { lay.push({ kind: 'rule', y: cy + 1.6 }); cy += 4.4; } else { lay.push({ kind: 'row', y: cy + 3.6, row: r }); cy += 5.6; } }
  if (total) { lay.push({ kind: 'total', y: cy + 5 }); cy += 8.4; }
  const foot = o.footer ?? 'THANK YOU';
  if (foot) { lay.push({ kind: 'foot', y: cy + 6 }); cy += 9; }
  const Lp = cy + 5, len = Math.max(4, Lp * clamp(o.shown ?? 1));
  // the torn foot: teeth 3.2 mm apart, each a little different
  const rnd = mulberry32(o.seed ?? 3), edge: P[] = [];
  for (let ex = W / 2; ex >= -W / 2 - 0.01; ex -= 1.6) edge.push([ex, len - (Math.round((W / 2 - ex) / 1.6) % 2 ? 1.6 : 0) * (0.6 + rnd() * 0.5)]);
  const paperD = poly([[-W / 2, 0], [W / 2, 0], ...edge]);
  shadow(f, paperD, o.shadow ?? 0.14);
  solid(f, paperD, lg(c, -W / 2, 0, W / 2, 0, [[0, '#ecebe6'], [0.12, '#fcfbf8'], [0.85, '#fbfaf6'], [1, '#e6e4de']]));
  tone(f, paperD, lg(c, 0, 0, 0, len, [[0, 'rgba(0,0,0,0.05)'], [0.08, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.03)']]));
  const ink = f.line ? f.sw.type() : 'rgba(38,38,44,0.9)', rects: Rect[] = [];
  let totalR: Rect | null = null;
  c.save();
  c.clip(paperD);
  c.fillStyle = ink; c.textBaseline = 'alphabetic';
  for (const l of lay) {
    if (l.y > len + 1) break;
    if (l.kind === 'title') { c.font = font(F.mono(700), 5); c.textAlign = 'center'; say(f, o.title!, 0, l.y); }
    else if (l.kind === 'rule') { c.save(); c.setLineDash([1.2, 1.2]); c.strokeStyle = ink; c.lineWidth = 0.35; c.beginPath(); c.moveTo(-W / 2 + M, l.y); c.lineTo(W / 2 - M, l.y); c.stroke(); c.restore(); }
    else if (l.kind === 'row') {
      c.font = font(F.mono(400), 3.5);
      const r = l.row!;
      if (typeof r === 'string') { c.textAlign = 'left'; say(f, r, -W / 2 + M, l.y); }
      else { c.textAlign = 'left'; say(f, r[0], -W / 2 + M, l.y); c.textAlign = 'right'; say(f, r[1], W / 2 - M, l.y); }
      rects.push(box(f, [-W / 2 + M - 1, l.y - 3.6, W - 2 * M + 2, 4.8]));
    } else if (l.kind === 'total' && total) {
      c.font = font(F.mono(700), 4.6); c.textAlign = 'left'; say(f, total[0], -W / 2 + M, l.y); c.textAlign = 'right'; say(f, total[1], W / 2 - M, l.y);
      totalR = box(f, [-W / 2 + M - 1, l.y - 4.6, W - 2 * M + 2, 6]);
    } else if (l.kind === 'foot') { c.font = font(F.mono(500), 3.2); c.textAlign = 'center'; say(f, foot, 0, l.y); }
  }
  c.restore();
  if (f.line) { c.strokeStyle = f.sw.type(); c.lineWidth = wt(f); c.stroke(paperD); }
  tooth(f, paperD);
  const out: ReceiptAnchors = { box: box(f, [-W / 2, 0, W, len]), mm: k, at: [x, y], rows: rects, total: totalR, edge: pt(f, [0, len]) };
  close(f);
  return out;
}

// ---- the mug ----

export interface MugOpts extends ObjectOpts {
  glaze?: string;
  /** How full, 0..1 (default 0.8). */
  fill?: number;
  /** What is in it (default coffee). */
  drink?: string;
  /** Seconds: steam rising off it (omit for none). */
  steam?: number;
}
export interface MugAnchors extends ObjectAnchors { rim: P; handle: P; base: P }

/** A mug from the side and a little above, `size` px tall (DIMS.mug: 82 x 95 mm): its glaze lit round its body, the handle, the rim and the drink in it, its steam. */
export function mug(c: CanvasRenderingContext2D, x: number, y: number, size: number, o: MugOpts = {}): MugAnchors {
  const Dm = DIMS.mug, H = Dm.h, r = Dm.w / 2, k = size / H, f = open(c, x, y, k, o), e = 14 * DEG, ry = r * Math.sin(e);
  const g = rgbOf(o.glaze ?? '#E9B949'), top = -H / 2, bot = H / 2, wall = 3.4;
  floor(f, 4, bot + ry * 0.6, r * 1.25, ry * 1.4, 0.34);
  // the handle first: the body covers its roots
  const hd = new Path2D(); hd.moveTo(r - 3, top + 17); hd.bezierCurveTo(r + 31, top + 10, r + 33, bot - 30, r - 3, bot - 22);
  if (f.line) { c.strokeStyle = f.sw.type(); c.lineWidth = 10; c.stroke(hd); c.strokeStyle = knock(f); c.lineWidth = 10 - 2 * wt(f); c.stroke(hd); }
  else {
    c.strokeStyle = css(dark(g, 0.45)); c.lineWidth = 10.6; c.stroke(hd);
    c.strokeStyle = css(dark(g, 0.12)); c.lineWidth = 9; c.stroke(hd);
    c.save(); c.translate(-1.2, -1); c.strokeStyle = css(light(g, 0.45), 0.8); c.lineWidth = 2; c.stroke(hd); c.restore();
  }
  const body = new Path2D();
  body.moveTo(-r, top); body.lineTo(-r, bot); body.ellipse(0, bot, r, ry, 0, Math.PI, 0, true); body.lineTo(r, top); body.ellipse(0, top, r, ry, 0, 0, Math.PI); body.closePath();
  solid(f, body, lg(c, -r, 0, r, 0, [[0, css(dark(g, 0.3))], [0.16, css(light(g, 0.16))], [0.36, css(g)], [0.78, css(dark(g, 0.2))], [1, css(dark(g, 0.42))]]), { hatch: [r * 0.35, top, r * 0.7, H + ry], gap: 6 });
  if (!f.line) {
    c.save(); c.clip(body);
    c.fillStyle = lg(c, 0, top, 0, top + H * 0.9, [[0, 'rgba(255,255,255,0.5)'], [1, 'rgba(255,255,255,0)']]); c.fillRect(-r * 0.62, top, r * 0.11, H);
    c.fillStyle = lg(c, 0, bot - 14, 0, bot + ry, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.18)']]); c.fillRect(-r, bot - 14, 2 * r, 14 + ry);
    c.restore();
  }
  // the rim, the inside and the drink in it, seen through the opening
  const outer = ellipse(0, top, r, ry), inner = ellipse(0, top + 0.35, r - wall, ry * (r - wall) / r);
  solid(f, outer, css(light(g, 0.28)), { lw: 0.67 });
  solid(f, inner, lg(c, 0, top - ry, 0, top + ry, [[0, css(dark(g, 0.55))], [1, css(dark(g, 0.25))]]), { lw: 0.67 });
  const fl = clamp(o.fill ?? 0.8);
  if (fl > 0) {
    const dy = (1 - fl) * (H - 8) * Math.cos(e), dr = rgbOf(o.drink ?? '#4A2A18');
    c.save(); c.clip(inner);
    const liq = ellipse(0, top + 0.35 + dy, r - wall, ry * (r - wall) / r);
    if (f.line) { c.fillStyle = knock(f); c.fill(liq); hatch(f, liq, [-r, top - ry, 2 * r, 2 * ry + dy], 5, 0); detail(f, liq, '', 1, 0.5); }
    else {
      c.fillStyle = lg(c, -r, top, r, top, [[0, css(light(dr, 0.12))], [1, css(dark(dr, 0.3))]]); c.fill(liq);
      c.strokeStyle = css(light(dr, 0.35), 0.8); c.lineWidth = 1.2; c.stroke(liq);
    }
    c.restore();
  }
  rim(f, outer, -r, top - ry, 0, top, 0.7, 1.2);
  if (o.steam !== undefined && Number.isFinite(o.steam)) {
    const s = new Path2D();
    for (let i = 0; i < 3; i++) {
      const sx = -15 + i * 15, ph = o.steam * 1.6 + i * 2.1;
      for (let j = 0; j <= 24; j++) { const yy = top - 6 - j * 2.2, xx = sx + Math.sin(yy * 0.13 + ph) * (2 + j * 0.18); if (j) s.lineTo(xx, yy); else s.moveTo(xx, yy); }
    }
    c.save();
    c.strokeStyle = lg(c, 0, top - 6, 0, top - 60, [[0, f.line ? f.sw.rule(0.9) : f.sw.type(0.28)], [1, f.line ? f.sw.rule(0) : f.sw.type(0)]]);
    c.lineWidth = f.line ? wt(f, 0.5) : 2.4; c.stroke(s);
    c.restore();
  }
  tooth(f, union([body, outer]));
  const out: MugAnchors = { box: box(f, [-r, top - ry, 2 * r + 31, H + 2 * ry]), mm: k, at: [x, y], rim: pt(f, [0, top]), handle: pt(f, [r + 22, 0]), base: pt(f, [0, bot + ry]) };
  close(f);
  return out;
}

// ---- the desk lamp ----

export interface LampOpts extends ObjectOpts {
  /** Its light, 0 off .. 1 on (default 1): the cone and its pool on the desk. */
  light?: number;
  /** The lower arm's angle from the desk, the upper arm's from level, the shade's aim from straight down: degrees. */
  lower?: number; upper?: number; aim?: number;
  colour?: string;
  /** The light's colour. */
  glow?: string;
}
export interface LampAnchors extends ObjectAnchors { bulb: P; pool: P; base: P; cone: [P, P, P, P] }

/**
 * A balanced-arm desk lamp from the side, `size` px tall in its default pose (DIMS.lamp: 310 mm), standing at (x, y)
 * on the desk: the weighted base, twin rods with a spring along the lower arm, the joints, the shade aimed down;
 * `light` throws its cone of light and a pool on the desk. Arms move with `lower`, `upper` and `aim`.
 */
export function deskLamp(c: CanvasRenderingContext2D, x: number, y: number, size: number, o: LampOpts = {}): LampAnchors {
  const k = size / DIMS.lamp.h, f = open(c, x, y, k, o), col = rgbOf(o.colour ?? '#2F3B4C'), on = clamp(o.light ?? 1), glow = rgbOf(o.glow ?? '#FFD58A');
  const a1 = (o.lower ?? 100) * DEG, a2 = (o.upper ?? -20) * DEG, a3 = (o.aim ?? 30) * DEG;
  const P0: P = [12, -30], d1: P = [-Math.cos(a1), -Math.sin(a1)], E: P = [P0[0] + d1[0] * 270, P0[1] + d1[1] * 270];
  const d2: P = [-Math.cos(a2), -Math.sin(a2)], Hd: P = [E[0] + d2[0] * 250, E[1] + d2[1] * 250];
  const d3: P = [-Math.sin(a3), Math.cos(a3)], n3: P = [d3[1], -d3[0]], M: P = [Hd[0] + d3[0] * 108, Hd[1] + d3[1] * 108];
  const tF = d3[1] > 0.05 ? -M[1] / d3[1] : 400, ta = Math.tan(30 * DEG), wF = 60 + tF * ta, F0: P = [M[0] + d3[0] * tF, M[1] + d3[1] * tF];
  const cone: [P, P, P, P] = [[M[0] + n3[0] * 58, M[1] + n3[1] * 58], [M[0] - n3[0] * 58, M[1] - n3[1] * 58], [F0[0] - n3[0] * wF, F0[1] - n3[1] * wF], [F0[0] + n3[0] * wF, F0[1] + n3[1] * wF]];
  // the light, behind everything
  if (on > 0) {
    if (f.line) {
      c.save(); c.setLineDash([px(f, 6), px(f, 6)]); c.strokeStyle = f.sw.accent(0.8 * on); c.lineWidth = wt(f, 0.5);
      c.beginPath(); c.moveTo(...cone[1]); c.lineTo(...cone[2]); c.moveTo(...cone[0]); c.lineTo(...cone[3]); c.stroke(); c.restore();
    } else {
      c.save();
      if (f.o.on === 'ink') c.globalCompositeOperation = 'screen';
      // the beam feathered at its edges (three widths stacked) and fading out before the desk, where its pool takes over
      for (const s of [0.62, 0.8, 1]) {
        const w = (p: P, q: P): P => [q[0] + (p[0] - q[0]) * s, q[1] + (p[1] - q[1]) * s];
        c.fillStyle = lg(c, M[0], M[1], F0[0], F0[1], [[0, css(glow, 0.2 * on)], [0.7, css(glow, 0.06 * on)], [1, css(glow, 0)]]);
        c.fill(poly([w(cone[0], M), w(cone[1], M), w(cone[2], F0), w(cone[3], F0)]));
      }
      c.translate(F0[0], F0[1]); c.scale(1, 0.16);
      c.fillStyle = rg(c, 0, 0, 0, wF * 1.1, [[0, css(glow, 0.8 * on)], [0.5, css(glow, 0.35 * on)], [1, css(glow, 0)]]); c.beginPath(); c.arc(0, 0, wF * 1.1, 0, TAU); c.fill();
      c.restore();
    }
  }
  floor(f, 0, 0, 82, 7, 0.38);
  const lit = (d: number) => lg(c, -80, -30, 80, 0, [[0, css(light(col, 0.25 * d))], [0.45, css(col)], [1, css(dark(col, 0.4))]]);
  // the base and its pivot
  const base = new Path2D(); base.moveTo(-75, 0); base.lineTo(-75, -6); base.bezierCurveTo(-72, -20, -40, -24, 0, -24); base.bezierCurveTo(40, -24, 72, -20, 75, -6); base.lineTo(75, 0); base.closePath();
  solid(f, base, lit(1), { edge: css(dark(col, 0.5)), ew: 0.9 });
  solid(f, rr(-4, -36, 32, 14, 3), lit(1), { lw: 0.67 });
  // an arm: twin rods (the far one darker), then its joints
  const rods = (A: P, B: P, w: number) => {
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]), u: P = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], n: P = [-u[1], u[0]];
    for (const [s, shade] of [[-3.6, 0.35], [3.6, 0]] as [number, number][]) {
      const d = capsule([A[0] + n[0] * s, A[1] + n[1] * s], [B[0] + n[0] * s, B[1] + n[1] * s], w, w);
      solid(f, d, css(shade ? dark(col, shade) : light(col, 0.1)), { edge: css(dark(col, 0.55)), ew: 0.8, lw: 0.67 });
    }
    return { u, n, L };
  };
  const l1 = rods(P0, E, 2.2);
  // the spring alongside the lower arm, coil by coil
  const sp = new Path2D(), s0 = 50, s1 = 190, so = 9;
  for (let s = s0; s <= s1; s += 4.2) { const cx = P0[0] + l1.u[0] * s + l1.n[0] * so, cy = P0[1] + l1.u[1] * s + l1.n[1] * so; ellipse(cx, cy, 1.6, 4.2, Math.atan2(l1.u[1], l1.u[0]), sp); }
  detail(f, sp, '#9aa1a8', 1.1, 0.4);
  rods(E, Hd, 2.2);
  const joint = (p: P, r: number) => { solid(f, circle(p[0], p[1], r), lg(c, p[0] - r, p[1] - r, p[0] + r, p[1] + r, [[0, '#d4d8dc'], [1, '#6d737a']]), { edge: 'rgba(0,0,0,0.4)', ew: 0.8, lw: 0.67 }); solid(f, circle(p[0], p[1], r * 0.38), '#4b5057', { lw: 0.4 }); };
  joint(P0, 7.5); joint(E, 6.5);
  // the shade, a cone aimed down, its rolled rim; the bulb's glow at its mouth
  const shade = new Path2D();
  shade.moveTo(Hd[0] + n3[0] * 22, Hd[1] + n3[1] * 22); shade.lineTo(M[0] + n3[0] * 62, M[1] + n3[1] * 62); shade.lineTo(M[0] - n3[0] * 62, M[1] - n3[1] * 62); shade.lineTo(Hd[0] - n3[0] * 22, Hd[1] - n3[1] * 22);
  shade.arc(Hd[0], Hd[1], 22, Math.atan2(-n3[1], -n3[0]), Math.atan2(n3[1], n3[0]), false); shade.closePath();
  solid(f, shade, lg(c, Hd[0] + n3[0] * 40, Hd[1] + n3[1] * 40, Hd[0] - n3[0] * 40, Hd[1] - n3[1] * 40, [[0, css(light(col, 0.3))], [0.4, css(col)], [1, css(dark(col, 0.45))]]), { edge: css(dark(col, 0.55)), ew: 0.9 });
  const lip = poly([[M[0] + n3[0] * 63, M[1] + n3[1] * 63], [M[0] - n3[0] * 63, M[1] - n3[1] * 63]], false);
  if (f.line) detail(f, lip, '', 1, 1); else { c.strokeStyle = css(dark(col, 0.6)); c.lineWidth = 4.2; c.stroke(lip); c.strokeStyle = css(light(col, 0.35)); c.lineWidth = 1.4; c.stroke(lip); }
  if (on > 0 && !f.line) { c.fillStyle = rg(c, M[0], M[1], 0, 46, [[0, css(light(glow, 0.7), on)], [0.5, css(glow, 0.55 * on)], [1, css(glow, 0)]]); c.fill(ellipse(M[0], M[1], 46, 12, Math.atan2(n3[1], n3[0]))); }
  joint(Hd, 6);
  rim(f, base, -75, -24, 0, 0, 0.45);
  tooth(f, union([base, shade]));
  const xs = [-75, 75, E[0], Hd[0] - 70, Hd[0] + 70, M[0] - 70, M[0] + 70], ys = [0, E[1] - 8, Hd[1] - 30, M[1] - 30];
  const out: LampAnchors = { box: box(f, [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), -Math.min(...ys) + 2]), mm: k, at: [x, y], bulb: pt(f, M), pool: pt(f, F0), base: pt(f, [0, 0]), cone: cone.map((p) => pt(f, p)) as [P, P, P, P] };
  close(f);
  return out;
}

// ---- the parcel ----

export interface ParcelOpts extends ObjectOpts {
  /** Its flaps, 0 taped shut (default) .. 1 open. */
  open?: number;
  /** Its size, mm [w, h, d] (default 300 x 200 x 200). */
  dims?: [number, number, number];
  /** The scene's own label on its front (its brand, an address), in the label's px rect. */
  label?: (c: CanvasRenderingContext2D, rect: Rect) => void;
}
export interface ParcelAnchors extends ObjectAnchors { label: Rect; top: P }

/**
 * A cardboard parcel in three quarters, `size` px for its front's width (DIMS.parcel: 300 x 200 x 200 mm by default):
 * kraft card with its tooth, the faces lit from the top left, packing tape down its seam, a shipping label with a
 * barcode (or the scene's own `label`); `open` lifts the two top flaps on their folds and opens the box.
 */
export function parcelBox(c: CanvasRenderingContext2D, x: number, y: number, size: number, o: ParcelOpts = {}): ParcelAnchors {
  const [W, H, Dd] = o.dims ?? [DIMS.parcel.w, DIMS.parcel.h, DIMS.parcel.d], k = size / W, f = open(c, x, y, k, o);
  const dv: P = [0.42 * Dd, -0.3 * Dd], L = -W / 2, T = -H / 2, R = W / 2, B = H / 2;
  const add = (p: P, s = 1): P => [p[0] + dv[0] * s, p[1] + dv[1] * s];
  const front = poly([[L, T], [R, T], [R, B], [L, B]]), top = poly([[L, T], [R, T], add([R, T]), add([L, T])]), side = poly([[R, T], add([R, T]), add([R, B]), [R, B]]);
  const sil = union([front, top, side]);
  shadow(f, sil, o.shadow ?? 0.12);
  const kraft = f.line ? '' : paper(c, 'kraft');
  if (!f.line) (kraft as CanvasPattern).setTransform(new DOMMatrix().scale(1 / k));
  const face = (d: Path2D, over: string, hatchIt: boolean, bx: Rect) => {
    solid(f, d, kraft, { hatch: hatchIt ? bx : undefined, gap: 8 });
    tone(f, d, over);
  };
  const op = clamp(o.open ?? 0), ph = op * 120 * DEG;
  face(side, 'rgba(40,22,6,0.26)', true, [R, T + dv[1], dv[0], H - dv[1]]);
  if (op > 0.01) {
    // open: the inside of the box, its far wall lit, then the two flaps turned out on their folds
    face(top, 'rgba(30,16,4,0.45)', true, [L, T + dv[1], W + dv[0], -dv[1]]);
    const flap = (s: number) => {
      const hx = s < 0 ? L : R, w = W / 2, fx = hx - s * w * Math.cos(ph), fy = T - w * Math.sin(ph);
      return poly([[hx, T], [fx, fy], add([fx, fy]), add([hx, T])]);
    };
    face(flap(-1), 'rgba(255,240,215,0.12)', false, [0, 0, 0, 0]);
    face(flap(1), 'rgba(40,22,6,0.12)', false, [0, 0, 0, 0]);
  } else {
    face(top, 'rgba(255,240,215,0.16)', false, [0, 0, 0, 0]);
    detail(f, poly([[0, T], add([0, T])], false), 'rgba(60,36,12,0.55)', 1, 0.5);
  }
  face(front, 'rgba(0,0,0,0)', false, [0, 0, 0, 0]);
  if (op <= 0.01) {
    // packing tape along the top seam and down the front
    const tw = 48, tape = poly([[-tw / 2, T], [tw / 2, T], add([tw / 2, T]), add([-tw / 2, T])]), tapeF = rr(-tw / 2, T, tw, 62, 0);
    for (const d of [tape, tapeF]) { if (f.line) detail(f, d, '', 1, 0.5); else { c.fillStyle = 'rgba(214,180,120,0.55)'; c.fill(d); c.fillStyle = 'rgba(255,255,255,0.12)'; c.fill(d); } }
    if (!f.line) { c.strokeStyle = 'rgba(120,86,40,0.35)'; c.lineWidth = px(f, 0.8); c.stroke(tapeF); }
  }
  const lr: Rect = [R - 128, T + 70, 110, 76], lab = rr(lr[0], lr[1], lr[2], lr[3], 1.5);
  shadow(f, lab, 0.03);
  solid(f, lab, '#fbfaf5', { lw: 0.67 });
  if (o.label) contentIn(f, lab, lr, o.label, 1);
  else {
    const t = new Path2D();
    rr(lr[0] + 8, lr[1] + 8, 52, 4, 2, t); rr(lr[0] + 8, lr[1] + 17, 74, 3, 1.5, t); rr(lr[0] + 8, lr[1] + 24, 64, 3, 1.5, t);
    if (f.line) detail(f, t, '', 1, 0.35); else { c.fillStyle = 'rgba(50,50,56,0.6)'; c.fill(t); }
    const bars = new Path2D(), rnd = mulberry32(11);
    for (let bx = lr[0] + 8; bx < lr[0] + lr[2] - 10;) { const w = 0.6 + rnd() * 2; rr(bx, lr[1] + 38, w, 28, 0, bars); bx += w + 0.6 + rnd() * 1.6; }
    c.fillStyle = f.line ? f.sw.type() : '#26262b'; c.fill(bars);
  }
  if (f.line) detail(f, sil, '', 1, 1);
  else rim(f, top, L, T + dv[1], 0, T, 0.35);
  const out: ParcelAnchors = { box: box(f, [L, T + dv[1] - (op > 0 ? W / 2 * Math.sin(ph) : 0), W + dv[0], H - dv[1] + (op > 0 ? W / 2 * Math.sin(ph) : 0)]), mm: k, at: [x, y], label: box(f, lr), top: pt(f, add([0, T], 0.5)) };
  if (!f.line) (kraft as CanvasPattern).setTransform(new DOMMatrix());
  close(f);
  return out;
}

// ---- the bottle and the jar ----

export interface BottleOpts extends ObjectOpts {
  /** 'bottle' (default: a glass bottle with its cap), 'jar' (a wide jar, its ridged lid), 'pump' (a pump bottle) or 'dropper' (a serum's). */
  kind?: 'bottle' | 'jar' | 'pump' | 'dropper';
  /** 'glass' (default for a bottle and a jar: the contents show) or 'plastic' (opaque, its colour `tint`). */
  material?: 'glass' | 'plastic';
  tint?: string;
  /** What is in it (its colour) and how full, 0..1. */
  liquid?: string; fill?: number;
  /** The cap's or lid's colour. */
  cap?: string;
  /** The scene's own label (its brand), in the label's px rect; with none, a plain paper label. */
  label?: ((c: CanvasRenderingContext2D, rect: Rect) => void) | false;
}
export interface BottleAnchors extends ObjectAnchors { label: Rect | null; top: P }

// each kind's half profile, top down: [y, radius] (mm), the cap's part, and its label's band
const PROFILES: Record<string, { body: [number, number][]; cap: [number, number, number]; label: [number, number] }> = {
  bottle: { body: [[-78, 13.6], [-55, 13.6], [-30, 20], [-12, 31], [2, 33], [96, 33], [100, 31]], cap: [-100, -78, 15.4], label: [16, 76] },
  jar: { body: [[-34, 38.5], [-30, 41.5], [-24, 42], [50, 42], [55, 40]], cap: [-55, -34, 41], label: [-14, 36] },
  pump: { body: [[-46, 9.5], [-40, 12], [-36, 19], [-30, 22], [84, 22], [87.5, 20.5]], cap: [-58, -46, 12.5], label: [-12, 60] },
  dropper: { body: [[-27, 8.6], [-20, 9.4], [-14, 17], [-8, 20], [61, 20], [65, 18.5]], cap: [-46, -27, 10.6], label: [0, 46] },
};

/**
 * A product's container from the front, `size` px tall (DIMS.bottle by kind: a 66 x 200 mm bottle, an 84 x 110 mm
 * jar, a 44 x 175 mm pump, a 40 x 130 mm dropper): turned on its profile, the glass showing what is in it to its
 * level, glints down its left, the cap or lid (ridged), a pump's head or a dropper's bulb, its label (`label` draws
 * the scene's own brand there).
 */
export function bottle(c: CanvasRenderingContext2D, x: number, y: number, size: number, o: BottleOpts = {}): BottleAnchors {
  const kind = o.kind ?? 'bottle', Pf = PROFILES[kind]!, Dm = DIMS.bottle[kind], k = size / Dm.h, f = open(c, x, y, k, o);
  const glass = (o.material ?? (kind === 'pump' ? 'plastic' : 'glass')) === 'glass', tint = rgbOf(o.tint ?? (glass ? '#cfe0da' : '#ece6dc'));
  const prof = Pf.body, foot = prof[prof.length - 1]![0], bodyR = Math.max(...prof.map((p) => p[1]));
  const side = (s: number): P[] => prof.map(([yy, r]) => [s * r, yy] as P);
  const body = new Path2D();
  soft([...side(-1), ...side(1).reverse()], body);
  floor(f, 0, foot, bodyR * 1.15, bodyR * 0.16, 0.36);
  if (glass) {
    solid(f, body, lg(c, -bodyR, 0, bodyR, 0, [[0, css(dark(tint, 0.25), 0.55)], [0.25, css(light(tint, 0.4), 0.35)], [0.6, css(tint, 0.3)], [1, css(dark(tint, 0.35), 0.6)]]), { lw: 1 });
    const fl = clamp(o.fill ?? 0.75);
    if (fl > 0) {
      const inner = new Path2D(), ins = (s: number): P[] => prof.map(([yy, r]) => [s * Math.max(0, r - 2.4), yy] as P);
      soft([...ins(-1), ...ins(1).reverse()], inner);
      const top = prof[0]![0] + 4, ly = foot - 4 - (foot - 4 - top) * fl, lq = rgbOf(o.liquid ?? '#C8642A');
      c.save(); c.clip(inner);
      if (f.line) { c.fillStyle = f.sw.accent(0.18); c.fillRect(-bodyR, ly, 2 * bodyR, foot - ly); hatch(f, inner, [-bodyR, ly, 2 * bodyR, foot - ly], 6, -Math.PI / 4, 0.7); detail(f, poly([[-bodyR, ly], [bodyR, ly]], false), '', 1, 0.5); }
      else {
        c.fillStyle = lg(c, -bodyR, 0, bodyR, 0, [[0, css(dark(lq, 0.15), 0.92)], [0.3, css(light(lq, 0.15), 0.88)], [1, css(dark(lq, 0.4), 0.95)]]); c.fillRect(-bodyR, ly, 2 * bodyR, foot - ly);
        c.fillStyle = css(light(lq, 0.35), 0.9); c.fillRect(-bodyR, ly, 2 * bodyR, 0.9);
      }
      c.restore();
    }
  } else {
    solid(f, body, lg(c, -bodyR, 0, bodyR, 0, [[0, css(dark(tint, 0.22))], [0.22, css(light(tint, 0.3))], [0.45, css(tint)], [1, css(dark(tint, 0.38))]]), { hatch: [bodyR * 0.4, prof[0]![0], bodyR * 0.6, foot - prof[0]![0]], gap: 7 });
  }
  // the label: the scene's, or plain paper with two lines
  let label: Rect | null = null;
  if (o.label !== false) {
    const lr: Rect = [-bodyR + 0.4, Pf.label[0], 2 * bodyR - 0.8, Pf.label[1] - Pf.label[0]], ld = rr(lr[0], lr[1], lr[2], lr[3], 0);
    solid(f, ld, '#f7f3ea', { lw: 0.67 });
    if (o.label) contentIn(f, ld, lr, o.label, 1);
    else {
      const t = new Path2D(); rr(-bodyR * 0.55, lr[1] + lr[3] * 0.3, bodyR * 1.1, lr[3] * 0.12, 1, t); rr(-bodyR * 0.38, lr[1] + lr[3] * 0.56, bodyR * 0.76, lr[3] * 0.06, 0.8, t);
      if (f.line) detail(f, t, '', 1, 0.4); else { c.fillStyle = 'rgba(44,44,52,0.7)'; c.fill(t); }
    }
    tone(f, ld, lg(c, -bodyR, 0, bodyR, 0, [[0, 'rgba(0,0,0,0.22)'], [0.25, 'rgba(255,255,255,0.18)'], [0.45, 'rgba(255,255,255,0)'], [1, 'rgba(0,0,0,0.3)']]));
    label = lr;
  }
  // the glints down the glass's left and a rim of light down its right
  if (glass && !f.line) {
    c.save(); c.clip(body);
    c.fillStyle = lg(c, 0, prof[0]![0], 0, foot, [[0, 'rgba(255,255,255,0.55)'], [0.7, 'rgba(255,255,255,0.3)'], [1, 'rgba(255,255,255,0)']]);
    c.fillRect(-bodyR * 0.66, prof[0]![0] + 6, bodyR * 0.1, foot - prof[0]![0] - 12);
    c.fillStyle = 'rgba(255,255,255,0.22)'; c.fillRect(bodyR * 0.78, prof[0]![0] + 10, bodyR * 0.05, foot - prof[0]![0] - 20);
    c.restore();
  }
  if (glass && f.line) glare(f, body, [-bodyR, prof[0]![0], 2 * bodyR, foot - prof[0]![0]]);
  // the cap, the pump's head, the dropper's bulb
  const [c0, c1, cr] = Pf.cap, cc = rgbOf(o.cap ?? (kind === 'jar' ? '#2c2f35' : kind === 'dropper' ? '#1f2024' : '#f2efe8'));
  const capLg = lg(c, -cr, 0, cr, 0, [[0, css(dark(cc, 0.3))], [0.25, css(light(cc, 0.28))], [0.5, css(cc)], [1, css(dark(cc, 0.45))]]);
  const capD = rr(-cr, c0, 2 * cr, c1 - c0, kind === 'jar' ? 2.5 : 1.8);
  solid(f, capD, capLg, { edge: css(dark(cc, 0.5)), ew: 0.8 });
  if (kind === 'jar' || kind === 'bottle') {
    const ridges = new Path2D();
    for (let i = -cr + 2.5; i < cr - 1; i += 2.6) { ridges.moveTo(i, c0 + 1.5); ridges.lineTo(i, c1 - 1.5); }
    c.save(); c.clip(capD); detail(f, ridges, 'rgba(0,0,0,0.18)', 0.8, 0.3); c.restore();
  }
  let topY = c0;
  if (kind === 'pump') {
    solid(f, rr(-3.2, -70, 6.4, 13, 0), capLg, { lw: 0.67 });
    const head = new Path2D(); head.moveTo(9, -70); head.lineTo(9, -82); head.lineTo(-30, -82); head.quadraticCurveTo(-34, -82, -34, -78); head.lineTo(-25, -76); head.lineTo(-8, -76); head.lineTo(-8, -70); head.closePath();
    solid(f, head, capLg, { edge: css(dark(cc, 0.5)), ew: 0.8 });
    topY = -82;
  } else if (kind === 'dropper') {
    const bulb = capsule([0, -48], [0, -64], 8.4, 7.4);
    solid(f, bulb, lg(c, -8, 0, 8, 0, [[0, '#3a3c42'], [0.3, '#5d6068'], [1, '#141518']]), { lw: 0.67 });
    const ribs = new Path2D(); for (let i = 0; i < 3; i++) { ribs.moveTo(-7.6, -52 - i * 3.4); ribs.lineTo(7.6, -52 - i * 3.4); }
    detail(f, ribs, 'rgba(255,255,255,0.12)', 0.8, 0.3);
    topY = -72;
  }
  tooth(f, union([body, capD]));
  const out: BottleAnchors = { box: box(f, [-Math.max(bodyR, cr) - (kind === 'pump' ? 34 - bodyR : 0), topY, 2 * Math.max(bodyR, cr) + (kind === 'pump' ? 34 - bodyR : 0), foot - topY]), mm: k, at: [x, y], label: label ? box(f, label) : null, top: pt(f, [0, topY]) };
  close(f);
  return out;
}

// ---- motion: every state a pure function of time ----

/**
 * A tap's press, 0..1, for hand({pose: 'tap'}): down over 0.07 s so the contact lands on t0 (EASE.contact), held two
 * frames, let go over 0.2 s (EASE.enterSoft). 0 before it, and after.
 */
export function tapPress(t: number, t0: number | undefined): number {
  if (t0 === undefined || !Number.isFinite(t0)) return 0;
  const s = t - (t0 - 0.07);
  if (s < 0) return 0;
  if (s < 0.07) return EASE.contact(s / 0.07);
  if (s < 0.13) return 1;
  return 1 - EASE.enterSoft(clamp((s - 0.13) / 0.2));
}

/** A light blinking `hz` times a second, on for `duty` of each (1 or 0): for a router's lights. */
export const blink = (t: number, hz = 2, duty = 0.5) => ((((t * hz) % 1) + 1) % 1 < duty ? 1 : 0);

/** The ring a touch leaves on a screen at (x, y): from t0 it grows to r over 0.45 s and fades (in the accent). */
export function tapRing(c: CanvasRenderingContext2D, x: number, y: number, r: number, t: number, t0: number | undefined, o: { on?: Surface; colour?: string } = {}) {
  if (t0 === undefined || !(t >= t0) || t > t0 + 0.45) return;
  const u = (t - t0) / 0.45, e = EASE.enter(u), sw = swatch(o.on ?? 'bone');
  c.save();
  c.strokeStyle = o.colour ?? sw.accent(0.85 * (1 - u)); c.lineWidth = Math.max(1.5, r * 0.1 * (1 - u));
  c.beginPath(); c.arc(x, y, r * (0.3 + 0.7 * e), 0, TAU); c.stroke();
  c.fillStyle = sw.accent(0.22 * (1 - u)); c.beginPath(); c.arc(x, y, r * 0.3, 0, TAU); c.fill();
  c.restore();
}

// ---- a flat picture from parts as data (FlatScene) ----

// Flat: the subject's own picture drawn from data, in the flat-vector style of a hand-made explainer (a scene
// of lit flat shapes, one object at each scale): every part a filled shape in its own colour with its thickness
// (a side face under it), its light (a soft highlight up and to the left, a shade crescent down and to the right, a
// gradient by its finish: matte, metal, glass, glow, liquid), a texture where its material has one (stripes, dots,
// a grid, cells, bricks, waves, rings, hatching), repeated where the thing repeats (a row, a grid, round a centre),
// on a graded ground with drifting specks and soft bokeh in front; each named part can carry a label on a leader,
// and a part can move, spin or pulse on its word. Built once from a FlatPicture; drawn at any t as a pure function of
// it. A sparse drawing is fitted up to fill the 9:16 frame (a part spanning the whole frame is its backdrop and is
// never fitted). Used by example-handoff's pictures.
//
//   const pic = new FlatScene({ ground: ['#2B1E5C', '#6B3FA0'], parts: [{ name: 'towel', rect: [180, 1000, 720, 220], fill: '#F2EEE4', label: true }] }, { said, start, end });
//   pic.draw(c, tf);                         // the picture (screen px, or through the caller's transform)
//   pic.labels(c, tf, t0, 1);                // its named parts on leaders, landing from t0
//   pic.anchor('towel');                     // { at, r, box } of a part on screen: a ring, a lens, a dive's spot
type Box = [number, number, number, number];

export type FlatFinish = 'matte' | 'flat' | 'metal' | 'glass' | 'glow' | 'liquid';
export type FlatPattern = 'stripes' | 'dots' | 'grid' | 'cells' | 'bricks' | 'waves' | 'rings' | 'hatch';

/** One part of a flat picture: one shape (in frame px, 1080 x 1920, y down), its look, its copies and its life. */
export interface FlatPart {
  /** Its name: what a label, a ring, a lens or a move names it by. */
  name?: string;
  /** A label on a leader: true names it by `name`, a string is its own text (1-3 words). */
  label?: boolean | string;
  /** One shape: */
  rect?: [number, number, number, number];
  /** A rect's corner radius, px. */
  round?: number;
  circle?: [number, number, number];
  ellipse?: [number, number, number, number];
  /** A ring: centre, outer radius, band width. */
  ring?: [number, number, number, number];
  /** A closed polygon. */
  poly?: P[];
  /** SVG path data (a coast, a gear's teeth, an organ, a vehicle's side). */
  path?: string;
  /** An open stroke through these points (a wire, a road, a track, a pipe), `width` px wide. */
  line?: P[];
  /** A stroke through these points with an arrowhead at the end (a flow, a force). */
  arrow?: P[];
  /**
   * A true isometric box (a building, a crate, a block, a city tower; stack two for a setback): its footprint's centre
   * on the ground [cx, cy], its width along the right-going 30 degree axis, its depth along the left-going one, its
   * height up, px. Drawn as three faces: the top lit, the left in its colour, the right in shade.
   */
  box?: [number, number, number, number, number];
  /** An isometric cylinder (a tank, a can, a silo, a stack of coins): its base's centre [cx, cy], radius, height, px. */
  cylinder?: [number, number, number, number];
  /** Type drawn as part of the picture (the digits on a barcode, a sign, a reading), centred on `at`, `size` px. */
  text?: string;
  at?: P;
  size?: number;
  /** The type's face (default 'sans'). */
  face?: 'sans' | 'mono' | 'serif';
  /** Its colour ('#RRGGBB' or a film palette role; default a colour of the picture's swatch). 'none' draws no face. */
  fill?: string;
  /** An outline ('#RRGGBB' or a role) and its width (default none; lines and arrows use it as their colour). */
  stroke?: string;
  width?: number;
  /** How its surface takes the light (default 'matte'). */
  finish?: FlatFinish;
  /** Its thickness, px: a side face under it in its own colour, darker (a counter's front, a coin's edge, a board's edge). */
  thick?: number;
  /** A texture over its face, in its own colour (lighter on a dark part, darker on a light one). */
  pattern?: FlatPattern;
  /** The texture's step, px (default by pattern). */
  step?: number;
  /** Copies of the shape: a row (`n` along `step`), a grid (`cols` x `rows`, `step` [dx, dy]), or `n` round `around`. */
  repeat?: { n?: number; cols?: number; rows?: number; step?: P; around?: P };
  /** Turned about its own centre, degrees. */
  rotate?: number;
  /** Drawn soft, out of focus (px: a near thing in front of the plane of focus). */
  blur?: number;
  opacity?: number;
  /** Travels by this offset, px, over `moveFor` s (default 1.6) from its word (`moveWord`) or from the picture's start: a train along its track, a valve opening. */
  move?: P;
  moveWord?: string;
  moveFor?: number;
  /** Turns, degrees a second (a fan, a gear, a turbine). */
  spin?: number;
  /** Glows on and off once a second (a light, a signal, the live part). */
  pulse?: boolean;
  /** Arrives on its word (pops up from its foot), else drawn from the start. */
  word?: string;
}

/** A flat picture: its ground, its parts in drawing order (back to front), its air. */
export interface FlatPicture {
  /** The ground: one colour, or colours top to bottom (a graded wall, a sky, the deep sea). Default a deep violet. */
  ground?: string | string[];
  parts?: FlatPart[];
  /** Specks drifting in the air (dust, cells, plankton, the microscopic): a count, or with their colour and size. */
  specks?: number | { n?: number; color?: string; size?: number };
  /** Soft out-of-focus discs in front (a flat scene's bokeh, depth in front of the subject); a colour, or true for the ground's light. */
  bokeh?: boolean | string;
  /** The picture's accent (a ring, the hero's label; default a warm yellow). */
  accent?: string;
}

/** A part's place on screen. */
export interface FlatAnchor { at: P; r: number; box: Box }

/** A label as laid out: its anchor on the part, its tag's box, its side. */
interface Tag { text: string; at: P; box: Box; side: -1 | 1; hero: boolean; k: number; part: number }

const SWATCH = ['#F2B33D', '#E8618C', '#56C1B8', '#7B6CF0', '#F4EBDD', '#3E7CC9', '#F08A4B', '#9AD06B'];
const DEFAULT_GROUND = ['#22184A', '#4A2F86'];
const ACCENT = '#FFD93B';
/** Where words are read (the caption band and the app's buttons cover the rest). */
const READ = { left: 90, right: 930, top: 260, bottom: 1150 };

// ---- colour ----

/** '#RRGGBB' from a '#RRGGBB' / '#RGB' or a film palette role; null for anything else. @internal */
export function flatHex(v: unknown): string | null {
  const s = String(v ?? '').trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s;
  if (/^#[0-9a-f]{3}$/i.test(s)) return '#' + [...s.slice(1)].map((c) => c + c).join('');
  const h = (HEX as Record<string, string>)[s];
  return h ?? null;
}
const cssA = (hex: string, a: number) => { const [r, g, b] = rgbOf(hex); return `rgba(${r},${g},${b},${clamp(a)})`; };
/** Perceived lightness 0..1. */
const lightOf = (hex: string) => { const [r, g, b] = rgbOf(hex); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };

// ---- shapes ----

const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const nums = (a: unknown, k: number) => Array.isArray(a) && a.length >= k && a.slice(0, k).every(num);
const pts = (a: unknown): P[] | null => (Array.isArray(a) && a.length >= 2 && a.every((q) => nums(q, 2)) ? (a as P[]).map((q) => [q[0], q[1]] as P) : null);

/** A text part's centre x, moved in so the whole line sits 48 px inside the frame's sides (any params' label stays whole). */
const textX = (x: number, wv: number) => clamp(x, Math.min(W / 2, 48 + wv / 2), Math.max(W / 2, W - 48 - wv / 2));

/** A part's shape as built once: its path (local px), its bbox, whether it is stroked, its centre. */
interface Built {
  part: FlatPart;
  path: Path2D | null;
  kind: 'fill' | 'stroke' | 'text';
  box: Box;
  /** The shape's own box and centre (not its copies'). */
  own: Box;
  centre: P;
  fill: string;
  copies: { dx: number; dy: number; rot: number; about: P }[];
  backdrop: boolean;
  t0: number;
  move?: { t0: number; dur: number; by: P };
  /** A word moved off its place (liftWords): set on a dark plate, as the tags are, since what is behind it there was not chosen for it. */
  plate?: boolean;
}

function shapeOf(p: FlatPart): { path: Path2D | null; kind: Built['kind']; box: Box } | null {
  const path = new Path2D();
  if (nums(p.rect, 4) && p.rect![2] > 0 && p.rect![3] > 0) {
    const [x, y, w, h] = p.rect!, r = clamp(num(p.round) ? p.round! : 0, 0, Math.min(w, h) / 2);
    if (r > 0) path.roundRect(x, y, w, h, r); else path.rect(x, y, w, h);
    return { path, kind: 'fill', box: [x, y, x + w, y + h] };
  }
  if (nums(p.circle, 3) && p.circle![2] > 0) {
    const [x, y, r] = p.circle!;
    path.arc(x, y, r, 0, Math.PI * 2);
    return { path, kind: 'fill', box: [x - r, y - r, x + r, y + r] };
  }
  if (nums(p.ellipse, 4) && p.ellipse![2] > 0 && p.ellipse![3] > 0) {
    const [x, y, rx, ry] = p.ellipse!;
    path.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    return { path, kind: 'fill', box: [x - rx, y - ry, x + rx, y + ry] };
  }
  if (nums(p.ring, 4) && p.ring![2] > 0) {
    const [x, y, r, w] = p.ring!, ri = Math.max(0, r - Math.max(1, w));
    path.arc(x, y, r, 0, Math.PI * 2);
    path.moveTo(x + ri, y);
    path.arc(x, y, ri, 0, Math.PI * 2, true);
    return { path, kind: 'fill', box: [x - r, y - r, x + r, y + r] };
  }
  const poly = pts(p.poly);
  if (poly && poly.length >= 3) {
    poly.forEach((q, i) => (i ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1])));
    path.closePath();
    return { path, kind: 'fill', box: boxOf(poly) };
  }
  if (typeof p.path === 'string' && p.path.trim()) {
    let sp: Path2D;
    try { sp = new Path2D(p.path); } catch { return null; }
    const box = pathBox(sp);
    return box ? { path: sp, kind: 'fill', box } : null;
  }
  const line = pts(p.line) ?? pts(p.arrow);
  if (line) {
    line.forEach((q, i) => (i ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1])));
    if (p.arrow) {
      // the head: two barbs back from the last point, along the last segment
      const a = line[line.length - 2]!, b = line[line.length - 1]!, ang = Math.atan2(b[1] - a[1], b[0] - a[0]), L = Math.max(18, (p.width ?? 10) * 3.2);
      path.moveTo(b[0] - Math.cos(ang - 0.5) * L, b[1] - Math.sin(ang - 0.5) * L);
      path.lineTo(b[0], b[1]);
      path.lineTo(b[0] - Math.cos(ang + 0.5) * L, b[1] - Math.sin(ang + 0.5) * L);
    }
    const w = (p.width ?? 10) / 2, bx = boxOf(line);
    return { path, kind: 'stroke', box: [bx[0] - w, bx[1] - w, bx[2] + w, bx[3] + w] };
  }
  if (typeof p.text === 'string' && p.text && nums(p.at, 2)) {
    const size = clamp(num(p.size) ? p.size! : 60, 10, 400), wv = layout(p.text, faceOf(p), size).width, x = textX(p.at![0], wv);
    return { path: null, kind: 'text', box: [x - wv / 2, p.at![1] - size * 0.7, x + wv / 2, p.at![1] + size * 0.3] };
  }
  return null;
}

let probe: CanvasRenderingContext2D | null = null;
/** An SVG path's box (frame px), found by filling it on a small canvas at a fifth of its size (-500..2500 x -500..4500): null when it fills nothing there. */
function pathBox(path: Path2D): Box | null {
  const cw = 600, ch = 1000, k = 0.2, o = 100;
  if (!probe) { const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; probe = cv.getContext('2d', { willReadFrequently: true })!; }
  const c = probe;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cw, ch);
  c.setTransform(k, 0, 0, k, o, o); c.fillStyle = '#000'; c.fill(path, 'evenodd');
  const d = c.getImageData(0, 0, cw, ch).data;
  let x0 = cw, y0 = ch, x1 = -1, y1 = -1;
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if (d[(y * cw + x) * 4 + 3]! > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  return [(x0 - o) / k, (y0 - o) / k, (x1 + 1 - o) / k, (y1 + 1 - o) / k];
}

const faceOf = (p: FlatPart) => (p.face === 'mono' ? F.mono(600) : p.face === 'serif' ? F.serif(600) : F.grotesk(100, 800));
const boxOf = (q: P[]): Box => [Math.min(...q.map((z) => z[0])), Math.min(...q.map((z) => z[1])), Math.max(...q.map((z) => z[0])), Math.max(...q.map((z) => z[1]))];
const boxUnion = (a: Box, b: Box): Box => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];

/** A part's copies: one, a row, a grid or a ring of them (at most 400). */
function copiesOf(p: FlatPart, centre: P): Built['copies'] {
  const r = p.repeat, one = [{ dx: 0, dy: 0, rot: 0, about: centre }];
  if (!r || typeof r !== 'object') return one;
  const out: Built['copies'] = [];
  if (nums(r.around, 2) && num(r.n) && r.n! >= 2) {
    const n = Math.min(120, Math.round(r.n!));
    for (let k = 0; k < n; k++) out.push({ dx: 0, dy: 0, rot: (k / n) * Math.PI * 2, about: [r.around![0], r.around![1]] });
    return out;
  }
  const step: P = nums(r.step, 2) ? [r.step![0], r.step![1]] : [0, 0];
  if (num(r.cols) || num(r.rows)) {
    const cols = clamp(Math.round(r.cols ?? 1), 1, 60), rows = clamp(Math.round(r.rows ?? 1), 1, 60);
    for (let j = 0; j < rows && out.length < 400; j++) for (let i = 0; i < cols && out.length < 400; i++) out.push({ dx: i * step[0], dy: j * step[1], rot: 0, about: centre });
    return out;
  }
  if (num(r.n) && r.n! >= 1) {
    const n = clamp(Math.round(r.n!), 1, 400);
    for (let k = 0; k < n; k++) out.push({ dx: k * step[0], dy: k * step[1], rot: 0, about: centre });
    return out;
  }
  return one;
}

/** A copy's box (its turn about a far centre moves it: the box of its turned corners). */
function copyBox(b: Box, cp: Built['copies'][number]): Box {
  if (!cp.rot) return [b[0] + cp.dx, b[1] + cp.dy, b[2] + cp.dx, b[3] + cp.dy];
  const [ax, ay] = cp.about, c = Math.cos(cp.rot), s = Math.sin(cp.rot);
  const q = ([[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]] as P[]).map(([x, y]): P => [ax + (x - ax) * c - (y - ay) * s + cp.dx, ay + (x - ax) * s + (y - ay) * c + cp.dy]);
  return boxOf(q);
}

/**
 * A part written as a box ({ shape, x, y, w, h, color }: a common way to write one) read as the shape it names
 * inside that box; a part with its own shape key is kept as it is.
 */
function boxForm(p: FlatPart): FlatPart {
  const q = p as FlatPart & { shape?: unknown; x?: unknown; y?: unknown; w?: unknown; h?: unknown; color?: unknown };
  const out: FlatPart = q.fill === undefined && typeof q.color === 'string' ? { ...p, fill: q.color } : p;
  if (['rect', 'circle', 'ellipse', 'ring', 'poly', 'path', 'line', 'arrow', 'text', 'box', 'cylinder'].some((k) => (p as Record<string, unknown>)[k] !== undefined)) return out;
  if (![q.x, q.y, q.w, q.h].every(num) || (q.w as number) <= 0 || (q.h as number) <= 0) return out;
  const [x, y, w, h] = [q.x, q.y, q.w, q.h] as number[], kind = String(q.shape ?? 'rect').toLowerCase();
  if (/circle|disc|dot|ball/.test(kind)) return { ...out, circle: [x + w / 2, y + h / 2, Math.min(w, h) / 2] };
  if (/ellipse|oval/.test(kind)) return { ...out, ellipse: [x + w / 2, y + h / 2, w / 2, h / 2] };
  if (/ring/.test(kind)) return { ...out, ring: [x + w / 2, y + h / 2, Math.min(w, h) / 2, Math.min(w, h) * 0.12] };
  return { ...out, rect: [x, y, w, h], round: out.round ?? (/round|pill|capsule/.test(kind) ? Math.min(w, h) / 2 : undefined) };
}

/**
 * A solid part (`box` or `cylinder`) as the flat faces that draw it, each copy of a repeat its own faces, back copies
 * first, so a row of towers overlaps as solids do; the name, label and pattern go on the face a viewer reads it by
 * (a box's top, a cylinder's body); any other part is itself.
 */
function solidOf(p: FlatPart): FlatPart[] {
  const bx = nums(p.box, 5) && p.box![2] > 0 && p.box![3] > 0 && p.box![4] > 0 ? p.box! : null;
  const cy = !bx && nums(p.cylinder, 4) && p.cylinder![2] > 0 && p.cylinder![3] > 0 ? p.cylinder! : null;
  if (!bx && !cy) return [p];
  const { box: _b, cylinder: _c, repeat: _r, rotate: _ro, spin: _s, thick: _t, name, label, pattern, ...rest } = p;
  const col = flatHex(p.fill) ?? SWATCH[2]!, at: P = bx ? [bx[0], bx[1]] : [cy![0], cy![1]];
  const copies = copiesOf(p, at).filter((q) => !q.rot).sort((a, b) => a.dy - b.dy || a.dx - b.dx);
  return copies.flatMap(({ dx, dy }, k) => {
    const id = k ? {} : { ...(name !== undefined ? { name } : {}), ...(label !== undefined ? { label } : {}) };
    const tex = pattern !== undefined ? { pattern } : {};
    if (bx) {
      const [x, y, w, d, h] = bx, c: P = [x + dx, y + dy], r: P = [0.866 * w / 2, 0.25 * w], l: P = [-0.866 * d / 2, 0.25 * d];
      const pt = (a: number, b: number, up = 0): P => [c[0] + a * r[0] + b * l[0], c[1] + a * r[1] + b * l[1] - up];
      const front = pt(1, 1), right = pt(1, -1), back = pt(-1, -1), left = pt(-1, 1);
      return [
        { ...rest, ...tex, poly: [front, right, pt(1, -1, h), pt(1, 1, h)], fill: dark(col, 0.3), finish: 'flat' },
        { ...rest, ...tex, poly: [left, front, pt(1, 1, h), pt(-1, 1, h)], fill: col, finish: 'flat' },
        { ...rest, ...id, poly: [pt(-1, 1, h), pt(1, 1, h), pt(1, -1, h), [back[0], back[1] - h]], fill: light(col, 0.22), finish: 'flat' },
      ] as FlatPart[];
    }
    const [x, y, rr, h] = cy!, ox = x + dx, oy = y + dy, ry = rr * 0.5;
    return [
      { ...rest, ...id, ...tex, path: `M ${ox - rr} ${oy - h} L ${ox - rr} ${oy} A ${rr} ${ry} 0 0 0 ${ox + rr} ${oy} L ${ox + rr} ${oy - h} Z`, fill: col },
      { ...rest, ellipse: [ox, oy - h, rr, ry], fill: light(col, 0.22), finish: 'flat' },
    ] as FlatPart[];
  });
}

// ---- the picture ----

export interface FlatSceneOpts {
  /** When a word is said (film s), or undefined. */
  said?: (w?: string) => number | undefined;
  /** The picture's span (film s): moves without a word run from its start. */
  start?: number;
  end?: number;
  /** The frame the picture fills (screen px; default the whole 1080 x 1920). */
  frame?: Box;
  /** Scale sparse artwork until its subject spans the portrait frame, allowing parent structure to crop at the edges. */
  fit?: 'contain' | 'cover';
  seed?: number;
}

/**
 * A flat picture built once (see the header): `draw` paints it at t, `labels` its named parts on leaders, `anchor`
 * a part's place on screen. Warns once in the BROWSER LOG for a part it cannot draw.
 */
export class FlatScene {
  readonly accent: string;
  private parts: Built[] = [];
  private ground: string[];
  private specks: { n: number; color: string; size: number };
  private bokeh: string | null;
  /** The fit: sheet px to screen px (scale k about the origin, then offset). */
  private k = 1;
  private off: P = [0, 0];
  private tags: Tag[] = [];
  private seed: number;
  private frame: Box;
  private fitMode: 'contain' | 'cover';

  constructor(pic: FlatPicture | undefined, o: FlatSceneOpts = {}) {
    const said = o.said ?? (() => undefined), start = o.start ?? 0;
    this.seed = o.seed ?? 7;
    this.frame = o.frame ?? [0, 0, W, H];
    this.fitMode = o.fit ?? 'contain';
    const g = Array.isArray(pic?.ground) ? pic!.ground.map(flatHex).filter((x): x is string => !!x) : [flatHex(pic?.ground)].filter((x): x is string => !!x);
    this.ground = g.length ? g : DEFAULT_GROUND;
    this.accent = flatHex(pic?.accent) ?? ACCENT;
    const sp = pic?.specks;
    this.specks = typeof sp === 'number' ? { n: clamp(Math.round(sp), 0, 160), color: '#FFFFFF', size: 7 } : sp && typeof sp === 'object' ? { n: clamp(Math.round(sp.n ?? 40), 0, 160), color: flatHex(sp.color) ?? '#FFFFFF', size: clamp(sp.size ?? 7, 2, 40) } : { n: 0, color: '#FFFFFF', size: 7 };
    this.bokeh = pic?.bokeh === true ? light(this.ground[this.ground.length - 1]!, 0.35) : flatHex(pic?.bokeh) ?? null;
    const rawParts = Array.isArray(pic?.parts) ? pic!.parts.filter((p) => p && typeof p === 'object') : [];
    // (a dense diagram past the 80-part / 240-shape budget loses its tail: said out loud, never silently)
    if (rawParts.length > 80) console.warn(`flat: ${rawParts.length - 80} part(s) past the 80-part budget are left out`);
    const list = rawParts.slice(0, 80).map(boxForm).flatMap(solidOf);
    if (list.length > 240) console.warn(`flat: ${list.length - 240} shape(s) past the 240-shape budget are left out`);
    list.slice(0, 240).forEach((p0, i) => {
      const p = this.onFace(p0), s = shapeOf(p);
      if (!s) { console.warn(`flat: part ${p.name ?? i} has no shape it can draw (rect, circle, ellipse, ring, poly, path, line, arrow, box, cylinder, or text with at)`); return; }
      const centre: P = [(s.box[0] + s.box[2]) / 2, (s.box[1] + s.box[3]) / 2];
      const copies = copiesOf(p, centre);
      let box = s.box;
      for (const cp of copies) box = boxUnion(box, copyBox(s.box, cp));
      const fill = p.fill === 'none' ? 'none' : flatHex(p.fill) ?? SWATCH[i % SWATCH.length]!;
      const fw = this.frame[2] - this.frame[0], fh = this.frame[3] - this.frame[1];
      const backdrop = s.kind === 'fill' && (s.box[2] - s.box[0]) >= fw * 0.9 && (s.box[3] - s.box[1]) >= fh * 0.6;
      const mw = said(p.moveWord), move = nums(p.move, 2) ? { t0: mw ?? start, dur: clamp(num(p.moveFor) ? p.moveFor! : 1.6, 0.2, 30), by: [p.move![0], p.move![1]] as P } : undefined;
      this.parts.push({ part: p, path: s.path, kind: s.kind, box, own: s.box, centre, fill, copies, backdrop, t0: said(p.word) ?? -Infinity, move });
    });
    this.fit();
    this.layoutTags();
  }

  /** A text part whose `at` lies on a face drawn before it (a sign, a pill, a screen) fits it: sized down to its width, kept inside it. */
  private onFace(p: FlatPart): FlatPart {
    if (typeof p.text !== 'string' || !p.text || !nums(p.at, 2)) return p;
    const [x, y] = p.at!, face = [...this.parts].reverse().find((b) => b.kind === 'fill' && !b.backdrop && x >= b.own[0] && x <= b.own[2] && y >= b.own[1] && y <= b.own[3]);
    if (!face) return p;
    const [x0, , x1] = face.own, pad = Math.min(24, (x1 - x0) * 0.06), size0 = clamp(num(p.size) ? p.size! : 60, 10, 400);
    const size = Math.max(10, Math.min(size0, size0 * (x1 - x0 - 2 * pad) / layout(p.text, faceOf(p), size0).width)), wv = layout(p.text, faceOf(p), size).width;
    return { ...p, size, at: [clamp(x, x0 + pad + wv / 2, Math.max(x0 + pad + wv / 2, x1 - pad - wv / 2)), y] };
  }

  /** A sparse drawing fitted to its frame; nested subjects can cover it so their structure reaches the edges. */
  private fit() {
    const own = this.parts.filter((b) => !b.backdrop);
    if (!own.length) return;
    let b = own[0]!.box;
    for (const x of own) b = boxUnion(b, x.box);
    const [fx0, fy0, fx1, fy1] = this.frame, fw = fx1 - fx0, fh = fy1 - fy0;
    const bw = Math.max(1, b[2] - b[0]), bh = Math.max(1, b[3] - b[1]);
    const sx = (fw * 0.9) / bw, sy = (fh * 0.9) / bh;
    const k = this.fitMode === 'cover' ? Math.max(sx, sy) : clamp(Math.min((fw * 0.92) / bw, (fh * 0.8) / bh), 1, 1.7);
    if (k <= 1.04) return;
    this.k = k;
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    this.off = [fx0 + fw / 2 - cx * k, fy0 + fh * 0.52 - cy * k];
  }

  /** A sheet point on screen (the fit applied). */
  toScreen(p: P): P { return [p[0] * this.k + this.off[0], p[1] * this.k + this.off[1]]; }

  /** The named part's place on screen (its copies' box, its centre and the radius of a ring round it), or null. */
  anchor(name: string | undefined): FlatAnchor | null {
    const b = this.find(name);
    if (!b) return null;
    // (a backdrop is drawn as it is, not through the fit)
    if (b.backdrop) return { at: [(b.box[0] + b.box[2]) / 2, (b.box[1] + b.box[3]) / 2], r: Math.max(24, Math.hypot(b.box[2] - b.box[0], b.box[3] - b.box[1]) / 2), box: [...b.box] as Box };
    const [x0, y0] = this.toScreen([b.box[0], b.box[1]]), [x1, y1] = this.toScreen([b.box[2], b.box[3]]);
    if (b.copies.length > 1) {
      // (a row or a grid is pointed at by one of its things: the copy nearest the group's middle)
      const mid: P = [(b.box[0] + b.box[2]) / 2, (b.box[1] + b.box[3]) / 2];
      const one = b.copies.map((cp) => copyBox(b.own, cp)).reduce((best, q) => (Math.hypot((q[0] + q[2]) / 2 - mid[0], (q[1] + q[3]) / 2 - mid[1]) < Math.hypot((best[0] + best[2]) / 2 - mid[0], (best[1] + best[3]) / 2 - mid[1]) ? q : best));
      const [a0, b0] = this.toScreen([one[0], one[1]]), [a1, b1] = this.toScreen([one[2], one[3]]);
      return { at: [(a0 + a1) / 2, (b0 + b1) / 2], r: Math.max(24, Math.hypot(a1 - a0, b1 - b0) / 2), box: [x0, y0, x1, y1] };
    }
    return { at: [(x0 + x1) / 2, (y0 + y1) / 2], r: Math.max(24, Math.hypot(x1 - x0, y1 - y0) / 2), box: [x0, y0, x1, y1] };
  }

  /**
   * How far (screen px) from the named part's anchor along `dir` (a unit vector) its own outline reaches, any of its
   * copies counted: where a pointer coming in along that line meets the part. null for a backdrop or no such part.
   */
  reach(name: string | undefined, dir: P, from?: P): number | null {
    const b = this.find(name), a = this.anchor(name), o = from ?? a?.at;
    if (!b || !a || b.backdrop || !b.path) return null;
    let far = -1;
    for (let d = 0, end = Math.hypot(a.box[2] - a.box[0], a.box[3] - a.box[1]); d <= end; d += 4) if (this.hit(b, [o![0] + dir[0] * d, o![1] + dir[1] * d])) far = d;
    return far < 0 ? null : far;
  }

  /**
   * The point of the named part a pointer aims at: the middle of the top third of what of it shows (the parts drawn
   * in front of it taken away; a row's middle copy), screen px; null when none of it shows.
   */
  seen(name: string | undefined): P | null {
    const b = this.find(name), a = this.anchor(name);
    if (!b || !a || b.backdrop || !b.path) return null;
    const front = this.parts.slice(this.parts.indexOf(b) + 1).filter((f) => f.path && f.kind === 'fill' && !f.backdrop && f.part.fill !== 'none' && f.part.finish !== 'glass');
    const h = b.copies.length > 1 ? a.r * 0.71 : 0, box: Box = b.copies.length > 1 ? [a.at[0] - h, a.at[1] - h, a.at[0] + h, a.at[1] + h] : a.box;
    const shown: P[] = [];
    for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) {
      const q: P = [box[0] + ((i + 0.5) / 16) * (box[2] - box[0]), box[1] + ((j + 0.5) / 16) * (box[3] - box[1])];
      if (this.hit(b, q) && !front.some((f) => this.hit(f, q))) shown.push(q);
    }
    if (!shown.length) return null;
    const top = Math.min(...shown.map((q) => q[1])), bot = Math.max(...shown.map((q) => q[1])), band = shown.filter((q) => q[1] <= top + (bot - top) * 0.34);
    return [band.reduce((n, q) => n + q[0], 0) / band.length, band.reduce((n, q) => n + q[1], 0) / band.length];
  }

  /** Whether screen point q is on part b as drawn at rest (any copy). */
  private hit(b: Built, q: P): boolean {
    if (!b.path) return false;
    if (!probe) { const cv = document.createElement('canvas'); cv.width = 600; cv.height = 1000; probe = cv.getContext('2d', { willReadFrequently: true })!; }
    const c = probe;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.lineWidth = b.kind === 'stroke' ? (b.part.width ?? 10) : 1;
    return b.copies.some((cp) => {
      // (the point back in the shape's own frame: off the fit, then out of the copy's offset and turn)
      let x = (q[0] - this.off[0]) / this.k - cp.dx, y = (q[1] - this.off[1]) / this.k - cp.dy;
      if (cp.rot) { const [ax, ay] = cp.about, cs = Math.cos(-cp.rot), sn = Math.sin(-cp.rot); [x, y] = [ax + (x - ax) * cs - (y - ay) * sn, ay + (x - ax) * sn + (y - ay) * cs]; }
      return b.kind === 'stroke' ? c.isPointInStroke(b.path!, x, y) : c.isPointInPath(b.path!, x, y, 'evenodd');
    });
  }

  /** Resolve a named parent part, or deterministically choose the largest named drawn part for malformed input. */
  anchorOrLargest(name: string | undefined): { name: string; anchor: FlatAnchor } | null {
    const exact = this.find(name);
    if (exact?.part.name) {
      const anchor = this.anchor(exact.part.name);
      if (anchor) return { name: exact.part.name, anchor };
    }
    const candidates = this.parts.filter((b) => b.part.name && !b.backdrop).sort((a, b) => (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]) - (a.box[2] - a.box[0]) * (a.box[3] - a.box[1]));
    for (const b of candidates) {
      const anchor = this.anchor(b.part.name);
      if (anchor) return { name: b.part.name!, anchor };
    }
    return null;
  }

  /** The part named `name` (the first with it), or null. */
  private find(name: string | undefined) {
    if (!name) return null;
    const n = String(name).toLowerCase();
    return this.parts.find((b) => String(b.part.name ?? '').toLowerCase() === n) ?? null;
  }

  /** The names of the parts that carry a label, in order. */
  names(): string[] { return this.tags.map((t) => t.text); }

  /** Strokes the named part's outline (every copy) in the context's current style, through the fit: a dashed ring round the part. */
  trace(c: CanvasRenderingContext2D, name: string, t: number) {
    const b = this.find(name);
    if (!b || !b.path) return false;
    c.save();
    c.transform(this.k, 0, 0, this.k, this.off[0], this.off[1]);
    const lw = c.lineWidth;
    c.lineWidth = lw / this.k;
    c.setLineDash(c.getLineDash().map((d) => d / this.k));
    for (const cp of b.copies) { c.save(); this.place(c, b, cp, t); c.stroke(b.path); c.restore(); }
    c.restore();
    return true;
  }

  /** How far a part has travelled on its move at t (sheet px). */
  /** Where the named part has travelled to at t by its `move` (screen px; [0, 0] for one that stays). */
  shift(name: string | undefined, t: number): P { const m = this.moveAt(this.find(name) ?? undefined, t); return [m[0] * this.k, m[1] * this.k]; }

  private moveAt(b: Built | undefined, t: number): P {
    if (!b?.move) return [0, 0];
    const u = EASE.move(clamp((t - b.move.t0) / b.move.dur));
    return [b.move.by[0] * u, b.move.by[1] * u];
  }

  /** Into a copy's place at t: its repeat offset, its turn, its move and spin. */
  private place(c: CanvasRenderingContext2D, b: Built, cp: Built['copies'][number], t: number) {
    const p = b.part;
    const [mx, my] = this.moveAt(b, t);
    if (mx || my) c.translate(mx, my);
    c.translate(cp.dx, cp.dy);
    if (cp.rot) { c.translate(cp.about[0], cp.about[1]); c.rotate(cp.rot); c.translate(-cp.about[0], -cp.about[1]); }
    const base: P = [(b.own[0] + b.own[2]) / 2, (b.own[1] + b.own[3]) / 2];
    const turn = (num(p.rotate) ? (p.rotate! * Math.PI) / 180 : 0) + (num(p.spin) ? (p.spin! * Math.PI / 180) * (t - (Number.isFinite(b.t0) ? b.t0 : 0)) : 0);
    if (turn) { c.translate(base[0], base[1]); c.rotate(turn); c.translate(-base[0], -base[1]); }
  }

  /** Draws the picture at t into `c` (screen px through the caller's transform): ground, parts, specks, bokeh; `view` the box (its px) the ground must cover when it shows past the frame (a Nest's view). */
  draw(c: CanvasRenderingContext2D, t: number, view?: Box) {
    const [fx0, fy0, fx1, fy1] = this.frame;
    c.save();
    // the ground, graded top to bottom (its end colours run on past the frame, over all of `view`), and the room's
    // light: brighter up and to the left
    const g = c.createLinearGradient(0, fy0, 0, fy1);
    this.ground.forEach((col, i) => g.addColorStop(this.ground.length === 1 ? 0 : i / (this.ground.length - 1), col));
    if (this.ground.length === 1) g.addColorStop(1, dark(this.ground[0]!, 0.18));
    c.fillStyle = g;
    if (view) c.fillRect(view[0] - 2, view[1] - 2, view[2] - view[0] + 4, view[3] - view[1] + 4);
    else c.fillRect(fx0, fy0, fx1 - fx0, fy1 - fy0);
    const lg = c.createRadialGradient(fx0 + (fx1 - fx0) * 0.3, fy0 + (fy1 - fy0) * 0.25, 0, fx0 + (fx1 - fx0) * 0.3, fy0 + (fy1 - fy0) * 0.25, (fy1 - fy0) * 0.8);
    lg.addColorStop(0, 'rgba(255,255,255,0.10)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = lg;
    if (view) c.fillRect(view[0] - 2, view[1] - 2, view[2] - view[0] + 4, view[3] - view[1] + 4);
    else c.fillRect(fx0, fy0, fx1 - fx0, fy1 - fy0);
    // the backdrop parts as drawn, the rest through the fit
    for (const b of this.parts) if (b.backdrop) this.drawPart(c, b, t);
    this.drawSpecks(c, t, 0);
    c.save();
    c.transform(this.k, 0, 0, this.k, this.off[0], this.off[1]);
    for (const b of this.parts) if (!b.backdrop) this.drawPart(c, b, t);
    c.restore();
    this.drawSpecks(c, t, 1);
    if (this.bokeh) this.drawBokeh(c, t);
    c.restore();
  }

  private drawPart(c: CanvasRenderingContext2D, b: Built, t: number) {
    const p = b.part;
    // arriving on its word: it pops up out of its foot over 0.45 s
    let pop = 1;
    if (Number.isFinite(b.t0)) {
      if (t < b.t0) return;
      pop = EASE.pop(clamp((t - b.t0) / 0.45));
      if (b.t0 > -Infinity) logEnter(p.name ?? 'part', 'pop', b.t0, b.t0 + 0.45);
    }
    c.save();
    c.globalAlpha *= clamp(num(p.opacity) ? p.opacity! : 1) * clamp((Number.isFinite(b.t0) ? (t - b.t0) / 0.1 : 1));
    if (pop !== 1) { c.translate(b.centre[0], b.box[3]); c.scale(pop, pop); c.translate(-b.centre[0], -b.box[3]); }
    if (num(p.blur) && p.blur! > 0) c.filter = `blur(${Math.min(40, p.blur!)}px)`;
    const glowK = p.pulse ? 0.5 + 0.5 * Math.sin(t * Math.PI * 2) : 1;
    for (const cp of b.copies) {
      c.save();
      this.place(c, b, cp, t);
      if (b.kind === 'text') this.drawText(c, p, b.fill, b.plate);
      else if (b.kind === 'stroke') this.drawStroke(c, b);
      else this.drawFace(c, b, glowK);
      c.restore();
    }
    c.restore();
  }

  private drawText(c: CanvasRenderingContext2D, p: FlatPart, fill: string, plate = false) {
    const size = clamp(num(p.size) ? p.size! : 60, 10, 400), col = fill === 'none' ? '#FFFFFF' : fill;
    const wv = layout(p.text!, faceOf(p), size).width, x = textX(p.at![0], wv);
    if (plate) { c.fillStyle = 'rgba(16,14,30,0.9)'; c.beginPath(); c.roundRect(x - wv / 2 - 18, p.at![1] - size * 0.7, wv + 36, size * 1.12, 10); c.fill(); }
    c.font = font(faceOf(p), size);
    c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    c.fillStyle = col;
    c.fillText(p.text!, x, p.at![1] + size * 0.3);
    markCanvas(c, { text: p.text!, box: [x - wv / 2, p.at![1] - size * 0.42, x + wv / 2, p.at![1] + size * 0.3], color: hexToLinear(col), family: faceOf(p), kind: 'label' });
  }

  private drawStroke(c: CanvasRenderingContext2D, b: Built) {
    const p = b.part, col = flatHex(p.stroke) ?? (b.fill === 'none' ? '#FFFFFF' : b.fill), w = clamp(num(p.width) ? p.width! : 10, 1, 200);
    c.lineCap = 'round'; c.lineJoin = 'round';
    // its shade first (a pipe's underside), then the stroke, then a highlight along its top
    c.strokeStyle = dark(col, 0.35); c.lineWidth = w;
    c.save(); c.translate(0, w * 0.18); c.stroke(b.path!); c.restore();
    c.strokeStyle = col; c.lineWidth = w; c.stroke(b.path!);
    if (w >= 8 && !p.arrow) { c.save(); c.translate(-w * 0.12, -w * 0.18); c.strokeStyle = cssA('#FFFFFF', 0.22); c.lineWidth = w * 0.28; c.stroke(b.path!); c.restore(); }
  }

  private drawFace(c: CanvasRenderingContext2D, b: Built, glowK: number) {
    const p = b.part, path = b.path!, fin: FlatFinish = (p.finish ?? 'matte') as FlatFinish, col = b.fill;
    const s = b.own, w = s[2] - s[0], h = s[3] - s[1], d = clamp(Math.min(w, h) * 0.07, 2, 16);
    const thick = clamp(num(p.thick) ? p.thick! : 0, 0, 120);
    if (col !== 'none') {
      // the shadow it casts on what is behind (down and a little right), then its side face
      c.save(); c.translate(d * 0.5, thick + d * 1.1); c.fillStyle = 'rgba(10,6,30,0.18)'; c.fill(path, 'evenodd'); c.restore();
      if (thick > 0) {
        const side = dark(col, lightOf(col) > 0.5 ? 0.32 : 0.45);
        c.fillStyle = side;
        for (let y = thick; y > 0; y -= 2) { c.save(); c.translate(y * 0.18, y); c.fill(path, 'evenodd'); c.restore(); }
        c.save(); c.translate(thick * 0.18, thick); c.fillStyle = dark(col, 0.55); c.globalAlpha *= 0.5; c.fill(path, 'evenodd'); c.restore();
      }
      if (fin === 'glow') { c.save(); c.shadowColor = cssA(col, 0.9 * glowK); c.shadowBlur = clamp(Math.min(w, h) * 0.6, 12, 80); c.fillStyle = col; c.fill(path, 'evenodd'); c.restore(); }
      c.save();
      c.globalAlpha *= fin === 'glass' ? 0.32 : fin === 'liquid' ? 0.85 : 1;
      c.fillStyle = fin === 'glow' ? light(col, 0.25 * glowK) : col;
      c.fill(path, 'evenodd');
      c.restore();
      // inside the face: its light by finish, its texture, its rim light and its shade crescent
      c.save();
      c.clip(path, 'evenodd');
      if (fin === 'metal') {
        const mg = c.createLinearGradient(s[0], s[1], s[0] + w * 0.35, s[3]);
        mg.addColorStop(0, cssA('#FFFFFF', 0.38)); mg.addColorStop(0.28, cssA('#FFFFFF', 0.05)); mg.addColorStop(0.5, cssA('#FFFFFF', 0.3)); mg.addColorStop(0.62, cssA('#000000', 0.12)); mg.addColorStop(1, cssA('#000000', 0.32));
        c.fillStyle = mg; c.fillRect(s[0] - 4, s[1] - 4, w + 8, h + 8);
      } else if (fin === 'glass' || fin === 'liquid') {
        c.fillStyle = cssA('#FFFFFF', fin === 'glass' ? 0.16 : 0.12);
        c.beginPath(); c.moveTo(s[0] + w * 0.12, s[1]); c.lineTo(s[0] + w * 0.34, s[1]); c.lineTo(s[0] + w * 0.08, s[3]); c.lineTo(s[0] - w * 0.14, s[3]); c.closePath(); c.fill();
        c.fillRect(s[0] + w * 0.4, s[1], w * 0.06, h);
      } else if (fin !== 'flat') {
        const vg = c.createLinearGradient(0, s[1], 0, s[3]);
        vg.addColorStop(0, cssA('#FFFFFF', fin === 'glow' ? 0.25 : 0.13)); vg.addColorStop(0.55, cssA('#FFFFFF', 0)); vg.addColorStop(1, cssA('#000000', 0.16));
        c.fillStyle = vg; c.fillRect(s[0] - 4, s[1] - 4, w + 8, h + 8);
      }
      // (in its own state: the texture's fade is the texture's, never the rim light's and shade's drawn after it)
      if (p.pattern) { c.save(); this.pattern(c, p, s, col); c.restore(); }
      if (fin !== 'glass') {
        // the rim light up and to the left, the shade crescent down and to the right: the face less itself moved
        const big: Box = [s[0] - w, s[1] - h, s[2] + w, s[3] + h], rim = new Path2D(), shade = new Path2D();
        rim.rect(big[0], big[1], big[2] - big[0], big[3] - big[1]); rim.addPath(path, new DOMMatrix([1, 0, 0, 1, d * 0.7, d * 0.7]));
        shade.rect(big[0], big[1], big[2] - big[0], big[3] - big[1]); shade.addPath(path, new DOMMatrix([1, 0, 0, 1, -d, -d]));
        c.fillStyle = cssA('#FFFFFF', lightOf(col) > 0.75 ? 0.35 : 0.2); c.fill(rim, 'evenodd');
        c.fillStyle = cssA(dark(col, 0.7), 0.3); c.fill(shade, 'evenodd');
      }
      c.restore();
    }
    const sc = flatHex(p.stroke);
    if (sc || fin === 'glass') {
      c.lineWidth = clamp(num(p.width) ? p.width! : fin === 'glass' ? 3 : 4, 1, 40);
      c.strokeStyle = sc ?? cssA('#FFFFFF', 0.7);
      c.stroke(path);
    }
  }

  /** A part's texture inside its face (clipped by the caller): lighter on a dark part, darker on a light one. */
  private pattern(c: CanvasRenderingContext2D, p: FlatPart, s: Box, col: string) {
    const ink = lightOf(col) > 0.55 ? cssA(dark(col, 0.6), 0.28) : cssA(light(col, 0.6), 0.3);
    const st = clamp(num(p.step) ? p.step! : p.pattern === 'dots' ? 22 : p.pattern === 'cells' ? 40 : p.pattern === 'bricks' ? 36 : 26, 4, 400);
    const [x0, y0, x1, y1] = s, rnd = mulberry32(this.seed * 13 + Math.round(x0 + y0));
    // (texture is a small thing's detail: a wall, a hillside or a sky past a tenth of the frame fades toward its flat colour)
    c.globalAlpha *= clamp(1 - ((x1 - x0) * (y1 - y0) / (W * H) - 0.1) / 0.3, 0.3, 1);
    c.fillStyle = ink; c.strokeStyle = ink; c.lineWidth = Math.max(1.5, st * 0.12);
    let budget = 3000;
    if (p.pattern === 'stripes' || p.pattern === 'hatch') {
      c.beginPath();
      const L = (x1 - x0) + (y1 - y0);
      if (p.pattern === 'stripes') for (let u = -L; u < L && budget-- > 0; u += st) { c.moveTo(x0 + u, y0); c.lineTo(x0 + u, y1); }
      // (hatching is ink's ruled set at 45 degrees, the one hatch engine)
      else for (const [a, b] of sectionLines([[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]], st, -45).slice(0, budget)) { c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); }
      c.lineWidth = p.pattern === 'stripes' ? st * 0.4 : Math.max(1.5, st * 0.1);
      c.stroke();
    } else if (p.pattern === 'dots') {
      for (let y = y0 + st / 2; y < y1 && budget > 0; y += st) for (let x = x0 + st / 2 + ((Math.round((y - y0) / st) % 2) * st) / 2; x < x1 && budget-- > 0; x += st) { c.beginPath(); c.arc(x, y, st * 0.22, 0, Math.PI * 2); c.fill(); }
    } else if (p.pattern === 'grid' || p.pattern === 'cells') {
      c.beginPath();
      for (let x = x0 + st; x < x1 && budget-- > 0; x += st) { c.moveTo(x, y0); c.lineTo(x, y1); }
      for (let y = y0 + st; y < y1 && budget-- > 0; y += st) { c.moveTo(x0, y); c.lineTo(x1, y); }
      c.stroke();
      if (p.pattern === 'cells') for (let y = y0; y < y1 && budget > 0; y += st) for (let x = x0; x < x1 && budget-- > 0; x += st) if (rnd() < 0.3) { c.globalAlpha *= 1; c.fillRect(x + st * 0.15, y + st * 0.15, st * 0.7, st * 0.7); }
    } else if (p.pattern === 'bricks') {
      c.beginPath();
      for (let y = y0, row = 0; y < y1 && budget-- > 0; y += st * 0.5, row++) {
        c.moveTo(x0, y); c.lineTo(x1, y);
        for (let x = x0 + (row % 2) * st * 0.5; x < x1 && budget-- > 0; x += st) { c.moveTo(x, y); c.lineTo(x, y + st * 0.5); }
      }
      c.stroke();
    } else if (p.pattern === 'waves') {
      c.beginPath();
      for (let y = y0 + st / 2; y < y1 && budget-- > 0; y += st) for (let x = x0; x <= x1 && budget-- > 0; x += 6) { const yy = y + Math.sin((x - x0) / st * 2.2) * st * 0.2; if (x === x0) c.moveTo(x, yy); else c.lineTo(x, yy); }
      c.stroke();
    } else if (p.pattern === 'rings') {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, R = Math.hypot(x1 - x0, y1 - y0) / 2;
      c.beginPath();
      for (let r = st; r < R && budget-- > 0; r += st) { c.moveTo(cx + r, cy); c.ellipse(cx, cy, r, r * ((y1 - y0) / Math.max(1, x1 - x0)), 0, 0, Math.PI * 2); }
      c.stroke();
    }
  }

  /** The air: specks drifting in two depths, the back ones dimmer and slower (layer 0 behind the parts, 1 in front). */
  private drawSpecks(c: CanvasRenderingContext2D, t: number, layer: 0 | 1) {
    const { n, color, size } = this.specks;
    if (!n) return;
    const [fx0, fy0, fx1, fy1] = this.frame, rnd = mulberry32(this.seed * 31 + 3), words = layer ? this.wordBoxes : [];
    for (let i = 0; i < n; i++) {
      const front = rnd() < 0.35, x = rnd(), y = rnd(), sz = (0.4 + rnd() * 0.9) * size * (front ? 1.5 : 1), sp = 8 + rnd() * 22, ph = rnd() * 100, elong = rnd() < 0.4 ? 1.8 : 1;
      if ((front ? 1 : 0) !== layer) continue;
      const px = fx0 + ((x * (fx1 - fx0) + noise1(t * 0.18 + ph, i) * 60) % (fx1 - fx0));
      const py = fy0 + (((y * (fy1 - fy0) - t * sp) % (fy1 - fy0)) + (fy1 - fy0)) % (fy1 - fy0);
      // (a speck in front never blots the picture's own words)
      if (words.some((g) => px > g[0] - sz * 2 && px < g[2] + sz * 2 && py > g[1] - sz * 2 && py < g[3] + sz * 2)) continue;
      c.fillStyle = cssA(color, front ? 0.85 : 0.45);
      c.beginPath(); c.ellipse(px, py, sz * elong, sz, ph, 0, Math.PI * 2); c.fill();
    }
  }

  /** Soft discs in front, out of focus, drifting slowly. */
  private drawBokeh(c: CanvasRenderingContext2D, t: number) {
    const [fx0, fy0, fx1, fy1] = this.frame, rnd = mulberry32(this.seed * 7 + 11), col = this.bokeh!;
    for (let i = 0; i < 7; i++) {
      const x = fx0 + rnd() * (fx1 - fx0) + noise1(t * 0.12 + i, i + 3) * 30, y = fy0 + (0.55 + rnd() * 0.45) * (fy1 - fy0), r = 50 + rnd() * 120;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, cssA(col, 0.32)); g.addColorStop(0.7, cssA(col, 0.22)); g.addColorStop(1, cssA(col, 0));
      c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    }
  }

  // ---- the labels ----

  /** The tags' boxes as laid out (screen px): what a pointer drawn over the picture keeps clear of. */
  get tagBoxes(): Box[] { return this.tags.map((t) => t.box); }

  /** The picture's own words' boxes on screen (its text parts): what a tag or a pointer keeps clear of. */
  get wordBoxes(): Box[] { return this.parts.filter((b) => b.kind === 'text').map((b) => this.screenBox(b)); }

  /** Leaves out the picture's words whose box on screen `keep` refuses (all of them by default); its fit and tags stay. */
  dropWords(keep: (b: Box) => boolean = () => false) { this.parts = this.parts.filter((b) => b.kind !== 'text' || keep(this.screenBox(b))); }
  /** Raises every word whose box ends under screen y `bottom` to end there, on a plate; the rest of the picture stays as it is fitted. */
  liftWords(bottom: number) {
    this.parts = this.parts.map((b) => {
      const d = b.kind === 'text' ? (this.screenBox(b)[3] - bottom) / this.k : 0;
      if (d <= 0) return b;
      const up = (r: Box): Box => [r[0], r[1] - d, r[2], r[3] - d];
      return { ...b, part: { ...b.part, at: [b.part.at![0], b.part.at![1] - d] }, box: up(b.box), own: up(b.own), centre: [b.centre[0], b.centre[1] - d], plate: true };
    });
  }

  private screenBox(b: Built): Box {
    const p0 = this.toScreen([b.box[0], b.box[1]]), p1 = this.toScreen([b.box[2], b.box[3]]);
    return [p0[0], p0[1], p1[0], p1[1]];
  }

  /** The parts' boxes on screen, the ground-sized ones (a backdrop, a field, a slab under it all) left out: the picture's things. */
  get thingBoxes(): Box[] {
    const [fx0, fy0, fx1, fy1] = this.frame, area = (fx1 - fx0) * (fy1 - fy0);
    return this.parts.filter((b) => !b.backdrop && (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]) * this.k * this.k < area * 0.3).map((b) => {
      const p0 = this.toScreen([b.box[0], b.box[1]]), p1 = this.toScreen([b.box[2], b.box[3]]);
      return [p0[0], p0[1], p1[0], p1[1]] as Box;
    });
  }

  /** Each labelled part's tag laid out once: on the side of the frame its part is on, stacked in its order down that side, inside where words are read. */
  /** The highest a tag's middle sits: where words are read, and never above the picture's own frame (a meter over it). */
  private get tagTop() { return Math.max(READ.top, this.frame[1]) + 30; }

  private layoutTags() {
    const size = 38;
    const want = this.parts.map((b, i) => ({ b, i })).filter(({ b }) => b.part.label).slice(0, 9);
    const raw = want.map(({ b, i }) => {
      const text = String(typeof b.part.label === 'string' ? b.part.label : b.part.name ?? '');
      const a = this.anchor(b.part.name) ?? { at: this.toScreen(b.centre), r: 0, box: [0, 0, 0, 0] as Box };
      // (a part reaching under the captions is named at the part of it above them)
      const y = a.at[1] > READ.bottom ? Math.max(a.box[1] + 30, Math.min(a.at[1], READ.bottom)) : a.at[1];
      const side = (a.at[0] <= W / 2 ? -1 : 1) as -1 | 1, bw = a.box[2] - a.box[0];
      // (a part wider than half the frame, a wall or a membrane, is named at its own top rim, inside its outline, not in
      // its middle where its insides are; its tag beside it there)
      const wide = bw > W * 0.5 && b.copies.length === 1;
      // (a leader starts at its part's edge on its tag's side, never from the middle across the subject; a part named
      // above its middle at the way in)
      const rc = this.reach(b.part.name, [side, 0]), edge = rc != null ? a.at[0] + side * Math.max(0, rc - 6) : side < 0 ? a.box[0] + Math.min(14, bw * 0.12) : a.box[2] - Math.min(14, bw * 0.12);
      const at: P = wide ? [a.at[0] + side * bw * 0.08, Math.max(a.box[1] + Math.min(40, (a.box[3] - a.box[1]) * 0.04), this.tagTop)] : [y === a.at[1] ? edge : lerp(a.at[0], edge, 0.6), y];
      const maxWidth = Math.min(W / 2 - 56, READ.right - READ.left);
      return { text, at, side, i, wv: Math.min(maxWidth, layout(text, F.grotesk(100, 700), size).width + 36) };
    }).filter((x) => x.text);
    const out: Tag[] = [];
    for (const side of [-1, 1] as const) {
      const list = raw.filter((x) => x.side === side).sort((a, b) => a.at[1] - b.at[1]);
      const gap = 76, ys = list.map((x) => clamp(x.at[1], this.tagTop, READ.bottom - 30));
      for (let k = 1; k < ys.length; k++) ys[k] = Math.max(ys[k]!, ys[k - 1]! + gap);
      for (let k = ys.length - 1; k >= 0; k--) { if (ys[k]! > READ.bottom - 30) ys[k] = READ.bottom - 30; if (k + 1 < ys.length && ys[k]! > ys[k + 1]! - gap) ys[k] = ys[k + 1]! - gap; }
      // (parts below the words stack in the band above them, where a y order alone can send two leaders across each
      // other: swap any two that cross, each slot keeping its place)
      const elbow = (x: (typeof list)[number], y: number): P => [side < 0 ? READ.left + x.wv + 40 : READ.right - x.wv - 40, y];
      for (let pass = 0, crossed = true; crossed && pass < 12; pass++) {
        crossed = false;
        for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
          if (!crosses(list[i]!.at, elbow(list[i]!, ys[i]!), list[j]!.at, elbow(list[j]!, ys[j]!))) continue;
          [list[i], list[j]] = [list[j]!, list[i]!];
          crossed = true;
        }
      }
      // (a tag never covers the picture's own words: stepped up or down its side to the nearest clear place, in order)
      const words = this.wordBoxes, hits = (x0: number, wv: number, y: number) => words.some((g) => x0 < g[2] + 10 && x0 + wv > g[0] - 10 && y - size * 0.75 < g[3] + 10 && y + size * 0.75 > g[1] - 10);
      list.forEach((x, k) => {
        const x0 = side < 0 ? READ.left : READ.right - x.wv, lo = k ? ys[k - 1]! + gap : this.tagTop, hi = READ.bottom - 30;
        ys[k] = Math.max(ys[k]!, lo);
        for (let d = 0; d <= 400; d += 19) for (const y of [ys[k]! - d, ys[k]! + d]) if (y >= lo && y <= hi && !hits(x0, x.wv, y)) { ys[k] = y; return; }
      });
      list.forEach((x, k) => {
        const y = ys[k]!, x0 = side < 0 ? READ.left : READ.right - x.wv;
        out.push({ text: x.text, at: x.at, box: [x0, y - size * 0.75, x0 + x.wv, y + size * 0.75], side, hero: false, k: 0, part: x.i });
      });
    }
    out.sort((a, b) => a.part - b.part).forEach((tg, k) => { tg.k = k; });
    this.tags = out;
  }

  /**
   * The named parts on leaders at t: each from t0 + 0.16 s a tag (its leader drawn from the part, then its tag wiped
   * on), all at `alpha` (giving way); `hero` names the part whose tag is in the accent. Logs each entrance.
   */
  labels(c: CanvasRenderingContext2D, t: number, t0: number, alpha = 1, hero?: string, skip?: (at: P) => boolean) {
    if (alpha <= 0 || !Number.isFinite(t0)) return;
    const size = 38, fam = F.grotesk(100, 700), heroName = hero ? String(hero).toLowerCase() : '';
    for (const tg of this.tags) {
      const ts = t0 + tg.k * 0.12;
      logEnter(`label ${tg.text}`, 'draw', ts, ts + 0.45);
      if (t < ts) continue;
      const u = EASE.enter(clamp((t - ts) / 0.28)), v = EASE.enter(clamp((t - ts - 0.14) / 0.3));
      const isHero = !!heroName && String(this.parts[tg.part]?.part.name ?? '').toLowerCase() === heroName;
      const [x0, y0, x1, y1] = tg.box, ym = (y0 + y1) / 2, ex = tg.side < 0 ? x1 : x0;
      const elbow: P = [ex - tg.side * 40, ym];
      if (skip?.(tg.at)) continue;
      c.save();
      c.globalAlpha *= alpha;
      // the leader: from the part out to the tag, a dot on the part
      c.lineWidth = 3; c.lineCap = 'round';
      const mv = this.moveAt(this.parts[tg.part], t), pA: P = [tg.at[0] + mv[0] * this.k, tg.at[1] + mv[1] * this.k], pB: P = [lerp(pA[0], elbow[0], u), lerp(pA[1], elbow[1], u)];
      const leader = new Path2D(), dot = new Path2D();
      leader.moveTo(pA[0], pA[1]); leader.lineTo(pB[0], pB[1]);
      if (u >= 1) leader.lineTo(lerp(elbow[0], ex, v), ym);
      dot.arc(pA[0], pA[1], 8, 0, Math.PI * 2);
      castShadow(c, () => { c.stroke(leader); c.fill(dot); }, { height: 0.15 });
      c.strokeStyle = cssA('#FFFFFF', 0.92); c.stroke(leader);
      c.fillStyle = isHero ? this.accent : '#FFFFFF'; c.fill(dot);
      if (v > 0) {
        // the tag: a dark plate wiped on from its leader's side, its name on it
        c.beginPath();
        const wv = (x1 - x0) * v, bx = tg.side < 0 ? x1 - wv : x0;
        c.rect(bx, y0, wv, y1 - y0); c.clip();
        c.fillStyle = isHero ? this.accent : 'rgba(16,14,30,0.9)';
        c.beginPath(); c.roundRect(x0, y0, x1 - x0, y1 - y0, 10); c.fill();
        c.font = font(fam, size); c.textBaseline = 'middle'; c.textAlign = 'left';
        const ink = isHero ? '#15121F' : '#FFFFFF';
        c.fillStyle = ink;
        c.fillText(tg.text, x0 + 18, ym + 2, Math.max(20, x1 - x0 - 36));
        if (v >= 1 && alpha >= 1) markCanvas(c, { text: tg.text, box: [x0 + 18, y0 + 8, x1 - 18, y1 - 8], color: hexToLinear(ink), family: fam, kind: 'label' });
      }
      c.restore();
    }
  }
}
