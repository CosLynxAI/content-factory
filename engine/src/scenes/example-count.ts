// EXAMPLE (a starting point, not a look): A NUMBER SHOWN AS THE THING COUNTED (graphics/count.ts). The figure is the
// hero, in the film's display face at the scale of the frame, set on a lit ground with material (a scanned or plaster
// surface under one light) and casting its own soft shadow on it; under or beside it the counted thing itself, real
// material at a scale a person feels, landing with weight (each copy falls onto its contact shadow and settles, no
// bounce); the figure rolls front-loaded as its thing lands and the camera takes a hit on its last digit. One figure
// and one line of words: never a key, a legend, a pill or a kicker over it. A number is never a bare figure: it is a
// quantity of the thing or its share. Four ways to count by `show` (heap, crowd, fill, bars), each told with its demo
// under params.
// also: `swarmAt(places, pitch)` (counted dots gathered on places, a map's cities or a chart's points: each place's n dots
//   packed as a sunflower, so a cluster's area is true to its count); `Swarm`, `unitSlots`, `swarmBars` (one dot per
//   item flying from a grid into bars or places, each keeping its identity: a join between two pictures of one count);
//   `drawUnits(c, rect, t, {count, cols, fillAt, share, shareAt})` (a share as cells you can count, a ledger of units);
//   `drawChip(c, text, {x, y, t, t0, on})` (a delta chip beside the figure: '+46% since 2016'); `hilbert(u, v, order)` (a point's place along a
//   Hilbert curve: an order that keeps neighbours together)
// options: multiply: `dur` (the pull back to each count, s), `lift` (how high a layer piles), `shadow` (a contact
//   shadow under each copy), `depth` (each row behind this share of the one in front, 0.9), `valign` (the heap in its
//   room's height: 0 top, 0.5 middle); crowd: `cols` (copies across the front row), `seed` (which copies are the share), `ink`
//   (the silhouettes' colour; default the dark of the film's type), `litAt` (when the rest drain; default on
//   shareWord); outside this scene, drawUnits: `cols`, `shape` ('square', 'dot', 'person'), `fillAt` and `fillDur` (the
//   grid filling in a diagonal wave on its word), `shareAt` (when the share lights, at a counting rate), `keyAbove`
//   (the key over the grid, words kept up); Swarm: `scatter` (where the dust starts and spares rest: a rect or
//   points), `drift` (how far dust wanders, px), `seed`.
// params: { show?: 'heap' | 'crowd' | 'fill' | 'bars' (heap, the first: a cut-out multiplying as the camera pulls
//   back, 2 copies filling the frame, then each step's count falling in on its word, the total, copies x per, rolling
//   with them; its demo is the plate's recipe. crowd: the whole as a crowd of n copies in receding rows; on shareWord
//   the rest drain to silhouettes in the dark of the film's type and share x n stay in their own colours, the share
//   rolling (give n so share x n is whole); demo, on the cheetah's cut-out: { show: 'crowd', n: 10, share: 0.1, shareWord: 'grow', lead: 'of
//   cheetah cubs grow up' }. fill: the thing itself as its container, its cut-out's alpha the container, standing
//   drained and filling in its own colours glazed with the accent to share of its area on fillWord, its lit surface
//   rocking and settling; demo, on an alarm clock's cut-out: { show: 'fill', share: 0.6, fillWord: 'meetings', lead: 'of the workday in meetings' }.
//   bars: two stacks of units on one scale, slabs or copies of image, the small one the yardstick, its name and figure
//   one line resting on its crown, the big one rising out of the top of the frame, its figure the hero, its name and
//   'in <unit>' under it, still counting; demo, on the bundle of notes: { show: 'bars', unit: '$10,000 bundles', bars:
//   [{ name: "a nurse's year", value: 8 }, { name: "its CEO's year", value: 400, word: 'CEO' }] }), lead?: string (one line in the key face under the figure:
//   what it counts, 'in hundred-dollar bills'; at most 6 words), image?: 'media/<file>' (a cut-out PNG of the thing
//   counted; bars without one stacks slabs), albedo?: 'media/<file>', normal?: 'media/<file>'
//   (the ground's scanned CC0 set; without one a procedural plaster),
//   heap: per?: number (what one copy is worth, default 10000), prefix?: string ('€', '$'), steps?: { n: number, word?:
//     string }[] (2-5 counts, rising: the first stands from the cut),
//   crowd: n?: number (copies, 6..40, default 10), share?: number (0..1, default 0.1), shareWord?,
//   fill: share?: number (0..1, default 0.6), fillWord?,
//   bars: bars?: [{ name, value }, { name, value, word? }] (counts of units; the second leaves the frame), unit?: string
//     (what one unit is, said under the hero: without it a figure counts nothing named), barWidth?:
//     number (px, 120 up to what leaves 60 px between the stacks; default 300) }
// Words end above y 1366 (the factory captions the narration in y 1366..1496); the picture runs on under the band to
// the frame's foot.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { READ_FOOT, SAFE } from '../engine/spoken';
import { clamp } from '../engine/util';
import { TYPE, font, layout } from '../engine/type';
import { markCanvas } from '../engine/legible';
import { loadImage, mediaCanvas, type Media } from '../engine/media';
import { W, H } from '../format';
import { typeColor } from '../engine/graphics/swatch';
import { shadowStyle } from '../engine/graphics/shadow';
import { HEX, mix, oklch, parseColour } from '../engine/palette';
import { Cam2D, numParam, Ground, swatch, multiply, crowd, fillLevel, barOut, drawFigure, rollValue } from '../engine/graphics';
/** This scene's own floor: its words and pictures end 24 px over READ_FOOT (the safe area's foot on 9:16, over the caption band). */
const FLOOR = READ_FOOT - 24;

