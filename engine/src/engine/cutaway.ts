// A real object opened up in a Stage (ENGINE.md, section 9): the cut-open and see-through views a
// hand-made explainer uses to show how a thing works inside (a casing turned to glass with leader lines to its
// parts, a chip cut in section to its layers). On one set of lit meshes:
//   the section  a plane sweeping through them on its word (keys of t: where it stands, its angle, how far
//                the cut reaches), every part it cuts closed by a SOLID CAP in a hatched section material
//                (the stencil technique: a part's back faces count up, its front faces down, and its cap is
//                drawn where the count is not zero), the cut's outline drawn bold, a part's layers and its
//                bumps, balls and vias cut true by `bands` and `posts`;
//   the carve    a static boolean cut made once at load (three-bvh-csg: a window into a housing, a quarter
//                out of a casing, a bore), the faces it made in their own hatched material;
//   the ghost    a casing turned to glass on its word (a fresnel rim at low opacity, drawn after the solids,
//                writing no depth), so the parts inside show through it;
//   the drawing  every part's crease and silhouette edges as hairlines in the Stage's LineBatch, stopped
//                where the cut begins: the drawn-3D look, never lit grey primitives;
//   the lens     depth of field from the render's own depth, so the named layer is sharp and the rest falls soft;
// and anchors: where a 3D point lands on screen and whether the camera sees it, for the callouts that name
// the parts on a Layer2D over the render (cutCallout, labelColumn); and a part's shape on screen (its cut
// face's outline, rect and hull), for a carry or a match cut to or from a 2D scene on the same shape.
//
//   const cut = new Cutaway(st, w, { keys: [{ t: s, at: 4 }, { t: said('inside'), at: 0, move: 2.2 }] });
//   cut.add(die, { name: 'die', section: { fill: LIN.blood, ink: LIN.signal, glow: 1.4 } }); cut.add(lid, { ghost: { at: said('under') } });
//   render: const cam = shots.apply(st, f); st.lines.clear(); cut.render(r, out, f.t, { focus: cam.at });
//   layer:  cutCallout(c, cut.anchor(p, tf), [860, 620], 'GPU die', tf, said('die')); carry(t, t0, cut.shape('die', end)!.rect, b);
import * as THREE from 'three';
import { Brush, Evaluator, ADDITION, INTERSECTION, SUBTRACTION } from 'three-bvh-csg';
import { MeshBVH } from 'three-mesh-bvh';
import { FSPass, makeRT, W, H, SCALE, GPU_RELEASE } from './gl';
import { GLSL_COMMON } from './glsl/common';
import { LIN } from './palette';
import { clamp, lerp, EASE, DUR } from './util';
import { logEnter } from './motionlog';
import { label, labelWidth } from './graphics/source';
import { swatch, type Surface } from './graphics/swatch';
import type { Stage, World } from './stage';

type V3 = [number, number, number];
type RGB = [number, number, number];

// ---------------------------------------------------------------- the section's keys

/** How a key's move eases: as Shots' (smooth EASE.move, the default; snap EASE.enter; push EASE.enterSoft) or any curve. */
export type CutEase = 'smooth' | 'snap' | 'push' | ((x: number) => number);

/**
 * Where the cutting plane stands at time `t` (the word it lands on). A field left out keeps the value of the
 * key before it (the first key's defaults: at 0, yaw 0, tilt 0, reach Infinity).
 */
export interface CutKey {
  t: number;
  /** The plane's distance from the origin along its normal: everything past it on the normal's side is removed. */
  at?: number;
  /** The normal's heading about world up (radians; 0 points along +z, toward a camera in front of the origin). */
  yaw?: number;
  /** The normal's tilt up from level (radians; PI / 2 cuts from the top down). */
  tilt?: number;
  /**
   * How far the cut reaches in from its side (`side` of the Cutaway), measured from the origin: the removed
   * region is also bounded by a stop plane there, so a finite reach opens a notch (0: a quarter out of a box
   * centred on the origin). Infinity cuts the whole half; animate it between finite values.
   */
  reach?: number;
  /** Seconds of the move that ends at t (default: the whole gap since the key before). */
  move?: number;
  ease?: CutEase;
}

/**
 * The cut at one moment: a point p is removed where dot(n, p) > d AND dot(side, p) > stop. `d` is
 * Infinity when nothing is cut, `stop` -Infinity when the cut has no stop (the whole half goes).
 */
export interface CutPlanes { n: V3; d: number; side: V3; stop: number }

/** Which way the stop plane of a notch faces: 'right' (the plane normal turned right about world up), 'left', or 'top'. */
export type CutSide = 'right' | 'left' | 'top';

const EASES: Record<'smooth' | 'snap' | 'push', (x: number) => number> = { smooth: EASE.move, snap: EASE.enter, push: EASE.enterSoft };
const BIG = 1e6;
const fin = (x: number) => (Number.isFinite(x) ? clamp(x, -BIG, BIG) : x > 0 ? BIG : -BIG);
const dot3 = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

/** The normal a yaw and tilt give (unit length). @internal */
export function cutNormal(yaw: number, tilt: number): V3 {
  return [Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt)];
}

/** The stop plane's normal for a cutting normal (unit length). @internal */
export function cutSideOf(n: V3, side: CutSide = 'right'): V3 {
  if (side === 'top') return [0, 1, 0];
  // up x n: n turned a quarter right about world up (a level normal), +x for a cut facing +z
  const x = n[2], z = -n[0], l = Math.hypot(x, z);
  const s = side === 'left' ? -1 : 1;
  return l < 1e-6 ? [s, 0, 0] : [(s * x) / l, 0, (s * z) / l];
}

/**
 * The cut at film time t from its keys (a pure function of t): before the first key it holds the first; a
 * key's move runs over its last `move` seconds (default the whole gap) on its ease. No keys: nothing is cut.
 * @internal
 */
export function cutPlanesAt(keys: readonly CutKey[], t: number, o: { origin?: V3; side?: CutSide } = {}): CutPlanes {
  const origin = o.origin ?? [0, 0, 0];
  if (!keys.length || !Number.isFinite(t)) return { n: [0, 0, 1], d: Infinity, side: [1, 0, 0], stop: -Infinity };
  const L = resolveKeys(keys);
  let i = 0;
  while (i + 1 < L.length && L[i + 1]!.t <= t) i++;
  const a = L[i]!, b = L[i + 1];
  let k = 0;
  if (b && t > a.t) {
    const gap = b.t - a.t, dur = Math.min(b.move ?? gap, gap), moveAt = b.t - dur;
    const fn = typeof b.ease === 'function' ? b.ease : EASES[b.ease ?? 'smooth'];
    k = t <= moveAt ? 0 : fn(clamp((t - moveAt) / Math.max(1e-3, dur)));
  }
  const pick = (f: (x: Required<Pick<CutKey, 'at' | 'yaw' | 'tilt' | 'reach'>>) => number) => (b && k > 0 ? lerp(fin(f(a)), fin(f(b)), k) : f(a));
  const n = cutNormal(pick((x) => x.yaw), pick((x) => x.tilt));
  const side = cutSideOf(n, o.side);
  const at = pick((x) => x.at), reach = pick((x) => x.reach);
  return { n, d: dot3(n, origin) + at, side, stop: reach >= BIG ? -Infinity : dot3(side, origin) - reach };
}

type FullKey = CutKey & Required<Pick<CutKey, 'at' | 'yaw' | 'tilt' | 'reach'>>;
const resolved = new WeakMap<readonly CutKey[], FullKey[]>();
/** The keys in time order, each with every field (a missing one carried from the key before). */
function resolveKeys(keys: readonly CutKey[]): FullKey[] {
  let L = resolved.get(keys);
  if (L) return L;
  const sorted = keys.filter((k) => Number.isFinite(k.t)).sort((p, q) => p.t - q.t);
  let prev = { at: 0, yaw: 0, tilt: 0, reach: Infinity };
  L = sorted.map((k) => {
    const v = (x: number | undefined, p: number) => (x === undefined || Number.isNaN(x) ? p : x);
    const full = { ...k, at: v(k.at, prev.at), yaw: v(k.yaw, prev.yaw), tilt: v(k.tilt, prev.tilt), reach: v(k.reach, prev.reach) };
    prev = full;
    return full;
  });
  resolved.set(keys, L);
  return L;
}

/** True where the cut removes p. @internal */
export function cutRemoves(cp: CutPlanes, p: ArrayLike<number>) {
  return dot3(cp.n, p) > cp.d && dot3(cp.side, p) > cp.stop;
}

// ---------------------------------------------------------------- the drawing: edges, silhouettes, the cut's outline

/**
 * A part's drawing in its own space, built once from its geometry: crease edges (where faces meet at more
 * than the crease angle, and open borders), the smooth edges a silhouette can run along (with their two face
 * normals), its triangles, and its bounding sphere.
 */
export interface EdgeSet {
  /** 6 floats a segment. */
  crease: Float32Array;
  /** 12 floats an edge: its ends, then its two faces' normals. */
  smooth: Float32Array;
  /** 9 floats a triangle. */
  tris: Float32Array;
  center: V3;
  radius: number;
}

/**
 * The drawing of a geometry. Positions are merged within a millionth of its size (a seam of split vertices is
 * no edge), and an open edge with other vertices lying along it (a T-junction, as a boolean cut leaves them) is
 * split at them and matched again, so only true borders and creases are drawn.
 * @internal
 */
