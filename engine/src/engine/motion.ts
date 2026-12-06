// Motion tokens: one vocabulary of curves, durations and staggers for every move in a film, the way a
// studio's motion system names them (the CSS cubic-beziers each curve stands for are noted). Every frame
// stays a pure function of film time: these are curves of t, never clocks. A brand's own curves (src/look.ts
// MOTION, from its films) replace the house ones under the same names.
//
//   const k = EASE.enter(clamp((t - said) / DUR.move));                // a word, a chip, a bar lands
//   const p = act(t, hit - 0.4, 0.4);                                    // a slam: wind-up, the move, overshoot, settle
//   items.forEach((it, i) => draw(it, said + i * STAGGER.item));
//   return { ...impact(f.t, hit) };                                      // the contact: a 3 px kick and a 1.5% punch
//
// Motion is hierarchy in time: what moves is what the eye reads now. One hero move a beat (a scene's entrance runs 20-40
// frames, DUR.hero); its followers trail 1-2 frames each (1 reads as a whip, 2 softer: follow(), stagger()), travel less
// and differ in curve; the next move is keyed before the last one ends, and a drift runs under the holds. Everything
// landing together on one curve and one stagger is web animation (lib/filmMeasure.js easeNotes counts it).
//
// THE RULE: opacity and colour never bounce; position, scale and rotation may overshoot (spring damping 0.5-0.85,
// EASE.pop, act's `over`: 5-15%), type too when the type is the object. A START or STOP at full speed reads as a
// render: constant-speed travel between them is linear by nature (EASE.drift). A chart's geometry never overshoots
// its value; the camera never bounces back past its framing (a whip's settle may overshoot 2-4%).
import { FPS } from '../format';
import { MOTION } from '../look';
import { ease, hash, noise1, TAU } from './util';
import { logMotion, motionScene } from './motionlog';

/**
 * cubic-bezier(x1, 0 .. 1) as a curve of t: the bezier's x solved for t by Newton's steps, then by halving
 * where those stall (to ~1e-7), and its y read there. Built once; needs nothing from util.
 */
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (s: number) => ((ax * s + bx) * s + cx) * s, Y = (s: number) => ((ay * s + by) * s + cy) * s;
  return (t: number) => {
    const x = Math.min(1, Math.max(0, t));
    let s = x;
    for (let i = 0; i < 8; i++) {
      const e = X(s) - x, d = (3 * ax * s + 2 * bx) * s + cx;
      if (Math.abs(e) < 1e-7) return Y(s);
      if (Math.abs(d) < 1e-6) break;
      s -= e / d;
    }
    let lo = 0, hi = 1;
    s = x;
    for (let i = 0; i < 40 && Math.abs(X(s) - x) >= 1e-7; i++) {
      if (X(s) < x) lo = s; else hi = s;
      s = (lo + hi) / 2;
    }
    return Y(s);
  };
}

// (the brand's curve for a role, else the house's: a brand curve is a bezier from look.ts MOTION)
const brand = (role: 'enter' | 'exit' | 'move' | 'pop', house: (t: number) => number) => {
  const c = MOTION.curves[role];
  return c ? bezier(c[0], c[1], c[2], c[3]) : house;
};

/** Where EASE.whip is fastest and the cut hides: 15 of its 23 frames. */
export const WHIP_CUT = 15 / 23;
// (its travel at the cut, so the cubic ramp's speed there equals the quart settle's)
const WHIP_SHARE = (4 * WHIP_CUT) / (3 * (1 - WHIP_CUT) + 4 * WHIP_CUT);