type Rect = [number, number, number, number];
type Show = 'heap' | 'crowd' | 'fill' | 'bars';
type Pic = { width: number; height: number } & CanvasImageSource;

const WIDE = W > H, M = WIDE ? SAFE.left : 90;
/** The figures' face: the film's display face (the cast's claim role). */
const FIG = TYPE.claim;
/** The stacks: their default width and the least gap between them. */
const BAR_W = 300, BAR_GAP = 60;
/** The widest a stack may be: the gap between them kept. */
export const maxBarWidth = Math.floor((W - 2 * M - BAR_GAP) / 2);

/** A cut-out cropped to its own opaque pixels, so its box is the thing's. */
function trimmed(src: Pic): Pic {
  const w = src.width, h = src.height, g = document.createElement('canvas');
  g.width = w; g.height = h;
  const x = g.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(src, 0, 0);
  const a = x.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let j = 0; j < h; j += 2) for (let i = 0; i < w; i += 2) if (a[(j * w + i) * 4 + 3]! > 16) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
  if (x1 < 0 || (x0 <= 2 && y0 <= 2 && x1 >= w - 3 && y1 >= h - 3)) return src;
  const out = document.createElement('canvas');
  out.width = x1 - x0 + 2; out.height = y1 - y0 + 2;
  out.getContext('2d')!.drawImage(src, -x0, -y0);
  return out;
}

export default class ExampleCount extends Scene {
  private ground = new Ground({ kind: 'texture', step: 620, colour: HEX.bone, relief: 0.45 });
  private set: { albedo: Media; normal: Media } | null = null;
  private layer = new Layer2D();
  private cam = new Cam2D([{ t: this.ctx.start, x: W / 2, y: H / 2, z: 1 }], { creep: 0.015 / Math.max(1, this.ctx.end - this.ctx.start) });
  private show: Show = 'heap';
  private img: Pic | null = null;
  /** The figure's place: its left edge, its baseline, its size; the lead under it; the room the picture fills. */
  private fig = { x: M, y: 0, size: 300 };
  private leadY = 0;
  private room: Rect = [0, 0, W, H];
  private steps: { n: number; at: number | undefined }[] = [];
  private barW = BAR_W;
  /** When the figure first stands (its lead with it). */
  private figAt = 0;

