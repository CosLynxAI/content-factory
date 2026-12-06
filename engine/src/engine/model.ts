// A real object modelled from params and opened up as a studio render opens one (hardware cut in
// section, glass casings and exploded lines, as one kit): any subject's own parts built in 3D (boxes,
// cylinders, tubes, rings, cones, spheres, capsules, coil springs, gears, blades, turned profiles and cut outlines,
// each of its own material, repeated where the thing repeats: a row of pins, a grid of cells, a stack of plates),
// standing in a seamless cove lightening to its horizon: a strong warm key from high on the left with a dark shadow
// side, a weak cool fill, a bright rim, metals mirroring softboxes in a dark room, satin plastics, occlusion in the
// creases, depth of field on the part in view. A casing is clear frosted glass
// (from the start or on its word); a section sweeps through the rest on its word and caps each cut part solid in its
// own colour; the parts slide apart along an axis on `apart` (the exploded view) and work on their words (a pin
// lifts, a plunger slides, a rotor spins); one broad red arrow acts inside (a force, a flow, a turn); at most four
// parts are named on black tags on fine leaders at the frame's sides, and the camera pushes in on the part the line
// is about, the rest turning to glass, its true size dimensioned. Used by example-cutaway.
//
//   const model = new CutModel(ctx, st, (w) => this.said(w), params.model);   // in init()
//   return model.render(f, out);                                               // in render()
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Frame, SceneCtx } from './scene';
import { Layer2D, clearRT } from './gl';
import { World, FINISHES, type Stage } from './stage';
import { Shots, type Shot } from './shots';
import { LIN } from './palette';
import { envTexture } from './env';
import { SAFE, READ_FOOT } from './spoken';
import { clamp, lerp, hexToLinear, DUR, EASE } from './util';
import { F, font, layout } from './type';
import { markCanvas, MIN_LABEL } from './legible';
import { logEnter } from './motionlog';
import { W, H, K, TK } from '../format';
import { Cutaway, cutNormal, hull2D, type GhostStyle, type SectionStyle } from './cutaway';
import { pick, partGeometry, boxOf, capped, assemblyOf } from './realModel';

type V3 = [number, number, number];
type RGB = [number, number, number];

/** Rotate each instance about its own origin while keeping its authored offset. @internal */
export function spinInstancesAt(mesh: THREE.InstancedMesh, axis: THREE.Vector3, angle: number) {
  const rotation = new THREE.Quaternion().setFromAxisAngle(axis, angle), position = new THREE.Vector3(), scale = new THREE.Vector3(), original = new THREE.Quaternion(), matrix = new THREE.Matrix4();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix);
    matrix.decompose(position, original, scale);
    matrix.compose(position, rotation, scale);
    mesh.setMatrixAt(i, matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
}

/** A part's material: how it is lit and how its cut face is drawn. */
export type ModelFinish = 'metal' | 'brass' | 'copper' | 'steel' | 'chrome' | 'brushed' | 'iridescent' | 'silicon' | 'plastic' | 'carpaint' | 'ceramic' | 'glass' | 'crystal' | 'liquid' | 'rubber' | 'velvet' | 'paper' | 'foam' | 'glow';
export type ModelShape = 'box' | 'cylinder' | 'tube' | 'ring' | 'cone' | 'sphere' | 'capsule' | 'spring' | 'gear' | 'blades' | 'profile' | 'outline' | 'dial' | 'pipe';
export interface ModelPart {
  /** Its id (moves and the focus name it), and its tag unless `label` says otherwise. */
  name: string;
  /** Its tag's text, measured and fitted to the safe column, or false for none. */
  label?: string | false;
  /**
   * A part of the real model (ModelParams.file): the nodes it is made of, by name (any case, `*` for any run of
   * characters: 'piston*') or by id from its report ('n12'); a node brings everything under it. Such a part keeps the
   * model's own surfaces and place (no shape or `at`), unless `finish` or `color` gives it the kit's.
   */
  nodes?: string[];
  /** The primitive it is built as (a part with no `nodes`). */
  shape?: ModelShape;
  /** box: the centre of its bottom face; sphere: its centre; any other: the centre of the end it starts from (with a real model, in its units). */
  at?: V3;
  /** Which way an axial part runs from `at` (default 'y', up; an outline's thickness default 'z', toward the camera). */
  axis?: 'x' | 'y' | 'z';
  /**
   * profile: its outline as [radius, along the axis] from `at`, revolved; outline: its shape as [x, y] face-on from `at`,
   * `length` thick; pipe: its run as [x, y, z] from `at`, a smooth bend through each, `r` thick (a hose, a cable, a vein, a duct).
   */
  points?: number[][];
  /** box: [w (x), h (y), d (z)]. */
  size?: V3;
  r?: number;
  length?: number;
  /** tube or ring: its bore; outline: a round hole this radius through its middle. */
  rIn?: number;
  /** cone: its far end's radius. */
  r1?: number;
  coils?: number;
  /** gear: its teeth; blades: how many (default 18 and 7). */
  teeth?: number;
  /** spring: its wire's radius. */
  wire?: number;
  /** A casing's wall thickness (box, cylinder, cone, sphere, capsule, profile): the part is a closed shell, cut and capped at its walls only. */
  wall?: number;
  finish?: ModelFinish;
  color?: string;
  /**
   * Copies: n along step, and n2 along step2 (a grid); vary: each copy's length (or box height) as a share. With
   * `around` (a point its axis passes through), the n copies stand evenly round that axis (`axis`, default the part's
   * own) instead: a bolt circle, a bearing's balls, a ring of pistons, a stage of blades, cans round a shaft; n2 copies
   * of the whole ring along step2 (the stages of a compressor).
   */
  repeat?: { n: number; step?: V3; n2?: number; step2?: V3; vary?: number[]; around?: V3; axis?: 'x' | 'y' | 'z' };
  /** It travels by `by` on its word (or at a share of the scene), over dur s; back: it returns after. */
  move?: { by: V3; word?: string; at?: number; dur?: number; back?: boolean };
  /** Turns a second about its axis (a rotor, a plug turning). */
  spin?: number;
  /** Its tag lands on this word (else in its turn as the parts are named). */
  word?: string;
  /** A casing as a ghosted shell (edge-lit, see-through, never cut): true from the start, or the word it turns to glass on. */
  glass?: boolean | string;
  /** Whether the section cuts it (default true; false for a part with `text`). */
  cut?: boolean;
  /** The part in the accent: its cut face glows. */
  lit?: boolean;
  /** Its surface's own detail, printed on it (a board's traces, a comb's cells, wood's grain, a grille's holes, type), every `detailSize` units (default a fifth of its size); a metal is brushed unless it names another. */
  detail?: ModelDetail;
  detailSize?: number;
  /** Its own words on its face, once, filling it (a chip's marking, a key's legend, a plate's rating, a carved inscription): printed and pressed in like `detail`, in place of it. */
  text?: string;
}
export interface ModelParams {
  title?: string;
  /**
   * A real model of the subject (media/<file>: glb, gltf, obj, fbx, stl, ply, 3mf, usdz), loaded by the scene and passed to
   * CutModel: its parts are its nodes (`nodes`), every unit (at, by, a dimension's place) is the model's own.
   */
  file?: string;
  /** The model turned before anything else (degrees about x, y, z): a z-up CAD model stood upright is [-90, 0, 0]. */
  turn?: V3;
  /** What of the model no part names: 'solid' (default, unnamed, cut with the rest), 'glass' (a ghost round the parts) or 'hide'. */
  rest?: 'solid' | 'glass' | 'hide';
  parts: ModelPart[];
  cutWord?: string;
  /** The part the camera pushes in on (its name), on its word (default 60% through). */
  focus?: string;
  focusWord?: string;
  /**
   * A dimension on a part's extent (its name, the true size, and along which axis: default its own): drawn in the
   * close-up, and in the wide view too when there is no `stack`.
   */
  dimension?: { part: string; label: string; axis?: 'x' | 'y' | 'z' };
  /**
   * A layer stack (a bracket counting a chip's layers): a brace beside the named parts, stacked along `axis`
   * (default y), a tick at each layer, its label at the brace's point, in the wide view from its word (default as
   * the parts are named) until the push-in.
   */
  stack?: { parts: string[]; label: string; axis?: 'x' | 'y' | 'z'; word?: string };
  /**
   * The exploded view: on its word the named `parts` (default every part but a casing) slide apart along `axis`
   * (default y) by their rank along it, `gap` (a share of the model's size along it, default 0.22) between ranks:
   * the ones furthest along go furthest (a shaft's outer parts sliding off its end).
   */
  apart?: { word?: string; axis?: 'x' | 'y' | 'z'; gap?: number; parts?: string[] };
  /** One arrow acting inside: from one part to another (a force, a flow) or round one (`around`: a turn), drawn on on its word. */
  arrow?: { from: string; to?: string; around?: boolean; label?: string; word?: string };
}

const k3 = (c: RGB, s: number): RGB => [c[0] * s, c[1] * s, c[2] * s];
/** The axis a part runs along: a box and a sphere stand as they are; an outline's thickness faces the camera by default. */
const axisOf = (p: ModelPart): 'x' | 'y' | 'z' => (p.shape === 'box' || p.shape === 'sphere' ? 'y' : p.axis === 'x' || p.axis === 'y' || p.axis === 'z' ? p.axis : p.shape === 'outline' || p.shape === 'dial' ? 'z' : 'y');
/** Each finish's surface (MeshPhysicalMaterial fields; the room's reflections are scaled up from the paper rig's 0.6). */
const FINISH: Record<ModelFinish, THREE.MeshPhysicalMaterialParameters> = {
  metal: { metalness: 0.9, roughness: 0.22, envMapIntensity: 1.8 }, steel: { metalness: 0.95, roughness: 0.15, envMapIntensity: 2 },
  brass: { metalness: 0.92, roughness: 0.2, envMapIntensity: 1.8 }, copper: { metalness: 0.75, roughness: 0.3, envMapIntensity: 1.8 },
  silicon: { metalness: 0.3, roughness: 0.28, clearcoat: 0.6, envMapIntensity: 1.2 }, plastic: { roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.3, envMapIntensity: 1.3 },
  ceramic: { roughness: 0.55, clearcoat: 0.2, envMapIntensity: 0.9 }, liquid: { roughness: 0.12, clearcoat: 1, envMapIntensity: 1.4 },
  rubber: { roughness: 0.82, envMapIntensity: 0.5 }, paper: { roughness: 0.9, envMapIntensity: 0.4 }, foam: { roughness: 0.95, envMapIntensity: 0.3 }, glow: {},
  // (the 2026 product finishes, the same surfaces as World.mats: stage.ts FINISHES)
  ...FINISHES,
};
const BASE: Record<ModelFinish, RGB> = {
  metal: k3(LIN.ash, 0.75), brass: hexToLinear('#C9A23C'), copper: hexToLinear('#EE9A72'), steel: hexToLinear('#9AA4AE'), silicon: hexToLinear('#56606E'),
  plastic: hexToLinear('#E06A3A'), ceramic: hexToLinear('#E9E4DA'), glass: hexToLinear('#CFE6F5'), liquid: hexToLinear('#2F7FD0'), rubber: hexToLinear('#3A3D44'),
  paper: hexToLinear('#EFE9DD'), foam: hexToLinear('#8FB8D8'), glow: hexToLinear('#FF7A3A'),
  chrome: [0.96, 0.96, 0.97], brushed: hexToLinear('#A9ADB3'), iridescent: [0.45, 0.45, 0.47], carpaint: hexToLinear('#B3122E'), crystal: [1, 1, 1], velvet: hexToLinear('#5B2A86'),
};
/** The model drawn this large (world units: the World's light and shadow are sized for a few units). */
const SPAN = 6;
const MAX_MESHES = 120, MAX_COPIES = 400;
/** Round parts' segments: enough that a turned part reads smooth under the soft key. */
const FACETS = 48;
/**
 * The studio the object stands in (a product render's): a pale warm cove, its back a blush that
 * lightens toward the horizon, the floor the same pale stone running into it, so the object's own colours and
 * its soft shadow carry the frame.
 */
const STUDIO = { top: '#D9DCE1', horizon: '#F7F5F1', floor: '#CBC6C0' } as const;
/** The studio's lights (World's units): a key four times the fill, the rim near the key, a little ambient. */
const KEY = { key: 2.9, fill: 0.55, rim: 1.6, amb: 0.08 } as const;
const HORIZON = hexToLinear(STUDIO.horizon);
const ARROW = '#D0213C';
/** Solid parts' and glass's hairlines: a soft graphite, drawn over the light ground (linear). */
const INK: RGB = [0.02, 0.022, 0.026];
/** What the rest of the model turns to round the focus part: a clear frosted glass (linear tint). */
const DIM = new THREE.Vector3(0.7, 0.71, 0.73);

interface Move { by: THREE.Vector3; t0: number; dur: number; back: number | null }
interface Built { p: ModelPart; obj: THREE.Mesh; home: THREE.Vector3; box: THREE.Box3; move: Move | null; apart: Move | null; spinAxis: THREE.Vector3 | null; tagT: number; open?: boolean }
/** The real model's part that no part names (ModelParams.rest). */
const REST = 'rest';
/** The rest, or one of its pieces (`rest:<node id>`) when the whole model comes apart along its own hierarchy. */
const isRest = (name: string) => name === REST || name.startsWith(`${REST}:`);

/**
 * The exploded view's travel for each part (by index; null for one that stays): its rank along the axis by where its
 * centre stands, plus `first`, times `gap` world units, from t0 in turn (40 ms apart, bottom first).
 */
export function apartMoves(centres: number[], stays: boolean[], gap: number, t0: number, first = 0): ({ by: number; t0: number } | null)[] {
  const ranked = centres.map((c, i) => ({ c, i })).filter(({ i }) => !stays[i]).sort((a, b) => a.c - b.c || a.i - b.i);
  const out: ({ by: number; t0: number } | null)[] = centres.map(() => null);
  ranked.forEach(({ i }, k) => { out[i] = { by: (k + first) * gap, t0: t0 + k * 0.04 }; });
  return out;
}

/** The shapes `wall` hollows: a casing, a cabinet, a tank, a can, a jar, a case. */
const HOLLOW = new Set<ModelShape | undefined>(['box', 'cylinder', 'cone', 'sphere', 'capsule', 'profile']);
const isHollow = (p: ModelPart) => Number(p.wall) > 0 && HOLLOW.has(p.shape);

/**
 * A solid made a closed shell `t` thick: its own surface and, inside it, the same surface shrunk by t on every side
 * and turned inward (winding reversed, normals flipped), so the section counts it as one solid and caps only its
 * walls, the cavity and what it holds bared.
 */
export function hollow(g: THREE.BufferGeometry, t: number): THREE.BufferGeometry {
  g.computeBoundingBox();
  const size = g.boundingBox!.getSize(new THREE.Vector3()), c = g.boundingBox!.getCenter(new THREE.Vector3());
  const k = (v: number) => clamp((v - 2 * t) / Math.max(v, 1e-9), 0.05, 0.98);
  const flat = (x: THREE.BufferGeometry) => { const q = x.index ? x.toNonIndexed() : x.clone(); for (const n of Object.keys(q.attributes)) if (n !== 'position' && n !== 'normal') q.deleteAttribute(n); return q; };
  const outer = flat(g), inner = flat(g).translate(-c.x, -c.y, -c.z).scale(k(size.x), k(size.y), k(size.z)).translate(c.x, c.y, c.z);
  for (const name of ['position', 'normal']) {
    const a = inner.getAttribute(name) as THREE.BufferAttribute;
    for (let i = 0; i + 2 < a.count; i += 3) for (let j = 0; j < 3; j++) { const v = a.getComponent(i + 1, j); a.setComponent(i + 1, j, a.getComponent(i + 2, j)); a.setComponent(i + 2, j, v); }
  }
  const n = inner.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < n.array.length; i++) (n.array as Float32Array)[i] = -n.array[i]!;
  const out = mergeGeometries([outer, inner], false) ?? outer;
  for (const x of [g, outer, inner]) if (x !== out) x.dispose();
  return out;
}

/** One part's geometry (params units times S), along +y from the origin (an axial part) or about it, before its turn to its axis. */
function shapeGeometry(p: ModelPart, k: number, S: number): THREE.BufferGeometry | null {
  const g = solidGeometry(p, k, S);
  return g && isHollow(p) ? hollow(g, Number(p.wall) * S) : g;
}

/**
 * An outline's points with each gentle run between its corners (a turn of 40 degrees or more, and its ends) drawn as
 * the smooth curve through them (Catmull-Rom, 8 steps a span): a tank's dome reads round, never as the
 * facets of the few points a profile is written in, and a piston's step stays square.
 */
function smoothOutline(pts: [number, number][]): [number, number][] {
  if (pts.length < 3) return pts;
  const P = pts.map(([x, y]) => new THREE.Vector2(x, y));
  const corner = P.map((c, i) => {
    if (i === 0 || i === P.length - 1) return true;
    const a = c.clone().sub(P[i - 1]!), b = P[i + 1]!.clone().sub(c);
    return a.length() < 1e-9 || b.length() < 1e-9 || a.angleTo(b) >= 0.7;
  });
  const out: [number, number][] = [[pts[0]![0], pts[0]![1]]];
  let i0 = 0;
  for (let i = 1; i < P.length; i++) {
    if (!corner[i]) continue;
    const run = P.slice(i0, i + 1);
    if (run.length < 3) out.push([P[i]!.x, P[i]!.y]);
    else {
      const curve = new THREE.SplineCurve(run), n = (run.length - 1) * 8;
      // (SplineCurve is uniform Catmull-Rom through the run's points)
      for (let k = 1; k <= n; k++) { const q = curve.getPoint(k / n); out.push([q.x, q.y]); }
    }
    i0 = i;
  }
  return out;
}

/** Geometries as one, their positions and normals only (a merge needs the same attributes on each). */
function mergeFlat(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = list.map((g) => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); return q; });
  const out = mergeGeometries(flat, false) ?? flat[0]!;
  for (const g of [...list, ...flat]) if (g !== out) g.dispose();
  return out;
}

/**
 * A turned outline [radius, along] with its corners chamfered by `b` (a machined part's edges catch the key as a
 * bright line, never a hard CG corner), revolved: the corners where the outline turns by more than 30 degrees.
 * `closed`: the outline ends where it starts (a tube's section), every corner eased; else its two ends stay.
 */
function chamferedLathe(pts: [number, number][], b: number, closed: boolean): THREE.BufferGeometry {
  const P = pts.map(([x, y]) => new THREE.Vector2(x, y)), m = closed ? P.length - 1 : P.length, out: THREE.Vector2[] = [];
  for (let i = 0; i < m; i++) {
    const c = P[i]!;
    if (!closed && (i === 0 || i === m - 1)) { out.push(c.clone()); continue; }
    const a = P[(i - 1 + m) % m]!, d = P[(i + 1) % m]!, inn = c.clone().sub(a), outv = d.clone().sub(c), li = inn.length(), lo = outv.length();
    const turn = li > 1e-9 && lo > 1e-9 ? Math.acos(clamp(inn.dot(outv) / (li * lo), -1, 1)) : 0;
    const bb = Math.min(b, li * 0.4, lo * 0.4);
    if (turn < 0.52 || bb <= 0) { out.push(c.clone()); continue; }
    out.push(c.clone().sub(inn.normalize().multiplyScalar(bb)), c.clone().add(outv.normalize().multiplyScalar(bb)));
  }
  if (closed) out.push(out[0]!.clone());
  return new THREE.LatheGeometry(out.map((v) => new THREE.Vector2(Math.max(0, v.x), v.y)), FACETS);
}

/**
 * A stage of blades (a fan, a compressor or turbine stage, a propeller, an impeller): `n` cambered, twisted, tapering
 * blades from the hub's radius `ri` to the tip `r`, each section an airfoil whose chord leans off the axis (steep at
 * the root, flatter at the tip, as a real blade twists), `L` deep along y, round a hub; along +y from the origin.
 */
