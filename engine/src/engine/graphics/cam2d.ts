// A camera over a 2D sheet (P(doom)'s page camera): keyed position, zoom and roll,
// zoom interpolated in log space (a push reads the same at any scale), a slow creep through holds,
// and shake summed from hit impulses. Pure in t: every sub-frame agrees.
//
// How it moves: a path passes through its keys. A move with no ease of its own that runs straight on into
// the next one (no hold between) keeps its speed across the key (the speed either side, a monotone Hermite), so a three-key
// path is one move, never stop, go, stop; a key with `still` or `hold` stops, as does the first and the last, a reversal, and a
// neighbour with an ease of its own. A push in over 2.7x keeps the key's point on a straight, ever-shorter path to the frame's
// centre (never swinging out and back); `far: true` takes van Wijk and Nuij's smooth zoom (pull out, travel, push in) for a
// jump across the sheet; `bend` bows the path (an arc: a thing thrown, not a UI slide).
//
//   const cam = new Cam2D([{ t: s, x: 540, y: 960, z: 1 }, { t: landed + 0.5 + DUR.dive, x: 540, y: 700, z: 1.12, move: DUR.dive, ease: 'push' }], { creep: 0.03 / longestHold });
//   cam.apply(ctx, f.t);            // Canvas2D: draw the sheet in sheet px after this
//   cam.toScreen(f.t, [x, y]);      // where a sheet point is on screen
//
// Depth (parallax: one sheet read as 2.5D): every call takes a `depth`, 1 the sheet itself (exactly as without
// one). A layer at depth d sees the camera's travel from its first key scaled by d, and its zoom as a power d of
// the first key's: under 1 it is farther (it moves and zooms less: a ground, a far texture at 0.5-0.8), over 1
// nearer (more: a foreground at 1.1-1.3); every layer lines up at the first key. A roll turns the lens, so it
// turns every layer alike, and a shake shakes them alike. Draw each depth inside its own save()/restore():
//   c.save(); cam.apply(c, tf, 0.6); drawFar(c); c.restore();
//   ground.render(r, out, { t: f.t, cam, depth: 0.6 });
// A Canvas2D layer is drawn once per output frame, so it does not blur with a fast move as GL does: draw it
// with `comp.draw(r, layer.texture, out, cam.smear(f.t, tf, depth))` and the sub-frames carry it along the move.
//
// Handheld drift, off unless a shot asks for it (`drift: true`, or `{hz, px, seed}`): a hand-held look this shot chose,
// never a constant motion under every frame. A real hand's: five octaves of value noise from hz / 8 up (0.4 to 6 Hz at the
// default 3), each octave 0.6 as strong as the one below (a power spectrum falling as f^-2.5, never one flat octave), on x and
// y (12 px at most), a little roll (0.26 degrees) and zoom breathing (0.5%) that scale with the px, and the frame trailing
// the camera's moves by a few frames; the view is pushed to 104% so no edge shows. Seeded and pure in t. A key with `still: true` holds still
// through its hold (the dead beat that asks for stillness), the drift easing out over 0.25 s and back after. It
// eases in and out over the first and last 0.25 s of its timeline entry too, overscan with it, so a cut's frames
// (a match cut, a carried handoff) register exactly; a matchKey's hold is still, as a `still` key's. A camera
// used outside a timeline entry has no drift.
import { W, H, SUBFRAME, type Layer2D } from '../gl';
import { FPS } from '../../format';
import { clamp, lerp, noise1, smoothstep, hermite, kick, EASE } from '../util';
import { logMotion, motionScene, motionSpan, setMotionScene } from '../motionlog';
import type { KickOpts } from '../motion';

export type Ease2D = 'smooth' | 'snap' | 'push' | ((x: number) => number);

export interface CamKey {
  /** When the camera arrives (film time). */
  t: number;
  /** The sheet point at the frame's centre (sheet px). */
  x: number;
  y: number;
  /** Zoom (1 = sheet px are screen px). */
  z: number;
  /** Roll (radians). */
  r?: number;
  /**
   * Seconds of the move ending at t. Default: the whole gap since the previous key, so the camera drifts
   * all the way instead of holding; give DUR.camera (a move between framings) or DUR.dive (onto a detail).
   */
  move?: number;
  /**
   * Left out: the move runs on through the key at the speed the moves either side have (no stop between two keys); alone,
   * or beside a hold, it is rest to rest on EASE.move. smooth: EASE.move, in-out quart, rest to rest whatever is beside it;
   * snap: EASE.snap, out-expo, a fast move that lands soft; push: EASE.enterSoft, out-quint (a dive); or any curve of
   * 0..1, such as EASE.whip. A curve of your own is that move's, rest to rest as the curve is.
   */
  ease?: Ease2D;
  /** The hold at this key is still: no handheld drift from its arrival until the next key's move starts. It stops there. */
  still?: boolean;
  /** The camera stops at this key (the plan asks for a hold), where a move would otherwise run on through it. */
  hold?: boolean;
  /** The move onto this key bows sideways, a share of the travel (an arc: 0.25 puts its middle 12.5% off the straight line; negative bows the other way). */
  bend?: number;
  /** The move onto this key is a jump across the sheet: van Wijk and Nuij's smooth zoom (zoom out, travel, zoom in), rest to rest. */
  far?: boolean;
}

