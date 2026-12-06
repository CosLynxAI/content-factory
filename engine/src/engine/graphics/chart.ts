// Charts that build as they are said, one chart one point: every mark is a solid block with body (a lit face, a
// shaded side and top, a grain in the material, a contact shadow on the ground along the shot's light), standing on
// one heavy floor; no tick grid, no axis words, no legend. The hero is the accent and its figure is set big in the
// film's key face; every other block recedes into one deep tone with its figure small. A label belongs to its mark
// (set in the block's foot, or over its figure where the block is too short), and the yardstick that gives the number
// its meaning is drawn in: a reference rule at a known value (ref) and the measured span from it to the hero (span).
// A block rises with weight: off the mark at once, 6% past its value and settling back (EASE.pop), its figure counting
// front-loaded and never past the true value. Geometry is value-true once settled: a 70% bar is 70% of its track.
// A plot that runs down to the hero's foot keeps its words above `wordsAbove`.
//
//   const chart = new Chart({ rect: [160, 640, 800, 560], y: { domain: [0, 180] } });
//   chart.axes(ctx, tf, t0);
//   chart.bars(ctx, tf, [{ label: '2016', value: 100 }, { label: '2023', value: 146, hero: true, t0: said('46%') - Chart.REACH * chart.grow }]);
//   chart.span(ctx, tf, 100, 146, bars[1], '+46%', said('46%'));
import { TYPE, font, layout } from '../type';
import { markCanvas, markUnsourced, MIN_LABEL } from '../legible';
import { LANG, H } from '../../format';
import { clamp, EASE, DUR, STAGGER, mulberry32 } from '../util';
import { logEnter } from '../motionlog';
import { HEX, mix, shade, light, parseColour } from '../palette';
import { swatch, typeColor, type Surface } from './swatch';
import { castShadow } from './shadow';
import { paper, type PaperKind } from './props';

type Rect = [number, number, number, number];

/**
 * A bar rect stays positive-height even when its value runs below the baseline.
 * @internal
 */
export const barRect = (x: number, base: number, end: number, width: number): Rect => [x, Math.min(base, end), width, Math.abs(base - end)];
/**
 * Figure baseline at a bar's end, below a negative bar and above a positive one, lifted into the read area if needed.
 * @internal
 */
export const barFigureY = (end: number, size: number, lift: number, negative: boolean) => negative ? end + size + 14 - lift : end - 16 - lift;

/** A block's rise (0..1 of its time): EASE.pop, 6% past its value at ~62% and settling back. */
const rise = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : EASE.pop(u));
/** Where in its rise a block first reaches its value (so a caller lands it on its word: t0 = word - REACH * grow). */
const REACH = (() => { let u = 0; while (u < 1 && rise(u) < 1) u += 0.001; return u; })();

export interface Axis {
  domain: [number, number];
  /** Appended to figures ('%', ' m'). */
  unit?: string;
  /** Formats figures instead (the unit is then not appended). */
  format?: (v: number) => string;
  /** Figures from 100,000 up in compact units (146K, 1.2M; default true): false keeps every digit. */
  compact?: boolean;
  /**
   * The scale changing on its word (a newcomer arriving that would not fit): to `domain` from `at` over `dur` s
   * (default 0.7) on EASE.move. Every mark keeps its value: only the scale moves, so the blocks already standing shrink
   * (a newcomer landed at the old scale first runs out through the frame's top, then comes back into it).
   */
  then?: { domain: [number, number]; at: number | undefined; dur?: number };
}

export interface ChartOpts {
  /** The plot area on screen [x, y, w, h]: the blocks stand on its foot and their words ride inside it. */
  rect: Rect;
  y: Axis;
  /** What it is drawn on (default 'ink'). */
  on?: Surface;
  /** Label size (default 44: readable on a phone); the hero's figure is about 2.6 times it. */
  label?: number;
  /**
   * The screen y the chart's words keep above (CAPTIONS.top - 12: the factory's captions and Instagram's caption cover
   * what is under it), whatever the camera does; the blocks run on under it. A figure whose block top is under it
   * stands just above it on a leader down to the block.
   */
  wordsAbove?: number;
  /** How long a block takes to rise (s, default 0.75): it first reaches its value at REACH of it. */
  grow?: number;
  /**
   * Where the figures come from (the fact's source: 'Source: IEA, 2024'), set in the label face under the floor once it
   * draws. Every figure on screen comes from a fact, so a chart that draws data without one is listed in the BROWSER
   * LOG; `null` says on purpose that it has none (an illustration, not data).
   */
  source?: string | null;
  /**
   * The blocks' stock (props.ts PaperKind: 'card', 'kraft', 'newsprint', ...): each face is that paper, its fibre and
   * mottle tinted to the block's tone, lit as a block is. Without it a fine grain.
   */
  material?: PaperKind;
}

export interface BarDatum {
  label: string;
  value: number;
  /** The hero bar (the accent, its figure big; the others recede). */
  hero?: boolean;
  /**
   * When this block starts to rise (default: bars()'s `t0` option plus STAGGER.item, 0.05 s, per bar). With neither,
   * it stands risen from film time 0. To land it on its word: word - Chart.REACH * grow.
   */
  t0?: number;
  /** The figure on top (default the value with the axis's unit). */
  figure?: string;
  /**
   * Material: the bar is this picture (a photo or a cut-out: a stack of the real thing, a tower, a person), cropped to the
   * bar's full height and shown up to the height reached, the value-true geometry unchanged; the hero keeps an accent rule
   * on its top.
   */
  fill?: CanvasImageSource & { width: number; height: number };
  /** The real thing resting on the block's top (a cut-out: a stack of bills, a chip, a crown), riding it as it rises. */
  cap?: CanvasImageSource & { width: number; height: number };
}

