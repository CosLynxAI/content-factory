// EXAMPLE (a starting point, not a look): THE 3D MATCH CUT (shots.ts matchShot). A 2D scene hard-cuts to a lit 3D set and the
// thing it carried is already there: the chip's glowing core stands on the same spot of the frame, the same size, as the
// flat picture left it, then the camera pulls back and round to the whole die. matchShot is the 3D side of what matchKey
// is to a Cam2D: it puts world point `world` on screen point `h.at`, `worldSize` world units spanning `h.size` px, so the
// cut reads as one object changing from a drawing to a thing. Its own measure (shotSpot) goes to the render's hand-off check,
// which pairs it with the 2D side and names a miss.
// params: { in?: Handoff (the cut that crosses: {id, t, at: [x, y], size, ratio?}, declared once in the timeline beside the
//   entry that cuts out; without it the shot stands settled), core?: string (the core's glow colour, default the accent),
//   settleWord?: string (the pull back begins on it, default 0.5 s after the cut) }
// The cut is a match cut (the carrier at rest on both sides: no v); a carrier moving through the cut is the 2D kits' exitKeys.
import * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { clearRT } from '../engine/gl';
import { Stage, World } from '../engine/stage';
import { Shots, matchShot, type Shot } from '../engine/shots';
import { measureHandoff, shotSpot, type Handoff } from '../engine/handoff';
import { LIN } from '../engine/palette';
import { hexToLinear, DUR } from '../engine/util';
import { W, H, FPS } from '../format';

type V3 = [number, number, number];
/** The core's width, world units: the carrier the cut hands on. */
const CORE = 0.4;
const CORE_AT: V3 = [0, 0.14, 0];

export default class ExampleMatchcut extends Scene {
  private st = new Stage({ fov: 35 });
  private shots!: Shots;
  private glow!: THREE.MeshBasicMaterial;
  private w!: World;

  override async init() {
    const P = this.ctx.params, h = P.in as Handoff | undefined, w = (this.w = new World(this.st, { light: 'studio', shadowArea: 3 }));
    this.st.cam.near = 0.05;
    const tint = typeof P.core === 'string' && /^#[0-9a-f]{6}$/i.test(P.core) ? hexToLinear(P.core) : LIN.signal;
    // the die: a dark slab, its package, and the core standing on it, glowing past 1 so the bloom takes it
    const slab = new THREE.Mesh(w.own(new THREE.BoxGeometry(1.7, 0.1, 1.7)), w.mats.matte(LIN.ink2, 0.5));
    const pkg = new THREE.Mesh(w.own(new THREE.BoxGeometry(1.25, 0.12, 1.25)), w.mats.satin(LIN.graphite, 0.35));
    pkg.position.y = 0.11;
    this.glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(...tint).multiplyScalar(2.4) });
    const core = new THREE.Mesh(w.own(new THREE.BoxGeometry(CORE, 0.16, CORE)), this.glow);
    core.position.set(...CORE_AT);
    for (const m of [slab, pkg]) { m.castShadow = m.receiveShadow = true; }
    w.add(slab, pkg, core);
    w.aim([0, 0.1, 0], [-3, 5, 3.5]);
    // (a wide frame is short: the camera stands nearer so the die still fills it)
    const k = W > H ? 0.62 : 1, start = this.ctx.start, home: Shot = { pos: [1.9 * k, 2.3 * k, 5.4 * k], at: [0, 0.05, 0], t: 0 };
    // (the match shot is aimed at the handoff's own time: a stale one lands the carrier somewhere else than the cut)
    if (h && Math.abs(h.t - start) > 1 / FPS) console.warn(`example-matchcut: the handoff's t (${h.t.toFixed(2)} s) is not this entry's start (${start.toFixed(2)} s): the carrier is matched at the wrong moment`);
    const cut = h?.t ?? start, settle = this.said(P.settleWord) ?? cut + 0.5;
    const list: Shot[] = [];
    if (h) list.push(matchShot(h.t, CORE_AT, h.at, { worldSize: CORE, px: h.size * (h.ratio ?? 1), dir: [0, -0.3, -1] }));
    else list.push({ ...home, t: start });
    list.push({ ...home, t: settle + DUR.camera, move: DUR.camera });
    // (Shots' drift and breath stay 0: they would move the carrier off its spot across the cut)
    this.shots = new Shots(list, { drift: 0, breathe: 0, creep: 0 });
    measureHandoff(h, 'in', (t) => shotSpot(this.shots, t, CORE_AT, CORE));
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    clearRT(this.ctx.renderer, out, LIN.ink);
    this.shots.apply(this.st, f);
    this.st.render(this.ctx.renderer, out);
    return { bloom: 0.5, bloomThreshold: 1.0 };
  }
  override dispose() { this.glow.dispose(); this.w.dispose(); this.st.dispose(); }
}
