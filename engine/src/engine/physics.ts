// Physics as a bake: every simulation here runs once, from 0, in a scene's async init(), at a fixed step, and
// stores each step; a frame reads its time from the bake (Bake.at), so any frame is the same seeked cold as after a
// playthrough and the motion-blur sub-frames read between steps. One contract, three solvers:
//   physicsBake  rigid bodies (Rapier3D, Apache-2.0) at 120 Hz: cards pouring into a pile, a stack falling, blocks knocked
//                over; boxes, balls and cylinders, each let go at its own second; `Cards` draws hundreds of them as one
//                InstancedMesh whose faces are tiles of an atlas of real pictures (cardAtlas).
//   packBake     2D packing (d3-force's forceCollide): bubbles or tiles pushed apart round a centre, each its own radius.
//   verletBake   ropes, cloth and soft bodies as points and sticks (Verlet, Jakobsen's relaxation): a rope is a 1-D chain,
//                cloth a grid, a soft body a ring held to its rest shape; any point pinned to an Anchor: a fixed point, a
//                function of time (a bone through boneAnchor, a footage track through trackAnchor, a moving prop).
//
//   const bake = await physicsBake({ bodies, seconds: this.ctx.end - this.ctx.start });   // in init()
//   bake.pose(f.t - this.ctx.start, i, matrix);                                            // in render(): body i at t
//   const rope = verletBake({ parts: [rope([0, 3, 0], [0, 1, 0], 12)], seconds: 6 });      // a hung letter's string
// Pyro, smoke and liquids are never simulated here: a CC0 element composited with depth (ENGINE.md section 7.4).
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { forceSimulation, forceCollide, forceX, forceY, type SimulationNodeDatum } from 'd3-force';
import { mulberry32 } from './util';

export type V3 = [number, number, number];

/**
 * A baked simulation: `stride` floats an item, `count` items, one row a step at `hz` from 0 to `seconds`. `at(t, i)`
 * reads item i at t (seconds from the bake's start) between its two steps; before 0 the first row, past the end the last.
 * @internal
 */
export class Bake {
  readonly steps: number;
  /** Each item's second it enters (rigid bodies' `drop`): before it, `instances` draws it at zero size. */
  born: number[] = [];
  constructor(readonly data: Float32Array, readonly count: number, readonly stride: number, readonly hz: number, readonly quat = false) {
    this.steps = data.length / (count * stride) - 1;
  }
  get seconds() { return this.steps / this.hz; }

  /** Item i at t into `out` (its `stride` floats); a rotation (rigid bodies: floats 3..6) is interpolated the short way and renormalised. */
  at(t: number, i: number, out: Float32Array | number[] = new Float32Array(this.stride)) {
    const x = Math.min(Math.max(t * this.hz, 0), this.steps), s0 = Math.floor(x), s1 = Math.min(s0 + 1, this.steps), k = x - s0;
    const a = (s0 * this.count + i) * this.stride, b = (s1 * this.count + i) * this.stride, d = this.data;
    for (let j = 0; j < this.stride; j++) out[j] = d[a + j]! + (d[b + j]! - d[a + j]!) * k;
    if (this.quat) {
      // (q and -q are one rotation: blend toward whichever is nearer, so a body never spins the long way between steps)
      const dot = d[a + 3]! * d[b + 3]! + d[a + 4]! * d[b + 4]! + d[a + 5]! * d[b + 5]! + d[a + 6]! * d[b + 6]!;
      if (dot < 0) for (let j = 3; j < 7; j++) out[j] = d[a + j]! - (d[b + j]! + d[a + j]!) * k;
      const n = Math.hypot(out[3]!, out[4]!, out[5]!, out[6]!) || 1;
      for (let j = 3; j < 7; j++) out[j]! /= n;
    }
    return out;
  }

  /** A rigid body's pose at t as a matrix (scaled by `scale`): set it on an instance or a mesh. */
  pose(t: number, i: number, m = new THREE.Matrix4(), scale: V3 = [1, 1, 1]) {
    const v = this.at(t, i, tmp7);
    return m.compose(P.set(v[0]!, v[1]!, v[2]!), Q.set(v[3]!, v[4]!, v[5]!, v[6]!), S.set(...scale));
  }

