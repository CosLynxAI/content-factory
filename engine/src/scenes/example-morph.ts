// EXAMPLE (a starting point, not a look): ONE REAL SHAPE HELD WHILE ITS MEDIUM FLIPS, THEN ITS OUTLINE BECOMING
// THE NEXT THING (alphaOutline, cutLook, Morph; gold-medium-flips-shape-match, gold-strobe-and-hold-cut-rhythm). A
// real photo of a running cheetah, set as a print on the page; its cut-out's own outline is traced from the matte
// and drawn on round it in the accent; the photo drops away and the same shape, in the same pose and pixels,
// flips medium on the beats: a flat silhouette, an ink etching, a halftone, a negative flash of two frames, the
// silhouette again; then its outline turns into the figure that says what it is built for, every corner of the
// stride (the paws, the tail's tip, the ears) travelling to a corner of the digits instead of melting into a blob,
// its fill going from ink to the accent, the unit typed on beside it. The animal, the figure and the beats only
// exercise the API: lift your own subject (ENGINE.md 7.1) and flip its medium the same way.
// also: `circlePts`, `rrectPts` and `svgPts` (the outline sources: a circle, a rounded rectangle, SVG path data, each as the
//   contours a Morph takes); `morphPath(a, b, k, opts)` (the outline between two outlines at progress k as a Path2D, for a
//   shape you fill yourself); `iconPath(name, size)` (an icon as path data, the brand's own glyph first: `brandIcons()` lists
//   what the brand drew)
// with: any outline into any other: a word (`textOutline`), an icon, the brand's own glyph first
//   (`svgPts(iconPath(name, size))`), the brand's logo or a cut-out (`alphaOutline(mediaCanvas(m))`), any kit's layer
//   (`alphaOutline(layer.canvas)`: a phone, a chart's bar, a cel hero), a circle or card (`circlePts`, `rrectPts`); the
//   held shape's medium flipped: `cutLook(canvas, 'silhouette' | 'ink' | 'negative' | 'halftone')`; the outline's
//   points riding a `Cam2D` (`cam.apply`); a UI element becoming the next scene's frame: the `morph` seam (seams.ts:
//   `from` its rect, `via` a card).
// options: Morph {n (points a contour), map (how contours pair), type 'linear' | 'rotational', shapeIndex (start
//   offset), reverse (mirror the match), corners}; morph.draw {dur, ease, fill, fillAlpha, stroke, width, radius
//   (corner rounding at a and b), alpha, sweep (a sweep across the shapes)}; alphaOutline {threshold (alpha traced),
//   cell, simplify, main (largest piece only), minArea}; cutLook {ink, paper, share (ink's share of the pixels), pitch
//   (halftone's), angle}.
// params: { image?: string (default 'media/cheetah.jpg'; its .cut.png beside it, from the lift gate),
//   crop?: [x, y, w, h] (the photo's region shown, 3:2; default all of it), title?: string (the key words;
//   default 'Built to run'; '' for none), emphasis?: string[] (default ['run']), titleWord?: string,
//   figure?: string (what the outline becomes; default '93'), unit?: string (typed beside it; default 'km/h,
//   its top speed'), beats?: number[] (film s after the start: trace, silhouette, ink, halftone, negative,
//   silhouette, morph; default [0.9, 1.7, 2.2, 2.7, 3.2, 3.27, 3.9]), word?: string (the morph starts on it),
//   timing?: 'place' | 'layout' | 'cut' (MORPH's preset; default 'layout'), type?: 'linear' | 'rotational' }
// Every word stays above the caption band (on 9:16 y 1366..1496: the factory captions the narration there).
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { loadImage, mediaCanvas, drawMedia, drawShadow, toScreen, type Media, type View } from '../engine/media';
import { SAFE } from '../engine/spoken';
import { isNum } from '../engine/graphics/params';
import { TYPE } from '../engine/type';
import { rgba } from '../engine/palette';
import { clamp, EASE } from '../engine/util';
import { logEnter } from '../engine/motionlog';
import { W, H, K } from '../format';
import { Ground, Morph, MORPH, alphaOutline, cutLook, canvasMedia, textOutline, drawStatement, keyWords, fitKeyWords, label, type MorphOutline, type MorphPt, type StatementStyle, type CutLook } from '../engine/graphics';

/**
 * Where the print sits on the page (3:2, the photo's own shape), and the contact strip of its mediums: on a tall frame
 * the print as wide as the frame under the title, the strip in a row under the captions; on a wide one the print under
 * the title, the strip two by two beside it.
 */
