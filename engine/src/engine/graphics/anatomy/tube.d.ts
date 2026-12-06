// Types for tube.js (Anatomy's kit/tube.mjs, MIT): pipes and cables along 3D routes. Its reference is
// library/repos/anatomy/references/kit.md, section 11; paintTube (iso.ts) draws a piece, IsoList.tube a route.
import type { Point3, Projection, TubePiece } from '../iso';

/** A route's piece: what paintTube draws, plus its 3D centreline and radii. */
export type Piece = TubePiece & { points: Point3[]; radii: number[]; ends: boolean[]; from: number; to: number };

/**
 * Splits a 3D route (fillet it first) into depth-sortable chunks of at most `maxLength` units: `radius` a
 * number or a function of t (0..1 along it); `gaps` are [from, to] arc-length spans a collar, clamp or valve
 * covers (each side ends flat, capped); `rings` a braid, corrugation or wrap following the cross-section.
 */
export function tubePieces(points3: Point3[], radius: number | ((t: number) => number), P: Projection, o?: {
  maxLength?: number;
  spacing?: number;
  closed?: boolean;
  breaks?: number[];
  gaps?: [number, number][];
  caps?: boolean | [boolean, boolean];
  stripes?: 'auto' | boolean;
  rings?: { pitch?: number; twist?: number; cross?: boolean; fade?: [number, number]; phase?: number; steps?: number; tone?: 'hi' | 'mid' | 'lo' | 'faint' } | null;
}): Piece[];
/** The drawn [from, to] spans of a route of length `total` once `gaps` are taken out. @internal */
export function runsOf(total: number, gaps?: [number, number][]): [number, number][];
/** Arc lengths where a route crosses the disc of a clamp or collar (turn each into a gap). @internal */
export function crossingsOf(points: Point3[], centre: Point3, axis: Point3, radius: number): number[];