function bladesGeometry(n: number, r: number, ri: number, L: number): THREE.BufferGeometry {
  const K = 10, M = 14, pos: number[] = [], idx: number[] = [];
  const blade = (rot: number) => {
    const base = pos.length / 3, ca = Math.cos(rot), sa = Math.sin(rot);
    for (let k = 0; k <= K; k++) {
      const s = k / K, rho = lerp(ri * 0.97, r, s), beta = lerp(0.55, 1.05, s);
      // (a chord no longer than its share of the ring: neighbours overlap a little, never through each other)
      const c = Math.min((L * lerp(0.92, 0.75, s)) / Math.cos(beta), ((2 * Math.PI * rho) / n / Math.max(Math.sin(beta), 0.2)) * 1.15);
      const th = c * lerp(0.1, 0.05, s), camber = c * 0.06;
      for (let m = 0; m < M; m++) {
        const top = m < M / 2, q = top ? m / (M / 2 - 1) : 1 - (m - M / 2) / (M / 2 - 1), u = q - 0.5;
        const half = th * 0.5 * Math.sqrt(Math.max(0, 1 - (2 * u) ** 2)) * (1 - 0.35 * q) + th * 0.04;
        const v = camber * (1 - (2 * u) ** 2) + (top ? half : -half);
        // (the chord leans by beta from the axis toward the turn; the section stands at radius rho on +x)
        const ax = L / 2 + u * c * Math.cos(beta) - v * Math.sin(beta), tg = u * c * Math.sin(beta) + v * Math.cos(beta);
        pos.push(rho * ca - tg * sa, ax, rho * sa + tg * ca);
      }
    }
    for (let k = 0; k < K; k++) for (let m = 0; m < M; m++) {
      const a = base + k * M + m, b2 = base + k * M + ((m + 1) % M), c2 = a + M, d = b2 + M;
      idx.push(a, b2, c2, b2, d, c2);
    }
    // (its root and tip closed: the section caps a closed solid)
    for (const k of [0, K]) for (let m = 1; m < M - 1; m++) { const o = base + k * M; if (k) idx.push(o, o + m, o + m + 1); else idx.push(o, o + m + 1, o + m); }
  };
  for (let i = 0; i < n; i++) blade((i / n) * Math.PI * 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const hub = chamferedLathe([[0, 0], [ri, 0], [ri, L], [0, L]], Math.min(ri, L) * 0.08, false);
  return mergeFlat([g, hub]);
}

/** A gear's face: n teeth (narrower at their tips, as a cut tooth is) round its root circle, a bore through it; r at the tips. */
function gearShape(n: number, r: number, bore: number): THREE.Shape {
  const sh = new THREE.Shape(), rr = r * (1 - clamp(2.5 / n, 0.08, 0.22)), pitch = (Math.PI * 2) / n;
  for (let i = 0; i < n; i++) {
    const c = i * pitch, seq: [number, number][] = [[rr, c - 0.5 * pitch], [rr, c - 0.27 * pitch], [r, c - 0.14 * pitch], [r, c + 0.14 * pitch], [rr, c + 0.27 * pitch]];
    seq.forEach(([q, a], j) => { const x = Math.cos(a) * q, y = Math.sin(a) * q; if (!i && !j) sh.moveTo(x, y); else sh.lineTo(x, y); });
  }
  sh.closePath();
  const hole = new THREE.Path(); hole.absarc(0, 0, bore, 0, Math.PI * 2, true); sh.holes.push(hole);
  return sh;
}

function solidGeometry(p: ModelPart, k: number, S: number): THREE.BufferGeometry | null {
  const r = Math.max(1e-3, (Number(p.r) || 1) * S), L = Math.max(1e-3, (Number(p.length) || (Number(p.r) || 1) * 2) * S * k);
  const pts = (Array.isArray(p.points) ? p.points.filter((q) => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite)) : []) as [number, number][];
  switch (p.shape) {
    case 'box': {
      const [w, h, d] = (Array.isArray(p.size) && p.size.length === 3 ? p.size : [1, 1, 1]).map((v) => Math.max(1e-3, Number(v) * S));
      const hh = h! * k, g = new RoundedBoxGeometry(w!, hh, d!, 3, Math.min(w!, hh, d!) * 0.03);
      return g.translate(0, hh / 2, 0);
    }
    // (a dial is a disc whose face is printed as one: see dialTexture)
    case 'cylinder': case 'dial': {
      // (a turned part's edges are chamfered, as a machined roller's or a can's are: its rims catch the key)
      const b = Math.min(r, L) * 0.06;
      if (b < r * 0.01) return new THREE.CylinderGeometry(r, r, L, FACETS, 1).translate(0, L / 2, 0);
      const disc = new THREE.Shape().absarc(0, 0, r - b, 0, Math.PI * 2, false);
      return new THREE.ExtrudeGeometry(disc, { depth: Math.max(1e-4, L - b * 2), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: FACETS }).translate(0, 0, b).rotateX(-Math.PI / 2);
    }
    case 'cone': { const r1 = Math.max(0, (Number(p.r1) || 0) * S); return chamferedLathe([[0, 0], [r, 0], [r1, L], [0, L]], Math.min(r, L) * 0.05, false); }
    case 'tube': case 'ring': {
      const ri = clamp((Number(p.rIn) || (Number(p.r) || 1) * 0.6) * S, 1e-3, r * 0.98);
      return chamferedLathe([[ri, 0], [r, 0], [r, L], [ri, L], [ri, 0]], Math.min(r - ri, L) * 0.12, true);
    }
    case 'pipe': {
      // a hose, a cable, a duct, a vein: a smooth run through its points, closed at both ends
      const run = (Array.isArray(p.points) ? p.points : []).filter((q) => Array.isArray(q) && q.length === 3 && q.every(Number.isFinite)).map((q) => new THREE.Vector3(q[0]! * S, q[1]! * S * k, q[2]! * S));
      if (run.length < 2) return null;
      const curve = new THREE.CatmullRomCurve3(run, false, 'centripetal'), segs = clamp(Math.round((curve.getLength() / r) * 2), 24, 400);
      const ends = [0, 1].map((u) => {
        const at = curve.getPointAt(u), dir = curve.getTangentAt(u).multiplyScalar(u ? 1 : -1);
        return new THREE.CircleGeometry(r, 20).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir)).translate(at.x, at.y, at.z);
      });
      return mergeFlat([new THREE.TubeGeometry(curve, segs, r, 20, false), ...ends]);
    }
    case 'profile': {
      // a turned part (a bottle, a piston, a nozzle, a valve stem): its outline [radius, along] revolved about its axis,
      // a gentle run of points drawn as the curve through them, a corner kept a corner
      // (a solid of revolution: an outline that starts or ends off the axis is closed onto it there, so the section
      // caps it; a hollow one is a `wall`)
      if (pts.length < 2) return null;
      const line = smoothOutline(pts.map(([q, y]) => [Math.max(0, q * S), y * S * k]));
      if (line[0]![0] > 1e-6) line.unshift([0, line[0]![1]]);
      if (line[line.length - 1]![0] > 1e-6) line.push([0, line[line.length - 1]![1]]);
      return new THREE.LatheGeometry(line.map(([x, y]) => new THREE.Vector2(x, y)), FACETS);
    }
    case 'outline': {
      // a cut or stamped part (a lever, a bracket, a cam, a key, a blade): its outline [x, y] face-on, `length` thick along its axis
      if (pts.length < 3) return null;
      const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x * S, y * S)));
      if (Number(p.rIn) > 0) { const hole = new THREE.Path(), c = pts.reduce((a, q) => [a[0] + q[0] / pts.length, a[1] + q[1] / pts.length], [0, 0]); hole.absarc(c[0]! * S, c[1]! * S, Number(p.rIn) * S, 0, Math.PI * 2, true); sh.holes.push(hole); }
      const bev = Math.min(L * 0.12, 0.04);
      return new THREE.ExtrudeGeometry(sh, { depth: Math.max(1e-3, L - bev * 2), bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, curveSegments: 12 }).translate(0, 0, bev).rotateX(-Math.PI / 2);
    }
    case 'sphere': return new THREE.SphereGeometry(r, FACETS, Math.round(FACETS / 2));
    case 'capsule': { const body = Math.max(1e-3, L - 2 * r); return new THREE.CapsuleGeometry(r, body, 8, FACETS).translate(0, L / 2, 0); }
    case 'gear': {
      // teeth round a hub with a bore, extruded along y from 0 to L, every edge eased
      const n = clamp(Math.round(Number(p.teeth) || 18), 6, 160), b = Math.min(L * 0.12, r * 0.02);
      const bore = clamp((Number(p.rIn) || (Number(p.r) || 1) * 0.22) * S, 1e-3, r * 0.7);
      return new THREE.ExtrudeGeometry(gearShape(n, r - b, bore + b), { depth: Math.max(1e-4, L - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 10 }).translate(0, 0, b).rotateX(-Math.PI / 2);
    }
    case 'blades': {
      // a stage of airfoil blades round its hub (rIn, default a quarter of r)
      const n = clamp(Math.round(Number(p.teeth) || 7), 2, 64), ri = clamp((Number(p.rIn) || (Number(p.r) || 1) * 0.25) * S, r * 0.05, r * 0.9);
      return bladesGeometry(n, r, ri, L);
    }
    case 'spring': {
      const coils = clamp(Number(p.coils) || 8, 2, 40), wire = clamp((Number(p.wire) || (Number(p.r) || 1) * 0.14) * S, 1e-3, r * 0.5);
      const n = Math.round(coils * 24), pts3 = Array.from({ length: n + 1 }, (_, i) => { const u = i / n, a = u * coils * Math.PI * 2; return new THREE.Vector3(Math.cos(a) * (r - wire), wire + u * (L - 2 * wire), Math.sin(a) * (r - wire)); });
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts3), n, wire, 10, false);
    }
    default: return null;
  }
}

/** A part's turn from +y onto its axis (an outline across x keeps its drawing upright: its y up, its x along z, as it is seen end-on from the side). */
const axisTurn = (p: ModelPart, ax = axisOf(p)) => (p.shape === 'pipe' ? new THREE.Matrix4() : ax === 'x' ? (p.shape === 'outline' ? new THREE.Matrix4().makeRotationY(Math.PI / 2).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)) : new THREE.Matrix4().makeRotationZ(-Math.PI / 2)) : ax === 'z' ? new THREE.Matrix4().makeRotationX(Math.PI / 2) : new THREE.Matrix4());

/** The point a ring of copies stands round (repeat.around), when the part has one of two or more; else null. */
const aroundOf = (p: ModelPart): V3 | null => {
  const a = p.repeat?.around;
  return Array.isArray(a) && a.length === 3 && a.every(Number.isFinite) && Math.round(Number(p.repeat?.n) || 1) > 1 ? (a as V3) : null;
};
/** The axis a part turns about: a ring's own (repeat.axis), else the part's. */
const turnAxisOf = (p: ModelPart) => (aroundOf(p) && (p.repeat?.axis === 'x' || p.repeat?.axis === 'y' || p.repeat?.axis === 'z') ? p.repeat.axis : axisOf(p));

/**
 * A part's geometry (built at its `at`, turned to its axis, at scale S) copied repeat.n times evenly round the axis
 * through repeat.around, as one geometry about that point (its origin), so the ring spins about its own axis.
 * @internal
 */
export function ringOf(g: THREE.BufferGeometry, p: ModelPart, S: number): THREE.BufferGeometry {
  const a = aroundOf(p)!, at = p.at!, n = clamp(Math.round(Number(p.repeat?.n)), 2, 96), ax = turnAxisOf(p);
  const u = new THREE.Vector3(ax === 'x' ? 1 : 0, ax === 'y' ? 1 : 0, ax === 'z' ? 1 : 0);
  g.translate((at[0] - a[0]) * S, (at[1] - a[1]) * S, (at[2] - a[2]) * S);
  const list = Array.from({ length: n }, (_, i) => g.clone().applyMatrix4(new THREE.Matrix4().makeRotationAxis(u, (i / n) * Math.PI * 2)));
  g.dispose();
  return mergeFlat(list);
}

/** A built part (a shape, no nodes) in its params' units, turned to its axis and standing at its `at` (a ring round its `around`): one copy, at rest; null without a shape or `at`. */
export function builtGeometry(p: ModelPart): THREE.BufferGeometry | null {
  if (!Array.isArray(p.at) || p.at.length !== 3 || !p.at.every(Number.isFinite)) return null;
  const g = shapeGeometry(p, 1, 1)?.applyMatrix4(axisTurn(p));
  const o = aroundOf(p) ?? p.at;
  return g ? (aroundOf(p) ? ringOf(g, p, 1) : g).translate(o[0], o[1], o[2]) : null;
}

export class CutModel {
  private w: World;
  private cut: Cutaway;
  private shots: Shots;
  private layer = new Layer2D();
  private bg = new Layer2D();
  private group = new THREE.Group();
  private owned: { dispose(): void }[] = [];
  private p: ModelParams;
  private built: Built[] = [];
  private floor!: THREE.Mesh;
  private lit = false;
  /** The foot of the band the title holds at the frame's top (the words keep below it). */
  private titleFoot: number = SAFE.top;
  /** The top of the hero's room: under the title's card on a wide frame, TITLE_FOOT on a tall one. Public for tests/heroRoom.test.js. */
  roomTop = SAFE.top;
  /** The title card's box on screen this frame (the tags keep off it), or null. */
  private titleBox: [number, number, number, number] | null = null;
  /** The arrow's path on screen this frame: the tags keep off it. */
  /** Points every 24 px along the arrows drawn this frame (the wide view's and the close-up's): every word keeps off them. */
  private arrowPath: [number, number][] = [];
  /** The tags' leaders drawn this frame, chip to dot: the arrow's label keeps off them. */
  private leaders: { reach: [number, number, number, number]; line: [number, number, number, number] }[] = [];
  /** The parts the section cuts (one wholly on its far side is gone, and is named by no tag). */
  private cuts = new Set<Built>();
  /** The many-copy parts' materials, which turn to a faint ghost with the rest round the focus part (a ghost shell is one mesh's). */
  private fades: THREE.Material[] = [];
  /** The parts that may turn to glass on the push-in: only those standing between the camera and the focus part do. */
  private veils: { b: Built; ghost: GhostStyle | null; mats: THREE.Material[] }[] = [];
  private t = { cut: 0, named: 0, focus: 0, arrow: 0 };
  /** The model's box after the fit (world), and its scale from the params' units. */
  private box = new THREE.Box3();
  private S = 1;
  /** The section's normal (level and facing +z, or leaning back round a hollow casing). */
  private cutN: V3 = [0, 0, 1];
  /** Each glass casing's shell and its own tint and rim: dimmed with the rest on the push-in. */
  private shells: { u: Record<string, THREE.IUniform>; tint: THREE.Vector3; rim: number }[] = [];

