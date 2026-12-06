// EXAMPLE (a starting point, not a look): A FORMULA, THE GRAPH IT DRAWS AND THE MECHANISM IT DESCRIBES, in animate's
// manim-style math look. A near-black stage under a faint blue number plane; a grey italic tag; the law set as TeX sets
// it and written on as it is said; every quantity in its own manim colour (red, green, yellow, blue, teal, gold...),
// the same colour everywhere it appears: in the formula, the live readout, the axis it runs along, its drop line,
// the curve, the coordinate tag and the part of the mechanism it is. Under the formula the graph, swept on from its
// word, a tracer dot riding its tip with colour-coded drop lines and a (x, y) tag; each mark (a value ruled across, a
// time dropped to its axis, a point on the curve with a Flash) lands as the tracer reaches it, its label set where no
// stroke or other word is. Under the graph, filling the frame to its foot, the mechanism itself, drawn at the graph's
// scale in manim's outlined shapes, its parts moving with the tracer; the pi hero low right watching. On each step
// word the formula turns into the next by matching terms (the law, its numbers put in, its answer).
// Plan the plate as one moment mid-action: the tracer mid-sweep with the readout live at the first still, the mark
// on the answer at the second; the mechanism showing the same moment (the spring stretched that far, the dial's
// needle at that reading, the load that far along its track).
// also: `mathVar(s)` and `mathNum(s)` (a token built as an italic variable or an upright number, with the token's own
//   options); `formulaBox(placed, id)` (the screen box of the tokens with a given id in a placed formula: where a brace, a ring
//   or a callout goes)
// params: { tag?: string (a section tag, 1-3 words), colors?: { [quantity]: 'red' | 'green' | 'yellow' | 'blue' |
//   'teal' | 'gold' | 'purple' | 'orange' | 'pink' | 'maroon' } (default: each quantity the next of these, in the
//   order the formula names them),
//   steps?: Tok[][] (1-3 formulas, each written as the one before turns into it), stepWords?: string[] (the word each
//   step lands on, the first one written on it), vars?: { [name]: number } (the values the plot and readout use),
//   plot?: { var?: string (the across variable's name, default 'x'), fn?: string (an expression of it and of vars:
//   'P * (1 + r)^t', '0.5 * g * t^2', 'sin(x)'; + - * / ^, brackets, sin cos tan sqrt exp ln log abs min max) or
//   points?: [x, y][], q?: string (the curve's quantity), x: Axis, y: Axis, word?: string, dur?: number (the sweep,
//   s; default 40% of the span), area?: boolean (default true), stop?: number (the across value of the formula's
//   answer: the tracer rides the curve to it and rests there, never past it, while the curve sweeps on to the axis's
//   end; default the last mark's x) },
//   readout?: Tok[] (a second line under the formula, live: a { val: expression, digits?, prefix?, unit? } token is
//   computed at the tracer every frame: 'A = $1,967'; it shows while the tracer moves and fades as the next step's
//   numbers land, so one number stands at a time; the steps after the first land once the tracer rests on the
//   answer, so write the first step as the law in letters, the next as its numbers, the last as the answer),
//   marks?: { x?: number, y?: number, label?: string | Tok[] (at most 4 words: '392 kPa'), q?: string, word?: string
//   }[] (y alone: a value ruled across; x alone: a time dropped to its axis; both: a point on the curve, its drop
//   lines and a Flash),
//   picture?: Shape[] (the mechanism itself, smaller than the graph (the graph is the hero), never icons or charts
//   standing for it (no house, phone, no-entry sign, checkmark, stacked or striped bars, progress bar, a box per step):
//   its real parts at their real proportions, each part the quantity it is in that quantity's q (a spring's stretch
//   is x, a dial's needle is F, a drum's radius is r), a brace on each length the formula names, and the part the
//   plot moves moving with the tracer (grow, turn, follow); 12-30 shapes, no words) }
// Shape (in its own px, 0,0 top left, y down; draw it on an 800 x 560 sheet: it is fitted into the plot's emptiest
//   corner on a tall frame, beside the graph on a wide one, over the caption band): one of rect: [x, y, w, h] | circle: [cx, cy, r] |
//   poly: [[x, y], ...] (closed) | line: [[x, y], ...] (open) | arrow: [[x0, y0], [x1, y1]] | path: string (SVG path
//   data, absolute) | brace: [[x0, y0], [x1, y1]] (manim's Brace along that length, bulging to its left as you go
//   from the first point: a height, a width, a gap) | arc: [cx, cy, r, from, to] (an angle, degrees counter-clockwise
//   from the right); and q?: string (its quantity, its colour; default grey), fill?: number (its fill's opacity, 0..1,
//   default 0.3 for a closed shape, 0 for an open line or path), width?: px, dash?: true, follow?: [dx, dy] (it
//   travels this far as the tracer runs the plot), turn?: number (degrees it turns about its centre as the tracer
//   runs: a needle, a wheel), grow?: 'x' | 'y' (it grows from its left or its foot as the tracer runs: a tank filling,
//   a bar rising).
// Tok: '+', '=', '(', '≈', '−'... | { v: 'P' } (a variable, italic) | { n: '2' } (a number or a function's name,
//   upright), each with sup?, sub?, q? (its quantity: its colour) and id? (a term that keeps its id glides to its new
//   place) | { frac: [Tok[], Tok[]], q? }.
// Axis: { from: number, to: number, ticks?: number[] (hand-set clean values: 0, 10, 20), prefix?: string ('$'),
//   unit?: string (' yr', '%'), label?: string | Tok[], q?: string }.
// With missing params the stage stays blank: write the subject's own law with its own numbers, every headline value the one
// the plot shows at that point, units after a space ('900 m'). The kit lays out every word itself (the formula sized
// to the width, the readout under it, the graph under that, every label where no stroke or word is, one that finds
// no room left out) in x 90..930, y 250..1316 (FLOOR: the factory captions the narration in y 1366..1496);
// only the stage and its number plane run on under the band.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { READ_FOOT, SAFE } from '../engine/spoken';
import { frameIdx, clamp, EASE } from '../engine/util';
import { font, F, layout, missingGlyphs } from '../engine/type';
import { markCanvas } from '../engine/legible';
import { typeColor } from '../engine/graphics/swatch';
import { W, H } from '../format';
import { Cam2D, Ground, drawFormula, formulaMorph, formulaLayout, piHero, mathTokens, mathExpr, mathFmt, quantityColor, QUANTITY, type MathToken, type MathParam, type QuantityColor } from '../engine/graphics';
/** This scene's own floor: its words end 24 px over READ_FOOT (the safe area's foot on 9:16, over the caption band). */
const FLOOR = READ_FOOT - 24;

