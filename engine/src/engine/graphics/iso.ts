// Isometric solids for 2D plates: a machine drawn as an engineer's figure, many small precise parts,
// each a prism with four side shades, a lighter top, a crease, a bevel and a crisp outline, painted back
// to front. The idea is built as a real object whose working IS the concept (a lock whose pins line up,
// a hopper and a gate); exactly one part is lit in the accent, the part the viewer should watch.
// Geometry is SVG path strings (cached as Path2D: build static parts once), drawn into Canvas2D in
// screen px; every motion is the caller's pure function of film time (moveAlong, a rebuilt needle).
// Tuned for a phone: outlines ~2.75 px, ticks 1.5 px, shade steps >= 6% apart (finer steps vanish in
// compression).
//
// Ported from Anatomy (github.com/wheresryan22/anatomy, MIT, (c) 2026 Ryan): its iso-kit camera and
// solids, with Canvas2D painting, a depth-sorted item list and a tone map from the swatch in place of
// its SVG strings, CSS themes and live page code.
//
//   const P = fitInto(boxCorners(PLATE, -17, 40), [90, 560, 840, 740], { azimuth: 40 });
//   const T = isoTones('ink');
//   const L = new IsoList(P, T);                                  // once (a field), with the static parts:
//   L.solid([0, 0, 0], slabOf(PLATE, -12, 12, P, 8, 1.6), { tone: 'lo' }, { group: 0 });
//   L.keep();                                                     // they stay; then in each frame's drawing:
//   L.clear();                                                    // drops last frame's moving parts
//   L.add([0, 0, 20], (c) => moveAlong(c, P, [0, 0, lift], () => paintSolid(c, PIN, T, { lit: true })));
//   L.paint(c);
import { mix } from '../palette';
import { TYPE, font, layout } from '../type';
import { markCanvas } from '../legible';
import { swatch, typeColor, type Surface } from './swatch';
import { spring } from '../motion';
import { logEnter } from '../motionlog';

export type Flat = [number, number];
export type Point3 = [number, number, number];
export type Plane = [number, number];

export interface Projection {
  /** Screen px of the world origin. */
  origin: Flat;
  /** Screen px per world unit (times the kit's sqrt(1.6) unit). */
  scale: number;
  /** Degrees about z (default 45; 35-60 turns the face that carries the mechanism to the viewer). */
  azimuth?: number;
  /** Degrees up (default 30; higher looks into something open). */
  elevation?: number;
}

/** A rounded rectangle on the floor: x, y its near-origin corner, w along x, d along y, r its corner radius. */
export interface Plan { x: number; y: number; w: number; d: number; r: number }

/** A world box: its lowest and highest corners. */
export interface Bounds { lo: Point3; hi: Point3 }

/** A solid's paths (SVG d strings), painted in this order by paintSolid, and the world box it fills (the painter's order). */
export interface SolidPaths {
  fill: string;
  shades: string[];
  top: string;
  crease: string;
  bevel?: string;
  outline: string;
  box?: Bounds;
}

/** Line tones by role: hi the subject, mid the structure, lo the base, faint grooves and seams. */
export type Tone = 'hi' | 'mid' | 'lo' | 'faint';
/** A line may also be 'lit': the accent. */
export type LineTone = Tone | 'lit';

export interface Ticks { minor: string; major: string }

const AZIMUTH = 45;
const ELEVATION = 30;
/** @internal */
export const SHADES = 4;

const RAD = Math.PI / 180;
const UNIT = Math.sqrt(1.6);

// ---- camera ----

/** The camera's sines and cosines and its screen px per world unit. @internal */
export function cameraOf({ scale, azimuth = AZIMUTH, elevation = ELEVATION }: Projection) {
  const a = azimuth * RAD, e = elevation * RAD;
  return { sinA: Math.sin(a), cosA: Math.cos(a), sinE: Math.sin(e), cosE: Math.cos(e), k: scale * UNIT };
}

/** World [x, y, z] (z up) to screen px. */
export function iso([x, y, z]: Point3, P: Projection): Flat {
  const { sinA, cosA, sinE, cosE, k } = cameraOf(P);
  return [P.origin[0] + (x * sinA - y * cosA) * k, P.origin[1] + ((x * cosA + y * sinA) * sinE - z * cosE) * k];
}

/** The floor direction pointing at the viewer: faces whose normal points this way are seen. */
function towardViewer(P: Projection): Plane {
  const { sinA, cosA } = cameraOf(P);
  return [cosA, sinA];
}

/** Larger is nearer the viewer: paint in ascending order. */
export function depthOf([x, y, z]: Point3, P: Projection) {
  const { sinA, cosA, sinE, cosE } = cameraOf(P);
  return (x * cosA + y * sinA) * cosE + z * sinE;
}

/** The screen vector of a world offset (to move a pre-built part: moveAlong). */
function axisVector(P: Projection, [dx, dy, dz]: Point3): Flat {
  const o = iso([0, 0, 0], P), m = iso([dx, dy, dz], P);
  return [m[0] - o[0], m[1] - o[1]];
}

export interface FitOptions {
  /** Margin inside the box (px, default 24). */
  pad?: number;
  /** Space kept free at the top of the box (px). */
  headroom?: number;
  azimuth?: number;
  elevation?: number;
}

/** The screen box [x0, y0, x1, y1] of many points (a loop: spreading tens of thousands into Math.min overflows the stack). @internal */
export function extent(flat: Flat[]): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of flat) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return [x0, y0, x1, y1];
}

