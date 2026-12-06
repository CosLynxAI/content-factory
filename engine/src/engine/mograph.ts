// MoGraph: a motion designer's cloner and effectors, in one seek-safe API. Clone
// N things on a layout, then let effectors driven by fields (pure functions of a clone's rest position and t) move, turn,
// scale, colour, show and delay them; one evaluation drives an InstancedMesh, Canvas2D tiles, cards (MediaPlanes, any
// Object3D) and glyphs, so hand instancing is never written again in a kit.
//
//   const field = clone({ layout: 'rings', rings: 9, pitch: 1.1 })                               // 9 rings of cubes on the floor
//     .effect(fields.all(), { pos: [0, -3, 0], scale: 0, invert: true, delay: { at: start + 0.3, dur: 0.7, from: 'center', span: 1.2 } })
//     .effect(fields.wave([0, 0, 0], { speed: 4, width: 1.5 }), { pos: [0, 0.6, 0], color: LIN.signal });
//   render: field.toInstanced(mesh, f.t);                     // or field.draw2D(c, f.t, project, drawOne) / field.toObjects(planes, f.t)
//
//   Layouts   grid (cols x rows x layers on the floor), radial (one circle), spiral (a phyllotaxis or an Archimedes arm),
//             rings (concentric squares: the isometric cube field), spline (along a CatmullRom), surface (seeded points on a
//             mesh's faces, by area), ring / fan / stack (cards: round a carousel, fanned in the hand, stacked in depth).
//   Fields    all, sphere (a falloff ball, it may move), plane (a wipe travelling along an axis), wave (a ring travelling
//             out from a point), random, noise, step (index order, the one field that is), audio (a sound envelope read
//             at each clone's own time: a ring of it travels out, a waveform is written by a playhead), mul and max.
//   Effect    pos, rot (radians), scale, color, show (the field is its visibility), delay (the effect lands over `dur` from
//             `at`, each clone after its stagger: motion.ts stagger, by WHERE it is, the same distribution the text
//             animator uses), push (clones pushed apart where the field is on), invert (the effect is where they come from).
//   Presets   InstancedField (the cube, card, dot or avatar field on a wire floor, its node dots and orbit), coverflow
//             (awesome-ai-motion's, MIT), splitTilt (HyperFrames' split-tilt-cards, Apache-2.0), Constellation (labels
//             in 3D round a hub, a d3-force bake with z), Ribbon (a satin band along a curve, revealed).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { forceSimulation, type SimulationNodeDatum } from 'd3-force';
import { clamp, hash, noise3, mulberry32, stagger, EASE, type StaggerOpts } from './util';
import { spring } from './motion';
import type { AudioData } from './audio';
import type { LineBatch } from './lines';
import type { Shot } from './shots';
import type { Bake, BodySpec } from './physics';
import { font } from './type';
import { SCALE } from './gl';

export type V3 = [number, number, number];
type RGB = [number, number, number];

// ---------------------------------------------------------------------------------------------------------- clones --

/** One clone at rest: its index, place, turn (Euler XYZ, radians), size, its share along the layout (0..1) and its source. */
export interface Clone<S = unknown> { i: number; p: V3; r: V3; s: V3; u: number; src: S }
/** A clone at t, after the effectors: `on` is its visibility (0 hidden), `color` a multiplier of its own colour (null where no effector tinted it). */
export interface CloneState { p: V3; r: V3; s: V3; color: RGB | null; on: number }

export type Layout = 'grid' | 'radial' | 'spiral' | 'rings' | 'spline' | 'surface' | 'ring' | 'fan' | 'stack';
export interface CloneOpts<S = unknown> {
  layout: Layout;
  /** How many (grid: cols x rows x layers when not given; rings: every cube of `rings` rings). */
  n?: number;
  /** Spacing in world units (or px for a 2D layout): grid, rings, spiral, stack. Default 1. */
  pitch?: number;
  cols?: number; rows?: number; layers?: number;
  /** rings: how many concentric squares (default 5); `gap`: empty rings between filled ones (default 0). */
  rings?: number; gap?: number;
  /** radial and ring: the circle's radius (default 3); fan: the pivot's distance below the cards (default 4). */
  radius?: number;
  /** spiral: 'phyllotaxis' (default, a sunflower: even density) or 'arm' (an Archimedes arm of `turns`). */
  spiral?: 'phyllotaxis' | 'arm'; turns?: number;
  /** fan: the whole fan's angle, radians (default 1.1). */
  arc?: number;
  /** spline: the points the CatmullRom runs through. */
  points?: V3[];
  /** surface: the mesh geometry whose faces the clones sit on (non-indexed or indexed). */
  geometry?: THREE.BufferGeometry;
  seed?: number;
  /** What each clone shows: clone i gets source[i % length] (a material index, a Media, a glyph, a label). */
  source?: S[];
}

/**
 * N clones on a layout, at rest. The floor layouts (grid, radial, spiral, rings) lie on y = 0 (x right, z toward the
 * camera); the card layouts (ring, fan, stack) stand upright facing +z. A 2D kit reads x and y as px and z as depth.
 */
