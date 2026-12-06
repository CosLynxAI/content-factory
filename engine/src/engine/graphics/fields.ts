// Fields: a quantity laid over a place, drawn from its data as a surveyor draws it.
// CONTOURS, "a quantity spread over a place" (heat on a chip, signal strength, a crowd's density, height): a
// field from f(x, y, t) or a grid, sampled on a grid sized for the frame and contoured with d3-contour into
// isolines (every `index`-th heavier, its values set along it with textAlong where they fit, the line broken
// under them) over filled bands that build a ramp in the ground's tones, only the band at and above `hot` in
// the accent. A field that changes with t is contoured again each frame (inside its `span`; a still one once),
// with a key carrying its unit, and a probe that reads the true value at a point.
// ANCHORS: any point of a field gives its place on screen through the scene's camera (`anchor(t, cam)`: the point,
// its ring, its outline and box), for a cut into the next medium.
//
//   const heat = new ContourField({ rect: DIE, f: (x, y, t) => 42 + load(x, y, t), levels: { from: 40, to: 100, step: 2 }, hot: 90, span: [s, s + 6] });
//   heat.draw(c, tf, { labels: { format: (v) => `${v}°` } }); heat.drawKey(c, tf, { x: 120, y: 420, w: 840, unit: '°C' }); const out = heat.anchor(cut, cam);
import { contours } from 'd3-contour';
import { F, TYPE, font, layout } from '../type';
import { markCanvas } from '../legible';
import { clamp, lerp, EASE, DUR, STAGGER } from '../util';
import { logEnter } from '../motionlog';
import { swatch, typeColor, type Surface } from './swatch';
import { textAlong } from './along';
import { label } from './source';

type P = [number, number];
type Rect = [number, number, number, number];

// ---------------------------------------------------------------- plane geometry

const isRect = (r: Rect | P[]): r is Rect => typeof r[0] === 'number';

/** A rect [x, y, w, h] as its four corners, or a polygon's points (a repeated closing point dropped, non-finite points left out). */
function ringOf(r: Rect | P[]): P[] {
  if (isRect(r)) {
    const [x, y, w, h] = r;
    return [x, y, w, h].every(Number.isFinite) && w > 0 && h > 0 ? [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] : [];
  }
  const pts = r.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])).map((p): P => [p[0], p[1]]);
  const a = pts[0], b = pts[pts.length - 1];
  if (a && b && pts.length > 1 && a[0] === b[0] && a[1] === b[1]) pts.pop();
  return pts;
}