/** A projection that centres and fits these points (pass every extreme: boxCorners, the tallest tip) in width x height from (0, 0). @internal */
export function fitProjection(points: Point3[], width: number, height: number, { pad = 24, headroom = 0, azimuth = AZIMUTH, elevation = ELEVATION }: FitOptions = {}): Projection {
  const unit: Projection = { origin: [0, 0], scale: 1, azimuth, elevation };
  const [left, up, right, down] = extent(points.map((p) => iso(p, unit)));
  const scale = Math.min((width - pad * 2) / Math.max(1e-6, right - left), (height - pad * 2 - headroom) / Math.max(1e-6, down - up));
  return {
    origin: [width / 2 - ((left + right) / 2) * scale, headroom + (height - headroom) / 2 - ((up + down) / 2) * scale],
    scale, azimuth, elevation,
  };
}

/** fitProjection into a screen rect [x, y, w, h] (the safe area under a headline). */
export function fitInto(points: Point3[], [x, y, w, h]: [number, number, number, number], o: FitOptions = {}): Projection {
  const P = fitProjection(points, w, h, o);
  return { ...P, origin: [P.origin[0] + x, P.origin[1] + y] };
}

// ---- paths ----

const tenth = (v: number) => {
  const s = (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, '');
  return s === '-0' ? '0' : s;
};

/** Screen points as an SVG d string (to 0.1 px). @internal */
export function pathOf(points: Flat[], closed = false) {
  if (!points.length) return '';
  return points.map(([x, y], i) => `${i ? 'L' : 'M'}${tenth(x)} ${tenth(y)}`).join('') + (closed ? 'Z' : '');
}

const CACHE = new Map<string, Path2D>();
/**
 * A Path2D for a d string, cached: static parts cost one parse for the whole film. (Bounded: a part
 * rebuilt every frame, a needle, a turning plug, must not grow it without end.)
 */
function p2d(d: string) {
  let p = CACHE.get(d);
  if (!p) {
    if (CACHE.size > 6000) CACHE.clear();
    p = new Path2D(d);
    CACHE.set(d, p);
  }
  return p;
}

// ---- plans and rings ----

/** A rounded rectangle's outline as floor points (`steps` points per corner). @internal */
export function roundedPlan({ x, y, w, d, r }: Plan, steps = 8): Plane[] {
  const rad = Math.max(0, Math.min(r, w / 2, d / 2));
  const cs: [number, number, number][] = [[x + w - rad, y + rad, -90], [x + w - rad, y + d - rad, 0], [x + rad, y + d - rad, 90], [x + rad, y + rad, 180]];
  const out: Plane[] = [];
  for (const [cx, cy, a0] of cs) {
    const n = rad > 0 ? steps : 0;
    for (let i = 0; i <= n; i++) {
      const a = (a0 + (n ? (90 * i) / n : 45)) * RAD;
      out.push([cx + rad * Math.cos(a), cy + rad * Math.sin(a)]);
    }
  }
  return out;
}

/** A circle as floor points. */
function circleRing(cx: number, cy: number, r: number, steps = 40): Plane[] {
  return Array.from({ length: steps }, (_, i) => {
    const a = (i / steps) * Math.PI * 2;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as Plane;
  });
}

/** Four floor points inset from a plan's corners (feet, screws). */
export function corners({ x, y, w, d }: Plan, inset = 0): Plane[] {
  return [[x + inset, y + inset], [x + w - inset, y + inset], [x + inset, y + d - inset], [x + w - inset, y + d - inset]];
}

/** A plan's eight box corners from z0 to z1 (for fitProjection). @internal */
export function boxCorners({ x, y, w, d }: Plan, z0: number, z1: number): Point3[] {
  const out: Point3[] = [];
  for (const px of [x, x + w]) for (const py of [y, y + d]) for (const z of [z0, z1]) out.push([px, py, z]);
  return out;
}

function signedArea(pts: Flat[] | Plane[]) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i]!, [bx, by] = pts[(i + 1) % pts.length]!;
    a += ax * by - bx * ay;
  }
  return a / 2;
}

const oriented = (pts: Flat[]) => (signedArea(pts) < 0 ? [...pts].reverse() : pts);

function convexHull(points: Flat[]): Flat[] {
  const s = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (s.length < 3) return s;
  const cross = (o: Flat, a: Flat, b: Flat) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: Flat[] = [], hi: Flat[] = [];
  for (const p of s) { while (lo.length >= 2 && cross(lo[lo.length - 2]!, lo[lo.length - 1]!, p) <= 0) lo.pop(); lo.push(p); }
  for (let i = s.length - 1; i >= 0; i--) { const p = s[i]!; while (hi.length >= 2 && cross(hi[hi.length - 2]!, hi[hi.length - 1]!, p) <= 0) hi.pop(); hi.push(p); }
  return [...lo.slice(0, -1), ...hi.slice(0, -1)];
}

/** Runs of consecutive ring indices whose flag is `want` (each run includes its closing index). */
function runsOf(flags: boolean[], want: boolean) {
  const n = flags.length, runs: number[][] = [];
  const start = flags.findIndex((f, i) => f !== flags[(i + n - 1) % n]);
  if (start < 0) return flags[0] === want ? [Array.from({ length: n + 1 }, (_, i) => i % n)] : [];
  let run: number[] | null = null;
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n;
    if (flags[i] === want) { if (!run) run = [i]; run.push((i + 1) % n); }
    else if (run) { runs.push(run); run = null; }
  }
  if (run) runs.push(run);
  return runs;
}