/** A handheld drift: `hz` wiggles a second, `px` screen px at most (default 3 and 12), `seed` its noise. */
export interface Drift { hz?: number; px?: number; seed?: number }
/** The view's overscan with a drift on: 4% past the frame, so a 12 px wiggle with its roll and breathing never shows an edge. @internal */
export const OVERSCAN = 1.04;

const EASES = { smooth: EASE.move, snap: EASE.snap, push: EASE.enterSoft };

/** A hit: motion.ts kick's options and its time. */
type ShakeHit = KickOpts & { t: number; px: number };

/** Handheld wander, -1..1: five octaves of value noise from hz / 8 up, each 0.6 as strong as the one below (power falling as f^-2.5: a hand, not one flat octave). */
function wander(t: number, hz: number, seed: number) {
  let s = 0, a = 1, f = hz / 8, n = 0;
  for (let o = 0; o < 5; o++) { s += a * noise1(t * f + o * 3.7, seed + o * 11); n += a; a *= 0.6; f *= 2; }
  return clamp((2 * s) / n, -1, 1);
}

/** An ease's steepest point: [where (0..1), its slope there] (sampled at 100 steps; slope 1 is linear). */
function steepest(fn: (x: number) => number): [number, number] {
  let at = 0, best = 0;
  for (let i = 0; i < 100; i++) {
    const s = (fn((i + 1) / 100) - fn(i / 100)) * 100;
    if (s > best) { best = s; at = i / 100; }
  }
  return [at, best];
}

/** Marks a key matchKey made (a symbol: it survives `{ ...key, move }`, and JSON never sees it). */
const MATCH = Symbol('matchKey');
type Matched = CamKey & { [MATCH]?: true };

/**
 * A key that shows sheet point `sheet` at screen point `screen` with zoom `z` (and roll `r`): a match cut opens
 * the next beat with its shape exactly where the last beat's was (read that spot with the outgoing's
 * cam.toScreen at the cut, or toScreen(media) on a photo; z matches the two sizes), then the camera eases to
 * its own framing: [matchKey(start, coin, spot, z), { t: start + 0.5 + DUR.camera, x: 540, y: 960, z: 1, move: DUR.camera }].
 * `o` adds the key's move and ease.
 */
export function matchKey(t: number, [sx, sy]: [number, number], [x, y]: [number, number], z = 1, r = 0, o: Pick<CamKey, 'move' | 'ease'> = {}): CamKey {
  const dx = (x - W / 2) / z, dy = (y - H / 2) / z, c = Math.cos(-r), s = Math.sin(-r);
  const key: Matched = { ...o, t, x: sx - (dx * c - dy * s), y: sy - (dx * s + dy * c), z, r };
  // (the motion log's `match` is the camera's that opens on this key: a key no camera uses is no cut)
  key[MATCH] = true;
  return key;
}

/**
 * A keyed camera over a 2D sheet: it holds on each key (creeping in), then moves into the next over that key's `move`;
 * a move with no ease of its own that runs straight on into the next passes through the key at speed (see the file's
 * head). Apply it to a Canvas2D context, or pass it to Ground / PrintPlate.
 */
export class Cam2D {
  private keys: CamKey[];
  /** Hit impulses by their time: one per t0, however often shake() is called with it. */
  private shakes = new Map<number, ShakeHit>();
  /**
   * The motion log (motionlog.ts): this camera's moves, creep, match and hits are logged once, under the
   * timeline entry that made it (or, made outside one, the first that uses it), and its later hits after them.
   */
  private logged: string | null = null;
  /** The span of the timeline entry that made it (the drift eases in and out at its ends), or null outside one. */
  private span: [number, number] | null = null;
  /** Whether this camera has a lens (Cam2D's `lens`): its layers take their blur from defocus. */
  get lensed() { return !!this.o.lens && this.o.lens.aperture > 0; }

