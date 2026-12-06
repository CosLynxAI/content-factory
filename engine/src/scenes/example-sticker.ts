// EXAMPLE (a starting point, not a look): STICKER ICONS OVER ANY PHOTO OR CLIP, OR ON THEIR OWN (graphics/sticker.ts), animated isometric slab stickers: a bold ink
// outline, a slab side cast one way, flat fills with one highlight, each layer acting on its own rig. A sticker, and a
// plain logo, is drawn at a place each frame, so it moves anywhere. Each `show` is one use:
//   'wall' (default)  an icon wall: the brand's logo die-cut as a sticker pops in and wobbles, then six icons cascade in
//                     from the middle (pop, overshoot, settle) and each acts its verb once: the padlock's shackle swings
//                     open and slams, the coins drop onto the stack, the bell rings about its loop, the heart beats
//                     twice, the plane flies in on its arc, the toggle throws and turns green; then all rest.
//   'travel'          tossed in: the logo sticker thrown up from below the frame on an arc, tumbling, and settling past
//                     its mark; four icons tossed in from both sides, spinning, arriving at speed and hopping to rest;
//                     the plane swooping in on a keyed path, nose along its heading, overshooting and settling; then
//                     each acts its verb (flight() in engine/util: keyed stops, arcs, spin, hop, act's settle).
//   'ride'            on real footage: on its word an icon sticker pops onto a point the lift gate followed through the
//                     clip and the brand's logo, plain as supplied, pops in beside it; both ride the point as the thing
//                     moves, turning and growing with it as it turns or comes nearer (loadFollow + sticker's `track`;
//                     the plain logo drawn inside ride()).
//   'cover'           the cut: the brand's logo as a huge slab sticker whips across the lens and hides the cut from the
//                     beat before, then this beat's wall cascades in (the sticker drawn once on a Layer2D of its own,
//                     carried by pass() in engine/seams.ts).
// Each icon is made a different way, so a film sees them all: primitives (padlock, bell, toggle, coins with a $ glyph set
// in the film's claim face), the film's own path (heart) and a Lucide icon by name (send). Invent the film's own icons
// the same way: what the line is about, acting its verb on the word. Never a wall of icons as decoration under a line
// that names none of them; never the same preset on every icon (the verb picks it).
// also: `stickerStar(cx, cy, r, inner, n, round)` (a star as a rounded polygon whose convex corners crease the slab: a badge, a
// rating, a reward); a sticker in perspective on a tracked surface: draw it on a planeLayer with drawPlane, then
// drawOnPlane onto trackAt's quad (example-track); in a 3D Stage: its Layer2D's texture on a MediaPlane, or its place
// from a world point's .project(cam); a sticker (or a logo, a wall) as an overlay file with real transparency: its entry
// with ground: 'none', then: bun scripts/render.ts video --alpha --samples 8 --out out/sticker.mov (ProRes 4444; .webm is
// VP9 with alpha), for an editor, the factory's mix or a HyperFrames beat to composite over any footage
// options: sticker(c, t, o): `x`, `y` (its centre, px), `size` (px across its 100 units); one source: `layers`
//   (StickerLayer: `shapes`, `image`, `pivot`, `rig`, `flat`, `at`, `scale`), `shape` (path data in units, or StickerShape:
//   `d`, `fill`, `side`, `on`, `depth`, `tube`, `shine`, `line`, `evenodd`), `svg` (path data in `box` [x, y, w, h], default
//   Lucide's 24 grid; `parts` override each path), `icon` (any Lucide name), `glyph` (a $, a figure, a short word, set in
//   `family`: any type library face) or `image` (a logo die-cut with a white `border`, units); `fill` (a palette role or
//   hex), `palette` (roles over stickerPalette()), `slab` (0 flat, 1 the house slab, 2 a block), `outline` (units), `view`
//   ('right', 'left', 'front', 'flat'), `rig` (moves over its layers' own), `turn` (degrees at rest), `shine`, `track`
//   (rides a followed point). movePose(move, t) is a preset's pose at t, at rest (REST, exported as STICKER_REST) from
//   at + dur on: any other kit's part can borrow a sticker's pop or ring; stickerLayers(o) returns a source's layers to
//   edit before drawing.
// params: { show?: 'wall' | 'travel' | 'ride' | 'cover', logo?: string (the brand's mark, a PNG or SVG in public/media,
//   die-cut and never redrawn; none: no logo sticker), photo?: 'media/<a picture>' (wall: under the wall: the stickers sit
//   over it with their own alpha), mode?: 'grid' | 'scatter' (wall: the wall's layout, default grid), t0?: number
//   (seconds into the entry the logo pops, default 0.3), act?: number (seconds into the entry the icons act, default
//   1.5; travel 2.4), slab?: number (default 1), outline?: number (units, default 1.6), clip?: 'media/<frames dir>'
//   (ride), read?: 'media/<clip>.<name>' (ride: its follow; default the clip's), word?: string (ride: they land on it;
//   default 0.4 s in), icon?: string (ride: the Lucide icon on the point, default 'star'), to?: [dx, dy]
//   (ride: where the logo sits from the point, screen px; default up and right), angle?: number (cover: the way the
//   sticker travels, radians, y down; default -0.3), roll?: number (cover: its roll, radians; default -0.25) }
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D, clearRT } from '../engine/gl';
import { loadImage, mediaCanvas, drawMedia, Footage, loadFollow, followAt, toScreen, rgbUnder, ride, type Media, type Follow, type Ride } from '../engine/media';
import { seamInto, inSeam, pass } from '../engine/seams';
import { flight, EASE, clamp } from '../engine/util';
import { LIN, css } from '../engine/palette';
import { W, H, SAFE, K } from '../format';
import { Cam2D, Ground, castShadow, sticker, stickerWall, stickerRect, stickerPill, stickerEllipse, stickerSpark, stickerText, stickerRing, type StickerOpts, type Move } from '../engine/graphics';
import type { IconName } from '../engine/graphics/lucide';