// ---- solids: prisms, a floor outline extruded straight up ----

/**
 * A floor outline (`ring`) extruded from z by `height`: the fill (a hull, or faces for a concave
 * outline with convex: false), the visible sides bucketed into four shades by how they face the
 * light, the top, the crease where top meets the seen sides, an optional bevel (a highlight inset on
 * the top along the seen edges) and the silhouette.
 */
export function extrude(ring: Plane[], z: number, height: number, P: Projection, o: { convex?: boolean; bevel?: number } = {}): SolidPaths {
  const convex = o.convex ?? true, n = ring.length, ccw = signedArea(ring) > 0;
  const [vx, vy] = towardViewer(P), { sinA, cosA } = cameraOf(P);
  const normals = ring.map(([ax, ay], i) => {
    const [bx, by] = ring[(i + 1) % n]!, dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1;
    return (ccw ? [dy / l, -dx / l] : [-dy / l, dx / l]) as Plane;
  });
  const facing = normals.map(([nx, ny]) => nx * vx + ny * vy > 1e-9);
  const top = ring.map(([x, y]) => iso([x, y, z + height], P)), bot = ring.map(([x, y]) => iso([x, y, z], P));
  const outline: string[] = [], crease: string[] = [];
  for (const run of runsOf(facing, false)) outline.push(pathOf(run.map((i) => top[i]!)));
  for (const run of runsOf(facing, true)) {
    crease.push(pathOf(run.map((i) => top[i]!)));
    if (height > 0) outline.push(pathOf(run.map((i) => bot[i]!)));
  }
  if (height > 0) for (let i = 0; i < n; i++) if (facing[(i + n - 1) % n] !== facing[i]) outline.push(pathOf([top[i]!, bot[i]!]));
  let fill: string;
  if (convex) fill = pathOf(convexHull([...top, ...bot]), true);
  else {
    const parts = [pathOf(oriented(top), true), pathOf(oriented(bot), true)];
    for (let i = 0; i < n; i++) if (facing[i]) { const j = (i + 1) % n; parts.push(pathOf(oriented([top[i]!, top[j]!, bot[j]!, bot[i]!]), true)); }
    fill = parts.join('');
  }
  const buckets: string[][] = Array.from({ length: SHADES }, () => []);
  if (height > 0) {
    // the light comes from the viewer's left: a side turned to it is lighter
    const lx = -sinA, ly = cosA;
    for (let i = 0; i < n; i++) {
      if (!facing[i]) continue;
      const [nx, ny] = normals[i]!, lit = (nx * lx + ny * ly + 1) / 2;
      const s = Math.min(SHADES - 1, Math.max(0, Math.floor(lit * SHADES))), j = (i + 1) % n;
      buckets[s]!.push(pathOf(oriented([top[i]!, top[j]!, bot[j]!, bot[i]!]), true));
    }
  }
  let bevel: string | undefined;
  if (o.bevel && o.bevel > 0) {
    const by = o.bevel;
    const inset = ring.map(([x, y], i) => {
      const [ax, ay] = normals[(i + n - 1) % n]!, [bx, b2] = normals[i]!, mx = ax + bx, my = ay + b2, l = Math.hypot(mx, my) || 1;
      return iso([x - (mx / l) * by, y - (my / l) * by, z + height], P);
    });
    bevel = runsOf(facing, true).map((run) => pathOf([top[run[0]!]!, ...run.slice(1, -1).map((i) => inset[i]!), top[run[run.length - 1]!]!])).join('');
  }
  const xs = ring.map((q) => q[0]), ys = ring.map((q) => q[1]);
  const box: Bounds = { lo: [Math.min(...xs), Math.min(...ys), Math.min(z, z + height)], hi: [Math.max(...xs), Math.max(...ys), Math.max(z, z + height)] };
  return { fill, outline: outline.join(''), crease: crease.join(''), top: pathOf(oriented(top), true), shades: buckets.map((b) => b.join('')), bevel, box };
}

/** A rounded box: `steps` points per corner (2-4 small parts, 8-10 large ones), `bevel` 0.3-1.6 world units. */
export function slabOf(plan: Plan, z: number, h: number, P: Projection, steps = 8, bevel = 0) {
  return extrude(roundedPlan(plan, steps), z, h, P, { convex: true, bevel });
}

/** A round post, puck, foot, knob or pad (16-20 steps small, 56-72 for big discs). */
export function cylinder(cx: number, cy: number, r: number, z: number, h: number, P: Projection, steps = 32, bevel = 0) {
  return extrude(circleRing(cx, cy, r, steps), z, h, P, { convex: true, bevel });
}

/**
 * A prism lying along x (or y): a convex `section` in the (y, z) plane (or (x, z)) extruded from a0 to
 * a1. Bars, a plug, a key's bow, a cam lever: rotate the section's points (turnSection) for a part that
 * turns about that axis, which a screen transform cannot do. The end cap facing the viewer takes the top
 * tone; the sides shade by facing a light from the upper left, so a face turned up reads lighter.
 */