  /**
   * The lens's blur for a layer at `depth` at t, in screen px (0 without a lens): a thin lens's circle of confusion,
   * aperture x |1 - depth / focus| (depth is inverse distance: 1 the sheet, over 1 nearer), so a near layer blurs
   * fast and a far one toward the aperture, and a rack moves the sharp plane through the layers. Draw each layer
   * with it (a Canvas2D layer's `c.filter` blur in px, a View's `blur`, a Ground's depth layer).
   */
  defocus(t: number, depth = 1): number {
    const l = this.o.lens;
    if (!l || !(l.aperture > 0)) return 0;
    let f: number;
    if (typeof l.focus === 'number') f = l.focus;
    else {
      const k = [...l.focus].sort((a, b) => a.t - b.t);
      f = k[0]?.depth ?? 1;
      for (const x of k) {
        const m = x.move ?? 0.6;
        if (t >= x.t) f = x.depth;
        else if (t > x.t - m) { const u = (t - (x.t - m)) / m; f += (x.depth - f) * u * u * (3 - 2 * u); break; }
        else break;
      }
    }
    return l.aperture * Math.abs(1 - depth / Math.max(1e-3, f));
  }

  /** Each key's speed through it (px a second; 0: it stops), found once. */
  private joints: (number | undefined)[] = [];

  /**
   * creep: zoom gained per second while a key holds (default 0.03, at most 25% in all: holds stay alive; a
   * framing from fitRows wants 0.03 / the longest hold, 3% in all).
   * (Linear on purpose: a drift at constant speed is felt, not seen; an eased one would visibly start and stop.)
   * drift: the handheld drift, off by default (no overscan); true is { hz: 3, px: 12 }, or tune it.
   * lens: the 2.5D lens (defocus): its `aperture` (px of blur a layer twice as near as the focus gets) and the depth
   * held sharp, `focus` (a depth, or keys `{t, depth, move?}` that rack it: eased over `move` s, default 0.6).
   */
  constructor(keys: CamKey[], private o: { creep?: number; drift?: Drift | boolean; lens?: { aperture: number; focus: number | { t: number; depth: number; move?: number }[] } } = {}) {
    if (!keys.length || keys.some((k) => !Number.isFinite(k.t))) throw new Error('Cam2D: keys need a finite t each (a word not found gives undefined)');
    // (a zero or missing zoom collapses the frame to nothing: every key states its place)
    keys.forEach((k, i) => { if (!Number.isFinite(k.x) || !Number.isFinite(k.y) || !(Number.isFinite(k.z) && k.z > 0)) throw new Error(`Cam2D: key ${i} needs a finite x and y and a positive z (got x=${String(k.x)}, y=${String(k.y)}, z=${String(k.z)})`); });
    this.keys = [...keys].sort((a, b) => a.t - b.t);
    this.log();
  }

  /** Logs this camera's motion once, when a timeline entry is loading or drawing (see `logged`). */
  private log() {
    const scene = motionScene();
    if (this.logged !== null || !scene) return;
    this.logged = scene;
    this.span = motionSpan();
    const K = this.keys as Matched[];
    for (const k of K) if (k[MATCH]) logMotion({ k: 'match', t: k.t, scene });
    const creep = this.o.creep ?? 0.03;
    if (creep > 0) logMotion({ k: 'creep', t: K[0]!.t, rate: creep, scene });
    const moved = (j: number) => this.length(j) >= 0.5;
    for (let i = 1; i < K.length; i++) {
      // (each move as at() runs it: over its `move`, never longer than the gap since the key before)
      const a = K[i - 1]!, b = K[i]!, dur = this.dur(i);
      const dist = Math.hypot(b.x - a.x, b.y - a.y) * b.z, dz = Math.abs(Math.log(b.z / a.z)), dr = Math.abs((b.r ?? 0) - (a.r ?? 0));
      if (!(dur > 0) || (dist < 0.5 && !(dz > 1e-4) && !(dr > 1e-4))) continue;
      const ease = typeof b.ease === 'function' ? 'custom' : b.ease ?? (this.slopes(i).through ? 'through' : 'smooth');
      // (when it moves fastest and how fast: an out-expo dive peaks as it leaves, an in-out move half-way)
      const [at, slope] = steepest((x) => this.progress(i, x));
      logMotion({ k: 'cam', t: b.t, t0: b.t - dur, t1: b.t, ease, dist: Math.round(dist), dz, dr, peak: b.t - dur + at * dur, vmax: Math.round((dist * slope) / dur), scene });
      // (a stop at a key the plan did not mark: this move comes to rest where the next one starts from rest, with no hold between)
      const n = K[i + 1];
      if (n && moved(i) && moved(i + 1) && this.abuts(i + 1) && !K[i]!.still && !K[i]!.hold && !K[i]![MATCH]) {
        const f = (j: number, x: number) => this.progress(j, x);
        if ((f(i, 1) - f(i, 0.98)) / 0.02 < 0.1 && (f(i + 1, 0.02) - f(i + 1, 0)) / 0.02 < 0.1) logMotion({ k: 'stop', t: b.t, scene });
      }
    }
    for (const h of this.shakes.values()) logMotion({ k: 'hit', t: h.t, px: h.px, scene });
  }

