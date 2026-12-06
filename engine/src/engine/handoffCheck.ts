// The hand-off check: pairs the two sides of every carried cut in a render's motion events and says where they
// miss. It imports nothing, so the renderer runs it in Node on the lines a page logged without loading the scene
// graph (handoff.ts re-exports it beside the keys and the measures that log those lines).

type P = [number, number];

/** A side of a cut: the entry that ends on it ('out') or the one that starts on it ('in'). */
export type HandoffSide = 'out' | 'in';

/** A carrier's place on screen: its centre and its size (px). */
export interface HandoffSpot { at: P; size: number }

/** What one side of a cut shows of its carrier there: centre, size, screen velocity and growth (as measureHandoff reads it). */
export interface HandoffSeen extends HandoffSpot {
  v: P;
  zv: number;
  /** The timeline entry that logged it. */
  scene?: string;
  /** Its carrier was not on screen at the cut (the probe gave nothing or threw: `why`). */
  lost?: boolean;
  why?: string;
}

/** A cut's two sides, paired and checked (checkHandoffs). */
export interface HandoffVerdict {
  id: string;
  t: number;
  out: HandoffSeen | null;
  in: HandoffSeen | null;
  /** The declared size ratio (incoming over outgoing), if any. */
  ratio?: number;
  /** The centres' distance, px. */
  gap?: number;
  /** The measured size ratio, incoming over outgoing. */
  size?: number;
  /** How far the motion turns across the cut, degrees. */
  turn?: number;
  /** The speed ratio, incoming over outgoing. */
  speed?: number;
  /** The scale speed ratio (zv), incoming over outgoing. */
  scale?: number;
  /** Both sides at rest at the cut: a match cut on the spot. */
  rest?: boolean;
  ok: boolean;
  /** Each miss, said plainly: what is off, by how much, against what tolerance. */
  misses: string[];
}

/**
 * The check's tolerances (cinetic's seam laws, HyperFrames' seam gate): centres within `gap` px (target 12), the
 * size within `size` of the ratio (target 5%), the direction within `turn` degrees, the speed ratio inside `speed`
 * (target 5%); under `rest` px/s a side is at rest (a creep moves a carrier ~15 px/s), under `restZ`/s its scale is.
 * @internal
 */
export const HANDOFF_TOL = { gap: 30, size: 0.1, turn: 20, speed: [0.8, 1.25] as const, rest: 40, restZ: 0.3 } as const;

/** @internal */
export const fin = (...xs: unknown[]) => xs.every((x) => typeof x === 'number' && Number.isFinite(x));

/** A logged side as the check reads it, or null for an event that is not one. */
function seenOf(e: Record<string, unknown>): (HandoffSeen & { t: number; ratio?: number; line: string }) | null {
  if (!e || e.k !== 'handoff' || typeof e.id !== 'string' || (e.side !== 'out' && e.side !== 'in') || !fin(e.t)) return null;
  const n = (k: string) => (fin(e[k]) ? (e[k] as number) : 0), ratio = fin(e.ratio) ? (e.ratio as number) : undefined;
  const lost = e.lost === true || !fin(e.x, e.y, e.size);
  return {
    t: e.t as number, at: [n('x'), n('y')], size: n('size'), v: [n('vx'), n('vy')], zv: n('zv'), ratio, line: JSON.stringify(e),
    ...(typeof e.scene === 'string' && e.scene ? { scene: e.scene } : {}), ...(lost ? { lost: true, why: typeof e.why === 'string' ? e.why : 'not on screen' } : {}),
  };
}

const r0 = (x: number) => Math.round(x);
const r2 = (x: number) => Math.round(x * 100) / 100;
const pt = (p: P) => `[${r0(p[0])}, ${r0(p[1])}]`;

