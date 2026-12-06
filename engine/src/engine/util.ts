import { FPS } from '../format';
// Small math / animation helpers shared by every scene. Everything must be a
// pure function of time (or seeded), so frames render identically on export.
// The motion tokens (EASE, DUR, STAGGER, spring, the physics act, follow, impact, kick and arc, and freezeTime's and rampTime's remapped time: motion.ts) are exported from here too.
export { EASE, WHIP_CUT, DUR, STAGGER, stagger, type StaggerOpts, type StaggerFrom, spring, springV, springTime, hitPulse, drum, act, follow, kick, impact, arc, flight, type FlightKey, freezeTime, rampTime } from './motion';

export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const invLerp = (a: number, b: number, x: number) => (a === b ? 0 : (x - a) / (b - a));
export const remap = (x: number, a: number, b: number, c: number, d: number, clampIt = true) => {
  const t = invLerp(a, b, x);
  return lerp(c, d, clampIt ? clamp(t) : t);
};
/** 0..1 progress of x from a to b, clamped; a zero-length span is a step at a (never NaN). */
const span01 = (x: number, a: number, b: number) => (b === a ? (x < a ? 0 : 1) : clamp((x - a) / (b - a)));
export const smoothstep = (a: number, b: number, x: number) => {
  const t = span01(x, a, b);
  return t * t * (3 - 2 * t);
};
export const smootherstep = (a: number, b: number, x: number) => {
  const t = span01(x, a, b);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
export const fract = (x: number) => x - Math.floor(x);
export const mod = (x: number, m: number) => ((x % m) + m) % m;
export const TAU = Math.PI * 2;

/** Window: 0 before a, ramps up over `fadeIn`, holds, ramps down over `fadeOut` ending at b (a fade of 0 is a cut). */
export const window01 = (x: number, a: number, b: number, fadeIn = 0.2, fadeOut = 0.2) =>
  Math.min(smoothstep(a, a + Math.max(0, fadeIn), x), 1 - smoothstep(b - Math.max(0, fadeOut), b, x));

// ---- easing (t in 0..1; motion.ts names the ones a film should move on: EASE.enter, enterSoft, move, exit, pop, whip) ----
export const ease = {
  linear: (t: number) => t,
  inQuad: (t: number) => t * t,
  outQuad: (t: number) => 1 - (1 - t) * (1 - t),
  inOutQuad: (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  inCubic: (t: number) => t * t * t,
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  inQuart: (t: number) => t * t * t * t,
  outQuart: (t: number) => 1 - Math.pow(1 - t, 4),
  inOutQuart: (t: number) => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2),
  outQuint: (t: number) => 1 - Math.pow(1 - t, 5),
  inExpo: (t: number) => (t <= 0 ? 0 : Math.pow(2, 10 * t - 10)),
  outExpo: (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  inOutExpo: (t: number) =>
    t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2,
  outBack: (t: number, s = 1.70158) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2),
  inBack: (t: number, s = 1.70158) => (s + 1) * t * t * t - s * t * t,
  outElastic: (t: number) =>
    t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1,
};

/** Clamped eased progress of x through [a, b] (a zero-length span is a step at a). */
export const prog = (x: number, a: number, b: number, fn: (t: number) => number = ease.linear) =>
  fn(span01(x, a, b));

/** Exponential decay pulse after an event at time `t0` (1 at t0, fades with half-life `hl`). */
export const pulse = (t: number, t0: number, hl = 0.12) => (t < t0 ? 0 : Math.pow(0.5, (t - t0) / hl));

/**
 * In place: each non-zero cell of D (w x h, row-major) becomes its distance in cells to the nearest zero cell (a two-pass
 * chamfer; past the edge counts as zero). Set the inside to a large number and the outside to 0 first.
 * @internal
 */
export function chamferDistance(D: Float32Array, w: number, h: number) {
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : D[y * w + x]!);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (D[i]) D[i] = Math.min(D[i]!, at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.4, at(x + 1, y - 1) + 1.4); }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (D[i]) D[i] = Math.min(D[i]!, at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.4, at(x - 1, y + 1) + 1.4); }
  return D;
}

// ---- deterministic randomness ----
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/**
 * Index of the output frame (FPS, src/format.ts) nearest t, for per-frame jitter/flicker. Constant over a
 * frame's whole motion-blur shutter, so each frame shows one state (Math.floor(t * FPS) switches at the
 * frame's own time, blending two states in every frame).
 */
export const frameIdx = (t: number) => Math.round(t * FPS);

/**
 * t stepped to every n-th film frame from `from` (default 0): exact twos (n 2: 15 drawings a second) or threes (n 3: 10)
 * at 30 fps, the hand-made look of Vox's graphics: a drawn mark (a highlighter sweep, a circle, an arrow) draws at
 * cadence(t, 2). It reads frameIdx, so every motion-blur sub-frame of one frame steps to the same drawing and the switch
 * falls between frames (a 12 fps step holds 3, 2, 3, 2 frames, which judders at 30).
 */
export function cadence(t: number, n = 2, from = 0): number {
  const step = Math.max(1, Math.round(n)), f0 = frameIdx(from);
  return (f0 + Math.floor((frameIdx(t) - f0) / step) * step) / FPS;
}
/** One drawing on twos, in seconds (2 frames): drawn marks count their drawings in these (a stroke 5 drawings long takes 5 * TWOS). */
export const TWOS = 2 / FPS;

/** Stateless hash of integers/floats to [0,1). */
export function hash(...xs: number[]) {
  let h = 2166136261 >>> 0;
  for (const x of xs) {
    h ^= Math.floor(x * 1000003) | 0;
    h = Math.imul(h, 16777619);
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995);
    h ^= h >>> 15;
  }
  return (h >>> 0) / 4294967296;
}