/** The grain a block's material carries (one seeded tile, made once a page). */
let grainTile: HTMLCanvasElement | null = null;
function grain() {
  if (grainTile) return grainTile;
  const cv = document.createElement('canvas'), n = 128, r = mulberry32(17);
  cv.width = cv.height = n;
  const g = cv.getContext('2d')!;
  for (let i = 0; i < 2600; i++) {
    const light = r() < 0.5;
    g.fillStyle = light ? `rgba(255,255,255,${0.05 + r() * 0.1})` : `rgba(0,0,0,${0.06 + r() * 0.12})`;
    g.fillRect(Math.floor(r() * n), Math.floor(r() * n), 1 + Math.floor(r() * 2), 1);
  }
  return (grainTile = cv);
}

/** A value-true plot in `rect`: axes() (its floor), bars(), waterfall(), ranks(), ref() and span() each build from their own start time. */
export class Chart {
  /** Where in its rise a block first reaches its value (0..1 of `grow`). */
  static readonly REACH = REACH;
  readonly sw: ReturnType<typeof swatch>;
  private lab: number;
  /** A block's rise (s). */
  readonly grow: number;

  constructor(readonly o: ChartOpts) {
    this.sw = swatch(o.on ?? 'ink');
    this.lab = o.label ?? 44;
    this.grow = o.grow ?? 0.75;
    const { domain } = o.y;
    if (!(domain[1] > domain[0])) throw new Error(`Chart: invalid y domain [${domain.join(', ')}]`);
  }

  /** How far the scale has changed (Axis.then) at the time the last drawing call was given. */
  private kData = 0;

  /** Sets the rescale's progress for t (each drawing call starts with it); returns it. */
  rescaled(t: number) {
    const th = this.o.y.then;
    if (!th || th.at === undefined || !Number.isFinite(th.at)) return (this.kData = 0);
    logEnter('rescale', 'move', th.at, th.at + (th.dur ?? 0.7));
    return (this.kData = EASE.move(clamp((t - th.at) / (th.dur ?? 0.7))));
  }

  private yOn(v: number, [a, b]: [number, number]) {
    const [, y0, , h] = this.o.rect;
    return y0 + h - ((v - a) / (b - a)) * h;
  }

  /** Screen y of a value (mid-rescale, between its two scales). */
  y(v: number, k = this.kData) {
    const ax = this.o.y, A = this.yOn(v, ax.domain);
    return !ax.then || k <= 0 ? A : A + (this.yOn(v, ax.then.domain) - A) * k;
  }

  /**
   * A figure while it reads v on its way to d.value: the axis's format at the final value's decimals, or d.figure with
   * its number counting (when that number is the value: "146", "$1.2B"); a figure that says something else ("+46%")
   * is set as it is.
   */
  private figureAt(d: BarDatum, v: number) {
    const dec = decimalsOf(d.value);
    if (d.figure === undefined) return this.fmt(Math.round(v * 10 ** dec) / 10 ** dec, d.value);
    const m = /^(.*?)(\d[\d,]*(?:\.\d+)?)(.*)$/.exec(d.figure);
    if (!m || Math.abs(Math.abs(parseFloat(m[2]!.replace(/,/g, ''))) - Math.abs(d.value)) > 1e-9 * Math.max(1, Math.abs(d.value))) return d.figure;
    const fd = (m[2]!.split('.')[1] ?? '').length;
    let n = Math.abs(v).toFixed(fd);
    if (m[2]!.includes(',')) n = n.replace(/^\d+/, (w) => w.replace(/\B(?=(\d{3})+$)/g, ','));
    return `${m[1]}${n}${m[3]}`;
  }

  /** A figure: the axis's format, or fmtFigure's (separators, compact units, the channel's language). */
  private fmt(v: number, as?: number) {
    const ax = this.o.y;
    return ax.format ? ax.format(v) : fmtFigure(v, { unit: ax.unit, compact: ax.compact, as: Math.max(Math.abs(as ?? 0), ...ax.domain.map(Math.abs)) });
  }

  /**
   * Sets a figure in tabular columns (every digit as wide as the widest), laid out at its landed text `full` so a
   * figure counting up never moves. `align` places the landed figure's box on x. Returns the box [x0, x1].
   */
  private tabular(c: CanvasRenderingContext2D, fig: string, full: string, x: number, y: number, fam: string, size: number, align: 'center' | 'left' = 'center') {
    const col = Math.max(...'0123456789'.split('').map((d) => layout(d, fam, size).width));
    const adv = (ch: string) => (/\d/.test(ch) ? col : layout(ch, fam, size).width);
    const width = (s: string) => Array.from(s).reduce((a, ch) => a + adv(ch), 0);
    const W0 = width(full), x0 = align === 'center' ? x - W0 / 2 : x;
    let px = x0 + W0 - width(fig);
    c.textAlign = 'left';
    for (const ch of Array.from(fig)) { const w = adv(ch); c.fillText(ch, /\d/.test(ch) ? px + (w - layout(ch, fam, size).width) / 2 : px, y); px += w; }
    return [x0, x0 + W0] as const;
  }

  /** The source line under the floor (ChartOpts.source), fading in from t0; a chart without one is listed. */
  private sourceLine(c: CanvasRenderingContext2D, t: number, t0: number) {
    const src = this.o.source;
    if (src === undefined) { markUnsourced(`a chart in [${this.o.rect.map(Math.round).join(', ')}]`); return; }
    if (!src) return;
    const [x0, y0, , h] = this.o.rect, fam = TYPE.label, size = Math.max(MIN_LABEL, this.lab * 0.62), a = EASE.enter(clamp((t - t0 - 0.3) / 0.4));
    if (a <= 0) return;
    const sw = layout(src, fam, size).width, under = y0 + h + 22 + size * 0.8;
    const low = this.room(c, x0, under) >= 0, x = low ? x0 : x0 + this.o.rect[2] - sw, y = low ? under : y0 + size;
    c.save();
    c.font = font(fam, size); c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.globalAlpha = a; c.fillStyle = this.sw.type(0.8);
    c.fillText(src, x, y);
    if (a >= 1) markCanvas(c, { text: src, box: [x, y - size * 0.74, x + sw, y], color: typeColor(this.o.on, this.sw.type(0.8)), family: fam, kind: 'label', size });
    c.restore();
  }