  override async init() {
    const P = this.ctx.params, s = this.ctx.start;
    this.show = (['heap', 'crowd', 'fill', 'bars'] as Show[]).includes(P.show) ? P.show : 'heap';
    if (P.albedo && P.normal) this.set = { albedo: await loadImage(String(P.albedo)), normal: await loadImage(String(P.normal)) };
    if (P.image) try { this.img = trimmed(mediaCanvas(await loadImage(String(P.image), { canvas: true }))); } catch (e) { console.warn(`example-count: ${String(P.image)} could not be loaded (${(e as Error).message})`); }
    if (!this.img && this.show !== 'bars') console.warn(`example-count: ${this.show} needs params.image (a cut-out PNG of the thing counted): without it no picture is drawn`);
    if (this.show === 'bars') this.barW = numParam('example-count', 'barWidth', P.barWidth, { min: 120, max: maxBarWidth }) ?? BAR_W;
    // (a comparison needs two authored stacks: one or none draws the sample pair, said out loud once)
    if (this.show === 'bars' && (!Array.isArray(P.bars) || P.bars.length < 2)) console.warn('example-count: bars needs two authored bars: the sample comparison is drawn as a demo, not a measurement');
    if (this.show === 'bars' && !P.unit) console.warn("example-count: bars has no unit (what one unit of the stacks is, '$10,000 bundles'): its figures count nothing the viewer can name");
    // the figure: as wide as its column lets it, its lead under it, the picture's room below (9:16) or beside it (16:9)
    const colW = WIDE ? W * 0.42 : this.show === 'bars' ? W - 2 * M - this.barW * 1.2 - 30 : W - 2 * M;
    const size = Math.min(WIDE ? 340 : 440, (colW * 100) / Math.max(1, layout(this.figText(), FIG, 100).width));
    const lead = P.lead || this.show === 'bars';
    if (WIDE) {
      this.fig = { x: M, y: H * 0.5 + size * 0.2, size };
      this.leadY = this.fig.y + 96;
      this.room = this.show === 'bars' ? [M, SAFE.top, W - 2 * M, FLOOR - SAFE.top] : [W * 0.52, SAFE.top, W * 0.48 - M * 0.5, FLOOR - SAFE.top];
    } else {
      this.fig = { x: M - size * 0.04, y: SAFE.top + size * 0.74, size };
      this.leadY = this.fig.y + (lead ? 104 : 0);
      // (the picture runs on under the caption band to the frame's foot; only words stay above it)
      this.room = [0, this.leadY + 40, W, H - 60 - this.leadY - 40];
      // (a crowd's hero is what the eye must land on: it stands above the caption band, never under the platform's own buttons)
      if (this.show === 'crowd') this.room[3] = FLOOR - this.room[1];
    }
    let land: number | undefined;
    if (this.show === 'heap') {
      let at = s + 0.1;
      // (the sample 2/4/16/64 progression is a demo, never a measurement: an authored 2-5 steps is the production input)
      if (!Array.isArray(P.steps) || !P.steps.length) console.warn('example-count: heap has no steps: the sample 2/4/16/64 progression is drawn as a demo, not a measurement');
      else if (P.steps.length < 2) console.warn('example-count: heap needs 2-5 rising steps: one step draws a single heap');
      else if (P.steps.length > 5) console.warn(`example-count: heap keeps the first 5 of ${P.steps.length} steps`);
      this.steps = (Array.isArray(P.steps) && P.steps.length ? P.steps : [{ n: 2 }, { n: 4 }, { n: 16 }, { n: 64 }]).slice(0, 5).map((st: { n: number; word?: string }, i: number) => {
        at = i ? this.said(st.word) ?? at + 0.9 : s + 0.1;
        return { n: Math.max(1, Math.round(Number(st.n) || 1)), at: i ? at : undefined };
      });
      // (multiply() only adds copies: a step that does not rise leaves stale copies drawn against a total that says fewer)
      this.steps.forEach((st, i) => { if (i && st.n <= this.steps[i - 1]!.n) throw new Error(`example-count: steps[${i}].n (${st.n}) must be above steps[${i - 1}].n (${this.steps[i - 1]!.n}): the heap only grows`); });
      const last = this.steps[this.steps.length - 1]!.at;
      land = last === undefined ? undefined : last + 0.65;
    } else if (this.show === 'crowd') {
      land = this.shareAt() + 0.9;
      // (the picture is the count: a share that is no whole number of the copies would light a crowd off its figure)
      const n = clamp(Math.round(Number(P.n ?? 10)), 6, 40), share = clamp(Number(P.share ?? 0.1));
      if (Math.abs(share * n - Math.round(share * n)) > 0.01) console.warn(`example-count: crowd share ${share} of ${n} copies is ${(share * n).toFixed(2)} copies: ${Math.round(share * n)} are lit against a figure of ${Math.round(share * 100)}%; give n so share x n is whole`);
    }
    else if (this.show === 'fill') land = this.fillAt() + 1.2;
    else land = this.bigAt() + 2.2;
    // the hit: the whole picture jolts down as the last digit lands, decaying fast
    this.figAt = this.show === 'heap' ? s : this.show === 'crowd' ? this.shareAt() : this.show === 'fill' ? this.fillAt() : this.bigAt();
    this.cam.shake(land, { px: 10, dir: Math.PI / 2, hl: 0.06, roll: 0.1 });
  }

