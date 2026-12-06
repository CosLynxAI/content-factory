// EXAMPLE (a starting point, not a look): WORDS STUCK TO A SURFACE IN MOVING PICTURES (loadTrack + drawOnPlane). The
// lift gate tracked a flat surface through the clip (node <factory>/lib/util/liftguard.js public/media/<frames>/
// --track "x,y x,y x,y x,y": a laptop's or a phone's screen, a sign, a page, a wall, a box's side, in web footage or
// in another kit's own render cut into frames). The clip plays; on its word the words land on that surface and ride
// it in its own perspective as the thing or the camera moves: 'screen' lights them up on a dark glass (the glass's
// reflections stay), 'multiply' inks them into a lit surface, 'normal' sticks a card on it (a sticker, a label).
// Given a matte of what stands in front of the surface (a hand, a head: the lift gate on the same clip), it covers
// the words. The words, the surface and the landing are all choices: a figure rolling up on a sign, a page's
// headline rewritten, a phone's screen showing the app the line names.
// with: any kit on the tracked surface: `drawOnPlane(r, out, tex, quad)` takes any layer's texture (a chart, a sticker, a
//   code window, a map) or a whole kit scene's (`Inner`, `targetMedia`); `planeLayer` and `drawPlane` a sheet at the
//   surface's proportions; `trackAt(track, ct, loop)`; a `Matte` drawn after it stands in front; one point ridden instead:
//   `ride` with `loadFollow`
// params: { clip: 'media/<frames dir>', track?: 'media/<clip>.<name>' (its track; default the clip's), text: string
//   (the words; '\n' between lines), word?: string (they land on it; default 0.5 s in), mode?: 'screen' (default) |
//   'multiply' | 'normal', card?: string (a palette role or colour under the words, 'normal' mode; default the accent),
//   matte?: 'media/<clip>.<name>' (what stands in front), focus?: [x, y], zoom?: number, fit?: 'cover' | 'contain'
//   (the whole shot: a wide clip kept whole in a tall frame, the same shot soft and dark round it; default cover when
//   the clip and the frame are both tall or both wide) }
// The surface's sheet takes its first frame's proportions; the frame is laid out from W and H.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { clearRT } from '../engine/gl';
import { Footage, Matte, drawMedia, bandViews, toScreen, type View, type Grade } from '../engine/media';
import { TYPE, fitSize } from '../engine/type';
import { HEX, LIN } from '../engine/palette';
import { clamp, EASE } from '../engine/util';
import { W, H } from '../format';
import { planeLayer, drawPlane, drawOnPlane, loadTrack, trackAt, type Track, type Quad } from '../engine/graphics';
import type { Layer2D } from '../engine/gl';

const GRADE: Grade = { contrast: 1.05, sat: 1.0 };
/** The least a surface's text is fitted to (px on its sheet): below it the words are specks once the surface is in perspective. */
const MIN_SIZE = 60;

export default class ExampleTrack extends Scene {
  private P = this.ctx.params;
  private clip!: Footage;
  private track!: Track;
  private front: Matte | null = null;
  private sheet!: Layer2D;
  private sw = 1200;
  private sh = 750;
  private t0 = this.said(this.P.word) ?? this.ctx.start + 0.5;
  private warned = false;

