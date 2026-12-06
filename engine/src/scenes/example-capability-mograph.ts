// EXAMPLE (a starting point, not a look): CLONES AND EFFECTORS: MANY OF ONE THING, OR 2-9 REAL PICTURES (CAPTURES,
// PHOTOS) AS CARDS IN DEPTH, laid out by a rule and moved by fields (src/engine/mograph.ts, the MoGraph layer). Never placed by hand, every frame a pure function of t. Three pictures by `show`:
//   'field' (default)  InstancedField: rounded cubes in the channel's accent and its paper, ring by ring of concentric squares
//                      on a wire floor with node dots, rising out of the floor from the centre on buildWord (staggered by
//                      distance, a seeded hand in it), the camera orbiting down from high over it; on waveWord a ring
//                      travels out from the centre lifting each cube it passes and lighting it, as a pulse through a network.
//   'cards'            coverflow: the story's real pictures as cards in depth, the one in focus square-on and large, the
//                      others turned 45 degrees away and smaller (awesome-ai-motion's coverflow, MIT), the focus stepping
//                      card to card on focusWords, a lens's depth of field held on the card in focus.
//   'split'            splitTilt: two pictures landing from the wings in a book-open tilt, left then right, each named
//                      under it (HyperFrames' split-tilt-cards, Apache-2.0), then floating phase-opposed: a before and after.
// also: clone (layouts grid, radial, spiral, rings, spline, surface, ring, fan, stack), fields (sphere, plane, wave,
//   random, noise, step, audio, mul, max), Clones.effect / use / drop (a physics bake takes over: physics.ts), toInstanced,
//   toObjects, draw2D (Canvas2D tiles and glyphs, far ones first), orbitShots, Constellation
//   (example-capability-constellation), Ribbon (example-capability-ribbon)
// options: clone's `layout`, `n`, `pitch`, `cols`, `rows`, `layers`, `rings` and `gap`, `radius`, `spiral` ('phyllotaxis'
//   or 'arm' with `turns`), `arc` (a fan's angle), `points` (a spline's path), `geometry` (the mesh a surface layout
//   covers), `seed`, `source` (what each clone shows: a Media, a glyph, a logo, a kit's layer); InstancedField's `shape`,
//   `pattern`, `mats`, `n`, `pitch`, `fill`, `at`, `span` (the build's length), `gap`, `atlas` (cards and avatars from one
//   texture), `seed`.
// params: { show?: 'field' | 'cards' | 'split', buildWord?: string (the field rises on it; default 0.3 s in), waveWord?: string
//   (the pulse leaves the centre on it; default 2.6 s in), pattern?: 'rings' | 'grid' | 'spiral' | 'wave', shape?: 'cubes' |
//   'cards' | 'dots', rings?: number (the 'rings' pattern's ring count, default 9), count?: number (the other patterns' clone count, default 196), images?: string[] (cards and split: 'media/<file>', 3-9 for cards, 2 for split),
//   focusWords?: string[] (cards: the focus steps one card on each, in the order they are said: n - 3 steps from the second card), names?: [string, string] (split: under each card) }
// Every word stays above y 1340: the factory captions the narration in y 1366..1496.
import * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Stage, World, MediaPlane, DepthOfField } from '../engine/stage';
import { Shots } from '../engine/shots';
import { Layer2D, clearRT } from '../engine/gl';
import { Ground, enumOf, numParam } from '../engine/graphics';
import { loadImage, type Media } from '../engine/media';
import { LIN, HEX } from '../engine/palette';
import { TYPE, font } from '../engine/type';
import { clamp, EASE } from '../engine/util';
import { InstancedField, clone, coverflow, splitTilt, fields, orbitShots, type Clones } from '../engine/mograph';
import { logEnter } from '../engine/motionlog';
import { W, H } from '../format';

type Show = 'field' | 'cards' | 'split';
/** A card's width in world units: the one in focus a little over half the 9:16 frame's width from the camera at 7. */
const CARD = 1.2;
/** A split card's width: the pair side by side inside the 9:16 frame's width. */
const SPLIT = 0.82;
/** The camera's distance from the cards: nearer on a wide frame, where the height, not the width, holds them. */
const DIST = W > H ? 4.4 : 7;
/** Screen px a world unit at the cards' plane (a 30 degree lens). */
const PX = H / (2 * DIST * Math.tan(Math.PI / 12));
/** How far the split pair stands over the frame's middle (world units): its names over it keep above the caption band. */
const LIFT = 0.25;