export function extrudeAlong(section: Plane[], a0: number, a1: number, P: Projection, axis: 'x' | 'y' = 'x'): SolidPaths {
  const n = section.length, ccw = signedArea(section) > 0, { sinA, cosA } = cameraOf(P);
  const at = ([u, v]: Plane, a: number): Point3 => (axis === 'x' ? [a, u, v] : [u, a, v]);
  const n3 = (nu: number, nv: number): Point3 => (axis === 'x' ? [0, nu, nv] : [nu, 0, nv]);
  const normals = section.map(([au, av], i) => {
    const [bu, bv] = section[(i + 1) % n]!, du = bu - au, dv = bv - av, l = Math.hypot(du, dv) || 1;
    return (ccw ? [dv / l, -du / l] : [-dv / l, du / l]) as Plane;
  });
  const facing = normals.map(([nu, nv]) => depthOf(n3(nu, nv), P) > 1e-9);
  const capHigh = depthOf(axis === 'x' ? [1, 0, 0] : [0, 1, 0], P) > 0;
  const cap = section.map((s) => iso(at(s, capHigh ? a1 : a0), P)), far = section.map((s) => iso(at(s, capHigh ? a0 : a1), P));
  const L: Point3 = [-sinA * 0.55, cosA * 0.55, 0.83];
  const buckets: string[][] = Array.from({ length: SHADES }, () => []);
  for (let i = 0; i < n; i++) {
    if (!facing[i]) continue;
    const [x, y, z] = n3(...normals[i]!), lit = (x * L[0] + y * L[1] + z * L[2] + 1) / 2;
    const s = Math.min(SHADES - 1, Math.max(0, Math.floor(lit * SHADES))), j = (i + 1) % n;
    buckets[s]!.push(pathOf(oriented([cap[i]!, cap[j]!, far[j]!, far[i]!]), true));
  }
  const hull = pathOf(convexHull([...cap, ...far]), true);
  const pts = section.flatMap((q) => [at(q, a0), at(q, a1)]), ax = (i: number) => pts.map((q) => q[i]!);
  const box: Bounds = { lo: [0, 1, 2].map((i) => Math.min(...ax(i))) as Point3, hi: [0, 1, 2].map((i) => Math.max(...ax(i))) as Point3 };
  return { fill: hull, outline: hull, crease: runsOf(facing, true).map((run) => pathOf(run.map((i) => cap[i]!))).join(''), top: pathOf(oriented(cap), true), shades: buckets.map((b) => b.join('')), box };
}

/** A section's points turned by `angle` (radians) about (cu, cv): a plug, a cam or a key turning about its axis. */
export const turnSection = (section: Plane[], angle: number, [cu, cv]: Plane = [0, 0]): Plane[] =>
  section.map(([u, v]) => [cu + (u - cu) * Math.cos(angle) - (v - cv) * Math.sin(angle), cv + (u - cu) * Math.sin(angle) + (v - cv) * Math.cos(angle)]);

// ---- lines on faces ----

/** A polyline on a horizontal face at z. */
export const onTop = (pts: Plane[], z: number, P: Projection, closed = false) => pathOf(pts.map(([x, y]) => iso([x, y, z], P)), closed);
/** Any 3D segment. */
export const segment = (a: Point3, b: Point3, P: Projection) => pathOf([iso(a, P), iso(b, P)]);
/** A vertical segment at a floor point. */
export const rise = (at: Plane, z0: number, z1: number, P: Projection) => segment([at[0], at[1], z0], [at[0], at[1], z1], P);
/** A circle on a face (screw rings, bezels, seats). */
export const ring = (cx: number, cy: number, r: number, z: number, P: Projection, steps = 40) => onTop(circleRing(cx, cy, r, steps), z, P, true);

// ---- parts library ----

/** Vertical knurl lines on the seen half of a cylinder. */
export function knurl(cx: number, cy: number, r: number, z0: number, z1: number, count: number, P: Projection, inset = 0.4) {
  const [vx, vy] = towardViewer(P), out: string[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2, nx = Math.cos(a), ny = Math.sin(a);
    if (nx * vx + ny * vy < 0.15) continue;
    out.push(segment([cx + r * nx, cy + r * ny, z0 + inset], [cx + r * nx, cy + r * ny, z1 - inset], P));
  }
  return out.join('');
}

/** The seen front half of a horizontal circle on a cylinder's side: seams and bands, ending on its silhouette. */
function sideArc(cx: number, cy: number, r: number, z: number, P: Projection, steps = 24) {
  const [vx, vy] = towardViewer(P), f = Math.atan2(vy, vx), pts: Flat[] = [];
  for (let i = 0; i <= steps; i++) { const a = f - Math.PI / 2 + (i / steps) * Math.PI; pts.push(iso([cx + r * Math.cos(a), cy + r * Math.sin(a), z], P)); }
  return pathOf(pts);
}

/** sideArc for any floor outline: the seen near part of `rg` at height z, ending on the silhouette edges. */
function ringSeam(rg: Plane[], z: number, P: Projection) {
  const n = rg.length, ccw = signedArea(rg) > 0, [vx, vy] = towardViewer(P);
  const facing = rg.map(([ax, ay], i) => {
    const [bx, by] = rg[(i + 1) % n]!, dx = bx - ax, dy = by - ay, nx = ccw ? dy : -dy, ny = ccw ? -dx : dx;
    return nx * vx + ny * vy > 1e-9;
  });
  return runsOf(facing, true).map((run) => pathOf(run.map((i) => iso([rg[i]![0], rg[i]![1], z], P)))).join('');
}

/**
 * A coil spring along x, y or z round `centre` (the other two coordinates): its back and front halves
 * (paint back, the rod or pin, then front). Rebuild it each frame as it compresses (cheap).
 */
