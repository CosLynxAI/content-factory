// EXAMPLE (a starting point, not a look): TEXT MODE (graphics/ascii.ts, ported from ascii.rest). Three modes:
// - 'relook' (default): a real photo (Tokyo Tower at night, one strong vertical silhouette, framed tall) drained into
//   characters cell by cell, a wave across the frame: each cell flips to a block of its own colour, the block darkens to
//   the page and the tower's glyph burns in hot, shaded over the cut-out's own pixels (every cell inside it a dense
//   glyph) in its own lifted reds and creams from its lift gate cut-out, glowing over its silhouette filled faintly in
//   its mean colour, so it reads as one lit form; a glint crosses it; its outline is traced along the cut-out's contour
//   in the glyphs that match its edge through each cell while the fill dims; then it floods back to the photo from the
//   far side. The rest of the photo stays as characters too, dim, in one grey and never brighter than '+' (the gold's
//   lit cut-out over its own scene). A push in through the drain, then a creep.
// - 'field': the source's plasma, storm and sea fields filling the frame, dissolving into each other cell by cell,
//   under a word set as an ASCII logo (each cell the glyph matching its letters' edge, 8 where solid), scanned in, then
//   glinting and glitching.
// - 'logo': a real logo PNG as characters (the source's image-logo: its edge matched glyph by glyph in its own
//   colours): its mark the hero across the safe width in big glowing cells, its name over it on fine cells, a thin
//   frame of the source's starfield and its sea, the mark's reflection on the water (each glyph upside down, cached,
//   rippling row by row), under a command typed in behind a cursor; scanned in, a glint, two glitch bursts.
// also: `typeInSeconds(cells)` (the seconds an ASCII type-in takes at the source's pace: 40 characters a second, all of
//   them in 3 s past 120); another kit relooked as characters: asciiPicture(layer.canvas, rect, g.area()) on its Layer2D
//   (a chart, a map, a word); `ramp`: RAMPS.blocks (░▒▓█), dots, lines, stars, sea, detailed (70 steps) or any string;
//   the grid's layer goes on a Stage plane, under a Cam2D push, behind a matte subject, or as a seam's cover
// options: asciiImage: `style` 'shade' (a photo, each cell as dense as it is bright) or 'logo' (each cell the glyph
//   matching its edge), `k` palette colours (8), `gamma` (under 1 lifts a dark subject's mids), `gain` (colours
//   lifted past the page's contrast), `floor` (the lowest ramp step inside the subject: its body solid); asciiField:
//   `colors` (stops low to high, spread to `steps`), `dither` (Bayer between neighbouring glyphs), `gamma`, `range`,
//   `region` (only some cells: a field in a panel), `period` (the loop, s), `alpha`; AsciiRelook: `cw` (cell width
//   px: smaller is finer), `ground` (the page once drained), `seed`, `weight` (the subject's glyph weight), `gamma`,
//   `gain`, `floor`, `glow` (px, 0 none), `sceneInk` (the drained scene's one ink).
// params: { mode?: 'relook' | 'field' | 'logo', image?: string (relook: default 'media/tower-night.jpg', its .cut.png
//   beside it), focus?: [x, y] (the subject's centre in source px, default the tower's), scale?: number (photo px to
//   frame px, default 1.3 on 9:16, FIT times it on another frame), scene?: number (relook: the rest of the photo's opacity as characters, default 0.4;
//   0 for the page alone), backing?: number (relook: the silhouette's fill under the glyphs, default 0.2), logo?: string (default 'media/count-logo.png'), mark?, name?: [x, y, w, h] (logo: the
//   PNG's mark and name regions in its px, default count-logo's; name null for a mark alone), word?: string (field: default 'SIGNAL'),
//   command?: string (logo: the typed line), drainWord?, traceWord?, floodWord?: string (relook: the moves land on
//   them) }
// Every word stays above y 1340: the factory captions the narration in y 1366..1496 (the logo's mark, a picture, runs
// through it).
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D, W, H } from '../engine/gl';
import { loadImage, mediaCanvas } from '../engine/media';
import { clamp } from '../engine/util';
import { F } from '../engine/type';
import { FIT } from '../format';
import { SAFE, READ_FOOT } from '../engine/spoken';
import { AsciiGrid, AsciiRelook, asciiField, asciiText, asciiPicture, asciiStars, asciiScan, asciiGlint, asciiGlitch, asciiDissolve, asciiTypeIn, asciiReflect, dissolveRanks, FIELDS, PAGE, type AsciiImage } from '../engine/graphics';

