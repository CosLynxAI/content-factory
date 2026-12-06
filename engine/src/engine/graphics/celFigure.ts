// Cel figures (html-anime's figures, studied from films/roof and Kokuyō's frames): a person drawn in code from a
// pose, as an animator draws one: flat masses (hair in two or three masses with chunky bangs and one hard sheen band,
// a face of skin with its one shadow shape, cloth as flat panels), the line on top (about 6 px outside at 1080, 3
// inside), a rim of the light on the edges that face it, the far limbs a step darker. A pose is a few joint angles;
// a shot's acting is its KEY DRAWINGS on twos (POSES, and ACTIONS that time them round the hit as html-anime's
// timing skill does: the ready drawing, 4 frames of anticipation the other way, the action's drawings on twos, the
// contact on the word, the follow-through, the hold with a 2-frame blink), never one long tween. A smear follows the
// limb or the prop that leads the action (motionSmear on its outline). Wide shots are silhouettes: under 300 px tall
// the face is left out.
//
//   const keys = figureAction('swing', hit);                          // the drawings round the hit
//   const sk = skeleton(poseAt(keys, tf), [540, 1400], 720, 1);       // the drawing up at tf, standing on y 1400
//   const parts = celFigure(c, s, { outfit: 'coat', hair: 'tied', prop: 'sword', scarf: true }, sk, light, { t: tf });
import { FPS } from '../../format';
import { clamp, lerp, hash, frameIdx, TAU } from '../util';
import { type ColorScript, SHADOW, celPaint, paint, lightest, hexOf, mixRGB, roleRGB, pathOf, areaOf, glow, heroTone, type HeroTone, type StageLight } from './cel';
import { brushStroke } from './ink';

type P = [number, number];
type Ctx = CanvasRenderingContext2D;

export type Outfit = 'coat' | 'jacket' | 'apron' | 'suit' | 'hoodie';
export type Hair = 'short' | 'long' | 'tied' | 'cap' | 'helmet' | 'chef';
export type Prop = 'none' | 'pan' | 'sword' | 'hammer' | 'bag' | 'parcel' | 'phone' | 'torch';
/** @internal */
export const OUTFITS: readonly Outfit[] = ['coat', 'jacket', 'apron', 'suit', 'hoodie'];
/** @internal */
export const HAIRS: readonly Hair[] = ['short', 'long', 'tied', 'cap', 'helmet', 'chef'];
/** @internal */
export const PROPS: readonly Prop[] = ['none', 'pan', 'sword', 'hammer', 'bag', 'parcel', 'phone', 'torch'];

/** Who the figure is: its clothes, its hair (or a hat or helmet), what it holds, a scarf trailing, its tones. */
export interface FigureSpec {
  outfit?: Outfit;
  hair?: Hair;
  prop?: Prop;
  /** A long scarf or ribbon from the neck, trailing on the wind (Kokuyō's white ribbon). */
  scarf?: boolean;
  /** The clothes' main tone (default 'light' for a coat, else 'body') and the trim's (a sash, the apron, the scarf: 'accent'). */
  tone?: HeroTone;
  trim?: HeroTone;
}

/**
 * A pose: angles in degrees, every limb's measured from straight down toward the way the figure faces (0 hanging,
 * 90 pointing forward, 180 straight up, negative behind). `lean` tips the torso forward (negative back), `head`
 * nods it (negative: looks up). An elbow's bend folds the forearm forward and up; a knee's folds the shin back.
 * `lift` raises the figure off the ground by that share of its height (a leap; `hang` keeps it where it is put).
 */
export interface FigurePose { lean?: number; head?: number; armN?: [number, number]; armF?: [number, number]; legN?: [number, number]; legF?: [number, number]; lift?: number; hand?: number }

/** The key drawings' poses: a figure's standing, running, striking, flipping, climbing, throwing, lifting. */
export const POSES = {
  stand: { lean: 2, armN: [8, 12], armF: [-6, 10], legN: [4, 3], legF: [-4, 2] },
  ready: { lean: 14, head: 4, armN: [30, 70], armF: [16, 80], legN: [34, 50], legF: [-16, 40] },
  'run-a': { lean: 20, armN: [-50, 90], armF: [60, 95], legN: [58, 35], legF: [-38, 80] },
  'run-b': { lean: 16, armN: [-10, 100], armF: [20, 100], legN: [12, 120], legF: [22, 12], lift: 0.03 },
  'run-c': { lean: 20, armN: [60, 95], armF: [-50, 90], legN: [-38, 80], legF: [58, 35] },
  'run-d': { lean: 16, armN: [20, 100], armF: [-10, 100], legN: [22, 12], legF: [12, 120], lift: 0.03 },
  'crouch-run': { lean: 34, head: -10, armN: [-60, 70], armF: [40, 90], legN: [96, 128], legF: [-24, 100] },
  leap: { lean: 24, head: -6, armN: [100, 30], armF: [-70, 40], legN: [96, 70], legF: [-62, 46], lift: 0.16 },
  land: { lean: 30, armN: [70, 40], armF: [-30, 60], legN: [70, 100], legF: [-20, 70] },
  crouch: { lean: 30, armN: [40, 80], armF: [30, 90], legN: [100, 130], legF: [70, 140] },
  'swing-ready': { lean: 6, armN: [40, 60], armF: [30, 70], legN: [22, 14], legF: [-20, 12], hand: 10 },
  'swing-back': { lean: -10, head: -6, armN: [200, 50], armF: [190, 60], legN: [26, 20], legF: [-28, 30], hand: 30 },
  'swing-strike': { lean: 26, head: 6, armN: [96, 6], armF: [88, 12], legN: [52, 44], legF: [-32, 18], hand: 0 },
  'swing-follow': { lean: 32, head: 10, armN: [30, 8], armF: [20, 14], legN: [56, 52], legF: [-36, 22], hand: -10 },
  'flip-ready': { lean: 10, armN: [60, 46], armF: [24, 76], legN: [22, 30], legF: [-14, 24], hand: -20 },
  'flip-dip': { lean: 16, head: 6, armN: [44, 30], armF: [20, 80], legN: [40, 60], legF: [-16, 50], hand: 0 },
  'flip-toss': { lean: -4, head: -22, armN: [66, 50], armF: [40, 70], legN: [14, 14], legF: [-12, 10], hand: -6 },
  'climb-hang': { lean: 14, head: -18, armN: [160, 30], armF: [166, 14], legN: [70, 96], legF: [36, 76] },
  'climb-sink': { lean: 18, head: -24, armN: [150, 80], armF: [164, 40], legN: [86, 118], legF: [50, 96] },
  'reach-up': { lean: 8, head: -26, armN: [166, 4], armF: [158, 50], legN: [56, 70], legF: [24, 56] },
  'climb-pull': { lean: 20, head: -14, armN: [150, 110], armF: [146, 100], legN: [90, 110], legF: [40, 70] },
  'throw-back': { lean: -14, head: -4, armN: [-130, 80], armF: [60, 30], legN: [30, 20], legF: [-34, 26] },
  'throw-release': { lean: 24, armN: [110, 10], armF: [-30, 40], legN: [50, 40], legF: [-40, 18] },
  'throw-follow': { lean: 30, armN: [40, 10], armF: [-40, 40], legN: [54, 46], legF: [-40, 20] },
  'push-gather': { lean: 4, armN: [50, 110], armF: [44, 120], legN: [20, 30], legF: [-30, 20] },
  push: { lean: 30, armN: [86, 4], armF: [80, 8], legN: [40, 30], legF: [-50, 10] },
  'lift-low': { lean: 40, armN: [10, 10], armF: [6, 12], legN: [80, 100], legF: [60, 110] },
  'lift-up': { lean: -2, head: -10, armN: [172, 8], armF: [168, 10], legN: [6, 4], legF: [-8, 4] },
  point: { lean: 4, armN: [92, 0], armF: [-6, 10], legN: [8, 4], legF: [-8, 4] },
  brace: { lean: -18, head: 10, armN: [120, 110], armF: [100, 120], legN: [30, 40], legF: [-40, 30] },
  fall: { lean: -50, head: -20, armN: [150, 30], armF: [-120, 20], legN: [70, 40], legF: [20, 60], lift: 0.06 },
} as const satisfies Record<string, FigurePose>;
export type PoseName = keyof typeof POSES;