export function edgeSet(geo: THREE.BufferGeometry, creaseDeg = 30): EdgeSet {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!pos) return { crease: new Float32Array(0), smooth: new Float32Array(0), tris: new Float32Array(0), center: [0, 0, 0], radius: 0 };
  const idx = geo.getIndex();
  const nTri = Math.floor((idx ? idx.count : pos.count) / 3);
  geo.computeBoundingSphere();
  const bs = geo.boundingSphere ?? new THREE.Sphere();
  const q = 1e6 / Math.max(1e-9, bs.radius);
  const ids = new Map<string, number>();
  const vid = new Int32Array(pos.count);
  const P: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * q)},${Math.round(pos.getY(i) * q)},${Math.round(pos.getZ(i) * q)}`;
    let id = ids.get(key);
    if (id === undefined) { id = ids.size; ids.set(key, id); P.push(pos.getX(i), pos.getY(i), pos.getZ(i)); }
    vid[i] = id;
  }
  const nv = ids.size;
  const tris = new Float32Array(nTri * 9);
  const nrm = new Float32Array(nTri * 3);
  const edges = new Map<number, number[]>();
  const link = (a: number, b: number, f: number) => {
    const key = Math.min(a, b) * nv + Math.max(a, b);
    const list = edges.get(key);
    if (list) list.push(f); else edges.set(key, [f]);
  };
  for (let f = 0; f < nTri; f++) {
    const c = [0, 1, 2].map((j) => (idx ? idx.getX(f * 3 + j) : f * 3 + j));
    const p = c.map((i) => [pos.getX(i), pos.getY(i), pos.getZ(i)]);
    for (let j = 0; j < 3; j++) tris.set(p[j]!, f * 9 + j * 3);
    const e1 = [p[1]![0]! - p[0]![0]!, p[1]![1]! - p[0]![1]!, p[1]![2]! - p[0]![2]!];
    const e2 = [p[2]![0]! - p[0]![0]!, p[2]![1]! - p[0]![1]!, p[2]![2]! - p[0]![2]!];
    const cx = e1[1]! * e2[2]! - e1[2]! * e2[1]!, cy = e1[2]! * e2[0]! - e1[0]! * e2[2]!, cz = e1[0]! * e2[1]! - e1[1]! * e2[0]!;
    const l = Math.hypot(cx, cy, cz);
    if (l < 1e-12 * bs.radius * bs.radius) continue;
    nrm.set([cx / l, cy / l, cz / l], f * 3);
    for (let j = 0; j < 3; j++) {
      const a = vid[c[j]!]!, b = vid[c[(j + 1) % 3]!]!;
      if (a !== b) link(a, b, f);
    }
  }
  // T-junctions: an open edge is cut at the open edges' ends lying along it, and its pieces matched again
  const open = [...edges].filter(([, fs]) => fs.length === 1);
  if (open.length) {
    const ends = new Set<number>();
    for (const [key] of open) { ends.add(Math.floor(key / nv)); ends.add(key % nv); }
    const tol = (1e-5 * bs.radius) ** 2;
    for (const [key, fs] of open) {
      const a = Math.floor(key / nv), b = key % nv;
      const ax = P[a * 3]!, ay = P[a * 3 + 1]!, az = P[a * 3 + 2]!, dx = P[b * 3]! - ax, dy = P[b * 3 + 1]! - ay, dz = P[b * 3 + 2]! - az;
      const L2 = dx * dx + dy * dy + dz * dz;
      if (L2 <= 0) continue;
      const on: [number, number][] = [];
      for (const v of ends) {
        if (v === a || v === b) continue;
        const vx = P[v * 3]! - ax, vy = P[v * 3 + 1]! - ay, vz = P[v * 3 + 2]! - az;
        const s = (vx * dx + vy * dy + vz * dz) / L2;
        if (s <= 1e-6 || s >= 1 - 1e-6) continue;
        const ex = vx - s * dx, ey = vy - s * dy, ez = vz - s * dz;
        if (ex * ex + ey * ey + ez * ez < tol) on.push([s, v]);
      }
      if (!on.length) continue;
      edges.delete(key);
      const chain = [a, ...on.sort((p, r) => p[0] - r[0]).map((x) => x[1]), b];
      for (let i = 1; i < chain.length; i++) link(chain[i - 1]!, chain[i]!, fs[0]!);
    }
  }
  const cosCrease = Math.cos((creaseDeg * Math.PI) / 180);
  const crease: number[] = [], smooth: number[] = [];
  for (const [key, faces] of edges) {
    const i = Math.floor(key / nv), j = key % nv;
    const a = P.slice(i * 3, i * 3 + 3), b = P.slice(j * 3, j * 3 + 3);
    if (faces.length === 1) { crease.push(...a, ...b); continue; }
    let n1 = nrm.subarray(faces[0]! * 3, faces[0]! * 3 + 3), n2 = nrm.subarray(faces[1]! * 3, faces[1]! * 3 + 3);
    if (faces.length > 2) {
      // (a surface drawn twice, back to back as many exported models are: each face's normal folded onto the first's
      // side; the edge is smooth when they all agree within the crease, its silhouette judged by the two that differ most)
      const fold = faces.map((f) => { const n = nrm.subarray(f * 3, f * 3 + 3); return dot3(n, n1) < 0 ? new Float32Array([-n[0]!, -n[1]!, -n[2]!]) : n; });
      let lo = 1, j = 0;
      fold.forEach((n, i) => { const d = dot3(n, fold[0]!); if (d < lo) { lo = d; j = i; } });
      if (lo < cosCrease) { crease.push(...a, ...b); continue; }
      n1 = fold[0]!; n2 = fold[j]!;
    }
    const cs = dot3(n1, n2);
    if (cs < cosCrease) crease.push(...a, ...b);
    // (an edge between coplanar faces is never a silhouette)
    else if (cs < 0.99999) smooth.push(...a, ...b, ...n1, ...n2);
  }
  return { crease: new Float32Array(crease), smooth: new Float32Array(smooth), tris, center: [bs.center.x, bs.center.y, bs.center.z], radius: bs.radius };
}

/** The interval of segment a-b (as fractions 0..1) the cut removes, or null. */
function removedSpan(ax: number, ay: number, az: number, bx: number, by: number, bz: number, n: ArrayLike<number>, d: number, s: ArrayLike<number>, stop: number): [number, number] | null {
  let lo = 0, hi = 1;
  for (const [pn, pd] of [[n, d], [s, stop]] as const) {
    const fa = pn[0]! * ax + pn[1]! * ay + pn[2]! * az - pd, fb = pn[0]! * bx + pn[1]! * by + pn[2]! * bz - pd;
    if (fa <= 0 && fb <= 0) return null;
    if (fa > 0 && fb > 0) continue;
    const x = fa / (fa - fb);
    if (fa > 0) hi = Math.min(hi, x); else lo = Math.max(lo, x);
    if (lo >= hi) return null;
  }
  return [lo, hi];
}

/**
 * The parts of segment a-b the cut leaves (0, 1 or 2 pieces, as fractions [from, to] along it): an edge
 * stops where the cut begins.
 * @internal
 */
export function keptSpans(a: ArrayLike<number>, b: ArrayLike<number>, cp: CutPlanes): [number, number][] {
  const r = removedSpan(a[0]!, a[1]!, a[2]!, b[0]!, b[1]!, b[2]!, cp.n, fin(cp.d), cp.side, fin(cp.stop));
  if (!r) return [[0, 1]];
  const out: [number, number][] = [];
  if (r[0] > 1e-9) out.push([0, r[0]]);
  if (r[1] < 1 - 1e-9) out.push([r[1], 1]);
  return out;
}

/**
 * The cut's outline through triangles (9 floats each, in the same space as the planes): where each crosses
 * the cutting plane inside the stop, and the stop plane inside the cut. 6 floats a segment.
 * @internal
 */
export function sectionSegments(tris: ArrayLike<number>, cp: CutPlanes): number[] {
  const out: number[] = [];
  const d = fin(cp.d), stop = fin(cp.stop);
  for (let f = 0; f + 8 < tris.length; f += 9) {
    crossTri(tris, f, cp.n, d, cp.side, stop, out);
    if (cp.stop > -BIG) crossTri(tris, f, cp.side, stop, cp.n, d, out);
  }
  return out;
}

/** The segment where triangle f crosses plane (n, d), clipped to where dot(s, p) > stop; pushed onto out. */
function crossTri(t: ArrayLike<number>, f: number, n: ArrayLike<number>, d: number, s: ArrayLike<number>, stop: number, out: number[]) {
  const v0 = n[0]! * t[f]! + n[1]! * t[f + 1]! + n[2]! * t[f + 2]! - d;
  const v1 = n[0]! * t[f + 3]! + n[1]! * t[f + 4]! + n[2]! * t[f + 5]! - d;
  const v2 = n[0]! * t[f + 6]! + n[1]! * t[f + 7]! + n[2]! * t[f + 8]! - d;
  if ((v0 > 0 && v1 > 0 && v2 > 0) || (v0 <= 0 && v1 <= 0 && v2 <= 0)) return;
  const pts: number[] = [];
  const vs = [v0, v1, v2];
  for (let j = 0; j < 3; j++) {
    const a = vs[j]!, b = vs[(j + 1) % 3]!;
    if ((a > 0) === (b > 0)) continue;
    const u = a / (a - b), i0 = f + j * 3, i1 = f + ((j + 1) % 3) * 3;
    pts.push(t[i0]! + (t[i1]! - t[i0]!) * u, t[i0 + 1]! + (t[i1 + 1]! - t[i0 + 1]!) * u, t[i0 + 2]! + (t[i1 + 2]! - t[i0 + 2]!) * u);
  }
  if (pts.length < 6) return;
  // keep the piece inside the other plane's cut (the cap is only drawn there)
  const fa = s[0]! * pts[0]! + s[1]! * pts[1]! + s[2]! * pts[2]! - stop, fb = s[0]! * pts[3]! + s[1]! * pts[4]! + s[2]! * pts[5]! - stop;
  if (fa <= 0 && fb <= 0) return;
  let u0 = 0, u1 = 1;
  if (fa <= 0) u0 = fa / (fa - fb);
  if (fb <= 0) u1 = fa / (fa - fb);
  const P = (u: number, k: number) => pts[k]! + (pts[k + 3]! - pts[k]!) * u;
  out.push(P(u0, 0), P(u0, 1), P(u0, 2), P(u1, 0), P(u1, 1), P(u1, 2));
}

/** Indices of the smooth edges (EdgeSet.smooth) on the silhouette seen from `eye` (in the same space): one face toward it, one away. @internal */
export function silhouetteEdges(smooth: ArrayLike<number>, eye: ArrayLike<number>): number[] {
  const out: number[] = [];
  for (let i = 0; i + 11 < smooth.length; i += 12) {
    const ex = eye[0]! - smooth[i]!, ey = eye[1]! - smooth[i + 1]!, ez = eye[2]! - smooth[i + 2]!;
    const s1 = smooth[i + 6]! * ex + smooth[i + 7]! * ey + smooth[i + 8]! * ez;
    const s2 = smooth[i + 9]! * ex + smooth[i + 10]! * ey + smooth[i + 11]! * ez;
    if ((s1 > 0) !== (s2 > 0)) out.push(i);
  }
  return out;
}

// ---------------------------------------------------------------- materials

/** A band of a part's section: layers stacked up its own y (a chip's dies, a board's copper planes). */
export interface SectionBand {
  /** Where the first layer starts, in the part's own y. */
  from: number;
  /** Each layer's thickness. */
  thick: number;
  /** Repeats: `count` layers, one every `pitch` (default 1 layer). */
  count?: number;
  pitch?: number;
  fill: RGB;
  ink?: RGB;
  /** Hatch line weight in px (0: solid). */
  weight?: number;
}

/** A grid of round things cut true in a part's section: bumps, balls, vias, posts (in the part's own space). */
export interface SectionPosts {
  /** Grid pitch along the part's x and z. */
  pitch: [number, number];
  /** Radius ('post': a cylinder; 'ball': a sphere of this radius centred between from and to, truncated by them). */
  radius: number;
  /** The span they stand in, the part's own y. */
  from: number;
  to: number;
  shape?: 'post' | 'ball';
  /** Grid origin (x, z) and the region [x0, z0, x1, z1] the grid fills (default everywhere). */
  offset?: [number, number];
  area?: [number, number, number, number];
  fill: RGB;
  /** Their rim (default: the section's ink). */
  ink?: RGB;
}

/** How a cut face is drawn: a technical drawing's section, a fill hatched in screen-steady lines. */
export interface SectionStyle {
  /** The material's colour where cut (linear). */
  fill: RGB;
  /** Its hatch lines (default: the fill darkened, or lightened on a dark fill). */
  ink?: RGB;
  /** Hatch line weight, px (default 1.6; 0: a solid fill). */
  weight?: number;
  /** Lines every `spacing` px, held near that at any distance (default 9). */
  spacing?: number;
  /** Their angle on the face (default PI / 4). */
  angle?: number;
  /** > 1 makes the cut face emit: the accent's part, which blooms (keep it under ~8% of the frame). */
  glow?: number;
  /** How much the key light shades the face (0: flat as a drawing; default 0.35). */
  light?: number;
  bands?: SectionBand[];
  posts?: SectionPosts[];
  /** A surface pattern carried onto the cut face (mid-grey neutral, darker sinks, lighter lifts), `tile` units a repeat in the part's own space. */
  detail?: { map: THREE.Texture; tile: number; strength: number };
}

/** The neutral detail: a cut face with no pattern of its own. */
const NO_DETAIL = (() => { const t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); t.needsUpdate = true; return t; })();

const MAX_BANDS = 8, MAX_POSTS = 4;

const SECTION_VERT = /* glsl */ `
precision highp float;
in vec3 position;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
out vec3 vWorld; out float vDepth;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vec4 mv = viewMatrix * w;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const CUT_GLSL = /* glsl */ `
uniform vec4 clipA, clipB;
bool removed(vec3 p) { return dot(clipA.xyz, p) > clipA.w && dot(clipB.xyz, p) > clipB.w; }
uniform vec3 fogColor; uniform float fogNear, fogFar;
vec3 fogged(vec3 c, float depth) { return fogFar > fogNear ? mix(c, fogColor, smoothstep(fogNear, fogFar, depth)) : c; }`;