  /**
   * A hit at t0: an impulse of `px` along `dir` (default one of the seed's) with its roll and zoom kick, decaying over
   * `hl` s and shaped by noise (motion.ts kick: a stamp ~24 px, a keystroke ~2). One per t0: a second call with the
   * same t0 replaces it (so calling it in render() never stacks up), another t0 adds one. Every motion-blur sub-frame
   * reads it at its own time, so a hit smears along its direction.
   */
  shake(t0: number | undefined, o: KickOpts & { px: number }) {
    if (t0 !== undefined && Number.isFinite(t0)) {
      this.shakes.set(t0, { ...o, t: t0 });
      if (this.logged !== null) logMotion({ k: 'hit', t: t0, px: o.px, scene: this.logged });
    }
    return this;
  }

  /** The drift's settings, or null when it is off. */
  private get drift() {
    const d = this.o.drift === true ? {} : this.o.drift;
    return d ? { hz: d.hz ?? 3, px: d.px ?? 12, seed: d.seed ?? 7 } : null;
  }

  /** How much of the drift is on at t (0..1): 0 through a `still` key's hold and at its entry's ends, eased over 0.25 s each side. */
  private driftAmp(t: number) {
    if (!this.drift) return 0;
    if (this.logged === null) this.log();
    const K = this.keys as Matched[], sp = this.span;
    // (a camera used outside any timeline entry, a test's or a precomputed framing's, has none: a shot is an entry's)
    // (none in the entry's first and last 0.05 s: a carried cut's carrier is measured there, its speed the camera's own)
    let amp = sp ? smoothstep(sp[0] + 0.05, sp[0] + 0.3, t) * (1 - smoothstep(sp[1] - 0.3, sp[1] - 0.05, t)) : 0;
    for (let i = 0; i < K.length; i++) {
      // (a match cut's key holds still too: its shape opens exactly on the outgoing's spot)
      if (!K[i]!.still && !K[i]![MATCH]) continue;
      const b = K[i + 1], end = b ? b.t - Math.min(b.move ?? b.t - K[i]!.t, b.t - K[i]!.t) : Infinity;
      amp = Math.min(amp, 1 - smoothstep(K[i]!.t - 0.25, K[i]!.t, t) * (end === Infinity ? 1 : 1 - smoothstep(end, end + 0.25, t)));
    }
    return amp;
  }

  /** The handheld drift's offset at t (screen px; [0, 0] when it is off or still). */
  driftAt(t: number): [number, number] {
    const d = this.drift;
    if (!d) return [0, 0];
    const a = d.px * this.driftAmp(t);
    return a ? [a * wander(t, d.hz, d.seed), a * wander(t + 17.3, d.hz, d.seed + 1)] : [0, 0];
  }

  /**
   * The lens at t: the frame's offset (screen px), roll (radians) and zoom (a factor) from every hit's impulse and the
   * handheld drift: x and y, a little roll, zoom breathing (all in the drift's px: 12 px, 0.26 degrees, 0.5%) and the
   * frame trailing the camera's own move by 0.06 s (at most half the drift's px).
   */
  lensAt(t: number): { x: number; y: number; roll: number; zoom: number } {
    let x = 0, y = 0, roll = 0, zoom = 1;
    for (const h of this.shakes.values()) {
      const k = kick(t, h.t, h);
      x += k.x; y += k.y; roll += k.roll; zoom *= k.zoom;
    }
    const d = this.drift, amp = d ? this.driftAmp(t) : 0;
    if (d && amp) {
      const q = amp * (d.px / 12), [dx, dy] = this.driftAt(t);
      const c1 = this.keyed(t), c0 = this.keyed(Math.max(this.keys[0]!.t, t - 0.06)), lim = d.px * 0.5 * amp;
      x += dx + clamp((c1.x - c0.x) * c1.z, -lim, lim);
      y += dy + clamp((c1.y - c0.y) * c1.z, -lim, lim);
      roll += q * 0.0045 * wander(t + 31.1, d.hz, d.seed + 2);
      zoom *= 1 + q * 0.005 * wander(t + 47.9, d.hz, d.seed + 3);
    }
    return { x, y, roll, zoom };
  }