/** Signed area (positive when the points run clockwise on screen, y down). */
function signedArea(poly: P[]) {
  let a = 0;
  for (let i = 0, n = poly.length; i < n; i++) { const p = poly[i]!, q = poly[(i + 1) % n]!; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}


/** Whether (x, y) is inside the polygon (even-odd). */
function insidePoly(x: number, y: number, poly: P[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!;
    if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

function segDist([x, y]: P, a: P, b: P) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
  const u = L > 0 ? clamp(((x - a[0]) * dx + (y - a[1]) * dy) / L) : 0;
  return Math.hypot(a[0] + u * dx - x, a[1] + u * dy - y);
}

function edgeDist(p: P, poly: P[]) {
  let d = Infinity;
  for (let i = 0, n = poly.length; i < n; i++) d = Math.min(d, segDist(p, poly[i]!, poly[(i + 1) % n]!));
  return d;
}




function tracePoly(c: CanvasRenderingContext2D | Path2D, pts: P[], close: boolean) {
  pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
  if (close) c.closePath();
}



// ---------------------------------------------------------------- anchors for a cut

/** How the sheet reaches the screen: a camera (a Cam2D, or anything with its toScreen(t, p)), a function of the sheet point, or none (the sheet is the screen). */
export type FieldView = { toScreen(t: number, p: [number, number]): [number, number] } | ((p: P) => P) | null | undefined;

/**
 * A shape a cut can hand on to the next medium, on screen at t (logical px): its point `at` and `ring` (the
 * largest circle round `at` inside the shape: a seam's iris or match `at` and `ring`), its outline `poly` and
 * its bounds `box` (a carry's `from`, a push's or a portal's `box`), and the sheet point and scale it came from
 * (`sheet`, `z` screen px per sheet px: matchKey's sheet point and zoom when the next beat draws the same sheet).
 */
export interface FieldAnchor { at: P; ring: number; box: Rect; poly: P[]; sheet: P; z: number }

/** A view as a function of the sheet point at t. */
function viewAt(view: FieldView, t: number): (p: P) => P {
  if (!view) return (p) => [p[0], p[1]];
  if (typeof view === 'function') return view;
  return (p) => view.toScreen(t, p);
}

/** The anchor of a shape (sheet px) round a sheet point, through a view at t. */
function anchorOf(view: FieldView, t: number, sheet: P, poly: P[], inner: number): FieldAnchor {
  const S = viewAt(view, t), at = S(sheet), e = S([sheet[0] + 10, sheet[1]]), z = Math.hypot(e[0] - at[0], e[1] - at[1]) / 10;
  const scr = poly.map(S), xs = scr.map((p) => p[0]), ys = scr.map((p) => p[1]);
  const box: Rect = scr.length ? [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)] : [at[0], at[1], 0, 0];
  return { at, ring: Math.max(0, inner) * z, box, poly: scr, sheet: [sheet[0], sheet[1]], z };
}

// ---------------------------------------------------------------- contour fields

/** A field given as samples: `cols` x `rows` values, row by row, each at the centre of its cell of the rect. */
export interface FieldGrid { cols: number; rows: number; values: ArrayLike<number> | ((t: number) => ArrayLike<number>) }

export interface ContourFieldOpts {
  /** What the field covers (sheet px). */
  rect: Rect;
  /** The quantity at a sheet point at t (heat, signal, height): sampled at every grid cell's centre. */
  f?: (x: number, y: number, t: number) => number;
  /** Or samples (a data grid, densityGrid's): bilinear between them for the probe. */
  grid?: FieldGrid;
  /** Grid step for f, px (default 8: the frame's detail at a 30 ms budget; 6 for a field spanning a third of it). */
  cell?: number;
  /** The isoline values: a list, or a range from..to every step (at most 400: more are cut from the top, with a warning). */
  levels: number[] | { from: number; to: number; step: number };
  /** Every index-th level is an index line, heavier and labelled (default 5: on a range, the multiples of 5 steps). 0: none. */
  index?: number;
  /** The band at and above this value is in the accent (default: above the top level). */
  hot?: number;
  /** The field changes only inside [t0, t1]: before it, it is as at t0, after, as at t1 (contoured once each). */
  span?: [number, number];
  /** The field never changes with t: contoured once. */
  still?: boolean;
  /** Draw only inside this polygon or rect (a die's outline, a coast). */
  clip?: Rect | P[];
}

/** One isoline at t: its value, whether it is an index line, and its runs (polylines in sheet px: closed ones repeat no point). */
export interface FieldIsoline { value: number; index: boolean; lines: P[][]; closed: boolean[] }

interface Run { pts: P[]; len: number[]; total: number; closed: boolean }
interface Level { value: number; index: boolean; rings: P[][]; runs: Run[] }
interface Snapshot { key: number; values: Float64Array; min: number; max: number; peak: [number, number, number]; levels: Level[]; hot: P[][]; hotRuns: Run[] }

function runOf(pts: P[], closed: boolean): Run {
  const len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  return { pts, len, total: len[len.length - 1]!, closed };
}

/** The point `s` px along a run. */
function pointOn(r: Run, s: number): P {
  const L = r.len;
  s = clamp(s, 0, r.total);
  let lo = 0, hi = L.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (L[m]! < s) lo = m; else hi = m; }
  const a = r.pts[lo]!, b = r.pts[hi]!, u = L[hi]! > L[lo]! ? (s - L[lo]!) / (L[hi]! - L[lo]!) : 0;
  return [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
}

/** The piece of a run from s0 to s1 px along it. */
function pieceOf(r: Run, s0: number, s1: number): P[] {
  const out: P[] = [pointOn(r, s0)];
  for (let i = 0; i < r.pts.length; i++) if (r.len[i]! > s0 && r.len[i]! < s1) out.push(r.pts[i]!);
  out.push(pointOn(r, s1));
  return out;
}

/** erf (Abramowitz and Stegun 7.1.26: within 1.5e-7). */
function erf(x: number) {
  const s = Math.sign(x), a = Math.abs(x), k = 1 / (1 + 0.3275911 * a);
  return s * (1 - (((((1.061405429 * k - 1.453152027) * k) + 1.421413741) * k - 0.284496736) * k + 0.254829592) * k * Math.exp(-a * a));
}

/**
 * How much of a rectangular source [x, y, w, h] reaches (px, py) once spread by a gaussian of `sigma` px (0..1:
 * 1 deep inside a source much larger than sigma): heat from a core, signal from an aisle of racks. A field of
 * several sources is a sum of these times their strengths.
 */
export function spreadFrom([x, y, w, h]: Rect, sigma: number, px: number, py: number): number {
  const s = Math.max(1e-6, sigma) * Math.SQRT2;
  return 0.25 * (erf((px - x) / s) - erf((px - x - w) / s)) * (erf((py - y) / s) - erf((py - y - h) / s));
}

/**
 * Points binned onto a grid over `rect` and spread by a gaussian of `bandwidth` px (default 3 cells): a density
 * per `per` x `per` px (default 100: people per 100 px square), ready as a ContourField's `grid`. A point may
 * carry a weight `w`.
 */
export function densityGrid(points: ArrayLike<P | { x: number; y: number; w?: number }>, [x, y, w, h]: Rect, o: { cell?: number; bandwidth?: number; per?: number } = {}): FieldGrid & { values: Float64Array } {
  const cell = Math.max(1, o.cell ?? 8), cols = Math.max(2, Math.round(w / cell)), rows = Math.max(2, Math.round(h / cell)), cw = w / cols, ch = h / rows;
  const bin = new Float64Array(cols * rows);
  for (let k = 0; k < points.length; k++) {
    const p = points[k]!, px = Array.isArray(p) ? p[0] : p.x, py = Array.isArray(p) ? p[1] : p.y, pw = Array.isArray(p) ? 1 : p.w ?? 1;
    if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pw)) continue;
    // (split between the four nearest samples)
    const u = (px - x) / cw - 0.5, v = (py - y) / ch - 0.5, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    for (const [di, dj, k2] of [[0, 0, (1 - fu) * (1 - fv)], [1, 0, fu * (1 - fv)], [0, 1, (1 - fu) * fv], [1, 1, fu * fv]] as const) {
      const ii = i + di, jj = j + dj;
      if (ii >= 0 && ii < cols && jj >= 0 && jj < rows) bin[jj * cols + ii]! += pw * k2;
    }
  }
  const sig = Math.max(0.5, (o.bandwidth ?? 3 * cell) / cw), R = Math.ceil(sig * 3), ker: number[] = [];
  for (let d = -R; d <= R; d++) ker.push(Math.exp(-(d * d) / (2 * sig * sig)));
  const sum = ker.reduce((a, b) => a + b, 0);
  const blur = (src: Float64Array, along: 'x' | 'y') => {
    const out = new Float64Array(src.length);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      let acc = 0;
      for (let d = -R; d <= R; d++) {
        const ii = along === 'x' ? i + d : i, jj = along === 'y' ? j + d : j;
        if (ii >= 0 && ii < cols && jj >= 0 && jj < rows) acc += src[jj * cols + ii]! * ker[d + R]!;
      }
      out[j * cols + i] = acc / sum;
    }
    return out;
  };
  const per = o.per ?? 100, values = blur(blur(bin, 'x'), 'y');
  for (let k = 0; k < values.length; k++) values[k] = (values[k]! / (cw * ch)) * per * per;
  return { cols, rows, values };
}