export function coil(from: number, to: number, centre: Plane, r: number, turns: number, axis: 'x' | 'y' | 'z', P: Projection, perTurn = 16) {
  const n = Math.max(1, Math.round(turns * perTurn)), back: string[] = [], front: string[] = [];
  let run: Flat[] = [], near: boolean | null = null;
  for (let i = 0; i <= n; i++) {
    const s = i / n, a = s * turns * Math.PI * 2, u = r * Math.cos(a), v = r * Math.sin(a), along = from + (to - from) * s;
    const p: Point3 = axis === 'x' ? [along, centre[0] + u, centre[1] + v] : axis === 'y' ? [centre[0] + u, along, centre[1] + v] : [centre[0] + u, centre[1] + v, along];
    const nrm: Point3 = axis === 'x' ? [0, Math.cos(a), Math.sin(a)] : axis === 'y' ? [Math.cos(a), 0, Math.sin(a)] : [Math.cos(a), Math.sin(a), 0];
    const facing = depthOf(nrm, P) > 0, f = iso(p, P);
    if (near === null) near = facing;
    run.push(f);
    if (facing !== near) { (near ? front : back).push(pathOf(run)); run = [f]; near = facing; }
  }
  if (run.length > 1) (near ? front : back).push(pathOf(run));
  return { back: back.join(''), front: front.join('') };
}

// ---- drawing in a face's own plane ----

/** A 2D affine [a, b, c, d, e, f] (as Canvas2D's transform()). */
export type Affine = [number, number, number, number, number, number];

function axesAt(at: Plane, z: number, P: Projection) {
  const o = iso([at[0], at[1], z], P);
  const along = (p: Point3): Flat => { const q = iso(p, P); return [q[0] - o[0], q[1] - o[1]]; };
  return { o, x: along([at[0] + 1, at[1], z]), y: along([at[0], at[1] + 1, z]), z: along([at[0], at[1], z + 1]) };
}

/** Lays local (u, v) flat on the top face at z (u along x, or along y), one unit a world unit: c.transform(...topMatrix(...)). */
function topMatrix(at: Plane, z: number, P: Projection, along: 'x' | 'y' = 'x'): Affine {
  const { o, x, y } = axesAt(at, z, P);
  return along === 'x' ? [x[0], x[1], y[0], y[1], o[0], o[1]] : [-y[0], -y[1], x[0], x[1], o[0], o[1]];
}

/** Lays local (u, -z) on a vertical face through `at`: 'left' runs along x (a face across y), 'right' along -y. */
function sideMatrix(at: Plane, z: number, P: Projection, face: 'left' | 'right'): Affine {
  const { o, x, y, z: up } = axesAt(at, z, P);
  return face === 'left' ? [x[0], x[1], -up[0], -up[1], o[0], o[1]] : [-y[0], -y[1], -up[0], -up[1], o[0], o[1]];
}

// ---- tones: the swatch's ground, type and accent mixed into the kit's four-tone solids ----

export interface IsoTones {
  on: Surface;
  /** A solid's fill and its four side shades (0 turned from the light) and top, by its line tone. */
  body: (tone: Tone) => { fill: string; shades: string[]; top: string };
  /** The lit part (the one the viewer watches): the same in the accent. */
  lit: { fill: string; shades: string[]; top: string };
  /** Line colours by tone ('lit': the accent; on bone, its dark so it reads). */
  line: Record<LineTone, string>;
  /** The soft shadow under a base or a lifted part. */
  halo: string;
  /** Stroke widths (screen px) in place of the phone defaults: a drawing's outline heavier than its creases and seams. */
  weights?: { edge: number; crease: number; seam: number; tick: number };
}

/**
 * The tones for solids drawn on `on`. On 'ink' (a dark ground) the solids are dark with light lines:
 * base and feet lo, structure mid, subject hi, each a step lighter, sides 6% apart and the top lighter
 * still; on 'bone' the inverse (bone tops, sides darkening away from the light, dark lines); on 'print'
 * as on 'ink', in the plate's channel inks.
 */
export function isoTones(on: Surface = 'ink'): IsoTones {
  const sw = swatch(on), g = sw.ground(1), ty = sw.type(1), ac = sw.accent(1), light = on === 'bone';
  const toward = (k: number) => mix(g, ty, k), warm = (k: number) => mix(g, ac, k);
  const base: Record<Tone, number> = light ? { faint: 0.03, lo: 0.06, mid: 0.04, hi: 0.02 } : { faint: 0.03, lo: 0.04, mid: 0.07, hi: 0.1 };
  const body = (tone: Tone) => {
    const b = base[tone];
    // dark: a side turned to the light is lighter; light: a side turned from it is darker
    return light
      ? { fill: toward(b + 0.06), shades: [0.26, 0.19, 0.12, 0.06].map((d) => toward(b + d)), top: toward(Math.max(0, b - 0.04)) }
      : { fill: toward(b), shades: [0, 0.06, 0.12, 0.18].map((d) => toward(b + d)), top: toward(b + (tone === 'lo' ? 0.17 : tone === 'mid' ? 0.24 : 0.28)) };
  };
  const lit = light
    ? { fill: warm(0.5), shades: [0.92, 0.82, 0.72, 0.62].map(warm), top: warm(0.42) }
    : { fill: warm(0.3), shades: [0.3, 0.4, 0.5, 0.6].map(warm), top: warm(0.8) };
  const line: Record<LineTone, string> = light
    ? { hi: toward(0.92), mid: toward(0.62), lo: toward(0.44), faint: toward(0.26), lit: sw.accentType(1) }
    : { hi: toward(0.96), mid: toward(0.72), lo: toward(0.52), faint: toward(0.34), lit: ac };
  return { on, body, lit, line, halo: light ? mix(g, ty, 0.45) : 'rgba(0,0,0,1)' };
}

