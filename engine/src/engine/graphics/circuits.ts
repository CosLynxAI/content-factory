// Circuits: the hardware a story about computing runs on, drawn as its engineers draw it. A die's floorplan
// cut into the blocks a scene names, each with the texture its circuit really has (SRAM as regular arrays
// with their row decoders and sense amps, logic as standard-cell rows of cells and poly gates, analog as
// irregular blocks in guard rings round an inductor, a PHY as slices of drivers and capacitor arrays, a tensor
// unit as a grid of processing elements), its I/O ring, seal ring and power straps; and a board with its parts
// placed from a plan and real routing: buses escaping a BGA's balls at 0/45/90 degrees, dog-bone vias, a
// ground pour pulled back from every trace, stitching vias, silkscreen and reference designators, mounting
// holes, gold fingers, a package with its die on the substrate. Both are drawn in sheet px under the scene's
// camera and hold from the whole board down to one block of the die (a Cam2D dive of 10-60x): each level of
// detail is drawn by its size on screen, fading in between two screen pitches so nothing pops; static
// geometry is Path2D binned by place, the finest levels tiles built the first time the camera shows them.
// Words (name, measure, widthMark) are set in screen px whatever the zoom; life is a signal run by a hot pen
// (circuitSignal, circuitBus, Pcb.fill) along a route (Pcb.traces, ChipDie.route), a block lit (ChipDie.light)
// and magnified in a loupe (ChipDie.loupe), each on its word. On a dark ground a light rakes across the
// silicon and the board's mask, so they read as polished material, not a drawing of boxes.
//
//   const pcb = new Pcb({ size: [110, 165], at: [45, 440], scale: 9, parts, routes });  // mm, sheet px, px a mm
//   const die = pcb.die('U1')!;                                                       // the die on the package
//   c.save(); cam.apply(c, tf); pcb.draw(c, tf); pcb.fill(c, tf, 'b2', said('memory'));
//   die.light(c, tf, 'gpc3:5', said('core')); die.measure(c, tf, said('die')); c.restore();
import { TYPE, font } from '../type';
import { markCanvas } from '../legible';
import { clamp, hash, mulberry32, smoothstep, ease, EASE, DUR, STAGGER } from '../util';
import { rgba, mix, css, parseColour } from '../palette';
import { logEnter } from '../motionlog';
import { SAFE, READ_FOOT } from '../spoken';
import { W, H } from '../../format';
import { swatch, typeColor, type Swatch } from './swatch';
import { label, labelWidth, dimension } from './source';
import { matchKey, type Cam2D, type CamKey } from './cam2d';

type P = [number, number];
/** A rect [x, y, w, h]. */
type R = [number, number, number, number];
/** A box [x0, y0, x1, y1]. */
type Box = [number, number, number, number];

/** What circuits are drawn on: a dark ground ('ink') or a light one ('bone'). */
export type CircuitSurface = 'ink' | 'bone';

// ---- geometry and the screen ----

const NONE: Box = [Infinity, Infinity, -Infinity, -Infinity];
const boxOf = ([x, y, w, h]: R): Box => [x, y, x + w, y + h];
const meets = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const union = (a: Box, b: Box): Box => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
const shrink = ([x, y, w, h]: R, d: number): R => [x + d, y + d, Math.max(0, w - 2 * d), Math.max(0, h - 2 * d)];
const finite = (...v: (number | undefined)[]) => v.every((x) => Number.isFinite(x));
/** A length as a drawing gives it: whole from 100, one decimal from 10, two under it (24.6 mm, 1.48 mm). */
const fmt = (v: number) => String(Math.abs(v) >= 100 ? Math.round(v) : Math.abs(v) >= 10 ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100);

/** Screen px per drawing unit under the context's transform (the root of its area scale: an iso face's too). */
function unitPx(c: CanvasRenderingContext2D) {
  const m = c.getTransform();
  return Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1e-9;
}

/** Where a point of the drawing lands on screen (logical px). */
function screenOf(c: CanvasRenderingContext2D, [x, y]: P): P {
  const m = c.getTransform();
  return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];
}

/** The frame (logical px, grown by `pad`) in drawing units: the box round its four corners. */
function viewOf(c: CanvasRenderingContext2D, pad = 0): Box {
  const m = c.getTransform(), det = m.a * m.d - m.b * m.c;
  if (!det) return [...NONE];
  const back = (sx: number, sy: number): P => [(m.d * (sx - m.e) - m.c * (sy - m.f)) / det, (m.a * (sy - m.f) - m.b * (sx - m.e)) / det];
  const q = [back(-pad, -pad), back(W + pad, -pad), back(-pad, H + pad), back(W + pad, H + pad)];
  return [Math.min(...q.map((p) => p[0])), Math.min(...q.map((p) => p[1])), Math.max(...q.map((p) => p[0])), Math.max(...q.map((p) => p[1]))];
}

/** Runs `fn` with the context in screen px (logical), whatever transform it holds. */
function inScreen(c: CanvasRenderingContext2D, fn: () => void) {
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  fn();
  c.restore();
}

/** A polyline's running lengths. */
function lengths(pts: P[]) {
  const L = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  return L;
}

/** The part of a polyline from its start to arc length s, and its point there. */
function upTo(pts: P[], L: number[], s: number): { run: P[]; at: P } {
  const run: P[] = [pts[0]!];
  for (let i = 1; i < pts.length; i++) {
    if (L[i]! <= s) { run.push(pts[i]!); continue; }
    const a = pts[i - 1]!, b = pts[i]!, u = (s - L[i - 1]!) / Math.max(1e-9, L[i]! - L[i - 1]!);
    const at: P = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
    run.push(at);
    return { run, at };
  }
  return { run, at: pts[pts.length - 1]! };
}

/** The first `k` (0..1) of a rect's outline, clockwise from its top-left corner. */
function around([x, y, w, h]: R, k: number): P[] {
  const pts: P[] = [[x, y]], corners: P[] = [[x + w, y], [x + w, y + h], [x, y + h], [x, y]];
  let left = 2 * (w + h) * clamp(k), at: P = [x, y];
  for (const q of corners) {
    const d = Math.hypot(q[0] - at[0], q[1] - at[1]);
    if (left >= d) { pts.push(q); left -= d; at = q; continue; }
    pts.push([at[0] + ((q[0] - at[0]) * left) / Math.max(1e-9, d), at[1] + ((q[1] - at[1]) * left) / Math.max(1e-9, d)]);
    break;
  }
  return pts;
}

/** The path through `pts`. */
function pathOf(pts: P[]) {
  const p = new Path2D();
  pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  return p;
}

/** A polyline moved `d` to its left (miter joins: parallel runs keep their spacing through a 45-degree bend). */
function offsetLine(pts: P[], d: number): P[] {
  const n = pts.length;
  if (n < 2 || !d) return pts.map((p) => [p[0], p[1]]);
  const nrm = pts.slice(1).map((b, i) => {
    const a = pts[i]!, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return [-dy / l, dx / l] as P;
  });
  return pts.map((p, i): P => {
    if (i === 0) return [p[0] + nrm[0]![0] * d, p[1] + nrm[0]![1] * d];
    if (i === n - 1) return [p[0] + nrm[n - 2]![0] * d, p[1] + nrm[n - 2]![1] * d];
    const a = nrm[i - 1]!, b = nrm[i]!, mx = a[0] + b[0], my = a[1] + b[1], ml = Math.hypot(mx, my) || 1;
    const k = d / Math.max(0.2, (mx / ml) * b[0] + (my / ml) * b[1]);
    return [p[0] + (mx / ml) * k, p[1] + (my / ml) * k];
  });
}

/** Points with repeats and straight-through points dropped. */
function tidy(pts: P[]): P[] {
  const out: P[] = [];
  for (const p of pts) {
    const q = out[out.length - 1];
    if (q && Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-7) continue;
    const o = out[out.length - 2];
    if (o && q && Math.abs((q[0] - o[0]) * (p[1] - q[1]) - (q[1] - o[1]) * (p[0] - q[0])) < 1e-9 && (q[0] - o[0]) * (p[0] - q[0]) + (q[1] - o[1]) * (p[1] - q[1]) > 0) out[out.length - 1] = p;
    else out.push(p);
  }
  return out;
}

/**
 * A route at 0/45/90 degrees through `points`, as a board's or a die's wiring runs: between two points that do
 * not share a row or a column it turns once (`first: 'h'` runs across first, the default, 'v' down first), and
 * every corner is cut at 45 degrees by up to `chamfer` (drawing units; default as far as the legs allow: an
 * end leg gives its whole length, a leg between two corners half of it to each). Pure.
 */
export function octilinear(points: P[], o: { first?: 'h' | 'v'; chamfer?: number } = {}): P[] {
  const pts = points.filter((p) => p && finite(p[0], p[1]));
  if (pts.length < 2) return pts.map((p) => [p[0], p[1]]);
  const m: P[] = [[pts[0]![0], pts[0]![1]]];
  for (let i = 1; i < pts.length; i++) {
    const a = m[m.length - 1]!, b = pts[i]!;
    if (Math.abs(a[0] - b[0]) > 1e-9 && Math.abs(a[1] - b[1]) > 1e-9) m.push(o.first === 'v' ? [a[0], b[1]] : [b[0], a[1]]);
    m.push([b[0], b[1]]);
  }
  const q = tidy(m), cap = o.chamfer ?? Infinity;
  if (q.length < 3 || !(cap > 0)) return q;
  const L = q.slice(1).map((b, i) => Math.hypot(b[0] - q[i]![0], b[1] - q[i]![1]));
  const out: P[] = [q[0]!];
  for (let i = 1; i < q.length - 1; i++) {
    const a = q[i - 1]!, v = q[i]!, b = q[i + 1]!;
    const lin = L[i - 1]! / (i - 1 === 0 ? 1 : 2), lout = L[i]! / (i === q.length - 2 ? 1 : 2);
    // (a right angle cut to 45: the same length off each leg)
    const k = Math.min(cap, lin, lout);
    const u1: P = [(v[0] - a[0]) / L[i - 1]!, (v[1] - a[1]) / L[i - 1]!], u2: P = [(b[0] - v[0]) / L[i]!, (b[1] - v[1]) / L[i]!];
    const straight = Math.abs(u1[0] * u2[1] - u1[1] * u2[0]) < 1e-9;
    if (straight || k <= 1e-9) { out.push(v); continue; }
    out.push([v[0] - u1[0] * k, v[1] - u1[1] * k], [v[0] + u2[0] * k, v[1] + u2[1] * k]);
  }
  out.push(q[q.length - 1]!);
  return tidy(out);
}

// ---- tones and looks ----

const rgbOf = (css: string) => (/rgba?\(([^)]+)\)/.exec(css)?.[1] ?? '0,0,0').split(',').slice(0, 3).map(Number);

/** A surface's tones: tone(k) mixes its ground (0) toward its type colour (1), as the iso kit's solids do. */
interface Tones { sw: Swatch; tone: (k: number, a?: number) => string }
const TONES = new Map<CircuitSurface, Tones>();
function tonesOf(on: CircuitSurface): Tones {
  const had = TONES.get(on);
  if (had) return had;
  const sw = swatch(on), g = sw.ground(1), ty = sw.type(1), memo = new Map<string, string>();
  const tone = (k: number, a = 1) => {
    const key = `${k}|${a}`;
    let s = memo.get(key);
    if (!s) {
      s = css(parseColour(mix(g, ty, clamp(k))).lin, a);
      memo.set(key, s);
    }
    return s;
  };
  const T = { sw, tone };
  TONES.set(on, T);
  return T;
}

/** How a set of paths is painted. */
interface Look {
  /** Fill in a tone (0 the ground .. 1 the type colour). */
  fill?: number;
  /** Stroke in a tone. */
  line?: number;
  /** Stroke width, screen px (a drawn line keeps its weight at any zoom; default 1). */
  px?: number;
  /** Stroke width in drawing units (a copper trace's own width: it grows as the camera closes in), never under `px` on screen. */
  mm?: number;
  /** Opacity (default 1). */
  a?: number;
  /** A cast shadow: the ground's own dark. */
  shade?: boolean;
  /** Round caps and joins (traces, silkscreen). */
  round?: boolean;
  /** Drawn by size: [pitch (drawing units), lo, hi]: hidden while that pitch is under `lo` px on screen, in full from `hi`. */
  lod?: [number, number, number];
  /** Built in tiles the first time the camera shows them ('mid', 'fine', 'deep'); without one, built once and binned. */
  level?: Level;
}

/** How much of a look shows at `ppu` screen px a drawing unit. */
const lodOf = (l: Look, ppu: number) => (l.lod ? smoothstep(l.lod[1], l.lod[2], l.lod[0] * ppu) : 1) * (l.a ?? 1);

/** Paths by look, and the box they cover (drawing units). */
class Geo {
  box: Box = [...NONE];
  paths = new Map<string, Path2D>();
  private get(key: string, b: Box) {
    this.box = union(this.box, b);
    let p = this.paths.get(key);
    if (!p) { p = new Path2D(); this.paths.set(key, p); }
    return p;
  }
  rect(key: string, r: R) { if (r[2] > 0 && r[3] > 0) this.get(key, boxOf(r)).rect(r[0], r[1], r[2], r[3]); }
  line(key: string, a: P, b: P) { const p = this.get(key, [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]); p.moveTo(a[0], a[1]); p.lineTo(b[0], b[1]); }
  poly(key: string, pts: P[], closed = false) {
    if (pts.length < 2) return;
    const p = this.get(key, [Math.min(...pts.map((q) => q[0])), Math.min(...pts.map((q) => q[1])), Math.max(...pts.map((q) => q[0])), Math.max(...pts.map((q) => q[1]))]);
    pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
    if (closed) p.closePath();
  }
  circle(key: string, x: number, y: number, r: number) { const p = this.get(key, [x - r, y - r, x + r, y + r]); p.moveTo(x + r, y); p.arc(x, y, r, 0, Math.PI * 2); }
  round(key: string, r: R, rad: number) {
    const [x, y, w, h] = r, k = Math.min(rad, w / 2, h / 2), p = this.get(key, boxOf(r));
    p.moveTo(x + k, y); p.arcTo(x + w, y, x + w, y + h, k); p.arcTo(x + w, y + h, x, y + h, k); p.arcTo(x, y + h, x, y, k); p.arcTo(x, y, x + w, y, k); p.closePath();
  }
}

/** Geometry built once, binned on an n x n grid over `area` by each piece's centre: a view draws only the bins it meets. */
class Bins {
  private cells = new Map<number, Geo>();
  constructor(private area: Box, private n = 6) {}
  /** The bin for a piece covering `b` (pieces of one part share a bin: pass the part's box). */
  at(b: Box): Geo {
    const [x0, y0, x1, y1] = this.area, n = this.n;
    const i = clamp(Math.floor((((b[0] + b[2]) / 2 - x0) / Math.max(1e-9, x1 - x0)) * n), 0, n - 1);
    const j = clamp(Math.floor((((b[1] + b[3]) / 2 - y0) / Math.max(1e-9, y1 - y0)) * n), 0, n - 1);
    let g = this.cells.get(j * n + i);
    if (!g) { g = new Geo(); this.cells.set(j * n + i, g); }
    return g;
  }
  /** The bins whose pieces meet the view. */
  seen(view: Box) { return [...this.cells.values()].filter((g) => meets(g.box, view)); }
}

/** Paints each look in order over the geos that hold it (geosOf picks them by the look's level). */
function paintLooks(c: CanvasRenderingContext2D, looks: [string, Look][], ppu: number, T: Tones, geosOf: (l: Look) => Geo[]) {
  const base = c.globalAlpha;
  for (const [name, l] of looks) {
    const a = lodOf(l, ppu);
    if (a < 0.004) continue;
    let set = false;
    for (const g of geosOf(l)) {
      const p = g.paths.get(name);
      if (!p) continue;
      if (!set) {
        set = true;
        c.globalAlpha = base * a;
        c.lineCap = l.round ? 'round' : 'butt';
        c.lineJoin = l.round ? 'round' : 'miter';
        if (l.fill !== undefined || l.shade) c.fillStyle = l.shade ? T.sw.ground(1) : T.tone(l.fill!);
        else { c.strokeStyle = T.tone(l.line ?? 0.5); c.lineWidth = Math.max(l.mm ?? 0, (l.px ?? 1) / ppu); }
      }
      if (l.fill !== undefined || l.shade) c.fill(p); else c.stroke(p);
    }
  }
  c.globalAlpha = base;
}

/** Small text in the drawing (silkscreen, a package's marking), set at a nominal 40 px and scaled, so any zoom draws it whole. */
interface Text { text: string; x: number; y: number; size: number; tone: number; align: 'left' | 'center'; rot: number; box: Box; owner?: string }
function paintTexts(c: CanvasRenderingContext2D, list: Text[], view: Box, ppu: number, T: Tones, on: CircuitSurface, owner?: string) {
  const fam = TYPE.label, base = c.globalAlpha;
  c.font = font(fam, 40);
  c.textBaseline = 'middle';
  for (const t of list) {
    if (t.owner !== owner || !meets(t.box, view)) continue;
    const px = t.size * ppu, a = smoothstep(3, 6, px * 0.72);
    if (a < 0.004) continue;
    c.save();
    c.globalAlpha = base * a;
    c.translate(t.x, t.y);
    if (t.rot) c.rotate(t.rot);
    c.scale(t.size / 40, t.size / 40);
    c.textAlign = t.align;
    c.fillStyle = T.tone(t.tone);
    c.fillText(t.text, 0, 0);
    // (marked as faceText marks a face's type: once it is set big enough to be read)
    if (px >= 40 && a >= 1) {
      const w = c.measureText(t.text).width, x0 = t.align === 'center' ? -w / 2 : 0;
      markCanvas(c, { text: t.text, box: [x0, -15, x0 + w, 15], color: typeColor(on, T.tone(t.tone)), family: fam, kind: 'label' });
    }
    c.restore();
  }
  c.globalAlpha = base;
}

// ---- words on the drawing, in screen px ----

/** How a name sits on what it names (ChipDie.name, Pcb.name). */
export interface CircuitNameOpts {
  /** Label size, screen px (default 40). */
  size?: number;
  /** 0..1: the name, plate and all, at that opacity (a name giving way as the camera leaves). */
  alpha?: number;
  /** Set in the accent (the lit block's name). */
  accent?: boolean;
  /** Where on the named rect the label sits, as fractions of it (default [0.5, 0.5], its middle). */
  at?: [number, number];
  /** A callout instead: a dot on the rect's edge toward it, an elbow leader, the label `leader` screen px off that dot. */
  leader?: [number, number];
  /** No word below this screen line (default READ_FOOT - 12): a name that would sit under it stands above it on a leader. */
  above?: number;
}