/** A pose by name or as given; an unknown name is an error (a typo would freeze the figure). @internal */
export function poseOf(p: PoseName | FigurePose | string): FigurePose {
  if (typeof p !== 'string') return p;
  const q = (POSES as Record<string, FigurePose>)[p];
  if (!q) throw new Error(`celFigure: "${p}" is not a pose (${Object.keys(POSES).join(', ')})`);
  return q;
}
const lerp2 = (a: [number, number] | undefined, b: [number, number] | undefined, u: number): [number, number] => [lerp(a?.[0] ?? 0, b?.[0] ?? 0, u), lerp(a?.[1] ?? 0, b?.[1] ?? 0, u)];
/** An in-between of two poses (u 0..1): every angle on its way. @internal */
export function lerpPose(a: FigurePose, b: FigurePose, u: number): FigurePose {
  return { lean: lerp(a.lean ?? 0, b.lean ?? 0, u), head: lerp(a.head ?? 0, b.head ?? 0, u), armN: lerp2(a.armN, b.armN, u), armF: lerp2(a.armF, b.armF, u), legN: lerp2(a.legN, b.legN, u), legF: lerp2(a.legF, b.legF, u), lift: lerp(a.lift ?? 0, b.lift ?? 0, u), hand: lerp(a.hand ?? 0, b.hand ?? 0, u) };
}

/** A key drawing: its pose and when it goes up (film time); `cycle` instead holds a run or a walk cycle on twos from `at`. */
export interface FigureKey { at: number; pose?: PoseName | FigurePose; cycle?: 'run' | 'walk' }
const CYCLES = { run: ['run-a', 'run-b', 'run-c', 'run-d'], walk: ['stand', 'run-b', 'stand', 'run-d'] } as const;

/**
 * The drawing up at t: the last key's pose (held: limited animation), or its cycle's drawing (four drawings on twos:
 * a stride pair in 8 frames). With `smooth`, the pose on its way between keys at t itself (what a smear samples
 * between two drawings).
 */
export function poseAt(keys: FigureKey[], t: number, o: { smooth?: boolean } = {}): FigurePose {
  if (!keys.length) return POSES.stand;
  const ks = [...keys].sort((a, b) => a.at - b.at);
  let i = 0;
  while (i + 1 < ks.length && ks[i + 1]!.at <= t + 1e-6) i++;
  const k = ks[i]!;
  const of = (key: FigureKey, tt: number): FigurePose => {
    if (key.cycle) { const list = CYCLES[key.cycle], f = Math.floor((o.smooth ? tt * FPS : frameIdx(tt)) - frameIdx(key.at)), step = Math.floor(Math.max(0, f) / 2); if (o.smooth) { const u = (tt * FPS - frameIdx(key.at)) / 2, j = Math.floor(u), fr = u - j; return lerpPose(poseOf(list[((j % 4) + 4) % 4]!), poseOf(list[(((j + 1) % 4) + 4) % 4]!), fr); } return poseOf(list[step % 4]!); }
    return poseOf(key.pose ?? 'stand');
  };
  if (!o.smooth || i + 1 >= ks.length || t < k.at) return of(k, t);
  const n = ks[i + 1]!, u = clamp((t - k.at) / Math.max(1e-6, n.at - k.at));
  return lerpPose(of(k, k.at), of(n, n.at), u);
}

/** An action's choreography round the hit: which poses, what leads it (the part a smear follows), and `air` (frames off the ground after the hit). @internal */
export const ACTIONS = {
  swing: { ready: 'swing-ready', antic: 'swing-back', contact: 'swing-strike', follow: 'swing-follow', lead: 'prop' },
  flip: { ready: 'flip-ready', antic: 'flip-dip', contact: 'flip-toss', follow: 'flip-ready', lead: 'prop' },
  leap: { ready: 'run', antic: 'crouch-run', contact: 'leap', follow: 'land', lead: 'footN', air: 16 },
  reach: { ready: 'climb-hang', antic: 'climb-sink', contact: 'reach-up', follow: 'climb-pull', lead: 'handN' },
  throw: { ready: 'stand', antic: 'throw-back', contact: 'throw-release', follow: 'throw-follow', lead: 'handN' },
  push: { ready: 'stand', antic: 'push-gather', contact: 'push', follow: 'push', lead: 'handN' },
  lift: { ready: 'lift-low', antic: 'crouch', contact: 'lift-up', follow: 'lift-up', lead: 'handN' },
  stand: { ready: 'stand', antic: 'stand', contact: 'stand', follow: 'stand', lead: 'handN' },
} as const;
export type FigureAction = keyof typeof ACTIONS;
export type FigureLead = 'prop' | 'handN' | 'footN';