type P = [number, number];
type Box = [number, number, number, number];
type Tok = MathParam | { val: string; digits?: number; prefix?: string; unit?: string; q?: string; id?: string };
interface Axis { from: number; to: number; ticks?: number[]; prefix?: string; unit?: string; label?: string | Tok[]; q?: string }
interface Pin { x?: number; y?: number; label?: string | Tok[]; q?: string; word?: string }
interface Shape { rect?: number[]; circle?: number[]; poly?: P[]; line?: P[]; arrow?: P[]; path?: string; brace?: P[]; arc?: number[]; q?: string; fill?: number; width?: number; dash?: boolean; follow?: P; turn?: number; grow?: 'x' | 'y' }
interface Plot { var?: string; fn?: string; points?: P[]; q?: string; x: Axis; y: Axis; word?: string; dur?: number; area?: boolean; stop?: number }

const greek = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', theta: 'θ', lambda: 'λ', mu: 'μ', pi: 'π', rho: 'ρ', sigma: 'σ', phi: 'φ', omega: 'ω' } as const;
const showTokens = (value: unknown): unknown => Array.isArray(value) ? value.map(showTokens) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, k === 'v' && typeof v === 'string' ? greek[v as keyof typeof greek] ?? v : showTokens(v)])) : value;

// animate's styles/math palette (MIT, (c) 2026 cth9191): the stage, greys for axes, ticks and tags, blueD for the
// number plane only, pure yellow for a Flash only; the quantities take QUANTITY's colours in this order.
const STAGE = '#0E0E10', GREY = '#BBBBBB', GREY_C = '#888888', GREY_D = '#444444', BLUE_D = '#29ABCA', FLASH = '#FFFF00';
const ORDER: QuantityColor[] = ['red', 'green', 'yellow', 'blue', 'teal', 'gold', 'purple', 'orange', 'pink', 'maroon'];
/** The main formula's largest size (animate: 90-110 px at 1080 x 1920), the readout's, labels', ticks'. */
const SIZE = 110, READ = 62, LABEL = 42, TICK = 40;
/**
 * The column the tag, the formula and the graph take (x) and its middle: 9:16's safe width, centred on a wider tall
 * frame (every tall frame is 1920 px high: the y's are 9:16's); on a wide frame its left part, the mechanism beside it.
 */
const WIDE = W > H, DX = WIDE ? 0 : (W - 1080) / 2;
// (a wide frame's column starts 30 px in: the camera's 2% creep carries its left edge out that far)
const COL: [number, number] = WIDE ? [SAFE.left + 30, Math.round(W * 0.56)] : [90 + DX, 930 + DX];
const CX = WIDE ? (COL[0] + COL[1]) / 2 : 540 + DX;
/** The formula's top, the tag's baseline; where the x axis sits (its ticks and its title under it, over FLOOR). */
const FORMULA_TOP = WIDE ? SAFE.top + 100 : 350, TAG_Y = WIDE ? SAFE.top + 50 : 300, AXIS_Y = FLOOR - 100;
/**
 * Where the picture is fitted on a wide frame: beside the column, down to FLOOR (on a tall one, in the plot's
 * emptiest corner, placeAll); the pi hero stands on FLOOR, low right.
 */
// (smaller than the graph: the graph is the hero, the mechanism its counterpart)
const PICTURE: Box = [COL[1] + 80, SAFE.top + 40, SAFE.right - COL[1] - 140, FLOOR - 40 - SAFE.top];
const HERO: P = [W - 128, FLOOR];
/** The plot's room on screen [x, y, w, h], under the readout's foot (`readY`), its y tick labels `tw` px wide. */
// (on a tall frame it ends short of the pi hero standing low right, so the x axis's last tick label stays clear of it)
const plotBox = (readY: number, tw: number): Box => { const px = Math.round(COL[0] + tw + 22), py = Math.round(readY + 120); return [px, py, Math.min(COL[1] - 30, WIDE ? Infinity : HERO[0] - 125) - px, Math.max(300, AXIS_Y - py)]; };

/** Where this kit's hero stands on screen at rest per view, its room's top and the box its ground covers (tests/heroRoom.test.js). */
export function heroRoom(): Record<string, { hero: Box; top: number; ground: Box }> {
  // (the tag's top down to the x axis's title, a formula at its largest size, two-digit y ticks; the stage under it all)
  const [px, , pw, ph] = plotBox(FORMULA_TOP + SIZE + 90, 50), py = AXIS_Y - ph;
  return { graph: { hero: [COL[0], TAG_Y - 30, Math.max(px + pw + 44, WIDE ? PICTURE[0] + PICTURE[2] : 0), py + ph + 92], top: SAFE.top, ground: [-40, -40, W + 40, H + 40] } };
}
/** A unit after a figure: set off by a thin space ('900 m', '40 m/s'), as print sets it, unless it is a sign that hugs it (%, °). */
const unitOf = (u?: string) => (!u ? '' : /^[A-Za-zµΩ]/.test(u.trim()) ? ` ${u.trim()}` : u.trim());
const hits = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
/** manim's smooth (a sigmoid with inflection 10, animate's smoothM). */
const smoothM = (u: number) => { const s = (x: number) => 1 / (1 + Math.exp(-x)), e = s(-5), k = clamp(u); return clamp((s(10 * (k - 0.5)) - e) / (1 - 2 * e)); };
/** The time share at which smoothM reaches v (the tracer reaching a mark's x). */
const unSmooth = (v: number) => { let lo = 0, hi = 1; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (smoothM(m) < v) lo = m; else hi = m; } return (lo + hi) / 2; };

export default class ExampleFormula extends Scene {
  private ground = new Ground({ kind: 'black' });
  private layer = new Layer2D();
  private cam!: Cam2D;
  private colors: Record<string, string> = {};
  private steps: Tok[][] = [];
  private at: number[] = [];
  private vars: Record<string, number> = {};
  private plot: Plot | null = null;
  private f: ((x: number) => number) | null = null;
  private sweep = { t0: 0, dur: 1 };
  /** The across value of the answer, where the tracer comes to rest (null: it rides the curve's tip), and when it gets there. */
  private stop: number | null = null;
  private restT = 0;
  private marks: (Pin & { t0: number; box?: Box | null; size?: number })[] = [];
  private readout: Tok[] = [];
  private size = SIZE;
  private formulaY = FORMULA_TOP + SIZE;
  private readY = FORMULA_TOP + SIZE + 90;
  /** The plot on screen [x, y, w, h]: laid out under the readout, its y tick labels inside the safe left. */
  private box: Box = [200, 640, 700, AXIS_Y - 640];
  /** What the labels keep clear of: the whole curve, sampled on screen, and the boxes already taken. */
  private curve: P[] = [];
  private taken: Box[] = [];
  private placed = false;
  private picture: { s: Shape; p: Path2D; box: Box; t0: number }[] = [];
  private pfit = { k: 1, dx: 0, dy: 0 };
  /** The picture's own bounds (its px, with its follows). */
  private pbox: Box | null = null;

