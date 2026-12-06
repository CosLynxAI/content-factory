// EXAMPLE (a starting point, not a look): REAL FOOTAGE, its KEY WORDS set big over it.
// with: any kit under or over the clip (its layer through `targetMedia`, a whole kit scene through `Inner`); a kit between
//   the clip and its `Matte` stands behind the subject; a mark riding a point (`ride`, `loadFollow`), words on a tracked
//   surface (`drawOnPlane` at `trackAt`), 3D standing in the shot (`solvedCamera`); `inset` (a loupe), `band`, a View's
//   `clip: { mask }` (a kit's layer or key words as the window onto the clip); the clip on a 3D screen
//   (`MediaPlane.set(clip.at(ct))`); `engraveMedia`, `drawLook` over it; its clock bent by `freezeTime`, `rampTime`,
//   `tempo([hold, ramp, burst, reverse, stutter])`; a card floated over it (`on.lift`); a transition clip over a cut
//   (`clipCut`); the clip moved by a 2D camera like any layer, with the drawings on its sheet: `drawMedia(r, out,
//   clip.at(ct), { ...view, ...cam.place(t, [x, y, w, h], depth) })` (Cam2D: its pans, pushes, rolls, shakes and
//   parallax depth; toScreen through that View lands marks on the moving picture)
// params: { clip: 'media/<frames dir>', fit?: 'cover' | 'band', y?: number (the band's centre, default 820 on 9:16, the
//   same share of H on another frame; a band is kept inside the frame), text?: string (the key words:
//   the hook line or a quote, at most 6 words; without it the footage plays clean), word?: string (the
//   spoken word they land on; default the cut), emphasis?: string[] (words of `text` larger and in the
//   accent), mode?: 'slam' (default) | 'wipe' | 'stamp' | 'rise' (on the hook, the entry that opens the film,
//   each word lands as the voice says it), scrim?: number (the band of
//   shade behind the key words, 0..1; default the least from 0.5 to 0.85 that holds them at 3:1 on the
//   clip's first frame: a night street keeps 0.5, a bright sky takes more),
//   lut?: 'media/<name>.cube' (a colour look over the clip, after the grade; lutMix?: how much, default 1),
//   overlays?: { clip: 'media/<frames dir>', blend?: 'screen' | 'add' | 'multiply' | 'normal', opacity?: number }[] (real
//   overlays over the picture, under the key words, each looping: a light leak or dust shot on black 'screen'
//   (the default) or 'add', grain or paper on white 'multiply', one with alpha 'normal'), camera?: { at: number, x:
//   number, y: number, z: number, r?: number }[] (Cam2D keys, `at` seconds into the shot, over the clip laid on the
//   frame-sized sheet [0, 0, W, H]: the camera moves the clip in place of the default push; cover fit only) }
// A portrait or 4K clip fills the frame; a landscape one (fit 'band') sits sharp in a full-width band over
// a blurred copy of itself (neither enlarged past 1.5x: drawMedia warns). The key words land on their word,
// as big as two lines allow, the word that matters larger and in the accent; never the narration (the
// factory captions it in y 1366..1496, which stays free). Nothing here moves with the music: a post zoom
// on the kick would shake the key words with it.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D, clearRT } from '../engine/gl';
import { Footage, drawMedia, band, bandViews, lumaUnder, loadLut, type Grade, type Lut, type View } from '../engine/media';
import { SAFE } from '../engine/spoken';
import { LIN } from '../engine/palette';
import { luminance, shadeFor } from '../engine/legible';
import { Cam2D, drawStatement, statementBox, keyWords, keyWordsSaid, fitKeyWords, type StatementStyle } from '../engine/graphics';
import { clamp, EASE } from '../engine/util';
import { W, H } from '../format';

// One grade for every clip of the piece (put it in src/scenes/<piece>-kit.ts when several scenes use it): a
// touch of contrast and the clip's own colour. Frame 0 is the first thing a scrolling viewer sees: a dark, greyed
// picture of the subject loses the feed to a vivid one, so no lift, no desaturation, no grey tint.
const GRADE: Grade = { contrast: 1.08, sat: 1.0 };

export default class ExampleFootage extends Scene {
  private clip!: Footage;
  private lut: Lut | undefined;
  private overlays: { clip: Footage; view: View }[] = [];
  private text = new Layer2D();
  /** `camera`: the 2D camera the clip is laid under (its sheet the frame). */
  private cam = Array.isArray(this.ctx.params.camera) && this.ctx.params.camera.length
    ? new Cam2D((this.ctx.params.camera as { at: number; x: number; y: number; z: number; r?: number }[]).map((k) => ({ t: this.ctx.start + k.at, x: k.x, y: k.y, z: k.z, r: k.r }))) : null;
  // the key words, landing together on their spoken word (or at the cut); the hook's (the entry that opens the
  // film) each as the voice says it (its spoken time: keyWordsSaid), so it builds word by word, never on frame 0
  private key = !this.ctx.params.text ? null
    : this.ctx.start < 0.05 ? keyWordsSaid(String(this.ctx.params.text), this.ctx.lyrics, this.ctx.start, this.ctx.end)
    : keyWords(String(this.ctx.params.text), this.said(this.ctx.params.word) ?? this.ctx.start + 0.1);
  private box: [number, number, number, number] = [0, 0, 0, 0];
  /** The shade behind the key words (0..1: init). */
  private scrim = 0.5;
  private style: StatementStyle = {
    // (a column no wider than a reel's safe width at a 1920 px long side: a wide frame's line breaks as a reel's does,
    // and a slam's scale-in about its middle never pushes its first word off the frame's edge)
    size: 140, x: SAFE.left, y: SAFE.top + 30, maxWidth: Math.min(SAFE.right - SAFE.left, (840 * Math.max(W, H)) / 1920), mode: this.ctx.params.mode ?? 'slam',
    emphasis: this.ctx.params.emphasis, on: 'ink', shadow: 1, unsaid: 'hidden',
  };