  /** Every body's pose at t onto an InstancedMesh's instances (body i = instance i); one not yet let go is not drawn. */
  instances(mesh: THREE.InstancedMesh, t: number, scale: V3 = [1, 1, 1]) {
    for (let i = 0; i < Math.min(this.count, mesh.count); i++) mesh.setMatrixAt(i, this.pose(t, i, M, t < (this.born[i] ?? 0) ? [0, 0, 0] : scale));
    mesh.instanceMatrix.needsUpdate = true;
  }
}
const tmp7 = new Float32Array(7), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), M = new THREE.Matrix4();

// ---- rigid bodies -------------------------------------------------------------------------------------------------

/** A rigid body: its shape and size (a box's half-extents, a ball's radius, a cylinder's radius and half-height), where it starts and when it is let go. */
export interface BodySpec {
  shape: 'box' | 'ball' | 'cylinder';
  size: number[];
  at: V3;
  /** Euler angles (radians) it starts at. */
  rot?: V3;
  /** Its speed (units a second) and spin (radians a second) when let go. */
  vel?: V3;
  spin?: V3;
  /** Seconds from the bake's start it is let go (default 0): until then it holds at `at`, out of the world. */
  drop?: number;
  density?: number;
  /** Restitution 0..1 (default 0.15: card stock, not rubber) and friction (default 0.6). */
  bounce?: number;
  friction?: number;
  /** Fixed in place: a shelf, a wall, a step the others land on. */
  fixed?: boolean;
}

let rapierReady: Promise<void> | null = null;

/**
 * Rigid bodies stepped by Rapier3D at `hz` (default 120) for `seconds`, a floor at `ground` (default y 0; null none),
 * under `gravity` (default [0, -9.81, 0]: set the scene's units so a card is about 0.1 and a fall reads true).
 * Fast thin bodies (cards) use continuous collision, so none passes through the pile. Body i is item i of the Bake
 * (7 floats: position, then rotation as a quaternion x, y, z, w).
 */
export async function physicsBake(o: { bodies: BodySpec[]; seconds: number; ground?: number | null; gravity?: V3; hz?: number }): Promise<Bake> {
  await (rapierReady ??= RAPIER.init());
  const hz = o.hz ?? 120, steps = Math.max(1, Math.ceil(o.seconds * hz)), n = o.bodies.length;
  const world = new RAPIER.World(new RAPIER.Vector3(...(o.gravity ?? [0, -9.81, 0])));
  world.timestep = 1 / hz;
  try {
    if (o.ground !== null) world.createCollider(RAPIER.ColliderDesc.cuboid(500, 0.5, 500).setTranslation(0, (o.ground ?? 0) - 0.5, 0).setFriction(0.8));
    const bodies = o.bodies.map((b) => {
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(b.rot ?? [0, 0, 0])));
      const desc = (b.fixed ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true))
        .setTranslation(...b.at).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setLinvel(...(b.vel ?? [0, 0, 0])).setAngvel(new RAPIER.Vector3(...(b.spin ?? [0, 0, 0])));
      const body = world.createRigidBody(desc);
      const [a = 0.5, c = a, d = a] = b.size;
      const col = b.shape === 'ball' ? RAPIER.ColliderDesc.ball(a) : b.shape === 'cylinder' ? RAPIER.ColliderDesc.cylinder(c, a) : RAPIER.ColliderDesc.cuboid(a, c, d);
      world.createCollider(col.setDensity(b.density ?? 1).setRestitution(b.bounce ?? 0.15).setFriction(b.friction ?? 0.6), body);
      if ((b.drop ?? 0) > 0) body.setEnabled(false);
      return body;
    });
    const data = new Float32Array((steps + 1) * n * 7);
    const write = (s: number) => bodies.forEach((body, i) => {
      const p = body.translation(), r = body.rotation(), k = (s * n + i) * 7;
      data[k] = p.x; data[k + 1] = p.y; data[k + 2] = p.z; data[k + 3] = r.x; data[k + 4] = r.y; data[k + 5] = r.z; data[k + 6] = r.w;
    });
    write(0);
    for (let s = 1; s <= steps; s++) {
      const t = s / hz;
      o.bodies.forEach((b, i) => { if (!bodies[i]!.isEnabled() && t >= (b.drop ?? 0)) bodies[i]!.setEnabled(true); });
      world.step();
      write(s);
    }
    const bake = new Bake(data, n, 7, hz, true);
    bake.born = o.bodies.map((b) => b.drop ?? 0);
    return bake;
  } finally {
    world.free();
  }
}

/**
 * An atlas of `n` card faces cut from real pictures (canvases: loadImage(url, { canvas: true }) then mediaCanvas),
 * each a different crop of one of them at the card's aspect (`aspect` w/h, default 9/19.5: a phone screen), corners
 * rounded by `round` (share of the width) on `edge` (the card's rim colour). Tiles are seeded, so the pile is the same on
 * every render. { texture, tiles: [u, v, w, h] each }.
 */