const HEART = 'M0 31C-12 22 -42 4 -42 -15C-42 -29 -31 -37 -20 -37C-10 -37 -4 -31 0 -24C4 -31 10 -37 20 -37C31 -37 42 -29 42 -15C42 4 12 22 0 31Z';
const BELL = 'M-28 14C-28 -10 -20 -31 0 -31C20 -31 28 -10 28 14C33 17 38 20 39 24L-39 24C-38 20 -33 17 -28 14Z';
const KEYHOLE = stickerEllipse(0, 2, 6.5) + 'M-3.5 5L3.5 5L5 17L-5 17Z';
const rigs = (r: Move | Move[] | undefined) => (r ? (Array.isArray(r) ? r : [r]) : []);

/** The six icons, each `act` seconds into the beat doing its verb (the entry pop is the wall's). */
function icons(act: number): Omit<StickerOpts, 'x' | 'y' | 'size'>[] {
  return [
    { layers: [ // padlock: the shackle behind the body, hinged at its right leg, popped up and slammed
      { pivot: [19, -6], rig: { preset: 'hinge', at: act, by: [0, -12] }, shapes: [{ d: 'M-19 -4V-24A19 19 0 0 1 19 -24V-4', tube: 9, fill: 'grey', depth: 0.7 }] },
      { shapes: [{ d: stickerRect(-33, -10, 66, 50, 8), fill: 'main', depth: 1, shine: true }, { d: stickerEllipse(0, 9, 11, 13), fill: 'white', depth: 0.25 }, { d: KEYHOLE, fill: 'ink', line: false }] },
    ] },
    { layers: [0, 1, 2].map((i) => ({ // coins: the top two drop onto the first, one after the other
      at: [0, 18 - i * 15] as [number, number], rig: i ? { preset: 'stack', at: act + 0.12 * (i - 1), by: [0, 60] } as Move : undefined,
      shapes: [{ d: stickerEllipse(0, 0, 36, 25), fill: 'gold' as const, depth: 0.7 }, ...(i === 2 ? [{ d: stickerEllipse(0, 0, 27, 18) }, { d: stickerText('$', 0, 0, 24), fill: 'deep' as const, line: false as const }] : [])],
    })) },
    { rig: { preset: 'ring', at: act, pivot: [0, -40] }, layers: [ // bell: the clapper swings late behind the dome
      { pivot: [0, 18], rig: { preset: 'ring', at: act + 0.08, amp: -1.2 }, shapes: [{ d: stickerEllipse(0, 31, 8), fill: 'hot', depth: 0.7 }] },
      { shapes: [{ d: BELL, fill: 'gold', depth: 1, shine: true }, { d: stickerPill(-42, 21, 84, 11), fill: 'gold', depth: 0.6 }, { d: stickerRing(0, -37, 7, 3), fill: 'gold', depth: 0.5, evenodd: true }] },
    ] },
    { layers: [
      { rig: [{ preset: 'pulse', at: act }, { preset: 'pulse', at: act + 0.75, amp: 0.8 }], shapes: [{ d: HEART, fill: 'hot', depth: 1, shine: true }] },
      { flat: true, rig: { preset: 'pop', at: act + 0.15, pivot: [33, -33] }, shapes: [{ d: stickerSpark(33, -33, 10), fill: 'white' }] },
    ] },
    { icon: 'send', fill: 'white', rig: { preset: 'fly', at: act } },
    { layers: [ // toggle: the track turns green as the knob throws
      { rig: { preset: 'toggle', at: act, by: [0, 0] }, shapes: [{ d: stickerPill(-40, -19, 80, 38), fill: 'grey', on: 'ok', depth: 1 }] },
      { rig: { preset: 'toggle', at: act, by: [42, 0] }, shapes: [{ d: stickerEllipse(-21, 0, 14), fill: 'white', depth: 0.8 }] },
    ] },
  ];
}

