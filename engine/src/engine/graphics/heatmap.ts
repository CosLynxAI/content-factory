// Heatmaps: a quantity across two dimensions, each cell's colour its value (which earlier words a model leans on,
// which layer holds the answer, how long a password of each length and character set takes to crack, which months
// lost money). The empty cells and their labels stand from the cut; the values arrive behind a cursor that sweeps
// the rows or the columns, a stop on each word that names one, filling what it passes (or in a wave); the cells the
// voice names are ringed with their value (a matrix prints numbers only there and on the cursor: colour carries the
// rest); a frontier is drawn on along the cell edges where the values cross the line that matters, and the key
// carries the ramp with that line ticked. Under the matrix the cursor's row (or column) can be drawn out as bars
// (`readout`), with no words on them, under the caption band where the frame runs on below it.
// The ramp is value-true: lightness rises with the value on a dark ground (falls on a light one), monotonically,
// uniform in CIE L* along a mix in linear RGB from the empty cell's tone to the type colour: never a rainbow. A range
// of values (`hot`) takes the accent; a diverging matrix (`mid`) ramps what falls below it toward the accent.
//
//   const hm = new Heatmap({ rect: [270, 560, 648, 648], values: W, rows: TOKENS, cols: TOKENS, colLabels: 'diagonal', domain: [0, 1], mask: (r, c) => c > r,
//     sweep: { along: 'rows', at: [said('The'), said('fish'), said('it')], stops: [0, 4, 6] } });
//   hm.draw(c, tf, { t0: s, lit: [{ cells: [[6, 1]], at: said('cat') }], frontier: { over: 0.4, at: said('strongest'), label: '0.4+' }, values: 'cursor' });
//   hm.key(c, tf, s, { x: 90, y: 470, w: 840, title: 'attention', ticks: [{ v: 0, label: '0' }, { v: 0.4, label: '0.4', hot: true }, { v: 1, label: '1' }] });
//   hm.readout(c, tf, [270, 1230, 648, 470], { over: 0.4 });
import { F, TYPE, font, layout } from '../type';
import { markCanvas } from '../legible';
import { clamp, ease, lerp, EASE, DUR, STAGGER } from '../util';
import { logEnter } from '../motionlog';
import { LIN, mixLin } from '../palette';
import { swatch, typeColor, type Surface } from './swatch';
import { circle, label, labelWidth } from './source';
import type { Cam2D } from './cam2d';

type P = [number, number];
type Rect = [number, number, number, number];
type RGB = [number, number, number];

// ---------------------------------------------------------------- the ramp (linear RGB, uniform in L*)

/** CIE L* of a relative luminance Y (0..1), and back. */
const lstar = (Y: number) => (Y > 216 / 24389 ? 116 * Math.cbrt(Y) - 16 : (24389 / 27) * Y);
const lumOf = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/**
 * The colour u (0..1) of the way from a to b, mixed in oklch (palette.ts: its middle keeps its chroma) at the weight
 * whose L* is u of the way from a's to b's (found by bisection: L* rises monotonically along the mix). Equal value
 * steps are equal steps of lightness, and lightness never turns back.
 */
export function rampMix(a: RGB, b: RGB, u: number): RGB {
  const la = lstar(lumOf(a)), lb = lstar(lumOf(b)), want = la + (lb - la) * clamp(u);
  if (Math.abs(lb - la) < 1e-6) return mixLin(a, b, clamp(u));
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if ((lstar(lumOf(mixLin(a, b, m))) - want) * (lb - la) < 0) lo = m; else hi = m; }
  return mixLin(a, b, (lo + hi) / 2);
}