export default class ExampleCapabilityMograph extends Scene {
  private P = this.ctx.params;
  private show: Show = enumOf('example-capability-mograph', 'show', this.P.show, ['field', 'cards', 'split'] as Show[], 'field');
  private st = new Stage({ fov: 30 });
  private w = new World(this.st, { light: 'studio', key: LIN.bone, fill: LIN.signal, rim: LIN.bone, shadowArea: 9, ao: 0.9 });
  private ground = new Ground({ kind: 'black' });
  private layer = new Layer2D();
  private build = this.said(this.P.buildWord) ?? this.ctx.start + 0.3;
  private pulse = this.said(this.P.waveWord) ?? this.ctx.start + 2.6;
  private field: InstancedField | null = null;
  private cam: Shots | null = null;
  private planes: MediaPlane[] = [];
  private cards: Clones<Media> | null = null;
  private focusAt: number[] = [];
  private dof: DepthOfField | null = null;
  private pics: Media[] = [];

  override async init() {
    const s = this.ctx.start, e = this.ctx.end;
    if (this.show === 'field') {
      const m = this.w.mats, pattern = this.P.pattern ?? 'rings';
      // (n is a ring count for 'rings' only; the other patterns count clones, their own default 196)
      const n = pattern === 'rings' ? numParam('example-capability-mograph', 'rings', this.P.rings, { min: 1, max: 64 }) ?? 9 : numParam('example-capability-mograph', 'count', this.P.count, { min: 1, max: 600 });
      this.field = new InstancedField(this.opts('InstancedField', {
        shape: this.P.shape ?? 'cubes', pattern, n, pitch: 1, at: this.build, span: 1.6,
        mats: [m.satin(LIN.signal, 0.32), m.satin(LIN.bone.map((v) => v * 1.05) as [number, number, number], 0.38)],
      }));
      // the pulse: a ring leaving the centre lifts each cube it crosses and lights it in the accent's hot core
      this.field.clones.effect(fields.wave([0, 0, 0], { t0: this.pulse, speed: 5.5, width: 1.3 }), { pos: [0, 0.9, 0], rot: [0, Math.PI / 2, 0], color: [1.7, 1.75, 1.9] });
      this.w.add(this.field.group);
      this.w.aim([0, 0, 0], [-6, 12, 5]);
      // the orbit: high over the field and down into it, a quarter turn through the build and the pulse
      this.cam = new Shots(orbitShots([0, 0, 0], { t0: s, t1: e, radius: [13, 24], height: [15, 22], from: -0.6, to: 0.25, fov: 30 }));
      return;
    }
    const files: string[] = Array.isArray(this.P.images) && this.P.images.length ? this.P.images.map(String) : ['media/bernina.jpg', 'media/cheetah.jpg', 'media/tokyo-1945.jpg', 'media/tower-day.jpg', 'media/usagov-passport.jpg', 'media/relay-app.png', 'media/thread.png'];
    const given = Array.isArray(this.P.images) ? this.P.images.length : 0;
    if (given && (this.show === 'split' ? given !== 2 : given < 3 || given > 9)) throw new Error(`example-capability-mograph: images has ${given}; ${this.show === 'split' ? 'split needs exactly 2' : 'cards need 3-9'}`);
    this.pics = await Promise.all((this.show === 'split' ? files.slice(0, 2) : files.slice(0, 9)).map((f) => loadImage(f)));
    const cw = this.show === 'split' ? SPLIT : CARD;
    // (each card a 4:5 window on its picture, centred: a screen keeps its own proportions, never squeezed to the card)
    this.planes = this.pics.map((m) => { const w = Math.min(m.w, m.h * 0.8), h = w / 0.8; return new MediaPlane(m, { width: cw, height: cw * 1.25, crop: [(m.w - w) / 2, 0, w, h], radius: 0.035, grade: { contrast: 1.05 } }); });
    for (const p of this.planes) this.st.scene.add(p.mesh);
    const y = this.show === 'split' ? -LIFT : 0;
    this.st.look([0, y, DIST], [0, y, 0]);
    if (this.show === 'cards') {
      const n = this.planes.length, words = Array.isArray(this.P.focusWords) ? this.P.focusWords.map(String) : [];
      // (the focus steps n - 3 times from the second card: a cue past that is unused, one not said falls back to a preset time, and cues said out of order jump a card)
      if (words.length > Math.max(0, n - 3)) console.warn(`example-capability-mograph: focusWords has ${words.length} cues; the focus steps ${Math.max(0, n - 3)} times over ${n} cards, the rest are unused`);
      let prev = -Infinity;
      words.slice(0, Math.max(0, n - 3)).forEach((w, k) => {
        const t = this.said(w);
        if (t === undefined) console.warn(`example-capability-mograph: focusWords[${k}] ${JSON.stringify(w)} is not said in this scene: the step falls back to a preset time`);
        else { if (t <= prev) console.warn(`example-capability-mograph: focusWords[${k}] ${JSON.stringify(w)} is said before focusWords[${k - 1}]: the focus would jump a card`); prev = t; }
      });
      // the focus starts on the second card and steps one card on each focus word (or every 1.1 s), power2.inOut as the source
      this.focusAt = Array.from({ length: Math.max(1, n - 2) }, (_, k) => (k ? this.said(words[k - 1]) ?? s + 0.6 + k * 1.1 : s));
      const at = this.focusAt, ease2 = (x: number) => (x < 0.5 ? 2 * x * x : 1 - 2 * (1 - x) * (1 - x));
      this.cards = coverflow(clone<Media>(this.opts('clone', { layout: 'stack', n, source: this.pics })), (t) => {
        let f = 1;
        for (let k = 1; k < at.length; k++) f += ease2(clamp((t - at[k]!) / 0.6));
        return f;
      }, CARD);
      at.slice(1).forEach((t0) => logEnter('cards', 'move', t0, t0 + 0.6));
      this.dof = new DepthOfField();
    } else {
      this.cards = splitTilt(clone<Media>(this.opts('clone', { layout: 'grid', cols: 2, n: 2, pitch: SPLIT * 1.1, source: this.pics })), s + 0.2, 3);
      logEnter('cards', 'build', s + 0.2, s + 1.5);
    }
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, t = f.t;
    if (this.show === 'field') {
      clearRT(r, out, LIN.ink);
      this.ground.render(r, out, { t });
      this.cam!.apply(this.st, f);
      this.field!.update(t);
      this.st.lines.clear();
      this.field!.floor(this.st.lines, t, { line: LIN.graphite.map((v) => v * 1.6) as [number, number, number], node: LIN.bone });
      this.st.render(r, out);
      logEnter('field', 'build', this.build, this.build + 2.2);
      return { bloom: 0.2, bloomThreshold: 1.3 };
    }
    this.ground.render(r, out, { t });
    this.cards!.toObjects(this.planes.map((p) => p.mesh), t);
    if (this.dof) {
      // (the lens on the card in focus: the turned ones behind it fall soft by their depth)
      const front = this.planes.reduce((a, b) => (b.mesh.position.z > a.mesh.position.z ? b : a));
      this.dof.render(r, this.st, out, { at: front.mesh.position.clone(), range: 0.9, maxBlur: 16, blades: 7 });
    } else this.st.render(r, out);
    if (this.show === 'split') this.names(f, out);
    return { bloom: 0.15, bloomThreshold: 1.3 };
  }