/** One cut's verdict from its logged sides (several distinct lines for a side: the first is checked, and the repeat is a miss). */
function verdictOf(id: string, outs: ReturnType<typeof seenOf>[], ins: ReturnType<typeof seenOf>[], partial: boolean): HandoffVerdict | null {
  const O = outs[0] ?? null, I = ins[0] ?? null, T = HANDOFF_TOL;
  if (!O && !I) return null;
  if (partial && (!O || !I)) return null;
  const strip = (s: NonNullable<ReturnType<typeof seenOf>> | null): HandoffSeen | null => {
    if (!s) return null;
    const { t: _t, ratio: _r, line: _l, ...seen } = s;
    return seen;
  };
  const ratio = I?.ratio ?? O?.ratio;
  const v: HandoffVerdict = { id, t: (O ?? I)!.t, out: strip(O), in: strip(I), ...(ratio !== undefined ? { ratio } : {}), ok: true, misses: [] };
  const miss = (s: string) => v.misses.push(s);
  if (!O) miss("only the incoming side was logged: the entry before the cut logs nothing for it (measureHandoff(h, 'out', probe) in its init, with this Handoff in its params)");
  if (!I) miss("only the outgoing side was logged: the entry after the cut logs nothing for it (measureHandoff(h, 'in', probe) in its init, with this Handoff in its params)");
  for (const [list, name] of [[outs, 'outgoing'], [ins, 'incoming']] as const) {
    if (list.length > 1) miss(`the ${name} side was logged ${list.length} times with different values: measure the carrier at the cut once (measureHandoff), not frame by frame`);
  }
  if (O && I && Math.abs(O.t - I.t) > 1 / 60) miss(`the two sides declare different cuts (${O.t.toFixed(3)} s, ${I.t.toFixed(3)} s): pass one Handoff to both entries`);
  if (O?.lost) miss(`the outgoing carrier is not on screen at the cut (${O.why})`);
  if (I?.lost) miss(`the incoming carrier is not on screen at the cut (${I.why})`);
  if (O && I && !O.lost && !I.lost) {
    if (!(O.size > 0) || !(I.size > 0)) miss(`the ${!(O.size > 0) ? 'outgoing' : 'incoming'} carrier has no size at the cut (a shape of 0 px carries nothing)`);
    const so = Math.hypot(O.v[0], O.v[1]), si = Math.hypot(I.v[0], I.v[1]), still = so < T.rest && si < T.rest && Math.abs(O.zv) < T.restZ && Math.abs(I.zv) < T.restZ;
    if (still) v.rest = true;
    v.gap = r2(Math.hypot(I.at[0] - O.at[0], I.at[1] - O.at[1]));
    if (v.gap > T.gap) miss(`the centres are ${r0(v.gap)} px apart (at most ${T.gap}): out ${pt(O.at)}, in ${pt(I.at)}`);
    if (O.size > 0 && I.size > 0) {
      const want = ratio ?? 1;
      v.size = r2(I.size / O.size);
      if (Math.abs(I.size / O.size / want - 1) > T.size) miss(`the incoming is ${v.size}x the outgoing's size (${r0(O.size)} px > ${r0(I.size)} px; the ratio is ${want}, within ${T.size * 100}%)`);
    }
    if (so >= T.rest && si >= T.rest) {
      const turn = (Math.abs(Math.atan2(O.v[0] * I.v[1] - O.v[1] * I.v[0], O.v[0] * I.v[0] + O.v[1] * I.v[1])) * 180) / Math.PI;
      v.turn = r0(turn);
      v.speed = r2(si / so);
      if (turn > T.turn) miss(`the motion turns ${r0(turn)} degrees across the cut (at most ${T.turn}): out ${pt(O.v)} px/s, in ${pt(I.v)} px/s`);
      if (si / so < T.speed[0] || si / so > T.speed[1]) miss(`the speed changes x${v.speed} across the cut (${T.speed[0]}-${T.speed[1]}): out ${r0(so)} px/s, in ${r0(si)} px/s`);
    } else if (so >= T.rest || si >= T.rest) {
      if (so > 1e-9) v.speed = r2(si / so);
      const moving = so >= T.rest ? 'outgoing' : 'incoming';
      miss(`the ${moving} carrier moves at ${r0(Math.max(so, si))} px/s and the ${moving === 'outgoing' ? 'incoming' : 'outgoing'} one is at rest: the incoming starts at the outgoing's velocity (${T.speed[0]}-${T.speed[1]}x), or both rest`);
    }
    if (Math.abs(O.zv) >= T.restZ || Math.abs(I.zv) >= T.restZ) {
      const k = Math.abs(O.zv) > 1e-9 ? I.zv / O.zv : NaN;
      if (Number.isFinite(k)) v.scale = r2(k);
      if (Math.sign(O.zv) !== Math.sign(I.zv) && Math.abs(O.zv) >= T.restZ && Math.abs(I.zv) >= T.restZ) miss(`the scale turns at the cut: the outgoing ${O.zv > 0 ? 'pushes in' : 'pulls back'} (${r2(O.zv)}/s), the incoming ${I.zv > 0 ? 'pushes in' : 'pulls back'} (${r2(I.zv)}/s)`);
      else if (!(k >= T.speed[0] && k <= T.speed[1])) miss(`the scale speed changes across the cut (${T.speed[0]}-${T.speed[1]}x): out ${r2(O.zv)}/s, in ${r2(I.zv)}/s`);
    }
  }
  v.ok = v.misses.length === 0;
  return v;
}