  /** `real`: the model params.file names, loaded (realModel.ts loadModel): its parts are its nodes. */
  constructor(private ctx: SceneCtx, private st: Stage, private said: (w?: string) => number | undefined, params: ModelParams, private real: THREE.Object3D | null = null) {
    const s = ctx.start, span = ctx.end - s;
    const parts = (Array.isArray(params.parts) ? params.parts : []).filter((q) => q && typeof q.name === 'string' && ((real && Array.isArray(q.nodes) && q.nodes.length) || (Array.isArray(q.at) && q.at.length === 3 && q.at.every(Number.isFinite))));
    this.p = { ...params, parts };
    const cut = said(params.cutWord) ?? s + span * 0.12, named = cut + 2.3;
    const focus = Math.max(named + 1.6, said(params.focusWord) ?? s + span * 0.6);
    this.t = { cut, named, focus, arrow: Math.max(named + 0.4, said(params.arrow?.word) ?? named + 0.9) };

    st.cam.near = 0.05; st.cam.far = 200; st.cam.updateProjectionMatrix();
    // (a warm key, a cool fill, a rim and the room's reflections: a studio render's light, set to the sources' contrast below)
    this.w = new World(st, { light: 'paper', key: [1, 0.93, 0.84], fill: [0.78, 0.86, 1], rim: [1, 1, 1], intensity: 1.25, shadowArea: SPAN * 1.3 });
    // (the sources' contrast: a strong key whose shadow side falls dark, a weak fill and a bright rim that lifts each
    // edge off the ground, never the even paper light that leaves every part a mid grey)
    this.w.key.intensity = KEY.key; this.w.fill.intensity = KEY.fill; this.w.rim.intensity = KEY.rim;
    this.w.group.traverse((o) => { if (o instanceof THREE.AmbientLight) o.intensity = KEY.amb; });
    // (the hairlines lie over the light ground as graphite, not added light)
    st.lines.mat.blendDst = THREE.OneMinusSrcAlphaFactor;
    this.build(said, s, span);
    // (the assembled object, framed first; the line apart, if it comes apart, is what the box grows to)
    const asmBox = this.built.reduce((bx, b) => bx.union(new THREE.Box3().setFromObject(b.obj)), new THREE.Box3());
    const asm = asmBox.getCenter(new THREE.Vector3()), asmSize = asmBox.getSize(new THREE.Vector3());
    this.explode(said, s, span);
    this.w.add(this.group);
    this.floor.receiveShadow = true;
    const size = this.box.getSize(new THREE.Vector3()), mid = this.box.getCenter(new THREE.Vector3());
    this.w.aim([mid.x, mid.y, mid.z], [-SPAN * 0.9, SPAN * 1.8, SPAN * 1.1]);
    this.w.key.shadow.radius = 9;
    this.w.fill.position.set(SPAN, SPAN * 0.4, SPAN * 0.6);
    this.w.rim.position.set(SPAN * 0.4, SPAN, -SPAN * 1.4);
    this.w.contact([mid.x, this.box.min.y, mid.z], Math.max(size.x, size.z) * 0.7, 0.7);
    // (the camera frames the solid parts, the line apart included: a glass casing round them may run off the frame,
    // as a close render crops its glass, rather than shrinking the working parts into its middle)
    const framed = (list: Built[]) => list.filter((b) => !b.p.glass && b.p.finish !== 'glass').reduce((bx, b) => bx.union(b.box).union(b.apart ? b.box.clone().translate(b.apart.by) : b.box), new THREE.Box3());
    // (the frame is the working parts': those named, acting, lit, apart, the arrow's and the focus; a plain part
    // round them, a backing plate, a wall, a frame, an unnamed shell, may run off the frame as a close render crops
    // it, rather than shrinking the mechanism into a corner of a blank slab; it is still at least half the object)
    const acting = new Set([this.p.focus, this.p.arrow?.from, this.p.arrow?.to, ...(Array.isArray(this.p.apart?.parts) ? this.p.apart!.parts : [])].filter(Boolean).map((n) => String(n).toLowerCase()));
    const solid = framed(this.built), work = framed(this.built.filter((b) => !isRest(b.p.name) && (b.p.label !== false || !!b.move || !!b.spinAxis || !!b.p.lit || acting.has(b.p.name.toLowerCase()))));
    if (!work.isEmpty() && !solid.isEmpty()) {
      const ws = work.getSize(new THREE.Vector3()), ss = solid.getSize(new THREE.Vector3()), wc = work.getCenter(new THREE.Vector3());
      work.setFromCenterAndSize(wc, new THREE.Vector3(Math.max(ws.x, ss.x * 0.5), Math.max(ws.y, ss.y * 0.5), Math.max(ws.z, ss.z * 0.5))).intersect(solid);
    }
    const frame = work.isEmpty() ? solid : work;
    const fsize = frame.isEmpty() ? size : frame.getSize(new THREE.Vector3()), fmid = frame.isEmpty() ? mid : frame.getCenter(new THREE.Vector3());

    // the camera: a three-quarter view filling the hero's room, the model's middle on the room's; it
    // comes round toward the cut face as the section lands, and pushes in on the focus part
    // Project all three bounds onto the camera plane before fitting, so a deep or diagonal subject does not shrink
    // needlessly to the largest unprojected axis.
    const fov = 30, tv = Math.tan((fov * Math.PI) / 360), th = tv * (W / H);
    // (the hero's room: from under the title's card (or the safe top) down to the safe foot; the camera's aim stands on its
    // middle and the object is fitted to its height, its ground running on to every edge)
    // (a wide frame's card is one line across the top: the room starts under it, never at a tall frame's two lines' foot)
    const roomTop = this.roomTop = this.p.title ? (W > H ? SAFE.top + titleCard(String(this.p.title)).h + 16 : TITLE_FOOT) : SAFE.top, share = (SAFE.bottom - roomTop) / H;
    st.aimAt((roomTop + SAFE.bottom) / 2);
    // (the larger fit: the whole object in frame before any dive, ENGINE.md section 9)
    const project = (sz: THREE.Vector3, a: number, e: number) => ({
      pw: Math.abs(Math.cos(a)) * sz.x + Math.abs(Math.sin(a)) * sz.z,
      ph: Math.abs(Math.sin(a) * Math.sin(e)) * sz.x + Math.cos(e) * sz.y + Math.abs(Math.cos(a) * Math.sin(e)) * sz.z,
      pd: Math.abs(Math.sin(a) * Math.cos(e)) * sz.x + Math.abs(Math.sin(e)) * sz.y + Math.abs(Math.cos(a) * Math.cos(e)) * sz.z,
    });
    // (the object fills the frame as a studio's close render does: a wide, low one runs past the frame's sides
    // until it stands well up the frame's height, cropped by up to 140% of its width)
    // (a rolled view lays the object's picture on a slant: its box on screen is the rolled box's, never cropped at its ends)
    const fit = (sz: THREE.Vector3, a = az, e = el, r = roll) => {
      const q = project(sz, a, e), c = Math.abs(Math.cos(r)), si = Math.abs(Math.sin(r));
      const pw = r ? q.pw * c + q.ph * si : q.pw, ph = r ? q.pw * si + q.ph * c : q.ph, W = r ? 1.1 : clamp((0.71 * pw) / Math.max(ph, 1e-6), 1.35, 2.4);
      return Math.max(ph / 2 / (tv * share), pw / 2 / (th * W)) + q.pd * 0.08;
    };
    let roll = 0;
    // the three-quarter view whose picture of the object covers the most of the tall frame: a long low object is
    // seen more along its length and from higher, so it recedes into the frame instead of lying in a thin band
    let az = 0.36, el = 0.36, best = -Infinity;
    // (a hollow casing the section opens is seen near square to its cut, into it)
    const opens = this.built.some((b) => isHollow(b.p) && b.p.cut !== false && !b.p.glass && b.p.finish !== 'glass');
    // (a set the section opens is seen near square to its cut face, from a little above, the way a cutaway is drawn:
    // a long one runs off the frame's sides rather than being seen down its length, where its cut face goes edge-on)
    const cutOpen = opens || this.built.some((b) => !b.p.glass && b.p.finish !== 'glass' && (b.p.cut ?? this.sectioned(b)) !== false && !(typeof b.p.text === 'string' && b.p.text.trim()) && b.p.shape !== 'dial');
    for (const a of cutOpen ? [0.22, 0.36, 0.5, 0.65] : [0.36, 0.5, 0.65, 0.8, 0.95, 1.1, 1.25]) for (const e of cutOpen ? [0.22, 0.3, 0.4, 0.52] : [0.28, 0.36, 0.48, 0.6, 0.75, 0.9]) {
      const { pw, ph } = project(fsize, a, e), dd = fit(fsize, a, e);
      const score = (Math.min(1, ph / (2 * dd * tv)) * Math.min(1, pw / (2 * dd * th))) / (1 + 0.2 * Math.abs(a - 0.36) + 0.2 * Math.abs(e - 0.36));
      if (score > best) { best = score; az = a; el = e; }
    }
    // a long low object (a pen, a cable, a rifle, a train) lies across the tall frame on a slant, as a studio's product
    // shot rolls its camera, rather than as a thin band across the middle or cropped at its ends: the roll that frames
    // it largest whole, a little roll costing a little
    {
      const { pw, ph } = project(fsize, az, el);
      let most = -Infinity;
      if (pw > ph * 2) for (const r of [0, 0.3, 0.5, 0.7, 0.9, 1.05]) {
        const c = Math.cos(r), si = Math.sin(r), dist = Math.max((pw * si + ph * c) / 2 / (tv * share), (pw * c + ph * si) / 2 / (th * 1.1));
        const score = 1 / dist / (1 + 0.25 * r);
        if (score > most) { most = score; roll = r; }
      }
    }
    // the section comes in from the front to the model's middle, baring every cut part's face to the camera; round a
    // hollow casing it leans back to face the camera's height, taking the lid's front with the front wall, so the
    // insides are seen from where the camera stands and never down through a lid
    // (only round a squat casing: leaning back through a tall one's middle would take its whole top away)
    const tilt = opens && size.y <= Math.max(size.x, size.z) ? el * 0.9 : 0;
    this.cutN = cutNormal(0, tilt);
    const along = (q: THREE.Vector3) => this.cutN[0] * q.x + this.cutN[1] * q.y + this.cutN[2] * q.z;
    const reach = Math.max(...[this.box.min, this.box.max].flatMap((a) => [this.box.min, this.box.max].flatMap((b) => [this.box.min, this.box.max].map((c) => along(new THREE.Vector3(a.x, b.y, c.z))))));
    this.cut = new Cutaway(st, this.w, { keys: [{ t: s, at: reach + 0.5, tilt }, { t: cut + 2.2, at: along(mid) + 0.001, move: 2.2 }] });
    for (const b of this.built) this.addToCut(b);
    this.strobe();
    const look = (a: number, e: number, dist: number, at: THREE.Vector3): V3 => [at.x - Math.sin(a) * Math.cos(e) * dist, at.y + Math.sin(e) * dist, at.z + Math.cos(a) * Math.cos(e) * dist];
    // (the fit reads a box through a square-on lens; through this camera its near corners stand larger and lower:
    // each wide view's box is measured on screen and set into the room, its distance and aim corrected; the whole
    // solid object stands in the room's height, only its sides may run off the frame)
    st.cam.fov = fov; st.cam.updateProjectionMatrix();
    const settle = (box: THREE.Box3, a: number, e: number, dist: number, at: THREE.Vector3) => {
      const corners = [box.min, box.max].flatMap((p) => [box.min, box.max].flatMap((q) => [box.min, box.max].map((r) => new THREE.Vector3(p.x, q.y, r.z))));
      for (let i = 0; i < 3; i++) {
        st.look(look(a, e, dist, at), [at.x, at.y, at.z], roll);
        const ys = corners.map((c) => (0.5 - c.clone().project(st.cam).y * 0.5) * H), y0 = Math.min(...ys), y1 = Math.max(...ys);
        if (y1 - y0 > SAFE.bottom - roomTop) dist *= (y1 - y0) / (SAFE.bottom - roomTop);
        at.y -= ((((y0 + y1) / 2 - (roomTop + SAFE.bottom) / 2) / (H / 2)) * dist * tv) / Math.cos(e);
      }
      return dist;
    };
    const aim = fmid.clone(), d = settle(solid.isEmpty() ? this.box : solid, az, el, fit(fsize), aim);
    const asmAt = asm.clone(), asmD = settle(asmBox, az + 0.28, el * 1.15, fit(asmSize, az + 0.28, el * 1.15) * 1.05, asmAt);
    // (of a part of several entries, its largest is the one the close-up faces and finds a seen spot on)
    const fb0 = this.find(params.focus) ?? this.built.find((b) => b.p.lit) ?? null;
    const fb = fb0 ? this.all(fb0.p.name).sort((a, b) => b.box.getSize(new THREE.Vector3()).length() - a.box.getSize(new THREE.Vector3()).length())[0]! : null;
    // Measure the focus after its authored move and spin, then fit that actual mesh rather than
    // its assembly-time axis-aligned box. This keeps the close key on the named part.
    if (fb) this.pose(focus + DUR.camera);
    // (the whole of the focus part: every entry under its name, a register's dials and their plate as one)
    const focusBox = fb ? this.posedBox(this.all(fb.p.name)) : null;
    // (the close-up is the focus at work: the part the arrow drives it with, or drives with it, is framed beside it as
    // far as two and a half of the focus's largest size on each side (a sixth of the object's at most), a plunger with its lead screw, never a lone slab filling the card)
    const partner = fb ? [this.p.arrow?.from, this.p.arrow?.to].map((n) => this.find(n)).find((x) => x && x.p.name !== fb.p.name) : null;
    const heroBox = focusBox && partner ? focusBox.clone().union(this.posedBox(this.all(partner.p.name)).intersect(focusBox.clone().expandByScalar(Math.min(Math.max(...focusBox.getSize(new THREE.Vector3()).toArray()) * 2.5, SPAN / 6)))) : focusBox;
    const fc = heroBox?.getCenter(new THREE.Vector3()) ?? mid;
    const focusSize = heroBox?.getSize(new THREE.Vector3());
    const focusAim = fc.clone();
    if (focusSize) focusAim.y = Math.max(focusAim.y, this.box.min.y + focusSize.y * 0.3);
    // Test views around the sectioned assembly and choose an angle with an unoccluded focus surface.
    const closeEl = 0.38;
    // (a round part along x or z is seen three-quarters face-on, from the side its outer face looks to: a wheel, not its rim)
    // (a part with a face to read, a dial or a printed entry under its name, is seen from that face's side)
    const faceB = fb ? this.all(fb.p.name).find((x) => x.p.shape === 'dial' || (typeof x.p.text === 'string' && x.p.text.trim())) ?? fb : null;
    const faceAz = faceB && axisOf(faceB.p) === 'x' ? (fc.x >= mid.x ? -1.05 : 1.05) : 0.28;
    let focusAz = faceAz;
    const focusW = focusSize ? Math.abs(Math.cos(focusAz)) * focusSize.x + Math.abs(Math.sin(focusAz)) * focusSize.z : 0;
    const focusH = focusSize ? Math.abs(Math.sin(focusAz) * Math.sin(closeEl)) * focusSize.x + Math.cos(closeEl) * focusSize.y + Math.abs(Math.cos(focusAz) * Math.sin(closeEl)) * focusSize.z : 0;
    const focusD = focusSize ? Math.abs(Math.sin(focusAz) * Math.cos(closeEl)) * focusSize.x + Math.abs(Math.sin(closeEl)) * focusSize.y + Math.abs(Math.cos(focusAz) * Math.cos(closeEl)) * focusSize.z : 0;
    // (the focus part, all its entries, across 60% of the frame's width: the hero of the close-up, its working edge
    // read, with the assembly round it in frame saying where it sits; one filling the frame crops into a featureless surface)
    const closeDistance = Math.max(focusH / 2 / (tv * share * 0.62), focusW / 2 / (th * 0.6)) + focusD * 0.5;
    // (never further than most of the way in, nor nearer than a third of the wide view: a small part is closed in on
    // inside its neighbours, never past them into its own surface)
    // (a small part, a gauge on a tower's main, is closed in on until it is the hero: a close-up of a speck on an empty floor shows nothing)
    let focusDistance = clamp(closeDistance, Math.max(0.08, d * 0.004), d * 0.7);
    if (fb) {
      let found = false;
      let bestAz = focusAz, bestScore = Infinity;
      const preferred = faceAz;
      const candidates = Array.from({ length: 16 }, (_, i) => -Math.PI + (i * Math.PI * 2) / 16)
        .sort((a, b) => Math.abs(Math.atan2(Math.sin(a - preferred), Math.cos(a - preferred))) - Math.abs(Math.atan2(Math.sin(b - preferred), Math.cos(b - preferred))));
      for (const candidate of candidates) {
        const pos = look(candidate, closeEl, focusDistance, focusAim);
        st.look(pos, [focusAim.x, focusAim.y, focusAim.z], roll);
        const a = this.partSpot(fb.p.name, focus + DUR.camera);
        // (in the picture: a hero spanning most of the frame may show its middle low, its tag finds its own spot each frame)
        const inside = a.x >= SAFE.left && a.x <= SAFE.right && a.y >= roomTop && a.y <= SAFE.bottom;
        const score = (a.x - W / 2) ** 2 + (a.y - (roomTop + SAFE.bottom) / 2) ** 2 + (a.front && !a.hidden ? 0 : 1e9) + (inside ? 0 : 1e7);
        if (score < bestScore) { bestScore = score; bestAz = candidate; }
        if (a.front && !a.hidden && inside) { focusAz = candidate; found = true; break; }
      }
      if (!found) focusAz = bestAz;
      // (the camera never ends inside a solid part: from in there a close-up is a wall of its back faces; inside a
      // glass casing it may, as a close render dives through the glass to the part)
      // (a box stands in for a built part's own volume; a real model's node (four legs, a frame) or a row of copies
      // spans open air its box would count as solid, and what stands in the way turns to glass: see veil())
      const solids = this.built.filter((b) => !b.p.glass && b.p.finish !== 'glass' && !b.p.nodes && !(b.obj instanceof THREE.InstancedMesh)).map((b) => b.box.clone().translate(b.obj.position.clone().sub(b.home)).expandByScalar(SPAN * 0.01));
      const inside = (q: V3) => solids.some((bx) => bx.containsPoint(new THREE.Vector3(...q)));
      for (let i = 0; i < 20 && focusDistance < d * 0.8 && inside(look(focusAz, closeEl, focusDistance, focusAim)); i++) focusDistance *= 1.15;
    }
    this.veil(look(focusAz, closeEl, focusDistance, focusAim), focusBox);
    const shots: Shot[] = [
      { t: s, pos: look(az + 0.28, el * 1.15, asmD, asmAt), at: [asmAt.x, asmAt.y, asmAt.z], fov, roll },
      { t: named, pos: look(az, el, d, aim), at: [aim.x, aim.y, aim.z], fov, move: 2.4, roll },
      { t: focus + DUR.camera, pos: look(focusAz, closeEl, focusDistance, focusAim), at: [focusAim.x, focusAim.y, focusAim.z], fov, move: DUR.camera, ease: 'push', roll },
    ];
    this.shots = new Shots(shots, { drift: 0.008, breathe: 0, creep: 0.004 });
    for (const b of this.built) {
      const sh = (b.p.glass || b.p.finish === 'glass') ? b.obj.children.find((o): o is THREE.Mesh => o instanceof THREE.Mesh && o.material instanceof THREE.RawShaderMaterial) : undefined;
      if (sh) { const u = (sh.material as THREE.RawShaderMaterial).uniforms; this.shells.push({ u, tint: (u.tint!.value as THREE.Vector3).clone(), rim: Number(u.rim!.value) }); }
    }
    this.backdrop();
  }

  /**
   * The push-in's glass: a part turns to glass only where it stands between the camera's close view and the focus
   * part (a ray from the camera to the focus box's centre or a corner passes through it first); the rest stay solid,
   * so the close-up is still the whole working object round its hero.
   */
  private veil(eye: V3, focusBox: THREE.Box3 | null) {
    const from = new THREE.Vector3(...eye), targets: THREE.Vector3[] = [];
    if (focusBox && !focusBox.isEmpty()) {
      targets.push(focusBox.getCenter(new THREE.Vector3()));
      for (const x of [focusBox.min.x, focusBox.max.x]) for (const y of [focusBox.min.y, focusBox.max.y]) for (const z of [focusBox.min.z, focusBox.max.z]) targets.push(new THREE.Vector3(x, y, z).lerp(targets[0]!, 0.5));
    }
    // (what the section has cut away is no longer in the way: a cut part blocks only with what stands behind its cut)
    const cp = this.cut.planesAt(this.t.focus + DUR.camera), n = new THREE.Vector3(...cp.n);
    // (a whole part standing through the cut face is seen by its half in front of it: its half behind is sunk in what holds it)
    if (Number.isFinite(cp.d)) for (const t of targets) { const k = cp.d - n.dot(t); if (k > 0) t.addScaledVector(n, k + 1e-3); }
    for (const v of this.veils) {
      const off = v.b.obj.position.clone().sub(v.b.home), cut = this.cuts.has(v.b) && Number.isFinite(cp.d);
      // (a row of copies blocks only where a copy stands, never across the air between them)
      const boxes = v.b.obj instanceof THREE.InstancedMesh ? copyBoxes(v.b.obj) : [v.b.box.clone().translate(off)];
      const hit = boxes.some((bx) => targets.some((t) => {
        const dir = t.clone().sub(from), len = dir.length();
        let [t0, t1] = slab(from, dir.normalize(), bx);
        if (cut) { const a = n.dot(from) - cp.d, k = n.dot(dir); if (Math.abs(k) < 1e-9) { if (a > 0) return false; } else if (k > 0) t1 = Math.min(t1, -a / k); else t0 = Math.max(t0, -a / k); }
        return t0 <= t1 && t1 > 0 && Math.max(t0, 0) < len - 1e-3;
      }));
      if (hit) { if (v.mats.length) this.fades.push(...v.mats); }
      else if (v.ghost) v.ghost.at = undefined;
    }
  }

  private find(name?: string) { return name ? this.built.find((b) => b.p.name.toLowerCase() === String(name).toLowerCase()) ?? null : null; }
  /** Every entry of one part (a part of several forms is several entries under one name). */
  private all(name?: string) { const n = String(name ?? '').toLowerCase(); return n ? this.built.filter((b) => b.p.name.toLowerCase() === n) : []; }
  /** Their boxes where they stand now (moved, slid apart), as one. */
  private posedBox(list: Built[]) { return list.reduce((bx, b) => bx.union(b.box.clone().translate(b.obj.position.clone().sub(b.home))), new THREE.Box3()); }

  /** One part's geometry (params units times S), along +y from the origin (an axial part) or about it, before its turn to its axis. */
  private geometry(p: ModelPart, k = 1, S = this.S) { return shapeGeometry(p, k, S); }

  /** Every part built (fitted to SPAN, centred on the bench), its copies, its material. */
  private build(said: (w?: string) => number | undefined, s: number, span: number) {
    const m = this.w.mats, own = <T extends { dispose(): void }>(x: T) => { this.owned.push(x); return x; };
    const turn = axisTurn;
    // the fit: the params' box (every copy, every move) to SPAN across its widest, standing on the bench at y 0
    const raw = new THREE.Box3();
    // (a part's own box in params units, from where it stands (its `at`, a ring's `around`): its geometry built at
    // scale 1, turned to its axis, its ring made)
    const extent = (p: ModelPart): [V3, V3] => {
      let g = this.geometry(p, 1, 1);
      if (!g) return [[0, 0, 0], [0, 0, 0]];
      g.applyMatrix4(turn(p));
      if (aroundOf(p)) g = ringOf(g, p, 1);
      g.computeBoundingBox();
      const bb = g.boundingBox!;
      g.dispose();
      return [[bb.min.x, bb.min.y, bb.min.z], [bb.max.x, bb.max.y, bb.max.z]];
    };
    // (a ring's copies are in its geometry: only its n2 along step2 are copies of it)
    const copies = (p: ModelPart): V3[] => {
      const rp = p.repeat, ring = !!aroundOf(p), n = ring ? 1 : clamp(Math.round(Number(rp?.n) || 1), 1, 64), n2 = clamp(Math.round(Number(rp?.n2) || 1), 1, 64);
      // (a grid past the copy budget draws its first 400: said out loud, never silently)
      if (!ring && n * n2 > MAX_COPIES) console.warn(`model: part '${p.name}' repeats ${n}x${n2} (${n * n2} instances): only the first ${MAX_COPIES} are drawn`);
      const a = !ring && Array.isArray(rp?.step) && rp!.step.length === 3 ? rp!.step : [0, 0, 0], b = Array.isArray(rp?.step2) && rp!.step2.length === 3 ? rp!.step2 : [0, 0, 0];
      const out: V3[] = [];
      for (let j = 0; j < n2; j++) for (let i = 0; i < n; i++) if (out.length < MAX_COPIES) out.push([a[0]! * i + b[0]! * j, a[1]! * i + b[1]! * j, a[2]! * i + b[2]! * j]);
      return out;
    };
    const real = this.real;
    if (real) {
      // (the real model turned as the params say, its box the fit's)
      const tn = Array.isArray(this.p.turn) && this.p.turn.length === 3 ? this.p.turn.map((d) => (Number(d) || 0) * Math.PI / 180) : [0, 0, 0];
      real.rotation.set(tn[0]!, tn[1]!, tn[2]!);
      raw.union(boxOf(real));
    }
    for (const p of this.p.parts) {
      if ((real && p.nodes?.length) || !p.at) continue;
      const at = aroundOf(p) ?? p.at;
      const [lo, hi] = extent(p), mv = Array.isArray(p.move?.by) && p.move!.by.length === 3 ? p.move!.by : [0, 0, 0];
      for (const c of copies(p)) for (const dm of [[0, 0, 0], mv]) {
        raw.expandByPoint(new THREE.Vector3(at[0] + c[0] + lo[0] + dm[0]!, at[1] + c[1] + lo[1] + dm[1]!, at[2] + c[2] + lo[2] + dm[2]!));
        raw.expandByPoint(new THREE.Vector3(at[0] + c[0] + hi[0] + dm[0]!, at[1] + c[1] + hi[1] + dm[1]!, at[2] + c[2] + hi[2] + dm[2]!));
      }
    }
    if (raw.isEmpty()) raw.set(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 1, 1));
    const rs = raw.getSize(new THREE.Vector3()), rc = raw.getCenter(new THREE.Vector3());
    this.S = SPAN / Math.max(1e-6, rs.x, rs.y / 1.4, rs.z);
    const S = this.S, place = (v: V3) => new THREE.Vector3((v[0] - rc.x) * S, (v[1] - raw.min.y) * S, (v[2] - rc.z) * S);