/** Label placements on a frame's isolines: per level, per run, the stretch [s0, s1] its text sits on. */
type Placed = { level: number; run: number; s0: number; s1: number; text: string; pts: P[]; alpha: number };

/**
 * A quantity over a place, contoured: sample it, contour it (d3-contour, linear between samples), draw its
 * bands, its isolines and their values, its key, and read it with a probe. Contoured once per film time it is
 * drawn at (the last two kept); with `still` or outside `span`, once for good.
 */
export class ContourField {
  readonly rect: Rect;
  readonly levels: readonly number[];
  readonly hot: number;
  readonly cols: number;
  readonly rows: number;
  private f?: (x: number, y: number, t: number) => number;
  private grid?: FieldGrid;
  private index: boolean[];
  private span?: [number, number];
  private still: boolean;
  private clipPoly: P[] | null;
  private cache: Snapshot[] = [];
  private static warned = new Set<string>();

  constructor(o: ContourFieldOpts) {
    const [x, y, w, h] = o.rect;
    if (![x, y, w, h].every(Number.isFinite) || !(w > 0) || !(h > 0)) throw new Error(`ContourField: rect [${o.rect.join(', ')}] needs a finite x, y and a width and height over 0`);
    if (!o.f && !o.grid) throw new Error('ContourField: give it f(x, y, t) or a grid');
    this.rect = [x, y, w, h];
    this.f = o.f;
    this.grid = o.grid;
    if (o.grid) {
      this.cols = Math.max(2, Math.floor(o.grid.cols));
      this.rows = Math.max(2, Math.floor(o.grid.rows));
    } else {
      const cell = Math.max(2, o.cell ?? 8);
      this.cols = Math.max(2, Math.round(w / cell));
      this.rows = Math.max(2, Math.round(h / cell));
    }
    const L = o.levels, step = Array.isArray(L) ? NaN : L.step;
    let list: number[] = [];
    if (Array.isArray(L)) list = L.filter(Number.isFinite);
    else if (Number.isFinite(L.from) && Number.isFinite(L.to) && L.step > 0) for (let v = L.from, k = 0; v <= L.to + L.step * 1e-6 && k < 401; k++, v = L.from + k * L.step) list.push(Math.round(v * 1e6) / 1e6);
    list = [...new Set(list)].sort((a, b) => a - b);
    // (more isolines than the field draws are cut from the top, so the hot band would sit at the cut: said, never silent)
    if (list.length > 400) { console.warn(`ContourField: ${Array.isArray(L) ? list.length : 'more than 400'} levels asked for, the field draws the lowest 400 (up to ${list[399]}): widen the step or narrow the range`); list = list.slice(0, 400); }
    this.levels = list;
    const every = Math.max(0, Math.floor(o.index ?? 5));
    // (on a range, an index line is a round value: a multiple of `index` steps; on a list, every index-th)
    this.index = list.map((v, k) => every > 0 && (Number.isFinite(step) ? Math.abs(v / (step * every) - Math.round(v / (step * every))) < 1e-6 : k % every === 0));
    this.hot = Number.isFinite(o.hot) ? o.hot! : list.length ? list[list.length - 1]! + (Number.isFinite(step) ? step : 1e-9) : Infinity;
    this.span = o.span && o.span.every(Number.isFinite) ? [Math.min(...o.span), Math.max(...o.span)] : undefined;
    this.still = !!o.still || (!!o.grid && typeof o.grid.values !== 'function');
    this.clipPoly = o.clip ? ringOf(o.clip) : null;
  }

  /** The time the field is computed at for film time t (its span clamps it; a still field has one). */
  private keyOf(t: number) { return this.still ? 0 : this.span ? clamp(t, this.span[0], this.span[1]) : t; }

  /** The sample at grid cell (i, j)'s centre. */
  private samplePoint(i: number, j: number): P {
    const [x, y, w, h] = this.rect;
    return [x + ((i + 0.5) * w) / this.cols, y + ((j + 0.5) * h) / this.rows];
  }