const SECTION_FRAG = /* glsl */ `
precision highp float;
${GLSL_COMMON}
${CUT_GLSL}
uniform vec3 cameraPosition;
uniform vec3 fill, ink, keyDir;
uniform float weight, spacing, angle, glow, light;
uniform int mode; // 1 a surface (drawn where the cut keeps it), 2 the cap on the cutting plane, 3 the cap on the stop plane
uniform mat4 toLocal;
uniform int nBands;
uniform vec4 bandY[${MAX_BANDS}];      // from, thick, pitch, count
uniform vec3 bandFill[${MAX_BANDS}], bandInk[${MAX_BANDS}];
uniform float bandWeight[${MAX_BANDS}];
uniform int nPosts;
uniform vec4 postGrid[${MAX_POSTS}];   // pitch x, pitch z, offset x, offset z
uniform vec4 postShape[${MAX_POSTS}];  // radius, from, to, ball
uniform vec4 postArea[${MAX_POSTS}];
uniform vec3 postFill[${MAX_POSTS}], postInk[${MAX_POSTS}];
uniform sampler2D detailMap; uniform float detailTile, detailStrength;
in vec3 vWorld; in float vDepth;
out vec4 fragColor;

// hatch lines along u held near spx screen px apart at any distance: two octaves of world spacing
// cross-fade, so the lines stay on the face as the camera moves and never crowd or thin out
float sectionHatch(float u, float wpx, float spx) {
  float du = max(fwidth(u), 1e-9);
  float L = log2(spx * du), lv = floor(L), f = L - lv;
  float s0 = exp2(lv), s1 = s0 * 2.0;
  float c0 = hatchD(u / s0, wpx * du / s0, du / s0);
  float c1 = hatchD(u / s1, wpx * du / s1, du / s1);
  return mix(c0, c1, smoothstep(0.0, 1.0, f));
}

void main() {
  vec3 p = vWorld;
  vec3 nrm = normalize(cross(dFdx(p), dFdy(p)));
  if (dot(nrm, cameraPosition - p) < 0.0) nrm = -nrm;
  vec3 up = abs(nrm.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 t1 = normalize(cross(up, nrm)), t2 = cross(nrm, t1);
  float u = dot(p, cos(angle) * t1 + sin(angle) * t2);
  vec3 lp = (toLocal * vec4(p, 1.0)).xyz;
  vec3 base = fill, line = ink;
  float wv = weight;
  float fy = max(fwidth(lp.y), 1e-9);
  for (int i = 0; i < ${MAX_BANDS}; i++) {
    if (i >= nBands) break;
    vec4 b = bandY[i];
    float y = lp.y - b.x;
    float k = b.w > 1.0 ? clamp(floor(y / max(b.z, 1e-9)), 0.0, b.w - 1.0) : 0.0;
    float yy = y - k * b.z;
    float inside = smoothstep(-fy, fy, min(yy, b.y - yy));
    base = mix(base, bandFill[i], inside);
    line = mix(line, bandInk[i], inside);
    wv = mix(wv, bandWeight[i], inside);
  }
  float cov = wv > 0.0 ? sectionHatch(u, wv, spacing) : 0.0;
  vec3 col = mix(base, line, cov);
  for (int i = 0; i < ${MAX_POSTS}; i++) {
    if (i >= nPosts) break;
    vec4 g = postGrid[i], s = postShape[i], a = postArea[i];
    vec2 c = floor((lp.xz - g.zw) / g.xy + 0.5) * g.xy + g.zw;
    float r = s.x;
    if (s.w > 0.5) { float h = lp.y - 0.5 * (s.y + s.z); r = sqrt(max(s.x * s.x - h * h, 0.0)); }
    float inArea = step(a.x, c.x) * step(c.x, a.z) * step(a.y, c.y) * step(c.y, a.w) * step(s.y, lp.y) * step(lp.y, s.z);
    float dd = length(lp.xz - c), fw = max(fwidth(dd), 1e-9);
    float inside = inArea * smoothstep(-fw, fw, r - dd);
    float rim = inArea * (1.0 - smoothstep(0.0, 1.4 * fw, abs(r - dd))) * step(0.0, r - 0.5 * fw);
    col = mix(col, postFill[i], inside);
    col = mix(col, postInk[i], rim);
  }
  if (detailStrength > 0.0) {
    vec3 ln = normalize(mat3(toLocal) * nrm), w = pow(abs(ln), vec3(4.0)); w /= (w.x + w.y + w.z);
    vec3 q = lp / detailTile;
    float v = texture(detailMap, q.zy).r * w.x + texture(detailMap, q.xz).r * w.y + texture(detailMap, q.xy).r * w.z;
    col *= clamp(1.0 + (v - 0.5) * 2.0 * detailStrength, 0.0, 2.0);
  }
  float lam = max(dot(nrm, keyDir), 0.0);
  col *= mix(1.0, 0.62 + 0.55 * lam, light) * glow;
  bool cull = (mode == 1 && removed(p)) || (mode == 2 && dot(clipB.xyz, p) <= clipB.w) || (mode == 3 && dot(clipA.xyz, p) <= clipA.w);
  if (cull) discard;
  fragColor = vec4(fogged(col, vDepth), 1.0);
}`;

const scaleRGB = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
const lum = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
/** The hatch's default ink: the fill darkened, or lightened on a dark fill, so the lines always read. */
const inkFor = (fill: RGB): RGB => (lum(fill) < 0.08 ? [fill[0] * 2.6 + 0.05, fill[1] * 2.6 + 0.05, fill[2] * 2.6 + 0.05] : scaleRGB(fill, 0.42));

function sectionUniforms(s: SectionStyle): Record<string, THREE.IUniform> {
  const ink = s.ink ?? inkFor(s.fill);
  // (the shader's arrays hold MAX_BANDS bands and MAX_POSTS post grids: more would silently render a partial cross-section)
  if ((s.bands ?? []).length > MAX_BANDS) throw new Error(`cutaway section has ${s.bands!.length} bands but the shader draws ${MAX_BANDS}: merge or drop bands, or the cross-section renders partial`);
  if ((s.posts ?? []).length > MAX_POSTS) throw new Error(`cutaway section has ${s.posts!.length} post grids but the shader draws ${MAX_POSTS}: merge or drop them, or the cross-section renders partial`);
  const bands = (s.bands ?? []).slice(0, MAX_BANDS), posts = (s.posts ?? []).slice(0, MAX_POSTS);
  const v3 = (c: RGB) => new THREE.Vector3(...c);
  const pad = <T>(list: T[], n: number, f: () => T) => [...list, ...Array.from({ length: n - list.length }, f)];
  return {
    fill: { value: v3(s.fill) }, ink: { value: v3(ink) }, keyDir: { value: new THREE.Vector3(0.4, 0.8, 0.45).normalize() },
    weight: { value: s.weight ?? 1.6 }, spacing: { value: s.spacing ?? 9 }, angle: { value: s.angle ?? Math.PI / 4 }, glow: { value: s.glow ?? 1 }, light: { value: s.light ?? 0.35 },
    mode: { value: 1 }, toLocal: { value: new THREE.Matrix4() },
    nBands: { value: bands.length },
    bandY: { value: pad(bands.map((b) => new THREE.Vector4(b.from, b.thick, b.pitch ?? b.thick, Math.max(1, Math.round(b.count ?? 1)))), MAX_BANDS, () => new THREE.Vector4()) },
    bandFill: { value: pad(bands.map((b) => v3(b.fill)), MAX_BANDS, () => new THREE.Vector3()) },
    bandInk: { value: pad(bands.map((b) => v3(b.ink ?? inkFor(b.fill))), MAX_BANDS, () => new THREE.Vector3()) },
    bandWeight: { value: pad(bands.map((b) => b.weight ?? s.weight ?? 1.6), MAX_BANDS, () => 0) },
    nPosts: { value: posts.length },
    postGrid: { value: pad(posts.map((q) => new THREE.Vector4(q.pitch[0], q.pitch[1], q.offset?.[0] ?? 0, q.offset?.[1] ?? 0)), MAX_POSTS, () => new THREE.Vector4(1, 1, 0, 0)) },
    postShape: { value: pad(posts.map((q) => new THREE.Vector4(q.radius, q.from, q.to, q.shape === 'ball' ? 1 : 0)), MAX_POSTS, () => new THREE.Vector4()) },
    postArea: { value: pad(posts.map((q) => new THREE.Vector4(...(q.area ?? [-BIG, -BIG, BIG, BIG]))), MAX_POSTS, () => new THREE.Vector4()) },
    postFill: { value: pad(posts.map((q) => v3(q.fill)), MAX_POSTS, () => new THREE.Vector3()) },
    postInk: { value: pad(posts.map((q) => v3(q.ink ?? ink)), MAX_POSTS, () => new THREE.Vector3()) },
    detailMap: { value: s.detail?.map ?? NO_DETAIL }, detailTile: { value: Math.max(1e-6, s.detail?.tile ?? 1) }, detailStrength: { value: s.detail?.strength ?? 0 },
    clipA: { value: new THREE.Vector4(0, 0, 1, BIG) }, clipB: { value: new THREE.Vector4(1, 0, 0, -BIG) },
    fogColor: { value: new THREE.Vector3() }, fogNear: { value: 0 }, fogFar: { value: 0 },
  };
}