/**
 * An action's key drawings round its hit (html-anime-timing): the ready drawing (a run cycle for 'leap') until 10
 * frames before; the anticipation the other way, held 4 frames; three in-betweens on twos (0.35, 0.7, 0.9 of the way:
 * the last two smeared); the contact ON the hit's frame (the impact frames land on it); the follow-through 6 frames
 * later; then the ready drawing back (or the run) after `hold` s (1). 9 drawings, and one on twos along an `air` arc (a leap: 7 more).
 */
export function figureAction(action: FigureAction, hit: number, o: { from?: number; hold?: number } = {}): FigureKey[] {
  const a = ACTIONS[action];
  if (!a) throw new Error(`celFigure: "${action}" is not an action (${Object.keys(ACTIONS).join(', ')})`);
  const F = 1 / FPS, from = o.from ?? hit - 3, ready = (at: number): FigureKey => (a.ready === 'run' ? { at, cycle: 'run' } : { at, pose: a.ready });
  if (action === 'stand') return [ready(from)];
  const antic = poseOf(a.antic), contact = poseOf(a.contact), air = 'air' in a ? a.air : 0;
  return [
    ready(from),
    { at: hit - 10 * F, pose: antic },
    { at: hit - 6 * F, pose: lerpPose(antic, contact, 0.35) },
    { at: hit - 4 * F, pose: lerpPose(antic, contact, 0.7) },
    { at: hit - 2 * F, pose: lerpPose(antic, contact, 0.9) },
    { at: hit, pose: contact },
    // (an action with `air` frames: drawings on twos along its arc, up a third of the figure and down, easing toward the follow)
    ...Array.from({ length: Math.max(0, Math.ceil(air / 2) - 1) }, (_, j) => { const u = (2 * (j + 1)) / air; return { at: hit + 2 * (j + 1) * F, pose: { ...lerpPose(contact, poseOf(a.follow), u * u * 0.8), lift: (contact.lift ?? 0) * (1 - u) + 0.32 * Math.sin(Math.PI * u) } }; }),
    { at: hit + Math.max(6, air) * F, pose: a.follow },
    ready(hit + Math.max(6, air) * F + (o.hold ?? 1)),
  ];
}
/** The frames of an action's smear: the last two in-betweens (the fastest), each smeared over the travel since the drawing before. */
export const smearing = (hit: number, t: number) => { const k = frameIdx(t) - frameIdx(hit); return k >= -4 && k < 0; };

// ---- the skeleton ----

/** A posed figure's joints on the sheet. Arms: shoulder, elbow, wrist, the hand's tip; legs: hip, knee, ankle, toe. */
export interface Skeleton { f: 1 | -1; Hf: number; hip: P; chest: P; neck: P; head: P; headR: number; spine: number; headTilt: number; armN: P[]; armF: P[]; legN: P[]; legF: P[]; hand: number; pose: FigurePose }

const D = Math.PI / 180;
/**
 * The pose's joints for a figure `Hf` px tall facing `f` (1 right, -1 left), its lowest foot on `foot` (with
 * `hang`, its near hand on `foot` instead: a climber, a figure hanging on). Proportions of about 7.4 heads.
 */
export function skeleton(pose: FigurePose, foot: P, Hf: number, f: 1 | -1 = 1, o: { hang?: boolean } = {}): Skeleton {
  const dir = (deg: number): P => [f * Math.sin(deg * D), Math.cos(deg * D)];
  const add = (a: P, d: P, k: number): P => [a[0] + d[0] * k * Hf, a[1] + d[1] * k * Hf];
  const lean = pose.lean ?? 0, spineDir: P = [f * Math.sin(lean * D), -Math.cos(lean * D)];
  const hip: P = [0, 0], chest = add(hip, spineDir, 0.29), neck = add(chest, spineDir, 0.035);
  const tilt = lean + (pose.head ?? 0), head = add(neck, [f * Math.sin(tilt * D), -Math.cos(tilt * D)], 0.07);
  const arm = (a: [number, number] | undefined, sh: P): P[] => { const [s0, e] = a ?? [0, 0], el = add(sh, dir(s0), 0.165), wr = add(el, dir(s0 + e), 0.15); return [sh, el, wr, add(wr, dir(s0 + e + (pose.hand ?? 0) * 0.5), 0.07)]; };
  const leg = (a: [number, number] | undefined, h: P): P[] => { const [h0, k] = a ?? [0, 0], kn = add(h, dir(h0), 0.24), an = add(kn, dir(h0 - k), 0.235), ph = (h0 - k) * D; return [h, kn, an, add(an, [f * Math.cos(ph), -Math.sin(ph)], 0.1)]; };
  const sN = add(chest, [f, 0], 0.012), sF = add(chest, [-f, 0.2], 0.02);
  let sk: Skeleton = { f, Hf, hip, chest, neck, head, headR: 0.074 * Hf, spine: lean * D, headTilt: tilt * D, armN: arm(pose.armN, sN), armF: arm(pose.armF, sF), legN: leg(pose.legN, add(hip, [f, 0], 0.012)), legF: leg(pose.legF, add(hip, [-f, 0], 0.014)), hand: (pose.hand ?? 0) * D, pose };
  // placed: the lowest foot on the ground (raised by `lift`), or the near hand on the hold
  let dx: number, dy: number;
  if (o.hang) { const hd = sk.armF[3]!; dx = foot[0] - hd[0]; dy = foot[1] - hd[1]; }
  else { const low = Math.max(...[sk.legN[2]!, sk.legN[3]!, sk.legF[2]!, sk.legF[3]!].map((p) => p[1])) + 0.025 * Hf; dx = foot[0]; dy = foot[1] - low - (pose.lift ?? 0) * Hf; }
  const mv = (p: P): P => [p[0] + dx, p[1] + dy];
  sk = { ...sk, hip: mv(sk.hip), chest: mv(sk.chest), neck: mv(sk.neck), head: mv(sk.head), armN: sk.armN.map(mv), armF: sk.armF.map(mv), legN: sk.legN.map(mv), legF: sk.legF.map(mv) };
  return sk;
}

// ---- drawing ----

