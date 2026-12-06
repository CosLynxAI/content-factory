// Types for lathe.js (Anatomy's kit/lathe.mjs, MIT): round parts on any axis. Its API reference is
// library/repos/anatomy/references/kit.md, section 10; ENGINE.md section 6 says how the engine uses it.
import type { Point3, Flat, Projection, SolidPaths } from '../iso';

/** A frame on an axis: its origin, the unit axis and two unit radial directions (a point is (s, r, angle)). */
export interface Frame { o: Point3; a: Point3; u: Point3; v: Point3 }
/** A profile knot: [s along the axis, r from it] or [s, r, 1] for a smooth knot (no crease, smooth shading). @internal */
export type Knot = number[];
/** A lathe solid: the kit's SolidPaths, `seamless` when it was shaded smoothly. */
export type Turned = SolidPaths & { seamless?: boolean };
/** Options of lathe and the solids built on it. @internal */
export interface LatheOptions {
  steps?: number;
  /** 'auto' (the hull unless the true silhouette is waisted), 'surface', 'hull' or 'facets' (an open shape seen from inside). */
  fill?: 'auto' | 'surface' | 'hull' | 'facets';
  /** [s, r]: a round hole cut into the fill and outline (the end of a tube). */
  hole?: [number, number] | null;
  /** A highlight inset from a closed cap. */
  bevel?: number;
  /** Which end rings keep their outline. */
  rims?: 'all' | 'none' | 'first' | 'last' | 'ends';
  /** 'auto' (smooth when any knot is), false, true, or an analytic curve. */
  smooth?: 'auto' | boolean | { rows?: number; slope?: (s: number) => number; radius?: (s: number) => number };
  waist?: number;
}

/** @internal */
export const dot3: (a: Point3, b: Point3) => number;
/** @internal */
export const add3: (a: Point3, b: Point3) => Point3;
/** @internal */
export const sub3: (a: Point3, b: Point3) => Point3;
/** @internal */
export const mul3: (a: Point3, k: number) => Point3;
/** @internal */
export const len3: (a: Point3) => number;
/** @internal */
export const unit3: (a: Point3) => Point3;
/** @internal */
export const cross3: (a: Point3, b: Point3) => Point3;
/** @internal */
export const lerp3: (a: Point3, b: Point3, t: number) => Point3;
/** The unit direction to the viewer: dot3(p, viewOf(P)) is depthOf(p, P). */
export function viewOf(P: Projection): Point3;
/** The kit's light. @internal */
export function lightOf(P: Projection): Point3;
/** Screen px per world unit. @internal */
export const scaleOf: (P: Projection) => number;
/** @internal */
export function bandOf(score: number): number;
/** @internal */
export const toneOf: (normal: Point3, P: Projection) => number;

/** A frame on axis `a` through `o`, its radial directions chosen for you (pipes, bosses, flanges at any angle). */
export function frameAlong(o: Point3, a: Point3): Frame;
/** A frame with explicit radial directions, so angles mean something (angle 0 along `u`). */
export const frameOf: (o: Point3, a: Point3, u: Point3, v: Point3) => Frame;
/** @internal */
export function pointOf(F: Frame, s: number, r: number, angle: number): Point3;
/** @internal */
export const radialOf: (F: Frame, angle: number) => Point3;
/** @internal */
export const tangentOf: (F: Frame, angle: number) => Point3;
/** The angle in the frame that faces `direction`. @internal */
export const angleToward: (F: Frame, direction: Point3) => number;
/** @internal */
export const hullOf: (points: Flat[]) => Flat[];
/** @internal */
export function runsOf(flags: boolean[]): number[][];
/** A facet count: with `scale` (scaleOf(P)) every facet stays about 3 px long on screen. @internal */
export const stepsFor: (radius: number, least?: number, most?: number, scale?: number) => number;
/** @internal */
export const softOf: (meridian: Knot[]) => boolean;