  override init() {
    const P = this.ctx.params, s = this.ctx.start, e = this.ctx.end, span = e - s;
    const get = <T,>(k: string): T | undefined => P[k] as T | undefined;
    this.steps = (get<Tok[][]>('steps') ?? []).filter(Array.isArray).slice(0, 3);
    this.vars = Object.fromEntries(Object.entries(get<Record<string, unknown>>('vars') ?? {}).filter(([, v]) => v !== null && typeof v !== 'boolean' && !(typeof v === 'string' && !v.trim()) && Number.isFinite(Number(v as number))).map(([k, v]) => [k, Number(v as number)]));
    const plot = get<Plot>('plot');
    this.readout = (get<Tok[]>('readout') ?? []) as Tok[];
    const marks = ((get<Pin[]>('marks') ?? []) as Pin[]).filter((m) => m && (Number.isFinite(m.x) || Number.isFinite(m.y)));
    const shapes = ((get<Shape[]>('picture') ?? []) as Shape[]).filter((x) => x && typeof x === 'object').slice(0, 40);
    // one colour a quantity, kept everywhere: a given one, else manim's next, in the order the formula names them
    const given = get<Record<string, string>>('colors') ?? {}, order: string[] = [];
    const seen = (q: unknown) => { if (typeof q === 'string' && q && !order.includes(q)) order.push(q); };
    const walk = (v: unknown): void => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') { seen((v as { q?: unknown }).q); Object.values(v).forEach(walk); } };
    walk(this.steps); walk(this.readout); seen(plot?.q); seen(plot?.x?.q); seen(plot?.y?.q); walk(plot?.x?.label); walk(plot?.y?.label); marks.forEach((m) => seen(m.q)); shapes.forEach((x) => seen(x.q));
    const used = new Set(order.map((q) => quantityColor(given[q])).filter(Boolean));
    const free = ORDER.filter((n) => !used.has(QUANTITY[n]));
    this.colors = Object.fromEntries(order.map((q) => [q, quantityColor(given[q]) ?? QUANTITY[free.shift() ?? 'red']]));
    const words = (get<string[]>('stepWords') ?? []) as string[];
    this.at = this.steps.map((_, i) => this.said(words[i]) ?? s + 0.3 + i * span * 0.3);
    for (let i = 1; i < this.at.length; i++) this.at[i] = Math.max(this.at[i]!, this.at[i - 1]! + 1.2);
    // the formula: the largest that fits the safe width at every step, and keeps the graph at least 380 px tall
    const at100 = this.steps.map((st) => formulaLayout(this.tokens(st, 0), 100));
    const wide = Math.max(1, ...at100.map((l) => l.w)), top = Math.min(-75, ...at100.map((l) => l.top)), low = Math.max(25, ...at100.map((l) => l.bottom));
    const room = AXIS_Y - 380 - 130 - READ - FORMULA_TOP;
    this.size = clamp(Math.min(SIZE, (100 * (COL[1] - COL[0])) / wide, (100 * room) / (low - top)), 72, SIZE);
    this.formulaY = FORMULA_TOP - (top * this.size) / 100;
    this.readY = this.formulaY + (low * this.size) / 100 + READ * 1.05;
    if (plot && plot.x && plot.y && Number.isFinite(plot.x.from) && Number.isFinite(plot.x.to) && Number.isFinite(plot.y.from) && Number.isFinite(plot.y.to) && plot.x.to !== plot.x.from && plot.y.to !== plot.y.from) {
      this.plot = plot;
      const name = plot.var || 'x';
      if (typeof plot.fn === 'string') {
        try { const fn = mathExpr(plot.fn); this.f = (x) => fn({ ...this.vars, [name]: x }); } catch (err) { console.warn(`example-formula: ${(err as Error).message}`); }
      } else if (Array.isArray(plot.points) && plot.points.length > 1) {
        // (a point is exactly [x, y], both finite, and a curve needs two: anything else is a warned omission, never a crash)
        const pts = plot.points.filter((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)).sort((a, b) => a[0] - b[0]);
        if (pts.length < 2) console.warn(`example-formula: plot.points has no two valid [x, y] pairs (${plot.points.length} given): the curve is left out`);
        // (a function needs one y an x: repeated x values cannot all be drawn)
        else if (pts.some((p, i) => i > 0 && p[0] === pts[i - 1]![0])) console.warn(`example-formula: plot.points repeats x values (${pts.map((p) => p[0]).filter((x, i, a) => a.indexOf(x) !== i).slice(0, 3).join(', ')}): only one y an x is drawn; give each sample its own x`);
        else this.f = (x) => { const at = pts.findIndex((p) => p[0] >= x); const j = at < 0 ? pts.length - 1 : Math.max(1, at); const a = pts[Math.min(j, pts.length - 1) - 1]!, b = pts[Math.min(j, pts.length - 1)]!; return a[1] + ((b[1] - a[1]) * (x - a[0])) / ((b[0] - a[0]) || 1); };
      }
      const t0 = Math.max((this.at[0] ?? s) + 0.9, this.said(plot.word) ?? s + span * 0.12);
      this.sweep = { t0, dur: Number(plot.dur) > 0 ? Number(plot.dur) : Math.max(1.5, span * 0.4) };
      // the tracer stops at the answer (plot.stop, else the last mark's x) and never runs past it: the readout can
      // never pass the formula's own number; it gets there early enough for the steps after the law to follow it
      const lo = Math.min(plot.x.from, plot.x.to), hi = Math.max(plot.x.from, plot.x.to);
      // (an omitted stop falls back to the last mark; null is omitted, never an explicit zero stop)
      const stopRaw = plot.stop as unknown;
      const stopIn = stopRaw === null || (typeof stopRaw === 'string' && !stopRaw.trim()) ? undefined : stopRaw;
      const rest = stopIn === undefined ? marks.filter((m) => Number.isFinite(m.x)).at(-1)?.x : Number.isFinite(Number(stopIn as number)) ? Number(stopIn as number) : marks.filter((m) => Number.isFinite(m.x)).at(-1)?.x;
      // (the answer lives on the graph: a stop past the axis edge is a range mismatch, said out loud)
      if (rest !== undefined && (rest < lo || rest > hi)) console.warn(`example-formula: plot.stop ${rest} is outside the x range ${lo}..${hi}: the tracer rests on the edge; move the answer onto the graph or widen the axis`);
      this.stop = rest !== undefined ? clamp(rest, lo, hi) : null;
      const share = this.stop === null ? 1 : unSmooth(clamp((this.stop - plot.x.from) / (plot.x.to - plot.x.from)));
      const latest = e - 0.6 - 1.2 * Math.max(0, this.steps.length - 1);
      if (t0 + this.sweep.dur * share > latest) this.sweep.dur = Math.max(1, (latest - t0) / Math.max(0.05, share));
      this.restT = t0 + this.sweep.dur * share;
      // the steps after the law (its numbers put in, its answer) land once the tracer rests on the answer
      for (let i = 1; i < this.at.length; i++) this.at[i] = Math.max(this.at[i]!, this.restT + 0.3 + (i - 1) * 1.2);
      // the plot: under the readout (the y axis's title above its top), its y tick labels right of the safe left
      const yt = plot.y.ticks ?? [], tw = Math.max(0, ...yt.map((v) => layout(this.tick(v, plot.y), F.tex(), TICK).width));
      this.box = plotBox(this.readY, tw);
    }
    // a mark lands on its word, else as the tracer reaches it (a ruled value at the sweep's start)
    const xs = this.plot?.x;
    this.marks = marks.map((m) => {
      const reach = Number.isFinite(m.x) && xs ? this.sweep.t0 + this.sweep.dur * unSmooth(clamp((m.x! - xs.from) / (xs.to - xs.from))) : this.sweep.t0 + 0.3;
      return { ...m, t0: this.said(m.word) ?? reach };
    });
    // the picture: each shape built once, fitted beside the graph (a tall frame's into the plot's emptiest corner,
    // placeAll), drawn on in turn as the axes come up
    const built = shapes.map((x) => ({ s: x, g: this.shape(x) })).filter((x): x is { s: Shape; g: { p: Path2D; box: Box } } => !!x.g);
    if (built.length) {
      const u = built.reduce((b, { s: x, g }) => { const f = Array.isArray(x.follow) && x.follow.length === 2 ? x.follow : [0, 0]; return [Math.min(b[0], g.box[0], g.box[0] + f[0]!), Math.min(b[1], g.box[1], g.box[1] + f[1]!), Math.max(b[2], g.box[0] + g.box[2], g.box[0] + g.box[2] + f[0]!), Math.max(b[3], g.box[1] + g.box[3], g.box[1] + g.box[3] + f[1]!)] as Box; }, [Infinity, Infinity, -Infinity, -Infinity] as Box);
      this.pbox = u;
      if (WIDE) this.fitPicture(PICTURE);
      const from = (this.at[0] ?? s) + 0.5, gap = Math.min(0.12, 2.4 / built.length);
      this.picture = built.map(({ s: x, g }, i) => ({ s: x, p: g.p, box: g.box, t0: from + i * gap }));
    }
    // the camera stays still, as the style keeps it: one slow push over the span (2%)
    this.cam = new Cam2D([{ t: s, x: W / 2, y: H / 2, z: 1 }], { creep: 0.02 / Math.max(1, span) });
  }

