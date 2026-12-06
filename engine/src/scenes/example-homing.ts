// EXAMPLE (a starting point, not a look): ANY REAL PICTURE TAKEN APART INTO ITS OWN PIECES, FLYING HOME. One real picture told by its own pieces flying home: a chat thread,
// a post, a page capture, a logo or a chart on a flat ground is taken apart into the blobs of ink on it (each bubble,
// line, figure, bar, icon), the hole each leaves painted in the ground round it, and the pieces come home on the
// line's words, so the beat ends on the picture itself, its hero underlined in the accent. The picture stands on its
// own ground filling the frame (or, with backdrop 'blur', as a card over a soft, dimmed copy of itself), and the key
// words sit above it. Pick the move by what the line says:
//   stream  the pieces launch one after another from one point (below the frame, or `from`) and arc home turning,
//           the hero last, the page standing back under a veil of its own paper while they fly: a whole built from
//           its parts, a result assembled, "it all comes from one place"
//   arrive  each piece in reading order slides up into place with a pop, the page filling in fast and the hero's
//           slot waiting empty till its word: a thread replaying in its real order, a list or a feed filling in
//   apart   the picture parts along its height into its pieces, the ground between them, the hero pulled out
//           further, then closes on `land`: what a page or a stack is made of, the one row that matters
//   grow    a chart: its bars rise from their baseline in a wave, each stacked segment and value label riding its bar,
//           the hero bar (the last, or `hero`) landing in the accent; a line or area chart instead plays forward
//           behind a front, the plot right of it its bare gridlines, each label shown whole as the front reaches it,
//           a mark where the front meets the data, tagged by `ticks` (read between two). A wide chart's plot is
//           pushed in while it plays, following the wave or the front, and settles back to the whole as it lands
// with: any picture's pieces coming home: a capture, a chart, the brand's logo (`loadImage`), or a clip frame by frame:
//   `Homing.of(clip.at(ct), opts)` with `Footage.load(dir, {canvas: true})`; a kit's own render as its picture:
//   `targetMedia(r, tex, {canvas: true})`; under a `Cam2D` push (`cam.apply(c, t)` before `homing.draw`); landing on a
//   tracked screen or page: drawn into a `planeLayer`, then `drawOnPlane` on `trackAt`; its pieces' shadows from the
//   shot light (`castShadow`, the ground's pool); the seam after: the home picture's region as `into({shape})` or
//   `pull({into: {mask}})`, or `relook` into the next medium.
// options: Homing {mode, t0, land, hero, crop, rect (where it sits on screen), top, count, join, from (stream's
//   launch), close (apart: when it closes), gap, plot (grow: the sweep's plot), ticks, readout (grow: the reading set
//   large by the caller), sweep (grow: the sweep's shortest run, s), note, stage (room the hero lifts into once
//   landed), push (grow: the room the plot is pushed into)}.
// params: { image: 'media/<picture on a flat ground: a capture, a post, a chart, a logo>' (a capture's measured
//   parts, its .boxes.json beside it, find the hero by its words),
//   mode?: 'stream' | 'arrive' | 'apart' | 'grow' (default 'stream'; 'grow' for a chart),
//   word?: string (the move starts on it; default 0.4 s in), land?: string (the hero lands on it; the chain is
//   spaced to it; apart closes on it), hero?: string (words of one measured part) | [x, y, w, h] (source px: the
//   piece the beat is about, moved last and marked: a phrase, or the page's own figure (a photo, a diagram) when the
//   line is about the thing itself; a box cutting a word widens to it), note?: string (a short tag beside the hero once
//   it lands: what its words leave unsaid (a figure, the consequence), never them again; a hero lifted out is untagged),
//   crop?: [x, y, w, h] (source px: the part of the picture shown; a tall page's screen, a page's one block),
//   count?: number (pieces that move, 4-24; default 14: the largest, and the hero), join?: [x, y] (source px: ink
//   closer than this is one piece; default 1.4% of the width across, 0.4% of the height down: a line of text is a
//   piece, a paragraph its lines; a chart's none, its bars stand a few px apart), from?: [x, y] (stream's launch point, source px), gap?: number (apart's gap, px),
//   plot?: [x, y, w, h] (grow's sweep: the plot, source px; default its largest blob), ticks?: { x: number (source
//   px), label: string }[] (grow's sweep: the front's tag; on a wide chart with no `value`, labels that are figures
//   ('1950', 'year 10') are read large in the figure's place, rolling with the front), backdrop?: 'paper' | 'blur' (default 'paper'),
//   title?: string (the key words, at most 6, a kicker over the picture: the claim in your words, never the chart's
//   legend or axis words run together; '' or absent for none), titleWord?: string, emphasis?: string[],
//   value?: number (the hero bar's value, a figure above the chart: it reads the bars on their one scale from the
//   baseline, the bar the wave last landed and then the hero as it rises; a drawn-on chart's lands with its front),
//   unit?: string, decimals?: number,
//   lift?: false (keep the hero in its slot: by default, on a wide picture (wider than tall) that leaves room, the hero
//   lifts out once landed into the room between the words and the picture, set down large as the strip cut from it,
//   its slot outlined, and the page's own picture (its largest photo, diagram or infobox) comes out with it, set large
//   at the lower right; so make the hero a short phrase or one line, the words that state the beat) }
// Take apart only a source that states the line's claim in its own words or bars: the hero is read large, so it must
// say what the key words say. A chart's reveal runs from `word` to `land` (at least 2.8 s for a drawn-on chart), so
// put `land` late in the line; give a chart its `value`, the takeaway figure the bars or the front land on.
// A picture with no flat ground (a photo) has no pieces to find: lift it (example-parallax, example-morph) instead.
// Every word stays above y 1340: the factory captions the narration in y 1366..1496 (a soft shade under them).
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D, W, H, clearRT } from '../engine/gl';
import { loadImage, drawMedia, drawShadow, mediaCanvas, type Media } from '../engine/media';
import { SAFE, CAPTIONS, READ_FOOT, captionShade } from '../engine/spoken';
import { clamp, hexToLinear } from '../engine/util';
import { inkBounds, fitRect, fillScale, type HomeBox } from '../engine/graphics/homing';
import { Homing, drawStatement, keyWords, fitKeyWords, statementBox, drawFigure, type StatementStyle } from '../engine/graphics';
/** This scene's own floor: its words end 24 px over READ_FOOT (the safe area's foot on 9:16, over the caption band). */
const FLOOR = READ_FOOT - 24;