  override async init() {
    const clip = String(this.P.clip);
    [this.clip, this.track] = await Promise.all([Footage.load(clip), loadTrack(String(this.P.track ?? clip))]);
    // (a track written for another clip would carry the words on a surface this clip does not have)
    const span = this.track.frames.length / this.track.fps;
    if (!(Math.abs(span - this.clip.seconds) <= 2 / Math.min(this.track.fps, this.clip.fps))) throw new Error(`example-track: the track holds ${this.track.frames.length} frames at ${this.track.fps} fps (${span.toFixed(2)} s) but the clip ${JSON.stringify(clip.slice(0, 60))} runs ${this.clip.seconds.toFixed(2)} s: it is another clip's track (set track to this clip's own)`);
    if (this.P.matte) this.front = await Matte.load(String(this.P.matte));
    // the surface's own proportions, from its first frame's sides
    const [a, b, c, d] = this.track.frames[0]!.quad, len = (p: number[], q: number[]) => Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!);
    this.sh = Math.round((this.sw * (len(a, d) + len(b, c))) / Math.max(1, len(a, b) + len(d, c)));
    this.sheet = planeLayer(this.sw, this.sh);
  }

  override async prepare(t: number) {
    const ct = t - this.ctx.start;
    await Promise.all([this.clip.prepare(ct), ...(this.front ? [this.front.prepare(ct)] : [])]);
  }
  override release() { this.clip.release(); this.front?.release(); }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, ct = f.lpt, tf = this.sheet.at(f);
    const m = this.clip.at(ct);
    const v: View = { zoom: Number(this.P.zoom ?? 1), fit: (this.P.fit ?? (m.w > m.h === W > H ? 'cover' : 'contain')) as 'cover' | 'contain', ...(this.P.focus ? { focus: this.P.focus as [number, number] } : {}), grade: GRADE };
    clearRT(r, out, LIN.ink);
    // a whole wide shot in a tall frame: the same shot, soft and dark, fills round it (band()'s backdrop)
    if (v.fit === 'contain') drawMedia(r, out, m, bandViews(m, { grade: GRADE })[0]);
    drawMedia(r, out, m, v);
    const mode = (this.P.mode ?? 'screen') as 'screen' | 'multiply' | 'normal';
    const k = clamp((tf - this.t0) / 0.5);
    if (k > 0) {
      if (this.sheet.stale(this.sheet.at(f))) drawPlane(this.sheet, (c) => {
        const lines = String(this.P.text ?? '').split('\n').filter(Boolean), pad = this.sw * 0.08;
        const size = Math.min(...lines.map((l) => fitSize(l.toUpperCase(), TYPE.claim, this.sw - 2 * pad, (this.sh - 2 * pad) / Math.max(1, lines.length) / 1.05)));
        if (size < MIN_SIZE && !this.warned) { this.warned = true; console.warn(`example-track: the text is fitted to ${Math.round(size)} px on the ${this.sw} px surface, under the ${MIN_SIZE} px a phone reads: ${lines.length} lines of up to ${Math.max(...lines.map((l) => l.length))} characters are too much for the surface: fewer or shorter lines`); }
        // the landing: a pop on the surface's own sheet, so it lands in the surface's perspective
        const s = EASE.pop(k);
        c.translate(this.sw / 2, this.sh / 2); c.scale(s, s); c.translate(-this.sw / 2, -this.sh / 2);
        if (mode === 'normal') {
          c.fillStyle = HEX[(this.P.card as keyof typeof HEX) ?? 'signal'] ?? String(this.P.card);
          c.beginPath(); c.roundRect(pad * 0.5, pad * 0.5, this.sw - pad, this.sh - pad, this.sh * 0.08); c.fill();
        }
        c.font = `${size}px "${TYPE.claim}"`; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillStyle = mode === 'multiply' ? HEX.ink : mode === 'normal' ? HEX.ink : '#F4FFF6';
        const lh = size * 1.05, y0 = this.sh / 2 - ((lines.length - 1) * lh) / 2;
        lines.forEach((l, i) => {
          // each line typed on in turn, a line every 0.18 s
          const n = Math.floor(clamp((tf - this.t0 - i * 0.18) / 0.3) * l.length);
          c.fillText(l.toUpperCase().slice(0, n), this.sw / 2, y0 + i * lh);
        });
      });
      const quad = trackAt(this.track, ct).map((p) => toScreen(m, v, p)) as Quad;
      drawOnPlane(r, out, this.sheet.texture, quad, { mode, grain: mode === 'multiply' ? 0.2 : mode === 'screen' ? 0.05 : 0, t: tf });
    }
    // what stands in front of the surface covers the words
    if (this.front) drawMedia(r, out, m, { ...v, clip: { matte: this.front.at(ct) } });
    return { bloom: mode === 'screen' ? 0.3 : 0, bloomThreshold: 0.85 };
  }
  override dispose() { this.sheet.texture.dispose(); }
}