    // the floor: only the shadows it takes, laid on the studio's backdrop (a seamless cove, no edge to the floor)
    this.floor = new THREE.Mesh(own(new THREE.CircleGeometry(SPAN * 14, 96).rotateX(-Math.PI / 2)), own(new THREE.ShadowMaterial({ color: 0x241c18, opacity: 0.5 })));
    this.floor.position.y = -0.003;
    this.group.add(this.floor);

    const M = new THREE.Matrix4();
    let meshes = 0;
    // (the real model's nodes, in the fitted bench's world: the params' units are the model's)
    const T = new THREE.Matrix4().makeTranslation(-rc.x * S, -raw.min.y * S, -rc.z * S).multiply(new THREE.Matrix4().makeScale(S, S, S));
    const taken = new Set<THREE.Mesh>();
    const parts = [...this.p.parts];
    // (the 120-mesh budget drops whole later parts and copies when they eat it: each one counted, all said out loud together)
    const dropped = new Map<string, number>();
    const meshCap = (name: string) => { if (meshes < MAX_MESHES) return false; dropped.set(name, (dropped.get(name) ?? 0) + 1); return true; };
    // (what of the model no part names, after the named parts have taken theirs: when the whole model comes apart (an
    // `apart` naming no parts), in the pieces its maker grouped it into, each sliding apart on its own)
    if (real && this.p.rest !== 'hide') {
      const glass = this.p.rest === 'glass';
      if (this.p.apart && !Array.isArray(this.p.apart.parts) && !glass) {
        const ids = assemblyOf(real);
        if (!ids.length) console.warn(`model: \`apart\` names no parts, but the model's own groups number ${assemblyOf(real, Infinity).length} (it splits at 2 to 30): it stays whole, so name \`parts\` to take it apart`);
        for (const id of ids) parts.push({ name: `${REST}:${id}`, label: false, nodes: [id] });
      }
      parts.push({ name: REST, label: false, nodes: ['n0'], glass });
    }
    parts.forEach((p) => {
      if (meshCap(p.name)) return;
      const finish: ModelFinish = (p.finish && p.finish in BASE ? p.finish : 'plastic') as ModelFinish;
      const given = /^#[0-9a-f]{6}$/i.test(String(p.color)) ? hexToLinear(String(p.color)) : BASE[finish];
      // every finish its own surface, smooth-shaded: metals mirror the studio's soft room (a long highlight down a
      // shaft, a bright lip on a ring), plastics a satin coat, rubber and foam matte; a casing is ghosted by the
      // Cutaway (addToCut)
      // (brushed, car paint and a thin film carry a map: the World's own materials make it)
      const kit = () => (finish === 'glow' ? m.glow(given, 1.6) : finish === 'brushed' ? m.brushed(given) : finish === 'carpaint' ? m.carpaint(given) : finish === 'iridescent' ? m.iridescent(given) : own(new THREE.MeshPhysicalMaterial({ color: new THREE.Color(...given), ...FINISH[finish] })));
      const ax = axisOf(p), R0 = turn(p, ax);
      const mv = Array.isArray(p.move?.by) && p.move!.by.length === 3 && p.move!.by.every(Number.isFinite) ? p.move! : null;
      const t0 = mv ? said(mv.word) ?? s + span * clamp(Number(mv.at ?? 0.45)) : 0, dur = clamp(Number(mv?.dur) || 1.2, 0.2, 10);
      const move = mv ? { by: new THREE.Vector3(mv.by[0] * S, mv.by[1] * S, mv.by[2] * S), t0, dur, back: mv.back ? t0 + dur + 1.2 : null } : null;
      const sx = turnAxisOf(p), spinAxis = Number(p.spin) ? new THREE.Vector3(sx === 'x' ? 1 : 0, sx === 'y' ? 1 : 0, sx === 'z' ? 1 : 0) : null;
      const tagT = said(p.word) ?? NaN;
      const add = (geo: THREE.BufferGeometry, mesh: THREE.Mesh, home: THREE.Vector3, open = false) => {
        mesh.name = p.name;
        mesh.position.copy(home);
        // (a hollow casing casts none: its lid would leave the insides the section bares in its shadow)
        mesh.castShadow = !p.glass && !isHollow(p); mesh.receiveShadow = true;
        this.group.add(mesh);
        mesh.updateMatrixWorld(true);
        geo.computeBoundingBox();
        const box = new THREE.Box3();
        if (mesh instanceof THREE.InstancedMesh) { const I = new THREE.Matrix4(); for (let j = 0; j < mesh.count; j++) { mesh.getMatrixAt(j, I); box.union(geo.boundingBox!.clone().applyMatrix4(I).applyMatrix4(mesh.matrixWorld)); } }
        else box.copy(geo.boundingBox!).applyMatrix4(mesh.matrixWorld);
        this.box.union(box);
        this.built.push({ p, obj: mesh, home: home.clone(), box, move, apart: null, spinAxis, tagT, open });
        meshes++;
      };
      if (real && p.nodes?.length) {
        const nodes = pick(real, p.nodes);
        const got = nodes.length ? partGeometry(nodes, T, taken) : null;
        if (!got) { if (!isRest(p.name)) console.warn(`cutaway model: part ${p.name}: no mesh under the nodes ${JSON.stringify(p.nodes)} (or another part took them first): read the model's report for its node names`); return; }
        // (the part about its own middle: a spin turns it in place, a move starts from where it stands)
        const g = own(got.geometry);
        g.computeBoundingBox();
        const mid = g.boundingBox!.getCenter(new THREE.Vector3());
        g.translate(-mid.x, -mid.y, -mid.z);
        // (an open surface, a shell or a sheet, has no inside to cap: the section shows its far wall from inside)
        const open = !capped(g);
        // (its own surfaces; a `finish` gives them the kit's surface over their own colours and maps, a `color` its colour)
        const own2 = (x: THREE.Material) => {
          let c = own(x.clone()) as THREE.MeshStandardMaterial;
          // (a finish's whole surface over the model's own colours and maps: a physical material takes its coat, film, sheen or transmission)
          if (p.finish && p.finish in FINISH && finish !== 'glow') { const pm = own(new THREE.MeshPhysicalMaterial()); THREE.MeshStandardMaterial.prototype.copy.call(pm, c); pm.setValues(FINISH[finish]); c = pm; }
          if (open) c.side = THREE.DoubleSide;
          // (a solid part is solid: what is seen through is a glass part)
          c.transparent = false; c.opacity = 1; c.depthWrite = true;
          if (p.color && c.color) { c.color.setRGB(...given); c.map = null; c.vertexColors = false; }
          return c;
        };
        const mats = finish === 'glow' && p.finish ? got.materials.map(kit) : got.materials.map(own2);
        add(g, new THREE.Mesh(g, mats.length === 1 ? mats[0]! : mats), mid, open);
        return;
      }
      if (!Array.isArray(p.at)) return;
      const mat = kit();
      const ring = aroundOf(p), cps = copies(p), vary = !ring && Array.isArray(p.repeat?.vary) ? p.repeat!.vary.map(Number) : null;
      const home = place(ring ?? p.at);
      const at = (c: V3) => home.clone().add(new THREE.Vector3(c[0] * S, c[1] * S, c[2] * S));
      if (vary && cps.length > 1) {
        // (copies of their own lengths: a pin stack's key pins, a skyline's towers)
        cps.forEach((c, j) => {
          if (meshCap(p.name)) return;
          const g = this.geometry(p, clamp(vary[j % vary.length] ?? 1, 0.05, 20));
          if (!g) return;
          own(g).applyMatrix4(R0);
          add(g, new THREE.Mesh(g, mat), at(c));
        });
        return;
      }
      let g = this.geometry(p);
      if (!g) { console.warn(`cutaway model: part ${p.name} has no shape it can draw (${String(p.shape)})`); return; }
      g.applyMatrix4(R0);
      if (ring) g = ringOf(g, p, S);
      own(g);
      // (a glass part's copies are meshes of their own: a casing turns to glass one mesh at a time)
      if (cps.length > 1 && (p.glass || finish === 'glass')) cps.forEach((c) => { if (meshes < MAX_MESHES) add(g, new THREE.Mesh(g, mat), at(c)); else meshCap(p.name); });
      else if (cps.length > 1) {
        const inst = new THREE.InstancedMesh(g, mat, cps.length);
        cps.forEach((c, j) => inst.setMatrixAt(j, M.makeTranslation(c[0] * S, c[1] * S, c[2] * S)));
        inst.instanceMatrix.needsUpdate = true;
        add(g, inst, home);
      } else add(g, new THREE.Mesh(g, mat), home);
    });
    if (dropped.size) console.warn(`model: the ${MAX_MESHES}-mesh budget is spent: left out ${[...dropped].map(([n, k]) => (k > 1 ? `${n} (${k} copies)` : n)).join(', ')}`);
    if (this.box.isEmpty()) this.box.set(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 1, 1));
  }

  /** The exploded view: each part's travel on `apart`'s word, and the model's box grown to hold the line apart (the camera frames it). */
  private explode(said: (w?: string) => number | undefined, s: number, span: number) {
    const A = this.p.apart;
    if (!A) return;
    const ax = A.axis === 'x' ? 0 : A.axis === 'z' ? 2 : 1, size = this.box.getSize(new THREE.Vector3()).getComponent(ax);
    const only = Array.isArray(A.parts) ? new Set(A.parts.map((n) => String(n).toLowerCase())) : null;
    const stays = this.built.map((b) => !!b.p.glass || b.p.finish === 'glass' || (only ? !only.has(b.p.name.toLowerCase()) : b.p.name === REST));
    // (the parts of one name are one piece: they slide together, so a sub-assembly never scatters into debris)
    const names = [...new Set(this.built.map((b) => b.p.name.toLowerCase()))], groupOf = this.built.map((b) => names.indexOf(b.p.name.toLowerCase()));
    const centres = names.map((_, g) => this.built.reduce((bx, b, i) => (groupOf[i] === g ? bx.union(b.box) : bx), new THREE.Box3()).getCenter(new THREE.Vector3()).getComponent(ax));
    const groupStays = names.map((_, g) => stays.every((x, i) => groupOf[i] !== g || x));
    // (a close separation: however many pieces slide, the line apart grows the object by at most 60% along its axis)
    const ranks = groupStays.filter((x) => !x).length + (only ? 1 : 0);
    // (named parts slide off the end of the assembly they stand at: those at its low end out the low way, never into it)
    const mean = (pick: (g: number) => boolean) => { const v = centres.filter((_, g) => pick(g)); return v.length ? v.reduce((a, c) => a + c, 0) / v.length : NaN; };
    const dir = only && mean((g) => !groupStays[g]) < mean((g) => groupStays[g]) ? -1 : 1;
    const byGroup = apartMoves(centres.map((c) => c * dir), groupStays, size * Math.min(clamp(Number(A.gap) || 0.22, 0.02, 1), 0.6 / Math.max(1, ranks - 1)), said(A.word) ?? s + span * 0.3, only ? 1 : 0);
    const moves = this.built.map((_, i) => (stays[i] ? null : byGroup[groupOf[i]!]!));
    const grown = this.box.clone();
    this.built.forEach((b, i) => {
      const m = moves[i];
      if (!m) return;
      const by = new THREE.Vector3().setComponent(ax, m.by * dir);
      b.apart = { by, t0: m.t0, dur: 1.3, back: null };
      grown.union(b.box.clone().translate(by));
    });
    this.box.copy(grown);
    logEnter('parts', 'move', moves.find((m) => m)?.t0 ?? s, (moves.find((m) => m)?.t0 ?? s) + 1.3, { via: 'apart' });
  }

  private addToCut(b: Built) {
    const p = b.p, m0 = [b.obj.material].flat()[0] as THREE.MeshStandardMaterial, base = (m0?.color ? m0.color.toArray() : [0.5, 0.5, 0.5]) as RGB;
    const finish = p.finish ?? 'plastic', metal = finish === 'metal' || finish === 'steel' || finish === 'brass' || finish === 'copper' || finish === 'chrome' || finish === 'brushed' || finish === 'iridescent';
    // (a cut face as a render shows it: the material's own colour, solid, a freshly cut metal a shade brighter than
    // its skin, softly shaded by the key; the lit part's face in the accent)
    // (its surface's detail, at its true size, or a metal's brushing: on its skin and through its cut face)
    const words = typeof p.text === 'string' && p.text.trim() ? p.text.trim() : null, dial = p.shape === 'dial';
    const detail = words || dial ? null : p.detail && p.detail in DETAILS ? p.detail : metal ? 'brushed' : null;
    const tile = Math.max(1e-3, Number(p.detailSize) > 0 ? Number(p.detailSize) * this.S : b.box.getSize(new THREE.Vector3()).toArray().reduce((a, v) => Math.max(a, v), 0) / 5);
    // (its words are on its skin only: a cut face shows the material, not the print)
    const cutDetail = detail ? { map: detailTexture(detail), tile, strength: DETAILS[detail] } : undefined;
    // (a standing liquid's cut face darkens toward its foot in six bands: the pressure growing with depth, as a
    // source's diagram shades it)
    const ly = finish === 'liquid' && axisOf(p) === 'y' && !(b.obj instanceof THREE.InstancedMesh) ? (b.obj.geometry.computeBoundingBox(), b.obj.geometry.boundingBox!) : null;
    const bands = ly ? Array.from({ length: 6 }, (_, i) => ({ from: ly.min.y + ((ly.max.y - ly.min.y) * i) / 6, thick: (ly.max.y - ly.min.y) / 6 + 1e-4, fill: k3(base, 0.92 * (0.38 + 0.124 * i)), weight: 0 })) : undefined;
    const section: SectionStyle = p.lit
      ? { fill: hexToLinear('#E2453A'), weight: 0, light: 0.4, detail: cutDetail }
      : { fill: k3(base, metal ? 1.25 : 0.92), weight: 0, light: 0.45, detail: cutDetail, bands };
    const focusName = String(this.p.focus ?? this.built.find((part) => part.p.lit)?.p.name ?? '').toLowerCase();
    // (a part the line is about, the focus, a lit one, the arrow's or a stacked layer, is never cut away whole: one
    // standing in front of the section stays, uncut)
    const needed = new Set([focusName, this.p.arrow?.from, this.p.arrow?.to, ...(Array.isArray(this.p.stack?.parts) ? this.p.stack!.parts : [])].filter(Boolean).map((n) => String(n).toLowerCase()));
    const n = this.cutN, mc = this.box.getCenter(new THREE.Vector3()), bx = b.box;
    const nearest = Math.min(...[bx.min, bx.max].flatMap((a) => [bx.min, bx.max].flatMap((q) => [bx.min, bx.max].map((c) => n[0] * a.x + n[1] * q.y + n[2] * c.z))));
    const gone = nearest > n[0] * mc.x + n[1] * mc.y + n[2] * mc.z && (p.lit || needed.has(p.name.toLowerCase()));
    // (a part that carries words is there to be read: the section leaves it whole unless told to cut it)
    const glass = !!p.glass || finish === 'glass', cuts = !glass && (p.cut ?? (!(words || dial) && this.sectioned(b))) !== false && finish !== 'glow' && !gone;
    if (cuts) this.cuts.add(b);
    const glassAt = typeof p.glass === 'string' ? this.said(p.glass) ?? this.ctx.start : this.ctx.start;
    const revealForFocus = !!focusName && p.name.toLowerCase() !== focusName && !glass;
    // (its own colour as clear glass; a part that does not stand in the way is never turned: see veil())
    const veil: GhostStyle | null = revealForFocus && !(b.obj instanceof THREE.InstancedMesh) ? { at: this.t.focus + 0.1, dur: DUR.camera * 0.65, opacity: 0.05, rim: 0.3, tint: k3(base, 0.8), edges: 1.2 } : null;
    // (a dense real surface, a scan or a sculpt, draws no silhouette hairlines: on it they read as scribble)
    // (a real mesh's glass shell draws only its sharp folds: its every facet's hairline reads as a debug wireframe)
    const tris = (b.obj.geometry.index?.count ?? b.obj.geometry.getAttribute('position')?.count ?? 0) / 3;
    const many = (b.obj instanceof THREE.InstancedMesh && b.obj.count > 40) || (!!p.nodes && (tris > 8_000 || (glass && tris > 800)));
    this.cut.add(b.obj, {
      name: p.name, cut: cuts, cap: !b.open, section,
      // (a solid part keeps a faint graphite silhouette; glass is drawn by its edges; the cut's outline is crisp)
      edges: { color: INK, alpha: glass ? 0.5 : many ? 0.05 : 0.08, width: glass ? 1.3 : 1.1, silhouette: !many, ...(many ? { crease: 60 } : {}), outline: INK, outlineWidth: 2, outlineAlpha: 0.7 },
      // (the ghosted shell: a clear frosted glass, paler at its grazing edges, a white glint where the key strikes)
      ...(glass ? { ghost: { at: glassAt, dur: glassAt > this.ctx.start ? DUR.hero : 0.01, opacity: 0.08, rim: 0.7, tint: [0.82, 0.83, 0.85] as RGB, edges: 1.6 }, occludes: false }
        // (as the camera pushes in, the rest turns to clear glass round the focus part, which stays solid and is
        // the one thing the eye lands on)
        : veil ? { ghost: veil, occludes: false } : {}),
    });
    // (a metal's brushing is a sheen, never relief: on a mirror finish its bent normals beat into stripes across a wide face)
    if (detail) for (const m of [b.obj.material].flat()) printDetail(m, detail, detailTexture(detail), DETAILS[detail], tile, undefined, detail === 'brushed' ? 0 : 1);
    if (words || dial) {
      // (once across its largest face, centred on it: a dial's face its ticks and numbers round the rim)
      const g = b.obj.geometry; g.computeBoundingBox();
      const own = g.boundingBox!.getSize(new THREE.Vector3()), mid = g.boundingBox!.getCenter(new THREE.Vector3());
      // (printed once on the face it is read on, square to the part's thinnest side: a chip's top, a plate's face, a
      // dial's disc; never smeared down its sides, where a triplanar print reads as broken extruded letters)
      const thin = own.x <= own.y && own.x <= own.z ? new THREE.Vector3(1, 0, 0) : own.y <= own.z ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
      for (const m of [b.obj.material].flat()) printDetail(m, dial ? `dial:${words ?? ''}` : `text:${words}`, dial ? dialTexture(words ?? '') : textTexture(words!), 0.85, Math.max(own.x, own.y, own.z) * (dial ? 1 : 1.02), mid, 1, thin);
    }
    if (revealForFocus) this.veils.push({ b, ghost: veil, mats: b.obj instanceof THREE.InstancedMesh ? [b.obj.material].flat() : [] });
  }

  /**
   * Whether the section opens a part when its params do not say: as a cutaway illustration opens a machine, what holds
   * something is cut (a housing, a casing, a can, a tube, a body round its works, a liquid, every part of a real model)
   * and what is held stays whole inside it (a pin, a spring, a gear, a stage of blades, a key, a shaft through it), so
   * the works stand in the opened shell as solid parts, never as flat slices.
   */
  private sectioned(b: Built) {
    const p = b.p;
    if (p.nodes || isHollow(p) || p.finish === 'liquid' || p.shape === 'tube') return true;
    if (p.shape === 'blades' || p.shape === 'gear' || p.shape === 'spring' || p.shape === 'pipe' || p.spin || p.move) return false;
    // (it holds another part when that one stands inside it, give or take a twentieth of its size: a plug in its shell,
    // a pin in its plug; never a pin round the middle of the long plug it crosses)
    const room = b.box.clone().expandByVector(b.box.getSize(new THREE.Vector3()).multiplyScalar(0.05)), vol = (x: THREE.Box3) => { const v = x.getSize(new THREE.Vector3()); return v.x * v.y * v.z; };
    return this.built.some((o) => o.p.name !== p.name && !o.p.glass && vol(o.box) < vol(b.box) && room.containsBox(o.box));
  }

  /**
   * The studio behind the set: a cool grey at the top lightening to a near-white horizon, the floor darkening toward
   * the frame's foot.
   */
  private backdrop() {
    const c = this.bg.ctx, g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, STUDIO.top); g.addColorStop(0.58, STUDIO.horizon); g.addColorStop(1, STUDIO.floor);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    this.bg.upload();
  }

  dispose() {
    this.st.fog = null;
    this.cut.dispose();
    this.w.dispose();
    for (const x of this.owned) x.dispose();
    this.layer.texture.dispose();
    this.bg.texture.dispose();
  }

  /** Each part where it is at t: its move (out and, with back, home again) and its spin. */
  private pose(t: number) {
    for (const b of this.built) {
      const mv = b.move;
      let k = 0;
      if (mv) k = EASE.move(clamp((t - mv.t0) / mv.dur)) - (mv.back !== null ? EASE.move(clamp((t - mv.back) / mv.dur)) : 0);
      b.obj.position.copy(b.home);
      if (mv) b.obj.position.addScaledVector(mv.by, k);
      if (b.apart) b.obj.position.addScaledVector(b.apart.by, EASE.move(clamp((t - b.apart.t0) / b.apart.dur)));
      const angle = Number(b.p.spin) * Math.PI * 2 * Math.max(0, t - this.ctx.start);
      if (b.spinAxis && b.obj instanceof THREE.InstancedMesh) spinInstancesAt(b.obj, b.spinAxis, angle);
      else if (b.spinAxis) b.obj.quaternion.setFromAxisAngle(b.spinAxis, angle);
    }
    // (the strobe: each acting part's faint copies where it was a moment ago)
    const focus = String(this.p.focus ?? '').toLowerCase(), fade = 1 - EASE.exit(clamp((t - this.t.focus) / 0.4));
    for (const g of this.trails) {
      const b = g.b, mv = b.move, k = mv ? EASE.move(clamp((t - mv.t0) / mv.dur)) - (mv.back !== null ? EASE.move(clamp((t - mv.back) / mv.dur)) : 0) : 0;
      // (a mover's copies at its start and half way to where it is; a spinner's turned back by a tenth and a twentieth of a second's turn, never less than 5 degrees a step)
      const spin = Number(b.p.spin) || 0, lag = b.spinAxis ? Math.sign(spin) * Math.max(Math.abs(spin) * Math.PI * 2 * 0.05, 0.09) * (2 - g.k) : 0;
      const shows = (mv ? k > 0.04 : true) && (!!b.spinAxis || !!mv) && t >= (mv ? mv.t0 : this.t.cut);
      const alpha = (b.p.name.toLowerCase() === focus ? 1 : fade) * TRAIL[g.k]!;
      g.mesh.visible = shows && alpha > 0.01;
      if (!g.mesh.visible) continue;
      g.mesh.position.copy(b.obj.position);
      if (mv) g.mesh.position.addScaledVector(mv.by, -k * (1 - g.k * 0.5));
      const angle = spin * Math.PI * 2 * Math.max(0, t - this.ctx.start) - lag;
      if (b.spinAxis && g.mesh instanceof THREE.InstancedMesh) spinInstancesAt(g.mesh, b.spinAxis, angle);
      else if (b.spinAxis) g.mesh.quaternion.setFromAxisAngle(b.spinAxis, angle);
      else g.mesh.quaternion.copy(b.obj.quaternion);
      for (const m of g.mats) m.opacity = alpha;
    }
  }

  /** Whether any part glows (finish 'glow'): only then does the frame bloom. */
  private get glows() { return this.built.some((b) => b.p.finish === 'glow'); }

  /** The strobe's copies (pose places them). */
  private trails: { b: Built; mesh: THREE.Mesh; mats: THREE.Material[]; k: number }[] = [];

  /**
   * Ghosted positions: each part that moves or spins gets faint copies of itself (TRAIL, the nearer
   * the stronger) at its earlier places and turns, cut by the same section, so a still shows what acted and which
   * way; they give way with the tags on the push-in, except the focus part's.
   */
  private strobe() {
    for (const b of this.built) {
      // (a round part turning about its own axis looks the same at every turn: only its move, if any, is strobed)
      const round = !b.p.nodes && ['cylinder', 'tube', 'ring', 'cone', 'sphere', 'capsule', 'profile', 'spring'].includes(String(b.p.shape));
      if ((!b.move && (!b.spinAxis || round)) || b.p.glass || b.p.finish === 'glass') continue;
      TRAIL.forEach((_, k) => {
        const mats = [b.obj.material].flat().map((src) => {
          const m = src.clone();
          // (the same section: a clone's planes would be copies the cut never moves)
          m.clippingPlanes = src.clippingPlanes; m.clipIntersection = src.clipIntersection;
          m.transparent = true; m.depthWrite = false; m.opacity = TRAIL[k]!;
          this.owned.push(m);
          return m;
        });
        const mat = mats.length === 1 ? mats[0]! : mats;
        const mesh = b.obj instanceof THREE.InstancedMesh ? new THREE.InstancedMesh(b.obj.geometry, mat, b.obj.count) : new THREE.Mesh(b.obj.geometry, mat);
        if (mesh instanceof THREE.InstancedMesh && b.obj instanceof THREE.InstancedMesh) { mesh.instanceMatrix.copy(b.obj.instanceMatrix); mesh.instanceMatrix.needsUpdate = true; }
        mesh.castShadow = mesh.receiveShadow = false; mesh.userData.noShadow = true; mesh.visible = false; mesh.frustumCulled = false;
        this.group.add(mesh);
        this.trails.push({ b, mesh, mats, k });
      });
    }
  }

  /**
   * Draws the object at f into `out`; `ground: false` leaves out the studio's cove and keeps what `out` holds, so the
   * object (its shadows, glass, tags and arrow) stands over another kit's picture drawn there first.
   */
  render(f: Frame, out: THREE.WebGLRenderTarget, o: { ground?: boolean } = {}) {
    const r = this.ctx.renderer;
    if (!this.lit) {
      // (every lit part reflects the studio itself: its softboxes and the brand's dark floor, env.ts)
      this.lit = true;
      const env = envTexture(r, 'studio');
      this.group.traverse((o) => { for (const m of [(o as THREE.Mesh).material].flat()) if (m instanceof THREE.MeshStandardMaterial && !m.emissive.getHex()) { m.envMap = env; m.needsUpdate = true; } });
    }
    if (o.ground !== false) {
      clearRT(r, out, LIN.ink);
      this.ctx.comp.draw(r, this.bg.texture, out);
    }
    const tf = this.layer.at(f);
    if (this.layer.stale(tf)) {
      const c = this.layer.ctx;
      this.layer.clear();
      this.pose(tf);
      this.shots.apply(this.st, { ...f, t: tf });
      this.words(c, tf);
      this.layer.upload();
    }
    this.pose(f.t);
    // (a glass casing quietens with the rest as the camera pushes in on the focus part)
    const k = EASE.enterSoft(clamp((f.t - this.t.focus - 0.1) / (DUR.camera * 0.65)));
    for (const g of this.shells) { (g.u.tint!.value as THREE.Vector3).lerpVectors(g.tint, DIM, k); g.u.rim!.value = lerp(g.rim, 0.3, k); }
    for (const m of this.fades) { if (m.transparent !== k > 0) { m.transparent = k > 0; m.needsUpdate = true; } m.opacity = 1 - 0.85 * k; m.depthWrite = k < 0.5; }
    const cam = this.shots.apply(this.st, f);
    this.st.lines.clear();
    // (aerial haze from the part in view back: what stands behind it pales toward the horizon, the floor runs into it)
    const seen = this.st.cam.position.distanceTo(new THREE.Vector3(...cam.at));
    this.st.fog = { color: HORIZON, near: seen * 0.9, far: seen * 4 };
    // (a macro lens: the wide view soft past the object's middle, the close-up's depth shallow round its part, as a close
    // studio render's is; the gather is the cutaway's)
    this.cut.render(r, out, f.t, { focus: cam.at, blur: lerp(50, 120, k), maxBlur: 30, ao: { radius: SPAN * 0.06, strength: 1.4 } });
    this.ctx.comp.draw(r, this.layer.texture, out);
    // (a light studio: only a glow part blooms, so with none nothing does: a polished face mirroring a softbox would
    // flare into a white blot; a clean render's grain)
    return { bloom: this.glows ? 0.12 : 0, bloomThreshold: 1.2, vignette: 0.22, grain: 0.025, ca: 0.4 };
  }

  /** The fallback point at a part's centre, shifted to its current pose and clipped by the section planes. */
  private spot(b: Built, tf: number) {
    const bx = b.box, off = b.obj.position.clone().sub(b.home), axisName = axisOf(b.p);
    const cx = (bx.min.x + bx.max.x) / 2;
    const p: V3 = [cx + off.x, (bx.min.y + bx.max.y) / 2 + off.y, (bx.min.z + bx.max.z) / 2 + off.z];
    const glass = !!b.p.glass || b.p.finish === 'glass';
    const anchor = (q: V3) => this.cut.anchor(q, tf);
    const center: V3 = [(bx.min.x + bx.max.x) / 2 + off.x, (bx.min.y + bx.max.y) / 2 + off.y, (bx.min.z + bx.max.z) / 2 + off.z];
    const cp = this.cut.planesAt(tf), dot = (q: V3) => cp.n[0] * q[0] + cp.n[1] * q[1] + cp.n[2] * q[2];
    const corners: V3[] = [];
    for (const xx of [bx.min.x + off.x, bx.max.x + off.x]) for (const yy of [bx.min.y + off.y, bx.max.y + off.y]) for (const zz of [bx.min.z + off.z, bx.max.z + off.z]) corners.push([xx, yy, zz]);
    const cutsPart = Number.isFinite(cp.d) && Math.min(...corners.map(dot)) <= cp.d && Math.max(...corners.map(dot)) >= cp.d;
    const choices: V3[] = [];
    const cam = this.st.cam.position, ext = [bx.max.x - bx.min.x, bx.max.y - bx.min.y, bx.max.z - bx.min.z];
    if (b.p.shape === 'tube') {
      const radial = axisName === 'x' ? [1, 2] : axisName === 'z' ? [0, 1] : [0, 2];
      const rAxis = radial[0]!, other = radial[1]!;
      const a = Math.abs(cam.getComponent(rAxis) - center[rAxis]!) / Math.max(ext[rAxis]!, 1e-3);
      const z = Math.abs(cam.getComponent(other) - center[other]!) / Math.max(ext[other]!, 1e-3);
      const wallAxis = a >= z ? rAxis : other, sign = cam.getComponent(wallAxis) >= center[wallAxis]! ? 1 : -1;
      p[wallAxis] = center[wallAxis]! + sign * (Number(b.p.r) || 0) * this.S;
    }
    if (cutsPart && b.p.cut !== false && !glass && b.p.shape !== 'tube') choices.push(this.cut.onPlane(p, tf));
    const order = [0, 1, 2].sort((a, b) => Math.abs((cam.getComponent(b) - center[b]!) / Math.max(ext[b]!, 1e-3)) - Math.abs((cam.getComponent(a) - center[a]!) / Math.max(ext[a]!, 1e-3)));
    for (const axis of order) {
      const q = [...p] as V3, high = cam.getComponent(axis) >= center[axis]!;
      if (axis === 0) q[0] = (high ? bx.max.x : bx.min.x) + off.x;
      if (axis === 1) q[1] = (high ? bx.max.y : bx.min.y) + off.y;
      if (axis === 2) q[2] = (high ? bx.max.z : bx.min.z) + off.z;
      choices.push(q);
    }
    let fallback = this.cut.anchor(choices[0]!, tf);
    for (const q of choices) { const a = anchor(q); if (a.front && !a.hidden) return a; fallback = a; }
    return fallback;
  }

  /**
   * A visible point inside the posed mesh's surface, clipped by the same section planes as its render: the middle of a
   * face turned to the camera (a triangle's centre, never a corner on its outline), the one nearest the middle of all
   * the part shows on screen (weighted by how much of it each face shows), that nothing stands in front of.
   */
  private surfaceSpot(b: Built, tf: number) {
    const geometry = b.obj.geometry, attr = geometry.getAttribute('position');
    if (!attr || !attr.count) return this.spot(b, tf);
    b.obj.updateMatrixWorld(true);
    this.st.cam.updateMatrixWorld(true);
    const cp = this.cut.planesAt(tf), eye = this.st.cam.position;
    const faces: { p: THREE.Vector3; x: number; y: number; area: number }[] = [];
    const instanced = b.obj instanceof THREE.InstancedMesh, count = instanced ? b.obj.count : 1;
    const index = geometry.index, tris = Math.floor((index ? index.count : attr.count) / 3);
    const stride = Math.max(1, Math.ceil((tris * count) / 1500));
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], s = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const matrix = new THREE.Matrix4(), M = new THREE.Matrix4(), mid = new THREE.Vector3(), n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
    const removed = (q: THREE.Vector3) => this.cuts.has(b) && Number.isFinite(cp.d) && cp.n[0] * q.x + cp.n[1] * q.y + cp.n[2] * q.z > cp.d + 1e-4 && cp.side[0] * q.x + cp.side[1] * q.y + cp.side[2] * q.z > cp.stop + 1e-4;
    for (let instance = 0; instance < count; instance++) {
      if (b.obj instanceof THREE.InstancedMesh) { b.obj.getMatrixAt(instance, matrix); M.multiplyMatrices(b.obj.matrixWorld, matrix); } else M.copy(b.obj.matrixWorld);
      for (let t = (instance * 131) % stride; t < tris; t += stride) {
        for (let j = 0; j < 3; j++) v[j]!.fromBufferAttribute(attr, index ? index.getX(t * 3 + j) : t * 3 + j).applyMatrix4(M);
        mid.copy(v[0]!).add(v[1]!).add(v[2]!).divideScalar(3);
        if (removed(mid)) continue;
        // (a face turned away is the far side: an open shell's inside counts, it is seen through its opening)
        n.crossVectors(e1.subVectors(v[1]!, v[0]!), e2.subVectors(v[2]!, v[0]!));
        if (!b.open && n.dot(e1.subVectors(eye, mid)) <= 0) continue;
        for (let j = 0; j < 3; j++) s[j]!.copy(v[j]!).project(this.st.cam);
        if (s.some((q) => q.z < -1 || q.z > 1)) continue;
        const area = Math.abs((s[1]!.x - s[0]!.x) * (s[2]!.y - s[0]!.y) - (s[2]!.x - s[0]!.x) * (s[1]!.y - s[0]!.y)) * W * H / 8;
        const c = mid.clone().project(this.st.cam);
        faces.push({ p: mid.clone(), x: (c.x * 0.5 + 0.5) * W, y: (0.5 - c.y * 0.5) * H, area });
      }
    }
    if (!faces.length) return this.spot(b, tf);
    // (slivers say little of where the part is: the faces showing at least a twentieth of the largest's area)
    const big = Math.max(...faces.map((f) => f.area)), kept = faces.filter((f) => f.area >= big * 0.05), total = kept.reduce((a, f) => a + f.area, 0) || 1;
    const cx = kept.reduce((a, f) => a + f.x * f.area, 0) / total, cy = kept.reduce((a, f) => a + f.y * f.area, 0) / total;
    kept.sort((a, b) => (a.x - cx) ** 2 + (a.y - cy) ** 2 - ((b.x - cx) ** 2 + (b.y - cy) ** 2));
    for (const q of kept.slice(0, 96)) {
      const a = this.cut.anchor([q.p.x, q.p.y, q.p.z], tf);
      if (a.front && !a.hidden) return a;
    }
    // (with every middle hidden, the corners: a rim or an edge that shows)
    const corners = faces.sort((a, b) => b.area - a.area).slice(0, 48);
    for (const q of corners) { const a = this.cut.anchor([q.p.x, q.p.y, q.p.z], tf); if (a.front && !a.hidden) return a; }
    return this.spot(b, tf);
  }

  /**
   * Where a named part's tag lands: on the largest of its entries the camera sees (a case, not the ring it hangs by),
   * a glass entry only when it has no other.
   */
  private partSpot(name: string, tf: number) {
    const all = this.all(name), size = (x: Built) => x.box.getSize(new THREE.Vector3()).length();
    const solid = all.filter((x) => !x.p.glass && x.p.finish !== 'glass' && !this.gone(x, tf)), list = (solid.length ? solid : all).sort((a, b) => size(b) - size(a));
    let last: ReturnType<CutModel['surfaceSpot']> | null = null;
    for (const x of list.slice(0, 4)) { const a = this.surfaceSpot(x, tf); if (a.front && !a.hidden) return a; last ??= a; }
    return last ?? this.surfaceSpot(all[0]!, tf);
  }

  /** The words: a title, the named parts' tags on leaders at the frame's sides, the focus part's dimension. */
  private words(c: CanvasRenderingContext2D, tf: number) {
    const { named, focus } = this.t;
    if (this.p.title) {
      // (a small white card at the safe area's top left, laid over the render as a technical render sets its title: the
      // object fills the frame round it; it gives way as the camera pushes in on the focus part)
      const k = EASE.enter(clamp((tf - this.ctx.start - 0.2) / 0.3)) * (1 - EASE.exit(clamp((tf - focus) / 0.25)));
      const { face, lines, size, pad, lh, w, h } = titleCard(String(this.p.title)), x0 = SAFE.left, y0 = SAFE.top;
      c.save(); c.globalAlpha = k;
      c.fillStyle = '#FFFFFF'; c.beginPath(); c.roundRect(x0, y0, w, h, 6); c.fill();
      c.font = font(face, size); c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = TAG.ink;
      lines.forEach((l, i) => {
        const y = y0 + pad * 0.6 + lh * (i + 0.78), lw = layout(l, face, size).width;
        c.fillText(l, x0 + pad, y);
        if (k >= 0.999) markCanvas(c, { text: l, box: [x0 + pad, y - size * 0.72, x0 + pad + lw, y + size * 0.2], color: [0.006, 0.006, 0.007], family: face, kind: 'label', size });
      });
      c.restore();
      this.titleFoot = k > 0.02 ? y0 + h + 16 : SAFE.top;
      this.titleBox = k > 0.02 ? [x0, y0, x0 + w, y0 + h] : null;
    }
    if (!this.p.title) { this.titleFoot = SAFE.top; this.titleBox = null; }
    this.arrowPath = [];
    const arrowLabel = this.drawArrow(c, tf);
    this.focusArrow(c, tf);
    const boxes: [number, number, number, number][] = [];
    this.leaders = [];
    if (tf >= named - 0.05) this.tags(c, tf, boxes);
    // (the arrow's label beside its middle, moved up or down off any tag)
    if (arrowLabel) {
      const { text, at, alpha } = arrowLabel, face = F.grotesk(100, 700), w = layout(text, face, 38 * TK).width + 42 * TK;
      // (the words drawn: every chip, not a tag's reach from its chip to its dot, which its leader stands for)
      const reach = new Set(this.leaders.map((l) => l.reach)), words = boxes.filter((b) => !reach.has(b));
      // (the nearest free row just above or below its middle, on the frame's open side first, then the other; with none
      // free it is left out rather than laid over a tag or set adrift far from the arrow it names)
      const spot = [at[0] < W / 2, at[0] >= W / 2].flatMap((left) => [1, -1, 2, -2, 3, -3].map((k) => {
        const x = clamp(left ? at[0] + 60 : at[0] - 60, SAFE.left + (left ? 0 : w), SAFE.right - (left ? w : 0)), x0 = left ? x : x - w, y = at[1] - 96 * k;
        return { left, x, y, x0 };
      })).find(({ y, x0 }) => {
        // (off every word and tag leader, and off the arrow's own body: never over the action it names)
        const bx: [number, number, number, number] = [x0, y - 30, x0 + w, y + 30];
        return y >= this.titleFoot + 40 && y <= READ_FOOT - 40 && !words.some((b) => b[0] < bx[2] && b[2] > bx[0] && b[1] < bx[3] + 6 && b[3] > bx[1] - 6)
          && !this.leaders.some((l) => crosses(l.line, bx, 6)) && !this.arrowPath.some(([px, py]) => px > bx[0] - 22 && px < bx[2] + 22 && py > bx[1] - 22 && py < bx[3] + 22);
      });
      if (spot) chip(c, text, spot.x, spot.y, spot.left ? 'left' : 'right', face, 38 * TK, alpha, true);
    }
  }

  /** Whether the section has taken a part away whole at tf (it stands wholly on the cut's far side). */
  private gone(b: Built, tf: number) {
    if (!this.cuts.has(b)) return false;
    const cp = this.cut.planesAt(tf), bx = b.box.clone().translate(b.obj.position.clone().sub(b.home));
    const near = Math.min(...[bx.min, bx.max].flatMap((lo) => [bx.min, bx.max].flatMap((mi) => [bx.min, bx.max].map((hi) => cp.n[0] * lo.x + cp.n[1] * mi.y + cp.n[2] * hi.z))));
    return Number.isFinite(cp.d) && near > cp.d;
  }

  /** Each tag's last place (its direction and distance from its point), held while it stays clear. */
  private tagAt = new Map<string, [number, number, number]>();
  private tagAtT = -Infinity;

  /** The named parts' tags, each box it draws added to `boxes`. */
  private tags(c: CanvasRenderingContext2D, tf: number, boxes: [number, number, number, number][]) {
    const { focus } = this.t;
    // (held only across a frame's sub-frames and frame to frame: a seek elsewhere places them afresh, so a still at a
    // time draws the same whatever was drawn before it)
    if (Math.abs(tf - this.tagAtT) > 0.2) this.tagAt.clear();
    this.tagAtT = tf;
    // the parts named (at most TAGS: the focus, a lit part, those named on a word, then the params' order), each
    // once, as a technical render names them: a black tag set off the part toward the open side of the frame, a tapered
    // pointer from the tag onto a point of the part the camera sees. No two tags meet, none lies on another's point,
    // none crosses the title; a part whose point another tag already holds is not named again. The focus part's tag
    // stays through the push-in, the rest give way.
    const fb = this.find(this.p.focus);
    const rank = (b: Built) => (fb && b.p.name === fb.p.name ? 0 : b.p.lit ? 1 : b.p.word ? 2 : 3);
    const seen = new Set<string>(), tags: { b: Built; mid: { x: number; y: number }; text: string }[] = [];
    for (const b of [...this.built].sort((x, y) => rank(x) - rank(y))) {
      if (tags.length >= TAGS) break;
      const said = String(typeof b.p.label === 'string' ? b.p.label : b.p.name).trim().toLowerCase();
      if (b.p.label === false || seen.has(b.p.name) || seen.has(`label:${said}`)) continue;
      seen.add(b.p.name); seen.add(`label:${said}`);
      if (this.all(b.p.name).every((x) => this.gone(x, tf))) continue;
      const a = this.partSpot(b.p.name, tf);
      if (!a.front || a.hidden || a.x < 0 || a.x > W || a.y < SAFE.top || a.y > READ_FOOT) continue;
      // (one point, one name: a second tag on the same spot reads as a pile)
      if (tags.some((q) => Math.hypot(q.mid.x - a.x, q.mid.y - a.y) < 70)) continue;
      tags.push({ b, mid: a, text: String(typeof b.p.label === 'string' ? b.p.label : b.p.name) });
    }
    const after = tf >= focus + DUR.camera * 0.6, fade = after ? 1 - EASE.exit(clamp((tf - focus) / 0.4)) : 1;
    // (one type size for every tag in the frame: 46 px, smaller only when a name would not fit the safe width)
    const face = F.grotesk(100, 700), wide = SAFE.right - SAFE.left - 20;
    const T = 40 * TK, size = clamp(Math.min(T, ...tags.map((x) => (T * wide) / Math.max(1, layout(x.text, face, T).width + 44 * TK))), 26 * TK, T);
    // (the model's middle on screen: a tag goes out from its part, away from it, into the open frame)
    const mc = this.box.getCenter(new THREE.Vector3()), M = this.cut.anchor([mc.x, mc.y, mc.z], tf);
    const top = this.titleFoot + 10, bottom = READ_FOOT - 24;
    const held: [number, number, number, number][] = [...boxes, ...(this.titleBox ? [this.titleBox] : [])], pointers: [number, number, number, number][] = [];
    // (where the object is on screen: a tag sits on clear ground beside it, over the object only where no clear ground is near)
    const busy = this.occupancy(tf), over = (bx: [number, number, number, number]) => busy(bx);
    tags.forEach((x, n) => {
      const isFocus = !!fb && x.b.p.name === fb.p.name, alpha = isFocus ? 1 : fade;
      if (alpha <= 0) return;
      const w = layout(x.text, face, size).width + size * 1.1, h = size * 1.62, a = x.mid;
      const out = [a.x - M.x, a.y - M.y], ol = Math.hypot(out[0]!, out[1]!) || 1;
      const dirs = [[-1, -1], [1, -1], [-1, 1], [1, 1], [-1, 0], [1, 0], [0, -1], [0, 1]].map(([dx, dy]) => { const l = Math.hypot(dx!, dy!); return [dx! / l, dy! / l] as [number, number]; })
        .sort((p, q) => (q[0] * out[0]! + q[1] * out[1]!) / ol - (p[0] * out[0]! + p[1] * out[1]!) / ol);
      const hits = (bx: [number, number, number, number]) => held.some((q) => q[0] < bx[2] + 14 && q[2] > bx[0] - 14 && q[1] < bx[3] + 14 && q[3] > bx[1] - 14)
        || tags.some((q) => q !== x && q.mid.x > bx[0] - 20 && q.mid.x < bx[2] + 20 && q.mid.y > bx[1] - 20 && q.mid.y < bx[3] + 20)
        // (nor over the arrow: it is the frame's one action)
        || this.arrowPath.some((q) => q[0] > bx[0] - 30 && q[0] < bx[2] + 30 && q[1] > bx[1] - 30 && q[1] < bx[3] + 30)
        // (no pointer runs through another tag, and none through this one: leaders never cross the names)
        || pointers.some((sg) => crosses(sg, bx, 10))
        || held.some((q) => crosses([(bx[0] + bx[2]) / 2, (bx[1] + bx[3]) / 2, a.x, a.y], q, 6));
      let pick: [number, number, number, number] | null = null, least = Infinity, chosen: [number, number, number] = [0, 0, 0];
      const place = ([dx, dy, d]: [number, number, number]) => {
        const x0 = clamp(a.x + dx * d - w / 2, SAFE.left, SAFE.right - w), y0 = clamp(a.y + dy * d * 0.7 - h / 2, top, bottom - h), bx: [number, number, number, number] = [x0, y0, x0 + w, y0 + h];
        // (never on its own point: the leader needs room)
        return Math.hypot(clamp(a.x, bx[0], bx[2]) - a.x, clamp(a.y, bx[1], bx[3]) - a.y) < 60 || hits(bx) ? null : bx;
      };
      // (the place it held a moment ago while that is still clear: a tag never hops from place to place as the camera
      // moves, which a moving shot's sub-frames would blur into two overprinted names)
      const last = this.tagAt.get(x.text), kept = last ? place(last) : null;
      if (last && kept && over(kept) < 0.15) { pick = kept; least = 0; chosen = last; }
      for (const d of pick ? [] : [150, 230, 320, 430, 560]) {
        for (const [dx, dy] of dirs) {
          const bx = place([dx, dy, d]);
          if (!bx) continue;
          // (the nearest clear ground wins; with none, the place that covers the least of the object)
          const cover = over(bx);
          if (cover < 0.15) { pick = bx; least = cover; chosen = [dx, dy, d]; break; }
          if (cover < least - 0.05) { least = cover; pick = bx; chosen = [dx, dy, d]; }
        }
        if (pick && least < 0.15) break;
      }
      if (!pick) return;
      this.tagAt.set(x.text, chosen);
      held.push(pick);
      pointers.push([(pick[0] + pick[2]) / 2, (pick[1] + pick[3]) / 2, a.x, a.y]);
      // (a tag comes on its own word, else in its turn from the naming, 0.2 s apart)
      const t0 = Number.isFinite(x.b.tagT) ? x.b.tagT : this.t.named + n * 0.2;
      const box = this.tag(c, a, pick, x.text, tf, t0, alpha, !!x.b.p.lit || isFocus, face, size);
      // (its pointer's reach too: the arrow's label and the dimension keep off it)
      if (box) {
        const reach: [number, number, number, number] = [Math.min(a.x - 16, box[0]), Math.min(a.y - 16, box[1]), Math.max(a.x + 16, box[2]), Math.max(a.y + 16, box[3])];
        boxes.push(box, reach);
        this.leaders.push({ reach, line: [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2, a.x, a.y] });
      }
    });
    // one measure in every frame: the layer stack (or, with none, the dimension) in the wide view, the dimension in the close-up
    this.stackCallout(c, tf, boxes, held);
    const dm = this.p.dimension, db = dm ? this.find(dm.part) : null;
    const kWide = this.p.stack ? 0 : EASE.enter(clamp((tf - this.t.named - 0.8) / 0.45)) * (1 - EASE.exit(clamp((tf - focus) / 0.4)));
    const kClose = tf >= focus + DUR.camera * 0.7 ? EASE.enter(clamp((tf - focus - DUR.camera * 0.7) / 0.45)) : 0;
    // (a size is stated in a real unit: a model's own 'units' say nothing to a viewer, so they are not drawn)
    if (dm && db && dm.label && /\d/.test(String(dm.label)) && !/\bunits?\b/i.test(String(dm.label)) && Math.max(kWide, kClose) > 0) {
      // (the whole part's extent: every entry under its name, as its true size states it)
      // (a row of copies, a grid of cells, states one copy's size: the one nearest the frame's middle, never the whole row's span)
      const own = this.all(db.p.name), one = own.length === 1 && own[0]!.obj instanceof THREE.InstancedMesh ? nearestCopy(own[0]!.obj, this.st.cam) : null;
      const ax = dm.axis ?? axisOf(db.p), bx = one ?? this.posedBox(own), mid = bx.getCenter(new THREE.Vector3());
      const lo = mid.clone(), hi = mid.clone();
      if (ax === 'x') { lo.x = bx.min.x; hi.x = bx.max.x; } else if (ax === 'z') { lo.z = bx.min.z; hi.z = bx.max.z; } else { lo.y = bx.min.y; hi.y = bx.max.y; }
      const onCut = db.p.cut !== false && !db.p.glass;
      const A = this.cut.anchor(onCut ? this.cut.onPlane([lo.x, lo.y, lo.z], tf) : [lo.x, lo.y, bx.max.z], tf), B = this.cut.anchor(onCut ? this.cut.onPlane([hi.x, hi.y, hi.z], tf) : [hi.x, hi.y, bx.max.z], tf);
      // (in the wide view it stands clear of the whole object, in the close-up beside its part)
      const clearOf = kClose > 0 ? [bx] : this.built.filter((x) => !x.p.glass && x.p.finish !== 'glass' && !this.gone(x, tf)).map((x) => this.posedBox([x]));
      const keep: [number, number, number, number][] = [...held, ...this.arrowPath.map(([x, y]): [number, number, number, number] => [x - 24, y - 24, x + 24, y + 24])];
      // (with no room for its line beside the part, drawn on the part between its ends: never dropped, never a leader)
      if (A.front && B.front && !this.dimension(c, [A.x, A.y], [B.x, B.y], String(dm.label), Math.max(kWide, kClose), boxes, keep, this.reach(clearOf, [A.x, A.y], [B.x, B.y], tf)))
        this.inside(c, [A.x, A.y], [B.x, B.y], String(dm.label), Math.max(kWide, kClose), boxes, [...keep, ...held]);
    }
  }

  /**
   * How far the boxes reach off the screen line a to b, on each side (px, [<= 0, >= 0]; + is the line's left normal,
   * (-dy, dx)): their corners projected, so a measure stands just past the thing it measures, never across it.
   */
  private reach(list: THREE.Box3[], a: [number, number], b: [number, number], tf: number): [number, number] {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
    let lo = 0, hi = 0;
    for (const bx of list) for (const x of [bx.min.x, bx.max.x]) for (const y of [bx.min.y, bx.max.y]) for (const z of [bx.min.z, bx.max.z]) {
      const q = this.cut.anchor([x, y, z], tf);
      if (!q.front) continue;
      const d = (q.x - a[0]) * nx + (q.y - a[1]) * ny;
      lo = Math.min(lo, d); hi = Math.max(hi, d);
    }
    return [lo, hi];
  }

  /**
   * The layer stack: a brace set off the stacked parts on the side away from the frame's middle (or the other, clear of
   * the tags), from the first layer's start to the last's end along the stack's axis; each layer named past the brace
   * at its own middle on a tick, the stack's label at the brace's end, where the names have room; else the label alone
   * at its point, as the source's brace states its count (never a tick that names nothing); in the wide view only.
   */
  private stackCallout(c: CanvasRenderingContext2D, tf: number, boxes: [number, number, number, number][], tags: [number, number, number, number][]) {
    const S = this.p.stack;
    if (!S || !Array.isArray(S.parts) || !S.label) return;
    const t0 = this.said(S.word) ?? this.t.named + 0.6, k = EASE.enter(clamp((tf - t0) / 0.45)) * (1 - EASE.exit(clamp((tf - this.t.focus) / 0.4)));
    if (k <= 0) return;
    const named = S.parts.map((n) => [n, this.all(n).filter((b) => !this.gone(b, tf))] as const).filter(([, l]) => l.length), layers = named.map(([, l]) => l);
    if (layers.length < 2) return;
    const ax = S.axis === 'x' ? 0 : S.axis === 'z' ? 2 : 1, lbox = layers.map((l) => this.posedBox(l)), all = lbox.reduce((u, b) => u.union(b), new THREE.Box3());
    const mid = all.getCenter(new THREE.Vector3()), cutOn = layers.every((l) => l.every((b) => this.cuts.has(b)));
    // (on the cut face where the section bares the layers, else on the stack's front)
    const at = (v: number) => { const q = mid.clone().setComponent(ax, v); if (!cutOn) q.z = all.max.z; return this.cut.anchor(cutOn ? this.cut.onPlane([q.x, q.y, q.z], tf) : [q.x, q.y, q.z], tf); };
    const A = at(all.min.getComponent(ax)), B = at(all.max.getComponent(ax));
    const dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy);
    if (!A.front || !B.front || L < 120) return;
    const nx = -dy / L, ny = dx / L;
    // (the brace stands just past the stack's reach off its line)
    const [lo, hi] = this.reach(lbox, [A.x, A.y], [B.x, B.y], tf);
    const line = (sg: number): [number, number, number, number] => { const o = (sg > 0 ? hi : -lo) + 30; return [A.x + nx * o * sg, A.y + ny * o * sg, B.x + nx * o * sg, B.y + ny * o * sg]; };
    const away = (A.x + B.x) / 2 < W / 2 ? (nx < 0 ? 1 : -1) : (nx > 0 ? 1 : -1);
    const fits = (sg: number) => { const l = line(sg); return [[l[0], l[1]], [l[2], l[3]]].every(([x, y]) => x! > 20 && x! < W - 20 && y! > this.titleFoot && y! < READ_FOOT) && !tags.some((q) => crosses(l, q, 8)); };
    const depth = 26, half = depth / 2, e = Math.min(0.1, 30 / L), face = F.grotesk(100, 700), size = 34 * TK, lw = layout(String(S.label), face, 44 * TK).width + 48 * TK;
    const span = Math.max(1e-6, all.max.getComponent(ax) - all.min.getComponent(ax)), avoid = [...boxes, ...tags];
    const clear = (b: [number, number, number, number]) => b[0] >= SAFE.left && b[2] <= SAFE.right && b[1] >= this.titleFoot && b[3] <= READ_FOOT - 10 && !avoid.some((q) => q[0] < b[2] + 6 && q[2] > b[0] - 6 && q[1] < b[3] + 6 && q[3] > b[1] - 6);
    // (a side is taken only with its words placed: each layer named at its own middle past the brace, the label at the
    // brace's upper end; else the label alone at its point; a side where neither fits is no side, never a bare brace)
    const plan = (sg: number) => {
      if (!fits(sg)) return null;
      const [x0, y0, x1, y1] = line(sg), px = nx * sg, py = ny * sg, right = px >= 0;
      const q = (u: number, out: number): [number, number] => [x0 + (x1 - x0) * u + px * out, y0 + (y1 - y0) * u + py * out];
      const names = named.map(([n], i) => {
        const u = (lbox[i]!.getCenter(new THREE.Vector3()).getComponent(ax) - all.min.getComponent(ax)) / span, [nx0, ny0] = q(u, depth + 14), w = layout(n, face, size).width;
        return { n, u, at: [nx0, ny0] as [number, number], box: [right ? nx0 : nx0 - w, ny0 - size * 0.62, right ? nx0 + w : nx0, ny0 + size * 0.62] as [number, number, number, number] };
      }).sort((a, b) => a.at[1] - b.at[1]);
      const spaced = names.every((x, i) => i === 0 || x.at[1] - names[i - 1]!.at[1] >= size * 1.3 || Math.abs(x.at[0] - names[i - 1]!.at[0]) > x.box[2] - x.box[0]);
      const end = q(q(0, 0)[1] <= q(1, 0)[1] ? 0 : 1, depth + 14), ly = Math.max(this.titleFoot + 40, Math.min(end[1], names[0]?.at[1] ?? end[1]) - 70);
      const lbx: [number, number, number, number] = [right ? end[0] : end[0] - lw, ly - 36, right ? end[0] + lw : end[0], ly + 36];
      if (spaced && names.every((x) => clear(x.box)) && clear(lbx) && !names.some((x) => x.box[1] < lbx[3] && x.box[3] > lbx[1])) return { q, right, names, label: [end[0], ly] as [number, number] };
      const tip = q(0.5, depth + 14), ty = clamp(tip[1], this.titleFoot + 40, READ_FOOT - 40);
      return clear([right ? tip[0] : tip[0] - lw, ty - 36, right ? tip[0] + lw : tip[0], ty + 36]) ? { q, right, names: [], label: [tip[0], ty] as [number, number] } : null;
    };
    const P = plan(away) ?? plan(-away);
    if (!P) return;
    const { q, right } = P;
    c.save();
    c.globalAlpha = k; c.strokeStyle = TAG.ink; c.lineWidth = 3; c.lineCap = 'round'; c.lineJoin = 'round';
    // (the brace: its ends turned in to the stack, its point out to the label)
    c.beginPath();
    c.moveTo(...q(0, 0));
    c.quadraticCurveTo(...q(0, half), ...q(e, half));
    c.lineTo(...q(0.5 - e, half));
    c.quadraticCurveTo(...q(0.5, half), ...q(0.5, depth));
    c.quadraticCurveTo(...q(0.5, half), ...q(0.5 + e, half));
    c.lineTo(...q(1 - e, half));
    c.quadraticCurveTo(...q(1, half), ...q(1, 0));
    c.stroke();
    for (const x of P.names) {
      c.lineWidth = 2;
      c.beginPath(); c.moveTo(...q(x.u, half + 2)); c.lineTo(...q(x.u, depth + 6)); c.stroke();
      c.font = font(face, size); c.textBaseline = 'middle'; c.textAlign = right ? 'left' : 'right';
      c.lineWidth = 6; c.strokeStyle = 'rgba(255,255,255,0.85)'; c.strokeText(x.n, x.at[0], x.at[1]);
      c.fillStyle = TAG.ink; c.fillText(x.n, x.at[0], x.at[1]); c.strokeStyle = TAG.ink;
      if (k >= 1) markCanvas(c, { text: x.n, box: x.box, color: [0.006, 0.006, 0.007], family: face, kind: 'label', size });
      boxes.push(x.box);
    }
    c.restore();
    const box = chip(c, String(S.label), P.label[0], P.label[1], right ? 'left' : 'right', face, 44 * TK, k, false);
    if (box) boxes.push(box);
  }

  /**
   * The arrow acting inside: a broad flat arrow in the accent, drawn on from its tail on its word
   * (0.6 s), its head a wide wedge, laid over the parts with a soft shadow, from one part to another or round one.
   */
  private drawArrow(c: CanvasRenderingContext2D, tf: number): { text: string; at: [number, number]; alpha: number } | null {
    const A = this.p.arrow, t0 = this.t.arrow;
    if (!A || typeof A.from !== 'string' || tf < t0) return null;
    const P = this.find(A.from), T = A.to ? this.find(A.to) : null;
    if (!P) return null;
    logEnter('arrow', 'draw', t0, t0 + 0.6);
    const at = (b: Built) => b.box.getCenter(new THREE.Vector3()).add(b.obj.position).sub(b.home), pts: [number, number][] = [];
    const a = at(P), R = P.box.getSize(new THREE.Vector3()).length() * 0.42;
    if (A.around || !T) {
      // a turn: half a ring round the part, just outside it, about its own axis
      const ax = axisOf(P.p);
      for (let k = 0; k <= 40; k++) {
        const u = -0.3 + (k / 40) * Math.PI * 0.9, q = a.clone();
        if (ax === 'x') { q.y += Math.cos(u) * R; q.z += Math.sin(u) * R; } else if (ax === 'z') { q.x += Math.cos(u) * R; q.y += Math.sin(u) * R; } else { q.x += Math.cos(u) * R; q.z += Math.sin(u) * R; }
        const s = this.cut.anchor([q.x, q.y, q.z], tf); pts.push([s.x, s.y]);
      }
    } else {
      const b = at(T);
      for (let k = 0; k <= 24; k++) {
        const u = k / 24, q = a.clone().lerp(b, u), bow = Math.sin(u * Math.PI) * R * 0.5;
        const s = this.cut.anchor([q.x + bow, q.y, q.z + bow], tf); pts.push([s.x, s.y]);
      }
      // (it drives into the part it acts on: its tip stops just inside the part's outline on screen, never at its hidden middle)
      const tb = T.box.clone().translate(T.obj.position.clone().sub(T.home)), xs: number[] = [], ys: number[] = [];
      for (const x of [tb.min.x, tb.max.x]) for (const y of [tb.min.y, tb.max.y]) for (const z of [tb.min.z, tb.max.z]) { const s = this.cut.anchor([x, y, z], tf); xs.push(s.x); ys.push(s.y); }
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], ix = (x1 - x0) * 0.32, iy = (y1 - y0) * 0.32;
      const inside = (q: [number, number]) => q[0] > x0 + ix && q[0] < x1 - ix && q[1] > y0 + iy && q[1] < y1 - iy;
      // (a part acting from inside the other's outline on screen, coils under a disc, drives on to its middle)
      if (!inside(pts[0]!)) while (pts.length > 3 && inside(pts[pts.length - 2]!)) pts.pop();
      // (never too short to read: a stub's tail is drawn back the way it comes, to 200 px)
      const span = pts.reduce((s, q, k) => (k ? s + Math.hypot(q[0] - pts[k - 1]![0], q[1] - pts[k - 1]![1]) : 0), 0);
      if (span < 200) {
        const e = pts[pts.length - 1]!, f = pts[0]!, dl = Math.hypot(e[0] - f[0], e[1] - f[1]), ux = dl > 1 ? (e[0] - f[0]) / dl : 1, uy = dl > 1 ? (e[1] - f[1]) / dl : 0;
        pts.splice(0, pts.length, ...Array.from({ length: 13 }, (_, k): [number, number] => [e[0] - ux * 200 * (1 - k / 12), e[1] - uy * 200 * (1 - k / 12)]));
      }
    }
    // (it gives way with the other parts' tags as the camera pushes in: the close-up is the focus part's alone)
    const u = EASE.enter(clamp((tf - t0) / 0.6)), stay = 1 - EASE.exit(clamp((tf - this.t.focus) / 0.4));
    if (stay <= 0) return null;
    const body = arrowOutline(pts, u, { shaft: 38, head: 92, headWide: 100 });
    this.arrowPath = dense(pts);
    if (!body.length) return null;
    c.save();
    c.globalAlpha = stay * 0.94;
    c.shadowColor = 'rgba(40,20,20,0.3)'; c.shadowBlur = 16; c.shadowOffsetY = 6;
    c.fillStyle = ARROW;
    c.beginPath(); body.forEach((q, k) => (k ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]))); c.closePath(); c.fill();
    c.restore();
    return A.label && u >= 1 ? { text: String(A.label), at: pts[Math.floor(pts.length / 2)]!, alpha: stay > 0.5 ? EASE.enter(clamp((tf - t0 - 0.6) / 0.12)) : 0 } : null;
  }

  /**
   * The close-up's action: once the camera has landed on the focus part, a smaller arrow in the accent says what it
   * does, a turn half round it the way it spins, or a push beside it along its travel when it moves, drawn
   * on over 0.5 s, so the close-up is the part working, never a slide of it (a part that does neither gets none).
   */
  private focusArrow(c: CanvasRenderingContext2D, tf: number) {
    const t0 = this.t.focus + DUR.camera * 0.6, list = this.all(this.p.focus);
    if (!list.length || tf < t0) return;
    const posed = (b: Built) => b.box.clone().translate(b.obj.position.clone().sub(b.home));
    const spinner = list.filter((b) => b.spinAxis).sort((a, b) => b.box.getSize(new THREE.Vector3()).length() - a.box.getSize(new THREE.Vector3()).length())[0];
    const mover = list.find((b) => b.move);
    const pts: [number, number][] = [];
    if (spinner) {
      // (round its own axis, just outside its rim, the way it turns)
      // (of a row of copies, round the middle one: a turn round the whole row would circle nothing that turns)
      const one = spinner.obj instanceof THREE.InstancedMesh && spinner.obj.count > 1 ? (() => {
        const g = spinner.obj.geometry; g.computeBoundingBox();
        const m = new THREE.Matrix4(); (spinner.obj as THREE.InstancedMesh).getMatrixAt(Math.floor((spinner.obj as THREE.InstancedMesh).count / 2), m);
        const at = new THREE.Vector3().setFromMatrixPosition(m);
        return g.boundingBox!.clone().translate(at).applyMatrix4(spinner.obj.matrixWorld);
      })() : null;
      const bx = one ?? posed(spinner), C = bx.getCenter(new THREE.Vector3()), S = bx.getSize(new THREE.Vector3()), ax = axisOf(spinner.p);
      const R = 0.5 * Math.max(ax === 'x' ? 0 : S.x, ax === 'y' ? 0 : S.y, ax === 'z' ? 0 : S.z) * 1.06, dir = Math.sign(Number(spinner.p.spin)) || 1;
      for (let k = 0; k <= 40; k++) {
        const u = dir * (-0.3 + (k / 40) * Math.PI * 0.9), q = C.clone(), cu = Math.cos(u) * R, su = Math.sin(u) * R;
        if (ax === 'x') { q.y += cu; q.z += su; } else if (ax === 'z') { q.x += cu; q.y += su; } else { q.x += cu; q.z += su; }
        const s = this.cut.anchor([q.x, q.y, q.z], tf); pts.push([s.x, s.y]);
      }
    } else if (mover && mover.move) {
      // (beside it, square to its travel on screen, as long as the part is wide along it)
      const bx = posed(mover), C = bx.getCenter(new THREE.Vector3()), A = this.cut.anchor([C.x, C.y, C.z], tf), E = C.clone().add(mover.move.by), B = this.cut.anchor([E.x, E.y, E.z], tf);
      const dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy);
      if (L < 4) return;
      const ux = dx / L, uy = dy / L;
      let half = 0;
      for (const x of [bx.min.x, bx.max.x]) for (const y of [bx.min.y, bx.max.y]) for (const z of [bx.min.z, bx.max.z]) { const s = this.cut.anchor([x, y, z], tf); half = Math.max(half, Math.abs((s.x - A.x) * -uy + (s.y - A.y) * ux)); }
      // (on the side toward the frame's middle, where there is room)
      const side = -uy * (W / 2 - A.x) + ux * (H / 2 - A.y) >= 0 ? 1 : -1, o = clamp(half + 50, 60, 420) * side, len = clamp(half * 1.4, 160, 520);
      for (let k = 0; k <= 12; k++) { const s = -len * 0.6 + (k / 12) * len; pts.push([A.x + ux * s - uy * o, A.y + uy * s + ux * o]); }
    } else return;
    const u = EASE.enter(clamp((tf - t0) / 0.5)), body = arrowOutline(pts, u, { shaft: 26, head: 64, headWide: 74 });
    if (!body.length) return;
    this.arrowPath.push(...dense(pts));
    logEnter('arrow', 'draw', t0, t0 + 0.5, { via: 'focus' });
    c.save();
    c.globalAlpha = 0.94;
    c.shadowColor = 'rgba(40,20,20,0.3)'; c.shadowBlur = 12; c.shadowOffsetY = 5;
    c.fillStyle = ARROW;
    c.beginPath(); body.forEach((q, k) => (k ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]))); c.closePath(); c.fill();
    c.restore();
  }

  /**
   * A part's tag as a technical render draws one: its name in white on a black block (the accent for the part the line is
   * about) at `bx`, a pointer tapering from the block's edge to its tip on the part, the block and pointer one shape.
   */
  private tag(c: CanvasRenderingContext2D, a: { x: number; y: number }, bx: [number, number, number, number], text: string, tf: number, t0: number, alpha: number, hot: boolean, face: string, size: number) {
    const u = EASE.enter(clamp((tf - t0) / 0.25)), v = EASE.enter(clamp((tf - t0 - 0.1) / 0.2));
    if (u <= 0) return null;
    // the leader: a fine line from the block's nearest edge, drawn on to a dot that lands on the part
    const base: [number, number] = [clamp(a.x, bx[0], bx[2]), clamp(a.y, bx[1], bx[3])];
    const tip: [number, number] = [lerp(base[0], a.x, u), lerp(base[1], a.y, u)];
    c.save();
    c.globalAlpha = alpha;
    c.strokeStyle = hot ? ARROW : TAG.ink; c.fillStyle = hot ? ARROW : TAG.ink; c.lineWidth = 3; c.lineCap = 'round';
    c.beginPath(); c.moveTo(base[0], base[1]); c.lineTo(tip[0], tip[1]); c.stroke();
    // (the dot: white-ringed so it reads on a dark part as on a pale one)
    if (u >= 1) { c.beginPath(); c.arc(a.x, a.y, 8, 0, Math.PI * 2); c.fill(); c.lineWidth = 2.5; c.strokeStyle = '#FFFFFF'; c.stroke(); }
    c.restore();
    return v > 0 ? chip(c, text, bx[0], (bx[1] + bx[3]) / 2, 'left', face, size, alpha * v, hot) : null;
  }

  /**
   * The share of a screen box the object covers this frame: every visible part's screen rectangle (its posed box's
   * corners projected) rasterised into 24 px cells, so a tag can find clear ground beside the object.
   */
  private occupancy(tf: number) {
    const CELL = 24, cols = Math.ceil(W / CELL), rows = Math.ceil(H / CELL), grid = new Uint8Array(cols * rows);
    for (const b of this.built) {
      if (b.p.name === REST && this.p.rest === 'hide') continue;
      // (a tag over clear glass reads as on clear ground: only the solid parts are the object it keeps off)
      if (b.p.glass || b.p.finish === 'glass' || this.gone(b, tf)) continue;
      const bx = b.box.clone().translate(b.obj.position.clone().sub(b.home)), pts: [number, number][] = [];
      for (const x of [bx.min.x, bx.max.x]) for (const y of [bx.min.y, bx.max.y]) for (const z of [bx.min.z, bx.max.z]) {
        const q = this.cut.anchor([x, y, z], tf);
        if (q.front) pts.push([q.x, q.y]);
      }
      if (!pts.length) continue;
      // (the box's outline on screen, its corners' hull: a long part seen slanting covers a band, not its whole rectangle)
      const hull = pts.length >= 3 ? hull2D(pts) : pts, ys = pts.map((q) => q[1]), xs = pts.map((q) => q[0]);
      const inside = (x: number, y: number) => hull.length < 3 || hull.every((a, i) => { const c = hull[(i + 1) % hull.length]!; return (c[0] - a[0]) * (y - a[1]) - (c[1] - a[1]) * (x - a[0]) >= -CELL * Math.hypot(c[0] - a[0], c[1] - a[1]) * 0.5; });
      for (let r = Math.max(0, Math.floor(Math.min(...ys) / CELL)); r <= Math.min(rows - 1, Math.floor(Math.max(...ys) / CELL)); r++) for (let k = Math.max(0, Math.floor(Math.min(...xs) / CELL)); k <= Math.min(cols - 1, Math.floor(Math.max(...xs) / CELL)); k++) if (inside((k + 0.5) * CELL, (r + 0.5) * CELL)) grid[r * cols + k] = 1;
    }
    return (box: [number, number, number, number]) => {
      let n = 0, hit = 0;
      for (let r = Math.max(0, Math.floor(box[1] / CELL)); r <= Math.min(rows - 1, Math.floor(box[3] / CELL)); r++) for (let k = Math.max(0, Math.floor(box[0] / CELL)); k <= Math.min(cols - 1, Math.floor(box[2] / CELL)); k++) { n++; hit += grid[r * cols + k]!; }
      return n ? hit / n : 0;
    };
  }

  /** A dimension across a part (a to b on screen): extension ticks, two arrowheads, the size in a block beside. */
  private dimension(c: CanvasRenderingContext2D, a: [number, number], b: [number, number], text: string, k: number, boxes: [number, number, number, number][], tags: [number, number, number, number][] = [], reach: [number, number] = [0, 0]) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    // (a size across a few pixels measures nothing the eye can find: no line, no number)
    if (L < 90) return false;
    // (the line set off the part by 46 px, square to it, on the side away from the frame's middle; on the other side
    // where that one runs through a tag, and left out where both do: a size is never drawn across a name)
    const nx = -dy / L, ny = dx / L, away = (a[0] + b[0]) / 2 + nx * 10 < W / 2 ? (nx < 0 ? 1 : -1) : (nx > 0 ? 1 : -1);
    // (set off past the part's own reach on that side: beside it, never across it)
    // (or as far as the frame leaves room for: a box's corners reach wider than the part's own outline)
    const room = (sg: number) => Math.min(...[a, b].map((p) => Math.min(...([[nx * sg, 30, W - 30, p[0]], [ny * sg, SAFE.top, READ_FOOT, p[1]]] as const).map(([d, lo, hi, v]) => (d > 1e-6 ? (hi - v) / d : d < -1e-6 ? (lo - v) / d : Infinity)))));
    const offOf = (sg: number) => Math.max(46, (sg > 0 ? reach[1] : -reach[0]) + 46) * sg;
    // (a side with no room past the part is no side: a measure squeezed back over the part reads as a line across the art)
    const clear = (sg: number) => { const o = offOf(sg); return Math.abs(o) <= room(sg) - 10 && !tags.some((q) => crosses([a[0] + nx * o, a[1] + ny * o, b[0] + nx * o, b[1] + ny * o], q, 8)); };
    const sgn = clear(away) ? away : clear(-away) ? -away : 0;
    if (!sgn) return false;
    const off = offOf(sgn);
    const A: [number, number] = [a[0] + nx * off, a[1] + ny * off], B: [number, number] = [b[0] + nx * off, b[1] + ny * off];
    // (a size whose line runs off the frame measures nothing the viewer sees: left out, never a stray number; the line
    // may run down past the captions' band, its number stays above it)
    if ([A, B].some(([x, y]) => x < 0 || x > W || y < SAFE.top || y > READ_FOOT)) return false;
    // (its size beside the line's middle, moved along the line off any tag by a row at most: a number that cannot
    // sit on its line is left out with the line, never set adrift)
    const mx = (A[0] + B[0]) / 2 + nx * sgn * 28, my = (A[1] + B[1]) / 2 + ny * sgn * 28, right = nx * off >= 0;
    const face = F.grotesk(100, 700), w = layout(text, face, 44 * TK).width + 48 * TK, x = clamp(mx, SAFE.left, SAFE.right), x0 = clamp(right ? x : x - w, SAFE.left, Math.max(SAFE.left, SAFE.right - w));
    const free = (y: number) => ![...boxes, ...tags].some((q) => q[0] < x0 + w && q[2] > x0 && q[1] < y + 40 * TK && q[3] > y - 40 * TK);
    const y = [0, -1, 1].map((j) => my + j * 84 * TK).filter((v) => v >= SAFE.top + 80 && v <= READ_FOOT - 40 * TK).find(free);
    if (y === undefined) return false;
    c.save();
    c.globalAlpha = k; c.strokeStyle = TAG.ink; c.fillStyle = TAG.ink; c.lineWidth = 3;
    for (const [p, q] of [[a, A], [b, B]] as const) { c.beginPath(); c.moveTo(p[0] + nx * (off - sgn * 34), p[1] + ny * (off - sgn * 34)); c.lineTo(q[0] + nx * sgn * 12, q[1] + ny * sgn * 12); c.stroke(); }
    c.beginPath(); c.moveTo(A[0], A[1]); c.lineTo(B[0], B[1]); c.stroke();
    const head = (p: [number, number], ux: number, uy: number) => { c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(p[0] - ux * 20 + uy * 9, p[1] - uy * 20 - ux * 9); c.lineTo(p[0] - ux * 20 - uy * 9, p[1] - uy * 20 + ux * 9); c.closePath(); c.fill(); };
    head(B, dx / L, dy / L); head(A, -dx / L, -dy / L);
    c.restore();
    const box = chip(c, text, x, y, right ? 'left' : 'right', face, 44 * TK, k, false);
    if (box) boxes.push(box);
    return true;
  }

  /**
   * A size whose line has no room beside the part, drawn on it as a drafter does in a tight spot: the line across the
   * part between its measured ends (a to b), a bar square to it at each end and an arrowhead into each, over a white
   * under-stroke so it reads on any surface, its size in a block just off the line's middle, clear of every word and
   * arrow (never a leader to a dot: a number on a leader measures nothing). Nothing when the block has no clear place.
   */
  private inside(c: CanvasRenderingContext2D, a: [number, number], b: [number, number], text: string, k: number, boxes: [number, number, number, number][], keep: [number, number, number, number][]) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    if (L < 90) return;
    const ux = dx / L, uy = dy / L, nx = -uy, ny = ux, face = F.grotesk(100, 700), w = layout(text, face, 44 * TK).width + 48 * TK, h = 72 * TK;
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, avoid = [...boxes, ...keep];
    // (its block off the line's middle on either side, or slid along it, the first place clear of every word and arrow)
    // (further off, a fine line runs from the block to the dimension line's middle, as a drafter's note does)
    let pick: [number, number, number, number] | null = null, off = 0;
    for (const out of [22, 90, 170]) for (const along of [0, -0.25, 0.25, -0.45, 0.45]) for (const sg of [1, -1]) {
      if (pick) break;
      const px = mx + dx * along + nx * sg * (h / 2 + out), py = my + dy * along + ny * sg * (h / 2 + out);
      const x0 = clamp(px - w / 2, SAFE.left, SAFE.right - w), y0 = clamp(py - h / 2, this.titleFoot + 20, READ_FOOT - 20 - h), bx: [number, number, number, number] = [x0, y0, x0 + w, y0 + h];
      if (!avoid.some((q) => q[0] < bx[2] + 10 && q[2] > bx[0] - 10 && q[1] < bx[3] + 10 && q[3] > bx[1] - 10)) { pick = bx; off = out; }
    }
    if (!pick) return;
    c.save();
    c.globalAlpha = k; c.lineCap = 'round';
    const head = (p: [number, number], vx: number, vy: number) => { c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(p[0] - vx * 20 + vy * 9, p[1] - vy * 20 - vx * 9); c.lineTo(p[0] - vx * 20 - vy * 9, p[1] - vy * 20 + vx * 9); c.closePath(); c.fill(); };
    for (const [color, width] of [['rgba(255,255,255,0.9)', 8], [TAG.ink, 3]] as const) {
      c.strokeStyle = color; c.fillStyle = color; c.lineWidth = width;
      c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]);
      for (const p of [a, b]) { c.moveTo(p[0] - nx * 16, p[1] - ny * 16); c.lineTo(p[0] + nx * 16, p[1] + ny * 16); }
      c.stroke();
      if (width === 3) { head(b, ux, uy); head(a, -ux, -uy); }
      if (off > 22) { c.beginPath(); c.moveTo(clamp(mx, pick[0], pick[2]), clamp(my, pick[1], pick[3])); c.lineTo(mx, my); c.lineWidth = width === 3 ? 2 : 6; c.stroke(); }
    }
    c.restore();
    const box = chip(c, text, pick[0], (pick[1] + pick[3]) / 2, 'left', face, 44 * TK, k, false);
    if (box) boxes.push(box);
  }
}