/** A capsule round the segment a-b (radius ra at a, rb at b), clockwise. */
function capsule(a: P, b: P, ra: number, rb: number, n = 8): P[] {
  const an = Math.atan2(b[1] - a[1], b[0] - a[0]), pts: P[] = [];
  for (let i = 0; i <= n; i++) { const t = an - Math.PI / 2 - (i / n) * Math.PI; pts.push([a[0] + Math.cos(t) * ra, a[1] + Math.sin(t) * ra]); }
  for (let i = 0; i <= n; i++) { const t = an + Math.PI / 2 - (i / n) * Math.PI; pts.push([b[0] + Math.cos(t) * rb, b[1] + Math.sin(t) * rb]); }
  return areaOf(pts) < 0 ? pts.reverse() : pts;
}
/** A shape in a local frame (u along `axis` from `o`, v across toward `side`), to the sheet. */
const local = (o: P, axis: number, side: number, k: number) => (u: number, v: number): P => [o[0] + (Math.cos(axis) * u - Math.sin(axis) * v * side) * k, o[1] + (Math.sin(axis) * u + Math.cos(axis) * v * side) * k];
const cw = (pts: P[]) => (areaOf(pts) < 0 ? pts.reverse() : pts);

/** The outlines celFigure drew, for a smear, an impact frame or a hit test. */
export interface FigureParts { body: P[][]; handN: P[]; handF: P[]; footN: P[]; footF: P[]; prop: P[]; propTip: P | null; head: P[] }

/**
 * Draws the posed figure (sheet px) under the stage's light: far arm and leg a step darker, the scarf and the back
 * hair behind, the torso and its cloth, the near leg, the head (its face, eyes, the hair's masses and sheen), the near
 * arm and what it holds. Each mass one flat tone, its one hard shadow away from the light, its rim toward it, its
 * line on top. `speed` (px a second, signed along the facing) streams the scarf, the coat's tails and the ponytail;
 * `blink` closes the eyes (a 2-frame blink in a hold). On the impact frame (light.ink) the figure is one ink mass.
 */
