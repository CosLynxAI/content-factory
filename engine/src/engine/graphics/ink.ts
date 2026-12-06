// The hand's ink: every drawn line of the kit, one model. A drawing is strokes, built once (in init, from its own
// seed of 1 or more), inked by one pen (a preset: a whiteboard marker, a pencil, a brush pen, a plotter's hot pen,
// a technical pen, a burin, charcoal), filled by one hatch engine (inkFill) and timed by one plan: drawn on by
// length, each stroke on a hand's minimum-jerk speed curve (smootherstep: it speeds up, then slows to land), the
// pen lifting and travelling between strokes, on twos (12 drawings a second inside the 30 fps render), from its
// word. Geometry comes from rough.js (`hand` its wobble and overshoot; `hand: 0` the exact shape, as a plotter or a
// drafting pen draws it), the ink from perfect-freehand's pressure outline (a stroke lands thin, runs full and
// lifts thin; the flat pens rule one width), a closed shape's outline drawn heavier on the side away from the
// light. Labels are written by the same pen (inkWrite) and placed by one solver (inkLabels); a picture of parts on
// their words is an InkPicture. Both libraries are vendored (src/engine/vendor): rough.js only with a seed of 1 or
// more (seed 0 falls back to Math.random). The light-side weight and square-root taper (brushStroke), the hand's
// hatch (patches, stroke ends, tone as width, three crossing sets, constant spacing on screen), the contour hand
// (wander, a second pass, lifts), the displacement boil, the charcoal tooth and the marker texture fill are
// ported from drawn-by-code (MIT, Copyright (c) 2026 illodev; vendor/drawn-by-code/LICENSE, THIRD_PARTY.md).
// A fill may instead be painted pixel by pixel (inkFill modes wash, dry, carve, grain: claude-drawing-skill's
// watercolor, drybrush, linocut and editorial materials), each pixel with its arrival time so the draw-on is the
// material's own; inkReveal schedules any look's parts stage by stage (masses, shapes, detail, texture: paint-mv-skills)
// and inkTooth lays the paper's grain over the frame (both MIT; vendor/*/LICENSE, THIRD_PARTY.md).
//
//   const box = inkRect([200, 760, 300, 180], { seed: 11, pen: 'brush', fill: 'hatch' });       // in init()
//   const link = inkArrow([500, 850], [760, 1100], { seed: 12, curve: 0.12 });
//   drawInk(c, box, tf, said('cache'), { dur: 0.5, pen: true });                                  // render(), sheet px
//   drawInk(c, link, tf, said('asks'), { dur: 0.35 });
//   inkWrite(c, 'cache', 210, 730, tf, said('cache'), { size: 84 });
import rough from '../vendor/roughjs/rough.js';
import type { RoughDrawable, RoughOptions } from '../vendor/roughjs/rough.js';
import { getStroke } from '../vendor/perfect-freehand/index.js';
import { clamp, lerp, noise1, cadence, frameIdx, smootherstep, mulberry32, hash, TAU, EASE } from '../util';
import { rgba, LIN, shade } from '../palette';
import { markCanvas } from '../legible';
import { logEnter, logMotion } from '../motionlog';
import { strokeText, type StrokeFontName, type StrokeText } from '../stroke';
import { READ_FOOT, SAFE } from '../spoken';
import type { LineBatch } from '../lines';
import { FROZEN_CANVASES } from '../gl';
import { swatch, typeColor, type Surface } from './swatch';
import type { MorphOutline } from './morph';
import type { PaperKind } from './props';
import { boolParam } from './params';

type P = [number, number];
type Rect = [number, number, number, number];
type RGB = [number, number, number];

/**
 * The pen a drawing is inked with: a bullet 'marker' (9 px, a whiteboard marker on a phone frame), a 'pencil' (2.6
 * px graphite: it wanders, goes over a line twice, lifts, catches the tooth), a 'brush' pen (12 px, hard thick and
 * thin), a 'plotter' (3 px, one width, white-hot at the pen cooling through the accent), a 'technical' pen (one
 * width a line kind, its nib hot), a 'burin' (an engraver's lozenge, swelling and tapering at both ends),
 * 'charcoal' (6-14 px, soft, in the paper's tooth) or a 'fineliner' (3.5 px, a felt pen's even line with a hand's
 * slight wander: the line of a line-and-wash card, an editorial print's key line), 'rough' (rough.js's own line: one
 * width, its wobble, bowing and second pass as the library draws them on a page) or 'freehand' (perfect-freehand's
 * pen: a bold round nib that lands thin, runs full and lifts thin).
 */
export type Pen = 'marker' | 'pencil' | 'brush' | 'plotter' | 'technical' | 'burin' | 'charcoal' | 'fineliner' | 'rough' | 'freehand';
/** An ink: a role of the swatch the drawing is on ('type', 'accent', 'accentType': the accent dark enough for type, 'rule') or a palette colour. Writing in 'accent' takes 'accentType'. */
export type Ink = 'type' | 'accent' | 'accentType' | 'rule' | string;
/** What a stroke is: a part's outline, a hidden or centre line (drafting), construction set out ahead of the pen, hatch, a letter. */
export type InkRole = 'outline' | 'hidden' | 'centre' | 'construction' | 'hatch' | 'letter';
/**
 * How a region is filled: 'hatch' (one set of a hand's strokes, its tone their width), 'cross' (a crossing set in
 * the darks), 'engrave' (three crossing sets by tone, the burin's), 'section' (drafting's ruled lines), 'marker'
 * (short translucent strokes of one hue, coloured in with a marker), 'solid' (wiped in), or painted, pixel by pixel
 * (InkPaintOpts): 'wash' (a watercolour glaze: wet edge, granulation, blooms; it floods in), 'dry' (opaque paint in
 * dry-brush lanes with combed ends; laid lane by lane), 'carve' (a linocut block: salty ink, V-gouge cuts by tone;
 * rolled, then cut) or 'grain' (a spot ink in stochastic grain with halftone shade, out of register; printed).
 */
export type InkFillMode = 'hatch' | 'cross' | 'engrave' | 'section' | 'marker' | 'solid' | 'wash' | 'dry' | 'carve' | 'grain';

interface PenSpec {
  /** Full width, px. */
  width: number;
  /** The pressure where it lands and lifts (a short stroke's, a long one's) and its slow waver. */
  land: [number, number];
  lift: [number, number];
  waver: number;
  /** px it takes to land and to lift. */
  taper: [number, number];
  /** How much heavier a closed outline's side away from the light is drawn. */
  light: number;
  /** The contour hand: px it wanders off the true line, the share it goes over twice, the share it lifts. */
  wander: number;
  double: number;
  lifts: number;
  /** How much the ink catches only the paper's tooth (0: an even ink). */
  tooth: number;
  /** A landed line's boil, px (0: it never boils). */
  boil: number;
  /** Hatch width as a share of the line's. */
  fillWidth: number;
  /** One width, ruled (the plotter, the technical pen). */
  flat?: boolean;
  /** 'trail': white-hot at the pen, cooling through the accent behind it; 'head': only its nib is hot. */
  heat?: 'trail' | 'head';
  /** rough.js run at its own page scale, this many px a page px (a phone's pixel ratio): its wobble, bowing, second pass and hachure at the size the library draws them, and its own fills. */
  css?: number;
  /** perfect-freehand's own stroke options (thinning, smoothing, streamline) over the pressure curve. */
  freehand?: boolean;
}

/** The pens (see Pen). */
export const PENS: Record<Pen, PenSpec> = {
  marker: { width: 9, land: [0.5, 0.5], lift: [0.55, 0.55], waver: 0.08, taper: [18, 34], light: 0.25, wander: 0, double: 0, lifts: 0, tooth: 0, boil: 1, fillWidth: 0.5 },
  pencil: { width: 2.6, land: [0.7, 0.7], lift: [0.75, 0.75], waver: 0.06, taper: [18, 34], light: 0.15, wander: 1, double: 0.15, lifts: 0.1, tooth: 0.35, boil: 0.7, fillWidth: 0.75 },
  brush: { width: 12, land: [0.7, 0.14], lift: [0.7, 0.12], waver: 0.22, taper: [46, 90], light: 0.5, wander: 0, double: 0, lifts: 0, tooth: 0, boil: 1.2, fillWidth: 0.32 },
  plotter: { width: 3, land: [1, 1], lift: [1, 1], waver: 0, taper: [0, 0], light: 0, wander: 0, double: 0, lifts: 0, tooth: 0, boil: 0, fillWidth: 0.55, flat: true, heat: 'trail' },
  technical: { width: 3, land: [1, 1], lift: [1, 1], waver: 0, taper: [0, 0], light: 0, wander: 0, double: 0, lifts: 0, tooth: 0, boil: 0, fillWidth: 0.5, flat: true, heat: 'head' },
  burin: { width: 2.4, land: [0.14, 0.14], lift: [0.14, 0.14], waver: 0.12, taper: [40, 40], light: 0.3, wander: 0.5, double: 0, lifts: 0, tooth: 0, boil: 0, fillWidth: 1 },
  charcoal: { width: 10, land: [0.6, 0.6], lift: [0.6, 0.6], waver: 0.18, taper: [30, 50], light: 0.3, wander: 1.5, double: 0.25, lifts: 0.12, tooth: 0.6, boil: 1.5, fillWidth: 0.7 },
  fineliner: { width: 3.5, land: [0.85, 0.8], lift: [0.85, 0.8], waver: 0.07, taper: [8, 16], light: 0.2, wander: 0.7, double: 0, lifts: 0.04, tooth: 0, boil: 0.6, fillWidth: 0.5 },
  rough: { width: 3.6, land: [1, 1], lift: [1, 1], waver: 0, taper: [0, 0], light: 0, wander: 0, double: 0, lifts: 0, tooth: 0, boil: 0, fillWidth: 0.75, flat: true, css: 2.4 },
  freehand: { width: 16, land: [1, 1], lift: [1, 1], waver: 0, taper: [0, 0], light: 0, wander: 1.4, double: 0, lifts: 0, tooth: 0, boil: 0.8, fillWidth: 0.4, freehand: true },
};
/** Where the light comes from by default (up and left): a closed outline's lower right is drawn heavier. */
const LIGHT: P = [-0.55, -0.85];
/** A pen lifting and travelling to the next stroke counts as this share of the distance it travels (px of drawing). */
const LIFT = 0.35;
/** The plotter's heat: white-hot this long behind the pen, the accent until this long, then its rest colour. */
const HOT = 0.06, WARM = 0.4;

/** How a shape is drawn (built once, in init). */
export interface InkOpts {
  /** Its own whole seed, 1 or more (rough.js falls back to Math.random on 0, and draws on seed + 1 too): the same seed draws the same hand. */
  seed: number;
  /** How far the hand wanders, rough.js's roughness: default 0, the exact shape with the pen's own pressure (wobble is a pen the film chooses: 0.6 a careful hand, 1 a sketch, 1.6 a hurried one; the 'rough' pen defaults to 1). */
  hand?: number;
  /** How much a straight line bows (default 1). */
  bow?: number;
  pen?: Pen;
  /** The line's full width, px (default the pen's). */
  width?: number;
  /** The outline's ink (default 'type'). */
  ink?: Ink;
  /** A fill laid inside it after the outline (default none). */
  fill?: InkFillMode | false;
  /** The fill's ink (default 'accent'). */
  fillInk?: Ink;
  /** Hatch spacing, px (default 14 by a marker; 5-8 a pencil or a burin). */
  gap?: number;
  /** Hatch angle, degrees (default -41). */
  angle?: number;
  /** The fill's tone 0..1 (its strokes' width, and the crossing sets past 0.45 and 0.75), or a tone at each point (default by mode; the engraving's falls off to the light). */
  tone?: number | ((x: number, y: number) => number);
  /** A hatch line's width, px (default the pen's share of the line's). */
  fillWidth?: number;
  /** The outline gone over twice, as Excalidraw draws it (default false: one confident stroke). */
  twice?: boolean;
  /** Draw the outline at all (default true; false leaves the fill alone). */
  outline?: boolean;
  /** Where the light comes from (default up and left): the outline is heavier on the side away from it. */
  light?: P;
  /** Hatch spacing held on screen under a camera's zoom (two finer sets fade in as it comes in, so hatching never swells in a dive). */
  screen?: boolean;
  /** What its strokes are (default 'outline') and the part they belong to (default 0). */
  role?: InkRole;
  part?: number;
}

/** One stroke of a drawing: its points in drawing order, their running lengths and the pen's pressure at each. */
export interface InkStroke {
  pts: P[];
  L: number[];
  len: number;
  /** A fill stroke (drawn in the fill's phase, in the fill's ink). */
  fill: boolean;
  role: InkRole;
  part: number;
  width: number;
  /** 0..1 at each point: the line's width there over its full width (a stroke lands and lifts thin). */
  p: number[];
  /** Its ink's strength (a second pass of the hand is fainter). */
  alpha: number;
  /** A flat pen's dashes, px (a hidden line, a centre line). */
  dash?: number[];
  /** A finer hatch set for a closer camera (screen: 1 from 2x zoom, 2 from 4x). */
  octave?: number;
}

/** A drawing built for the hand: its strokes in drawing order (the outlines', then the fill's), ready to draw on. */
export interface InkShape {
  strokes: InkStroke[];
  /** Solid fills, wiped in during the fill's phase. */
  solid: P[][];
  /** A marker fill: its strokes as one picture, coloured in across the region during the fill's phase. */
  marker: MarkerFill | null;
  /** A painted fill (wash, dry, carve, grain): laid in by its own material during the fill's phase. */
  paint?: InkPaint | null;
  /** The region it encloses (its true outline, for a fill and a clip). */
  region: P[][];
  /** The outline's length and the fill's, px. */
  length: number;
  fillLength: number;
  box: Rect;
  ink: Ink;
  fillInk: Ink;
  pen: Pen;
  seed: number;
  /** The px (RMS) its outline wanders off the geometry it planned, and whether the film chose that wobble (a hand, or a pen that wanders by design): the motion log's `pen` event. */
  wobble: number;
  wobbly: boolean;
  /** The outline as one closed contour, for a Morph into the clean shape (sketch-to-snap). */
  outline(): MorphOutline;
}

interface MarkerFill { region: P[][]; colour: string; angle: number; seed: number; box: Rect; canvas?: HTMLCanvasElement | null }

const lengths = (pts: P[]) => {
  const L = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  return L;
};
/** [x0, y0, x1, y1] of points. @internal */
export const bbox = (pts: P[]): [number, number, number, number] => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return [x0, y0, x1, y1];
};

/**
 * The part of a polyline between arc lengths `from` and `to` (px from its start, clamped to it), its end points
 * interpolated: a line drawn on, a route trimmed to its travelled part, the stretch of a path a mark rides.
 * Empty when `to` <= `from` or the polyline has under two points.
 */
export function trim(pts: P[], from: number, to: number, L: number[] = lengths(pts)): P[] {
  const n = pts.length, total = L[n - 1] ?? 0;
  const a = clamp(from, 0, total), b = clamp(to, 0, total);
  if (n < 2 || b <= a) return [];
  const at = (s: number): [P, number] => {
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (L[m]! <= s) lo = m; else hi = m; }
    const d = L[hi]! - L[lo]!, u = d > 0 ? (s - L[lo]!) / d : 0;
    return [[lerp(pts[lo]![0], pts[hi]![0], u), lerp(pts[lo]![1], pts[hi]![1], u)], hi];
  };
  const [p0, i0] = at(a), [p1, i1] = at(b);
  const out: P[] = [p0];
  for (let i = i0; i < i1; i++) if (L[i]! > a) out.push(pts[i]!);
  out.push(p1);
  return out;
}

/** Each point's pressure along a stroke of the pen: it lands thin, runs full with a slow waver, and lifts thin (a flat pen: one width). */
function pressure(L: number[], pen: Pen, seed: number): number[] {
  const P = PENS[pen], len = L[L.length - 1] ?? 0;
  if (P.flat) return L.map(() => 1);
  // (a short stroke, a t's bar or an i's dot, keeps its weight: a brush thins it only as it lengthens)
  const short = clamp(len / 140), land = lerp(P.land[0], P.land[1], short), lift = lerp(P.lift[0], P.lift[1], short);
  // (the burin's lozenge swells to its middle and thins away: it lands and lifts over nearly half of it)
  const inLen = Math.min(P.taper[0], len * (pen === 'burin' ? 0.45 : 0.3)), outLen = Math.min(P.taper[1], len * 0.45);
  return L.map((s) => {
    const k = (land + (1 - land) * smootherstep(0, Math.max(1, inLen), s)) * (lift + (1 - lift) * (1 - smootherstep(len - Math.max(1, outLen), len, s)));
    return clamp(k * (1 + P.waver * noise1(s / 70, seed)), 0.18, 1);
  });
}

/**
 * perfect-freehand's simulated pressure (its getStroke's own recurrence) run on a hand's timeline: the pen samples
 * at a steady rate, so its points crowd where the hand is slow (setting off, landing, turning a corner) and spread
 * where it cruises; crowded points press the ink wide, spread ones thin it. `size` is the library's size.
 */
function handPressure(f: P[], L: number[], size: number): number[] {
  const len = L[L.length - 1] ?? 0, n = f.length, acc = Math.min(len * 0.35, 90);
  // (the hand slows into a turn: the angle over about 14 px either side)
  const turn = f.map((q, i) => {
    const a = f[Math.max(0, i - 2)]!, b = f[Math.min(n - 1, i + 2)]!, ax = q[0] - a[0], ay = q[1] - a[1], bx = b[0] - q[0], by = b[1] - q[1], la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    return la && lb ? lerp(0.25, 1, clamp(((ax * bx + ay * by) / (la * lb) + 0.2) / 1.2)) : 1;
  });
  let pr = 0.5;
  return L.map((s, i) => {
    const v = Math.max(0.12, smootherstep(0, Math.max(1, acc), s) * (1 - smootherstep(len - Math.max(1, acc), len, s))) * turn[i]!;
    // (the library per sample: r = min(1, d / size), p += (min(1, 1 - r) - p) * r * 0.275; g / d samples to this point)
    const d = size * 0.7 * v, r = Math.min(1, d / size), target = Math.min(1, 1 - r), g = i ? s - L[i - 1]! : 0;
    pr = target + (pr - target) * Math.pow(1 - r * 0.275, g / d);
    return pr;
  });
}

/** A polyline resampled at most `step` px apart (the hand's offsets need a point every few px). */
function fine(pts: P[], step: number): P[] {
  const out: P[] = [];
  for (let i = 0; i < pts.length; i++) {
    const q = pts[i]!;
    if (i) {
      const p = pts[i - 1]!, d = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.ceil(d / step);
      if (d < 0.05) continue;
      for (let k = 1; k < n; k++) out.push([lerp(p[0], q[0], k / n), lerp(p[1], q[1], k / n)]);
    }
    out.push(q);
  }
  return out;
}
/** The unit normal at each point (the left one: y down, it points right of the way the line runs). */
function normals(pts: P[]): P[] {
  return pts.map((_, i) => {
    const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(pts.length - 1, i + 1)]!, dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
    return [-dy / d, dx / d];
  });
}

interface StrokeIn { fill: boolean; width: number; pen: Pen; seed: number; role: InkRole; part: number; centre?: P; light?: P; alpha?: number; dash?: number[]; octave?: number }
/**
 * A polyline as the pen's strokes (none when it is too short to see): densely sampled for its pressure; a closed
 * shape's outline (`centre` given) heavier on the side away from the light; by a pencil, charcoal or a burin
 * drawn as a hand draws it: wandering off the true line, lifting here and there, gone over a second time, fainter,
 * where it slows.
 */
function strokesOf(pts: P[], o: StrokeIn): InkStroke[] {
  const P0 = PENS[o.pen], hand = !o.fill && o.role !== 'letter' && !P0.flat;
  let f = fine(pts, 7);
  let L = lengths(f), len = L[L.length - 1] ?? 0;
  if (f.length < 2 || len < 1.5) return [];
  const mk = (q: P[], p: number[], alpha: number): InkStroke => { const QL = lengths(q); return { pts: q, L: QL, len: QL[QL.length - 1] ?? 0, fill: o.fill, role: o.role, part: o.part, width: o.width, p, alpha, ...(o.dash ? { dash: o.dash } : {}), ...(o.octave ? { octave: o.octave } : {}) }; };
  let n = normals(f);
  if (hand && P0.wander > 0) {
    // (the wander is the hand's, fixed to the line: low, about one swing every 60 px)
    f = f.map((q, i) => { const w = P0.wander * noise1(L[i]! / 60, o.seed + 0.37); return [q[0] + n[i]![0] * w, q[1] + n[i]![1] * w]; });
    L = lengths(f); len = L[L.length - 1]!; n = normals(f);
  }
  let p = P0.freehand ? handPressure(f, L, o.width / 0.8) : pressure(L, o.pen, o.seed);
  // (a letter's turns come every few px: pooled at each it would fill its own counters, so it keeps a third of the swing)
  if (P0.freehand && o.role === 'letter') p = p.map((v) => 0.3 + (v - 0.3) * 0.35);
  if (o.centre && P0.light > 0) {
    // the light-side weight: the outward normal (away from the shape's middle) against the shadow's direction
    const lt = o.light ?? LIGHT, ll = Math.hypot(lt[0], lt[1]) || 1, sx = -lt[0] / ll, sy = -lt[1] / ll;
    p = p.map((v, i) => {
      const q = f[i]!, nn = n[i]!, out = (q[0] - o.centre![0]) * nn[0] + (q[1] - o.centre![1]) * nn[1] >= 0 ? 1 : -1;
      return clamp(v * (1 + P0.light * out * (nn[0] * sx + nn[1] * sy)), 0.18, 1.6);
    });
  }
  const out: InkStroke[] = [];
  // the lifts: where a slow noise of the line passes a band the pen is off the paper
  const lifted = (s: number) => hand && P0.lifts > 0 && len > 60 && (() => { const v = 0.5 + 0.5 * noise1(s / 90, o.seed + 7.1); return v > 0.78 && v < 0.78 + P0.lifts; })();
  let run: number[] = [];
  const flush = () => {
    if (run.length >= 2) out.push(mk(run.map((i) => f[i]!), run.map((i) => p[i]!), o.alpha ?? 1));
    run = [];
  };
  for (let i = 0; i < f.length; i++) { if (lifted(L[i]!)) flush(); else run.push(i); }
  flush();
  if (hand && P0.double > 0) {
    // the second pass: where another slow noise passes a band, the hand goes over the line again, a px off and fainter
    run = [];
    const second = (s: number) => { const v = 0.5 + 0.5 * noise1(s / 140, o.seed + 3.3); return v > 0.55 && v < 0.55 + P0.double * 1.6; };
    const push = () => {
      if (run.length >= 4) out.push(mk(run.map((i) => { const w = 1.1 + P0.wander * 0.6 * noise1(L[i]! / 45, o.seed + 9.9); return [f[i]![0] + n[i]![0] * w, f[i]![1] + n[i]![1] * w] as P; }), run.map((i) => p[i]! * 0.7), (o.alpha ?? 1) * 0.42));
      run = [];
    };
    for (let i = 0; i < f.length; i++) { if (second(L[i]!)) run.push(i); else push(); }
    push();
  }
  return out;
}