  override dispose() { this.ground.dispose(); this.layer.texture.dispose(); }

  private shareAt() { return this.said(this.ctx.params.shareWord) ?? this.ctx.start + 1.4; }
  private fillAt() { return this.said(this.ctx.params.fillWord) ?? this.ctx.start + 0.6; }
  private bars() {
    const P = this.ctx.params;
    return (Array.isArray(P.bars) && P.bars.length >= 2 ? P.bars : [{ name: 'flown in its best year', value: 5 }, { name: 'launches needed', value: 1800, word: 'needed' }]).slice(0, 2) as { name: string; value: number; word?: string }[];
  }
  private bigAt() { return this.said(this.bars()[1]!.word) ?? this.ctx.start + 1.2; }

  /** The figure's landed text (its width sets its size). */
  private figText() {
    const P = this.ctx.params;
    if (this.show === 'heap') {
      const steps = Array.isArray(P.steps) && P.steps.length ? P.steps.slice(0, 5) : [{ n: 64 }];
      return `${P.prefix ?? ''}${Math.round(Number(steps[steps.length - 1].n) * (Number(P.per) || 10000)).toLocaleString('en')}`;
    }
    if (this.show === 'bars') return Math.round(Number(this.bars()[1]!.value) || 0).toLocaleString('en');
    return `${Math.round(100 * clamp(Number(P.share ?? (this.show === 'fill' ? 0.6 : 0.1))))}%`;
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer;
    // one light, high on the side the figure stands, falling across the picture
    this.ground.render(r, out, { t: f.t, cam: this.cam, light: [WIDE ? W * 0.3 : W * 0.28, WIDE ? H * 0.2 : H * 0.18, WIDE ? H * 1.6 : H * 0.95], texture: this.set });
    const tf = this.layer.at(f);
    if (this.layer.stale(tf)) {
      const c = this.layer.ctx;
      this.layer.clear();
      c.save();
      this.cam.apply(c, f.t);
      if (this.show === 'heap') this.heap(c, tf);
      else if (this.show === 'crowd') this.herd(c, tf);
      else if (this.show === 'fill') this.fill(c, tf);
      else this.tall(c, tf);
      const P = this.ctx.params;
      if (P.lead && this.show !== 'bars') this.keyText(c, String(P.lead), this.fig.x + this.fig.size * 0.04, this.leadY, WIDE ? 64 : 62, tf >= this.figAt ? 1 : 0);
      c.restore();
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, out);
    // (a lit surface, not a screen: no fringe on its type)
    return { ca: 0 };
  }