  private tick = (v: number, ax: Axis) => `${ax.prefix ?? ''}${mathFmt(v)}`;
  private sx = (v: number) => { const X = this.plot!.x, [px, , pw] = this.box; return px + ((v - X.from) / (X.to - X.from)) * pw; };
  private sy = (v: number) => { const Y = this.plot!.y, [, py, , ph] = this.box; return py + ph - ((v - Y.from) / (Y.to - Y.from)) * ph; };

  /** A token list with every live value ({ val }) computed for `x` (the plot's variable), as formula tokens. */
  private tokens(list: Tok[], x: number): MathToken[] {
    const name = this.plot?.var || 'x';
    const raw = list.map((t) => {
      if (!t || typeof t !== 'object' || !('val' in t)) return t as MathParam;
      let v = NaN;
      try { v = mathExpr(t.val)({ ...this.vars, [name]: x }); } catch { /* shown as a dash */ }
      return { n: `${t.prefix ?? ''}${mathFmt(v, t.digits)}${unitOf(t.unit)}`, ...(t.q ? { q: t.q } : {}), ...(t.id ? { id: t.id } : {}) };
    });
    const tokens = mathTokens(showTokens(raw), this.colors);
    const spaced: MathToken[] = [];
    for (const token of tokens) {
      const prev = spaced[spaced.length - 1];
      // (a product's terms take a space; a difference sign that prefixes its variable (Δ, ∂, ∇) hugs it, as TeX sets ΔV)
      if (prev && typeof prev === 'object' && 's' in prev && !/^[Δ∂∇]$/.test(prev.s) && typeof token === 'object' && 's' in token) spaced.push({ sp: 0.22 });
      spaced.push(token);
    }
    return spaced;
  }

  /** A picture shape's path and box (its own px), or null for one with no shape. */
  private shape(x: Shape): { p: Path2D; box: Box } | null {
    const p = new Path2D(), ok = (v: unknown, n: number) => Array.isArray(v) && v.length === n && v.every(Number.isFinite), pts = (v: unknown) => Array.isArray(v) && v.length > 1 && v.every((q) => ok(q, 2));
    const boxOf = (q: P[]): Box => { const xs = q.map((a) => a[0]), ys = q.map((a) => a[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs) || 1, Math.max(...ys) - Math.min(...ys) || 1]; };
    if (ok(x.rect, 4)) { const [a, b, w, h] = x.rect as number[]; p.rect(a!, b!, w!, h!); return { p, box: [a!, b!, w!, h!] }; }
    if (ok(x.circle, 3)) { const [a, b, r] = x.circle as number[]; p.arc(a!, b!, r!, 0, Math.PI * 2); return { p, box: [a! - r!, b! - r!, 2 * r!, 2 * r!] }; }
    if (ok(x.arc, 5)) {
      const [a, b, r, d0, d1] = x.arc as number[], rad = Math.PI / 180;
      p.arc(a!, b!, r!, -d0! * rad, -d1! * rad, d1! > d0!);
      return { p, box: [a! - r!, b! - r!, 2 * r!, 2 * r!] };
    }
    if (pts(x.brace) && x.brace!.length === 2) {
      // manim's Brace (animate's mBrace): two hooks out to a point in the middle, bulging to the left of its run
      const [[x1, y1], [x2, y2]] = x.brace!, L = Math.hypot(x2 - x1, y2 - y1), a = Math.atan2(y2 - y1, x2 - x1), h = clamp(L * 0.12, 14, 26), m = L / 2;
      const cs = Math.cos(a), sn = Math.sin(a), at = (u: number, v: number): P => [(x1 + x2) / 2 + u * cs - v * sn, (y1 + y2) / 2 + u * sn + v * cs];
      const mv = (u: number, v: number) => p.moveTo(...at(u, v)), ln = (u: number, v: number) => p.lineTo(...at(u, v)), qd = (u0: number, v0: number, u: number, v: number) => p.quadraticCurveTo(...at(u0, v0), ...at(u, v));
      const hook = Math.min(14, m * 0.3);
      mv(-m, 0); qd(-m, -h / 2, -m + hook, -h / 2); ln(-12, -h / 2); qd(-2, -h / 2, 0, -h); qd(2, -h / 2, 12, -h / 2); ln(m - hook, -h / 2); qd(m, -h / 2, m, 0);
      return { p, box: boxOf([at(-m, 0), at(m, 0), at(0, -h)]) };
    }
    for (const key of ['poly', 'line', 'arrow'] as const) {
      const q = x[key];
      if (!pts(q)) continue;
      q!.forEach(([a, b], i) => (i ? p.lineTo(a, b) : p.moveTo(a, b)));
      if (key === 'poly') p.closePath();
      if (key === 'arrow') {
        // (its head: a filled triangle at the end, manim's tip)
        const [a, b] = q!.at(-1)!, [c, d] = q!.at(-2)!, ang = Math.atan2(b - d, a - c), L = 26;
        p.moveTo(a, b); p.lineTo(a - L * Math.cos(ang - 0.45), b - L * Math.sin(ang - 0.45)); p.lineTo(a - L * Math.cos(ang + 0.45), b - L * Math.sin(ang + 0.45)); p.closePath();
      }
      return { p, box: boxOf(q!) };
    }
    if (typeof x.path === 'string' && /^\s*M/i.test(x.path)) {
      let q: Path2D;
      try { q = new Path2D(x.path); } catch { return null; }
      const n = (x.path.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? []).map(Number), abs = /^[MLCQZ\s\d.,eE+-]+$/.test(x.path) && n.length >= 4;
      return { p: q, box: abs ? boxOf(n.filter((_, i) => i % 2 === 0).map((v, i) => [v, n[i * 2 + 1] ?? 0] as P)) : [0, 0, 800, 560] };
    }
    return null;
  }

