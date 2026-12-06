// EXAMPLE (a starting point, not a look): A 3D CAPTURE AS IT WAS CAPTURED (src/engine/splat.ts). A Gaussian splat (a
// product or a store scanned on a phone: Polycam, Luma, Scaniverse export .spz, .ply, .splat) stood in a 3D set and
// the camera arcing round it, every splat at its place and colour, sorted for the frame's camera before it is drawn.
// With no `file` it stands a real photo up in depth as splats (the photo and its depth map from the lift gate), so the
// camera's arc shows the parallax a capture has: the near tower slides across the far city, the place behind it uncovered.
// with: drawn after the Stage with its camera, depth-tested against it, so `MediaPlane`s of any kit's layer,
//   `ExtrudedType`, `Shots` and `hits()` share its set; `Splat.photo` any photo with its depth map as splats; drawn into a
//   target it is a picture for any seam, look or `MediaPlane`
// params: { file?: string ('media/<a splat file: .spz, .splat, .ksplat, .ply or .sog>'), image?: string (no file: a
//   photo with its .depth.png beside it (and its .plate.png, the clean plate the camera's move uncovers, and its .cut.png, the subject it arcs round), default 'media/tower-night.jpg'), turn?: number (degrees the camera arcs round
//   it over the entry, default 10: more uncovers what the clean plate only guesses), up?: boolean (the capture is stored Y-down, as most phone apps write it: stood up,
//   default true for a file), size?: number (a file: its largest side in the set's units, default 1.6: the frame's width at 9:16) }
// The capture stands in the hero's room; nothing to read sits in y 1366..1496, where the factory captions.
import * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Stage } from '../engine/stage';
import { Ground, boolParam } from '../engine/graphics';
import { Splat } from '../engine/splat';
import { loadImage, mediaCanvas } from '../engine/media';
import { clamp, lerp, EASE } from '../engine/util';
import { LIN } from '../engine/palette';
import { logEnter } from '../engine/motionlog';
import { W, H } from '../format';

/** The camera's distance from the capture's middle. */
const DIST = 5.2;

export default class ExampleCapabilitySplat extends Scene {
  private P = this.ctx.params;
  private ground = new Ground({ kind: 'black' });
  private st = new Stage({ fov: 34 });
  private splat!: Splat;

  override async init() {
    const r = this.ctx.renderer;
    if (this.P.file) {
      this.splat = await Splat.load(r, String(this.P.file));
      const m = this.splat.mesh;
      if ((boolParam('example-capability-splat', 'up', this.P.up) ?? true)) m.rotation.x = Math.PI;
      // the capture fitted to the set: its largest side `size` units, its middle on the origin
      m.updateMatrixWorld(true);
      const box = m.getBoundingBox(true).applyMatrix4(m.matrixWorld), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
      const k = Number(this.P.size ?? 1.6) / Math.max(size.x, size.y, size.z, 1e-6);
      m.scale.setScalar(k);
      m.position.copy(c.multiplyScalar(-k));
    } else {
      const img = String(this.P.image ?? 'media/tower-night.jpg');
      const at = (ext: string) => loadImage(img.replace(/\.[^./]+$/, ext), { canvas: true });
      const [pic, depth, plate, cut] = await Promise.all([loadImage(img, { canvas: true }), at('.depth.png'), at('.plate.png').catch(() => null), at('.cut.png').catch(() => null)]);
      if (!plate) console.warn(`example-capability-splat: ${img.replace(/\.[^./]+$/, '.plate.png')} not found: the move uncovers the photo itself behind the subject, a doubled subject`);
      if (!cut) console.warn(`example-capability-splat: ${img.replace(/\.[^./]+$/, '.cut.png')} not found: the camera arcs round the photo's middle, not its subject`);
      // (the photo covering the frame at its distance, wide or tall, with room so the arc and the aim at its subject never show its edge)
      const fh = 2 * DIST * Math.tan((34 * Math.PI) / 360), cover = Math.max(fh * (W / H), (fh * mediaCanvas(pic).width) / mediaCanvas(pic).height) * 1.6;
      this.splat = await Splat.photo(r, mediaCanvas(pic), mediaCanvas(depth), { step: 2, width: cover, deep: 3, plate: plate && mediaCanvas(plate), cut: cut && mediaCanvas(cut) });
    }
    logEnter('capture', 'move', this.ctx.start, this.ctx.end);
  }

  /** The camera at t: an arc round the capture's subject, easing in and out, drifting down a little. */
  private place(t: number) {
    const k = EASE.dolly(clamp((t - this.ctx.start) / Math.max(1, this.ctx.end - this.ctx.start)));
    const a = (lerp(0.5, -0.5, k) * Number(this.P.turn ?? 10) * Math.PI) / 180;
    const c = this.splat.subject;
    this.st.look([c.x + Math.sin(a) * DIST, c.y + lerp(0.35, 0.05, k), c.z + Math.cos(a) * DIST], [c.x, c.y, c.z]);
  }

  override async prepare(t: number) {
    this.place(t);
    await this.splat.sort(this.st.cam);
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer;
    this.ground.render(r, out, { t: f.t, light: [W / 2, H / 2, 1400], lightTint: LIN.signal.map((v) => v * 0.06) as [number, number, number] });
    this.place(f.t);
    this.splat.render(r, out, this.st.cam);
    return { bloom: 0.18, bloomThreshold: 1.1 };
  }

  override dispose() { this.ground.dispose(); this.splat.dispose(); this.st.dispose(); }
}