/** The chart's figure (px): its least, and its most when a wide chart leaves the room. */
const FIG = 190, FIG_MAX = 300;
/** A tick's label as a figure: what stands before its number, the number, what follows it. */
const TICK = /^(\D*?)(-?\d[\d,]*(?:\.\d+)?)(\D*)$/;
/**
 * A wide frame sets the key words and the figure in a column on the left (COL px wide) and the picture beside it, as
 * tall as the frame takes it; a tall frame stacks them.
 */
const WIDE = W > H, COL = WIDE ? Math.round(W * 0.38) - SAFE.left : SAFE.right - SAFE.left;
/** The room a note takes under its hero when the page parts for it (px). */
const NOTE_ROOM = 120;

/** Where this kit's hero stands on screen at rest per view, its room's top and the box its ground covers (tests/heroRoom.test.js). */
export function heroRoom(): Record<string, { hero: [number, number, number, number]; top: number; ground: [number, number, number, number] }> {
  // (a phone capture with its hero line low on it and a note, as the thread plate's, laid out as init lays a tall page
  // with no key words: on a tall frame the page down to its hero's foot (the rest runs on off the frame's foot), on a
  // wide one the page fitted whole; and a tall chart fitted whole; the paper the whole frame)
  const page: HomeBox = [0, 0, 1170, 1740], foot = 790, fit = fitRect(page)[2] / page[2];
  const s = fillScale(page, fit, foot, FLOOR - 24 - NOTE_ROOM - SAFE.top), x0 = (W - page[2] * s) / 2;
  const [px, py, pw, ph] = fitRect(page), [cx, cy, cw, ch] = fitRect([0, 0, 1000, 1100]);
  return {
    page: { hero: WIDE ? [px, py, px + pw, py + ph] : [x0, SAFE.top, x0 + page[2] * s, SAFE.top + foot * s], top: SAFE.top, ground: [0, 0, W, H] },
    chart: { hero: [cx, cy, cx + cw, cy + ch], top: SAFE.top, ground: [0, 0, W, H] },
  };
}