/** The general solid of revolution of a meridian ([s, r] knots) round the frame's axis. */
export function lathe(meridian: Knot[], F: Frame, P: Projection, o?: LatheOptions): Turned;
/** Only the fill and outline of lathe (a body whose outline is drawn separately). @internal */
export function outlineOf(meridian: Knot[], F: Frame, P: Projection, o?: LatheOptions & { all?: unknown }): { fill: string; outline: string };
/** A turned part: the profile closed to the axis at both ends ([[0, 12], [6, 12], [8, 9, 1], [20, 9]]). */
export function solidOf(profile: Knot[], F: Frame, P: Projection, o?: LatheOptions): Turned;
/** An open band with no caps (prefer bandsOf for a long body cut into pieces). @internal */
export function bandOfProfile(profile: Knot[], F: Frame, P: Projection, o?: LatheOptions): Turned;
/** A short cylinder on the axis from s0 to s1: pucks, flanges, bosses, pins, plugs. */
export const disc: (s0: number, s1: number, r: number, F: Frame, P: Projection, o?: LatheOptions) => Turned;
/** An annulus with thickness: a flange or a collar round something. */
export const ringBand: (s0: number, s1: number, rIn: number, rOut: number, F: Frame, P: Projection, o?: LatheOptions) => Turned;
/** Where a pad of radius `a` leaves a host cylinder of radius R at an angle. @internal */
export const saddleStart: (R: number, a: number, angle: number) => number;
/** A saddle pad from a curved host to a flat face at s1 (seat a flange on a curved body). @internal */
export function saddleOf(F: Frame, a: number, start: number | ((angle: number) => number), s1: number, P: Projection, o?: { steps?: number }): Turned;
/** A prism of a convex [x, y] polygon in the frame's u, v plane, from s0 to s1 along the axis. @internal */
export function prismOf(F: Frame, polygon: Flat[], s0: number, s1: number, P: Projection): Turned;
/** The hull of two circles (a gearbox plate joining a motor to an actuator), for prismOf. @internal */
export function stadium(r0: number, r1: number, offset: number, steps?: number): Flat[];
/** A ball with exact smooth tones (rod ends, tees, knobs). */
export function sphereOf(centre: Point3, r: number, P: Projection, o?: { steps?: number }): Turned;
/** @internal */
export function silhouettePoints(profile: Knot[], F: Frame, P: Projection, o?: { samples?: number; slope?: ((s: number) => number) | null; radius?: ((s: number) => number) | null }): Point3[][];
/** The analytic side edges of a surface of revolution, as one path. @internal */
export const silhouetteOf: (profile: Knot[], F: Frame, P: Projection, o?: { samples?: number; slope?: ((s: number) => number) | null; radius?: ((s: number) => number) | null }) => string;
/** @internal */
export function profileCurve(profile: Knot[], o?: { slope?: ((s: number) => number) | null; radius?: ((s: number) => number) | null }): { s0: number; s1: number; radius: (s: number) => number; slope: (s: number) => number; analytic: boolean };
/** One curved body cut at `cuts` into depth-sortable bands sharing one surface; draw `sidesOf(...).d` as its outline. */
export function bandsOf(profile: Knot[], cuts: number[], F: Frame, P: Projection, o?: { slope?: ((s: number) => number) | null; radius?: ((s: number) => number) | null; steps?: number; rows?: number; rims?: LatheOptions['rims']; fill?: LatheOptions['fill']; samples?: number }): {
  bands: { s0: number; s1: number; profile: Knot[]; paths: Turned; outline: string; seam: string }[];
  sidesOf: (from?: number, to?: number, o?: { ends?: boolean | 'first' | 'last'; count?: number }) => { d: string; points: Point3[][] };
  radius: (s: number) => number;
  slope: (s: number) => number;
  steps: number;
  s0: number;
  s1: number;
};

/** The visible arc of a ring on a round surface (seams, bands, weld lines, a lip): draw it under the outline. */
export function arcOf(F: Frame, s: number, r: number, P: Projection, o?: { slope?: number; steps?: number; least?: number; inward?: boolean; from?: number; to?: number; trim?: number }): string;
/** A full closed circle (a face ring, a bore). */
export function circleOf(F: Frame, s: number, r: number, P: Projection, steps?: number): string;
/** Radial lines on a face (vanes, blades, spokes). */
export function spokesOf(F: Frame, s: number, r0: number, r1: number, count: number, P: Projection, o?: { phase?: number; sweep?: number; from?: number; to?: number }): string;
/** The smoothstep the fades use. @internal */
export const fadeOf: (value: number, range: [number, number]) => number;
/** Visible axial lines along a round surface (knurls, ribs, fins): a path, or with `fade` each rib with its opacity. */
export function ribsOf(F: Frame, s0: number, s1: number, r: number, count: number, P: Projection, o?: { phase?: number; twist?: number; least?: number; r1?: number; seams?: boolean | 'first' | 'last' }): string;
export function ribsOf(F: Frame, s0: number, s1: number, r: number, count: number, P: Projection, o: { phase?: number; twist?: number; least?: number; r1?: number; seams?: boolean | 'first' | 'last'; fade: [number, number] }): { d: string; alpha: number }[];
/** A rod that slides out of a gland at s = from (paths, and the clip that hides what is inside). @internal */
export function rodOut(F: Frame, from: number, to: number, r: number, P: Projection, o?: LatheOptions & { stroke?: number }): { paths: Turned; clip: string; from: number; to: number; stroke: number; reach: number };
/** Screen points of a bolt circle on the visible side ([x, y], or [x, y, opacity] with `fade`): paintDots draws them. */
export function dotsOf(F: Frame, s: number, r: number, count: number, P: Projection, o?: { phase?: number; slope?: number; least?: number; all?: boolean; fade?: [number, number] | null }): (Flat | [number, number, number])[];
/** How much a surface at that angle faces the viewer (positive: seen). @internal */
export function facingOf(F: Frame, angle: number, P: Projection, slope?: number): number;

/** A polyline with every corner rounded (a pipe's route): with P and `tube` each bend grows so it never folds on screen. */
export function fillet(points: Point3[], radius: number, perArc?: number, o?: { P?: Projection | null; tube?: number; margin?: number }): Point3[];
/** @internal */
export function resample(points: Point3[], spacing: number): Point3[];
export function pathLength(points: Point3[]): number;
/** The sub-path between two arc lengths. */
export function cut(points: Point3[], from: number, to: number): Point3[];
/** The point at an arc length along a route (place a flange, a clamp, a moving packet). */
export const pointAlong: (points: Point3[], at: number) => Point3;
/** @internal */
export function tangentAlong(points: Point3[], at: number): Point3;
/** 3D points of a widening spiral (a pump volute: feed tubePieces with a radius function). */
export function spiral(F: Frame, s: number, r0: number, r1: number, a0: number, a1: number, steps?: number): Point3[];
/** 3D points round a ring (a manifold, a harness lane). */
export function arcPoints(F: Frame, s: number, r: number, a0: number, a1: number, steps?: number): Point3[];