/** rough.js's op sets as polylines: each `move` starts a stroke, each cubic sampled by its chord. */
function polylines(ops: RoughDrawable['sets'][number]['ops']): P[][] {
  const out: P[][] = [];
  let cur: P[] | null = null;
  ops.forEach((o, i) => {
    const d = o.data;
    if (o.op === 'move') {
      // (a path's next segment that carries on smoothly from where the last one ended, as a rounded corner off a
      // straight, is one stroke: the hand never lifts there; a sharp corner is a new stroke, as a hand draws it)
      const nx = ops[i + 1], e = cur?.[cur.length - 1], b = cur?.[cur.length - 2];
      if (cur && e && b && nx && nx.op !== 'move' && Math.hypot(d[0]! - e[0], d[1]! - e[1]) < 8) {
        const a0 = Math.atan2(e[1] - b[1], e[0] - b[0]), a1 = Math.atan2(nx.data[1]! - d[1]!, nx.data[0]! - d[0]!);
        if (Math.abs(Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0))) < 0.6) { cur.push([d[0]!, d[1]!]); return; }
      }
      cur = [[d[0]!, d[1]!]]; out.push(cur); return;
    }
    if (!cur) return;
    const p = cur[cur.length - 1]!;
    if (o.op === 'lineTo') { cur.push([d[0]!, d[1]!]); return; }
    const n = clamp(Math.ceil(Math.hypot(d[4]! - p[0], d[5]! - p[1]) / 5), 2, 48);
    for (let k = 1; k <= n; k++) {
      const u = k / n, v = 1 - u;
      cur.push([v * v * v * p[0] + 3 * v * v * u * d[0]! + 3 * v * u * u * d[2]! + u * u * u * d[4]!, v * v * v * p[1] + 3 * v * v * u * d[1]! + 3 * v * u * u * d[3]! + u * u * u * d[5]!]);
    }
  });
  return out;
}

const generator = rough.generator();

/** How far a drawing's hand wanders: the exact shape unless the film asks for a hand; the 'rough' pen is rough.js's own line, wobble and all. */
const handOf = (o: InkOpts) => o.hand ?? (o.pen === 'rough' ? 1 : 0);
/** True when the film chose a wobbly line: a hand, or a pen that wanders or is rough.js's own by design. */
const wobbly = (o: InkOpts) => handOf(o) > 0 || PENS[o.pen ?? 'marker'].wander > 0 || !!PENS[o.pen ?? 'marker'].css;
/**
 * The px (RMS) a drawing's lines wander off the geometry it planned (`exact`): the hand's offsets from it and the pen's
 * own wander (a flat pen has none), by points along the lines every 7 px.
 */
function wobbleOf(lines: P[][], exact: P[][], pen: Pen): number {
  const segs = exact.flatMap((l) => l.slice(1).map((q, i) => [l[i]!, q] as [P, P]));
  let sum = 0, n = 0;
  if (segs.length) for (const p of lines.flatMap((l) => fine(l, 7))) {
    let best = Infinity;
    for (const [a, b] of segs) {
      const dx = b[0] - a[0], dy = b[1] - a[1], k = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1));
      best = Math.min(best, Math.hypot(p[0] - a[0] - k * dx, p[1] - a[1] - k * dy));
    }
    sum += best * best; n++;
  }
  const wander = PENS[pen].flat ? 0 : PENS[pen].wander / Math.SQRT2;
  return Math.hypot(n ? Math.sqrt(sum / n) : 0, wander);
}

/** rough.js's options for an outline (single or twice; never a rough.js fill: the fills are inkFill's). */
function roughOpts(o: InkOpts): RoughOptions {
  // (rough.js draws `twice` on seed + 1: a seed under 1, or not whole, reaches 0 there)
  if (!Number.isInteger(o.seed) || o.seed < 1) throw new Error('ink: a seed of 1 or more, whole, for every shape (rough.js draws at random on 0, and draws twice on seed + 1)');
  if (o.fill && !(FILL_MODES as readonly string[]).includes(o.fill)) throw new Error(`ink: fill "${o.fill}" is not one of ${FILL_MODES.join(', ')}`);
  return { seed: o.seed, roughness: handOf(o), bowing: handOf(o) === 0 ? 0 : o.bow ?? 1, disableMultiStroke: !o.twice };
}
const FILL_MODES = ['hatch', 'cross', 'engrave', 'section', 'marker', 'solid', 'wash', 'dry', 'carve', 'grain'] as const;
const PAINT_MODES = ['wash', 'dry', 'carve', 'grain'] as const;

/**
 * A drawing from its outline's polylines (`lines`, by rough.js or exact) and the region it encloses (null for an
 * open line), with its fill laid inside.
 */
function build(lines: P[][], region: P[][] | null, o: InkOpts, extra: P[][] = [], exact: P[][] = lines): InkShape {
  const pen = o.pen ?? 'marker', spec = PENS[pen], width = o.width ?? spec.width, role = o.role ?? 'outline', part = o.part ?? 0;
  // (gone over twice, rough draws each edge's two passes back to back: the hand goes round once, then again)
  const outlineLines = lines.length;
  if (o.twice) lines = [...lines.filter((_, i) => i % 2 === 0), ...lines.filter((_, i) => i % 2 === 1)];
  if (o.outline === false) lines = [];
  else lines = [...lines, ...extra];
  const all = region?.flat() ?? lines.flat(), [rx0, ry0, rx1, ry1] = bbox(all.length ? all : [[0, 0]]);
  const centre: P | undefined = region && region.length ? [(rx0 + rx1) / 2, (ry0 + ry1) / 2] : undefined;
  const strokes: InkStroke[] = lines.flatMap((pts, i) => strokesOf(pts, { fill: false, width, pen, seed: o.seed * 31 + i, role, part, centre, light: o.light }));
  let solid: P[][] = [], marker: MarkerFill | null = null, paint: InkPaint | null = null;
  if (o.fill && region && region.length) {
    const f = fillOf(region, { ...o, pen, part });
    strokes.push(...f.strokes); solid = f.solid; marker = f.marker; paint = f.paint;
  }
  // (the box holds a fill too: with no outline it is all there is, and its wipe runs across this box)
  const [x0, y0, x1, y1] = bbox([...strokes.flatMap((s) => s.pts), ...solid.flat(), ...(marker || paint ? region!.flat() : [])]);
  const firstPass = o.twice ? Math.ceil(outlineLines / 2) : outlineLines;
  return {
    strokes, solid, marker, paint, region: region ?? [],
    length: strokes.filter((s) => !s.fill).reduce((a, s) => a + s.len, 0),
    fillLength: strokes.filter((s) => s.fill).reduce((a, s) => a + s.len, 0),
    box: x0 <= x1 ? [x0, y0, x1 - x0, y1 - y0] : [0, 0, 0, 0],
    ink: o.ink ?? 'type', fillInk: o.fillInk ?? 'accent', pen, seed: o.seed, wobble: wobbleOf(lines.slice(0, outlineLines), exact, pen), wobbly: wobbly(o),
    outline: () => [o.outline === false ? [] : lines.slice(0, firstPass).flatMap((pts) => fine(pts, 7))],
  };
}

const ring = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n: number): P[] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
const rough0 = (d: RoughDrawable) => d.sets.filter((s) => s.type === 'path').flatMap((s) => polylines(s.ops));
/** rough.js's drawing made at its pen's page scale (`make` given the factor down to it), scaled back up. */
const roughAt = (o: InkOpts, make: (k: number) => RoughDrawable): P[][] => {
  const s = PENS[o.pen ?? 'marker'].css ?? 1;
  return s === 1 ? rough0(make(1)) : rough0(make(1 / s)).map((l) => l.map(([x, y]): P => [x * s, y * s]));
};
const scaled = (pts: P[], k: number) => (k === 1 ? pts : pts.map(([x, y]): P => [x * k, y * k]));
/**
 * SVG path data with every coordinate (an arc's radii too) times k; an arc's turn and flags kept. `from`: the origin
 * [x, y] the path is measured from (a viewBox's), taken off every absolute point first, so it lands at 0, 0.
 */
export function scalePath(d: string, k: number, from?: [number, number]) {
  if (k === 1 && !from?.[0] && !from?.[1]) return d;
  let cmd = '', raw = '', i = 0, started = false;
  return d.replace(/([MmLlHhVvCcSsQqTtAaZz])|([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g, (m, c?: string) => {
    if (c) { started = cmd !== ''; cmd = c.toUpperCase(); raw = c; i = 0; return m; }
    const keep = cmd === 'A' && [2, 3, 4].includes(i % 7);
    // (a path's first moveto is absolute even in lower case; the x of a point is its even argument, an arc's the sixth)
    const abs = raw === cmd || (!started && raw === 'm' && i < 2), axis = cmd === 'H' ? 0 : cmd === 'V' ? 1 : cmd === 'A' ? i % 7 - 5 : i % 2;
    i++;
    if (keep) return m;
    return String((Number(m) - (abs && (axis === 0 || axis === 1) ? from?.[axis] ?? 0 : 0)) * k);
  });
}

/** A rectangle [x, y, w, h]: four strokes round it, each landing a little past the corner (`hand: 0`: one stroke round it). */
export function inkRect(r: Rect, o: InkOpts): InkShape {
  const [x, y, w, h] = r, poly: P[] = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const ro = roughOpts(o);
  const ex = [[...poly, poly[0]!]];
  return build(handOf(o) === 0 ? ex : roughAt(o, (k) => generator.rectangle(x * k, y * k, w * k, h * k, ro)), [poly], o, [], ex);
}

/** An ellipse about (cx, cy), radii rx and ry, in one stroke that overshoots its start (a ring round a thing: `twice`). */
export function inkEllipse(cx: number, cy: number, rx: number, ry: number, o: InkOpts): InkShape {
  const poly = ring(cx, cy, rx, ry, 0, TAU, 96).slice(0, -1), ro = roughOpts(o);
  const ex = [[...poly, poly[0]!]];
  return build(handOf(o) === 0 ? ex : roughAt(o, (k) => generator.ellipse(cx * k, cy * k, rx * 2 * k, ry * 2 * k, ro)), [poly], o, [], ex);
}

/** A line from a to b. */
export function inkLine(a: P, b: P, o: InkOpts): InkShape {
  const ro = roughOpts({ ...o, fill: false });
  const ex = [[a, b]];
  return build(handOf(o) === 0 ? ex : roughAt(o, (k) => generator.line(a[0] * k, a[1] * k, b[0] * k, b[1] * k, ro)), null, { ...o, fill: false }, [], ex);
}

/** A polyline through `pts` (`closed`: a polygon, which a fill fills), one edge a stroke (`hand: 0`: one stroke). */
export function inkPoly(pts: P[], o: InkOpts & { closed?: boolean }): InkShape {
  if (pts.length < 2) return build([], null, { ...o, fill: false });
  const ro = roughOpts(o), closed = !!o.closed && pts.length > 2;
  const ex = [closed ? [...pts, pts[0]!] : pts];
  const lines = handOf(o) === 0 ? ex : roughAt(o, (k) => (closed ? generator.polygon(scaled(pts, k), ro) : generator.linearPath(scaled(pts, k), ro)));
  return build(lines, closed ? [pts] : null, closed ? o : { ...o, fill: false }, [], ex);
}

/** Any SVG path data (M, L, C, Q, A, Z...): an icon, a building, a coast, a hand-drawn chart line. Its closed subpaths are its region. */
export function inkPath(d: string, o: InkOpts): InkShape {
  const ro = roughOpts(o);
  // (its region, exactly: rough.js's own path parser with no hand at all)
  const exact = generator.path(d, { seed: o.seed, roughness: 0, bowing: 0, disableMultiStroke: true, fill: '#000', fillStyle: 'solid' });
  const region = exact.sets.filter((s) => s.type === 'fillPath').flatMap((s) => polylines(s.ops)).filter((q) => q.length > 2);
  const ex = rough0(exact);
  const lines = handOf(o) === 0 ? ex : roughAt(o, (k) => generator.path(scalePath(d, k), ro));
  return build(lines, region, o, [], ex);
}

/**
 * An arrow from a to b: its shaft bowed sideways by `curve` (a fraction of its length, default 0.12; negative bows
 * the other way), then its head in one stroke, wing to tip to wing (`head` px, default 22 + 2.4 x the width).
 */
export function inkArrow(a: P, b: P, o: InkOpts & { curve?: number; head?: number }): InkShape {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len < 1e-6) return build([], null, { ...o, fill: false });
  const bend = o.curve ?? 0.12, ro = roughOpts({ ...o, fill: false });
  const mid: P = [(a[0] + b[0]) / 2 - ((b[1] - a[1]) / len) * bend * len, (a[1] + b[1]) / 2 + ((b[0] - a[0]) / len) * bend * len];
  const ex = [quad(a, mid, b)];
  const shaft = handOf(o) === 0 ? ex : roughAt(o, (k) => generator.curve(scaled([a, mid, b], k), ro));
  // the head along the shaft's own last stretch, its wings a hand's: not quite equal, not quite symmetric
  const line = shaft[0] ?? [a, b];
  const tip = line[line.length - 1]!, back = trim(line, 0, Math.max(0, lengths(line).at(-1)! - 26)).at(-1) ?? a;
  const ang = Math.atan2(tip[1] - back[1], tip[0] - back[0]), rnd = mulberry32(o.seed * 7 + 3);
  const H = o.head ?? 22 + 2.4 * (o.width ?? PENS[o.pen ?? 'marker'].width);
  const wing = (side: number): P => {
    const w = ang + Math.PI + side * (0.42 + rnd() * 0.1), l = H * (0.88 + rnd() * 0.22);
    return [tip[0] + Math.cos(w) * l, tip[1] + Math.sin(w) * l];
  };
  const w1 = wing(-1), w2 = wing(1);
  // (the tip overshot a hair, as a hand that turns at speed)
  return build(shaft, null, { ...o, fill: false }, [[w1, [tip[0] + Math.cos(ang) * 2, tip[1] + Math.sin(ang) * 2], w2]], ex);
}
/** A quadratic curve a -> b bowed through c's pull, sampled. */
const quad = (a: P, c: P, b: P): P[] => Array.from({ length: 25 }, (_, i) => { const u = i / 24, v = 1 - u; return [v * v * a[0] + 2 * v * u * c[0] + u * u * b[0], v * v * a[1] + 2 * v * u * c[1] + u * u * b[1]]; });

// ---- shapes as data ----

/** A shape as data: one of gear [cx, cy, r, teeth] (a toothed wheel: a sprocket, a cog), circle [cx, cy, r], ellipse [cx, cy, rx, ry], rect [x, y, w, h], arc [cx, cy, r, fromDeg, toDeg], pts, values (a curve of figures across the plot). */
export interface PrimIn { gear?: number[]; circle?: number[]; ellipse?: number[]; rect?: number[]; arc?: number[]; pts?: P[]; values?: number[]; closed?: boolean; dash?: boolean; hero?: boolean; smooth?: boolean; round?: number; coil?: number[] }

/**
 * A smooth curve through `pts` (centripetal Catmull-Rom, so it never loops or overshoots on uneven spacing), closed
 * back to the first point when `closed`: a blade's camber, a finger's tip, a hull's sheer drawn as the curve it is.
 */
export function smoothPts(pts: P[], closed: boolean, per = 10): P[] {
  const q = closed && pts.length > 2 && Math.hypot(pts[0]![0] - pts[pts.length - 1]![0], pts[0]![1] - pts[pts.length - 1]![1]) < 1e-9 ? pts.slice(0, -1) : pts.slice();
  if (q.length < 3) return closed ? [...q, q[0]!] : q;
  const n = q.length, get = (i: number) => (closed ? q[((i % n) + n) % n]! : q[clamp(i, 0, n - 1)]!), out: P[] = [];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    const t = (a: P, b: P) => Math.max(1e-6, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));
    const t1 = t(p0, p1), t2 = t1 + t(p1, p2), t3 = t2 + t(p2, p3);
    for (let k = 0; k < per; k++) {
      const u = t1 + ((t2 - t1) * k) / per;
      const L = (a: P, b: P, ta: number, tb: number): P => [((tb - u) * a[0] + (u - ta) * b[0]) / (tb - ta), ((tb - u) * a[1] + (u - ta) * b[1]) / (tb - ta)];
      const A1 = L(p0, p1, 0, t1), A2 = L(p1, p2, t1, t2), A3 = L(p2, p3, t2, t3), B1 = L(A1, A2, 0, t2), B2 = L(A2, A3, t1, t3);
      out.push(L(B1, B2, t1, t2));
    }
  }
  out.push(closed ? out[0]! : q[n - 1]!);
  return out;
}

/** A rect [x, y, w, h] with its corners rounded to radius r (a phone, a card, a chip's package, a tank). @internal */
export function roundRect(x: number, y: number, w: number, h: number, r: number): P[] {
  const x0 = Math.min(x, x + w), y0 = Math.min(y, y + h), W = Math.abs(w), H = Math.abs(h), rr = clamp(r, 0, Math.min(W, H) / 2), out: P[] = [];
  const corner = (cx: number, cy: number, a0: number) => { for (let k = 0; k <= 8; k++) { const a = a0 + (k / 8) * (Math.PI / 2); out.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]); } };
  corner(x0 + W - rr, y0 + rr, -Math.PI / 2); corner(x0 + W - rr, y0 + H - rr, 0); corner(x0 + rr, y0 + H - rr, Math.PI / 2); corner(x0 + rr, y0 + rr, Math.PI);
  out.push(out[0]!);
  return out;
}

/**
 * A coil seen from the side, from [x0, y0] to [x1, y1] with `turns` turns of radius r: a spring, a screw's thread, a
 * coil of wire, drawn as its loops (a prolate cycloid), never a zigzag.
 */
export function coilPts(x0: number, y0: number, x1: number, y1: number, turns: number, r: number): P[] {
  // (a helix seen a little from the side: each turn's near half and far half part, so its loops read)
  const L = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / L, uy = (y1 - y0) / L, n = clamp(Math.round(turns), 1, 60), steps = n * 24, pitch = L / n, e = Math.max(0.55, (1.7 * pitch) / (TAU * Math.max(1e-6, r))), out: P[] = [];
  for (let k = 0; k <= steps; k++) {
    const a = (k / steps) * n * TAU, s = (pitch * a) / TAU + e * r * (Math.cos(a) - 1) * Math.min(1, a / Math.PI, (n * TAU - a) / Math.PI), across = r * Math.sin(a);
    out.push([x0 + ux * s - uy * across, y0 + uy * s + ux * across]);
  }
  return out;
}
/** A shape as drawn: its polyline (the caller's units), whether it closes, its centre and radius when it is round. */
export interface Prim { pts: P[]; closed: boolean; centre?: P; r?: number }

/** A shape's polyline in the caller's own units (null when it gives none it can draw); `values` run across `plot` [x, y, w, h], scaled from `range`. */
export function inkPrim(s: PrimIn, plot: Rect, range: [number, number]): Prim | null {
  const fin = (v: unknown) => Number.isFinite(v as number);
  const ok = (a: unknown, k: number) => Array.isArray(a) && a.length >= k && a.slice(0, k).every(fin);
  if (ok(s.gear, 4) && s.gear![2]! > 0 && s.gear![3]! >= 3) {
    // its teeth as trapezoids round the pitch circle (depth at most an eighth of the radius)
    const [cx, cy, r] = s.gear! as [number, number, number], n = Math.min(120, Math.round(s.gear![3]!)), d = Math.min(r * 0.12, (Math.PI * r) / n * 0.9);
    const pts: P[] = [];
    for (let i = 0; i < n; i++) for (const [u, rr] of [[0, r - d / 2], [0.18, r + d / 2], [0.5, r + d / 2], [0.68, r - d / 2]] as const) { const a = ((i + u) / n) * TAU; pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); }
    pts.push(pts[0]!);
    return { pts, closed: true, centre: [cx, cy], r };
  }
  if (ok(s.circle, 3) && s.circle![2]! > 0) { const [cx, cy, r] = s.circle! as [number, number, number]; return { pts: ring(cx, cy, r, r, 0, TAU, 96), closed: true, centre: [cx, cy], r }; }
  if (ok(s.ellipse, 4) && s.ellipse![2]! > 0 && s.ellipse![3]! > 0) { const [cx, cy, rx, ry] = s.ellipse! as [number, number, number, number]; return { pts: ring(cx, cy, rx, ry, 0, TAU, 96), closed: true }; }
  if (ok(s.rect, 4) && s.rect![2]! !== 0 && s.rect![3]! !== 0) { const [x, y, w, h] = s.rect! as Rect; return { pts: fin(s.round) && s.round! > 0 ? roundRect(x, y, w, h, s.round!) : [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], closed: true }; }
  if (ok(s.coil, 6) && s.coil![5]! > 0) { const [x0, y0, x1, y1, n, r] = s.coil! as [number, number, number, number, number, number]; return { pts: coilPts(x0, y0, x1, y1, n, r), closed: false }; }
  if (ok(s.arc, 5) && s.arc![2]! > 0) {
    const [cx, cy, r, d0, d1] = s.arc! as [number, number, number, number, number];
    return { pts: ring(cx, cy, r, r, (d0 * Math.PI) / 180, (d1 * Math.PI) / 180, Math.max(8, Math.ceil(Math.abs(d1 - d0) / 4))), closed: false, centre: [cx, cy], r };
  }
  if (Array.isArray(s.values) && s.values.filter(fin).length >= 2) {
    const v = s.values.filter(fin), [x, y, w, h] = plot, [lo, hi] = range;
    return { pts: v.map((q, i): P => [x + (i / (v.length - 1)) * w, y + clamp((q - lo) / Math.max(1e-9, hi - lo)) * h]), closed: false };
  }
  if (Array.isArray(s.pts)) {
    const pts = s.pts.filter((p) => ok(p, 2)).map((p) => [Number(p[0]), Number(p[1])] as P);
    if (pts.length < 2) return null;
    const closed = !!s.closed && pts.length > 2;
    if (s.smooth && pts.length > 2) return { pts: smoothPts(pts, closed), closed };
    return { pts: closed ? [...pts, pts[0]!] : pts, closed };
  }
  return null;
}

// ---- fills ----

/** How a region is filled (inkFill, and a shape's `fill`). */
export interface InkFillOpts {
  seed: number;
  mode?: InkFillMode;
  pen?: Pen;
  /** The pen's line width the fill is a share of, or the fill stroke's own width (fillWidth). */
  width?: number;
  fillWidth?: number;
  fillInk?: Ink;
  gap?: number;
  angle?: number;
  tone?: number | ((x: number, y: number) => number);
  light?: P;
  screen?: boolean;
  part?: number;
  /** The region's polygons fill as a union (triangles, a section's caps) instead of even-odd (a path with holes). */
  union?: boolean;
  /** A painted fill's material (wash, dry, carve, grain). */
  paint?: InkPaintOpts;
  /** A painted fill's pixels per drawing px (default 1: drawn under a scale of k, k keeps it sharp on screen). */
  res?: number;
}

/** Where the line q = o + d s lies inside the region, as [s0, s1] intervals (even-odd over all its polygons, or the union of each). */
function spans(polys: P[][], o: P, d: P, union: boolean): [number, number][] {
  const nx = -d[1], ny = d[0];
  const hitsOf = (poly: P[]) => {
    const hits: number[] = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
      const da = (a[0] - o[0]) * nx + (a[1] - o[1]) * ny, db = (b[0] - o[0]) * nx + (b[1] - o[1]) * ny;
      if ((da < 0) === (db < 0)) continue;
      const u = da / (da - db), x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u;
      hits.push((x - o[0]) * d[0] + (y - o[1]) * d[1]);
    }
    return hits.sort((p, q) => p - q);
  };
  const pairs = (h: number[]) => { const out: [number, number][] = []; for (let k = 0; k + 1 < h.length; k += 2) out.push([h[k]!, h[k + 1]!]); return out; };
  if (!union) return pairs(polys.flatMap((p) => hitsOf(p)).sort((p, q) => p - q));
  const iv = polys.flatMap((p) => pairs(hitsOf(p))).sort((p, q) => p[0] - q[0]), out: [number, number][] = [];
  for (const s of iv) { const last = out[out.length - 1]; if (last && s[0] <= last[1] + 0.5) last[1] = Math.max(last[1], s[1]); else out.push([s[0], s[1]]); }
  return out;
}

