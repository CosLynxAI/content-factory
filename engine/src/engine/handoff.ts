// Hand-offs: the hard cut that carries something across. One record, declared once in the timeline beside its
// cut and passed to both entries in params, says where the carrier is on screen at the cut, how big it is, how
// fast it moves and how fast it grows. The outgoing scene's camera brings its carrier there at that speed on
// EASE.exit, so it leaves at its fastest (exitKeys); the incoming one opens with its own carrier on the same spot
// at the same speed and brakes on EASE.snap (entryKeys); an element both entries draw takes its place from the
// record (heldAt); a 3D side measures its part through its Shots (shotSpot; shots.ts matchShot opens a Stage on
// the spot). Each side logs what it shows at the cut (measureHandoff, logHandoff) as a `handoff` motion event,
// and the renderer pairs the two sides of every cut and reports a miss as a `handoff:` line in the BROWSER LOG
// (handoffCheck.ts checkHandoffs): centres more than 30 px apart, a size more than 10% off its ratio, the motion turned more
// than 20 degrees or its speed changed outside 0.8-1.25x, or nothing carried at all.
//
//   // src/timeline.ts: the cut and what crosses it, declared once
//   const h: Handoff = { id: 'die>heat', t: cut('hot'), at: [540, 700], size: 250, v: [0, -1000], zv: 1.2, ratio: 1 };
//   E('die', 'die', 0, h.t, { params: { out: h } }), E('heat', 'heat', h.t, sceneCut(4), { params: { in: h } }),
//   // the outgoing: the lit block leaves through h.at at h.v (its sheet rect, its height on screen h.size)
//   const blk = die.block('npu')!, b = spotOf(blk)!;
//   this.cam = new Cam2D([{ t: s, ...die.frame() }, ...exitKeys(h, b.at, h.size / b.size, { from: lit + 0.3 })]);
//   measureHandoff(h, 'out', (t) => circuitScreenRect(this.cam, t, blk));
//   // the incoming: the hot core opens on the same spot at the same speed, then the camera settles on the field
//   const hot = spotOf(heat.anchor(h.t, null, { at: core }), 'height')!;
//   this.cam = new Cam2D(entryKeys(h, hot.at, h.size / hot.size, { x: 540, y: 960, z: 1 }));
//   measureHandoff(h, 'in', (t) => heat.anchor(t, this.cam, { at: core }), { by: 'height' });
import * as THREE from 'three';
import { W, H } from './gl';
import { EASE, DUR } from './util';
import { logMotion } from './motionlog';
import { matchKey, type CamKey, type Ease2D } from './graphics/cam2d';
import { HANDOFF_TOL, fin, type HandoffSide, type HandoffSpot, type HandoffSeen } from './handoffCheck';

export { HANDOFF_TOL, checkHandoffs, handoffLine, type HandoffSide, type HandoffSpot, type HandoffSeen, type HandoffVerdict } from './handoffCheck';

type P = [number, number];
type V3 = [number, number, number];
type Rect = [number, number, number, number];

/** What crosses a hard cut, declared once in the timeline and passed to both entries in params. */
export interface Handoff {
  /** Names the cut in the report: 'map>lab'. */
  id: string;
  /** The cut, film time (the incoming entry's start): `cut('lab')`. */
  t: number;
  /** The carrier's centre on screen at the cut, px. */
  at: P;
  /** Its size on screen at the cut, px: a diameter, or a rect's height (the same measure on both sides). */
  size: number;
  /** Its screen velocity at the cut, px/s (840-1,350 across our width, never past ~2,000); [0, 0] or none: at rest, a match cut. */
  v?: P;
  /** How fast it grows at the cut, d ln(size)/dt, 1/s (+ a push in, - a pull back; a scale-through cut about 5). */
  zv?: number;
  /** The incoming's size over the outgoing's at the cut: 1 for a match cut or a pinned element, 1.5-2.0 for a scale-through cut. */
  ratio?: number;
}

/**
 * Any shape the kit hands on at a cut, as spotOf reads it: a rect [x, y, w, h] (a block's circuitScreenRect, a
 * carry's rect), a field's anchor `{at, ring, box}` (fields.ts), a cutaway's shape `{rect, center}`
 * (Cutaway.shape), or a spot `{at, size}`.
 */
export type HandoffShape = Rect | HandoffSpot | { at: P; ring: number; box?: Rect } | { rect: Rect; center: P };

