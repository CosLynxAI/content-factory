// EXAMPLE (a starting point, not a look): A PICTURE DISSOLVING INTO DUST AND COMING HOME (graphics/dissolve.ts). A
// real photo's subject (its cut-out from the lift gate, else the whole picture) stands on the channel's ground, graded
// from its light at the top to a smoky haze low in the frame; on its word it breaks into tens of thousands of particles
// of its own pixels, the downwind edge first along a ragged front, and sinks into the dust: the bulk settles into one
// dark mass low through the picture with a hint of its colours, a share flung wide, while dust fills the air over the
// whole frame in five depths of field (fine haze behind, large soft specks before the lens), spreading outward from the
// picture as the front passes. On its second word the air clears and the dust flies home on bowed paths into the same
// picture or into another one, each grain landing in its own pixel. Not a uniform dot screen and not neon on black: the
// picture's own colours in the dust, the ground, haze and ink the channel's palette roles.
// with: any picture a kit draws can be either end: a beat's frame (targetMedia(r, beatTexture, { canvas: true })), a
//   word set on a Layer2D (canvasMedia), a logo; a HyperFrames beat cut on the dust's landing; the timeline camera
//   pushing in as it leaves.
// options: Dissolve {rect (the picture's place, px), mode, at, home, sweep (s the front takes to cross it), density
//   0.25..3 (1: 70k particles of the picture), air 0..2 (the dust over the whole frame, 1: 40k), size [min, max] px at
//   the focus, drift (deg: 0 runs right, -90 up), wind (px/s), spread (1/s: the cloud swelling out, nearer dust faster),
//   turbulence 0..1, dof 0..1 (how large and soft the dust off the focus), tint 0..1 (how far the dust darkens toward
//   ink), ground and haze (linear RGB: the graded ground, null none), grade 0..1 (its fall to the haze), gradeTint (linear RGB: its cast), ink (linear
//   RGB), seed}; render(r, out, t).
// params: { image?: string (default 'media/cheetah.jpg'; its .cut.png beside it, from the lift gate, when there is one:
//   only the subject dissolves, on the ground), into?: string (a second picture the dust lands as; its .cut.png too),
//   mode?: 'dissolve' | 'reform' | 'both' (default 'both'), word?: string (the dissolve starts on it; default 0.8 s in),
//   homeWord?: string (the dust comes home on it; default 3.6 s in), ground?: palette role or CSS (the ground's light,
//   default 'bone'), haze?: palette role or CSS (its haze low in the frame, default 'graphite'), grade?: number (0..1,
//   default 0.75), gradeTint?: palette role or CSS (the ground's cast: the haze low in the frame in its colour, the top
//   touched by it; '#8E9DAD' a cool grey-blue haze; default none), dust?: palette role or CSS (the ink the dust darkens to; default 'ink'), rect?: [x, y, w, h] (the
//   picture's place, px; default fitted in the frame's middle), sweep?: number, density?: number, air?: number,
//   size?: [min, max], drift?: number (deg; default -64 on a tall frame, -22 on a wide one), wind?: number,
//   turbulence?: number, spread?: number, dof?: number, tint?: number, seed?: number }
// The picture sits above y 1340 on 9:16: the factory captions the narration in y 1366..1496.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { clearRT } from '../engine/gl';
import { loadImage, type Media } from '../engine/media';
import { Dissolve } from '../engine/graphics';
import { parseColour, type Colour } from '../engine/palette';
import { W, H } from '../format';

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const MODES = ['dissolve', 'reform', 'both'] as const;
const lin = (v: unknown, role: string) => parseColour(String(v ?? role) as Colour).lin;

/** A picture and its cut-out when the lift gate made one (only the subject dissolves), else the picture whole. */
async function subject(url: string): Promise<Media> {
  try { return await loadImage(url.replace(/\.[^./]+$/, '.cut.png'), { canvas: true }); } catch { return loadImage(url, { canvas: true }); }
}

export default class ExampleDissolve extends Scene {
  private P = this.ctx.params;
  private at = this.said(this.P.word) ?? this.ctx.start + 0.8;
  private home = this.said(this.P.homeWord) ?? this.ctx.start + 3.6;
  private d!: Dissolve;

  override async init() {
    const [a, b] = await Promise.all([subject(String(this.P.image ?? 'media/cheetah.jpg')), this.P.into ? subject(String(this.P.into)) : null]);
    const mode = MODES.find((m) => m === this.P.mode) ?? 'both';
    // (fitted in the frame's middle, above the caption band; on a tall frame the wind rises, so the dust fills the height)
    const s = Math.min((W * 0.96) / a.w, (H * (W > H ? 0.72 : 0.56)) / a.h), w = a.w * s, h = a.h * s;
    const rect = Array.isArray(this.P.rect) ? (this.P.rect as [number, number, number, number]) : [(W - w) / 2, H * (W > H ? 0.52 : 0.5) - h / 2, w, h] as [number, number, number, number];
    this.d = new Dissolve(a, this.opts('Dissolve', {
      rect, mode, at: this.at, home: this.home, ink: lin(this.P.dust, 'ink'), ground: lin(this.P.ground, 'bone'), haze: lin(this.P.haze, 'graphite'), grade: num(this.P.grade), gradeTint: this.P.gradeTint ? lin(this.P.gradeTint, 'ash') : null,
      sweep: num(this.P.sweep), density: num(this.P.density), air: num(this.P.air), drift: num(this.P.drift) ?? (W > H ? undefined : -64), wind: num(this.P.wind),
      turbulence: num(this.P.turbulence), spread: num(this.P.spread), dof: num(this.P.dof), tint: num(this.P.tint), seed: num(this.P.seed),
      ...(Array.isArray(this.P.size) ? { size: this.P.size as [number, number] } : {}),
    }), b);
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer;
    clearRT(r, out, lin(this.P.ground, 'bone'));
    this.d.render(r, out, f.pt);
    return {};
  }

  override dispose() { this.d?.dispose(); }
}