/** The fill's tone at a point: a number, a function, or by mode (the engraving and charcoal fall off to the light). */
function toneOf(o: InkFillOpts, region: P[][], mode: InkFillMode): (x: number, y: number) => number {
  if (typeof o.tone === 'function') return o.tone;
  if (typeof o.tone === 'number') { const v = clamp(o.tone); return () => v; }
  if (mode !== 'engrave' && o.pen !== 'charcoal') { const v = mode === 'cross' ? 0.7 : 0.5; return () => v; }
  const [x0, y0, x1, y1] = bbox(region.flat()), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, R = Math.max(1, Math.hypot(x1 - x0, y1 - y0) / 2);
  const lt = o.light ?? LIGHT, ll = Math.hypot(lt[0], lt[1]) || 1;
  // (a form turned to the light: light where it faces it, dark on the far side; the paper does half the work)
  return (x, y) => clamp(0.48 - 0.42 * (((x - cx) * lt[0] + (y - cy) * lt[1]) / ll / R));
}

/**
 * One set of a hand's hatching over the region (drawn-by-code's hatchSet, as vector strokes): the plane split into
 * patches (13 gaps across), each with its own angle (a hand keeps its angle: +-0.11 rad) and its own spacing
 * (0.84-1.16 gaps); each row split into strokes 6.8-12 gaps long with a lift between them, closing up in the
 * darks; each stroke as wide as its tone (`setT` of the tone at its middle) and its pressure, kept inside the
 * region by `inset` and overshooting it by up to 3 px, as a hand runs a line to an edge. `octave` lays the rows a
 * finer set adds between these (1: half, 2: quarter), for a camera coming in.
 */
function hatchSet(region: P[][], o: { seed: number; ang: number; gap: number; width: number; tone: (x: number, y: number) => number; setT: (T: number) => number; inset: number; union: boolean; octave?: number }) {
  const [x0, y0, x1, y1] = bbox(region.flat()), cell = Math.max(70, o.gap * 13), out: { pts: P[]; w: number; key: number }[] = [];
  for (let gy = Math.floor(y0 / cell); gy <= Math.floor(y1 / cell); gy++) for (let gx = Math.floor(x0 / cell); gx <= Math.floor(x1 / cell); gx++) {
    const h = hash(gx, gy, o.seed), ang = o.ang + (h - 0.5) * 0.22, d: P = [Math.cos(ang), Math.sin(ang)], n: P = [-d[1], d[0]];
    const sp = o.gap * (0.84 + 0.32 * hash(gx, gy, o.seed + 7.7)), cx0 = gx * cell, cy0 = gy * cell, grow = cell * 0.45;
    // (rows laid over the patch grown by half: a stroke belongs to the patch its middle falls in, so the seams never show)
    const corners: P[] = [[cx0 - grow, cy0 - grow], [cx0 + cell + grow, cy0 - grow], [cx0 + cell + grow, cy0 + cell + grow], [cx0 - grow, cy0 + cell + grow]];
    const across = corners.map((q) => q[0] * n[0] + q[1] * n[1]), along = corners.map((q) => q[0] * d[0] + q[1] * d[1]);
    const rowsAt: number[] = [];
    for (let r = Math.floor(Math.min(...across) / sp); r <= Math.ceil(Math.max(...across) / sp); r++) {
      if (!o.octave) rowsAt.push(r + 0.5); else if (o.octave === 1) rowsAt.push(r); else rowsAt.push(r + 0.25, r + 0.75);
    }
    for (const rr of rowsAt) {
      const r = Math.round(rr * 4), a = rr * sp, org: P = [n[0] * a, n[1] * a];
      const inside = spans(region, org, d, o.union), sMin = Math.min(...along), sMax = Math.max(...along);
      if (!inside.length) continue;
      const L = (34 + 26 * hash(r, h * 13)) * (o.gap / 5), phase = (0.35 * hash(r, 3.3 + h) + h) * L;
      for (let k = Math.floor((sMin - phase) / L); k * L + phase < sMax; k++) {
        const s0 = phase + k * L, mid = s0 + L / 2, mx = org[0] + d[0] * mid, my = org[1] + d[1] * mid;
        if (mx < cx0 || mx >= cx0 + cell || my < cy0 || my >= cy0 + cell) continue;
        const T = o.setT(o.tone(mx, my));
        if (T < 0.04) continue;
        // a lift before the stroke, closing up in the darks (dark hatching is a mass of lines, not a field of ovals)
        const lift = (0.12 + 0.1 * hash(r, k + 9)) * (1 - smootherstep(0.45, 0.8, T)), a0 = s0 + lift * L, a1 = s0 + L * (1.02 + 0.06 * hash(r, k, 5));
        const press = 0.7 + 0.3 * hash(r * 1.7, k + h);
        for (const [i0, i1] of inside) {
          const over0 = hash(r, k, 1) * 3 - o.inset, over1 = hash(r, k, 2) * 3 - o.inset;
          const b0 = Math.max(a0, i0 - (a0 <= i0 ? over0 : 0)), b1 = Math.min(a1, i1 + (a1 >= i1 ? over1 : 0));
          if (b1 - b0 < Math.max(4, o.gap * 0.5)) continue;
          const pts: P[] = [];
          const m = Math.max(2, Math.ceil((b1 - b0) / 8));
          for (let j = 0; j <= m; j++) {
            const s = b0 + ((b1 - b0) * j) / m, wn = 0.07 * sp * noise1(s / 60, r * 2.3 + o.seed);
            pts.push([org[0] + d[0] * s + n[0] * wn, org[1] + d[1] * s + n[1] * wn]);
          }
          out.push({ pts, w: o.width * clamp(T * 1.15 * press, 0.22, 1.25), key: (gy * 4096 + gx) * 65536 + r * 64 + k });
        }
      }
    }
  }
  // (as a hand draws them: patch by patch, row by row, each row along its way)
  return out.sort((p, q) => p.key - q.key);
}

/** Drafting's section lines: one ruled set across the region at `angle` degrees, `gap` apart, end to end (no hand). */
export function sectionLines(region: P[][], gap: number, angle = 45, union = false): [P, P][] {
  const a = (angle * Math.PI) / 180, d: P = [Math.cos(a), -Math.sin(a)], n: P = [-d[1], d[0]], pts = region.flat(), out: [P, P][] = [];
  if (!pts.length) return out;
  const ac = pts.map((q) => q[0] * n[0] + q[1] * n[1]);
  for (let s = Math.min(...ac) + gap * 0.5; s < Math.max(...ac); s += gap) {
    const org: P = [n[0] * s, n[1] * s];
    for (const [i0, i1] of spans(region, org, d, union)) out.push([[org[0] + d[0] * i0, org[1] + d[1] * i0], [org[0] + d[0] * i1, org[1] + d[1] * i1]]);
  }
  return out;
}

/** A region's fill as strokes (and a solid or a marker picture). */
function fillOf(region: P[][], o: InkFillOpts & { fill?: InkFillMode | false; fillInk?: Ink }) {
  const mode = (o.mode ?? (o.fill || 'hatch')) as InkFillMode, pen = o.pen ?? 'marker', spec = PENS[pen];
  const w = o.fillWidth ?? (o.width ?? spec.width) * spec.fillWidth, part = o.part ?? 0, union = !!o.union;
  const strokes: InkStroke[] = [], none = { solid: [] as P[][], marker: null, paint: null };
  if (mode === 'solid') return { ...none, strokes, solid: region };
  if ((PAINT_MODES as readonly string[]).includes(mode)) return { ...none, strokes, paint: new InkPaint(region, mode as PaintMode, o.fillInk ?? 'accent', { ...o.paint, light: o.light }, o.seed, o.res ?? 1) };
  if (mode === 'marker') {
    const [x0, y0, x1, y1] = bbox(region.flat());
    return { ...none, strokes, marker: { region, colour: o.fillInk ?? 'accent', angle: ((o.angle ?? -12) * Math.PI) / 180, seed: o.seed, box: [x0, y0, x1 - x0, y1 - y0] as Rect } };
  }
  const gap = o.gap ?? (pen === 'marker' || pen === 'brush' ? 14 : pen === 'charcoal' ? 11 : 6), ang = ((o.angle ?? -41) * Math.PI) / 180;
  if (spec.css && (mode === 'hatch' || mode === 'cross')) {
    // rough.js's own hachure (cross-hatch: a second set across it), each line wobbled and gone over twice as the
    // library draws it, at its page scale; the tone closes the gap (a dark part's lines nearer, a light one's apart)
    // (its angle turned to rough.js's, whose 0 is upright: our 0 runs across)
    const s = spec.css, T = typeof o.tone === 'number' ? clamp(o.tone) : 0.5;
    const d = region.map((q) => `M ${q.map(([x, y]) => `${x / s} ${y / s}`).join(' L ')} Z`).join(' ');
    const got = generator.path(d, { seed: o.seed, roughness: 1, bowing: 1, fill: '#000', fillStyle: mode === 'cross' ? 'cross-hatch' : 'hachure', hachureAngle: 90 - (o.angle ?? -41), hachureGap: (gap * lerp(1.45, 0.6, T)) / s, fillWeight: w / s });
    got.sets.filter((x) => x.type === 'fillSketch').flatMap((x) => polylines(x.ops)).forEach((pts, i) => strokes.push(...strokesOf(scaled(pts, s), { fill: true, width: w, pen, seed: o.seed * 37 + i, role: 'hatch', part })));
    return { ...none, strokes };
  }
  if (mode === 'section') {
    sectionLines(region, gap, o.angle ?? 45, union).forEach(([a, b], i) => strokes.push(...strokesOf([a, b], { fill: true, width: w, pen, seed: o.seed * 37 + i, role: 'hatch', part })));
    return { ...none, strokes };
  }
  const tone = toneOf(o, region, mode);
  // the crossing sets by tone (drawn-by-code's pencil()): one in the half-tones, a second past 0.45 at +1.25 rad, a third past 0.75 at +0.6
  const sets: [number, (T: number) => number][] = [[0, (T) => clamp(T * 1.1)]];
  if (mode === 'cross' || mode === 'engrave') sets.push([1.25, (T) => clamp((T - 0.45) * 1.6)]);
  if (mode === 'engrave') sets.push([0.6, (T) => clamp((T - 0.75) * 2.2)]);
  if (mode === 'engrave') {
    // an engraver's lines: each set ruled end to end across the form (no patches, no lifts), each line swelling where
    // the tone is dark and thinning out to nothing in the light, a slight wave along it (the plate turned under the burin)
    sets.forEach(([da, setT], si) => sectionLines(region, gap * (si ? 1.15 : 1), -((ang + da) * 180) / Math.PI, union).forEach(([a, b], li) => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.ceil(len / 6)), d: P = [(b[0] - a[0]) / (len || 1), (b[1] - a[1]) / (len || 1)];
      let run: P[] = [], ps: number[] = [];
      const flush = () => {
        if (run.length >= 3) {
          const L = lengths(run), tot = L[L.length - 1]!, end = Math.min(18, tot * 0.3);
          strokes.push({ pts: run, L, len: tot, fill: true, role: 'hatch', part, width: w, p: ps.map((v, j) => v * (0.25 + 0.75 * smootherstep(0, end, Math.min(L[j]!, tot - L[j]!)))), alpha: 1 });
        }
        run = []; ps = [];
      };
      for (let j = 0; j <= n; j++) {
        const s = (len * j) / n, wv = 0.12 * gap * Math.sin(s / 70 + li * 0.9 + si), x = a[0] + d[0] * s - d[1] * wv, y = a[1] + d[1] * s + d[0] * wv, T = setT(tone(x, y));
        if (T < 0.06) { flush(); continue; }
        run.push([x, y]); ps.push(clamp(T * 1.25, 0.2, 1.35));
      }
      flush();
    }));
    return { ...none, strokes };
  }
  const octaves = o.screen ? [0, 1, 2] : [0];
  let i = 0;
  for (const oc of octaves) sets.forEach(([da, setT], si) => {
    for (const h of hatchSet(region, { seed: o.seed + si * 17 + oc * 5, ang: ang + da, gap, width: w, tone, setT, inset: Math.max(1, (o.width ?? spec.width) * 0.4), union, octave: oc })) {
      strokes.push(...strokesOf(h.pts, { fill: true, width: h.w, pen, seed: o.seed * 37 + i++, role: 'hatch', part, octave: oc || undefined }));
    }
  });
  return { ...none, strokes };
}

/**
 * A region filled by hand with no outline (a polygon, several, or a rect [x, y, w, h], the context's px): a chart's
 * area, a part's shading, a map's region, a coloured-in shape. Built once (in init), drawn on with drawInk.
 */
export function inkFill(area: P[] | P[][] | Rect, o: InkFillOpts): InkShape {
  if (!Number.isInteger(o.seed) || o.seed < 1) throw new Error('inkFill: a seed of 1 or more, whole');
  const region: P[][] = typeof area[0] === 'number' ? [(([x, y, w, h]) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as P[])(area as Rect)] : Array.isArray((area as P[][])[0]?.[0]) ? (area as P[][]) : [area as P[]];
  const pen = o.pen ?? 'marker', f = fillOf(region, { ...o, pen });
  const [x0, y0, x1, y1] = bbox([...f.strokes.flatMap((s) => s.pts), ...f.solid.flat(), ...(f.marker || f.paint ? region.flat() : [])]);
  return {
    strokes: f.strokes, solid: f.solid, marker: f.marker, paint: f.paint, region, length: 0, fillLength: f.strokes.reduce((a, s) => a + s.len, 0),
    box: x0 <= x1 ? [x0, y0, x1 - x0, y1 - y0] : [0, 0, 0, 0], ink: 'type', fillInk: o.fillInk ?? 'accent', pen, seed: o.seed, wobble: 0, wobbly: false, outline: () => [],
  };
}

// ---- paint ----
//
// The painted fills, pixel by pixel (ported from claude-drawing-skill, MIT, Copyright (c) 2026 cloveric: lib/core.py's
// masks, blur and bristle model, lib/watercolor.py's glaze, lib/drybrush.py's brush frame, lib/linocut.py's block and
// gouges, lib/editorial.py's spot inks, lib/cyanotype.py's coat; the paper grain over the finished frame from
// paint-mv-skills, MIT, Copyright (c) 2026 lintsinghua; THIRD_PARTY.md). A region is rasterised once, at its first
// draw, into layers of straight RGBA, each pixel with its arrival: the time, within its layer, the material reaches it
// (a wash floods from where it enters, a brush drags along its lane, a gouge cuts along its length, a drum rolls
// down the sheet). Drawn at k, a layer shows the pixels that have arrived, the front soft (a wash's darker, wet).

/** How paint sits over what is under it: 'multiply' a transparent glaze or a spot ink overprinting, 'over' opaque gouache or a key block, 'screen' light let through (a sun print's object). */
export type PaintBlend = 'multiply' | 'over' | 'screen';
type PaintMode = 'wash' | 'dry' | 'carve' | 'grain';

/** A painted fill's material (InkFillOpts.paint, for the fill modes wash, dry, carve and grain). Lengths in output px. */
export interface InkPaintOpts {
  /** default: 'multiply' (wash, grain), 'over' (dry, carve). */
  blend?: PaintBlend;
  /** A second colour the paint grades into, top to bottom (a sky to its horizon, a sea into its shallows). */
  fade?: string;
  /** The pigment's strength 0..1 (default 0.8); a carve's or a grain's: the density of its cuts or halftone (default 0.5); a dry brush's opacity (default 1). */
  strength?: number;
  /** The way the brush, its lanes or the gouge run, degrees (default 0: left to right; 90 down). */
  angle?: number;
  /** A wash's edge feather px (default 2.5: a crisp wet edge; 15-40 wet-in-wet). */
  soft?: number;
  /** A wash's wet-edge darkening (default 0.6); a carve's white halo cut round it, px (default 0). */
  edge?: number;
  /** Pigment settling in the tooth (a wash, default 0.35); a dry brush's scumble (default 0.35). */
  gran?: number;
  /** A wash's patchy density 0..1 (default 0.25; 0.05 an even coat, a sky laid flat). */
  vary?: number;
  /** Back-run blooms in a wash: pale cauliflowers with dark rims (default 0). */
  bloom?: number;
  /** How dry a brush runs by its lane's end (0 wet .. 0.8, default 0.45). */
  dry?: number;
  /** A dry brush's lane px (default 70); a carve's row spacing px (default 14); a grain's halftone cell px (default 11). */
  lane?: number;
  /** A carve's cut length px (default 92: a gouge's stab; 400 a plank's knife line). */
  length?: number;
  /** A grain's halftone ink (default its own ink, overprinted darker). */
  dotsInk?: string;
  /** The plate out of register, px (default [0, 0]; a grain: 3 px its colour's way). */
  shift?: P;
  /** Where a wash enters (default the region's corner toward the light). */
  from?: P;
  /** A stroke's path: the paint runs along it from its start (an open line painted as a stroke). */
  along?: P[];
  /** Where the light comes from (shading: a carve's cuts, a grain's dots). */
  light?: P;
  /** Only where it overlaps these polygons (a cheek's warmth inside the face, a shadow down one side of a bottle). */
  clip?: P[][];
}

interface PaintLayer {
  /** Its top left in drawing px, its size in pixels, its pixels per drawing px. */
  x: number; y: number; w: number; h: number; res: number;
  rgba: Uint8ClampedArray;
  /** Each pixel's arrival 0..65535 within the layer. */
  when: Uint16Array;
  /** Its share [from, to] of the fill's time. */
  span: [number, number];
  blend: PaintBlend;
  /** How much darker its front is (a wash's wet bead). */
  wet: number;
  cv?: HTMLCanvasElement | null; full?: HTMLCanvasElement | null; img?: ImageData; drawnAt?: number;
}

/** The share of a layer's time its front takes to come up to full (the soft edge of the advancing paint). */
const FRONT = 0.06;

// a fast integer hash and value noise on it (the pixel loops evaluate millions of these)
const ih = (x: number, y: number, s: number) => {
  let h = (Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x2545f491)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function vn(x: number, y: number, s: number) {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = ih(i, j, s), b = ih(i + 1, j, s), c = ih(i, j + 1, s), d = ih(i + 1, j + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** Fractal value noise, its contrast stretched to about 0..1 (as the source's min-max normalised fields). */
function fbm(x: number, y: number, s: number, oct = 3) {
  let v = 0, a = 1, t = 0, f = 1;
  for (let o = 0; o < oct; o++) { v += a * vn(x * f, y * f, s + o * 101); t += a; a *= 0.5; f *= 2; }
  return clamp((v / t - 0.5) * (1.5 + 0.35 * oct) + 0.5);
}
const sstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// the paper's tooth: one seamless 400 px tile (a fine grain over a coarser one), sampled by every material and the paper overlay
const TOOTH = 400;
let toothTile: Float32Array | null = null;
function toothAt(x: number, y: number) {
  if (!toothTile) {
    toothTile = new Float32Array(TOOTH * TOOTH);
    for (let j = 0; j < TOOTH; j++) for (let i = 0; i < TOOTH; i++) {
      const v = 0.55 * tile(i / 2.5, j / 2.5, 160, 3) + 0.3 * tile(i / 10, j / 10, 40, 5) + 0.15 * tile(i / 50, j / 50, 8, 7);
      toothTile[j * TOOTH + i] = clamp((v - 0.5) * 2.4 + 0.5);
    }
  }
  return toothTile[(((y | 0) % TOOTH + TOOTH) % TOOTH) * TOOTH + (((x | 0) % TOOTH + TOOTH) % TOOTH)]!;
}

/** Polygons' coverage (even-odd) on a w x h grid whose (0, 0) pixel's corner is drawing point (X0, Y0), `res` px a unit: 4 rows a pixel, exact across. */
export function paintMask(polys: P[][], X0: number, Y0: number, w: number, h: number, res: number): Float32Array {
  const m = new Float32Array(w * h), E: number[] = [], xs: number[] = [], SUB = 4;
  for (const poly of polys) for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
    E.push((a[0] - X0) * res, (a[1] - Y0) * res, (b[0] - X0) * res, (b[1] - Y0) * res);
  }
  for (let j = 0; j < h; j++) for (let s = 0; s < SUB; s++) {
    const y = j + (s + 0.5) / SUB;
    xs.length = 0;
    for (let e = 0; e < E.length; e += 4) { const y0 = E[e + 1]!, y1 = E[e + 3]!; if ((y0 <= y) !== (y1 <= y)) xs.push(E[e]! + ((y - y0) / (y1 - y0)) * (E[e + 2]! - E[e]!)); }
    if (xs.length < 2) continue;
    xs.sort((p, q) => p - q);
    const row = j * w;
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const a = Math.max(0, xs[k]!), b = Math.min(w, xs[k + 1]!);
      if (b <= a) continue;
      const ia = Math.floor(a), ib = Math.floor(b);
      if (ia === ib) { m[row + ia]! += (b - a) / SUB; continue; }
      m[row + ia]! += (ia + 1 - a) / SUB;
      for (let i = ia + 1; i < ib; i++) m[row + i]! += 1 / SUB;
      if (ib < w) m[row + ib]! += (b - ib) / SUB;
    }
  }
  return m;
}

/** A Gaussian blur of `sigma` px, as the source's: three box blurs each way (edges held). */
export function paintBlur(a: Float32Array, w: number, h: number, sigma: number): Float32Array {
  if (sigma < 0.5) return a.slice();
  const r = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2)), n = 2 * r + 1;
  let src = a.slice(), dst = new Float32Array(a.length);
  const pass = (from: Float32Array, to: Float32Array, len: number, lines: number, step: number, next: number) => {
    for (let l = 0; l < lines; l++) {
      const o = l * next;
      let acc = 0;
      for (let k = -r; k <= r; k++) acc += from[o + clamp(k, 0, len - 1) * step]!;
      for (let i = 0; i < len; i++) {
        to[o + i * step] = acc / n;
        acc += from[o + Math.min(len - 1, i + r + 1) * step]! - from[o + Math.max(0, i - r) * step]!;
      }
    }
  };
  for (let k = 0; k < 3; k++) { pass(src, dst, w, h, 1, w); pass(dst, src, h, w, w, 1); }
  return src;
}

const rgb01 = (css: string): RGB => rgbOfCss(css).map((v) => v / 255) as RGB;
const lum = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** The grid a region paints on: its pixels' origin, size and the region's coverage; padded by `pad` output px. */
function gridOf(region: P[][], res: number, pad: number) {
  const [x0, y0, x1, y1] = bbox(region.flat()), X0 = x0 - pad / res, Y0 = y0 - pad / res;
  const w = Math.max(1, Math.ceil((x1 - x0) * res + 2 * pad)), h = Math.max(1, Math.ceil((y1 - y0) * res + 2 * pad));
  return { X0, Y0, w, h, res, gx: Math.round(X0 * res), gy: Math.round(Y0 * res), m: paintMask(region, X0, Y0, w, h, res), box: [x0, y0, x1, y1] as [number, number, number, number] };
}
type Grid = ReturnType<typeof gridOf>;