  /** How far a word whose foot is at sheet (x, y) sits above `wordsAbove` on screen, in screen px (Infinity without it). */
  private room(c: CanvasRenderingContext2D, x: number, y: number) {
    if (this.o.wordsAbove === undefined) return Infinity;
    const T = c.getTransform();
    return this.o.wordsAbove - (T.b * x + T.d * y + T.f);
  }

  /** How far (sheet px) a word whose foot is at sheet (x, y) is lifted to stand just above `wordsAbove` on screen (0 when it is above). */
  private lift(c: CanvasRenderingContext2D, x: number, y: number) {
    const room = this.room(c, x, y), d = c.getTransform().d;
    return room < 0 && d > 0 ? -room / d : 0;
  }

  /** A leader from a lifted word's foot down to what it names. */
  private leader(c: CanvasRenderingContext2D, x: number, y0: number, y1: number) {
    c.save();
    c.strokeStyle = this.sw.type(0.7); c.lineWidth = 3; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y1); c.stroke();
    c.restore();
  }

  /** The tone every block but the hero takes: one deep tone of the film's palette, never a pale grey. */
  private get rest() { return this.o.on === 'bone' ? mix(HEX.ink, HEX.graphite, 0.3) : mix(HEX.graphite, HEX.ash, 0.45); }
  /** A block's colour: the hero's the accent. */
  private tone(hero?: boolean) { return hero ? HEX.signal : this.rest; }

  /** The type colour that reads on a fill: the palette's ink or bone, whichever is further from it in lightness. */
  private onFill(fill: string) {
    const L = (s: string) => { const [r, g, b] = parseColour(s).lin; return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const f = L(fill);
    return Math.abs(L(HEX.ink) - f) >= Math.abs(L(HEX.bone) - f) ? HEX.ink : HEX.bone;
  }

  /** A block's depth (px): its side and top faces' run. */
  private depth(w: number) { return clamp(w * 0.16, 8, 34); }

  /**
   * One solid block over [x, y, w, h]: its contact shadow on the ground along the shot's light, its front face lit from
   * above, a shaded side on the right and a lit top (`top` false for a block hanging under the floor), the material's
   * grain over all three. On 'print' a flat fill (a plate's inks are its own shading).
   */
  private block(c: CanvasRenderingContext2D, [x, y, w, h]: Rect, colour: string, o: { top?: boolean; side?: boolean; shadow?: boolean; depth?: number } = {}) {
    if (w <= 0 || h <= 0.5) return;
    if (this.o.on === 'print') { c.fillStyle = colour === HEX.signal ? this.sw.accent(1) : this.sw.rule(0.9); c.fillRect(x, y, w, h); return; }
    const d = o.depth ?? this.depth(w), dy = d * 0.62, top = o.top ?? true, side = o.side ?? true;
    const front = new Path2D(); front.rect(x, y, w, h);
    const sideP = new Path2D(); sideP.moveTo(x + w, y); sideP.lineTo(x + w + d, y - dy); sideP.lineTo(x + w + d, y + h - dy); sideP.lineTo(x + w, y + h); sideP.closePath();
    const topP = new Path2D(); topP.moveTo(x, y); topP.lineTo(x + d, y - dy); topP.lineTo(x + w + d, y - dy); topP.lineTo(x + w, y); topP.closePath();
    if (o.shadow ?? true) {
      // (a standing block lays its shadow on the floor, long along the light; a hanging one only its contact)
      if (top) castShadow(c, () => { const L = Math.min(h * 0.35, 140); c.beginPath(); c.moveTo(x, y + h); c.lineTo(x + w + d, y + h - dy); c.lineTo(x + w + d + L * 0.55, y + h - dy + L * 0.5); c.lineTo(x + L * 0.55, y + h + L * 0.5); c.closePath(); c.fill(); }, { height: 0.9, contact: 0.6 });
      castShadow(c, () => { c.beginPath(); c.rect(x, y, w + (side ? d : 0), h); c.fill(); }, { height: 0.35, contact: 1.4 });
    }
    c.save();
    const m = this.o.material;
    if (m) {
      // the stock: the paper tinted to the block's tone on every face, lit from above, its side in shade
      c.fillStyle = paper(c, m, colour); c.fill(front); if (side) c.fill(sideP); if (top && side) c.fill(topP);
      const g = c.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, 'rgba(255,255,255,0.16)'); g.addColorStop(0.35, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,0.24)');
      c.fillStyle = g; c.fill(front);
      if (side) { c.fillStyle = 'rgba(0,0,0,0.42)'; c.fill(sideP); }
      if (top && side) { c.fillStyle = 'rgba(255,255,255,0.3)'; c.fill(topP); }
    } else {
      const g = c.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, light(colour, 0.14)); g.addColorStop(0.35, colour); g.addColorStop(1, shade(colour, 0.22));
      c.fillStyle = g; c.fill(front);
      if (side) { c.fillStyle = shade(colour, 0.42); c.fill(sideP); }
      if (top && side) { c.fillStyle = light(colour, 0.32); c.fill(topP); }
    }
    // the grain over its faces (a stock carries its own)
    const pat = m ? null : c.createPattern(grain(), 'repeat');
    if (pat) {
      c.save(); c.clip(front); c.fillStyle = pat; c.fillRect(x, y, w, h); c.restore();
      if (side) { c.save(); c.clip(sideP); c.fillStyle = pat; c.fillRect(x + w, y - dy, d, h + dy); c.restore(); }
    }
    // (the lit edge where the top meets the front catches the light)
    c.fillStyle = light(colour, 0.5); c.fillRect(x, y, w, Math.min(2.5, h));
    c.restore();
  }

  /**
   * The floor the blocks stand on, built from t0: one heavy rule drawn across on EASE.enter in DUR.move (0.35 s), the
   * source line under it. No ticks, no grid, no axis words: the figures ride the marks and the yardstick is drawn in.
   */
  axes(c: CanvasRenderingContext2D, t: number, t0: number) {
    const [x0, , w] = this.o.rect, k = EASE.enter(clamp((t - t0) / DUR.move));
    this.rescaled(t);
    logEnter('axis', 'draw', t0, t0 + DUR.move, { n: 0 });
    const base = this.y(Math.max(this.o.y.domain[0], 0));
    c.save();
    // the stage floor the blocks stand on, across the whole frame: its own tone of the ground, deepest at its edge
    if (this.o.on !== 'print' && k > 0) {
      const g = c.createLinearGradient(0, base, 0, base + 520), bone = this.o.on === 'bone';
      g.addColorStop(0, bone ? shade(HEX.bone, 0.2) : light(HEX.ink, 0.12)); g.addColorStop(1, bone ? shade(HEX.bone, 0.06) : light(HEX.ink, 0.04));
      c.globalAlpha = k; c.fillStyle = g; c.fillRect(x0 - 4000, base, w + 8000, 4000); c.globalAlpha = 1;
    }
    c.lineCap = 'butt';
    c.strokeStyle = this.sw.type(0.92);
    c.lineWidth = 6;
    c.beginPath(); c.moveTo(x0 - 4000, base + 3); c.lineTo(x0 - 4000 + (w + 8000) * k, base + 3); c.stroke();
    c.restore();
    this.sourceLine(c, t, t0);
  }

  /** A label's face and size fitted to `room` px (on two lines where one would not fit, split where the longer line is shortest). */
  private fitLabel(text: string, room: number, want = this.lab) {
    const fam = TYPE.claim;
    let lines = [text];
    if (layout(text, fam, want).width > room && text.includes(' ')) {
      const ws = text.split(' ');
      lines = ws.slice(1).map((_, i) => [ws.slice(0, i + 1).join(' '), ws.slice(i + 1).join(' ')]).sort((a, b) => Math.max(...a.map((l) => layout(l, fam, want).width)) - Math.max(...b.map((l) => layout(l, fam, want).width)))[0]!;
    }
    const size = Math.max(MIN_LABEL, Math.min(want, ...lines.map((l) => (want * room) / Math.max(1, layout(l, fam, want).width))));
    return { lines, size, w: Math.max(...lines.map((l) => layout(l, fam, size).width)), h: size * (1.05 * (lines.length - 1) + 0.8), fam };
  }

  /** Sets a fitted label centred on cx, its last line's baseline at y (marked once `mark`). */
  private setLabel(c: CanvasRenderingContext2D, L: ReturnType<Chart['fitLabel']>, text: string, cx: number, y: number, ink: string, mark: boolean) {
    const lh = L.size * 1.05, n = L.lines.length;
    c.font = font(L.fam, L.size); c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = ink;
    L.lines.forEach((l, i) => c.fillText(l, cx, y - (n - 1 - i) * lh));
    if (mark) markCanvas(c, { text, box: [cx - L.w / 2, y - L.size * 0.74 - (n - 1) * lh, cx + L.w / 2, y + L.size * 0.12], color: typeColor(this.o.on, ink), family: L.fam, kind: 'label', size: L.size });
  }

  /**
   * A block's words: its figure over its top (the hero's big in the key face and the accent, the others' small),
   * counting the value reached, never past it; its label in the block's foot when the block is tall enough, else over
   * the figure. Kept above `wordsAbove` (a lifted figure stands on a leader down to its block).
   */
  private words(c: CanvasRenderingContext2D, d: BarDatum, k: number, landed: boolean, x: number, top: number, bw: number, room: number, base: number, full: string, label: string | null, end = top, heroFit = 1.5) {
    const cx = x + bw / 2, negative = d.value < 0, fam = TYPE.key;
    const want = this.lab * (d.hero ? 2.6 : 1.2), fit = d.hero ? room * heroFit : room;
    const size = Math.max(MIN_LABEL, Math.min(want, (want * fit) / Math.max(1, layout(full, fam, want).width)));
    const ink = d.hero ? this.sw.accentType(1) : this.sw.type(1);
    const lift = this.lift(c, cx, negative ? top + size + 14 : top - 18), fy = barFigureY(top, size, lift, negative) - (negative ? 0 : 6 + this.depth(bw) * 0.62);
    const fig = landed ? full : this.figureAt(d, d.value * clamp(k));
    // through a rescale: a newcomer past the old scale's top shows its words only as the scale lands (they would cross
    // the title on its way down); the blocks it crushes let their words go (one point: the rest recedes)
    const th = this.o.y.then;
    const fade = !th ? 1 : d.value > this.o.y.domain[1] ? clamp((this.kData - 0.92) / 0.08) : d.hero ? 1 : 1 - this.kData;
    if (fade <= 0) return;
    // (a figure landed out past the frame's top is not read yet)
    const T = c.getTransform();
    landed = landed && fade >= 1 && T.d * (fy - size) + T.f >= 0;
    c.save();
    c.globalAlpha = clamp(k * 2) * fade;
    if (lift > 24) this.leader(c, cx, negative ? fy - size : fy + 14, negative ? top + 8 : top - 8);
    c.font = font(fam, size); c.textBaseline = 'alphabetic'; c.fillStyle = ink;
    // (a figure wider than its block slides in from the plot's edge rather than leave the frame)
    const [rx0, , rw] = this.o.rect, half = layout(full, fam, size).width / 2;
    const [bx0, bx1] = this.tabular(c, fig, full, Math.max(rx0 - 40 + half, Math.min(cx, rx0 + rw + 40 - half)), fy, fam, size);
    if (landed) markCanvas(c, { text: fig, box: [bx0, fy - size * 0.75, bx1, fy], color: typeColor(this.o.on, ink), family: fam, kind: 'label', size });
    if (label) {
      // (in the block's foot while it holds it, lifted above `wordsAbove` and still clear of its top; else over the figure)
      // (printed in the block's foot when the settled block holds it clear of its figure, shown as the block rises over
      // it; else riding over the figure)
      // (a hanging block's label under the level it hangs from)
      const L = this.fitLabel(label, bw - 20), ly = negative ? base + 16 + L.h : base - 18 - this.lift(c, cx, base - 18);
      const inside = negative ? this.lift(c, cx, ly) === 0 && ly + 20 < end : this.lift(c, cx, end - 18) === 0 && ly - L.h > end + 24;
      if (inside) {
        c.save(); c.beginPath(); c.rect(x, Math.min(top, base), bw, Math.abs(base - top)); c.clip();
        this.setLabel(c, L, label, cx, ly, this.onFill(this.tone(d.hero)), landed);
        c.restore();
      } else {
        const O = this.fitLabel(label, room);
        this.setLabel(c, O, label, cx, negative ? fy + O.size + 12 : fy - size * 0.82 - 12, this.sw.type(0.9), landed);
      }
    }
    c.restore();
  }

  /**
   * Bars across the plot, solid blocks: each rises from its t0 over `grow` (EASE.pop: 6% past its value, settling),
   * its figure riding its top counting the value reached; the hero in the accent with its figure big, the rest in one
   * deep tone; labels in the blocks' feet. `o.t0`: when bars without their own t0 start (STAGGER.item apart); `o.gap`:
   * the share of each slot left empty (default 0.2). Returns the bars' rects (settled, value-true).
   */
  bars(c: CanvasRenderingContext2D, t: number, data: BarDatum[], o: { t0?: number; gap?: number } = {}) {
    const [x0, , w] = this.o.rect, n = data.length;
    this.rescaled(t);
    const slot = w / Math.max(1, n), bw = slot * (1 - (o.gap ?? 0.2)) - this.depth(slot) * 0.5;
    const base = this.y(Math.max(this.o.y.domain[0], 0));
    const out: Rect[] = [];
    // (the hero last: its figure and its shadow over its neighbours')
    const order = data.map((d, i) => i).sort((a, b) => Number(!!data[a]!.hero) - Number(!!data[b]!.hero));
    const drawn: Rect[] = [];
    for (const i of order) {
      const d = data[i]!, start = d.t0 ?? (o.t0 ?? 0) + i * STAGGER.item;
      if (d.t0 !== undefined || o.t0 !== undefined) logEnter('bar', 'build', start, start + this.grow, { label: d.label });
      const u = clamp((t - start) / this.grow), g = rise(u), x = x0 + slot * i + (slot - bw) / 2 - this.depth(slot) * 0.25;
      const end = this.y(d.value), top = base + (end - base) * g;
      if (g > 0) {
        const r = barRect(x, base, top, bw);
        if (d.fill) this.material(c, d.fill, barRect(x, base, end, bw), r, d.hero, d.value < 0);
        else this.block(c, r, this.tone(d.hero), { top: d.value >= 0 });
        const capH = d.cap && d.value >= 0 ? this.cap(c, d.cap, x + (bw + this.depth(bw)) / 2, top - this.depth(bw) * 0.2, slot) : 0;
        const full = d.figure ?? this.fmt(d.value);
        this.words(c, d, EASE.enter(clamp(u / REACH)), u >= 1, x, top - capH, bw, slot * 0.96, base, full, d.label, end);
      }
      drawn[i] = barRect(x, base, end, bw);
    }
    for (let i = 0; i < n; i++) out.push(drawn[i]!);
    return out;
  }

  /** A cut-out resting on a block's top face (its foot centred on (cx, foot)); returns how far it stands above it. */
  private cap(c: CanvasRenderingContext2D, img: CanvasImageSource & { width: number; height: number }, cx: number, foot: number, slot: number) {
    const [w, h] = capSize(img, slot);
    castShadow(c, () => { c.beginPath(); c.rect(cx - w * 0.4, foot - 8, w * 0.8, 12); c.fill(); }, { height: 0.25, contact: 1.2 });
    c.drawImage(img, cx - w / 2, foot - h * 0.95, w, h);
    return h * 0.95;
  }


  /**
   * A waterfall: money passing through its adds and cuts, salary to take-home, revenue to profit. Each step floats
   * from the running total before it and rises on its own word (t0) toward the total it leaves; a cut hangs down from
   * the level it starts at, an add stands up; a `total` stands from the floor (the first: where the money starts; a
   * later one: the subtotal, checked against the running total); all solid blocks, a cut in a lighter tone of the
   * rest (what is taken away), the hero in the accent. Its signed figure (+12, −30; a total plain) rides the moving
   * end, counting; its label in its foot or over the figure; a rule carries each total on to the next block once it
   * has landed (`carry: false` leaves them out). It says one thing, what is left: the start, its two biggest moves and
   * what is left (4 steps; past that it warns: merge the small ones). Returns the end total and each rect.
   */
  waterfall(c: CanvasRenderingContext2D, t: number, steps: (BarDatum & { total?: boolean })[], o: { gap?: number; carry?: boolean } = {}): { end: number; boxes: Rect[] } {
    const [x0, , w] = this.o.rect, n = steps.length;
    if (n > 4 && !this.warnedSteps) { this.warnedSteps = true; console.warn(`Chart.waterfall: ${n} steps; a waterfall says what is left: the start, its two biggest moves and what is left (4 steps): merge the small ones`); }
    this.rescaled(t);
    const slot = w / Math.max(1, n), dep = this.depth(slot), bw = slot * (1 - (o.gap ?? 0.22)) - dep * 0.5, base = this.y(Math.max(this.o.y.domain[0], 0));
    let run = 0;
    const lv = steps.map((s, i) => {
      if (s.total) {
        const off = `Chart.waterfall: the total "${s.label}" is ${s.value}, but its steps add up to ${run}`;
        if (i > 0 && Math.abs(s.value - run) > 1e-6 * Math.max(1, Math.abs(run)) && !this.warnedTotals.has(off)) { this.warnedTotals.add(off); console.warn(off); }
        run = s.value;
        return { from: 0, to: run };
      }
      const from = run;
      run += s.value;
      return { from, to: run };
    });
    const boxes: Rect[] = [];
    const cutTone = this.o.on === 'bone' ? mix(this.rest, HEX.bone, 0.45) : mix(this.rest, HEX.ink, 0.35);
    steps.forEach((d, i) => {
      const start = d.t0 ?? 0, x = x0 + slot * i + (slot - bw) / 2 - dep * 0.25, { from, to } = lv[i]!;
      logEnter('bar', 'build', d.t0, start + this.grow, { label: d.label, via: 'waterfall' });
      const u = clamp((t - start) / this.grow), g = rise(u), yFrom = d.total ? base : this.y(from), yTo = this.y(to), yNow = yFrom + (yTo - yFrom) * g;
      const cut = !d.total && d.value < 0, top = Math.min(yFrom, yNow), bot = Math.max(yFrom, yNow);
      // the rule carrying this block's level on to the next one, once it has landed
      if ((o.carry ?? true) && i < n - 1 && u >= 1) {
        const k = EASE.enter(clamp((t - start - this.grow) / 0.3)), nx = x0 + slot * (i + 1) + (slot - bw) / 2 - dep * 0.25;
        c.save(); c.strokeStyle = this.sw.type(0.55); c.lineWidth = 3; c.setLineDash([10, 8]);
        c.beginPath(); c.moveTo(x + bw + dep, yTo); c.lineTo(x + bw + dep + (nx - x - bw - dep) * k, yTo); c.stroke();
        c.restore();
      }
      if (g > 0) {
        this.block(c, [x, top, bw, bot - top], d.hero ? HEX.signal : cut ? cutTone : this.rest, { top: !cut, shadow: !cut || d.hero });
        const v = d.total ? to : d.value, num = this.fmt(Math.abs(v), v);
        const full = d.figure ?? (d.total ? `${to < 0 ? '−' : ''}${num}` : `${d.value < 0 ? '−' : '+'}${num}`);
        // (a cut's words hang from it: its figure under its moving foot, its label inside under the level it leaves)
        if (cut) this.words(c, d, EASE.enter(clamp(u / REACH)), u >= 1, x, bot, bw, slot * 0.98, top, full, d.label, yTo, 1.1);
        else this.words(c, { ...d, value: d.total ? to : d.value }, EASE.enter(clamp(u / REACH)), u >= 1, x, top, bw, slot * 0.98, bot, full, d.label, Math.min(yFrom, yTo), d.hero && i === n - 1 ? 1.3 : 1.1);
      }
      boxes.push([x, top, bw, Math.max(0, bot - top)]);
    });
    return { end: run, boxes };
  }
  private warnedSteps = false;

  private warnedTotals = new Set<string>();

  /**
   * The yardstick: a known value drawn in as a heavy dashed rule across the plot (a target, the old figure, a
   * threshold, the human average), from t0 on EASE.enter in 0.45 s, its label and figure set over its left end.
   */
  ref(c: CanvasRenderingContext2D, t: number, v: number, label: string, t0: number) {
    logEnter('ref', 'draw', t0, t0 + 0.45, { text: label });
    const [x0, , w] = this.o.rect, k = EASE.enter(clamp((t - t0) / 0.45));
    if (k <= 0) return;
    this.rescaled(t);
    const y = this.y(v), x1 = x0 + w + this.depth(w * 0.1);
    c.save();
    c.setLineDash([22, 12]); c.lineCap = 'butt';
    c.strokeStyle = this.sw.type(0.85); c.lineWidth = 5;
    c.beginPath(); c.moveTo(x0 - 12, y); c.lineTo(x0 - 12 + (x1 - x0 + 12) * k, y); c.stroke();
    c.setLineDash([]);
    c.globalAlpha = clamp((k - 0.5) * 2);
    const text = `${label} ${this.fmt(v)}`, fam = TYPE.claim, size = Math.max(MIN_LABEL, this.lab * 0.9), tw = layout(text, fam, size).width;
    const lx = x0 - 12, lift = this.lift(c, lx, y - 12), ly = y - 12 - lift;
    if (lift > 24) this.leader(c, lx + 4, ly + 6, y - 6);
    c.font = font(fam, size); c.fillStyle = this.sw.type(1); c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    c.fillText(text, lx, ly);
    if (k >= 1) markCanvas(c, { text, box: [lx, ly - size * 0.75, lx + tw, ly], color: typeColor(this.o.on, this.sw.type(1)), family: fam, kind: 'label', size });
    c.restore();
  }

  /**
   * The measured span from one value to another, an architect's dimension standing beside a block (its rect, from
   * bars()): two arms at the two levels, the line drawn out from the lower one on EASE.enter in 0.4 s from t0, and its
   * figure ('+46%', '3x') set beside it in the key face and the accent. `side` puts it right of the block (default) or
   * left. The span's ends are the two values' own heights: it reads as true as the blocks do.
   */
  span(c: CanvasRenderingContext2D, t: number, from: number, to: number, block: Rect, text: string, t0: number | undefined, o: { side?: 'right' | 'left' } = {}) {
    logEnter('mark', 'draw', t0, (t0 ?? 0) + 0.4, { via: 'span', text });
    if (t0 === undefined || t < t0) return;
    this.rescaled(t);
    const k = EASE.enter(clamp((t - t0) / 0.4)), right = (o.side ?? 'right') === 'right', dep = this.depth(block[2]);
    const x = right ? block[0] + block[2] + dep + 26 : block[0] - 26, ya = this.y(from), yb = this.y(to), yNow = ya + (yb - ya) * k, arm = 22, dir = right ? 1 : -1;
    c.save();
    c.strokeStyle = this.sw.accentType(1); c.fillStyle = this.sw.accentType(1); c.lineWidth = 5; c.lineCap = 'butt';
    c.beginPath(); c.moveTo(x - arm * dir, ya); c.lineTo(x + arm * dir * 0.6, ya); c.stroke();
    c.beginPath(); c.moveTo(x, ya); c.lineTo(x, yNow); c.stroke();
    if (k >= 1) {
      c.beginPath(); c.moveTo(x - arm * dir, yb); c.lineTo(x + arm * dir * 0.6, yb); c.stroke();
      // arrowheads at both ends
      for (const [yy, s] of [[ya, Math.sign(yb - ya)], [yb, Math.sign(ya - yb)]] as const) { c.beginPath(); c.moveTo(x, yy); c.lineTo(x - 11, yy + 20 * s); c.lineTo(x + 11, yy + 20 * s); c.closePath(); c.fill(); }
    }
    const fam = TYPE.key, want = this.lab * 1.9, size = Math.max(MIN_LABEL, want), tw = layout(text, fam, size).width, my = (ya + yb) / 2 + size * 0.36;
    const a = clamp((t - t0 - 0.25) / 0.25);
    if (a > 0) {
      c.globalAlpha = a; c.font = font(fam, size); c.textBaseline = 'alphabetic'; c.textAlign = right ? 'left' : 'right';
      const tx = x + 22 * dir;
      c.fillText(text, tx, my);
      if (a >= 1) markCanvas(c, { text, box: right ? [tx, my - size * 0.75, tx + tw, my] : [tx - tw, my - size * 0.75, tx, my], color: typeColor(this.o.on, this.sw.accentType(1)), family: fam, kind: 'label', size });
    }
    c.restore();
  }

  /**
   * Ranked rows, a leaderboard: one row per datum down `rect`, largest first: its rank set big in the key face (fixed to
   * the slot), a solid horizontal block scaled on the y axis's domain (value-true length) rising from its t0 as bars()
   * do, its label in the block, its figure at the block's end; the hero in the accent. `after` (the new values, by
   * label) re-sorts them on its word `at`: the values move to their new lengths on EASE.move while each row that
   * changes place lifts, travels and lands (reorder). Returns each row's rect (where it is drawn now) and its move.
   */
  ranks(c: CanvasRenderingContext2D, t: number, data: BarDatum[], o: { after?: Record<string, number>; at?: number; t0?: number } = {}) {
    const [x0, y0, w, h] = this.o.rect, n = data.length, [d0, d1] = this.o.y.domain;
    const order = (val: (d: BarDatum) => number) => [...data].sort((a, b) => val(b) - val(a)).map((d) => d.label);
    const now = (d: BarDatum) => o.after?.[d.label] ?? d.value;
    const moves = reorder(order((d) => d.value), order(now), t, o.after ? o.at : undefined);
    const pitch = h / Math.max(1, n), bh = pitch * 0.7, size = Math.max(MIN_LABEL, Math.min(this.lab, bh * 0.56)), rankSize = Math.max(MIN_LABEL * 1.4, Math.min(bh * 1.05, this.lab * 2.2));
    const figW = Math.max(...data.map((d) => layout(this.fmt(Math.max(d.value, now(d))), TYPE.key, Math.max(MIN_LABEL * 1.15, size * 1.2) * 1.35).width));
    const xb = x0 + layout(String(n), TYPE.key, rankSize).width + 30, bw = Math.max(40, x0 + w - xb - figW - 24 - this.depth(bh));
    const kv = o.after && o.at !== undefined ? EASE.move(clamp((t - o.at - 0.23) / 0.75)) : 0;
    const out: { key: string; rect: Rect; move: RowMove }[] = [];
    c.save();
    c.textBaseline = 'middle';
    // the ranks stay with their slots: the rows move past them
    c.font = font(TYPE.key, rankSize); c.fillStyle = this.sw.type(0.9); c.textAlign = 'left';
    for (let i = 0; i < n; i++) c.fillText(String(i + 1), x0, y0 + pitch * (i + 0.5) + rankSize * 0.04);
    const rows = moves.map((m) => ({ m, d: data.find((x) => x.label === m.key)! })).sort((a, b) => a.m.lift - b.m.lift);
    for (const { m, d } of rows) {
      const i = data.indexOf(d), at = d.t0 ?? (o.t0 ?? 0) + i * STAGGER.item, u = clamp((t - at) / this.grow), g = rise(u);
      if (d.t0 !== undefined || o.t0 !== undefined) logEnter('bar', 'build', at, at + this.grow, { label: d.label });
      const v = d.value + (now(d) - d.value) * kv, len = bw * clamp((v - d0) / (d1 - d0)) * g;
      const cy = y0 + pitch * (m.slot + 0.5), dx = m.arc * 26, s = 1 + 0.04 * m.lift, fill = this.tone(d.hero);
      c.save();
      c.translate(xb + dx, cy); c.scale(s, s); c.translate(-xb, -cy);
      if (m.lift > 0) castShadow(c, () => c.fillRect(xb, cy - bh / 2, len, bh), { height: 0.6 * m.lift });
      this.block(c, [xb, cy - bh / 2, len, bh], fill, { shadow: m.lift === 0, depth: this.depth(bh) });
      if (g > 0) {
        // its figure at the block's end, counting; its label in the block when the shorter of its two lengths holds it
        // (shown as the block runs over it), else after the figure
        const dec = decimalsOf(now(d)), fig = this.fmt(Math.round(Math.min(v, Math.max(d.value, now(d))) * clamp(EASE.enter(clamp(u / REACH))) * 10 ** dec) / 10 ** dec, now(d)), fs = Math.max(MIN_LABEL * 1.15, size * 1.2) * (d.hero ? 1.35 : 1);
        const fx = xb + len + this.depth(bh) + 16;
        const L = this.fitLabel(d.label, bw * 0.9, size), inside = bw * clamp((Math.min(d.value, now(d)) - d0) / (d1 - d0)) > L.w + 40;
        c.globalAlpha = clamp(u * 3);
        c.font = font(TYPE.key, fs); c.fillStyle = d.hero ? this.sw.accentType(1) : this.sw.type(1); c.textAlign = 'left'; c.textBaseline = 'middle';
        const [, fx1] = this.tabular(c, fig, fig, fx, cy, TYPE.key, fs, 'left');
        const lx = inside ? xb + 20 : fx1 + 20, ink = inside ? this.onFill(fill) : this.sw.type(0.75);
        c.save();
        if (inside) { c.beginPath(); c.rect(xb, cy - bh / 2, len, bh); c.clip(); }
        c.font = font(L.fam, L.size); c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = ink;
        c.fillText(d.label, lx, cy);
        c.restore();
        if (m.lift === 0 && (!o.after || kv >= 1) && u >= 1) markCanvas(c, { text: d.label, box: [lx, cy - L.size * 0.4, lx + L.w, cy + L.size * 0.4], color: typeColor(this.o.on, ink), family: L.fam, kind: 'label', size: L.size });
      }
      c.restore();
      out.push({ key: d.label, rect: [xb + dx, cy - bh / 2, len, bh], move: m });
    }
    c.restore();
    this.sourceLine(c, t, o.t0 ?? 0);
    return out;
  }

  /**
   * A bar made of material: the picture cover-cropped to the bar's full rect `full`, anchored on the baseline, shown
   * inside the part grown so far (`now`), so a tower of the real thing rises to its value; the hero's top keeps a rule
   * in the accent.
   */
  private material(c: CanvasRenderingContext2D, img: CanvasImageSource & { width: number; height: number }, full: Rect, now: Rect, hero?: boolean, hang = false) {
    const [fx, fy, fw, fh] = full, k = Math.max(fw / img.width, fh / img.height), w = img.width * k, h = img.height * k;
    castShadow(c, () => c.fillRect(now[0], now[1], now[2], now[3]), { height: 0.35, contact: 1.4 });
    c.save();
    c.beginPath(); c.rect(now[0], now[1], now[2], now[3]); c.clip();
    c.drawImage(img, fx + (fw - w) / 2, hang ? fy : fy + fh - h, w, h);
    c.restore();
    if (hero) { c.fillStyle = this.sw.accent(1); c.fillRect(now[0], hang ? now[1] + now[3] - 8 : now[1], now[2], 8); }
  }
}