  /** The camera at t: centre (sheet px), zoom (with the drift's overscan), roll. */
  at(t: number) {
    const c = this.keyed(t), amp = this.driftAmp(t);
    return amp ? { ...c, z: c.z * (1 + (OVERSCAN - 1) * amp) } : c;
  }

  // ---- the path through the keys ----

  /** The seconds the move onto key j takes: its `move`, never longer than the gap since the key before. */
  private dur(j: number) {
    const a = this.keys[j - 1]!, b = this.keys[j]!, gap = b.t - a.t;
    return Math.min(b.move ?? gap, gap);
  }

  /** The move onto key j as a vector in screen px (pan, zoom and roll in px alike: the metric a speed is measured in). */
  private vec(j: number): [number, number, number, number] {
    const a = this.keys[j - 1]!, b = this.keys[j]!, z = (a.z + b.z) / 2;
    return [(b.x - a.x) * z, (b.y - a.y) * z, Math.log(b.z / a.z) * (W / 2), ((b.r ?? 0) - (a.r ?? 0)) * (W / 2)];
  }

  private length(j: number) { return Math.hypot(...this.vec(j)); }

  /** Whether the move onto key j starts the instant the move onto key j - 1 ends: no hold between them. */
  private abuts(j: number) {
    return j >= 2 && this.keys[j]!.t - this.dur(j) - this.keys[j - 1]!.t < 1e-3;
  }

  /** Whether key j's speed through it is the speeds either side's (it has no ease of its own, is no jump, no stop and moves). */
  private passes(j: number) {
    const b = this.keys[j]!;
    return j >= 1 && b.ease === undefined && !b.far && this.dur(j) > 0 && this.length(j) >= 0.5;
  }