/** A layer from per-pixel colour (0..1), alpha (0..1) and raw arrival (normalised over the pixels that take paint). */
function layerOf(G: Grid, col: (i: number, j: number) => RGB, alpha: Float32Array, raw: Float32Array, span: [number, number], blend: PaintBlend, wet = 0, shift: P = [0, 0]): PaintLayer {
  const { w, h } = G, N = w * h, rgba = new Uint8ClampedArray(N * 4), when = new Uint16Array(N);
  let lo = Infinity, hi = -Infinity;
  for (let p = 0; p < N; p++) if (alpha[p]! > 0.01) { lo = Math.min(lo, raw[p]!); hi = Math.max(hi, raw[p]!); }
  const span0 = hi > lo ? hi - lo : 1;
  for (let j = 0, p = 0; j < h; j++) for (let i = 0; i < w; i++, p++) {
    const a = alpha[p]!;
    if (a <= 0.004) continue;
    const c = col(i, j), q = p * 4;
    rgba[q] = c[0] * 255; rgba[q + 1] = c[1] * 255; rgba[q + 2] = c[2] * 255; rgba[q + 3] = a * 255;
    when[p] = Math.round(clamp((raw[p]! - lo) / span0) * 65535);
  }
  return { x: G.X0 + shift[0] / G.res, y: G.Y0 + shift[1] / G.res, w, h, res: G.res, rgba, when, span, blend, wet };
}

/** How lit each point of the region's box is, 0 (away from the light) .. 1 (facing it). */
function litOf(G: Grid, light: P = LIGHT) {
  const [x0, y0, x1, y1] = G.box, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, R = Math.max(1, Math.hypot(x1 - x0, y1 - y0) / 2), ll = Math.hypot(light[0], light[1]) || 1;
  return (i: number, j: number) => { const X = G.X0 + (i + 0.5) / G.res, Y = G.Y0 + (j + 0.5) / G.res; return clamp(0.5 + 0.6 * (((X - cx) * light[0] + (Y - cy) * light[1]) / ll / R)); };
}
/** A colour grading into `fade` down the region (or the colour itself). */
const gradeOf = (G: Grid, c: RGB, fade?: RGB) => {
  if (!fade) return () => c;
  const top = (G.box[1] - G.Y0) * G.res, bot = (G.box[3] - G.Y0) * G.res;
  return (_i: number, j: number): RGB => { const u = clamp((j - top) / Math.max(1, bot - top)); return [lerp(c[0], fade[0], u), lerp(c[1], fade[1], u), lerp(c[2], fade[2], u)]; };
};
/** Each pixel's arrival along a path (the arc length to its nearest point), for a stroke painted from its start. */
function alongOf(G: Grid, path: P[], raw: Float32Array, alpha: Float32Array) {
  const L = lengths(path);
  for (let j = 0, p = 0; j < G.h; j++) for (let i = 0; i < G.w; i++, p++) {
    if (alpha[p]! <= 0.004) continue;
    const X = G.X0 + (i + 0.5) / G.res, Y = G.Y0 + (j + 0.5) / G.res;
    let best = Infinity, at = 0;
    for (let k = 1; k < path.length; k++) {
      const a = path[k - 1]!, b = path[k]!, dx = b[0] - a[0], dy = b[1] - a[1], ll = dx * dx + dy * dy || 1, u = clamp(((X - a[0]) * dx + (Y - a[1]) * dy) / ll);
      const d = (X - a[0] - dx * u) ** 2 + (Y - a[1] - dy * u) ** 2;
      if (d < best) { best = d; at = L[k - 1]! + Math.sqrt(ll) * u; }
    }
    raw[p] = at;
  }
}

/** A watercolour glaze (watercolor.py's glaze and soften): ragged soft edge, patchy density, a wet edge, granulation, blooms; it floods in from where it enters. */
function washLayers(G: Grid, c: RGB, o: InkPaintOpts, seed: number): PaintLayer[] {
  const { w, h, res, gx, gy } = G, N = w * h, soft = (o.soft ?? 2.5) * res, ragged = soft > 8 ? 0.32 : 0.2;
  let m = G.m;
  if (soft >= 0.5) {
    const b = paintBlur(m, w, h, soft), sc = Math.max(6, soft * 3);
    m = new Float32Array(N);
    for (let j = 0, p = 0; j < h; j++) for (let i = 0; i < w; i++, p++) m[p] = sstep(0.25, 0.75, b[p]! + (fbm((i + gx) / sc, (j + gy) / sc, seed, 3) - 0.5) * ragged * 2);
  }
  const ring = paintBlur(m, w, h, 5 * res), edge = o.edge ?? 0.6, gran = o.gran ?? 0.35, vary = o.vary ?? 0.25, str = o.strength ?? 0.8, d = new Float32Array(N);
  for (let j = 0, p = 0; j < h; j++) for (let i = 0; i < w; i++, p++) {
    const mm = m[p]!;
    if (mm <= 0.002) continue;
    let v = mm * (1 - vary + vary * fbm((i + gx) / (90 * res), (j + gy) / (90 * res), seed + 11, 3));
    if (mm > 0.2) v += edge * 2.2 * Math.max(0, mm - ring[p]!);
    d[p] = v * (1 + gran * (toothAt(i + gx, j + gy) - 0.5) * 2.2);
  }
  // back-runs: a pale cauliflower where water ran back into the drying wash, its rim dark
  const rnd = mulberry32(seed * 7 + 5);
  for (let b = 0; b < (o.bloom ?? 0); b++) {
    let cx = 0, cy = 0;
    for (let k = 0; k < 60; k++) { cx = Math.floor(rnd() * w); cy = Math.floor(rnd() * h); if (m[cy * w + cx]! > 0.6) break; }
    const r0 = (25 + rnd() * 45) * res, R = Math.ceil(r0 * 1.5);
    for (let j = Math.max(0, cy - R); j < Math.min(h, cy + R); j++) for (let i = Math.max(0, cx - R); i < Math.min(w, cx + R); i++) {
      const p = j * w + i, dist = Math.hypot(i - cx, j - cy) / (r0 * (0.8 + 0.4 * fbm(i / 20, j / 20, seed + b, 3)));
      d[p] = d[p]! * (1 - 0.55 * clamp(1 - dist) * m[p]!) + 0.35 * Math.exp(-(((dist - 1) / 0.08) ** 2)) * m[p]!;
    }
  }
  for (let p = 0; p < N; p++) d[p] = clamp(d[p]! * str);
  // where the wash enters: the region's corner toward the light (or `from`), the front wandering as water does
  const raw = new Float32Array(N);
  if (o.along && o.along.length > 1) alongOf(G, o.along, raw, d);
  else {
    const [x0, y0, x1, y1] = G.box, lt = o.light ?? LIGHT, F = o.from ?? [lt[0] < 0 ? x0 : x1, lt[1] < 0 ? y0 : y1], R = Math.max(1, Math.hypot(x1 - x0, y1 - y0));
    for (let j = 0, p = 0; j < h; j++) for (let i = 0; i < w; i++, p++) {
      if (d[p]! <= 0.004) continue;
      const X = G.X0 + (i + 0.5) / res, Y = G.Y0 + (j + 0.5) / res;
      raw[p] = Math.hypot(X - F[0], Y - F[1]) / R + 0.22 * (fbm((i + gx) / (70 * res), (j + gy) / (70 * res), seed + 23, 2) - 0.5);
    }
  }
  return [layerOf(G, gradeOf(G, c, o.fade ? rgb01(inkOf(o.fade, 'bone')) : undefined), d, raw, [0, 1], o.blend ?? 'multiply', 0.9, o.shift)];
}

/**
 * Opaque paint in dry-brush lanes (drybrush.py's brush frame): the region laid in parallel passes `lane` px wide
 * along `angle`, each loaded where it enters and running dry toward its end, so the end breaks into a comb of tines;
 * bristle streaks (40 px along, 1 px across) and the tooth decide where the paint catches, a mottle scumbles the body,
 * passes differ a little in value; a second set of passes, half a lane over, closes the body up. Laid lane by lane.
 */
