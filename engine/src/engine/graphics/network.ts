// Who connects to whom, and the route through it: the internet's routers, a model's neurons, a social graph,
// a power grid, drawn as an engineer's figure. The layout is baked once at construction (a seeded force
// layout inside a rect, the positions given, or layers across it), then read back by t. Each node is a
// precise glyph by its kind (a router's ring with a port where every cable plugs in, a switch's ported box,
// an endpoint's terminal, a hub's dial, a plain dot for people), each edge a cable as wide as its capacity,
// bowed or straight, with a conductor down its middle and a ferrule at each end. Everything a figure says
// comes from the graph itself: route() finds the shortest path (by hop count or by weight: a latency, a
// cost), hops() the distance of every node from a source; travel() lights that path hop by hop on its words
// with a packet riding it, and readout() gives the hop count and the latency as they accrue; wave() spreads
// from a source, each node lighting at its distance (a rumour, a virus, a broadcast). The nodes that matter
// are named where they have room (a force layout keeps that room clear); anchor() gives a node's or the
// packet's point and size on screen at t, for a carry or a match cut into the next medium.
//
//   const net = new Network({ nodes, edges, rect: [100, 560, 880, 1140], seed: 3 });
//   const trip = net.trip(net.route('phone', 'server')!, said('request'));
//   net.draw(ctx, tf, { t0: start }); net.wave(ctx, tf, { from: 'phone', at: said('every') }); net.travel(ctx, tf, trip);
//   const { hops, cost } = net.readout(trip, tf), out = net.anchor(trip, tf, { view: cam });   // the figures; the packet on screen, to carry
import { forceSimulation, forceLink, forceManyBody, forceCollide, forceX, forceY, type SimulationNodeDatum, type SimulationLinkDatum } from 'd3-force';
import { Delaunay } from 'd3-delaunay';
import { clamp, hash, mulberry32, EASE, DUR } from '../util';
import { rgba } from '../palette';
import { logEnter } from '../motionlog';
import { SAFE, READ_FOOT } from '../spoken';
import { swatch, type Surface } from './swatch';
import { label, labelWidth } from './source';

type P = [number, number];
type Rect = [number, number, number, number];

/** How a node is drawn: a router's ring, a switch's ported box, an endpoint's terminal, a hub's dial, a plain dot. */
export type NetKind = 'router' | 'switch' | 'end' | 'hub' | 'dot';

/** A node of a network. */
export interface NetNode {
  id: string;
  /** Its glyph (default 'router'). */
  kind?: NetKind;
  /** Its place, pinned (rect px; a force layout lays the others out round it). */
  at?: P;
  /** Where a force layout starts it (a hint: it moves). */
  near?: P;
  /** Its layer, for layout 'layers' (0 at the top). */
  layer?: number;
  /** Its glyph's radius, px (default the network's `size`). */
  size?: number;
}

/** A link between two nodes: `weight` is what a route by weight adds up (a latency, a cost; default 1), `width` its capacity tier (1-3, default 1: a heavier cable). */
export interface NetEdge { from: string; to: string; weight?: number; width?: number }

/** A network: its graph, where it is laid out and how, and what it is drawn on. */
export interface NetworkOpts {
  /** At most 1500 nodes and (edges) 6000 edges: a larger graph is refused with its counts. */
  nodes: NetNode[];
  edges: NetEdge[];
  /** Where it is laid out [x, y, w, h] (sheet px; screen px with the camera at rest). */
  rect: Rect;
  /** 'force' (default unless every node has `at`): a seeded force layout baked at construction; 'given' (each node's `at`); 'layers' (each node's `layer`, rows top to bottom). */
  layout?: 'force' | 'given' | 'layers';
  /** The force layout's seed (default 1): the same seed, the same picture. */
  seed?: number;
  /** The force layout's ticks (default 300). */
  iterations?: number;
  /** How far a cable bows, a share of its length (default 0.08; 0 straight). */
  curve?: number;
  /** Edges run one way (default false: either way). */
  directed?: boolean;
  /** A glyph's radius, px (default 20). */
  size?: number;
  /** The unit of the weights ('ms'): set after each leg's cost. */
  unit?: string;
  /** What it is drawn on (default 'ink'). */
  on?: Surface;
  /** The y (rect px) its labels keep above (default READ_FOOT - 12). */
  wordsAbove?: number;
  /** The nodes that matter, named (id: words): placed at construction where each has room, clear of the others (a force layout keeps room round them); drawn by names(). */
  names?: Record<string, string>;
  /** Rects [x, y, w, h] its labels keep clear of (a title, a figure). */
  keepOut?: Rect[];
}

/** A shortest route: its node ids, each leg's weight, their sum, and the hop count. */
export interface NetRoute { path: string[]; legs: number[]; cost: number; hops: number }

/** A route timed: when the packet leaves each node on it and lands at the next. */
export interface NetTrip { route: NetRoute; leave: number[]; arrive: number[] }

/**
 * Where a node (or a trip's packet) stands at t, for a carry or a match cut into or out of the network: its
 * centre, its size (a glyph's full width; the packet's length), its heading (radians: the packet's direction of
 * travel, 0 for a node) and whether it is up at t.
 */
export interface NetAnchor { x: number; y: number; size: number; angle: number; shown: boolean }

/** How the network itself stands at t (Network.draw). */
export interface NetDraw {
  /** When it draws in: a sweep down the rect over 0.45 s, each cable drawn out from its first node. Undefined: it stands. */
  t0?: number;
  /** Everything but what the route and the wave lit recedes from `at` to `to` of its light (0.25-0.5), over 0.5 s. */
  recede?: { at: number | undefined; to: number };
}

interface Spot { x: number; y: number; align: 'left' | 'right' | 'center'; base: 'top' | 'bottom' | 'middle'; box: Rect }
interface Nd { i: number; id: string; kind: NetKind; x: number; y: number; r: number; cables: Cb[] }
interface Cb { i: number; a: Nd; b: Nd; w: number; weight: number; xs: Float64Array; ys: Float64Array; L: Float64Array; len: number }

const N_SAMPLES = 24;
const NET_MAX_NODES = 1500, NET_MAX_EDGES = 6000;
const warned = new Set<string>();
const warnOnce = (k: string, m: string) => { if (!warned.has(k)) { warned.add(k); console.warn(m); } };

/** A cable's width on screen for its capacity tier (1: 3 px, 2: 5 px, 3: 8 px). */
const cableWidth = (tier: number) => (tier >= 3 ? 8 : tier >= 2 ? 5 : 3);

/**
 * A network laid out once in `rect`: draw() stands its cables and glyphs, route() and hops() read the graph,
 * travel() lights a timed route (trip()) hop by hop with its packet and readout() says where it stands,
 * wave() spreads from a source, names() and label() set words where they have room, anchor() gives a node's
 * or the packet's place for a cut. Unknown ids are left out with one warning.
 */
