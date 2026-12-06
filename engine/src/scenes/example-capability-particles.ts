// EXAMPLE (a starting point, not a look): PARTICLES ON THE GPU (engine/particles.ts): every particle a pure function of
// film time in the vertex shader, sprites from one atlas, closed-form forces, legs into forms. Three pictures by `show`:
//   'hands' (default)  a word assembles out of pixel blocks (blockText), its type stands as the blocks lift off and
//                      fly up into a real photo of two cupped hands set as a luminance dot screen (dotScreen: each dot
//                      its photo's light, the brand's ramp, the depth map's falloff, additive glow); the hands hold,
//                      breathing, then blow away through the curl flow as dust.
//   'sphere'           real pictures as thumbnails streaming in from a shell round the camera and landing as a sphere
//                      of faces (a Fibonacci sphere, the stagger from where each lands), a halo of light dots drawn to
//                      it, the camera orbiting: one thing made of many.
//   'burst'            a word's dots burst from one point under drag, gravity and the flow, with a spray of triangles
//                      fading over their life, then fly back on their legs and land as the word's blocks.
// Any picture or render is a dot screen: hand dotScreen any texture (a clip's, a 3D render target's, a capture's).
// Any form is a leg's slots: blockText, pixelSlots on any canvas (an SVG drawn into one, by 'light' for its luma),
// surfaceSamples on a mesh, swarmAt, swarmBars. Swarm (graphics/count.ts) is the counted-dots preset on the same core.
// with: `dotScreen(texture, o)` any texture as a dot screen: a clip's frame, another kit's layer (`layer.texture`), a
//   Stage's render; `blockText` any word as blocks; `emit` a burst from a point (a tracked one: `followAt`); in 2D over
//   footage or inside a Stage
// options: Particles' `space` ('2d' or '3d'), `sprite` (dot, square, tri, ring or real pictures), `round`, `blend` ('add': light),
//   `soft`, `forces` (gravity, drag, attract, curl, wander), `life`, `ink`, `accent`, `light`, `shimmer`, `trail`, `glow`,
//   `depthFade`, `opaque` (cards hide a sphere's far side); emit's `n`, `from` (a point, a box or points), `at`, `over`,
//   `dir`, `cone`, `speed`, `life`, `size`, `color`, `spin`, `sprites`, `seed`; dotScreen's `rect`, `pitch`, `angle`,
//   `max`, `gamma`, `levels`, `feather`, `ramp` (the brand's), `ink` (dark dots on light), `depth` and `depthAmt`,
//   `assemble` (the dots fly in from another form's slots), `scatter` (blown away on `wind`), `seed`.
// params: { show?: 'hands' | 'sphere' | 'burst', text?: string (the word the blocks or dots land as; default
//   'ATTENTION'), image?: string (hands: a cut-out PNG, its photo's light read as dots; default 'media/hands.cut.png'),
//   depth?: string (its depth map, near = white; default 'media/hands.depth.png'), images?: string[] (sphere: the
//   pictures; default the plates' own), pitch?: number (hands: the dot pitch px, default 7), wordAt?: number (s, the
//   word lands), handsAt?: number (s, the hands stand), blowAt?: number (s, they blow away) }
// The word sits over the caption band (y 1366..1496 on 9:16); the hands fill the frame's upper two thirds.
import * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D, clearRT } from '../engine/gl';
import { loadImage, mediaCanvas } from '../engine/media';
import { READ_FOOT } from '../engine/spoken';
import { Stage } from '../engine/stage';
import { LIN, rgba } from '../engine/palette';
import { F, font, layout } from '../engine/type';
import { clamp, hash, mulberry32, EASE, stagger } from '../engine/util';
import { Particles, blockText, dotScreen, emit, type ParticleSpec, type V3 } from '../engine/particles';
import { W, H, K } from '../format';
import { enumOf } from '../engine/graphics';

type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
/** The camera's first angle round the sphere (radians). */
const ORBIT0 = 0.35;
const PICS = ['media/word-phone.jpg', 'media/word-card.jpg', 'media/word-coin.png', 'media/word-servers.jpg', 'media/word-vault.jpg', 'media/word-cash.jpg', 'media/count-owner.jpg', 'media/cheetah.jpg', 'media/pet.jpg', 'media/tower-night.jpg', 'media/word-phone2.jpg', 'media/word-dollar.jpg'];