/** One keyed row's place at t in a re-sort (reorder). */
export interface RowMove { key: string; slot: number; from: number; to: number; lift: number; arc: number }

/**
 * A keyed list re-sorted on its word (a leaderboard, a row of cards or photos: a FLIP between two orders): each
 * key's slot at t, between its old index and its new one. A key that changes place lifts (`lift` 0..1: scale it
 * 1.04 and give it a shadow) over the 0.23 s before it travels, travels 0.75 s on EASE.move (25 ms apart, the
 * upper slot first) and lands; `arc` (-1..1) bows its path to one side for a key going up and to the other for
 * one going down, so a swapping pair passes side by side. A key only in `after` waits at its new slot.
 */
export function reorder(before: string[], after: string[], t: number, at: number | undefined, o: { travel?: number; lift?: number; stagger?: number } = {}): RowMove[] {
  const travel = o.travel ?? 0.75, rise = o.lift ?? 0.23, st = o.stagger ?? 0.025;
  if (at !== undefined) {
    // (the motion log: the rows that change place, from the first lift to the last landing)
    const moved = after.map((key, to) => [before.indexOf(key), to] as const).filter(([from, to]) => from >= 0 && from !== to);
    if (moved.length) logEnter('rows', 'move', at, at + rise + Math.max(...moved.map(([from, to]) => Math.min(from, to))) * st + travel, { n: moved.length });
  }
  return after.map((key, to) => {
    const was = before.indexOf(key), from = was < 0 ? to : was;
    if (at === undefined || from === to) return { key, slot: from, from, to, lift: 0, arc: 0 };
    const go = at + rise + Math.min(from, to) * st, k = EASE.move(clamp((t - go) / travel));
    const lift = clamp((t - at) / rise) * (1 - clamp((t - (go + travel - 0.15)) / 0.15));
    return { key, slot: from + (to - from) * k, from, to, lift: EASE.move(lift), arc: Math.sin(Math.PI * k) * Math.sign(from - to) };
  });
}