/** A dot on the thing and an elbow leader out to `to` (EASE.enter, 0.2 s), as marks' callout, at `alpha`. */
function leaderLine(c: CanvasRenderingContext2D, at: P, to: P, t: number, t0: number, sw: Swatch, alpha: number) {
  const k = EASE.enter(clamp((t - t0) / 0.2)), elbow: P = [at[0] + (to[0] - at[0]) * 0.25, to[1]];
  c.save();
  c.globalAlpha *= alpha;
  c.fillStyle = sw.accent(1);
  c.beginPath(); c.arc(at[0], at[1], 8 * Math.min(1, k * 2), 0, Math.PI * 2); c.fill();
  c.strokeStyle = sw.accent(1); c.lineWidth = 3.5; c.lineCap = 'round'; c.lineJoin = 'round';
  const l1 = Math.hypot(elbow[0] - at[0], elbow[1] - at[1]), l2 = Math.abs(to[0] - elbow[0]), L = (l1 + l2) * k;
  c.beginPath(); c.moveTo(at[0], at[1]);
  if (L <= l1) c.lineTo(at[0] + (elbow[0] - at[0]) * (L / Math.max(1e-6, l1)), at[1] + (elbow[1] - at[1]) * (L / Math.max(1e-6, l1)));
  else { c.lineTo(elbow[0], elbow[1]); c.lineTo(elbow[0] + Math.sign(to[0] - elbow[0]) * (L - l1), elbow[1]); }
  c.stroke();
  c.restore();
}

/** A name on a rect of the drawing (its units under c's transform), set in screen px. */
function nameRect(c: CanvasRenderingContext2D, r: R, text: string, t: number, t0: number | undefined, on: CircuitSurface, o: CircuitNameOpts) {
  logEnter('mark', 'draw', t0, (t0 ?? 0) + 0.2, { via: 'name', text });
  if (t0 === undefined || t < t0 || !text) return null;
  const [x, y, w, h] = r, q = [screenOf(c, [x, y]), screenOf(c, [x + w, y]), screenOf(c, [x, y + h]), screenOf(c, [x + w, y + h])];
  const sb: Box = [Math.min(...q.map((p) => p[0])), Math.min(...q.map((p) => p[1])), Math.max(...q.map((p) => p[0])), Math.max(...q.map((p) => p[1]))];
  const size = o.size ?? 40, above = o.above ?? READ_FOOT - 12, alpha = clamp(o.alpha ?? 1), sw = swatch(on);
  const [fx, fy] = o.at ?? [0.5, 0.5], spot: P = [sb[0] + (sb[2] - sb[0]) * fx, sb[1] + (sb[3] - sb[1]) * fy];
  let box: Box | null = null;
  inScreen(c, () => {
    if (o.leader) {
      // the dot sits on the rect's edge the leader leaves from, pulled a little inside it
      const [dx, dy] = o.leader, cx = (sb[0] + sb[2]) / 2, cy = (sb[1] + sb[3]) / 2;
      const ex = Math.abs(dx) > 1e-6 ? (sb[2] - sb[0]) / 2 / Math.abs(dx) : Infinity, ey = Math.abs(dy) > 1e-6 ? (sb[3] - sb[1]) / 2 / Math.abs(dy) : Infinity;
      const s = Math.min(ex, ey) * 0.9, at: P = [cx + dx * s, cy + dy * s];
      const to: P = [at[0] + dx, Math.min(at[1] + dy, above - size * 0.62)];
      leaderLine(c, at, to, t, t0, sw, alpha);
      if (t >= t0 + 0.2) {
        const b = label(c, text, to[0] + (dx >= 0 ? 14 : -14), to[1], t, t0 + 0.2, { on, size, align: dx >= 0 ? 'left' : 'right', alpha, accent: o.accent });
        if (b) box = b;
      }
      return;
    }
    const lw = labelWidth(text, size), lx = clamp(spot[0], SAFE.left + lw / 2 + 8, SAFE.right - lw / 2 - 8), ly = Math.min(spot[1], above - size * 0.62);
    // a name pushed up off its thing keeps a line down to it
    if (spot[1] - ly > size) leaderLine(c, [spot[0], Math.min(spot[1], sb[3])], [lx, ly + size * 0.62], t, t0, sw, alpha);
    const b = label(c, text, lx, ly, t, t0, { on, size, align: 'center', alpha, accent: o.accent });
    if (b) box = b;
  });
  return box;
}

/** A dimension along one side of a rect of the drawing, set in screen px (marks' dimension). */
function measureRect(c: CanvasRenderingContext2D, r: R, text: string, t: number, t0: number | undefined, on: CircuitSurface, o: { side?: 'top' | 'bottom' | 'left' | 'right'; offset?: number; size?: number; alpha?: number }) {
  const [x, y, w, h] = r, side = o.side ?? 'top', off = o.offset ?? 36;
  const [a, b, sign]: [P, P, number] =
    side === 'top' ? [[x, y], [x + w, y], -1] : side === 'bottom' ? [[x, y + h], [x + w, y + h], 1] : side === 'left' ? [[x, y], [x, y + h], 1] : [[x + w, y], [x + w, y + h], -1];
  const A = screenOf(c, a), B = screenOf(c, b);
  inScreen(c, () => dimension(c, A, B, text, t, t0, { on, offset: sign * off, size: o.size, alpha: o.alpha }));
}

/**
 * A width across something narrow (a trace, a wire, a gate): `a` and `b` are its two edges (drawing units under
 * c's transform), measured in screen px as a draughtsman marks a narrow width: a short tick on each edge, an
 * arrow from outside onto each, the value set beyond `b`. Drawn in from outside on EASE.enter in 0.35 s from
 * t0, the value typed 0.2 s on. `reach` is each arrow's length (default 56 px); `alpha` gives way.
 */
export function widthMark(c: CanvasRenderingContext2D, a: P, b: P, text: string, t: number, t0: number | undefined, o: { on?: CircuitSurface; size?: number; alpha?: number; reach?: number } = {}) {
  logEnter('mark', 'draw', t0, (t0 ?? 0) + 0.35, { via: 'widthMark', text });
  if (t0 === undefined || t < t0) return;
  const A = screenOf(c, a), B = screenOf(c, b), dx = B[0] - A[0], dy = B[1] - A[1], d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
  const on = o.on ?? 'ink', sw = swatch(on), reach = o.reach ?? 56, k = EASE.enter(clamp((t - t0) / 0.35)), alpha = clamp(o.alpha ?? 1);
  inScreen(c, () => {
    c.save();
    c.globalAlpha *= alpha;
    c.strokeStyle = c.fillStyle = sw.type(0.95); c.lineWidth = 3; c.lineCap = 'butt';
    for (const [p, s] of [[A, -1], [B, 1]] as const) {
      // the arrow comes in from outside the edge, its head on it
      const ox = p[0] + ux * s * reach, oy = p[1] + uy * s * reach, hx = ox + (p[0] - ox) * k, hy = oy + (p[1] - oy) * k;
      c.beginPath(); c.moveTo(ox, oy); c.lineTo(hx, hy); c.stroke();
      if (k > 0.85) {
        const hs = 14;
        c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(p[0] + ux * s * hs - uy * hs * 0.4, p[1] + uy * s * hs + ux * hs * 0.4); c.lineTo(p[0] + ux * s * hs + uy * hs * 0.4, p[1] + uy * s * hs - ux * hs * 0.4); c.closePath(); c.fill();
        // a tick on the edge, along it
        c.beginPath(); c.moveTo(p[0] - uy * 16, p[1] + ux * 16); c.lineTo(p[0] + uy * 16, p[1] - ux * 16); c.stroke();
      }
    }
    c.restore();
    const lx = B[0] + ux * (reach + 14), ly = B[1] + uy * (reach + 14);
    label(c, text, lx, ly, t, t0 + 0.2, { on, size: o.size ?? 40, align: Math.abs(ux) < 0.3 ? 'center' : ux > 0 ? 'left' : 'right', base: Math.abs(ux) < 0.3 ? (uy > 0 ? 'top' : 'bottom') : 'middle', alpha });
  });
}

/**
 * A Cam2D key's x, y and z that frame sheet rect `r`: `fill` of the safe width wide (default 0.9), no taller
 * than `tall` screen px (default 1500 on a 1920 px tall frame, its share of another), its centre on screen point `at` (default the frame's centre).
 *   { t: said('die'), ...circuitFrame(die.rect, { fill: 0.96, at: [540, 800] }), move: DUR.dive, ease: 'push' }
 */
export function circuitFrame(r: R, o: { fill?: number; at?: P; tall?: number } = {}): { x: number; y: number; z: number } {
  const [x, y, w, h] = r, [sx, sy] = o.at ?? [W / 2, H / 2];
  const z = Math.min(((o.fill ?? 0.9) * (SAFE.right - SAFE.left)) / Math.max(1e-6, w), (o.tall ?? (H * 1500) / 1920) / Math.max(1e-6, h));
  return { x: x + w / 2 - (sx - W / 2) / z, y: y + h / 2 - (sy - H / 2) / z, z };
}

/**
 * Where sheet rect `r` (a block: die.block(id) or die.rect; a part: pcb.part(id) or pcb.rect) is on screen at t
 * under `cam`: the bounding rect of its corners, screen px. A cut out of the board or the die reads it at the
 * cut: carry's `a`, or the screen rect the next beat opens its own shape on.
 */
export function circuitScreenRect(cam: Cam2D, t: number, r: R): R {
  const [x, y, w, h] = r, q = ([[x, y], [x + w, y], [x, y + h], [x + w, y + h]] as P[]).map((p) => cam.toScreen(t, p));
  const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys);
  return [x0, y0, Math.max(...xs) - x0, Math.max(...ys) - y0];
}

/**
 * The key a match cut opens this scene's camera on: sheet rect `r` (a block, a part, the die, the board) set
 * centre on centre over screen rect `screen` and as wide as it (matchKey), where the last beat left the shape
 * the two share (its cam.toScreen, toScreen(media) or circuitScreenRect at the cut). Follow it with this
 * scene's own framing; `o` gives the key's move and ease.
 *   new Cam2D([circuitMatch(s, die.rect, [300, 640, 480, 480]), { t: s + 0.5 + DUR.camera, ...die.frame(), move: DUR.camera }])
 */
export function circuitMatch(t: number, r: R, screen: R, o: Pick<CamKey, 'move' | 'ease'> = {}): CamKey {
  const z = finite(screen[2], r[2]) && screen[2] > 0 && r[2] > 0 ? screen[2] / r[2] : 1;
  return matchKey(t, [r[0] + r[2] / 2, r[1] + r[3] / 2], [screen[0] + screen[2] / 2, screen[1] + screen[3] / 2], z, 0, o);
}

// ---- signals ----

/** How a signal runs (circuitSignal, circuitBus, Pcb.fill). */
export interface CircuitSignalOpts {
  /** Seconds from its start to its end (default DUR.hero): its path's length on screen over `dur` is its head's speed, at most ~720 px/s. */
  dur?: number;
  /** Its curve (default linear: a signal runs at one speed; an eased one peaks faster, EASE.move at 4x the mean). */
  ease?: (x: number) => number;
  /** When it goes out (fades over 0.3 s); default it stays lit. */
  until?: number;
  /** The lit line's width, screen px (default 6: a data mark). */
  width?: number;
  /** How long its hot head is, screen px (default 150). */
  hot?: number;
  /** What it is drawn on (picks its accent). */
  on?: CircuitSurface;
}

/** One signal at t from t0 (no motion log: its caller logs it). Returns its head, or null before it starts. */
function runSignal(c: CanvasRenderingContext2D, path: P[], t: number, t0: number, o: CircuitSignalOpts): P | null {
  if (!(t >= t0) || path.length < 2) return null;
  const dur = Math.max(1e-3, o.dur ?? DUR.hero), gone = o.until === undefined || t < o.until ? 0 : EASE.enterSoft(clamp((t - o.until) / 0.3));
  if (gone >= 1) return null;
  const L = lengths(path), total = L[L.length - 1]!;
  if (!(total > 0)) return null;
  const k = (o.ease ?? ease.linear)(clamp((t - t0) / dur)), s = total * k, u = unitPx(c), sw = swatch(o.on ?? 'ink'), w = (o.width ?? 6) / u;
  const { run, at } = upTo(path, L, s), live = 1 - gone;
  c.save();
  c.lineCap = 'round'; c.lineJoin = 'round';
  const lit = pathOf(run);
  c.strokeStyle = sw.accent(0.22 * live); c.lineWidth = w * 2.8; c.stroke(lit);
  c.strokeStyle = sw.accent(live); c.lineWidth = w; c.stroke(lit);
  // the hot head: the last stretch white-hot toward the pen, cooling once it lands
  const heat = (1 - clamp((t - t0 - dur) / 0.35)) * live;
  if (heat > 0 && s > 0) {
    const hot = Math.min(s, (o.hot ?? 150) / u), n = 8;
    for (let i = 0; i < n; i++) {
      const a = upTo(path, L, s - hot * (1 - i / n)).at, b = upTo(path, L, s - hot * (1 - (i + 1) / n)).at;
      c.strokeStyle = rgba('ember', heat * ((i + 1) / n)); c.lineWidth = w;
      c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
    }
    c.fillStyle = rgba('ember', heat); c.beginPath(); c.arc(at[0], at[1], w * 1.1, 0, Math.PI * 2); c.fill();
    c.fillStyle = sw.type(heat * 0.9); c.beginPath(); c.arc(at[0], at[1], w * 0.5, 0, Math.PI * 2); c.fill();
  }
  c.restore();
  return at;
}

/**
 * A signal running a path (drawing units under c's transform: sheet px, or a route from Pcb.traces or
 * ChipDie.route) from t0, drawn by a hot pen: the line behind it lit in the accent at `width` screen px with a
 * soft halo, its head white-hot and the last `hot` px cooling to the accent, the heat going out over 0.35 s
 * once it lands; it stays lit until `until`. Returns the head's point, or null before t0.
 */
export function circuitSignal(c: CanvasRenderingContext2D, path: P[], t: number, t0: number | undefined, o: CircuitSignalOpts = {}): P | null {
  logEnter('pulse', 'draw', t0, (t0 ?? 0) + (o.dur ?? DUR.hero), { via: 'circuitSignal' });
  if (t0 === undefined) return null;
  return runSignal(c, path, t, t0, o);
}

/**
 * A bus filling: a signal down each of `paths`, one `stagger` s after the other (default STAGGER.set(n)),
 * at `width` screen px (default 3). Returns the heads.
 */
export function circuitBus(c: CanvasRenderingContext2D, paths: P[][], t: number, t0: number | undefined, o: CircuitSignalOpts & { stagger?: number } = {}): (P | null)[] {
  const st = o.stagger ?? STAGGER.set(paths.length);
  logEnter('pulse', 'draw', t0, (t0 ?? 0) + Math.max(0, paths.length - 1) * st + (o.dur ?? DUR.hero), { via: 'circuitBus', n: paths.length });
  if (t0 === undefined) return paths.map(() => null);
  return paths.map((p, i) => runSignal(c, p, t, t0 + i * st, { width: 3, hot: 90, ...o }));
}

// ---- the die ----

/** What a block of a die is made of: its texture follows. A cache is 'sram', a memory controller 'logic', I/O and SerDes 'phy', a PLL 'analog'. */
export type ChipKind = 'core' | 'logic' | 'sram' | 'npu' | 'phy' | 'analog';

/** A block of a die, named by the scene. */
export interface ChipBlock {
  id: string;
  kind: ChipKind;
  /** [x, y, w, h] in mm from the die's top-left corner, inside its I/O ring. */
  rect: [number, number, number, number];
  /** Tiles it repeats in, [cols, rows] (a GPU's SMs, a CPU's cores): each tile is the same layout, mirrored as its neighbours are, named id:i (row by row). */
  repeat?: [number, number];
  /** The channel between its tiles, mm (default 0.06). */
  gap?: number;
}

/** A die (ChipDie). */
export interface ChipDieOpts {
  /** Its size, mm [w, h]. */
  size: [number, number];
  blocks: ChipBlock[];
  /** Where its top-left corner sits on the sheet (px) and how many sheet px a mm is. */
  at: [number, number];
  scale: number;
  seed?: number;
  /** The I/O ring's width, mm (default 0.32), and its cells' pitch (default 0.09). */
  ring?: number;
  pitch?: number;
  /** The power grid's straps, their pitch in mm (default 0.42); false for none. */
  straps?: boolean | number;
  /** Flip-chip bumps over the die, their pitch in mm (default none; true is 0.18). */
  bumps?: boolean | number;
  on?: CircuitSurface;
}

/** Lengths on a die, mm: the seal ring's band, a standard-cell row, the poly pitch, an SRAM array's wordline and bitline pitch, a driver's finger pitch. */
const SEAL = 0.1, ROW = 0.05, SLOT = 0.0125, WL = 0.016, BL = 0.02, FINGER = 0.014;
/** Tile sides by level, mm. */
const TILE = { mid: 1.6, fine: 1, deep: 0.5 } as const;
type Level = keyof typeof TILE;
/** The leaf index's cell, mm. */
const CELL = 0.5;

type Leaf =
  | { k: 'logic'; r: R; seed: number; holes: R[] }
  | { k: 'sram'; r: R; seed: number; fy: boolean }
  | { k: 'pe'; r: R; mac: R }
  | { k: 'phy'; r: R; drv: R; cap: R; across: boolean }
  | { k: 'analog'; r: R; items: { r: R; type: 'ind' | 'cap' | 'fet' | 'res' }[] };

/** An SRAM macro's parts: two bit-cell arrays, the row decoder between them, the sense amps and I/O along one edge, the control block where they meet. */
function sramParts(l: Extract<Leaf, { k: 'sram' }>) {
  const [x, y, w, h] = l.r, dw = clamp(w * 0.09, Math.min(0.01, w * 0.2), 0.06), ph = clamp(h * 0.14, Math.min(0.008, h * 0.25), 0.055);
  const ay = l.fy ? y + ph : y, ah = h - ph, py = l.fy ? y : y + h - ph, aw = (w - dw) / 2;
  return { arrays: [[x, ay, aw, ah], [x + aw + dw, ay, aw, ah]] as R[], dec: [x + aw, ay, dw, ah] as R, peri: [x, py, w, ph] as R, ctl: [x + aw, py, dw, ph] as R };
}

