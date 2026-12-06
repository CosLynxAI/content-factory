// EXAMPLE (a starting point, not a look): THE CLOSE LOCKUP (graphics/closeLockup.ts), the film's last frame as a studio designs
// it, in the film's own faces, the brand's colour and its motion: the motif (the film's recurring object, or the brand's symbol as
// a huge cropped super-graphic) converges and lands on the music's hit; on it the symbol pops, the wordmark fades in, the close's
// line rises word by word through its mask with its key word in the key face and the accent, the rule draws; the footer lands a
// beat later; one accent full stop pops as the button, its own sound; and in the last half second it all leaves, back to the
// ground the replay's frame 0 follows (the seam). Pulse It, Pluto and PayBox close this way: the film's world carried into the
// brand, the line large and the signature small, then one last small sound.
// also: `closeLockup(c, t, {...})` draws no ground: it lands over the film's last moving picture (the hero footage still
//   running, a Stage, a map, the Board pulled out); symbol/wordmark as `{onDark, onLight}` pick the variant that
//   reads on `on`; beats puts the footer and the button on the music's own beats; `inset` keeps a platform's end
//   screen clear on a wide film; color and family set the brand's own type.
// params: { image?: string (the brand's symbol, a PNG or SVG in public/media), name: string (the wordmark: the brand's name,
//   set in the claim face; give `wordmark` for the logo picture instead), wordmark?: string (the logo picture),
//   tagline?: string (the close's line, the product's own words: set large), key?: string (its stressed word, default the last),
//   motif?: string (the film's recurring object or ground, a picture in public/media), address?: string (host and path, no
//   protocol), cta?: string (a verb phrase), on?: 'ink' | 'bone' (the ground: dark by default), t0?: number (seconds into the entry
//   the motif starts to converge, default 0.2), hit?: number (seconds into the entry of the music's last hit, where it lands:
//   default 0.9), seam?: boolean (default true: it leaves in the entry's last half second, back to the ground) }
// The lockup sits inside the platforms' safe zone and the grid's 3:4 crop, clear of the caption band (y 1366..1496 on 9:16): the
// voice has ended before it lands, so nothing is captioned over it.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { loadImage, type Media } from '../engine/media';
import { W, H } from '../format';
import { Cam2D, Ground, closeLockup, boolParam } from '../engine/graphics';

export default class ExampleCloseLockup extends Scene {
  // (the ground is the one the type is drawn for: a dark sheet under the light type of `on: 'ink'`, paper under the dark type of 'bone')
  private ground = new Ground({ kind: this.ctx.params.on === 'bone' ? 'paper' : 'black' });
  private layer = new Layer2D();
  private cam = new Cam2D([{ t: this.ctx.start, x: W / 2, y: H / 2, z: 1 }], { creep: 0.02 / Math.max(1, this.ctx.end - this.ctx.start) });
  private symbol: Media | null = null;
  private wordmark: Media | null = null;
  private motif: Media | null = null;

  override async init() {
    const P = this.ctx.params;
    // (the end card is the brand's name: a missing one is refused, never another brand's sample)
    if (typeof P.name !== 'string' || !P.name.trim()) throw new Error('example-closelockup: params.name is required (the brand wordmark)');
    const pic = async (url: unknown) => { try { return url ? await loadImage(String(url), { canvas: true }) : null; } catch (e) { console.warn(`example-closelockup: ${String(url)} could not be loaded (${(e as Error).message})`); return null; } };
    [this.symbol, this.wordmark, this.motif] = await Promise.all([pic(P.image), pic(P.wordmark), pic(P.motif)]);
  }

  override dispose() { this.ground.dispose(); this.layer.texture.dispose(); }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const P = this.ctx.params, r = this.ctx.renderer, on = P.on === 'bone' ? 'bone' : 'ink', s = this.ctx.start;
    this.ground.render(r, out, { t: f.t, cam: this.cam, light: [W / 2, (H * 820) / 1920, 1250] });
    const tf = this.layer.at(f);
    if (this.layer.stale(tf)) {
      this.layer.clear();
      closeLockup(this.layer.ctx, f.t, {
        symbol: this.symbol ?? undefined, wordmark: this.wordmark ?? String(P.name ?? 'Lumen'), motif: this.motif ?? undefined,
        tagline: P.tagline ? String(P.tagline) : undefined, key: P.key ? String(P.key) : undefined,
        address: P.address ? String(P.address) : undefined, cta: P.cta ? String(P.cta) : undefined,
        t0: s + Number(P.t0 ?? 0.2), hit: s + Number(P.hit ?? 0.9), end: (boolParam('example-closelockup', 'seam', P.seam) ?? true) ? this.ctx.end : undefined, on,
      });
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, out);
    return { ca: 0 };
  }
}