export function cardAtlas(pics: CanvasImageSource[], o: { n?: number; aspect?: number; tile?: number; round?: number; edge?: string; seed?: number } = {}) {
  const n = Math.max(1, o.n ?? 64), aspect = o.aspect ?? 9 / 19.5, tw = o.tile ?? 96, th = Math.round(tw / aspect);
  const cols = Math.ceil(Math.sqrt((n * th) / tw)), rows = Math.ceil(n / cols);
  const cv = document.createElement('canvas');
  cv.width = cols * tw; cv.height = rows * th;
  const c = cv.getContext('2d')!, rnd = mulberry32(o.seed ?? 11), rim = Math.max(2, Math.round(tw * 0.045)), rr = tw * (o.round ?? 0.14);
  const tiles: [number, number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const x = (i % cols) * tw, y = Math.floor(i / cols) * th, pic = pics[i % pics.length]! as HTMLCanvasElement;
    const pw = pic.width as number, ph = pic.height as number;
    // a crop at the card's aspect, 45-100% of the picture's short side, somewhere inside it
    const z = 0.45 + 0.55 * rnd(), cw = Math.min(pw, ph * aspect) * z, ch = cw / aspect;
    c.save();
    c.beginPath(); c.roundRect(x + 1, y + 1, tw - 2, th - 2, rr); c.fillStyle = o.edge ?? '#F4F4F2'; c.fill();
    c.beginPath(); c.roundRect(x + 1 + rim, y + 1 + rim, tw - 2 - 2 * rim, th - 2 - 2 * rim, Math.max(1, rr - rim)); c.clip();
    c.drawImage(pic, rnd() * (pw - cw), rnd() * (ph - ch), cw, ch, x + rim, y + rim, tw - 2 * rim, th - 2 * rim);
    c.restore();
    tiles.push([x / cv.width, 1 - (y + th) / cv.height, tw / cv.width, th / cv.height]);
  }
  const texture = new THREE.CanvasTexture(cv);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return { texture, tiles };
}

/**
 * `count` cards as one InstancedMesh (a box `size` [w, h, d] each), each instance's two faces a tile of `atlas` (instance i
 * shows tile i mod tiles: a card landing face down still shows a picture), its rim in `back`. Lit (MeshStandardMaterial: the World's key, shadows and AO act on
 * it); pose it from a Bake with `bake.instances(cards.mesh, t)`. Three hundred and more cost one draw call.
 */
export class Cards {
  readonly mesh: THREE.InstancedMesh;
  constructor(count: number, size: V3, atlas: ReturnType<typeof cardAtlas>, o: { back?: THREE.Color | string; rough?: number } = {}) {
    const geo = new THREE.BoxGeometry(...size);
    const tile = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) tile.set(atlas.tiles[i % atlas.tiles.length]!, i * 4);
    geo.setAttribute('aTile', new THREE.InstancedBufferAttribute(tile, 4));
    const face = new THREE.MeshStandardMaterial({ map: atlas.texture, roughness: o.rough ?? 0.32, metalness: 0 });
    // (the face reads its own tile of the atlas: the box's uv 0..1 scaled into the instance's rectangle)
    face.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aTile;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = aTile.xy + uv * aTile.zw;\n#endif');
    };
    const back = new THREE.MeshStandardMaterial({ color: new THREE.Color(o.back ?? '#EDEDEA'), roughness: 0.55, metalness: 0 });
    // BoxGeometry's groups: +x, -x, +y, -y, +z (the face), -z
    this.mesh = new THREE.InstancedMesh(geo, [back, back, back, back, face, face], count);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
  }
  dispose() {
    this.mesh.geometry.dispose();
    const [back, , , , face] = this.mesh.material as THREE.MeshStandardMaterial[];
    face!.map?.dispose(); face!.dispose(); back!.dispose();
    this.mesh.dispose();
  }
}

// ---- 2D packing ---------------------------------------------------------------------------------------------------

/**
 * Bubbles or tiles packed round `center` (px) by d3-force: each item `r` (its radius, plus `pad`), pulled toward the
 * centre with `pull` (default 0.06), pushed apart by forceCollide, ticked `tps` (default 30: the pack settles in about two
 * seconds) times a second for `seconds`. Items start at their `at` (`pin`: held there, the hero the rest pack round),
 * else on a seeded ring `from` px out (default past the frame's corners: they rush in). Item i of the Bake is [x, y].
 */