export function clone<S = unknown>(o: CloneOpts<S>): Clones<S> {
  const pitch = o.pitch ?? 1, rnd = mulberry32(o.seed ?? 7), out: Omit<Clone<S>, 'src' | 'i'>[] = [];
  const at = (p: V3, u: number, r: V3 = [0, 0, 0]) => out.push({ p, r, s: [1, 1, 1], u });
  switch (o.layout) {
    case 'grid': {
      const cols = o.cols ?? Math.ceil(Math.sqrt(o.n ?? 25)), rows = o.rows ?? Math.ceil((o.n ?? cols * cols) / cols), layers = o.layers ?? 1;
      const n = o.n ?? cols * rows * layers;
      for (let i = 0; i < n; i++) {
        const c = i % cols, r = Math.floor(i / cols) % rows, l = Math.floor(i / (cols * rows));
        at([(c - (cols - 1) / 2) * pitch, l * pitch, (r - (rows - 1) / 2) * pitch], n > 1 ? i / (n - 1) : 0);
      }
      break;
    }
    case 'rings': {
      // concentric squares, one cube a cell of each ring's perimeter (ring k holds 8k cells; ring 0 the centre one)
      const rings = o.rings ?? 5, gap = o.gap ?? 0;
      for (let k = 0, ring = 0; ring < rings; k++) {
        if (k && gap && k % (gap + 1)) continue;
        const cells: [number, number][] = k ? [] : [[0, 0]];
        for (let j = -k; j < k; j++) cells.push([j, -k], [k, j], [-j, k], [-k, -j]);
        for (const [x, z] of cells) at([x * pitch, 0, z * pitch], ring / Math.max(1, rings - 1));
        ring++;
      }
      break;
    }
    case 'radial': {
      const n = o.n ?? 12, R = o.radius ?? 3;
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; at([Math.cos(a) * R, 0, Math.sin(a) * R], i / n, [0, -a, 0]); }
      break;
    }
    case 'spiral': {
      const n = o.n ?? 120;
      for (let i = 0; i < n; i++) {
        if ((o.spiral ?? 'phyllotaxis') === 'phyllotaxis') { const a = i * 2.39996323, r = pitch * 0.55 * Math.sqrt(i); at([Math.cos(a) * r, 0, Math.sin(a) * r], n > 1 ? i / (n - 1) : 0); }
        else { const k = n > 1 ? i / (n - 1) : 0, a = k * (o.turns ?? 3) * Math.PI * 2, r = pitch * a / (Math.PI * 2); at([Math.cos(a) * r, 0, Math.sin(a) * r], k, [0, -a, 0]); }
      }
      break;
    }
    case 'spline': {
      const pts = o.points ?? [[-3, 0, 0], [0, 1, 0], [3, 0, 0]], curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
      const n = o.n ?? 20, v = new THREE.Vector3(), tg = new THREE.Vector3();
      for (let i = 0; i < n; i++) {
        const u = n > 1 ? i / (n - 1) : 0;
        curve.getPointAt(u, v); curve.getTangentAt(u, tg);
        at([v.x, v.y, v.z], u, [0, Math.atan2(-tg.z, tg.x), Math.asin(clamp(tg.y, -1, 1))]);
      }
      break;
    }
    case 'surface': {
      const g = o.geometry ? (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry) : new THREE.SphereGeometry(2, 24, 16).toNonIndexed();
      const pos = g.getAttribute('position'), tris = pos.count / 3, area: number[] = [];
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nrm = new THREE.Vector3();
      let sum = 0;
      for (let t = 0; t < tris; t++) { a.fromBufferAttribute(pos, t * 3); b.fromBufferAttribute(pos, t * 3 + 1); c.fromBufferAttribute(pos, t * 3 + 2); sum += new THREE.Triangle(a, b, c).getArea(); area.push(sum); }
      const n = o.n ?? 200, look = new THREE.Object3D();
      for (let i = 0; i < n; i++) {
        // (a face picked by its area, a point on it by two seeded draws: an even scatter over any mesh)
        const x = rnd() * sum; let t = 0;
        while (t < tris - 1 && area[t]! < x) t++;
        a.fromBufferAttribute(pos, t * 3); b.fromBufferAttribute(pos, t * 3 + 1); c.fromBufferAttribute(pos, t * 3 + 2);
        let u = rnd(), w = rnd();
        if (u + w > 1) { u = 1 - u; w = 1 - w; }
        const p = a.clone().add(b.clone().sub(a).multiplyScalar(u)).add(c.clone().sub(a).multiplyScalar(w));
        new THREE.Triangle(a, b, c).getNormal(nrm);
        look.position.copy(p); look.lookAt(p.clone().add(nrm));
        at([p.x, p.y, p.z], i / Math.max(1, n - 1), [look.rotation.x, look.rotation.y, look.rotation.z]);
      }
      if (g !== o.geometry) g.dispose();
      break;
    }
    case 'ring': {
      // cards round a carousel's axis, each facing out from it
      const n = o.n ?? 10, R = o.radius ?? 3;
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; at([Math.sin(a) * R, 0, Math.cos(a) * R], i / n, [0, a, 0]); }
      break;
    }
    case 'fan': {
      // cards held in a hand: each turned about a pivot below them, the fan spread over `arc`
      const n = o.n ?? 5, R = o.radius ?? 4, arc = o.arc ?? 1.1;
      for (let i = 0; i < n; i++) { const k = n > 1 ? i / (n - 1) - 0.5 : 0, a = k * arc; at([Math.sin(a) * R, Math.cos(a) * R - R, i * 0.004], i / Math.max(1, n - 1), [0, 0, -a]); }
      break;
    }
    case 'stack': {
      const n = o.n ?? 6;
      for (let i = 0; i < n; i++) at([0, i * pitch * 0.06, -i * pitch], n > 1 ? i / (n - 1) : 0);
      break;
    }
    default: throw new Error(`clone: layout "${String(o.layout)}" is not one of grid | radial | spiral | rings | spline | surface | ring | fan | stack`);
  }
  const src = o.source ?? [];
  return new Clones(out.map((c, i) => ({ ...c, i, src: src.length ? src[i % src.length]! : (undefined as S) })));
}

// ---------------------------------------------------------------------------------------------------------- fields --

/** A field: a clone's weight 0..1 from its rest position, the time and its index. Pure: no state, so any frame is its own. */
export type Field = (p: V3, t: number, i: number) => number;
const len3 = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const smooth = (x: number) => { const k = clamp(x); return k * k * (3 - 2 * k); };

