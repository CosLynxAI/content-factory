// Numbers as things you can count (gold-numbers-as-objects, gold-villain-numbers-on-paper): a number is never a
// bare figure, it is a quantity of objects or a proportion on screen, and the figure lands with its object.
//   drawUnits / unitSlots  a share or a scale as cells you can count ("ledger of units"): the grid fills in a diagonal
//                          wave, the share lights in the accent in order as it is said, a key says what one cell is.
//   Swarm                  the same counted dots flying on into the next picture (swarmBars: bars true to their
//                          count; swarmAt: a cluster on each place; unitSlots: the grid itself), each dot keeping its
//                          identity (the lit share stays lit), so a swarm is the designed join between two pictures
//                          of the same items. Drawn on the GPU particle core (particles.ts) every sub-frame: a fast flight streaks.
//   multiply               a real cut-out (a bundle of notes, a box, a rocket) multiplying while the camera pulls
//                          back: 2 fill the frame, then 4, then 60, each copy falling in onto its contact shadow.
//   crowd                  a real cut-out standing as a crowd in receding rows, the share kept in its own colours as
//                          the rest drain to silhouettes on its word: one among many.
//   fillLevel              a real cut-out filling to its share by AREA (its own alpha the container), the level's
//                          figure riding it.
//   barOut                 a count as a stack of its units (slabs or copies of the thing) rising from its foot and
//                          leaving the top of the frame: a value no frame can hold.
// The figure that lands with each (drawFigure(rollValue(...))) is the scene's: each call returns the place it rides.
//
//   drawUnits(ctx, [90, 700, 900, 560], tf, { count: 100, cols: 10, fillAt: s + 0.3, share: 0.18, shareAt: said('18%') });
//   const grid = unitSlots(GRID, { count: 100 }), bars = swarmBars([{ x: 200, w: 260, n: 18 }, { x: 560, w: 260, n: 82 }], 1600, grid.cell);
//   const sw = new Swarm([{ id: 'grid', at: undefined, ...grid }, { id: 'bars', at: said('split'), pair: 'index', ...bars }], { n: 100, lit: (i) => i < 18 });
//   render (every sub-frame): sw.draw(r, out, f.t, { cam });
//   const pile = multiply(ctx, mediaCanvas(bundle), [60, 420, 960, 760], tf, { steps: [{ n: 2, at: s }, { n: 4, at: said('four') }, { n: 60, at: said('sixty') }] });
//   crowd(ctx, mediaCanvas(pet), [60, 700, 960, 640], tf, { n: 20, lit: 5, at: s + 0.2, litAt: said('one'), ink: sw.type(0.9) });
//   const level = fillLevel(ctx, mediaCanvas(tower), [240, 380, 600, 900], 0.6, tf, said('solar'), { color: sw.accent(1) });
//   const bar = barOut(ctx, [600, 220], 1300, 1800, 112, tf, said('launches'), { color: sw.accent(1) });
import { clamp, hash, lerp, mulberry32, EASE } from '../util';
import { TYPE, font, layout } from '../type';
import { markCanvas } from '../legible';
import { logEnter } from '../motionlog';
import { LIN, shade, light } from '../palette';
import { W, H } from '../gl';
import type * as THREE from 'three';
import { Particles, type ParticleSpec, type ParticleLeg } from '../particles';
import type { Cam2D } from './cam2d';
import { swatch, typeColor, type Surface } from './swatch';
import { castShadow } from './shadow';

type P = [number, number];
type Rect = [number, number, number, number];
type RGB = [number, number, number];
type Tone = 'type' | 'accent' | 'dim';

// ---------------------------------------------------------------- the ledger of units

export interface UnitOpts {
  /** Cells (0 draws nothing). */
  count: number;
  /** Columns (default: the biggest cells that fit the rect without a near-empty last row). */
  cols?: number;
  /** When the grid fills in: a diagonal wave over `fillDur` s (default 0.5), each cell growing on EASE.enter over 0.18 s (default: filled). */
  fillAt?: number;
  fillDur?: number;
  /** The share lit in the accent (0..1) and when it lights (in order, over 0.6 s: at a constant rate, as a count is read). */
  share?: number;
  shareAt?: number;
  /** Cell shape (default 'square'). */
  shape?: 'square' | 'dot' | 'person';
  /** "1 = 2,940 people": set under the grid, in mono at 40 px. */
  key?: string;
  /** The key over the grid instead, in the rect's top 58 px (a grid that runs down to the hero's foot keeps its words up). */
  keyAbove?: boolean;
  /** What it is drawn on (default 'ink'). */
  on?: Surface;
}

function person(c: CanvasRenderingContext2D, x: number, y: number, s: number) {
  c.beginPath(); c.arc(x + s / 2, y + s * 0.2, s * 0.17, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.roundRect(x + s * 0.22, y + s * 0.42, s * 0.56, s * 0.56, [s * 0.26, s * 0.26, s * 0.05, s * 0.05]); c.fill();
}

/**
 * The columns for n cells in a w x h rect: the biggest cells, but never a last row that is mostly
 * empty (one cell alone on its row reads as a mistake, not a count).
 */
function gridCols(n: number, w: number, h: number) {
  const ideal = Math.sqrt((n * w) / h);
  let best = Math.max(1, Math.round(ideal)), score = -1;
  for (let cols = Math.max(1, Math.floor(ideal * 0.7)); cols <= Math.max(1, Math.ceil(ideal * 1.3)); cols++) {
    const rows = Math.ceil(n / cols), last = n - (rows - 1) * cols;
    const k = Math.min(w / cols, h / rows) * (last === cols ? 1 : last / cols >= 0.5 ? 0.85 : 0.6);
    if (k > score) { score = k; best = cols; }
  }
  return best;
}

/**
 * Draws the grid in rect [x, y, w, h] as it stands at t: cells fill in a diagonal wave from `fillAt`, then
 * the first `share` of them light in the accent, in order, from `shareAt`; `key` sits under the grid (or over it).
 * Returns the cell pitch (px; 0, drawing nothing, for no cells or an empty rect).
 */
export function drawUnits(c: CanvasRenderingContext2D, [x, y, w, h]: [number, number, number, number], t: number, o: UnitOpts) {
  const n = Number.isFinite(o.count) ? Math.max(0, Math.floor(o.count)) : 0, sw = swatch(o.on ?? 'ink');
  // (a key over the grid takes the rect's top row)
  const over = o.key && o.keyAbove ? 58 : 0;
  y += over; h -= over;
  if (n === 0 || !(w > 0) || !(h > 0)) return 0;
  const cols = Math.max(1, Math.floor(o.cols ?? gridCols(n, w, h)));
  const rows = Math.ceil(n / cols);
  const cell = Math.min(w / cols, h / rows), gap = cell * 0.16, s = cell - gap;
  const lit = Math.round((o.share ?? 0) * n);
  // (the motion log: the wave of cells growing in, then the share lighting in order)
  logEnter('unit', 'build', o.fillAt, (o.fillAt ?? 0) + (o.fillDur ?? 0.5) + 0.18, { n });
  if (lit > 0) logEnter('share', 'build', o.shareAt, (o.shareAt ?? 0) + 0.6, { n: lit });
  const litK = o.shareAt === undefined ? 0 : clamp((t - o.shareAt) / 0.6);
  const fillDur = o.fillDur ?? 0.5;
  c.save();
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols), col = i % cols;
    // the diagonal wave: a cell appears when the wave front reaches it
    const front = (r + col) / Math.max(1, rows + cols - 2);
    const a = o.fillAt === undefined ? 1 : EASE.enter(clamp((t - o.fillAt - front * fillDur) / 0.18));
    if (a <= 0) continue;
    const isLit = i < lit && i / Math.max(1, lit) < litK;
    // (on paper the accent's type colour: the colour the swarm's lit dots take on, so a dot keeps it into the next picture)
    c.fillStyle = isLit ? (o.on === 'bone' ? sw.accentType(1) : sw.accent(1)) : sw.rule(0.65 * a);
    const cx = x + col * cell, cy = y + r * cell, sc = 0.6 + 0.4 * a, d = (s * (1 - sc)) / 2;
    if (o.shape === 'dot') { c.beginPath(); c.arc(cx + s / 2, cy + s / 2, (s / 2) * sc, 0, Math.PI * 2); c.fill(); }
    else if (o.shape === 'person') person(c, cx + d, cy + d, s * sc);
    else c.fillRect(cx + d, cy + d, s * sc, s * sc);
  }
  if (o.key) {
    const fam = TYPE.label, ky = over ? y - over : y + rows * cell + 18;
    c.font = font(fam, 40);
    c.fillStyle = sw.type(0.75);
    c.textBaseline = 'top';
    c.fillText(o.key, x, ky);
    markCanvas(c, { text: o.key, box: [x, ky + 40 * 0.12, x + layout(o.key, fam, 40).width, ky + 40 * 0.86], color: typeColor(o.on, sw.type(0.75)), family: fam, kind: 'label' });
  }
  c.restore();
  return cell;
}