export function packBake(items: { r: number; at?: [number, number]; pin?: boolean }[], o: { center: [number, number]; seconds: number; pad?: number; pull?: number; tps?: number; from?: number; seed?: number }): Bake {
  const tps = o.tps ?? 30, steps = Math.max(1, Math.ceil(o.seconds * tps)), n = items.length, rnd = mulberry32(o.seed ?? 5);
  const nodes: (SimulationNodeDatum & { r: number })[] = items.map((it) => {
    const a = rnd() * Math.PI * 2, d = (o.from ?? 1400) * (1 + 0.4 * rnd());
    const [x, y] = it.at ?? [o.center[0] + Math.cos(a) * d, o.center[1] + Math.sin(a) * d];
    return { x, y, r: it.r, ...(it.pin ? { fx: x, fy: y } : {}) };
  });
  const sim = forceSimulation(nodes).stop().alphaDecay(1 - Math.pow(0.001, 1 / steps))
    .force('x', forceX(o.center[0]).strength(o.pull ?? 0.06)).force('y', forceY(o.center[1]).strength(o.pull ?? 0.06))
    .force('collide', forceCollide<SimulationNodeDatum & { r: number }>((d) => d.r + (o.pad ?? 2)).iterations(3));
  const data = new Float32Array((steps + 1) * n * 2);
  const write = (s: number) => nodes.forEach((d, i) => { data[(s * n + i) * 2] = d.x!; data[(s * n + i) * 2 + 1] = d.y!; });
  write(0);
  for (let s = 1; s <= steps; s++) { sim.tick(); write(s); }
  return new Bake(data, n, 2, tps);
}

// ---- ropes, cloth, soft bodies ------------------------------------------------------------------------------------

/** Where a pinned point is: a fixed point, or a function of the bake's time (a bone, a track, a moving prop). */
export type Anchor = V3 | ((t: number) => V3);
const anchorAt = (a: Anchor, t: number): V3 => (typeof a === 'function' ? a(t) : a);

/** Points (each where it starts, `pin`ned to an anchor or free) and the sticks between them ([a, b], their rest length the start distance). */
export interface VerletPart {
  /** `release`: the second a pinned point is let go (a cloth's corner dropped, a rope cut). */
  points: { at: V3; pin?: Anchor; release?: number }[];
  sticks: [number, number][];
  /** A soft body: how hard each step pulls the points back toward their rest shape about their centre (0..1, default 0). */
  shape?: number;
}

/** A rope of `n` links from `from` (pinned there) to `to` (free unless `pinEnd`): a string, a cable, a pendulum's arm. */
export function rope(from: Anchor, to: V3, n: number, o: { pinEnd?: Anchor } = {}): VerletPart {
  const a = anchorAt(from, 0), points = Array.from({ length: n + 1 }, (_, i) => ({ at: a.map((v, k) => v + ((to[k]! - v) * i) / n) as V3 })) as VerletPart['points'];
  points[0]!.pin = from;
  if (o.pinEnd) points[n]!.pin = o.pinEnd;
  return { points, sticks: Array.from({ length: n }, (_, i) => [i, i + 1] as [number, number]) };
}

/** A cloth `size` [w, h] of [nx, ny] points hung from its top edge's `pins` (indices along it, default both corners), its top-left at `origin`, in the x-y plane. */
export function cloth(origin: V3, size: [number, number], [nx, ny]: [number, number], pins: number[] = [0, nx - 1]): VerletPart {
  const points: VerletPart['points'] = [], sticks: [number, number][] = [], id = (x: number, y: number) => y * nx + x;
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) points.push({ at: [origin[0] + (size[0] * x) / (nx - 1), origin[1] - (size[1] * y) / (ny - 1), origin[2]] });
  for (const x of pins) points[id(x, 0)]!.pin = points[id(x, 0)]!.at;
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    if (x + 1 < nx) sticks.push([id(x, y), id(x + 1, y)]);
    if (y + 1 < ny) sticks.push([id(x, y), id(x, y + 1)]);
    // (shear and bend sticks: without them the cloth folds like a net)
    if (x + 1 < nx && y + 1 < ny) sticks.push([id(x, y), id(x + 1, y + 1)], [id(x + 1, y), id(x, y + 1)]);
    if (x + 2 < nx) sticks.push([id(x, y), id(x + 2, y)]);
    if (y + 2 < ny) sticks.push([id(x, y), id(x, y + 2)]);
  }
  return { points, sticks };
}