export default class ExampleSticker extends Scene {
  private P = this.ctx.params;
  private show = (['travel', 'ride', 'cover'].includes(String(this.P.show)) ? this.P.show : 'wall') as 'wall' | 'travel' | 'ride' | 'cover';
  private ground = new Ground({ kind: 'dots' });
  private layer = new Layer2D();
  private cam = new Cam2D([{ t: this.ctx.start, x: W / 2, y: H / 2, z: 1 }], { creep: 0.02 / Math.max(1, this.ctx.end - this.ctx.start) });
  private logo: HTMLCanvasElement | null = null;
  private photo: Media | null = null;
  private clip: Footage | null = null;
  private follow: Follow | null = null;
  /** cover: the sticker that crosses the lens, drawn once at rest on a layer its own size. */
  private card: Layer2D | null = null;

  override async init() {
    const P = this.P;
    // (a supplied picture that cannot be read is an input error: the bell and the dotted ground would stand in for the subject)
    try { if (P.logo) this.logo = mediaCanvas(await loadImage(String(P.logo), { canvas: true })); } catch (e) { throw new Error(`example-sticker: logo ${JSON.stringify(String(P.logo).slice(0, 80))} could not be loaded (${(e as Error).message}): supply a readable picture`); }
    try { if (P.photo) this.photo = await loadImage(String(P.photo)); } catch (e) { throw new Error(`example-sticker: photo ${JSON.stringify(String(P.photo).slice(0, 80))} could not be loaded (${(e as Error).message}): supply a readable picture`); }
    if (this.show === 'ride') {
      const clip = String(P.clip);
      [this.clip, this.follow] = await Promise.all([Footage.load(clip), loadFollow(String(P.read ?? clip))]);
    }
  }