/**
 * Where drawUnits draws each cell, as it stands once filled: the cells' centres in its order (row by row from the
 * top left, so the lit share is the first `share * count`), the cell's drawn size (a dot's diameter) and its pitch.
 * The same layout as drawUnits for the same rect and options (the key's row over the grid taken out with keyAbove):
 * a Swarm built on it takes the grid's own dots on into the next picture.
 */
export function unitSlots([x, y, w, h]: [number, number, number, number], o: Pick<UnitOpts, 'count' | 'cols' | 'key' | 'keyAbove'>) {
  const n = Number.isFinite(o.count) ? Math.max(0, Math.floor(o.count)) : 0, over = o.key && o.keyAbove ? 58 : 0;
  y += over; h -= over;
  if (n === 0 || !(w > 0) || !(h > 0)) return { pts: [] as [number, number][], size: 0, cell: 0 };
  const cols = Math.max(1, Math.floor(o.cols ?? gridCols(n, w, h))), rows = Math.ceil(n / cols);
  const cell = Math.min(w / cols, h / rows), s = cell - cell * 0.16;
  return { pts: Array.from({ length: n }, (_, i) => [x + (i % cols) * cell + s / 2, y + Math.floor(i / cols) * cell + s / 2] as [number, number]), size: s, cell };
}

// ---------------------------------------------------------------- the swarm: counted points flying on
/** A picture the swarm lands as: its slots and the timing of the flight into it. */
export interface SwarmForm {
  id: string;
  /** Its slots in sheet px; with fewer slots than points, the rest go back to the dust (dim). */
  pts: P[];
  /** When it lands: said(w), every point in the 0.15 s before it; undefined (or before the swarm's first frame): it stands from the start. */
  at: number | undefined;
  /** A point's flight, [base, by distance] s: base + by * (its leg / the longest leg) (default [0.9, 1.0]; long gathers can hold a visible half-formed interval). */
  flight?: [number, number];
  /** How far a path bows to one side, a share of its leg (default 0.25; 0 straight). */
  curl?: number;
  /**
   * How points find slots: 'near' (default) along a Hilbert order of where each point was and of the slots, so
   * neighbours stay neighbours and paths seldom cross; 'index', point i to slot i: counted items keep their place in
   * the count (the grid's first share lands in the first bar). A form standing from the start pairs by 'index': its
   * slots are where the points begin.
   */
  pair?: 'near' | 'index';
  /** A dot's diameter here, px (the samplers give their own; default 5). */
  size?: number;
  /** How the dots at rest here look: 'type' (default), 'accent' or 'dim'; or by slot (a figure's glyphs in type, the rest of the count dim beside it). */
  tone?: Tone | ((slot: number) => Tone);
  /** The scene draws this form's picture solid: the dots give way to it once landed (solid()), and break out of it on the way out. */
  solid?: boolean;
  /** When the dot in each slot turns to the accent here (it mixes over 0.18 s; Infinity never): a share lit top to bottom on its word. */
  litAt?: (slot: number) => number;
  /** Each slot's own colour (linear RGB), over its tone: a picture's own pixels (pixelSlots). A dot keeps it into a form without colours. */
  colors?: RGB[];
  /** Dust blown off (dustOf): a dot heading here fades and shrinks to nothing on the way, and one leaving here fades in. */
  fade?: boolean;
}

export interface SwarmOpts {
  /** How many points (each an item: n = the count, or the count over what a point is worth; the particle core draws 10k-200k). */
  n: number;
  seed?: number;
  /** The dust: where the points start before the first form and where spares rest (a rect, sheet px; or points). Default the frame. */
  scatter?: Rect | P[];
  /** How far a point in the dust wanders, px (default 6). */
  drift?: number;
  /** The points in the accent wherever they are (the counted share: drawUnits' first share * count cells). */
  lit?: (i: number) => boolean;
  /** What it is drawn on (default 'ink'): the type colour of its dots. */
  on?: Surface;
}

/** One point's leg into a form: from its last place to its slot (-1: the dust), its start and length in s, its bow. */
interface Leg { slot: number; s: number; f: number; curl: number }

const DUST_ALPHA = 0.32;
/** A dot's turn to the accent (litAt), s. */
const LIGHT = 0.18;
/** A flight's trail (awesome-ai-motion's particle-assemble): a dot moving past TRAIL_PX a frame leaves a faint stroke back along its last frame. */
const TRAIL_PX = 6;
const TRAIL_ALPHA = 0.22;
/** The window every point of a form lands in, ending on its word. */
const LAND = 0.15;
const SOLID_IN = 0.15;
const SOLID_OUT = 0.1;

// ---------------------------------------------------------------- order

/**
 * A point's place on a Hilbert curve of order 10 over the unit square (neighbours on the curve are neighbours in the square).
 * @internal
 */
export function hilbert(u: number, v: number, order = 10) {
  const n = 1 << order;
  let x = Math.min(n - 1, Math.max(0, Math.floor(u * n))), y = Math.min(n - 1, Math.max(0, Math.floor(v * n))), d = 0;
  for (let s = n >> 1; s > 0; s >>= 1) {
    const rx = (x & s) > 0 ? 1 : 0, ry = (y & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    // (rotate the quadrant so the curve is continuous)
    if (ry === 0) { if (rx === 1) { x = n - 1 - x; y = n - 1 - y; } const tmp = x; x = y; y = tmp; }
  }
  return d;
}

/** The points' box [x0, y0, x1, y1], in a loop (a spread over 200k points overflows the stack). */
function extent(pts: P[]): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return [x0, y0, x1, y1];
}