  /** The hero figure, in the display face, its soft shadow on the ground. */
  private figure(c: CanvasRenderingContext2D, v: number, o: { prefix?: string; unit?: string; target?: number; x?: number; y?: number; size?: number; accent?: boolean; align?: 'left' | 'center' | 'right' } = {}) {
    c.save();
    shadowStyle(c, { height: 0.35, strength: 0.8 });
    const box = drawFigure(c, v, { x: o.x ?? this.fig.x, y: o.y ?? this.fig.y, size: o.size ?? this.fig.size, family: FIG, commas: true, on: 'bone', accent: o.accent ?? true, prefix: o.prefix, unit: o.unit, target: o.target, align: o.align ?? 'left' });
    c.restore();
    return box;
  }

  /** A line in the key face, marked. */
  private keyText(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, a = 1, align: 'left' | 'center' = 'left') {
    if (a <= 0 || !text) return;
    const sw = swatch('bone'), w = layout(text, TYPE.key, size).width, x0 = align === 'center' ? x - w / 2 : x;
    c.save(); c.globalAlpha = a; c.font = font(TYPE.key, size); c.fillStyle = sw.type(1); c.textBaseline = 'alphabetic'; c.fillText(text, x0, y); c.restore();
    if (a >= 1) markCanvas(c, { text, box: [x0, y - size * 0.7, x0 + w, y], color: typeColor('bone', sw.type(1)), family: TYPE.key, kind: 'label', size });
  }

  /** The room run on past the frame's sides (a heap or a crowd is bigger than the frame holds). */
  private wider(k: number): Rect { const [x, y, w, h] = this.room; return WIDE ? [x, y, w * (1 + (k - 1) / 2), h] : [x - (w * (k - 1)) / 2, y, w * k, h]; }

  /** The heap of real copies multiplying as the camera pulls back, its total rolling as each count lands. */
  private heap(c: CanvasRenderingContext2D, t: number) {
    const P = this.ctx.params, per = Number(P.per) || 10000;
    if (!this.img) return;
    // (on 9:16 the heap stands just under its line, the floor running on below it)
    multiply(c, this.img, this.wider(1.5), t, this.opts('multiply', { steps: this.steps, valign: WIDE ? 0.5 : 0 }));
    let j = 0;
    while (j + 1 < this.steps.length && (this.steps[j + 1]!.at ?? -Infinity) <= t) j++;
    const was = j ? this.steps[j - 1]!.n * per : 0, now = this.steps[j]!.n * per;
    // (front-loaded: most of its travel as the first copies fall, landing as the last one does)
    const v = j ? rollValue(t, this.steps[j]!.at! + 0.05, now, { start: was, dur: j === this.steps.length - 1 ? 0.6 : 0.45 }) : now;
    this.figure(c, Number.isFinite(v) ? v : was, { prefix: P.prefix ? String(P.prefix) : '', target: now });
  }

  /** The crowd standing; on its word the rest drain and the share stays lit, rolling. */
  private herd(c: CanvasRenderingContext2D, t: number) {
    const P = this.ctx.params, sw = swatch('bone'), n = clamp(Math.round(Number(P.n ?? 10)), 6, 40), share = clamp(Number(P.share ?? 0.1));
    const at = this.shareAt();
    if (this.img) crowd(c, this.img, this.room, t, this.opts('crowd', { n, lit: share * n, at: this.ctx.start + 0.1, litAt: at, ink: mix(sw.type(1), '#000000', 0.7) }));
    this.figure(c, rollValue(t, at, share * 100, { start: 0, dur: 0.9 }), { unit: '%', target: share * 100 });
  }