// ---- painting ----

/** Stroke widths for a phone (screen px): outlines, creases and seams, ticks. */
const WEIGHT = { edge: 2.75, crease: 1.6, seam: 1.6, tick: 1.5 };

export interface SolidStyle {
  /** The outline's tone and the body's value (default 'hi'). */
  tone?: Tone;
  /** The crease's tone (default 'faint'; 'lo' on a hi part reads cleaner), or 'none'. */
  crease?: Tone | 'none';
  /** The one part the viewer watches: faces in the accent, outline in the accent. */
  lit?: boolean;
  /** No shades or top (an inlay or floor thinner than a unit). */
  flat?: boolean;
  /** Seams and bands under the outline (sideSeam, sideArc), in `innerTone` (default 'faint'). */
  inner?: string;
  innerTone?: LineTone;
  /** Outline width (px, default WEIGHT.edge). */
  width?: number;
}

/**
 * Paints a solid: the fill, the four side shades, the top, crease and bevel, its inner seams, the
 * outline. Each tone sheet is stroked in its own colour too, so abutting faces leave no hairline crack.
 */
export function paintSolid(c: CanvasRenderingContext2D, s: SolidPaths, T: IsoTones, o: SolidStyle = {}) {
  const tone = o.tone ?? 'hi', b = o.lit ? T.lit : T.body(tone);
  c.save();
  c.lineJoin = 'round'; c.lineCap = 'round';
  c.fillStyle = b.fill; c.fill(p2d(s.fill));
  if (!o.flat) {
    c.lineWidth = 1;
    s.shades.forEach((d, i) => { if (!d) return; const p = p2d(d); c.fillStyle = c.strokeStyle = b.shades[i]!; c.fill(p); c.stroke(p); });
    const p = p2d(s.top); c.fillStyle = c.strokeStyle = b.top; c.fill(p); c.stroke(p);
  }
  const crease = o.crease ?? 'faint', Wt = T.weights ?? WEIGHT;
  if (crease !== 'none') {
    c.lineWidth = Wt.crease;
    c.strokeStyle = o.lit ? T.line.lit : T.line[crease];
    if (s.crease) c.stroke(p2d(s.crease));
    if (s.bevel) c.stroke(p2d(s.bevel));
  }
  if (o.inner) { c.lineWidth = Wt.seam; c.strokeStyle = T.line[o.innerTone ?? 'faint']; c.stroke(p2d(o.inner)); }
  c.lineWidth = o.width ?? Wt.edge;
  c.strokeStyle = o.lit ? T.line.lit : T.line[tone];
  c.stroke(p2d(s.outline));
  c.restore();
}

/** Strokes a line (seams, grooves, ticks, a needle) in a tone; `dash` in px. @internal */
export function paintLine(c: CanvasRenderingContext2D, d: string, T: IsoTones, o: { tone?: LineTone; width?: number; dash?: number[]; alpha?: number } = {}) {
  if (!d) return;
  c.save();
  c.lineJoin = 'round'; c.lineCap = 'round';
  c.lineWidth = o.width ?? (T.weights ?? WEIGHT).seam;
  c.strokeStyle = T.line[o.tone ?? 'lo'];
  if (o.alpha !== undefined) c.globalAlpha *= o.alpha;
  if (o.dash) c.setLineDash(o.dash);
  c.stroke(p2d(d));
  c.restore();
}

