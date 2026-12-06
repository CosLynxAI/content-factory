// EXAMPLE (a starting point, not a look): PARALLAX FROM ONE PHOTO (ParallaxShot). A real photo with depth in it (a
// near ground, a subject, a far backdrop: here a train on the Bernina line above Lago Bianco) taken apart by its
// lift gate files: its depth map cut into four bands (far, mid, near, front), each band's hole filled with a
// mirrored stretch of its own pixels and the photo's grain, the cut-out train in its band; then one camera through
// them at distances doubling band to band, as the gold reel moves it: it starts high, eases down on a steep in-out, then
// trucks right after the train while it pushes in 2%, the ground in front sliding twice and four times as fast as
// the train and the mountains half as fast, the near ground soft (3 then 6 px) and the far one hazed and a touch
// soft, the train bobbing on its rails and travelling on its own. One
// grade on every plane and the film's grain over all, so they read as one photo. The key words land on their
// word over the sky; a sticker names the trick. The photo and the words only exercise the API: lift your own
// photo (ENGINE.md 7.1) and take it apart the same way.
// with: `parallaxLayers(photo, depth, cut)` any photo with its depth map into bands; `ParallaxShot` and `parallaxKeys(t0,
//   t1, { high, truck, push })`; the bands are layers at their own `Cam2D` depths, so any kit's layer slots between them at
//   its depth (a word behind the subject, a sticker beside it); `lensLayers` (shot.ts) a lens's spread and blur over them;
//   a seam (`move`, `pull`) carries the whole stack
// options: parallaxLayers' `bands` (3-4), `subjectDepth`, `feather` and `soft` (the band edges), `grain`, `nearBlur`, `farBlur`;
//   ParallaxShot's `view` (the photo's framing), `overscan`, `grade` (one on every band), `haze` (the atmosphere plane),
//   `align` (when the planes register), `subject` (its own travel and bob).
// params: { image?: string (default 'media/bernina.jpg'; its .depth.png, .cut.png and .lift.json beside it, from the
//   lift gate), title?: string (the key words, at most 6; default 'One photo, three depths'; '' for none),
//   titleWord?: string (they land on it; default 0.4 s in), emphasis?: string[] (default ['three']),
//   tag?: string (a sticker, default 'Parallax'; '' for none), tagWord?: string, travel?: [dx, dy] (the subject's
//   own travel, px; default [-28, 8]: down the line toward us), bob?: number (px, default 6) }
// Every word stays above y 1340: the factory captions the narration in y 1366..1496.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { loadImage, type Grade } from '../engine/media';
import { SAFE } from '../engine/spoken';
import { layout } from '../engine/type';
import { TYPE } from '../look';
import { W, H } from '../format';
import { Cam2D, ParallaxShot, parallaxLayers, parallaxKeys, drawStatement, keyWords, fitKeyWords, typeTag, type StatementStyle } from '../engine/graphics';

// one grade on every plane (a touch of contrast, the photo's own colour)
const GRADE: Grade = { contrast: 1.06, sat: 1.04 };

export default class ExampleParallax extends Scene {
  private shot!: ParallaxShot;
  private text = new Layer2D();
  private P = this.ctx.params;
  private key = this.P.title === '' ? null : keyWords(String(this.P.title ?? 'One photo, three depths'), this.said(this.P.titleWord) ?? this.ctx.start + 0.4);
  private style: StatementStyle = { size: 120, x: SAFE.left, y: SAFE.top + 10, maxWidth: SAFE.right - SAFE.left, mode: 'slam', emphasis: this.P.emphasis ?? ['three'], on: 'bone' };

  override async init() {
    const img = String(this.P.image ?? 'media/bernina.jpg'), base = img.replace(/\.[^./]+$/, '');
    const [photo, depth, cut, lift] = await Promise.all([
      loadImage(img, { canvas: true }), loadImage(`${base}.depth.png`, { canvas: true }), loadImage(`${base}.cut.png`, { canvas: true }),
      fetch(`${base}.lift.json`).then((r) => r.json()),
    ]);
    const { start, end } = this.ctx;
    const layers = await parallaxLayers(photo, depth, cut, this.opts('parallaxLayers', { subjectDepth: lift?.depth?.subject }));
    // (no handheld drift: the move is the shot's, and the drift's overscan would push the front band 4x as hard)
    const cam = new Cam2D(parallaxKeys(start, end), { creep: 0 });
    this.shot = new ParallaxShot(layers, cam, this.opts('ParallaxShot', { grade: GRADE, align: (start + end) / 2, subject: { bob: this.P.bob ?? 6, wave: 'tri', travel: this.P.travel ?? [-28, 8], t0: start, t1: end } }));
    this.shot.check(start, end);
    if (this.key) this.style.size = fitKeyWords(this.key, this.style, { lines: 2, min: 96, max: 150 });
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer;
    // the planes cover the frame (far first): GL, so they blur with the camera's move
    this.shot.draw(r, out, f.t);
    if (this.text.stale(this.text.at(f))) {
      const tf = this.text.at(f), c = this.text.ctx;
      this.text.clear();
      if (this.key) drawStatement(c, this.key, tf, this.style);
      const tag = this.P.tag ?? 'Parallax';
      if (tag) {
        // (the sticker's left edge is fixed: a long tag shrinks to end inside the safe area, its text 40 px at most)
        const x = (W * 640) / 1080, w40 = layout(String(tag), TYPE.label.replace(/-\d{3}$/, '-700'), 40).width + 44;
        typeTag(c, String(tag), x, (H * 880) / 1920, tf, this.said(this.P.tagWord) ?? this.ctx.start + 1.6, { style: 'sticker', size: Math.min(40, (40 * (SAFE.right - x)) / w40) });
      }
      this.text.upload();
    }
    this.ctx.comp.draw(r, this.text.texture, out);
    // (a bright photo: no bloom over the snow; the grain over every plane makes them one photo)
    return { bloom: 0.12, bloomThreshold: 1.6, grain: 0.06 };
  }
  override dispose() { this.text.texture.dispose(); }
}
