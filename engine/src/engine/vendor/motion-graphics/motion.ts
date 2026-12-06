// motion-kit's engine (github.com/Barty-Bart/motion-graphics, skills/motion-broll/engine/motion.js), ported to
// TypeScript: its ease, its closed-form spring and its content swap (vis), as Board
// (graphics/board.ts) moves its camera and swaps its cards, tags and steps with them. Every value is a pure
// function of time, as in the original's seek(t).
//
// MIT License
//
// Copyright (c) 2026 Bart
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
/** Ease out cubic. */
export const eo = (x: number) => { x = clamp(x); return 1 - Math.pow(1 - x, 3); };

/** A spring: [angular frequency, damping ratio]. */
export type Spring = readonly [number, number];

/** The closed-form spring step response 0 -> 1 (zero initial velocity) `tau` s after the step. */
export function S(tau: number, w: number, z: number): number {
  if (tau <= 0) return 0;
  if (!isFinite(w)) return 1;
  if (z < 1) { const wd = w * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w * tau) * (Math.cos(wd * tau) + (z * w / wd) * Math.sin(wd * tau)); }
  if (z > 1 + 1e-6) { const q = w * Math.sqrt(z * z - 1), r1 = -z * w + q, r2 = -z * w - q; return 1 - (r2 * Math.exp(r1 * tau) - r1 * Math.exp(r2 * tau)) / (r2 - r1); } // overdamped
  return 1 - Math.exp(-w * tau) * (1 + w * tau);
}
/** motion-kit's camera spring. */
export const CAM: Spring = [7.5, 1];

/** Content swap: the exit blurs out fast; the entry waits, then blurs in (own timings, so they never overlap). */
export function vis(t: number, tin: number | null, tout: number | null, o: { din?: number; lin?: number; lout?: number; blur?: number } = {}) {
  const din = o.din ?? 0.07, lin = o.lin ?? 0.26, lout = o.lout ?? 0.12, bl = o.blur ?? 12;
  const a = tin == null ? 1 : eo((t - tin - din) / lin);
  const b = tout == null ? 0 : eo((t - tout) / lout);
  return { o: a * (1 - b), blur: (1 - a) * bl + b * bl * 0.8, s: (0.94 + 0.06 * a) * (1 - 0.03 * b), a, b };
}