function dryLayers(G: Grid, c: RGB, o: InkPaintOpts, seed: number): PaintLayer[] {
  const { w, h, res, gx, gy, m } = G, N = w * h, a = ((o.angle ?? 0) * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  const lane = Math.max(8, (o.lane ?? 70) * res), dry = o.dry ?? 0.45, scum = o.gran ?? 0.35, fringe = 30 * res;
  const U = new Float32Array(N), V = new Float32Array(N);
  let vmin = Infinity, vmax = -Infinity;
  for (let j = 0, p = 0; j < h; j++) for (let i = 0; i < w; i++, p++) {
    const X = i + gx, Y = j + gy;
    U[p] = X * ca + Y * sa; V[p] = -X * sa + Y * ca;
    if (m[p]! > 0.5) { vmin = Math.min(vmin, V[p]!); vmax = Math.max(vmax, V[p]!); }
  }
  if (!(vmax >= vmin)) return [];
  const nl = Math.ceil((vmax - vmin) / lane) + 2, alpha = new Float32Array(N), lit = new Float32Array(N).fill(1), raw = new Float32Array(N).fill(2);
  for (let pass = 0; pass < 2; pass++) {
    const laneAt = (p: number) => Math.floor((V[p]! - vmin) / lane + pass * 0.5 + 0.22 * noise1(U[p]! / (300 * res), seed + pass));
    const uS = new Float32Array(nl + 1).fill(Infinity), uE = new Float32Array(nl + 1).fill(-Infinity);
    for (let p = 0; p < N; p++) if (m[p]! > 0.5) { const l = clamp(laneAt(p), 0, nl); uS[l] = Math.min(uS[l]!, U[p]!); uE[l] = Math.max(uE[l]!, U[p]!); }
    for (let j = 0, p = 0; j < h; j++) for (let i = 0; i < w; i++, p++) {
      if (m[p]! <= 0.01) continue;
      const l = clamp(laneAt(p), 0, nl), s0 = uS[l]!, s1 = uE[l]!;
      if (!(s1 > s0)) continue;
      const dir = ih(l, pass, seed) < 0.5 ? 1 : -1, u = U[p]!, v = V[p]!, len = s1 - s0;
      const pos = clamp(dir > 0 ? (u - s0) / len : (s1 - u) / len);
      const load = (0.95 + 0.05 * ih(l, pass + 7, seed)) * (1 - dry * pos ** 1.6 * (0.6 + 0.8 * ih(l, pass + 3, seed)));
      const streak = 0.6 * vn(u / (38 * res), v / (1.1 * res), seed + 31) + 0.4 * vn(u / (9 * res), v / (0.6 * res), seed + 37);
      const td = clamp((0.55 * streak + 0.45 * toothAt(i + gx, j + gy) - 0.5) * 2.1 + 0.5);
      const contact = load * (1 - scum * sstep(0.55, 0.88, fbm(u / (140 * res), v / (26 * res), seed + 41, 2)));
      let cov = sstep(1 - contact - 0.07, 1 - contact + 0.07, td);
      // the ends: a comb of tines, longer at the dry end; the sides a slightly wobbly cut
      const dEnd = (dir > 0 ? s1 - u : u - s0) / (fringe * (1 + 1.6 * dry)), dStart = (dir > 0 ? u - s0 : s1 - u) / (fringe * 0.45);
      cov *= sstep(0.3, 0.7, dEnd + (streak - 0.5) * 2.2) * sstep(0.3, 0.7, dStart + (streak - 0.5) * 1.4);
      cov *= sstep(0.3, 0.7, m[p]! + (vn(u / (20 * res), v / (3 * res), seed + 43) - 0.5) * 0.4);
      if (cov <= 0.004) continue;
      const tone = 1 + 0.08 * (2 * ih(l, pass + 11, seed) - 1) + 0.12 * (streak - 0.5);
      // (over the first pass: the lighter of the two shows its streaks, and the paint arrives the first time a brush passes)
      lit[p] = alpha[p]! > 0 ? lerp(lit[p]!, tone, cov * 0.5) : tone;
      alpha[p] = 1 - (1 - alpha[p]!) * (1 - cov);
      const order = Math.floor((v - vmin) / lane + pass * 0.5);
      raw[p] = Math.min(raw[p]!, (pass * (nl + 1) + order + pos) / (2 * (nl + 1)));
    }
  }
  // (a stroke painted along its path: one pass of the brush from its start)
  if (o.along && o.along.length > 1) alongOf(G, o.along, raw, alpha);
  if (o.strength !== undefined) for (let p = 0; p < N; p++) alpha[p] = alpha[p]! * clamp(o.strength);
  const grade = gradeOf(G, c, o.fade ? rgb01(inkOf(o.fade, 'bone')) : undefined);
  return [layerOf(G, (i, j) => { const k = lit[j * w + i]!, g = grade(i, j); return [clamp(g[0] * k), clamp(g[1] * k), clamp(g[2] * k)]; }, alpha, raw, [0, 1], o.blend ?? 'over', 0, o.shift)];
}

/**
 * A linocut block (linocut.py): the region printed in its ink with a crumbly edge, its blacks salty (pin-holes where
 * the paper's fibres stay bare, more where the baren pressed less), a white halo cut round it on request; then the
 * gouge's marks in rows along `angle`: tapered V-cuts (leaf- and comma-shaped) of paper in a dark block, ridges of ink
 * left standing in a light one, their density its shading (more cuts toward the light in a dark block, more ridges
 * away from it in a light one). Rolled down the block, then cut, cut by cut along each one's length.
 */
function carveLayers(G: Grid, c: RGB, o: InkPaintOpts, seed: number, paperRGB: RGB, inkRGB: RGB): PaintLayer[] {
  const { w, h, res, gx, gy, m } = G, N = w * h, dark = lum(c) < 0.45, str = o.strength ?? 0.5, halo = (o.edge ?? 0) * res;
  const mb = paintBlur(m, w, h, 0.8 * res), deep = paintBlur(m, w, h, 3 * res), A = new Float32Array(N), haloA = new Float32Array(N), rawA = new Float32Array(N);
  const near = halo > 0 ? paintBlur(m, w, h, halo * 0.55) : null, [x0, y0, x1, y1] = G.box, bc: P = [((x0 + x1) / 2 - G.X0) * res, ((y0 + y1) / 2 - G.Y0) * res];
  for (let j = 0, p = 0; j < h; j++) for (let i = 0; i < w; i++, p++) {
    rawA[p] = j / h + 0.04 * (vn((i + gx) / (50 * res), 0.5, seed) - 0.5);
    let a = sstep(0.38, 0.62, mb[p]! + (ih(i + gx, j + gy, seed + 3) - 0.5) * 0.3);
    if (a > 0 && dark) {
      // the salt: the ink film (a brayer's, uneven) times the baren's swirling pressure against the paper's tooth
      const film = 0.9 + 0.1 * fbm((i + gx) / (200 * res), (j + gy) / (200 * res), seed + 5, 2);
      const press = 0.86 + 0.14 * Math.sin(Math.hypot(i - bc[0], j - bc[1]) / (7 * res) + 6 * vn(i / (80 * res), j / (80 * res), seed + 7));
      a *= 1 - 0.92 * sstep(0.9, 0.99, deep[p]!) * sstep(0, 0.05, toothAt(i + gx, j + gy) - (0.8 + 0.18 * film * press));
    } else if (a > 0) a *= 0.86 + 0.14 * sstep(0.2, 0.8, fbm((i + gx) / (60 * res), (j + gy) / (60 * res), seed + 9, 3)) * (0.7 + 0.3 * toothAt(i + gx, j + gy));
    A[p] = a;
    if (near && near[p]! > 0.04 && m[p]! < 0.5) haloA[p] = sstep(0.04, 0.12, near[p]!);
  }
  const layers: PaintLayer[] = [];
  if (near) layers.push(layerOf(G, () => paperRGB, haloA, rawA, [0, 0.4], 'over'));
  layers.push(layerOf(G, () => c, A, rawA, [0, str > 0.01 ? 0.45 : 1], o.blend ?? 'over', 0, o.shift));
  if (str <= 0.01) return layers;
  // the gouge's rows: each row cut into dashes 30-120 px long with 4-30 px between, every dash a tapered cut
  const ang = ((o.angle ?? 0) * Math.PI) / 180, ca = Math.cos(ang), sa = Math.sin(ang), sp = Math.max(4, (o.lane ?? 14) * res), cutW = sp * 0.5, per = (o.length ?? 92) * res;
  const lit = litOf(G, o.light), B = new Float32Array(N), rawB = new Float32Array(N);
  for (let j = 0, p = 0; j < h; j++) for (let i = 0; i < w; i++, p++) {
    if (m[p]! < 0.5) continue;
    const X = i + gx, Y = j + gy, u = X * ca + Y * sa, v = -X * sa + Y * ca;
    const vv = v - sp * 0.35 * Math.sin(u / (170 * res) + v / (55 * res)), r = Math.round(vv / sp), dv = vv - r * sp;
    const ph = ih(r, 1, seed) * per, sg = Math.floor((u + ph) / per), start = sg * per - ph, L = per * (0.3 + 0.62 * ih(r, sg, seed + 2)), t = (u - start) / L;
    if (t < 0 || t > 1) continue;
    const lt = lit(i, j), dn = clamp(str * (dark ? 0.3 + 1.1 * lt : 0.3 + 1.1 * (1 - lt)));
    if (ih(r, sg, seed + 4) > dn) continue;
    const ta = 0.12 + 0.3 * ih(r, sg, seed + 5), tb = 0.08 + 0.22 * ih(r, sg, seed + 6);
    const hw = (cutW * (0.55 + 0.45 * dn) * clamp(t / ta) ** 0.7 * clamp((1 - t) / tb) ** 0.55) / 2;
    const cov = sstep(-0.7, 0.7, hw - Math.abs(dv + (ih(X, Y, seed + 8) - 0.5) * 0.8));
    if (cov <= 0.004) continue;
    B[p] = cov * sstep(0.5, 0.9, m[p]!);
    rawB[p] = 0.86 * ih(r, sg, seed + 9) + 0.14 * t;
  }
  layers.push(layerOf(G, () => (dark ? paperRGB : inkRGB), B, rawB, [0.38, 1], 'over', 0, o.shift));
  return layers;
}

/**
 * A spot ink (editorial.py): the region printed through stochastic grain (most pixels take ink, specks drop out,
 * density a little uneven), shifted out of register by its own few px; then halftone dots on the side away from the
 * light, overprinted. Multiply: two inks overlapping make a third. Printed down the sheet as a drum turns.
 */
function grainLayers(G: Grid, c: RGB, o: InkPaintOpts, seed: number, colourKey: string): PaintLayer[] {
  const { w, h, res, gx, gy, m } = G, N = w * h, A = new Float32Array(N), raw = new Float32Array(N);
  let sh = o.shift;
  if (!sh) { let k = 7; for (const ch of colourKey) k = (k * 31 + ch.charCodeAt(0)) % 9973; const a = (k / 9973) * TAU; sh = [Math.cos(a) * 3, Math.sin(a) * 3]; }
  for (let j = 0, p = 0; j < h; j++) for (let i = 0; i < w; i++, p++) {
    if (m[p]! <= 0.002) continue;
    const uneven = 0.93 - 0.08 * fbm((i + gx) / (140 * res), (j + gy) / (140 * res), seed + 1, 3);
    A[p] = m[p]! * sstep(-0.05, 0.05, uneven - ih(i + gx, j + gy, seed + 2));
    raw[p] = j / h + 0.03 * (vn((i + gx) / (40 * res), 0.5, seed + 3) - 0.5);
  }
  const layers = [layerOf(G, () => c, A, raw, [0, 0.62], o.blend ?? 'multiply', 0, sh)];
  const amt = o.strength ?? 0.5;
  if (amt > 0.01) {
    const lit = litOf(G, o.light), cell = Math.max(4, (o.lane ?? 11) * res), an = 0.5, ca = Math.cos(an), sa = Math.sin(an), B = new Float32Array(N);
    for (let j = 0, p = 0; j < h; j++) for (let i = 0; i < w; i++, p++) {
      if (m[p]! <= 0.002) continue;
      const X = i + gx, Y = j + gy, u = (X * ca + Y * sa) / cell, v = (-X * sa + Y * ca) / cell, d = Math.hypot(u - Math.round(u), v - Math.round(v));
      const rad = Math.sqrt(clamp((1 - lit(i, j)) * 1.5 - 0.35) * amt) * 0.62;
      B[p] = m[p]! * clamp(((rad - d) * cell) / 1.2) * sstep(-0.05, 0.05, 0.95 - ih(X, Y, seed + 4));
    }
    const dots = o.dotsInk ? rgb01(inkOf(o.dotsInk, 'bone')) : ([c[0] * 0.8, c[1] * 0.72, c[2] * 0.72] as RGB);
    layers.push(layerOf(G, () => dots, B, raw, [0.4, 1], 'multiply', 0, sh));
  }
  return layers;
}

/**
 * A region painted pixel by pixel in one material (the fill modes wash, dry, carve and grain), built at its first
 * draw: drawPaint lays it in at k from 0 (none) to 1 (all of it), each layer over its share of that time.
 */
export class InkPaint {
  private built: PaintLayer[] | null = null;
  constructor(readonly region: P[][], readonly mode: PaintMode, readonly ink: Ink, readonly o: InkPaintOpts, readonly seed: number, readonly res = 1) {}
  /** Its layers (built once). */
  layers(): PaintLayer[] {
    if (this.built) return this.built;
    const css = inkOf(this.ink, 'bone'), c = rgb01(css), o = this.o, pad = this.mode === 'wash' ? 6 + (o.soft ?? 2.5) * 3 + (o.bloom ? 12 : 0) : this.mode === 'carve' ? 4 + (o.edge ?? 0) * 2 : 4;
    const G = gridOf(this.region, this.res, pad);
    if (o.clip?.length) { const cm = paintMask(o.clip, G.X0, G.Y0, G.w, G.h, G.res); for (let p = 0; p < cm.length; p++) G.m[p] = G.m[p]! * cm[p]!; }
    this.built = this.mode === 'wash' ? washLayers(G, c, o, this.seed) : this.mode === 'dry' ? dryLayers(G, c, o, this.seed) : this.mode === 'carve' ? carveLayers(G, c, o, this.seed, rgb01(rgba('bone')), rgb01(rgba('ink'))) : grainLayers(G, c, o, this.seed, css);
    return this.built;
  }
}

const BLEND: Record<PaintBlend, GlobalCompositeOperation> = { multiply: 'multiply', over: 'source-over', screen: 'screen' };
/** Lays a painted fill in at k (0 none .. 1 all of it; under 0 nothing), in drawing px: each layer's pixels that have arrived by its share of k. */
export function drawPaint(c: CanvasRenderingContext2D, paint: InkPaint, k: number) {
  if (!(k > 0) || typeof document === 'undefined') return;
  for (const L of paint.layers()) {
    const kl = clamp((k - L.span[0]) / Math.max(1e-3, L.span[1] - L.span[0])) * (1 + FRONT);
    if (kl <= 0) continue;
    if (L.cv === undefined) {
      const mk = () => { const cv = document.createElement('canvas'); cv.width = L.w; cv.height = L.h; return cv; };
      L.cv = mk(); L.full = mk();
      const g = L.cv.getContext('2d')!, img = g.createImageData(L.w, L.h);
      img.data.set(L.rgba);
      L.full.getContext('2d')!.putImageData(img, 0, 0);
      L.img = img;
    }
    let src = L.full!;
    if (kl < 1 + FRONT) {
      if (L.drawnAt !== kl) {
        // the paint that has arrived: full behind the front, rising across it (a wash's front darker: its wet bead)
        const d = L.img!.data, a0 = L.rgba, wn = L.when, at = kl * 65535, band = FRONT * 65535, wet = L.wet;
        for (let p = 0, q = 3, n = wn.length; p < n; p++, q += 4) {
          const a = a0[q]!;
          if (!a) continue;
          const x = (at - wn[p]!) / band;
          d[q] = x <= 0 ? 0 : x >= 1 ? a : a * Math.min(1.4, (x * x * (3 - 2 * x)) * (1 + wet * (1 - x)));
        }
        L.cv!.getContext('2d')!.putImageData(L.img!, 0, 0);
        L.drawnAt = kl;
      }
      src = L.cv!;
    }
    c.save();
    c.globalCompositeOperation = BLEND[L.blend];
    c.drawImage(src, L.x, L.y, L.w / L.res, L.h / L.res);
    c.restore();
  }
}

/**
 * A stroke as a closed ribbon round `pts` (linocut.py's brush tool): `w0` px wide at its start running to `w1`, a
 * round-ish cap where it lands, its sides wandering a little (`seed`): an open line painted as a stroke (a twig, a
 * stem, a mast), its region for any fill.
 */
export function inkTube(pts: P[], w0: number, w1 = w0 * 0.35, seed = 1): P[] {
  const f = fine(pts.length > 2 ? catmull(pts, false) : pts, 3);
  if (f.length < 2) return [];
  const L = lengths(f), total = L[L.length - 1]!, n = normals(f), cap = Math.min(0.5, (0.8 * w0) / Math.max(1, total));
  const half = f.map((_, i) => { const t = L[i]! / total; return ((w0 + (w1 - w0) * t) * clamp(t / Math.max(1e-3, cap)) ** 0.35) / 2; });
  const left = f.map((q, i): P => { const r = half[i]! * (1 + 0.12 * noise1(L[i]! / 18, seed)); return [q[0] + n[i]![0] * r, q[1] + n[i]![1] * r]; });
  const right = f.map((q, i): P => { const r = half[i]! * (1 + 0.12 * noise1(L[i]! / 18, seed + 5)); return [q[0] - n[i]![0] * r, q[1] - n[i]![1] * r]; });
  return [...left, ...right.reverse()];
}

// the paper's tooth embossed over a finished frame (paint-mv's paper grain over the whole picture, the source's
// cold-press raking light): one tile, its relief as overlay grey, 0.5 the neutral
const reliefs = new Map<string, CanvasPattern | null>();
/** The paper's tooth over everything drawn in `rect` (drawing px), at `amount` 0..1 (0.5 a cold-press watercolour sheet, 0.25 a smooth stock). */
export function inkTooth(c: CanvasRenderingContext2D, rect: Rect, amount: number) {
  if (amount <= 0 || typeof document === 'undefined') return;
  const key = String(Math.round(amount * 100));
  let pat = reliefs.get(key);
  if (pat === undefined) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = TOOTH;
    const g = cv.getContext('2d')!, img = g.createImageData(TOOTH, TOOTH), t = new Float32Array(TOOTH * TOOTH);
    for (let j = 0; j < TOOTH; j++) for (let i = 0; i < TOOTH; i++) t[j * TOOTH + i] = toothAt(i, j);
    const b = paintBlur(t, TOOTH, TOOTH, 1);
    for (let j = 0; j < TOOTH; j++) for (let i = 0; i < TOOTH; i++) {
      const at = (x: number, y: number) => b[((y + TOOTH) % TOOTH) * TOOTH + ((x + TOOTH) % TOOTH)]!;
      const shade = (at(i + 1, j) - at(i - 1, j)) + (at(i, j + 1) - at(i, j - 1)), v = clamp(0.5 - shade * 0.55 * amount + (t[j * TOOTH + i]! - 0.5) * 0.08 * amount) * 255, q = (j * TOOTH + i) * 4;
      img.data[q] = img.data[q + 1] = img.data[q + 2] = v; img.data[q + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    pat = c.createPattern(cv, 'repeat');
    reliefs.set(key, pat);
  }
  if (!pat) return;
  c.save();
  c.globalCompositeOperation = 'overlay';
  c.fillStyle = pat;
  c.fillRect(rect[0], rect[1], rect[2], rect[3]);
  c.restore();
}

// ---- the stage-by-stage draw-on ----

/** The stages a drawing is made in, as a painter works: the big masses, then the shapes on them, the detail, the texture over all. */
export type InkStage = 'masses' | 'shapes' | 'detail' | 'texture';
/** @internal */
export const INK_STAGES: readonly InkStage[] = ['masses', 'shapes', 'detail', 'texture'];
const STAGE_SHARE: Record<InkStage, number> = { masses: 0.36, shapes: 0.3, detail: 0.22, texture: 0.12 };

/**
 * When each item is drawn, stage by stage (claude-drawing-skill's order: masses, shapes, detail, texture): the stages
 * present split [start, end] by share (masses 36%, shapes 30%, detail 22%, texture 12%), each starting `overlap` of
 * the one before it early (default 0.2); inside its stage an item starts when the one before it is `hand` done
 * (default 0.85: one hand; 0 all at once) and takes the stage's time in proportion to its `weight` (its area, its
 * length; default 1). An item with `at` (its word) starts then, never before the one before it is `hand` done.
 */
export function inkReveal(items: { stage?: InkStage; weight?: number; at?: number }[], start: number, end: number, o: { hand?: number; overlap?: number; share?: Partial<Record<InkStage, number>> } = {}): { t0: number; dur: number }[] {
  const span = Math.max(1e-3, end - start), hand = clamp(o.hand ?? 0.85), ov = clamp(o.overlap ?? 0.2, 0, 0.9), share = { ...STAGE_SHARE, ...o.share };
  const present = INK_STAGES.filter((s) => items.some((it) => (it.stage ?? 'shapes') === s)), total = present.reduce((a, s) => a + share[s], 0) || 1;
  // (with overlaps the windows run past the span: scaled back so the last one ends at `end`)
  const raw = present.map((s) => share[s] / total), fit = 1 / (1 - ov * (raw.length > 1 ? raw.slice(0, -1).reduce((a, v) => a + v, 0) : 0));
  const out: { t0: number; dur: number }[] = items.map(() => ({ t0: start, dur: 0 }));
  let at = start;
  present.forEach((s, si) => {
    const win = span * raw[si]! * fit, idx = items.map((it, i) => ((it.stage ?? 'shapes') === s ? i : -1)).filter((i) => i >= 0);
    const wt = idx.map((i) => Math.max(1e-6, items[i]!.weight ?? 1)), W = wt.reduce((a, v) => a + v, 0), last = wt[wt.length - 1]!;
    const unit = win / (hand * (W - last) + last), durs = wt.map((v) => Math.max(0.12, unit * v)), sum = durs.reduce((a, v) => a + v, 0), dl = durs[durs.length - 1]!;
    // (many small items, each held to its shortest time, would run past the window: they overlap more, as a painter's quick marks do)
    const h = sum > dl && hand * (sum - dl) + dl > win ? clamp((win - dl) / (sum - dl)) : hand;
    let free = at;
    idx.forEach((i, k) => {
      const dur = durs[k]!, w0 = items[i]!.at, t0 = w0 !== undefined && Number.isFinite(w0) ? Math.max(w0, k ? free : -Infinity) : free;
      out[i] = { t0, dur };
      free = t0 + dur * h;
    });
    at += win * (1 - ov);
  });
  return out;
}

// ---- looks ----

/** A drawing's look: its pen, its fill, its paper and its texture. */
export type InkLook = 'rough' | 'pen' | 'whiteboard' | 'notebook' | 'brush' | 'engraving' | 'charcoal' | 'watercolor' | 'penwash' | 'drybrush' | 'linocut' | 'riso' | 'cyanotype';
export interface InkLookSpec {
  /** The pen of its outlines and words, its hand (rough.js roughness), each outline gone round twice, its width. */
  pen: Pen; hand: number; twice: boolean; width?: number;
  /** The sheet: a paper, a whiteboard or dark graph paper. */
  sheet: PaperKind | 'board';
  font: StrokeFontName;
  /** Its fill by default, the hatch's spacing. */
  fill: InkFillMode; gap: number;
  /** Outlines inked by the pen (false: the paint alone, its open lines painted as strokes `stroke` px wide). */
  outline: boolean;
  stroke?: number;
  /** The painted fill's defaults (InkPaintOpts), and the line inked after the paint instead of before it (a print's key line). */
  paint?: InkPaintOpts;
  lineAfter?: boolean;
  /** The paper's tooth over the finished frame (inkTooth, 0..1). */
  tooth: number;
  /** Every line fill laid as one flat tint of its colour, this far toward white at a middle tone (the pen's lines carry the drawing). */
  tint?: number;
  /** Its labels lettered in the medium (no patch under them): the face, the nib and its width, the ink (default the type's). */
  label?: { font: StrokeFontName; nib: Pen; width: number; ink?: string };
}
/**
 * The looks (example-ink's `look`): two the libraries' own ('rough': rough.js on a white page, its outline gone round
 * twice, its own hachure and cross-hatch in each part's colour; 'pen': perfect-freehand's bold round pen on white,
 * every line and letter landing thin, running full and lifting thin, flat tints under it), five drawn in line (a whiteboard marker,
 * notebook pencil, a brush pen, an engraver's burin, charcoal) and six painted pixel by pixel from claude-drawing-skill's: 'watercolor'
 * (transparent glazes on cold-press: wet edges, granulation, blooms, no line), 'penwash' (a fineliner drawing, then
 * washes spilling past its line, on card), 'drybrush' (opaque dry-brush planes, combed ends, scumble, on cream),
 * 'linocut' (a black key block cut by V-gouges, salty, a spot colour out of register), 'riso' (spot inks in grain,
 * halftone shade, overprinting, a loose key line after) and 'cyanotype' (a brushed Prussian-blue coat, objects
 * pale where they blocked the sun).
 */
export const INK_LOOKS: Record<InkLook, InkLookSpec> = {
  rough: { pen: 'rough', hand: 1, twice: true, sheet: 'white', font: 'felix', fill: 'hatch', gap: 15, width: 3.6, outline: true, tooth: 0, label: { font: 'felix', nib: 'rough', width: 4.4 } },
  pen: { pen: 'freehand', hand: 0, twice: false, sheet: 'white', font: 'script', fill: 'solid', gap: 16, width: 20, outline: true, tooth: 0, tint: 0.62, label: { font: 'readable', nib: 'freehand', width: 7 } },
  whiteboard: { pen: 'marker', hand: 1.25, twice: true, sheet: 'board', font: 'readable', fill: 'hatch', gap: 15, outline: true, tooth: 0 },
  notebook: { pen: 'pencil', hand: 0.9, twice: false, sheet: 'cream', font: 'readable', fill: 'hatch', gap: 7, width: 3.2, outline: true, tooth: 0 },
  brush: { pen: 'brush', hand: 0.8, twice: false, sheet: 'cream', font: 'felix', fill: 'hatch', gap: 12, width: 14, outline: true, tooth: 0 },
  engraving: { pen: 'burin', hand: 0.4, twice: false, sheet: 'white', font: 'serif', fill: 'engrave', gap: 6, width: 3, outline: true, tooth: 0 },
  charcoal: { pen: 'charcoal', hand: 1.1, twice: false, sheet: 'newsprint', font: 'readable', fill: 'cross', gap: 11, outline: true, tooth: 0.5 },
  watercolor: { pen: 'pencil', hand: 0.6, twice: false, sheet: 'white', font: 'script', fill: 'wash', gap: 10, outline: false, stroke: 9, paint: { soft: 2.5, edge: 0.6, gran: 0.4, strength: 0.8 }, tooth: 0.55, label: { font: 'script', nib: 'fineliner', width: 3.6, ink: '#3B2E26' } },
  penwash: { pen: 'fineliner', hand: 1.1, twice: false, sheet: 'white', font: 'felix', fill: 'wash', gap: 10, outline: true, paint: { soft: 1.6, edge: 0.45, gran: 0.3, strength: 0.72, shift: [7, 5] }, tooth: 0.5, label: { font: 'script', nib: 'fineliner', width: 3.6 } },
  drybrush: { pen: 'pencil', hand: 0.6, twice: false, sheet: 'cream', font: 'readable', fill: 'dry', gap: 10, outline: false, stroke: 13, paint: { lane: 70, dry: 0.45, gran: 0.35 }, tooth: 0.3, label: { font: 'script', nib: 'fineliner', width: 4.2, ink: '#151B1D' } },
  linocut: { pen: 'pencil', hand: 0.6, twice: false, sheet: 'cream', font: 'serif', fill: 'carve', gap: 10, outline: false, stroke: 7, paint: { strength: 0.5, lane: 14 }, tooth: 0.3, label: { font: 'serif', nib: 'fineliner', width: 5, ink: '#ECE4CF' } },
  riso: { pen: 'fineliner', hand: 0.9, twice: false, sheet: 'cream', font: 'readable', fill: 'grain', gap: 10, width: 4.5, outline: true, lineAfter: true, paint: { strength: 0.5 }, tooth: 0.25, label: { font: 'script', nib: 'fineliner', width: 4.6, ink: '#26335C' } },
  cyanotype: { pen: 'pencil', hand: 0.6, twice: false, sheet: 'white', font: 'script', fill: 'wash', gap: 10, outline: false, stroke: 4, paint: { blend: 'screen', soft: 1.2, edge: 0, gran: 0.15, strength: 0.88 }, tooth: 0.4, label: { font: 'script', nib: 'fineliner', width: 3.8, ink: '#EAF1F4' } },
};

// ---- inking ----

const inkOf = (ink: Ink, on: Surface, a = 1) => {
  const sw = swatch(on);
  return ink === 'type' ? sw.type(a) : ink === 'accent' ? sw.accent(a) : ink === 'accentType' ? sw.accentType(a) : ink === 'rule' ? sw.rule(a) : rgba(ink, a);
};
const rgbOfCss = (css: string): RGB => { const m = css.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0]; return [m[0] ?? 0, m[1] ?? 0, m[2] ?? 0]; };

/** The outline perfect-freehand makes round a stroke's points, as a path (quadratic curves through the outline's midpoints). */
function outlinePath(pts: P[], p: number[], width: number, last: boolean, pen: Pen) {
  // (perfect-freehand's pressure tops out at 1: a light-side weight past it scales the stroke's size, the rest relative)
  const m = Math.max(1, ...p);
  // (the freehand pen sets off thin and lifts away thin on the library's own start and end taper, the swell between:
  // a third of the stroke in, two fifths out; a dot keeps its weight; a closed shape lifts full over its own thin start, so it closes)
  const len = lengths(pts).at(-1)!, sz = width / 0.8, fh = PENS[pen].freehand && len > sz * 3;
  const loop = Math.hypot(pts[0]![0] - pts.at(-1)![0], pts[0]![1] - pts.at(-1)![1]) < sz;
  const tin = fh ? Math.min(len * 0.33, sz * 9) : 0, tout = fh && !loop ? Math.min(len * 0.4, sz * 11) : 0;
  // (its own pen: the library's own options over its simulated pressure (handPressure), a cruising stroke the pen's width; the rest our pressure curve alone)
  const out = getStroke(pts.map((q, i) => [q[0], q[1], (p[i] ?? 1) / m]), PENS[pen].freehand
    ? { size: (width / 0.8) * m, thinning: 0.65, smoothing: 0.5, streamline: 0.5, simulatePressure: false, last, start: { cap: true, taper: tin }, end: { cap: true, taper: last ? tout : 0 } }
    : { size: (width / 2) * m, thinning: 1, smoothing: 0.55, streamline: 0.12, simulatePressure: false, last, start: { cap: true, taper: 0 }, end: { cap: true, taper: 0 } });
  const path = new Path2D();
  if (out.length < 3) return path;
  path.moveTo(out[0]![0]!, out[0]![1]!);
  for (let i = 0; i < out.length; i++) {
    const [x0, y0] = out[i]!, [x1, y1] = out[(i + 1) % out.length]!;
    path.quadraticCurveTo(x0!, y0!, (x0! + x1!) / 2, (y0! + y1!) / 2);
  }
  path.closePath();
  return path;
}

// a finished stroke's outline is the same on every frame: made once
const inked = new WeakMap<InkStroke, Path2D>();
/** Inks the stretch of a stroke from `from` to `upto` px along it (a flat pen rules it at `lw`, its dashes held). */
function drawStroke(c: CanvasRenderingContext2D, s: InkStroke, pen: Pen, upto: number, from = 0, lw?: number) {
  if (upto <= from) return;
  if (PENS[pen].flat) {
    const pts = from <= 0 && upto >= s.len ? s.pts : trim(s.pts, from, upto, s.L);
    if (pts.length < 2) return;
    c.lineWidth = lw ?? s.width;
    c.setLineDash(s.dash ?? []);
    // (a dash keeps its place on the line as it is drawn on: the pattern starts where the line does)
    c.lineDashOffset = -from;
    c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
    return;
  }
  if (from <= 0 && upto >= s.len) {
    let path = inked.get(s);
    if (!path) inked.set(s, (path = outlinePath(s.pts, s.p, s.width, true, pen)));
    c.fill(path);
    return;
  }
  const pts = trim(s.pts, from, upto, s.L);
  if (pts.length < 2) return;
  // (each point keeps the pressure it has in the whole stroke: the line under the pen is the line it leaves)
  const L = lengths(pts), p = L.map((d) => pressureAt(s, from + d));
  c.fill(outlinePath(pts, p, s.width, upto >= s.len, pen));
}
function pressureAt(s: InkStroke, d: number) {
  let lo = 0, hi = s.L.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s.L[m]! <= d) lo = m; else hi = m; }
  const g = s.L[hi]! - s.L[lo]!;
  return lerp(s.p[lo]!, s.p[hi]!, g > 0 ? clamp((d - s.L[lo]!) / g) : 0);
}
function pointAt(s: InkStroke, d: number): P {
  const q = trim(s.pts, 0, Math.max(0.01, d), s.L);
  return q[q.length - 1] ?? s.pts[0]!;
}

/** When each stroke of a list starts and how long it takes, as shares of the list's whole time: drawn by length, a lift before each stroke after the first by the distance the pen travels. */
function plan(strokes: InkStroke[]) {
  const at: number[] = [], len: number[] = [];
  let sum = 0;
  strokes.forEach((s, i) => {
    const prev = strokes[i - 1];
    const lift = prev ? clamp(Math.hypot(s.pts[0]![0] - prev.pts.at(-1)![0], s.pts[0]![1] - prev.pts.at(-1)![1]) * LIFT, 8, 120) : 0;
    sum += lift; at.push(sum); len.push(s.len); sum += s.len;
  });
  return { at: at.map((x) => x / Math.max(1, sum)), dur: len.map((x) => x / Math.max(1, sum)) };
}
const plans = new WeakMap<InkShape, { line: ReturnType<typeof plan>; fill: ReturnType<typeof plan> }>();
function planOf(s: InkShape) {
  let p = plans.get(s);
  if (!p) plans.set(s, (p = { line: plan(s.strokes.filter((x) => !x.fill)), fill: plan(s.strokes.filter((x) => x.fill)) }));
  return p;
}

/**
 * The same drawing on its `n`th drawing of a boil (n = 0 is itself): each line shifted by knots of the hand every
 * 60 px, `amp` px at most, smoothstepped between them (LineArt's boil), so the shape stays and only the line breathes.
 */
export function boiled(s: InkShape, n: number, amp = PENS[s.pen].boil): InkShape {
  if (!n || amp <= 0) return s;
  let cache = boils.get(s);
  if (!cache) boils.set(s, (cache = new Map()));
  const key = `${n}|${amp}`, hit = cache.get(key);
  if (hit) return hit;
  const strokes = s.strokes.map((x, si) => {
    const pts = boilPts(x.pts, x.L, mulberry32(s.seed * 977 + n * 131 + si * 7 + 1), amp), L = lengths(pts);
    return { ...x, pts, L, len: L[L.length - 1] ?? 0 };
  });
  const v: InkShape = { ...s, strokes };
  plans.set(v, planOf(s));
  cache.set(key, v);
  return v;
}
const boils = new WeakMap<InkShape, Map<string, InkShape>>();
/** A line's points (running lengths L) shifted by the hand's knots every `every` px, `amp` px at most, smoothstepped between them: one drawing of a boil. */
function boilPts(pts: P[], L: number[], rnd: () => number, amp: number, every = 60): P[] {
  const K = Math.ceil((L[L.length - 1] ?? 0) / every) + 2, knots: P[] = Array.from({ length: K }, () => [(rnd() - 0.5) * 2 * amp, (rnd() - 0.5) * 2 * amp]);
  return pts.map((q, i): P => { const u = L[i]! / every, k = Math.floor(u), f = smootherstep(0, 1, u - k), a = knots[k]!, b = knots[k + 1]!; return [q[0] + lerp(a[0], b[0], f), q[1] + lerp(a[1], b[1], f)]; });
}

/** How a drawing is drawn on (drawInk). */
export interface InkDraw {
  /** What it is drawn on (default 'bone': a whiteboard or paper; 'ink': a dark board). */
  on?: Surface;
  /** The outline's seconds (default 0.5; 0.25-0.6 a stroke set, on its word). */
  dur?: number;
  /** When the fill starts, as a share of `dur` (default 0.6). */
  fillAfter?: number;
  /** The fill's seconds (default by its count: 0.03 s a stroke, 0.3-0.9 s). */
  fillDur?: number;
  /** The tool itself riding the head of the line (default false): a marker pen, or a hot nib for the flat pens and the burin. */
  pen?: boolean;
  /** Once landed, the line boils (a new drawing of it 12 times a second, the shape held): never under type being read. */
  boil?: boolean;
  /** Taken away from this time over 0.3 s: 'retract' undraws it from where it began; 'wipe' an eraser across it, left to right. */
  until?: number;
  erase?: 'retract' | 'wipe';
  /** 0..1, the whole drawing. */
  alpha?: number;
  /** A stroke's own colour (a lit part, a drafting kind), else its ink. */
  color?: (s: InkStroke) => string | undefined;
  /** A flat pen's widths held on screen whatever the camera's zoom (drafting's weights). */
  hold?: boolean;
  /** The plotter's heat (default the pen's: a plotter's line is white-hot at the pen, cooling behind it). */
  heat?: boolean;
}

/** The pen's position at t on a drawing drawn from t0 over `dur` (null when it is not drawing): for sparks behind a pen. */
export function inkTip(s: InkShape, t: number, t0: number | undefined, o: Pick<InkDraw, 'dur' | 'fillAfter' | 'fillDur'> = {}): P | null {
  if (t0 === undefined) return null;
  const tm = timing(s, o), tt = cadence(t, 2), pl = planOf(s);
  const lines = s.strokes.filter((x) => !x.fill), fill = s.strokes.filter((x) => x.fill);
  const find = (list: InkStroke[], p: { at: number[]; dur: number[] }, start: number, span: number): P | null => {
    for (let i = 0; i < list.length; i++) {
      const a = start + p.at[i]! * span, d = Math.max(1e-3, p.dur[i]! * span), k = smootherstep(0, 1, (tt - a) / d);
      if (k > 0 && k < 1) return pointAt(list[i]!, list[i]!.len * k);
    }
    return null;
  };
  return find(lines, pl.line, t0, tm.dur) ?? (fill.length ? find(fill, pl.fill, t0 + tm.fAt, tm.fDur) : null);
}
function timing(s: InkShape, o: Pick<InkDraw, 'dur' | 'fillAfter' | 'fillDur'>) {
  const lines = s.strokes.some((x) => !x.fill), fills = s.strokes.filter((x) => x.fill).length;
  const dur = lines ? o.dur ?? 0.5 : 0, fAt = lines ? (o.dur ?? 0.5) * (o.fillAfter ?? 0.6) : 0;
  const fDur = fills || s.marker || s.paint ? o.fillDur ?? (lines ? clamp(0.03 * fills, 0.3, 0.9) : o.dur ?? 0.5) : 0;
  // (a solid or marker fill wipes in over the fill's time, 0.3 s with no hatch, never under 0.2: it is done only then)
  const sDur = Math.max(0.2, fDur || 0.3);
  const end = Math.max(dur, fills ? fAt + fDur : 0, s.solid.length || s.marker ? fAt + sDur : 0, s.paint ? fAt + fDur : 0);
  return { dur, fAt, fDur, sDur, end };
}

/**
 * Draws a drawing on at t (the context's px: under a camera, sheet px) from t0, on twos: the outline stroke by
 * stroke over `dur`, each on a hand's speed curve with the pen lifting between them, then the fill from
 * `fillAfter`, quicker. Nothing before t0 (undefined: nothing at all). Returns the pen's point (null when it is
 * not drawing) and whether it is all down.
 */