export default class ExampleHoming extends Scene {
  private pic!: Media;
  private home!: Homing;
  private layer = new Layer2D();
  private P = this.ctx.params;
  private key = this.P.title ? keyWords(String(this.P.title), this.said(this.P.titleWord) ?? this.ctx.start + 0.3) : null;
  private style: StatementStyle = { size: 120, x: SAFE.left, y: SAFE.top + 6, maxWidth: SAFE.right - SAFE.left, mode: 'slam', emphasis: this.P.emphasis ?? [], leading: 1.14 };
  /** The figure's size (px). */
  private fig = FIG;
  private light = true;
  /** The figure's baseline. */
  private figY = 0;
  /** A wide drawn-on chart with no `value`: the x its front stands over read large in the figure's place (its ticks all figures). */
  private readout = false;
  /** A tall frame's chart figure stands right of the key words, as a report's headline figure does: the chart has the room under them. */
  private side = false;

  override async init() {
    const { start, end } = this.ctx, P = this.P, grow = P.mode === 'grow';
    this.pic = await loadImage(String(P.image), { canvas: true });
    // (the key words are a kicker over the picture: the hero lifted out of it, or the chart's figure, reads largest; the
    // words above take their room, then the figure's; with neither the picture is centred)
    // (the key words' leading clears a key word's descender over the line under it)
    let y = SAFE.top - 20;
    let crop: [number, number, number, number] = P.crop ?? [0, 0, this.pic.w, this.pic.h];
    // (a chart is shown by its ink: its own empty margins trimmed, so the plot runs larger edge to edge)
    if (grow) crop = inkBounds(mediaCanvas(this.pic).getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, this.pic.w, this.pic.h), crop);
    const wideChart = grow && crop[3] / crop[2] < 0.9 && P.backdrop !== 'blur';
    const ticks = (Array.isArray(P.ticks) ? P.ticks : []) as { label?: unknown }[];
    this.readout = wideChart && P.value === undefined && ticks.length > 1 && ticks.every((q) => TICK.test(String(q?.label ?? '')));
    const figured = P.value !== undefined || this.readout;
    // (measured as it will stand, at its target; a figure too wide to leave the words 420 px goes under them)
    const figW = this.key && P.value !== undefined && !WIDE && !wideChart ? ((b) => b[2] - b[0])(drawFigure(this.layer.ctx, NaN, { x: 0, y: 0, size: this.fig, unit: P.unit, decimals: P.decimals ?? 0, target: Number(P.value) })) : 0;
    this.side = figW > 0 && COL - figW - 48 >= 420;
    if (this.key) {
      // (over a wide chart the key words take the room the chart leaves, up to 3 lines at 150 px, its figure's room kept)
      this.style.maxWidth = this.side ? COL - figW - 48 : COL;
      const under = wideChart && !WIDE ? 40 + (W * crop[3]) / crop[2] + (figured ? FIG * 0.88 + 48 : 0) : 0;
      const fits = (size: number) => statementBox(this.key!, { ...this.style, size })[3] + 36 + under <= FLOOR;
      this.style.size = fitKeyWords(this.key, this.style, wideChart ? { lines: 3, min: 72, max: 150 } : { lines: WIDE || this.side ? 3 : 2, min: 72, max: 108 });
      while (wideChart && this.style.size > 72 && !fits(this.style.size)) this.style.size = fitKeyWords(this.key, this.style, { lines: 3, min: 72, max: this.style.size - 4 });
      // (its lines balanced: the narrowest measure that sets it in as many lines, so no word stands alone on the last)
      const tall = (w: number) => { const b = statementBox(this.key!, { ...this.style, maxWidth: w }); return Math.round(b[3] - b[1]); }, h0 = tall(this.style.maxWidth);
      let w = this.style.maxWidth;
      while (w > 360 && tall(w - 20) === h0) w -= 20;
      this.style.maxWidth = w;
      y = statementBox(this.key, this.style)[3] + 36;
    }
    if (figured) {
      // (the figure takes the room a wide chart leaves under the words, up to FIG_MAX: the takeaway read large)
      if (wideChart && !WIDE) this.fig = clamp((FLOOR - y - 88 - (W * crop[3]) / crop[2] - 40) / 0.88, FIG, FIG_MAX);
      if (this.side) { this.figY = statementBox(this.key!, this.style)[1] + this.fig * 0.74; y = Math.max(y, this.figY + 48); }
      else { this.figY = y + this.fig * 0.88; y = this.figY + 48; }
    }
    const top = this.key || figured ? y : undefined;
    const from = top ?? SAFE.top, room = FLOOR - from, wide = crop[3] / crop[2] < 0.9 && P.backdrop !== 'blur';
    const lifts = !grow && !!P.hero && P.lift !== false;
    let rect: [number, number, number, number] | undefined, stage: [number, number, number, number] | undefined, push: [number, number] | undefined;
    if (WIDE && (this.key || figured) && (!wide || grow)) {
      // (beside the column: the picture as large as the frame's height and the room right of the column take it)
      const x0 = SAFE.left + COL + 60, bw = W - 24 - x0, bh = FLOOR - 48, k = Math.min(bw / crop[2], bh / crop[3]);
      rect = [x0 + (bw - crop[2] * k) / 2, 24 + (bh - crop[3] * k) / 2, crop[2] * k, crop[3] * k];
    } else if (wide && grow && (W * crop[3]) / crop[2] <= room) {
      // (a wide chart runs edge to edge right under its words and figure; while it plays its plot is pushed in from
      // under the words to the frame's foot, following the front)
      rect = [0, from + 40, W, (W * crop[3]) / crop[2]];
      push = [from + 24, FLOOR];
    } else if (wide && !grow) {
      // (a wide page runs to the frame's foot, close (two thirds of its width in the frame): a crop too short for
      // that takes more of the page under it, else over it)
      const want = (H - from) / Math.max(W / crop[2], Math.min(2, W / (0.66 * crop[2])));
      if (want > crop[3]) {
        const h = Math.min(this.pic.h, want), y0 = clamp(crop[1], 0, this.pic.h - h);
        crop = [crop[0], y0, crop[2], h];
      }
      if (lifts) stage = [48, from, W - 96, Math.min(560, (H - from) * 0.42)];
      rect = [0, from, W, (W * crop[3]) / crop[2]];
    }
    // (a chart's reveal runs through at least half of what is left of the beat: caught at any point it is partway)
    const t0 = this.said(P.word) ?? start + 0.4, land = this.said(P.land);
    this.home = new Homing(this.pic, this.opts('Homing', {
      mode: P.mode ?? 'stream', t0, land: grow ? Math.max(land ?? 0, t0 + 0.55 * (end - t0)) : land, hero: P.hero, crop, top, rect, stage, push,
      count: P.count, join: P.join, from: P.from, gap: P.gap, plot: P.plot, ticks: P.ticks, note: P.note, readout: this.readout,
    }));
    if (wide && !grow) {
      // (the page is close and runs off the frame's foot, while its pieces move and once the hero has lifted out above
      // it: larger (still sharp, its hero whole on screen), never so close it is lost (two thirds of its width in
      // the frame), its left edge in the frame where its lines start, moved left only as far as the hero's end needs)
      const hb = this.home.heroSource(), cap = Math.max(W / crop[2], Math.min(2, W / (0.66 * crop[2]), hb ? (W - 64) / hb[2] : 2));
      const fit = (y0: number): [number, number, number, number] => {
        const s = Math.max(W / crop[2], Math.min((H - y0) / crop[3], cap)), w = crop[2] * s;
        return [w <= W ? (W - w) / 2 : clamp(hb ? Math.min(0, W - 32 - (hb[0] + hb[2] - crop[0]) * s) : 0, W - w, 0), y0, w, crop[3] * s];
      };
      const sh = this.home.stageHeight();
      this.home.place(sh ? fit(from + sh + 56) : fit(from), sh ? [48, from, W - 96, sh + 2] : undefined, sh ? fit(from) : undefined);
    }
    else if (!grow && !WIDE && !rect && P.backdrop !== 'blur') {
      // (a tall picture fills the frame's width and runs on off its foot, the material the frame itself; set smaller
      // only as far as its hero, and the note the page parts under it for, must end over the captions)
      const hb = this.home.heroSource(), s = fillScale(crop, this.home.rect[2] / crop[2], hb ? hb[1] + hb[3] : null, FLOOR - 24 - (P.note ? NOTE_ROOM : 0) - from);
      this.home.place([(W - crop[2] * s) / 2, from, crop[2] * s, crop[3] * s]);
    }
    if (rect && push && this.home.drawnOn) {
      // (a line drawn on settles as large as the room under the words takes it (at most 1.55 times the frame's width
      // and 1.5 screen px a source px), its newest data, on the right, kept in the frame)
      const s = Math.min((FLOOR - 20 - rect[1]) / crop[3], (1.55 * W) / crop[2], 1.5);
      if (s > (W / crop[2]) * 1.04) this.home.place([W - crop[2] * s, rect[1], crop[2] * s, crop[3] * s]);
      // (its figure lands with its front: while it plays, its plot is pushed in from just under the words; a reading
      // shown as it plays keeps its own room)
      this.home.pushIn([this.key && P.value !== undefined ? statementBox(this.key, this.style)[3] + 36 : push[0], push[1]]);
    }
    const [r, g, b] = this.home.ground;
    this.light = 0.2126 * r + 0.7152 * g + 0.0722 * b > 115;
    this.style.on = this.light ? 'bone' : 'ink';
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, P = this.P, [gr, gg, gb] = this.home.ground;
    // the ground: the picture's own paper filling the frame, or a soft dimmed copy of the picture under it as a card
    clearRT(r, out, hexToLinear(`#${[gr, gg, gb].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`));
    if (P.backdrop === 'blur') {
      drawMedia(r, out, this.pic, { fit: 'cover', crop: P.crop, blur: 5, grade: { exposure: 0.5, sat: 0.8 } });
      drawShadow(r, out, this.home.rect, { radius: 28, soft: 60, opacity: 0.55, offset: [0, 26] });
    }
    const tb = this.layer.at(f);
    if (this.layer.stale(tb)) {
      const c = this.layer.ctx;
      this.layer.clear();
      if (P.backdrop === 'blur') {
        const [x, y, w, h] = this.home.rect;
        c.save(); c.beginPath(); c.roundRect(x, y, w, h, 28); c.clip();
        this.home.draw(c, tb);
        c.restore();
      } else this.home.draw(c, tb);
      // (the captions sit on their own soft box; a dark picture under them takes the shade too)
      if (!this.light && this.home.rect[1] + this.home.rect[3] > CAPTIONS.top) captionShade(c, this.home.rect[0], this.home.rect[0] + this.home.rect[2]);
      if (this.key) drawStatement(c, this.key, tb, this.style);
      if (P.value !== undefined) {
        // (the figure is the chart's own reading: it reads the bar the wave last landed, then the hero as it rises, so
        // at any frame it says what a bar on screen shows; a drawn-on chart's figure lands with its front, never
        // counting ahead of the line; elsewhere it counts from the move's start to the hero's landing)
        const t0 = this.said(P.word) ?? this.ctx.start + 0.4, t1 = this.home.landed() ?? t0 + 1;
        const k = P.mode === 'grow' ? this.home.figureShare(tb) : 1 - (1 - clamp((tb - t0) / Math.max(0.1, t1 - t0))) ** 3;
        if (tb >= t0 && k !== null && k > 0) {
          c.save();
          if (this.home.drawnOn) c.globalAlpha = clamp((tb - t1) / 0.2);
          drawFigure(c, Number(P.value) * k, { x: this.side ? SAFE.right : SAFE.left, align: this.side ? 'right' : 'left', y: this.figY, size: this.fig, unit: P.unit, decimals: P.decimals ?? 0, target: Number(P.value), rolling: false, accent: true, on: this.light ? 'bone' : 'ink' });
          c.restore();
        }
      }
      // (a drawn-on chart's reading: the x under its front, large, rolling as the front plays and standing on its last)
      const reading = this.readout ? this.home.reading(tb) : null, m = reading?.match(TICK);
      if (m) {
        const last = String((P.ticks as { x: number; label: string }[]).reduce((a, q) => (q.x > a.x ? q : a)).label).match(TICK);
        drawFigure(c, Number(m[2]!.replace(/,/g, '')), { x: SAFE.left, y: this.figY, size: this.fig, prefix: m[1] || undefined, unit: m[3]!.trim() || undefined, decimals: m[2]!.includes('.') ? 1 : 0, target: last ? Number(last[2]!.replace(/,/g, '')) : undefined, rolling: false, accent: true, on: this.light ? 'bone' : 'ink' });
      }
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, out);
    // (no chromatic split, glow or tone shoulder on paper: the source's type and white stay as crisp as it drew them)
    return this.light ? { bloom: 0 } : { bloom: 0.3 };
  }

  override dispose() { this.layer.texture.dispose(); }
}