/** SRAM macros tiling r, about `size` mm each, every other row's sense amps facing its neighbour's, as a memory compiler lays them out. */
function macros(r: R, seed: number, out: Leaf[], size: P = [0.56, 0.4]) {
  const [x, y, w, h] = r, g = Math.min(0.03, w * 0.05, h * 0.05);
  const cols = Math.max(1, Math.round(w / size[0])), rows = Math.max(1, Math.round(h / size[1]));
  const mw = (w - g * (cols - 1)) / cols, mh = (h - g * (rows - 1)) / rows;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) out.push({ k: 'sram', r: [x + i * (mw + g), y + j * (mh + g), mw, mh], seed, fy: j % 2 === 1 });
}

/** A grid of processing elements (a tensor unit, an NPU's MAC array): each a frame, its multiplier array, its registers and its logic. */
function peGrid(r: R, cols: number, rows: number, seed: number, out: Leaf[]) {
  const [x, y, w, h] = r, pw = w / cols, ph = h / rows, d = Math.min(pw, ph) * 0.05;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const q: R = [x + i * pw + d, y + j * ph + d, pw - 2 * d, ph - 2 * d];
    const regs: R = [q[0] + q[2] * 0.06, q[1] + q[3] * 0.08, q[2] * 0.88, q[3] * 0.2];
    const mac: R = [q[0] + q[2] * 0.52, q[1] + q[3] * 0.4, q[2] * 0.4, q[3] * 0.5];
    out.push({ k: 'pe', r: q, mac }, { k: 'sram', r: regs, seed, fy: false }, { k: 'logic', r: q, seed: seed + i * 7 + j * 13, holes: [regs, mac] });
  }
}

/** A core's parts: its register file across one edge, its L1 in a corner, its tensor unit in the other, logic between, mirrored as its neighbours are. */
function coreLeaves(r: R, seed: number, fx: boolean, fy: boolean, out: Leaf[]): Record<'rf' | 'l1' | 'tc', R> {
  const [x, y, w, h] = r, g = Math.max(0.012, Math.min(w, h) * 0.03);
  const X = (u: number, uw: number) => (fx ? x + w - u - uw : x + u), Y = (v: number, vh: number) => (fy ? y + h - v - vh : y + v);
  const rfH = h * 0.22, n = 4, mw = (w - g * (n + 1)) / n;
  for (let i = 0; i < n; i++) out.push({ k: 'sram', r: [X(g + i * (mw + g), mw), Y(g, rfH), mw, rfH], seed, fy });
  const bh = h * 0.3, l1w = w * 0.4, tcw = w - l1w - 3 * g;
  const rf: R = [X(g, w - 2 * g), Y(g, rfH), w - 2 * g, rfH], l1: R = [X(g, l1w), Y(h - g - bh, bh), l1w, bh], tc: R = [X(2 * g + l1w, tcw), Y(h - g - bh, bh), tcw, bh];
  macros(l1, seed + 1, out, [l1w / 2, bh]);
  peGrid(tc, 4, 2, seed + 2, out);
  out.push({ k: 'logic', r, seed, holes: [rf, l1, tc].map((q) => shrink(q, -g / 2)) });
  return { rf, l1, tc };
}

/** A PHY's slices, stacked along the die edge it sits on: each from the edge inward its drivers, its decoupling capacitors, its serialiser's logic. */
function phyLeaves(r: R, seed: number, edge: 'l' | 'r' | 't' | 'b', out: Leaf[]) {
  const [x, y, w, h] = r, across = edge === 'l' || edge === 'r', along = across ? h : w, depth = across ? w : h;
  const n = Math.max(1, Math.round(along / 0.34)), pitch = along / n;
  for (let i = 0; i < n; i++) {
    const a0 = i * pitch + pitch * 0.05, a1 = (i + 1) * pitch - pitch * 0.05;
    // (the band between depth fractions f0..f1 from the die edge, along a0..a1)
    const band = (f0: number, f1: number): R => {
      const d0 = depth * f0, d1 = depth * f1;
      if (edge === 'l') return [x + d0, y + a0, d1 - d0, a1 - a0];
      if (edge === 'r') return [x + w - d1, y + a0, d1 - d0, a1 - a0];
      if (edge === 't') return [x + a0, y + d0, a1 - a0, d1 - d0];
      return [x + a0, y + h - d1, a1 - a0, d1 - d0];
    };
    out.push({ k: 'phy', r: band(0, 1), drv: band(0.06, 0.36), cap: band(0.42, 0.64), across });
    out.push({ k: 'logic', r: band(0.69, 0.97), seed: seed + i, holes: [] });
  }
}

/** An analog block: its parts packed in shelves (an inductor first, where there is room), each in its guard ring. */
function analogLeaf(r: R, seed: number): Leaf {
  const rnd = mulberry32(seed), [x, y, w, h] = r, m = Math.min(0.06, Math.min(w, h) * 0.06), items: { r: R; type: 'ind' | 'cap' | 'fet' | 'res' }[] = [];
  let cx = x + m, cy = y + m, shelf = 0;
  for (let i = 0; i < 40; i++) {
    const s = clamp(Math.min(w, h) * (0.3 + rnd() * 0.36), 0.08, 1.1), pick = rnd();
    const type = !items.length && s >= 0.3 ? 'ind' : pick < 0.34 ? 'cap' : pick < 0.74 ? 'fet' : 'res';
    const [iw, ih] = type === 'ind' ? [s, s] : type === 'cap' ? [s, s * 0.7] : type === 'fet' ? [s * 0.9, s * 0.5] : [s * 0.5, s * 0.8];
    if (cx + iw > x + w - m) { cx = x + m; cy += shelf + m; shelf = 0; }
    if (cy + ih > y + h - m || cx + iw > x + w - m) continue;
    items.push({ r: [cx, cy, iw, ih], type });
    cx += iw + m; shelf = Math.max(shelf, ih);
  }
  return { k: 'analog', r, items };
}

/** A block of logic: its rows of cells, with a few buffer macros along its long edge where it is big enough to hold them. */
function logicLeaves(r: R, seed: number, out: Leaf[]) {
  const [x, y, w, h] = r, holes: R[] = [];
  if (w * h >= 1.2 && Math.min(w, h) >= 0.5) {
    const wide = w >= h, long = wide ? w : h, short = wide ? h : w, band = short * 0.32, n = Math.max(1, Math.floor(long / 1.1));
    for (let i = 0; i < n; i++) {
      const a = (i + 0.25) * (long / n), len = Math.min(0.62, (long / n) * 0.55);
      const q: R = wide ? [x + a, y + short * 0.06, len, band] : [x + short * 0.06, y + a, band, len];
      holes.push(shrink(q, -0.02));
      macros(q, seed + 3, out, wide ? [len, band] : [band, len]);
    }
  }
  out.push({ k: 'logic', r, seed, holes });
}

/** Partitions of a logic block (the placer's regions, a patchwork of densities on a die photo): split along the longer side until each is under ~target mm. */
function partitions(r: R, target: number, rnd: () => number, out: R[]) {
  const [x, y, w, h] = r;
  if (Math.max(w, h) <= target * 1.3 || out.length > 400) { out.push(r); return; }
  const f = 0.36 + rnd() * 0.28;
  if (w >= h) { partitions([x, y, w * f, h], target, rnd, out); partitions([x + w * f, y, w * (1 - f), h], target, rnd, out); }
  else { partitions([x, y, w, h * f], target, rnd, out); partitions([x, y + h * f, w, h * (1 - f)], target, rnd, out); }
}

/** [a, b] less the spans in `cuts`, as sorted spans. */
function minus([a, b]: P, cuts: P[]): P[] {
  let spans: P[] = [[a, b]];
  for (const [c0, c1] of cuts) {
    const next: P[] = [];
    for (const [s0, s1] of spans) {
      if (c1 <= s0 || c0 >= s1) { next.push([s0, s1]); continue; }
      if (c0 > s0) next.push([s0, c0]);
      if (c1 < s1) next.push([c1, s1]);
    }
    spans = next;
  }
  return spans.filter(([s0, s1]) => s1 - s0 > 1e-6);
}

/** A die's looks, in the order they are painted (the I/O ring's, the straps' and the bumps' scale with their own pitches). */
function dieLooks(io: number, strap: number, bump: number): [string, Look][] {
  // (as a die shot reads: SRAM bright and fine, logic dark and dense, a PHY's drivers dark between bright
  // capacitor arrays, analog near black round its bright coil, the pads brightest)
  return [
    ['ring', { fill: 0.1 }],
    ['logic', { fill: 0.12 }],
    ['partA', { fill: 0.095, lod: [0.6, 2, 6] }],
    ['partB', { fill: 0.165, lod: [0.6, 2, 6] }],
    ['ana', { fill: 0.045 }],
    ['drv', { fill: 0.04 }],
    ['caps', { fill: 0.44 }],
    ['peri', { fill: 0.17 }],
    ['arr', { fill: 0.52 }],
    ['ctl', { fill: 0.07 }],
    ['periS', { fill: 0.17, lod: [0.04, 1.5, 4] }],
    ['arrS', { fill: 0.46, lod: [0.04, 1.5, 4] }],
    ['mac', { fill: 0.035, lod: [0.12, 2, 5] }],
    ['cellA', { fill: 0.085, lod: [ROW, 7, 14], level: 'fine' }],
    ['cellB', { fill: 0.21, lod: [ROW, 7, 14], level: 'fine' }],
    ['filler', { fill: 0.145, lod: [ROW, 7, 14], level: 'fine' }],
    ['wl', { line: 0.4, px: 1, lod: [WL, 3, 6], level: 'fine' }],
    ['bl', { line: 0.44, px: 1, lod: [BL, 3, 6], level: 'fine' }],
    ['dec', { line: 0.3, px: 1, lod: [WL, 3, 6], level: 'fine' }],
    ['sa', { line: 0.3, px: 1, lod: [BL, 3, 6], level: 'fine' }],
    ['finger', { line: 0.42, px: 1, lod: [FINGER, 3, 6], level: 'fine' }],
    ['gate', { line: 0.42, px: 1, lod: [SLOT, 3, 6], level: 'deep' }],
    ['pin', { fill: 0.62, lod: [SLOT, 3.5, 7], level: 'deep' }],
    ['macGrid', { line: 0.2, px: 1, lod: [0.01, 3, 6], level: 'deep' }],
    ['rail', { line: 0.34, px: 1, lod: [ROW, 3.5, 8], level: 'mid' }],
    ['capGrid', { line: 0.2, px: 1, lod: [0.03, 3, 7], level: 'mid' }],
    ['dummy', { fill: 0.17, lod: [0.045, 3, 7], level: 'mid' }],
    ['sub', { line: 0.34, px: 1, lod: [0.13, 4, 9] }],
    ['wlg', { line: 0.42, px: 1, lod: [8 * WL, 4, 9] }],
    ['partEdge', { line: 0.2, px: 1, lod: [0.6, 8, 20] }],
    ['peEdge', { line: 0.34, px: 1, lod: [0.12, 3, 7] }],
    ['slice', { line: 0.3, px: 1, lod: [0.3, 3, 7] }],
    ['guard', { line: 0.46, px: 1, lod: [0.3, 4, 9] }],
    ['coil', { line: 0.72, px: 1.6, lod: [0.4, 3, 7] }],
    ['meander', { line: 0.5, px: 1, lod: [0.2, 4, 9] }],
    ['ioCell', { line: 0.24, px: 1, lod: [io, 3, 7] }],
    ['ioDev', { fill: 0.28, lod: [io, 5, 10] }],
    ['ioPad', { fill: 0.62, lod: [io, 2.5, 6] }],
    ['ioGroup', { line: 0.38, px: 1, lod: [8 * io, 3, 7] }],
    ['tileEdge', { line: 0.26, px: 1, lod: [1, 8, 20] }],
    ['edge', { line: 0.5, px: 2 }],
    ['strap', { fill: 1, a: 0.035, lod: [strap, 6, 14] }],
    ['strapEdge', { line: 1, px: 1, a: 0.06, lod: [strap, 6, 14] }],
    ['bump', { line: 0.62, px: 1.2, a: 0.55, lod: [bump, 8, 16], level: 'mid' }],
    ['seal', { line: 0.78, px: 2.5 }],
    ['seal2', { line: 0.5, px: 1.2, lod: [0.04, 2, 4] }],
  ];
}

/** The band's axis on screen: from the frame's upper left to its lower right, its crest a third of the way. */
const SHEEN_A: P = [-120, 160], SHEEN_B: P = [W + 120, H - 380];
/** The band's gradient for a context at a strength, made once (a gradient made each frame is slow to fill). */
const SHEENS = new WeakMap<object, Map<number, CanvasGradient>>();
function bandOf(c: CanvasRenderingContext2D, k: number) {
  let byK = SHEENS.get(c);
  if (!byK) { byK = new Map(); SHEENS.set(c, byK); }
  const key = Math.round(k * 100) / 100;
  let g = byK.get(key);
  if (!g) {
    g = c.createLinearGradient(SHEEN_A[0], SHEEN_A[1], SHEEN_B[0], SHEEN_B[1]);
    g.addColorStop(0, rgba('acid', 0));
    g.addColorStop(0.14, rgba('acid', 0.09 * key));
    g.addColorStop(0.25, rgba('bone', 0.12 * key));
    g.addColorStop(0.34, rgba('bone', 0.23 * key));
    g.addColorStop(0.42, rgba('ash', 0.08 * key));
    g.addColorStop(0.56, rgba('ash', 0));
    g.addColorStop(0.6, rgba('ink', 0));
    g.addColorStop(1, rgba('ink', 0.35 * key));
    byK.set(key, g);
  }
  return g;
}

/**
 * The light across a polished face, in screen px (so the face slides under it as the camera moves): a broad
 * raking band lifting what it crosses, a faint thin-film fringe along its edge, the far side falling off, and
 * a die's top-metal straps catching the light where the band crosses them (`strap`: their look's share at this
 * zoom). `c` holds the face's own transform (its units: the die's mm, the board's), `size` its extent in them.
 */
function sheen(c: CanvasRenderingContext2D, size: P, geos: Geo[], strap: number, k: number) {
  const m = c.getTransform(), det = m.a * m.d - m.b * m.c;
  if (!det || k <= 0) return;
  const [W0, H0] = size, A = screenOf(c, [0, 0]), B = screenOf(c, [W0, H0]);
  const x0 = Math.max(0, Math.min(A[0], B[0])), y0 = Math.max(0, Math.min(A[1], B[1])), x1 = Math.min(W, Math.max(A[0], B[0])), y1 = Math.min(H, Math.max(A[1], B[1]));
  if (x1 <= x0 || y1 <= y0) return;
  inScreen(c, () => { c.fillStyle = bandOf(c, k); c.fillRect(x0, y0, x1 - x0, y1 - y0); });
  if (strap <= 0.004) return;
  // (the straps' edges again, brighter, inside two strips across the band's crest: the light catching them)
  const back = (sx: number, sy: number): P => [(m.d * (sx - m.e) - m.c * (sy - m.f)) / det, (m.a * (sy - m.f) - m.b * (sx - m.e)) / det];
  const ax = SHEEN_B[0] - SHEEN_A[0], ay = SHEEN_B[1] - SHEEN_A[1], nx = -ay * 3, ny = ax * 3;
  const strip = (u0: number, u1: number) => {
    const p0: P = [SHEEN_A[0] + ax * u0, SHEEN_A[1] + ay * u0], p1: P = [SHEEN_A[0] + ax * u1, SHEEN_A[1] + ay * u1];
    return [back(p0[0] - nx, p0[1] - ny), back(p0[0] + nx, p0[1] + ny), back(p1[0] + nx, p1[1] + ny), back(p1[0] - nx, p1[1] - ny)];
  };
  const base = c.globalAlpha;
  c.lineWidth = 1 / Math.sqrt(Math.abs(det));
  for (const [u0, u1, a] of [[0.25, 0.47, 0.07], [0.31, 0.41, 0.08]] as const) {
    c.save();
    c.beginPath();
    strip(u0, u1).forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
    c.clip();
    c.globalAlpha = base * strap;
    c.strokeStyle = rgba('bone', a * k);
    for (const g of geos) { const e = g.paths.get('strapEdge'); if (e) c.stroke(e); }
    c.restore();
  }
}

/** A lit block (ChipDie.light). */
export interface ChipLitOpts {
  /** When it goes dark again (0.3 s); default it stays lit. */
  until?: number;
}

/**
 * A die drawn as its floorplan, to scale: the blocks a scene names, each with its circuit's own texture, the
 * I/O ring of cells and pads, the seal ring with its cut corners, the power straps over it, and the finer
 * levels (standard-cell rows, cells, poly gates and pins; bit-cell wordlines and bitlines with their decoder
 * and sense-amp ticks; driver fingers; capacitor cells; dummy fill) drawn as the camera closes in. Every mm of
 * it is `scale` sheet px from `at`, so its dimension is its real size.
 */
export class ChipDie {
  /** Its size, mm. */
  readonly size: [number, number];
  readonly at: [number, number];
  readonly scale: number;
  readonly on: CircuitSurface;
  private seed: number;
  private ring: number;
  private pitch: number;
  private strap: number;
  private bump: number;
  private leaves: Leaf[] = [];
  private index = new Map<number, number[]>();
  private blocks = new Map<string, R>();
  private bins: Bins;
  private looks: [string, Look][];
  private tiles = new Map<string, Geo>();
  private stamp = 0;
  private seenAt = new Uint32Array(0);
  private lenses = new Map<string, HTMLCanvasElement>();

  constructor(o: ChipDieOpts) {
    const w = finite(o.size?.[0], o.size?.[1]) && o.size[0] > 0 && o.size[1] > 0 ? o.size : ([1, 1] as [number, number]);
    this.size = [w[0], w[1]];
    this.at = finite(o.at?.[0], o.at?.[1]) ? [o.at[0], o.at[1]] : [0, 0];
    this.scale = Number.isFinite(o.scale) && o.scale > 0 ? o.scale : 1;
    this.on = o.on ?? 'ink';
    this.seed = Math.floor(o.seed ?? 1);
    this.ring = clamp(o.ring ?? 0.32, 0.05, Math.min(...this.size) / 6);
    this.pitch = clamp(o.pitch ?? 0.09, 0.02, 1);
    this.strap = o.straps === false ? 0 : typeof o.straps === 'number' && o.straps > 0 ? o.straps : 0.42;
    this.bump = o.bumps === true ? 0.18 : typeof o.bumps === 'number' && o.bumps > 0 ? o.bumps : 0;
    this.looks = dieLooks(this.pitch, this.strap || 1, this.bump || 1);
    this.bins = new Bins([0, 0, this.size[0], this.size[1]], 6);
    this.build(Array.isArray(o.blocks) ? o.blocks : []);
  }