// (each curve calls util's `ease` when it runs, not when this module loads: util re-exports this module,
// so either may load first)
/** The motion system's curves (t in 0..1). Only `pop` (and `anticipate`'s wind-up) leaves the span: use them for position, scale or rotation only. */
export const EASE = {
  /**
   * An entrance: fast off the mark, a long soft landing (out-cubic, cubic-bezier(0.33, 1, 0.68, 1)). Over 0.7 s it is the
   * measured pro title move: 47% of its travel in the first 4 frames, 82% by frame 9, settled by 17, no wind-up; at a UI's
   * 0.3 s the same curve is a web transition. out-expo starts at 7x the mean speed and teleports a short move.
   */
  enter: brand('enter', (t: number) => ease.outCubic(t)),
  /** A gentler entrance for large or slow things (out-quint, cubic-bezier(0.22, 1, 0.36, 1)). */
  enterSoft: (t: number) => ease.outQuint(t),
  /** A snap you mean, a UI toggle or a stamp: out-expo, cubic-bezier(0.16, 1, 0.3, 1), most of its travel in its first frames. */
  snap: (t: number) => ease.outExpo(t),
  /** A move from one rest to another, and the camera's (in-out-quart, cubic-bezier(0.76, 0, 0.24, 1)). */
  move: brand('move', (t: number) => ease.inOutQuart(t)),
  /** An exit: eases out of rest, leaves at speed (in-expo, cubic-bezier(0.7, 0, 0.84, 0)). */
  exit: brand('exit', (t: number) => ease.inExpo(t)),
  /** Constant speed: a drift, a ticker, travel between a start and a stop (linear is no ease, it is how a conveyor moves). */
  drift: (t: number) => t,
  /** A fall: speeds up as gravity does and meets its mark at speed (in-quad). */
  fall: (t: number) => ease.inQuad(t),
  /** A throw: leaves the hand fast and lands soft, between enter and drift (cubic-bezier(0.2, 0.6, 0.35, 1)). */
  throw: bezier(0.2, 0.6, 0.35, 1),
  /** A wind-up before the move: dips 4.5% back first, then runs on to 1 (in-back, overshoot 1.1). Position, scale or rotation only. */
  anticipate: (t: number) => ease.inBack(t, 1.1),
  /**
   * A pop past the mark and back, 6% over at ~62% of its time (an out-back of overshoot 1.2825; the CSS
   * default, cubic-bezier(0.34, 1.56, 0.64, 1), goes 10% over): position, scale or rotation only.
   */
  pop: brand('pop', (t: number) => ease.outBack(t, 1.2825)),
  /**
   * A burst between two rests: a short ease off, 65% of the travel in a burst at 20-38% of the time, the last quarter
   * a long settle (a container opening into the next picture, an object thrown past the lens: seams' morph and pass).
   */
  burst: (t: number) => {
    const x = Math.min(1, Math.max(0, t));
    if (x < 0.2) return 0.1 * ease.inCubic(x / 0.2);
    if (x < 0.38) return 0.1 + 0.65 * ((x - 0.2) / 0.18);
    return 0.75 + 0.25 * ease.outQuart((x - 0.38) / 0.62);
  },
  /**
   * A whip pan as a pro's measures (a whip cued by a real head turn): a cubic ramp over the first WHIP_CUT (65%) of
   * the time, about 15 frames of a 23-frame whip, to its fastest at the cut (3.3x its mean speed, 71% of the travel),
   * then a quart settle of about 8 frames, the speed unbroken through the cut. Swap the pictures at WHIP_CUT, inside
   * the peak blur: the renderer's sub-frames smear it (a Canvas2D layer blurs through layer.at(f), gl.ts).
   */
  whip: (t: number) => {
    const x = Math.min(1, Math.max(0, t));
    if (x < WHIP_CUT) return WHIP_SHARE * (x / WHIP_CUT) ** 3;
    return WHIP_SHARE + (1 - WHIP_SHARE) * ease.outQuart((x - WHIP_CUT) / (1 - WHIP_CUT));
  },
  /**
   * A long camera move that reads as made by hand: eases off its rest, does most of its travel early and
   * settles slowly (cinetic's E.cam, cubic-bezier(0.48, 0.1, 0, 0.9)): a scale claim, a de-skew, a pull back.
   */
  cam: bezier(0.48, 0.1, 0, 0.9),
  /** A slow push or slide that never snaps: gentle at both ends, near-linear between (E.dolly, cubic-bezier(0.35, 0, 0.65, 1)). */
  dolly: bezier(0.35, 0, 0.65, 1),
  /**
   * A fall or a morph that meets its mark at speed: accelerates into contact and stops there, no settle (E.contact,
   * cubic-bezier(0.55, 0, 0.9, 0.55); its end slope is 4.5): into a cut, onto a grid, a shape landing in the next.
   */
  contact: bezier(0.55, 0, 0.9, 0.55),
} as const;

const PACE = Math.max(0.2, MOTION.pace || 1);
/**
 * Durations in seconds (at 30 fps a frame is 0.033 s); a brand's pace (look.ts MOTION) scales them all. A move's time
 * grows with the distance it covers on the 1080-wide frame (about 0.8x for 50 px, 1.3x for 200 px, 1.8-2x across it):
 * a long move at a short move's time reads as a jump cut.
 */
export const DUR = {
  /** Feedback on a hit (a tick, a flash, a nudge): 0.15 s, 4-5 frames. */
  feedback: 0.15 * PACE,
  /** A move between rests, a word or chip landing: 0.35 s. */
  move: 0.35 * PACE,
  /** A data mark building to its value (a bar growing, a level filling): 0.5 s. */
  build: 0.5 * PACE,
  /** The beat's hero move (the one thing the frame is about): 0.75 s (0.6-0.9). */
  hero: 0.75 * PACE,
  /** An exit runs 0.55x its entrance (things leave faster than they arrive). */
  exit: (enter: number) => enter * 0.55,
  /** A camera move between framings: 1.4 s (1.0-2.0; under 0.8 s it teleports, over 2.5 s it drags). */
  camera: 1.4 * PACE,
  /** A dive or a landing onto a detail: 0.8 s (0.6-1.0; under 0.5 s it reads as a cut). */
  dive: 0.8 * PACE,
  /** The least a framing holds once the camera lands, before it moves again: 1 s (1.5-2 s reads best). */
  dwell: 1 * PACE,
} as const;

