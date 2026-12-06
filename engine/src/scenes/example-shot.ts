// EXAMPLE (a starting point, not a look): THE SHOT IN FILM WORDS (src/engine/shot.ts, ENGINE.md 2.1). One real photo
// taken apart by its depth map (the lift gate's files, as example-parallax does) and shot three ways, each the engine's
// numbers for a word a line's SHOT may name:
//   wide   a wide lens: the planes' travel stretched apart (LENS.wide's spread), most of it sharp, the edges bent
//          (the post's `distort`), the camera trucking in close;
//   key    a motivated key light on an object: hard light from a window upper left (keyLight: its source, a 6:1 key
//          to fill, a warm key and a cool fill), a rim on the edges that face it, the source drifting as a cloud passes;
//   grade  the reel's colour script across three acts (gradeAt): cold graphite blue, a turn that floods sodium amber in
//          on its word, then blue again, each eased across its turn.
// The numbers only exercise the API: a line's SHOT names what it needs (its size, vantage, lens feel, light by its
// source, depth, one move with its motivation) and the scene sets these for it.
// with: `frameFor(size, box)` a shot size (extreme wide, wide, medium, close, insert) as a camera key for `Cam2D` or a
//   View; `keyLight(side)` a key over any 2D picture, `aimLight(world, side)` the same on a Stage; `gradeAt(acts, t)` a
//   colour script over any kit's beat; `lensLayers` over parallax bands
// params: { variant?: 'wide' | 'key' | 'grade' (default 'wide'), image?: string (wide, grade: a photo
//   with its lift gate files, default 'media/bernina.jpg'; key: any photo, default 'media/pet.jpg'), focus?: [x, y]
//   (key: the picture's px at the frame's centre), turnWord?: string (grade: the second act starts on it, default
//   2.2 s in), tag?: string (a sticker naming the shot; '' for none), tagWord?: string }
// Every word stays above y 1340: the factory captions the narration in y 1366..1496.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { loadImage, drawMedia, type Grade, type Media } from '../engine/media';
import { LENS, lensLayers, gradeAt, keyLight, type Act } from '../engine/shot';
import { clamp, EASE } from '../engine/util';
import { W } from '../format';
import { SAFE } from '../engine/spoken';
import { Cam2D, ParallaxShot, parallaxLayers, parallaxKeys, typeTag } from '../engine/graphics';

type Variant = 'wide' | 'key' | 'grade';
const TAGS: Record<Variant, string> = { wide: 'Wide lens', key: 'Key light', grade: 'Colour script' };
const GRADE: Grade = { contrast: 1.06, sat: 1.04 };

export default class ExampleShot extends Scene {
  private P = this.ctx.params;
  private variant: Variant = (['wide', 'key', 'grade'] as const).includes(this.P.variant) ? this.P.variant : 'wide';
  private shot: ParallaxShot | null = null;
  private photo: Media | null = null;
  private text = new Layer2D();
  private acts: Act[] = [];

  override async init() {
    const { start, end } = this.ctx;
    if (this.variant === 'key') {
      // (the sample pet's pixel focus would frame another photo off its subject)
      if (this.P.image && !this.P.focus) console.warn('example-shot: a custom image keeps the sample focus [700, 1050] (pixels of the PET photo): set focus to the new subject in its own pixels');
      this.photo = await loadImage(String(this.P.image ?? 'media/pet.jpg'));
      return;
    }
    const img = String(this.P.image ?? 'media/bernina.jpg'), base = img.replace(/\.[^./]+$/, '');
    const [photo, depth, cut, lift] = await Promise.all([
      loadImage(img, { canvas: true }), loadImage(`${base}.depth.png`, { canvas: true }), loadImage(`${base}.cut.png`, { canvas: true }),
      fetch(`${base}.lift.json`).then((r) => r.json()),
    ]);
    const lens = this.variant === 'wide' ? LENS.wide : LENS.normal;
    const layers = lensLayers(await parallaxLayers(photo, depth, cut, { subjectDepth: lift?.depth?.subject }), lens);
    // (wide: the camera trucks in close, so the stretched depth shows)
    const keys = parallaxKeys(start, end, this.variant === 'wide' ? { truck: 0.05 * W, push: 0.06, high: 0.02 } : {});
    this.shot = new ParallaxShot(layers, new Cam2D(keys, { creep: 0 }), { grade: GRADE, align: (start + end) / 2, subject: { bob: 5, wave: 'tri', travel: [-24, 7], t0: start, t1: end } });
    this.shot.check(start, end);
    const turn = this.said(this.P.turnWord) ?? start + 2.2;
    this.acts = [
      { at: start, temp: -0.7, tint: 0.05, contrast: 1.12, saturation: 0.72, split: { shadows: [0.05, 0.12, 0.4], highlights: [0.55, 0.75, 1], amount: 0.35 } },
      { at: turn, temp: 0.85, tint: 0.08, contrast: 1.16, saturation: 1.05, split: { shadows: [0.06, 0.3, 0.35], highlights: [1, 0.55, 0.18], amount: 0.45 } },
      { at: turn + 2.3, temp: -0.55, contrast: 1.08, saturation: 0.8, split: { shadows: [0.05, 0.12, 0.4], highlights: [0.9, 0.7, 0.45], amount: 0.3 } },
    ];
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, { start, end } = this.ctx;
    let post = {};
    if (this.variant === 'key' && this.photo) {
      // the object pushed in slowly, lit by a hard window upper left whose light drifts as a cloud passes
      const k = EASE.move(clamp((f.t - start) / Math.max(1e-3, end - start)));
      drawMedia(r, out, this.photo, { focus: this.P.focus ?? [700, 1050], zoom: 1.25 + 0.05 * k, grade: { exposure: 0.85, contrast: 1.08 } });
      const key = keyLight('upper left', { ratio: 8, soft: 0.35, warm: 0.8, cool: -0.8, rim: 1, gain: 1.6, reach: 1300 });
      key.at = [key.at[0] + 60 * Math.sin(f.t * 0.9), key.at[1] + 40 * k];
      post = { key };
    } else if (this.shot) {
      this.shot.draw(r, out, f.t);
      post = this.variant === 'wide' ? { distort: LENS.wide.distort } : this.variant === 'grade' ? gradeAt(this.acts, f.t) : {};
    }
    if (this.text.stale(this.text.at(f))) {
      const tf = this.text.at(f), tag = this.P.tag ?? TAGS[this.variant];
      this.text.clear();
      if (tag) typeTag(this.text.ctx, tag, SAFE.left + 30, SAFE.top + 80, tf, this.said(this.P.tagWord) ?? start + 0.5, { style: 'sticker' });
      this.text.upload();
    }
    this.ctx.comp.draw(r, this.text.texture, out);
    return { bloom: 0.12, bloomThreshold: 1.6, ...post };
  }
  override dispose() { this.text.texture.dispose(); this.photo?.tex.dispose(); }
}