/** Points every `step` px along a screen path, its ends included. */
export function dense(path: [number, number][], step = 24): [number, number][] {
  const out: [number, number][] = path.length ? [path[0]!] : [];
  for (let k = 1; k < path.length; k++) {
    const [x0, y0] = path[k - 1]!, [x1, y1] = path[k]!, n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let i = 1; i <= n; i++) out.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  }
  return out;
}

/** Each copy's own box in world space (an instanced part's). */
function copyBoxes(m: THREE.InstancedMesh): THREE.Box3[] {
  m.geometry.computeBoundingBox();
  m.updateMatrixWorld(true);
  const I = new THREE.Matrix4();
  return Array.from({ length: m.count }, (_, j) => { m.getMatrixAt(j, I); return m.geometry.boundingBox!.clone().applyMatrix4(I).applyMatrix4(m.matrixWorld); });
}

/** The copy whose centre stands nearest the frame's middle through `cam` (in front of it), as a world box. @internal */
export function nearestCopy(m: THREE.InstancedMesh, cam: THREE.Camera): THREE.Box3 | null {
  let best: THREE.Box3 | null = null, most = Infinity;
  for (const b of copyBoxes(m)) {
    const p = b.getCenter(new THREE.Vector3()).project(cam), d = p.x * p.x + p.y * p.y;
    if (p.z < 1 && d < most) { most = d; best = b; }
  }
  return best;
}