  private col = (q?: string, fallback = GREY) => (q ? this.colors[q] : undefined) ?? fallback;

  override dispose() { this.ground.dispose(); this.layer.texture.dispose(); }

  /** A label's size: plain text in the serif, or tokens set as a small formula: [w, ascent, descent]. */
  private measure(c: CanvasRenderingContext2D, l: string | Tok[], size: number): [number, number, number] {
    if (typeof l === 'string') { c.font = font(F.tex(), size); return [c.measureText(l).width, size * 0.74, size * 0.24]; }
    const L = formulaLayout(this.tokens(l, 0), size);
    return [L.w, -L.top, L.bottom];
  }

  /**
   * Where a label of `w` x (`up` + `down`) px goes beside `anchor`: the first of eight sides, near then farther, that
   * stays inside the plot, crosses no box taken and no point of the curve (animate: no label on a stroke or on another
   * label). Returns its box, or null when it finds no room (the label is left out).
   */
  private room(w: number, up: number, down: number, anchor: P, taken: Box[], prefer: P[] = []): Box | null {
    const [px, py, pw, ph] = this.box, area: Box = [px + 14, this.readY + 28, Math.min(COL[1], px + pw + 40), py + ph - 12];
    const h = up + down, sides: P[] = [...prefer, [1, -1], [-1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [1, 0], [-1, 0]];
    for (const d of [22, 56, 110]) {
      for (const [dx, dy] of sides) {
        const x0 = dx > 0 ? anchor[0] + d : dx < 0 ? anchor[0] - d - w : anchor[0] - w / 2, y0 = dy > 0 ? anchor[1] + d * 0.7 : dy < 0 ? anchor[1] - d * 0.7 - h : anchor[1] - h / 2;
        const b: Box = [x0 - 6, y0 - 4, x0 + w + 6, y0 + h + 4];
        if (b[0] < area[0] || b[2] > area[2] || b[1] < area[1] || b[3] > area[3]) continue;
        if (taken.some((t) => hits(b, t))) continue;
        if (this.curve.some(([x, y]) => x > b[0] - 10 && x < b[2] + 10 && y > b[1] - 10 && y < b[3] + 10)) continue;
        return b;
      }
    }
    return null;
  }

  /** The picture fitted into `into` [x, y, w, h], centred, at most 2.5x its own size. */
  private fitPicture([fx, fy, fw, fh]: Box) {
    const u = this.pbox!, k = Math.min(fw / Math.max(1, u[2] - u[0]), fh / Math.max(1, u[3] - u[1]), 2.5);
    this.pfit = { k, dx: fx + fw / 2 - ((u[0] + u[2]) / 2) * k, dy: fy + fh / 2 - ((u[1] + u[3]) / 2) * k };
  }

  /** The static layout of the plot's words, once: tick and axis titles' boxes, the curve on screen, each mark's label. */
  private placeAll(c: CanvasRenderingContext2D) {
    if (this.placed) return;
    this.placed = true;
    const [px, py, pw, ph] = this.box;
    // (a tall frame has no room for the picture under the graph, over the caption band: it takes the plot's corner
    // the curve leaves emptiest, 46% of its width and height, and the labels keep off it)
    // (cut back off the marks' drop lines, 28 px clear of each, on the side away from the corner: a guide never runs
    // into the picture)
    const corner = (i: number): Box => {
      let x0 = i % 2 ? px + pw * 0.54 - 10 : px + 20, y0 = i < 2 ? py + 10 : py + ph * 0.54 - 20, x1 = x0 + pw * 0.46, y1 = y0 + ph * 0.46;
      for (const [gx0, gy0, gx1, gy1] of this.guides()) {
        if (gx1 < x0 - 28 || gx0 > x1 + 28 || gy1 < y0 - 28 || gy0 > y1 + 28) continue;
        if (gy0 === gy1) { if (i < 2) y1 = Math.min(y1, gy0 - 28); else y0 = Math.max(y0, gy0 + 28); } else if (i % 2) x0 = Math.max(x0, gx0 + 28); else x1 = Math.min(x1, gx0 - 28);
      }
      return [x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0)];
    };
    // (the corner the curve leaves emptiest, then the largest left)
    const pick = () => [0, 1, 2, 3].map(corner).map((b) => ({ b, n: this.curve.filter(([x, y]) => x > b[0] && x < b[0] + b[2] && y > b[1] && y < b[1] + b[3]).length })).sort((a, b) => a.n - b.n || b.b[2] * b.b[3] - a.b[2] * a.b[3])[0]!.b;
    if (!this.plot) { if (this.pbox && !WIDE) this.fitPicture([px, py, pw, ph]); return; }
    const pl = this.plot, X = pl.x, Y = pl.y;
    if (this.f) for (let i = 0; i <= 200; i++) { const xv = X.from + ((X.to - X.from) * i) / 200, yv = this.f(xv); if (Number.isFinite(yv)) this.curve.push([this.sx(xv), clamp(this.sy(yv), py - 40, py + ph)]); }
    if (this.pbox && !WIDE) { const b = pick(); this.fitPicture(b); this.taken.push([b[0], b[1], b[0] + b[2], b[1] + b[3]]); }
    // the axes themselves, and the y axis's title above its top
    this.taken.push([px - 8, py - 50, px + 8, py + ph], [px, py + ph - 8, px + pw + 50, py + ph + 8]);
    const [yw] = this.measure(c, this.axisTitle(Y) ?? '', LABEL);
    this.taken.push([px + 18, py - 70, px + 30 + yw, py - 8]);
    for (const m of this.marks) {
      const hasX = Number.isFinite(m.x), hasY = Number.isFinite(m.y), x = hasX ? this.sx(m.x!) : px + pw, y = hasY ? this.sy(m.y!) : py + 40;
      // (its drop lines are strokes a label may not sit on)
      if (hasY) this.taken.push([px, y - 5, hasX ? x : px + pw, y + 5]);
      if (hasX) this.taken.push([x - 5, hasY ? y : py, x + 5, py + ph]);
      if (hasX && hasY) this.taken.push([x - 18, y - 18, x + 18, y + 18]);
    }
    for (const m of this.marks) {
      if (!m.label) continue;
      const hasX = Number.isFinite(m.x), hasY = Number.isFinite(m.y), x = hasX ? this.sx(m.x!) : px + pw - 10, y = hasY ? this.sy(m.y!) : py + 40;
      for (const size of [LABEL, 36, 32]) {
        const [w, up, down] = this.measure(c, m.label, size), b = this.room(w, up, down, [x, y], this.taken, hasX ? [] : [[-1, -1]]);
        if (b) { m.box = b; m.size = size; this.taken.push(b); break; }
      }
      m.box ??= null;
    }
  }