  /**
   * The speed the camera has at key k, between the move onto k and the move off it (px a second; 0 stops): both pass
   * through, there is no hold between them, and the key is no `still`, `hold` or match key; their mean speeds' harmonic
   * mean (the slower one rules a change of pace), by the cosine of the turn (a reversal stops, a corner slows).
   */
  private joint(k: number): number {
    const K = this.keys as Matched[];
    if (k < 1 || k + 1 >= K.length) return 0;
    if (this.joints[k] !== undefined) return this.joints[k]!;
    let v = 0;
    if (this.passes(k) && this.passes(k + 1) && this.abuts(k + 1) && !K[k]!.still && !K[k]!.hold && !K[k]![MATCH]) {
      const p = this.vec(k), q = this.vec(k + 1), lp = this.length(k), lq = this.length(k + 1);
      const v1 = lp / this.dur(k), v2 = lq / this.dur(k + 1), cos = Math.max(0, (p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3]) / (lp * lq));
      v = ((2 * v1 * v2) / (v1 + v2)) * cos;
    }
    return (this.joints[k] = v);
  }

  /** The tangents (progress a unit of the move's time) the move onto key j starts and ends with, and whether it takes any. */
  private slopes(j: number) {
    if (!this.passes(j)) return { m0: 0, m1: 0, through: false };
    const f = this.dur(j) / this.length(j), m0 = this.joint(j - 1) * f, m1 = this.joint(j) * f;
    return { m0, m1, through: m0 > 0 || m1 > 0 };
  }

  /** How far through the move onto key j it is at u (0..1 of its time): its own ease, a pass-through Hermite, else the rest-to-rest default. */
  private progress(j: number, u: number): number {
    const b = this.keys[j]!;
    if (b.ease !== undefined) return (typeof b.ease === 'function' ? b.ease : EASES[b.ease])(u);
    const { m0, m1, through } = this.slopes(j);
    return through ? hermite(u, 0, 1, m0, m1) : EASES.smooth(u);
  }

  /**
   * The camera on the move from key `a` (its zoom `za` with the creep) to `b`, `k` of the way: the centre lerps and the zoom
   * runs on a log scale, but the key's own point never swings out and back as a push in over 2.7x (a log zoom of 1) would
   * make it: the centre's share of the way left to go falls as (1 - k) e^(min(L, 1) - L) k, L the log of the zoom ratio, so the
   * key's screen offset (z times that) only ever shrinks, along its straight line; at L of 1 or under that is the lerp exactly.
   * A `bend` bows the centre's path to its left; a `far` key takes van Wijk and Nuij's smooth zoom.
   */
  private pose(a: CamKey, za: number, b: CamKey, k: number) {
    const r = lerp(a.r ?? 0, b.r ?? 0, k);
    if (b.far) return this.smoothZoom(a, za, b, k, r);
    const L = Math.log(b.z / za), z = za * Math.exp(L * k), g = (1 - k) * Math.exp((Math.min(L, 1) - L) * k);
    const dx = b.x - a.x, dy = b.y - a.y, w = 2 * k * (1 - k) * (b.bend ?? 0);
    return { x: b.x - dx * g + dy * w, y: b.y - dy * g - dx * w, z, r };
  }

  /** van Wijk and Nuij's "Smooth and efficient zooming and panning" (rho = sqrt 2): the shortest path in zoom and pan, out, across and in. */
  private smoothZoom(a: CamKey, za: number, b: CamKey, k: number, r: number) {
    const w0 = W / za, w1 = W / b.z, dx = b.x - a.x, dy = b.y - a.y, u1 = Math.hypot(dx, dy), rho = Math.SQRT2;
    if (u1 < 1e-6) return { x: a.x, y: a.y, z: Math.exp(lerp(Math.log(za), Math.log(b.z), k)), r };
    const b0 = (w1 * w1 - w0 * w0 + rho ** 4 * u1 * u1) / (2 * w0 * rho * rho * u1), b1 = (w1 * w1 - w0 * w0 - rho ** 4 * u1 * u1) / (2 * w1 * rho * rho * u1);
    const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0), r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1), s = (k * (r1 - r0)) / rho;
    const u = ((w0 / (rho * rho)) * (Math.cosh(r0) * Math.tanh(rho * s + r0) - Math.sinh(r0))) / u1;
    return { x: a.x + dx * u, y: a.y + dy * u, z: W / ((w0 * Math.cosh(r0)) / Math.cosh(rho * s + r0)), r };
  }

  /** The camera at t on its keys alone. */
  private keyed(t: number) {
    if (this.logged === null) this.log();
    const K = this.keys;
    let i = 0;
    while (i + 1 < K.length && K[i + 1]!.t <= t) i++;
    const a = K[i]!, b = K[i + 1];
    const gap = b ? b.t - a.t : Infinity;
    const dur = b ? Math.min(b.move ?? gap, gap) : 0;
    const moveAt = b ? b.t - dur : Infinity;
    const creep = Math.min(0.25, (this.o.creep ?? 0.03) * Math.max(0, Math.min(t, moveAt) - a.t));
    const za = a.z * (1 + creep);
    if (!b || t <= moveAt) return { x: a.x, y: a.y, z: za, r: a.r ?? 0 };
    return this.pose(a, za, b, this.progress(i + 1, clamp((t - moveAt) / Math.max(1e-3, dur))));
  }

  /** The camera as a layer at `depth` sees it at t, with the lens's roll and zoom, and the lens's offset. */
  private frame(t: number, depth: number) {
    // (a NaN depth draws nothing on Canvas and garbage in GL; a negative one turns the parallax backwards)
    if (!Number.isFinite(depth) || depth < 0) throw new Error(`Cam2D: depth ${depth}: a layer's depth is a finite number from 0 (far) up, 1 the sheet`);
    let c = this.at(t);
    const L = this.lensAt(t);
    if (depth !== 1) {
      // (the first key as at() frames it, its overscan with it: every depth lines up there)
      const a = this.keys[0]!, az = a.z * (1 + (OVERSCAN - 1) * this.driftAmp(a.t));
      c = { x: a.x + (c.x - a.x) * depth, y: a.y + (c.y - a.y) * depth, z: az * Math.pow(c.z / az, depth), r: c.r };
    }
    return { c: { x: c.x, y: c.y, z: c.z * L.zoom, r: c.r + L.roll }, s: [L.x, L.y] as [number, number] };
  }

  /**
   * The camera at t as a layer at `depth` sees it (centre in that layer's px, zoom, roll): depth 1 is at(t)
   * itself; another depth scales the travel from the first key by `depth` and the zoom by a power `depth` of
   * the first key's (so every depth lines up there); the roll and the zoom kick are the lens's, the same at every depth.
   */
  view(t: number, depth = 1) {
    return this.frame(t, depth).c;
  }

  /** The frame's shake offset at t, the handheld drift and the camera's lag with it (screen px; the same at every depth). */
  shakeAt(t: number): [number, number] {
    const L = this.lensAt(t);
    return [L.x, L.y];
  }

  /** Sets ctx's transform so sheet px (of the layer at `depth`, default 1: the sheet) draw where the camera sees them (after any clear()). */
  apply(ctx: CanvasRenderingContext2D, t: number, depth = 1) {
    const { c, s: [sx, sy] } = this.frame(t, depth);
    const m = ctx.getTransform(); // the layer's backing scale
    ctx.setTransform(m.a, 0, 0, m.d, 0, 0);
    ctx.translate(W / 2 + sx, H / 2 + sy);
    ctx.rotate(c.r);
    ctx.scale(c.z, c.z);
    ctx.translate(-c.x, -c.y);
    return c;
  }

  /** Where a sheet point (of the layer at `depth`, default 1: the sheet) lands on screen at t (logical px). */
  toScreen(t: number, [x, y]: [number, number], depth = 1): [number, number] {
    const { c, s: [sx, sy] } = this.frame(t, depth);
    const dx = (x - c.x) * c.z, dy = (y - c.y) * c.z, cs = Math.cos(c.r), sn = Math.sin(c.r);
    return [W / 2 + sx + dx * cs - dy * sn, H / 2 + sy + dx * sn + dy * cs];
  }

  /**
   * A picture laid on the sheet at `rect` (sheet px of the layer at `depth`) as the camera sees it at t: the View's
   * `rect` and `turn` for drawMedia, so real footage (or any photo) is placed and moved by this camera like any layer,
   * its pans, pushes, rolls, shakes and parallax with it, drawn by the GPU every sub-frame (it blurs with the move):
   *   drawMedia(r, out, clip.at(ct), { ...view, ...cam.place(f.t, [0, 0, W, H], 0.8) });
   * toScreen through that View is where its pixels land (marks, a ride, a matte's outline follow it).
   */
  place(t: number, [x, y, w, h]: [number, number, number, number], depth = 1): { rect: [number, number, number, number]; turn: number } {
    const { c } = this.frame(t, depth), [cx, cy] = this.toScreen(t, [x + w / 2, y + h / 2], depth);
    return { rect: [cx - (w * c.z) / 2, cy - (h * c.z) / 2, w * c.z, h * c.z], turn: c.r };
  }

  /**
   * The screen -> sheet affine at t as two rows (for a shader that draws the sheet itself, e.g. the
   * print plate's paper; of the layer at `depth`): sheet = [a.x*sx + a.y*sy + a.z, b.x*sx + b.y*sy + b.z].
   */
  inverse(t: number, depth = 1): [[number, number, number], [number, number, number]] {
    const { c, s: [sx, sy] } = this.frame(t, depth);
    const cs = Math.cos(-c.r) / c.z, sn = Math.sin(-c.r) / c.z;
    const ox = -(W / 2 + sx), oy = -(H / 2 + sy);
    return [[cs, -sn, cs * ox - sn * oy + c.x], [sn, cs, sn * ox + cs * oy + c.y]];
  }

  /** How far the camera moves the frame (of the layer at `depth`) over `shutter` s at t (screen px): a shader can blur along it. */
  blur(t: number, shutter = 0.5 / 30, depth = 1): [number, number] {
    const c = this.view(t, depth);
    const a = this.toScreen(t - shutter / 2, [c.x, c.y], depth), b = this.toScreen(t + shutter / 2, [c.x, c.y], depth);
    return [b[0] - a[0], b[1] - a[1]];
  }

  /**
   * The Compositor transform (comp.draw's `scale` and `offset`) that carries a Canvas2D layer drawn at
   * `drawnAt` (once per output frame: frameIdx(f.t) / FPS) to where the camera has it at sub-frame time t, for
   * the layer at `depth`. The export averages the sub-frames, so a fast move smears the layer as it smears GL
   * instead of stepping it frame to frame; on a hold it is the identity, and a still at one sample is the
   * drawing itself. Exact for a pan, a zoom and a shake; a roll's change within a frame is left out. Only for a
   * layer drawn wholly through this camera at that depth (screen-fixed type goes on a layer of its own).
   *   this.ctx.comp.draw(r, this.near.texture, out, cam.smear(f.t, tf, 1.25));
   */
  /**
   * The time to draw `layer` through this camera at on this sub-frame, for a layer the compositor cannot carry (screen-fixed
   * parts beside the camera's): the frame's own (layer.held(f)) while the camera moves no corner of the frame half a px over
   * the shutter, where each sub-frame's drawing would differ in its anti-aliasing alone and the layer is drawn and uploaded once
   * a frame; else the sub-frame's (layer.at(f)), so a fast move streaks. (A layer drawn wholly through the camera puts it at
   * layer.held(f) always and draws with cam.smear(f.t, held).)
   */
  layerTime(layer: Pick<Layer2D, 'at' | 'held'>, f: { t: number }, depth = 1): number {
    const t = layer.held(f), w = SUBFRAME.shutter / FPS;
    if (t === f.t && SUBFRAME.k < 0) return t;
    const inv = this.inverse(t - w / 2, depth);
    for (const [x, y] of [[0, 0], [W, 0], [0, H], [W, H]] as [number, number][]) {
      const sheet: [number, number] = [inv[0][0] * x + inv[0][1] * y + inv[0][2], inv[1][0] * x + inv[1][1] * y + inv[1][2]];
      const [bx, by] = this.toScreen(t + w / 2, sheet, depth);
      if (Math.hypot(bx - x, by - y) >= 0.5) return layer.at(f);
    }
    return t;
  }

  smear(t: number, drawnAt: number, depth = 1): { scale: [number, number]; offset: [number, number] } {
    const v = this.view(drawnAt, depth);
    const A = this.toScreen(drawnAt, [v.x, v.y], depth), B = this.toScreen(t, [v.x, v.y], depth);
    const k = this.view(t, depth).z / v.z;
    if (!(k > 0) || !Number.isFinite(k)) return { scale: [1, 1], offset: [0, 0] };
    // (screen px X samples the drawing at A + (X - B) / k; uv y runs up the frame)
    return { scale: [1 / k, 1 / k], offset: [(A[0] - B[0] / k) / W + 0.5 / k - 0.5, 0.5 - 0.5 / k - (A[1] - B[1] / k) / H] };
  }
}