  /** The field sampled and contoured at t (cached). */
  private snap(t: number): Snapshot {
    const key = this.keyOf(Number.isFinite(t) ? t : 0);
    const hit = this.cache.find((s) => s.key === key);
    if (hit) return hit;
    const { cols, rows } = this, n = cols * rows, values = new Float64Array(n);
    if (this.f) {
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const [px, py] = this.samplePoint(i, j); const v = this.f(px, py, key); values[j * cols + i] = Number.isFinite(v) ? v : NaN; }
    } else {
      const src = typeof this.grid!.values === 'function' ? this.grid!.values(key) : this.grid!.values;
      if (!(src.length >= n)) throw new Error(`ContourField: the grid has ${src.length} values for its ${cols} x ${rows} cells (${n}): every cell needs one, row by row`);
      for (let k = 0; k < n; k++) { const v = Number(src[k]); values[k] = Number.isFinite(v) ? v : NaN; }
    }
    let min = Infinity, max = -Infinity, at = -1;
    for (let k = 0; k < n; k++) { const v = values[k]!; if (v < min) min = v; if (v > max) { max = v; at = k; } }
    const peak = this.peakOf(values, at);
    const [x, y, w, h] = this.rect, cw = w / cols, ch = h / rows;
    const toSheet = (q: number[]): P => [x + q[0]! * cw, y + q[1]! * ch];
    const gen = contours().size([cols, rows]).smooth(true);
    const polys = this.levels.length && at >= 0 ? gen.thresholds(this.levels as number[])(values as unknown as number[]) : [];
    const levels: Level[] = this.levels.map((value, k) => {
      const rs = (polys[k]?.coordinates ?? []).flatMap((poly) => poly.map((r) => this.rimmed(r)));
      return { value, index: this.index[k]!, rings: rs.map((r) => r.map(toSheet)), runs: rs.flatMap((r) => this.runsOf(r, toSheet)) };
    });
    const hp = (at >= 0 && max >= this.hot ? gen.contour(values as unknown as number[], this.hot).coordinates : []).flatMap((poly) => poly.map((r) => this.rimmed(r)));
    const hot = hp.map((r) => r.map(toSheet)), hotRuns = hp.flatMap((r) => this.runsOf(r, toSheet));
    const s: Snapshot = { key, values, min, max, peak, levels, hot, hotRuns };
    this.cache.unshift(s);
    this.cache.length = Math.min(this.cache.length, 2);
    return s;
  }

  /** The hottest sample, refined between its neighbours (a parabola each way): [x, y, value]. */
  private peakOf(values: Float64Array, at: number): [number, number, number] {
    if (at < 0) return [NaN, NaN, NaN];
    const { cols, rows } = this, i = at % cols, j = Math.floor(at / cols), v = values[at]!;
    const off = (a: number | undefined, b: number | undefined) => {
      if (a === undefined || b === undefined || !Number.isFinite(a) || !Number.isFinite(b)) return 0;
      const den = a - 2 * v + b;
      return den < 0 ? clamp((0.5 * (a - b)) / den, -0.5, 0.5) : 0;
    };
    const di = off(i > 0 ? values[at - 1] : undefined, i + 1 < cols ? values[at + 1] : undefined);
    const dj = off(j > 0 ? values[at - cols] : undefined, j + 1 < rows ? values[at + cols] : undefined);
    const [px, py] = this.samplePoint(i + di, j + dj);
    return [px, py, v];
  }

  /**
   * A d3 ring (closed, grid units) with the points where a line meets the grid's edge put where the line would
   * meet it: d3 leaves them on a sample's centre, a cell or more off on a slant; each is the line through its two
   * inner neighbours carried on to the edge (at most four cells along it, never past the next point on the edge),
   * so lines and bands end true there.
   */
  private rimmed(r: number[][]): number[][] {
    const { cols, rows } = this;
    const q = r.slice(0, -1).map((p) => [p[0]!, p[1]!]).filter((p, k, all) => { const o = all[(k + 1) % all.length]!; return all.length < 2 || p[0] !== o[0] || p[1] !== o[1]; });
    const n = q.length;
    if (n < 3) return r;
    const flat = (p: number[]) => p[1] === 0 || p[1] === rows, side = (p: number[]) => p[0] === 0 || p[0] === cols;
    const rim = (p: number[]) => flat(p) || side(p);
    for (let k = 0; k < n; k++) {
      const p = q[k]!;
      if (flat(p) === side(p)) continue;
      const prev = q[(k + n - 1) % n]!, next = q[(k + 1) % n]!;
      const inner = !rim(prev) && rim(next) ? -1 : rim(prev) && !rim(next) ? 1 : 0;
      if (!inner) continue;
      const p1 = q[(k + inner + n) % n]!, p2 = q[(k + 2 * inner + n) % n]!, along = inner < 0 ? next : prev;
      const a = flat(p) ? 1 : 0, b = 1 - a, d = p1[a]! - p2[a]!;
      if (rim(p2) || Math.abs(d) < 1e-9) continue;
      const u = (p[a]! - p1[a]!) / d;
      if (u < 0) continue;
      // (never past its neighbour along the edge, nor more than four cells along it)
      const lo = along[b]! < p[b]! ? along[b]! + 1e-6 : 0, hi = along[b]! > p[b]! ? along[b]! - 1e-6 : b ? rows : cols;
      p[b] = clamp(p1[b]! + (p1[b]! - p2[b]!) * u, Math.max(lo, p1[b]! - 4), Math.min(hi, p1[b]! + 4));
    }
    q.push([q[0]![0]!, q[0]![1]!]);
    return q;
  }

  /** A d3 ring (closed, grid units) as isoline runs: split where it runs along the grid's edge (that is the band's edge, not a line). */
  private runsOf(r: number[][], toSheet: (q: number[]) => P): Run[] {
    const n = r.length - 1, { cols, rows } = this;
    if (n < 2) return [];
    // (a segment with both ends on the grid's edge runs along it, or cuts one of its corners)
    const rim = (q: number[]) => q[0] === 0 || q[0] === cols || q[1] === 0 || q[1] === rows;
    const edge = (a: number[], b: number[]) => rim(a) && rim(b);
    const on: boolean[] = [];
    for (let k = 0; k < n; k++) on.push(edge(r[k]!, r[k + 1]!));
    const first = on.indexOf(true);
    if (first < 0) return [runOf(r.slice(0, n).map(toSheet), true)];
    const out: Run[] = [];
    let cur: P[] = [];
    for (let m = 1; m <= n; m++) {
      const k = (first + m) % n;
      if (on[k]) { if (cur.length > 1) out.push(runOf(cur, false)); cur = []; }
      else { if (!cur.length) cur.push(toSheet(r[k]!)); cur.push(toSheet(r[k + 1]!)); }
    }
    if (cur.length > 1) out.push(runOf(cur, false));
    return out;
  }

  /** The true value at a sheet point at t: f itself there, or bilinear between a grid's samples; NaN outside the rect. */
  probe(x: number, y: number, t: number): number {
    const [rx, ry, w, h] = this.rect;
    if (!(x >= rx && x <= rx + w && y >= ry && y <= ry + h)) return NaN;
    const key = this.keyOf(Number.isFinite(t) ? t : 0);
    if (this.f) { const v = this.f(x, y, key); return Number.isFinite(v) ? v : NaN; }
    const { cols, rows } = this, src = typeof this.grid!.values === 'function' ? this.grid!.values(key) : this.grid!.values;
    const u = clamp((x - rx) / (w / cols) - 0.5, 0, cols - 1), v = clamp((y - ry) / (h / rows) - 0.5, 0, rows - 1);
    const i = Math.min(cols - 2, Math.floor(u)), j = Math.min(rows - 2, Math.floor(v)), fu = u - i, fv = v - j;
    const g = (a: number, b: number) => Number(src[b * cols + a]);
    const val = lerp(lerp(g(i, j), g(i + 1, j), fu), lerp(g(i, j + 1), g(i + 1, j + 1), fu), fv);
    return Number.isFinite(val) ? val : NaN;
  }

  /** Where the field is highest at t and how high: [x, y] (sheet px) and the true value there (the probe's). */
  peak(t: number): { x: number; y: number; value: number } {
    const s = this.snap(t), [x, y] = s.peak;
    return { x, y, value: Number.isFinite(x) ? this.probe(x, y, t) : NaN };
  }

  /** The field's lowest and highest samples at t. */
  range(t: number): [number, number] { const s = this.snap(t); return [s.min, s.max]; }

  /**
   * A point of the field on screen at t through `view` (the scene's Cam2D), for a cut out of it or into it,
   * with the true `value` there: `at` (default the peak, or a probe's sheet point) and the shape round it, the
   * region at and above `level` that holds it (one of the field's levels or its `hot`; default the hot band when
   * the point is in it, else the highest level under the point's value: the hot spot, the island it is on), or
   * the field's own outline when no level holds it. Null outside the field.
   */
  anchor(t: number, view?: FieldView, o: { at?: P; level?: number } = {}): (FieldAnchor & { value: number }) | null {
    const s = this.snap(t), pk = this.peak(t);
    const at: P = o.at ? [o.at[0], o.at[1]] : [pk.x, pk.y], value = this.probe(at[0], at[1], t);
    if (!Number.isFinite(value)) return null;
    const ringsAt = (v: number) => (v === this.hot ? s.hot : s.levels.find((l) => l.value === v)?.rings ?? []);
    const level = o.level ?? (value >= this.hot && s.hot.length ? this.hot : [...this.levels].reverse().find((v) => v <= value));
    // (the smallest ring of that level round the point: its own island's outline, never a hole's)
    let poly: P[] = [], best = Infinity;
    if (level !== undefined && value >= level) for (const r of ringsAt(level)) {
      const ring = r.length > 1 && r[0]![0] === r[r.length - 1]![0] && r[0]![1] === r[r.length - 1]![1] ? r.slice(0, -1) : r;
      const a = Math.abs(signedArea(ring));
      if (ring.length >= 3 && a < best && insidePoly(at[0], at[1], ring)) { best = a; poly = ring; }
    }
    if (!poly.length) poly = this.clipPoly && this.clipPoly.length >= 3 ? this.clipPoly : ringOf(this.rect);
    return { ...anchorOf(view, t, at, poly, edgeDist(at, poly)), value };
  }

  /** The isolines at t, level by level (a level the field does not reach has none). */
  isolines(t: number): FieldIsoline[] {
    return this.snap(t).levels.map((l) => ({ value: l.value, index: l.index, lines: l.runs.map((r) => r.pts), closed: l.runs.map((r) => r.closed) }));
  }

  /** Level k's band alpha in the ramp: rising faster as it nears the top (`top`), so the cool ground stays dark. */
  private wash(k: number, top: number) { return top * Math.pow((k + 1) / Math.max(1, this.levels.length), 2.2); }

  /**
   * Draws the field at t: the bands (each between two levels, a ramp of the ground's type colour rising to
   * `bands` at the top, default 0.3, the cool end near the bare ground, so the drawing under it shows through;
   * false: none), the band at and above `hot` in the accent
   * (`hotAlpha`, default 0.72) and its edge, then the isolines: 2 px, an index line 3.5 px, broken under its value.
   * `enter`: the levels draw on by their length, lowest first (each over DUR.build, the set within 0.5 s), the
   * bands with them; undefined: up from the first frame. `labels` (on index lines, or `every: 'all'`): each run
   * long enough and straight enough carries its value (`format`, default the number) along it, typed on from `at`
   * (undefined: from the first frame), set where its run crosses the `ladder` [x, y, degrees] (a line out of a
   * point, default straight up out of the peak) or nearest it, never two over one another, inside `within` (a
   * sheet rect, default the field's) and above the screen line `wordsAbove` (default none; CAPTIONS.top - 12
   * keeps them off the captions), fading out over the 40 px above it. A label set where it fits on one frame
   * stays there while the field holds still; while it changes, its labels move with their lines.
   */
  draw(c: CanvasRenderingContext2D, t: number, o: {
    on?: Surface; bands?: number | false; hotAlpha?: number; lines?: boolean; enter?: number;
    labels?: false | { at?: number; every?: 'index' | 'all'; format?: (v: number) => string; size?: number; ladder?: [number, number, number]; within?: Rect; wordsAbove?: number };
  } = {}) {
    const n = this.levels.length, stg = STAGGER.set(n), enter = o.enter;
    if (enter !== undefined) logEnter('field', 'draw', enter, enter + Math.max(0, n - 1) * stg + DUR.build, { via: 'ContourField' });
    if (!n || (enter !== undefined && t < enter)) return;
    const s = this.snap(t), sw = swatch(o.on ?? 'ink');
    const grown = (k: number) => (enter === undefined ? 1 : EASE.enterSoft(clamp((t - enter - k * stg) / DUR.build)));
    const L = o.labels === false ? null : o.labels ?? null;
    if (L && L.at !== undefined) logEnter('label', 'type', L.at, L.at + 0.3, { via: 'ContourField' });
    const placed = L && (L.at === undefined || t >= L.at) ? this.place(c, s, L) : [];
    c.save();
    if (this.clipPoly && this.clipPoly.length >= 3) { c.beginPath(); tracePoly(c, this.clipPoly, true); c.clip(); }
    c.lineCap = 'round';
    c.lineJoin = 'round';
    // the bands: level k's region less level k+1's (even-odd), so each pixel is filled once
    const top = o.bands === false ? 0 : o.bands ?? 0.3;
    if (top > 0) {
      s.levels.forEach((lv, k) => {
        const g = grown(k);
        if (g <= 0 || !lv.rings.length) return;
        c.beginPath();
        for (const r of lv.rings) tracePoly(c, r, true);
        for (const r of s.levels[k + 1]?.rings ?? []) tracePoly(c, r, true);
        c.fillStyle = sw.type(this.wash(k, top) * g);
        c.fill('evenodd');
      });
    }
    const hk = grown(this.levels.findIndex((v) => v >= this.hot) < 0 ? n - 1 : this.levels.findIndex((v) => v >= this.hot));
    if (s.hot.length && hk > 0) {
      c.beginPath();
      for (const r of s.hot) tracePoly(c, r, true);
      c.fillStyle = sw.accent((o.hotAlpha ?? 0.72) * hk);
      c.fill('evenodd');
    }
    // the isolines, broken under their labels
    if (o.lines !== false) {
      s.levels.forEach((lv, k) => {
        const g = grown(k);
        if (g <= 0) return;
        c.lineWidth = lv.index ? 3.5 : 2;
        c.strokeStyle = sw.type(lv.index ? 0.95 : 0.5);
        c.beginPath();
        lv.runs.forEach((run, ri) => {
          const gaps = placed.filter((p) => p.level === k && p.run === ri).sort((a, b) => a.s0 - b.s0);
          const upto = run.total * g;
          let from = 0;
          for (const gp of gaps) {
            if (gp.s0 > from) tracePoly(c, pieceOf(run, from, Math.min(gp.s0, upto)), false);
            from = Math.max(from, gp.s1);
          }
          if (from < upto) tracePoly(c, from === 0 && g >= 1 ? run.pts : pieceOf(run, from, upto), run.closed && !gaps.length && g >= 1);
        });
        c.stroke();
      });
      if (s.hotRuns.length && hk > 0) {
        c.lineWidth = 3.5;
        c.strokeStyle = sw.accent(hk);
        c.beginPath();
        for (const r of s.hotRuns) tracePoly(c, r.pts, r.closed);
        c.stroke();
      }
    }
    c.restore();
    // the values along their lines
    for (const p of placed) textAlong(c, p.text, p.pts, t, L?.at, { on: o.on, size: L?.size ?? 40, family: F.grotesk(87.5, 700), tracking: 1, alpha: p.alpha });
  }

  /** Where each label goes on this frame's isolines (see draw's `labels`). */
  private place(c: CanvasRenderingContext2D, s: Snapshot, L: { every?: 'index' | 'all'; format?: (v: number) => string; size?: number; ladder?: [number, number, number]; within?: Rect; wordsAbove?: number }): Placed[] {
    const size = L.size ?? 40, fam = F.grotesk(87.5, 700), fmt = L.format ?? ((v: number) => String(v));
    const [lx, ly, deg] = L.ladder ?? [s.peak[0], s.peak[1], -90];
    if (!Number.isFinite(lx) || !Number.isFinite(ly)) return [];
    const dir: P = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    const [rx, ry, rw, rh] = this.rect, m = c.getTransform();
    const screenY = (p: P) => m.b * p[0] + m.d * p[1] + m.f;
    const boxes: Rect[] = [], out: Placed[] = [];
    s.levels.forEach((lv, k) => {
      if (L.every !== 'all' && !lv.index) return;
      const text = fmt(lv.value), tw = layout(text, fam, size, 1).width, need = tw + size * 0.7;
      lv.runs.forEach((run, ri) => {
        if (run.total < need + size) return;
        let best: { s: number; score: number; box: Rect; pts: P[]; alpha: number } | null = null;
        for (let sm = need / 2; sm <= run.total - need / 2; sm += 12) {
          const a = pointOn(run, sm - need / 2), mid = pointOn(run, sm), b = pointOn(run, sm + need / 2);
          // straight enough: the turn across the label and its sag off its chord
          const t1 = Math.atan2(mid[1] - a[1], mid[0] - a[0]), t2 = Math.atan2(b[1] - mid[1], b[0] - mid[0]);
          const turn = Math.abs(Math.atan2(Math.sin(t2 - t1), Math.cos(t2 - t1)));
          if (turn > 0.5) continue;
          const pts = pieceOf(run, sm - need / 2, sm + need / 2);
          if (pts.some((p) => segDist(p, a, b) > size * 0.22)) continue;
          // inside the rect (and the clip) with room for the type
          const pad = size * 0.55;
          if (pts.some((p) => p[0] < rx + pad || p[0] > rx + rw - pad || p[1] < ry + pad || p[1] > ry + rh - pad)) continue;
          if (this.clipPoly && this.clipPoly.length >= 3 && pts.some((p) => !insidePoly(p[0], p[1], this.clipPoly!) || edgeDist(p, this.clipPoly!) < pad)) continue;
          const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
          const box: Rect = [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) - Math.min(...xs) + 2 * pad, Math.max(...ys) - Math.min(...ys) + 2 * pad];
          if (boxes.some((q) => box[0] < q[0] + q[2] && q[0] < box[0] + box[2] && box[1] < q[1] + q[3] && q[1] < box[1] + box[3])) continue;
          if (L.within && pts.some((p) => p[0] < L.within![0] || p[0] > L.within![0] + L.within![2] || p[1] < L.within![1] || p[1] > L.within![1] + L.within![3])) continue;
          // (over the screen line its words must keep above, it is no place; in the 40 px over it, it fades)
          const alpha = L.wordsAbove === undefined ? 1 : clamp((L.wordsAbove - Math.max(...pts.map(screenY)) - size * 0.5) / 40);
          if (alpha <= 0) continue;
          const vx = mid[0] - lx, vy = mid[1] - ly, along = vx * dir[0] + vy * dir[1];
          const off = along >= 0 ? Math.abs(vx * dir[1] - vy * dir[0]) : Math.hypot(vx, vy) + 2000;
          const score = off + 160 * turn + 400 * (1 - alpha);
          if (!best || score < best.score) best = { s: sm, score, box, pts, alpha };
        }
        if (!best) return;
        boxes.push(best.box);
        out.push({ level: k, run: ri, s0: best.s - need / 2, s1: best.s + need / 2, text, pts: best.pts, alpha: best.alpha });
      });
    });
    return out;
  }

  /**
   * The field's key, inside [x, x + w]: a bar of its bands from the lowest level to the highest (each band the
   * tone the field draws it in, `bands` its ramp's top as draw's, the hot band in the accent), a tick at every
   * level and a longer one with its value (`format`, default the number, the label role at 40 px, one that would crowd the one
   * before left out) at every index level, and the `unit` before the bar. It wipes on from `t0` (undefined: up
   * from the first frame). Returns its box [x0, y0, x1, y1].
   */
  drawKey(c: CanvasRenderingContext2D, t: number, o: { x: number; y: number; w: number; h?: number; unit?: string; on?: Surface; t0?: number; bands?: number; format?: (v: number) => string }): [number, number, number, number] | null {
    const n = this.levels.length;
    if (o.t0 !== undefined) logEnter('mark', 'draw', o.t0, o.t0 + DUR.build, { via: 'ContourField.key' });
    if (n < 2 || (o.t0 !== undefined && t < o.t0)) return null;
    const sw = swatch(o.on ?? 'ink'), h = o.h ?? 26, size = 40, fam = TYPE.label, fmt = o.format ?? ((v: number) => String(v));
    // (the bar ends half its last value's width inside the key, so the key keeps to its width)
    const lastIndex = this.levels[this.index.lastIndexOf(true)], tail = lastIndex === undefined ? 0 : layout(fmt(lastIndex), fam, size).width / 2;
    const unitW = o.unit ? layout(o.unit, fam, size).width + 22 : 0, x0 = o.x + unitW, x1 = o.x + o.w - tail, lo = this.levels[0]!, hi = this.levels[n - 1]!;
    const X = (v: number) => x0 + ((v - lo) / (hi - lo)) * (x1 - x0), top = o.bands ?? 0.3;
    const k = o.t0 === undefined ? 1 : EASE.enterSoft(clamp((t - o.t0) / DUR.build));
    c.save();
    c.beginPath(); c.rect(o.x - 4, o.y - size * 1.4, (o.w + 8) * k, h + size * 3); c.clip();
    c.fillStyle = sw.ground(0.82);
    c.fillRect(x0, o.y, x1 - x0, h);
    for (let b = 0; b + 1 < n; b++) {
      c.fillStyle = this.levels[b]! >= this.hot ? sw.accent(0.85) : sw.type(this.wash(b, top));
      c.fillRect(X(this.levels[b]!), o.y, X(this.levels[b + 1]!) - X(this.levels[b]!) + 0.5, h);
    }
    c.strokeStyle = sw.type(0.95);
    c.lineWidth = 2.5;
    c.strokeRect(x0, o.y, x1 - x0, h);
    c.lineWidth = 2;
    c.beginPath();
    this.levels.forEach((v, i) => { const x = X(v), long = this.index[i]; c.moveTo(x, o.y + h); c.lineTo(x, o.y + h + (long ? 16 : 8)); });
    c.stroke();
    c.font = font(fam, size);
    c.textBaseline = 'top';
    c.textAlign = 'center';
    c.fillStyle = sw.type(1);
    const marks: [string, Rect][] = [];
    let lastRight = -Infinity;
    this.levels.forEach((v, i) => {
      if (!this.index[i]) return;
      const text = fmt(v), w = layout(text, fam, size).width, x = X(v);
      if (x - w / 2 < lastRight + 12) return;
      lastRight = x + w / 2;
      c.fillText(text, x, o.y + h + 20);
      marks.push([text, [x - w / 2, o.y + h + 20, x + w / 2, o.y + h + 20 + size * 0.75]]);
    });
    if (o.unit) {
      c.textAlign = 'left';
      c.textBaseline = 'middle';
      c.fillText(o.unit, o.x, o.y + h / 2);
      marks.push([o.unit, [o.x, o.y + h / 2 - size * 0.38, o.x + unitW - 22, o.y + h / 2 + size * 0.38]]);
    }
    c.restore();
    if (k >= 1) for (const [text, box] of marks) markCanvas(c, { text, box, color: typeColor(o.on, sw.type(1)), family: fam, kind: 'label' });
    return [o.x, o.y - 4, o.x + o.w, o.y + h + 20 + size];
  }
}

