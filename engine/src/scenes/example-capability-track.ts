// EXAMPLE (a starting point, not a look): MARKS AND 3D THAT RIDE REAL MOVING FOOTAGE. Two reads of a
// clip by the lift gate (node <factory>/lib/util/liftguard.js public/media/<frames>/ ...), each a `show`:
//   'follow' (default)  --follow x,y,w,h followed a point through the clip (a key on a laptop as it turns on its
//                       table, a button as a recording scrolls): on its word a callout shoots out from it to its label
//                       and a ring lands round it, and both ride the point as the thing turns (loadFollow + the marks'
//                       `track:` option: the ring turns and grows with the thing, the callout's words stay level), the
//                       clip pushing in under them.
//   'camera'            --camera solved the clip's turning camera (a pan from a tower, a handheld turn): a giant word
//                       in solid letters rises out of the ground the depth map found and stands there as the camera
//                       pans past it, its shadow on the ground (loadCamera + solvedCamera on a Stage over the clip).
// with: follow: any drawing rides the point (`ride(c, { follow, m, view, ct }, draw)`: a sticker, a logo, a chart, a kit's
//   layer), turning and growing with the thing as it turns or comes nearer (the follow's per-frame `scale` and `turn`; the
//   track's `fixed: true` moves it only); the marks' `track:` option (label, callout, marker, circle, arrow, underline,
//   highlight, uiMark, dimension); `followAt` the point itself and `followPose` its place, scale and turn (particles `emit`
//   from it, a rope's end `trackAnchor`); the picture's own motion everywhere, not one point: `--flow` + `loadFlow` and
//   `flowMove(flow, p, from, to)`. camera: anything 3D on the solved
//   ground (a kit's layer on a `MediaPlane`, `ExtrudedType`, `loadModel`, a `Ribbon`), `world.catcher`
//   takes its shadow; the clip's `Matte` drawn after the Stage puts what passes in front of it
// params: { show?: 'follow' | 'camera', clip: 'media/<frames dir>', read?: 'media/<clip>.<name>' (its follow or camera;
//   default the clip's), word?: string (they land on it; default 0.4 s in),
//   zoom?: number (the push over the entry, default 1.08),
//   label?: string (follow: the callout's words), to?: [dx, dy] (follow: where the label sits from the point, screen px;
//     default up and right),
//   text?: string (camera: the word, default 'HERE'), stand?: [x, z] (camera: where it stands on the ground, x across and
//     z ahead in camera heights; default where the frame's middle meets the ground halfway through), size?: number
//     (camera: its letters' height in camera heights, default a tenth of its distance), family?: string (camera) }
// The clip covers the frame; the marks and the word stay over the caption band (y 1366..1496 on 9:16).
import * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D, clearRT } from '../engine/gl';
import { Stage, World } from '../engine/stage';
import { ExtrudedType } from '../engine/type3d';
import { Footage, drawMedia, loadImage, loadFollow, loadCamera, solvedCamera, followAt, toScreen, type Follow, type SolvedCamera, type View, type Grade } from '../engine/media';
import { clamp, lerp, ease, EASE, hexToLinear } from '../engine/util';
import { LIN } from '../engine/palette';
import { logEnter } from '../engine/motionlog';
import { W, H } from '../format';
import { callout, circle, enumOf } from '../engine/graphics';

const GRADE: Grade = { contrast: 1.06, sat: 1.02 };

export default class ExampleCapabilityTrack extends Scene {
  private P = this.ctx.params;
  private show: 'follow' | 'camera' = enumOf('example-capability-track', 'show', this.P.show, ['follow', 'camera'] as const, 'follow');
  private clip!: Footage;
  private follow: Follow | null = null;
  private cam: SolvedCamera | null = null;
  private layer = new Layer2D();
  private st = new Stage({ fov: 40 });
  private w: World | null = null;
  private word: ExtrudedType | null = null;
  private t0 = this.said(this.P.word) ?? this.ctx.start + 0.4;

