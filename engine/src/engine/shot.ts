// The shot, in film words turned into engine numbers (ENGINE.md 2.1): a lens's feel, the reel's colour script, a
// motivated key light and the shot sizes. Vocabulary, never a look: a line's SHOT names what it needs, and these give
// each word its parameters.
//
//   const L = LENS.long;                                         // long: planes stacked flat, the back soft
//   cam.apply(c, tf, lensDepth(L, 0.6));                        // a 2D layer at its depth under that lens
//   this.shot = new ParallaxShot(lensLayers(layers, L), cam, { ... });   // one photo's planes re-spaced by the lens
//   return { ...gradeAt(ACTS, f.t), key: keyLight('upper left', { ratio: 4, warm: 0.6, rim: 0.5 }), distort: L.distort };
//   aimLight(world, 'upper left', { ratio: 4, rim: 0.8 });       // the same light on a 3D World rig
//   const k = frameFor('close', [x0, y0, x1, y1]);              // a Cam2D key giving the subject a close-up's share
import type { KeyLight, PostParams, SplitTone } from './post';
import type { ParallaxLayer } from './graphics/parallax';
import type { World } from './stage';
import { W, H, SAFE } from '../format';
import { clamp, lerp, EASE } from './util';

type RGB = [number, number, number];

/**
 * What a lens choice means, as one preset: `fov` (a 3D camera's vertical field of view, degrees: Shots' `fov`),
 * `spread` (how far apart the depth layers move: 1 a normal lens; a wide one stretches the depth, a long one stacks the
 * planes flat), `backBlur` and `frontBlur` (px of softness a plane gets for each doubling of distance behind or in front
 * of the subject: a long lens throws the back soft) and `distort` (the post's barrel: only a wide lens bends the edges).
 */
export interface Lens { fov: number; spread: number; backBlur: number; frontBlur: number; distort: number }

export const LENS = {
  /** Near things loom, the depth stretched, the edges bend; most of it sharp. */
  wide: { fov: 62, spread: 1.7, backBlur: 0.4, frontBlur: 2, distort: 0.07 },
  /** About the eye's own view. */
  normal: { fov: 38, spread: 1, backBlur: 1.5, frontBlur: 3, distort: 0 },
  /** Planes stacked flat, the subject cut out of a soft back. */
  long: { fov: 18, spread: 0.35, backBlur: 5, frontBlur: 5, distort: 0 },
  /** Close on a small thing: a sliver of it sharp, everything else soft. */
  macro: { fov: 30, spread: 1.3, backBlur: 7, frontBlur: 9, distort: 0 },
} satisfies Record<string, Lens>;

/** A 2D layer's Cam2D depth under a lens (`depth` as a normal lens would have it: 0.6 a far ground, 1.25 a foreground). */
export const lensDepth = (lens: Lens, depth: number) => Math.max(0, 1 + (depth - 1) * lens.spread);

/**
 * One photo's planes (parallaxLayers) re-spaced and re-focused by a lens: each plane's distance from the subject's,
 * in doublings, scaled by the lens's spread (so its travel under the camera follows), and its blur set by the lens
 * for each doubling behind or in front of the subject. The subject stays sharp where it is.
 */
export function lensLayers(layers: ParallaxLayer[], lens: Lens): ParallaxLayer[] {
  const ref = layers.find((l) => l.subject)?.dist ?? layers[Math.floor(layers.length / 2)]!.dist;
  return layers.map((l) => {
    if (l.subject) return l;
    const stops = Math.log2(l.dist / ref);
    return { ...l, dist: ref * Math.pow(2, stops * lens.spread), blur: stops > 0 ? stops * lens.backBlur : -stops * lens.frontBlur };
  });
}

// ---- the colour script ----

/**
 * One act of a reel's colour script, from film time `at`: the post overrides it sets (only those it names change:
 * temperature, tint, split tone, contrast, saturation, exposure).
 */
export interface Act { at: number; temp?: number; tint?: number; contrast?: number; saturation?: number; exposure?: number; split?: SplitTone | null }

const NEUTRAL = { temp: 0, tint: 0, contrast: 1, saturation: 1, exposure: 1 } as const;
type ActKey = keyof typeof NEUTRAL;

/**
 * The colour script at film time t, as post overrides: the act in force, eased from the act before over `blend` s
 * from its start (default 0.6: a turn felt, not a cut; 0 cuts on it). Only what some act names is returned, so the
 * rest of the post stays the scene's.
 */
export function gradeAt(acts: Act[], t: number, blend = 0.6): Partial<PostParams> {
  const sorted = [...acts].sort((a, b) => a.at - b.at);
  if (!sorted.length) return {};
  let i = sorted.findLastIndex((a) => a.at <= t);
  if (i < 0) i = 0;
  const cur = sorted[i]!, prev = sorted[i - 1] ?? cur;
  const k = blend > 0 && i > 0 ? EASE.move(clamp((t - cur.at) / blend)) : 1;
  const out: Partial<PostParams> = {};
  for (const key of Object.keys(NEUTRAL) as ActKey[]) {
    if (!sorted.some((a) => a[key] !== undefined)) continue;
    out[key] = lerp(prev[key] ?? NEUTRAL[key], cur[key] ?? NEUTRAL[key], k);
  }
  if (sorted.some((a) => a.split)) {
    const none: SplitTone = { shadows: [1, 1, 1], highlights: [1, 1, 1], amount: 0 };
    const a = prev.split ?? { ...(cur.split ?? none), amount: 0 }, b = cur.split ?? { ...a, amount: 0 };
    const mix = (x: RGB, y: RGB): RGB => [lerp(x[0], y[0], k), lerp(x[1], y[1], k), lerp(x[2], y[2], k)];
    out.split = { shadows: mix(a.shadows, b.shadows), highlights: mix(a.highlights, b.highlights), amount: lerp(a.amount, b.amount, k) };
  }
  return out;
}