export function celFigure(c: Ctx, s: ColorScript, spec: FigureSpec, sk: Skeleton, light: StageLight, o: { t?: number; speed?: number; blink?: boolean } = {}): FigureParts {
  const ink = !!light.ink;
  let parts: FigureParts | null = null;
  // two passes, as an inker draws a figure: its whole silhouette in one heavy brush line, then every mass painted over
  // it in order with a fine interior line, so the line is heavy outside and fine where one part crosses another
  // (on an impact frame: a paper halo round the whole figure first, so it parts from ink behind it, then the ink)
  for (const pass of ink ? (['halo', 'ink'] as const) : (['outline', 'paint'] as const)) parts = figurePass(c, s, spec, sk, light, o, pass);
  return parts!;
}
type Pass = 'outline' | 'paint' | 'halo' | 'ink';
/** A brush line round a closed outline: each 14 px run its own weight (0.75-1.25x, a slow seeded swell), heavier on the side away from the light. */
function brush(c: Ctx, pts: P[], w: number, colour: string, shadowDir: number) {
  const seed = Math.round(pts[0]![0] * 3 + pts[0]![1] * 7), out = areaOf(pts) >= 0 ? 1 : -1;
  c.save(); c.strokeStyle = colour; c.lineCap = 'round'; c.lineJoin = 'round';
  let run = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!(L > 0)) continue;
    const facing = ((b[1] - a[1]) / L) * out * Math.cos(shadowDir) - ((b[0] - a[0]) / L) * out * Math.sin(shadowDir), n = Math.max(1, Math.ceil(L / 14));
    for (let j = 0; j < n; j++) {
      c.lineWidth = w * (0.95 + 0.3 * facing) * (0.75 + 0.5 * (0.5 + 0.5 * Math.sin((run + (L * (j + 0.5)) / n) / 37 + seed)));
      c.beginPath(); c.moveTo(lerp(a[0], b[0], j / n), lerp(a[1], b[1], j / n)); c.lineTo(lerp(a[0], b[0], (j + 1) / n), lerp(a[1], b[1], (j + 1) / n)); c.stroke();
    }
    run += L;
  }
  c.restore();
}
function figurePass(c: Ctx, s: ColorScript, spec: FigureSpec, sk: Skeleton, light: StageLight, o: { t?: number; speed?: number; blink?: boolean }, pass: Pass): FigureParts {
  const { f, Hf } = sk, t = o.t ?? 0, speed = o.speed ?? 0, outfit = spec.outfit ?? 'jacket', hair = spec.hair ?? 'short';
  const ink = pass === 'ink' || pass === 'halo', halo = pass === 'halo', outline = pass === 'outline', paintPass = pass === 'paint', outer = Math.max(2.5, Hf / 95), inner = Math.max(1, Hf / 300), rim = light.reflection ? 0 : Math.max(1.5, Hf / 200);
  const fig = s.figure, main = heroTone(s, spec.tone ?? (outfit === 'coat' || outfit === 'apron' ? 'light' : 'body')), trim = heroTone(s, spec.trim ?? 'accent');
  const dark = heroTone(s, 'dark'), farOf = (hex: string) => hexOf(mixRGB(rgb(hex), roleRGB(s, 'ink'), 0.28));
  const bulky = outfit === 'suit' ? 1.35 : 1, k = Hf;
  const parts: FigureParts = { body: [], handN: [], handF: [], footN: [], footF: [], prop: [], propTip: null, head: [] };
  const cel = (pts: P[], fill: string, o2: { lines?: P[][]; noShadow?: boolean; line?: false } = {}) => {
    if (pts.length < 3) return;
    parts.body.push(pts);
    if (halo) { c.save(); c.fillStyle = c.strokeStyle = '#fff'; c.lineWidth = 10; c.lineJoin = 'round'; c.fill(pathOf(pts)); c.stroke(pathOf(pts)); c.restore(); return; }
    if (ink) { c.fillStyle = '#000'; c.fill(pathOf(pts)); return; }
    if (outline) { if (o2.line !== false) brush(c, pts, outer * 2, s.colors.ink, light.dir); return; }
    const [, , w, h] = box(pts);
    celPaint(c, s, { shape: pts, fill, shadow: o2.noShadow ? undefined : { dir: light.dir, depth: clamp(Math.min(w, h) * 0.32, 2, Hf * 0.05) }, outer: inner * 1.4, inner, line: o2.line === false ? false : 'ink', lines: o2.lines, rim: rim, light: light.dir + Math.PI });
  };
  /** A drawing that is not a mass (an eye, a sheen, a glow): the paint pass only. */
  const draw = (fn: () => void) => { if (paintPass) fn(); };
  /** A ribbon of cloth or hair: its heavy line in the outline pass, its colour (and a sheen) in the paint pass, ink on the impact frame. */
  const strand = (rb: P[], w0: number, w1: number, col: string, sheen = false) => {
    if (ink) return brushStroke(c, rb, w0 + (halo ? 10 : 0), w1 + (halo ? 10 : 0), halo ? '#fff' : '#000');
    if (outline) return brushStroke(c, rb, w0 + outer * 2, w1 + outer * 1.5, s.colors.ink);
    brushStroke(c, rb, w0, w1, col);
    if (sheen) brushStroke(c, rb.slice(1, 9).map(([x, y]) => [x, y - w0 * 0.25] as P), w0 * 0.2, w1 * 0.2, paint(s, 'moon', { alpha: 0.6 }));
  };
  // ---- wind on the cloth: a wave travelling back along it, streaming behind the way the figure moves
  const stream = clamp(Math.abs(speed) / 900, 0, 1), back = -f * (speed >= 0 ? 1 : -1);
  const ribbon = (root: P, len: number, w0: number, seed: number, droop: number): P[] => Array.from({ length: 14 }, (_, i) => {
    const u = i / 13, wave = Math.sin(t * 9 - u * 5 + seed) * (0.04 + 0.05 * stream) * k * u;
    return [root[0] + back * u * len * (0.3 + 0.7 * stream) + Math.cos(u * 3 + seed) * w0 * 0.2, root[1] + u * len * droop * (1 - 0.85 * stream) + wave] as P;
  });
  const sleeve = main, pants = outfit === 'suit' ? main : dark;
  const limb = (j: P[], r0: number, r1: number, r2: number, fill: string) => cel(limbShape(j, r0 * k * bulky, r1 * k * bulky, r2 * k * bulky), fill);
  // cloth widths (radii, figure heights): a coat's wide trousers and sleeves, a jacket's straight ones, a suit's bulk
  const wide = outfit === 'coat';
  const legR: [number, number, number] = wide ? [0.058, 0.052, 0.06] : [0.05, 0.04, 0.037], armR: [number, number, number] = wide ? [0.038, 0.04, 0.05] : [0.037, 0.029, 0.025];
  const foot = (j: P[]): P[] => footOutline(j, k);
  const hand = (j: P[], fill: string): P[] => { const pts = handOutline(j, k); cel(pts, fill); return pts; };
  // ---- the far limbs, a step darker (the far side in its own shadow)
  limb(sk.legF, ...legR, farOf(pants));
  parts.footF = foot(sk.legF); cel(parts.footF, farOf(dark));
  limb(sk.armF, ...armR, farOf(sleeve));
  parts.handF = hand(sk.armF, farOf(fig.skin));
  // ---- behind the body: the scarf, the ponytail or long hair, the coat's back tail, a hood
  const nape: P = [sk.neck[0] - f * 0.02 * k, sk.neck[1] + 0.005 * k];
  if (spec.scarf) for (const [len, w0, sd] of [[0.62, 0.035, 0], [0.48, 0.028, 1.7]] as const) strand(ribbon(nape, len * k, w0 * k, sd, 0.5), w0 * k, w0 * k * 0.3, trim);
  if (hair === 'tied' || hair === 'long') {
    const root: P = [sk.head[0] - f * sk.headR * 0.7, sk.head[1] - sk.headR * (hair === 'tied' ? 0.5 : 0.1)];
    strand(ribbon(root, (hair === 'tied' ? 0.5 : 0.28) * k, 0.05 * k, 3, hair === 'tied' ? 0.6 : 1), 0.055 * k, 0.012 * k, fig.hair, true);
  }
  if (outfit === 'coat') {
    // the coat's back tail from the waist to below the knees, streaming
    const waist = lerpP(sk.hip, sk.chest, 0.1), hem = lerpP(sk.legF[1]!, sk.legF[2]!, 0.4), tail = ribbon(waist, Math.hypot(hem[0] - waist[0], hem[1] - waist[1]) * 1.15, 0.12 * k, 5, 1);
    const end = tail[tail.length - 1]!;
    cel(cw([[waist[0] - f * 0.06 * k, waist[1]], [waist[0] + f * 0.03 * k, waist[1]], [hem[0] + f * 0.06 * k, hem[1]], end, [end[0] - f * 0.05 * k, end[1] - 0.04 * k]]), farOf(main));
  }
  if (outfit === 'hoodie') cel(capsule([sk.neck[0] - f * 0.035 * k, sk.neck[1] - 0.01 * k], [sk.neck[0] - f * 0.05 * k, sk.neck[1] + 0.05 * k], 0.05 * k, 0.035 * k), farOf(main));
  // ---- the neck, then the torso's cloth: a jacket's hem past the hips, its open collar, a coat's sash, an apron's bib
  const ax = Math.atan2(sk.chest[1] - sk.hip[1], sk.chest[0] - sk.hip[0]), T = local(sk.hip, ax, f, k * bulky), Lt = 0.29 / bulky;
  cel(capsule(sk.neck, lerpP(sk.neck, sk.head, 0.55), 0.024 * k, 0.022 * k, 6), fig.skin);
  const hem = outfit === 'jacket' || outfit === 'hoodie' || outfit === 'suit' ? -0.07 : -0.02;
  const torso = cw([T(hem, -0.085), T(Lt * 0.45, -0.07), T(Lt * 0.86, -0.09), T(Lt * 1.05, -0.06), T(Lt * 1.08, 0.04), T(Lt * 0.84, 0.1), T(Lt * 0.56, 0.075), T(Lt * 0.2, 0.08), T(hem, 0.09)]);
  cel(torso, outfit === 'apron' ? heroTone(s, 'body') : main, { lines: [[T(Lt * 0.96, 0.01), T(Lt * 0.62, 0.05), T(hem + 0.01, 0.06)], [T(Lt * 0.5, -0.06), T(Lt * 0.16, -0.07)]] });
  if (outfit === 'jacket' || outfit === 'coat' || outfit === 'suit') cel(cw([T(Lt * 1.06, -0.005), T(Lt * 1.06, 0.06), T(Lt * 0.66, 0.06)]), outfit === 'coat' ? dark : heroTone(s, 'light'), { noShadow: true, line: false });
  if (outfit === 'hoodie') { draw(() => brushStroke(c, [T(Lt * 0.95, 0.05), T(Lt * 0.62, 0.065)], inner * 2.4, inner * 1.4, s.colors[lightest(s)])); cel(cw([T(Lt * 0.12, 0.0), T(Lt * 0.42, 0.0), T(Lt * 0.42, 0.085), T(Lt * 0.12, 0.085)]), farOf(main), { line: false }); }
  if (outfit === 'apron') { cel(cw([T(Lt * 0.84, -0.01), T(Lt * 0.84, 0.095), T(-0.24, 0.105), T(-0.28, -0.01)]), main); cel(cw([T(Lt * 0.3, -0.088), T(Lt * 0.36, -0.088), T(Lt * 0.36, 0.1), T(Lt * 0.3, 0.1)]), trim, { noShadow: true, line: false }); }
  if (outfit === 'coat') cel(cw([T(0.0, -0.088), T(0.065, -0.088), T(0.065, 0.095), T(0.0, 0.095)]), trim, { noShadow: true, line: false });
  // ---- the near leg, and the coat's front panel over it
  limb(sk.legN, ...legR, pants);
  parts.footN = foot(sk.legN); cel(parts.footN, dark);
  if (outfit === 'coat') {
    const waist = lerpP(sk.hip, sk.chest, 0.08), hemN = lerpP(sk.legN[1]!, sk.legN[2]!, 0.35);
    cel(cw([[waist[0] - f * 0.05 * k, waist[1]], [waist[0] + f * 0.07 * k, waist[1]], [hemN[0] + f * 0.07 * k, hemN[1] + 0.02 * k], [hemN[0] - f * 0.07 * k + back * stream * 0.08 * k, hemN[1]]]), main);
  }
  // ---- the head
  drawHead(c, s, sk, hair, { cel, draw, ink, outer, inner, blink: !!o.blink, t, parts });
  // ---- the near arm and what it holds
  limb(sk.armN, ...armR, sleeve);
  drawProp(c, s, spec.prop ?? 'none', sk, { cel, draw, ink, parts, outer });
  parts.handN = hand(sk.armN, fig.skin);
  return parts;
}
const lerpP = (a: P, b: P, u: number): P => [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
/** A hand: a capsule from the wrist to its tip. */
const handOutline = (j: P[], Hf: number): P[] => {
  // a mitten: the palm from the wrist to the knuckles, rounded, and the thumb toward the front
  const a = j[2]!, b = j[3]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u: P = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n: P = [-u[1], u[0]];
  const q = (x: number, y: number): P => [a[0] + (u[0] * x + n[0] * y) * Hf, a[1] + (u[1] * x + n[1] * y) * Hf];
  return cw([q(-0.005, -0.019), q(0.05, -0.024), q(0.072, -0.012), q(0.074, 0.006), q(0.056, 0.022), q(0.034, 0.03), q(0.02, 0.026), q(0.014, 0.019), q(-0.005, 0.017)]);
};
/** A limb in one piece through its three joints (shoulder or hip, elbow or knee, wrist or ankle): its outline offset by each joint's radius, a round cap at each end. */
function limbShape(j: P[], r0: number, r1: number, r2: number): P[] {
  const [a, b, e] = [j[0]!, j[1]!, j[2]!], nrm = (p: P, q: P): P => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [-(q[1] - p[1]) / L, (q[0] - p[0]) / L]; };
  const n0 = nrm(a, b), n2 = nrm(b, e), m: P = [n0[0] + n2[0], n0[1] + n2[1]], ml = Math.hypot(m[0], m[1]) || 1, cosH = Math.max(0.45, (n0[0] * n2[0] + n0[1] * n2[1] + 1) / 2) ** 0.5, n1: P = [m[0] / ml / cosH, m[1] / ml / cosH];
  const cap = (c0: P, r: number, from: number, n = 6): P[] => Array.from({ length: n + 1 }, (_, i) => { const t = from + (i / n) * Math.PI; return [c0[0] + Math.cos(t) * r, c0[1] + Math.sin(t) * r] as P; });
  const an0 = Math.atan2(n0[1], n0[0]), an2 = Math.atan2(n2[1], n2[0]);
  // each side curved, not ruled: along each bone the width swells toward its middle (a calf, a forearm; more on the
  // left side than the right, so the limb is never symmetrical) and narrows into the joint
  const side = (k: 1 | -1, swell: number): P[] => {
    const out: P[] = [];
    for (const [p, q, np, nq, rp, rq, last] of [[a, b, n0, n1, r0, r1, false], [b, e, n1, n2, r1, r2, true]] as const) {
      const segN = nrm(p, q);
      for (let i = 0; i < (last ? 5 : 4); i++) {
        const u = i / 4, r = lerp(rp, rq, u) * (1 + swell * Math.sin(Math.PI * u)), n: P = i === 0 ? np : i === 4 ? nq : segN;
        out.push([lerp(p[0], q[0], u) + k * n[0] * r, lerp(p[1], q[1], u) + k * n[1] * r]);
      }
    }
    return out;
  };
  const left = side(1, 0.16), right = side(-1, 0.05).reverse();
  return cw([...left, ...cap(e, r2, an2 - Math.PI).reverse().slice(1, -1), ...right, ...cap(a, r0, an0).reverse().slice(1, -1)]);
}
/** A foot: a shoe's wedge from the ankle along the toe, its sole toward the ground. */
function footOutline(j: P[], Hf: number): P[] {
  const a = j[2]!, b = j[3]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ut: P = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  let n: P = [-ut[1], ut[0]]; if (n[1] < 0) n = [-n[0], -n[1]];
  const q = (u: number, v: number): P => [a[0] + (ut[0] * u + n[0] * v) * Hf, a[1] + (ut[1] * u + n[1] * v) * Hf];
  return cw([q(-0.035, -0.03), q(0.09, -0.012), q(0.112, 0.022), q(-0.04, 0.03)]);
}
const box = (pts: P[]): [number, number, number, number] => { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys); return [x0, y0, Math.max(...xs) - x0, Math.max(...ys) - y0]; };
type RGB3 = [number, number, number];
const rgb = (hex: string): RGB3 => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