/** Offsets between siblings in a sequence (seconds). */
export const STAGGER = {
  /** Letter by letter: one frame (1/30 s). */
  letter: 1 / 30,
  /** Word by word: 0.08 s (60-120 ms reads as a phrase, not a list). */
  word: 0.08 * PACE,
  /** Items in a set (bars, cells, rows): 0.05 s (40-80 ms). */
  item: 0.05 * PACE,
  /**
   * The stagger that lands a whole set of n items within 0.5 s, 0.06 s at most (past 9 items, wipe the set on instead):
   * items overlap rather than queue, heavier ones travel further (60-80 px) than light ones (30-50 px), and a callout
   * grows out of its marker.
   */
  set: (n: number) => Math.min(0.06 * PACE, 0.5 / Math.max(1, n)),
} as const;

/** Where a stagger spreads from: a point ([x, y] or [x, y, z]), the set's centre or its edges, its first or last item, its axis' start or end. */
export type StaggerFrom = 'start' | 'end' | 'center' | 'edges' | number[];
export interface StaggerOpts {
  from?: StaggerFrom;
  /** Seconds from the first item's start to the last's (default: STAGGER.set(n) x (n - 1), at least one frame an item). */
  span?: number;
  /** The curve distance is read through (default out-cubic, ease.outCubic: the near ones go close together, the far ones open out). */
  ease?: (x: number) => number;
  /** A seeded +- share of one item's mean gap (default 0.35): the hand in the timing; 0 is a machine. */
  jitter?: number;
  seed?: number;
}
/**
 * Each item's delay (seconds from the set's start) by WHERE it is, never its index: the distance of
 * `pos[i]` from `from` (a point, the bounding box's centre, its edges, or along x for 'start'/'end'), read 0..1
 * through `ease`, times `span`, plus a seeded jitter. A linear index order with no spread reads as a template; this
 * is the one distribution the text animator (type.ts animateText) and the cloner (mograph.ts effect) share.
 */
export function stagger(pos: ArrayLike<number>[], o: StaggerOpts = {}): number[] {
  const n = pos.length;
  if (!n) return [];
  const dim = Math.max(...Array.from(pos, (p) => p.length));
  const lo = Array(dim).fill(Infinity), hi = Array(dim).fill(-Infinity);
  for (const p of pos) for (let k = 0; k < dim; k++) { lo[k] = Math.min(lo[k], p[k] ?? 0); hi[k] = Math.max(hi[k], p[k] ?? 0); }
  const mid = lo.map((v, k) => (v + hi[k]) / 2), from = o.from ?? 'center';
  const d = Array.from(pos, (p) => {
    const at = (k: number) => p[k] ?? 0;
    if (from === 'start') return at(0) - lo[0];
    if (from === 'end') return hi[0] - at(0);
    const c = Array.isArray(from) ? from : mid;
    const r = Math.hypot(...Array.from({ length: dim }, (_, k) => at(k) - (c[k] ?? 0)));
    return from === 'edges' ? -r : r;
  });
  const dLo = Math.min(...d), dHi = Math.max(...d), span = o.span ?? STAGGER.set(n) * (n - 1), e = o.ease ?? ease.outCubic;
  const gap = n > 1 ? span / (n - 1) : 0, j = o.jitter ?? 0.35, seed = o.seed ?? 7;
  return d.map((v, i) => Math.max(0, e(dHi > dLo ? (v - dLo) / (dHi - dLo) : 0) * span + (hash(seed, i) * 2 - 1) * j * gap));
}

/**
 * A damped spring released at t = 0, from rest at 0 toward 1 (closed form, so any frame is computed on its
 * own). `zeta` is the damping ratio (0.75 default: ~3% overshoot; 0.7-0.85 for position and scale, never
 * opacity or colour; >= 1 is critically damped, no overshoot), `freq` the natural frequency in Hz
 * (2.2 default: settled within ~2% by 0.4 s; higher settles faster), `v0` the starting speed in distances a
 * second (0: from rest; a mark given a new target mid-move starts from where it is with its speed there,
 * `v0 = speed / (to - from)`, so it never stops dead and starts again). 0 for t <= 0.
 */
export function spring(t: number, zeta = 0.75, freq = 2.2, v0 = 0) {
  if (t <= 0) return 0;
  const w = TAU * freq;
  if (zeta >= 1) return 1 - Math.exp(-w * t) * (1 + (w - v0) * t);
  const wd = w * Math.sqrt(1 - zeta * zeta);
  return 1 - Math.exp(-zeta * w * t) * (Math.cos(wd * t) + ((zeta * w - v0) / wd) * Math.sin(wd * t));
}

/** A spring's speed at t (spring()'s derivative, distances a second): what a retarget passes on as `v0`. */
export function springV(t: number, zeta = 0.75, freq = 2.2, v0 = 0) {
  if (t < 0) return 0;
  const w = TAU * freq;
  if (zeta >= 1) return Math.exp(-w * t) * (v0 + w * (w - v0) * t);
  const a = zeta * w, b = w * Math.sqrt(1 - zeta * zeta), B = (a - v0) / b;
  return Math.exp(-a * t) * (v0 * Math.cos(b * t) + (a * B + b) * Math.sin(b * t));
}

