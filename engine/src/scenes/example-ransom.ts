// EXAMPLE (a starting point, not a look): A RANSOM NOTE (tiles with `ransom`, graphics/props.ts). The line's key
// words pasted up letter by letter, each letter cut from a different print source: its own face (a headline's
// condensed grotesk, a magazine's Didone, a packet's fat serif, a typed slip), its own size and case, its own stock
// and ink (newsprint, kraft, yellow and black card, a red-inked page), its own cut (scissor-straight, corners snipped,
// or torn) and its own tilt, so the line reads as cut out of many papers. Composited with the rest of the paper kit
// on one table: the story's photo printed as a halftone, torn and taped, a plain typed label (tiles without
// `ransom`) stuck under it. Any kit that sets words can take a ransom line beside it, over footage or a photo as
// well as on paper.
// with: letters cut from the story's own photos (`tiles` per letter or word over any picture); a tile row riding a
//   tracked point: `ride(c, {follow, m, view, ct}, () => tiles(...))`; set along a path: each tile at
//   `pointAtLength(path, polylineLengths(path), s)`; on a torn `piece` or any ground; the cut as paper: `peel(r, f,
//   out, {mode: 'rip'})`.
// params: { image?: string (default 'media/pet.jpg': the photo printed on the table), lines?: string[] (the
//   note, one to three short lines, default ['WE HAVE', 'YOUR', 'DATA']), label?: string (typed under the print,
//   default 'PET 2001, 1977'), ground?: 'kraft' | 'slate' | 'cream' (the table, default kraft), seed?: number (the
//   note's print sources), noteWord?: string (the note starts on it; default 0.3 s in), labelWord?: string }
// Every word sits inside SAFE and above the caption band (CAPTIONS.top); the print runs on down to SAFE.bottom.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { loadImage, type Media } from '../engine/media';
import { SAFE, READ_FOOT } from '../engine/spoken';
import { K } from '../format';
import { paperGround, print, tape, tiles, lay, boil, type PaperKind } from '../engine/graphics';
import { tilesWidth } from '../engine/graphics/props';

type Rect = [number, number, number, number];

export default class ExampleRansom extends Scene {
  private P = this.ctx.params;
  private photo!: Media;
  private sheet = new Layer2D();
  private note = this.said(this.P.noteWord) ?? this.ctx.start + 0.3;
  private tLabel = this.said(this.P.labelWord) ?? this.note + 1.6;

  override async init() {
    // (a custom photo keeps the sample label unless the caller restates it: say so instead of mislabeling it)
    if (this.P.image && this.P.label === undefined) console.warn("example-ransom: a custom image keeps the sample label 'PET 2001, 1977': set label to what the photo shows");
    this.photo = await loadImage(String(this.P.image ?? 'media/pet.jpg'), { canvas: true });
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    if (this.sheet.stale(this.sheet.at(f))) {
      const c = this.sheet.ctx, tf = this.sheet.at(f), P = this.P;
      this.sheet.clear();
      paperGround(c, (P.ground as PaperKind) ?? 'kraft');
      const lines: string[] = P.lines ?? ['WE HAVE', 'YOUR', 'DATA'], seed = Number(P.seed ?? 7);
      const left = SAFE.left, width = SAFE.right - SAFE.left, top = SAFE.top + 20 * K;
      // the note: each line sized to the safe width (its widest line sets the size for all), a line under the other
      // (and no taller than about half the room above the captions, so a wide frame keeps the photo)
      const size = Math.min(230 * K, ((READ_FOOT - top) * 0.5) / (lines.length * 1.5), ...lines.map((l, i) => (230 * K * width * 0.94) / Math.max(1, tilesWidth(l, 230 * K, 'letter', { ransom: seed + i * 31 }))));
      const lineH = size * 1.5;
      // the photo, printed big and torn, laid down first and taped; the note's last line is pasted over its top
      const below = top + (lines.length - 0.55) * lineH, ar = this.photo.h / this.photo.w;
      const pw = Math.min(width, (SAFE.bottom - below - 60 * K) / ar), ph = pw * ar, pr: Rect = [left + (width - pw) / 2, below, pw, ph];
      const q = lay(tf, this.note - 0.2, 'print', { from: [30, -80], turn: -0.05, lift: 0.28 });
      if (q) {
        const [bx, by] = boil(tf, 3, 0.8);
        c.save();
        c.translate(pr[0] + pw / 2 + q.x + bx, pr[1] + ph / 2 + q.y + by); c.rotate(-0.035 + q.a); c.scale(q.s, q.s); c.translate(-pr[0] - pw / 2, -pr[1] - ph / 2);
        print(c, this.photo, pr, { paper: 'newsprint', lift: q.lift, seed: 3, style: { screen: 'halftone', cell: 6 } });
        c.restore();
        tape(c, pr[0] + 40 * K, pr[1] + 10 * K, 150 * K, -0.6, tf, this.note - 0.05, { seed: 4 });
        tape(c, pr[0] + pw - 50 * K, pr[1] + ph - 12 * K, 170 * K, -0.5, tf, this.note + 0.02, { seed: 5, peel: 0.3 });
      }
      // the note pasted over it, letter by letter, each from its own print source
      lines.forEach((l, i) => tiles(c, l, left + width / 2, top + size * 0.62 + i * lineH, tf, this.note + i * 0.45, { size, align: 'center', ransom: seed + i * 31, rate: 0.09 }));
      // and a plain typed label, the same call without `ransom`
      tiles(c, String(P.label ?? 'PET 2001, 1977'), pr[0] + pw, Math.min(pr[1] + ph * 0.8, READ_FOOT - 50 * K), tf, this.tLabel, { size: 46 * K, align: 'right', per: 'word', paper: 'white' });
      this.sheet.upload();
    }
    this.ctx.comp.draw(this.ctx.renderer, this.sheet.texture, out);
    return { bloom: 0.15, bloomThreshold: 1.6 };
  }

  override dispose() { this.sheet.texture.dispose(); }
}