type Cel = (pts: P[], fill: string, o?: { lines?: P[][]; noShadow?: boolean; line?: false }) => void;
type Draw = (fn: () => void) => void;
/**
 * The head, in its own frame (u down the face, v toward the facing, in head radii): the back hair mass, the face
 * (a round skull, the brow, the cheek and the jaw's point toward the facing, its one shadow), the ear, the eyes (the
 * near one whole, the far one foreshortened at the face's edge, two catchlights at most, the lid heavy), the brow and
 * the mouth, then the crown and its bangs in chunks with one hard sheen band; or a cap, a helmet, a chef's hat.
 */
function drawHead(c: Ctx, s: ColorScript, sk: Skeleton, hair: Hair, o: { cel: Cel; draw: Draw; ink: boolean; outer: number; inner: number; blink: boolean; t: number; parts: FigureParts }) {
  const { f, Hf } = sk, r = sk.headR, fig = s.figure, up: P = [f * Math.sin(sk.headTilt), -Math.cos(sk.headTilt)], front: P = [-up[1] * f, up[0] * f];
  const H = (u: number, v: number): P => [sk.head[0] + (-up[0] * u + front[0] * v) * r, sk.head[1] + (-up[1] * u + front[1] * v) * r];
  const arc = (u0: number, v0: number, ru: number, rv: number, a0: number, a1: number, n: number): P[] => Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a0, a1, i / n); return H(u0 - Math.cos(a) * ru, v0 + Math.sin(a) * rv); });
  if (hair !== 'helmet' && hair !== 'cap') o.cel(cw([H(-1.15, -0.25), H(-0.85, -1.0), H(-0.1, -1.18), H(0.65, -1.02), H(hair === 'long' ? 1.9 : 0.95, hair === 'long' ? -1.05 : -0.6), H(hair === 'long' ? 1.7 : 0.5, -0.2), H(0.0, 0.2), H(-0.7, 0.45)]), fig.hair, { noShadow: true });
  const face = cw([...arc(0, 0, 1, 1, -2.3, 1.3, 16), H(0.35, 0.98), H(0.72, 0.86), H(0.97, 0.6), H(0.88, 0.2), H(0.55, -0.3)]);
  o.cel(face, fig.skin);
  o.parts.head = face;
  if (!o.ink && Hf >= 260) {
    o.cel(cw(arc(0.12, -0.18, 0.2, 0.13, 0, TAU, 10).slice(0, 10)), hexOf(mixRGB(rgb(fig.skin), roleRGB(s, 'ink'), SHADOW)), { line: false });
    const eye = (u: number, v: number, w: number) => {
      const e = H(u, v), rot = Math.atan2(front[1], front[0]), eh = r * 0.17;
      if (o.blink) { brushStroke(c, [H(u, v - w), H(u + 0.02, v + w)], o.inner * 2.2, o.inner * 2.2, fig.hair); return; }
      c.save();
      c.fillStyle = fig.sclera; c.beginPath(); c.ellipse(e[0], e[1], r * w, eh, rot, 0, TAU); c.fill();
      const ir = H(u + 0.02, v + w * 0.25);
      c.beginPath(); c.ellipse(e[0], e[1], r * w, eh, rot, 0, TAU); c.clip();
      c.fillStyle = fig.iris; c.beginPath(); c.arc(ir[0], ir[1], r * 0.14, 0, TAU); c.fill();
      c.fillStyle = fig.hair; c.beginPath(); c.arc(ir[0], ir[1], r * 0.07, 0, TAU); c.fill();
      const cl = H(u - 0.06, v + w * 0.12);
      c.fillStyle = s.colors[lightest(s)]; c.fillRect(cl[0] - r * 0.035, cl[1] - r * 0.035, r * 0.07, r * 0.06);
      c.restore();
      // the upper lid, heavy, and its lash past the outer corner
      brushStroke(c, [H(u - 0.15, v - w * 1.05), H(u - 0.2, v), H(u - 0.13, v + w * 1.2)], o.inner * 3.6, o.inner * 2, fig.hair, { taper: [0.1, 0.3] });
    };
    o.draw(() => {
      eye(0.2, 0.46, 0.25);
      eye(0.18, 0.88, 0.1);
      brushStroke(c, [H(-0.22, 0.26), H(-0.3, 0.5), H(-0.26, 0.7)], o.inner * 2.6, o.inner * 1.2, fig.hair, { taper: [0.3, 0.3] });
      brushStroke(c, [H(0.68, 0.62), H(0.7, 0.8)], o.inner * 1.6, o.inner, hexOf(mixRGB(rgb(fig.skin), roleRGB(s, 'ink'), 0.55)), { taper: [0.3, 0.3] });
    });
  }
  if (hair === 'cap') {
    o.cel(cw([...arc(-0.05, -0.1, 1.08, 1.08, -1.75, 1.35, 12)]), heroTone(s, 'accent'));
    o.cel(cw([H(-0.42, 0.7), H(-0.3, 1.55), H(-0.14, 1.5), H(-0.18, 0.7)]), heroTone(s, 'dark'));
  } else if (hair === 'helmet') {
    o.cel(cw(arc(-0.05, 0, 1.22, 1.22, 0, TAU, 28).slice(0, 28)), heroTone(s, 'light'));
    o.cel(cw([H(-0.35, 0.05), H(-0.35, 1.15), H(0.75, 1.0), H(0.7, 0.15)]), heroTone(s, 'dark'), { noShadow: true });
    o.draw(() => brushStroke(c, [H(-0.15, 0.45), H(0.4, 0.95)], o.inner * 3, o.inner * 2, paint(s, lightest(s), { alpha: 0.6 })));
  } else if (hair === 'chef') {
    o.cel(cw([H(-0.7, -0.95), H(-0.7, 0.95), H(-2.0, 1.05), H(-2.45, 0.45), H(-2.25, -0.4), H(-2.4, -1.05), H(-1.7, -1.25)]), heroTone(s, 'light'));
    o.cel(cw([H(-1.0, -0.95), H(-1.0, 0.95), H(-0.62, 0.95), H(-0.62, -0.95)]), heroTone(s, 'light'));
  } else {
    // the crown and its bangs: three chunks over the brow toward the facing; one hard sheen band across the crown
    const crown = cw([H(-0.2, -1.12), H(-1.0, -0.75), H(-1.2, 0.05), H(-0.95, 0.75), H(-0.25, 1.08), H(-0.5, 0.72), H(0.05, 0.82), H(-0.28, 0.45), H(0.22, 0.3), H(-0.32, 0.12), H(-0.25, -0.35), H(0.45, -0.85)]);
    o.cel(crown, fig.hair, { noShadow: true });
    o.draw(() => { c.save(); c.clip(pathOf(crown)); brushStroke(c, arc(0, -0.05, 0.78, 0.78, -1.1, 0.5, 8), r * 0.16, r * 0.1, paint(s, 'moon', { alpha: 0.75 }), { taper: [0.3, 0.3] }); c.restore(); });
  }
}

