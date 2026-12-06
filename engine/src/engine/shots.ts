// Camera grammar (P(doom)'s shot lists): the camera holds, then moves with intent
// on a word or a beat, never floats and never sits dead still.
//
//   const cam = new Shots([
//     { t: start,      pos: [0, 1.6, 6],   at: [0, 1.2, 0], fov: 34 },
//     { t: lake + 1.9, pos: [0.4, 1.3, 3], at: [0, 1.4, -1], move: DUR.camera },        // a move between framings, starting 0.5 s after the word
//     { t: burst, pos: [0, 1.2, 2.2], at: [0, 1.3, -1], move: DUR.dive, ease: 'push', roll: 0.04 },  // a dive onto the detail
//   ], { drift: 0.03 });                                // a hand-held drift, chosen for this shot (off by default)
//   render: cam.apply(stage, f);                         // places stage.cam (pos, target, roll, fov)
//   return { ...hits(f.t, [burst], { shake: 6, zoom: 0.03, ca: 3 }), bloom: 0.6 };
import * as THREE from 'three';
import { W, H } from './gl';
import type { Stage } from './stage';
import type { Frame } from './scene';
import { clamp, lerp, noise1, pulse, EASE } from './util';

type V3 = [number, number, number];

export type ShotEase = 'smooth' | 'snap' | 'push' | ((x: number) => number);

export interface Shot {
  /** When the camera arrives (film time). */
  t: number;
  pos: V3;
  /** What it looks at. */
  at: V3;
  roll?: number;
  fov?: number;
  /** Seconds of the move that ends at t (default: from the previous shot's arrival). */
  move?: number;
  /**
   * The motion tokens, as Cam2D's: smooth, EASE.move (in-out quart, the default: a move between framings);
   * snap, EASE.snap (out-expo: fast off the mark, a soft landing); push, EASE.enterSoft (out-quint: a
   * dive); or any curve of 0..1 (EASE.whip).
   */
  ease?: ShotEase;
}

const EASES: Record<Exclude<ShotEase, (x: number) => number>, (x: number) => number> = {
  smooth: EASE.move,
  snap: EASE.snap,
  push: EASE.enterSoft,
};

export interface ShotOpts {
  /** Handheld drift, world units (default 0: locked off; 0.01-0.03 when this shot is hand-held). */
  drift?: number;
  /** Fov breath on each beat, degrees (default 0: none; a pulse on the beat only where the beat is the point). */
  breathe?: number;
  /** Slow creep toward the target while a shot holds, fraction of the distance per second (default 0.01, at most 15% in all). */
  creep?: number;
}

/** A keyed camera: shot to shot, every value a pure function of t. */
export class Shots {
  private v = new THREE.Vector3();
  constructor(private list: Shot[], private o: ShotOpts = {}) {
    if (!list.length) throw new Error('Shots: at least one shot');
    if (list.some((s) => !Number.isFinite(s.t))) throw new Error('Shots: every shot needs a finite t (a word that was not found gives undefined)');
    this.list = [...list].sort((a, b) => a.t - b.t);
  }

  /** The camera at t: pos, target, roll, fov (before drift and breath). */
  at(t: number) {
    const L = this.list;
    let i = 0;
    while (i + 1 < L.length && L[i + 1]!.t <= t) i++; // the last shot arrived (the next one's move may be under way)
    const a = L[i]!, b = L[i + 1];
    // the hold creeps toward its target (at most 15% of the way) until the next move starts, and the
    // move starts from there: no jump where the hold ends
    const gap = b ? b.t - a.t : Infinity;
    const dur = b ? Math.min(b.move ?? gap, gap) : 0;
    const moveAt = b ? b.t - dur : Infinity;
    const creep = Math.min(0.15, (this.o.creep ?? 0.01) * Math.max(0, Math.min(t, moveAt) - a.t));
    const held: V3 = [lerp(a.pos[0], a.at[0], creep), lerp(a.pos[1], a.at[1], creep), lerp(a.pos[2], a.at[2], creep)];
    if (!b || t <= moveAt) return { pos: held, at: a.at, roll: a.roll ?? 0, fov: a.fov ?? 35 };
    const fn = typeof b.ease === 'function' ? b.ease : EASES[b.ease ?? 'smooth'];
    const k = fn(clamp((t - moveAt) / Math.max(1e-3, dur)));
    const mix = (p: V3, q: V3): V3 => [lerp(p[0], q[0], k), lerp(p[1], q[1], k), lerp(p[2], q[2], k)];
    return {
      pos: mix(held, b.pos), at: mix(a.at, b.at), roll: lerp(a.roll ?? 0, b.roll ?? 0, k),
      fov: Math.exp(lerp(Math.log(a.fov ?? 35), Math.log(b.fov ?? a.fov ?? 35), k)), // a zoom reads even in log
    };
  }