  /** The die's rect on the sheet (px). */
  get rect(): R { return [this.at[0], this.at[1], this.size[0] * this.scale, this.size[1] * this.scale]; }

  /** A die point (mm) on the sheet (px). */
  toSheet([x, y]: P): P { return [this.at[0] + x * this.scale, this.at[1] + y * this.scale]; }

  /** The ids it knows: each block's, each tile's (id:i) and each core tile's parts (id:i/rf, /l1, /tc). */
  get ids() { return [...this.blocks.keys()]; }

  /** A block's rect on the sheet (px), or null for an id the die does not have. */
  block(id: string): R | null {
    const r = this.blocks.get(id);
    return r ? [this.at[0] + r[0] * this.scale, this.at[1] + r[1] * this.scale, r[2] * this.scale, r[3] * this.scale] : null;
  }

  /** A point at fractions [fx, fy] of a block (default its middle) on the sheet, or null. */
  point(id: string, [fx, fy]: P = [0.5, 0.5]): P | null {
    const r = this.block(id);
    return r ? [r[0] + r[2] * fx, r[1] + r[3] * fy] : null;
  }

  /** The centre of the I/O pad nearest `at` (0..1) along a side, on the sheet: where a signal from off the die comes in. */
  pad(side: 'top' | 'bottom' | 'left' | 'right', at = 0.5): P {
    const cells = this.ioSide(side === 'top' ? 't' : side === 'bottom' ? 'b' : side === 'left' ? 'l' : 'r');
    if (!cells.length) return this.toSheet([this.size[0] / 2, this.size[1] / 2]);
    const q = cells[clamp(Math.round(clamp(at) * (cells.length - 1)), 0, cells.length - 1)]!.pad;
    return this.toSheet([q[0] + q[2] / 2, q[1] + q[3] / 2]);
  }

  /**
   * A data path across the die through `stops` (block ids, at their middles, or sheet points such as pad()),
   * at 0/45/90 degrees (octilinear: `first` 'v' runs down first), its corners cut by `chamfer` mm (default
   * 0.3). Sheet px: run a signal down it with circuitSignal. An id the die does not have is left out.
   */
  route(stops: (string | P)[], o: { first?: 'h' | 'v'; chamfer?: number } = {}): P[] {
    const pts = stops.map((s) => (typeof s === 'string' ? this.point(s) : s)).filter((p): p is P => !!p && finite(p[0], p[1]));
    return octilinear(pts, { first: o.first, chamfer: (o.chamfer ?? 0.3) * this.scale });
  }

  /** Sets the die's own transform (mm) on c. */
  private place(c: CanvasRenderingContext2D) {
    c.translate(this.at[0], this.at[1]);
    c.scale(this.scale, this.scale);
  }

  /** The I/O ring's cells along a side, each with its pad. */
  private ioSide(side: 't' | 'b' | 'l' | 'r') {
    const [W0, H0] = this.size, rw = this.ring, p = this.pitch, horiz = side === 't' || side === 'b';
    const len = horiz ? W0 : H0, from = SEAL + rw, span = len - 2 * from, n = Math.max(0, Math.floor(span / p)), off = from + (span - n * p) / 2;
    const ps = Math.min(0.62 * p, 0.42 * rw), out: { cell: R; pad: R; dev: R[] }[] = [];
    for (let i = 0; i < n; i++) {
      const a = off + i * p;
      // (across the band, from its outer edge inward: d0..d1 of the ring's width)
      const at = (d0: number, d1: number, wide: number): R => {
        const s0 = rw * d0, s1 = rw * d1, c0 = a + (p - wide) / 2;
        if (side === 't') return [c0, SEAL + s0, wide, s1 - s0];
        if (side === 'b') return [c0, H0 - SEAL - s1, wide, s1 - s0];
        if (side === 'l') return [SEAL + s0, c0, s1 - s0, wide];
        return [W0 - SEAL - s1, c0, s1 - s0, wide];
      };
      out.push({ cell: at(0, 1, p), pad: at(0.08, 0.08 + ps / rw, ps), dev: [at(0.52, 0.68, p * 0.7), at(0.74, 0.92, p * 0.7)] });
    }
    return out;
  }