/** A soft body: a ring of `n` points round `center` (radius r, in the x-y plane) with its spokes and its shape held at `shape` (default 0.08: jelly). */
export function blob(center: V3, r: number, n = 24, shape = 0.08): VerletPart {
  const points: VerletPart['points'] = [{ at: center }], sticks: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    points.push({ at: [center[0] + Math.cos(a) * r, center[1] + Math.sin(a) * r, center[2]] });
    sticks.push([0, i + 1], [i + 1, ((i + 1) % n) + 1], [i + 1, ((i + 2) % n) + 1]);
  }
  return { points, sticks, shape };
}

/**
 * Ropes, cloth and soft bodies (`parts`) stepped by position Verlet at `hz` (default 120) for `seconds`: `gravity`
 * (default [0, -9.81, 0]), `drag` (share of speed lost a second, default 0.4: air), `iterations` of stick relaxation a
 * step (default 12: a taut rope; fewer stretch), a floor at `ground` (null none) and `wind` (a push at t, units/s^2).
 * Pinned points follow their anchors. The Bake holds every point of every part in order (3 floats each);
 * `offset[k]` is part k's first point.
 */
export function verletBake(o: { parts: VerletPart[]; seconds: number; gravity?: V3; drag?: number; iterations?: number; ground?: number | null; wind?: (t: number) => V3; hz?: number }): Bake & { offset: number[] } {
  const hz = o.hz ?? 120, dt = 1 / hz, steps = Math.max(1, Math.ceil(o.seconds * hz)), g = o.gravity ?? [0, -9.81, 0];
  const offset: number[] = [], pts: VerletPart['points'] = [], sticks: [number, number, number][] = [], shapes: { idx: number[]; rest: V3[]; k: number }[] = [];
  for (const part of o.parts) {
    const base = pts.length;
    offset.push(base);
    pts.push(...part.points);
    for (const [a, b] of part.sticks) sticks.push([base + a, base + b, Math.hypot(...([0, 1, 2].map((k) => part.points[a]!.at[k]! - part.points[b]!.at[k]!)) as V3)]);
    if (part.shape) {
      const idx = part.points.map((_, i) => base + i), c = centroid(part.points.map((p) => p.at));
      shapes.push({ idx, rest: part.points.map((p) => [p.at[0] - c[0], p.at[1] - c[1], p.at[2] - c[2]] as V3), k: part.shape });
    }
  }
  const n = pts.length, cur = new Float64Array(n * 3), old = new Float64Array(n * 3), held = new Uint8Array(n);
  pts.forEach((p, i) => { const a = p.pin ? anchorAt(p.pin, 0) : p.at; cur.set(a, i * 3); old.set(a, i * 3); });
  const data = new Float32Array((steps + 1) * n * 3), keep = Math.pow(1 - Math.min(0.99, o.drag ?? 0.4), dt);
  data.set(cur, 0);
  for (let s = 1; s <= steps; s++) {
    const t = s * dt, w = o.wind?.(t) ?? [0, 0, 0];
    for (let i = 0; i < n; i++) held[i] = pts[i]!.pin !== undefined && !(t >= (pts[i]!.release ?? Infinity)) ? 1 : 0;
    for (let i = 0; i < n; i++) {
      if (held[i]) continue;
      for (let k = 0; k < 3; k++) {
        const j = i * 3 + k, v = (cur[j]! - old[j]!) * keep;
        old[j] = cur[j]!;
        cur[j] = cur[j]! + v + (g[k]! + w[k]!) * dt * dt;
      }
    }
    for (let it = 0; it < (o.iterations ?? 12); it++) {
      for (const [a, b, len] of sticks) {
        const pa = !!held[a], pb = !!held[b];
        if (pa && pb) continue;
        const dx = cur[b * 3]! - cur[a * 3]!, dy = cur[b * 3 + 1]! - cur[a * 3 + 1]!, dz = cur[b * 3 + 2]! - cur[a * 3 + 2]!;
        const d = Math.hypot(dx, dy, dz) || 1e-9, f = (d - len) / d, wa = pa ? 0 : pb ? 1 : 0.5, wb = pb ? 0 : pa ? 1 : 0.5;
        cur[a * 3] = cur[a * 3]! + dx * f * wa; cur[a * 3 + 1] = cur[a * 3 + 1]! + dy * f * wa; cur[a * 3 + 2] = cur[a * 3 + 2]! + dz * f * wa;
        cur[b * 3] = cur[b * 3]! - dx * f * wb; cur[b * 3 + 1] = cur[b * 3 + 1]! - dy * f * wb; cur[b * 3 + 2] = cur[b * 3 + 2]! - dz * f * wb;
      }
      // pinned points ride their anchors (set after the sticks, so they are exact)
      for (let i = 0; i < n; i++) if (held[i]) cur.set(anchorAt(pts[i]!.pin!, t), i * 3);
    }
    // soft bodies: each point pulled toward its rest place about the body's centre (shape matching without rotation: a jelly that squashes and recovers)
    for (const sh of shapes) {
      const c = centroid(sh.idx.map((i) => [cur[i * 3]!, cur[i * 3 + 1]!, cur[i * 3 + 2]!] as V3));
      sh.idx.forEach((i, m) => { if (!held[i]) for (let k = 0; k < 3; k++) cur[i * 3 + k] = cur[i * 3 + k]! + (c[k]! + sh.rest[m]![k]! - cur[i * 3 + k]!) * sh.k; });
    }
    if (o.ground !== undefined && o.ground !== null) for (let i = 0; i < n; i++) if (cur[i * 3 + 1]! < o.ground) {
      cur[i * 3 + 1] = o.ground;
      // (friction on the floor: what touches it loses most of its slide)
      old[i * 3] = cur[i * 3]! - (cur[i * 3]! - old[i * 3]!) * 0.3; old[i * 3 + 2] = cur[i * 3 + 2]! - (cur[i * 3 + 2]! - old[i * 3 + 2]!) * 0.3;
    }
    data.set(cur, s * n * 3);
  }
  return Object.assign(new Bake(data, n, 3, hz), { offset });
}
const centroid = (ps: V3[]): V3 => { const c: V3 = [0, 0, 0]; for (const p of ps) for (let k = 0; k < 3; k++) c[k] += p[k]! / ps.length; return c; };