// ---- the key light ----

/** Where a light comes from, in a line's words: its direction from the frame's centre (screen x right, y down). @internal */
export const SIDES = {
  left: [-1, 0], right: [1, 0], top: [0, -1], below: [0, 1],
  'upper left': [-0.7, -0.7], 'upper right': [0.7, -0.7], 'lower left': [-0.7, 0.7], 'lower right': [0.7, 0.7],
} satisfies Record<string, [number, number]>;
export type Side = keyof typeof SIDES;

/**
 * A motivated key as the post's `key`: the source just past the frame on `side`, its light falling across the frame
 * to the fill (`ratio` key to fill, default 3), `soft` (default 0.7; 0.2 a hard pool), the key's temperature `warm`
 * and the fill's `cool` (-1..1), a `rim` (0..1) on the edges that face it. `at` puts the source on a point of its own
 * (a lamp, a screen in the frame: screen px); `reach` how far its light carries (px; default past the far corner: a
 * shorter reach is a pool of light that leaves the far side in the fill).
 */
export function keyLight(side: Side, o: { ratio?: number; soft?: number; warm?: number; cool?: number; rim?: number; gain?: number; at?: [number, number]; reach?: number } = {}): KeyLight {
  const [dx, dy] = SIDES[side];
  const at: [number, number] = o.at ?? [W / 2 + dx * (W / 2 + 160), H / 2 + dy * (H / 2 + 160)];
  // (the light reaches the far side of the frame, past the frame's opposite corner)
  const reach = o.reach ?? Math.max(...[[0, 0], [W, 0], [0, H], [W, H]].map(([x, y]) => Math.hypot(x! - at[0], y! - at[1]))) * 1.05;
  return { at, reach, soft: o.soft ?? 0.7, ratio: o.ratio ?? 3, warm: o.warm ?? 0, cool: o.cool ?? 0, rim: o.rim ?? 0, gain: o.gain ?? 1.1 };
}

/**
 * The same light on a 3D World rig: its key from `side` (and above it: `height` 0..1, default 0.5) at `dist` world
 * units from `at`, the fill opposite at 1/`ratio` of the key, the rim light behind the subject on the key's side at
 * `rim` of the key (0 none). The key keeps its colour and power (the World's rig).
 */
export function aimLight(world: World, side: Side, o: { ratio?: number; rim?: number; at?: RGB; dist?: number; height?: number } = {}) {
  const [dx, dy] = SIDES[side], at = o.at ?? [0, 0, 0], d = o.dist ?? 6, up = (o.height ?? 0.5) - dy * 0.5;
  world.aim(at, [dx * d, up * d, d * 0.6]);
  world.fill.position.set(at[0] - dx * d, at[1] + d * 0.3, at[2] + d * 0.6);
  world.fill.intensity = world.key.intensity / Math.max(1, o.ratio ?? 3);
  world.rim.position.set(at[0] + dx * d * 0.6, at[1] + d * 0.5, at[2] - d);
  world.rim.intensity = world.key.intensity * Math.max(0, o.rim ?? 0.5);
}

// ---- shot sizes ----

/** A shot size as the subject's share of the frame (an insert: one part past the frame's edges). @internal */
export const SIZES = { 'extreme wide': 0.2, wide: 0.4, medium: 0.7, close: 1, insert: 1.6 } satisfies Record<string, number>;
export type Size = keyof typeof SIZES;

/**
 * A Cam2D key's framing (x, y, z) that gives the subject in `box` ([x0, y0, x1, y1], sheet px: screen px at zoom 1)
 * the shot size's share of the whole frame (its width, or its height where that is the tighter fit: a tall subject in a
 * wide frame), its focal point (`at`, else the box's centre) on the safe area's centre: the part that matters never
 * sits under the app's caption or buttons, and the subject and its world fill the frame around it.
 */
export function frameFor(size: Size, box: [number, number, number, number], at?: [number, number]): { x: number; y: number; z: number } {
  const w = Math.max(1, box[2] - box[0]), h = Math.max(1, box[3] - box[1]);
  const z = SIZES[size] * Math.min(W / w, H / h);
  // (the key's point sits at the frame's centre: shifted so the focal point lands on the safe area's)
  const cx = at?.[0] ?? (box[0] + box[2]) / 2, cy = at?.[1] ?? (box[1] + box[3]) / 2;
  return { x: cx - ((SAFE.left + SAFE.right) / 2 - W / 2) / z, y: cy - ((SAFE.top + SAFE.bottom) / 2 - H / 2) / z, z };
}