/**
 * Where a timeline entry stands in the film's one world (TimelineEntry.station): its whole picture is a card of W x H
 * world px times `size`, centred on `at`. The timeline camera (stationCamera) frames each station whole while its
 * entry plays and moves to the next one over `move` s centred on the cut, so the cut hides in the move: a whip
 * between stations side by side, a dolly between a small and a big one, a swoop across and in at once.
 */
export interface Station {
  /** The card's centre (world px). */
  at: [number, number];
  /** The card's size (default 1: W x H world px). */
  size?: number;
  /** Seconds of the move onto this station, centred on its entry's start (default 0.4; 0 is a hard cut). */
  move?: number;
  /** The move's curve (default EASE.whip: a cubic ramp to its fastest just after the cut, a short settle). */
  ease?: Ease2D;
}

type Stationed = { id: string; start: number; end: number; station?: Station; layer?: number };

/**
 * The timeline camera over the entries with a `station` (base-stack entries, never a layer), or null when none has
 * one: `cam` (a Cam2D in world px, no creep), `shown(t)` the stationed entries on screen at frame time t (the one
 * playing, and inside a move both stations, the one left held at its last moment and the one arrived at at its
 * first), and `card(t, s)` the Compositor transform that draws a station's picture where the camera sees it.
 * Logs its moves (`cam`, scene 'timeline') and each station cut (`seam`, kind 'station').
 */
