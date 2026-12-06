// EXAMPLE (a starting point, not a look): THE LIGHT VEIL (graphics/veil.ts). A sheet of light on the film's ink: one
// sharp white-hot line, the sheet rising off it and dissolving into fine sparkle dust, a softer fold behind it out of
// focus, its edges fringed in the ramp's own hues; it moves slowly on the frame clock. The title lands in the veil's
// dark on its word, placed by the veil's own light (lumaAt): never over the core. Not a stock SaaS hero: it lights a
// launch, a reveal, a quiet title, and only in the channel's own hues.
// with: any layer over it, as over any ground: the brand's mark or a capture standing in its light; a HyperFrames
//   beat's transparent frames played over it (`beat`: Footage.load('media/hf-<beat>') then drawMedia, as
//   example-hyperframes plays one; the beat's page has no ground of its own); a Sweep across the title on its word;
//   the timeline camera (`cam`) moving the sheet with the shot.
// options: Veil {at (the sheet's centre, px), angle (deg: 0 runs right, -90 up; the sheet rises on the line's
//   left-hand side), curve (the bend, a share of the short side: 0 straight, 0.1 default), thickness (the core, px;
//   1.5% of the short side on 9:16, 1.2% on 16:9), spread (how far the sheet rises, px; 16% of the height on 9:16, 24% on 16:9), length (where
//   it fades along itself, px each way), glow 0..1 (the halo, 0.5),
//   grain 0..1 (the sheet as dust, 0.85), fringe 0..1 (the chromatic offset, 0.5), speed (0.35; 0 holds it), seed,
//   ramp (3-6 palette roles or CSS dark to light, mixed in oklab: default litRamp('signal'); a duotone such as
//   ['ink', 'blood', 'signal', 'acid', 'bone'] fringes in its two hues)}; defaultVeil(w, h) the frame's composed
//   placement (9:16 a rising diagonal at -58 deg, 16:9 a low wide sweep); veil.lumaAt(x, y) its light (linear luma,
//   no grain) for placing type; render(r, out, {t, cam, depth}).
// params: { title?: string (default 'Light, shaped'), line?: string, word?: string (the title lands on it; default
//   0.8 s in), role?: palette role or CSS (the veil's hue: litRamp(role); default 'signal'), ramp?: Colour[] (in place
//   of role), at?: [x, y], angle?: number, curve?: number, thickness?: number, spread?: number, length?: number,
//   glow?: number, grain?: number, fringe?: number, speed?: number, seed?: number, beat?: string (a HyperFrames beat's
//   frames, media/hf-<beat>, played over the veil) }
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { Footage, drawMedia } from '../engine/media';
import { font } from '../engine/type';
import { Veil, defaultVeil, litRamp } from '../engine/graphics';
import { HEX, type Colour } from '../engine/palette';
import { SAFE, READ_FOOT } from '../engine/spoken';
import { clamp, ease } from '../engine/util';
import { W, PT } from '../format';
import { TYPE } from '../look';

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

export default class ExampleVeil extends Scene {
  private P = this.ctx.params;
  private at = this.said(this.P.word) ?? this.ctx.start + 0.8;
  private veil = new Veil(this.opts('Veil', {
    ...defaultVeil(),
    ...(Array.isArray(this.P.at) ? { at: this.P.at as [number, number] } : {}),
    angle: num(this.P.angle), curve: num(this.P.curve), thickness: num(this.P.thickness), spread: num(this.P.spread), length: num(this.P.length),
    glow: num(this.P.glow), grain: num(this.P.grain), fringe: num(this.P.fringe), speed: num(this.P.speed), seed: num(this.P.seed),
    ramp: Array.isArray(this.P.ramp) ? (this.P.ramp as Colour[]) : litRamp(String(this.P.role ?? 'signal')),
  }));
  private type = new Layer2D();
  private clip: Footage | null = null;
  /** The title's baseline, chosen once from the veil's light: the darker of the safe area's upper and lower bands. */
  private y: number | null = null;

  override async init() { if (this.P.beat) this.clip = await Footage.load(`media/hf-${String(this.P.beat)}`); }
  override async prepare(t: number) { await this.clip?.prepare(t - this.ctx.start); }
  override release() { this.clip?.release(); }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer;
    this.veil.render(r, out, { t: f.pt });
    if (this.clip) drawMedia(r, out, this.clip.at(f.lpt));
    this.title(f, out);
    return { bloom: 0.35, bloomRadius: 0.4 };
  }

  private title(f: Frame, out: THREE.WebGLRenderTarget) {
    const top = SAFE.top + PT(30), foot = READ_FOOT - PT(30);
    // (the band whose light is lowest across its width: type stands in the veil's dark, never on its core)
    const band = (y: number) => [0.2, 0.35, 0.5, 0.65, 0.8].reduce((s, k) => s + this.veil.lumaAt(W * k, y), 0);
    this.y ??= band(top + PT(10)) <= band(foot - PT(10)) ? top + PT(10) : foot - PT(10);
    const k = clamp((f.t - this.at) / 0.7), L = this.type, tl = L.at(f);
    if (L.stale([tl, Math.round(k * 60)])) {
      const c = L.ctx, size = PT(34), e = ease.outCubic(k);
      L.clear();
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.globalAlpha = e;
      // (each line shrinks to stand inside the frame's 40 px margins, never past its edge)
      const setIn = (family: string, px: number, text: string) => { c.font = font(family, px); const w = c.measureText(text).width; if (w > W - 80) c.font = font(family, (px * (W - 80)) / w); };
      const title = String(this.P.title ?? 'Light, shaped');
      setIn(TYPE.key, size, title); c.fillStyle = HEX.bone;
      c.fillText(title, W / 2, this.y + (1 - e) * PT(6));
      if (this.P.line) { const line = String(this.P.line); setIn(TYPE.label, PT(13), line); c.fillText(line, W / 2, this.y + size * 0.75 + (1 - e) * PT(6)); }
      c.globalAlpha = 1;
      L.upload();
    }
    this.ctx.comp.draw(this.ctx.renderer, L.texture, out);
  }

  override dispose() { this.type.release(); this.veil.dispose(); }
}