/**
 * Pairs the two sides of every carried cut in a render's motion events (the `handoff` events logHandoff writes:
 * objects, or the JSON lines themselves) and checks that they meet: the centres within 30 px, the size within
 * 10% of the declared ratio (1 without one), the direction within 20 degrees and the speed within 0.8-1.25x (when
 * either side moves), the scale speed likewise (when either side zooms), and something carried at all: a carrier
 * at rest on the same spot at 3 or more cuts is a fixed overlay (a bar, a label, a meter pinned over the film),
 * which carries nothing whatever ratio it declares. A side never logged is a miss, except with `partial` (a render
 * of some entries: `--only`). One verdict per cut, in film order.
 * @internal
 */
export function checkHandoffs(events: Iterable<unknown>, o: { partial?: boolean } = {}): HandoffVerdict[] {
  const cuts = new Map<string, { out: Map<string, NonNullable<ReturnType<typeof seenOf>>>; in: Map<string, NonNullable<ReturnType<typeof seenOf>>> }>();
  for (const raw of events) {
    let e: unknown = raw;
    if (typeof raw === 'string') try { e = JSON.parse(raw); } catch { continue; }
    const s = e && typeof e === 'object' ? seenOf(e as Record<string, unknown>) : null;
    if (!s) continue;
    const id = (e as { id: string }).id, side = (e as { side: HandoffSide }).side;
    if (!cuts.has(id)) cuts.set(id, { out: new Map(), in: new Map() });
    // (the same side logged by several pages is one line; a different line is a second measurement)
    cuts.get(id)![side].set(s.line, s);
  }
  const out: HandoffVerdict[] = [];
  for (const [id, c] of cuts) {
    const v = verdictOf(id, [...c.out.values()], [...c.in.values()], o.partial === true);
    if (v) out.push(v);
  }
  out.sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  // a fixed overlay: the same spot at rest at 3+ cuts (the spot within the gap, the size within the size tolerance)
  const T = HANDOFF_TOL, rests = out.filter((v) => v.rest && v.out && !v.out.lost);
  const same = (a: HandoffSeen, b: HandoffSeen) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) <= T.gap && Math.abs(b.size / a.size - 1) <= T.size;
  for (const v of rests) {
    const at = rests.filter((w) => same(v.out!, w.out!));
    if (at.length < 3) continue;
    v.misses.push(`a fixed overlay: the carrier rests on the same spot (${pt(v.out!.at)}, ${r0(v.out!.size)} px) at ${at.length} cuts (${at.map((w) => `${w.t.toFixed(2)} s`).join(', ')}); an element that never moves carries nothing across a cut: carry a shape both pictures draw, or move the carrier across (exitKeys, entryKeys)`);
    v.ok = false;
  }
  return out;
}

/** A verdict as the render reports a miss: `handoff: <id> at <t>s (<out scene> > <in scene>): <misses>` ('' for a cut that meets). @internal */
export function handoffLine(v: HandoffVerdict): string {
  if (v.ok) return '';
  const scenes = v.out?.scene || v.in?.scene ? ` (${v.out?.scene ?? '?'} > ${v.in?.scene ?? '?'})` : '';
  return `handoff: ${v.id} at ${v.t.toFixed(2)}s${scenes}: ${v.misses.join('; ')}`;
}