  override async prepare(t: number) { await this.clip?.prepare(t - this.ctx.start); }
  override release() { this.clip?.release(); }
  override dispose() { this.ground.dispose(); this.layer.texture.dispose(); this.card?.texture.dispose(); }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer;
    if (this.show === 'ride') return this.riding(f, out);
    // cover: this beat is drawn into the seam's target, then the sticker carries the cut over both pictures
    const to = this.show === 'cover' ? seamInto(f, out) : out;
    // (the photo held still: a push would move every pixel and buy the whole frame the most motion-blur sub-frames)
    if (this.photo) drawMedia(r, to, this.photo, { fit: 'cover' });
    else this.ground.render(r, to, { t: f.t, cam: this.cam, light: [W / 2, H * 0.4, 1250] });
    const tf = this.layer.at(f);
    if (this.layer.stale(tf)) {
      this.layer.clear();
      if (this.show === 'travel') this.tossed(this.layer.ctx, tf); else this.wall(this.layer.ctx, tf);
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, to);
    if (this.show === 'cover' && inSeam(f)) pass(r, f, out, { layer: this.cover(), scale: 1.25, angle: Number(this.P.angle ?? -0.3), roll: Number(this.P.roll ?? -0.25) });
    return { ca: 0 };
  }

  private look() { return { slab: Number(this.P.slab ?? 1), outline: Number(this.P.outline ?? 1.6) }; }

  /** The icon wall under the logo, cascading in from the middle, each icon acting its verb. */
  private wall(c: CanvasRenderingContext2D, t: number) {
    const P = this.P, s = this.ctx.start, t0 = s + Number(P.t0 ?? 0.3), act = s + Number(P.act ?? 1.5), wide = W > H, look = this.look();
    // the logo above the wall (9:16) or left of it (16:9)
    // (the wall is picture, not words: it runs on under the caption band, which the factory's captions read over)
    const top = SAFE.top + 10 * K, foot = wide ? H - SAFE.top : SAFE.bottom + 200 * K;
    const logoBox: [number, number, number, number] = wide ? [SAFE.left, top, (W - SAFE.left * 2) * 0.36, foot - top] : [SAFE.left, top, SAFE.right - SAFE.left, (foot - top) * 0.27];
    const wall: [number, number, number, number] = wide ? [logoBox[0] + logoBox[2], top, W - SAFE.left - logoBox[0] - logoBox[2], foot - top] : [SAFE.left, top + logoBox[3], SAFE.right - SAFE.left, foot - top - logoBox[3]];
    if (this.logo) {
      const size = Math.min(logoBox[2], logoBox[3]) * 0.92;
      sticker(c, t, this.opts('sticker', { x: logoBox[0] + logoBox[2] / 2, y: logoBox[1] + logoBox[3] / 2, size, image: this.logo, rig: [{ preset: 'pop', at: t0 }, { preset: 'wobble', at: t0 + 0.55, amp: 0.7 }], ...look }));
    }
    const set = icons(act);
    for (const slot of stickerWall(set.length, wall, { mode: P.mode === 'scatter' ? 'scatter' : 'grid', cols: wide ? 3 : 2, t0: t0 + 0.35, stagger: 0.08, fill: 0.92 })) {
      const ic = set[slot.i]!;
      sticker(c, t, this.opts('sticker', { ...ic, x: slot.x, y: slot.y, size: slot.size, ...look, rig: [{ preset: 'pop', at: slot.at } as Move, ...rigs(ic.rig)] }));
    }
  }

  /** Tossed in: the logo thrown up from below and settling, four icons tossed from the sides hopping to rest, the plane swooping in. */
  private tossed(c: CanvasRenderingContext2D, t: number) {
    const P = this.P, s = this.ctx.start, t0 = s + Number(P.t0 ?? 0.3), act = s + Number(P.act ?? 2.4), wide = W > H, look = this.look();
    const m = Math.min(W, H), set = icons(act);
    // the logo (or the bell): thrown up from below the frame, rising past its mark and falling back onto it, a turn and a half of tumble
    const hero: Omit<StickerOpts, 'x' | 'y' | 'size'> = this.logo ? { image: this.logo } : set[2]!, hs = m * (wide ? 0.42 : 0.4);
    const home: [number, number] = wide ? [W * 0.26, H * 0.5] : [W * 0.5, H * 0.27];
    const h = flight(t, [{ t: t0, at: [home[0] - W * 0.22, H + hs * 0.7] }, { t: t0 + 0.85, at: home, bend: -0.12, spin: 540 }], { act: { over: 0.14, settle: 0.45 } });
    if (t >= t0) sticker(c, t, this.opts('sticker', { ...hero, x: h.x, y: h.y, size: hs, turn: h.rot, ...look, rig: [...rigs(hero.rig), { preset: 'wobble', at: t0 + 0.8, amp: 0.6 }] }));
    // four icons and the plane in the wall's slots, the icons tossed from the side they land nearest
    const box: [number, number, number, number] = wide ? [W * 0.46, H * 0.16, W * 0.48, H * 0.7] : [W * 0.1, H * 0.43, W * 0.8, H * 0.36];
    const slots = stickerWall(5, box, { mode: 'scatter', cols: wide ? 3 : 2, seed: 11, fill: 0.9 });
    const pick = [0, 1, 3, 5, 4];
    slots.forEach((slot, k) => {
      const ic = set[pick[k]!]!, at0 = t0 + 0.45 + k * 0.13;
      if (t < at0) return;
      if (pick[k] === 4) {
        // the plane: in from off the right on a keyed swoop, its nose along its heading, overshooting and settling level
        const p = flight(t, [{ t: at0 + 0.2, at: [W + slot.size, H * 0.18] }, { t: at0 + 0.75, at: [W * 0.3, H * (wide ? 0.3 : 0.38)], bend: -0.35 }, { t: at0 + 1.3, at: [slot.x, slot.y], bend: 0.45 }], { act: { over: 0.12, settle: 0.35 } });
        const lean = (p.heading * 180) / Math.PI + 45, still = clamp((t - at0 - 1.3) / 0.35);
        sticker(c, t, this.opts('sticker', { icon: ic.icon as IconName, fill: ic.fill, x: p.x, y: p.y, size: slot.size, turn: lean * (1 - EASE.enter(still)), ...look }));
        return;
      }
      const left = slot.x < W / 2, from: [number, number] = [left ? -slot.size : W + slot.size, slot.y + H * 0.22];
      const p = flight(t, [{ t: at0, at: from }, { t: at0 + 0.55, at: [slot.x, slot.y], bend: left ? 0.42 : -0.42, spin: (left ? 1 : -1) * (360 + 180 * (k % 2)), hop: slot.size * 0.28 }]);
      sticker(c, t, this.opts('sticker', { ...ic, x: p.x, y: p.y, size: slot.size, turn: p.rot, ...look }));
    });
  }

  /** The logo sticker crossing the lens: drawn once at rest, the size it crosses at, so its edge stays sharp. */
  private cover() {
    if (!this.card) {
      const n = 1400;
      this.card = new Layer2D(n, n, 1, { still: true });
      sticker(this.card.ctx, 1e6, this.opts('sticker', { ...(this.logo ? { image: this.logo } : icons(0)[2]!), x: n / 2, y: n / 2, size: n * 0.86, ...this.look() }));
      this.card.upload();
    }
    return { tex: this.card.texture, w: this.card.w, h: this.card.h };
  }

  /** On footage: an icon sticker pops onto the followed point and the plain logo beside it, both riding it. */
  private riding(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, P = this.P, ct = f.lpt, m = this.clip!.at(ct), v = { grade: { contrast: 1.06, sat: 1.02 } };
    clearRT(r, out, LIN.ink);
    drawMedia(r, out, m, v);
    const tr = this.follow!, tf = this.layer.at(f), at = toScreen(m, v, followAt(tr, tr.at)), track: Ride = { follow: tr, m, view: v, ct };
    const t0 = this.said(P.word) ?? this.ctx.start + 0.4, [dx, dy] = (P.to as [number, number]) ?? [W * 0.2, -H * 0.12], size = 210 * K;
    if (this.layer.stale(tf)) {
      const c = this.layer.ctx;
      this.layer.clear();
      // the sticker stuck on the point, its face over it (the slab falls below)
      sticker(c, tf, this.opts('sticker', { icon: (P.icon ?? 'star') as IconName, fill: 'gold', x: at[0], y: at[1] - size * 0.06, size, track, ...this.look(), rig: [{ preset: 'pop', at: t0 }, { preset: 'wobble', at: t0 + 0.5, amp: 0.5 }] }));
      if (this.logo) ride(c, track, () => {
        // the logo as supplied: no cut, no slab, only a soft shadow on the picture; popped in on the same overshoot
        const k = clamp((tf - t0 - 0.2) / 0.45), s = 1.9 * size * EASE.pop(k), lg = this.logo!;
        if (k <= 0) return;
        c.save(); c.translate(at[0] + dx, at[1] + dy); c.rotate(((1 - k) * -12 * Math.PI) / 180);
        // (held a little off the picture: its shadow the shade of the footage it lands on, along the shot's light: PIC-S2)
        const lin = rgbUnder(m, v, [at[0] + dx - s / 2, at[1] + dy - s / 2, at[0] + dx + s / 2, at[1] + dy + s / 2]);
        const draw = () => c.drawImage(lg, -s / 2, (-s * lg.height) / lg.width / 2, s, (s * lg.height) / lg.width);
        castShadow(c, draw, { height: 1, ...(lin ? { on: css(lin) } : {}) });
        draw();
        c.restore();
      });
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, out);
  }
}