/** Where a ray (unit `dir`) is inside a box: its entry and exit distances (entry > exit when it misses). */
function slab(o: THREE.Vector3, dir: THREE.Vector3, b: THREE.Box3): [number, number] {
  let t0 = -Infinity, t1 = Infinity;
  for (const k of ['x', 'y', 'z'] as const) {
    if (Math.abs(dir[k]) < 1e-12) { if (o[k] < b.min[k] || o[k] > b.max[k]) return [1, 0]; continue; }
    const a = (b.min[k] - o[k]) / dir[k], c = (b.max[k] - o[k]) / dir[k];
    t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c));
  }
  return [t0, t1];
}

/** Whether the segment [x0, y0, x1, y1] passes through the box (grown by `pad` px each way): Liang-Barsky clipping. */
export function crosses([x0, y0, x1, y1]: [number, number, number, number], bx: [number, number, number, number], pad = 0) {
  const dx = x1 - x0, dy = y1 - y0;
  let lo = 0, hi = 1;
  for (const [p, q] of [[-dx, x0 - (bx[0] - pad)], [dx, bx[2] + pad - x0], [-dy, y0 - (bx[1] - pad)], [dy, bx[3] + pad - y0]] as const) {
    if (p === 0) { if (q < 0) return false; continue; }
    const r = q / p;
    if (p < 0) lo = Math.max(lo, r); else hi = Math.min(hi, r);
    if (lo > hi) return false;
  }
  return true;
}

