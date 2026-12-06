// The part of rough.js 4.6.6's API graphics/ink.ts uses (its own typings, trimmed): the generator and its op sets.
// 'dots' is left out of fillStyle on purpose: its filler calls Math.random whatever the seed.
export type RoughFill = 'hachure' | 'cross-hatch' | 'zigzag' | 'solid';
export interface RoughOptions {
  maxRandomnessOffset?: number;
  roughness?: number;
  bowing?: number;
  /** Never 0: a seed of 0 makes every call random (rough falls back to Math.random). */
  seed?: number;
  fill?: string;
  fillStyle?: RoughFill;
  fillWeight?: number;
  hachureAngle?: number;
  hachureGap?: number;
  curveFitting?: number;
  curveTightness?: number;
  curveStepCount?: number;
  simplification?: number;
  disableMultiStroke?: boolean;
  disableMultiStrokeFill?: boolean;
  preserveVertices?: boolean;
}
export interface RoughOp { op: 'move' | 'bcurveTo' | 'lineTo'; data: number[] }
export interface RoughOpSet { type: 'path' | 'fillPath' | 'fillSketch'; ops: RoughOp[] }
export interface RoughDrawable { shape: string; sets: RoughOpSet[] }
export interface RoughGenerator {
  line(x1: number, y1: number, x2: number, y2: number, o?: RoughOptions): RoughDrawable;
  rectangle(x: number, y: number, w: number, h: number, o?: RoughOptions): RoughDrawable;
  ellipse(cx: number, cy: number, w: number, h: number, o?: RoughOptions): RoughDrawable;
  linearPath(points: [number, number][], o?: RoughOptions): RoughDrawable;
  polygon(points: [number, number][], o?: RoughOptions): RoughDrawable;
  curve(points: [number, number][], o?: RoughOptions): RoughDrawable;
  path(d: string, o?: RoughOptions): RoughDrawable;
}
declare const rough: { generator(config?: { options?: RoughOptions }): RoughGenerator };
export default rough;