export function drawInk(c: CanvasRenderingContext2D, s: InkShape, t: number, t0: number | undefined, o: InkDraw = {}): { tip: P | null; done: boolean } {
  const tm = timing(s, o), { dur, fAt, fDur, sDur, end } = tm;
  logEnter('sketch', 'draw', t0, (t0 ?? 0) + end, { via: 'drawInk' });
  if (t0 === undefined) return { tip: null, done: false };
  logMotion({ k: 'pen', t: t0, pen: s.pen, wobble: s.wobble, chosen: s.wobbly });
  const tt = cadence(t, 2);
  if (tt < t0) return { tip: null, done: false };
  const gone = o.until === undefined || tt < o.until ? 0 : clamp((tt - o.until) / 0.3);
  if (gone >= 1) return { tip: null, done: true };
  const done = tt >= t0 + end, spec = PENS[s.pen];
  // (a landed line boils on twos: the same shape, its line shifted by the hand's knots, three drawings round)
  const sk = o.boil && done && gone === 0 ? boiled(s, Math.floor(frameIdx(tt) / 2) % 3) : s;
  const pl = planOf(sk), on = o.on ?? 'bone';
  const lines = sk.strokes.filter((x) => !x.fill), fill = sk.strokes.filter((x) => x.fill);
  const m = c.getTransform(), zoom = Math.max(0.05, Math.hypot(m.a, m.b)), level = Math.log2(zoom);
  const heat = (o.heat ?? spec.heat === 'trail') && spec.flat;
  c.save();
  c.globalAlpha *= clamp(o.alpha ?? 1);
  c.lineCap = 'round'; c.lineJoin = 'round';
  if (gone > 0 && o.erase === 'wipe') {
    const [x, y, w, h] = sk.box, pad = 20;
    c.beginPath(); c.rect(x - pad + (w + 2 * pad) * gone, y - pad, w + 2 * pad, h + 2 * pad); c.clip();
  }
  // the pen: where it is (on the line it draws, or travelling lifted to the next stroke's start) and its ink
  const pen: { tip: P | null; lift: number; ink: Ink; prev: P[] } = { tip: null, lift: 0, ink: sk.ink, prev: [] };
  const phase = (list: InkStroke[], p: { at: number[]; dur: number[] }, start: number, span: number, ink: Ink, alpha: number) => {
    // the share of the list's whole length a retract has taken back, from its first stroke on
    let back = o.erase === 'wipe' ? 0 : gone * list.reduce((a, x) => a + x.len, 0);
    const base = inkOf(ink, on, alpha);
    list.forEach((x, i) => {
      const a = start + p.at[i]! * span, d = Math.max(1e-3, p.dur[i]! * span);
      const k = smootherstep(0, 1, (tt - a) / d);
      const from = Math.min(x.len, back);
      back -= from;
      // (a finer hatch set fades in as the camera comes in: its spacing on screen held)
      const oa = x.octave ? clamp(level - (x.octave - 1)) : 1;
      if (k > 0 && oa > 0) {
        const col = o.color?.(x) ?? (x.alpha < 1 || oa < 1 ? inkOf(ink, on, alpha * x.alpha * oa) : base);
        c.fillStyle = c.strokeStyle = spec.tooth > 0 ? toothOf(c, col, spec.tooth) : col;
        const lw = spec.flat ? (o.hold ? x.width / zoom : x.width) : undefined;
        if (heat && !x.fill) {
          // white-hot at the pen, then the accent, cooling to its ink behind it
          const kAt = (dt: number) => x.len * smootherstep(0, 1, (tt - dt - a) / d);
          const kw = kAt(WARM), kh = kAt(HOT), kk = x.len * k;
          drawStroke(c, x, sk.pen, kw, from, lw);
          if (kh > kw) { c.strokeStyle = rgba('signal', alpha); drawStroke(c, x, sk.pen, kh, Math.max(from, kw), lw); }
          if (kk > kh) { c.strokeStyle = on === 'ink' ? '#FFF4DE' : rgba('blood', alpha); drawStroke(c, x, sk.pen, kk, Math.max(from, kh), (lw ?? x.width) * 1.25); }
        } else drawStroke(c, x, sk.pen, x.len * k, from, lw);
      }
      if (k > 0 && k < 1) Object.assign(pen, { tip: pointAt(x, x.len * k), lift: 0, ink, prev: trim(x.pts, Math.max(0, x.len * k - 46), x.len * k, x.L) });
      const left = i ? start + (p.at[i - 1]! + p.dur[i - 1]!) * span : a;
      if (i && tt > left && tt < a) {
        // (between strokes the pen travels to the next one's start, lifted at the middle of the way)
        const prev = list[i - 1]!.pts.at(-1)!, u = smootherstep(0, 1, (tt - left) / Math.max(1e-3, a - left));
        Object.assign(pen, { tip: [lerp(prev[0], x.pts[0]![0], u), lerp(prev[1], x.pts[0]![1], u)], lift: Math.sin(Math.PI * u), ink, prev: [] });
      }
    });
    c.setLineDash([]);
  };
  phase(lines, pl.line, t0, dur, sk.ink, on === 'ink' ? 0.95 : 0.94);
  const fk = (span: number) => smootherstep(0, 1, (tt - t0 - fAt) / span);
  if (sk.solid.length || sk.marker) {
    // a solid or a marker fill coloured in across its box over the fill's time (the marker's along its strokes)
    const k = fk(sDur);
    if (k > 0) {
      const [x, y, w, h] = sk.box;
      c.save(); c.beginPath(); c.rect(x - 10, y - 10, (w + 20) * k, h + 20); c.clip();
      if (sk.solid.length) {
        c.fillStyle = inkOf(sk.fillInk, on, 0.8);
        c.beginPath();
        for (const poly of sk.solid) poly.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py)));
        c.fill('evenodd');
      }
      if (sk.marker) drawMarker(c, sk.marker, inkOf(sk.fillInk, on, 1));
      c.restore();
    }
  }
  // a painted fill laid in by its own material at an even pace over the fill's time
  if (sk.paint) drawPaint(c, sk.paint, (tt - t0 - fAt) / Math.max(1e-3, fDur));
  if (fill.length) phase(fill, pl.fill, t0 + fAt, fDur, sk.fillInk, 0.88);
  c.restore();
  if (o.pen && pen.tip && !done && gone === 0) {
    if (spec.flat || sk.pen === 'burin') nib(c, pen.tip, pen.prev, spec.width / (o.hold ? zoom : 1));
    else markerPen(c, pen.tip, { ink: pen.ink, on, lift: pen.lift });
  }
  return { tip: done ? null : pen.tip, done };
}

// the ink in the paper's tooth: the colour at full strength on the grain's peaks, thinning off them (cached per colour)
const teeth = new Map<string, CanvasPattern | string>();
function toothOf(c: CanvasRenderingContext2D, css: string, tooth: number): CanvasPattern | string {
  const key = `${css}|${tooth}`, hit = teeth.get(key);
  if (hit) return hit;
  if (typeof document === 'undefined') return css;
  const S = 192, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d')!, img = g.createImageData(S, S), [r, gg, b] = rgbOfCss(css), a0 = Number(css.match(/[\d.]+\)$/)?.[0]?.slice(0, -1) ?? 1);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    // (drawn-by-code's charcoal(): the tooth a fine grain over a coarser, anisotropic one; ink sits on the peaks)
    const v = 0.35 * tile(x * 0.5, y * 0.5, 96, 5) + 0.65 * tile(x * 0.25, y * 0.25, 48, 11);
    const k = lerp(1, smootherstep(0.18, 0.62, v + hash(x, y) * 0.25), tooth), i = (y * S + x) * 4;
    img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = Math.round(255 * a0 * k);
  }
  g.putImageData(img, 0, 0);
  const pat = c.createPattern(cv, 'repeat') ?? css;
  if (teeth.size > 64) teeth.clear();
  teeth.set(key, pat);
  return pat;
}

/** Value noise on a lattice that repeats every `n` cells, so the tile it fills repeats without a seam. */
function tile(x: number, y: number, n: number, seed: number) {
  const i = Math.floor(x), j = Math.floor(y), fx = smootherstep(0, 1, x - i), fy = smootherstep(0, 1, y - j);
  const v = (a: number, b: number) => hash(((a % n) + n) % n, ((b % n) + n) % n, seed);
  return lerp(lerp(v(i, j), v(i + 1, j), fx), lerp(v(i, j + 1), v(i + 1, j + 1), fx), fy);
}

/** A marker fill: up to 4000 short flat translucent strokes of one hue (lightness and saturation a little apart), clipped to the region, as one picture made once. */
function drawMarker(c: CanvasRenderingContext2D, mk: MarkerFill, css: string) {
  if (mk.canvas === undefined) {
    mk.canvas = null;
    if (typeof document !== 'undefined') {
      const [x, y, w, h] = mk.box, cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.ceil(w + 8)); cv.height = Math.max(1, Math.ceil(h + 8));
      const g = cv.getContext('2d')!, r = mulberry32(mk.seed * 53 + 7), [R, G, B] = rgbOfCss(css);
      g.translate(4 - x, 4 - y);
      g.beginPath();
      for (const poly of mk.region) poly.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
      g.clip('evenodd');
      // a wash of the hue first (the paper shows through it a little), then the marker's strokes over it as its texture
      g.fillStyle = `rgba(${R},${G},${B},0.62)`; g.fillRect(x - 4, y - 4, w + 8, h + 8);
      // (paper-cutout's marker(): strokes 16-48 px long and 5-10 high laid along one direction)
      const count = Math.min(4000, Math.round((1.6 * w * h) / (32 * 7.5)));
      for (let i = 0; i < count; i++) {
        const px = x + r() * w, py = y + r() * h, a = mk.angle + (r() - 0.5) * 0.12, l = 22 + r() * 40, hh = 4 + r() * 5, j = (r() - 0.5) * 2 * 22;
        g.save(); g.translate(px, py); g.rotate(a);
        g.fillStyle = `rgba(${clamp(R + j, 0, 255)},${clamp(G + j, 0, 255)},${clamp(B + j * 0.8, 0, 255)},${0.22 + r() * 0.3})`;
        g.beginPath(); g.roundRect(-l / 2, -hh / 2, l, hh, hh * 0.35); g.fill();
        g.restore();
      }
      mk.canvas = cv;
      FROZEN_CANVASES.add(cv);
    }
  }
  if (mk.canvas) c.drawImage(mk.canvas, mk.box[0] - 4, mk.box[1] - 4);
}

/** The nib of a flat pen (and a burin) at the head of its line: the last stretch hot, cooling back down it, and a bright point. */
function nib(c: CanvasRenderingContext2D, at: P, prev: P[], w: number) {
  c.save();
  c.setLineDash([]);
  c.lineCap = 'round';
  for (let i = 1; i < prev.length; i++) {
    const u = i / (prev.length - 1);
    c.strokeStyle = rgba('ember', 0.15 + 0.85 * u); c.lineWidth = w * 1.3;
    c.beginPath(); c.moveTo(prev[i - 1]![0], prev[i - 1]![1]); c.lineTo(prev[i]![0], prev[i]![1]); c.stroke();
  }
  c.fillStyle = rgba('ember', 1);
  c.beginPath(); c.arc(at[0], at[1], w * 1.9, 0, TAU); c.fill();
  c.fillStyle = 'rgba(255,248,236,1)';
  c.beginPath(); c.arc(at[0], at[1], w * 0.9, 0, TAU); c.fill();
  c.restore();
}

/**
 * A marker pen whose nib touches `tip` (the context's px), held by a hand off the frame's right, its barrel
 * casting a soft shadow on the board; `lift` 0..1 raises it (the shadow parts from the nib); its cap and nib in
 * the ink it draws with. Drawn by drawInk and inkWrite with `pen: true`.
 */
function markerPen(c: CanvasRenderingContext2D, tip: P, o: { ink?: Ink; on?: Surface; lift?: number; size?: number } = {}) {
  const on = o.on ?? 'bone', ink = inkOf(o.ink ?? 'type', on, 1), s = o.size ?? 1, lift = clamp(o.lift ?? 0);
  // (held at about 55 degrees, leaning a little with where it is on the board, as a wrist turns)
  const ang = -0.98 + 0.06 * Math.sin(tip[0] / 400) - 0.04 * Math.cos(tip[1] / 500);
  const L = 300 * s, R = 21 * s, nb = 22 * s;
  c.save();
  c.translate(tip[0], tip[1]);
  // the shadow on the board, falling down and right, further when the pen is lifted
  c.save();
  c.translate((10 + 26 * lift) * s, (14 + 30 * lift) * s);
  c.rotate(ang);
  c.fillStyle = 'rgba(40,36,30,0.16)';
  c.filter = `blur(${(6 + 6 * lift) * s}px)`;
  c.beginPath(); c.roundRect(-nb * 0.3, -R * 0.9, L, R * 1.8, R * 0.9); c.fill();
  c.restore();
  c.rotate(ang);
  // the nib (a felt bullet in the ink), its collar, the barrel, the cap's end in the ink
  c.fillStyle = ink;
  c.beginPath(); c.moveTo(-2 * s, 0); c.quadraticCurveTo(nb * 0.2, -R * 0.42, nb, -R * 0.38); c.lineTo(nb, R * 0.38); c.quadraticCurveTo(nb * 0.2, R * 0.42, -2 * s, 0); c.fill();
  const grad = c.createLinearGradient(0, -R, 0, R);
  grad.addColorStop(0, '#f6f4ef'); grad.addColorStop(0.35, '#ffffff'); grad.addColorStop(0.75, '#d9d6cf'); grad.addColorStop(1, '#b9b5ad');
  c.fillStyle = '#8f8b84';
  c.beginPath(); c.moveTo(nb, -R * 0.42); c.lineTo(nb + 26 * s, -R * 0.82); c.lineTo(nb + 26 * s, R * 0.82); c.lineTo(nb, R * 0.42); c.closePath(); c.fill();
  c.fillStyle = grad;
  c.beginPath(); c.roundRect(nb + 26 * s, -R, L - nb - 26 * s, R * 2, [2 * s, R * 0.5, R * 0.5, 2 * s]); c.fill();
  c.fillStyle = ink;
  c.beginPath(); c.roundRect(L - 58 * s, -R * 1.04, 58 * s, R * 2.08, [3 * s, R * 0.6, R * 0.6, 3 * s]); c.fill();
  // a highlight along the barrel and the cap's grip line
  c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 3 * s; c.lineCap = 'round';
  c.beginPath(); c.moveTo(nb + 34 * s, -R * 0.5); c.lineTo(L - 66 * s, -R * 0.5); c.stroke();
  c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 2 * s;
  c.beginPath(); c.moveTo(L - 58 * s, -R); c.lineTo(L - 58 * s, R); c.stroke();
  c.restore();
}

/**
 * A brush stroke along `pts` as a filled ribbon (comic ink, drawn-by-code's ink()): its width running from w0 to w1
 * by length, smoothed by Catmull-Rom; with `taper` [a, b] growing out of a point over the first share a of its
 * length and back to one over the last b on a square root (a round body, a sharp tip); a seeded swell (`wobble`,
 * default 0.12) stable from frame to frame; and, with `light` (where the light comes from), heavier on the side
 * away from it by `lightAmt` (default 0.5): a closed outline's outward side, an open line's right-hand side.
 */
export function brushStroke(c: CanvasRenderingContext2D, pts: P[], w0: number, w1: number, colour: string, o: { taper?: [number, number]; wobble?: number; seed?: number; light?: P; lightAmt?: number; closed?: boolean } = {}) {
  if (pts.length < 2) return;
  let p = pts.length > 2 ? catmull(pts, !!o.closed) : pts.slice();
  if (o.closed) p = [...p, p[0]!];
  const m = c.getTransform(), scale = Math.max(0.05, Math.sqrt(Math.abs(m.a * m.d - m.b * m.c))), wm = Math.max(w0, w1);
  // (samples up to 6 screen px apart, closer for a thin line: a ribbon's sides and its swell follow them)
  p = fine(p, Math.max(0.35, Math.min(Math.max(1.2, wm * 0.4), 6 / scale + wm * 0.15)));
  if (p.length < 2) return;
  const L = lengths(p), total = L[L.length - 1]!;
  if (!(total > 1e-6)) return;
  const [ta, tb] = o.taper ?? [0, 0], wob = o.wobble ?? 0.12, seed = o.seed ?? 1, n = normals(p);
  let area = 0;
  for (let i = 0; i < p.length - 1; i++) area += p[i]![0] * p[i + 1]![1] - p[i + 1]![0] * p[i]![1];
  // (y down: a clockwise outline's left normal points in, so its outward normal is the left one flipped by the winding)
  const out = o.closed ? -(Math.sign(area) || 1) : 1;
  const lt = o.light, ll = lt ? Math.hypot(lt[0], lt[1]) || 1 : 1;
  const wid = p.map((_, i) => {
    const u = L[i]! / total;
    let f = 1;
    if (!o.closed) f = Math.sqrt(Math.max(0, Math.min(ta > 0 ? Math.min(1, u / ta) : 1, tb > 0 ? Math.min(1, (1 - u) / tb) : 1)));
    let v = 1 + wob * noise1(L[i]! / Math.max(18, wm * 5), seed);
    if (lt) v *= 1 + (o.lightAmt ?? 0.5) * out * (n[i]![0] * -lt[0] + n[i]![1] * -lt[1]) / ll;
    return Math.max(0, lerp(w0, w1, u) * f * v);
  });
  // one ribbon: its left side out and its right side back, a round cap round each open end (one path: cheap enough for a
  // cel frame's hundreds of lines; nonzero keeps a tight turn's fold filled)
  const path = new Path2D(), N = p.length;
  for (let i = 0; i < N; i++) { const r = wid[i]! / 2, q = p[i]!, nn = n[i]!; if (i) path.lineTo(q[0] + nn[0] * r, q[1] + nn[1] * r); else path.moveTo(q[0] + nn[0] * r, q[1] + nn[1] * r); }
  const capOf = (i: number, from: number) => { const r = wid[i]! / 2, nn = n[i]!; if (r > 0.05) path.arc(p[i]![0], p[i]![1], r, from, from - Math.PI, true); else path.lineTo(p[i]![0] - nn[0] * r, p[i]![1] - nn[1] * r); };
  if (!o.closed) capOf(N - 1, Math.atan2(n[N - 1]![1], n[N - 1]![0]));
  for (let i = N - 1; i >= 0; i--) { const r = wid[i]! / 2, q = p[i]!, nn = n[i]!; path.lineTo(q[0] - nn[0] * r, q[1] - nn[1] * r); }
  if (!o.closed) capOf(0, Math.atan2(-n[0]![1], -n[0]![0]));
  path.closePath();
  c.fillStyle = colour;
  c.fill(path, 'nonzero');
}
/** A Catmull-Rom curve through the points (no overshoot at a corner: centripetal enough for a hand's line). @internal */
export function catmull(pts: P[], closed: boolean): P[] {
  const n = pts.length, out: P[] = [], at = (i: number) => pts[closed ? (i + n) % n : clamp(i, 0, n - 1)]!;
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2), steps = clamp(Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 6), 1, 24);
    for (let k = 0; k < steps; k++) {
      const u = k / steps, u2 = u * u, u3 = u2 * u;
      out.push([0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * u + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * u3), 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * u + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3)]);
    }
  }
  if (!closed) out.push(pts[n - 1]!);
  return out;
}

// ---- writing ----

const CACHE_LIMIT = 128;
/** @internal */
export function cacheSet<T>(cache: Map<string, T>, key: string, value: T) {
  cache.delete(key); cache.set(key, value);
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  return value;
}
/** @internal */
export function writeProgress(t: number, t0: number, dur: number) {
  return clamp((cadence(t, 2) - t0) / Math.max(1e-3, dur));
}
const written = new Map<string, StrokeText>();
/** Its strokes, by text, width and pen (a stroke is built at its width). */
const writtenStrokes = new Map<string, InkStroke[]>();

/** Options for inkWrite. */
export interface InkWriteOpts {
  on?: Surface;
  /** Its em size, px (default 84: handwriting reads from about 80 px; never under 40). */
  size?: number;
  /** The stroke font (default 'felix', a marker's print; 'script' joined up; 'readable' a careful print; 'tech' a draftsman's capitals). */
  font?: StrokeFontName;
  ink?: Ink;
  /** Its colour as CSS (over `ink`: a drafting sheet's line colour). */
  color?: string;
  /** The line's width, px (default 0.085 of the size by hand, 0.075 by a flat pen). */
  width?: number;
  /** Seconds to write it (default 0.055 s a character, 0.35-1.4 s). */
  dur?: number;
  align?: 'left' | 'center' | 'right';
  /** The tool riding the line (a marker pen; a hot nib for a flat pen). */
  pen?: boolean;
  /** 0..1 (giving way; under 1 it is not measured). */
  alpha?: number;
  /** A patch of the ground under it, at this alpha (0..1), fading in as it is written: a label over hatch or a line stays read. */
  knock?: number;
  /** The pen its strokes are inked with (default 'marker'; 'brush' swells and tapers each stroke hard; 'plotter' writes hot; 'technical' rules one width). */
  nib?: Pen;
  /** In capitals (drafting's lettering). */
  caps?: boolean;
  /** The sheet's fine print, never read (a scale, a sheet number): not marked for the legibility check. */
  texture?: boolean;
}

/**
 * Writes `text` by hand from t0 (baseline at y; x its left, centre or right by `align`) in the drawing's own ink:
 * each glyph's strokes inked by the pen in reading order, on twos, the pen at the head with `pen` (a plotter's
 * letters white-hot as they are written). Once written in full it is marked for the legibility check. Returns its
 * box [x0, y0, x1, y1], null before t0.
 */