export const fields = {
  /** Every clone, fully. */
  all: (): Field => () => 1,
  /** A ball of `r` round `c` (a point or a point that moves with t), its edge softened over `soft` of r. */
  sphere: (c: V3 | ((t: number) => V3), r: number, soft = 0.5): Field => (p, t) => 1 - smooth((len3(p, typeof c === 'function' ? c(t) : c) - r * (1 - soft)) / Math.max(1e-6, r * soft)),
  /** A wipe along `axis` (0 x, 1 y, 2 z): on behind the line `at(t)`, off ahead of it, over `width`. */
  plane: (axis: 0 | 1 | 2, at: number | ((t: number) => number), width = 1): Field => (p, t) => 1 - smooth((p[axis] - (typeof at === 'function' ? at(t) : at)) / Math.max(1e-6, width) + 0.5),
  /** A ring travelling out from `c` from `t0` at `speed` units a second, `width` wide; `once` false repeats it every `period`. */
  wave: (c: V3, o: { speed?: number; width?: number; t0?: number; period?: number } = {}): Field => (p, t) => {
    const speed = o.speed ?? 4, w = o.width ?? 1.5, d = len3(p, c), k = t - (o.t0 ?? 0);
    if (k < 0) return 0;
    const front = o.period ? (k % o.period) * speed : k * speed;
    return Math.exp(-((d - front) * (d - front)) / (w * w * 0.5));
  },
  /** A seeded value per clone (the random effector). */
  random: (seed = 1): Field => (_p, _t, i) => hash(seed, i),
  /** Value noise over space, drifting with time (`speed` units a second along y), 0..1. */
  noise: (scale = 0.4, speed = 0.3, seed = 3): Field => (p, t) => clamp(0.5 + 0.5 * noise3(p[0] * scale, p[1] * scale + t * speed, p[2] * scale, seed)),
  /** Index order 0..1 (the step effector): the one field that reads order, not place. */
  step: (n: number): Field => (_p, _t, i) => (n > 1 ? i / (n - 1) : 0),
  /**
   * Sound as a field: `level(t)` (an AudioData envelope, a hit pulse, any function of film time) read at each clone's own
   * time. `from` a point: the time is t - distance / speed, so a beat leaves the centre as a ring. `writeAxis`: a playhead
   * crossing that axis at `speed` from `t0` writes each clone with the level at the second it passed it and holds it (a
   * waveform drawn as it plays). Silence before a clone's time.
   */
  audio: (level: (t: number) => number, o: { from?: V3; speed?: number; writeAxis?: 0 | 1 | 2; origin?: number; t0?: number; gain?: number } = {}): Field => (p, t) => {
    const speed = o.speed ?? 6, g = o.gain ?? 1;
    if (o.writeAxis !== undefined) {
      const at = (o.t0 ?? 0) + (p[o.writeAxis] - (o.origin ?? 0)) / speed;
      return t < at ? 0 : clamp(level(at) * g);
    }
    const tt = t - (o.from ? len3(p, o.from) / speed : 0);
    return tt < (o.t0 ?? -Infinity) ? 0 : clamp(level(tt) * g);
  },
  /** Two fields multiplied (a wave only inside a sphere). */
  mul: (a: Field, b: Field): Field => (p, t, i) => a(p, t, i) * b(p, t, i),
  /** The larger of two fields. */
  max: (a: Field, b: Field): Field => (p, t, i) => Math.max(a(p, t, i), b(p, t, i)),
};

/** A sound level for fields.audio from a film's AudioData: the envelope `feature`, or the voice's word onsets where it is silent (a narrated film without music). */
export const audioLevel = (au: AudioData, feature = 'rms') => (t: number) => Math.max(au.env(feature, t), au.env('vocal', t), au.hit('vocal', t, 0.16) * 0.85);

// --------------------------------------------------------------------------------------------------------- effects --

export interface EffectProps {
  /** Moved by this much at full weight (world units or px). */
  pos?: V3;
  /** Turned by this much (radians, Euler XYZ). */
  rot?: V3;
  /** Scaled by this (a number or per axis); 0 shrinks it to nothing at full weight. */
  scale?: number | V3;
  /** Tinted toward this linear colour by the weight: a multiplier of the clone's own colour (white leaves it as it is; past 1 lights it). */
  color?: RGB;
  /** The weight is the clone's visibility (it grows from nothing with it unless `pos`/`scale` say otherwise). */
  show?: boolean;
  /**
   * The effect lands over `dur` seconds from `at`, each clone `stagger`ed by where it is (motion.ts stagger's options:
   * from a point, the centre or the edges, eased, seeded jitter), along `ease` (default EASE.enter; a spring with `spring`).
   */
  delay?: StaggerOpts & { at: number; dur: number; ease?: (x: number) => number; spring?: boolean };
  /** Pushed apart: each clone moved out of its neighbours within `push` (units), as far as the weight says. */
  push?: number;
  /** The weight turned over (1 - w): the effect is where the clones come FROM, so with `delay` they arrive at rest (a build). */
  invert?: boolean;
}

type Effector = (s: CloneState, c: Clone, t: number) => void;

/** Clones with their effectors: `at(t)` evaluates them; the renderers apply the result. */
export class Clones<S = unknown> {
  private fx: Effector[] = [];
  private dropAt = Infinity;
  private bake: Bake | null = null;
  constructor(readonly list: Clone<S>[]) {}
  get n() { return this.list.length; }