/**
 * The hatched section material, for the faces a carve made (carve's group 1) or any surface that is itself a
 * cut. A Cutaway keeps it cut with the rest once the mesh is added; its pattern (bands, posts) reads the
 * mesh's own space.
 */
function sectionMaterial(style: SectionStyle): THREE.RawShaderMaterial {
  const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: SECTION_VERT, fragmentShader: SECTION_FRAG, uniforms: sectionUniforms(style), side: THREE.DoubleSide });
  m.userData.cutawaySection = true;
  return m;
}

/** A casing turned to glass (Ghost.fade): its look. */
export interface GhostStyle {
  /** When it turns to glass (the word), over `dur` s on EASE.move (default DUR.hero). */
  at: number | undefined;
  dur?: number;
  /** When it turns solid again (optional). */
  until?: number;
  /** Its glass: body opacity (default 0.07), fresnel rim (default 0.5), tint (default bone). */
  opacity?: number;
  rim?: number;
  tint?: RGB;
  /** Its hairlines' strength as glass, against 1 solid (default 0.8). */
  edges?: number;
}

const GHOST_VERT = /* glsl */ `
precision highp float;
in vec3 position; in vec3 normal;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
out vec3 vWorld; out vec3 vNormal; out float vDepth;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormal = normalize(transpose(inverse(mat3(modelMatrix))) * normal);
  vec4 mv = viewMatrix * w;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const GHOST_FRAG = /* glsl */ `