/** Indices of pts in Hilbert order over their own box (ties by index, so the order is stable). */
function hilbertOrder(pts: P[]): number[] {
  const [x0, y0, x1, y1] = extent(pts), s = Math.max(1e-6, x1 - x0, y1 - y0);
  const key = pts.map(([x, y]) => hilbert((x - x0) / s, (y - y0) / s));
  return pts.map((_, i) => i).sort((a, b) => key[a]! - key[b]! || a - b);
}

// ---------------------------------------------------------------- the swarm

/** n points flying from form to form: built once (every leg planned in the constructor), a pure function of t after. */
export class Swarm {
  readonly n: number;
  private dust: P[];
  private ph: Float64Array;
  private legs: Leg[][] = [];
  /** Each form's first departure and last landing. */
  private span: { from: number; land: number }[] = [];
  /** The points themselves, on the GPU particle core (particles.ts): Swarm is its counted-dots preset. */
  readonly points: Particles;

  constructor(readonly forms: SwarmForm[], readonly o: SwarmOpts) {
    const n = (this.n = Math.max(0, Math.floor(o.n)));
    const rnd = mulberry32((o.seed ?? 1) * 7919 + 13);
    // (an empty list of points would leave every point at undefined: the frame instead)
    const sc = o.scatter?.length ? o.scatter : [0, 0, W, H];
    // the dust: seeded through the rect (a jittered grid, so it fills evenly), or the points given
    this.dust = Array.isArray(sc[0]) ? Array.from({ length: n }, (_, i) => (sc as P[])[i % sc.length]!) : jittered(sc as Rect, n, rnd);
    this.ph = Float64Array.from({ length: n }, () => rnd() * Math.PI * 2);
    let prev: P[] = this.dust.slice(), prevLand = new Float64Array(n).fill(-Infinity);
    for (const f of forms) {
      const m = Math.min(f.pts.length, n), slot = new Int32Array(n).fill(-1);
      if ((f.pair ?? (f.at === undefined ? 'index' : 'near')) === 'index') for (let i = 0; i < m; i++) slot[i] = i;
      else {
        // m of the n points take the slots: picked evenly along the points' Hilbert order (the spares spread
        // through the swarm, never one corner), paired rank for rank with the slots' Hilbert order
        const from = hilbertOrder(prev), to = hilbertOrder(f.pts.slice(0, m));
        for (let j = 0; j < m; j++) slot[from[Math.floor(((j + 0.5) * n) / m)]!] = to[j]!;
      }
      const target = (i: number): P => (slot[i]! >= 0 ? f.pts[slot[i]!]! : this.dust[i]!);
      const d = Array.from({ length: n }, (_, i) => Math.hypot(target(i)[0] - prev[i]![0], target(i)[1] - prev[i]![1]));
      const dmax = d.reduce((a, v) => Math.max(a, v), 1e-6), [base, by] = f.flight ?? [0.9, 1.0];
      const legs: Leg[] = [];
      let from = Infinity, miss = 0;
      const lateUntimed = f.at === undefined && this.span.length > 0;
      if (lateUntimed) console.warn(`Swarm: untimed form '${f.id}' follows another form; its flight starts after the previous form lands`);
      for (let i = 0; i < n; i++) {
        const fl = base + by * (d[i]! / dmax), seed = o.seed ?? 1, leg = this.legs.length;
        // every point lands in the window before the word, the farthest leaving first
        let s = lateUntimed ? prevLand[i]! + 0.05 : f.at === undefined ? -Infinity : f.at - fl - LAND * hash(i, seed, leg, 31);
        let fly = lateUntimed ? 0.25 : fl;
        // (never before it has landed in the last form: a late one leaves on landing, its flight cut to keep the word)
        if (s < prevLand[i]! + 0.05 && f.at !== undefined) { s = prevLand[i]! + 0.05; fly = Math.max(0.25, Math.min(fl, f.at - s)); miss = Math.max(miss, s + fly - f.at); }
        legs.push({ slot: slot[i]!, s, f: fly, curl: (hash(i, seed, leg, 57) - 0.5) * 2 * (f.curl ?? 0.25) });
        from = Math.min(from, s);
      }
      if (miss > 0.02) console.warn(`Swarm: form '${f.id}' cannot land by its time ${f.at!.toFixed(2)} s: the previous form lands too late (or the flight needs more than 0.25 s), so the last point lands ${miss.toFixed(2)} s after it`);
      this.legs.push(legs);
      this.span.push({ from, land: f.at === undefined && !lateUntimed ? -Infinity : legs.reduce((a, l) => Math.max(a, l.s + l.f), -Infinity) });
      prev = Array.from({ length: n }, (_, i) => target(i));
      prevLand = Float64Array.from(legs, (l) => (f.at === undefined && !lateUntimed ? -Infinity : l.s + l.f));
    }
    // the plan handed to the particle core: the dust each point's free rest (wandering), each form a leg into its slot
    const dark = (o.on ?? 'ink') !== 'bone', size0 = forms[0]?.size ?? 5, lit = (i: number) => !!o.lit?.(i);
    this.points = new Particles(Array.from({ length: n }, (_, i): ParticleSpec => {
      // (the dust's dots vary in size, as loose points do; a form's are its lattice's)
      const dust = { size: size0 * (0.45 + 0.75 * hash(i, 71)), alpha: DUST_ALPHA, color: null, litAt: lit(i) ? -Infinity : Infinity };
      return {
        p0: [...this.dust[i]!, 0], phase: this.ph[i]!, look: dust,
        legs: forms.map((f, k): ParticleLeg => {
          const L = this.legs[k]![i]!;
          if (L.slot < 0) return { ...dust, to: null, at: L.s, dur: L.f, curl: L.curl };
          const tone = typeof f.tone === 'function' ? f.tone(L.slot) : f.tone, col = f.colors?.[L.slot] ?? null;
          return {
            to: [...f.pts[L.slot]!, 0], at: L.s, dur: L.f, curl: L.curl, size: f.size ?? 5, alpha: tone === 'dim' ? DUST_ALPHA : 1, color: col, fade: !!f.fade,
            litAt: lit(i) || tone === 'accent' ? -Infinity : f.litAt ? f.litAt(L.slot) : Infinity,
          };
        }),
      };
    }), {
      blend: 'normal', ink: dark ? LIN.bone : LIN.ink, accent: dark ? LIN.signal : LIN.blood, light: LIGHT, forces: { wander: o.drift ?? 6 },
      // (a landed dot on a light ground holds still: 6% less ink there lets the paper's light through as a grey dot)
      shimmer: [dark ? 0.06 : 0, 0.2], trail: { dt: 1 / 30, alpha: TRAIL_ALPHA, min: TRAIL_PX },
    });
  }

  /** Point i at t, sheet px: in its rest, or on its leg (EASE.move, bowed), pure in t (the particle core's own sums). */
  pos(i: number, t: number): P {
    const [x, y] = this.points.state(i, t).p;
    return [x, y];
  }