  /** The marks' drop lines on screen, each [x0, y0, x1, y1] (level or plumb). */
  private guides(): [number, number, number, number][] {
    const [px, py, pw, ph] = this.box;
    return this.marks.flatMap((m) => {
      const hasX = Number.isFinite(m.x), hasY = Number.isFinite(m.y), x = hasX ? this.sx(m.x!) : px + pw, y = hasY ? this.sy(m.y!) : py + 40;
      return [...(hasY ? [[px, y, hasX ? x : px + pw, y] as [number, number, number, number]] : []), ...(hasX ? [[x, hasY ? y : py, x, py + ph] as [number, number, number, number]] : [])];
    });
  }

  /** An axis's title with its unit: 'h (m)', or the label alone. */
  private axisTitle(ax: Axis): string | Tok[] | undefined {
    const u = ax.unit?.trim();
    if (!u) return ax.label;
    if (Array.isArray(ax.label)) return [...ax.label, { n: `(${u})` }];
    return ax.label ? `${ax.label} (${u})` : u;
  }

  /** Upright serif text in a box's lower left (or at x, y), marked for the legibility check once it is fully up. */
  private text(c: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, css: string, align: CanvasTextAlign, a: number) {
    if (a <= 0 || !s) return;
    c.save();
    c.globalAlpha = a; c.fillStyle = css; c.textAlign = align; c.textBaseline = 'alphabetic';
    // (a line with a sign Computer Modern never drew, ≈ or ∞, set in Bodoni Moda when that face draws more of it)
    const face = missingGlyphs(F.serif(500), s).length < missingGlyphs(F.tex(), s).length ? F.serif(500) : F.tex();
    c.font = font(face, size);
    this.patch(c, x - (align === 'right' ? c.measureText(s).width : align === 'center' ? c.measureText(s).width / 2 : 0), y, c.measureText(s).width, size * 0.78, size * 0.26, a);
    c.fillStyle = css;
    // (TeX's closed θ in CMU, its IPA one: CMU's own θ is the text Greek ϑ)
    c.fillText(face === F.tex() ? s.replace(/θ/g, '\uF149') : s, x, y);
    if (a >= 1) { const w = c.measureText(s).width, x0 = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x; markCanvas(c, { text: s, box: [x0, y - size * 0.72, x0 + w, y + size * 0.2], color: typeColor('ink', css), family: face, kind: 'label', size }); }
    c.restore();
  }

  /** A label: plain text in its colour, or tokens set as a small formula, its baseline at y. */
  private label(c: CanvasRenderingContext2D, l: string | Tok[] | undefined, x: number, y: number, size: number, css: string, align: 'left' | 'center' | 'right', a: number, tf: number, live = 0) {
    if (!l || a <= 0) return;
    if (typeof l === 'string') return this.text(c, l, x, y, size, css, align, a);
    const tk = this.tokens(l, live), L = formulaLayout(tk, size);
    this.patch(c, x - (align === 'right' ? L.w : align === 'center' ? L.w / 2 : 0), y, L.w, -L.top, L.bottom, a);
    drawFormula(c, tk, { x, y, size, t: tf, align, on: 'ink', alpha: a });
  }