  /** An effector: `field` weights `props` per clone (see EffectProps). Chainable; applied in the order added. */
  effect(field: Field, props: EffectProps): this {
    const d = props.delay, delays = d ? stagger(this.list.map((c) => c.p), d) : null, curve = d?.ease ?? EASE.enter;
    const push = props.push ? this.pushOffsets(props.push) : null;
    const sc: V3 | null = props.scale === undefined ? null : typeof props.scale === 'number' ? [props.scale, props.scale, props.scale] : props.scale;
    this.fx.push((s, c, t) => {
      let w = field(c.p, t, c.i);
      if (d) { const x = (t - d.at - delays![c.i]!) / Math.max(1e-6, d.dur); w *= d.spring ? (x <= 0 ? 0 : spring(x * d.dur, 0.7, 2.2 / Math.max(0.3, d.dur))) : curve(clamp(x)); }
      if (props.invert) w = 1 - w;
      if (props.pos) for (let k = 0; k < 3; k++) s.p[k] += props.pos[k]! * w;
      if (push) for (let k = 0; k < 3; k++) s.p[k] += push[c.i]![k]! * w;
      if (props.rot) for (let k = 0; k < 3; k++) s.r[k] += props.rot[k]! * w;
      if (sc) for (let k = 0; k < 3; k++) s.s[k] *= 1 + (sc[k]! - 1) * w;
      if (props.color) { const b = s.color ?? WHITE; s.color = b.map((v, k) => v + (props.color![k]! - v) * clamp(w)) as RGB; }
      if (props.show) s.on *= clamp(w);
    });
    return this;
  }

  /** Your own effector: any pure function of the state, the clone and t (a preset's pose, a custom field). */
  use(fx: Effector): this { this.fx.push(fx); return this; }

  /**
   * From film second `at` each clone follows rigid body i of a physics bake (physics.ts physicsBake, made from these
   * clones' poses at `at` with `bodies()`): the field drops, pours or is knocked over.
   */
  drop(bake: Bake, at: number): this { this.bake = bake; this.dropAt = at; return this; }

  /** Every clone's state at t: its rest pose through the effectors (a pure function of t). */
  at(t: number): CloneState[] {
    return this.list.map((c) => {
      const s: CloneState = { p: [...c.p], r: [...c.r], s: [...c.s], color: null, on: 1 };
      for (const f of this.fx) f(s, c, t);
      if (this.bake && t >= this.dropAt) {
        const v = this.bake.at(t - this.dropAt, c.i);
        s.p = [v[0]!, v[1]!, v[2]!];
        E.setFromQuaternion(Q.set(v[3]!, v[4]!, v[5]!, v[6]!));
        s.r = [E.x, E.y, E.z];
      }
      return s;
    });
  }

  /**
   * Each clone at `t` as a box body for physicsBake (physics.ts): its place (the box's centre), its turn, `half` its
   * half-extents scaled with it, `more` any other BodySpec fields (drop, vel, spin, bounce). Bake them, then drop().
   */
  bodies(t: number, half: V3, more: Partial<BodySpec> = {}): BodySpec[] {
    return this.at(t).map((s) => ({ shape: 'box', size: [half[0] * s.s[0], half[1] * s.s[1], half[2] * s.s[2]], at: s.p, rot: s.r, ...more }));
  }

  /**
   * The states onto an InstancedMesh: instance k takes clone idx[k] (default clone k), its place, turn, size times visibility
   * and its tint where one was set; `st` a state already evaluated at t (one evaluation shared by several meshes).
   */
  toInstanced(mesh: THREE.InstancedMesh, t: number, idx?: number[], st = this.at(t)) {
    const ids = idx ?? st.map((_, i) => i);
    for (let k = 0; k < Math.min(ids.length, mesh.count); k++) {
      const s = st[ids[k]!]!;
      mesh.setMatrixAt(k, M.compose(P.set(...s.p), Q.setFromEuler(E.set(...s.r)), SV.set(s.s[0] * s.on, s.s[1] * s.on, s.s[2] * s.on)));
      if (s.color) mesh.setColorAt(k, C.setRGB(...s.color, THREE.LinearSRGBColorSpace));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    return st;
  }

  /** The states onto objects (MediaPlanes' meshes, cards, glyph planes): object i takes clone i; a hidden clone hides it. */
  toObjects(objs: THREE.Object3D[], t: number) {
    const st = this.at(t);
    objs.forEach((o, i) => {
      const s = st[i];
      if (!s) return;
      o.position.set(...s.p); o.rotation.set(...s.r); o.scale.set(s.s[0] * s.on, s.s[1] * s.on, s.s[2] * s.on);
      o.visible = s.on > 1e-3;
    });
    return st;
  }

  /**
   * The states drawn as Canvas2D tiles or glyphs, far ones first: `project` maps a clone's place to the screen [x, y,
   * depth, size scale] (default x, y as px, z as depth, scale 1), `draw` draws one at the canvas' origin (it is
   * translated, turned by r[2] and scaled for you).
   */
  draw2D(c: CanvasRenderingContext2D, t: number, draw: (c: CanvasRenderingContext2D, s: CloneState, clone: Clone<S>) => void, project: (p: V3) => [number, number, number, number] = (p) => [p[0], p[1], p[2], 1]) {
    const st = this.at(t), order = st.map((s, i) => ({ s, i, q: project(s.p) })).filter((x) => x.s.on > 1e-3).sort((a, b) => b.q[2] - a.q[2]);
    for (const { s, i, q } of order) {
      c.save();
      c.translate(q[0], q[1]); c.rotate(s.r[2]); c.scale(s.s[0] * q[3] * s.on, s.s[1] * q[3] * s.on);
      draw(c, s, this.list[i]!);
      c.restore();
    }
    return st;
  }

  /** For `push`: each clone's way out of its neighbours within `r` (a few relaxation passes over the rest layout, at make time). */
  private pushOffsets(r: number): V3[] {
    const p = this.list.map((c) => [...c.p] as V3);
    for (let pass = 0; pass < 8; pass++) for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
      const d = len3(p[i]!, p[j]!);
      if (d >= r || d < 1e-9) continue;
      const k = (r - d) / d / 2;
      for (let a = 0; a < 3; a++) { const v = (p[j]![a]! - p[i]![a]!) * k; p[i]![a]! -= v; p[j]![a]! += v; }
    }
    return p.map((q, i) => [q[0] - this.list[i]!.p[0], q[1] - this.list[i]!.p[1], q[2] - this.list[i]!.p[2]]);
  }
}