  /** The form the swarm is at or heading to at t, and the share of its slots landed (0..1); null in the dust. */
  at(t: number): { form: string; k: number } | null {
    let k = -1;
    for (let j = 0; j < this.span.length; j++) if (t >= this.span[j]!.from) k = j;
    if (k < 0) return null;
    const legs = this.legs[k]!, taking = legs.filter((l) => l.slot >= 0);
    return { form: this.forms[k]!.id, k: taking.length ? taking.filter((l) => t >= l.s + l.f).length / taking.length : 1 };
  }

  /**
   * How solid form `id` stands at t (0..1), for a form the scene draws solid: in over 0.15 s once its last point has
   * landed, out over the 0.1 s before its first point leaves for the next form; the dots at rest there give way to it.
   */
  solid(t: number, id: string) {
    const k = this.forms.findIndex((f) => f.id === id);
    if (k < 0) return 0;
    const land = this.span[k]!.land, next = this.span[k + 1]?.from ?? Infinity;
    const up = land === -Infinity ? 1 : EASE.enter(clamp((t - land) / SOLID_IN));
    return up * (1 - clamp((t - (next - SOLID_OUT)) / SOLID_OUT));
  }

  /**
   * Draws every point at t into `out` on the GPU (call it on every sub-frame: a flight streaks as the export averages
   * them), after the ground and before the Canvas2D layer: a dot each, `size` its form's (scaled by `scale`), in the
   * type colour, the accent for the `lit` points, an 'accent' form's and a slot past its form's `litAt`, dim in the
   * dust (each dust dot its own size); at rest only its opacity shimmers (+-6% on a dark ground, none on a light one;
   * the dust's +-20%); a dot at a flight's speed peak leaves a faint trail back along its last frame. `cam` maps sheet
   * px to the screen.
   */
  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget | null, t: number, o: { cam?: Cam2D; alpha?: number; scale?: number } = {}) {
    // (the motion log: each form's flight, from the first departure to the last landing)
    this.forms.forEach((f, k) => { if (f.at !== undefined) logEnter(f.id, 'move', this.span[k]!.from, this.span[k]!.land, { via: 'swarm', n: Math.min(this.n, f.pts.length) }); });
    this.forms.forEach((f, k) => { this.points.solid[k] = f.solid ? this.solid(t, f.id) : 0; });
    this.points.render(renderer, out, t, { cam: o.cam, opacity: o.alpha, scale: o.scale });
  }

  /** Frees the swarm's GPU data. */
  dispose() { this.points.dispose(); }

  /** Form `id`'s place on screen at t (its slots' centre and box, through `cam`): for a cut out of the formed shape (a carry, an iris). */
  anchor(t: number, id: string, cam?: Cam2D): { at: P; box: Rect } | null {
    const f = this.forms.find((x) => x.id === id);
    if (!f || !f.pts.length) return null;
    const [x0, y0, x1, y1] = extent(f.pts.map((p) => (cam ? cam.toScreen(t, p) : p)));
    return { at: [(x0 + x1) / 2, (y0 + y1) / 2], box: [x0, y0, x1 - x0, y1 - y0] };
  }
}

/** n points through a rect on a jittered grid (each in its own cell, shuffled so point order is not the grid's). */
function jittered([x, y, w, h]: Rect, n: number, rnd: () => number): P[] {
  const cols = Math.max(1, Math.round(Math.sqrt((n * w) / Math.max(1, h)))), rows = Math.ceil(n / cols), cw = w / cols, chh = h / rows;
  const out: P[] = [];
  for (let i = 0; i < rows * cols; i++) out.push([x + ((i % cols) + rnd()) * cw, y + (Math.floor(i / cols) + rnd()) * chh]);
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j]!, out[i]!]; }
  return out.slice(0, n);
}

// ---------------------------------------------------------------- slots

/**
 * Counted dots stacked as bars: each bar's n dots in rows of floor(w / pitch) from its foot at `base` (sheet y) up,
 * so every row holds the same number of dots and a bar's height is true to its count. Slots run bar by bar, row by
 * row (with pair 'index', a grid's first share lands in the first bar). Returns the slots, the dot size (0.84 of the
 * pitch, as drawUnits' cells) and each bar's top (for its figure and label).
 */
export function swarmBars(bars: { x: number; w: number; n: number }[], base: number, pitch: number) {
  if (!(pitch > 0) || !Number.isFinite(pitch)) throw new Error('swarmBars: pitch must be positive and finite');
  const pts: P[] = [], tops: number[] = [];
  for (const b of bars) {
    const across = Math.max(1, Math.floor(b.w / pitch)), x0 = b.x + (b.w - across * pitch) / 2 + pitch / 2;
    for (let i = 0; i < b.n; i++) pts.push([x0 + (i % across) * pitch, base - pitch / 2 - Math.floor(i / across) * pitch]);
    tops.push(base - Math.ceil(b.n / across) * pitch);
  }
  return { pts, size: pitch * 0.84, tops };
}

/**
 * Counted dots gathered on places (a map's cities, a chart's points): each place's n dots packed as a sunflower round
 * it (the golden angle, pitch apart), so a cluster's area is true to its count. Slots run place by place.
 */
export function swarmAt(places: { at: P; n: number }[], pitch: number) {
  const pts: P[] = [], golden = Math.PI * (3 - Math.sqrt(5));
  for (const p of places) for (let k = 0; k < p.n; k++) {
    const r = pitch * 0.55 * Math.sqrt(k + 0.5), a = k * golden;
    pts.push([p.at[0] + Math.cos(a) * r, p.at[1] + Math.sin(a) * r]);
  }
  return { pts, size: pitch * 0.84 };
}


// ---------------------------------------------------------------- numbers as objects
// Each is the counted thing itself at a scale a person feels, landing with weight: a copy falls (accelerating, never
// floating in), lands on its contact shadow and settles in a squash, no bounce.

/** A copy's fall onto its slot: its height above it (in its own heights), its fade in, and its squash after landing (scaleY, at the foot). */
const FALL = 0.22, SQUASH = 0.14;
function fallOf(t: number, t0: number) {
  const u = clamp((t - t0) / FALL), after = t - t0 - FALL;
  const squash = after > 0 && after < SQUASH ? 0.07 * Math.sin(Math.PI * (after / SQUASH)) : 0;
  return { u, lift: 0.55 * (1 - u * u), alpha: clamp(u / 0.25), sy: 1 - squash, sx: 1 + squash * 0.5 };
}

/** Draws a copy with its foot at (x, foot), w x h, as it falls (fallOf), on its contact shadow (lower as it lands). `filter` its CSS filter (a row's depth). */
function dropCopy(c: CanvasRenderingContext2D, img: CanvasImageSource, x: number, foot: number, w: number, h: number, f: ReturnType<typeof fallOf>, o: { shadow?: boolean; filter?: string; rot?: number } = {}) {
  const ww = w * f.sx, hh = h * f.sy, top = foot - hh - f.lift * h;
  c.save();
  c.globalAlpha *= f.alpha;
  // (a copy lying where it fell turns about its own foot)
  if (o.rot) { c.translate(x, foot); c.rotate(o.rot); c.translate(-x, -foot); }
  if (o.shadow !== false) castShadow(c, () => c.drawImage(img, x - ww / 2, foot - hh, ww, hh), { height: 0.15 + f.lift * 2 });
  if (o.filter) c.filter = o.filter;
  c.drawImage(img, x - ww / 2, top, ww, hh);
  c.restore();
}