/** Which measure of a shape is its size: a rect's height (default) or width, or a field anchor's ring (its diameter: the default for one). */
export type HandoffBy = 'height' | 'width' | 'ring';

/** The step a side's motion is measured over at the cut, s (one-sided: before it for the outgoing, after it for the incoming). */
const DT = 1e-4;


/** The hand-off itself, or an Error that says what is missing (a scene given none, or a record with a hole in it). */
function need(h: Handoff | undefined | null, who: string): Handoff {
  if (!h) throw new Error(`${who}: no hand-off (declare a Handoff beside the cut in src/timeline.ts and pass it to both entries in params)`);
  const ok = typeof h.id === 'string' && h.id !== '' && fin(h.t) && Array.isArray(h.at) && fin(h.at[0], h.at[1]) && fin(h.size) && h.size > 0
    && (h.v === undefined || (Array.isArray(h.v) && fin(h.v[0], h.v[1]))) && (h.zv === undefined || fin(h.zv)) && (h.ratio === undefined || (fin(h.ratio) && h.ratio > 0));
  if (!ok) throw new Error(`${who}: hand-off ${JSON.stringify(h)} needs an id, a finite t, at [x, y] and a size > 0 (v [vx, vy], zv and a ratio > 0 when given)`);
  return h;
}

/** A zoom for a carrier, or an Error naming the hand-off (a carrier of no size on its sheet gives Infinity). */
function zoomOf(z: number, h: Handoff, who: string) {
  if (!fin(z) || z <= 0) throw new Error(`${who}: zoom ${z} for hand-off ${h.id}: z is h.size over the carrier's size on its sheet, which must be > 0`);
  return z;
}

/** An ease's slope where a hand-off meets it, per unit of its time: at its end (an exit) or its start (an entry). EASE.exit's end and EASE.snap's start are both 10 ln 2 = 6.93 (in-expo and out-expo mirror each other, so a carried cut's frame steps match). */
function slopeOf(fn: (x: number) => number, end: boolean) {
  const e = 1e-6, s = end ? (fn(1) - fn(1 - e)) / e : (fn(e) - fn(0)) / e;
  if (!(s > 0.05) || !Number.isFinite(s)) throw new Error(`hand-off: an ease that is still where it meets the cut (slope ${s}) cannot carry a speed: use EASE.exit out, EASE.snap in`);
  return s;
}

/**
 * How fast a Cam2D's centre must travel (sheet px/s) so a sheet point shown at screen `at` with zoom z and roll r
 * moves at screen velocity v while the zoom grows at zv: the screen point is W/2 + R(r) (p - c) z, so its rate is
 * -R(r) c' z + (at - W/2) zv, and c' = R(-r) ((at - W/2) zv - v) / z.
 */
function centreRate(at: P, v: P, z: number, zv: number, r: number): P {
  const qx = ((at[0] - W / 2) * zv - v[0]) / z, qy = ((at[1] - H / 2) * zv - v[1]) / z, cs = Math.cos(-r), sn = Math.sin(-r);
  return [qx * cs - qy * sn, qx * sn + qy * cs];
}

/** The Cam2D framing (centre, zoom, roll) that shows sheet point `sheet` at screen point `at` (matchKey's, unmarked). */
function framing(t: number, [sx, sy]: P, [x, y]: P, z: number, r: number): CamKey {
  const dx = (x - W / 2) / z, dy = (y - H / 2) / z, c = Math.cos(-r), s = Math.sin(-r);
  return { t, x: sx - (dx * c - dy * s), y: sy - (dx * s + dy * c), z, r };
}

/**
 * The outgoing Cam2D's last two keys: they bring sheet point `sheet` (the carrier's centre) onto `h.at` at the cut
 * with zoom `z` (h.size over the carrier's size on the sheet), arriving at the screen velocity `h.v` and the scale
 * velocity `h.zv` on `ease` (EASE.exit, in-expo: it leaves its rest slowly and is fastest on the cut frame). The
 * exit takes the last `dur` s (default 0.33: 8-12 frames); EASE.exit's end slope is 10 ln 2, so its first key
 * stands |v| dur / 6.93 px back along v at zoom z / exp(zv dur / 6.93) (1,000 px/s over 0.33 s: the last 48 px).
 * The first key is reached from the camera's key before it over the whole gap (a drift), or from `from` (film
 * time) on EASE.move; to hold on it first, give the key before it its framing: `{ ...A, t: landed, move: DUR.dive }`.
 * `r` is the roll both keys share. Append them to the scene's own keys: `new Cam2D([...mine, ...exitKeys(h, p, z)])`.
 */
