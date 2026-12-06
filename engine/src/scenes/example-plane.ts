// EXAMPLE (a starting point, not a look): TYPE SET INTO THE PHOTO'S OWN SURFACES (drawOnPlane). A real photo of a
// Commodore PET 2001 on its plinth against a concrete wall. The year rolls onto the wall behind it, set in the
// wall's plane through a 4-corner homography and multiplied into the concrete (its light, its stains and its grain
// come through every figure), the computer's cut-out standing in front of the first digit: the title behind the
// subject. Then the camera pushes in and across to the screen as one move, the wall's figure skewing and shrinking
// with it; the screen goes dark as if switched on, and its boot lines type on in the glass's own perspective,
// screen-blended (the glass's reflections stay) with scanlines, the free memory rolling up to its figure. The
// photo, the words and the corners only exercise the API: read your surface's four corners off your photo (in its
// source px, the surface's top-left first) and set your words into it.
// also: `applyHomography(m, [x, y])` (where a 3x3 homography takes a point: place a mark on a flattened or tilted plane)
// with: any kit, not only type, set into a surface: draw it into a `planeLayer(w, h)` (a phone, a chart, ink, a map, a
//   homing picture) and `drawOnPlane(r, out, layer.texture, quad)`; a whole render on a screen in footage: an `Inner`
//   scene's or a Stage's texture as `tex`; riding the surface through a clip: `quad = trackAt(track, ct).map((p) =>
//   toScreen(clip.at(ct), view, p))` (`loadTrack`), a lifted hand or subject drawn after it in front (`Matte`); a mark
//   at a point of the surface: `applyHomography(homography(layerCorners, quad), [x, y])`; its grain and light from the
//   photo (`mode`, `grain`).
// options: drawOnPlane {mode 'multiply' | ... (ink into a lit surface, or over it), opacity, grain (how much the
//   surface breaks each letter), t (the grain's frame clock)}.
// params: { image?: string (default 'media/pet.jpg'; its .cut.png beside it, from the lift gate),
//   wall?: [[x, y] x4] (the wall's corners, source px), screen?: [[x, y] x4] (the glass's corners),
//   year?: number (the wall's figure, default 1977), yearWord?: string (it rolls on it; default 0.5 s in),
//   lines?: string[] (the boot lines; default the PET's), free?: number (the figure in them, default 7167),
//   pushWord?: string (the camera leaves for the screen; default 2.6 s in) }
// Every word stays above y 1340: the factory captions the narration in y 1366..1496.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { loadImage, drawMedia, toScreen, type Media, type View, type Grade } from '../engine/media';
import { F, TYPE } from '../engine/type';
import { clamp, lerp, EASE } from '../engine/util';
import { W, H } from '../format';
import { planeLayer, drawPlane, drawOnPlane, drawFigure, rollValue, numParam, type Quad } from '../engine/graphics';

const GRADE: Grade = { contrast: 1.05, sat: 1.0 };
/** The wall right of the monitor (behind it), and the CRT's glass, in the photo's source px (2240 x 2160). */
const WALL: Quad = [[1000, 300], [2090, 333], [2090, 803], [1000, 792]];
const GLASS: Quad = [[232, 527], [826, 606], [829, 934], [266, 866]];
const BOOT = ['*** COMMODORE BASIC ***', '', '# BYTES FREE', '', 'READY.'];

export default class ExamplePlane extends Scene {
  private P = this.ctx.params;
  private photo!: Media;
  private cut!: Media;
  // the surfaces' own sheets, each in its own proportions
  private wall = planeLayer(1180, 480);
  private glass = planeLayer(840, 520);
  private dark = planeLayer(84, 52);
  private t0 = this.said(this.P.yearWord) ?? this.ctx.start + 0.5;
  private push = this.said(this.P.pushWord) ?? this.ctx.start + 2.6;

  override async init() {
    const img = String(this.P.image ?? 'media/pet.jpg');
    [this.photo, this.cut] = await Promise.all([loadImage(img), loadImage(img.replace(/\.[^./]+$/, '.cut.png'))]);
    // (the boot lines are set at 46 px on the 840 x 520 glass: more than 6 rows or 28 characters run off it)
    if (this.P.image && (this.P.wall === undefined || this.P.screen === undefined)) console.warn('example-plane: a custom image keeps the PET wall and screen quads: set wall and screen to the corners (px) of the new photo');
    const boot: unknown = this.P.lines;
    if (Array.isArray(boot) && (boot.length > 6 || boot.some((l) => String(l).length > 28))) console.warn(`example-plane: lines has ${boot.length} rows (the longest ${Math.max(0, ...boot.map((l) => String(l).length))} characters): the glass holds 6 rows of 28 characters, the rest runs off it`);
    // the switched-on glass: black, its corners and edges a touch lighter as a tube's are (drawn once)
    const c = this.dark.ctx, g = c.createRadialGradient(42, 26, 8, 42, 26, 52);
    g.addColorStop(0, 'rgba(8,10,9,1)'); g.addColorStop(1, 'rgba(40,44,42,1)');
    c.fillStyle = g; c.fillRect(0, 0, 84, 52);
    this.dark.upload();
  }