const WIDE = W > H;
const RECT: [number, number, number, number] = WIDE ? [SAFE.left + 123, SAFE.top + 225, 840, 560] : [W / 2 - 500 * K, SAFE.top + 270, 1000 * K, 667 * K];
const STRIP: CutLook[] = ['silhouette', 'ink', 'halftone'];
const CELL = WIDE ? { y: RECT[1] + 68, w: 300, h: 200, gap: 24 } : { y: RECT[1] + RECT[3] + 213, w: 232 * K, h: 155 * K, gap: 24 * K };
/** The strip's cell i (the photo first): its top-left corner. */
const cellAt = (i: number): [number, number] => WIDE ? [RECT[0] + RECT[2] + 80 + (i % 2) * (CELL.w + CELL.gap), CELL.y + Math.floor(i / 2) * (CELL.h + CELL.gap)] : [RECT[0] + i * (CELL.w + CELL.gap), CELL.y];

/** A closed polyline drawn on by its length from t0 over `dur` (EASE.enterSoft). */
function drawOn(c: CanvasRenderingContext2D, ring: MorphPt[], t: number, t0: number, dur: number) {
  const k = EASE.enterSoft(clamp((t - t0) / dur));
  if (k <= 0 || ring.length < 2) return;
  let total = 0;
  for (let i = 0; i < ring.length; i++) total += Math.hypot(ring[(i + 1) % ring.length]![0] - ring[i]![0], ring[(i + 1) % ring.length]![1] - ring[i]![1]);
  let left = total * k;
  c.beginPath();
  c.moveTo(ring[0]![0], ring[0]![1]);
  for (let i = 1; i <= ring.length && left > 0; i++) {
    const a = ring[i - 1]!, b = ring[i % ring.length]!, d = Math.hypot(b[0] - a[0], b[1] - a[1]), u = Math.min(1, left / Math.max(1e-6, d));
    c.lineTo(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u);
    left -= d;
  }
  c.stroke();
}

export default class ExampleMorph extends Scene {
  private P = this.ctx.params;
  private ground = new Ground();
  private layer = new Layer2D();
  private photo!: Media;
  private cut!: Media;
  private looks = new Map<CutLook, Media>();
  private view!: View;
  /** The cut-out's own outline on screen, and its morph into the figure. */
  private outline: MorphOutline = [];
  private morph!: Morph;
  private beats = (Array.isArray(this.P.beats) && this.P.beats.length === 7 ? this.P.beats : [0.9, 1.7, 2.2, 2.7, 3.2, 3.27, 3.9]).map((b: number) => this.ctx.start + b);
  private timing = this.P.timing === 'place' ? MORPH.place : this.P.timing === 'cut' ? MORPH.cut : MORPH.layout;
  private at = { morph: 0, land: 0 };
  private title = this.P.title === '' ? null : keyWords(String(this.P.title ?? 'Built to run'), this.said(this.P.titleWord) ?? this.ctx.start + 0.3);
  private style: StatementStyle = { size: 120, x: SAFE.left, y: SAFE.top + 10, maxWidth: SAFE.right - SAFE.left, mode: 'slam', emphasis: this.P.emphasis ?? ['run'], on: 'bone' };

  override async init() {
    // (beats other than seven offsets would silently give way to the sample schedule)
    if (this.P.beats !== undefined) {
      const b = this.P.beats as unknown[], room = this.ctx.end - this.ctx.start;
      if (!Array.isArray(b) || b.length !== 7) throw new Error(`example-morph: beats must be 7 offsets (s from the entry's start), got ${Array.isArray(b) ? b.length : typeof b}`);
      b.forEach((x, i) => { if (!isNum(x) || Number(x) < 0 || Number(x) > room || (i && Number(x) <= Number(b[i - 1]))) throw new Error(`example-morph: beats[${i}] (${JSON.stringify(x)?.slice(0, 20)}) must be a finite offset inside the ${room.toFixed(1)} s entry${i ? `, later than beats[${i - 1}]` : ''}`); });
    }
    const img = String(this.P.image ?? 'media/cheetah.jpg');
    if (this.P.image && this.P.figure === undefined) console.warn("example-morph: a custom image keeps the sample figure '93' and its top-speed unit: set figure to the new subject's own");
    [this.photo, this.cut] = await Promise.all([loadImage(img), loadImage(img.replace(/\.[^./]+$/, '.cut.png'), { canvas: true })]);
    this.view = { rect: RECT, crop: this.P.crop };
    // the held shape's other mediums, each in the cut's own pixels (so one View registers them all)
    const cv = mediaCanvas(this.cut);
    for (const mode of ['silhouette', 'ink', 'halftone'] as CutLook[]) this.looks.set(mode, await canvasMedia(cutLook(cv, mode, this.opts('cutLook', { pitch: 9 })), `${img} ${mode}`));
    // its outline, traced from the matte, carried onto the screen through the same View
    this.outline = alphaOutline(cv, this.opts('alphaOutline', {})).map((ring) => ring.map((p) => toScreen(this.cut, this.view, p)));
    // the figure, set big where the animal stood, its outline the morph's end
    const fig = String(this.P.figure ?? '93'), size = (620 * RECT[3]) / 667, probe = textOutline(fig, TYPE.claim, size), xs = probe.flat().map((q) => q[0]);
    const cx = RECT[0] + RECT[2] / 2, x = cx - (Math.min(...xs) + Math.max(...xs)) / 2;
    this.morph = new Morph(this.outline, textOutline(fig, TYPE.claim, size, { x, y: RECT[1] + RECT[3] / 2 + size * 0.36 }), this.opts('Morph', { n: 320, map: 'merge', type: this.P.type === 'rotational' ? 'rotational' : 'linear' }));
    this.at.morph = this.said(this.P.word) ?? this.beats[6]!;
    this.at.land = this.at.morph + this.timing.dur;
    if (this.title) this.style.size = fitKeyWords(this.title, this.style, { lines: 1, min: 90, max: WIDE ? 110 : 150 });
  }