export function exitKeys(h: Handoff, sheet: P, z: number, o: { from?: number; dur?: number; r?: number; ease?: (x: number) => number } = {}): CamKey[] {
  need(h, 'exitKeys');
  zoomOf(z, h, 'exitKeys');
  if (!Array.isArray(sheet) || !fin(sheet[0], sheet[1])) throw new Error(`exitKeys: hand-off ${h.id}: the carrier's sheet point ${JSON.stringify(sheet)} is not [x, y]`);
  const dur = o.dur ?? 0.33, r = o.r ?? 0, ease = o.ease ?? EASE.exit;
  if (!fin(dur) || dur <= 0) throw new Error(`exitKeys: hand-off ${h.id}: dur ${dur} must be > 0 s`);
  // (a carrier at rest needs no speed from the ease: any ease holds it)
  const v = h.v ?? [0, 0], zv = h.zv ?? 0, back = v[0] || v[1] || zv ? dur / slopeOf(ease, true) : 0, c = centreRate(h.at, v, z, zv, r);
  const B: CamKey = { ...framing(h.t, sheet, h.at, z, r), move: dur, ease };
  const A: CamKey = { t: h.t - dur, x: B.x - c[0] * back, y: B.y - c[1] * back, z: z / Math.exp(zv * back), r };
  if (o.from !== undefined) {
    if (!fin(o.from) || o.from >= A.t) throw new Error(`exitKeys: hand-off ${h.id}: from ${o.from} must come before the exit starts (${A.t.toFixed(3)} s)`);
    A.move = A.t - o.from;
  }
  return [A, B];
}

/**
 * The incoming Cam2D's keys: it opens on matchKey(h.t, sheet, h.at, z * h.ratio), so its carrier stands on the
 * outgoing's spot at its size times the ratio, and carries on along `h.v` at the same speed and grows at `h.zv`,
 * braking over `settle` s on `ease` (default 0.6 s on EASE.snap, out-expo, the mirror of EASE.exit: its start slope is also 10 ln 2 and its first frame steps as far as the exit's last, which EASE.enter's out-cubic would not: the carrier
 * goes on |v| settle / 6.93 px and its zoom by exp(zv settle / 6.93)); then the camera moves on to `rest` (this
 * scene's own framing, `{x, y, z}` with any of r, move, ease, t) over `rest.move` (default DUR.camera) on
 * `rest.ease` (default 'smooth'), arriving at `rest.t` (default as soon as the settle ends). No rest: it stays.
 */
export function entryKeys(h: Handoff, sheet: P, z: number, rest?: (Omit<CamKey, 't'> & { t?: number }) | null, o: { settle?: number; r?: number; ease?: (x: number) => number } = {}): CamKey[] {
  need(h, 'entryKeys');
  zoomOf(z, h, 'entryKeys');
  if (!Array.isArray(sheet) || !fin(sheet[0], sheet[1])) throw new Error(`entryKeys: hand-off ${h.id}: the carrier's sheet point ${JSON.stringify(sheet)} is not [x, y]`);
  const settle = o.settle ?? 0.6, r = o.r ?? 0, ease = o.ease ?? EASE.snap;
  if (!fin(settle) || settle <= 0) throw new Error(`entryKeys: hand-off ${h.id}: settle ${settle} must be > 0 s`);
  const v = h.v ?? [0, 0], zv = h.zv ?? 0, zi = z * (h.ratio ?? 1), on = v[0] || v[1] || zv ? settle / slopeOf(ease, false) : 0, c = centreRate(h.at, v, zi, zv, r);
  const K0 = matchKey(h.t, sheet, h.at, zi, r);
  const keys: CamKey[] = [K0, { t: h.t + settle, x: K0.x + c[0] * on, y: K0.y + c[1] * on, z: zi * Math.exp(zv * on), r, move: settle, ease }];
  if (rest) {
    if (!fin(rest.x, rest.y, rest.z) || rest.z <= 0) throw new Error(`entryKeys: hand-off ${h.id}: rest ${JSON.stringify(rest)} needs x, y and a zoom > 0`);
    const move = rest.move ?? DUR.camera, t = rest.t ?? h.t + settle + move;
    if (!fin(move, t) || t <= h.t + settle) throw new Error(`entryKeys: hand-off ${h.id}: rest arrives at ${t}, before the settle ends (${(h.t + settle).toFixed(3)} s)`);
    keys.push({ ...rest, r: rest.r ?? r, move, ease: (rest.ease ?? 'smooth') as Ease2D, t });
  }
  return keys;
}