  /** The stage behind a word (manim's BackgroundRectangle): a guide or the tracer's drop line passes under it, never through it. */
  private patch(c: CanvasRenderingContext2D, x: number, y: number, w: number, up: number, down: number, a: number) {
    c.save(); c.globalAlpha = a * 0.9; c.fillStyle = STAGE;
    c.beginPath(); c.roundRect(x - 8, y - up - 4, w + 16, up + down + 8, 6); c.fill(); c.restore();
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, s = this.ctx.start;
    this.ground.render(r, out, { t: f.t, cam: this.cam, light: [W / 2, (H * 820) / 1920, 1100] });
    if (this.layer.stale(this.layer.at(f))) {
      const tf = this.layer.at(f), c = this.layer.ctx, [px, py, pw, ph] = this.box;
      this.layer.clear();
      c.save();
      this.cam.apply(c, tf);
      const pl = this.plot, X = pl?.x, Y = pl?.y;
      this.placeAll(c);
      let look: P = [CX, this.formulaY];
      // the stage: flat, under manim's number plane in blueD on the plot's own steps (majors 42%, minors 14%),
      // coming up from the plot's corner outward, running to the frame's foot
      c.fillStyle = STAGE; c.globalAlpha = 0.6; c.fillRect(-40, -40, W + 80, H + 80); c.globalAlpha = 1;
      const xt = X?.ticks?.length ? X.ticks : [], yt = Y?.ticks?.length ? Y.ticks : [];
      const stepX = pl && xt.length > 1 ? Math.abs(this.sx(xt[1]!) - this.sx(xt[0]!)) / 2 : 70, stepY = pl && yt.length > 1 ? Math.abs(this.sy(yt[1]!) - this.sy(yt[0]!)) / 2 : 70;
      const sx0 = Math.max(24, stepX), sy0 = Math.max(24, stepY);
      for (let i = -48; i <= 48; i++) {
        const major = i % 2 === 0, gx = px + i * sx0, gy = py + ph - i * sy0, pk = (j: number) => 0.6 * smoothM(clamp((tf - s - 0.1) / 0.9) * 2 - Math.abs(j) / 40);
        c.strokeStyle = BLUE_D; c.lineWidth = major ? 2 : 1.2;
        if (gx > -20 && gx < W + 20) { c.globalAlpha = pk(i) * (major ? 0.42 : 0.14) * 0.5; c.beginPath(); c.moveTo(gx, 0); c.lineTo(gx, H); c.stroke(); }
        if (gy > -20 && gy < H + 20) { c.globalAlpha = pk(i) * (major ? 0.42 : 0.14) * 0.5; c.beginPath(); c.moveTo(0, gy); c.lineTo(W, gy); c.stroke(); }
      }
      c.globalAlpha = 1;
      // the tag, top left, underlined
      const tag = String(this.ctx.params.tag ?? ''), tk = EASE.enter(clamp((tf - s - 0.1) / 0.4));
      if (tag && tk > 0) {
        const face = F.tex(true);
        c.save(); c.globalAlpha = tk; c.font = font(face, 40); c.fillStyle = GREY_C; c.textAlign = 'left'; c.fillText(tag, COL[0], TAG_Y);
        const tw = c.measureText(tag).width, u = smoothM(clamp((tf - s - 0.3) / 0.6));
        if (tk >= 1) markCanvas(c, { text: tag, box: [COL[0], TAG_Y - 30, COL[0] + tw, TAG_Y + 9], color: typeColor('ink', GREY_C), family: face, kind: 'label', size: 40 });
        c.strokeStyle = GREY_D; c.lineWidth = 2.5; c.beginPath(); c.moveTo(COL[0], TAG_Y + 18); c.lineTo(COL[0] + tw * u, TAG_Y + 18); c.stroke(); c.restore();
      }
      if (!this.steps.length && !pl) { c.font = font(F.grotesk(100, 500), 40); c.fillStyle = GREY_C; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('Add a formula and its graph', CX, (H * 850) / 1920); }
      // the curve swept across the whole axis; the tracer rides its tip up to the answer (this.stop) and rests there,
      // so the readout ends on the formula's own number and never passes it; the picture moves with the tracer
      const u = smoothM(clamp((tf - this.sweep.t0) / this.sweep.dur)), xDrawn = X ? X.from + (X.to - X.from) * u : 0;
      const xNow = X && this.stop !== null && (xDrawn - this.stop) * (X.to - X.from) > 0 ? this.stop : xDrawn;
      const uT = X ? clamp((xNow - X.from) / (X.to - X.from)) : u;
      if (pl && X && Y) {
        // the axes swept on (axes, then ticks, then their labels), arrow heads at their ends
        const up = Math.max(this.at[0] ?? s, this.sweep.t0 - 0.7), ka = smoothM(clamp((tf - up) / 0.7));
        c.strokeStyle = GREY; c.lineWidth = 3; c.lineCap = 'round';
        c.beginPath(); c.moveTo(px, py + ph); c.lineTo(px + (pw + 30) * ka, py + ph); c.stroke();
        c.beginPath(); c.moveTo(px, py + ph); c.lineTo(px, py + ph - (ph + 30) * ka); c.stroke();
        if (ka >= 1) {
          c.fillStyle = GREY;
          c.beginPath(); c.moveTo(px + pw + 44, py + ph); c.lineTo(px + pw + 24, py + ph - 10); c.lineTo(px + pw + 24, py + ph + 10); c.fill();
          c.beginPath(); c.moveTo(px, py - 44); c.lineTo(px - 10, py - 24); c.lineTo(px + 10, py - 24); c.fill();
        }
        const kt = clamp((tf - up - 0.6) / 0.4);
        xt.forEach((v, i) => { const x = this.sx(v); c.globalAlpha = kt; c.beginPath(); c.moveTo(x, py + ph - 9); c.lineTo(x, py + ph + 9); c.stroke(); c.globalAlpha = 1; this.text(c, this.tick(v, X), x, py + ph + 44, TICK, GREY, 'center', clamp(kt * 2 - i * 0.15)); });
        yt.forEach((v, i) => { const y = this.sy(v); if (v === Y.from && xt.includes(X.from)) return; c.globalAlpha = kt; c.beginPath(); c.moveTo(px - 9, y); c.lineTo(px + 9, y); c.stroke(); c.globalAlpha = 1; this.text(c, this.tick(v, Y), px - 16, y + 12, TICK, GREY, 'right', clamp(kt * 2 - i * 0.15)); });
        // the axes' titles in their quantities' colours: x's centred under its ticks, y's over the axis's top
        this.label(c, this.axisTitle(X), px + pw / 2, Math.min(py + ph + 92, FLOOR - 8), LABEL, this.col(X.q), 'center', kt, tf);
        this.label(c, this.axisTitle(Y), px + 24, py - 22, LABEL, this.col(Y.q), 'left', kt, tf);
        // the curve swept on (ShowCreation), its area trailing behind, the tracer at its tip
        const curve = this.col(pl.q);
        if (this.f && u > 0) {
          const n = 160, pts: P[] = [];
          for (let i = 0; i <= n; i++) { const xv = X.from + ((xDrawn - X.from) * i) / n, yv = this.f(xv); if (Number.isFinite(yv)) pts.push([this.sx(xv), clamp(this.sy(yv), py - 40, py + ph)]); }
          if (pts.length > 1) {
            c.save(); c.beginPath(); c.rect(px, py - 40, pw + 40, ph + 40); c.clip();
            if (pl.area !== false) {
              c.globalAlpha = 0.2; c.fillStyle = curve;
              c.beginPath(); c.moveTo(pts[0]![0], py + ph); pts.forEach(([x, y]) => c.lineTo(x, y)); c.lineTo(pts.at(-1)![0], py + ph); c.closePath(); c.fill();
              c.globalAlpha = 1;
            }
            c.strokeStyle = curve; c.lineWidth = 7; c.lineJoin = 'round';
            c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
            c.restore();
            // the tracer: dashed drop lines to both axes in their quantities' colours, its dot with a soft glow
            const yv = this.f(xNow), tx = this.sx(xNow), ty = clamp(this.sy(yv), py - 40, py + ph);
            look = [tx, ty];
            c.setLineDash([10, 9]); c.lineWidth = 3; c.globalAlpha = 0.85;
            c.strokeStyle = this.col(X.q); c.beginPath(); c.moveTo(tx, ty); c.lineTo(tx, py + ph); c.stroke();
            c.strokeStyle = this.col(Y.q); c.beginPath(); c.moveTo(tx, ty); c.lineTo(px, ty); c.stroke();
            c.setLineDash([]); c.globalAlpha = 1;
            const glow = c.createRadialGradient(tx, ty, 0, tx, ty, 40); glow.addColorStop(0, curve); glow.addColorStop(1, 'rgba(0,0,0,0)');
            c.globalAlpha = 0.45; c.fillStyle = glow; c.beginPath(); c.arc(tx, ty, 40, 0, Math.PI * 2); c.fill(); c.globalAlpha = 1;
            c.fillStyle = curve; c.beginPath(); c.arc(tx, ty, 13, 0, Math.PI * 2); c.fill();
            // its coordinates beside it, (x, y) in their quantities' colours, where no stroke or label is; left out
            // beside a mark that has landed (the mark's label says it)
            const near = this.marks.some((m) => Number.isFinite(m.x) && Number.isFinite(m.y) && tf >= m.t0 && Math.hypot(this.sx(m.x!) - tx, this.sy(m.y!) - ty) < 90);
            if (!near && Number.isFinite(yv)) {
              const dig = (a: Axis) => (Math.abs(a.to - a.from) < 5 ? 2 : Math.abs(a.to - a.from) < 50 ? 1 : 0);
              const toks: Tok[] = ['(', { n: `${X.prefix ?? ''}${mathFmt(xNow, dig(X))}${unitOf(X.unit)}`, q: X.q }, ',', { n: `${Y.prefix ?? ''}${mathFmt(yv, dig(Y))}${unitOf(Y.unit)}`, q: Y.q }, ')'];
              const [w, a, d] = this.measure(c, toks, 36);
              const drops: Box[] = [[tx - 5, ty, tx + 5, py + ph], [px, ty - 5, tx, ty + 5], [tx - 18, ty - 18, tx + 18, ty + 18]];
              const b = this.room(w, a, d, [tx, ty], [...this.taken, ...drops]);
              if (b) this.label(c, toks, b[0] + 6, b[1] + 4 + a, 36, GREY, 'left', 1, tf);
            }
          }
        }
        // the marks: a value ruled across, a time dropped to its axis, a point on the curve with a Flash
        for (const m of this.marks) {
          const k = smoothM(clamp((tf - m.t0) / 0.5));
          if (k <= 0) continue;
          const css = this.col(m.q), hasX = Number.isFinite(m.x), hasY = Number.isFinite(m.y);
          const x = hasX ? this.sx(m.x!) : px + pw, y = hasY ? this.sy(m.y!) : py + ph;
          c.strokeStyle = css; c.lineWidth = 3.5; c.setLineDash([14, 10]);
          if (hasY) { c.beginPath(); c.moveTo(px, y); c.lineTo(px + (hasX ? x - px : pw) * k, y); c.stroke(); }
          if (hasX) { c.beginPath(); c.moveTo(x, hasY ? y : py); c.lineTo(x, (hasY ? y : py) + ((py + ph) - (hasY ? y : py)) * k); c.stroke(); }
          c.setLineDash([]);
          if (hasX && hasY) {
            c.fillStyle = css; c.beginPath(); c.arc(x, y, 15 * k, 0, Math.PI * 2); c.fill();
            // manim's Flash (animate's flashAt): 12 short lines burst out in pure yellow and vanish in 0.45 s
            const fk = clamp((tf - m.t0) / 0.45);
            if (fk > 0 && fk < 1) {
              const r0 = 30 + 39 * smoothM(fk), r1 = 30 + 75 * smoothM(fk * 1.4);
              c.strokeStyle = FLASH; c.lineWidth = 4; c.globalAlpha = 1 - fk;
              for (let j = 0; j < 12; j++) { const a = (j / 12) * Math.PI * 2; c.beginPath(); c.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0); c.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1); c.stroke(); }
              c.globalAlpha = 1;
            }
          }
          // its label in the room found for it (none: left out)
          if (m.box && m.label) { const [, a] = this.measure(c, m.label, m.size!); this.label(c, m.label, m.box[0] + 6, m.box[1] + 4 + a, m.size!, css, 'left', k, tf); }
        }
      }
      // the picture: manim's outlined shapes drawn on (DrawBorderThenFill), the moving parts moving with the tracer
      if (this.picture.length) {
        const { k, dx, dy } = this.pfit;
        for (const g of this.picture) {
          const a = clamp((tf - g.t0) / 0.6);
          if (a <= 0) continue;
          const x = g.s, css = this.col(x.q), [bx, by, bw, bh] = g.box, fo = Array.isArray(x.follow) && x.follow.length === 2 ? x.follow : [0, 0];
          const open = !!(x.line || x.brace || x.arc || (x.path && !/z\s*$/i.test(x.path)));
          c.save();
          c.translate(dx, dy); c.scale(k, k);
          c.translate((Number(fo[0]) || 0) * uT, (Number(fo[1]) || 0) * uT);
          if (Number(x.turn)) { c.translate(bx + bw / 2, by + bh / 2); c.rotate(((Number(x.turn) * Math.PI) / 180) * uT); c.translate(-(bx + bw / 2), -(by + bh / 2)); }
          if (x.grow === 'x' || x.grow === 'y') { c.beginPath(); x.grow === 'x' ? c.rect(bx - 20, by - 20, (bw + 40) * uT, bh + 40) : c.rect(bx - 20, by + bh + 20 - (bh + 40) * uT, bw + 40, (bh + 40) * uT); c.clip(); }
          const fillA = clamp(Number.isFinite(x.fill) ? Number(x.fill) : open ? 0 : 0.3), lw = (Number(x.width) > 0 ? Number(x.width) : x.brace ? 4 : 5) / k, per = 2 * (bw + bh) * 1.3 + 1;
          if (fillA > 0 && !open) { c.globalAlpha = fillA * smoothM(clamp(a * 1.6 - 0.6)); c.fillStyle = css; c.fill(g.p); }
          c.globalAlpha = 1; c.strokeStyle = css; c.lineWidth = lw; c.lineJoin = 'round'; c.lineCap = 'round';
          c.setLineDash(x.dash ? [16 / k, 12 / k] : [per * smoothM(a), per]);
          c.stroke(g.p);
          if (x.arrow && a >= 1) { c.fillStyle = css; c.fill(g.p); }
          c.restore();
        }
      }
      // the pi hero, low right: it arrives with the axes, watches the tracer, its eyes wide and a hop at each mark,
      // happy once the curve is drawn
      {
        const t0 = (this.at[0] ?? s) + 0.6, ka = EASE.enter(clamp((tf - t0) / 0.5));
        const hit = this.marks.map((m) => tf - m.t0).filter((d) => d >= 0 && d < 0.9).sort((a, b) => a - b)[0];
        const done = tf > this.sweep.t0 + this.sweep.dur + 0.3;
        piHero(c, HERO[0], HERO[1], 1.05, { look, alpha: ka, frame: frameIdx(f.t), mood: hit !== undefined ? 'wow' : done ? 'happy' : 'calm', hop: hit !== undefined ? clamp(hit / 0.6) : 0 });
      }
      // the formula: written on, then each step turning into the next on its word; the live readout under it
      const style = { x: CX, y: this.formulaY, size: this.size, t: tf, on: 'ink' as const, align: 'center' as const };
      const at = this.at, steps = this.steps.map((st) => this.tokens(st, 0));
      if (steps.length) {
        let i = 0;
        while (i + 1 < steps.length && tf >= at[i + 1]!) i++;
        if (i === 0) drawFormula(c, steps[0]!, { ...style, t0: at[0] });
        else formulaMorph(c, steps[i - 1]!, steps[i]!, { ...style, t0: at[i] });
      }
      // the live readout under it while the tracer moves; once the formula's numbers land it fades, so one number
      // stands at a time (with the law alone, it stays and ends on the answer)
      const gone = this.at.length > 1 ? 1 - clamp((tf - this.at[1]!) / 0.4) : 1;
      if (this.readout.length && pl && X && gone > 0) drawFormula(c, this.tokens(this.readout, xNow), { x: CX, y: this.readY, size: READ, t: tf, t0: this.sweep.t0 - 0.2, on: 'ink', align: 'center', alpha: gone });
      c.restore();
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, out);
    // (the one clean style, as manim renders it: no grain, no glow, no lens fringe on its rules and letters)
    return { grain: 0, ca: 0 };
  }
}
