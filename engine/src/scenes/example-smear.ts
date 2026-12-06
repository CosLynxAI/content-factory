// EXAMPLE (a starting point, not a look): THE SMEAR, A SLIT-SCAN SCALE WIPE (graphics/smear.ts). A big word in the
// accent behind a real photo's cut-out subject; on its word the whole picture leaves the frame by stretching its own
// rows into long streaks past a moving, ragged edge: behind the edge the picture is whole, past it each row runs out
// in its own colours, the streaks dimming toward their tails, the bands going one by one. 'in' arrives the same way
// played backwards (the beat cut out of leaving through its own streaks under it), 'hit' rips the picture half out on
// a word and lets it snap back. Never a uniform stretch or a motion blur: the stretch grows from the edge.
// with: any picture drawn into smear.layer before render (a capture, a chart, a kit's render, a clip's frame: the
//   smear takes what is there); as a cut, its 'in' smears the beat before it (f.under) out the same way; type over it
//   on the frame after; the voice's word timing every rip (smearWord).
// options: Smear {direction, stretch, colour, echo, tear, seed}; smearPhase(mode, x, curve) the edge's progress.
// params: { image?: string (default 'media/cheetah.jpg'; its .cut.png beside it, from the lift gate, stands in front
//   of the word; null for the word alone), word?: string (the big word smeared with the picture; default 'FAST'),
//   family?: string (a face of the library, default the brand's key face), role?: palette role or CSS (the word's
//   colour, default 'signal'), y?: number (the word's centre, px; default the photo's middle), focus?: [x, y] (the
//   photo's point held in frame, source px; default its centre), fit?: 'cover' | 'contain' (cover, the default: the
//   photo fills the frame, cropped about focus; contain: the whole photo at most 1.5x, the ground round it),
//   layer?: 'behind' | 'over' (the word behind the cut-out subject, the default, or over it),
//   mode?: 'in' | 'out' | 'hit' (default 'out'), direction?: 'left' | 'right' | 'up' | 'down' (default 'right'),
//   smearWord?: string (the smear lands on it; default 1.6 s in, the beat's start for 'in'),
//   seconds?: number (the smear's length, default 1.2), curve?: 'hold' | 'whip' | 'glide' | 'snap' | 'linear' (the
//   edge's travel: 'hold' rips to the middle, holds half streak, half picture, then tears away; default), stretch?: number, colour?: number, echo?: number, tear?: number, seed?: number }
//   Every word stays above y 1340: the factory captions the narration in y 1366..1496.
import * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D, clearRT } from '../engine/gl';
import { loadImage, drawMedia, type Media, type View, type Grade } from '../engine/media';
import { font } from '../engine/type';
import { Smear, smearPhase, type SmearMode, type SmearCurve, type SmearDirection } from '../engine/graphics';
import { HEX, LIN } from '../engine/palette';
import { READ_FOOT } from '../engine/spoken';
import { clamp } from '../engine/util';
import { W, H } from '../format';
import { TYPE } from '../look';

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
// the photo's ground pressed dark and nearly grey, its subject lit a little out of it (the spec ad's look)
const GROUND: Grade = { exposure: 0.07, contrast: 1.4, sat: 0.1 };
const SUBJECT: Grade = { exposure: 0.9, contrast: 1.25, sat: 0.6 };

export default class ExampleSmear extends Scene {
  override handlesTransition = true;
  private P = this.ctx.params;
  private mode = (['in', 'out', 'hit'].includes(String(this.P.mode)) ? this.P.mode : 'out') as SmearMode;
  private curve = String(this.P.curve ?? 'hold') as SmearCurve;
  private at = this.said(this.P.smearWord) ?? this.ctx.start + (this.mode === 'in' ? 0 : 1.6);
  private dur = Math.max(0.15, num(this.P.seconds) ?? 1.2);
  private smear = new Smear(this.opts('Smear', {
    direction: String(this.P.direction ?? 'right') as SmearDirection,
    stretch: num(this.P.stretch), colour: num(this.P.colour), echo: num(this.P.echo), tear: num(this.P.tear), seed: num(this.P.seed),
  }));
  private photo: Media | null = null;
  private cut: Media | null = null;
  private view: View = {};
  private type = new Layer2D(W, H, undefined, { still: true });