/**
 * A figure as a reader reads it, in the channel's language (format.ts LANG): separators from five digits (12,500; a
 * year stays 2016; money from four: $1,150), compact units from 100,000 (146K, 1.2M, 3.4B) unless `compact` is false, up to 3 decimals, a true
 * minus, and the unit after it ('%', ' m') or a currency sign before it ($1.2M, never 1.2M$). `as`: the value a figure
 * counting up lands on, so it counts in the landed figure's notation (12K, 80K, 146K; never 99,876 then 100K).
 */
export function fmtFigure(v: number, o: { unit?: string; compact?: boolean; lang?: string; as?: number } = {}) {
  const lang = o.lang ?? LANG, a = Math.abs(v), big = (o.compact ?? true) && Math.max(a, Math.abs(o.as ?? 0)) >= 1e5, money = /^[$£€¥₹]$/.test((o.unit ?? '').trim());
  // (146,000 is 146K, never 146.0K; 1,250,000 is 1.3M; past 10 of a unit the decimal is noise: 14M)
  const opts: Intl.NumberFormatOptions = big ? { notation: 'compact', maximumFractionDigits: /^\d\D/.test(new Intl.NumberFormat('en', { notation: 'compact' }).format(a)) ? 1 : 0 } : { useGrouping: money ? 'always' : 'min2', maximumFractionDigits: 3 } as Intl.NumberFormatOptions;
  let n: string;
  try { n = new Intl.NumberFormat(lang, opts).format(a); } catch { n = new Intl.NumberFormat('en', opts).format(a); }
  const sign = v < 0 && /[1-9]/.test(n) ? '\u2212' : '', unit = o.unit ?? '';
  return money ? `${sign}${unit.trim()}${n}` : `${sign}${n}${unit}`;
}

/** A cap's size [w, h] on a bar in a slot `slot` px wide: about the block's width, never past a sixth of the frame's height. */
export const capSize = (img: { width: number; height: number }, slot: number) => { const w = Math.min(slot * 0.95, H * 0.16); return [w, (w * img.height) / img.width] as const; };

/** Decimal places a value is written with (up to 3: 146 has 0, 0.25 has 2). */
const decimalsOf = (v: number) => Math.min(3, (String(parseFloat(v.toFixed(3))).split('.')[1] ?? '').length);