  /** The blocks as leaves, the leaf index and the binned geometry built once. */
  private build(blocks: ChipBlock[]) {
    const [W0, H0] = this.size, edgeOf = ([x, y, w, h]: R): 'l' | 'r' | 't' | 'b' => {
      const d = { l: x, r: W0 - (x + w), t: y, b: H0 - (y + h) };
      return (Object.keys(d) as ('l' | 'r' | 't' | 'b')[]).reduce((a, b) => (d[b] < d[a] ? b : a), 'l');
    };
    const keepOut: R[] = [];
    blocks.forEach((b, bi) => {
      if (!b || !b.id || !Array.isArray(b.rect) || !finite(...b.rect) || !(b.rect[2] > 0 && b.rect[3] > 0)) {
        console.warn(`ChipDie: block ${b?.id ? `'${b.id}'` : bi} needs an id and a rect [x, y, w, h] in mm with a size: left out`);
        return;
      }
      const seed = Math.floor(hash(this.seed, bi) * 1e6);
      const r: R = [b.rect[0], b.rect[1], b.rect[2], b.rect[3]];
      this.blocks.set(b.id, r);
      if (b.kind === 'analog' || b.kind === 'phy') keepOut.push(r);
      const [cols, rows] = b.repeat && finite(...b.repeat) ? [Math.max(1, Math.round(b.repeat[0])), Math.max(1, Math.round(b.repeat[1]))] : [1, 1];
      const g = cols * rows > 1 ? clamp(b.gap ?? 0.06, 0, Math.min(r[2] / cols, r[3] / rows) * 0.3) : 0;
      const tw = (r[2] - g * (cols - 1)) / cols, th = (r[3] - g * (rows - 1)) / rows;
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const q: R = cols * rows > 1 ? [r[0] + i * (tw + g), r[1] + j * (th + g), tw, th] : r, id = `${b.id}:${j * cols + i}`;
        if (cols * rows > 1) this.blocks.set(id, q);
        const before = this.leaves.length;
        if (b.kind === 'core') {
          const parts = coreLeaves(q, seed, i % 2 === 1, j % 2 === 1, this.leaves);
          for (const [k, pr] of Object.entries(parts)) this.blocks.set(`${cols * rows > 1 ? id : b.id}/${k}`, pr);
        } else if (b.kind === 'sram') {
          if (q[3] >= 1.6) {
            const sp = Math.min(0.24, q[3] * 0.1), hh = (q[3] - sp) / 2 - 0.03;
            macros([q[0], q[1], q[2], hh], seed, this.leaves);
            this.leaves.push({ k: 'logic', r: [q[0], q[1] + hh + 0.03, q[2], sp], seed, holes: [] });
            macros([q[0], q[1] + hh + sp + 0.06, q[2], hh], seed, this.leaves);
          } else macros(q, seed, this.leaves);
        } else if (b.kind === 'npu') {
          const top = q[3] * 0.16, left = q[2] * 0.12;
          macros([q[0], q[1], q[2], top - 0.03], seed, this.leaves, [0.5, top - 0.03]);
          macros([q[0], q[1] + top, left - 0.03, q[3] - top], seed + 1, this.leaves, [left - 0.03, 0.4]);
          const rest: R = [q[0] + left, q[1] + top, q[2] - left, q[3] - top];
          peGrid(rest, Math.max(1, Math.round(rest[2] / 0.2)), Math.max(1, Math.round(rest[3] / 0.2)), seed + 2, this.leaves);
        } else if (b.kind === 'phy') phyLeaves(q, seed, edgeOf(q), this.leaves);
        else if (b.kind === 'analog') this.leaves.push(analogLeaf(q, seed));
        else logicLeaves(q, seed, this.leaves);
        if (this.leaves.length === before) this.leaves.push({ k: 'logic', r: q, seed, holes: [] });
      }
    });
    this.seenAt = new Uint32Array(this.leaves.length);
    // the leaf index: each leaf in every CELL it meets
    this.leaves.forEach((l, li) => {
      const [x, y, w, h] = l.r;
      for (let j = Math.floor(y / CELL); j <= Math.floor((y + h) / CELL); j++) for (let i = Math.floor(x / CELL); i <= Math.floor((x + w) / CELL); i++) {
        const key = j * 4096 + i, list = this.index.get(key);
        if (list) list.push(li); else this.index.set(key, [li]);
      }
    });
    this.coarse(blocks, keepOut);
  }

  /** The geometry built once: every leaf's own, the blocks' outlines, the ring, the seal and the straps. */
  private coarse(blocks: ChipBlock[], keepOut: R[]) {
    const [W0, H0] = this.size, rnd = mulberry32(this.seed * 31 + 7);
    for (const l of this.leaves) {
      const g = this.bins.at(boxOf(l.r)), [x, y, w, h] = l.r;
      if (l.k === 'logic') {
        g.rect('logic', l.r);
        if (Math.min(w, h) >= 0.3) {
          const parts: R[] = [];
          partitions(l.r, 0.62, rnd, parts);
          for (const p of parts) {
            const v = rnd();
            if (v < 0.36) g.rect('partA', p); else if (v < 0.72) g.rect('partB', p);
            g.rect('partEdge', p);
          }
        }
      } else if (l.k === 'sram') {
        const s = sramParts(l), small = w < 0.12 || h < 0.06;
        g.rect(small ? 'periS' : 'peri', l.r);
        for (const a of s.arrays) {
          g.rect(small ? 'arrS' : 'arr', a);
          if (small) continue;
          const nx = Math.max(1, Math.round(a[2] / 0.13)), ny = Math.max(1, Math.round(a[3] / 0.13));
          for (let i = 1; i < nx; i++) g.line('sub', [a[0] + (a[2] * i) / nx, a[1]], [a[0] + (a[2] * i) / nx, a[1] + a[3]]);
          for (let j = 1; j < ny; j++) g.line('sub', [a[0], a[1] + (a[3] * j) / ny], [a[0] + a[2], a[1] + (a[3] * j) / ny]);
          for (let yy = a[1] + 8 * WL; yy < a[1] + a[3] - 1e-6; yy += 8 * WL) g.line('wlg', [a[0], yy], [a[0] + a[2], yy]);
        }
        if (!small) g.rect('ctl', s.ctl);
      } else if (l.k === 'pe') {
        g.rect('peEdge', l.r);
        g.rect('mac', l.mac);
      } else if (l.k === 'phy') {
        g.rect('drv', l.drv);
        g.rect('caps', l.cap);
        g.rect('guard', shrink(l.drv, -0.012)); g.rect('guard', shrink(l.drv, -0.026));
        g.rect('slice', l.r);
      } else {
        g.rect('ana', l.r);
        for (const it of l.items) {
          g.rect('guard', shrink(it.r, -0.014)); g.rect('guard', shrink(it.r, -0.03));
          if (it.type === 'ind') this.coil(g, it.r);
          else if (it.type === 'cap') g.rect('caps', it.r);
          else if (it.type === 'fet') g.rect('drv', it.r);
          else {
            const [ix, iy, iw, ih] = it.r, n = Math.max(3, Math.round(iw / 0.035)), pts: P[] = [];
            for (let k = 0; k <= n; k++) { const xx = ix + (iw * k) / n; pts.push([xx, k % 2 ? iy + ih * 0.06 : iy + ih * 0.94], [xx, k % 2 ? iy + ih * 0.94 : iy + ih * 0.06]); }
            g.poly('meander', pts);
          }
        }
      }
    }
    // each block's outline, each tile's
    for (const b of blocks) {
      const r = this.blocks.get(b?.id);
      if (!r) continue;
      this.bins.at(boxOf(r)).rect('edge', r);
      const cols = b.repeat ? Math.max(1, Math.round(b.repeat[0])) : 1, rows = b.repeat ? Math.max(1, Math.round(b.repeat[1])) : 1;
      if (cols * rows > 1) for (let i = 0; i < cols * rows; i++) { const q = this.blocks.get(`${b.id}:${i}`); if (q) this.bins.at(boxOf(q)).rect('tileEdge', q); }
    }
    // the I/O ring: its band, its cells with their pads and ESD devices, a group line every eighth cell, the corner cells
    const rw = this.ring;
    for (const side of ['t', 'b', 'l', 'r'] as const) {
      const band: R = side === 't' ? [SEAL, SEAL, W0 - 2 * SEAL, rw] : side === 'b' ? [SEAL, H0 - SEAL - rw, W0 - 2 * SEAL, rw] : side === 'l' ? [SEAL, SEAL + rw, rw, H0 - 2 * (SEAL + rw)] : [W0 - SEAL - rw, SEAL + rw, rw, H0 - 2 * (SEAL + rw)];
      this.bins.at(boxOf(band)).rect('ring', band);
      this.ioSide(side).forEach(({ cell, pad, dev }, i) => {
        const g = this.bins.at(boxOf(cell));
        const [a, b]: [P, P] = side === 't' || side === 'b' ? [[cell[0], cell[1]], [cell[0], cell[1] + cell[3]]] : [[cell[0], cell[1]], [cell[0] + cell[2], cell[1]]];
        g.line(i % 8 === 0 ? 'ioGroup' : 'ioCell', a, b);
        g.rect('ioPad', pad);
        for (const d of dev) g.rect('ioDev', d);
      });
    }
    for (const [cx, cy] of [[SEAL, SEAL], [W0 - SEAL - rw, SEAL], [SEAL, H0 - SEAL - rw], [W0 - SEAL - rw, H0 - SEAL - rw]] as P[]) {
      const g = this.bins.at([cx, cy, cx + rw, cy + rw]);
      g.rect('drv', shrink([cx, cy, rw, rw], rw * 0.12));
      g.line('ioGroup', [cx + rw * 0.12, cy + rw * 0.12], [cx + rw * 0.88, cy + rw * 0.88]);
    }
    // the seal ring: two rings round the die, their corners cut at 45 degrees
    const sealRing = (d: number, cut: number): P[] => [[d + cut, d], [W0 - d - cut, d], [W0 - d, d + cut], [W0 - d, H0 - d - cut], [W0 - d - cut, H0 - d], [d + cut, H0 - d], [d, H0 - d - cut], [d, d + cut]];
    this.bins.at([0, 0, W0, H0]).poly('seal', sealRing(SEAL * 0.3, 0.16), true);
    this.bins.at([0, 0, W0, H0]).poly('seal2', sealRing(SEAL * 0.7, 0.12), true);
    // the power straps: pairs of wide top-metal lines across the core, not over the analog blocks and PHYs, in 2 mm pieces so they bin by place
    if (this.strap > 0) {
      const p = this.strap, x0 = SEAL + rw + 0.04, x1 = W0 - x0, y0 = x0, y1 = H0 - x0, sw = Math.min(0.026, p * 0.07);
      const run = (vert: boolean, at: number) => {
        const cuts = keepOut.filter((k) => (vert ? at > k[0] - sw * 2 && at < k[0] + k[2] + sw * 2 : at > k[1] - sw * 2 && at < k[1] + k[3] + sw * 2)).map((k): P => (vert ? [k[1] - 0.03, k[1] + k[3] + 0.03] : [k[0] - 0.03, k[0] + k[2] + 0.03]));
        for (const [s0, s1] of minus(vert ? [y0, y1] : [x0, x1], cuts)) for (let s = s0; s < s1 - 1e-6; s += 2) {
          const e = Math.min(s1, s + 2);
          for (const off of [-sw * 1.6, sw * 0.6]) {
            const r: R = vert ? [at + off, s, sw, e - s] : [s, at + off, e - s, sw], g = this.bins.at(boxOf(r));
            g.rect('strap', r);
            if (vert) { g.line('strapEdge', [r[0], s], [r[0], e]); g.line('strapEdge', [r[0] + sw, s], [r[0] + sw, e]); }
            else { g.line('strapEdge', [s, r[1]], [e, r[1]]); g.line('strapEdge', [s, r[1] + sw], [e, r[1] + sw]); }
          }
        }
      };
      for (let x = x0 + p / 2; x < x1; x += p) run(true, x);
      for (let y = y0 + p * 0.75; y < y1; y += p) run(false, y);
    }
  }

  /** An inductor: an octagonal spiral of a metal track (two lines, its edges), 3.5 turns in. */
  private coil(g: Geo, [x, y, w, h]: R) {
    const cx = x + w / 2, cy = y + h / 2, R0 = Math.min(w, h) * 0.44, n = 28;
    for (const side of [-1, 1]) {
      const pts: P[] = [];
      for (let i = 0; i <= n; i++) {
        const a = Math.PI / 8 + (i * Math.PI) / 4, rr = (R0 * (1 - (0.55 * i) / n) + side * R0 * 0.035) / Math.cos(Math.PI / 8);
        pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
      }
      g.poly('coil', pts);
    }
    // the underpass from the centre out, and the two terminals
    g.line('coil', [cx + R0 * 0.4, cy], [x + w, cy]);
    g.rect('drv', [x + w - R0 * 0.12, cy - R0 * 0.08, R0 * 0.12, R0 * 0.16]);
  }

  /** The leaves meeting a box (each once). */
  private leavesIn(b: Box): Leaf[] {
    this.stamp = (this.stamp + 1) >>> 0 || 1;
    const out: Leaf[] = [];
    for (let j = Math.floor(b[1] / CELL); j <= Math.floor(b[3] / CELL); j++) for (let i = Math.floor(b[0] / CELL); i <= Math.floor(b[2] / CELL); i++) {
      for (const li of this.index.get(j * 4096 + i) ?? []) {
        if (this.seenAt[li] === this.stamp) continue;
        this.seenAt[li] = this.stamp;
        const l = this.leaves[li]!;
        if (meets(boxOf(l.r), b)) out.push(l);
      }
    }
    return out;
  }

  /** The tiles of a level the view needs (built the first time they are seen, kept for later frames, the oldest let go past a bound). */
  private tilesIn(level: Level, view: Box): Geo[] {
    const s = TILE[level], [W0, H0] = this.size, out: Geo[] = [];
    // (a tile holds what starts in it, so look one step back for cells running in from the left)
    const i0 = Math.max(0, Math.floor((view[0] - 0.3) / s)), i1 = Math.min(Math.ceil(W0 / s) - 1, Math.floor(view[2] / s));
    const j0 = Math.max(0, Math.floor((view[1] - 0.1) / s)), j1 = Math.min(Math.ceil(H0 / s) - 1, Math.floor(view[3] / s));
    const bound = level === 'mid' ? 260 : level === 'fine' ? 420 : 640;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const key = `${level}:${i}:${j}`;
      let g = this.tiles.get(key);
      if (g) { this.tiles.delete(key); this.tiles.set(key, g); }
      else {
        g = this.tile(level, [i * s, j * s, (i + 1) * s, (j + 1) * s]);
        this.tiles.set(key, g);
        if (this.tiles.size > bound * 3) for (const k of this.tiles.keys()) { this.tiles.delete(k); if (this.tiles.size <= bound * 2) break; }
      }
      if (meets(g.box, view)) out.push(g);
    }
    return out;
  }

  /** One tile's geometry: what of each leaf starts inside it (rows by their top, cells by their left edge, lines by their place). */
  private tile(level: Level, T: Box): Geo {
    const g = new Geo();
    const inX = (x: number) => x >= T[0] && x < T[2], inY = (y: number) => y >= T[1] && y < T[3];
    const hline = (key: string, y: number, x0: number, x1: number) => { if (inY(y)) { const a = Math.max(x0, T[0]), b = Math.min(x1, T[2]); if (b > a) g.line(key, [a, y], [b, y]); } };
    const vline = (key: string, x: number, y0: number, y1: number) => { if (inX(x)) { const a = Math.max(y0, T[1]), b = Math.min(y1, T[3]); if (b > a) g.line(key, [x, a], [x, b]); } };
    const grid = (key: string, r: R, p: number) => {
      for (let y = r[1] + p; y < r[1] + r[3] - 1e-9; y += p) hline(key, y, r[0], r[0] + r[2]);
      for (let x = r[0] + p; x < r[0] + r[2] - 1e-9; x += p) vline(key, x, r[1], r[1] + r[3]);
    };
    for (const l of this.leavesIn(T)) {
      if (l.k === 'logic') {
        const [x, y, w, h] = l.r, n = Math.floor(h / ROW);
        const k0 = Math.max(0, Math.floor((T[1] - y) / ROW)), k1 = Math.min(n, Math.ceil((T[3] - y) / ROW));
        for (let k = k0; k <= k1; k++) {
          const ry = y + k * ROW;
          if (level === 'mid') {
            // a rail on every row boundary, cut where a macro sits on it
            for (const [a, b] of minus([x, x + w], l.holes.filter((q) => ry >= q[1] && ry <= q[1] + q[3]).map((q): P => [q[0], q[0] + q[2]]))) hline('rail', ry, a, b);
            continue;
          }
          if (k >= n || !inY(ry)) continue;
          for (const span of minus([x, x + w], l.holes.filter((q) => ry < q[1] + q[3] && ry + ROW > q[1]).map((q): P => [q[0], q[0] + q[2]]))) this.cells(g, l.seed, k, ry, span, T, level);
        }
      } else if (l.k === 'sram' && level === 'fine') {
        const s = sramParts(l);
        for (const a of s.arrays) {
          for (let yy = a[1] + WL / 2; yy < a[1] + a[3]; yy += WL) hline('wl', yy, a[0], a[0] + a[2]);
          for (let xx = a[0] + BL / 2; xx < a[0] + a[2]; xx += BL) vline('bl', xx, a[1], a[1] + a[3]);
        }
        for (let yy = s.dec[1] + WL / 2; yy < s.dec[1] + s.dec[3]; yy += WL) hline('dec', yy, s.dec[0] + s.dec[2] * 0.14, s.dec[0] + s.dec[2] * 0.86);
        for (let xx = s.peri[0] + BL / 2; xx < s.peri[0] + s.peri[2]; xx += BL) if (xx < s.ctl[0] || xx > s.ctl[0] + s.ctl[2]) vline('sa', xx, s.peri[1] + s.peri[3] * 0.14, s.peri[1] + s.peri[3] * 0.86);
      } else if (l.k === 'pe' && level === 'deep') grid('macGrid', l.mac, 0.01);
      else if (l.k === 'phy') {
        if (level === 'mid') grid('capGrid', l.cap, 0.03);
        else if (level === 'fine') {
          const [dx, dy, dw, dh] = l.drv;
          if (l.across) for (let xx = dx + FINGER / 2; xx < dx + dw; xx += FINGER) vline('finger', xx, dy + dh * 0.1, dy + dh * 0.9);
          else for (let yy = dy + FINGER / 2; yy < dy + dh; yy += FINGER) hline('finger', yy, dx + dw * 0.1, dx + dw * 0.9);
        }
      } else if (l.k === 'analog') {
        if (level === 'mid') {
          for (const it of l.items) if (it.type === 'cap') grid('capGrid', it.r, 0.03);
          // dummy fill: small squares on a grid wherever the block has nothing of its own
          const p = 0.045, d = 0.02, [x, y, w, h] = l.r;
          for (let yy = y + p; yy < y + h - p / 2; yy += p) for (let xx = x + p; xx < x + w - p / 2; xx += p) {
            if (!inX(xx) || !inY(yy) || l.items.some((it) => xx > it.r[0] - 0.05 && xx < it.r[0] + it.r[2] + 0.05 && yy > it.r[1] - 0.05 && yy < it.r[1] + it.r[3] + 0.05)) continue;
            g.rect('dummy', [xx - d / 2, yy - d / 2, d, d]);
          }
        } else if (level === 'fine') for (const it of l.items) if (it.type === 'fet') for (let xx = it.r[0] + 0.0075; xx < it.r[0] + it.r[2]; xx += 0.015) vline('finger', xx, it.r[1] + it.r[3] * 0.1, it.r[1] + it.r[3] * 0.9);
      }
    }
    if (level === 'mid' && this.bump > 0) {
      const p = this.bump, m = SEAL + this.ring + p / 2;
      for (let y = m; y < this.size[1] - m + 1e-9; y += p) for (let x = m; x < this.size[0] - m + 1e-9; x += p) if (inX(x) && inY(y)) g.circle('bump', x, y, p * 0.27);
    }
    return g;
  }

  /**
   * One row's cells in a span (fine: their bodies; deep: their poly gates and pins), those that start in the
   * tile: a boundary sits on a poly-pitch slot edge where the seeded hash says so, so every cell is a whole
   * number of gates wide, the same whatever tile draws it.
   */
  private cells(g: Geo, seed: number, k: number, ry: number, [A, B]: P, T: Box, level: Level) {
    const edge = (q: number) => hash(seed, k, q) < 0.26;
    let c0 = A;
    if (A < T[0]) {
      let q = Math.ceil(T[0] / SLOT);
      while (q * SLOT < B && !(q * SLOT > A && edge(q))) q++;
      c0 = q * SLOT;
    }
    while (c0 < B - 1e-9 && c0 < T[2]) {
      let q = Math.floor(c0 / SLOT + 1e-6) + 1;
      while (q * SLOT < B - 1e-9 && !edge(q)) q++;
      const c1 = Math.min(B, q * SLOT), v = hash(seed, k, Math.round(c0 / SLOT), 3), filler = v < 0.07;
      if (level === 'fine') {
        const gap = SLOT * 0.07, key = filler ? 'filler' : v < 0.4 ? 'cellA' : v < 0.72 ? 'cellB' : '';
        if (key) g.rect(key, [c0 + gap, ry + ROW * 0.07, c1 - c0 - 2 * gap, ROW * 0.86]);
      } else if (!filler) {
        for (let s = Math.floor(c0 / SLOT + 1e-6) + 1; s * SLOT < c1 - 1e-9; s++) {
          const x = s * SLOT;
          g.line('gate', [x, ry + ROW * 0.16], [x, ry + ROW * 0.84]);
          if (hash(seed, k, s, 5) < 0.3 && x + SLOT < c1) g.rect('pin', [x + SLOT * 0.32, ry + ROW * 0.38, SLOT * 0.36, ROW * 0.24]);
        }
      }
      c0 = c1;
    }
  }

  /**
   * Draws the die at t (in sheet px, under the scene's camera). `t0` builds it: a wipe down its face on
   * EASE.enterSoft over DUR.build behind a scan line (default: up from the first frame); `alpha` fades it whole;
   * `sheen` (0..1, default 1) is the light raking across its polished face.
   */
  draw(c: CanvasRenderingContext2D, t: number, o: { t0?: number; alpha?: number; sheen?: number } = {}) {
    const t0 = o.t0, built = t0 === undefined ? 1 : EASE.enterSoft(clamp((t - t0) / DUR.build));
    logEnter('die', 'draw', t0, (t0 ?? 0) + DUR.build);
    const alpha = clamp(o.alpha ?? 1);
    if (built <= 0 || alpha <= 0) return;
    c.save();
    this.place(c);
    this.paint(c, viewOf(c, 2), built, alpha, clamp(o.sheen ?? 1));
    c.restore();
  }

  /** The die's face over `view` (die mm, under its own transform), `built` of it down from the top; `dpr` the canvas's device px a screen px (an offscreen lens). */
  private paint(c: CanvasRenderingContext2D, view: Box, built: number, alpha: number, sheenK: number, dpr = 1) {
    const [W0, H0] = this.size;
    if (!meets(view, [0, 0, W0, H0])) return;
    const ppu = unitPx(c) / dpr, T = tonesOf(this.on);
    c.globalAlpha *= alpha;
    if (built < 1) { c.beginPath(); c.rect(-1, -1, W0 + 2, (H0 + 2) * built); c.clip(); }
    const coarse = this.bins.seen(view);
    const need = (lv: Level) => this.looks.some(([, l]) => l.level === lv && lodOf(l, ppu) >= 0.004);
    const tiles: Record<Level, Geo[]> = { mid: need('mid') ? this.tilesIn('mid', view) : [], fine: need('fine') ? this.tilesIn('fine', view) : [], deep: need('deep') ? this.tilesIn('deep', view) : [] };
    c.fillStyle = T.tone(0.06);
    c.fillRect(0, 0, W0, H0);
    const edge = this.looks.find(([n]) => n === 'strapEdge')?.[1];
    paintLooks(c, this.looks, ppu, T, (l) => (l.level ? tiles[l.level] : coarse));
    if (this.on === 'ink' && sheenK > 0) sheen(c, this.size, coarse, edge ? lodOf({ ...edge, a: 1 }, ppu) : 0, sheenK);
    if (built < 1) {
      c.strokeStyle = T.sw.type(0.8); c.lineWidth = 2 / ppu;
      c.beginPath(); c.moveTo(0, H0 * built); c.lineTo(W0, H0 * built); c.stroke();
    }
  }

  /**
   * A loupe over the die on its word: a lens of radius `r` screen px (default 210) centred on screen point `at`,
   * showing block `id` magnified to `fill` of its diameter (default 0.7), so the finer levels it holds resolve
   * inside it; a ring round the block and two lines from it to the lens draw on, the lens opening from 60% of
   * its size on EASE.enterSoft over DUR.hero (its rim never past ~620 px/s) and fading in over DUR.move. `lit`
   * is the block's light's t0 (ChipDie.light): its outline draws round inside the lens too, without the wash,
   * so the lens shows what the block is made of; `until` closes it (0.3 s).
   */
  loupe(c: CanvasRenderingContext2D, t: number, id: string, t0: number | undefined, o: { at: P; r?: number; fill?: number; lit?: number; until?: number }) {
    logEnter('loupe', 'draw', t0, (t0 ?? 0) + DUR.hero, { via: 'loupe', id });
    const blk = this.block(id);
    if (!blk || t0 === undefined || t < t0 || !finite(o.at?.[0], o.at?.[1])) return;
    const gone = o.until === undefined || t < o.until ? 0 : EASE.enterSoft(clamp((t - o.until) / 0.3));
    if (gone >= 1) return;
    const k = EASE.enterSoft(clamp((t - t0) / DUR.hero)), fade = clamp((t - t0) / DUR.move) * (1 - gone);
    const q = [screenOf(c, [blk[0], blk[1]]), screenOf(c, [blk[0] + blk[2], blk[1] + blk[3]])];
    const bc: P = [(q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2], br = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) / 2 + 8;
    const r0 = clamp(o.r ?? 210, 40, 600), fill = clamp(o.fill ?? 0.7, 0.1, 1.4), R = r0 * (0.6 + 0.4 * k), [lx, ly] = o.at, sw = swatch(this.on), T = tonesOf(this.on);
    const glass = this.glass(c, id, blk, r0, fill);
    inScreen(c, () => {
      c.save();
      c.globalAlpha *= fade;
      // the ring round the block, and the two lines from it to the lens (the circles' outer tangents)
      c.strokeStyle = sw.type(0.75); c.lineWidth = 2;
      c.beginPath(); c.arc(bc[0], bc[1], br, 0, Math.PI * 2 * k); c.stroke();
      const dx = lx - bc[0], dy = ly - bc[1], d = Math.hypot(dx, dy);
      if (d > R + br) {
        const ux = dx / d, uy = dy / d, cosA = (br - R) / d, sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
        for (const sgn of [1, -1]) {
          const nx = ux * cosA - sgn * uy * sinA, ny = uy * cosA + sgn * ux * sinA;
          const a: P = [bc[0] + nx * br, bc[1] + ny * br], b: P = [lx + nx * R, ly + ny * R];
          c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k); c.stroke();
        }
      }
      // the lens: its shadow, its glass (the magnified die), the lit block's outline without its wash (the lens
      // is there to show what the block is made of), the rim knurled, a glint on the glass
      c.fillStyle = rgba('ink', 0.55);
      c.beginPath(); c.arc(lx + 6, ly + 10, R + 9, 0, Math.PI * 2); c.fill();
      if (glass) c.drawImage(glass, lx - R, ly - R, 2 * R, 2 * R);
      if (o.lit !== undefined && t >= o.lit) {
        const sc = (fill * 2 * R) / blk[2], w = blk[2] * sc, h = blk[3] * sc;
        c.strokeStyle = sw.accent(1); c.lineWidth = 4; c.lineJoin = 'miter';
        c.stroke(pathOf(around([lx - w / 2, ly - h / 2, w, h], EASE.enter(clamp((t - o.lit) / DUR.move)))));
      }
      c.strokeStyle = T.tone(0.22); c.lineWidth = 12;
      c.beginPath(); c.arc(lx, ly, R + 6, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = T.tone(0.42); c.lineWidth = 1.5;
      c.beginPath();
      for (let i = 0; i < 90; i++) { const a = (i / 90) * Math.PI * 2; c.moveTo(lx + Math.cos(a) * (R + 2), ly + Math.sin(a) * (R + 2)); c.lineTo(lx + Math.cos(a) * (R + 10), ly + Math.sin(a) * (R + 10)); }
      c.stroke();
      c.strokeStyle = sw.type(0.85); c.lineWidth = 2.5;
      c.beginPath(); c.arc(lx, ly, R, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = T.tone(0.16); c.lineWidth = 5;
      c.beginPath(); c.arc(lx, ly, R - 12, Math.PI * 1.08, Math.PI * 1.42); c.stroke();
      c.restore();
    });
  }

  /** A loupe's glass at full size (radius r0 screen px), drawn once into a canvas of its own: the block magnified to `fill` of it, a vignette at its rim. */
  private glass(c: CanvasRenderingContext2D, id: string, blk: R, r0: number, fill: number) {
    const key = `${id}|${r0}|${fill}`, had = this.lenses.get(key);
    if (had) return had;
    const dpr = c.canvas?.width ? c.canvas.width / W : 1, n = Math.ceil(2 * r0 * dpr);
    const cv = typeof document !== 'undefined' ? document.createElement('canvas') : null, g = cv?.getContext('2d');
    if (!cv || !g) return null;
    cv.width = n; cv.height = n;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.beginPath(); g.arc(r0, r0, r0, 0, Math.PI * 2); g.clip();
    g.fillStyle = tonesOf(this.on).tone(0.05); g.fillRect(0, 0, 2 * r0, 2 * r0);
    const s = (fill * 2 * r0) / Math.max(1e-6, blk[2]), cx = blk[0] + blk[2] / 2, cy = blk[1] + blk[3] / 2;
    g.save();
    g.setTransform(dpr * s, 0, 0, dpr * s, dpr * (r0 - cx * s), dpr * (r0 - cy * s));
    this.place(g);
    const r = r0 / (s * this.scale), mm: P = [(cx - this.at[0]) / this.scale, (cy - this.at[1]) / this.scale];
    this.paint(g, [mm[0] - r, mm[1] - r, mm[0] + r, mm[1] + r], 1, 1, 0, dpr);
    g.restore();
    const vig = g.createRadialGradient(r0, r0, r0 * 0.72, r0, r0, r0);
    vig.addColorStop(0, rgba('ink', 0)); vig.addColorStop(1, rgba('ink', 0.55));
    g.fillStyle = vig; g.fillRect(0, 0, 2 * r0, 2 * r0);
    this.lenses.set(key, cv);
    return cv;
  }

  /**
   * Lights a block on its word (an id from `ids`: a block, a tile id:i, a core's part id:i/rf): its outline
   * drawn round in the accent at 4 px on EASE.enter over DUR.move, a wash of the accent over it running hot
   * (ember) and cooling over 0.6 s; the wash thins as the block fills the frame, so the accent stays a mark.
   */
  light(c: CanvasRenderingContext2D, t: number, id: string, t0: number | undefined, o: ChipLitOpts = {}) {
    logEnter('block', 'draw', t0, (t0 ?? 0) + DUR.move, { via: 'light', id });
    const r = this.blocks.get(id);
    if (!r || t0 === undefined || t < t0) return;
    const gone = o.until === undefined || t < o.until ? 0 : EASE.enterSoft(clamp((t - o.until) / 0.3));
    if (gone >= 1) return;
    c.save();
    this.place(c);
    const ppu = unitPx(c), sw = swatch(this.on), k = EASE.enter(clamp((t - t0) / DUR.move)), heat = 1 - clamp((t - t0) / 0.6), live = 1 - gone;
    const share = (r[2] * r[3] * ppu * ppu) / (W * H), wash = Math.min(0.42, 0.012 / Math.max(share, 1e-6)) * k * live;
    c.fillStyle = sw.accent(wash); c.fillRect(r[0], r[1], r[2], r[3]);
    if (heat > 0) { c.fillStyle = rgba('ember', 0.4 * heat * k * live * Math.min(1, wash / 0.2)); c.fillRect(r[0], r[1], r[2], r[3]); }
    c.strokeStyle = sw.accent(live); c.lineWidth = 4 / ppu; c.lineJoin = 'miter';
    c.stroke(pathOf(around(r, k)));
    c.restore();
  }

  /** Names a block on its word (nameRect: set on it, or called out with `leader`), in screen px. Returns the label's box. */
  name(c: CanvasRenderingContext2D, t: number, id: string, text: string, t0: number | undefined, o: CircuitNameOpts = {}) {
    const r = this.block(id);
    if (!r) { logEnter('mark', 'draw', t0, (t0 ?? 0) + 0.2, { via: 'name', text }); return null; }
    return nameRect(c, r, text, t, t0, this.on, o);
  }

  /**
   * The die's real size as a dimension along a side (default the top, 36 px off it), or a block's (`id`):
   * "24.6 mm", "1.48 mm", unless `text` says otherwise.
   */
  measure(c: CanvasRenderingContext2D, t: number, t0: number | undefined, o: { id?: string; side?: 'top' | 'bottom' | 'left' | 'right'; offset?: number; text?: string; size?: number; alpha?: number } = {}) {
    const side = o.side ?? 'top', r = o.id ? this.blocks.get(o.id) : ([0, 0, this.size[0], this.size[1]] as R);
    if (!r) { logEnter('mark', 'draw', t0, (t0 ?? 0) + 0.35, { via: 'dimension' }); return; }
    const mm = side === 'top' || side === 'bottom' ? r[2] : r[3];
    measureRect(c, [this.at[0] + r[0] * this.scale, this.at[1] + r[1] * this.scale, r[2] * this.scale, r[3] * this.scale], o.text ?? `${fmt(mm)} mm`, t, t0, this.on, o);
  }

  /** A Cam2D key's x, y, z framing the die, or one of its blocks (circuitFrame). */
  frame(id?: string, o: { fill?: number; at?: P; tall?: number } = {}) {
    return circuitFrame((id && this.block(id)) || this.rect, o);
  }
}