  /** The photo's framing at t: wide on the wall, then one move in and across to the screen (1.1 s on EASE.move), creeping on. */
  private view(t: number): View {
    const k = EASE.move(clamp((t - this.push) / 1.1)), creep = 0.012 * (t - this.ctx.start);
    const z = Math.exp(lerp(Math.log(1.0), Math.log(1.55), k)) * (1 + creep);
    // (a landscape frame sees a band of the photo's height: it frames the wall higher, so the year's top is in it)
    return { zoom: z, focus: [lerp(1540, 546, k), lerp(W > H ? 640 : 980, 742, k)], grade: GRADE };
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, tf = this.wall.at(f), v = this.view(f.t);
    const quad = (q: Quad) => q.map((p) => toScreen(this.photo, v, p)) as Quad;
    drawMedia(r, out, this.photo, v);

    // the wall: the year in a heavy grotesk, rolling on its word, multiplied into the concrete
    // (an omitted year is the default; null or blank is a rejected missing field, never a displayed year zero)
    // (a custom image keeps the sample year, boot lines and memory figure unless restated: say so)
    if (this.P.image && (this.P.year === undefined || this.P.free === undefined || this.P.lines === undefined)) console.warn('example-plane: a custom image keeps the sample year, PET boot lines and memory figure: set year, lines and free to the new machine\'s own');
    const year = numParam('example-plane', 'year', this.P.year) ?? 1977;
    if (this.wall.stale(this.wall.at(f))) drawPlane(this.wall, (c) => drawFigure(c, rollValue(tf, this.t0, year, { start: year - 77, dur: 1.2 }), { x: 590, y: 430, size: 520, family: TYPE.claim, align: 'center', on: 'bone', target: year }));
    drawOnPlane(r, out, this.wall.texture, quad((this.P.wall as Quad) ?? WALL), this.opts('drawOnPlane', { mode: 'multiply', opacity: 0.9, grain: 0.28, t: tf }));
    // the computer stands in front of it
    drawMedia(r, out, this.cut, v);

    // the screen: switched on as the camera arrives, its boot lines typed on, the free memory rolling up
    const on = this.push + 0.75;
    if (f.t >= on) {
      drawOnPlane(r, out, this.dark.texture, quad((this.P.screen as Quad) ?? GLASS), this.opts('drawOnPlane', { mode: 'multiply', opacity: clamp((f.t - on) / 0.12) * 0.92, grain: 0 }));
      if (this.glass.stale(this.glass.at(f))) drawPlane(this.glass, (c) => {
        const free = numParam('example-plane', 'free', this.P.free) ?? 7167, lines: string[] = this.P.lines ?? BOOT;
        c.font = `46px "${F.mono(500)}"`; c.fillStyle = '#E6FFE9'; c.textBaseline = 'alphabetic';
        let at = on + 0.2;
        lines.forEach((ln, i) => {
          const y = 92 + i * 66, shown = Math.max(0, Math.floor((tf - at) / 0.03));
          if (ln.includes('#')) {
            const n = rollValue(tf, at, free, { start: 0, dur: 1.1 });
            if (Number.isFinite(n)) c.fillText(ln.replace('#', String(Math.round(n))), 48, y);
            at += 1.2;
          } else { c.fillText(ln.slice(0, shown), 48, y); at += ln.length * 0.03 + 0.15; }
        });
        // the cursor, blinking at the foot (on for 0.27 s, off for 0.27 s)
        if (tf > at && Math.floor((tf - at) / 0.27) % 2 === 0) c.fillRect(48, 92 + lines.length * 66 - 40, 28, 44);
        // the tube's scanlines over the type
        c.globalCompositeOperation = 'destination-out'; c.fillStyle = 'rgba(0,0,0,0.38)';
        for (let y = 0; y < 520; y += 5) c.fillRect(0, y, 840, 2);
      });
      drawOnPlane(r, out, this.glass.texture, quad((this.P.screen as Quad) ?? GLASS), this.opts('drawOnPlane', { mode: 'screen', grain: 0.08, t: tf }));
    }
    // (a lit photo: a soft bloom on the phosphor only)
    return { bloom: 0.25, bloomThreshold: 0.9 };
  }
  override dispose() { for (const l of [this.wall, this.glass, this.dark]) l.texture.dispose(); }
}