  /** The held shape's medium at t: the photo, then each beat's look, and the morph from the last beat on. */
  private look(t: number): 'photo' | CutLook | 'morph' {
    const B = this.beats;
    if (t >= this.at.morph) return 'morph';
    if (t >= B[5]!) return 'silhouette';
    if (t >= B[4]!) return 'negative';
    if (t >= B[3]!) return 'halftone';
    if (t >= B[2]!) return 'ink';
    if (t >= B[1]!) return 'silhouette';
    return 'photo';
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, tf = this.layer.at(f), look = this.look(f.t), B = this.beats;
    this.ground.render(r, out, { t: f.t, light: [W / 2, (H * 860) / 1920, 1200] });
    // the print: the photo on the page with a soft shadow until the shape is lifted out of it
    const lift = EASE.move(clamp((f.t - B[1]! + 0.25) / 0.25));
    if (lift < 1) { drawShadow(r, out, RECT, { radius: 4, opacity: 0.45 * (1 - lift) }); drawMedia(r, out, this.photo, { ...this.view, opacity: 1 - lift }); }
    if (look === 'photo') drawMedia(r, out, this.cut, this.view);
    else if (look !== 'morph' && look !== 'negative') drawMedia(r, out, this.looks.get(look)!, this.view);
    else if (look === 'negative') drawMedia(r, out, this.looks.get('silhouette')!, this.view);
    logEnter('relook', 'build', B[1], B[5], { via: 'cutLook' });
    // the contact strip under the captions: each medium the shape has been, printed as it lands (the photo first)
    [null, ...STRIP].forEach((m, i) => {
      const t0 = i ? B[i]! : B[0]!, k = EASE.enter(clamp((f.t - t0) / 0.2));
      if (k <= 0) return;
      const [x, y] = cellAt(i), rect: [number, number, number, number] = [x, y + 30 * (1 - k), CELL.w, CELL.h];
      if (!m) { drawShadow(r, out, rect, { radius: 3, opacity: 0.35 * k }); drawMedia(r, out, this.photo, { rect, crop: this.view.crop, opacity: k }); }
      else drawMedia(r, out, this.looks.get(m)!, { rect, crop: this.view.crop, opacity: k });
    });

    if (this.layer.stale(this.layer.at(f))) {
      const c = this.layer.ctx;
      this.layer.clear();
      // the traced outline drawn on in the accent round the real animal, held while the photo drops away
      if (tf < this.at.morph && tf >= B[0]!) {
        c.save();
        c.strokeStyle = rgba('signal', 1); c.lineWidth = 5; c.lineJoin = 'round'; c.lineCap = 'round';
        c.globalAlpha = 1 - clamp((tf - B[1]! - 0.3) / 0.3);
        for (const ring of this.outline) drawOn(c, ring, tf, B[0]!, 0.7);
        c.restore();
        logEnter('outline', 'draw', B[0], B[0]! + 0.7, { via: 'alphaOutline' });
      }
      // the outline becoming the figure: ink to the accent, its corners kept
      if (look === 'morph') this.morph.draw(c, tf, this.at.morph, { ...this.timing, fill: ['ink', 'signal'], sweep: 0.5 });
      // the strip's cell of the medium on now, ringed in the accent
      const on = look === 'photo' ? 0 : look === 'morph' || look === 'negative' ? -1 : STRIP.indexOf(look) + 1;
      if (on >= 0 && tf >= B[0]!) { const [x, y] = cellAt(on); c.save(); c.strokeStyle = rgba('signal', 1); c.lineWidth = 5; c.strokeRect(x - 6, y - 6, CELL.w + 12, CELL.h + 12); c.restore(); }
      if (tf >= this.at.land) label(c, String(this.P.unit ?? 'km/h, its top speed'), RECT[0] + RECT[2] - 20, RECT[1] + RECT[3] - 10, tf, this.at.land + 0.2, { on: 'bone', size: 48 * K, align: 'right' });
      if (this.title) drawStatement(c, this.title, tf, this.style);
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, out);
    // the negative: the whole frame inverted for its two frames (the strobe's rest frame), then back
    return { bloom: 0.15, bloomThreshold: 1.6, invert: look === 'negative' ? 1 : 0 };
  }
  override dispose() { this.ground.dispose(); this.layer.texture.dispose(); }
}