/**
 * The title's card: its words in at most 2 lines, their size and the card's size. A tall frame's card is 700 px wide at most (two
 * lines at the width of the phone); a wide frame's is one line across the top where it fits (down to the smallest label that reads),
 * so the hero's room starts right under it.
 */
function titleCard(text: string) {
  const face = F.grotesk(100, 800), wide = W > H, words = text.split(' ');
  const pad0 = wide ? 0.45 * 44 * TK : 0, room = wide ? SAFE.right - SAFE.left - 2 * pad0 : 700 * TK, least = wide ? MIN_LABEL : 30 * TK;
  const wrap = (size: number) => {
    const lines: string[] = [];
    for (const w of words) { const last = lines[lines.length - 1]; if (last !== undefined && layout(`${last} ${w}`, face, size).width <= room) lines[lines.length - 1] = `${last} ${w}`; else lines.push(w); }
    return lines;
  };
  let size = (wide ? 44 : 50) * TK, lines = wrap(size);
  const fits = () => lines.length <= (wide ? 1 : 2) && lines.every((l) => layout(l, face, size).width <= room);
  while (size > least && !fits()) { size -= 2; lines = wrap(size); }
  lines = lines.slice(0, 2);
  const pad = size * 0.45, lh = size * 1.12;
  return { face, lines, size, pad, lh, w: Math.max(...lines.map((l) => layout(l, face, size).width)) + pad * 2, h: lines.length * lh + pad * 1.2 };
}