  /** Places the stage camera for this frame (with drift, and breath on the beat). */
  apply(stage: Stage, f: Frame) {
    const c = this.at(f.t);
    const d = this.o.drift ?? 0;
    const pos: V3 = [c.pos[0] + d * noise1(f.t * 0.45, 11), c.pos[1] + d * 0.6 * noise1(f.t * 0.38, 12), c.pos[2]];
    const fov = c.fov - (this.o.breathe ?? 0) * Math.pow(1 - f.beatPhase, 6);
    if (stage.cam.fov !== fov) { stage.cam.fov = fov; stage.cam.updateProjectionMatrix(); }
    stage.look(pos, c.at, c.roll + d * 0.15 * noise1(f.t * 0.3, 13));
    return c;
  }

  /** Where a world point lands on screen now (logical px), e.g. to place a 2D callout on a 3D thing. */
  project(stage: Stage, p: V3, W: number, H: number): [number, number] {
    this.v.set(...p).project(stage.cam);
    return [(this.v.x * 0.5 + 0.5) * W, (0.5 - this.v.y * 0.5) * H];
  }
}

/**
 * The shot that shows world point `world` on screen point `screen` (logical px) with `worldSize` world units
 * across it spanning `px` screen px, looking along `dir` (from the camera toward the point; any length) with a
 * vertical `fov` (degrees, default 35) and `roll` (radians, as Stage.look rolls): a 3D match cut's first shot, as
 * matchKey is a Cam2D's. The camera stands d = worldSize H / (2 px tan(fov / 2)) back from the point along dir,
 * where a screen px is k = 2 d tan(fov / 2) / H world units, and both its position and its target are shifted
 * across the view by right (W/2 - x) k + up (y - H/2) k, so the point lands on `screen` at that size. A cutaway's
 * part opens on the spot and size a 2D scene left its shape (`h.at`, `h.size` of a Handoff, handoff.ts); then
 * this scene's own framing: [matchShot(start, die, h.at, { worldSize: 0.4, px: h.size, dir: [0, -0.3, -1] }),
 * { t: start + 0.5 + DUR.camera, pos, at, move: DUR.camera }]. `o.move` and `o.ease` give the shot's own move.
 * Keep Shots' drift and breath at 0 across the cut (they move the point a little off it).
 */
export function matchShot(t: number, world: V3, [sx, sy]: [number, number], o: { worldSize: number; px: number; dir: V3; fov?: number; roll?: number; move?: number; ease?: ShotEase }): Shot {
  const fov = o.fov ?? 35, roll = o.roll ?? 0, half = Math.tan((fov * Math.PI) / 360), n = new THREE.Vector3(...o.dir);
  const finite = [t, sx, sy, ...world, o.worldSize, o.px, fov, roll].every(Number.isFinite);
  if (!finite || !(o.worldSize > 0) || !(o.px > 0) || !(fov > 0 && fov < 180) || n.lengthSq() < 1e-12) {
    throw new Error(`matchShot: needs a finite t, world point and screen point, worldSize and px > 0, a fov in (0, 180) and a dir that is not zero (got ${JSON.stringify({ t, world, screen: [sx, sy], ...o })})`);
  }
  n.normalize();
  const d = (o.worldSize * H) / (2 * o.px * half), k = (2 * d * half) / H;
  // the camera's own axes as Stage.look sets them (three's lookAt): back along -dir, right = up x back, up = back x right
  const back = n.clone().negate(), up0 = new THREE.Vector3(Math.sin(roll), Math.cos(roll), 0);
  const right = new THREE.Vector3().crossVectors(up0, back);
  if (right.lengthSq() < 1e-12) {
    // (looking straight along the roll's up: three nudges the view by 1e-4, so the camera looks along the nudged
    // axis, and stands on it)
    if (Math.abs(up0.z) === 1) back.x += 0.0001; else back.z += 0.0001;
    back.normalize();
    right.crossVectors(up0, back);
  }
  right.normalize();
  const up = new THREE.Vector3().crossVectors(back, right);
  const shift = right.multiplyScalar(-(sx - W / 2) * k).add(up.multiplyScalar((sy - H / 2) * k));
  const p = new THREE.Vector3(...world), at = p.clone().add(shift), pos = at.clone().addScaledVector(back, d);
  return { ...(o.move !== undefined ? { move: o.move } : {}), ...(o.ease !== undefined ? { ease: o.ease } : {}), t, pos: [pos.x, pos.y, pos.z], at: [at.x, at.y, at.z], roll, fov };
}

/**
 * Post punches for hits (impacts, slams, a number landing): each time in `times` gives a decaying
 * shake (px), a zoom punch, chromatic aberration and an exposure lift. Spread into render()'s return.
 */
export function hits(t: number, times: (number | undefined)[], o: { shake?: number; zoom?: number; ca?: number; exposure?: number; decay?: number } = {}) {
  let k = 0;
  for (const h of times) if (h !== undefined) k = Math.max(k, pulse(t, h, o.decay ?? 0.09));
  const sh = (o.shake ?? 5) * k;
  return {
    shake: [Math.sin(t * 97) * sh, Math.cos(t * 83) * sh] as [number, number],
    zoom: 1 + (o.zoom ?? 0.02) * k,
    ca: 1.2 + (o.ca ?? 2.5) * k,
    exposure: 1 + (o.exposure ?? 0.25) * k,
  };
}