/** A linear colour as CSS (sRGB, 8 bits). */
const enc = (v: number) => Math.round(255 * clamp(v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
const cssOf = (c: RGB, a = 1) => `rgba(${enc(c[0])},${enc(c[1])},${enc(c[2])},${a})`;

/** The L* of a colour (the legibility of a value set on it). */
export const lightnessOf = (c: RGB) => lstar(lumOf(c));

// ---------------------------------------------------------------- options

/** A cursor sweeping the rows or the columns: a stop on each word. */
export interface HeatmapSweep {
  along: 'rows' | 'cols';
  /** When it lands on each stop: said(w) for the word that names the row or column (an undefined one is skipped). */
  at: (number | undefined)[];
  /** The row (or column) index of each stop (default 0, 1, 2...). */
  stops?: number[];
  /** Seconds a move between stops takes (default 0.45, on EASE.move, 90% of the way there on its word). */
  dur?: number;
}

export interface HeatmapOpts {
  /** The cells' area, sheet px [x, y, w, h]: rows x columns cells; the labels sit outside it. */
  rect: Rect;
  /** [row][col]: the source's own numbers (NaN: no value, drawn hatched). */
  values: number[][];
  /** The ramp's span (default the finite values' min..max); outside it a value is clamped. */
  domain?: [number, number];
  /** Map values on a log10 scale (crack times, populations: a span of many powers of ten). */
  log?: boolean;
  /** Diverging about this value: above it the type colour's ramp, below it the accent's (losses, deficits). */
  mid?: number;
  /** Values in [lo, hi] fill with the accent (the class the line is about: under an hour, over 90%). */
  hot?: [number, number];
  /** Value classes: the ramp quantised to this many steps (a stepped key reads at a glance); default continuous. */
  steps?: number;
  /** Labels: tokens, layers, years, lengths (one per row, one per column; 40 px and up). */
  rows?: string[];
  cols?: string[];
  /** The row axis's name (set at the top-left corner) and the column axis's (over the column labels). */
  rowTitle?: string;
  colTitle?: string;
  /**
   * Where the column labels sit: 'top' (default: over the columns, turned upright when one is wider than its
   * column) or 'diagonal' (a square causal matrix: each over its own diagonal cell, in the masked triangle).
   */
  colLabels?: 'top' | 'diagonal';
  /** The cursor's plan (cursor(), draw's fill, readout()). */
  sweep?: HeatmapSweep;
  /** Px between cells (default 6% of the cell's short side, at least 2; 0 for a dense field of 40 a side). */
  gap?: number;
  /** Cells that cannot hold a value (a causal mask's future): hatched dark, never filled. */
  mask?: (r: number, c: number) => boolean;
  /** What it is drawn on (default 'ink'). */
  on?: Surface;
  /** How a value prints (default its own decimals, up to 2, and `unit`). */
  format?: (v: number) => string;
  unit?: string;
  /** Label size (default 40, never under). */
  label?: number;
}

/** A set of cells the voice names: ringed on its word, its values printed, the rest dimmed while it is up. */
export interface HeatmapLit { cells: [number, number][]; at: number | undefined; until?: number }

export interface HeatmapDraw {
  /** When the grid's empty cells and labels build in (a diagonal wave, 0.3 s: the cut); undefined: up from the first frame. */
  t0?: number;
  /** How values arrive: behind the cursor ('sweep', the default with a sweep), in a diagonal wave over 0.5 s from `fillAt` ('wave'), or all at t0 ('all'). */
  fill?: 'sweep' | 'wave' | 'all';
  fillAt?: number;
  lit?: HeatmapLit[];
  /**
   * The line along the cell edges round every cell at or past `over`, drawn on by its pen from `at`; `label` typed at
   * its end. The cells the cursor never reached fill in a wave just before it (a line is never drawn round values
   * not shown). `closed`: every region outlined whole, the matrix's border too (scattered cells, each boxed); by
   * default only the line across the matrix (a frontier between two regions).
   */
  frontier?: { over: number; at: number | undefined; label?: string; dur?: number; closed?: boolean };
  /** What the rest dims to while a lit set is up (default 0.35). */
  dim?: number;
  /** Where numbers print: the lit cells ('lit', default), the lit cells and the cursor's ('cursor'), or 'none'. */
  values?: 'lit' | 'cursor' | 'none';
}

/** A tick of the key: its value, its words; `hot` the line that matters (in the accent, longer). */
export interface HeatmapTick { v: number; label: string; hot?: boolean }

// ---------------------------------------------------------------- the matrix

const FILL_DUR = 0.25;
const LIT_DIM = 0.35;

/** A value matrix drawn as a heatmap: draw() at the frame's time, the cursor's plan given once. */
export class Heatmap {
  readonly rows: number;
  readonly cols: number;
  readonly sw: ReturnType<typeof swatch>;
  private dom: [number, number];
  private cw: number;
  private ch: number;
  private gap: number;
  private lab: number;
  /** The empty cell's tone, the ramp's top, the ground (linear). */
  private floor: RGB;
  private top: RGB;
  private ground: RGB;
  private stopsAt: { at: number; stop: number; s: number; e: number }[] = [];
  private frontiers = new Map<string, P[][]>();

  constructor(readonly o: HeatmapOpts) {
    const [, , w, h] = o.rect;
    this.rows = o.values.length;
    this.cols = Math.max(0, ...o.values.map((r) => r.length));
    if (!this.rows || !this.cols || !(w > 0) || !(h > 0)) throw new Error(`Heatmap: ${this.rows} x ${this.cols} values in a rect ${w} x ${h}: give it values and a rect with room`);
    this.cw = w / this.cols;
    this.ch = h / this.rows;
    this.gap = o.gap ?? Math.max(2, Math.round(Math.min(this.cw, this.ch) * 0.06));
    this.lab = Math.max(40, o.label ?? 40);
    const finite = o.values.flat().filter((v) => Number.isFinite(v) && (!o.log || v > 0));
    const f = (v: number) => (o.log ? Math.log10(v) : v);
    let domain = o.domain ? [o.domain[0], o.domain[1]] : finite.length ? [Math.min(...finite), Math.max(...finite)] : o.log ? [1, 10] : [0, 1];
    if (o.log && o.domain && domain.some((v) => v <= 0)) {
      const smallest = finite.length ? Math.min(...finite) : 1;
      console.warn(`Heatmap: log domain must be positive; clamped to smallest positive value ${smallest}`);
      domain = domain.map((v) => Math.max(smallest, v));
    }
    if (domain.every(Number.isFinite) && domain[0]! > domain[1]!) { console.warn('Heatmap: reversed domain; swapped endpoints'); domain.reverse(); }
    this.dom = [f(domain[0]!), f(domain[1]!)];
    // (no finite value and no domain leaves Infinity here: every ramp colour would be NaN)
    if (!this.dom.every(Number.isFinite) || !(this.dom[1] > this.dom[0])) this.dom = Number.isFinite(this.dom[0]) ? [this.dom[0], this.dom[0] + 1] : [0, 1];
    this.sw = swatch(o.on ?? 'ink');
    // the ramp runs from a tile a little off the ground (so an empty cell reads as a cell) to the type colour
    const dark = (o.on ?? 'ink') !== 'bone';
    this.ground = dark ? LIN.ink : LIN.bone;
    const type = dark ? LIN.bone : LIN.ink;
    this.floor = rampMix(this.ground, type, 0.07);
    this.top = type;
    // the cursor's stops: each move starts so the cursor is 90% of the way there on its word (EASE.move's
    // 0.67 point), never before the last move has ended
    const sw = o.sweep;
    if (sw) {
      const dur = Math.max(1e-3, sw.dur ?? 0.45), n = sw.along === 'rows' ? this.rows : this.cols;
      let end = -Infinity;
      sw.at.forEach((at, i) => {
        if (at === undefined || !Number.isFinite(at)) return;
        const stop = Math.round(clamp(sw.stops?.[i] ?? i, 0, n - 1)), s = Math.max(at - 0.67 * dur, end);
        this.stopsAt.push({ at, stop, s, e: s + dur });
        end = s + dur;
      });
    }
  }

  // ---- geometry and values

  /** A cell's rect (sheet px): its slot less half the gap all round. */
  cell(r: number, c: number): Rect {
    const [x, y] = this.o.rect, g = this.gap / 2;
    return [x + c * this.cw + g, y + r * this.ch + g, this.cw - this.gap, this.ch - this.gap];
  }

  /** The value at a cell (NaN for none or masked). */
  value(r: number, c: number) {
    const v = this.o.values[r]?.[c];
    return v === undefined || !Number.isFinite(v) || this.o.mask?.(r, c) ? NaN : v;
  }

  /** Where v falls on the ramp, 0..1 (on its log scale with `log`; NaN for none). */
  norm(v: number) {
    if (!Number.isFinite(v) || (this.o.log && v <= 0)) return this.o.log && v <= 0 ? 0 : NaN;
    const x = this.o.log ? Math.log10(v) : v;
    return clamp((x - this.dom[0]) / (this.dom[1] - this.dom[0]));
  }

  private isHot(v: number) { const h = this.o.hot; return !!h && v >= h[0] && v <= h[1]; }

  /** The fill of a value, linear: the accent for a hot one, the accent's ramp below `mid`, else the type colour's ramp. */
  private tone(v: number): RGB {
    if (this.isHot(v)) return LIN.signal;
    const steps = this.o.steps, q = (u: number) => (steps && steps > 1 ? Math.round(u * (steps - 1)) / (steps - 1) : u);
    if (this.o.mid !== undefined) {
      const m = this.norm(this.o.mid), u = this.norm(v);
      // (each side ramps from the floor at the mid to its colour at its end of the domain)
      return u < m ? rampMix(this.floor, LIN.signal, q((m - u) / Math.max(1e-9, m))) : rampMix(this.floor, this.top, 0.08 + 0.92 * q((u - m) / Math.max(1e-9, 1 - m)));
    }
    // (the lowest value sits just over the empty tile, so a filled zero still reads as filled)
    return rampMix(this.floor, this.top, 0.08 + 0.92 * q(this.norm(v)));
  }

  /** The ramp's CSS colour for a value (a filled cell's fill). */
  colour(v: number) { return cssOf(this.tone(v)); }

  /** How a value prints. */
  private fmt(v: number) {
    if (this.o.format) return this.o.format(v);
    return `${parseFloat(v.toFixed(Math.abs(v) >= 100 ? 0 : 2))}${this.o.unit ?? ''}`;
  }

  // ---- the cursor

  /** The cursor's place at t: a continuous row (or column) index, how far its move is (1 landed), the stop it is at or heading to. */
  private place(t: number): { p: number; k: number; i: number; shown: number } | null {
    const S = this.stopsAt;
    if (!S.length || t < S[0]!.s) return null;
    let i = 0;
    while (i + 1 < S.length && t >= S[i + 1]!.s) i++;
    const st = S[i]!, k = EASE.move(clamp((t - st.s) / (st.e - st.s)));
    // (the first stop is not a move: the cursor grows in on its row)
    if (i === 0) return { p: st.stop, k, i, shown: EASE.enter(clamp((t - st.s) / (st.e - st.s))) };
    const from = S[i - 1]!.stop;
    return { p: from + (st.stop - from) * k, k, i, shown: 1 };
  }

  /** The cursor at t: the stop it is at or heading to (its index into sweep.at), its move's progress (1 landed) and its band's rect, or null before its first stop. */
  cursor(t: number): { index: number; stop: number; k: number; rect: Rect } | null {
    const q = this.place(t);
    if (!q) return null;
    return { index: q.i, stop: this.stopsAt[q.i]!.stop, k: q.k, rect: this.band(q.p) };
  }

  /** The band round row (or column) index p, a continuous one (sheet px). */
  private band(p: number): Rect {
    const [x, y, w, h] = this.o.rect, pad = 6;
    return this.o.sweep?.along === 'cols' ? [x + p * this.cw - pad, y - pad, this.cw + 2 * pad, h + 2 * pad] : [x - pad, y + p * this.ch - pad, w + 2 * pad, this.ch + 2 * pad];
  }

  /**
   * When the cursor first reaches row (or column) j: the time its band covers most of it, solved on the move
   * that carries it there (EASE.move inverted by halving); the rows up to the first stop fill top down as it
   * grows in. Infinity when it never does.
   */
  private reached(j: number): number {
    const S = this.stopsAt;
    if (!S.length) return Infinity;
    if (j <= S[0]!.stop) return S[0]!.s + 0.04 * j;
    let most = S[0]!.stop;
    for (let i = 1; i < S.length; i++) {
      const a = S[i - 1]!.stop, b = S[i]!.stop, st = S[i]!;
      if (b > most && j <= b) {
        // the move's share at which the band's centre is 0.35 short of row j
        const want = (j - 0.35 - a) / (b - a);
        if (want <= 0) return st.s;
        let lo = 0, hi = 1;
        for (let n = 0; n < 24; n++) { const m = (lo + hi) / 2; if (EASE.move(m) < want) lo = m; else hi = m; }
        return st.s + hi * (st.e - st.s);
      }
      most = Math.max(most, b);
    }
    return Infinity;
  }

  /** How filled cell (r, c) is at t (0..1). */
  private filled(r: number, c: number, t: number, o: HeatmapDraw): number {
    const how = o.fill ?? (this.o.sweep ? 'sweep' : 'wave');
    if (how === 'all') return o.t0 === undefined ? 1 : EASE.enter(clamp((t - o.t0) / FILL_DUR));
    if (how === 'wave') {
      const at = o.fillAt ?? o.t0;
      if (at === undefined) return 1;
      const front = (r + c) / Math.max(1, this.rows + this.cols - 2);
      return EASE.enter(clamp((t - at - front * 0.5) / FILL_DUR));
    }
    const across = this.o.sweep?.along === 'cols' ? this.rows : this.cols, j = this.o.sweep?.along === 'cols' ? c : r, i = this.o.sweep?.along === 'cols' ? r : c;
    // (along the row it fills in reading order, a set landing within 0.5 s)
    let t1 = this.reached(j) + i * STAGGER.set(across);
    // (the cells it never reached fill in a 0.25 s wave ending as the frontier's pen sets off)
    const fr = o.frontier?.at;
    if (fr !== undefined) t1 = Math.min(t1, fr - 0.5 + 0.25 * ((r + c) / Math.max(1, this.rows + this.cols - 2)));
    return EASE.enter(clamp((t - t1) / FILL_DUR));
  }

  // ---- the frontier

  /**
   * The frontier at `over`: the cell edges between a cell at or past it and one that is not (masked, empty or under
   * it), not the matrix's own border unless `closed`, chained into runs (grid vertices [col, row]); open runs first,
   * each from its left (then upper) end, then closed loops. Built once per `over`.
   */
  edges(over: number, closed = false): P[][] {
    const hit = this.frontiers.get(`${over}|${closed}`);
    if (hit) return hit;
    const R = this.rows, C = this.cols, inR = (r: number, c: number) => r >= 0 && r < R && c >= 0 && c < C && this.value(r, c) >= over;
    const segs: [P, P][] = [];
    // (an edge inside the matrix only, unless closed: its border is the frame of the picture, not the frontier)
    const lo = closed ? -1 : 0, hi = (n: number) => (closed ? n : n - 1);
    for (let r = lo; r < hi(R); r++) for (let c = 0; c < C; c++) if (inR(r, c) !== inR(r + 1, c)) segs.push([[c, r + 1], [c + 1, r + 1]]);
    for (let r = 0; r < R; r++) for (let c = lo; c < hi(C); c++) if (inR(r, c) !== inR(r, c + 1)) segs.push([[c + 1, r], [c + 1, r + 1]]);
    const key = (p: P) => `${p[0]},${p[1]}`, at = new Map<string, number[]>();
    segs.forEach(([a, b], i) => { for (const p of [a, b]) at.set(key(p), [...(at.get(key(p)) ?? []), i]); });
    const used = new Set<number>(), runs: P[][] = [];
    const walk = (from: P) => {
      const run: P[] = [from];
      let cur = from;
      for (;;) {
        const next = (at.get(key(cur)) ?? []).find((i) => !used.has(i));
        if (next === undefined) break;
        used.add(next);
        const [a, b] = segs[next]!;
        cur = key(a) === key(cur) ? b : a;
        run.push(cur);
      }
      return run;
    };
    // open runs start at a vertex with one edge: the ends, left then upper first
    const ends = [...at.entries()].filter(([, l]) => l.length === 1).map(([k]) => k.split(',').map(Number) as P).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (const e of ends) if ((at.get(key(e)) ?? []).some((i) => !used.has(i))) runs.push(walk(e));
    for (let i = 0; i < segs.length; i++) if (!used.has(i)) runs.push(walk(segs[i]![0]));
    // (straight steps merged: a run is its corners)
    const out = runs.map((run) => run.filter((p, i) => i === 0 || i === run.length - 1 || (run[i - 1]![0] - p[0]) * (run[i + 1]![1] - p[1]) !== (run[i - 1]![1] - p[1]) * (run[i + 1]![0] - p[0])));
    this.frontiers.set(`${over}|${closed}`, out);
    return out;
  }

  /** A grid vertex [col, row] in sheet px (on the gap between cells). */
  private vertex([c, r]: P): P { return [this.o.rect[0] + c * this.cw, this.o.rect[1] + r * this.ch]; }

  /** The frontier's runs in sheet px, with their lengths. */
  private runsAt(over: number, closed = false) {
    return this.edges(over, closed).map((run) => {
      const pts = run.map((p) => this.vertex(p)), cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
      return { pts, cum, len: cum[cum.length - 1]! };
    });
  }

  // ---- drawing

  /**
   * Draws the matrix at t: its labels, the cells (empty tiles from `t0`, filling with their values as `fill` says),
   * the cursor, the lit cells' rings and values, the frontier and its label. Returns the cursor's rect (or null).
   */
  draw(c: CanvasRenderingContext2D, t: number, o: HeatmapDraw = {}) {
    const R = this.rows, C = this.cols, [x0, , w] = this.o.rect;
    const how = o.fill ?? (this.o.sweep ? 'sweep' : 'wave');
    // (the motion log: the grid, how its values arrive, the frontier)
    logEnter('heatmap', 'draw', o.t0, (o.t0 ?? 0) + 0.3);
    if (how === 'sweep') this.stopsAt.forEach((st, i) => logEnter('heatmap', 'build', st.s, st.e + FILL_DUR, { stop: i }));
    else if (how === 'wave') logEnter('heatmap', 'build', o.fillAt ?? o.t0, (o.fillAt ?? o.t0 ?? 0) + 0.5 + FILL_DUR);
    const grid = o.t0 === undefined ? 1 : clamp((t - o.t0) / 0.3);
    if (grid <= 0) return null;
    const lit = (o.lit ?? []).filter((l) => l.at !== undefined && t >= l.at && (l.until === undefined || t < l.until + 0.3));
    const isLit = (r: number, cc: number) => lit.some((l) => l.cells.some(([a, b]) => a === r && b === cc));
    // how far the rest has dimmed: in over 0.3 s from a lit set's word, back over 0.3 s from its `until`
    const dimK = Math.max(0, ...(o.lit ?? []).map((l) => (l.at === undefined ? 0 : EASE.enterSoft(clamp((t - l.at) / 0.3)) * (1 - EASE.enterSoft(clamp((t - (l.until ?? Infinity)) / 0.3))))));
    const dimTo = lerp(1, o.dim ?? LIT_DIM, dimK);
    const cur = this.place(t), along = this.o.sweep?.along ?? 'rows';
    c.save();
    // ---- the cells
    const rad = Math.min(10, Math.min(this.cw, this.ch) * 0.12);
    for (let r = 0; r < R; r++) for (let cc = 0; cc < C; cc++) {
      const [x, y, cw, chh] = this.cell(r, cc);
      // (the grid builds in a fast diagonal wave: every cell is up within 0.3 s of the cut)
      const front = (r + cc) / Math.max(1, R + C - 2), g = o.t0 === undefined ? 1 : EASE.enter(clamp((t - o.t0 - front * 0.15) / 0.15));
      if (g <= 0) continue;
      const masked = !!this.o.mask?.(r, cc), raw = this.o.values[r]?.[cc], none = masked || raw === undefined || !Number.isFinite(raw);
      const k = none ? 0 : this.filled(r, cc, t, o), sc = 0.9 + 0.1 * g;
      const a = (isLit(r, cc) ? 1 : dimTo) * g;
      c.save();
      c.globalAlpha = a;
      c.translate(x + cw / 2, y + chh / 2); c.scale(sc, sc); c.translate(-(x + cw / 2), -(y + chh / 2));
      if (none) this.hatch(c, [x, y, cw, chh], rad, masked);
      else {
        // (the value lands: the tile takes its colour as it settles into its slot, 0.9 to 1)
        const s2 = 0.9 + 0.1 * k;
        c.translate(x + cw / 2, y + chh / 2); c.scale(s2, s2); c.translate(-(x + cw / 2), -(y + chh / 2));
        c.fillStyle = cssOf(mixLin(this.floor, this.tone(raw), k));
        c.beginPath(); c.roundRect(x, y, cw, chh, rad); c.fill();
      }
      c.restore();
    }
    // ---- the labels, built in with the grid (over the cells: a diagonal one sits on the masked triangle)
    c.globalAlpha = EASE.enter(grid);
    this.labels(c, cur, grid >= 1);
    c.globalAlpha = 1;
    // ---- the values: in the cursor's cells once it has landed, in the lit cells from their word
    const mode = o.values ?? 'lit';
    if (mode === 'cursor' && cur && cur.k >= 0.9) {
      const st = this.stopsAt[cur.i]!.stop, show = EASE.enter(clamp((cur.k - 0.9) / 0.1)) * cur.shown;
      for (let j = 0; j < (along === 'rows' ? C : R); j++) {
        const [r, cc] = along === 'rows' ? [st, j] : [j, st];
        if (!isLit(r, cc)) this.printIn(c, r, cc, show * clamp(this.filled(r, cc, t, o) * 2 - 1) * dimTo);
      }
    }
    // ---- the cursor: a band round its row (or column), a hot marker at its leading end
    if (cur) this.drawCursor(c, cur.p, cur.shown);
    // ---- the lit cells: a ring drawn on each from its word (STAGGER.word apart), its value in it or beside it
    if (mode !== 'none') for (const l of o.lit ?? []) {
      if (l.at === undefined) continue;
      l.cells.forEach(([r, cc], n) => {
        const t1 = l.at! + n * STAGGER.word, [x, y, cw, chh] = this.cell(r, cc);
        circle(c, x + cw / 2, y + chh / 2, cw * 0.74 + 6, chh * 0.74 + 6, t, t1, { on: this.o.on, width: 6, seed: r * 7 + cc, until: l.until });
        if (t < t1 + 0.25 || (l.until !== undefined && t >= l.until)) return;
        if (!this.printIn(c, r, cc, EASE.enter(clamp((t - t1 - 0.25) / 0.2)), true)) {
          // (too narrow to hold it: typed on a plate beside the ring, on the side with room)
          const v = this.value(r, cc), text = Number.isFinite(v) ? this.fmt(v) : '', right = x + cw + 24 + labelWidth(text, this.lab) < x0 + w + 40;
          if (text) label(c, text, right ? x + cw + 22 : x - 22, y + chh / 2, t, t1 + 0.25, { on: this.o.on, size: this.lab, align: right ? 'left' : 'right', accent: true });
        }
      });
    }
    // ---- the frontier, drawn on by its pen
    const fr = o.frontier;
    if (fr && fr.at !== undefined) this.drawFrontier(c, t, fr);
    c.restore();
    return cur ? this.band(cur.p) : null;
  }

  /** A cell that holds no value: hatched (a masked one darker, its tile barely there). */
  private hatch(c: CanvasRenderingContext2D, [x, y, w, h]: Rect, rad: number, masked: boolean) {
    c.beginPath(); c.roundRect(x, y, w, h, rad);
    c.fillStyle = cssOf(rampMix(this.ground, this.floor, masked ? 0.45 : 1));
    c.fill();
    c.save();
    c.clip();
    c.strokeStyle = this.sw.type(masked ? 0.1 : 0.18);
    c.lineWidth = 2;
    c.beginPath();
    // (45-degree lines 12 px apart, fixed to the sheet so neighbouring cells' hatching lines up)
    const step = 12, o0 = Math.floor((x + y) / step) * step;
    for (let s = o0; s <= x + w + y + h + step; s += step) { c.moveTo(s - y - h, y + h); c.lineTo(s - y, y); }
    c.stroke();
    c.restore();
  }

  /**
   * A value printed in its cell (Anybody at its most condensed, a table's figures, 40 px and up, in the colour that reads on the cell's own:
   * the ground's on a light cell, the type's on a dark one), when it fits with room to spare. Returns false when
   * it does not.
   */
  private printIn(c: CanvasRenderingContext2D, r: number, cc: number, alpha: number, hero = false) {
    const v = this.value(r, cc);
    if (!Number.isFinite(v)) return true;
    const text = this.fmt(v), fam = F.grotesk(62, hero ? 900 : 700), [x, y, cw, chh] = this.cell(r, cc);
    // (the largest size up to 56 px that fits the cell with 10 px either side; never under 40)
    const w40 = layout(text, fam, 40).width, size = Math.min(56, Math.floor((40 * (cw - 20)) / Math.max(1, w40)), Math.floor(chh * 0.62));
    if (size < 40) return false;
    if (alpha <= 0) return true;
    const tone = this.tone(v), light = lightnessOf(tone) > 58, ink = light ? cssOf(this.ground) : this.sw.type(1);
    const tw = layout(text, fam, size).width, cx = x + cw / 2, cy = y + chh / 2;
    c.save();
    c.globalAlpha *= alpha;
    c.font = font(fam, size); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = ink;
    c.fillText(text, cx, cy + size * 0.04);
    c.restore();
    if (alpha >= 1) markCanvas(c, { text, box: [cx - tw / 2, cy - size * 0.36, cx + tw / 2, cy + size * 0.38], color: typeColor(this.o.on, ink), family: fam, kind: 'label' });
    return true;
  }

  /** The row and column labels, the axis titles; the cursor's own label in the accent. */
  private labels(c: CanvasRenderingContext2D, cur: { p: number; i: number } | null, mark: boolean) {
    const [x0, y0, w] = this.o.rect, sw = this.sw, size = this.lab, fam = TYPE.label, on = this.o.on;
    const along = this.o.sweep?.along ?? 'rows';
    const lit = (j: number, rowAxis: boolean) => !!cur && (along === 'rows') === rowAxis && Math.abs(cur.p - j) < 0.5;
    const put = (text: string, x: number, y: number, align: CanvasTextAlign, hot: boolean, angle = 0) => {
      const f = hot ? F.grotesk(100, 700) : fam, ink = hot ? sw.accentType(1) : sw.type(0.82), tw = layout(text, f, size).width;
      c.save();
      c.translate(x, y); c.rotate(angle);
      c.font = font(f, size); c.textAlign = align; c.textBaseline = 'middle';
      // (a ground-coloured halo: a label over hatched cells keeps its contrast)
      c.lineJoin = 'round'; c.lineWidth = 8; c.strokeStyle = sw.ground(0.9); c.strokeText(text, 0, 0);
      c.fillStyle = ink; c.fillText(text, 0, 0);
      const bx = align === 'right' ? -tw : align === 'center' ? -tw / 2 : 0;
      if (mark) markCanvas(c, { text, box: [bx, -size * 0.38, bx + tw, size * 0.38], color: typeColor(on, ink), family: f, kind: 'label' });
      c.restore();
    };
    (this.o.rows ?? []).forEach((text, r) => put(text, x0 - 18, y0 + (r + 0.5) * this.ch, 'right', lit(r, true)));
    const cols = this.o.cols ?? [];
    const upright = (this.o.colLabels ?? 'top') === 'top' && cols.some((s) => layout(s, F.grotesk(100, 700), size).width > this.cw - 10);
    let topOfCols = y0 - 18;
    cols.forEach((text, cc) => {
      const cx = x0 + (cc + 0.5) * this.cw;
      if ((this.o.colLabels ?? 'top') === 'diagonal') {
        // over its own diagonal cell, from the cell's left edge (the masked triangle has the room)
        const [x, y] = this.cell(cc, cc);
        put(text, x + 2, y - 14 - size * 0.42, 'left', lit(cc, false));
      } else if (upright) {
        // turned to read upward, its foot just over the column
        put(text, cx, y0 - 18, 'left', lit(cc, false), -Math.PI / 2);
        topOfCols = Math.min(topOfCols, y0 - 18 - layout(text, F.grotesk(100, 700), size).width);
      } else {
        put(text, cx, y0 - 18 - size * 0.42, 'center', lit(cc, false));
        topOfCols = y0 - 18 - size;
      }
    });
    // the axis titles on one line over the column labels: the row axis's from the row labels' left edge, the
    // column axis's from the columns' (past the row axis's when that runs on into them)
    const tfam = TYPE.label, tink = sw.type(0.6), rw = Math.max(0, ...(this.o.rows ?? []).map((s) => layout(s, F.grotesk(100, 700), size).width));
    const title = (text: string, x: number, y: number, align: CanvasTextAlign) => {
      c.save();
      c.font = font(tfam, size); c.fillStyle = tink; c.textAlign = align; c.textBaseline = 'alphabetic';
      c.fillText(text, x, y);
      c.restore();
      const tw = layout(text, tfam, size).width, bx = align === 'right' ? x - tw : x;
      if (mark) markCanvas(c, { text, box: [bx, y - size * 0.74, bx + tw, y + size * 0.12], color: typeColor(on, tink), family: tfam, kind: 'label' });
    };
    const diag = (this.o.colLabels ?? 'top') === 'diagonal', titleY = diag ? y0 - 18 - size * 0.84 - 30 : topOfCols - 22, rx = x0 - 18 - rw;
    const after = this.o.rowTitle ? rx + layout(this.o.rowTitle, tfam, size).width + 32 : -Infinity;
    if (this.o.colTitle) title(this.o.colTitle, diag ? x0 + w : Math.max(x0, after), titleY, diag ? 'right' : 'left');
    if (this.o.rowTitle) title(this.o.rowTitle, rx, titleY, 'left');
  }

  /** The cursor's band at index p: a 3 px rule round the row on a ground halo, a hot marker at its leading end. */
  private drawCursor(c: CanvasRenderingContext2D, p: number, shown: number) {
    const [x, y, w, h] = this.band(p), sw = this.sw, rows = (this.o.sweep?.along ?? 'rows') === 'rows';
    c.save();
    c.globalAlpha *= shown;
    c.lineJoin = 'round';
    c.beginPath(); c.roundRect(x, y, w, h, 10);
    c.strokeStyle = sw.ground(0.85); c.lineWidth = 9; c.stroke();
    c.strokeStyle = sw.type(1); c.lineWidth = 3; c.stroke();
    // (the marker points along the sweep into the matrix: a triangle on the band's edge)
    c.fillStyle = sw.accent(1);
    c.beginPath();
    if (rows) { const my = y + h / 2; c.moveTo(x + w + 4, my); c.lineTo(x + w + 22, my - 12); c.lineTo(x + w + 22, my + 12); }
    else { const mx = x + w / 2; c.moveTo(mx, y - 4); c.lineTo(mx - 12, y - 22); c.lineTo(mx + 12, y - 22); }
    c.closePath(); c.fill();
    c.restore();
  }

  /** The frontier drawn on from `at` by a pen (in-out cubic, its length at about 1,200 px/s, 0.5-1.0 s), its label typed at the end of its longest run. */
  private drawFrontier(c: CanvasRenderingContext2D, t: number, fr: NonNullable<HeatmapDraw['frontier']>) {
    const runs = this.runsAt(fr.over, fr.closed);
    if (!runs.length) return;
    const longest = Math.max(...runs.map((r) => r.len)), dur = fr.dur ?? clamp(longest / 1200, 0.5, 1);
    logEnter('line', 'draw', fr.at, fr.at! + dur, { via: 'heatmap frontier' });
    if (t < fr.at!) return;
    const k = ease.inOutCubic(clamp((t - fr.at!) / dur)), sw = this.sw;
    const heads: P[] = [];
    const trace = () => {
      c.beginPath();
      for (const r of runs) {
        const L = r.len * k;
        c.moveTo(r.pts[0]![0], r.pts[0]![1]);
        for (let i = 1; i < r.pts.length; i++) {
          if (r.cum[i]! <= L) { c.lineTo(r.pts[i]![0], r.pts[i]![1]); continue; }
          const u = (L - r.cum[i - 1]!) / Math.max(1e-6, r.cum[i]! - r.cum[i - 1]!), a = r.pts[i - 1]!, b = r.pts[i]!;
          const head: P = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
          c.lineTo(head[0], head[1]);
          heads.push(head);
          break;
        }
      }
    };
    c.save();
    c.lineCap = 'round'; c.lineJoin = 'round';
    trace(); c.strokeStyle = sw.ground(0.9); c.lineWidth = 13; c.stroke();
    heads.length = 0;
    trace(); c.strokeStyle = sw.accent(1); c.lineWidth = 5; c.stroke();
    // (the pen: a hot dot at each run's head while it draws)
    c.fillStyle = sw.accent(1);
    for (const [hx, hy] of heads) { c.beginPath(); c.arc(hx, hy, 9, 0, Math.PI * 2); c.fill(); }
    c.restore();
    if (k >= 1 && fr.label) {
      const r = runs.find((x) => x.len === longest)!, end = r.pts[r.pts.length - 1]!, prev = r.pts[r.pts.length - 2] ?? end;
      // (set just past the line's end, above a level last step and beside an upright one, inside the matrix's side)
      const level = Math.abs(end[1] - prev[1]) < 1, leftward = end[0] > this.o.rect[0] + this.o.rect[2] / 2;
      label(c, fr.label, end[0] + (level ? 0 : leftward ? -16 : 16), end[1] - (level ? 18 : 0), t, fr.at! + dur, { on: this.o.on, size: this.lab, align: leftward ? 'right' : 'left', base: level ? 'bottom' : 'middle', accent: true });
    }
  }

  /**
   * The key: a bar of the ramp across [x, x + w] (its value classes with `steps`, the hot range in the accent), a
   * tick at each of `ticks` with its words under it (mono 40 px), the hot tick longer and in the accent; `title`
   * (what a colour is worth) over its left end and `note` (ILLUSTRATIVE, a source) over its right. It wipes on from
   * t0 (undefined: up from the first frame). Returns its box [x0, y0, x1, y1].
   */
  key(c: CanvasRenderingContext2D, t: number, t0: number | undefined, o: { x: number; y: number; w: number; h?: number; ticks?: HeatmapTick[]; title?: string; note?: string }) {
    logEnter('mark', 'draw', t0, (t0 ?? 0) + DUR.build, { via: 'Heatmap.key' });
    if (t0 !== undefined && t < t0) return null;
    const k = t0 === undefined ? 1 : EASE.enterSoft(clamp((t - t0) / DUR.build)), sw = this.sw, h = o.h ?? 24, size = 40, fam = TYPE.label;
    const X = (u: number) => o.x + u * o.w, n = this.o.steps && this.o.steps > 1 ? this.o.steps : 96;
    const vAt = (u: number) => { const x = this.dom[0] + u * (this.dom[1] - this.dom[0]); return this.o.log ? 10 ** x : x; };
    const marks: [string, Rect, string, string][] = [];
    c.save();
    c.beginPath(); c.rect(o.x - 8, o.y - size * 1.6, (o.w + 16) * k, h + size * 3.2); c.clip();
    // the bar, class by class (or in 96 slivers), each the colour a cell of that value takes
    for (let i = 0; i < n; i++) {
      c.fillStyle = cssOf(this.tone(vAt((i + 0.5) / n)));
      c.fillRect(X(i / n), o.y, o.w / n + 0.6, h);
    }
    c.strokeStyle = sw.type(0.5); c.lineWidth = 1.5; c.strokeRect(o.x, o.y, o.w, h);
    c.font = font(fam, size); c.textBaseline = 'top';
    for (const tk of o.ticks ?? []) {
      const u = this.norm(tk.v);
      if (!Number.isFinite(u)) continue;
      const x = X(u), ink = tk.hot ? sw.accentType(1) : sw.type(0.82), f = tk.hot ? F.grotesk(100, 700) : fam;
      c.strokeStyle = tk.hot ? sw.accent(1) : sw.type(0.8); c.lineWidth = tk.hot ? 4 : 2;
      c.beginPath(); c.moveTo(x, o.y - (tk.hot ? 8 : 0)); c.lineTo(x, o.y + h + (tk.hot ? 14 : 8)); c.stroke();
      // (a tick's words stay inside the key: the first and last align to its ends)
      const tw = layout(tk.label, f, size).width, lx = clamp(x - tw / 2, o.x, o.x + o.w - tw);
      c.font = font(f, size); c.fillStyle = ink; c.textAlign = 'left';
      c.fillText(tk.label, lx, o.y + h + 18);
      marks.push([tk.label, [lx, o.y + h + 18 + size * 0.1, lx + tw, o.y + h + 18 + size * 0.84], ink, f]);
    }
    c.font = font(fam, size); c.textBaseline = 'alphabetic';
    if (o.title) { c.fillStyle = sw.type(0.82); c.textAlign = 'left'; c.fillText(o.title, o.x, o.y - 16); const tw = layout(o.title, fam, size).width; marks.push([o.title, [o.x, o.y - 16 - size * 0.74, o.x + tw, o.y - 16 + size * 0.12], sw.type(0.82), fam]); }
    if (o.note) { c.fillStyle = sw.type(0.6); c.textAlign = 'right'; c.fillText(o.note, o.x + o.w, o.y - 16); const tw = layout(o.note, fam, size).width; marks.push([o.note, [o.x + o.w - tw, o.y - 16 - size * 0.74, o.x + o.w, o.y - 16 + size * 0.12], sw.type(0.6), fam]); }
    c.restore();
    if (k >= 1) for (const [text, box, ink, f] of marks) markCanvas(c, { text, box, color: typeColor(this.o.on, ink), family: f, kind: 'label' });
    return [o.x, o.y - size - 16, o.x + o.w, o.y + h + 18 + size] as Rect;
  }

  /**
   * The cursor's row (or column) drawn out as bars in `rect` (under the matrix, aligned with its columns; beside it,
   * aligned with its rows, for a sweep along the columns), hanging from the rect's near edge: each bar as long as its
   * value's place on the ramp (the key's scale) and in its cell's colour, moving to the next stop's values with the
   * cursor (the same start, ease and duration); `over` rules the frontier's line across them, dashed in the accent.
   * Words stay off it, and it stays off the caption band (under it, where the frame runs on). Draws nothing before the cursor's first stop.
   */
  readout(c: CanvasRenderingContext2D, t: number, rect: Rect, o: { over?: number } = {}) {
    const q = this.place(t);
    this.stopsAt.forEach((st, i) => logEnter('bar', 'build', st.s, st.e, { via: 'heatmap readout', stop: i }));
    if (!q) return;
    const rows = (this.o.sweep?.along ?? 'rows') === 'rows', n = rows ? this.cols : this.rows, st = this.stopsAt[q.i]!.stop, was = q.i > 0 ? this.stopsAt[q.i - 1]!.stop : st;
    const [rx, ry, rw, rh] = rect, len = rows ? rh : rw, rad = Math.min(10, (rows ? this.cw : this.ch) * 0.12);
    c.save();
    for (let j = 0; j < n; j++) {
      const at = (s: number) => this.value(rows ? s : j, rows ? j : s);
      const a = at(was), b = at(st);
      if (!Number.isFinite(b) && !Number.isFinite(a)) continue;
      // (the first stop grows its bars from nothing; later ones move from the last stop's values)
      const ua = q.i === 0 || !Number.isFinite(a) ? 0 : this.norm(a), ub = Number.isFinite(b) ? this.norm(b) : 0;
      const u = q.i === 0 ? ub * q.shown : ua + (ub - ua) * q.k, L = Math.max(0, u * len);
      if (L < 1) continue;
      // (a bar half its cell's width, centred on it: a chart under the matrix, not more of the matrix)
      const [cx, cy, cw, chh] = this.cell(rows ? 0 : j, rows ? j : 0), bw = (rows ? cw : chh) * 0.5;
      c.fillStyle = cssOf(this.tone(Number.isFinite(b) ? b : a));
      c.beginPath();
      if (rows) c.roundRect(cx + (cw - bw) / 2, ry, bw, L, [0, 0, rad, rad]);
      else c.roundRect(rx, cy + (chh - bw) / 2, L, bw, [0, rad, rad, 0]);
      c.fill();
    }
    if (o.over !== undefined) {
      const u = this.norm(o.over), sw = this.sw;
      if (Number.isFinite(u)) {
        c.setLineDash([14, 10]); c.strokeStyle = sw.accent(1); c.lineWidth = 4;
        c.beginPath();
        if (rows) { c.moveTo(rx, ry + u * rh); c.lineTo(rx + rw, ry + u * rh); }
        else { c.moveTo(rx + u * rw, ry); c.lineTo(rx + u * rw, ry + rh); }
        c.stroke();
      }
    }
    c.restore();
  }

  /**
   * Where a cell, the cursor or the frontier's end is on screen (through `cam`, or the sheet as the screen): `at` a
   * cell [row, col], 'cursor' (its band at t), or `{ frontier: over }` (the end of its longest run). For a cut into or
   * out of the matrix: an iris out of a cell, a lens on the cursor, a carry.
   */
  anchor(t: number, at: [number, number] | 'cursor' | { frontier: number; closed?: boolean }, cam?: Cam2D): { at: P; box: Rect } | null {
    let box: Rect | null = null;
    if (at === 'cursor') { const q = this.place(t); box = q ? this.band(q.p) : null; }
    else if (Array.isArray(at)) box = this.cell(at[0], at[1]);
    else {
      const runs = this.runsAt(at.frontier, at.closed);
      if (runs.length) { const r = runs.reduce((a, b) => (b.len > a.len ? b : a)), e = r.pts[r.pts.length - 1]!; box = [e[0] - 12, e[1] - 12, 24, 24]; }
    }
    if (!box) return null;
    const pts: P[] = [[box[0], box[1]], [box[0] + box[2], box[1] + box[3]]].map((p) => (cam ? cam.toScreen(t, p as P) : (p as P)));
    const [a, b] = pts as [P, P];
    return { at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], box: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])] };
  }
}