const BONE: [number, number, number] = [240, 236, 228];
/** Where the relook's subject centres: y 860 on 9:16, the same share of H on another frame (x: the frame's middle). */
const RELOOK_Y = (H * 860) / 1920;

/** Shades a stamped mark's inside (cells whose four neighbours are inked) by a light from the top left: a glyph ramp
 *  and its own colour falling off across it, so a solid mark reads as lit faces, not a flat run of one glyph. */
function shadeInside(g: AsciiGrid) {
  const RAMP = [64, 56, 35, 37, 61, 43], ink = (x: number, y: number) => x >= 0 && y >= 0 && x < g.cols && y < g.rows && g.chars[y * g.cols + x] !== 32;
  let x0 = g.cols, y0 = g.rows, x1 = 0, y1 = 0;
  for (let i = 0; i < g.chars.length; i++) if (g.chars[i] !== 32) { const x = i % g.cols, y = Math.floor(i / g.cols); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const inside: number[] = [];
  for (let i = 0; i < g.chars.length; i++) { const x = i % g.cols, y = Math.floor(i / g.cols); if (ink(x, y) && ink(x - 1, y) && ink(x + 1, y) && ink(x, y - 1) && ink(x, y + 1)) inside.push(i); }
  for (const i of inside) {
    const x = i % g.cols, y = Math.floor(i / g.cols), u = clamp(0.55 * (x - x0) / Math.max(1, x1 - x0) + 0.45 * (y - y0) / Math.max(1, y1 - y0));
    g.chars[i] = RAMP[Math.min(RAMP.length - 1, Math.floor(u * RAMP.length))]!;
    for (let q = 0; q < 3; q++) g.rgba[i * 4 + q] = g.rgba[i * 4 + q]! * (1.08 - 0.45 * u);
  }
}

/** A region [x, y, w, h] of a picture as its own canvas: one part of a logo (its mark, its name). */
function crop(src: HTMLCanvasElement, [x, y, w, h]: number[]) {
  const cv = document.createElement('canvas');
  cv.width = w!; cv.height = h!;
  cv.getContext('2d')!.drawImage(src, x!, y!, w!, h!, 0, 0, w!, h!);
  return cv;
}

export default class ExampleAscii extends Scene {
  private layer = new Layer2D();
  private P = this.ctx.params;
  private mode: 'relook' | 'field' | 'logo' = this.P.mode ?? 'relook';
  private relook?: AsciiRelook;
  private grids: AsciiGrid[] = [];
  private word?: AsciiImage;
  private wordAt: [number, number] = [0, 0];
  private ranks?: Float32Array;
  private knock?: Uint8Array;
  private parts: { src: AsciiGrid; out: AsciiGrid; y: number; t0: number; dur: number; glow: number; glitch: boolean }[] = [];
  private nameBand?: [number, number];
  private refl?: { grid: AsciiGrid; y: number; from: number };
  private sky?: AsciiGrid;
  private cmd?: AsciiGrid;
  private surface = 0;
  /** The typed line's top (logo). */
  private cmdY = 250;

  override async init() {
    if (this.mode === 'relook') {
      const img = String(this.P.image ?? 'media/tower-night.jpg'), base = img.replace(/\.[^./]+$/, '');
      const [photo, cut] = await Promise.all([loadImage(img, { canvas: true }), loadImage(`${base}.cut.png`, { canvas: true })]);
      const s = this.P.scale ?? 1.3 * FIT, [fx, fy] = this.P.focus ?? [530, 727];
      const rect: [number, number, number, number] = [W / 2 - fx * s, RELOOK_Y - fy * s, photo.w * s, photo.h * s];
      this.relook = new AsciiRelook(mediaCanvas(photo), mediaCanvas(cut), rect, this.opts('AsciiRelook', { cw: 16, gain: 2.1, scene: this.P.scene ?? 0.4, backing: this.P.backing ?? 0.2 }));
    } else if (this.mode === 'field') {
      const cw = 14, cols = Math.ceil(W / cw), rows = Math.ceil(H / (cw * 2));
      this.grids = [0, 1, 2, 3].map(() => new AsciiGrid(cols, rows, cw, 500));
      // (across the frame less 3 cells a side, but no taller than 0.45 of the room over the captions: a short frame's
      // word is set narrower, centred)
      const text = String(this.P.word ?? 'SIGNAL'), fam = F.grotesk(62, 900), most = Math.floor((0.45 * (READ_FOOT - SAFE.top)) / (cw * 2));
      this.word = asciiText(text, fam, cols - 6);
      if (this.word.rows > most) this.word = asciiText(text, fam, 2 + Math.floor(((cols - 8) * (most - 2)) / (this.word.rows - 2)));
      this.wordAt = [Math.floor((cols - this.word.cols) / 2), Math.round((H * 640) / 1920 / (cw * 2) - this.word.rows / 2)];
      this.ranks = dissolveRanks(cols, rows, { blob: 6, seed: 2 });
      // the word's cells and two cells round them, kept clear of the field
      const w = this.grids[3]!;
      w.stamp(this.word, this.wordAt[0], this.wordAt[1], { color: BONE });
      this.knock = Uint8Array.from({ length: cols * rows }, (_, i) => {
        const x = i % cols, y = Math.floor(i / cols);
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && xx >= 0 && yy < rows && xx < cols && w.chars[yy * cols + xx] !== 32) return 1; }
        return 0;
      });
    } else {
      // the logo's own parts, from its PNG: the mark as the hero at the safe width, its name over it on finer cells
      const logo = await loadImage(String(this.P.logo ?? 'media/count-logo.png'), { canvas: true }), cv = mediaCanvas(logo);
      if (this.P.logo && this.P.command === undefined) console.warn("example-ascii: a custom logo keeps the sample command naming 'count-logo.png': set command to the new name");
      const mark = this.P.mark ?? [0, 0, 128, 128], name = this.P.name === null ? null : (this.P.name ?? [166, 20, 434, 84]);
      // (on 9:16 the name over the mark, both 840 px wide and centred; a landscape frame sets the name beside a mark
      // as tall as the room over the captions allows, the pair centred)
      const side = W > H, mw = side ? Math.min(840, READ_FOOT - SAFE.top - 240) : 840, nw = 840, gap = 60;
      const mx = side ? (W - mw - gap - nw) / 2 : (W - mw) / 2, my = side ? SAFE.top + 120 : 500;
      const markRect: [number, number, number, number] = [mx, my, mw, mw * (mark[3] / mark[2])];
      const icon = new AsciiGrid(Math.ceil(W / 21), Math.ceil((markRect[3] + 10) / 42), 21, 600), iconY = my - 10;
      icon.stamp(asciiPicture(crop(cv, mark), markRect, icon.area(0, iconY), { style: 'logo', gain: 1.6 }), 0, 0);
      shadeInside(icon);
      this.parts.push({ src: icon, out: new AsciiGrid(icon.cols, icon.rows, 21, 600), y: iconY, t0: 1.05, dur: 0.85, glow: 4, glitch: true });
      if (name) {
        const nh = nw * (name[3] / name[2]), nameRect: [number, number, number, number] = side ? [mx + mw + gap, my + markRect[3] / 2 - nh / 2, nw, nh] : [(W - nw) / 2, 300, nw, nh];
        // (the name in full bone on cells big enough to read at phone size, the stars cleared behind it, never glitched)
        const word = new AsciiGrid(Math.ceil(W / 10), Math.ceil((nameRect[3] + 20) / 20), 10, 700), wordY = nameRect[1] - 10;
        word.stamp(asciiPicture(crop(cv, name), nameRect, word.area(0, wordY), { style: 'logo', gain: 1.6 }), 0, 0, { color: BONE });
        this.parts.push({ src: word, out: new AsciiGrid(word.cols, word.rows, 10, 700), y: wordY, t0: 0.8, dur: 0.4, glow: 0, glitch: false });
        this.nameBand = [wordY - 20, wordY + word.rows * 20 + 10];
      }
      // its reflection, built once: the mark's rows mirrored under it (each glyph upside down), drawn rippling
      const below = Math.ceil((H - iconY) / 42), refl = new AsciiGrid(icon.cols, below, 21, 600);
      refl.stamp({ ...asciiPicture(crop(cv, mark), markRect, icon.area(0, iconY), { style: 'logo', gain: 1.6 }), rows: icon.rows }, 0, 0);
      asciiReflect(refl, refl, 0, { gap: 1, alpha: 0.5 });
      refl.chars.fill(32, 0, icon.rows * icon.cols);
      this.refl = { grid: refl, y: iconY, from: icon.rows };
      // the night as a thin frame: stars round the logo, the source's sea from just under the mark
      this.sky = new AsciiGrid(Math.ceil(W / 16), Math.ceil(H / 32), 16, 400);
      this.surface = Math.round((markRect[1] + markRect[3] + 30) / 32);
      // the typed line, its own cells in the bone ink
      const cmd = String(this.P.command ?? '$ ascii relook count-logo.png');
      this.cmd = new AsciiGrid(Math.ceil(W / 14), 1, 14, 500);
      // (it starts 36 px left of the mark: 84 px in on 9:16)
      const c0 = Math.round((mx - 36) / 14);
      [...cmd].forEach((ch, i) => this.cmd!.put(c0 + i, ch.charCodeAt(0), i < 1 ? [242, 204, 96] : BONE));
      this.cmdY = side ? SAFE.top : 250;
    }
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, tf = this.layer.at(f), lt = tf - this.ctx.start;
    if (this.layer.stale(this.layer.at(f))) {
      const c = this.layer.ctx;
      this.layer.clear(`rgb(${PAGE.join(',')})`);
      if (this.mode === 'relook') this.drawRelook(c, tf, lt);
      else if (this.mode === 'field') this.drawField(c, lt);
      else this.drawLogo(c, lt);
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, out);
    // (the relook's burned-in glyphs bloom; a logo or a word stays a crisp print)
    return { bloom: this.mode === 'relook' ? 0.35 : 0.12, bloomThreshold: this.mode === 'relook' ? 0.55 : 0.75, vignette: 0.18, grain: 0.04 };
  }

  private drawRelook(c: CanvasRenderingContext2D, tf: number, lt: number) {
    const s0 = this.ctx.start, at = (w: unknown, d: number) => (this.said(w as string) ?? s0 + d);
    const d0 = at(this.P.drainWord, 0.9), t0 = at(this.P.traceWord, 3.5), f0 = at(this.P.floodWord, 4.9);
    // a push in through the drain, eased, then a creep over the rest of the beat, about the subject
    const k = clamp((tf - d0 + 0.3) / 1.6), z = 1 + 0.06 * k * k * (3 - 2 * k) + 0.02 * clamp(lt / Math.max(1, this.ctx.end - s0));
    c.setTransform(z, 0, 0, z, (W / 2) * (1 - z), RELOOK_Y * (1 - z));
    this.relook!.draw(c, tf, { drain: [d0, d0 + 1.0], glint: [d0 + 1.4, d0 + 2.4], trace: [t0, t0 + 0.8], flood: [f0, f0 + 0.6] });
  }

  private drawField(c: CanvasRenderingContext2D, lt: number) {
    const [a, b, o, w] = this.grids as [AsciiGrid, AsciiGrid, AsciiGrid, AsciiGrid], ranks = this.ranks!;
    // the fields in turn: plasma, then storm dissolving in over it, then the sea
    const k1 = clamp((lt - 2.6) / 0.8), k2 = clamp((lt - 4.8) / 0.8);
    const [first, second] = k1 < 1 ? [FIELDS.plasma, FIELDS.storm] : [FIELDS.storm, FIELDS.sea], k = k1 < 1 ? k1 : k2;
    a.clear(); asciiField(a, first.fn, lt, this.opts('asciiField', first));
    o.clear();
    if (k > 0) { b.clear(); asciiField(b, second.fn, lt, this.opts('asciiField', second)); asciiDissolve(o, a, k, ranks, { leave: true }); asciiDissolve(o, b, k, ranks); }
    else o.copyFrom(a);
    const knock = this.knock!;
    for (let i = 0; i < knock.length; i++) if (knock[i]) o.put(i, 32, [0, 0, 0], 0);
    // scanned in, then a glint, a glitch burst, a glint
    const wordOut = b;
    wordOut.clear();
    if (lt < 1.1) asciiScan(wordOut, w, (lt - 0.2) / 0.9, { reveal: true });
    else if (lt >= 3.9 && lt < 4.25) asciiGlitch(wordOut, w, lt - 3.9, { amount: 0.3, seed: 3 });
    else { wordOut.copyFrom(w); asciiGlint(wordOut, (lt - 1.5) / 0.9); asciiGlint(wordOut, (lt - 6.0) / 0.8); }
    for (let i = 0; i < o.chars.length; i++) if (wordOut.chars[i] !== 32 && wordOut.rgba[i * 4 + 3]) { o.chars[i] = wordOut.chars[i]!; for (let q = 0; q < 4; q++) o.rgba[i * 4 + q] = wordOut.rgba[i * 4 + q]!; }
    o.draw(c, 0, 0);
  }

  private drawLogo(c: CanvasRenderingContext2D, lt: number) {
    const sky = this.sky!;
    // the night: stars over the sea's line, the sea (the source's field) set so its surface lies just under the mark
    sky.clear();
    asciiStars(sky, lt, { alpha: 0.7 });
    sky.rgba.fill(0, this.surface * sky.cols * 4);
    if (this.nameBand) sky.rgba.fill(0, Math.floor(this.nameBand[0] / 32) * sky.cols * 4, Math.ceil(this.nameBand[1] / 32) * sky.cols * 4);
    const rows = sky.rows - this.seaTop(sky);
    asciiField(sky, FIELDS.sea.fn, lt, this.opts('asciiField', { ...FIELDS.sea, region: { x: 0, y: sky.rows - rows, cols: sky.cols, rows }, alpha: 0.7 }));
    sky.draw(c, 0, 0);
    // the reflection on the water, from its cached cells, each row rippling
    const { grid: refl, y: ry, from } = this.refl!;
    c.save();
    c.globalAlpha = clamp((lt - 1.6) / 0.6);
    refl.draw(c, 0, ry, { cached: lt > 1.7, rowShift: (r) => (r < from ? 0 : 7 * Math.sin(Math.PI * (lt + r / 3))) });
    c.restore();
    // the command typed at 34 characters a second, then the name and the mark scanned in, a glint, two glitch bursts
    const cmd = this.cmd!, typed = new AsciiGrid(cmd.cols, 1, 14, 500);
    asciiTypeIn(typed, cmd, Math.floor(Math.max(0, lt - 0.15) * 34), { blink: lt > 1.4 && Math.floor(lt * 1.9) % 2 === 1 });
    typed.draw(c, 0, this.cmdY);
    for (const p of this.parts) {
      const o = p.out;
      o.clear();
      if (lt < p.t0) continue;
      if (lt < p.t0 + p.dur) asciiScan(o, p.src, (lt - p.t0) / p.dur, { reveal: true });
      else if (p.glitch && lt >= 3.8 && lt < 4.15) asciiGlitch(o, p.src, lt - 3.8, { amount: 0.6, seed: 5 });
      else if (p.glitch && lt >= 4.6 && lt < 4.85) asciiGlitch(o, p.src, lt - 4.6, { amount: 0.85, seed: 9 });
      else { o.copyFrom(p.src); asciiGlint(o, (lt - 2.4) / 1.0); }
      o.draw(c, 0, p.y, { glow: p.glow });
    }
  }

  // the sky grid's first row of sea: the region whose surface (y -0.3 in the field's units) lands on this.surface
  private seaTop(g: AsciiGrid) {
    let best = 0, bd = Infinity;
    for (let y0 = 0; y0 < g.rows - 4; y0++) {
      const R = g.rows - y0, half = Math.min(g.cols, R * 2) / 2, d = Math.abs(y0 + R / 2 - (0.3 * half) / 2 - this.surface);
      if (d < bd) (bd = d), (best = y0);
    }
    return best;
  }

  override dispose() { this.layer.texture.dispose(); }
}
