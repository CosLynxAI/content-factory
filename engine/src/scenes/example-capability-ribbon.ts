// EXAMPLE (a starting point, not a look): A RIBBON SWEEPING ROUND THE HERO (src/engine/mograph.ts Ribbon). The product's real
// screens stand as a fanned stack of cards in a lit set; on its word a satin band in the channel's accent sweeps in from
// the frame's edge and coils round them, passing in front of the stack and behind it by where it runs (it is depth-tested
// with them, never pasted over), twisting as it goes, while the camera eases round; then its tail follows its head out, a
// swoosh through the frame. The key line lands under it, over the caption band. The band is drawn on along its length (drawRange), lit by the set.
// params: { images?: string[] ('media/<file>', 1-4 screens: the stack; each card is a landscape window on the screen's top, its full width by 62% of that, so a portrait screen shows its header and first rows: crop a tall screen to a landscape view first), word?: string (the sweep; default 0.5 s in),
//   line?: string (the key line over it, at most 4 words; default 'In one place'), finish?: 'satin' (default) | 'matte' | 'glow',
//   albedo?: 'media/<file>', normal?: 'media/<file>' (the floor's CC0 texture set; without one a procedural plaster) }
// Every word stays above y 1340: the factory captions the narration in y 1366..1496.
import * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Stage, World, MediaPlane } from '../engine/stage';
import { Shots } from '../engine/shots';
import { Layer2D } from '../engine/gl';
import { Ground } from '../engine/graphics';
import { loadImage, type Media } from '../engine/media';
import { LIN, HEX } from '../engine/palette';
import { TYPE, font } from '../engine/type';
import { SAFE, READ_FOOT } from '../engine/spoken';
import { clamp, EASE } from '../engine/util';
import { Ribbon, clone, orbitShots, type V3 } from '../engine/mograph';
import { logEnter } from '../engine/motionlog';
import { W } from '../format';

export default class ExampleCapabilityRibbon extends Scene {
  private P = this.ctx.params;
  private st = new Stage({ fov: 30 });
  private w = new World(this.st, { light: 'studio', key: LIN.bone, fill: LIN.ash, rim: LIN.signal, shadowArea: 4, ao: 1 });
  private ground = new Ground({ kind: 'texture', colour: '#4A4A4C', step: 560 });
  private set: { albedo: Media; normal: Media } | null = null;
  private layer = new Layer2D();
  private at = this.said(this.P.word) ?? this.ctx.start + 0.5;
  private ribbon!: Ribbon;
  private planes: MediaPlane[] = [];
  private cam!: Shots;

  override async init() {
    if (Array.isArray(this.P.images) && this.P.images.length > 4) throw new Error(`example-capability-ribbon: images has ${this.P.images.length} screens; the stack holds 1-4`);
    const files: string[] = Array.isArray(this.P.images) && this.P.images.length ? this.P.images.map(String) : ['media/relay-app.png', 'media/thread.png', 'media/usagov-passport.jpg'];
    const pics: Media[] = await Promise.all(files.map((f) => loadImage(f)));
    // the set's floor: a real scanned concrete (a CC0 set) under a raking light, as the gold's product stands on stone
    if (this.P.albedo && this.P.normal) this.set = { albedo: await loadImage(String(this.P.albedo)), normal: await loadImage(String(this.P.normal)) };
    // the stack: the screens fanned a little in depth, the first in front (a cloner's stack layout, turned and spread by hand)
    const stack = clone<Media>({ layout: 'stack', n: pics.length, pitch: 0.55, source: pics }).list;
    pics.forEach((m, i) => {
      const w = 1.5, p = new MediaPlane(m, { width: w, height: w * 0.62, crop: [0, 0, m.w, Math.min(m.h, m.w * 0.62)], radius: 0.02 });
      const c = stack[i]!;
      p.mesh.position.set(c.p[0] + i * 0.22, c.p[1] + i * 0.18, c.p[2] * 0.6);
      p.mesh.rotation.set(-0.08, -0.32, 0.02);
      this.st.scene.add(p.mesh);
      this.planes.push(p);
    });
    const m = this.w.mats, finish = String(this.P.finish ?? 'satin');
    const mat = finish === 'glow' ? m.glow(LIN.signal, 1.6) : finish === 'matte' ? m.matte(LIN.signal, 0.7) : m.satin(LIN.signal, 0.28);
    // the band's path: in from the right edge, once round the stack (in front low, behind high) and out past the top left
    const path = ([[3.6, -1.9, 1.2], [1.8, -1.2, 1.7], [-0.6, -0.9, 1.6], [-2.1, -0.2, 0.3], [-1.2, 0.5, -1.6], [1.2, 0.6, -1.5], [2.2, 1.1, 0.2], [0.4, 1.6, 1.6], [-2.2, 2.2, 1.1], [-3.8, 2.8, 0.2]] as V3[]).map((p) => p.map((v) => v * 0.62) as V3);
    // (its far side turned from the key still reads in its colour: satin bounces light into its own fold)
    if (finish !== 'glow') (mat as THREE.MeshStandardMaterial).emissive = new THREE.Color(...LIN.signal.map((v) => v * 0.045) as [number, number, number]);
    this.ribbon = new Ribbon(path, mat, { width: 0.3, twist: 0.6, segments: 600 });
    this.w.add(this.ribbon.mesh);
    this.w.aim([0, 0, 0], [-3, 5, 4]);
    this.cam = new Shots(orbitShots([0.2, 0.2, -0.4], { t0: this.ctx.start, t1: this.ctx.end, radius: [9, 8], height: [0.4, 1], from: -0.35, to: 0.25, fov: 30 }));
    logEnter('ribbon', 'move', this.at, this.at + 2.4);
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, t = f.t;
    this.ground.render(r, out, { t, light: [W * 0.3, 300, 1400], texture: this.set });
    this.cam.apply(this.st, f);
    // the head sweeps the band on in 1.3 s; the tail follows 1.1 s behind it, so it passes through and leaves
    const head = EASE.enter(clamp((t - this.at) / 1.3)), tail = EASE.move(clamp((t - this.at - 1.1) / 1.4)) * 0.55;
    this.ribbon.reveal(tail, head);
    this.st.render(r, out);
    this.line(f, out);
    return { bloom: 0.22, bloomThreshold: 1.25 };
  }

  /** The key line, in the claim face, its last word in the accent, landing as the band passes. */
  private line(f: Frame, out: THREE.WebGLRenderTarget) {
    const L = this.layer, tl = L.at(f), text = String(this.P.line ?? 'In one place');
    if (L.stale(tl)) {
      L.clear();
      const c = L.ctx, k = EASE.enter(clamp((tl - this.at - 0.6) / 0.5)), words = text.split(' '), last = words.pop() ?? '';
      c.font = font(TYPE.claim, 120); c.textBaseline = 'alphabetic'; c.globalAlpha = k;
      const x = SAFE.left, y = READ_FOOT - 170 + 30 * (1 - k);
      c.fillStyle = HEX.bone; c.fillText(words.join(' '), x, y);
      c.fillStyle = HEX.signal; c.fillText(last, x, y + 130);
      L.upload();
    }
    this.ctx.comp.draw(this.ctx.renderer, L.texture, out);
  }

  override dispose() { this.ribbon.dispose(); this.planes.forEach((p) => p.dispose()); this.layer.release(); this.ground.dispose(); this.w.dispose(); this.st.dispose(); }
}