const WHITE: RGB = [1, 1, 1];
const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(), SV = new THREE.Vector3(), C = new THREE.Color();

// --------------------------------------------------------------------------------------------------------- presets --

/**
 * coverflow (awesome-ai-motion's Nº 560, MIT, its pose ported): cards in a row, the one at `focus(t)` (a fractional
 * index: tween it between cards) square-on and largest, the others turned 45 degrees away, pushed back and smaller.
 * `width` the card's width in world units. Use on clone({ layout: 'stack', n }) or any card clones.
 */
export function coverflow<S>(cards: Clones<S>, focus: (t: number) => number, width = 1): Clones<S> {
  return cards.use((s, c, t) => {
    const d = c.i - focus(t), a = Math.abs(d);
    // (the source's pose: x d*285, z -|d|*155, rotationY -sign(d)*45, scale 1 - min(.3, |d|*.1), a 300 px card; the turn
    // eased through the middle card so a moving focus never snaps it)
    s.p = [d * 0.95 * width, 0, -a * 0.52 * width];
    s.r = [0, -Math.sign(d) * Math.min(1, a * 2) * (Math.PI / 4), 0];
    const k = 1 - Math.min(0.3, a * 0.1);
    s.s = [k, k, k];
  });
}

/**
 * splitTilt (HyperFrames' split-tilt-cards, Apache-2.0, its envelope ported): two cards land from the wings with a
 * mirrored book-open tilt (+18 and -18 degrees about y), the left over 1.1 s from `at`, the right 0.2 s later, each from
 * 26% of `span` out and 0.85 its size (power3.out), then an idle float phase-opposed, 0.6% of `span` a 2 s cycle.
 * Use on clone({ layout: 'grid', cols: 2, n: 2, pitch }).
 */
export function splitTilt<S>(pair: Clones<S>, at: number, span = 4): Clones<S> {
  const out3 = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
  return pair.use((s, c, t) => {
    const side = c.i === 0 ? -1 : 1, k = out3((t - at - 0.2 * c.i) / 1.1), idle = t - at - 2.15;
    s.p[0] += side * 0.26 * span * (1 - k);
    s.p[1] += idle > 0 ? -side * 0.006 * span * Math.sin((idle / 2) * Math.PI * 2) : 0;
    s.r[1] += -side * (18 * Math.PI) / 180;
    const sc = 0.85 + 0.15 * k;
    s.s = [s.s[0] * sc, s.s[1] * sc, s.s[2] * sc];
    s.on *= clamp((t - at - 0.2 * c.i) / 0.5);
  });
}

export type FieldShape = 'cubes' | 'cards' | 'dots' | 'avatars';
export interface InstancedFieldOpts {
  shape?: FieldShape;
  /** The layout: 'rings' (concentric squares), 'grid', 'spiral' (phyllotaxis) or 'wave' (a grid whose heights roll). */
  pattern?: 'rings' | 'grid' | 'spiral' | 'wave';
  /** The materials, one per colour band (World.mats: satin, matte, glow...): ring k (or the checker) takes mats[k % n]. */
  mats: THREE.Material[];
  /** How many: rings for 'rings' (default 9), else clones (default 196). */
  n?: number;
  pitch?: number;
  /** A cube's size as a share of the pitch (default 0.78). */
  fill?: number;
  /** When it builds (film seconds): cubes rise from below the floor, staggered out from the centre. */
  at: number;
  /** Seconds the build takes from the first to the last clone (default 1.4). */
  span?: number;
  /** Rings filled every `gap + 1` (default 1: one empty lane between, the wire floor showing through). */
  gap?: number;
  /** An atlas texture for cards and avatars, `tiles` across and down: clone i shows tile i % (tiles^2). */
  atlas?: { tex: THREE.Texture; tiles: number };
  seed?: number;
}

/**
 * The cube field (Pulse It's isometric field at 9 s): clones of one rounded shape as one
 * InstancedMesh on a wire floor, built ring by ring out from the centre on `at`, banded in the brand's materials; the
 * floor's lines and node dots drawn into a LineBatch (stage.lines) by `floor()`. Add effectors to `clones` (a wave, a
 * sound field) before rendering; the orbit is `orbitShots`.
 */