/**
 * The rect [x, y, w, h] an element both entries draw fills at film time t: a pinned element (a meter held on
 * one spot through three cuts) centred on h.at at h.size high (`aspect` its width over its height, default 1),
 * carried on by h.v and h.zv when the hand-off has them (a slow drift through the cut; keep those 0 to pin it).
 * Every entry it crosses draws it from this, so it never moves a pixel at a cut. A t that is not finite is the cut.
 */
export function heldAt(h: Handoff, t: number, o: { aspect?: number } = {}): Rect {
  need(h, 'heldAt');
  const dt = fin(t) ? t - h.t : 0, v = h.v ?? [0, 0], s = h.size * Math.exp((h.zv ?? 0) * dt), w = s * (fin(o.aspect) && o.aspect! > 0 ? o.aspect! : 1);
  const cx = h.at[0] + v[0] * dt, cy = h.at[1] + v[1] * dt;
  return [cx - w / 2, cy - s / 2, w, s];
}

/**
 * A shape's spot on screen (or on its sheet): its centre and size. A rect, a cutaway's shape and a field anchor's
 * `box` give their centre and height (`by: 'width'` their width); a field anchor gives its point `at` and its
 * ring's diameter by default ('height' or 'width': its box's centre and side instead); a spot is itself. Null
 * for nothing, or a shape that is not finite. Read both sides of a cut by the same measure.
 */
export function spotOf(a: HandoffShape | null | undefined, by?: HandoffBy): HandoffSpot | null {
  if (!a) return null;
  const rect = (r: Rect): HandoffSpot => ({ at: [r[0] + r[2] / 2, r[1] + r[3] / 2], size: by === 'width' ? r[2] : r[3] });
  let s: HandoffSpot | null = null;
  if (Array.isArray(a)) s = a.length === 4 ? rect(a as Rect) : null;
  else if ('rect' in a && Array.isArray(a.rect)) s = { at: [a.center[0], a.center[1]], size: rect(a.rect).size };
  else if ('ring' in a) s = by && by !== 'ring' && a.box ? rect(a.box) : { at: [a.at[0], a.at[1]], size: 2 * a.ring };
  else if ('size' in a) s = { at: [a.at[0], a.at[1]], size: a.size };
  return s && fin(s.at[0], s.at[1], s.size) && s.size >= 0 ? s : null;
}

/** A carrier's spot, velocity and growth at t from its probe, one-sided (before t for the outgoing, after it for the incoming). */
function measure(probe: (t: number) => HandoffShape | null | undefined, t: number, side: HandoffSide, by?: HandoffBy): HandoffSeen | { lost: true; why: string } {
  try {
    const a = spotOf(probe(t), by), b = spotOf(probe(side === 'out' ? t - DT : t + DT), by);
    if (!a || !b) return { lost: true, why: 'its probe gave no shape at the cut' };
    const [p, q] = side === 'out' ? [b, a] : [a, b];
    const zv = p.size > 0 && q.size > 0 ? Math.log(q.size / p.size) / DT : 0;
    return { at: a.at, size: a.size, v: [(q.at[0] - p.at[0]) / DT, (q.at[1] - p.at[1]) / DT], zv };
  } catch (e) {
    return { lost: true, why: `its probe threw: ${(e as Error)?.message ?? e}` };
  }
}

/**
 * Logs one side of a cut as the motion log's `handoff` event (`{k: 'handoff', id, side, t, x, y, size, vx, vy,
 * zv, ratio}`): what this entry shows of its carrier at h.t, its centre `at` and `size` (px) and its screen
 * velocity `v` (px/s) and growth `zv` (1/s), the outgoing's as it arrives, the incoming's as it leaves. Logged
 * once however often it is called; an `at` that is not finite logs the carrier as lost. Never throws.
 */
export function logHandoff(h: Handoff | undefined | null, side: HandoffSide, at: P | null | undefined, size: number, v: P = [0, 0], zv = 0, why?: string) {
  if (!h || typeof h.id !== 'string' || !fin(h.t) || (side !== 'out' && side !== 'in')) return;
  const ratio = fin(h.ratio) ? h.ratio : undefined;
  if (Array.isArray(at) && fin(at[0], at[1], size)) {
    logMotion({ k: 'handoff', id: h.id, side, t: h.t, x: at[0], y: at[1], size, vx: fin(v?.[0]) ? v[0] : 0, vy: fin(v?.[1]) ? v[1] : 0, zv: fin(zv) ? zv : 0, ratio });
  } else logMotion({ k: 'handoff', id: h.id, side, t: h.t, lost: true, why: why ?? 'its spot is not finite', ratio });
}