/**
 * An anchor on a model's bone (or any named node of `root`) as the model moves: `pose(t)` puts the model in its pose at the
 * bake's second t (realModel.ts poseAt: `(t) => poseAt(root, t, 'Wave')`). A rope tied to a hand.
 */
export function boneAnchor(root: THREE.Object3D, name: string, pose: (t: number) => void): (t: number) => V3 {
  const node = root.getObjectByName(name);
  if (!node) throw new Error(`boneAnchor: no node "${name}" in the model`);
  const v = new THREE.Vector3();
  return (t) => { pose(t); root.updateMatrixWorld(true); return node.getWorldPosition(v).toArray() as V3; };
}

/**
 * An anchor riding a point tracked through footage (the lift gate's point track: `px`, one source [x, y] a frame at `fps`,
 * null where it was lost), taken into the bake's units by `toWorld` (source px to a world point: the scene's own mapping,
 * toScreen and the camera's unprojection). Between frames it is interpolated; a lost frame holds the last found.
 */
export function trackAnchor(track: { fps: number; px: ([number, number] | null)[] }, toWorld: (p: [number, number]) => V3): (t: number) => V3 {
  const found: [number, number][] = [];
  let last = track.px.find((p) => p) ?? [0, 0];
  for (const p of track.px) found.push((last = p ?? last));
  return (t) => {
    const x = Math.min(Math.max(t * track.fps, 0), found.length - 1), i = Math.floor(x), j = Math.min(i + 1, found.length - 1), k = x - i;
    return toWorld([found[i]![0] + (found[j]![0] - found[i]![0]) * k, found[i]![1] + (found[j]![1] - found[i]![1]) * k]);
  };
}

/** A dotted guide along `pts` (screen px): round dots `gap` px apart, radius `r` (a string, a rope, a pendulum's path drawn as the motion graphic's own line). */
export function drawDotted(c: CanvasRenderingContext2D, pts: [number, number][], o: { gap?: number; r?: number; color?: string } = {}) {
  const gap = o.gap ?? 9, r = o.r ?? 2.2;
  c.save(); c.fillStyle = o.color ?? '#fff'; c.beginPath();
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1]!, [bx, by] = pts[i]!, len = Math.hypot(bx - ax, by - ay);
    for (let s = carry; s < len; s += gap) { const k = s / len, x = ax + (bx - ax) * k, y = ay + (by - ay) * k; c.moveTo(x + r, y); c.arc(x, y, r, 0, Math.PI * 2); }
    carry = (((carry - len) % gap) + gap) % gap;
  }
  c.fill(); c.restore();
}