export class InstancedField {
  readonly group = new THREE.Group();
  readonly meshes: THREE.InstancedMesh[] = [];
  readonly clones: Clones<number>;
  private byMat: number[][] = [];
  private extent: number;
  constructor(readonly o: InstancedFieldOpts) {
    const pattern = o.pattern ?? 'rings', pitch = o.pitch ?? 1, shape = o.shape ?? 'cubes', f = o.fill ?? 0.78, mats = o.mats;
    if (!mats.length) throw new Error('InstancedField: at least one material');
    const base = pattern === 'rings' ? clone<number>({ layout: 'rings', rings: o.n ?? 9, gap: o.gap ?? 1, pitch })
      : pattern === 'spiral' ? clone<number>({ layout: 'spiral', n: o.n ?? 196, pitch })
      : clone<number>({ layout: 'grid', n: o.n ?? 196, pitch });
    // the band each clone is drawn in: its ring (rings), its ring of the sunflower (spiral) or a checker (grid, wave)
    const band = (c: Clone) => pattern === 'grid' || pattern === 'wave' ? (Math.round(c.p[0] / pitch) + Math.round(c.p[2] / pitch)) & 1 : Math.round(c.u * 8);
    base.list.forEach((c) => { c.src = band(c) % mats.length; });
    this.clones = base;
    this.extent = Math.max(...base.list.map((c) => Math.max(Math.abs(c.p[0]), Math.abs(c.p[2])))) + pitch;
    const geo = shape === 'cubes' ? new RoundedBoxGeometry(pitch * f, pitch * f, pitch * f, 3, pitch * f * 0.08)
      : shape === 'dots' ? new THREE.SphereGeometry(pitch * f * 0.5, 24, 16)
      : shape === 'avatars' ? new THREE.CylinderGeometry(pitch * f * 0.5, pitch * f * 0.5, pitch * 0.06, 48).rotateX(Math.PI / 2)
      : new RoundedBoxGeometry(pitch * f, pitch * f * 1.4, pitch * 0.05, 2, pitch * 0.03);
    if (shape !== 'cubes' && shape !== 'dots') geo.translate(0, (shape === 'cards' ? pitch * f * 0.7 : pitch * f * 0.5) + 0.002, 0);
    else geo.translate(0, pitch * f * 0.5, 0);
    mats.forEach((mat, m) => {
      const idx = base.list.filter((c) => c.src === m).map((c) => c.i);
      this.byMat.push(idx);
      const material = o.atlas && (shape === 'cards' || shape === 'avatars') ? atlasMaterial(mat, o.atlas) : mat;
      const mesh = new THREE.InstancedMesh(geo, material, Math.max(1, idx.length));
      mesh.count = idx.length;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      if (o.atlas) mesh.geometry.setAttribute('tile', new THREE.InstancedBufferAttribute(Float32Array.from(idx, (i) => i % (o.atlas!.tiles * o.atlas!.tiles)), 1));
      this.meshes.push(mesh);
      this.group.add(mesh);
    });
    // the build: up from under the floor, out from the centre by distance (never in index order), a spring landing
    this.clones.effect(fields.all(), { pos: [0, -pitch * 1.6, 0], scale: 0, invert: true, delay: { at: o.at, dur: 0.55, from: 'center', span: o.span ?? 1.4, ease: EASE.enter, seed: o.seed } });
    if (pattern === 'wave') this.clones.use((s, c, t) => { s.p[1] += 0.35 * pitch * Math.sin(c.p[0] * 0.9 / pitch + c.p[2] * 0.6 / pitch - (t - o.at) * 2.2); });
  }

  update(t: number) {
    const st = this.clones.at(t);
    this.meshes.forEach((mesh, m) => this.clones.toInstanced(mesh, t, this.byMat[m], st));
    return st;
  }

  /**
   * The wire floor (hairlines a pitch apart across the field, drawn on from the centre as the build starts, then a sparse
   * diagonal web) and node dots at its crossings in `node` (the brand's accent): into a 3D LineBatch such as stage.lines
   * (widths in px: `width` the hairline's, default 1.6; a node 4.5 times it).
   */
  floor(lb: LineBatch, t: number, o: { line?: RGB; node?: RGB; width?: number } = {}) {
    const pitch = this.o.pitch ?? 1, R = this.extent + pitch * 2, k = EASE.enter(clamp((t - this.o.at + 0.3) / 0.9)), line = o.line ?? [0.5, 0.52, 0.6], node = o.node ?? [1, 1, 1];
    if (k <= 0) return;
    const w = o.width ?? 1.6, h = -0.001, step = pitch * 2, reach = R * k;
    for (let x = -Math.floor(R / step) * step; x <= R; x += step) {
      lb.seg(x, h, -reach, x, h, reach, w, ...line, 0.55);
      lb.seg(-reach, h, x, reach, h, x, w, ...line, 0.55);
    }
    // (a few long diagonals out of the field: the web the gold's floor runs off into the dark)
    for (let a = 0; a < 8; a++) { const ang = Math.PI / 8 + (a * Math.PI) / 4; lb.seg(0, h, 0, Math.cos(ang) * reach * 1.6, h, Math.sin(ang) * reach * 1.6, w, ...line, 0.35); }
    const rnd = mulberry32(this.o.seed ?? 11);
    for (let x = -Math.floor(R / step) * step; x <= R; x += step) for (let z = -Math.floor(R / step) * step; z <= R; z += step) {
      if (rnd() > 0.22 || Math.hypot(x, z) > reach) continue;
      lb.seg(x, h + 0.01, z, x, h + 0.01, z, w * 4.5, ...node, 1);
    }
  }
}

/** Points cards' and avatars' maps at their tile of an atlas (`tile` per instance; a disc for avatars is the geometry's own). */
function atlasMaterial(mat: THREE.Material, atlas: { tex: THREE.Texture; tiles: number }) {
  const m = mat.clone() as THREE.MeshStandardMaterial;
  m.map = atlas.tex;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tiles = { value: atlas.tiles };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float tile; uniform float tiles;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\n vMapUv = (vec2(mod(tile, tiles), tiles - 1.0 - floor(tile / tiles)) + vMapUv) / tiles;\n#endif');
  };
  m.customProgramCacheKey = () => `atlas${atlas.tiles}`;
  return m;
}

/**
 * An orbit as Shots keys: round `at`, from angle `from` to `to` (radians, 0 on +z) between film seconds t0 and t1, its
 * `radius` and `height` held or moving [from, to] with it (an orbit that pulls back or cranes down), in `steps` keyed
 * moves eased as one long move (EASE.cam: eases off, most of the travel early, a slow settle).
 */
export function orbitShots(at: V3, o: { t0: number; t1: number; radius: number | [number, number]; height: number | [number, number]; from?: number; to?: number; fov?: number; steps?: number }): Shot[] {
  const n = o.steps ?? 8, a0 = o.from ?? 0, a1 = o.to ?? Math.PI / 3, span = (v: number | [number, number], k: number) => (typeof v === 'number' ? v : v[0] + (v[1] - v[0]) * k);
  return Array.from({ length: n + 1 }, (_, i) => {
    const k = EASE.cam(i / n), a = a0 + (a1 - a0) * k, R = span(o.radius, k), t = o.t0 + ((o.t1 - o.t0) * i) / n;
    return { t, pos: [at[0] + Math.sin(a) * R, at[1] + span(o.height, k), at[2] + Math.cos(a) * R], at, fov: o.fov, move: i ? (o.t1 - o.t0) / n : undefined, ease: (x: number) => x };
  });
}