export interface MultiplyStep {
  /** Copies standing from `at` on (each step more than the last). */
  n: number;
  /** said(w): when the new copies drop in and the camera pulls back to hold them; undefined stands from the start. */
  at: number | undefined;
}

export interface MultiplyOpts {
  steps: MultiplyStep[];
  /** The camera's pull back to each new count, s (default 0.7, on EASE.move in log zoom). */
  dur?: number;
  /** Copies across a row, a share of a copy's width (default 0.86: they overlap); how far a row behind rises and a layer stacks, shares of its height (0.34, 0.2). */
  pitch?: number;
  rise?: number;
  lift?: number;
  /** A soft contact shadow under each copy (default true). */
  shadow?: boolean;
  /** Each row behind stands this share of the one in front's size (default 0.9: the heap recedes on its floor). */
  depth?: number;
  /** Where the heap sits in its rect's height: 0 its top on the rect's top, 0.5 centred (default), 1 its foot on the foot. */
  valign?: number;
}

/**
 * The slots of a heap of n copies, front and centre first: rows back to front (each row behind `rise` copy heights
 * up, every other one shifted half a copy) and layers stacked `lift` heights up the middle, so the heap mounds like
 * the gold's cash pile. x in copy widths, y in copy heights (0 the front row's foot layer). The row width is the one
 * whose heap comes nearest `aspect` (its box's width over height in px, a copy `ar` = its height over width).
 */
export function heapSlots(n: number, o: { pitch?: number; rise?: number; lift?: number; aspect?: number; ar?: number } = {}) {
  const pitch = o.pitch ?? 0.86, rise = o.rise ?? 0.34, lift = o.lift ?? 0.2, ar = o.ar ?? 0.6, N = Math.max(0, Math.floor(n));
  const heap = (C: number) => {
    const L = Math.max(1, Math.round(Math.sqrt(N) / 3)), R = Math.ceil(N / (C * L)) + 2, all: { x: number; y: number; r: number; l: number; key: number }[] = [];
    for (let r = 0; r < R; r++) for (let l = 0; l < L; l++) for (let k = 0; k < C; k++) {
      const x = (k - (C - 1) / 2 + (r % 2 ? 0.5 : 0)) * pitch;
      all.push({ x, y: -r * rise - l * lift, r, l, key: r * 0.9 + Math.abs(x) + l * 1.4 + k * 1e-6 });
    }
    return all.sort((p, q) => p.key - q.key).slice(0, N);
  };
  if (!o.aspect || N < 3) return heap(2);
  // (an even row width: the first two copies stand side by side at the centre, never one alone off it)
  let best = heap(2), err = Infinity;
  for (let C = 2; C <= 24; C += 2) {
    const h = heap(C), xs = h.map((q) => q.x), ys = h.map((q) => q.y);
    const w = Math.max(...xs) - Math.min(...xs) + 1, hh = (Math.max(...ys) - Math.min(...ys) + 1) * ar, e = Math.abs(Math.log(w / hh / o.aspect));
    if (e < err) { err = e; best = h; }
  }
  return best;
}

/**
 * A cut-out (`img`: mediaCanvas of a transparent PNG) multiplying as the camera pulls back, in `rect` (screen px):
 * each step's new copies fall in over 0.35 s (staggered, back rows first), each landing on its contact shadow and
 * settling, while the camera retreats in log zoom so every copy standing fits the rect (a few framed close, run past
 * its sides by 1.2 / n). The heap stands on a floor in perspective: each row behind smaller (`depth`), higher and a
 * little darker, out of the light; from 16 copies on, a few of the last step's lie fallen in front of it, nearer and
 * larger, turned where they dropped (still counted). Returns how many copies have landed (the count the figure says),
 * the box they stand in now (where the figure rides) and when the last one lands.
 */
export function multiply(c: CanvasRenderingContext2D, img: { width: number; height: number } & CanvasImageSource, [rx, ry, rw, rh]: Rect, t: number, o: MultiplyOpts) {
  const steps = o.steps.filter((s) => s.n > 0), dur = o.dur ?? 0.7, ar = img.height / Math.max(1, img.width);
  if (!steps.length) return { n: 0, box: [rx, ry, rx, ry] as Rect, last: undefined };
  const N = Math.max(...steps.map((s) => s.n)), D = o.depth ?? 0.9, rise = o.rise ?? 0.34, lift = o.lift ?? 0.2;
  // (the loose ones are the last step's own copies, so the heap before it stands whole)
  const loose = N >= 16 ? Math.max(0, Math.min(4, Math.round(N / 12), N - (steps.length > 1 ? steps[steps.length - 2]!.n : 0))) : 0;
  const slots: { x: number; y: number; r: number; l: number; s?: number; rot?: number }[] = heapSlots(N - loose, { ...o, aspect: rw / Math.max(1, rh), ar });
  const front = Math.max(0.5, ...slots.filter((q) => q.r === 0).map((q) => Math.abs(q.x)));
  for (let i = 0; i < loose; i++) {
    const a = hash(i * 5.1 + 1.7), b = hash(i * 2.3 + 0.4), d = hash(i * 9.7 + 3.1);
    slots.push({ x: (((i + 0.5) / loose) * 2 - 1 + (a - 0.5) * 0.5) * front * 0.8, y: (0.3 + 0.3 * b) / ar, r: -1, l: 0, s: 0.98 + 0.06 * b, rot: (d - 0.5) * 1.4 });
  }
  // a slot on the floor: its centre in copy units and its scale (a row behind D^r the size, risen by the rows before it)
  const proj = (q: (typeof slots)[number]) => {
    if (q.r < 0) return { x: q.x, y: q.y, s: q.s! };
    const s = D ** q.r;
    return { x: q.x * s, y: (-rise * (1 - s)) / (1 - D) - q.l * lift * s, s };
  };
  steps.forEach((s, i) => { if (s.at !== undefined && i) logEnter('copies', 'pop', s.at, s.at + 0.35 + FALL, { n: s.n }); });
  if (steps.length > 1) logEnter('pull back', 'scale', steps[1]!.at, (steps[steps.length - 1]!.at ?? 0) + dur, { via: 'multiply' });
  // the camera for a count: a copy's width (px) and the heap's centre (copy units) so n copies fill the rect
  const va = clamp(o.valign ?? 0.5);
  const fit = (n: number) => {
    const s = slots.slice(0, n).map(proj);
    const x0 = Math.min(...s.map((q) => q.x - q.s / 2)), x1 = Math.max(...s.map((q) => q.x + q.s / 2));
    const y0 = Math.min(...s.map((q) => (q.y - q.s / 2) * ar)), y1 = Math.max(...s.map((q) => (q.y + q.s / 2) * ar));
    // (a few copies are framed close, cropped by the frame's sides as a camera near them would; the full heap fits)
    const over = 1 + 1.2 / Math.max(1, n), k = Math.min((over * rw) / (x1 - x0), rh / (y1 - y0));
    // (the heap's `va` point on the rect's: a heap shorter than its rect sits at its top, middle or foot)
    return { k, cx: (x0 + x1) / 2, cy: lerp(y0, y1, va) };
  };
  let j = 0;
  while (j + 1 < steps.length && (steps[j + 1]!.at ?? -Infinity) <= t) j++;
  const now = fit(steps[j]!.n), was = j ? fit(steps[j - 1]!.n) : now, e = j ? EASE.move(clamp((t - steps[j]!.at!) / dur)) : 1;
  const k = Math.exp(lerp(Math.log(was.k), Math.log(now.k), e)), cx = lerp(was.cx, now.cx, e), cy = lerp(was.cy, now.cy, e);
  const at = (q: { x: number; y: number }): P => [rx + rw / 2 + (q.x - cx) * k, ry + va * rh + (q.y * ar - cy) * k];
  // each copy's landing: its step's start, staggered across the copies that step adds
  const shown: { q: (typeof slots)[number]; f: ReturnType<typeof fallOf> }[] = [];
  let landed = 0, last: number | undefined;
  steps.forEach((s, i) => {
    const prev = i ? steps[i - 1]!.n : 0;
    for (let m = prev; m < s.n; m++) {
      const t0 = s.at === undefined ? -Infinity : s.at + (0.35 * (m - prev)) / Math.max(1, s.n - prev);
      if (Number.isFinite(t0)) last = Math.max(last ?? -Infinity, t0 + FALL);
      if (t < t0) continue;
      const f = Number.isFinite(t0) ? fallOf(t, t0) : fallOf(1, 0);
      if (f.u >= 1) landed++;
      shown.push({ q: slots[m]!, f });
    }
  });
  shown.sort((a, b) => b.q.r - a.q.r || a.q.l - b.q.l || a.q.x - b.q.x);
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  for (const s of shown) {
    const p = proj(s.q), [x, y] = at(p), w = k * p.s, h = k * ar * p.s, foot = y + h / 2;
    dropCopy(c, img, x, foot, w, h, s.f, { shadow: o.shadow, rot: s.q.rot, filter: s.q.r > 0 ? `brightness(${(1 - 0.045 * Math.min(s.q.r, 6)).toFixed(3)})` : undefined });
    bx0 = Math.min(bx0, x - w / 2); bx1 = Math.max(bx1, x + w / 2); by0 = Math.min(by0, foot - h); by1 = Math.max(by1, foot);
  }
  return { n: landed, box: (shown.length ? [bx0, by0, bx1, by1] : [rx, ry, rx, ry]) as Rect, last };
}