/** Screws and rivets: dots of radius `size` px in a tone (default mid), or rings round them. */
export function paintDots(c: CanvasRenderingContext2D, pts: (Flat | [number, number, number])[], T: IsoTones, o: { size?: number; tone?: LineTone } = {}) {
  c.save();
  c.fillStyle = T.line[o.tone ?? 'mid'];
  const r = o.size ?? 2.6;
  // (a third number is the dot's opacity: lathe's dotsOf fades a bolt circle toward the limbs)
  const solid = pts.filter((p) => (p[2] ?? 1) >= 1);
  c.beginPath();
  for (const [x, y] of solid) { c.moveTo(x + r, y); c.arc(x, y, r, 0, Math.PI * 2); }
  c.fill();
  for (const p of pts) {
    if ((p[2] ?? 1) >= 1) continue;
    c.globalAlpha = Math.max(0, p[2]!);
    c.beginPath(); c.arc(p[0], p[1], r, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}

/**
 * Text in a face's plane (a counter's digits, one engraved label): `m` from topMatrix / sideMatrix,
 * size in world units, in the label face (`family` for another). Marked for the legibility check when `mark` (default: when it is
 * at least 40 px on screen, i.e. meant to be read).
 */
export function faceText(c: CanvasRenderingContext2D, m: Affine, text: string, T: IsoTones, o: { size?: number; tone?: LineTone; anchor?: 'start' | 'middle' | 'end'; family?: string; mark?: boolean } = {}) {
  const size = o.size ?? 3, fam = o.family ?? TYPE.label, w = layout(text, fam, size).width;
  const x0 = o.anchor === 'middle' ? -w / 2 : o.anchor === 'end' ? -w : 0, col = T.line[o.tone ?? 'mid'];
  c.save();
  c.transform(...m);
  c.font = font(fam, size); c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  c.fillStyle = col;
  c.fillText(text, x0, 0);
  const onScreen = size * Math.hypot(m[2], m[3]);
  if (o.mark ?? onScreen >= 40) markCanvas(c, { text, box: [x0, -size * 0.74, x0 + w, 0], color: typeColor(T.on, col), family: fam, kind: 'label' });
  c.restore();
}

/** Draws `fn` with a pre-built part moved by a world offset (a carriage, a plunger, a pin lifting). */
export function moveAlong(c: CanvasRenderingContext2D, P: Projection, by: Point3, fn: () => void) {
  const [dx, dy] = axisVector(P, by);
  c.save(); c.translate(dx, dy); fn(); c.restore();
}

// ---- pipes, cables and coming apart (Anatomy's tube.mjs and its explode) ----

/** One piece of a pipe or cable from anatomy/tube.js tubePieces: depth-sort it by `mid`. */
export interface TubePiece {
  mid: Point3;
  body: string;
  shine: string;
  shade: string;
  edges: string;
  /** Wide enough on screen for its shine and shade bands. */
  wide: boolean;
  rings?: { d: string; alpha: number }[];
  ringTone?: LineTone;
}

/**
 * Paints one tube piece as Anatomy draws it: the body in the tone's middle shade, a shine band toward
 * the light and a shade band away from it (wide pieces), its rings (a braid, corrugation or wrap) fading
 * toward the limbs, its two edges.
 * @internal
 */
export function paintTube(c: CanvasRenderingContext2D, piece: TubePiece, T: IsoTones, o: { tone?: Tone; lit?: boolean; width?: number } = {}) {
  const tone = o.tone ?? 'hi', b = o.lit ? T.lit : T.body(tone);
  c.save();
  c.lineJoin = 'round'; c.lineCap = 'round';
  c.fillStyle = b.shades[2]!; c.fill(p2d(piece.body));
  if (piece.wide) {
    c.fillStyle = b.top; c.fill(p2d(piece.shine));
    c.fillStyle = b.shades[0]!; c.fill(p2d(piece.shade));
  }
  const Wt = T.weights ?? WEIGHT, a0 = c.globalAlpha;
  c.lineWidth = Wt.tick; c.lineCap = 'butt';
  c.strokeStyle = T.line[piece.ringTone ?? 'lo'];
  for (const r of piece.rings ?? []) { if (r.alpha <= 0) continue; c.globalAlpha = a0 * Math.min(1, r.alpha); c.stroke(p2d(r.d)); }
  c.globalAlpha = a0; c.lineCap = 'round';
  c.lineWidth = o.width ?? Wt.edge;
  c.strokeStyle = o.lit ? T.line.lit : T.line[tone];
  c.stroke(p2d(piece.edges));
  c.restore();
}

/**
 * How far assembly `i` has come apart at t, 0 together to 1 apart: Anatomy's explode as a pure function
 * of time. One spring per assembly, each released `stagger` (35 ms) after the one before it, damped just
 * under critical so the parts settle with a hint of weight (zeta 0.89 at 1.3 Hz: settled in about a
 * second, as the Raptor's stiffness 64 and drag 14.2). Order the assemblies so nothing passes through
 * anything (one whose path points into another leaves first). From `t1` they close in the reverse order
 * (`n` assemblies), the machine folding back from the inside out. Move each assembly by its own vector
 * times this, and depth-sort it at its moved centre.
 */
export function apart(t: number, t0: number, i: number, o: { n?: number; t1?: number; stagger?: number; zeta?: number; freq?: number } = {}) {
  const st = o.stagger ?? 0.035, z = o.zeta ?? 0.89, f = o.freq ?? 1.3;
  // (the motion log, from the first assembly's call: every assembly released, each settled about a second on)
  if (i === 0) {
    const n = o.n ?? 1, spread = Math.max(0, n - 1) * st;
    logEnter('part', 'move', t0, t0 + spread + 1, { n, via: 'apart' });
    if (o.t1 !== undefined) logEnter('part', 'move', o.t1, o.t1 + spread + 1, { n, via: 'close' });
  }
  const out = spring(t - (t0 + i * st), z, f);
  if (o.t1 === undefined || t < o.t1) return out;
  return out * (1 - spring(t - (o.t1 + ((o.n ?? i + 1) - 1 - i) * st), z, f));
}

// ---- painter's order ----

/**
 * Back-to-front keys for solids by their world boxes: where two overlap on screen and one lies wholly past the other
 * along an axis (allowing a 2% interference), it paints after (the viewer looks from +x +y +z), so a gear in front of a
 * big plate is never hidden by the plate's nearer centre; any other pair, and a cycle, goes by depth. The keys stay
 * near each box's depth, so items sorted by their centres interleave.
 */
export function paintKeys(boxes: Bounds[], P: Projection): number[] {
  const n = boxes.length, depth = boxes.map((b) => depthOf([0, 1, 2].map((i) => (b.lo[i]! + b.hi[i]!) / 2) as Point3, P));
  const scr = boxes.map((b) => { const f = [0, 1].flatMap((x) => [0, 1].flatMap((y) => [0, 1].map((z) => iso([x ? b.hi[0] : b.lo[0], y ? b.hi[1] : b.lo[1], z ? b.hi[2] : b.lo[2]], P)))); return [Math.min(...f.map((q) => q[0])), Math.min(...f.map((q) => q[1])), Math.max(...f.map((q) => q[0])), Math.max(...f.map((q) => q[1]))]; });
  const next: number[][] = Array.from({ length: n }, () => []), need = new Array(n).fill(0);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = scr[i]!, b = scr[j]!, A = boxes[i]!, B = boxes[j]!;
    if (a[0]! >= b[2]! || b[0]! >= a[2]! || a[1]! >= b[3]! || b[1]! >= a[3]!) continue;
    for (let x = 0; x < 3; x++) {
      const tol = 0.02 * Math.min(A.hi[x]! - A.lo[x]!, B.hi[x]! - B.lo[x]!);
      if (A.hi[x]! <= B.lo[x]! + tol) { next[i]!.push(j); need[j]++; break; }
      if (B.hi[x]! <= A.lo[x]! + tol) { next[j]!.push(i); need[i]++; break; }
    }
  }
  const keys = new Array<number>(n), done = new Array(n).fill(false);
  let prev = -Infinity;
  for (let m = 0; m < n; m++) {
    let pick = -1;
    for (let i = 0; i < n; i++) if (!done[i] && need[i] === 0 && (pick < 0 || depth[i]! < depth[pick]!)) pick = i;
    if (pick < 0) for (let i = 0; i < n; i++) if (!done[i] && (pick < 0 || depth[i]! < depth[pick]!)) pick = i;
    done[pick] = true;
    keys[pick] = prev = Math.max(depth[pick]!, prev + 1e-3);
    for (const j of next[pick]!) need[j]--;
  }
  return keys;
}

interface Item { group: number; key: number; lift: number; idx: number; box?: Bounds; draw: (c: CanvasRenderingContext2D) => void }

/**
 * Items painted back to front: by group (explicit layers: the base first, then what rests on it, a
 * wrapping part's back half before what it wraps), then, within a group, items with a world box (every
 * solid) by their boxes (paintKeys) and the rest by depthOf(centre), each plus its lift (far first), ties
 * in insertion order. Either make a new list in each frame's drawing (cheap: the paths are cached), or
 * keep one: add the static parts once, keep() them, and clear() before adding each frame's moving parts
 * (a kept list that is never cleared grows every frame and paints every frame's parts at once).
 */
export class IsoList {
  private items: Item[] = [];
  private kept = 0;
  constructor(public P: Projection, public T: IsoTones) {}

  /** The items added so far stay through clear() (the static parts). */
  keep() { this.kept = this.items.length; return this; }

  /** Drops the items added since keep() (every item with `all`, the kept ones too). */
  clear(all = false) {
    if (all) this.kept = 0;
    this.items.length = this.kept;
    return this;
  }

  /** Any drawing at a world point (its centre), with the world box it fills if it has one (a solid: ordered by its box). */
  add(at: Point3, draw: (c: CanvasRenderingContext2D) => void, o: { lift?: number; group?: number; box?: Bounds } = {}) {
    const lift = o.lift ?? 0;
    this.items.push({ group: o.group ?? 0, key: depthOf(at, this.P) + lift, lift, idx: this.items.length, box: o.box, draw });
    return this;
  }

  /** A solid at its centre, moved by `move` (world units) if given. */
  solid(at: Point3, paths: SolidPaths, style: SolidStyle = {}, o: { lift?: number; group?: number; move?: Point3 } = {}) {
    const m = o.move, by = (p: Point3): Point3 => (m ? [p[0] + m[0], p[1] + m[1], p[2] + m[2]] : p);
    const box = paths.box && { lo: by(paths.box.lo), hi: by(paths.box.hi) };
    return this.add(by(at), (c) => (m ? moveAlong(c, this.P, m, () => paintSolid(c, paths, this.T, style)) : paintSolid(c, paths, this.T, style)), { ...o, box });
  }

  /** A line at a world point. */
  line(at: Point3, d: string, style: { tone?: LineTone; width?: number; dash?: number[] } = {}, o: { lift?: number; group?: number } = {}) {
    return this.add(at, (c) => paintLine(c, d, this.T, style), o);
  }

  /** Every piece of a pipe or cable, each at its own depth (its `mid`), moved by `move` if given. */
  tube(pieces: TubePiece[], style: { tone?: Tone; lit?: boolean; width?: number } = {}, o: { lift?: number; group?: number; move?: Point3 } = {}) {
    const m = o.move;
    for (const piece of pieces) {
      const at: Point3 = m ? [piece.mid[0] + m[0], piece.mid[1] + m[1], piece.mid[2] + m[2]] : piece.mid;
      this.add(at, (c) => (m ? moveAlong(c, this.P, m, () => paintTube(c, piece, this.T, style)) : paintTube(c, piece, this.T, style)), o);
    }
    return this;
  }

  get size() { return this.items.length; }

  /** Paints every item in order. */
  paint(c: CanvasRenderingContext2D) {
    const key = new Map<Item, number>();
    for (const g of new Set(this.items.map((it) => it.group))) {
      const boxed = this.items.filter((it) => it.group === g && it.box);
      paintKeys(boxed.map((it) => it.box!), this.P).forEach((k, j) => key.set(boxed[j]!, k + boxed[j]!.lift));
    }
    const keyOf = (it: Item) => key.get(it) ?? it.key;
    const order = [...this.items].sort((a, b) => a.group - b.group || keyOf(a) - keyOf(b) || a.idx - b.idx);
    for (const it of order) { c.save(); it.draw(c); c.restore(); }
  }
}