// ---- a floorplan from shares ----

/** One block of a plan made from shares (chipLayout). */
export interface ChipLayoutItem {
  id: string;
  kind: ChipKind;
  /** Its share of the die's core area (shares are normalised). */
  share: number;
  /** A strip along this edge of the die (I/O, a memory PHY) instead of a place in the middle. */
  side?: 'top' | 'bottom' | 'left' | 'right';
  repeat?: [number, number];
}

/**
 * A floorplan from shares, value-true: each item gets its share of the die's core area (inside its I/O ring),
 * an item with a `side` a strip along that edge (items on one side share its strip by their shares), the rest
 * cut from what remains as a squarified treemap, largest first; then each block is pulled in by half of
 * `channel` mm (default 0.15) for the channels between them. Pure: hand the result to ChipDie's `blocks`.
 */
export function chipLayout(size: [number, number], items: ChipLayoutItem[], o: { ring?: number; channel?: number } = {}): ChipBlock[] {
  const [w0, h0] = finite(size?.[0], size?.[1]) && size[0] > 0 && size[1] > 0 ? size : [1, 1];
  const m = SEAL + clamp(o.ring ?? 0.32, 0.05, Math.min(w0, h0) / 6) + 0.06;
  const ok = (items ?? []).filter((it) => it && it.id && Number.isFinite(it.share) && it.share > 0);
  const total = ok.reduce((s, it) => s + it.share, 0);
  if (!ok.length || !(total > 0)) return [];
  let rest: R = [m, m, Math.max(0, w0 - 2 * m), Math.max(0, h0 - 2 * m)];
  const area = rest[2] * rest[3], out: { it: ChipLayoutItem; r: R }[] = [];
  for (const side of ['top', 'bottom', 'left', 'right'] as const) {
    const group = ok.filter((it) => it.side === side);
    if (!group.length) continue;
    const share = group.reduce((s, it) => s + it.share, 0) / total, horiz = side === 'top' || side === 'bottom';
    const len = horiz ? rest[2] : rest[3], thick = Math.min((share * area) / Math.max(1e-9, len), (horiz ? rest[3] : rest[2]) * 0.9);
    const strip: R = side === 'top' ? [rest[0], rest[1], rest[2], thick] : side === 'bottom' ? [rest[0], rest[1] + rest[3] - thick, rest[2], thick] : side === 'left' ? [rest[0], rest[1], thick, rest[3]] : [rest[0] + rest[2] - thick, rest[1], thick, rest[3]];
    rest = side === 'top' ? [rest[0], rest[1] + thick, rest[2], rest[3] - thick] : side === 'bottom' ? [rest[0], rest[1], rest[2], rest[3] - thick] : side === 'left' ? [rest[0] + thick, rest[1], rest[2] - thick, rest[3]] : [rest[0], rest[1], rest[2] - thick, rest[3]];
    const gs = group.reduce((s, it) => s + it.share, 0);
    let at = 0;
    for (const it of group) {
      const f = it.share / gs;
      out.push({ it, r: horiz ? [strip[0] + at * strip[2], strip[1], f * strip[2], strip[3]] : [strip[0], strip[1] + at * strip[3], strip[2], f * strip[3]] });
      at += f;
    }
  }
  // the middle: a squarified treemap (Bruls, Huizing and van Wijk), the remaining area shared by value
  const mid = ok.filter((it) => !it.side).sort((a, b) => b.share - a.share);
  const ms = mid.reduce((s, it) => s + it.share, 0), scale = (rest[2] * rest[3]) / Math.max(1e-9, ms);
  const queue = mid.map((it) => ({ it, v: it.share * scale }));
  const worst = (row: { v: number }[], side: number) => {
    const s = row.reduce((a, b) => a + b.v, 0);
    return Math.max(...row.map((q) => Math.max((side * side * q.v) / (s * s), (s * s) / (side * side * q.v))));
  };
  const lay = (row: { it: ChipLayoutItem; v: number }[]) => {
    const s = row.reduce((a, b) => a + b.v, 0);
    if (rest[2] >= rest[3]) {
      const cw = s / Math.max(1e-9, rest[3]);
      let y = rest[1];
      for (const q of row) { const hh = q.v / Math.max(1e-9, cw); out.push({ it: q.it, r: [rest[0], y, cw, hh] }); y += hh; }
      rest = [rest[0] + cw, rest[1], rest[2] - cw, rest[3]];
    } else {
      const rh = s / Math.max(1e-9, rest[2]);
      let x = rest[0];
      for (const q of row) { const ww = q.v / Math.max(1e-9, rh); out.push({ it: q.it, r: [x, rest[1], ww, rh] }); x += ww; }
      rest = [rest[0], rest[1] + rh, rest[2], rest[3] - rh];
    }
  };
  let row: { it: ChipLayoutItem; v: number }[] = [];
  while (queue.length) {
    const side = Math.min(rest[2], rest[3]), next = queue[0]!;
    if (!row.length || worst([...row, next], side) <= worst(row, side)) { row.push(queue.shift()!); continue; }
    lay(row);
    row = [];
  }
  if (row.length) lay(row);
  const ch = Math.max(0, o.channel ?? 0.15) / 2;
  return out.map(({ it, r }) => ({ id: it.id, kind: it.kind, rect: shrink(r, Math.min(ch, r[2] / 4, r[3] / 4)), ...(it.repeat ? { repeat: it.repeat } : {}) }));
}

// ---- the board ----

/** A part on a board. A BGA is a memory chip, or with a `die` a processor's package; 'choke' is a power inductor, 'polycap' a polymer capacitor's can, 'conn' a power connector, 'fingers' a card's edge connector. */
export type PcbKind = 'bga' | 'qfn' | 'cap' | 'res' | 'choke' | 'polycap' | 'conn' | 'fingers' | 'hole' | 'fiducial';

/** A part placed from the plan (mm on the board). */
export interface PcbPart {
  /** Its reference designator ('U1', 'C12'); an array's parts count on from it ('C101' x 4: C101..C104). */
  id: string;
  kind: PcbKind;
  /** Its centre, mm from the board's top-left. */
  at: [number, number];
  /** Its body, mm [w, h] (each kind has a default: a BGA 12 x 14, a cap 1 x 0.5 (0402)). */
  size?: [number, number];
  /** Ball or pin pitch, mm (BGA default 0.8, a package with a die 1.0; QFN 0.5; fingers 1.0). */
  pitch?: number;
  /** Its laser marking, a line each (a package's). */
  marking?: string[];
  /** The die on a package's substrate, centred (ChipDie's options less where it sits). */
  die?: Omit<ChipDieOpts, 'at' | 'scale' | 'on'>;
  /** A grid of this part, [cols, rows], `gap` mm apart (default 0.5): a row of decoupling caps. */
  array?: [number, number];
  gap?: number;
}

/** A bus between two parts (Pcb). */
export interface PcbRoute {
  id: string;
  /** The parts it joins (ids); its traces run from `from` to `to`. */
  from: string;
  to: string;
  /** Traces (default 8), their width (mm, default 0.1) and their pitch (mm, default half the `from` BGA's ball pitch: two traces between each pair of balls). */
  n?: number;
  width?: number;
  pitch?: number;
  /** mm off the middle of the sides it leaves and reaches. */
  offset?: number;
}

/** A board (Pcb). */
export interface PcbOpts {
  /** The board's size, mm [w, h]. */
  size: [number, number];
  /** Its top-left corner on the sheet (px) and how many sheet px a mm is. */
  at: [number, number];
  scale: number;
  parts: PcbPart[];
  routes?: PcbRoute[];
  /** Copper planes (a VRM's output), polygons in mm, pulled back from the pour round them. */
  planes?: [number, number][][];
  /** Silkscreen text on the board itself, mm. */
  silk?: { text: string; at: [number, number]; size?: number }[];
  /** Ground pour with stitching vias (default true). */
  pour?: boolean;
  seed?: number;
  on?: CircuitSurface;
}

/** A part x-rayed (Pcb.draw): its body clears to show the footprint under it, the balls, their dog-bone vias and the escape. */
export interface PcbXray { id: string; at: number; until?: number }

const PART_SIZE: Record<PcbKind, [number, number]> = { bga: [12, 14], qfn: [5, 5], cap: [1, 0.5], res: [1, 0.5], choke: [10, 10], polycap: [6.3, 6.3], conn: [20, 8], fingers: [70, 4.5], hole: [6, 6], fiducial: [1, 1] };

/** A board's looks (mm under the board's transform). */
const BOARD: Record<string, Look> = {
  pour: { fill: 0.125 },
  plane: { fill: 0.16 },
  clear: { line: 0.065, px: 1, round: true },
  clearF: { fill: 0.065 },
  trace: { line: 0.3, px: 1, round: true },
  pad: { fill: 0.6 },
  gold: { fill: 0.74 },
  holeRing: { fill: 0.58 },
  hole: { fill: 0.012 },
  viaRing: { fill: 0.42 },
  viaHole: { fill: 0.03, lod: [0.2, 1.2, 2.5] },
  fid: { fill: 0.78 },
  silk: { line: 0.82, mm: 0.15, px: 1, round: true },
  silkF: { fill: 0.82 },
  shade: { shade: true, a: 0.55 },
  capBody: { fill: 0.42 },
  capEnd: { fill: 0.68 },
  resBody: { fill: 0.06 },
  chokeBody: { fill: 0.14 },
  chokeTop: { fill: 0.2 },
  chokeEdge: { line: 0.34, px: 1.4 },
  canBase: { fill: 0.11 },
  canTop: { fill: 0.5 },
  canRing: { line: 0.3, px: 1.4 },
  canBand: { fill: 0.16 },
  connBody: { fill: 0.13 },
  connHole: { fill: 0.025 },
  connEdge: { line: 0.32, px: 1.4 },
  icBody: { fill: 0.045 },
  icEdge: { line: 0.22, px: 1.4 },
  icDot: { fill: 0.22 },
  bpad: { fill: 0.6 },
  stub: { line: 0.22, mm: 0.1, px: 1, round: true },
  bvia: { fill: 0.42 },
  bhole: { fill: 0.03 },
  sub: { fill: 0.125 },
  subEdge: { line: 0.36, px: 1.5 },
  fillet: { line: 0.2, mm: 0.7, px: 1, round: true },
  dm: { fill: 0.5 },
  pin1: { fill: 0.62 },
};
const look = (name: string): [string, Look] => [name, BOARD[name]!];
/** The owner of marking printed on top of a part's body (a choke's value, a QFN's code). */
const TOP = '^top';
const UNDER = ['pour', 'plane'].map(look), COPPER = ['clearF', 'pad', 'gold', 'holeRing', 'hole', 'viaRing', 'viaHole', 'fid', 'silk', 'silkF'].map(look);
const OVER = ['shade', 'capBody', 'capEnd', 'resBody', 'chokeBody', 'chokeTop', 'chokeEdge', 'canBase', 'canTop', 'canBand', 'canRing', 'connBody', 'connHole', 'connEdge', 'icBody', 'icEdge', 'icDot'].map(look);
const FOOT = ['bpad', 'stub', 'bvia', 'bhole'].map(look), BODY = ['icBody', 'icEdge', 'icDot', 'sub', 'subEdge', 'fillet', 'capBody', 'capEnd', 'dm', 'pin1'].map(look);

interface PartIn { id: string; kind: PcbKind; r: R; pitch: number; marking: string[]; die?: PcbPart['die'] }
interface RouteIn { id: string; from: string; to: string; w: number; traces: P[][]; edgeA: P[]; edgeB: P[]; spine: P[]; half: number }

/** A BGA's ball grid: its first ball's centre, its columns and rows, its pitch. */
function ballsOf(p: PartIn) {
  const [x, y, w, h] = p.r, b = p.pitch, cols = Math.max(1, Math.floor(w / b - 1.5) + 1), rows = Math.max(1, Math.floor(h / b - 1.5) + 1);
  return { x0: x + (w - (cols - 1) * b) / 2, y0: y + (h - (rows - 1) * b) / 2, cols, rows, b };
}

/** Distance from a point to a polyline. */
function distTo(p: P, line: P[]) {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!, dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-12;
    const u = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2);
    best = Math.min(best, Math.hypot(p[0] - a[0] - dx * u, p[1] - a[1] - dy * u));
  }
  return best;
}

/**
 * A board drawn as its layout, to scale: the solder mask, a ground pour pulled back from every trace, pad and
 * via (and from the planes), the buses of each route escaping its BGAs' balls at 0/45/90 degrees, dog-bone
 * vias at every two-terminal part and every QFN pin, stitching vias through the pour, gold fingers, mounting
 * holes ringed with vias, fiducials, silkscreen outlines, pin-1 marks and reference designators, and the parts
 * on it with their cast shadows: packages with their substrate, caps and die, memory chips with their marking,
 * chokes, polymer caps, power stages, a connector. Every mm is `scale` sheet px from `at`.
 */
export class Pcb {
  readonly size: [number, number];
  readonly at: [number, number];
  readonly scale: number;
  readonly on: CircuitSurface;
  private seed: number;
  private parts = new Map<string, PartIn>();
  private routes = new Map<string, RouteIn>();
  private bins: Bins;
  private looks: [string, Look][] = [];
  private texts: Text[] = [];
  private own = new Map<string, { foot: Geo; body: Geo }>();
  private dies = new Map<string, ChipDie>();
  private clips = new Map<string, Path2D>();
  private warned = new Set<string>();

  constructor(o: PcbOpts) {
    this.size = finite(o.size?.[0], o.size?.[1]) && o.size[0] > 0 && o.size[1] > 0 ? [o.size[0], o.size[1]] : [100, 100];
    this.at = finite(o.at?.[0], o.at?.[1]) ? [o.at[0], o.at[1]] : [0, 0];
    this.scale = Number.isFinite(o.scale) && o.scale > 0 ? o.scale : 1;
    this.on = o.on ?? 'ink';
    this.seed = Math.floor(o.seed ?? 1);
    this.bins = new Bins([0, 0, this.size[0], this.size[1]], 8);
    for (const p of Array.isArray(o.parts) ? o.parts : []) this.place(p);
    const widths = new Set<number>();
    for (const rt of Array.isArray(o.routes) ? o.routes : []) {
      const built = this.route(rt);
      if (built) { this.routes.set(built.id, built); widths.add(built.w); }
    }
    this.copper(o.planes ?? [], widths);
    if (o.pour !== false) this.stitch(o.planes ?? []);
    for (const s of o.silk ?? []) if (s && s.text && finite(s.at?.[0], s.at?.[1])) this.text(s.text, s.at[0], s.at[1], s.size ?? 1.6, 0.82, 'left');
    for (const p of this.parts.values()) this.body(p);
    // the clearances and traces, one look per width (in mm: they grow as the camera closes in)
    const ws = [...widths, 0.1].filter((v, i, a) => a.indexOf(v) === i);
    this.looks = [...UNDER, ...ws.map((w): [string, Look] => [`clear@${w}`, { ...BOARD.clear!, mm: w + 0.3 }]), ...ws.map((w): [string, Look] => [`trace@${w}`, { ...BOARD.trace!, mm: w }]), ...COPPER];
  }

  /** A part's rect on the sheet (px), or null. */
  part(id: string): R | null {
    const p = this.parts.get(id);
    return p ? this.rectOn(p.r) : null;
  }

  /** The die on a package (a 'bga' part with `die`), or undefined. */
  die(id: string) { return this.dies.get(id); }

  /** A route's traces on the sheet (px), each from its `from` part's ball to its `to` part's, in order across the bus. */
  traces(id: string): P[][] {
    return (this.routes.get(id)?.traces ?? []).map((tr) => tr.map((p) => this.toSheet(p)));
  }

  /** Where trace `i` of a route (default its middle one) crosses the edge of its `to` part ('from': of its `from` part), on the sheet: where a leg on a package's substrate begins. */
  edge(id: string, i?: number, end: 'from' | 'to' = 'to'): P | null {
    const rt = this.routes.get(id);
    if (!rt || !rt.traces.length) return null;
    const k = clamp(Math.round(i ?? (rt.traces.length - 1) / 2), 0, rt.traces.length - 1);
    return this.toSheet((end === 'to' ? rt.edgeB : rt.edgeA)[k]!);
  }