export function inkWrite(c: CanvasRenderingContext2D, text: string, x: number, y: number, t: number, t0: number | undefined, o: InkWriteOpts = {}) {
  const size = o.size ?? 84, font = o.font ?? 'felix', body = o.caps ? text.toUpperCase() : text, key = `${font}|${size}|${body}`;
  let st = written.get(key);
  if (!st) st = cacheSet(written, key, strokeText(body, font, size));
  const dur = Math.max(1e-3, o.dur ?? clamp(0.055 * Array.from(body).length, 0.35, 1.4));
  logEnter('label', 'draw', t0, (t0 ?? 0) + dur, { via: 'inkWrite', text: body });
  if (t0 === undefined) return null;
  const tt = cadence(t, 2);
  if (tt < t0) return null;
  const nibPen = o.nib ?? 'marker', flat = !!PENS[nibPen].flat, width = o.width ?? (flat ? Math.max(1.6, size * 0.075) : Math.max(3, size * 0.085)), on = o.on ?? 'bone', alpha = clamp(o.alpha ?? 1);
  const sk = `${key}|${width}|${nibPen}`;
  let strokes = writtenStrokes.get(sk);
  if (!strokes) strokes = cacheSet(writtenStrokes, sk, st.strokes.map((s, i) => {
    const pts = s.map((p) => [p.x, p.y] as P);
    return strokesOf(pts, { fill: false, width, pen: nibPen, seed: 11 + i, role: 'letter', part: 0 })[0] ?? { pts, L: [0], len: 0, fill: false, role: 'letter', part: 0, width, p: [1], alpha: 1 };
  }));
  const x0 = o.align === 'center' ? x - st.width / 2 : o.align === 'right' ? x - st.width : x;
  // (words in the accent take the swatch's darker accent for type: the bright one is under 3:1 on a light board)
  const k = writeProgress(tt, t0, dur), upto = st.total * k, css = o.color ?? inkOf(o.ink === 'accent' ? 'accentType' : o.ink ?? 'type', on, 0.95);
  const hot = PENS[nibPen].heat === 'trail', kAt = (dt: number) => st!.total * writeProgress(tt - dt, t0, dur);
  let tip: P | null = null;
  c.save();
  c.globalAlpha *= alpha;
  if (o.knock) {
    // (the patch rounds the words' box out by a third of their size, a hand-torn edge would fight the hatch)
    const pad = size * 0.3, h = st.capHeight * 1.05 + size * 0.12;
    c.fillStyle = swatch(on).ground(clamp(o.knock) * clamp(k * 3));
    c.beginPath(); c.roundRect(x0 - pad, y - st.capHeight * 1.05 - pad * 0.7, st.width + pad * 2, h + pad * 1.4, pad); c.fill();
  }
  c.translate(x0, y);
  c.lineCap = 'round'; c.lineJoin = 'round';
  const pass = (lim: number, colour: string, from = 0) => {
    c.fillStyle = c.strokeStyle = colour;
    for (let i = 0; i < strokes!.length; i++) {
      const s = strokes![i]!, d = lim - st!.startLen[i]!;
      if (d <= 0) break;
      const f0 = Math.max(0, from - st!.startLen[i]!);
      if (s.len > 0) { if (Math.min(s.len, d) > f0) drawStroke(c, s, nibPen, Math.min(s.len, d), f0); }
      else if (from <= st!.startLen[i]!) { c.beginPath(); c.arc(s.pts[0]![0], s.pts[0]![1], width * 0.55, 0, TAU); c.fill(); }
      if (d < s.len) tip = pointAt(s, d);
    }
  };
  if (hot && k < 1 + WARM / dur) {
    const kw = kAt(WARM), kh = kAt(HOT);
    pass(kw, css); pass(kh, rgba('signal'), kw); pass(upto, on === 'ink' ? '#FFF4DE' : rgba('blood'), kh);
  } else pass(upto, css);
  c.restore();
  const box: [number, number, number, number] = [x0, y - st.capHeight * 1.05, x0 + st.width, y + size * 0.12];
  if (o.pen && tip && k < 1) {
    const tp: P = [x0 + (tip as P)[0], y + (tip as P)[1]];
    if (flat) nib(c, tp, [], width); else markerPen(c, tp, { ink: o.ink, on, size: 0.8 });
  }
  // (size is on screen: the em through the context's scale)
  if (k >= 1 && alpha >= 1 && !o.texture) { const m = c.getTransform(); markCanvas(c, { text: body, box, color: typeColor(on, css), kind: 'label', ...(font === 'tech' || flat ? { family: font } : {}), size: (st.capHeight / 0.7) * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) }); }
  return box;
}
/** The width `text` is written at, px (the stroke font's own advance; about 0.5 em a letter before the fonts load). */
export function inkWidth(text: string, size: number, font: StrokeFontName = 'felix') {
  try { return strokeText(text, font, size).width; } catch { return size * 0.52 * Array.from(text).length; }
}

/** Drawings a second of a scrawl (the animator's 15 inside the 30 fps film: each drawing held for two frames). */
export const SCRAWL_FPS = 15;
/** Options for inkScrawl. */
export interface InkScrawlOpts {
  /** Its em size, px (default 150: a word drawn on the picture, read at phone size). */
  size?: number;
  font?: StrokeFontName;
  /** Its colour as CSS (default a bone white: drawn on a picture). */
  color?: string;
  /** The brush's full width, px (default 0.09 of the size). */
  width?: number;
  /** Drawings the scribble grows over as it arrives, and shrinks over as it leaves (default 5: a third of a second). */
  scribble?: number;
  /** When it leaves as a scribble (default: it holds). */
  until?: number;
  align?: 'left' | 'center' | 'right';
  seed?: number;
}

/**
 * A word lettered by hand on a picture, an animator's flipbook (the boiled lettering of the gold reel): at
 * SCRAWL_FPS, every drawing drawn afresh by a brush that lands and lifts thin. From t0 it arrives as a scribble
 * that grows on each drawing, holds as its letters boiling (the same strokes, a new seeded jitter each drawing)
 * and from `until` leaves as a scribble shrinking away. A function of t alone. Returns its box, null when it is not there.
 */
export function inkScrawl(c: CanvasRenderingContext2D, text: string, x: number, y: number, t: number, t0: number | undefined, o: InkScrawlOpts = {}) {
  const size = o.size ?? 150, font = o.font ?? 'felix', n = Math.max(1, o.scribble ?? 5), key = `${font}|${size}|${text}`;
  let st = written.get(key);
  if (!st) st = cacheSet(written, key, strokeText(text, font, size));
  logEnter('label', 'draw', t0, o.until ?? (t0 ?? 0) + n / SCRAWL_FPS, { via: 'inkScrawl', text });
  if (t0 === undefined) return null;
  // (drawings counted from its arrival and its leaving; the jitter seeded by the film's own drawing, so it never repeats)
  const d = Math.floor((t - t0) * SCRAWL_FPS + 1e-6), out = o.until === undefined ? -1 : Math.floor((t - o.until) * SCRAWL_FPS + 1e-6);
  if (d < 0 || out >= n) return null;
  const drawing = Math.floor(t * SCRAWL_FPS + 1e-6), rnd = mulberry32((o.seed ?? 1) * 7919 + drawing * 131 + 3);
  const width = o.width ?? Math.max(4, size * 0.09), css = o.color ?? '#F6F1E6', capH = st.capHeight;
  const x0 = o.align === 'center' ? x - st.width / 2 : o.align === 'right' ? x - st.width : x;
  const box: [number, number, number, number] = [x0, y - capH * 1.05, x0 + st.width, y + size * 0.12];
  const brush = (pts: P[], w: number) => brushStroke(c, pts, w, w * 0.75, css, { taper: [0.18, 0.32], wobble: 0.3, seed: drawing });
  if (d < n || out >= 0) {
    // the scribble: loops run across the word's box, grown (or shrunk) about its middle, a fresh hand each drawing
    const k = d < n ? (d + 1) / n : 1 - out / n, cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2;
    const W = (box[2] - box[0]) * (0.25 + 0.75 * k), H = (box[3] - box[1]) * (0.35 + 0.65 * k), loops = Math.max(2, Array.from(text).length * 1.5 * k);
    const ph = rnd() * TAU, steps = Math.ceil(loops * 14), pts: P[] = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps, a = ph + u * loops * TAU, r = 0.5 + 0.35 * noise1(u * loops * 1.3, drawing * 0.37 + 5);
      pts.push([cx + (u - 0.5) * W + Math.cos(a) * (W / loops) * 0.95 * r, cy + Math.sin(a) * H * r + noise1(u * 2.5, drawing + 9) * H * 0.22]);
    }
    brush(pts, width * (0.6 + 0.4 * k));
  } else {
    // the word held: its strokes in reading order, each drawing a new seeded jitter of the same strokes (the boil)
    const amp = size * 0.022;
    c.save(); c.translate(x0, y);
    for (const s of st.strokes) {
      const f = fine(s.map((p) => [p.x, p.y] as P), 5), L = lengths(f);
      if (f.length < 2 || L[L.length - 1]! < 2) { const [px, py] = f[0] ?? [0, 0]; c.fillStyle = css; c.beginPath(); c.arc(px + (rnd() - 0.5) * amp, py + (rnd() - 0.5) * amp, width * 0.6, 0, TAU); c.fill(); continue; }
      brush(boilPts(f, L, rnd, amp, 40), width);
    }
    c.restore();
    const m = c.getTransform();
    markCanvas(c, { text, box, color: typeColor(undefined, css), kind: 'label', size: (capH / 0.7) * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) });
  }
  return box;
}

// ---- labels ----

const overlap = (a: Rect, b: Rect) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
/** Whether segment ab passes through the rectangle [x0, y0, x1, y1] (Liang-Barsky). */
function segRect(a: P, b: P, r: Rect) {
  let t0 = 0, t1 = 1;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  for (const [p, q] of [[-dx, a[0] - r[0]], [dx, r[2] - a[0]], [-dy, a[1] - r[1]], [dy, r[3] - a[1]]] as const) {
    if (p === 0) { if (q < 0) return false; continue; }
    const u = q / p;
    if (p < 0) t0 = Math.max(t0, u); else t1 = Math.min(t1, u);
    if (t0 > t1) return false;
  }
  return true;
}
/** Whether segments ab and cd cross (touching at an end does not count). */
export function crosses(a: P, b: P, c: P, d: P) {
  const o = (p: P, q: P, r: P) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d), e = 1e-6;
  return ((d1 > e && d2 < -e) || (d1 < -e && d2 > e)) && ((d3 > e && d4 < -e) || (d3 < -e && d4 > e));
}
/** Whether a point is inside a closed polygon. */
function inside(poly: P[], [x, y]: P) {
  let n = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!, [xj, yj] = poly[j]!;
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) n = !n;
  }
  return n;
}
/** How far a label may sit from its part (px): never past 260, or its leader is a line across the frame. */
const REACH = [30, 70, 120, 190, 260];
/** Finer steps along a leader, for a label nudged clear of the masses round it. */
const REACH_FINE = [30, 50, 70, 95, 120, 155, 190, 225, 260];

/** A label to place: its words' width and height, the polyline of the part it names, and a spot it prefers. */
export interface InkLabelIn { w: number; h: number; anchor: P[]; prefer?: P; /** An item with no leader (a note): how far off its part it may sit (px; default 280, a leader's longest), its way back crossing anything. */ reach?: number; /** Masses this label alone keeps clear of (with the solver's own). */ masses?: P[][][]; /** Its own area in place of the solver's (a label carried by a moving part: the room it keeps all the way). */ area?: Rect }
/** Where a label went: its left x and middle y, and its leader from the part to the label's edge. */
export interface InkLabelAt { at: P; from: P; to: P }

/**
 * Each label where its leader is shortest and crosses nothing: tried at 12 points along its part in eight
 * directions at growing reach (under 260 px), never on another label (a hard rule), a leader, a stroke (`segs`), a
 * taken box or inside an `avoid` polygon, inside `area` [x0, y0, x1, y1]. Labels are placed in order, each keeping
 * off those before it. Null for a label with no anchor, or with no place within 280 px of its part off every
 * other label (it is left out: a leader across the frame reads as a mistake). A taken box (a title, a note) weighs
 * more than a mass or a stroke; `reach` lets an item with no leader (a note) sit further off. `masses` (each a region's rings,
 * even-odd) are kept clear of the whole label box grown by `margin` px (default 24): a label is nudged along its
 * leader in finer steps, or flipped to its part's other side, until no mass is under it (the least of one when none
 * is clear); `avoid` keeps only the box's middle off a polygon; a `keep` box (a ringed note, a title) is as hard
 * as another label: no label ever sits on it.
 */
export function inkLabels(items: InkLabelIn[], o: { segs?: [P, P][]; taken?: Rect[]; keep?: Rect[]; area: Rect; avoid?: P[][]; masses?: P[][][]; margin?: number; gap?: number }): (InkLabelAt | null)[] {
  const segs = [...(o.segs ?? [])], taken = [...(o.taken ?? []), ...(o.keep ?? [])], labels: Rect[] = [...(o.keep ?? [])];
  // (the strokes bucketed in a 64 px grid: a candidate reads only the segments round it, never all of a drawing's
  // thousands, which made a rough look's labels outlast the render's boot)
  const G = 64, cells = new Map<string, number[]>(), mark: number[] = [];
  let stamp = 0;
  const bin = (n: number) => {
    const [a, b] = segs[n]!;
    for (let i = Math.floor(Math.min(a[0], b[0]) / G); i <= Math.floor(Math.max(a[0], b[0]) / G); i++) for (let j = Math.floor(Math.min(a[1], b[1]) / G); j <= Math.floor(Math.max(a[1], b[1]) / G); j++) {
      const c = cells.get(`${i},${j}`);
      if (c) c.push(n); else cells.set(`${i},${j}`, [n]);
    }
  };
  segs.forEach((_, n) => bin(n));
  /** The segments whose box meets [x0, y0, x1, y1] (and a few more beside it), each once. */
  const around = (x0: number, y0: number, x1: number, y1: number) => {
    const out: [P, P][] = [];
    stamp++;
    for (let i = Math.floor(x0 / G); i <= Math.floor(x1 / G); i++) for (let j = Math.floor(y0 / G); j <= Math.floor(y1 / G); j++) for (const n of cells.get(`${i},${j}`) ?? []) if (mark[n] !== stamp) { mark[n] = stamp; out.push(segs[n]!); }
    return out;
  };
  return items.map((it) => {
    if (it.anchor.length < 1) return null;
    // (a label's own area first; with no place there, the solver's: a label a little off its room beats none)
    for (const area of it.area ? [it.area, o.area] : [o.area]) {
      const [ax0, ay0, ax1, ay1] = area;
      const L = lengths(it.anchor), total = L[L.length - 1] ?? 0, { w, h } = it, far = it.reach ?? 280;
      // (the masses as a 12 px grid over the area, a cell taken when its middle is inside one: a box reads its cells)
      const ms = [...(o.masses ?? []), ...(it.masses ?? [])], m = o.margin ?? 24, C = 12, gx = ax0 - m - C, gy = ay0 - m - C, gw = Math.ceil((ax1 - ax0 + 2 * m) / C) + 3, gh = Math.ceil((ay1 - ay0 + 2 * m) / C) + 3;
      const occ = ms.length ? new Uint8Array(gw * gh) : null;
      for (const rings of ms) {
        const b = bbox(rings.flat());
        for (let j = Math.max(0, Math.floor((b[1] - gy) / C)); j <= Math.min(gh - 1, Math.ceil((b[3] - gy) / C)); j++) for (let i = Math.max(0, Math.floor((b[0] - gx) / C)); i <= Math.min(gw - 1, Math.ceil((b[2] - gx) / C)); i++) {
          const q = j * gw + i;
          if (!occ![q] && rings.reduce((n, ring) => n !== inside(ring, [gx + (i + 0.5) * C, gy + (j + 0.5) * C]), false)) occ![q] = 1;
        }
      }
      const near = ms.length ? REACH_FINE : REACH, reach = far > 280 ? [...near, ...Array.from({ length: Math.ceil((far - 260) / 120) }, (_, i) => 380 + i * 120)] : near;
      const anchors: P[] = it.anchor.length < 2 ? [it.anchor[0]!] : Array.from({ length: 12 }, (_, i) => pointAt({ pts: it.anchor, L, len: total } as InkStroke, (total * (i + 0.5)) / 12));
      let best: { score: number; at: P; from: P; to: P; r: Rect } | undefined;
      // (among masses a label may also slide sideways off its leader's end, toward its part or away, to find a clear patch)
      const slides = occ ? [0, 0.25, 0.5, -0.25, -0.5] : [0];
      for (const A of anchors) for (let d = 0; d < 8; d++) for (const D of reach) for (const sl of slides) {
        const ux = Math.round(Math.cos((d * Math.PI) / 4)), uy = Math.round(Math.sin((d * Math.PI) / 4)), ex = A[0] + ux * D, ey = A[1] + uy * D;
        const x = clamp((ux > 0 ? ex + 10 : ux < 0 ? ex - 10 - w : ex - w / 2) + sl * w * (ux > 0 ? -1 : 1), ax0, Math.max(ax0, ax1 - w)), y = clamp(ey + (ux ? 0 : (uy * h) / 2), ay0 + h / 2, Math.max(ay0 + h / 2, ay1 - h / 2));
        const gap = o.gap ?? Math.max(18, h * 0.32), r: Rect = [x - gap, y - h / 2 - gap, x + w + gap, y + h / 2 + gap], pad = Math.max(10, h * 0.2), tight: Rect = [x - pad, y - h / 2 - pad * 0.5, x + w + pad, y + h / 2 + pad * 0.5];
        const over = A[0] > x && A[0] < x + w, to: P = [over ? A[0] : A[0] <= x ? x - 10 : x + w + 10, over ? (A[1] < y ? r[1] : r[3]) : y];
        const lead = Math.hypot(to[0] - A[0], to[1] - A[1]);
        const hit = taken.filter((q) => overlap(q, r)).length;
        const round = around(Math.min(r[0], tight[0]), Math.min(r[1], tight[1]), Math.max(r[2], tight[2]), Math.max(r[3], tight[3]));
        let bad = round.filter(([a, b]) => segRect(a, b, tight)).length * 2 + round.filter(([a, b]) => segRect(a, b, r)).length;
        if (o.avoid?.some((poly) => inside(poly, [x + w / 2, y]))) bad++;
        let cross = taken.filter((q) => segRect(A, to, q)).length;
        for (const [a, b] of around(Math.min(A[0], to[0]), Math.min(A[1], to[1]), Math.max(A[0], to[0]), Math.max(A[1], to[1]))) if (crosses(A, to, a, b)) cross++;
        // (a leader through another label's words reads as a strike-through: worse than a long way round)
        const strike = it.reach ? 0 : labels.filter((q) => segRect(A, to, q)).length;
        let score = (labels.some((q) => overlap(q, tight)) ? 1e7 : 0) + (lead > far ? 1e5 : 0) + hit * 6e4 + bad * 5000 + strike * 2e4 + (it.reach ? 0 : cross * 300) + lead + (it.prefer ? 0.5 * Math.hypot(x + w / 2 - it.prefer[0], y - it.prefer[1]) : 0);
        if (best && score >= best.score) continue;
        // (the share of the grown box over a mass, read off the grid)
        if (occ) {
          const i0 = Math.max(0, Math.floor((x - m - gx) / C)), i1 = Math.min(gw - 1, Math.floor((x + w + m - gx) / C)), j0 = Math.max(0, Math.floor((y - h / 2 - m - gy) / C)), j1 = Math.min(gh - 1, Math.floor((y + h / 2 + m - gy) / C));
          let under = 0, all = 0;
          for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++, all++) under += occ[j * gw + i]!;
          if (under) score += 1.5e4 + (under / Math.max(1, all)) * 4e4;
        }
        if (!best || score < best.score) best = { score, at: [x, y], from: A, to, r };
      }
      // (no place near its part, or only on another label: no label at all, never one a frame away from what it names)
      if (!best || best.score >= 1e5) continue;
      taken.push(best.r); labels.push(best.r); segs.push([best.from, best.to]); bin(segs.length - 1);
      return { at: best.at, from: best.from, to: best.to };
    }
    return null;
  });
}

// ---- a picture of parts on their words ----

/** A part of a picture: one shape as data (PrimIn) and when and how the pen draws and names it. */
export interface InkPart extends PrimIn { word?: string; secs?: number; label?: string; labelAt?: P; dim?: string; moves?: P; fill?: InkFillMode }
/** How an InkPicture is drawn. */
export interface InkPictureOpts {
  /** The entry's start: the first part with no word starts 0.25 s after it. */
  start: number;
  /** A word's time in the narration (the scene's own `said`). */
  said: (w?: string) => number | undefined;
  /** The pen keeps working (filling the hero, inking it again) to here (default 1.2 s past the fill). */
  until?: number;
  on?: 'ink' | 'bone';
  /** The pen (default 'plotter') and the font its labels are written in (default 'tech'). */
  pen?: Pen;
  font?: StrokeFontName;
  /** The screen line every label stays above (default 14 px over the caption band), and the one it stays under (default the box's top). */
  wordsAbove?: number;
  labelTop?: number;
  /** How far in from the safe area's sides the labels stay (px, default 0: a camera that zooms in carries them out). */
  labelInset?: number;
  /** Line width (px, default the pen's) and the pen's pace (px a second, default 700). */
  width?: number;
  pace?: number;
  /** The label size (px, default 52). */
  labelSize?: number;
  /** Share of the box height reserved for the subject (default 0.6). */
  fill?: number;
  /** Labels cycled through one fixed callout slot, and every part's construction faint from the first frame (a picture under a figure). */
  labelMode?: 'cycling';
  ghostAll?: boolean;
}
interface Placed { shape: InkShape; pts: P[]; L: number[]; len: number; closed: boolean; centre?: P; t0: number; t1: number; hero: boolean; dash: boolean; box: Rect; label?: { text: string; at: P; from: P; to: P; t0: number; t1: number; w: number }; dim?: { text: string; a: P; b: P }; move?: P; fill?: InkShape }

/**
 * The subject drawn in front of you by a pen, part by part (P(doom)'s open.ts builds its unicorn this way): shapes
 * given as data in a box's own units (x 0..100 across it, y up from its foot), each started on its word and drawn
 * at a hand's pace by the pen (a plotter's line white-hot, cooling through the accent), the stroke still to come
 * set out ahead of it as faint dashed construction (a circle's centre cross and compass arm with it); each part's
 * label written along a leader as the pen leaves it (inkLabels: never on another label, a leader under 260 px); a
 * dimension ruled across a part once all stand; then the pen fills the hero and inks it again, so it is still
 * working at `until`.
 *
 *   const pic = new InkPicture(P.picture, [60, 880, 960, 870], { start: s, said: (w) => this.said(w), until: end - 0.3 });
 *   render (in the layer): const head = pic.draw(ctx, tf);   // then spark(lb, head[0], head[1], f.t) on a dark ground
 */
export class InkPicture {
  readonly parts: Placed[] = [];
  /** When the last part (and its label) is done, when the hero's fill ends, and when the pen stops. */
  readonly drawn: number;
  readonly hatched: number;
  readonly until: number;
  private hero: Placed | null;
  private o: Required<Pick<InkPictureOpts, 'on' | 'wordsAbove' | 'pen' | 'font'>> & InkPictureOpts;