  /** The thing itself filling to its share by area; its figure rolls with the level. */
  private fill(c: CanvasRenderingContext2D, t: number) {
    const sw = swatch('bone'), share = clamp(Number(this.ctx.params.share ?? 0.6)), at = this.fillAt();
    if (!this.img) return;
    const [rx, ry, rw, rh] = this.room, ar = this.img.height / this.img.width, pad = WIDE ? 20 : 70;
    const h = Math.min(rh - pad, (rw - 2 * pad) * ar), w = h / ar;
    // (the glaze must be a colour: an achromatic accent, a poster's black, leaves the full part as grey as the drained one)
    const chroma = (x: string) => oklch(parseColour(x).lin)[1], color = chroma(sw.accent(1)) >= chroma(sw.type(1)) ? sw.accent(1) : sw.type(1);
    const lv = fillLevel(c, this.img, [rx + (rw - w) / 2, ry + (rh - h) / 2 + pad / 2, w, h], share, t, at, { color });
    this.figure(c, t < at ? NaN : lv.share * 100, { unit: '%', target: share * 100 });
  }

  /** Two stacks on one scale: the small one the yardstick, the big one rising out of the top of the frame, its figure the hero, still counting. */
  private tall(c: CanvasRenderingContext2D, t: number) {
    const P = this.ctx.params, s = this.ctx.start, sw = swatch('bone'), bars = this.bars(), W2 = this.barW;
    // (the small stack 460 px tall at most, shorter when the room is: its figure and name stand over it)
    const foot = WIDE ? FLOOR : H - 150, unit = Math.min(WIDE ? 380 : 460, foot - this.room[1] - 260) / Math.max(1e-6, Number(bars[0]!.value) || 1);
    const big = W - M - W2 * 1.15, xs = [big - BAR_GAP - W2 * 1.15, big], at = [s + 0.25, this.bigAt()];
    bars.forEach((b, i) => {
      const v = Number(b.value) || 0, x = xs[i]!;
      const bar = barOut(c, [x, W2], foot, v, unit, t, at[i], { color: i ? sw.accent(1) : sw.type(0.9), dur: i ? 2.2 : 0.6, img: P.image ? this.img : null, top: -1e6 });
      if (i === 0 && t >= at[0]! + 0.3) {
        // the yardstick named on itself: its name and figure one line resting on its crown, ending at its right edge
        // (the figure as large as the room beside its name takes)
        const fy = bar.ride - 12, room = x + W2 - M, figW = layout(Math.round(v).toLocaleString('en'), FIG, 100).width;
        const ns = Math.min(50, (50 * room * 0.6) / layout(b.name, TYPE.key, 50).width), nw = layout(b.name, TYPE.key, ns).width;
        const size = Math.min(WIDE ? 150 : 170, (100 * (room - nw - 24)) / figW);
        this.figure(c, Math.round(bar.v), { x: x + W2, y: fy, size, accent: false, align: 'right', target: v });
        this.keyText(c, b.name, x + W2 - (size * figW) / 100 - 24 - nw, fy, ns);
      }
      if (i === 1 && t >= at[1]!) {
        // (no columns kept for the landed figure while it counts up through its powers of ten: it grows from its left edge)
        this.figure(c, Math.round(bar.v), { target: bar.v >= v ? v : undefined });
        // its name, then what one unit is: the figure is always a count of something named
        const lines = [b.name, P.unit ? `in ${String(P.unit)}` : ''].filter(Boolean), room = x - 30 - this.fig.x;
        const size = Math.min(WIDE ? 64 : 62, ...lines.map((l) => (62 * room) / layout(l, TYPE.key, 62).width));
        lines.forEach((l, k) => this.keyText(c, l, this.fig.x + this.fig.size * 0.04, this.leadY + k * size * 1.15, size));
      }
    });
  }
}