  override async init() {
    const img = this.P.image === null ? null : String(this.P.image ?? 'media/cheetah.jpg');
    if (!img) return;
    this.photo = await loadImage(img);
    this.cut = await loadImage(img.replace(/\.[^./]+$/, '.cut.png')).catch(() => null);
    // 'cover': the photo fills the whole frame, cropped about `focus` (the subject is the frame, as in a spec ad);
    // 'contain': the whole photo across the frame at most 1.5x, the ground running on round it
    const focus = Array.isArray(this.P.focus) ? (this.P.focus as [number, number]) : [this.photo.w / 2, this.photo.h / 2] as [number, number];
    if (this.P.fit !== 'contain') { this.view = { rect: [0, 0, W, H], fit: 'cover', focus }; return; }
    const s = Math.min(W / this.photo.w, H / this.photo.h, 1.5), w = this.photo.w * s, h = this.photo.h * s;
    this.view = { rect: [(W - w) / 2, H * 0.45 - h / 2, w, h], fit: 'cover', focus };
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, L = this.smear.layer;
    clearRT(r, out, LIN.ink);
    // a cut: the beat before leaves through its own streaks while this one arrives
    // (it rips at once and is gone by 55% of the overlap; this one's streaks start arriving at 45%)
    if (f.under && f.tin < 1) this.smear.render(r, out, smearPhase('out', f.tin / 0.55, 'snap'), f.under);
    clearRT(r, L, [0, 0, 0], 0);
    if (this.photo) drawMedia(r, L, this.photo, { ...this.view, grade: GROUND });
    const over = this.P.layer === 'over';
    if (!over) this.drawType(f, L);
    if (this.cut) drawMedia(r, L, this.cut, { ...this.view, grade: SUBJECT });
    if (over) this.drawType(f, L);
    // (on a cut, an arrival never runs ahead of the overlap: the old picture is smeared away first; min keeps it continuous)
    let x = (f.t - this.at) / this.dur;
    if (f.under && f.tin < 1 && this.mode === 'in') x = Math.min(x, (f.tin - 0.45) / 0.55);
    this.smear.render(r, out, smearPhase(this.mode, x, this.curve));
    return { bloom: 0.1, bloomThreshold: 1.4 };
  }

  /** The word, fitted to the frame's width, and the photo's edges falling off into the ground. */
  private drawType(f: Frame, target: THREE.WebGLRenderTarget) {
    const T = this.type;
    if (T.stale('word')) {
      const c = T.ctx, word = String(this.P.word ?? 'FAST'), family = String(this.P.family ?? TYPE.key);
      T.clear();
      const ink = HEX.ink, [x, y, w, h] = this.view.rect ?? [0, 0, 0, 0];
      // (the photo's edges fall off into the ground: never a hard letterbox line)
      if (this.photo && y > 1) {
        const fade = (x0: number, y0: number, x1: number, y1: number) => { const g = c.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, ink); g.addColorStop(1, `${ink}00`); return g; };
        const e = Math.min(h, w) * 0.22;
        c.fillStyle = fade(0, y, 0, y + e); c.fillRect(x, y, w, e);
        c.fillStyle = fade(0, y + h, 0, y + h - e); c.fillRect(x, y + h - e, w, e);
        if (x > 1) { c.fillStyle = fade(x, 0, x + e, 0); c.fillRect(x, y, e, h); c.fillStyle = fade(x + w, 0, x + w - e, 0); c.fillRect(x + w - e, y, e, h); }
      }
      if (word) {
        c.font = font(family, 100);
        const m = c.measureText(word), size = (100 * W * 0.9) / Math.max(1, m.width);
        c.font = font(family, size);
        const mm = c.measureText(word), cap = mm.actualBoundingBoxAscent + mm.actualBoundingBoxDescent;
        // its centre on the photo's middle, never into the caption band
        const cy = Math.min(num(this.P.y) ?? (this.photo ? y + h / 2 : H * 0.42), READ_FOOT - cap / 2 - 20);
        c.fillStyle = (HEX as Record<string, string>)[String(this.P.role ?? 'signal')] ?? String(this.P.role);
        c.textAlign = 'center'; c.textBaseline = 'alphabetic';
        c.fillText(word, W / 2, cy + cap / 2 - mm.actualBoundingBoxDescent);
      }
      T.upload();
    }
    this.ctx.comp.draw(this.ctx.renderer, T.texture, target);
  }

  override dispose() { this.type.release(); this.smear.dispose(); }
}