/**
 * A probe on a field: a reticle on the point (a ring and four ticks), an elbow leader out to `to` and the reading
 * typed there in the accent (`text`: the probe's value with its unit, read each frame: probe(x, y, t)), drawn on
 * from t0 (undefined: nothing). The reticle and leader are in the type colour on a ground-coloured halo, so they
 * read over the accent band too.
 */
export function fieldProbe(c: CanvasRenderingContext2D, at: P, to: P, text: string, t: number, t0: number | undefined, o: { on?: Surface; size?: number } = {}) {
  logEnter('mark', 'draw', t0, (t0 ?? 0) + 0.45, { via: 'fieldProbe' });
  if (t0 === undefined || t < t0 || !at.every(Number.isFinite) || !to.every(Number.isFinite)) return;
  const sw = swatch(o.on ?? 'ink'), k = EASE.enter(clamp((t - t0) / 0.25)), r = 20 * (1.6 - 0.6 * k);
  // the leader: out from the ring, an elbow a quarter of the way, then level to the label (EASE.enter, 0.2 s from 0.1 s)
  const lk = EASE.enter(clamp((t - t0 - 0.1) / 0.2)), dx = to[0] - at[0], dy = to[1] - at[1], d = Math.hypot(dx, dy);
  const from: P = d > 0 ? [at[0] + (dx / d) * (r + 4), at[1] + (dy / d) * (r + 4)] : at, elbow: P = [at[0] + dx * 0.25, to[1]];
  const l1 = Math.hypot(elbow[0] - from[0], elbow[1] - from[1]), l2 = Math.abs(to[0] - elbow[0]), L = (l1 + l2) * lk;
  const lead: P[] = [from];
  if (L <= l1) lead.push([from[0] + (elbow[0] - from[0]) * (L / Math.max(1e-6, l1)), from[1] + (elbow[1] - from[1]) * (L / Math.max(1e-6, l1))]);
  else lead.push(elbow, [elbow[0] + Math.sign(to[0] - elbow[0]) * (L - l1), elbow[1]]);
  const ticks = (c2: CanvasRenderingContext2D) => {
    c2.beginPath(); c2.arc(at[0], at[1], r, 0, Math.PI * 2);
    for (const [ux, uy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { c2.moveTo(at[0] + ux * (r - 8), at[1] + uy * (r - 8)); c2.lineTo(at[0] + ux * (r + 12), at[1] + uy * (r + 12)); }
    if (lk > 0) tracePoly(c2, lead, false);
  };
  c.save();
  c.lineCap = 'round';
  c.lineJoin = 'round';
  ticks(c);
  c.strokeStyle = sw.ground(0.85);
  c.lineWidth = 8;
  c.stroke();
  c.strokeStyle = sw.type(1);
  c.lineWidth = 3;
  c.stroke();
  c.fillStyle = sw.type(1);
  c.beginPath(); c.arc(at[0], at[1], 3.5, 0, Math.PI * 2); c.fill();
  c.restore();
  if (lk >= 1) label(c, text, to[0] + (to[0] >= at[0] ? 14 : -14), to[1], t, t0 + 0.3, { on: o.on, size: o.size ?? 44, align: to[0] >= at[0] ? 'left' : 'right', accent: true });
}