  override async init() {
    this.clip = await Footage.load(this.ctx.params.clip);
    if (this.ctx.params.lut) this.lut = await loadLut(String(this.ctx.params.lut));
    this.overlays = await Promise.all(((this.ctx.params.overlays ?? []) as { clip: string; blend?: View['blend']; opacity?: number }[]).map(async (o) =>
      ({ clip: await Footage.load(o.clip), view: { blend: o.blend ?? 'screen', opacity: o.opacity ?? 1 } })));
    // as big as two lines allow (112-168 px)
    if (this.key) {
      this.style.size = fitKeyWords(this.key, this.style, { lines: 2, min: 112, max: 168 });
      this.box = statementBox(this.key, this.style);
      // the shade: `scrim`, or the least that holds the key words (bone, and the accent of an emphasis word)
      // at the engine's 3:1 over the clip's first frame as render draws it
      const P = this.ctx.params, m = this.clip.at(0);
      const bg = lumaUnder(m, P.fit === 'band' ? bandViews(m, { y: this.bandY(m), grade: GRADE }) : { grade: GRADE }, this.box);
      const types = [luminance(LIN.bone), ...((P.emphasis ?? []).length ? [luminance(LIN.signal)] : [])];
      this.scrim = Number(P.scrim) || (bg === null ? 0.5 : shadeFor(bg, types));
    }
  }

  /** The band's centre: `y` (or 820 on 9:16, its share of H on another frame), held so the band (as tall as bandViews sets it) stays inside the frame. */
  private bandY(m: { w: number; h: number }) {
    const h = Math.min(H, (W * m.h) / m.w);
    return clamp(Number(this.ctx.params.y ?? (H * 820) / 1920), h / 2, H - h / 2);
  }

  // footage frames load here, before each frame renders (render itself is synchronous): the same clip
  // time render passes to at() (here f.lpt = t - start, t the picture time), and the frames go again once the scene is over
  override async prepare(t: number) {
    await Promise.all([this.clip.prepare(t - this.ctx.start), ...this.overlays.map((o) => o.clip.prepare(t - this.ctx.start, true))]);
  }
  override release() { this.clip.release(); for (const o of this.overlays) o.clip.release(); }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer;
    clearRT(r, out, LIN.ink);
    const m = this.clip.at(f.lpt);
    // a push that settles in the first 1.5 s (the frame is alive from frame 0), then creeps on over the shot
    const push = 1 + 0.08 * EASE.enterSoft(clamp(f.lt / 1.5)) + 0.03 * f.p;
    const look = { lut: this.lut, lutMix: this.ctx.params.lutMix };
    if (this.cam) drawMedia(r, out, m, { grade: GRADE, ...look, ...this.cam.place(f.t, [0, 0, W, H]) });
    else if (this.ctx.params.fit !== 'band') drawMedia(r, out, m, { zoom: push, grade: GRADE, ...look });
    else band(r, out, m, { y: this.bandY(m), zoom: push, grade: GRADE, ...look });
    for (const o of this.overlays) drawMedia(r, out, o.clip.at(f.lpt, true), o.view);

    // the type is drawn once per output frame (crisp, and the motion-blur sub-frames skip the upload)
    if (this.text.stale(this.text.at(f))) {
      const tf = this.text.at(f); // the frame's own time, whichever sub-frame draws it
      this.text.clear();
      if (this.key && tf >= this.key.start - 0.3) {
        // a soft band behind the key words only, easing in just before them: bright footage (sky, snow,
        // foliage) must not take their contrast, and the rest of the picture keeps its own light (a clip that
        // brightens after its first frame, or an accent word on a bright sky that 0.85 does not hold, wants
        // `scrim` raised, to about 0.92 at most: the BROWSER LOG's legibility reports)
        const c = this.text.ctx, a = this.scrim * Math.min(1, (tf - (this.key.start - 0.3)) / 0.3);
        // (the stronger the shade, the longer and softer its fade above the words: a bright sky reads
        // darkened rather than barred)
        const fade = 80 + 400 * Math.max(0, this.scrim - 0.5), top = this.box[1] - fade, bottom = this.box[3] + 160;
        const at = (y: number) => (y - top) / (bottom - top), g = c.createLinearGradient(0, top, 0, bottom);
        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(at(top + fade / 2), `rgba(0,0,0,${0.35 * a})`); g.addColorStop(at(this.box[1]), `rgba(0,0,0,${a})`);
        g.addColorStop(at(this.box[3]), `rgba(0,0,0,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g; c.fillRect(0, Math.max(0, top), W, bottom - Math.max(0, top));
        // set in the frame's upper third, where a phone's eye lands; a shadow keeps them on the footage
        drawStatement(c, this.key, tf, this.style);
      }
      this.text.upload();
    }
    this.ctx.comp.draw(r, this.text.texture, out);
  }
}