// ---- value noise (1D/2D/3D), cheap & deterministic, for CPU-side motion ----
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
export function noise1(x: number, seed = 0) {
  const i = Math.floor(x);
  const f = x - i;
  return lerp(hash(i, seed) * 2 - 1, hash(i + 1, seed) * 2 - 1, fade(f));
}
export function noise2(x: number, y: number, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = fade(x - ix), fy = fade(y - iy);
  const a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed);
  const c = hash(ix, iy + 1, seed), d = hash(ix + 1, iy + 1, seed);
  return lerp(lerp(a, b, fx), lerp(c, d, fx), fy) * 2 - 1;
}
export function noise3(x: number, y: number, z: number, seed = 0) {
  const iz = Math.floor(z);
  const fz = fade(z - iz);
  return lerp(noise2(x + iz * 17.13, y - iz * 31.7, seed), noise2(x + (iz + 1) * 17.13, y - (iz + 1) * 31.7, seed), fz);
}
export function fbm1(x: number, oct = 4, seed = 0) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * noise1(x * f, seed + i * 7); f *= 2; a *= 0.5; }
  return s;
}
export function fbm2(x: number, y: number, oct = 4, seed = 0) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * noise2(x * f, y * f, seed + i * 7); f *= 2; a *= 0.5; }
  return s;
}

// ---- keyframes ----
/** [time, value, easeFn?, hold?]: a key's ease shapes the segment ending at it; `hold` stops it there. */
export type Key = [time: number, value: number, easeFn?: (t: number) => number, hold?: boolean];
/**
 * Piecewise interpolation through keyframes. A segment whose key names an ease is that designed curve, rest to rest as
 * the ease is. A segment with none passes through its keys: its speed at an interior key is that of the segments
 * either side (a monotone Hermite, so it never overshoots a key), where a stop (a reversal, a flat run, a `hold` key, the
 * first and the last key, a neighbour with an ease of its own) is rest. A three-key path moves as one, never stop, go, stop.
 */
export function keys(t: number, ks: Key[]): number {
  if (ks.length === 0) return 0;
  if (t <= ks[0]![0]) return ks[0]![1];
  for (let i = 1; i < ks.length; i++) {
    const k = ks[i]!;
    if (t > k[0]) continue;
    const p = ks[i - 1]!, h = k[0] - p[0], u = (t - p[0]) / h;
    if (k[2]) return lerp(p[1], k[1], k[2](u));
    return hermite(u, p[1], k[1], keySlope(ks, i - 1) * h, keySlope(ks, i) * h);
  }
  return ks[ks.length - 1]![1];
}
/** The cubic Hermite from `a` to `b` over u 0..1 with end tangents m0 and m1 (value change over the whole span). */
export function hermite(u: number, a: number, b: number, m0: number, m1: number) {
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * b + (u3 - u2) * m1;
}
/** A key's speed (value a second): the weighted harmonic mean of the segments either side (Fritsch-Butland), 0 where either is flat, they disagree in sign, or the key stops. */
function keySlope(ks: Key[], i: number): number {
  const k = ks[i]!, a = ks[i - 1], b = ks[i + 1];
  if (!a || !b || k[3] || k[2] || b[2]) return 0;
  const h1 = k[0] - a[0], h2 = b[0] - k[0], d1 = (k[1] - a[1]) / h1, d2 = (b[1] - k[1]) / h2;
  if (!(d1 * d2 > 0)) return 0;
  const w1 = 2 * h2 + h1, w2 = h2 + 2 * h1;
  return (w1 + w2) / (w1 / d1 + w2 / d2);
}

export const vec2 = (x = 0, y = 0) => ({ x, y });
export type V2 = { x: number; y: number };
export const dist = (a: V2, b: V2) => Math.hypot(a.x - b.x, a.y - b.y);

/** Polyline helpers: cumulative arc lengths & point-at-length (used for text on paths, reveals). */
export function polylineLengths(pts: V2[]) {
  const L = new Float32Array(pts.length);
  for (let i = 1; i < pts.length; i++) L[i] = L[i - 1]! + dist(pts[i - 1]!, pts[i]!);
  return L;
}
export function pointAtLength(pts: V2[], L: Float32Array, s: number): { x: number; y: number; angle: number } {
  const n = pts.length;
  if (n === 0) return { x: 0, y: 0, angle: 0 };
  if (n === 1) return { x: pts[0]!.x, y: pts[0]!.y, angle: 0 };
  s = clamp(s, 0, L[n - 1]!);
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (L[mid]! < s) lo = mid; else hi = mid; }
  const a = pts[lo]!, b = pts[hi]!;
  const seg = L[hi]! - L[lo]!;
  const u = seg > 0 ? (s - L[lo]!) / seg : 0;
  return { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), angle: Math.atan2(b.y - a.y, b.x - a.x) };
}

/** Linear-space color from hex (for GL uniforms; applies sRGB->linear). */
export function hexToLinear(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return c as [number, number, number];
}

/**
 * The refusal text when timeline entries share an id (the loaded scenes, the sidecar and the review all key on it, so a
 * repeated one draws the later entry's scene in both spans), else ''.
 * @internal
 */
export function repeatedIds(entries: { id: string; start: number; end: number }[]): string {
  const spans = new Map<string, string[]>();
  for (const e of entries) spans.set(e.id, [...(spans.get(e.id) ?? []), `${Number(e.start).toFixed(2)}-${Number(e.end).toFixed(2)} s`]);
  const twice = [...spans].filter(([, l]) => l.length > 1);
  return twice.length ? `timeline: entry ids must be unique, but ${twice.map(([id, l]) => `'${id}' is used ${l.length} times (${l.join(', ')})`).join('; ')}` : '';
}