/**
 * Measures this entry's side of the cut and logs it (logHandoff): `probe(t)` gives the carrier's shape on screen at
 * any film time (a kit anchor through the scene's camera: `(t) => circuitScreenRect(cam, t, blk)`, `(t) =>
 * field.anchor(t, cam)`, `(t) => shotSpot(shots, t, p, 0.4)`), read at h.t and a hair before it (out) or after it
 * (in) for its velocity and growth; `by` picks the size (spotOf). Call it once the camera is built (in init: every
 * render then pairs both sides, whichever frames it draws). Returns what it logged, or null without a hand-off.
 * Never throws: a probe that throws or gives nothing logs the carrier as lost.
 */
export function measureHandoff(h: Handoff | undefined | null, side: HandoffSide, probe: (t: number) => HandoffShape | null | undefined, o: { by?: HandoffBy } = {}): HandoffSeen | null {
  if (!h || !fin(h.t)) return null;
  const m = measure(probe, h.t, side, o.by);
  if ('lost' in m) { logHandoff(h, side, null, NaN, undefined, undefined, m.why); return { at: [NaN, NaN], size: NaN, v: [0, 0], zv: 0, lost: true, why: m.why }; }
  logHandoff(h, side, m.at, m.size, m.v, m.zv);
  return m;
}

/**
 * A hand-off read off a carrier that already moves: its spot, size, velocity and growth just before cut `t`, as
 * measureHandoff reads the outgoing side (`probe` a kit anchor through a camera built where the timeline can see
 * it, in `src/scenes/<piece>-kit.ts`: a Board's travel, a camera the outgoing keyed itself). Null when the probe
 * gives nothing there.
 */
export function handoffOf(id: string, t: number, probe: (t: number) => HandoffShape | null | undefined, o: { ratio?: number; by?: HandoffBy } = {}): Handoff | null {
  if (!fin(t)) return null;
  const m = measure(probe, t, 'out', o.by);
  if ('lost' in m || !(m.size > 0)) return null;
  return { id, t, at: m.at, size: m.size, v: m.v, zv: m.zv, ...(o.ratio !== undefined ? { ratio: o.ratio } : {}) };
}

/** A camera placed as Stage.look places one, for shotSpot's projections. */
const EYE = new THREE.PerspectiveCamera(35, W / H, 0.05, 2000);

/**
 * Where a 3D carrier is on screen at t under a keyed camera (a Shots, shots.ts): world point `world` (a part's
 * centre: a cutaway's die) and `worldSize` world units across it, projected through `shots.at(t)` as Stage.look places the camera
 * (its drift and breath left out: keep them 0 over a cut). Its `size` spans worldSize across the view at the
 * point's depth, as matchShot's `px` does. Null behind the camera. A 3D outgoing's probe: `(t) => shotSpot(shots, t, die, 0.4)`.
 */
export function shotSpot(shots: { at(t: number): { pos: V3; at: V3; roll: number; fov: number } }, t: number, world: V3, worldSize: number): HandoffSpot | null {
  if (!fin(t, worldSize) || !Array.isArray(world) || !fin(world[0], world[1], world[2])) return null;
  const c = shots.at(t);
  EYE.fov = c.fov; EYE.updateProjectionMatrix();
  EYE.position.set(...c.pos); EYE.up.set(Math.sin(c.roll), Math.cos(c.roll), 0); EYE.lookAt(...c.at); EYE.updateMatrixWorld();
  const p = new THREE.Vector3(...world), right = new THREE.Vector3().setFromMatrixColumn(EYE.matrixWorld, 0);
  if (p.clone().applyMatrix4(EYE.matrixWorldInverse).z >= -EYE.near) return null;
  const px = (q: THREE.Vector3): P => { q.project(EYE); return [(q.x * 0.5 + 0.5) * W, (0.5 - q.y * 0.5) * H]; };
  const a = px(p.clone().addScaledVector(right, -worldSize / 2)), b = px(p.clone().addScaledVector(right, worldSize / 2));
  return { at: px(p.clone()), size: Math.hypot(b[0] - a[0], b[1] - a[1]) };
}