  /** The board's rect on the sheet (px). */
  get rect(): R { return this.rectOn([0, 0, this.size[0], this.size[1]]); }

  /** A board point (mm) on the sheet (px). */
  toSheet([x, y]: P): P { return [this.at[0] + x * this.scale, this.at[1] + y * this.scale]; }

  private rectOn([x, y, w, h]: R): R { return [this.at[0] + x * this.scale, this.at[1] + y * this.scale, w * this.scale, h * this.scale]; }

  /** A part from the plan (an array spread into its parts). */
  private place(p: PcbPart) {
    if (!p || !p.id || !finite(p.at?.[0], p.at?.[1]) || !(p.kind in PART_SIZE)) { console.warn(`Pcb: part ${p?.id ? `'${p.id}'` : '?'} needs an id, a kind (${Object.keys(PART_SIZE).join(', ')}) and its centre: left out`); return; }
    const size = finite(p.size?.[0], p.size?.[1]) && p.size![0] > 0 && p.size![1] > 0 ? p.size! : PART_SIZE[p.kind];
    const pitch = p.pitch && p.pitch > 0 ? p.pitch : p.kind === 'bga' ? (p.die ? 1 : 0.8) : p.kind === 'qfn' ? 0.5 : 1;
    const [cols, rows] = p.array && finite(...p.array) ? [Math.max(1, Math.round(p.array[0])), Math.max(1, Math.round(p.array[1]))] : [1, 1];
    const gap = p.gap ?? 0.5, m = /^(.*?)(\d+)$/.exec(p.id), stem = m ? m[1]! : p.id, n0 = m ? Number(m[2]) : 1;
    const ww = cols * size[0] + (cols - 1) * gap, hh = rows * size[1] + (rows - 1) * gap;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const id = cols * rows > 1 ? `${stem}${n0 + j * cols + i}` : p.id;
      const x = p.at[0] - ww / 2 + i * (size[0] + gap), y = p.at[1] - hh / 2 + j * (size[1] + gap);
      this.parts.set(id, { id, kind: p.kind, r: [x, y, size[0], size[1]], pitch, marking: p.marking ?? [], die: p.die });
    }
  }

  /**
   * A bus from one part to another: out of the facing sides of the two, across the gap as one straight run or a
   * Z with 45-degree corners, each trace offset from the bus's spine (so the bends keep its pitch); at a BGA the
   * bus's centre is snapped to its ball grid, every even trace leaving an outer-row ball straight and every odd
   * one a second-row ball with a 45-degree jog between two outer balls; a bus arriving at a different pitch fans
   * to it in its last stretch, each trace jogging at 45 degrees.
   */
  private route(rt: PcbRoute): RouteIn | null {
    const A = this.parts.get(rt?.from), B = this.parts.get(rt?.to);
    if (!rt?.id || !A || !B) { console.warn(`Pcb: route '${rt?.id}' joins '${rt?.from}' and '${rt?.to}', and the board has no part named ${!A ? rt?.from : rt?.to}: left out`); return null; }
    let a = boxOf(A.r), b = boxOf(B.r);
    const gx = Math.max(b[0] - a[2], a[0] - b[2]), gy = Math.max(b[1] - a[3], a[1] - b[3]);
    if (gx <= 0 && gy <= 0) { console.warn(`Pcb: route '${rt.id}': '${rt.from}' and '${rt.to}' overlap: left out`); return null; }
    // worked as a run across x: a route down y is transposed in and out
    const flip = gy > gx, tr = (p: P): P => (flip ? [p[1], p[0]] : p);
    if (flip) { a = [a[1], a[0], a[3], a[2]]; b = [b[1], b[0], b[3], b[2]]; }
    const balls = (q: PartIn) => {
      if (q.kind !== 'bga') return null;
      const g = ballsOf(q);
      // (in the worked frame: columns across, rows along)
      return flip ? { u0: g.y0, n: g.rows, v0: g.x0, m: g.cols, b: g.b } : { u0: g.x0, n: g.cols, v0: g.y0, m: g.rows, b: g.b };
    };
    const ga = balls(A), gb = balls(B), dir = (b[0] + b[2]) / 2 >= (a[0] + a[2]) / 2 ? 1 : -1;
    const ax = dir > 0 ? a[2] : a[0], bx = dir > 0 ? b[0] : b[2];
    const n = clamp(Math.round(rt.n ?? 8), 1, 64), w = clamp(rt.width ?? 0.1, 0.02, 2);
    const ea = ga ? ga.b / 2 : rt.pitch ?? 0.4, pitch = rt.pitch ?? ea, eb = gb && !rt.pitch ? gb.b / 2 : pitch;
    const half = ((n - 1) / 2) * pitch, halfB = ((n - 1) / 2) * eb;
    // the bus's centre on each side: in the middle of where they face each other, else as near the other part as the side allows
    const lo = Math.max(a[1], b[1]), hi = Math.min(a[3], b[3]), off = rt.offset ?? 0;
    let ca = (lo + hi) / 2 + off, cb = ca;
    if (hi - lo < 2 * Math.max(half, halfB) + 1) { ca = (b[1] + b[3]) / 2 + off; cb = (a[1] + a[3]) / 2 + off; }
    const fit = (c: number, q: Box, hf: number) => (q[3] - q[1] > 2 * hf + 1.6 ? clamp(c, q[1] + hf + 0.8, q[3] - hf - 0.8) : (q[1] + q[3]) / 2);
    const snap = (c: number, g: ReturnType<typeof balls>, hf: number, own: boolean) => {
      if (!g || !own) return c;
      const span = Math.ceil((n - 1) / 2), k = clamp(Math.round((c - hf - g.v0) / g.b), 0, Math.max(0, g.m - 1 - span));
      return g.v0 + k * g.b + hf;
    };
    ca = snap(fit(ca, a, half), ga, half, !rt.pitch);
    cb = snap(fit(cb, b, halfB), gb, halfB, !rt.pitch);
    const straight = Math.abs(ca - cb) < Math.max(half, halfB) * 2 + 1;
    if (straight) cb = snap(fit(ca, b, halfB), gb, halfB, !rt.pitch);
    const xm = (ax + bx) / 2, spine: P[] = straight ? [[ax, ca], [bx, ca]] : octilinear([[ax, ca], [xm, ca], [xm, cb], [bx, cb]]);
    // (the spine leaves the `from` side going `dir`: its left normal points +v going +x, so trace j sits at ca + o_j)
    const sgn = dir;
    const traces: P[][] = [], edgeA: P[] = [], edgeB: P[] = [];
    const lastLen = Math.abs(bx - spine[spine.length - 2]![0]);
    for (let j = 0; j < n; j++) {
      const oj = (j - (n - 1) / 2) * pitch, ojB = (j - (n - 1) / 2) * eb;
      let line = offsetLine(spine, oj * sgn);
      const endV = line[line.length - 1]![1], targetV = cb + ojB, d = targetV - endV;
      if (Math.abs(d) > 1e-6) {
        const f0 = 0.6, maxD = Math.abs(halfB - half) + Math.abs(cb - (straight ? ca : cb)) + 0.1;
        if (lastLen > f0 + maxD + 0.2) {
          line = line.slice(0, -1);
          line.push([bx - dir * (f0 + Math.abs(d)), endV], [bx - dir * f0, targetV], [bx, targetV]);
        } else line[line.length - 1] = [bx, targetV];
      }
      // the escapes: from a ball into the bus (even traces off an outer ball, odd ones off a second-row ball, between two outer balls)
      // (`inward` points from the edge into the part; the points run from inside the part out to its edge)
      const escape = (g: ReturnType<typeof balls>, edgeX: number, v: number, inward: number, even: boolean): P[] => {
        if (!g || rt.pitch) return [[edgeX + inward * 0.6, v]];
        const outer = inward > 0 ? g.u0 : g.u0 + (g.n - 1) * g.b, second = outer + inward * g.b;
        return even ? [[outer, v]] : [[second, v - g.b / 2], [second - (inward * g.b) / 2, v]];
      };
      const startA = escape(ga, ax, ca + oj, -dir, j % 2 === 0), endB = escape(gb, bx, targetV, dir, j % 2 === 0).reverse();
      const full = tidy([...startA, ...line, ...endB]);
      edgeA.push(tr([ax, ca + oj])); edgeB.push(tr([bx, targetV]));
      traces.push(full.map(tr));
    }
    return { id: rt.id, from: rt.from, to: rt.to, w, traces, edgeA, edgeB, spine: spine.map(tr), half: Math.max(half, halfB) };
  }

  /** Silk or marking text (mm). */
  private text(text: string, x: number, y: number, size: number, tone: number, align: 'left' | 'center', owner?: string, rot = 0) {
    const w = text.length * size * 0.6, x0 = align === 'center' ? x - w / 2 : x;
    const box: Box = rot ? [x - w, y - w, x + w, y + w] : [x0, y - size / 2, x0 + w, y + size / 2];
    this.texts.push({ text, x, y, size, tone, align, rot, box, owner });
  }

  /** The copper: planes, routes and their clearances, every part's pads, footprints and dog-bones, holes, fiducials, fingers, silkscreen. */
  private copper(planes: [number, number][][], widths: Set<number>) {
    const [W0, H0] = this.size;
    // the pour: the board less a 1 mm margin, pulled back from what crosses it
    const pour: R = [1, 1, W0 - 2, H0 - 2];
    this.bins.at(boxOf(pour)).rect('pour', pour);
    for (const pl of planes) {
      const pts = (pl ?? []).filter((p) => finite(p?.[0], p?.[1])) as P[];
      if (pts.length < 3) continue;
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), g = this.bins.at([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
      g.poly('clear@0.1', [...pts, pts[0]!]);
      g.poly('plane', pts, true);
    }
    for (const rt of this.routes.values()) {
      for (const tr of rt.traces) {
        const xs = tr.map((p) => p[0]), ys = tr.map((p) => p[1]), g = this.bins.at([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
        g.poly(`clear@${rt.w}`, tr);
        g.poly(`trace@${rt.w}`, tr);
      }
      widths.add(rt.w);
    }
    for (const p of this.parts.values()) this.pads(p);
  }

  /** A via: its antipad in the pour (none for one that ties to ground), its ring, its drill. */
  private via(g: Geo, x: number, y: number, r = 0.22, ground = false) {
    if (!ground) g.circle('clearF', x, y, r + 0.15);
    g.circle('viaRing', x, y, r);
    g.circle('viaHole', x, y, r * 0.45);
  }

  /** A part's copper: pads with their clearance, dog-bone vias and their stubs, a BGA's footprint (drawn only x-rayed), a hole's ring, gold fingers; and its silkscreen. */
  private pads(p: PartIn) {
    const [x, y, w, h] = p.r, g = this.bins.at(boxOf(p.r)), sd = Math.floor(hash(this.seed, x * 13.1, y * 7.7) * 1e6);
    const pad = (r: R) => { g.rect('clearF', shrink(r, -0.15)); g.rect('pad', r); };
    if (p.kind === 'cap' || p.kind === 'res') {
      const wide = w >= h, e = (wide ? w : h) * 0.3;
      const ends: R[] = wide ? [[x - 0.08, y - 0.05, e + 0.08, h + 0.1], [x + w - e, y - 0.05, e + 0.08, h + 0.1]] : [[x - 0.05, y - 0.08, w + 0.1, e + 0.08], [x - 0.05, y + h - e, w + 0.1, e + 0.08]];
      ends.forEach(pad);
      // a dog-bone off each end: a stub out to a via, one of them to ground
      if (hash(sd, 1) < 0.78) ends.forEach((r, i) => {
        const cx = r[0] + r[2] / 2, cy = r[1] + r[3] / 2, s = i ? 1 : -1, len = 0.55 + hash(sd, i) * 0.25;
        const v: P = wide ? [cx + s * len, cy] : [cx, cy + s * len];
        g.poly('trace@0.1', [[cx, cy], v]);
        this.via(g, v[0], v[1], 0.2, i === 1);
      });
    } else if (p.kind === 'qfn') {
      // pins on four sides, half out from under the body, each fanned out to a via (alternate ones further, staggered)
      const pp = p.pitch, perX = Math.max(1, Math.floor((w - 1) / pp)), perY = Math.max(1, Math.floor((h - 1) / pp));
      const sides: [number, P, P][] = [[perX, [x + (w - (perX - 1) * pp) / 2, y], [0, -1]], [perX, [x + (w - (perX - 1) * pp) / 2, y + h], [0, 1]], [perY, [x, y + (h - (perY - 1) * pp) / 2], [-1, 0]], [perY, [x + w, y + (h - (perY - 1) * pp) / 2], [1, 0]]];
      for (const [cnt, o0, [nx, ny]] of sides) for (let i = 0; i < cnt; i++) {
        const cx = o0[0] + (ny ? i * pp : 0), cy = o0[1] + (nx ? i * pp : 0), pw = pp * 0.5, pl = 0.7;
        pad(nx ? [cx - pl / 2, cy - pw / 2, pl, pw] : [cx - pw / 2, cy - pl / 2, pw, pl]);
        const len = 0.9 + (i % 2) * 0.7, v: P = [cx + nx * len, cy + ny * len];
        g.poly('trace@0.1', [[cx, cy], v]);
        this.via(g, v[0], v[1], 0.2, hash(sd, i, nx, ny) < 0.3);
      }
    } else if (p.kind === 'choke') {
      pad([x - 0.6, y + h * 0.12, w * 0.3 + 0.6, h * 0.76]); pad([x + w * 0.7, y + h * 0.12, w * 0.3 + 0.6, h * 0.76]);
    } else if (p.kind === 'polycap') {
      pad([x + w * 0.1, y - 0.7, w * 0.3, h * 0.4 + 0.7]); pad([x + w * 0.6, y - 0.7, w * 0.3, h * 0.4 + 0.7]);
    } else if (p.kind === 'fingers') {
      const pp = p.pitch, cnt = Math.max(1, Math.floor(w / pp)), notch = Math.floor(cnt * 0.16);
      for (let i = 0; i < cnt; i++) {
        if (i === notch || i === notch + 1) continue;
        const short = hash(sd, i) < 0.12 ? 0.8 : 0;
        g.rect('gold', [x + i * pp + pp * 0.16, y + short, pp * 0.68, h - short]);
      }
    } else if (p.kind === 'hole') {
      const cx = x + w / 2, cy = y + h / 2, R0 = Math.min(w, h) / 2;
      g.circle('clearF', cx, cy, R0 * 0.96);
      g.circle('holeRing', cx, cy, R0 * 0.8);
      g.circle('hole', cx, cy, R0 * 0.53);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; g.circle('viaHole', cx + Math.cos(a) * R0 * 0.67, cy + Math.sin(a) * R0 * 0.67, R0 * 0.05); }
      const s = this.bins.at(boxOf(p.r));
      for (let i = 0; i < 24; i += 2) { const a0 = (i / 24) * Math.PI * 2, a1 = ((i + 1) / 24) * Math.PI * 2; s.poly('silk', [[cx + Math.cos(a0) * R0 * 1.06, cy + Math.sin(a0) * R0 * 1.06], [cx + Math.cos((a0 + a1) / 2) * R0 * 1.06, cy + Math.sin((a0 + a1) / 2) * R0 * 1.06], [cx + Math.cos(a1) * R0 * 1.06, cy + Math.sin(a1) * R0 * 1.06]]); }
    } else if (p.kind === 'fiducial') {
      const cx = x + w / 2, cy = y + h / 2;
      g.circle('clearF', cx, cy, w * 1.5);
      g.circle('fid', cx, cy, w / 2);
    } else if (p.kind === 'bga') {
      // the footprint, kept with the part: shown when it is x-rayed
      const foot = new Geo(), bl = ballsOf(p), used = new Set<string>();
      for (const rt of this.routes.values()) for (const tr of rt.traces) for (const q of [tr[0]!, tr[tr.length - 1]!]) used.add(`${Math.round(q[0] * 100)}:${Math.round(q[1] * 100)}`);
      const cx = x + w / 2, cy = y + h / 2;
      for (let j = 0; j < bl.rows; j++) for (let i = 0; i < bl.cols; i++) {
        const bx = bl.x0 + i * bl.b, by = bl.y0 + j * bl.b;
        foot.circle('bpad', bx, by, bl.b * 0.27);
        if (used.has(`${Math.round(bx * 100)}:${Math.round(by * 100)}`)) continue;
        const v: P = [bx + (bx < cx ? -1 : 1) * bl.b / 2, by + (by < cy ? -1 : 1) * bl.b / 2];
        foot.line('stub', [bx, by], v);
        foot.circle('bvia', v[0], v[1], bl.b * 0.21);
        foot.circle('bhole', v[0], v[1], bl.b * 0.09);
      }
      this.own.set(p.id, { foot, body: new Geo() });
    }
    // silkscreen: corner marks and a pin-1 dot round the bigger parts, every part's reference designator
    const s = this.bins.at(boxOf(p.r));
    if (p.kind === 'bga' || p.kind === 'qfn' || p.kind === 'choke' || p.kind === 'conn') {
      const m = 0.5, L = Math.min(2.5, Math.min(w, h) * 0.22), X0 = x - m, Y0 = y - m, X1 = x + w + m, Y1 = y + h + m;
      for (const [cx, cy, sx, sy] of [[X0, Y0, 1, 1], [X1, Y0, -1, 1], [X0, Y1, 1, -1], [X1, Y1, -1, -1]] as [number, number, number, number][]) s.poly('silk', [[cx, cy + sy * L], [cx, cy], [cx + sx * L, cy]]);
      if (p.kind !== 'choke') s.circle('silkF', X0 - 0.35, Y0 - 0.35, 0.3);
    }
    if (p.kind !== 'hole' && p.kind !== 'fiducial' && p.kind !== 'fingers') {
      const big = Math.min(w, h) >= 3, size = big ? clamp(Math.min(w, h) * 0.12, 0.9, 1.6) : 0.55;
      if (big) this.text(p.id, x - 0.5, y - 0.6 - size * 0.6, size, 0.82, 'left');
      else if (w >= h) this.text(p.id, x + w / 2, y - 0.25 - size * 0.55, size, 0.82, 'center');
      else this.text(p.id, x - 0.25 - size * 0.55, y + h / 2, size, 0.82, 'center', undefined, -Math.PI / 2);
    }
  }

  /** Stitching vias through the pour, on a staggered 3 mm grid (a third of its places left empty) wherever nothing else is near. */
  private stitch(planes: [number, number][][]) {
    const [W0, H0] = this.size, step = 3, keep: Box[] = [];
    for (const p of this.parts.values()) {
      const pad = p.kind === 'hole' ? 0.6 : p.kind === 'fingers' ? 3 : p.kind === 'fiducial' ? 1.6 : p.kind === 'qfn' ? 2.2 : p.kind === 'cap' || p.kind === 'res' ? 1.1 : 1;
      keep.push(boxOf(shrink(p.r, -pad)));
    }
    for (const pl of planes) { const pts = (pl ?? []).filter((q) => finite(q?.[0], q?.[1])); if (pts.length >= 3) keep.push([Math.min(...pts.map((q) => q[0])) - 0.8, Math.min(...pts.map((q) => q[1])) - 0.8, Math.max(...pts.map((q) => q[0])) + 0.8, Math.max(...pts.map((q) => q[1])) + 0.8]); }
    const buses = [...this.routes.values()];
    for (let j = 0, y = 2.2; y < H0 - 2; y += step, j++) for (let x = 2.2 + (j % 2) * step / 2; x < W0 - 2; x += step) {
      const q: P = [x + (hash(this.seed, x, y) - 0.5) * 0.3, y + (hash(this.seed, y, x) - 0.5) * 0.3];
      if (hash(this.seed, x * 1.7, y * 2.3) < 0.33) continue;
      if (keep.some((b) => q[0] > b[0] && q[0] < b[2] && q[1] > b[1] && q[1] < b[3])) continue;
      if (buses.some((rt) => distTo(q, rt.spine) < rt.half + rt.w / 2 + 1.1)) continue;
      this.via(this.bins.at([q[0], q[1], q[0], q[1]]), q[0], q[1], 0.22, true);
    }
  }

  /** A part's body: its shadow, its own shape and marks (a BGA's into its own geo, to be x-rayed), its marking. */
  private body(p: PartIn) {
    const [x, y, w, h] = p.r, sz = Math.min(w, h), sd = Math.floor(hash(this.seed, x * 3.3, y * 5.1) * 1e6);
    const g = this.bins.at(boxOf(p.r)), lift: P = sz >= 8 ? [0.7, 1.0] : sz >= 3 ? [0.45, 0.65] : [0.16, 0.24];
    const own = this.own.get(p.id)?.body;
    const shade = (r: R, rad = 0) => (rad ? g.round('shade', [r[0] + lift[0], r[1] + lift[1], r[2], r[3]], rad) : g.rect('shade', [r[0] + lift[0], r[1] + lift[1], r[2], r[3]]));
    const edgeLit = (gg: Geo, key: string, r: R, d: number) => gg.poly(key, [[r[0] + d, r[1] + r[3] - d * 2], [r[0] + d, r[1] + d], [r[0] + r[2] - d * 2, r[1] + d]]);
    if (p.kind === 'cap' || p.kind === 'res') {
      shade(p.r);
      const wide = w >= h, e = (wide ? w : h) * 0.24;
      g.rect(p.kind === 'cap' ? 'capBody' : 'resBody', p.r);
      if (wide) { g.rect('capEnd', [x, y, e, h]); g.rect('capEnd', [x + w - e, y, e, h]); } else { g.rect('capEnd', [x, y, w, e]); g.rect('capEnd', [x, y + h - e, w, e]); }
    } else if (p.kind === 'qfn') {
      shade(p.r, 0.2);
      g.round('icBody', p.r, 0.2);
      edgeLit(g, 'icEdge', p.r, 0.15);
      g.circle('icDot', x + sz * 0.16, y + sz * 0.16, sz * 0.07);
      if (p.marking[0]) this.text(p.marking[0], x + w / 2, y + h * 0.52, Math.min(0.9, w * 0.16), 0.48, 'center', TOP);
    } else if (p.kind === 'choke') {
      shade(p.r, 0.8);
      g.round('chokeBody', p.r, 0.8);
      g.round('chokeTop', shrink(p.r, sz * 0.08), 0.6);
      g.round('chokeEdge', shrink(p.r, sz * 0.08), 0.6);
      this.text(p.marking[0] ?? 'R22', x + w / 2, y + h / 2, sz * 0.2, 0.55, 'center', TOP);
    } else if (p.kind === 'polycap') {
      const cx = x + w / 2, cy = y + h / 2, R0 = sz / 2;
      shade(p.r, 0.4);
      g.round('canBase', p.r, 0.4);
      g.circle('canTop', cx, cy, R0 * 0.88);
      g.circle('canRing', cx, cy, R0 * 0.88); g.circle('canRing', cx, cy, R0 * 0.62);
      // the polarity band printed across one side of the top
      const band: P[] = [];
      for (let i = 0; i <= 12; i++) { const a = -Math.PI * 0.78 + (i / 12) * Math.PI * 0.56; band.push([cx + Math.cos(a) * R0 * 0.86, cy + Math.sin(a) * R0 * 0.86]); }
      g.poly('canBand', band, true);
    } else if (p.kind === 'conn') {
      shade(p.r, 0.4);
      g.round('connBody', p.r, 0.4);
      g.round('connEdge', shrink(p.r, 0.5), 0.3);
      const cols = Math.max(1, Math.round(w / 3.4)), cw = (w - 2) / cols;
      for (let j = 0; j < 2; j++) for (let i = 0; i < cols; i++) g.round('connHole', [x + 1 + i * cw + cw * 0.15, y + h * (j ? 0.54 : 0.16), cw * 0.7, h * 0.3], 0.25);
      g.rect('connBody', [x + w * 0.4, y - 1.2, w * 0.2, 1.2]);
      g.rect('connEdge', [x + w * 0.4, y - 1.2, w * 0.2, 1.2]);
    } else if (p.kind === 'bga' && own) {
      g.round('shade', [x + lift[0], y + lift[1], w, h], 0.4);
      if (p.die) {
        // a package: its substrate, its die (centred: drawn by the ChipDie), the underfill round it, a ring of caps, a pin-1 mark, a data-matrix code
        own.round('sub', p.r, 0.5);
        own.round('subEdge', shrink(p.r, 0.35), 0.4);
        const ds = finite(p.die.size?.[0], p.die.size?.[1]) && p.die.size[0] > 0 && p.die.size[1] > 0 ? p.die.size : ([w * 0.5, h * 0.5] as [number, number]);
        const dx = x + (w - ds[0]) / 2, dy = y + (h - ds[1]) / 2;
        own.round('fillet', shrink([dx, dy, ds[0], ds[1]], -0.45), 0.6);
        this.dies.set(p.id, new ChipDie({ ...p.die, size: [ds[0], ds[1]], at: this.toSheet([dx, dy]), scale: this.scale, on: this.on, seed: p.die.seed ?? sd }));
        const ring = 2.4, cw = 0.6, ch = 0.3;
        for (const side of [0, 1, 2, 3]) {
          const len = side < 2 ? ds[0] : ds[1], n = Math.max(1, Math.floor(len / 1.15));
          for (let i = 0; i < n; i++) {
            const a = (i + 0.5) * (len / n);
            const r: R = side === 0 ? [dx + a - cw / 2, dy - ring, cw, ch] : side === 1 ? [dx + a - cw / 2, dy + ds[1] + ring - ch, cw, ch] : side === 2 ? [dx - ring, dy + a - cw / 2, ch, cw] : [dx + ds[0] + ring - ch, dy + a - cw / 2, ch, cw];
            own.rect('capBody', r);
            const e = 0.12;
            if (side < 2) { own.rect('capEnd', [r[0], r[1], e, r[3]]); own.rect('capEnd', [r[0] + r[2] - e, r[1], e, r[3]]); } else { own.rect('capEnd', [r[0], r[1], r[2], e]); own.rect('capEnd', [r[0], r[1] + r[3] - e, r[2], e]); }
          }
        }
        own.poly('pin1', [[x + 1.2, y + 1.2], [x + 3.2, y + 1.2], [x + 1.2, y + 3.2]], true);
        const cell = 0.22, cells = 12, mx = x + w - 1.4 - cell * cells, my = y + 1.4;
        for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
          // a data matrix: a solid L on two sides, a clock on the other two, data inside
          const on = i === 0 || j === cells - 1 ? true : j === 0 ? i % 2 === 0 : i === cells - 1 ? j % 2 === 1 : hash(sd, i, j) < 0.48;
          if (on) own.rect('dm', [mx + i * cell, my + j * cell, cell * 0.96, cell * 0.96]);
        }
        // (the marking centred in the substrate below the die)
        const my0 = (dy + ds[1] + y + h) / 2 + 0.6;
        p.marking.forEach((m, i) => this.text(m, x + w / 2, my0 + (i - (p.marking.length - 1) / 2) * 1.5, 1.05, 0.5, 'center', p.id));
      } else {
        own.round('icBody', p.r, 0.35);
        edgeLit(own, 'icEdge', p.r, 0.22);
        own.circle('icDot', x + 1.1, y + 1.1, 0.42);
        p.marking.forEach((m, i) => this.text(m, x + w / 2, y + h / 2 + (i - (p.marking.length - 1) / 2) * Math.min(1.6, h * 0.12), Math.min(1.2, w * 0.09), 0.5, 'center', p.id));
      }
    }
  }

  /** How far x-rayed a part is at t (0 not at all). */
  private xrayOf(id: string, list: PcbXray[] | undefined, t: number) {
    const x = list?.find((q) => q.id === id);
    if (!x || !(t >= x.at)) return 0;
    const gone = x.until === undefined || t < x.until ? 0 : EASE.enterSoft(clamp((t - x.until) / 0.35));
    return EASE.enterSoft(clamp((t - x.at) / DUR.move)) * (1 - gone);
  }

  /**
   * Draws the board at t (in sheet px, under the scene's camera). `t0` builds it: revealed out from its middle
   * on EASE.enterSoft over DUR.hero (default: up from the first frame). `xray` clears a BGA's body to 22% from
   * `at` over DUR.move, showing its balls, their dog-bone vias and the bus escaping them, until `until`.
   * `sheen` (0..1, default 1) is the light raking across its glossy mask and parts (and its dies' silicon).
   */
  draw(c: CanvasRenderingContext2D, t: number, o: { t0?: number; xray?: PcbXray[]; sheen?: number } = {}) {
    const t0 = o.t0, built = t0 === undefined ? 1 : EASE.enterSoft(clamp((t - t0) / DUR.hero));
    logEnter('board', 'draw', t0, (t0 ?? 0) + DUR.hero);
    for (const x of o.xray ?? []) logEnter('part', 'fade', x.at, x.at + DUR.move, { via: 'xray', id: x.id });
    if (built <= 0) return;
    const [W0, H0] = this.size, T = tonesOf(this.on);
    c.save();
    c.translate(this.at[0], this.at[1]);
    c.scale(this.scale, this.scale);
    const view = viewOf(c, 4), ppu = unitPx(c);
    if (!meets(view, [0, 0, W0, H0])) { c.restore(); return; }
    // (deep in a die, the die is all the frame shows: the board under it is not drawn)
    for (const d of this.dies.values()) {
      const x = (d.at[0] - this.at[0]) / this.scale, y = (d.at[1] - this.at[1]) / this.scale;
      if (view[0] >= x && view[1] >= y && view[2] <= x + d.size[0] && view[3] <= y + d.size[1]) { c.restore(); d.draw(c, t, { sheen: clamp(o.sheen ?? 1) }); return; }
    }
    if (built < 1) { c.beginPath(); c.arc(W0 / 2, H0 / 2, (Math.hypot(W0, H0) / 2) * built, 0, Math.PI * 2); c.clip(); }
    // the board: its mask, its cut edge
    c.beginPath(); c.roundRect(0, 0, W0, H0, 2);
    c.fillStyle = T.tone(0.065); c.fill();
    c.strokeStyle = T.tone(0.34); c.lineWidth = 2 / ppu; c.stroke();
    const geos = this.bins.seen(view);
    paintLooks(c, this.looks, ppu, T, () => geos);
    paintTexts(c, this.texts, view, ppu, T, this.on);
    paintLooks(c, OVER, ppu, T, () => geos);
    paintTexts(c, this.texts, view, ppu, T, this.on, TOP);
    const alphaOf = new Map<string, number>();
    for (const [id, g] of this.own) {
      const p = this.parts.get(id)!;
      if (!meets(boxOf(shrink(p.r, -1)), view)) continue;
      const k = this.xrayOf(id, o.xray, t), base = c.globalAlpha;
      alphaOf.set(id, 1 - 0.78 * k);
      if (k > 0) { c.globalAlpha = base * k; paintLooks(c, FOOT, ppu, T, () => [g.foot]); c.globalAlpha = base; }
      c.globalAlpha = base * (1 - 0.78 * k);
      paintLooks(c, BODY, ppu, T, () => [g.body]);
      c.globalAlpha = base;
    }
    const gloss = clamp(o.sheen ?? 1);
    if (this.on === 'ink') sheen(c, this.size, [], 0, gloss * 0.8);
    c.restore();
    for (const [id, d] of this.dies) d.draw(c, t, { alpha: alphaOf.get(id) ?? 1, sheen: gloss });
    c.save();
    c.translate(this.at[0], this.at[1]);
    c.scale(this.scale, this.scale);
    for (const id of this.own.keys()) {
      const base = c.globalAlpha;
      c.globalAlpha = base * (alphaOf.get(id) ?? 1);
      paintTexts(c, this.texts, view, ppu, T, this.on, id);
      c.globalAlpha = base;
    }
    if (built < 1) {
      c.strokeStyle = T.sw.type(0.6); c.lineWidth = 2 / ppu;
      c.beginPath(); c.arc(W0 / 2, H0 / 2, (Math.hypot(W0, H0) / 2) * built, 0, Math.PI * 2); c.stroke();
    }
    c.restore();
  }

  /**
   * A route's bus filling on its word (circuitBus down every trace, or only trace `trace`), from its `from`
   * part to its `to` part (`reverse`: the other way), each trace lit at its own copper width (2 px at least)
   * and kept out from under the parts' bodies, but for the parts in `show` (x-rayed ones).
   */
  fill(c: CanvasRenderingContext2D, t: number, id: string, t0: number | undefined, o: CircuitSignalOpts & { reverse?: boolean; trace?: number; show?: string[]; stagger?: number } = {}) {
    const rt = this.routes.get(id);
    if (!rt) {
      if (!this.warned.has(id)) { this.warned.add(id); console.warn(`Pcb: fill: no route '${id}' (${[...this.routes.keys()].join(', ')})`); }
      return [];
    }
    let paths = this.traces(id);
    if (o.trace !== undefined) paths = paths.slice(clamp(Math.round(o.trace), 0, paths.length - 1)).slice(0, 1);
    if (o.reverse) paths = paths.map((p) => [...p].reverse());
    const key = [...(o.show ?? [])].sort().join(',');
    let clip = this.clips.get(key);
    if (!clip) {
      clip = new Path2D();
      const [x, y, w, h] = this.rectOn([-5, -5, this.size[0] + 10, this.size[1] + 10]);
      clip.rect(x, y, w, h);
      for (const p of this.parts.values()) if (['bga', 'qfn', 'choke', 'polycap', 'conn'].includes(p.kind) && !(o.show ?? []).includes(p.id)) { const r = this.rectOn(p.r); clip.rect(r[0], r[1], r[2], r[3]); }
      this.clips.set(key, clip);
    }
    c.save();
    c.clip(clip, 'evenodd');
    const heads = circuitBus(c, paths, t, t0, { on: this.on, ...o, width: o.width ?? Math.max(2, rt.w * this.scale * unitPx(c)) });
    c.restore();
    return heads;
  }

  /** Names a part on its word (nameRect: on it, or called out with `leader`), in screen px. Returns the label's box. */
  name(c: CanvasRenderingContext2D, t: number, id: string, text: string, t0: number | undefined, o: CircuitNameOpts = {}) {
    const r = this.part(id);
    if (!r) { logEnter('mark', 'draw', t0, (t0 ?? 0) + 0.2, { via: 'name', text }); return null; }
    return nameRect(c, r, text, t, t0, this.on, o);
  }

  /** A part's real size as a dimension along a side (default the top): "45 mm" unless `text` says otherwise. */
  measure(c: CanvasRenderingContext2D, t: number, id: string, t0: number | undefined, o: { side?: 'top' | 'bottom' | 'left' | 'right'; offset?: number; text?: string; size?: number; alpha?: number } = {}) {
    const p = this.parts.get(id);
    if (!p) { logEnter('mark', 'draw', t0, (t0 ?? 0) + 0.35, { via: 'dimension' }); return; }
    const side = o.side ?? 'top';
    measureRect(c, this.rectOn(p.r), o.text ?? `${fmt(side === 'top' || side === 'bottom' ? p.r[2] : p.r[3])} mm`, t, t0, this.on, o);
  }

  /** A trace's width marked across it (widthMark) at `at` (0..1, default 0.5) along trace `trace` (default the middle one): "100 µm" unless `text` says otherwise. */
  traceWidth(c: CanvasRenderingContext2D, t: number, id: string, t0: number | undefined, o: { trace?: number; at?: number; text?: string; size?: number; alpha?: number; reach?: number } = {}) {
    const rt = this.routes.get(id);
    if (!rt || !rt.traces.length) { logEnter('mark', 'draw', t0, (t0 ?? 0) + 0.35, { via: 'widthMark' }); return; }
    const tr = rt.traces[clamp(Math.round(o.trace ?? (rt.traces.length - 1) / 2), 0, rt.traces.length - 1)]!, L = lengths(tr);
    const s = L[L.length - 1]! * clamp(o.at ?? 0.5), { at } = upTo(tr, L, s), ahead = upTo(tr, L, Math.min(L[L.length - 1]!, s + 0.05)).at, back = upTo(tr, L, Math.max(0, s - 0.05)).at;
    const dx = ahead[0] - back[0], dy = ahead[1] - back[1], d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d, hw = rt.w / 2;
    widthMark(c, this.toSheet([at[0] + nx * hw, at[1] + ny * hw]), this.toSheet([at[0] - nx * hw, at[1] - ny * hw]), o.text ?? `${Math.round(rt.w * 1000)} µm`, t, t0, { on: this.on, size: o.size, alpha: o.alpha, reach: o.reach });
  }

  /** A Cam2D key's x, y, z framing a part, or the board (circuitFrame). */
  frame(id?: string, o: { fill?: number; at?: P; tall?: number } = {}) {
    return circuitFrame((id && this.part(id)) || this.rect, o);
  }
}