export class Network {
  private nodes: Nd[] = [];
  private cables: Cb[] = [];
  private byId = new Map<string, Nd>();
  private adj = new Map<Nd, { to: Nd; cable: Cb }[]>();
  private sw: ReturnType<typeof swatch>;
  private named: { nd: Nd; text: string; spot: Spot }[] = [];
  private spots = new Map<string, Spot | null>();
  /** The nodes' highest and lowest y, for draw()'s sweep. */
  private span: [number, number] = [0, 0];

  constructor(private o: NetworkOpts) {
    this.sw = swatch(o.on ?? 'ink');
    const size = o.size ?? 20;
    // (the layout runs 300 ticks over every pair and every frame draws every cable: a graph past the bound is refused with its counts)
    const nn = o.nodes?.length ?? 0, ne = o.edges?.length ?? 0;
    if (nn > NET_MAX_NODES || ne > NET_MAX_EDGES) throw new Error(`Network: ${nn} nodes and ${ne} edges are past the supported ${NET_MAX_NODES} nodes and ${NET_MAX_EDGES} edges: show the part of the graph the beat is about`);
    const ids = new Set<string>();
    const list = (o.nodes ?? []).filter((n) => n && typeof n.id === 'string' && !ids.has(n.id) && !!ids.add(n.id));
    list.forEach((n, i) => {
      const kind = n.kind ?? 'router', r = n.size ?? (kind === 'hub' ? size * 1.35 : kind === 'dot' ? size * 0.5 : size);
      const nd: Nd = { i, id: n.id, kind, x: 0, y: 0, r, cables: [] };
      this.nodes.push(nd); this.byId.set(n.id, nd); this.adj.set(nd, []);
    });
    const seen = new Set<string>(), edges: [Nd, Nd, NetEdge][] = [];
    for (const e of o.edges ?? []) {
      const a = this.byId.get(e?.from), b = this.byId.get(e?.to);
      if (!a || !b || a === b) { warnOnce(`edge ${e?.from}-${e?.to}`, `Network: the edge ${e?.from} - ${e?.to} names a node that is not there (or itself): left out`); continue; }
      const key = o.directed ? `${a.i}>${b.i}` : `${Math.min(a.i, b.i)}-${Math.max(a.i, b.i)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push([a, b, e]);
    }
    this.layout(list, edges);
    if (this.nodes.length) this.span = [Math.min(...this.nodes.map((nd) => nd.y)), Math.max(...this.nodes.map((nd) => nd.y))];
    // the cables, from rim to rim, bowed to one side by their seed
    edges.forEach(([a, b, e], i) => {
      const weight = Number.isFinite(e.weight) && e.weight! >= 0 ? e.weight! : 1;
      const cb = this.cable(i, a, b, cableWidth(Number.isFinite(e.width) ? e.width! : 1), weight);
      this.cables.push(cb);
      a.cables.push(cb); b.cables.push(cb);
      this.adj.get(a)!.push({ to: b, cable: cb });
      if (!o.directed) this.adj.get(b)!.push({ to: a, cable: cb });
    });
    // the names, in the order given, each clear of the ones before it
    for (const [id, text] of Object.entries(o.names ?? {})) {
      const nd = this.byId.get(id);
      if (!nd) { warnOnce(`name ${id}`, `Network: no node "${id}" to name`); continue; }
      this.named.push({ nd, text, spot: this.spot(nd, text, 40, 14, this.named.map((m) => m.spot.box)) ?? this.beside(nd, text, 40, 14) });
    }
  }

  /** Places every node: pinned, in layers, or by a seeded force layout (baked here: its timer never runs). */
  private layout(list: NetNode[], edges: [Nd, Nd, NetEdge][]) {
    const [rx, ry, rw, rh] = this.o.rect, n = this.nodes.length;
    if (!n) return;
    const mode = this.o.layout ?? (list.every((m) => m.at) ? 'given' : 'force');
    if (mode === 'given') {
      this.nodes.forEach((nd, i) => { const at = list[i]!.at ?? list[i]!.near ?? [rx + rw / 2, ry + rh / 2]; nd.x = at[0]; nd.y = at[1]; });
      return;
    }
    if (mode === 'layers') {
      const rows = new Map<number, Nd[]>();
      this.nodes.forEach((nd, i) => { const l = Math.max(0, Math.round(list[i]!.layer ?? 0)); rows.set(l, [...(rows.get(l) ?? []), nd]); });
      const keys = [...rows.keys()].sort((a, b) => a - b);
      keys.forEach((l, j) => {
        const row = rows.get(l)!, y = keys.length > 1 ? ry + (rh * j) / (keys.length - 1) : ry + rh / 2;
        row.forEach((nd, k) => { nd.x = rx + (rw * (k + 0.5)) / row.length; nd.y = y; });
      });
      return;
    }
    type SN = SimulationNodeDatum & { nd: Nd | null; rad: number };
    const named = new Map(Object.entries(this.o.names ?? {}));
    const rnd = mulberry32((this.o.seed ?? 1) * 7919 + 17);
    // (a named node the layout moves keeps the others a label's half width off, so its name has room beside it)
    const sim: SN[] = this.nodes.map((nd, i) => {
      const src = list[i]!, start = src.at ?? src.near ?? [rx + rw * (0.15 + 0.7 * rnd()), ry + rh * (0.15 + 0.7 * rnd())], text = named.get(nd.id);
      return { nd, rad: Math.max(nd.r * 2.4, text !== undefined && !src.at ? nd.r + 0.55 * labelWidth(text) : 0), x: start[0], y: start[1], ...(src.at ? { fx: src.at[0], fy: src.at[1] } : {}) };
    });
    // (a pinned node's name: the box it will want, held clear by fixed bodies along it)
    const bodies: SN[] = [];
    this.nodes.forEach((nd, i) => {
      const at = list[i]!.at, text = named.get(nd.id);
      if (!at || text === undefined) return;
      nd.x = at[0]; nd.y = at[1];
      const box = this.claim(nd, text);
      if (!box) return;
      const k = Math.max(1, Math.ceil(box[2] / box[3])), rad = Math.hypot(box[2] / k, box[3]) / 2;
      for (let j = 0; j < k; j++) { const x = box[0] + (box[2] * (j + 0.5)) / k, y = box[1] + box[3] / 2; bodies.push({ nd: null, rad, x, y, fx: x, fy: y }); }
    });
    const links: SimulationLinkDatum<SN>[] = edges.map(([a, b]) => ({ source: sim[a.i]!, target: sim[b.i]! }));
    // (a link about as long as a triangulated mesh of n nodes filling the rect has)
    const L = 1.07 * Math.sqrt((rw * rh) / Math.max(1, n)), pad = Math.max(...this.nodes.map((nd) => nd.r)) + 8;
    const s = forceSimulation([...sim, ...bodies]).stop().randomSource(mulberry32((this.o.seed ?? 1) * 104729 + 3))
      .force('link', forceLink<SN, SimulationLinkDatum<SN>>(links).distance(L).strength(0.5))
      .force('charge', forceManyBody<SN>().strength((d) => (d.nd ? -L * 0.9 : 0)).distanceMax(L * 3))
      .force('collide', forceCollide<SN>((d) => d.rad))
      .force('x', forceX<SN>(rx + rw / 2).strength(0.008))
      .force('y', forceY<SN>(ry + rh / 2).strength(0.008));
    const ticks = Math.max(0, Math.round(this.o.iterations ?? 300));
    for (let k = 0; k < ticks; k++) {
      s.tick();
      // (kept inside the rect, a glyph's radius in)
      for (const d of sim) { d.x = clamp(d.x!, rx + pad, rx + rw - pad); d.y = clamp(d.y!, ry + pad, ry + rh - pad); }
    }
    for (const d of sim) { d.nd!.x = d.fx ?? d.x!; d.nd!.y = d.fy ?? d.y!; }
  }

  /** Where a ray from a node's centre toward (dx, dy) leaves its glyph. */
  private rim(nd: Nd, dx: number, dy: number): P {
    const d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    if (nd.kind === 'switch' || nd.kind === 'end') {
      const [hw, hh] = this.half(nd), k = Math.min(hw / Math.max(1e-9, Math.abs(ux)), hh / Math.max(1e-9, Math.abs(uy)));
      return [nd.x + ux * k, nd.y + uy * k];
    }
    return [nd.x + ux * nd.r, nd.y + uy * nd.r];
  }

  /** A box glyph's half width and height. */
  private half(nd: Nd): [number, number] { return nd.kind === 'switch' ? [nd.r * 1.3, nd.r * 0.66] : [nd.r * 0.8, nd.r * 0.8]; }

  /** A cable from a's rim to b's rim: a quadratic bowed by `curve` to the side its seed picks, sampled by length. */
  private cable(i: number, a: Nd, b: Nd, w: number, weight: number): Cb {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, side = hash(i, 5) < 0.5 ? -1 : 1;
    const bow = (this.o.curve ?? 0.08) * d * side * (0.6 + 0.4 * hash(i, 6));
    const cx = (a.x + b.x) / 2 - (dy / d) * bow, cy = (a.y + b.y) / 2 + (dx / d) * bow;
    const p0 = this.rim(a, cx - a.x, cy - a.y), p2 = this.rim(b, cx - b.x, cy - b.y);
    const xs = new Float64Array(N_SAMPLES + 1), ys = new Float64Array(N_SAMPLES + 1), L = new Float64Array(N_SAMPLES + 1);
    for (let j = 0; j <= N_SAMPLES; j++) {
      const k = j / N_SAMPLES;
      xs[j] = (1 - k) ** 2 * p0[0] + 2 * (1 - k) * k * cx + k * k * p2[0];
      ys[j] = (1 - k) ** 2 * p0[1] + 2 * (1 - k) * k * cy + k * k * p2[1];
      if (j) L[j] = L[j - 1]! + Math.hypot(xs[j]! - xs[j - 1]!, ys[j]! - ys[j - 1]!);
    }
    return { i, a, b, w, weight, xs, ys, L, len: L[N_SAMPLES]! };
  }

  /** The point `ell` px along a cable from `from`'s end (and its direction). */
  private along(cb: Cb, from: Nd, ell: number): { x: number; y: number; ang: number } {
    const fwd = from === cb.a, s = clamp(fwd ? ell : cb.len - ell, 0, cb.len), L = cb.L;
    let lo = 0, hi = N_SAMPLES;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (L[m]! < s) lo = m; else hi = m; }
    const seg = L[hi]! - L[lo]!, k = seg > 0 ? (s - L[lo]!) / seg : 0;
    const x = cb.xs[lo]! + (cb.xs[hi]! - cb.xs[lo]!) * k, y = cb.ys[lo]! + (cb.ys[hi]! - cb.ys[lo]!) * k;
    const ang = Math.atan2(cb.ys[hi]! - cb.ys[lo]!, cb.xs[hi]! - cb.xs[lo]!) + (fwd ? 0 : Math.PI);
    return { x, y, ang };
  }

  /** A stretch of cable from `from`'s end, a to b px along it, appended to the path. */
  private trace(c: CanvasRenderingContext2D, cb: Cb, from: Nd, a: number, b: number) {
    const p = this.along(cb, from, a);
    c.moveTo(p.x, p.y);
    const fwd = from === cb.a;
    for (let j = 1; j < N_SAMPLES; j++) {
      const l = fwd ? cb.L[j]! : cb.len - cb.L[N_SAMPLES - j]!;
      if (l > a && l < b) { const k = fwd ? j : N_SAMPLES - j; c.lineTo(cb.xs[k]!, cb.ys[k]!); }
    }
    const e = this.along(cb, from, b);
    c.lineTo(e.x, e.y);
  }

  /** A node's place (rect px), or null. */
  pos(id: string): P | null { const nd = this.byId.get(id); return nd ? [nd.x, nd.y] : null; }

  /** Every node's id, kind, place and degree (its cables), in the order given. */
  places(): { id: string; kind: NetKind; at: P; degree: number }[] { return this.nodes.map((nd) => ({ id: nd.id, kind: nd.kind, at: [nd.x, nd.y], degree: nd.cables.length })); }

  /**
   * The shortest route from `from` to `to`: by 'weight' (default: the least total weight, Dijkstra) or by
   * 'hops' (the fewest cables). Ties go to the nodes listed first, so the same graph always gives the same
   * route. Null when either is unknown or `to` cannot be reached.
   */
  route(from: string, to: string, by: 'weight' | 'hops' = 'weight'): NetRoute | null {
    const s = this.byId.get(from), g = this.byId.get(to);
    if (!s || !g) return null;
    const dist = new Map<Nd, number>([[s, 0]]), prev = new Map<Nd, { nd: Nd; cable: Cb }>(), done = new Set<Nd>();
    for (;;) {
      let u: Nd | null = null;
      for (const nd of this.nodes) if (!done.has(nd) && dist.has(nd) && (!u || dist.get(nd)! < dist.get(u)! || (dist.get(nd) === dist.get(u) && nd.i < u.i))) u = nd;
      if (!u || u === g) break;
      done.add(u);
      for (const { to: v, cable } of this.adj.get(u)!) {
        const d = dist.get(u)! + (by === 'hops' ? 1 : cable.weight);
        if (!dist.has(v) || d < dist.get(v)! - 1e-12) { dist.set(v, d); prev.set(v, { nd: u, cable }); }
      }
    }
    if (!dist.has(g)) return null;
    const path: Nd[] = [g], legs: number[] = [];
    for (let v = g; v !== s;) { const p = prev.get(v)!; legs.unshift(p.cable.weight); path.unshift(p.nd); v = p.nd; }
    return { path: path.map((nd) => nd.id), legs, cost: legs.reduce((a, b) => a + b, 0), hops: legs.length };
  }

  /** Every node's hop count from `from` (breadth first; nodes it cannot reach are left out). */
  hops(from: string): Map<string, number> {
    const out = new Map<string, number>();
    for (const [nd, d] of this.bfs(from).dist) out.set(nd.id, d);
    return out;
  }

  /** Breadth first from `from`: each node's distance and the cable it was first reached by (its parent's). */
  private bfs(from: string) {
    const s = this.byId.get(from), dist = new Map<Nd, number>(), via = new Map<Nd, { nd: Nd; cable: Cb }>();
    if (!s) return { dist, via };
    dist.set(s, 0);
    const queue = [s];
    for (let k = 0; k < queue.length; k++) {
      const u = queue[k]!;
      for (const { to: v, cable } of [...this.adj.get(u)!].sort((p, q) => p.to.i - q.to.i)) {
        if (dist.has(v)) continue;
        dist.set(v, dist.get(u)! + 1); via.set(v, { nd: u, cable }); queue.push(v);
      }
    }
    return { dist, via };
  }

  /**
   * Times a route: `at` is when the packet leaves its first node (each leg then takes its weight times `per`
   * seconds, default the share that makes the average leg 0.42 s: a leg twice the latency takes twice as long;
   * a short leg never runs faster than 640 px/s), or each node's time in order ([leaves the first, lands at the
   * second, ...], one per node on the path; an undefined one is timed between the ones given in proportion to
   * those legs' own times). The packet rests `dwell` s (default 0.08) at each node it passes, as a router
   * stores and forwards. A leg given less time than its length at 720 px/s warns.
   */
  trip(route: NetRoute, at: number | (number | undefined)[] | undefined, o: { per?: number; dwell?: number } = {}): NetTrip {
    const n = route.hops, dwell = o.dwell ?? 0.08, legs = route.legs;
    const per = o.per ?? (n ? (0.42 * n) / Math.max(1e-9, route.cost) : 0);
    // (each leg's own time: its weight's share, never under its length at 640 px/s; summed with the dwells between)
    const cum = [0];
    legs.forEach((w, i) => {
      const len = this.cableOf(route.path[i]!, route.path[i + 1]!)?.len ?? 0;
      cum.push(cum[i]! + Math.max(w * per, len / 640) + (i ? dwell : 0));
    });
    const times: (number | undefined)[] = Array.isArray(at) ? at.slice(0, n + 1) : [at];
    while (times.length < n + 1) times.push(undefined);
    const known = times.map((x, i) => (x !== undefined && Number.isFinite(x) ? i : -1)).filter((i) => i >= 0);
    if (!known.length) return { route, leave: [], arrive: [] };
    const T = times.map((x, i) => {
      if (x !== undefined && Number.isFinite(x)) return x;
      const lo = [...known].reverse().find((k) => k < i), hi = known.find((k) => k > i);
      // (between two given times: in proportion to the legs' own times; outside them: at their own times)
      if (lo !== undefined && hi !== undefined) return times[lo]! + ((times[hi]! - times[lo]!) * (cum[i]! - cum[lo]!)) / Math.max(1e-9, cum[hi]! - cum[lo]!);
      if (lo !== undefined) return times[lo]! + cum[i]! - cum[lo]!;
      return times[hi!]! - (cum[hi!]! - cum[i]!);
    });
    const leave = legs.map((_, i) => T[i]! + (i ? dwell : 0)), arrive = legs.map((_, i) => Math.max(leave[i]!, T[i + 1]!));
    // (a packet a Canvas2D layer carries faster than about 720 px/s strobes)
    legs.forEach((_, i) => {
      const cb = this.cableOf(route.path[i]!, route.path[i + 1]!), dur = arrive[i]! - leave[i]!;
      if (cb && dur > 0 && cb.len / dur > 720) warnOnce(`fast ${route.path[i]}`, `Network: the packet runs ${route.path[i]} -> ${route.path[i + 1]} at ${Math.round(cb.len / dur)} px/s (over 720 px/s strobes on a Canvas2D layer): give the trip more time`);
    });
    return { route, leave, arrive };
  }

  /** A leg's weight as its chip says it: "+12 ms". */
  private legText(w: number) { return `+${parseFloat(w.toFixed(2))}${this.o.unit ? ' ' + this.o.unit : ''}`; }

  /** The cable between two nodes (either way unless directed), or undefined. */
  private cableOf(a: string, b: string) {
    const A = this.byId.get(a), B = this.byId.get(b);
    return A && B ? this.adj.get(A)!.find((x) => x.to === B)?.cable : undefined;
  }

  /**
   * Where a trip stands at t, from the graph itself: the `hops` landed and their `cost` (the weight of every
   * leg landed: each hop and its weight rolling in over DUR.feedback as the packet lands, for drawFigure), the
   * leg under way (-1 before it leaves), whether it has arrived, and the packet's place.
   */
  readout(trip: NetTrip, t: number): { hops: number; cost: number; leg: number; done: boolean; at: P | null } {
    let hops = 0, cost = 0, leg = -1, at: P | null = null;
    trip.leave.forEach((l, i) => {
      const landed = EASE.enter(clamp((t - trip.arrive[i]!) / DUR.feedback));
      hops += landed;
      cost += trip.route.legs[i]! * landed;
      if (t >= l) leg = i;
    });
    if (leg >= 0) {
      const cb = this.cableOf(trip.route.path[leg]!, trip.route.path[leg + 1]!), from = this.byId.get(trip.route.path[leg]!)!;
      const l = trip.leave[leg]!, a = trip.arrive[leg]!, k = a > l ? clamp((t - l) / (a - l)) : 1;
      if (cb) { const p = this.along(cb, from, k * cb.len); at = [p.x, p.y]; }
    }
    return { hops, cost, leg, done: trip.arrive.length > 0 && t >= trip.arrive[trip.arrive.length - 1]!, at };
  }

  /**
   * Draws the network at t: every cable (as wide as its tier, its conductor down the middle, a ferrule at each
   * end) and every glyph (a port on its rim for each cable), sweeping in down the rect from t0 over 0.45 s; with
   * `recede`, all but what a route or wave lit then gives way.
   */
  draw(c: CanvasRenderingContext2D, t: number, o: NetDraw = {}) {
    if (!this.nodes.length) return;
    logEnter('network', 'build', o.t0, (o.t0 ?? 0) + 0.7, { n: this.nodes.length });
    const sw = this.sw, when = (nd: Nd) => this.drawnAt(nd, o.t0);
    const dim = o.recede && o.recede.at !== undefined ? 1 - (1 - clamp(o.recede.to)) * EASE.enterSoft(clamp((t - o.recede.at) / 0.5)) : 1;
    c.save();
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (const cb of this.cables) {
      // (drawn out from the end that comes in first)
      const [first, second] = when(cb.a) <= when(cb.b) ? [cb.a, cb.b] : [cb.b, cb.a];
      const k = o.t0 === undefined ? 1 : EASE.enterSoft(clamp((t - when(first)) / 0.25));
      if (k <= 0) continue;
      const e = cb.len * k;
      c.globalAlpha = dim;
      c.strokeStyle = sw.type(0.2); c.lineWidth = cb.w + 2;
      c.beginPath(); this.trace(c, cb, first, 0, e); c.stroke();
      c.strokeStyle = sw.type(0.55); c.lineWidth = cb.w >= 5 ? 1.6 : 1.2;
      c.beginPath(); this.trace(c, cb, first, 0, e); c.stroke();
      if (cb.w >= 8) {
        // (a trunk: two conductors)
        c.lineWidth = 1;
        for (const s of [-2.2, 2.2]) { c.beginPath(); this.offsetTrace(c, cb, first, e, s); c.stroke(); }
      }
      // ferrules where it plugs in
      c.strokeStyle = sw.type(0.8); c.lineWidth = cb.w + 3; c.lineCap = 'butt';
      c.beginPath(); this.trace(c, cb, first, 0, Math.min(e, 9)); c.stroke();
      if (k >= 1) { c.beginPath(); this.trace(c, cb, second, 0, 9); c.stroke(); }
      c.lineCap = 'round';
    }
    c.globalAlpha = 1;
    for (const nd of this.nodes) {
      const k = o.t0 === undefined ? 1 : EASE.enter(clamp((t - when(nd)) / 0.2));
      if (k <= 0) continue;
      c.globalAlpha = dim;
      this.glyph(c, nd, 0.7 + 0.3 * k, sw.type(0.92 * k), sw.type(0.5 * k));
    }
    c.restore();
  }

  /** When draw() sweeps a node in: down the rect from t0 over 0.45 s (-Infinity with no t0: it stands). */
  private drawnAt(nd: Nd, t0: number | undefined) {
    if (t0 === undefined) return -Infinity;
    const [y0, y1] = this.span;
    return t0 + (0.45 * (nd.y - y0)) / Math.max(1, y1 - y0);
  }

  /**
   * Where node `id` (or a trip's packet) is at t, for a carry or a match cut: on the sheet, or on screen through
   * `view` (a Cam2D, read at t, or a function of the sheet point; the size scaled and the heading turned with
   * it). A node is shown once draw() with `t0` has swept it in; a packet while it is under way (before it
   * leaves, at its first node; after it lands, at its last; not shown). Null for an unknown id or a trip that
   * is not timed.
   */
  anchor(what: string | NetTrip, t: number, o: { t0?: number; view?: { toScreen(t: number, p: [number, number]): [number, number] } | ((p: [number, number]) => [number, number]) } = {}): NetAnchor | null {
    let a: NetAnchor;
    if (typeof what === 'string') {
      const nd = this.byId.get(what);
      if (!nd) return null;
      const size = nd.kind === 'switch' || nd.kind === 'end' ? this.half(nd)[0] * 2 : nd.r * 2;
      a = { x: nd.x, y: nd.y, size, angle: 0, shown: t >= this.drawnAt(nd, o.t0) + 0.2 };
    } else {
      if (!what.leave.length) return null;
      const read = this.readout(what, t), path = what.route.path;
      if (read.leg < 0) { const nd = this.byId.get(path[0]!)!; a = { x: nd.x, y: nd.y, size: 36, angle: 0, shown: false }; }
      else {
        const cb = this.cableOf(path[read.leg]!, path[read.leg + 1]!), from = this.byId.get(path[read.leg]!)!;
        const l = what.leave[read.leg]!, e = what.arrive[read.leg]!, k = e > l ? clamp((t - l) / (e - l)) : 1;
        const p = cb ? this.along(cb, from, k * cb.len) : { x: from.x, y: from.y, ang: 0 };
        a = { x: p.x, y: p.y, size: 36, angle: p.ang, shown: !read.done };
      }
    }
    const v = o.view;
    if (!v) return a;
    const map = typeof v === 'function' ? v : (q: [number, number]) => v.toScreen(t, q);
    const p = map([a.x, a.y]), q = map([a.x + Math.cos(a.angle), a.y + Math.sin(a.angle)]);
    return { x: p[0], y: p[1], size: a.size * Math.hypot(q[0] - p[0], q[1] - p[1]), angle: Math.atan2(q[1] - p[1], q[0] - p[0]), shown: a.shown };
  }

  /** A cable's path shifted `s` px to one side of its line (a trunk's second conductor), to length e. */
  private offsetTrace(c: CanvasRenderingContext2D, cb: Cb, from: Nd, e: number, s: number) {
    for (let k = 0; k <= 12; k++) {
      const p = this.along(cb, from, (e * k) / 12), nx = -Math.sin(p.ang) * s, ny = Math.cos(p.ang) * s;
      k ? c.lineTo(p.x + nx, p.y + ny) : c.moveTo(p.x + nx, p.y + ny);
    }
  }

  /** A node's glyph at `scale`, its structure in `ink`, its fine detail in `fine`, a port on its rim for each cable; `fill` knocks out the ground behind it. */
  private glyph(c: CanvasRenderingContext2D, nd: Nd, scale: number, ink: string, fine: string, fill = true) {
    const sw = this.sw, r = nd.r * scale;
    c.save();
    c.translate(nd.x, nd.y);
    c.fillStyle = sw.ground(1);
    c.strokeStyle = ink;
    if (nd.kind === 'switch' || nd.kind === 'end') {
      const [hw, hh] = this.half(nd).map((v) => v * scale) as [number, number];
      c.beginPath(); c.roundRect(-hw, -hh, hw * 2, hh * 2, Math.min(4, hh * 0.3)); if (fill) c.fill();
      c.lineWidth = 3; c.stroke();
      if (nd.kind === 'switch') {
        // a row of ports along its face, one more than it uses, and its status lamp
        const n = clamp(nd.cables.length + 1, 4, 8), pw = Math.min(7, (hw * 1.6) / n - 3);
        c.fillStyle = fine;
        for (let k = 0; k < n; k++) c.fillRect(-hw * 0.8 + ((hw * 1.6) * (k + 0.5)) / n - pw / 2, hh * 0.1, pw, pw);
        c.fillStyle = ink; c.beginPath(); c.arc(-hw * 0.72, -hh * 0.42, 2.4, 0, Math.PI * 2); c.fill();
        c.strokeStyle = fine; c.lineWidth = 1.4; c.beginPath(); c.moveTo(-hw * 0.5, -hh * 0.42); c.lineTo(hw * 0.75, -hh * 0.42); c.stroke();
      } else {
        // a terminal: an inset frame and its contact
        c.strokeStyle = fine; c.lineWidth = 1.5; c.strokeRect(-hw * 0.62, -hh * 0.62, hw * 1.24, hh * 1.24);
        c.fillStyle = ink; c.fillRect(-hw * 0.28, -hh * 0.28, hw * 0.56, hh * 0.56);
      }
    } else if (nd.kind === 'dot') {
      c.fillStyle = ink; c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill();
    } else {
      if (fill) { c.beginPath(); c.arc(0, 0, r + 2, 0, Math.PI * 2); c.fill(); }
      c.lineWidth = 3; c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = fine; c.lineWidth = 1.5;
      if (nd.kind === 'hub') {
        // a dial: a second ring inside the first, twelve ticks between them
        c.beginPath(); c.arc(0, 0, r - 6, 0, Math.PI * 2); c.stroke();
        c.beginPath();
        for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; c.moveTo(Math.cos(a) * (r - 6), Math.sin(a) * (r - 6)); c.lineTo(Math.cos(a) * (r - 12), Math.sin(a) * (r - 12)); }
        c.stroke();
        c.beginPath(); c.arc(0, 0, r * 0.36, 0, Math.PI * 2); c.stroke();
      } else {
        // a router: an inner ring and the four ticks of its crosshair
        c.beginPath(); c.arc(0, 0, r * 0.58, 0, Math.PI * 2); c.stroke();
        c.beginPath();
        for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + (k * Math.PI) / 2; c.moveTo(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62); c.lineTo(Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86); }
        c.stroke();
      }
      c.fillStyle = ink; c.beginPath(); c.arc(0, 0, Math.max(2.5, r * 0.16), 0, Math.PI * 2); c.fill();
    }
    c.restore();
    // a port where each cable plugs in
    if (nd.kind !== 'dot') {
      c.save();
      c.fillStyle = ink;
      for (const cb of nd.cables) {
        const p = this.along(cb, nd, 0);
        c.save(); c.translate(p.x, p.y); c.rotate(p.ang); c.fillRect(-3.5, -4.5, 7, 9); c.restore();
      }
      c.restore();
    }
  }

  /**
   * A wave from `from` on its word: each node lights at its hop count times `step` s (default 0.22) after
   * `at`, a ring spreading off it, the cable it was first reached by drawn on toward it hot and cooling to a
   * lit trace; with `numbers`, each node's hop count is typed beside it as it lights (where it has room above
   * the captions). From `until` it all fades over 0.5 s, the network as it was. Returns the time the last node lights.
   */
  wave(c: CanvasRenderingContext2D, t: number, o: { from: string; at: number | undefined; step?: number; numbers?: boolean; until?: number }) {
    const { dist, via } = this.bfs(o.from), step = o.step ?? 0.22, sw = this.sw, on = this.o.on ?? 'ink';
    const far = Math.max(0, ...dist.values());
    logEnter('pulse', 'draw', o.at, (o.at ?? 0) + far * step, { via: 'network wave', n: dist.size });
    if (o.at === undefined || t < o.at) return o.at === undefined ? undefined : o.at + far * step;
    const keep = o.until === undefined ? 1 : 1 - EASE.enterSoft(clamp((t - o.until) / 0.5));
    if (keep <= 0) return o.at + far * step;
    const hot = (a: number) => (on === 'print' ? sw.accent(a) : rgba(on === 'bone' ? 'signal' : 'ember', a));
    c.save();
    c.globalAlpha = keep;
    c.lineCap = 'round';
    for (const [nd, v] of via) {
      const T0 = o.at + (dist.get(v.nd)!) * step, T1 = o.at + dist.get(nd)! * step, k = clamp((t - T0) / Math.max(1e-6, T1 - T0));
      if (k <= 0) continue;
      const cool = clamp((t - T1) / 0.5);
      c.lineWidth = v.cable.w;
      c.strokeStyle = sw.type(0.7);
      c.beginPath(); this.trace(c, v.cable, v.nd, 0, v.cable.len * k); c.stroke();
      if (cool < 1) { c.strokeStyle = hot(1 - cool); c.stroke(); }
    }
    for (const [nd, d] of dist) {
      const T = o.at + d * step;
      if (t < T) continue;
      const ring = clamp((t - T) / 0.5);
      if (ring < 1) { c.strokeStyle = sw.accent(1 - ring); c.lineWidth = 3; c.beginPath(); c.arc(nd.x, nd.y, nd.r + 4 + 30 * EASE.enterSoft(ring), 0, Math.PI * 2); c.stroke(); }
      const cool = clamp((t - T) / 0.6);
      this.glyph(c, nd, 1, sw.type(1), sw.type(0.6));
      if (cool < 1) this.glyph(c, nd, 1, sw.accent(1 - cool), sw.accent(0.6 * (1 - cool)), false);
      logEnter('mark', 'pop', T, T + DUR.feedback, { via: 'network wave', node: nd.id });
    }
    c.restore();
    if (o.numbers) {
      // (each node's count where it has room, clear of the names and of each other; placed all at once, the first time)
      const key = `wave ${o.from}`;
      if (!this.spots.has(key)) {
        const taken = this.named.map((m) => m.spot.box);
        for (const [nd, d] of dist) {
          const sp = nd.id === o.from ? null : this.spot(nd, String(d), 40, 8, taken);
          this.spots.set(`${key}|${nd.id}`, sp);
          if (sp) taken.push(sp.box);
        }
        this.spots.set(key, null);
      }
      for (const [nd, d] of dist) {
        const sp = this.spots.get(`${key}|${nd.id}`);
        if (sp) label(c, String(d), sp.x, sp.y, t, o.at + d * step, { on, size: 40, align: sp.align, base: sp.base, alpha: keep });
      }
    }
    return o.at + far * step;
  }

  /**
   * A trip lit at t: each leg's cable lit in the accent behind the packet as it runs (at a constant speed: a
   * signal neither eases in nor out), each node it lands on ringing and staying lit, the packet a capsule
   * riding the cable; with `costs`, each leg's weight is typed beside the node it lands on ("+12 ms") as it
   * lands, giving way when the next leg lands (the last one stays; none where there is no room above
   * `wordsAbove`).
   */
  travel(c: CanvasRenderingContext2D, t: number, trip: NetTrip, o: { costs?: boolean } = {}) {
    const sw = this.sw, path = trip.route.path.map((id) => this.byId.get(id)!), on = this.o.on ?? 'ink';
    if (!trip.leave.length) return;
    logEnter('pulse', 'move', trip.leave[0], trip.arrive[trip.arrive.length - 1]!, { via: 'network route', hops: trip.route.hops });
    trip.arrive.forEach((a, i) => logEnter('mark', 'pop', a, a + DUR.feedback, { via: 'network hop', hop: i + 1 }));
    if (t < trip.leave[0]!) return;
    c.save();
    c.lineCap = 'round';
    let packet: { x: number; y: number; ang: number } | null = null;
    for (let i = 0; i < trip.leave.length; i++) {
      const l = trip.leave[i]!, a = trip.arrive[i]!, cb = this.cableOf(path[i]!.id, path[i + 1]!.id);
      if (!cb || t < l) continue;
      const k = a > l ? clamp((t - l) / (a - l)) : 1;
      c.strokeStyle = sw.accent(1); c.lineWidth = cb.w + 2;
      c.beginPath(); this.trace(c, cb, path[i]!, 0, cb.len * k); c.stroke();
      if (k < 1) packet = this.along(cb, path[i]!, cb.len * k);
    }
    // the nodes it has reached: lit, each ringing as it lands
    path.forEach((nd, i) => {
      const T = i ? trip.arrive[i - 1]! : trip.leave[0]!;
      if (t < T) return;
      const ring = clamp((t - T) / 0.5);
      if (ring < 1 && i) { c.strokeStyle = sw.accent(1 - ring); c.lineWidth = 3; c.beginPath(); c.arc(nd.x, nd.y, nd.r + 4 + 34 * EASE.enterSoft(ring), 0, Math.PI * 2); c.stroke(); }
      this.glyph(c, nd, 1, sw.accent(1), sw.type(0.7));
    });
    if (packet) {
      c.translate(packet.x, packet.y); c.rotate(packet.ang);
      c.fillStyle = sw.ground(1); c.beginPath(); c.roundRect(-18, -9, 36, 18, 9); c.fill();
      c.fillStyle = on === 'print' ? sw.accent(1) : rgba(on === 'bone' ? 'signal' : 'ember', 1); c.beginPath(); c.roundRect(-15, -6, 30, 12, 6); c.fill();
    }
    c.restore();
    if (o.costs) {
      // (each chip beside the node it lands on, clear of the names; placed all at once, the first time)
      const key = `trip ${trip.route.path.join('>')}`;
      if (!this.spots.has(key)) {
        const taken = this.named.map((m) => m.spot.box);
        trip.arrive.forEach((_, i) => this.spots.set(`${key}|${i}`, this.spot(path[i + 1]!, this.legText(trip.route.legs[i]!), 40, 8, taken)));
        this.spots.set(key, null);
      }
      trip.arrive.forEach((a, i) => {
        const sp = this.spots.get(`${key}|${i}`), next = trip.arrive[i + 1];
        if (!sp || t < a) return;
        const fade = next === undefined ? 1 : 1 - clamp((t - next) / 0.3);
        if (fade > 0) label(c, this.legText(trip.route.legs[i]!), sp.x, sp.y, t, a, { on, align: sp.align, base: sp.base, alpha: fade });
      });
    }
  }

  /**
   * Where a label of `text` (at `size`) goes beside a node: of sixteen directions round it (close in, then a
   * little and a little more out), the one with the most room between its cables and the fewest cables under
   * it (its own above all), its box clear of every glyph, of `keepOut`, of `taken` by a margin, of the safe area's edges and below
   * `wordsAbove`. Null when none is.
   */
  private spot(nd: Nd, text: string, size: number, gap: number, taken: Rect[]): Spot | null {
    const below = this.o.wordsAbove ?? READ_FOOT - 12, w = labelWidth(text, size) + size * 0.5, h = size * 1.24;
    const angs = nd.cables.map((cb) => this.along(cb, nd, 0).ang);
    let best: { cost: number; v: Spot } | null = null;
    const keep = taken.map((r): Rect => [r[0] - 10, r[1] - 10, r[2] + 20, r[3] + 20]);
    for (let k = 0; k < 144; k++) {
      const ring = Math.floor(k / 48), a = ((k % 16) / 16) * Math.PI * 2, variant = Math.floor((k % 48) / 16);
      const c = this.candidate(nd, a, variant, gap + ring * 26, w, h);
      if (!c || !this.fits(c.box, below)) continue;
      const { box } = c, hit = (r: Rect) => box[0] < r[0] + r[2] && box[0] + box[2] > r[0] && box[1] < r[1] + r[3] && box[1] + box[3] > r[1];
      if (this.nodes.some((m) => m !== nd && hit([m.x - m.r - 4, m.y - m.r - 4, m.r * 2 + 8, m.r * 2 + 8])) || keep.some(hit)) continue;
      // (room between its cables: the nearest cable's angle from this direction)
      const room = angs.length ? Math.min(...angs.map((g) => Math.abs(Math.atan2(Math.sin(g - a), Math.cos(g - a))))) : Math.PI;
      // (a cable under it is hidden by its plate: its own cables most of all, which it would cut off from it)
      let crossing = 0;
      for (const cb of this.cables) for (let j = 0; j <= N_SAMPLES; j += 2) if (cb.xs[j]! > box[0] && cb.xs[j]! < box[0] + box[2] && cb.ys[j]! > box[1] && cb.ys[j]! < box[1] + box[3]) crossing += cb.a === nd || cb.b === nd ? 6 : 1;
      const cost = -room * 6 + crossing * 5 + ring * 4 + (variant ? 1 : 0);
      if (!best || cost < best.cost) best = { cost, v: c };
    }
    return best?.v ?? null;
  }

  /**
   * A label's place `gap` px off a node toward angle a: beside it on the left or right, centred above or below
   * it, or (variant 1, 2) above or below it starting or ending at its edge. Null for a variant to the side.
   */
  private candidate(nd: Nd, a: number, variant: number, gap: number, w: number, h: number): Spot | null {
    const ca = Math.cos(a), sa = Math.sin(a), side = Math.abs(ca) > 0.38, d = this.reach(nd, a) + gap;
    if (side && variant) return null;
    const align = ca > 0.38 || variant === 1 ? 'left' : ca < -0.38 || variant === 2 ? 'right' : 'center', base = sa > 0.38 ? 'top' : sa < -0.38 ? 'bottom' : 'middle';
    const x = side || !variant ? nd.x + ca * d : nd.x + (variant === 1 ? -nd.r : nd.r), y = nd.y + sa * d;
    const bx = align === 'left' ? x : align === 'right' ? x - w : x - w / 2, by = base === 'top' ? y : base === 'bottom' ? y - h : y - h / 2;
    return { x, y, align, base, box: [bx - 4, by - 4, w + 8, h + 8] };
  }

  /** Whether a label's box stands inside the safe area, above `below` and clear of keepOut. */
  private fits(box: Rect, below: number) {
    if (box[0] < SAFE.left - 4 || box[0] + box[2] > SAFE.right + 4 || box[1] < SAFE.top || box[1] + box[3] > below) return false;
    return !(this.o.keepOut ?? []).some((r) => box[0] < r[0] + r[2] && box[0] + box[2] > r[0] && box[1] < r[1] + r[3] && box[1] + box[3] > r[1]);
  }

  /** Before a force layout, the box a pinned node's name will want: above it, else to its right, its left, below it (the first that fits). */
  private claim(nd: Nd, text: string): Rect | null {
    const below = this.o.wordsAbove ?? READ_FOOT - 12, w = labelWidth(text, 40) + 20, h = 40 * 1.24;
    for (const a of [-Math.PI / 2, 0, Math.PI, Math.PI / 2]) for (const variant of [0, 1, 2]) {
      const c = this.candidate(nd, a, variant, 14, w, h);
      if (c && this.fits(c.box, below)) return c.box;
    }
    return null;
  }

  /** How far from a node's centre its glyph ends toward angle a. */
  private reach(nd: Nd, a: number) { const [x, y] = this.rim(nd, Math.cos(a), Math.sin(a)); return Math.hypot(x - nd.x, y - nd.y); }

  /** A label's place when there is no room: to the node's right, with one warning. */
  private beside(nd: Nd, text: string, size: number, gap: number): Spot {
    warnOnce(`label ${nd.id}|${text}`, `Network: no room beside "${nd.id}" for "${text}" inside the safe area above y ${this.o.wordsAbove ?? READ_FOOT - 12}: it is set to its right`);
    const w = labelWidth(text, size), h = size * 1.24, x = nd.x + this.reach(nd, 0) + gap;
    return { x, y: nd.y, align: 'left', base: 'middle', box: [x, nd.y - h / 2, w, h] };
  }

  /** Draws the names (NetworkOpts.names), typed from t0; the ids in `accent` set in the accent. Returns their boxes. */
  names(c: CanvasRenderingContext2D, t: number, t0: number | undefined, o: { accent?: string[] } = {}) {
    return this.named.map(({ nd, text, spot }) => label(c, text, spot.x, spot.y, t, t0, { on: this.o.on ?? 'ink', align: spot.align, base: spot.base, accent: !!o.accent?.includes(nd.id) }));
  }

  /**
   * Names node `id` with `text` (typed from t0, label()) beside it where it has room, clear of the names: for a
   * label that comes and goes (the names stand placed together at construction). `accent` sets it in the accent.
   */
  label(c: CanvasRenderingContext2D, t: number, id: string, text: string, t0: number | undefined, o: { size?: number; accent?: boolean } = {}) {
    const nd = this.byId.get(id);
    if (!nd) { warnOnce(`label ${id}`, `Network: no node "${id}" to label`); return null; }
    const size = o.size ?? 40, key = `label ${id}|${text}|${size}`;
    if (!this.spots.has(key)) this.spots.set(key, this.spot(nd, text, size, 14, this.named.map((m) => m.spot.box)) ?? this.beside(nd, text, size, 14));
    const s = this.spots.get(key)!;
    return label(c, text, s.x, s.y, t, t0, { on: this.o.on ?? 'ink', size, align: s.align, base: s.base, accent: o.accent });
  }
}

/**
 * A seeded mesh of `n` routers in `rect` for a network the story describes but does not map (an ISP's
 * backbone, a city's grid): points spread by best-candidate sampling, joined by the Gabriel graph of their
 * Delaunay triangulation (two routers are linked when no third sits in the circle across them: a planar mesh
 * of 2-5 links a router). Each link gets an illustrative latency in ms (`weight`, from its length and the seed)
 * and a capacity tier (`width`). The nodes carry `near`, so a force layout evens them out from there. Ids are
 * `prefix` + index.
 */
export function netMesh(n: number, o: { rect: Rect; seed?: number; prefix?: string }): { nodes: NetNode[]; edges: NetEdge[] } {
  const [rx, ry, rw, rh] = o.rect, rnd = mulberry32((o.seed ?? 1) * 2654435761), prefix = o.prefix ?? 'r';
  const count = Math.max(0, Math.floor(Number.isFinite(n) ? n : 0));
  const pts: P[] = [];
  for (let i = 0; i < count; i++) {
    let best: P = [rx + rnd() * rw, ry + rnd() * rh], far = -1;
    for (let k = 0; k < 12; k++) {
      const q: P = [rx + rnd() * rw, ry + rnd() * rh], d = pts.length ? Math.min(...pts.map((p) => Math.hypot(p[0] - q[0], p[1] - q[1]))) : 0;
      if (d > far) { far = d; best = q; }
    }
    pts.push(best);
  }
  const nodes: NetNode[] = pts.map((p, i) => ({ id: `${prefix}${i}`, kind: 'router', near: p }));
  if (count < 2) return { nodes, edges: [] };
  const edges: NetEdge[] = [], seen = new Set<string>();
  const add = (a: number, b: number) => {
    const key = `${Math.min(a, b)}-${Math.max(a, b)}`;
    if (seen.has(key)) return;
    seen.add(key);
    const [ax, ay] = pts[a]!, [bx, by] = pts[b]!, mx = (ax + bx) / 2, my = (ay + by) / 2, r2 = ((ax - bx) ** 2 + (ay - by) ** 2) / 4;
    if (pts.some((p, k) => k !== a && k !== b && (p[0] - mx) ** 2 + (p[1] - my) ** 2 < r2)) return;
    const d = Math.sqrt(r2) * 2, h = hash(a, b, o.seed ?? 1);
    edges.push({ from: `${prefix}${a}`, to: `${prefix}${b}`, weight: Math.round((0.8 + d / 45 + 3 * h) * 10) / 10, width: h > 0.86 ? 3 : h > 0.6 ? 2 : 1 });
  };
  if (count === 2) add(0, 1);
  else {
    const tri = Delaunay.from(pts).triangles;
    for (let i = 0; i < tri.length; i += 3) { add(tri[i]!, tri[i + 1]!); add(tri[i + 1]!, tri[i + 2]!); add(tri[i + 2]!, tri[i]!); }
  }
  return { nodes, edges };
}