/** The near hand's grip: the frame a prop is drawn in (u along the forearm past the wrist, v across), in figure heights. */
function grip(sk: Skeleton) {
  const wr = sk.armN[2]!, tip = sk.armN[3]!, an = Math.atan2(tip[1] - wr[1], tip[0] - wr[0]) + sk.hand, o = lerpP(wr, tip, 0.6), cs = Math.cos(an), sn = Math.sin(an);
  return { L: (u: number, v: number): P => [o[0] + (cs * u - sn * v) * sk.Hf, o[1] + (sn * u + cs * v) * sk.Hf], wr, tip };
}
/** A prop's shapes in the hand (back to front: [outline, tone]), its leading outline and its far tip. */
function propGeometry(prop: Prop, sk: Skeleton): { shapes: [P[], HeroTone | 'glow'][]; lead: P[]; tip: P | null } {
  const { L, wr, tip } = grip(sk), Hf = sk.Hf;
  const quad = (u0: number, u1: number, v0: number, v1: number) => cw([L(u0, v0), L(u1, v0), L(u1, v1), L(u0, v1)]);
  switch (prop) {
    case 'sword': { const blade = cw([L(0.02, -0.008), L(0.62, -0.006), L(0.67, 0), L(0.62, 0.008), L(0.02, 0.008)]); return { shapes: [[quad(-0.1, 0.02, -0.012, 0.012), 'dark'], [quad(0, 0.025, -0.03, 0.03), 'accent'], [blade, 'light']], lead: blade, tip: L(0.67, 0) }; }
    case 'pan': { const pan = cw([L(0.12, -0.024), L(0.27, -0.03), L(0.29, 0), L(0.27, 0.024), L(0.12, 0.018)]); return { shapes: [[quad(-0.02, 0.12, -0.008, 0.008), 'dark'], [pan, 'metal']], lead: pan, tip: L(0.2, -0.03) }; }
    case 'hammer': { const head = quad(0.26, 0.36, -0.06, 0.05); return { shapes: [[quad(-0.06, 0.3, -0.01, 0.01), 'body'], [head, 'metal']], lead: head, tip: L(0.36, 0) }; }
    case 'torch': { const flame = cw(Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * TAU; return L(0.16 + Math.cos(a) * 0.04, Math.sin(a) * 0.03); })); return { shapes: [[quad(-0.04, 0.12, -0.012, 0.012), 'dark'], [flame, 'glow']], lead: flame, tip: L(0.2, 0) }; }
    case 'none': return { shapes: [], lead: [], tip: null };
    default: {
      // a bag, a parcel or a phone held in or hanging from the hand
      const w = prop === 'phone' ? 0.04 : prop === 'bag' ? 0.13 : 0.16, h = prop === 'phone' ? 0.075 : 0.12, c0 = lerpP(wr, tip, 1.1);
      const shape = cw([[c0[0] - (w * Hf) / 2, c0[1] - 0.01 * Hf], [c0[0] + (w * Hf) / 2, c0[1] - 0.01 * Hf], [c0[0] + (w * Hf) / 2, c0[1] + h * Hf], [c0[0] - (w * Hf) / 2, c0[1] + h * Hf]]);
      return { shapes: [[shape, prop === 'phone' ? 'dark' : prop === 'bag' ? 'accent' : 'body']], lead: shape, tip: [c0[0], c0[1] + h * Hf] };
    }
  }
}
/** Draws what the near hand holds (a torch's flame and a phone's screen glow), its outline and far tip into `parts`. */
function drawProp(c: Ctx, s: ColorScript, prop: Prop, sk: Skeleton, o: { cel: Cel; draw: Draw; ink: boolean; parts: FigureParts; outer: number }) {
  const g = propGeometry(prop, sk);
  for (const [pts, tone] of g.shapes) {
    if (tone === 'glow') { if (o.ink) { c.fillStyle = '#fff'; c.fill(pathOf(pts)); } else o.draw(() => glow(c, (gc) => { gc.fillStyle = s.colors.practical; gc.fill(pathOf(pts)); }, { radius: 30, alpha: 0.8 })); continue; }
    o.cel(pts, heroTone(s, tone));
  }
  if (prop === 'sword') o.draw(() => { const { L } = grip(sk); brushStroke(c, [L(0.1, -0.003), L(0.58, -0.003)], 1.5, 0.5, s.colors[lightest(s)]); });
  if (prop === 'phone' && g.lead.length) o.draw(() => { const [x, y, w, h] = box(g.lead); c.fillStyle = s.colors.practical; c.fillRect(x + w * 0.12, y + h * 0.1, w * 0.76, h * 0.8); });
  o.parts.prop = g.lead;
  o.parts.propTip = g.tip;
}