// --------------------------------------------------------------------------------------------------- constellation --

interface Star extends SimulationNodeDatum { id: number; z: number; vz: number; depth: number; parent: number }

/**
 * Labels in 3D round a hub (Pulse It's spinning node graph, 26-30 s): a d3-force bake with z (links to each
 * label's parent, a 3D charge, a pull to the hub's plane), each label a card (a gradient-filled box, its type at the
 * size it is seen at), edges and corner nodes in a LineBatch, the hub a lit square. On `at` they burst out of the hub,
 * staggered by their graph distance and place, on springs; turn the camera round it with orbitShots. `box` fits the bake
 * into half-extents per axis (a tall frame takes the graph tall).
 */
export class Constellation {
  readonly group = new THREE.Group();
  readonly cards: THREE.Mesh[] = [];
  readonly clones: Clones<string>;
  private links: [number, number][] = [];
  private tex: THREE.CanvasTexture[] = [];
  constructor(labels: string[], o: { at: number; family: string; spread?: number; box?: V3; parents?: number[]; fill?: RGB; edge?: RGB; type?: string; cap?: number; seed?: number; px?: number }) {
    const n = labels.length, spread = o.spread ?? 2.4, rnd = mulberry32(o.seed ?? 5);
    // (each label hangs off the hub or off an earlier label: two levels read as a graph, not a starburst)
    const parents = o.parents ?? labels.map((_, i) => (i < Math.min(6, n) ? -1 : Math.floor(rnd() * Math.min(6, i))));
    const nodes: Star[] = labels.map((_, i) => ({ id: i, x: (rnd() - 0.5) * spread, y: (rnd() - 0.5) * spread, z: (rnd() - 0.5) * spread, vz: 0, depth: parents[i]! < 0 ? 1 : 2, parent: parents[i]! }));
    this.links = nodes.map((s) => [s.parent, s.id]);
    const sim = forceSimulation<Star>(nodes).alphaDecay(0.02).velocityDecay(0.35).stop();
    // (d3 integrates x and y; z is integrated here with the same decay, so one bake places all three)
    sim.force('star', (alpha: number) => {
      for (const s of nodes) {
        const p = s.parent < 0 ? { x: 0, y: 0, z: 0 } : nodes[s.parent]!, want = s.parent < 0 ? spread : spread * 0.55;
        const dx = s.x! - p.x!, dy = s.y! - p.y!, dz = s.z - p.z, d = Math.hypot(dx, dy, dz) || 1e-3, k = ((d - want) / d) * alpha * 0.4;
        s.vx! -= dx * k; s.vy! -= dy * k; s.vz -= dz * k;
        for (const q of nodes) {
          if (q === s) continue;
          const ex = s.x! - q.x!, ey = s.y! - q.y!, ez = s.z - q.z, e2 = ex * ex + ey * ey * 4 + ez * ez + 1e-3, f = (alpha * 0.16 * spread * spread) / e2;
          s.vx! += ex * f; s.vy! += ey * f * 2; s.vz += ez * f;
        }
        s.vz -= s.z * alpha * 0.05;
        s.z += s.vz *= 0.65;
      }
    });
    sim.tick(300);
    // (the bake fitted into `box`, its half-extents per axis: a tall frame takes the graph tall)
    if (o.box) for (const [k, key] of ([[0, 'x'], [1, 'y'], [2, 'z']] as const)) { const m = Math.max(1e-6, ...nodes.map((s) => Math.abs(s[key]!))); for (const s of nodes) s[key] = (s[key]! / m) * o.box[k]!; }
    const base = new Clones<string>(nodes.map((s, i) => ({ i, p: [s.x!, s.y!, s.z] as V3, r: [0, 0, 0] as V3, s: [1, 1, 1] as V3, u: s.depth / 2, src: labels[i]! })));
    const delays = stagger(base.list.map((c) => [...c.p, c.u * spread * 1.5]), { from: [0, 0, 0, 0], span: 0.9, seed: o.seed });
    // the burst: each label from the hub to its place on a spring (a little past it, back), growing from nothing
    this.clones = base.use((s, c, t) => {
      const x = t - o.at - delays[c.i]!, k = x <= 0 ? 0 : spring(x, 0.62, 1.6);
      s.p = s.p.map((v) => v * k) as V3;
      s.on *= clamp(x / 0.18);
    });
    const fill = o.fill ?? [0.12, 0.2, 0.95], edge = o.edge ?? [0.9, 0.92, 1];
    labels.forEach((text, i) => {
      const cap = (o.cap ?? 0.16) * (nodes[i]!.depth === 1 ? 1.25 : 0.85);
      const { mesh, tex } = labelCard(text, o.family, cap, fill, edge, o.px ?? 96, o.type);
      this.cards.push(mesh); this.tex.push(tex); this.group.add(mesh);
    });
  }

  /** The labels at t, each card square-on to the camera (a billboard: its type never reads edge-on as the camera orbits). */
  update(t: number, cam: THREE.Camera) {
    const st = this.clones.toObjects(this.cards, t);
    for (const m of this.cards) m.quaternion.copy(cam.quaternion);
    return st;
  }