  /** The split's two names under their cards, landing with them. */
  private names(f: Frame, out: THREE.WebGLRenderTarget) {
    const L = this.layer, tl = L.at(f), names = (Array.isArray(this.P.names) ? this.P.names : ['Before', 'After']).map(String);
    if (L.stale(tl)) {
      L.clear();
      const c = L.ctx, size = 64;
      c.font = font(TYPE.label, size); c.textAlign = 'center'; c.textBaseline = 'alphabetic';
      names.slice(0, 2).forEach((n, i) => {
        const k = EASE.enter(clamp((tl - this.ctx.start - 0.9 - 0.2 * i) / 0.4)), x = W / 2 + (i ? 1 : -1) * SPLIT * 0.55 * PX;
        c.globalAlpha = k; c.fillStyle = i ? HEX.signal : HEX.bone; c.textAlign = 'center';
        c.fillText(n, x, H / 2 - (LIFT + SPLIT * 0.625) * PX - 44 + 30 * (1 - k));
      });
      L.upload();
    }
    this.ctx.comp.draw(this.ctx.renderer, L.texture, out);
  }

  override dispose() { this.field?.meshes.forEach((m) => m.geometry.dispose()); this.planes.forEach((p) => p.dispose()); this.dof?.dispose(); this.layer.release(); this.ground.dispose(); this.w.dispose(); this.st.dispose(); }
}