/**
 * The outline of what leads an action, at a skeleton, without drawing (motionSmear's shapeAt): the prop, the near
 * hand or the near foot.
 */
export function leadShape(spec: FigureSpec, sk: Skeleton, lead: FigureLead): P[] {
  if (lead === 'prop' && (spec.prop ?? 'none') !== 'none') return propGeometry(spec.prop!, sk).lead;
  return lead === 'footN' ? footOutline(sk.legN, sk.Hf) : handOutline(sk.armN, sk.Hf);
}
/** The far tip of what leads an action (the blade's point, the pan, the hand, the toe): where it strikes. */
export function leadTip(spec: FigureSpec, sk: Skeleton, lead: FigureLead): P {
  if (lead === 'prop' && (spec.prop ?? 'none') !== 'none') return propGeometry(spec.prop!, sk).tip ?? sk.armN[3]!;
  return lead === 'footN' ? sk.legN[3]! : sk.armN[3]!;
}


/** Whether the figure blinks at t: a 2-frame blink every 2.4-3.6 s (seeded), only inside a hold. @internal */
export function blinkAt(t: number, seed = 3): boolean {
  const f = frameIdx(t), period = Math.round((2.4 + 1.2 * hash(seed, 1)) * FPS);
  return ((f % period) + period) % period < 2;
}