  constructor(given: InkPart[] | undefined, readonly box: Rect, o: InkPictureOpts) {
    this.o = { on: 'ink', wordsAbove: READ_FOOT - 14, pen: 'plotter', font: 'tech', ...o };
    const [bx, by, bw, bh] = box, k = bw / 100, H = bh / k, fillShare = clamp(o.fill ?? 0.6, 0.35, 0.94);
    const px = (p: P): P => [bx + p[0] * k, by + bh - p[1] * k];
    const plot: Rect = [4, H * (1 - fillShare) / 2, 92, H * fillShare];
    const top = Math.max(SAFE.top, o.labelTop ?? by), pace = o.pace ?? 700, size = o.labelSize ?? 52, below = this.o.wordsAbove;
    const geo = (Array.isArray(given) ? given : []).slice(0, 14).flatMap((s) => {
      const vals = Array.isArray(s.values) ? s.values.filter(Number.isFinite) : [];
      const range: [number, number] = vals.length ? [Math.min(...vals), Math.max(...vals)] : [0, 1];
      if (range[1] - range[0] < 1e-9) range[1] = range[0] + 1;
      const p = inkPrim(s, plot, [range[0] - (range[1] - range[0]) * 0.08, range[1] + (range[1] - range[0]) * 0.08]);
      return p ? [{ s, p, pts: p.pts.map(px) }] : [];
    });
    // every part in true proportion, the subject's own bounds fitted into the field (a fixed width scale left a tall mechanism stranded low)
    const all = geo.flatMap((g) => g.pts);
    let scale = 1, cx = 0, cy = 0, tx = 0, ty = 0;
    if (all.length) {
      const [minX, minY, maxX, maxY] = bbox(all), plotBox: Rect = [bx + plot[0] * k, by + bh - (plot[1] + plot[3]) * k, plot[2] * k, plot[3] * k];
      scale = Math.min(1.65, plotBox[2] / Math.max(1, maxX - minX), plotBox[3] / Math.max(1, maxY - minY));
      cx = (minX + maxX) * 0.5; cy = (minY + maxY) * 0.5; tx = plotBox[0] + plotBox[2] * 0.5; ty = plotBox[1] + plotBox[3] * 0.5;
      for (const g of geo) g.pts = g.pts.map(([x, y]) => [(x - cx) * scale + tx, (y - cy) * scale + ty]);
    }
    const fit = (q: P): P => { const a = px(q); return [(a[0] - cx) * scale + tx, (a[1] - cy) * scale + ty]; };
    const pen = this.o.pen, width = o.width ?? PENS[pen].width;
    const shapes = geo.map((g, i) => inkPoly(g.p.closed ? g.pts.slice(0, -1) : g.pts, { seed: 31 + i * 7, pen, width: g.s.hero ? width * 1.35 : width, hand: PENS[pen].flat ? 0 : 0.8, closed: g.p.closed, ink: g.s.hero ? 'accent' : 'type' }));
    if (geo.some((g) => g.s.dash)) shapes.forEach((sh, i) => { if (geo[i]!.s.dash) for (const st of sh.strokes) st.dash = [12, 10]; });
    // the dimensions first (under a wide part, beside a tall one, none on a dot): the labels keep off them
    const dims = geo.map((g) => {
      if (!g.s.dim) return undefined;
      const [x0, y0, x1, y1] = bbox(g.pts), text = String(g.s.dim).slice(0, 16), w = inkWidth(text, 38, this.o.font) + 24;
      if (x1 - x0 >= Math.max(40, y1 - y0)) { const y = Math.min(y1, below - 40); return { text, a: [x0, y] as P, b: [x1, y] as P, r: [(x0 + x1) / 2 - w / 2, y + 6, (x0 + x1) / 2 + w / 2, y + 62] as Rect }; }
      if (y1 - y0 >= 40) return { text, a: [x1, y1] as P, b: [x1, y0] as P, r: [x1 + 6, (y0 + y1) / 2 - w / 2, x1 + 62, (y0 + y1) / 2 + w / 2] as Rect };
      return undefined;
    });
    const segs: [P, P][] = geo.flatMap((g) => g.pts.slice(1).map((q, i) => [g.pts[i]!, q] as [P, P]));
    const heroGeo = geo.find((g) => g.s.hero && g.p.closed);
    const h = size * 1.1;
    let placed: (InkLabelAt | null)[] = [];
    if (o.labelMode === 'cycling') {
      const rows = Math.max(1, Math.floor((below - top) / (h + 6)));
      placed = geo.map((g, gi) => (g.s.label ? { at: [SAFE.left, clamp(top + h / 2 + (gi % rows) * (h + 6), top + h / 2, below - h / 2)] as P, from: g.pts[Math.floor(g.pts.length / 2)]!, to: [SAFE.left, 0] as P } : null));
      placed.forEach((q) => { if (q) q.to = q.at; });
    } else {
      const want = geo.map((g, gi) => ({ g, gi })).filter(({ g }) => g.s.label);
      const got = inkLabels(want.map(({ g }) => ({ w: inkWidth(String(g.s.label).slice(0, 32), size, this.o.font), h, anchor: g.pts, prefer: g.s.labelAt ? fit(g.s.labelAt) : undefined })), { segs, taken: dims.flatMap((d) => (d ? [d.r] : [])), area: [SAFE.left + (o.labelInset ?? 0), top, SAFE.right - (o.labelInset ?? 0), below], avoid: heroGeo ? [heroGeo.pts] : [] });
      placed = geo.map(() => null);
      want.forEach(({ gi }, i) => { placed[gi] = got[i] ?? null; });
    }
    // laid out at a hand's pace (the parts on their words, the others one after another from the start, so the sheet
    // is never bare), then again faster when that would not leave the pen time to fill and ink the hero
    const lay = (mult: number) => {
      this.parts.length = 0;
      let next = o.start + 0.25;
      geo.forEach((g, i) => {
        const s = g.s, sh = shapes[i]!, word = o.said(s.word), t0 = word ?? next, L = lengths(g.pts), len = L[L.length - 1]!;
        const t1 = t0 + (Number(s.secs) || clamp(len / pace, 0.45, 2.2)) * mult, pl = placed[i];
        const part: Placed = { shape: sh, pts: g.pts, L, len, closed: g.p.closed, centre: g.p.centre ? fit(g.p.centre) : undefined, t0, t1, hero: !!s.hero, dash: !!s.dash, box: bbox(g.pts), dim: dims[i], move: Array.isArray(s.moves) && s.moves.length >= 2 && s.moves.every(Number.isFinite) ? [Number(s.moves[0]) * k * scale, -Number(s.moves[1]) * k * scale] : undefined };
        let end = t1;
        if (pl && s.label) {
          const text = String(s.label).slice(0, 32), lt0 = t1 + 0.05 * mult, lt1 = lt0 + 0.15 * mult + clamp(text.length / 9, 0.35, 1.4) * mult;
          part.label = { text, at: pl.at, from: pl.from, to: pl.to, t0: lt0, t1: lt1, w: inkWidth(text, size, this.o.font) };
          end = lt1;
        }
        if (s.fill && g.p.closed && !s.hero) part.fill = inkFill(g.pts, { seed: 71 + i * 5, mode: s.fill, pen, width, fillInk: 'type' });
        if (word === undefined) next = end + 0.1 * mult;
        this.parts.push(part);
      });
      return this.parts.reduce((a, p) => Math.max(a, p.label?.t1 ?? p.t1), o.start);
    };
    let mult = 1, drawn = lay(1);
    for (let i = 0; i < 4 && o.until !== undefined && drawn > o.until - 1.6 && mult > 0.15; i++) drawn = lay((mult = Math.max(0.15, mult * clamp((o.until - 1.6 - o.start) / Math.max(1e-3, drawn - o.start), 0.2, 1))));
    for (const p of this.parts) logEnter('shape', 'draw', p.t0, p.t1, { via: 'InkPicture' });
    this.drawn = drawn;
    // the hero (else the biggest closed part) is filled once every part stands, then inked again
    this.hero = this.parts.find((p) => p.hero) ?? [...this.parts].filter((p) => p.closed).sort((a, b) => (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]) - (a.box[2] - a.box[0]) * (a.box[3] - a.box[1]))[0] ?? null;
    if (this.hero?.closed) this.hero.fill = inkFill(this.hero.pts, { seed: 97, mode: geo[this.parts.indexOf(this.hero)]?.s.fill ?? 'hatch', pen, width, gap: 14, fillInk: 'accent', angle: 45 });
    const nH = this.hero?.fill?.strokes.length ?? 0;
    this.hatched = this.drawn + 0.15 + (nH ? clamp(nH * 0.05, 0.6, 1.8) : 0);
    this.until = Math.max(this.hatched + 0.3, o.until ?? this.hatched + 1.2);
  }

  /** How far a working part has travelled from its rest place at t (px). */
  private shift(p: Placed, t: number): P {
    if (!p.move || t < p.t1 + 0.6) return [0, 0];
    const k = 0.5 - 0.5 * Math.cos((((t - p.t1 - 0.6) / 1.8) % 1) * TAU);
    return [p.move[0] * k, p.move[1] * k];
  }

  /** Where the pen is at t (px) while a part or the hero's fill is being drawn, else null (for sparks). */
  headAt(t: number): P | null {
    for (const p of this.parts) if (t >= p.t0 && t < p.t1) { const q = inkTip(p.shape, t, p.t0, { dur: p.t1 - p.t0 }), d = this.shift(p, t); return q && [q[0] + d[0], q[1] + d[1]]; }
    const H = this.hero;
    if (H?.fill && t >= this.drawn + 0.15 && t < this.hatched) { const q = inkTip(H.fill, t, this.drawn + 0.15, { dur: this.hatched - this.drawn - 0.15 }), d = this.shift(H, t); return q && [q[0] + d[0], q[1] + d[1]]; }
    if (H && t >= this.hatched && t < this.until) { const q = inkTip(H.shape, t, this.hatched, { dur: this.until - this.hatched }), d = this.shift(H, t); return q && [q[0] + d[0], q[1] + d[1]]; }
    return null;
  }

  /** Every part as drawn at t; returns the pen's head (px) while it moves, else null. */
  draw(c: CanvasRenderingContext2D, t: number): P | null {
    const o = this.o, on = o.on, light = on === 'bone', faint = (a: number) => rgba(light ? 'graphite' : 'ash', a), rest = light ? rgba('ink') : rgba('bone');
    let head: P | null = null;
    const active = o.labelMode === 'cycling' ? this.parts.filter((p) => p.label && t >= p.label.t0).sort((a, b) => a.label!.t0 - b.label!.t0).at(-1) : undefined;
    const ghost = (p: Placed, a: number, dash = [7, 9]) => { c.save(); c.setLineDash(dash); c.lineWidth = 1.5; c.strokeStyle = faint(a); c.beginPath(); p.pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); c.restore(); };
    c.save();
    c.lineCap = 'round'; c.lineJoin = 'round';
    if (o.ghostAll) for (const p of this.parts) ghost(p, 0.28);
    for (const p of this.parts) {
      const lead = 0.35;
      if (t < p.t0 - lead) continue;
      // the construction, faint and dashed, set out ahead of the pen and fading once the stroke is cold
      const ck = clamp((t - (p.t0 - lead)) / lead) * (1 - clamp((t - p.t1 - WARM) / 0.6));
      if (ck > 0) {
        ghost(p, 0.55 * ck);
        if (p.centre) { const [cx, cy] = p.centre; c.save(); c.strokeStyle = faint(0.55 * ck); c.lineWidth = 1.5; c.beginPath(); c.moveTo(cx - 12, cy); c.lineTo(cx + 12, cy); c.moveTo(cx, cy - 12); c.lineTo(cx, cy + 12); c.stroke(); c.restore(); }
      }
      if (t < p.t0) continue;
      const [ox, oy] = this.shift(p, t);
      // a part that works (a platen pressing, a piston's stroke) shuttles once drawn: its rest place a faint dashed ghost, its travel ruled beside it as an arrow
      if (p.move && t >= p.t1 + 0.3) {
        const [x0, y0, x1, y1] = p.box, mx = (x0 + x1) / 2, my = (y0 + y1) / 2, [dx, dy] = p.move, n = Math.hypot(dx, dy) || 1;
        ghost(p, 0.6, [6, 8]);
        const ax = mx + (dy / n) * ((x1 - x0) / 2 + 30), ay = my - (dx / n) * ((y1 - y0) / 2 + 30), k = clamp((t - p.t1 - 0.3) / 0.3);
        c.save(); c.strokeStyle = c.fillStyle = shade('signal', 0.08); c.lineWidth = 2.5;
        c.beginPath(); c.moveTo(ax, ay); c.lineTo(ax + dx * k, ay + dy * k); c.stroke();
        c.beginPath(); c.moveTo(ax + dx * k, ay + dy * k); c.lineTo(ax + dx * k - (dx / n) * 16 - (dy / n) * 8, ay + dy * k - (dy / n) * 16 + (dx / n) * 8); c.lineTo(ax + dx * k - (dx / n) * 16 + (dy / n) * 8, ay + dy * k - (dy / n) * 16 - (dx / n) * 8); c.closePath(); c.fill();
        c.restore();
      }
      c.save(); c.translate(ox, oy);
      const r = drawInk(c, p.shape, t, p.t0, { dur: p.t1 - p.t0, on, color: p.dash ? () => faint(0.9) : p.hero ? () => rgba('signal') : undefined });
      if (p.fill) drawInk(c, p.fill, t, p.t1, { dur: 0.6, on, alpha: 0.7 });
      c.restore();
      if (r.tip) {
        head = [r.tip[0] + ox, r.tip[1] + oy];
        // a circle's compass arm, centre to pen
        if (p.centre) { c.save(); c.lineWidth = 1.2; c.strokeStyle = faint(0.7); c.beginPath(); c.moveTo(p.centre[0], p.centre[1]); c.lineTo(head[0], head[1]); c.stroke(); c.restore(); }
      }
      // its label, along a leader from the part as the pen leaves it
      const L = p.label;
      if (L && t >= L.t0 && (o.labelMode !== 'cycling' || p === active)) {
        const k = EASE.enter(clamp((t - L.t0) / 0.15)), to = L.to;
        c.save(); c.lineWidth = 1.5; c.strokeStyle = faint(0.9);
        c.beginPath(); c.moveTo(L.from[0], L.from[1]);
        if (o.labelMode === 'cycling') {
          const elbow = SAFE.left - 24, ex = L.from[0] + (elbow - L.from[0]) * k, ey = L.from[1] + (to[1] - L.from[1]) * k;
          c.lineTo(ex, L.from[1]); c.lineTo(ex, ey); c.lineTo(L.from[0] + (to[0] - L.from[0]) * k, ey);
        } else c.lineTo(L.from[0] + (to[0] - L.from[0]) * k, L.from[1] + (to[1] - L.from[1]) * k);
        c.stroke();
        c.fillStyle = p.hero ? rgba('signal') : rest; c.beginPath(); c.arc(L.from[0], L.from[1], 4, 0, TAU); c.fill();
        c.restore();
        const size = o.labelSize ?? 52;
        inkWrite(c, L.text, L.at[0], L.at[1] + size * 0.36, t, L.t0 + 0.15, { size, font: o.font, nib: o.pen, on, color: p.hero ? rgba(light ? 'blood' : 'signal') : rest, dur: Math.max(0.2, L.t1 - L.t0 - 0.15), pen: true });
      }
      // its dimension, ruled beside it once every part stands
      if (p.dim && t >= this.drawn) {
        const [a, b] = [p.dim.a, p.dim.b], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
        const A: P = [a[0] + nx * 34, a[1] + ny * 34], B: P = [b[0] + nx * 34, b[1] + ny * 34], mid: P = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], k = clamp((t - this.drawn) / 0.35);
        c.save(); c.strokeStyle = faint(0.9); c.lineWidth = 1.7;
        c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(A[0], A[1]); c.moveTo(b[0], b[1]); c.lineTo(B[0], B[1]); c.moveTo(mid[0] - dx * 0.5 * k, mid[1] - dy * 0.5 * k); c.lineTo(mid[0] + dx * 0.5 * k, mid[1] + dy * 0.5 * k); c.stroke();
        if (k > 0.6) {
          c.translate(mid[0], mid[1] - 18); c.rotate(Math.abs(dx) >= Math.abs(dy) ? 0 : -Math.PI / 2);
          inkWrite(c, p.dim.text, 0, 0, t, this.drawn + 0.15, { size: 38, font: o.font, nib: o.pen === 'plotter' ? 'technical' : o.pen, on, align: 'center', color: rest, dur: 0.4 });
        }
        c.restore();
      }
    }
    // the hero filled stroke by stroke, then inked again in the accent until the pen stops
    const H = this.hero;
    if (H && t >= this.drawn + 0.15) {
      c.save(); const [hx, hy] = this.shift(H, t); c.translate(hx, hy);
      if (H.fill) { const r = drawInk(c, H.fill, t, this.drawn + 0.15, { dur: this.hatched - this.drawn - 0.15, on, alpha: 0.8 }); if (r.tip) head = [r.tip[0] + hx, r.tip[1] + hy]; }
      if (t >= this.hatched && t < this.until) { const r = drawInk(c, H.shape, t, this.hatched, { dur: this.until - this.hatched, on, color: () => rgba('signal') }); if (r.tip) head = [r.tip[0] + hx, r.tip[1] + hy]; }
      c.restore();
    }
    c.restore();
    return head;
  }
}

// ---- sparks (P(doom)'s, for a hot pen on a dark ground) ----

/**
 * The spark: a white-hot core, an accent halo and four flicking rays at a 2D point of a screen LineBatch (or a 3D
 * point of a Stage's lines: pass z). scale 1 ~ 26 px halo.
 */
export function spark(lb: LineBatch, x: number, y: number, t: number, o: { z?: number; scale?: number; intensity?: number } = {}) {
  const sc = o.scale ?? 1, I = (o.intensity ?? 1) * (0.85 + 0.15 * Math.sin(t * 91.7) * Math.sin(t * 57.3));
  const dot = (w: number, c: RGB, a: number) => (o.z === undefined ? lb.seg2(x, y, x + 0.01, y, w, c, a) : lb.seg(x, y, o.z, x + 1e-4, y, o.z, w, c[0], c[1], c[2], a));
  dot(26 * sc, [LIN.signal[0] * 0.5 * I, LIN.signal[1] * 0.5 * I, LIN.signal[2] * 0.5 * I], 0.35);
  dot(12 * sc, [LIN.ember[0] * 2.5 * I, LIN.ember[1] * 2.5 * I, LIN.ember[2] * 2.5 * I], 0.8);
  dot(5 * sc, [6 * I, 5 * I, 4 * I], 1);
  if (o.z !== undefined) return;
  for (let i = 0; i < 4; i++) {
    const a = i * (TAU / 4) + t * 3 + 0.4, r = (9 + 5 * hash(Math.floor(t * 30), i)) * sc;
    lb.seg2(x, y, x + Math.cos(a) * r, y + Math.sin(a) * r, 1.2 * sc, [3 * I, 1.2 * I, 0.4 * I], 0.8);
  }
}

/**
 * Sputtering particles behind a moving 2D point `headAt(t)` (px): born on a fixed clock with hashed velocities, so
 * every sub-frame agrees. Draws short hot streaks into a screen LineBatch.
 */
export function sparks(lb: LineBatch, t: number, headAt: (t: number) => { x: number; y: number } | null, o: { rate?: number; life?: number; speed?: number; gravity?: number; intensity?: number; seed?: number; width?: number } = {}) {
  const life = o.life ?? 0.45, speed = o.speed ?? 260, g = o.gravity ?? 520, I = o.intensity ?? 1, seed = o.seed ?? 1, rate = o.rate ?? 90;
  for (let n = Math.floor((t - life) * rate); n <= Math.floor(t * rate); n++) {
    const tb = n / rate;
    if (tb > t) continue;
    const age = t - tb, h = headAt(tb);
    if (!h) continue;
    const a = hash(n, seed) * TAU, sp = speed * (0.25 + hash(n, seed + 1) ** 2 * 1.2), lf = life * (0.35 + 0.65 * hash(n, seed + 2));
    if (age > lf) continue;
    const vx = Math.cos(a) * sp, vy = Math.sin(a) * sp - speed * 0.3;
    const p = (u: number) => [h.x + vx * u, h.y + vy * u + 0.5 * g * u * u] as const;
    const [x0, y0] = p(Math.max(0, age - 0.018)), [x1, y1] = p(age);
    const k = 1 - age / lf, heat = k * k;
    lb.seg2(x0, y0, x1, y1, (o.width ?? 1.6) * (0.5 + k * 0.7), [(LIN.signal[0] + (1 - LIN.signal[0]) * heat) * 2.2 * I, (LIN.signal[1] + (0.8 - LIN.signal[1]) * heat) * 2.2 * I, (LIN.signal[2] + (0.5 - LIN.signal[2]) * heat) * 2.2 * I], Math.min(1, k * 1.4));
  }
}

// The kits want 6-16 parts: fewer would pass a fragment off as the whole subject, more are cut after the sixteenth.
// A row that is not an object is dropped, and a flag that is not a boolean ("false" is truthy) throws.
/** @internal */
export function checkParts(scene: string, parts: unknown): void {
  const rows = Array.isArray(parts) ? parts : [];
  if (rows.length < 6 || rows.length > 16) console.warn(`${scene}: parts has ${rows.length} rows, the kit wants 6-16${rows.length > 16 ? `: parts[16..${rows.length - 1}] are not drawn` : ': a partial figure reads as the whole subject'}`);
  rows.forEach((g, i) => {
    if (!g || typeof g !== 'object' || Array.isArray(g)) { console.warn(`${scene}: parts[${i}] is not a part object: dropped`); return; }
    for (const k of ['hero', 'fill', 'dash', 'closed']) boolParam(scene, `parts[${i}].${k}`, (g as Record<string, unknown>)[k]);
  });
}

/**
 * A part given `repeat: [n, dx, dy]` (n copies, each dx, dy on in the figure's units), or [n, dx, dy, m, ex, ey]
 * (m such rows, each ex, ey on), as its copies: one part draws a row of cells, teeth, bars, keys or rungs. The
 * copies keep its shape, word and move but carry no label or dimension of their own; at most `cap` parts in all.
 * @internal
 */
export function expandRows<T extends object>(parts: T[], cap = 48): T[] {
  const out: T[] = [];
  for (const p of parts) {
    const g = p as Record<string, unknown>, r = Array.isArray(g.repeat) ? (g.repeat as unknown[]).map(Number) : [];
    // (`around` [cx, cy, n]: n copies turned evenly round a centre: a fan's blades, a wheel's spokes, a flange's bolts)
    const ar = Array.isArray(g.around) ? (g.around as unknown[]).map(Number) : [], turns = ar.length >= 3 && ar.slice(0, 3).every(Number.isFinite) ? clamp(Math.floor(ar[2]!), 1, 36) : 1;
    const n = clamp(Math.floor(r[0] || 1), 1, 24), m = r.length >= 6 ? clamp(Math.floor(r[3] || 1), 1, 12) : 1;
    for (let a = 0; a < turns; a++) for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      if (out.length >= cap) return out;
      if (!i && !j && !a) { out.push(p); continue; }
      const dx = (r[1] || 0) * i + (r[4] || 0) * j, dy = (r[2] || 0) * i + (r[5] || 0) * j, q: Record<string, unknown> = { ...g, label: undefined, dim: undefined };
      for (const k of ['rect', 'circle', 'ellipse', 'arc', 'gear', 'pivot', 'coil']) if (Array.isArray(g[k])) { const v = (g[k] as unknown[]).map(Number); v[0] = v[0]! + dx; v[1] = v[1]! + dy; if (k === 'coil') { v[2] = v[2]! + dx; v[3] = v[3]! + dy; } q[k] = v; }
      if (Array.isArray(g.pts)) q.pts = (g.pts as unknown[][]).map((v) => [Number(v[0]) + dx, Number(v[1]) + dy]);
      if (a) turn(q, ar[0]!, ar[1]!, (a / turns) * 360);
      out.push(q as T);
    }
  }
  return out;
}

/** A part turned `deg` anticlockwise about [cx, cy] (a rect or an ellipse becomes its outline's pts; a round part's centre moves). */
function turn(q: Record<string, unknown>, cx: number, cy: number, deg: number) {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), R = (x: number, y: number): P => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c];
  const asPts = (pts: P[]) => { q.pts = pts.map(([x, y]) => R(x, y)); q.closed = true; q.smooth = false; delete q.rect; delete q.ellipse; delete q.round; };
  if (Array.isArray(q.rect)) { const [x, y, w, h] = (q.rect as number[]).map(Number) as [number, number, number, number]; asPts((Number(q.round) > 0 ? roundRect(x, y, w, h, Number(q.round)) : [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]) as P[]); }
  else if (Array.isArray(q.ellipse)) { const [x, y, rx, ry] = (q.ellipse as number[]).map(Number) as [number, number, number, number]; asPts(Array.from({ length: 48 }, (_, k): P => [x + rx * Math.cos((k / 48) * 2 * Math.PI), y + ry * Math.sin((k / 48) * 2 * Math.PI)])); }
  else if (Array.isArray(q.pts)) q.pts = (q.pts as number[][]).map((v) => R(Number(v[0]), Number(v[1])));
  else if (Array.isArray(q.coil)) { const v = (q.coil as number[]).map(Number); const [a0, a1] = [R(v[0]!, v[1]!), R(v[2]!, v[3]!)]; q.coil = [a0[0], a0[1], a1[0], a1[1], v[4], v[5]]; }
  for (const k of ['circle', 'arc', 'gear']) if (Array.isArray(q[k])) { const v = (q[k] as number[]).map(Number); [v[0], v[1]] = R(v[0]!, v[1]!); if (k === 'arc') { v[3] = v[3]! + deg; v[4] = v[4]! + deg; } q[k] = v; }
  if (Array.isArray(q.pivot)) { const v = (q.pivot as number[]).map(Number); q.pivot = R(v[0]!, v[1]!); }
}
