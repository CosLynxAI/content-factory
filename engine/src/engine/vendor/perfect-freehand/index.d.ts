// perfect-freehand 1.2.3's typings (dist/types), the parts graphics/sketch.ts uses.
export interface StrokeOptions {
  size?: number;
  thinning?: number;
  smoothing?: number;
  streamline?: number;
  easing?: (pressure: number) => number;
  simulatePressure?: boolean;
  start?: { cap?: boolean; taper?: number | boolean; easing?: (distance: number) => number };
  end?: { cap?: boolean; taper?: number | boolean; easing?: (distance: number) => number };
  last?: boolean;
}
/** The outline polygon of a stroke through `points` ([x, y] or [x, y, pressure]). */
export function getStroke(points: number[][], options?: StrokeOptions): number[][];
export default getStroke;