// ---- physics: the weight of a move (anticipation, overshoot, follow-through, impact), pure in t ----

export interface ActOpts {
  /** The wind-up's depth, a share of the travel (default 0.05: 3-6% back first; 0 for none). */
  antic?: number;
  /**
   * The overshoot past the mark, a share of the travel (default 0.08; 5-15% for a mark, 2-4% for a camera's settle). The
   * material sets it: metal and glass land with none, paper and card 3-5%, rubber 15-25%, liquid about 5% over 1.5x the
   * time, smoke and gas none over 2x the time.
   */
  over?: number;
  /** Seconds the settle back onto the mark takes (default 0.25). */
  settle?: number;
  /** Seconds the wind-up takes, inside `dur` (default 4 frames, at most 40% of `dur`). */
  wind?: number;
  /** The curve of the action itself, 0 to 1 (default in-out cubic: it speeds up out of the wind-up). */
  ease?: (t: number) => number;
}

/**
 * A move with weight, as a share of its travel (0 at rest before, 1 at rest after): from t0 it winds up (dips `antic`
 * back over 4 frames, stopping at the bottom), runs the action on `ease` to `1 + over` at t0 + dur, and settles back
 * onto 1 on a damped spring over `settle` s (released at rest at the peak: no jolt). It first reaches 1 about
 * three quarters of the way through the action. Move a position, a scale or a rotation on it, never opacity or colour:
 * `x = a + (b - a) * act(t, said - 0.35, 0.35)`.
 */
export function act(t: number, t0: number, dur: number, o: ActOpts = {}) {
  if (!(t > t0)) return 0;
  const antic = o.antic ?? 0.05, over = o.over ?? 0.08, settle = o.settle ?? 0.25;
  const wind = antic > 0 ? Math.min(o.wind ?? 4 / FPS, dur * 0.4) : 0, tg = t0 + wind, te = t0 + dur;
  if (t < tg) return -antic * ease.outQuad((t - t0) / wind);
  const fn = o.ease ?? ease.inOutCubic;
  if (t < te) return -antic + (1 + over + antic) * fn((t - tg) / Math.max(1e-6, te - tg));
  // (released at rest at the overshoot's peak: the spring's own settle, over the 2% band in `settle` s)
  const zeta = 0.7;
  return 1 + over * (1 - spring(t - te, zeta, 4 / (zeta * TAU * Math.max(0.05, settle))));
}

export interface FollowOpts extends Omit<ActOpts, 'antic' | 'wind'> {
  /** Seconds it starts after the leader (default 2 frames; 1 reads as a whip, 3-6 as pulled along). */
  lag?: number;
  /** How far it travels over the leader's travel (default 0.6; 0.5-0.7). */
  share?: number;
}

/**
 * A secondary element's move (a tail, a label, a shadow, the card behind): the leader's `act` on the same t0 and dur,
 * `lag` s later, travelling `share` as far and overshooting more (default 12%): follow-through, as a share of the
 * leader's travel (so a distance is `follow(...) * (b - a)`).
 */
export function follow(t: number, t0: number, dur: number, o: FollowOpts = {}) {
  return (o.share ?? 0.6) * act(t, t0 + (o.lag ?? 2 / FPS), dur, { antic: 0, over: o.over ?? 0.12, settle: o.settle, ease: o.ease });
}

export interface KickOpts {
  /** The jolt in screen px along its direction (a keystroke 2, a stamp 24). */
  px?: number;
  /** The direction it kicks along, radians (default a direction of the seed's, so no two hits are the same figure). */
  dir?: number;
  /** The roll, degrees at most (default 0.02 a px up to 0.6). */
  roll?: number;
  /** The zoom kick, a share (default 0.0007 a px up to 0.02). */
  zoom?: number;
  /** Seconds its strength halves in (default 0.08). */
  hl?: number;
  /** Seeds the direction and the noise that shapes the decay (default 3). */
  seed?: number;
}

/**
 * A hit's jolt at t, a pure function of time: an impulse at t0 along `dir` (the frame displaced by `px`, rebounding
 * as it dies, a noise wobble in it and a little across), with its roll and zoom kick, decaying over `hl`. Not a sine's
 * fixed figure-eight: an impulse, shaped by noise. { x, y (screen px), roll (radians), zoom (1 + the kick) }; the
 * identity before t0. Read it per motion-blur sub-frame (the engine does: a frame's shake, zoom and roll are
 * averaged over the shutter) and the hit smears along its direction as a camera's does.
 */