export interface CrowdOpts {
  /** Copies in the crowd (the whole: each one 1/n of it). */
  n: number;
  /** How many of them are the share (lit: the picture in its own colours; the rest drain to `ink` on `litAt`). */
  lit: number;
  /** said(w): the copies fall in, back rows first, over 0.6 s; undefined stands from the start. */
  at?: number;
  /** said(w): the rest drain to silhouettes in a sweep over 0.45 s; undefined never. */
  litAt?: number;
  /** The silhouettes' colour (CSS). */
  ink: string;
  /** Copies across the front row (default: the count whose crowd comes nearest the rect's shape). */
  cols?: number;
  /** Which copies are lit when more than 2 are (1 or 2 stand in front as the crowd's heroes): seeded spread through the crowd (default 3). */
  seed?: number;
  shadow?: boolean;
}

const silhouettes = new WeakMap<object, Map<string, HTMLCanvasElement>>();
/** `img` drained to `ink` inside its own alpha, a little of its own detail (fur, folds, edges) kept under it; cached per picture and colour. */
function silhouette(img: { width: number; height: number } & CanvasImageSource, ink: string) {
  let m = silhouettes.get(img);
  if (!m) silhouettes.set(img, (m = new Map()));
  let s = m.get(ink);
  if (!s) {
    s = document.createElement('canvas'); s.width = img.width; s.height = img.height;
    const g = s.getContext('2d')!;
    g.filter = 'grayscale(1) contrast(1.4)'; g.drawImage(img, 0, 0); g.filter = 'none';
    // (never a flat fill: a flat shape reads as clip art; a quarter of its own grey under the ink reads as the thing in shadow)
    g.globalCompositeOperation = 'source-atop'; g.globalAlpha = 0.74; g.fillStyle = ink; g.fillRect(0, 0, s.width, s.height);
    m.set(ink, s);
  }
  return s;
}

/**
 * A crowd of one real cut-out standing in rows that recede into the light (each row behind 0.82 of the one before),
 * filling `rect`: `n` copies, the whole; `lit` of them stay in their own colours when the rest drain to `ink` on
 * `litAt`, keeping a little of their own detail (gold-counter-one-lit: one among many). One or two lit are the
 * crowd's heroes: they stand in front at up to 1.5 times a front copy, centred, the dark rows behind and round them;
 * more are spread through it by `seed`. Returns which copies are lit and the box of the crowd.
 */