export default class ExampleCapabilityParticles extends Scene {
  private P = this.ctx.params;
  private show: 'hands' | 'sphere' | 'burst' = enumOf('example-capability-particles', 'show', this.P.show, ['hands', 'sphere', 'burst'] as const, 'hands');
  private word = String(this.P.text ?? 'ATTENTION').toUpperCase();
  private ground = new Layer2D(W, H, undefined, { still: true });
  private type = new Layer2D();
  private sets: Particles[] = [];
  private stage: Stage | null = null;
  private wordAt = Number(this.P.wordAt) || this.ctx.start + 1.2;
  private handsAt = Number(this.P.handsAt) || this.ctx.start + 3.4;
  private blowAt = Number(this.P.blowAt) || this.ctx.start + 5.6;
  private size = 0;
  private wordY = 0;

  override async init() {
    // (the word lands, the hands stand, then the dots blow away: an blow that starts first strands the sequence)
    if (this.show === 'hands') {
      if (!(this.wordAt < this.handsAt)) throw new Error(`particles: wordAt (${this.wordAt}) must be before handsAt (${this.handsAt}): the word lands before the hands stand`);
      if (!(this.handsAt + 0.9 <= this.blowAt)) throw new Error(`particles: blowAt (${this.blowAt}) must leave the 0.9 s assembly after handsAt (${this.handsAt}): the hands stand before the dots blow away`);
    }
    const s = this.ctx.start, ink = LIN.bone, accent = LIN.signal;
    // the word: as big as the frame's width takes it, standing over the caption band
    const family = F.grotesk(92, 800);
    this.size = Math.min(170 * K, (W * 0.84 * 170 * K) / layout(this.word, family, 170 * K).width);
    if (this.show === 'hands') {
      const pitch = Math.max(5, Number(this.P.pitch) || 7 * K), wide = W > H, side = wide ? H * 0.82 : Math.min(W * 0.94, H * 0.52), rect: [number, number, number, number] = [(W - side) / 2, (wide ? 0.44 : 0.34) * H - side / 2, side, side];
      // (under the hands on a tall frame; across the fingers on a wide one, as a title over its picture)
      this.wordY = Math.min(rect[1] + side + this.size * (wide ? -0.35 : 0.2), READ_FOOT - 40 * K);
      const blockPitch = Math.max(6, Math.round(this.size / 11));
      const slots = blockText(this.word, { family, size: this.size, pitch: blockPitch, at: [0, 0] });
      const wx = (W - (Math.max(...slots.map((p) => p[0])) - Math.min(...slots.map((p) => p[0])))) / 2 - Math.min(...slots.map((p) => p[0]));
      const blocks = slots.map(([x, y]): [number, number] => [x + wx, y + this.wordY - this.size]);
      const rnd = mulberry32(11), into = stagger(blocks, { from: 'start', span: 0.55 }), up = stagger(blocks, { from: 'center', span: 0.5 });
      const pic = await loadImage(String(this.P.image ?? 'media/hands.cut.png'));
      const dep = await loadImage(String(this.P.depth ?? 'media/hands.depth.png')).catch(() => null);
      // the blocks: in from the dust to the word, then up into the hands, going out as light as the dots arrive
      const spec = blocks.map(([x, y], i): ParticleSpec => {
        const tint = hash(i, 5) < 0.12 ? accent : ink;
        const look = { size: blockPitch * 0.96, color: tint };
        const handAt: V3 = [rect[0] + side * (0.2 + 0.6 * rnd()), rect[1] + side * (0.25 + 0.5 * rnd()), 0];
        return {
          p0: [W / 2 + (rnd() - 0.5) * W * 1.3, y + (rnd() - 0.5) * H * 0.5, 0], look: { ...look, alpha: 0.9 },
          legs: [
            { to: [x, y, 0], at: this.wordAt - 0.75 - 0.55 + into[i]!, dur: 0.75, curl: (rnd() - 0.5) * 0.4, ...look },
            { to: handAt, at: this.handsAt - 1.35 + up[i]!, dur: 0.85, curl: (rnd() - 0.5) * 0.6, ...look, fade: true },
          ],
        };
      });
      this.sets.push(new Particles(spec, this.opts('Particles', { sprite: 'square', blend: 'normal', trail: { dt: 1 / 30, alpha: 0.35, min: 4 } })));
      // the hands: the photo's light as dots, flown in from where the blocks went, blown off at the end
      // (the top stop past white: the brightest dots are light, and post blooms them a little)
      const ramp: RGB[] = [mix(LIN.ink, accent, 0.45), accent, mix(accent, ink, 0.6), ink.map((v) => v * 1.35) as RGB];
      this.sets.push(dotScreen(pic.tex, this.opts('dotScreen', {
        rect, pitch, ramp, gamma: 1.6, levels: [0.4, 0.95], max: 0.95, feather: 0.2, depth: dep?.tex ?? null, depthAmt: 0.45,
        assemble: { at: this.handsAt, from: blocks, spread: { from: [W / 2, rect[1] + side], span: 0.7 }, dur: 0.9, curl: 0.25 },
        scatter: { at: this.blowAt, wind: [W * 0.18, -H * 0.32, 0], spread: { from: 'start', span: 0.7 } },
      }), { blend: 'add', soft: 0.3, glow: 0.18, forces: { curl: { amp: 26 * K, scale: 0.006, speed: 0.35 } } }));
    } else if (this.show === 'sphere') {
      const all = Array.isArray(this.P.images) ? this.P.images : PICS;
      // (the sphere has 180 faces: pictures past that never appear, so they are not loaded)
      if (all.length > 180) console.warn(`particles sphere: ${all.length - 180} image(s) past the first 180 are left out (the sphere has 180 faces)`);
      const requested = all.slice(0, 180);
      const failed: string[] = [];
      const pics = await Promise.all(requested.map(async (u: string) => { try { return mediaCanvas(await loadImage(String(u), { canvas: true })); } catch { failed.push(String(u)); return null; } }));
      const atlas = pics.filter((c): c is HTMLCanvasElement => !!c);
      // (a missing picture must not silently rebalance the sphere: say which failed, and refuse an empty atlas)
      if (failed.length) console.warn(`particles sphere: ${failed.length} of ${requested.length} image(s) failed to load (${failed.join(", ")}): the sphere repeats the remaining pictures more often`);
      if (!atlas.length) throw new Error(`particles sphere: no image loaded of ${requested.length} requested (failed: ${failed.join(", ") || "none readable"}): supply at least one readable picture`);
      this.stage = new Stage({ fov: 34 });
      const n = 180, R = 1.3, golden = Math.PI * (3 - Math.sqrt(5)), rnd = mulberry32(5);
      const home: V3[] = Array.from({ length: n }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * golden; return [Math.cos(a) * r * R, y * R, Math.sin(a) * r * R]; });
      const land = stagger(home, { from: [0, R, 0], span: 1.1 });
      this.sets.push(new Particles(home.map((h, i): ParticleSpec => {
        // (each streams in from the far side of the set, never through the lens)
        const a = ORBIT0 + Math.PI + (rnd() - 0.5) * 3.2, e = (rnd() - 0.5) * 1.2, far = 14 + rnd() * 6;
        return { p0: [Math.sin(a) * far, e * far * 0.5, Math.cos(a) * far], sprite: i % atlas.length, look: { size: 0.3, color: [1, 1, 1] }, legs: [{ to: h, at: s + 0.3 + land[i]!, dur: 1.5, curl: 0.12, size: 0.3, color: [1, 1, 1] }] };
      }), this.opts('Particles', { space: '3d', sprite: atlas, round: true, blend: 'normal', opaque: true, depthFade: [14, 24], trail: { dt: 0.12, alpha: 0.5, ghosts: 3 } })));
      // the halo: light dots drawn in toward the sphere on the flow
      this.sets.push(new Particles(emit(this.opts('emit', { n: 800, seed: 4, from: [-5, -4, -5, 10, 8, 10], at: s, over: 0.6, speed: [0.2, 0.8], life: [8, 12], size: [0.015, 0.04], color: [mix(accent, ink, 0.4), accent] })),
        this.opts('Particles', { space: '3d', blend: 'add', soft: 0.8, glow: 0.8, depthFade: [10, 18], forces: { attract: [0, 0, 0, 0.6], curl: { amp: 0.9, scale: 0.5, speed: 0.25 } }, life: { fade: [0.1, 0.2] } })));
    } else {
      // (the word is the picture here: as wide as the frame takes it)
      this.size = Math.min(330 * K, (W * 0.84 * 330 * K) / layout(this.word, family, 330 * K).width);
      const slots = blockText(this.word, { family, size: this.size, pitch: Math.max(6, Math.round(this.size / 16)), at: [0, 0] });
      const minX = Math.min(...slots.map((p) => p[0])), maxX = Math.max(...slots.map((p) => p[0]));
      this.wordY = H * 0.5;
      const word = slots.map(([x, y]): V3 => [x + (W - (maxX - minX)) / 2 - minX, y + this.wordY - this.size * 0.75, 0]);
      const at: V3 = [W / 2, H * 0.52, 0], rnd = mulberry32(9), back = stagger(word, { from: 'center', span: 0.6 });
      const burst = s + 0.5;
      // the word's dots: one burst from a point, then home along their legs
      this.sets.push(new Particles(word.map((w, i): ParticleSpec => {
        const a = rnd() * Math.PI * 2, v = 250 + rnd() * 900;
        return { p0: at, v0: [Math.cos(a) * v * K, Math.sin(a) * v * K, 0], birth: burst, look: { size: 7 * K, color: mix(accent, ink, rnd() * 0.6) }, legs: [{ to: w, at: burst + 1.1 + back[i]!, dur: 0.9, curl: (rnd() - 0.5) * 0.6, size: Math.max(6, Math.round(this.size / 16)) * 0.9, color: ink }] };
      }), this.opts('Particles', { sprite: 'dot', blend: 'add', soft: 0.25, glow: 0.6, forces: { drag: 2.4, gravity: [0, 140 * K, 0], curl: { amp: 40 * K, scale: 0.008, speed: 0.4 } }, trail: { dt: 1 / 24, alpha: 0.5, min: 3 } })));
      // the spray: triangles fading and cooling over their life
      this.sets.push(new Particles(emit(this.opts('emit', { n: 900, seed: 2, from: at, at: burst, over: 0.08, speed: [500 * K, 2200 * K], life: [0.8, 1.9], size: [10 * K, 26 * K], color: [ink, mix(accent, ink, 0.5)], spin: [-6, 6] })),
        this.opts('Particles', { sprite: 'tri', blend: 'add', glow: 0.7, forces: { drag: 1.6, gravity: [0, 900 * K, 0] }, life: { size: [1, 0.25], fade: [0.02, 0.5], color: accent }, trail: { dt: 1 / 30, alpha: 0.4, min: 4 } })));
    }
  }

  override dispose() { this.ground.texture.dispose(); this.type.texture.dispose(); this.sets.forEach((p) => p.dispose()); this.stage?.dispose(); }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, t = f.t;
    if (this.ground.stale(0)) {
      // the ground: the brand's ink, a dome of its accent's light rising from the foot (lit from below, as a stage is)
      const c = this.ground.ctx;
      this.ground.clear(rgba('ink'));
      const g = c.createRadialGradient(W / 2, H * 1.08, 0, W / 2, H * 1.08, Math.max(W, H) * 0.75);
      g.addColorStop(0, rgba('signal', 0.55)); g.addColorStop(0.45, rgba('signal', 0.12)); g.addColorStop(1, rgba('signal', 0));
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      this.ground.upload();
    }
    this.ctx.comp.draw(r, this.ground.texture, out);
    if (this.stage) {
      // the camera orbits the sphere, easing in from wide
      const a = ORBIT0 + (t - this.ctx.start) * 0.32, d = 11 - 2.5 * EASE.cam(clamp((t - this.ctx.start) / 3));
      this.stage.look([Math.sin(a) * d, 1.1, Math.cos(a) * d], [0, 0, 0]);
      r.setRenderTarget(out); r.clearDepth();
      this.sets.forEach((p) => p.render(r, out, t, { cam: this.stage!.cam }));
    } else this.sets.forEach((p) => p.render(r, out, t));
    // the word's type, crisp, standing as its blocks lift off (hands) or as its dots land (burst)
    const tf = this.type.at(f), stand = this.show === 'hands' ? EASE.enter(clamp((tf - this.handsAt + 1.5) / 0.35)) * (1 - clamp((tf - this.blowAt - 0.4) / 0.6)) : 0;
    if (this.type.stale(stand)) {
      this.type.clear();
      if (stand > 0) {
        const c = this.type.ctx, family = F.grotesk(92, 800);
        c.font = font(family, this.size); c.fillStyle = rgba('bone', stand); c.textAlign = 'center'; c.textBaseline = 'alphabetic';
        c.fillText(this.word, W / 2, this.wordY);
      }
      this.type.upload();
    }
    this.ctx.comp.draw(r, this.type.texture, out);
    return { bloom: 0.3, bloomThreshold: 1.1 };
  }
}