export function stationCamera<T extends Stationed>(entries: T[]) {
  const S = entries.filter((e) => e.station && !e.layer).sort((a, b) => a.start - b.start);
  if (!S.length) return null;
  const moveOf = (i: number) => (i > 0 ? Math.max(0, Math.min(S[i]!.station!.move ?? 0.4, S[i]!.start - S[i - 1]!.start, S[i]!.end - S[i]!.start)) : 0);
  const keys: CamKey[] = S.map((e, i) => {
    const s = e.station!, m = moveOf(i), z = 1 / Math.max(1e-3, s.size ?? 1);
    if (!s.at || !s.at.every(Number.isFinite)) throw new Error(`timeline: entry ${e.id}'s station needs at: [x, y] (world px)`);
    return i ? { t: e.start + m / 2, x: s.at[0], y: s.at[1], z, move: m, ease: s.ease ?? EASE.whip, still: true } : { t: e.start, x: s.at[0], y: s.at[1], z, still: true };
  });
  const scene = motionScene();
  setMotionScene('timeline');
  const cam = new Cam2D(keys, { creep: 0 });
  setMotionScene(scene);
  for (let i = 1; i < S.length; i++) {
    const m = moveOf(i), e = S[i]!;
    if (m > 0) logMotion({ k: 'seam', kind: 'station', t: e.start, t0: e.start - m / 2, t1: e.start + m / 2, scene: e.id });
  }
  return {
    cam,
    shown(t: number): T[] {
      const i = S.findIndex((e) => t >= e.start && t < e.end);
      // (inside a move: the station left and the one arrived at, whichever is playing)
      for (let j = 1; j < S.length; j++) {
        const m = moveOf(j);
        if (m > 0 && t >= S[j]!.start - m / 2 && t < S[j]!.start + m / 2 && S[j - 1]!.end >= S[j]!.start - 1e-6) return [S[j - 1]!, S[j]!];
      }
      return i >= 0 ? [S[i]!] : [];
    },
    card(t: number, s: Station): { scale: [number, number]; offset: [number, number] } {
      const [px, py] = cam.toScreen(t, s.at), z = cam.view(t).z * (s.size ?? 1);
      // (screen uv u samples the card at (u - 0.5) / z + 0.5 + offset; uv y runs up the frame)
      return { scale: [1 / z, 1 / z], offset: [(0.5 - px / W) / z, (py / H - 0.5) / z] };
    },
  };
}