export function crowd(c: CanvasRenderingContext2D, img: { width: number; height: number } & CanvasImageSource, [rx, ry, rw, rh]: Rect, t: number, o: CrowdOpts) {
  const n = Math.max(1, Math.floor(o.n)), lit = clamp(Math.round(o.lit), 0, n), ar = img.height / Math.max(1, img.width);
  const DEPTH = 0.82, PITCH = 0.94, HERO = 1.5;
  // (rows of `C` from the front back, the front row as wide as the room; each row behind risen so the crowd fills the
  // room's height, between 0.3 of a copy (a packed crowd) and 1 (rows apart): a row's foot and scale in front-copy heights)
  const rowsOf = (C: number) => {
    const R = Math.ceil(n / C), k = rw / (C * PITCH + (1 - PITCH)), sum = Array.from({ length: R - 1 }, (_, r) => DEPTH ** r).reduce((a, b) => a + b, 0);
    const rise = R > 1 ? clamp((rh / (k * ar) - DEPTH ** (R - 1)) / sum, 0.3, 1) : 0, rows: { foot: number; s: number }[] = [];
    let foot = 0;
    for (let r = 0; r < R; r++) { const s = DEPTH ** r; rows.push({ foot, s }); foot -= s * rise; }
    const tall = -Math.min(...rows.map((q) => q.foot - q.s)) * ar;
    return { C, R, rows, k: Math.min(k, rh / tall) };
  };
  // (the largest copies whose crowd fits, at most six rows deep: past that the back rows are specks)
  let L = rowsOf(o.cols ?? Math.ceil(n / 6));
  if (!o.cols) for (let C = Math.ceil(n / 6) + 1; C <= n; C++) { const x = rowsOf(C); if (x.k > L.k) L = x; }
  const { C, rows, k } = L, w = k, h = k * ar, seed = o.seed ?? 3;
  // each copy's place: its row's line, nudged by its own seeded amount, so the crowd stands as a herd, never a grid
  const at = Array.from({ length: n }, (_, i) => {
    const r = Math.floor(i / C), q = i % C, { foot, s } = rows[r]!, inRow = Math.min(C, n - r * C), rowW = (inRow - 1) * PITCH * s * w;
    const jx = hash(i * 7.31 + seed) - 0.5, jy = hash(i * 3.17 + seed * 11) - 0.5;
    return { r, q, s, x: rx + rw / 2 - rowW / 2 + q * PITCH * s * w + (r % 2 ? 0.125 : -0.125) * PITCH * s * w + jx * 0.3 * s * w, fy: ry + rh + foot * h + jy * 0.3 * s * h };
  });
  // the heroes (1 or 2 lit): the front row's copies nearest its middle, drawn toward it, grown in place and stepped
  // forward, so the dark crowd stands behind and round them (never cut by the rect's sides)
  const heroes = lit > 0 && lit <= 2 && Math.min(C, n) > lit ? lit : 0, mid = rx + rw / 2;
  const hs = Math.min(HERO, (rh * 0.55) / h, (rw * 0.8) / (w * (heroes || 1)));
  const heroIds = at.slice(0, Math.min(C, n)).map((p, i) => i).sort((a, b) => Math.abs(at[a]!.x - mid) - Math.abs(at[b]!.x - mid)).slice(0, heroes).sort((a, b) => a - b);
  heroIds.forEach((i, j) => { const p = at[i]!; p.r = -1; p.s *= hs; p.x = mid + (j - (heroes - 1) / 2) * p.s * w * 0.9; p.fy = Math.min(ry + rh, p.fy + 0.06 * h); });
  // (more lit: a seeded pick spread through the crowd, nearer copies likelier, never one the room's sides cut)
  const rnd = mulberry32(seed), keyOf = at.map((p) => rnd() * (1 + p.r) + (p.x - (p.s * w) / 2 < rx || p.x + (p.s * w) / 2 > rx + rw ? 1e3 : 0));
  const isLit = new Set(heroes ? heroIds : at.map((_, i) => i).sort((a, b) => keyOf[a]! - keyOf[b]!).slice(0, lit));
  if (o.at !== undefined) logEnter('crowd', 'pop', o.at, o.at + 0.6 + FALL, { n });
  if (o.litAt !== undefined) logEnter('crowd', 'build', o.litAt, o.litAt + 0.45, { lit });
  const sil = silhouette(img, o.ink);
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  // back rows first, each falling in a little before the row in front of it, the heroes last
  const order: number[] = [];
  for (let i = n - 1 - ((n - 1) % C); i >= 0; i -= C) for (let i2 = i; i2 < Math.min(n, i + C); i2++) if (!heroIds.includes(i2)) order.push(i2);
  order.push(...heroIds);
  for (const i2 of order) {
    const { r, q, s, x, fy } = at[i2]!;
    const t0 = o.at === undefined ? -Infinity : o.at + (r < 0 ? 0.6 + 0.1 * heroIds.indexOf(i2) : 0.42 * ((rows.length - 1 - r) / Math.max(1, rows.length - 1)) + 0.18 * (q / Math.max(1, C - 1)));
    if (t < t0) continue;
    const f = Number.isFinite(t0) ? fallOf(t, t0) : fallOf(1, 0);
    dropCopy(c, img, x, fy, w * s, h * s, f, { shadow: o.shadow, filter: r > 0 ? `brightness(${(1 - 0.05 * Math.min(r, 6)).toFixed(3)})` : undefined });
    // the rest drain to silhouettes on their word, in a sweep across the crowd
    const d = isLit.has(i2) || o.litAt === undefined ? 0 : EASE.enter(clamp((t - o.litAt - 0.25 * (i2 / n)) / 0.2));
    if (d > 0) { c.save(); c.globalAlpha *= d * f.alpha; c.drawImage(sil, x - (w * s * f.sx) / 2, fy - h * s * f.sy - f.lift * h * s, w * s * f.sx, h * s * f.sy); c.restore(); }
    bx0 = Math.min(bx0, x - (w * s) / 2); bx1 = Math.max(bx1, x + (w * s) / 2); by0 = Math.min(by0, fy - h * s); by1 = Math.max(by1, fy);
  }
  return { lit: [...isLit].sort((a, b) => a - b), box: [bx0, by0, bx1, by1] as Rect };
}

const rowsCache = new WeakMap<object, { key: string; rows: Float64Array }>();
/**
 * Each `step` px row's share of a picture's opaque area at `w` x `h` (its alpha over 0.5), bottom row first: a
 * container's capacity by height, so a fill to 60% covers 60% of what the viewer sees of it.
 */
export function alphaRows(mask: { width: number; height: number } & CanvasImageSource, w: number, h: number, step = 4) {
  const key = `${Math.round(w)}x${Math.round(h)}@${step}`, hit = rowsCache.get(mask);
  if (hit?.key === key) return hit.rows;
  const cw = Math.max(1, Math.round(w / step)), ch = Math.max(1, Math.round(h / step));
  const g = document.createElement('canvas'); g.width = cw; g.height = ch;
  const x = g.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(mask, 0, 0, cw, ch);
  const a = x.getImageData(0, 0, cw, ch).data, rows = new Float64Array(ch);
  let total = 0;
  for (let j = 0; j < ch; j++) {
    for (let i = 0; i < cw; i++) if (a[((ch - 1 - j) * cw + i) * 4 + 3]! > 127) rows[j]!++;
    total += rows[j]!;
  }
  for (let j = 0; j < ch; j++) rows[j] = total ? rows[j]! / total : 0;
  rowsCache.set(mask, { key, rows });
  return rows;
}

const shareSaid = new Set<string>();
/** A share is a fraction (0..1 of its whole): a 60 meant as 60% would draw a full tank, said once, never silently clamped. */
function shareWarn(what: string, share: number) {
  if (share <= 1 + 1e-9 && share >= 0 || shareSaid.has(`${what} ${share}`)) return;
  shareSaid.add(`${what} ${share}`);
  console.warn(`count: ${what} ${share} is not a fraction (0..1; 60% is 0.6): it is drawn clamped`);
}
/** The y (screen px) the level stands at when a picture in `box` is filled to `share` of its opaque AREA from its foot (rows: alphaRows). */
export function levelAt(rows: Float64Array, box: Rect, share: number) {
  const s = clamp(share), step = box[3] / Math.max(1, rows.length);
  let acc = 0;
  for (let j = 0; j < rows.length; j++) {
    if (acc + rows[j]! >= s) return box[1] + box[3] - (j + (rows[j]! > 0 ? (s - acc) / rows[j]! : 0)) * step;
    acc += rows[j]!;
  }
  return box[1];
}

const fillCanvas = new WeakMap<object, HTMLCanvasElement>();
/**
 * The thing itself filling to its share (gold-metaphor-object-per-sentence's pitcher): a real cut-out (`mask`,
 * its alpha the container) stands drained (its own material, grey and dark), and from `at` it fills from its foot to
 * `share` of its AREA over `dur` s (default 1.2, EASE.enterSoft), the filled part in its own colours glazed with
 * `color`, a lit surface rocking 8 px and settling; it stands on its contact shadow. Returns the level now (screen
 * y: the figure rides it) and the share it stands at.
 */