precision highp float;
${CUT_GLSL}
uniform vec3 cameraPosition, tint, keyDir;
uniform float opacity, rim, fade;
uniform int cut;
in vec3 vWorld; in vec3 vNormal; in float vDepth;
out vec4 fragColor;
void main() {
  if (cut == 1 && removed(vWorld)) discard;
  vec3 N = normalize(vNormal), V = normalize(cameraPosition - vWorld);
  if (!gl_FrontFacing) N = -N;
  float f = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 4.0);
  float spec = pow(max(dot(reflect(-keyDir, N), V), 0.0), 48.0);
  float a = clamp(opacity + rim * f + 0.35 * spec, 0.0, 1.0) * fade;
  vec3 col = tint * (0.55 + 0.45 * f) + vec3(spec * 0.6);
  fragColor = vec4(fogged(col, vDepth) * a, a);
}`;

function ghostMaterial(g: GhostStyle, cut: boolean) {
  const m = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: GHOST_VERT, fragmentShader: GHOST_FRAG,
    uniforms: {
      tint: { value: new THREE.Vector3(...(g.tint ?? LIN.bone)) }, keyDir: { value: new THREE.Vector3(0.4, 0.8, 0.45).normalize() },
      opacity: { value: g.opacity ?? 0.07 }, rim: { value: g.rim ?? 0.5 }, fade: { value: 0 }, cut: { value: cut ? 1 : 0 },
      clipA: { value: new THREE.Vector4(0, 0, 1, BIG) }, clipB: { value: new THREE.Vector4(1, 0, 0, -BIG) },
      fogColor: { value: new THREE.Vector3() }, fogNear: { value: 0 }, fogFar: { value: 0 },
    },
    transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide, blending: THREE.CustomBlending,
  });
  m.blendEquation = THREE.AddEquation;
  m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  return m;
}

/** How far a casing has turned to glass at t (0 solid, 1 glass): on EASE.move from `at`, back from `until`. @internal */
export function ghostAt(g: GhostStyle | undefined, t: number): number {
  if (!g || g.at === undefined || !Number.isFinite(t)) return 0;
  const dur = g.dur ?? DUR.hero;
  const on = EASE.move(clamp((t - g.at) / Math.max(1e-3, dur)));
  return g.until === undefined ? on : Math.min(on, 1 - EASE.move(clamp((t - g.until) / Math.max(1e-3, dur))));
}

// ---------------------------------------------------------------- the carve

/** What a carve does with its cutters: take them away (the default), keep only what lies inside them, or add them. */
export type CarveOp = 'subtract' | 'intersect' | 'add';

/** A cutter: a closed geometry, placed by a matrix (default where it stands). */
export type Cutter = THREE.BufferGeometry | { geometry: THREE.BufferGeometry; matrix: THREE.Matrix4 };

/**
 * A static boolean cut made once at load (three-bvh-csg): `geometry` less (or within, or plus) each cutter
 * in turn, all closed and watertight. The result has two groups: 0 the part's own surface, 1 the faces the
 * cutters made, so a mesh of it takes [its material, sectionMaterial(style)]. Deterministic; at load only (a
 * carve of a few thousand triangles takes some milliseconds).
 */
export function carve(geometry: THREE.BufferGeometry, cutters: Cutter[], op: CarveOp = 'subtract'): THREE.BufferGeometry {
  const ev = new Evaluator();
  ev.attributes = ['position', 'normal'];
  ev.useGroups = true;
  const own = new THREE.MeshBasicMaterial(), made = new THREE.MeshBasicMaterial();
  const OP = op === 'intersect' ? INTERSECTION : op === 'add' ? ADDITION : SUBTRACTION;
  const prep = (g: THREE.BufferGeometry) => {
    const c = new THREE.BufferGeometry();
    c.setAttribute('position', g.getAttribute('position').clone());
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    c.setAttribute('normal', g.getAttribute('normal').clone());
    if (g.getIndex()) c.setIndex(g.getIndex()!.clone());
    return c;
  };
  let a = new Brush(prep(geometry), own);
  a.updateMatrixWorld();
  for (const cu of cutters) {
    const g = 'isBufferGeometry' in cu ? cu : cu.geometry;
    const b = new Brush(prep(g), made);
    if (!('isBufferGeometry' in cu)) { cu.matrix.decompose(b.position, b.quaternion, b.scale); }
    b.updateMatrixWorld();
    const next = ev.evaluate(a, b, OP);
    // (each step's groups name the materials of the brushes that made them: fold them back to own / made)
    const mats = (Array.isArray(next.material) ? next.material : [next.material]) as THREE.Material[];
    for (const gr of next.geometry.groups) gr.materialIndex = mats[gr.materialIndex ?? 0] === own ? 0 : 1;
    next.material = [own, made];
    b.geometry.dispose();
    if (a.geometry !== geometry) a.disposeCacheData();
    a = next;
  }
  const out = a.geometry.clone();
  out.clearGroups();
  const groups = a.geometry.groups.length ? a.geometry.groups : [{ start: 0, count: out.getIndex()?.count ?? out.getAttribute('position').count, materialIndex: 0 }];
  for (const g of [...groups].sort((p, q) => p.start - q.start)) {
    const last = out.groups[out.groups.length - 1];
    if (last && last.materialIndex === g.materialIndex && last.start + last.count === g.start) last.count += g.count;
    else out.addGroup(g.start, g.count, g.materialIndex ?? 0);
  }
  out.computeBoundingSphere();
  own.dispose(); made.dispose();
  return out;
}

// ---------------------------------------------------------------- the Cutaway

/** A part's drawing: its hairlines, and its cut's outline. */
export interface CutEdges {
  /** Crease angle in degrees (default 30): where faces meet more sharply than this an edge is drawn. */
  crease?: number;
  /** Silhouettes along smooth surfaces (default true; off for a part of many small round instances seen far). */
  silhouette?: boolean;
  /** Linear colour (default bone), width px (1.0), strength (0.62; the lines add light). */
  color?: RGB;
  width?: number;
  alpha?: number;
  /** The cut's outline round its cap: colour (default the edge colour), width px (2.2), strength (0.9). */
  outline?: RGB;
  outlineWidth?: number;
  outlineAlpha?: number;
}

/** How a part takes part in the cutaway. */
export interface CutPartOpts {
  /** Its name, for anchors and the report. */
  name?: string;
  /** Whether the section cuts it (default true). */
  cut?: boolean;
  /** Whether its cut is closed by a solid cap (default true): false for an open surface (a scan's shell, a sheet), which the cut leaves hollow. */
  cap?: boolean;
  /** Its caps (default: a hatch in its own colour, darkened). */
  section?: SectionStyle;
  /** Its hairlines, or false for none. */
  edges?: CutEdges | false;
  /** Turns it to glass on its word. */
  ghost?: GhostStyle;
  /** Whether it hides what is behind it from anchors (default true; never while glass). */
  occludes?: boolean;
}

/** Where a 3D point lands on screen now: logical px, in front of the camera or not, hidden by a part or a cap. */
export interface CutAnchor {
  x: number;
  y: number;
  /** In front of the camera and inside its depth range. */
  front: boolean;
  /** Behind a part or a cut face that the camera sees first. */
  hidden: boolean;
  /** Distance from the camera, world units. */
  depth: number;
}

/** A part's shape on screen (Cutaway.shape): what a 2D scene matches to carry the picture across a cut. */
export interface CutShape {
  /** Its bounds, logical px [x, y, w, h] (seams' Rect: carry() takes it as it is; it may run past the frame). */
  rect: [number, number, number, number];
  /** The bounds' centre, logical px (an iris's `at`). */
  center: [number, number];
  /** Its outline as screen segments, logical px: x0, y0, x1, y1, x0, y0, ... (pairs for a Path2D's moveTo and lineTo). */
  segs: number[];
  /** Its convex hull, logical px, one closed polygon (clockwise on screen) to fill or stroke. */
  hull: [number, number][];
}

interface Part {
  obj: THREE.Mesh;
  name: string;
  cut: boolean;
  occludes: boolean;
  edges: Required<CutEdges> | null;
  /** Its edges and triangles (made on first use: the drawing, a shape). */
  set: EdgeSet | null;
  solid: THREE.Material[];
  ghost: { style: GhostStyle; mesh: THREE.Mesh; mat: THREE.RawShaderMaterial; k: number } | null;
  caps: THREE.Mesh[];
  capU: Record<string, THREE.IUniform> | null;
  sections: THREE.RawShaderMaterial[];
  bvh: MeshBVH | null;
}

export interface CutawayOpts {
  /** The section's keys (none: nothing is cut). */
  keys?: CutKey[];
  /** The point `at` and `reach` are measured from (world; default the origin). */
  origin?: V3;
  /** Which way a notch's stop plane faces (default 'right'). */
  side?: CutSide;
}

const BLIT = `uniform sampler2D src; void main() { fragColor = texture(src, vUv); }`;

/** Taps of the depth of field's gather (a golden-angle disc). */
const DOF_TAPS = 96;
/**
 * Depth of field from the stencil target's depth: each pixel's circle of confusion is blur * |d - focus| / d
 * px (a thin lens: `blur` at infinity and at half the focus distance), and a pixel gathers the samples whose
 * own circle reaches it, so a soft foreground spills over a sharp layer and a soft background never does.
 */
const DOF = /* glsl */ `
uniform sampler2D src; uniform highp sampler2D depthTex;
uniform float near; uniform float far; uniform float focus; uniform float blur; uniform float maxBlur; uniform vec2 px;
float dist(vec2 uv) { float z = texture(depthTex, uv).x * 2.0 - 1.0; return 2.0 * near * far / (far + near - z * (far - near)); }
// (where the set drew nothing, the ground under it (a backdrop, another kit's picture) stays as it was drawn)
float coc(float d) { return d >= far * 0.999 ? 0.0 : min(maxBlur, blur * abs(d - focus) / max(d, 1e-4)); }
void main() {
  float d0 = dist(vUv), c0 = coc(d0);
  vec4 acc = texture(src, vUv);
  float wsum = 1.0;
  // (the disc turned per pixel, as the occlusion's is: a wide blur's taps never stamp a dotted pattern)
  float turn = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  for (int i = 1; i < ${DOF_TAPS}; i++) {
    float r = sqrt(float(i) / float(${DOF_TAPS})) * maxBlur, a = turn + float(i) * 2.39996323;
    vec2 uv = vUv + vec2(cos(a), sin(a)) * r * px;
    float d = dist(uv), c = coc(d);
    if (d > d0) c = min(c, c0);
    float w = smoothstep(r - 1.0, r + 1.0, c);
    // (a softbox glint on a polished face is spread as its colour, never as a white disc: the gather takes it at white)
    acc += min(texture(src, uv), vec4(1.0)) * w;
    wsum += w;
  }
  fragColor = acc / wsum;
}`;

/** Taps of the ambient occlusion's gather (a spiral, turned per pixel). */
const AO_TAPS = 24;
/**
 * Ambient occlusion from the stencil target's depth (the Alchemy estimator, McGuire et al. 2011): each pixel's view
 * position and normal from its depth and its neighbours', and how much of a disc `radius` world units round it
 * stands over its surface, so a crease, a bore, a part's foot on the floor and the gap between two parts darken as a
 * path-traced studio render's do. Written to red; AO_APPLY smooths it and lays it on the colour.
 */
const AO = /* glsl */ `
uniform highp sampler2D depthTex; uniform float near; uniform float far; uniform vec2 tanHalf; uniform float radius; uniform float strength; uniform vec2 px;
float dist(vec2 uv) { float z = texture(depthTex, uv).x * 2.0 - 1.0; return 2.0 * near * far / (far + near - z * (far - near)); }
vec3 viewAt(vec2 uv) { float d = dist(uv); return vec3((uv * 2.0 - 1.0) * tanHalf * d, -d); }
void main() {
  if (texture(depthTex, vUv).x >= 1.0) { fragColor = vec4(1.0); return; }
  vec3 P = viewAt(vUv);
  // (the normal from the nearer neighbour on each axis: a silhouette's far side never bends it)
  vec3 l = viewAt(vUv - vec2(px.x, 0.0)), r = viewAt(vUv + vec2(px.x, 0.0)), dn = viewAt(vUv - vec2(0.0, px.y)), up = viewAt(vUv + vec2(0.0, px.y));
  vec3 dx = abs(r.z - P.z) < abs(P.z - l.z) ? r - P : P - l, dy = abs(up.z - P.z) < abs(P.z - dn.z) ? up - P : P - dn;
  vec3 N = normalize(cross(dx, dy));
  float rPx = radius / (-P.z * tanHalf.y) * 0.5 / px.y;
  // (a fixed turn a pixel: the same frame every time; AO_APPLY's gather smooths its pattern)
  float turn = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float sum = 0.0, r2 = radius * radius;
  for (int i = 0; i < ${AO_TAPS}; i++) {
    float u = (float(i) + 0.5) / float(${AO_TAPS}), a = turn + float(i) * 2.39996323;
    vec2 uv = vUv + vec2(cos(a), sin(a)) * u * max(rPx, 3.0) * px;
    vec3 v = viewAt(uv) - P;
    float vv = dot(v, v);
    // (a sample well past the radius is another thing far behind: it casts nothing here)
    sum += max(0.0, dot(v, N) - 0.002 * -P.z) / (vv + 0.01 * r2) * (1.0 - smoothstep(r2, 4.0 * r2, vv));
  }
  fragColor = vec4(vec3(clamp(1.0 - strength * radius * 2.0 * sum / float(${AO_TAPS}), 0.0, 1.0)), 1.0);
}`;
/** The occlusion smoothed by a depth-aware 5x5 gather (a sample across a depth step keeps out), times the colour. */
const AO_APPLY = /* glsl */ `
uniform sampler2D src; uniform sampler2D ao; uniform highp sampler2D depthTex; uniform float near; uniform float far; uniform vec2 px;
float dist(vec2 uv) { float z = texture(depthTex, uv).x * 2.0 - 1.0; return 2.0 * near * far / (far + near - z * (far - near)); }
void main() {
  float d0 = dist(vUv), acc = 0.0, w = 0.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 uv = vUv + vec2(float(x), float(y)) * px * 1.5;
    float k = 1.0 / (1.0 + abs(dist(uv) - d0) / max(d0 * 0.01, 1e-4) * 4.0);
    acc += texture(ao, uv).r * k; w += k;
  }
  vec4 c = texture(src, vUv);
  fragColor = vec4(c.rgb * (acc / max(w, 1e-4)), c.a);
}`;

/** A lens for the cutaway's render: what it holds sharp, and how soft the rest falls. */
export interface CutLens {
  /** What is in focus: a world point (its distance from the camera) or a distance, world units. */
  focus: V3 | number;
  /** The circle of confusion at infinity (and at half the focus distance), px (default 8). */
  blur?: number;
  /** The most any pixel softens, px (default 18). */
  maxBlur?: number;
  /** Ambient occlusion: how far a crease's shadow reaches (world units) and how dark it falls (default 0.8); none when left out. */
  ao?: { radius: number; strength?: number };
}

/**
 * The cutaway of a set of meshes in a Stage lit by a World. Add each part once (in init), then call
 * render(r, out, t) in place of stage.render: it cuts, caps, fades the glass, draws the hairlines into
 * stage.lines (after the ones you added that frame) and draws the Stage over `out` through a target of its
 * own (the caps need a stencil buffer).
 */
export class Cutaway {
  readonly keys: CutKey[];
  readonly origin: V3;
  readonly side: CutSide;
  private parts: Part[] = [];
  private planeA = new THREE.Plane(new THREE.Vector3(0, 0, -1), BIG);
  private planeB = new THREE.Plane(new THREE.Vector3(-1, 0, 0), -BIG);
  private back: THREE.MeshBasicMaterial;
  private front: THREE.MeshBasicMaterial;
  private capGeo = new THREE.PlaneGeometry(2, 2);
  private rt: THREE.WebGLRenderTarget | null = null;

  private blit = new FSPass(BLIT, { src: { value: null } });
  private dof = new FSPass(DOF, { src: { value: null }, depthTex: { value: null }, near: { value: 0.1 }, far: { value: 100 }, focus: { value: 1 }, blur: { value: 8 }, maxBlur: { value: 18 }, px: { value: new THREE.Vector2() } });
  private aoPass = new FSPass(AO, { depthTex: { value: null }, near: { value: 0.1 }, far: { value: 100 }, tanHalf: { value: new THREE.Vector2() }, radius: { value: 0.1 }, strength: { value: 0.8 }, px: { value: new THREE.Vector2() } });
  private aoApply = new FSPass(AO_APPLY, { src: { value: null }, ao: { value: null }, depthTex: { value: null }, near: { value: 0.1 }, far: { value: 100 }, px: { value: new THREE.Vector2() } });
  private aoRT: THREE.WebGLRenderTarget | null = null;
  private aoOut: THREE.WebGLRenderTarget | null = null;
  private bounds = new THREE.Sphere(new THREE.Vector3(), 0);
  private cp: CutPlanes = { n: [0, 0, 1], d: Infinity, side: [1, 0, 0], stop: -Infinity };

  constructor(readonly stage: Stage, readonly world: World, o: CutawayOpts = {}) {
    this.keys = o.keys ?? [];
    this.origin = o.origin ?? [0, 0, 0];
    this.side = o.side ?? 'right';
    const stencil = (side: THREE.Side, op: THREE.StencilOp) => new THREE.MeshBasicMaterial({
      colorWrite: false, depthWrite: false, depthTest: false, side,
      clippingPlanes: [this.planeA, this.planeB], clipIntersection: true,
      stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, stencilFail: op, stencilZFail: op, stencilZPass: op,
    });
    this.back = stencil(THREE.BackSide, THREE.IncrementWrapStencilOp);
    this.front = stencil(THREE.FrontSide, THREE.DecrementWrapStencilOp);
    // (the motion log: each key's move, from where it starts to where it lands)
    const L = resolveKeys(this.keys);
    L.forEach((k, i) => { if (i > 0) logEnter('section', 'move', k.t - Math.min(k.move ?? k.t - L[i - 1]!.t, k.t - L[i - 1]!.t), k.t); });
  }

  /** The parts' names, in the order they were added. */
  get names() { return this.parts.map((p) => p.name); }

  /**
   * Adds a part: a Mesh or an InstancedMesh (many of one thing: balls, bumps, capacitors) already placed in
   * the set. It goes into the World (casting and taking its shadow), its materials are cloned to take the cut,
   * and it gets its caps, its glass and its drawing. Parts added later paint their caps over earlier ones
   * where they overlap (a via inside its layer): add the outer part first. Returns the mesh.
   */
  add<T extends THREE.Mesh>(mesh: T, o: CutPartOpts = {}): T {
    const i = this.parts.length;
    const cut = o.cut ?? true;
    const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((m) => {
      const c = m.clone();
      if (c.userData.cutawaySection) {
        const u = (c as THREE.RawShaderMaterial).uniforms;
        u.mode!.value = cut ? 1 : 0;
      } else if (cut) {
        c.clippingPlanes = [this.planeA, this.planeB];
        c.clipIntersection = true;
        c.clipShadows = true;
      }
      return c;
    });
    mesh.material = Array.isArray(mesh.material) ? mats : mats[0]!;
    const sections = mats.filter((m) => m.userData.cutawaySection) as THREE.RawShaderMaterial[];
    const part: Part = { obj: mesh, name: o.name ?? `part ${i + 1}`, cut, occludes: o.occludes ?? true, edges: null, set: null, solid: mats, ghost: null, caps: [], capU: null, sections, bvh: null };
    const inst = (mesh as unknown as THREE.InstancedMesh).isInstancedMesh ? (mesh as unknown as THREE.InstancedMesh) : null;
    const child = (mat: THREE.Material, order: number) => {
      const m = inst ? new THREE.InstancedMesh(mesh.geometry, mat, inst.count) : new THREE.Mesh(mesh.geometry, mat);
      if (inst) (m as THREE.InstancedMesh).instanceMatrix = inst.instanceMatrix;
      m.renderOrder = order;
      m.frustumCulled = false;
      m.userData.noShadow = true;
      mesh.add(m);
      return m;
    };
    if (cut && o.cap !== false) {
      // the count: back faces up, front faces down (no depth test: every face along the ray counts), then
      // the caps where it is not zero, which set it back to zero as they go
      child(this.back, 10 + i * 3);
      child(this.front, 11 + i * 3);
      const style = o.section ?? { fill: scaleRGB(colorOf(mats[0]), 0.7) };
      const shared = sectionUniforms(style);
      part.capU = shared;
      for (const mode of [2, 3]) {
        const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: SECTION_VERT, fragmentShader: SECTION_FRAG, uniforms: { ...shared, mode: { value: mode } }, side: THREE.DoubleSide });
        m.stencilWrite = true;
        m.stencilRef = 0;
        m.stencilFunc = THREE.NotEqualStencilFunc;
        m.stencilFail = m.stencilZFail = m.stencilZPass = THREE.ReplaceStencilOp;
        const cap = new THREE.Mesh(this.capGeo, m);
        cap.renderOrder = 12 + i * 3;
        cap.frustumCulled = false;
        cap.visible = false;
        cap.userData.noShadow = true;
        this.stage.scene.add(cap);
        part.caps.push(cap);
        part.sections.push(m);
      }
    }
    if (o.ghost && !inst) {
      const gm = ghostMaterial(o.ghost, cut);
      const g = new THREE.Mesh(mesh.geometry, gm);
      g.frustumCulled = false;
      g.visible = false;
      g.userData.noShadow = true;
      mesh.add(g);
      part.ghost = { style: o.ghost, mesh: g, mat: gm, k: 0 };
      logEnter('ghost', 'fade', o.ghost.at, (o.ghost.at ?? 0) + (o.ghost.dur ?? DUR.hero), { part: part.name });
    }
    if (o.edges !== false) {
      const e = o.edges ?? {};
      const color = e.color ?? LIN.bone;
      part.edges = { crease: e.crease ?? 30, silhouette: e.silhouette ?? true, color, width: e.width ?? 1.0, alpha: e.alpha ?? 0.62, outline: e.outline ?? color, outlineWidth: e.outlineWidth ?? 2.2, outlineAlpha: e.outlineAlpha ?? 0.9 };
      part.set = edgeSet(mesh.geometry, part.edges.crease);
    }
    // a part already in the set (inside a placed group) stays where it is; one standing alone joins the World
    if (mesh.parent) {
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.updateWorldMatrix(true, true);
    } else {
      this.world.add(mesh);
      mesh.updateMatrixWorld(true);
    }
    // the extent of what is cut (the caps cover it)
    if (cut) {
      if (inst) inst.computeBoundingSphere(); else mesh.geometry.computeBoundingSphere();
      const s = (inst ? inst.boundingSphere! : mesh.geometry.boundingSphere!).clone().applyMatrix4(mesh.matrixWorld);
      if (this.bounds.radius <= 0) this.bounds.copy(s); else this.bounds.union(s);
    }
    this.parts.push(part);
    return mesh;
  }

  planesAt(t: number): CutPlanes { return cutPlanesAt(this.keys, t, { origin: this.origin, side: this.side }); }

  /** A point carried along the cutting plane's normal onto the plane at t: an anchor that sits on the cut face. */
  onPlane(p: V3, t: number): V3 {
    const cp = this.planesAt(t);
    if (!Number.isFinite(cp.d)) return p;
    const k = dot3(cp.n, p) - cp.d;
    return [p[0] - cp.n[0] * k, p[1] - cp.n[1] * k, p[2] - cp.n[2] * k];
  }

  /** How far part `name` (or index) has turned to glass at t. */
  ghostOf(name: string | number, t: number) {
    const p = typeof name === 'number' ? this.parts[name] : this.parts.find((x) => x.name === name);
    return ghostAt(p?.ghost?.style, t);
  }

  /** Sets the cut, the glass and the light for time t (render() calls it; call it yourself before anchor() at another time). */
  private pose(t: number) {
    const cp = (this.cp = this.planesAt(t));
    const d = fin(cp.d), stop = fin(cp.stop);
    this.planeA.normal.set(-cp.n[0], -cp.n[1], -cp.n[2]); this.planeA.constant = d;
    this.planeB.normal.set(-cp.side[0], -cp.side[1], -cp.side[2]); this.planeB.constant = stop;
    const key = new THREE.Vector3().subVectors(this.world.key.position, this.world.key.target.position).normalize();
    const R = Math.max(1e-3, this.bounds.radius) * 1.6, c = this.bounds.center;
    const place = (cap: THREE.Mesh, n: V3, off: number, on: boolean) => {
      cap.visible = on;
      if (!on) return;
      const k = dot3(n, [c.x, c.y, c.z]) - off;
      cap.position.set(c.x - n[0] * k, c.y - n[1] * k, c.z - n[2] * k);
      cap.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...n));
      cap.scale.setScalar(R);
      cap.updateMatrixWorld();
    };
    const cutting = Math.abs(d) < BIG && Math.abs(dot3(cp.n, [c.x, c.y, c.z]) - d) < R;
    const stopping = cutting && Math.abs(stop) < BIG;
    const fog = this.stage.fog;
    for (const p of this.parts) {
      const mats = [...p.sections, ...(p.ghost ? [p.ghost.mat] : [])];
      for (const m of mats) {
        const u = m.uniforms;
        (u.clipA!.value as THREE.Vector4).set(cp.n[0], cp.n[1], cp.n[2], d);
        (u.clipB!.value as THREE.Vector4).set(cp.side[0], cp.side[1], cp.side[2], stop);
        (u.keyDir!.value as THREE.Vector3).copy(key);
        // (the Stage fogs a mesh's own material; one in a carved mesh's list is fogged here)
        (u.fogColor!.value as THREE.Vector3).set(...(fog?.color ?? [0, 0, 0]));
        u.fogNear!.value = fog?.near ?? 0;
        u.fogFar!.value = fog?.far ?? 0;
      }
      if (p.caps.length) {
        // (a part turned to glass shows no solid cut face: its caps go as its skin goes)
        const solid = ghostAt(p.ghost?.style, t) < 0.5;
        place(p.caps[0]!, cp.n, d, cutting && solid);
        place(p.caps[1]!, cp.side, stop, stopping && solid);
        p.obj.updateMatrixWorld();
        (p.capU!.toLocal!.value as THREE.Matrix4).copy(p.obj.matrixWorld).invert();
      }
      for (const m of p.sections) if (m.uniforms.mode!.value === 1) (m.uniforms.toLocal!.value as THREE.Matrix4).copy(p.obj.matrixWorld).invert();
      if (p.ghost) {
        const k = (p.ghost.k = ghostAt(p.ghost.style, t));
        p.ghost.mesh.visible = k > 0;
        p.ghost.mat.uniforms.fade!.value = k;
        for (const m of p.solid) {
          const fading = k > 0 && k < 1;
          if (m.transparent !== fading) { m.transparent = fading; m.needsUpdate = true; }
          m.opacity = 1 - k;
          m.depthWrite = k < 0.5;
          m.visible = k < 1;
        }
        p.obj.castShadow = k < 0.5;
      }
    }
  }

  /**
   * Cuts, caps and draws the set at film time t over `out` (what it holds stays behind the set: draw the ground
   * first). Add your own hairlines to stage.lines before (cleared each frame); the parts' drawing is added here.
   * `lens` adds depth of field: the named part sharp, the balls in front soft (a Layer2D over it stays sharp).
   */
  render(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, t: number, lens?: CutLens) {
    this.pose(t);
    this.drawLines();
    const rt = (this.rt ??= this.target());
    this.blit.u.src!.value = out.texture;
    this.blit.render(r, rt);
    r.setRenderTarget(rt);
    r.clear(false, true, true);
    r.localClippingEnabled = true;
    this.stage.render(r, rt);
    const cam = this.stage.cam;
    const f = lens ? (typeof lens.focus === 'number' ? lens.focus : cam.getWorldPosition(new THREE.Vector3()).distanceTo(new THREE.Vector3(...lens.focus))) : NaN;
    const dof = !!lens && f > 0;
    let src = rt.texture;
    if (lens?.ao && lens.ao.radius > 0) {
      // (the occlusion off the depth, smoothed and laid on the colour, before the lens softens it)
      const ao = (this.aoRT ??= makeRT(W, H)), lit = (this.aoOut ??= makeRT(W, H));
      const a = this.aoPass.u, b = this.aoApply.u;
      a.depthTex!.value = rt.depthTexture; a.near!.value = cam.near; a.far!.value = cam.far; a.radius!.value = lens.ao.radius; a.strength!.value = lens.ao.strength ?? 0.8;
      const ty = Math.tan((cam.fov * Math.PI) / 360);
      (a.tanHalf!.value as THREE.Vector2).set(ty * cam.aspect, ty); (a.px!.value as THREE.Vector2).set(1 / rt.width, 1 / rt.height);
      this.aoPass.render(r, ao);
      b.src!.value = rt.texture; b.ao!.value = ao.texture; b.depthTex!.value = rt.depthTexture; b.near!.value = cam.near; b.far!.value = cam.far;
      (b.px!.value as THREE.Vector2).set(1 / rt.width, 1 / rt.height);
      this.aoApply.render(r, dof ? lit : out);
      if (!dof) return;
      src = lit.texture;
    }
    if (!dof) {
      this.blit.u.src!.value = rt.texture;
      this.blit.render(r, out);
      return;
    }
    const u = this.dof.u;
    u.src!.value = src;
    u.depthTex!.value = rt.depthTexture;
    u.near!.value = cam.near; u.far!.value = cam.far; u.focus!.value = f;
    u.blur!.value = (lens.blur ?? 8) * SCALE;
    u.maxBlur!.value = Math.max(1, (lens.maxBlur ?? 18) * SCALE);
    (u.px!.value as THREE.Vector2).set(1 / rt.width, 1 / rt.height);
    this.dof.render(r, out);
  }

  /** The stencil target, with its depth readable (the lens reads it). */
  private target() {
    const rt = makeRT(W, H, { stencilBuffer: true });
    const d = new THREE.DepthTexture(rt.width, rt.height, THREE.UnsignedInt248Type);
    d.format = THREE.DepthStencilFormat;
    rt.depthTexture = d;
    return rt;
  }

  /** Every part's hairlines and the cut's outline, into stage.lines, from the camera as it stands. */
  private drawLines() {
    const lines = this.stage.lines, eye = this.eye();
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    for (const p of this.parts) {
      const E = p.edges;
      if (!E) continue;
      const strength = lerp(1, p.ghost?.style.edges ?? 0.8, p.ghost ? p.ghost.k : 0);
      const col = E.color, out = E.outline;
      // to world, pulled a hair toward the camera so a line on a face is never lost in it
      this.walk(p, eye, (section, ax, ay, az, bx, by, bz) => {
        a.set(ax, ay, az).lerp(eye, 4e-4); b.set(bx, by, bz).lerp(eye, 4e-4);
        if (section) lines.seg(a.x, a.y, a.z, b.x, b.y, b.z, E.outlineWidth, out[0], out[1], out[2], E.outlineAlpha * strength);
        else lines.seg(a.x, a.y, a.z, b.x, b.y, b.z, E.width, col[0], col[1], col[2], E.alpha * strength);
      });
    }
  }

  /** The camera's position, its matrices brought up to date. */
  private eye() {
    const cam = this.stage.cam;
    cam.updateMatrixWorld();
    return cam.getWorldPosition(new THREE.Vector3());
  }

  /**
   * A part's drawing as the cut leaves it, in world space: each crease and silhouette edge (the stretch the cut
   * keeps) and each segment of its cut's outline (section true), instance by instance, those in view only.
   */
  private walk(p: Part, eye: THREE.Vector3, visit: (section: boolean, ax: number, ay: number, az: number, bx: number, by: number, bz: number) => void) {
    if (!p.obj.visible) return;
    const cam = this.stage.cam, cp = this.cp;
    const set = (p.set ??= edgeSet(p.obj.geometry, p.edges?.crease ?? 30));
    const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const M = new THREE.Matrix4(), Mi = new THREE.Matrix4(), I = new THREE.Matrix4(), sph = new THREE.Sphere();
    const e = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    const nl = [0, 0, 0], sl = [0, 0, 0];
    const cutNow = Number.isFinite(cp.d);
    const dW = fin(cp.d), stopW = fin(cp.stop);
    const inst = (p.obj as unknown as THREE.InstancedMesh).isInstancedMesh ? (p.obj as unknown as THREE.InstancedMesh) : null;
    const n = inst ? inst.count : 1;
    p.obj.updateMatrixWorld();
    for (let j = 0; j < n; j++) {
      if (inst) { inst.getMatrixAt(j, I); M.multiplyMatrices(p.obj.matrixWorld, I); } else M.copy(p.obj.matrixWorld);
      sph.center.set(...set.center).applyMatrix4(M);
      sph.radius = set.radius * M.getMaxScaleOnAxis();
      if (!frustum.intersectsSphere(sph)) continue;
      Mi.copy(M).invert();
      e.copy(eye).applyMatrix4(Mi);
      // does the cut reach this instance: past both planes by its radius it is gone, short of either it is whole
      const cc: V3 = [sph.center.x, sph.center.y, sph.center.z];
      const sa = dot3(cp.n, cc) - dW, sb = dot3(cp.side, cc) - stopW;
      if (p.cut && cutNow && sa > sph.radius && sb > sph.radius) continue;
      const cutsThis = p.cut && cutNow && sa > -sph.radius && sb > -sph.radius;
      // the cut in the part's own space: n' = M^T n, d' = d - n.t
      let dl = BIG, stopl = -BIG;
      if (cutsThis) {
        const m = M.elements;
        for (const [w, out] of [[cp.n, nl], [cp.side, sl]] as const) { out[0] = m[0]! * w[0] + m[1]! * w[1] + m[2]! * w[2]; out[1] = m[4]! * w[0] + m[5]! * w[1] + m[6]! * w[2]; out[2] = m[8]! * w[0] + m[9]! * w[1] + m[10]! * w[2]; }
        dl = dW - dot3(cp.n, [m[12]!, m[13]!, m[14]!]);
        stopl = stopW - dot3(cp.side, [m[12]!, m[13]!, m[14]!]);
      }
      const push = (section: boolean, ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
        a.set(ax, ay, az).applyMatrix4(M); b.set(bx, by, bz).applyMatrix4(M);
        visit(section, a.x, a.y, a.z, b.x, b.y, b.z);
      };
      const edge = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
        const r = cutsThis ? removedSpan(ax, ay, az, bx, by, bz, nl, dl, sl, stopl) : null;
        if (!r) return push(false, ax, ay, az, bx, by, bz);
        if (r[0] > 1e-6) push(false, ax, ay, az, ax + (bx - ax) * r[0], ay + (by - ay) * r[0], az + (bz - az) * r[0]);
        if (r[1] < 1 - 1e-6) push(false, ax + (bx - ax) * r[1], ay + (by - ay) * r[1], az + (bz - az) * r[1], bx, by, bz);
      };
      const cr = set.crease;
      for (let i = 0; i + 5 < cr.length; i += 6) edge(cr[i]!, cr[i + 1]!, cr[i + 2]!, cr[i + 3]!, cr[i + 4]!, cr[i + 5]!);
      if (p.edges?.silhouette ?? true) {
        const sm = set.smooth;
        for (const i of silhouetteEdges(sm, [e.x, e.y, e.z])) edge(sm[i]!, sm[i + 1]!, sm[i + 2]!, sm[i + 3]!, sm[i + 4]!, sm[i + 5]!);
      }
      if (cutsThis) {
        const seg = sectionSegments(set.tris, { n: nl as V3, d: dl, side: sl as V3, stop: stopl > -BIG + 1 ? stopl : -Infinity });
        for (let i = 0; i + 5 < seg.length; i += 6) push(true, seg[i]!, seg[i + 1]!, seg[i + 2]!, seg[i + 3]!, seg[i + 4]!, seg[i + 5]!);
      }
    }
  }

  /**
   * A part's shape on screen at time t (the camera as it stands: place it for t first), for a carry or a match
   * cut between this cutaway and a 2D scene: `of: 'section'` (default) the outline of its cut face, `'part'`
   * its whole drawing as the cut leaves it (seen or behind something). Null when the part is unknown or
   * nothing of it is in view (no cut face yet, for 'section'). The 2D scene opens (or closes) on the same
   * rect or hull in the same place: give it the values at the frame where the two meet.
   */
  shape(part: string | number, t: number, o: { of?: 'section' | 'part' } = {}): CutShape | null {
    const p = typeof part === 'number' ? this.parts[part] : this.parts.find((x) => x.name === part);
    if (!p) return null;
    this.pose(t);
    const eye = this.eye(), cam = this.stage.cam, only = (o.of ?? 'section') === 'section';
    const segs: number[] = [], pts: [number, number][] = [];
    const v = new THREE.Vector3(), w = new THREE.Vector3(), z = new THREE.Vector3();
    const ahead = (q: THREE.Vector3) => z.copy(q).applyMatrix4(cam.matrixWorldInverse).z < -cam.near;
    const screen = (q: THREE.Vector3): [number, number] => { q.project(cam); return [(q.x * 0.5 + 0.5) * W, (0.5 - q.y * 0.5) * H]; };
    this.walk(p, eye, (section, ax, ay, az, bx, by, bz) => {
      if (only && !section) return;
      // (a point behind the camera has no place on screen)
      v.set(ax, ay, az); w.set(bx, by, bz);
      if (!ahead(v) || !ahead(w)) return;
      const A = screen(v), B = screen(w);
      segs.push(A[0], A[1], B[0], B[1]);
      pts.push(A, B);
    });
    if (!pts.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    return { rect: [x0, y0, x1 - x0, y1 - y0], center: [(x0 + x1) / 2, (y0 + y1) / 2], segs, hull: hull2D(pts) };
  }

  /**
   * Where world point p lands on screen at time t (the camera as it stands: place it for t first), and whether
   * the camera sees it: hidden behind a part that stands (glass never hides) or behind a cut face.
   */
  anchor(p: V3, t: number): CutAnchor {
    this.pose(t);
    const cam = this.stage.cam;
    cam.updateMatrixWorld();
    const v = new THREE.Vector3(...p).project(cam);
    const eye = cam.getWorldPosition(new THREE.Vector3());
    const target = new THREE.Vector3(...p);
    const depth = eye.distanceTo(target);
    const vs = new THREE.Vector3(...p).applyMatrix4(cam.matrixWorldInverse);
    const front = vs.z < -cam.near && vs.z > -cam.far;
    const x = (v.x * 0.5 + 0.5) * W, y = (0.5 - v.y * 0.5) * H;
    return { x, y, front, hidden: front && this.blocked(eye, target, depth), depth };
  }

  /** True when something the camera sees first stands between the eye and the target. */
  private blocked(eye: THREE.Vector3, target: THREE.Vector3, depth: number) {
    const cp = this.cp, eps = Math.max(1e-6, depth * 2e-3);
    const dir = new THREE.Vector3().subVectors(target, eye).normalize();
    const M = new THREE.Matrix4(), Mi = new THREE.Matrix4(), I = new THREE.Matrix4();
    const ray = new THREE.Ray(), o = new THREE.Vector3(), q = new THREE.Vector3(), hp = new THREE.Vector3();
    // the cut faces: where the sight line crosses a cap inside a part that stands
    const caps: THREE.Vector3[] = [];
    if (Number.isFinite(cp.d)) {
      for (const [n, d, s, stop] of [[cp.n, cp.d, cp.side, cp.stop], [cp.side, cp.stop, cp.n, cp.d]] as const) {
        if (!Number.isFinite(d)) continue;
        const den = dot3(n, [dir.x, dir.y, dir.z]);
        if (Math.abs(den) < 1e-9) continue;
        const k = (d - dot3(n, [eye.x, eye.y, eye.z])) / den;
        if (k <= eps || k >= depth - eps) continue;
        q.copy(eye).addScaledVector(dir, k);
        if (dot3(s, [q.x, q.y, q.z]) > stop) caps.push(q.clone());
      }
    }
    const probe = new THREE.Vector3(0.31, 0.83, 0.47).normalize();
    for (const p of this.parts) {
      if (!p.occludes || !p.obj.visible || (p.ghost && p.ghost.k >= 0.5)) continue;
      const bvh = (p.bvh ??= new MeshBVH(p.obj.geometry, { indirect: true }));
      const inst = (p.obj as unknown as THREE.InstancedMesh).isInstancedMesh ? (p.obj as unknown as THREE.InstancedMesh) : null;
      const n = inst ? inst.count : 1;
      p.obj.geometry.computeBoundingSphere();
      const bs = p.obj.geometry.boundingSphere!;
      for (let j = 0; j < n; j++) {
        if (inst) { inst.getMatrixAt(j, I); M.multiplyMatrices(p.obj.matrixWorld, I); } else M.copy(p.obj.matrixWorld);
        const c = bs.center.clone().applyMatrix4(M), rad = bs.radius * M.getMaxScaleOnAxis();
        const near = ray.set(eye, dir).distanceSqToPoint(c) <= rad * rad;
        if (!near) continue;
        Mi.copy(M).invert();
        o.copy(eye).applyMatrix4(Mi);
        const end = target.clone().applyMatrix4(Mi);
        ray.set(o, end.clone().sub(o).normalize());
        for (const h of bvh.raycast(ray, THREE.DoubleSide, 0, o.distanceTo(end))) {
          hp.copy(h.point).applyMatrix4(M);
          const dh = eye.distanceTo(hp);
          if (dh >= depth - eps) continue;
          if (p.cut && cutRemoves(cp, [hp.x, hp.y, hp.z])) continue;
          return true;
        }
        if (p.cut) for (const qc of caps) {
          // a cap hides the target where its crossing lies inside the part (an odd count of faces past it)
          const ql = qc.clone().applyMatrix4(Mi);
          if (bvh.raycast(ray.set(ql, probe), THREE.DoubleSide).length % 2 === 1) return true;
        }
      }
    }
    return false;
  }

  /** Frees the caps, the glass, the stencil target and the cloned materials (the World frees the geometry it owns). */
  dispose() {
    for (const p of this.parts) {
      for (const c of p.caps) { this.stage.scene.remove(c); (c.material as THREE.Material).dispose(); }
      p.ghost?.mat.dispose();
      for (const m of p.solid) m.dispose();
    }
    this.back.dispose(); this.front.dispose(); this.capGeo.dispose(); this.blit.dispose(); this.dof.dispose(); this.aoPass.dispose(); this.aoApply.dispose();
    this.releaseTarget();
  }

  /** Lets go of the stencil target while the film is elsewhere (made again at the next render). */
  [GPU_RELEASE]() { this.releaseTarget(); }

  private releaseTarget() { this.rt?.depthTexture?.dispose(); this.rt?.dispose(); this.rt = null; this.aoRT?.dispose(); this.aoOut?.dispose(); this.aoRT = this.aoOut = null; }
}

/** The convex hull of a set of screen points (Andrew's monotone chain), with no repeated or collinear points. @internal */
export function hull2D(pts: readonly (readonly [number, number])[]): [number, number][] {
  const P = pts.filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y)).map(([x, y]) => [x, y] as [number, number]).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const U = P.filter((p, i) => i === 0 || p[0] !== P[i - 1]![0] || p[1] !== P[i - 1]![1]);
  if (U.length < 3) return U;
  // (a turn under 1e-6 px^2 is a straight line: a point the projection keeps on an edge, give or take rounding)
  const turns = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]) > 1e-6;
  const lo: [number, number][] = [], hi: [number, number][] = [];
  for (const p of U) { while (lo.length >= 2 && !turns(lo[lo.length - 2]!, lo[lo.length - 1]!, p)) lo.pop(); lo.push(p); }
  for (let i = U.length - 1; i >= 0; i--) { const p = U[i]!; while (hi.length >= 2 && !turns(hi[hi.length - 2]!, hi[hi.length - 1]!, p)) hi.pop(); hi.push(p); }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}

/** A material's base colour (linear), for a cap's default fill. */
function colorOf(m: THREE.Material | undefined): RGB {
  const c = (m as THREE.MeshStandardMaterial | undefined)?.color;
  return c ? [c.r, c.g, c.b] : LIN.ash;
}

// ---------------------------------------------------------------- naming the parts (Layer2D)

/**
 * Label rows for anchors (screen y's, any order): top to bottom in the anchors' order, each at its anchor's y
 * or pushed down to `gap` px (default 52) below the row above, and the column pushed up when it would run past
 * `bottom`; never above `top`. NaN keeps its place in the list and gets NaN.
 */
export function labelColumn(ys: number[], o: { top?: number; bottom?: number; gap?: number } = {}): number[] {
  const gap = o.gap ?? 52, top = o.top ?? 250, bottom = o.bottom ?? 1160;
  const order = ys.map((y, i) => [y, i] as const).filter(([y]) => Number.isFinite(y)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out = ys.map(() => NaN);
  if (!order.length) return out;
  const rows = order.map(([y]) => clamp(y, top, bottom));
  for (let i = 1; i < rows.length; i++) rows[i] = Math.max(rows[i]!, rows[i - 1]! + gap);
  // pushed past the bottom: the column moves up as one, never above the top
  const over = rows[rows.length - 1]! - bottom;
  if (over > 0) for (let i = 0; i < rows.length; i++) rows[i] = rows[i]! - over;
  for (let i = 0; i < rows.length; i++) rows[i] = Math.max(rows[i]!, top + i * gap);
  order.forEach(([, k], i) => { out[k] = rows[i]!; });
  return out;
}

/**
 * A part named on a line that ends on it: a dot on the anchor, a leader drawn out to an elbow and along to the
 * label (EASE.enter, 0.25 s), then the label typed (marks' label) on a solid plate of the ground, so a hatch
 * or a bright part behind it never shows through. `to` is where the label's near end sits; it goes on the side
 * `to` lies (or `side`: a column of labels fanning out to anchors on both sides of it). Nothing while the anchor
 * is hidden, behind the camera or before t0; `accent` names the one part that matters; `alpha` lets it give way.
 */
export function cutCallout(c: CanvasRenderingContext2D, a: CutAnchor | null, to: [number, number], text: string, t: number, t0: number | undefined, o: { accent?: boolean; on?: Surface; size?: number; alpha?: number; side?: 'left' | 'right' } = {}) {
  logEnter('mark', 'draw', t0, (t0 ?? 0) + 0.25, { via: 'cutCallout', text });
  if (!a || !a.front || a.hidden || t0 === undefined || t < t0 || !Number.isFinite(a.x) || !Number.isFinite(a.y)) return;
  const sw = swatch(o.on ?? 'ink'), k = EASE.enter(clamp((t - t0) / 0.25)), alpha = clamp(o.alpha ?? 1);
  if (alpha <= 0) return;
  const dir = o.side ? (o.side === 'right' ? 1 : -1) : to[0] >= a.x ? 1 : -1;
  const elbow: [number, number] = [to[0] - dir * 30, to[1]], end: [number, number] = [to[0] - dir * 6, to[1]];
  const l1 = Math.hypot(elbow[0] - a.x, elbow[1] - a.y), l2 = Math.abs(end[0] - elbow[0]), L = (l1 + l2) * k;
  c.save();
  c.globalAlpha *= alpha;
  const color = o.accent ? sw.accent(1) : sw.type(0.92);
  // a dark keyline under the leader, so it reads over a lit face as well as the dark ground
  for (const [w, s] of [[6, sw.ground(0.55)], [2.5, color]] as const) {
    c.strokeStyle = s; c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(a.x, a.y);
    if (L <= l1) c.lineTo(a.x + (elbow[0] - a.x) * (L / Math.max(1e-6, l1)), a.y + (elbow[1] - a.y) * (L / Math.max(1e-6, l1)));
    else { c.lineTo(elbow[0], elbow[1]); c.lineTo(elbow[0] + dir * (L - l1), elbow[1]); }
    c.stroke();
  }
  c.fillStyle = sw.ground(0.7);
  c.beginPath(); c.arc(a.x, a.y, 8.5 * Math.min(1, k * 2), 0, Math.PI * 2); c.fill();
  c.fillStyle = color;
  c.beginPath(); c.arc(a.x, a.y, 5.5 * Math.min(1, k * 2), 0, Math.PI * 2); c.fill();
  if (k >= 1) {
    const size = o.size ?? 40, w = labelWidth(text, size), x0 = dir > 0 ? to[0] : to[0] - w;
    c.fillStyle = sw.ground(0.96);
    c.fillRect(x0 - size * 0.3, to[1] - size * 0.72, w + size * 0.6, size * 1.44);
  }
  c.restore();
  if (k >= 1) label(c, text, to[0], to[1], t, t0 + 0.25, { on: o.on, size: o.size ?? 40, align: dir > 0 ? 'left' : 'right', accent: o.accent, alpha });
}