  override async init() {
    const clip = String(this.P.clip), read = String(this.P.read ?? clip);
    this.clip = await Footage.load(clip);
    if (this.show === 'follow') { this.follow = await loadFollow(read); return; }
    const cam = (this.cam = await loadCamera(read));
    // the letters reflect the shot itself (its frame at the solve's start wrapped as their environment)
    const still = await loadImage(`${read}.camera.jpg`).catch(() => null);
    this.w = new World(this.st, { light: 'day', shadowArea: 6, ...(still ? { env: { plate: still } } : {}) });
    const m = this.w.mats;
    this.word = new ExtrudedType(String(this.P.text ?? 'HERE'), String(this.P.family ?? 'Anton'), { height: 1, depth: 0.32, bevel: 0.03, material: [m.satin(LIN.signal, 0.35), m.satin(hexToLinear('#7A1F12'), 0.5)] });
    // (it rises out of the ground: what is still under it is cut away)
    for (const l of this.word.letters) for (const mat of l.mesh.material as THREE.Material[]) { mat.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)]; mat.clipShadows = true; }
    this.ctx.renderer.localClippingEnabled = true;
    this.w.add(this.word.group);
    // where it stands: where the frame's middle meets the ground halfway through the entry (the camera one unit over it),
    // so the pan carries it across the frame, not out of it
    solvedCamera(this.st, cam, Math.min(cam.frames.length / cam.fps, this.ctx.end - this.ctx.start) / 2);
    const dir = this.st.cam.getWorldDirection(new THREE.Vector3()), reach = 1 / Math.max(0.05, -dir.y), ahead = Math.hypot(dir.x, dir.z) * reach;
    const [sx, sz] = (this.P.stand as [number, number]) ?? [dir.x * reach, -dir.z * reach];
    const size = Number(this.P.size ?? ahead * 0.09), g = this.word.group;
    g.scale.setScalar(size / this.word.capHeight);
    g.position.set(sx, 0, -sz);
    // (turned to face the camera, a little off square so its depth reads)
    g.rotation.y = Math.atan2(-sx, sz) + 0.3;
    this.w.catcher({ size: ahead * 3, opacity: 0.75 });
    this.w.contact([sx, 0.002, -sz], 0.6 * g.scale.x * this.word.width, 0.9, { height: 0.25 * size, blur: 0.04 });
    // the key from the shot's sky: high and to one side, so the letters throw their shadow across the ground
    this.w.aim([sx, 0, -sz], [sx - ahead * 0.6, ahead * 0.8, -sz + ahead * 0.5]);
  }

  override async prepare(t: number) { await this.clip.prepare(t - this.ctx.start); }
  override release() { this.clip.release(); }
  override dispose() { this.layer.texture.dispose(); this.word?.dispose(); this.w?.dispose(); this.st.dispose(); }

  /** The clip pushing in slowly over the entry. */
  private view(t: number): View {
    const p = clamp((t - this.ctx.start) / Math.max(1, this.ctx.end - this.ctx.start));
    return { zoom: lerp(1, Number(this.P.zoom ?? 1.08), ease.inOutQuad(p)), grade: GRADE };
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, ct = f.lpt, m = this.clip.at(ct), v = this.view(f.t), t = f.t;
    clearRT(r, out, LIN.ink);
    drawMedia(r, out, m, v);
    if (this.show === 'camera') return this.standing(f, out, m, v);
    // the marks are set where the point stands on its own frame; `track` carries them with it frame by frame
    const tr = this.follow!, tf = this.layer.at(f), at = toScreen(m, v, followAt(tr, tr.at)), track = { follow: tr, m, view: v, ct };
    const [dx, dy] = (this.P.to as [number, number]) ?? [W * 0.2, -H * 0.12];
    if (this.layer.stale(tf)) {
      const c = this.layer.ctx;
      this.layer.clear();
      circle(c, at[0], at[1], 46, 46, tf, this.t0, { track, on: 'ink', width: 5 });
      callout(c, at, [at[0] + dx, at[1] + dy], String(this.P.label ?? 'TrackPoint'), tf, this.t0 + 0.25, { track, on: 'ink', size: 54 });
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, out);
  }

  /** The word on the solved ground: the Stage turned and zoomed with the footage's camera, the letters rising on the word. */
  private standing(f: Frame, out: THREE.WebGLRenderTarget, m: ReturnType<Footage['at']>, v: View) {
    const word = this.word!, t = f.t;
    solvedCamera(this.st, this.cam!, f.lpt, { m, view: v });
    logEnter('word', 'build', this.t0, this.t0 + 0.09 * word.letters.length + 0.7);
    word.letters.forEach((l, i) => {
      const k = EASE.enter(clamp((t - this.t0 - i * 0.09) / 0.7));
      l.mesh.position.set(l.rest.x, l.rest.y - word.capHeight * 1.1 * (1 - k), l.rest.z);
      l.mesh.rotation.y = (1 - k) * -Math.PI / 2;
    });
    this.st.render(this.ctx.renderer, out);
    return { bloom: 0.15, bloomThreshold: 1.4 };
  }
}