export function kick(t: number, t0: number, o: KickOpts = {}) {
  if (!(t >= t0)) return { x: 0, y: 0, roll: 0, zoom: 1 };
  const px = o.px ?? 3, hl = Math.max(1e-3, o.hl ?? 0.08), seed = o.seed ?? 3;
  const dir = o.dir ?? hash(t0, seed) * TAU, tau = t - t0, env = Math.pow(0.5, tau / hl);
  const rollDeg = o.roll ?? Math.min(0.6, 0.02 * px), zoomK = o.zoom ?? Math.min(0.02, 0.0007 * px);
  const along = env * (0.65 * Math.cos(TAU * 8 * tau) + 0.35 * noise1(tau * 40, seed));
  const across = env * 0.3 * noise1(tau * 33 + 9.7, seed + 1);
  const c = Math.cos(dir), s = Math.sin(dir), side = hash(t0, seed + 5) < 0.5 ? -1 : 1;
  return {
    x: px * (along * c - across * s), y: px * (along * s + across * c),
    roll: env * side * ((rollDeg * Math.PI) / 180) * (0.6 + 0.4 * noise1(tau * 29 + 3.1, seed + 2)),
    zoom: 1 + zoomK * env,
  };
}

/**
 * The envelope of a hit at t, a pure function of time (claude-launchvideo's hitPulse, MIT, Copyright (c) 2026 Leonxlnx): 0 before
 * t0, rising to 1 in `attack` seconds (a quarter sine: the picture peaks as its sound does, not as it starts), then decaying
 * exponentially with time constant `tau`. Scale a punch with it (1 + 0.015 * hit), a pulse (a dot grows 30%), a glow; two hits close
 * together are the larger of the two (Math.max), never their sum. { attack: 0.033, tau: 0.083 } seconds by default.
 */
export function hitPulse(t: number, t0: number, o: { attack?: number; tau?: number } = {}) {
  const attack = Math.max(1e-3, o.attack ?? 0.033), tau = Math.max(1e-3, o.tau ?? 0.083), x = t - t0;
  if (!(x > 0) || x > attack + 6 * tau) return 0;
  return x < attack ? Math.sin((x / attack) * (Math.PI / 2)) : Math.exp(-(x - attack) / tau);
}

/**
 * The time a spring (spring()'s `zeta` and `freq`) first reaches `share` of its travel: 0.5 is where the eye sees it pop, 0.97 where
 * it lands (claude-launchvideo places each spring so its pop falls on the beat its sound uses). Start the spring at the beat minus this.
 * null for a share outside 0..1 exclusive.
 */