  /** The edges (hub to label, label to label) and each card's corner nodes, plus the hub's square, into a 3D LineBatch (widths in px). */
  lines(lb: LineBatch, t: number, o: { line?: RGB; node?: RGB; hub?: RGB } = {}) {
    const st = this.clones.at(t), line = o.line ?? [0.55, 0.6, 1], node = o.node ?? [1, 1, 1], hub = o.hub ?? [0.35, 0.5, 1.6];
    for (const [a, b] of this.links) {
      const s = st[b]!, from = a < 0 ? [0, 0, 0] : st[a]!.p;
      if (s.on <= 0) continue;
      lb.seg(from[0]!, from[1]!, from[2]!, s.p[0], s.p[1], s.p[2], 1.6, ...line, 0.85 * s.on);
    }
    // the hub: a lit square outlined, its glow past white
    const h = 0.09, sq: V3[] = [[-h, -h, 0], [h, -h, 0], [h, h, 0], [-h, h, 0]];
    sq.forEach((p, i) => { const q = sq[(i + 1) % 4]!; lb.seg(...p, ...q, 3, ...hub, 1); });
    lb.seg(0, 0, 0, 0, 0, 0, 16, ...hub.map((v) => v * 0.6) as RGB, 0.9);
    // each card's corners: four white nodes on its box (the gold's handles)
    this.cards.forEach((m, i) => {
      const s = st[i]!;
      if (s.on <= 0.5) return;
      const w = (m.geometry as THREE.PlaneGeometry).parameters.width * s.s[0] * s.on / 2, hh = (m.geometry as THREE.PlaneGeometry).parameters.height * s.s[1] * s.on / 2;
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        P.set(sx * w * 0.94, sy * hh * 0.86, 0.002).applyQuaternion(m.quaternion).add(m.position);
        lb.seg(P.x, P.y, P.z, P.x, P.y, P.z, 6, ...node, s.on);
      }
    });
  }

  dispose() { this.tex.forEach((x) => x.dispose()); this.cards.forEach((m) => { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }); }
}

/** A label's card: a box filled with a gradient from `fill` to a deeper tone, a hairline border, its text in `family`; `cap` its cap height in world units. */
function labelCard(text: string, family: string, cap: number, fill: RGB, edge: RGB, px: number, type = '#F4F6FF') {
  const s = px * SCALE, padX = s * 0.42, padY = s * 0.3, cv = document.createElement('canvas'), g = cv.getContext('2d')!;
  g.font = font(family, s);
  const m = g.measureText(text), capPx = g.measureText('H').actualBoundingBoxAscent;
  cv.width = Math.ceil(m.width + padX * 2); cv.height = Math.ceil(capPx + padY * 2);
  const hex = (c: RGB, k = 1) => `rgb(${c.map((v) => Math.round(255 * Math.pow(clamp(v * k), 1 / 2.2))).join(',')})`;
  const gr = g.createLinearGradient(0, 0, cv.width, cv.height);
  // (dark at its left, the accent rising to a glow at its right: a lit glass box, never a flat chip)
  gr.addColorStop(0, hex(fill, 0.06)); gr.addColorStop(0.55, hex(fill, 0.55)); gr.addColorStop(1, hex(fill, 1.4));
  g.fillStyle = gr; g.fillRect(0, 0, cv.width, cv.height);
  g.strokeStyle = hex(edge, 0.8); g.lineWidth = Math.max(1, s * 0.025); g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, cv.width - g.lineWidth, cv.height - g.lineWidth);
  g.font = font(family, s); g.fillStyle = type; g.textBaseline = 'alphabetic'; g.fillText(text, padX, padY + capPx);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.minFilter = THREE.LinearMipmapLinearFilter;
  const k = cap / capPx, mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(cv.width * k, cv.height * k), mat);
  mesh.frustumCulled = false;
  return { mesh, tex };
}

// ----------------------------------------------------------------------------------------------------------- ribbon --

/**
 * A ribbon (Pluto's satin band sweeping in front of and behind its hero): a flat band `width` wide along a
 * CatmullRom through `points`, turning `twist` times over its length, its ends tapered; drawn in any material (World.mats
 * satin or matte in the brand's colour) and depth-tested, so it passes in front of and behind the hero by where it runs.
 * `reveal(a, b)` shows the part between shares a and b of its length (drawRange: a ribbon drawn on, or swept through).
 */
export class Ribbon {
  readonly mesh: THREE.Mesh;
  private seg: number;
  constructor(points: V3[], mat: THREE.Material, o: { width?: number; twist?: number; segments?: number; taper?: number; closed?: boolean } = {}) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), o.closed ?? false, 'centripetal');
    const n = (this.seg = o.segments ?? 400), w = o.width ?? 0.35, twist = (o.twist ?? 0.5) * Math.PI * 2, taper = o.taper ?? 0.08;
    const frames = curve.computeFrenetFrames(n, o.closed ?? false), pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
    const p = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3();
    for (let i = 0; i <= n; i++) {
      const u = i / n, a = twist * u, half = (w / 2) * Math.min(1, u / taper, (1 - u) / taper);
      curve.getPointAt(u, p);
      // the band's width along the frame's normal turned by the twist; its face along the binormal turned the same
      side.copy(frames.normals[i]!).multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i]!, Math.sin(a));
      up.copy(frames.binormals[i]!).multiplyScalar(Math.cos(a)).addScaledVector(frames.normals[i]!, -Math.sin(a));
      for (const sgn of [-1, 1]) { pos.push(p.x + side.x * half * sgn, p.y + side.y * half * sgn, p.z + side.z * half * sgn); nrm.push(up.x, up.y, up.z); uv.push(u, sgn < 0 ? 0 : 1); }
      if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    (mat as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  /** Shows the band between shares `a` and `b` of its length (0..1). */
  reveal(a: number, b: number) {
    const i0 = Math.floor(clamp(a) * this.seg), i1 = Math.ceil(clamp(b) * this.seg);
    this.mesh.geometry.setDrawRange(i0 * 6, Math.max(0, i1 - i0) * 6);
    this.mesh.visible = i1 > i0;
  }

  dispose() { this.mesh.geometry.dispose(); }
}