/** The tags' colours: near-black blocks and leaders, white type. */
const TAG = { ink: '#111113', type: '#FFFFFF' } as const;
/** Where a two-line title's card ends, with a margin: the wide view's object starts below it. */
const TITLE_FOOT = 430 * K;
/** The most parts named at once: more and the tags crowd the object. */
const TAGS = 4;
/** The strobe's copies' opacities, the furthest back first. */
const TRAIL = [0.14, 0.3];

/** A block of white type on near-black (or the accent): its outer edge at x on the side `from` grows from, centred on y. */
function chip(c: CanvasRenderingContext2D, text: string, x: number, y: number, from: 'left' | 'right', face: string, size: number, alpha: number, hot: boolean): [number, number, number, number] | null {
  if (alpha <= 0) return null;
  // (kept whole inside the safe columns, however near the edge its leader ends)
  const pad = size * 0.55, w = layout(text, face, size).width + pad * 2, h = size * 1.62, x0 = clamp(from === 'left' ? x : x - w, SAFE.left, Math.max(SAFE.left, SAFE.right - w));
  c.save();
  c.globalAlpha = alpha;
  c.fillStyle = hot ? ARROW : TAG.ink;
  c.beginPath(); c.roundRect(x0, y - h / 2, w, h, 4); c.fill();
  c.font = font(face, size); c.textBaseline = 'middle'; c.textAlign = 'left'; c.fillStyle = TAG.type;
  c.fillText(text, x0 + pad, y + size * 0.04);
  if (alpha >= 1) markCanvas(c, { text, box: [x0 + pad, y - size * 0.5, x0 + w - pad, y + size * 0.5], color: [1, 1, 1], family: face, kind: 'label', size });
  c.restore();
  return [x0, y - h / 2, x0 + w, y + h / 2];
}

/**
 * A broad flat arrow along a screen path, drawn on to share u of its length: its shaft `shaft` px wide, its head
 * `head` px long and `headWide` px wide. Returns the outline's points (none for a path too short to hold a head).
 * @internal
 */
export function arrowOutline(path: [number, number][], u: number, o: { shaft: number; head: number; headWide: number }): [number, number][] {
  const L: number[] = [0];
  for (let k = 1; k < path.length; k++) L.push(L[k - 1]! + Math.hypot(path[k]![0] - path[k - 1]![0], path[k]![1] - path[k - 1]![1]));
  const total = L[L.length - 1]! * clamp(u);
  if (path.length < 2 || total < o.head * 0.6) return [];
  // (a point and its heading at a length along the path)
  const at = (s: number): [number, number, number] => {
    let k = 1; while (k < L.length - 1 && L[k]! < s) k++;
    const p = path[k - 1]!, q = path[k]!, f = clamp((s - L[k - 1]!) / Math.max(1e-6, L[k]! - L[k - 1]!));
    return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, Math.atan2(q[1] - p[1], q[0] - p[0])];
  };
  const headLen = Math.min(o.head, total * 0.6), base = total - headLen, n = Math.max(2, Math.ceil(base / 12));
  const left: [number, number][] = [], right: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const [x, y, ang] = at((base * i) / n), nx = -Math.sin(ang), ny = Math.cos(ang), hw = o.shaft / 2;
    left.push([x + nx * hw, y + ny * hw]); right.push([x - nx * hw, y - ny * hw]);
  }
  const [bx, by, ba] = at(base), tip = at(total), nx = -Math.sin(ba), ny = Math.cos(ba), hw = o.headWide / 2;
  return [...left, [bx + nx * hw, by + ny * hw], [tip[0], tip[1]], [bx - nx * hw, by - ny * hw], ...right.reverse()];
}

/** A surface's own detail, printed on its part in its own space at a true size: what makes a slab read as a board, a comb, a grille. */
export type ModelDetail = 'cells' | 'traces' | 'grain' | 'ribs' | 'knurl' | 'mesh' | 'print' | 'brushed';
const DETAILS: Record<ModelDetail, number> = { cells: 0.75, traces: 0.8, grain: 0.35, ribs: 0.45, knurl: 0.5, mesh: 0.7, print: 0.55, brushed: 0.18 };

const detailTex = new Map<ModelDetail, THREE.CanvasTexture>();
/**
 * One tileable 256 px pattern for a detail, mid-grey where the surface is as it is, darker where it is cut or printed
 * into, lighter where it stands proud (a board's traces and pads): made once, kept for the film.
 */
function detailTexture(kind: ModelDetail) {
  const hit = detailTex.get(kind);
  if (hit) return hit;
  const N = 256, cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const c = cv.getContext('2d')!;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  c.fillStyle = 'rgb(128,128,128)'; c.fillRect(0, 0, N, N);
  c.lineCap = 'round';
  const line = (x0: number, y0: number, x1: number, y1: number, w: number, v: number) => { c.strokeStyle = `rgb(${v},${v},${v})`; c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); };
  if (kind === 'cells') {
    // hexagons, 4 across a tile (a comb, a cell array, a grille): dark walls round slightly lighter cells
    const r = N / 8, h = r * Math.sqrt(3);
    for (let row = -1; row <= N / h + 1; row++) for (let col = -1; col <= 5; col++) {
      const cx = col * r * 3 + (row % 2 ? r * 1.5 : 0), cy = row * (h / 2);
      c.beginPath();
      for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI * 2; c.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92); }
      c.fillStyle = 'rgb(150,150,150)'; c.fill(); c.strokeStyle = 'rgb(30,30,30)'; c.lineWidth = 7; c.stroke();
    }
  } else if (kind === 'traces') {
    // a board's copper: runs on a 16 px grid turning at right angles, a pad at each end, a few vias
    for (let i = 0; i < 14; i++) {
      let x = Math.round(rnd() * 16) * 16, y = Math.round(rnd() * 16) * 16;
      c.fillStyle = 'rgb(225,225,225)'; c.fillRect(x - 9, y - 9, 18, 18);
      for (let k = 0; k < 3; k++) {
        const horiz = rnd() < 0.5, d = (Math.round(rnd() * 6) - 3) * 16, nx = horiz ? x + d : x, ny = horiz ? y : y + d;
        for (const [ox, oy] of [[0, 0], [N, 0], [-N, 0], [0, N], [0, -N]] as const) line(x + ox, y + oy, nx + ox, ny + oy, 8, 210);
        x = nx; y = ny;
      }
      c.fillStyle = 'rgb(235,235,235)'; c.beginPath(); c.arc(x, y, 9, 0, Math.PI * 2); c.fill();
      c.fillStyle = 'rgb(40,40,40)'; c.beginPath(); c.arc(x, y, 4, 0, Math.PI * 2); c.fill();
    }
  } else if (kind === 'grain') {
    for (let i = 0; i < 40; i++) {
      const y0 = (i / 40) * N, v = 95 + Math.round(rnd() * 25), a = 2 + rnd() * 4, f = 1 + Math.floor(rnd() * 2);
      c.strokeStyle = `rgb(${v},${v},${v})`; c.lineWidth = 1 + rnd() * 2; c.beginPath();
      for (let x = 0; x <= N; x += 8) c.lineTo(x, y0 + Math.sin((x / N) * Math.PI * 2 * f + i) * a);
      c.stroke();
    }
  } else if (kind === 'ribs') {
    for (let x = 0; x < N; x += 32) { line(x + 4, 0, x + 4, N, 6, 60); line(x + 12, 0, x + 12, N, 4, 190); }
  } else if (kind === 'knurl') {
    for (let i = -N; i < N * 2; i += 21) { line(i, 0, i + N, N, 4, 50); line(i, N, i + N, 0, 4, 50); }
  } else if (kind === 'mesh') {
    for (let y = 16; y < N; y += 32) for (let x = (y / 32) % 2 ? 0 : 16; x <= N; x += 32) { c.fillStyle = 'rgb(25,25,25)'; c.beginPath(); c.arc(x, y, 9, 0, Math.PI * 2); c.fill(); }
  } else if (kind === 'print') {
    // rows of words: a printed face, a label, a note, a screen of type
    for (let y = 14; y < N; y += 22) { let x = 10; while (x < N - 12) { const w = 8 + rnd() * 34; line(x, y, Math.min(N - 10, x + w), y, 7, 55); x += w + 10; } }
  } else {
    for (let i = 0; i < 260; i++) { const y = rnd() * N, v = 110 + Math.round(rnd() * 40); line(0, y, N, y, 1, v); }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  // (its finest features across one repeat: printDetail fades a pattern out before they shrink under a few pixels)
  tex.userData.features = { cells: 8, traces: 16, grain: 40, ribs: 8, knurl: 12, mesh: 8, print: 12, brushed: 128 }[kind];
  detailTex.set(kind, tex);
  return tex;
}

/**
 * Where a dial's numbers stand (radians, canvas: 0 at 3 o'clock, clockwise): a gauge's rising scale (950 960 ... 1050,
 * 0 1 2 3 4 5 6) sweeps 270 degrees from lower left over the top to lower right, its ends apart; a register's 0-9, a
 * clock's or a ring of words goes all the way round, the first at the top.
 * @internal
 */
export function dialSweep(nums: string[]): { start: number; step: number; steps: number } {
  const v = nums.map(Number), n = nums.length;
  const rising = n >= 3 && v.every(Number.isFinite) && v.every((x, i) => !i || x > v[i - 1]!);
  const register = n === 10 && v.every((x, i) => x === i);
  if (rising && !register) return { start: (Math.PI * 3) / 4, step: (Math.PI * 1.5) / (n - 1), steps: n - 1 };
  return { start: -Math.PI / 2, step: (Math.PI * 2) / Math.max(1, n), steps: n };
}

const dialTex = new Map<string, THREE.CanvasTexture>();
/**
 * A dial's face (a meter's register, a gauge, a lock's ring, a clock): a ring at its rim, five ticks a step with the
 * step's own longer, and its numbers (the part's `text` split at spaces, '0 1 2 3 4 5 6 7 8 9' by default) upright
 * inside them, in dark ink on mid-grey (the face keeps its own colour), set once per text.
 */
function dialTexture(text: string) {
  const key = text.trim() || '0 1 2 3 4 5 6 7 8 9', hit = dialTex.get(key);
  if (hit) return hit;
  const N = 1024, cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const c = cv.getContext('2d')!, nums = key.split(/\s+/).slice(0, 60), R = N * 0.47, { start, step, steps } = dialSweep(nums);
  c.fillStyle = 'rgb(128,128,128)'; c.fillRect(0, 0, N, N);
  c.strokeStyle = c.fillStyle = 'rgb(28,28,28)'; c.lineCap = 'butt';
  c.lineWidth = 14; c.beginPath(); c.arc(N / 2, N / 2, R, 0, Math.PI * 2); c.stroke();
  for (let i = 0; i <= steps * 5; i++) {
    const a = start + (i / 5) * step, major = i % 5 === 0, l = major ? N * 0.075 : N * 0.035;
    c.lineWidth = major ? 12 : 5; c.beginPath(); c.moveTo(N / 2 + Math.cos(a) * R, N / 2 + Math.sin(a) * R); c.lineTo(N / 2 + Math.cos(a) * (R - l), N / 2 + Math.sin(a) * (R - l)); c.stroke();
  }
  // (each number as large as keeps it clear of its neighbours: its box's diagonal under 85% of the gap between centres)
  const face = F.grotesk(100, 700);
  c.font = font(face, 100);
  const wide = Math.max(...nums.map((t) => c.measureText(t).width)) / 100, diag = Math.hypot(wide, 0.75);
  let size = N * 0.12, rr = R;
  for (let k = 0; k < 4; k++) { rr = R - N * 0.075 - (diag * size) / 2 - N * 0.015; size = Math.min(N * 0.12, (0.85 * 2 * rr * Math.sin(Math.min(Math.PI / 2, step / 2))) / diag); }
  c.font = font(face, size); c.textAlign = 'center'; c.textBaseline = 'middle';
  nums.forEach((t, i) => { const a = start + i * step; c.fillText(t, N / 2 + Math.cos(a) * rr, N / 2 + Math.sin(a) * rr); });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  tex.userData.features = Math.max(24, N / size);
  dialTex.set(key, tex);
  return tex;
}

const textTex = new Map<string, THREE.CanvasTexture>();
/**
 * A part's own words as a detail: mid-grey with the words in dark letters as large as fill the square (wrapped to
 * as many lines as fill it best, a short marking one big line, an inscription rows of it), set once per text.
 */
function textTexture(text: string) {
  const hit = textTex.get(text);
  if (hit) return hit;
  const N = 512, cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const c = cv.getContext('2d')!, face = F.grotesk(100, 700), room = N * 0.88, words = text.split(/\s+/);
  c.fillStyle = 'rgb(128,128,128)'; c.fillRect(0, 0, N, N);
  const wrap = (size: number) => {
    c.font = font(face, size);
    const lines: string[] = [];
    for (const w of words) { const last = lines[lines.length - 1]; if (last !== undefined && c.measureText(`${last} ${w}`).width <= room) lines[lines.length - 1] = `${last} ${w}`; else lines.push(w); }
    return lines;
  };
  let size = 220, lines = wrap(size);
  while (size > 14 && (lines.length * size * 1.15 > room || lines.some((l) => c.measureText(l).width > room))) { size -= 4; lines = wrap(size); }
  c.fillStyle = 'rgb(30,30,30)'; c.textAlign = 'center'; c.textBaseline = 'middle';
  lines.forEach((l, i) => c.fillText(l, N / 2, N / 2 + (i - (lines.length - 1) / 2) * size * 1.15));
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  tex.userData.features = N / size;
  textTex.set(text, tex);
  return tex;
}

/**
 * Prints a detail on a lit material in the part's own space (triplanar: each face takes the pattern square to it, at
 * `tile` units a repeat), so a pattern keeps its size on every face and moves with its part: the colour lifts or
 * sinks where the pattern does, and the surface itself stands proud or is cut in with it (its normal bent by the
 * pattern's slope), so a trace, a thread, a carved letter or a knurl catches the key on any colour, dark ones too.
 */
function printDetail(m: THREE.Material, key: string, tex: THREE.Texture, strength: number, tile: number, origin = new THREE.Vector3(), relief = 1, face: THREE.Vector3 | null = null) {
  if (!(m instanceof THREE.MeshStandardMaterial)) return;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.detailTex = { value: tex };
    sh.uniforms.detailTile = { value: tile };
    sh.uniforms.detailStrength = { value: strength };
    sh.uniforms.detailOrigin = { value: origin };
    sh.uniforms.detailRelief = { value: relief };
    sh.uniforms.detailFeatures = { value: tex.userData.features ?? 8 };
    sh.uniforms.detailFace = { value: face ?? new THREE.Vector3() };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDetailP; varying vec3 vDetailN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDetailP = position; vDetailN = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDetailP; varying vec3 vDetailN; uniform sampler2D detailTex; uniform float detailTile, detailStrength, detailFeatures, detailRelief; uniform vec3 detailOrigin, detailFace;')
      .replace('#include <map_fragment>', `#include <map_fragment>
      vec3 dN = normalize(vDetailN), dW = pow(abs(dN), vec3(4.0)); dW /= (dW.x + dW.y + dW.z);
      // (each face reads its pattern the right way round from outside it: words upright on a face, top or side)
      vec3 dQ = (vDetailP - detailOrigin) / detailTile, dS = sign(dN + 1e-4);
      // (a pattern whose features fall under ~3 px on screen fades to plain surface: shrunk further it beats into moire)
      float dKeep = 1.0 - smoothstep(0.15, 0.4, length(fwidth(dQ)) * detailFeatures);
      // (a print with a face is on that face alone)
      if (dot(detailFace, detailFace) > 0.5) dKeep *= smoothstep(0.75, 0.9, abs(dot(dN, detailFace)));
      float dV = 0.5 + dKeep * (-0.5 + texture2D(detailTex, vec2(-dQ.z * dS.x, dQ.y) + 0.5).r * dW.x + texture2D(detailTex, vec2(dQ.x, -dQ.z * dS.y) + 0.5).r * dW.y + texture2D(detailTex, vec2(dQ.x * dS.z, dQ.y) + 0.5).r * dW.z);
      // (a dark surface's pattern lifts toward its light as well as sinking: a print on black still reads)
      diffuseColor.rgb = clamp(diffuseColor.rgb * (1.0 + (dV - 0.5) * 2.0 * detailStrength) + (dV - 0.5) * detailStrength * 0.12, 0.0, 2.0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        // (the pattern as relief a few hundredths of its repeat deep: its slope across the pixel bends the normal, three.js's bump maths)
        vec2 dH = vec2(dFdx(dV), dFdy(dV)) * detailStrength * detailTile * 0.06 * detailRelief;
        vec3 sX = dFdx(-vViewPosition), sY = dFdy(-vViewPosition), r1 = cross(sY, normal), r2 = cross(normal, sX);
        float det = dot(sX, r1) * faceDirection;
        normal = normalize(abs(det) * normal - sign(det) * (dH.x * r1 + dH.y * r2));
      }`);
  };
  m.customProgramCacheKey = () => `detail-${key}`;
  m.needsUpdate = true;
}