export function springTime(zeta = 0.75, freq = 2.2, share = 0.5) {
  if (!(share > 0 && share < 1)) return null;
  // (the spring rises without turning back to its first peak, which is past 1: the first step at or over `share` is the crossing)
  const dt = 1 / (freq * 400);
  let lo = 0, hi = dt;
  while (spring(hi, zeta, freq) < share && hi < 60) { lo = hi; hi += dt; }
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (spring(mid, zeta, freq) < share) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

/**
 * An item on a picker wheel (a reel of lines that turns one statement home at a time: claude-launchvideo's reel, MIT): item `i`
 * of a drum at position `pos` (in items: 0 has the first at the front, 1.5 is half way between the second and the third) stands at the
 * angle (i - pos) * step round a cylinder of `radius` px about the horizontal axis. { y: px from the front's middle (radius * sin a),
 * squash: the item's height as a share of its own (cos a: it turns away from you), alpha: 0..1 (cos a squared; 0 past the sides), angle }.
 * Move `pos` with an ease between whole numbers (EASE.move, a spring) and draw each item at y, scaled in height by squash.
 */
export function drum(i: number, pos: number, o: { step?: number; radius?: number } = {}) {
  const step = o.step ?? 0.22, radius = o.radius ?? 500, a = (i - pos) * step, c = Math.cos(a);
  return { y: radius * Math.sin(a), squash: Math.max(0, c), alpha: c > 0 ? c * c : 0, angle: a };
}

/**
 * The contact of a hero hit, ready to spread into a scene's render() return: a 3 px kick, a 1.5% punch and a hair of roll,
 * decaying over 4 frames. A contact lands in picture and in sound on the same frame: pass the frame the sound is on.
 *   return { ...impact(f.t, hit) };
 */
export function impact(t: number, tHit: number, o: KickOpts = {}) {
  const k = kick(t, tHit, { px: 3, zoom: 0.015, roll: 0.1, hl: 1 / FPS, ...o });
  return { shake: [k.x, k.y] as [number, number], zoom: k.zoom, roll: k.roll };
}

export interface ArcOpts {
  /** How far the path bows sideways, a share of the travel (default 0.25: its middle 12.5% of the travel off the straight line; negative to the other side; 0 is straight). */
  bend?: number;
  /** Turn to face the way it is going (an arrow, a plane): `angle` then follows the path's heading. */
  orient?: boolean;
  /** The lean into the curve, radians at the middle (a card that flies in on a curve and lands square: 0 at both ends). */
  bank?: number;
}

/**
 * A point on a curved path from `a` to `b` at progress `k` (0..1, eased by the caller: `arc(EASE.throw(u), a, b)`), a
 * quadratic bezier whose control point is the midpoint pushed sideways by `bend` of the travel (positive bows to the
 * left of the way it goes, y down). { x, y, angle (radians: the heading when `orient`, plus the bank's lean) }.
 * Where it is used is the director's choice: a straight slide is right for a UI, an arc for a thing thrown.
 */
export function arc(k: number, a: [number, number], b: [number, number], o: ArcOpts = {}) {
  const u = Math.min(1, Math.max(0, k)), v = 1 - u, bend = o.bend ?? 0.25;
  const cx = (a[0] + b[0]) / 2 + (b[1] - a[1]) * bend, cy = (a[1] + b[1]) / 2 - (b[0] - a[0]) * bend;
  const tx = 2 * v * (cx - a[0]) + 2 * u * (b[0] - cx), ty = 2 * v * (cy - a[1]) + 2 * u * (b[1] - cy);
  return {
    x: v * v * a[0] + 2 * v * u * cx + u * u * b[0],
    y: v * v * a[1] + 2 * v * u * cy + u * u * b[1],
    angle: (o.orient ? Math.atan2(ty, tx) : 0) + (o.bank ?? 0) * Math.sign(bend) * Math.sin(Math.PI * u),
  };
}

/** one stop of a flight(): where a thing is at film time `t`, and how the leg into it goes. */
export interface FlightKey {
  t: number;
  at: [number, number];
  /** The leg into this key bows sideways by this share of its travel (arc's `bend`; default 0.2, 0 straight). */
  bend?: number;
  /** Degrees it turns over the leg into this key (a toss's tumble). */
  spin?: number;
  /** It lands here at speed and hops to rest: the first hop this many px high, then 35% and 12% of it, under gravity. */
  hop?: number;
}

// (gravity for a hop, px/s^2: a 120 px hop lasts 0.4 s)
const HOP_G = 6000;
const hopAt = (u: number, h: number) => {
  for (const k of [1, 0.35, 0.12]) { const d = 2 * Math.sqrt((2 * h * k) / HOP_G); if (u < d) return 4 * h * k * (u / d) * (1 - u / d); u -= d; }
  return 0;
};

/**
 * A thing carried through keyed stops at film time t (a sticker tossed in, a logo swooping across the frame and
 * settling, a mark handed from place to place): each leg runs from its key's time to the next on `act` (a wind-up,
 * an overshoot past the stop along its own curve, a spring settle; `o.act` sets them) along an arc (`bend`), the legs
 * summed so one starting while the last settles carries on without a jolt; a leg with `hop` lands at speed and
 * bounces to rest instead. Before the first key it waits on it. { x, y (screen px), rot (degrees: the legs' spins),
 * heading (radians, its way of travel; 0 at rest) }. Pure in t: give its x, y and rot to any draw that takes a place.
 */
export function flight(t: number, keys: readonly FlightKey[], o: { act?: ActOpts } = {}) {
  const at = (t: number) => {
    let [x, y] = keys[0]!.at, rot = 0;
    for (let i = 1; i < keys.length; i++) {
      const A = keys[i - 1]!, B = keys[i]!, hop = B.hop ?? 0;
      const e = act(t, A.t, Math.max(1e-3, B.t - A.t), hop ? { ...o.act, antic: 0, over: 0, ease: (k) => k } : o.act);
      if (e === 0) break;
      // (the arc's quadratic unclamped, so the wind-up and the overshoot run on along its own curve)
      const [ax, ay] = A.at, [bx, by] = B.at, bend = B.bend ?? 0.2, v = 1 - e;
      const cx = (ax + bx) / 2 + (by - ay) * bend, cy = (ay + by) / 2 - (bx - ax) * bend;
      x += v * v * ax + 2 * v * e * cx + e * e * bx - ax;
      y += v * v * ay + 2 * v * e * cy + e * e * by - ay - (hop && t > B.t ? hopAt(t - B.t, hop) : 0);
      rot += (B.spin ?? 0) * e;
    }
    return { x, y, rot };
  };
  const p = at(t), q = at(t - 1 / 120);
  return { ...p, heading: Math.hypot(p.x - q.x, p.y - q.y) > 1e-3 ? Math.atan2(p.y - q.y, p.x - q.x) : 0 };
}

/**
 * Film time with the picture frozen on a moment and then caught up (video-shotcraft's speed-ramp-freeze,
 * Copyright 2026 Wei Yihao, Apache License 2.0, library/licences/Apache-2.0.txt; modified: redrawn for Canvas2D,
 * numbers only): `t` until `at`; `at` for `hold` s (0.6-1.5, long enough to read what it marks;
 * shorter reads as a stutter), the motion stopping dead; then over `thaw` s (default 0.73, 22 frames) it runs faster than real
 * time and is back on `t` at the end, its speed rising from rest and landing on 1 (no jolt either side), never
 * running backwards. Read every moving part of the frozen picture through it (Cam2D keys, scrollView's t,
 * Footage.at and prepare(), a kit call's t), and draw the marks that point at the frozen moment at the film's
 * own t. Logs `freeze` (t0..t1 the frozen span with its thaw) once: a hold meant to stand still, for the
 * factory's still check. A whole entry's picture time (holds, bursts, reverse) is its `time`: tempo() below.
 */
export function freezeTime(t: number, at: number | undefined, hold: number, thaw = 0.73): number {
  if (at === undefined || !Number.isFinite(at) || !(hold > 0)) return t;
  logMotion({ k: 'freeze', t: at, t0: at, t1: at + hold + thaw, hold });
  return ramped(t, at, hold, 0, thaw);
}

/**
 * Film time with the picture slowed on a moment and then caught up: a speed ramp (awesome-ai-motion's speed-ramp:
 * the approach at speed, the peak read slowly). `t` until `at`; from `at` for `span` s (0.4-1.2) the picture runs at
 * `speed` (0.2-0.5 of real time: the hit, the landing, the number arriving; 0 is freezeTime's hold); then over `thaw`
 * s (default 0.5) it runs faster than real time and is back on `t` at the end, its speed rising from `speed` and
 * landing on 1 (no jolt either side), never running backwards. Read every moving part of the picture through it, as
 * freezeTime's, and keep type and marks on the film's own t. Logs `ramp` (t0..t1 the slowed
 * span with its thaw) once.
 */
export function rampTime(t: number, at: number | undefined, span: number, speed = 0.35, thaw = 0.5): number {
  if (at === undefined || !Number.isFinite(at) || !(span > 0)) return t;
  const v = Math.min(1, Math.max(0, Number.isFinite(speed) ? speed : 0.35));
  logMotion({ k: 'ramp', t: at, t0: at, t1: at + span + thaw, span, speed: v });
  return ramped(t, at, span, v, thaw);
}

/** The picture's time under a slow span of `span` s at speed `v` from `at`, caught up over `thaw` s (freezeTime, rampTime). */
function ramped(t: number, at: number, span: number, v: number, thaw: number): number {
  if (t < at) return t;
  if (t < at + span) return at + v * (t - at);
  const u = (t - at - span) / Math.max(1e-6, thaw);
  if (!(u < 1)) return t;
  // (how far behind the film runs: (1 - v) * span at the thaw's start, falling to 0; its slope is 1 - v there (the
  // picture still at speed v) and 0 at the end (back at speed 1), a smootherstep carrying the catch-up between)
  const s = u * u * u * (u * (u * 6 - 15) + 10), lag = (1 - v) * (span * (1 - s) + thaw * u * (1 - u) * (1 - u));
  return t - lag;
}

// ---- an entry's tempo: its picture's time over the film's (TimelineEntry.time, read by the scene as f.pt) ----

/**
 * One piece of a tempo, over film seconds [at, at + span): `hold` the picture stands still; `ramp` its speed eases
 * (smootherstep, no jolt) from the speed before to `speed` and stays there; `burst` it runs at `speed` (2-8: a rush)
 * and then at the speed before again; `reverse` it runs backwards at the speed before; `stutter` it plays the same
 * `step` s `n` times over, then runs on from its end. Nothing catches up: a hold leaves the picture behind the film
 * by its length, and where it ends is the entry's choice (a ramp back, a burst, the entry's own end).
 */
export interface TempoPiece { k: 'hold' | 'ramp' | 'burst' | 'reverse' | 'stutter'; at: number; span: number; speed?: number; n?: number; step?: number }

// ---- an entry's framing: a punch in or out, a reframe (TimelineEntry.frame, applied by the engine to the whole picture) ----

/**
 * A framing key at film second `t`: the picture scaled `scale` times (1.2: punched in 20%, under 1: punched out, black
 * round it) and re-centred on its point [x, y] (frame fractions, y down; default its centre), reached over the `ease`
 * seconds before t (0: a hard punch on t, as an editor's on a word or a beat).
 */
export interface FrameKey { t: number; scale: number; x?: number; y?: number; ease?: number }
export interface Framing { scale: number; x: number; y: number }

/**
 * An entry's framing over film time from its keys (lib/edit.js writes them from a shot's `frame` in out/edit.json):
 * `E('l4', 'clip', t0, t1, { frame: punch([{ t: word('price'), scale: 1.25, y: 0.4 }]) })`. Before the first key the
 * picture is as drawn; between keys it holds the last; each key eases in (smootherstep) over its `ease`. A scale of 1 or
 * more never shows the picture's edge: the centre is held inside it.
 */
export function punch(keys: FrameKey[]): (t: number) => Framing {
  const K = [...keys].sort((a, b) => a.t - b.t);
  for (const k of K) if (!Number.isFinite(k.t) || !(k.scale > 0)) throw new Error(`punch: a key needs a finite t and a scale over 0 (got t ${k.t}, scale ${k.scale})`);
  const one = (k: FrameKey): Framing => {
    const x = k.x ?? 0.5, y = k.y ?? 0.5, room = k.scale >= 1 ? 0.5 - 0.5 / k.scale : 0.5;
    return { scale: k.scale, x: Math.min(0.5 + room, Math.max(0.5 - room, x)), y: Math.min(0.5 + room, Math.max(0.5 - room, y)) };
  };
  return (t: number) => {
    let v: Framing = { scale: 1, x: 0.5, y: 0.5 };
    for (const k of K) {
      const to = one(k), e = Math.max(0, k.ease ?? 0);
      if (t >= k.t) { v = to; continue; }
      if (e > 0 && t > k.t - e) {
        const u = (t - (k.t - e)) / e, s = u * u * u * (u * (u * 6 - 15) + 10);
        v = { scale: v.scale + (to.scale - v.scale) * s, x: v.x + (to.x - v.x) * s, y: v.y + (to.y - v.y) * s };
      }
      break;
    }
    return v;
  };
}

export const hold = (at: number, dur: number): TempoPiece => ({ k: 'hold', at, span: dur });
export const ramp = (at: number, speed: number, span: number): TempoPiece => ({ k: 'ramp', at, span, speed });
export const burst = (at: number, speed: number, span: number): TempoPiece => ({ k: 'burst', at, span, speed });
export const reverse = (at: number, span: number): TempoPiece => ({ k: 'reverse', at, span });
export const stutter = (at: number, n: number, step: number): TempoPiece => ({ k: 'stutter', at, span: n * step, n, step });

/** ∫0..u of smootherstep: a ramp's share of its speed change covered u of the way through (half at the end). */
const smootherInt = (u: number) => u * u * u * u * (u * (u - 3) + 2.5);

/**
 * An entry's picture time from tempo pieces (hold, ramp, burst, reverse, stutter, in any order, never overlapping):
 * `E('l3', 'clip', t0, t1, { time: tempo([ramp(said('hit')!, 0.3, 0.4), hold(t0 + 2.1, 0.8), burst(t0 + 3, 4, 0.5)]) })`.
 * Before the first piece the picture runs on film time; between pieces at the speed the last left it. Monotone
 * unless it holds a reverse or a stutter. The scene moves on f.pt; motion-blur sub-frames map through the curve too,
 * so a burst blurs more and a hold not at all. Each piece is logged once (motionlog.ts): a hold as `freeze` (a still
 * the film means), the others as `tempo` with their kind and speed.
 */
export function tempo(pieces: TempoPiece[]): (t: number) => number {
  const P = [...pieces].sort((a, b) => a.at - b.at);
  for (const [i, p] of P.entries()) {
    const bad = !Number.isFinite(p.at) || !(p.span > 0) ? 'needs a finite at and a span over 0'
      : (p.k === 'ramp' && !(p.speed! >= 0)) || (p.k === 'burst' && !(p.speed! > 0)) ? 'needs a speed (0 or more for a ramp, over 0 for a burst)'
      : p.k === 'stutter' && !(Number.isInteger(p.n) && p.n! >= 1 && p.step! > 0) ? 'needs n (a whole number, 1 or more) and a step over 0'
      : i > 0 && p.at < P[i - 1]!.at + P[i - 1]!.span - 1e-9 ? `starts at ${p.at} inside the ${P[i - 1]!.k} before it (till ${P[i - 1]!.at + P[i - 1]!.span})`
      : '';
    if (bad) throw new Error(`tempo: ${p.k} at ${p.at} ${bad}`);
  }
  // the picture's advance `tau` s into piece p entered at speed v, and the speed it leaves at
  const run = (p: TempoPiece, tau: number, v: number) =>
    p.k === 'hold' ? 0 : p.k === 'ramp' ? v * tau + (p.speed! - v) * p.span * smootherInt(tau / p.span)
      : p.k === 'burst' ? p.speed! * tau : p.k === 'reverse' ? -v * tau
      : v * (tau >= p.span ? p.step! : tau % p.step!);
  const after = (p: TempoPiece, v: number) => (p.k === 'ramp' ? p.speed! : v);
  const logged = new Set<string>();
  const log = () => {
    const scene = motionScene();
    if (!scene || logged.has(scene)) return;
    logged.add(scene);
    let v = 1;
    for (const p of P) {
      if (p.k === 'hold') logMotion({ k: 'freeze', t: p.at, t0: p.at, t1: p.at + p.span, hold: p.span });
      else logMotion({ k: 'tempo', kind: p.k, t: p.at, t0: p.at, t1: p.at + p.span, speed: p.k === 'reverse' ? -v : p.k === 'stutter' ? v : p.speed! });
      v = after(p, v);
    }
  };
  return (t: number) => {
    log();
    if (!P.length || t < P[0]!.at) return t;
    let pt = P[0]!.at, v = 1, cur = P[0]!.at;
    for (const p of P) {
      if (t < p.at) return pt + v * (t - cur);
      pt += v * (p.at - cur);
      if (t < p.at + p.span) return pt + run(p, t - p.at, v);
      pt += run(p, p.span, v);
      v = after(p, v);
      cur = p.at + p.span;
    }
    return pt + v * (t - cur);
  };
}