export function fillLevel(c: CanvasRenderingContext2D, mask: { width: number; height: number } & CanvasImageSource, box: Rect, share: number, t: number, at: number | undefined, o: { color: string; surface?: string; dur?: number; from?: number; shadow?: boolean }) {
  shareWarn('fill share', share);
  const dur = o.dur ?? 1.2, k = at === undefined ? 1 : EASE.enterSoft(clamp((t - at) / dur)), s = lerp(o.from ?? 0, share, k);
  logEnter('fill', 'build', at, (at ?? 0) + dur, { share });
  const [x, y0, w, h] = box, rows = alphaRows(mask, w, h), y = levelAt(rows, box, s);
  const rock = 8 * Math.exp(-Math.max(0, t - (at ?? -Infinity) - dur) * 2.5) * (at !== undefined && t >= at ? 1 : 0);
  const wave = (xx: number) => y - y0 + Math.sin(xx * 0.016 + t * 6) * rock;
  let g = fillCanvas.get(mask);
  if (!g) fillCanvas.set(mask, (g = document.createElement('canvas')));
  if (g.width !== Math.ceil(w) || g.height !== Math.ceil(h)) { g.width = Math.ceil(w); g.height = Math.ceil(h); }
  const x2 = g.getContext('2d')!, ww = g.width, hh = g.height;
  x2.save();
  x2.clearRect(0, 0, ww, hh);
  // drained: the thing's own material, grey and in shadow
  x2.filter = 'grayscale(1) brightness(0.62) contrast(1.15)';
  x2.drawImage(mask, 0, 0, ww, hh);
  x2.filter = 'none';
  if (s > 0) {
    const under = new Path2D();
    under.moveTo(0, hh);
    for (let xx = 0; xx <= ww + 12; xx += 12) under.lineTo(xx, wave(xx));
    under.lineTo(ww, hh); under.closePath();
    x2.save(); x2.clip(under);
    x2.drawImage(mask, 0, 0, ww, hh);
    x2.globalCompositeOperation = 'color'; x2.globalAlpha = 0.8; x2.fillStyle = o.color; x2.fillRect(0, 0, ww, hh);
    x2.globalCompositeOperation = 'multiply'; x2.globalAlpha = 0.45; x2.fillRect(0, 0, ww, hh);
    x2.restore();
    // its surface: a lit line on the level, a darker band just under it
    x2.save(); x2.lineWidth = 5; x2.strokeStyle = o.surface ?? 'rgba(255,255,255,0.9)';
    x2.beginPath(); for (let xx = 0; xx <= ww + 12; xx += 12) (xx ? x2.lineTo(xx, wave(xx)) : x2.moveTo(xx, wave(xx))); x2.stroke();
    x2.restore();
  }
  // (only what is inside the thing's own outline)
  x2.globalCompositeOperation = 'destination-in';
  x2.drawImage(mask, 0, 0, ww, hh);
  x2.restore();
  if (o.shadow !== false) castShadow(c, () => c.drawImage(mask, x, y0, w, h), { height: 0.3 });
  c.drawImage(g, x, y0, w, h);
  return { y, share: s };
}

/**
 * A count as a stack of its units on one scale with the rest (`unit` px a unit), rising from its foot (`base`,
 * screen y) over `dur` s (default 1.6, EASE.enterSoft) from `at` and running on out of the top of the frame when it
 * is taller than it. Each unit is a slab (its lit top, its shaded side, a seam under it) in `color`, or with `img` a
 * copy of the real thing (a bundle, a box, a coin stack) stood on the one below. Returns the value its visible top
 * stands for (the counter), where its figure rides (its top, held at `top`, default 300, once the stack has passed
 * it) and whether it has left the frame.
 */
export function barOut(c: CanvasRenderingContext2D, [x, w]: [number, number], base: number, value: number, unit: number, t: number, at: number | undefined, o: { color: string; dur?: number; top?: number; img?: ({ width: number; height: number } & CanvasImageSource) | null }) {
  // (a stack taller than the frame counts geometrically from nothing, as an odometer's high drums wait: its rise
  // through the frame stays in sight for its first few frames, then the count runs on out of it)
  const dur = o.dur ?? 1.6, k = at === undefined ? 1 : EASE.enterSoft(clamp((t - at) / dur)), v = value * unit > base ? (value + 1) ** k - 1 : value * k, top = base - v * unit;
  logEnter('bar', 'build', at, (at ?? 0) + dur, { value });
  if (k <= 0) return { v: 0, ride: Math.max(base, o.top ?? 300), out: false };
  c.save();
  const first = Math.max(0, Math.floor((base - H - unit) / unit)), whole = Math.ceil(v);
  if (o.img) {
    const ih = (w * o.img.height) / o.img.width;
    for (let i = first; i < whole; i++) {
      const foot = base - i * unit, frac = clamp(v - i);
      if (foot - ih > H || foot < -ih) continue;
      // (the unit landing now falls the last part of its height onto the one below)
      c.globalAlpha = clamp(frac * 3);
      if (i === 0) castShadow(c, () => c.drawImage(o.img!, x, foot - ih, w, ih), { height: 0.2 });
      c.drawImage(o.img, x, foot - ih - (1 - frac) * unit * 0.6, w, ih);
    }
  } else {
    const d = Math.min(w * 0.14, unit * 0.8), seam = Math.max(2, Math.min(5, unit * 0.06)), lip = Math.max(3, Math.min(12, unit * 0.14));
    const side = shade(o.color, 0.45), lit = light(o.color, 0.35);
    castShadow(c, () => c.fillRect(x, Math.max(top, -40), w + d, base - Math.max(top, -40)), { height: 0.3 });
    // the side face, one plane up the whole stack (receding up and right), then each slab's front, seam and lit lip
    c.fillStyle = side;
    c.beginPath(); c.moveTo(x + w, base); c.lineTo(x + w + d, base - d * 0.5); c.lineTo(x + w + d, Math.max(top, -40) - d * 0.5); c.lineTo(x + w, Math.max(top, -40)); c.closePath(); c.fill();
    for (let i = first; i < whole; i++) {
      const y1 = base - i * unit, y0 = Math.max(top, y1 - unit);
      if (y1 < -40) break;
      c.fillStyle = o.color; c.fillRect(x, y0, w, y1 - y0);
      c.fillStyle = shade(o.color, 0.3); c.fillRect(x, y1 - seam, w, seam);
      c.fillStyle = lit; c.fillRect(x, y0, w, Math.min(lip, y1 - y0));
    }
    // the top face, lit, when the top is in frame
    if (top > -d) { c.fillStyle = light(o.color, 0.55); c.beginPath(); c.moveTo(x, top); c.lineTo(x + w, top); c.lineTo(x + w + d, top - d * 0.5); c.lineTo(x + d, top - d * 0.5); c.closePath(); c.fill(); }
  }
  c.restore();
  // (a copy stands taller than its unit: the stack's top is its last copy's)
  const crown = o.img ? top - Math.max(0, (w * o.img.height) / o.img.width - unit) : top;
  return { v, ride: Math.max(crown, o.top ?? 300), out: crown < 0 };
}
