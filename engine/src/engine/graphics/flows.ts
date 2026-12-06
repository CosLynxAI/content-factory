// Where a whole goes: a value split into the paths it takes and merged where paths meet (a subscription's
// money, a data centre's power, a prompt's tokens, a phone's battery), drawn as a data designer draws a
// Sankey. Every ribbon is as wide as its value on one scale for the whole drawing (a ribbon carrying twice the
// value is twice as wide, and `key` sets the scale's bar); each node is a bar in its own tone holding its
// total, finely ruled with the scale's ticks. Each node has a tone of the palette's own greys and each ribbon,
// solid, shades from its source's tone to its target's along the flow, edged inside by a light hairline and
// cut from its neighbours by a hairline of ground; the accent is the hero's alone. A link that skips a column
// runs through a lane kept for it there, never over a bar. The empty channels stand from the cut as
// hairlines; on its word the flow runs in from the sources like liquid, a hot front leading it down each
// ribbon at a constant speed, filling each bar part by part as its ribbons arrive (a merge fills from every
// side), and a sheen drifts down every filled ribbon as a pure function of t, so the flow reads as live. The
// hero path runs in the accent (on its own word, over the filled tone). Labels (the value large and rolling
// in, the name small and typed, on no plate) are set in the ground: the ends of the flow in a row past their
// bars, spread so none collide and slid toward open ground, led back on a hairline only when pushed off their
// bar; the other nodes beside their bars or on (or right beside) their own ribbons, on a halo of the ground
// over one; never under `wordsAbove` (a node whose bar and ribbons stand wholly under it is left to the scene:
// stand its column higher with `stops`). The layout (d3-sankey, the node order as given; ribbons that cross are warned) is baked
// once at construction, top to bottom ('down', a 9:16 frame's reading) or left to right. anchor() gives a
// bar's or a ribbon end's point and size on screen at t, for a carry or a match cut into the next medium.
//
//   const s = new Sankey({ nodes, links, rect: [110, 480, 800, 690], unit: 'MW' });
//   s.draw(ctx, tf, { t0: said('100'), at: { it: said('servers') }, hero: ['grid', 'cooling'], heroAt: said('cooling') });
//   s.key(ctx, tf, said('100'), { value: 10, at: [700, 1060] });
//   const out = s.anchor(['grid', 'cooling'], tf, { ...drawOpts, view: cam });   // a ribbon's end on screen: carry it into the next shot
import { sankey as d3Sankey, sankeyLeft, sankeyRight, sankeyCenter, sankeyJustify, type SankeyNode as D3Node, type SankeyLink as D3Link, type SankeyGraph } from 'd3-sankey';
import { F, TYPE, font, layout } from '../type';
import { markCanvas } from '../legible';
import { clamp, hash, EASE, DUR } from '../util';
import { rgba, HEX, mix } from '../palette';
import { logEnter } from '../motionlog';
import { SAFE, READ_FOOT } from '../spoken';
import { swatch, typeColor, type Surface } from './swatch';
import { label, labelWidth } from './source';
import { drawFigure, rollValue } from './statement';

type P = [number, number];
type Rect = [number, number, number, number];
/** A leg of a ribbon's middle line: from (along, across) to (along, across). */
type Leg = [number, number, number, number];

/** A node of a Sankey: a source, a stage the flow passes through, or a sink where it ends. */
export interface SankeyNode {
  id: string;
  /** Its name as labelled (default the id; '' sets its value alone). */
  label?: string;
  /** Its total when its links do not say it all (default the larger of what flows in and what flows out). */
  value?: number;
}

/** A ribbon from one node to another, carrying `value` (in the drawing's unit). */
export interface SankeyLink { from: string; to: string; value: number }

export interface SankeyOpts {
  nodes: SankeyNode[];
  links: SankeyLink[];
  /** Where the drawing sits [x, y, w, h] (sheet px; screen px with the camera at rest), bars and ribbons; labels sit where they fit. */
  rect: Rect;
  /** 'down' (default: sources at the top, the 9:16 reading) or 'right' (sources at the left). */
  dir?: 'down' | 'right';
  /** Which column a node stands in: 'left' (default: at its depth, so a sink stops where its path ends), 'justify' (every sink in the last column), 'right' or 'center' (d3-sankey's aligns). */
  align?: 'left' | 'justify' | 'right' | 'center';
  /** Where each column stands along the flow, 0..1 of the rect (default evenly spaced): room for the labels after a column. */
  stops?: number[];
  /** 'given' (default): nodes keep the order they are listed in, across the flow (the film decides where the hero runs); 'auto': d3-sankey's order. */
  order?: 'given' | 'auto';
  /** A bar's thickness along the flow, px (default 14). */
  bar?: number;
  /** The gap between neighbouring bars in one column, px (default 26). */
  gap?: number;
  /** px per unit of value: one scale shared by several drawings (default the largest that fits the rect). */
  scale?: number;
  /** The values' unit ('MW', '%', 'tokens'): set after each value. */
  unit?: string;
  /** Formats a value's number (default its own decimals, up to 2, with thousands commas). */
  decimals?: number;
  /** What it is drawn on (default 'ink'). */
  on?: Surface;
  /** A value's size, px (default 52; the name is 40). */
  valueSize?: number;
  /** The y (in the rect's px) every label keeps above (default READ_FOOT - 12: the factory's captions cover what is under it). */
  wordsAbove?: number;
  /** Regions the labels keep out of [x, y, w, h] (a title, a figure). */
  keepOut?: Rect[];
  /** Per node id, its tone: a palette role ('ash', 'graphite') or '#RRGGBB' (default: steps of the palette's greys, lightest first, in the order listed; never the accent, which is the hero's). */
  tones?: Record<string, string>;
}

/** How the flow runs at t (Sankey.draw). Without t0 it stands full. */
export interface SankeyDraw {
  /** When the sources start to pour (their word). Undefined: the flow stands, every ribbon full. */
  t0?: number;
  /** Per node id: when its outflow starts (the word that names where it goes). It waits for the node to fill first. */
  at?: Record<string, number | undefined>;
  /** When the empty channels and bars draw on (0.4 s). Undefined: they stand from the first frame. */
  build?: number;
  /** How fast the liquid runs along a ribbon, px/s (default 520: under the 720 px/s a Canvas2D mover may travel). */
  speed?: number;
  /** The hero path: node ids from where it starts to where it ends (two ids for one ribbon), run in the accent. */
  hero?: string[];
  /** When the accent runs down the hero path over the filled tone (its word). Undefined: the hero fills in the accent from the start. */
  heroAt?: number;
  /** Everything but the hero dims to this share of its light once the hero runs (default 1: no dimming; 0.45-0.7 to make it the one thing). */
  dim?: number;
  /** A sheen drifting down the filled ribbons (default true). */
  live?: boolean;
  /** Labels: true (default) sets each node's value and name where it fits; false leaves them to the scene (node()). */
  labels?: boolean;
}

/** A node as laid out: its bar on screen, its value, where it sits across the flow. */
export interface SankeyBox { id: string; value: number; box: Rect; depth: number; label: string }

/**
 * Where a node's bar or a ribbon's end stands at t, for a carry or a match cut into or out of the flow: its
 * middle, its size (the bar's length across the flow, or the ribbon's width: its value in px), the flow's
 * direction there (radians) and whether the liquid has reached it.
 */
export interface SankeyAnchor { x: number; y: number; size: number; angle: number; shown: boolean }

interface Bar {
  i: number;
  id: string;
  name: string;
  value: number;
  layer: number;
  /** Its extent along the flow (u) and across it (v), in the rect's px. */
  u0: number; u1: number; v0: number; v1: number;
  ins: Rib[];
  outs: Rib[];
  tag: Tag | null;
  /** Its tone (a palette role or '#RRGGBB'). */
  tone: string;
}

interface Rib {
  i: number;
  key: string;
  from: Bar;
  to: Bar;
  value: number;
  /** Its width across the flow, px. */
  w: number;
  /** Where it leaves its source and meets its target, across the flow (its middle). */
  va: number; vb: number;
  /** The middle line sampled from source to target: along, across, cumulative length. */
  us: Float64Array; vs: Float64Array; L: Float64Array;
  /** The last sample's index. */
  n: number;
  len: number;
  /** How far the middle of its front leads its walls (a laminar profile), px. */
  lag: number;
}

interface Tag {
  /** Its box on screen [x, y, w, h] and how its lines sit. */
  box: Rect;
  align: 'left' | 'center' | 'right';
  /** A hairline from the bar to the tag (its points), when the tag was pushed aside. */
  leader: P[] | null;
  /** It stands over a ribbon: its type gets a halo of the ground. */
  over: boolean;
}

/** One frame's state of the flow: how far each ribbon's liquid (and the hero's) has run. */
interface Run {
  start: Map<Rib, number>;
  arrive: Map<Rib, number>;
  full: Map<Bar, number>;
  heroStart: Map<Rib, number>;
  heroArrive: Map<Rib, number>;
  heroBars: Map<Bar, number>;
  heroRibs: Set<Rib>;
  /** The hero's first node: only its share of that bar runs in the accent. */
  heroFirst: Bar | null;
  /** The hero's share of each of its ribbons, as the lines across it (-1..1) it runs between. */
  heroQ: Map<Rib, [number, number]>;
}

const SAMPLES = 40;
const NAME = 40;
const warned = new Set<string>();
const warnOnce = (k: string, m: string) => { if (!warned.has(k)) { warned.add(k); console.warn(m); } };

/** A number with its own decimals (up to `max`) and thousands commas. */
function numberText(v: number, decimals?: number) {
  const dec = decimals ?? Math.min(2, (String(parseFloat(v.toFixed(2))).split('.')[1] ?? '').length);
  const [a, b] = Math.abs(v).toFixed(dec).split('.');
  return `${v < 0 ? '-' : ''}${a!.replace(/\B(?=(\d{3})+$)/g, ',')}${b ? '.' + b : ''}`;
}

/** A tick step for a scale of `ky` px per unit: the smallest of 1, 2, 5 x 10^n at least `min` px apart. */
function niceStep(ky: number, min: number) {
  const raw = min / Math.max(1e-9, ky), p = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 5, 10]) if (m * p >= raw) return m * p;
  return 10 * p;
}

const ALIGN = { left: sankeyLeft, justify: sankeyJustify, right: sankeyRight, center: sankeyCenter } as const;

/** The default tones, lightest first on ink (darkest first on bone): five steps between the palette's own greys, as '#RRGGBB' (pick a node's from them for `tones`). */
export function sankeyTones(on: Surface = 'ink'): string[] {
  const H = HEX;
  return on === 'bone'
    ? [mix(H.ink, H.graphite, 0.35), H.graphite, mix(H.graphite, H.ash, 0.5), H.ash, mix(H.ash, H.bone, 0.45)]
    : [mix(H.graphite, H.ash, 0.8), mix(H.graphite, H.ash, 0.4), H.graphite, mix(H.graphite, H.ink2, 0.3), mix(H.graphite, H.ink2, 0.55)];
}

/** A node for d3-sankey; `lane`: an unseen node a link passes a column through. */
type DN = { id: string; fixedValue?: number; lane?: boolean };
/** A link for d3-sankey; `of`: the index of the link (as kept) it is all or a piece of. */
type DL = { source: string; target: string; value: number; of: number };
type Align = (n: D3Node<DN, DL>, x: number) => number;
/** The column d3-sankey stood a node in (it sets `layer`; its types leave it out). */
const layerOf = (n: D3Node<DN, DL>) => (n as { layer?: number }).layer ?? n.depth ?? 0;

/**
 * A link that skips a column runs through a lane in it: an unseen node as wide as the link, standing in the
 * column's order where the link would pass, so the column keeps room for it and its ribbon never runs over a
 * bar. From a first layout `g` of `nodes` and `links`: the nodes and links to lay out again, and the align
 * that keeps every node in its column. Null when no link skips a column.
 */
function lanes(g: SankeyGraph<DN, DL>, nodes: DN[], links: DL[]): { ns: DN[]; ls: DL[]; align: Align } | null {
  const layer0 = new Map(g.nodes.map((n) => [n.id, layerOf(n)]));
  const laneAt = new Map<string, number>(), before = new Map<string, [number, DN][]>(), tail: [number, DN][] = [], ls: DL[] = [];
  for (const l of g.links) {
    const s = l.source as D3Node<DN, DL>, tg = l.target as D3Node<DN, DL>, a = layerOf(s), b = layerOf(tg);
    if (b - a < 2) { ls.push(links[l.of]!); continue; }
    let prev = s.id;
    for (let m = a + 1; m < b; m++) {
      const id = `\u0000lane ${l.of} ${m}`, v = l.y0! + ((l.y1! - l.y0!) * (m - a)) / (b - a);
      laneAt.set(id, m);
      // (before the first node of that column standing past where the link would pass, else last in it)
      const next = g.nodes.filter((n) => layerOf(n) === m).sort((p, q) => p.y0! - q.y0!).find((n) => (n.y0! + n.y1!) / 2 > v);
      const entry: [number, DN] = [v, { id, lane: true }];
      if (next) before.set(next.id, [...(before.get(next.id) ?? []), entry]); else tail.push(entry);
      ls.push({ source: prev, target: id, value: l.value, of: l.of });
      prev = id;
    }
    ls.push({ source: prev, target: tg.id, value: l.value, of: l.of });
  }
  if (!laneAt.size) return null;
  const inOrder = (e: [number, DN][]) => [...e].sort((p, q) => p[0] - q[0]).map((x) => x[1]);
  return {
    ns: [...nodes.flatMap((n) => [...inOrder(before.get(n.id) ?? []), n]), ...inOrder(tail)],
    ls,
    align: (n) => laneAt.get(n.id) ?? layer0.get(n.id) ?? 0,
  };
}

/**
 * A Sankey laid out once in `rect`: ribbons true to their values on one scale (`scale`, px per unit), bars
 * with their totals. draw() runs the flow at t; key() says what a width is worth; node() and point() give
 * places for the scene's own marks.
 */
export class Sankey {
  /** px per unit of value: a ribbon carrying v is v * scale px wide. */
  readonly scale: number;
  readonly dir: 'down' | 'right';
  private bars: Bar[] = [];
  private ribs: Rib[] = [];
  private byId = new Map<string, Bar>();
  private sw: ReturnType<typeof swatch>;
  /** Where the tags were set (the key keeps clear of them). */
  private tagBoxes: Rect[] = [];
  /** The key's spot, by its value (found once). */
  private keySpots = new Map<number, P | null>();
  private unit: string;
  private vSize: number;

  constructor(private o: SankeyOpts) {
    this.dir = o.dir === 'right' ? 'right' : 'down';
    this.sw = swatch(o.on ?? 'ink');
    this.unit = o.unit ?? '';
    this.vSize = o.valueSize ?? 52;
    this.scale = this.lay();
    const ramp = sankeyTones(o.on ?? 'ink');
    this.bars.forEach((b) => { b.tone = o.tones?.[b.id] ?? ramp[b.i % ramp.length]!; });
    this.crossings();
    this.place();
  }

  /** Warns of ribbons that cross (a reordering of the nodes would untangle them), once each pair. */
  private crossings() {
    const across = (r: Rib, u: number) => this.acrossAt(r, u);
    for (let i = 0; i < this.ribs.length; i++) for (let j = i + 1; j < this.ribs.length; j++) {
      const a = this.ribs[i]!, b = this.ribs[j]!;
      if (a.from === b.from || a.to === b.to) continue;
      const u0 = Math.max(a.us[0]!, b.us[0]!), u1 = Math.min(a.us[a.n]!, b.us[b.n]!);
      if (u1 - u0 < 8) continue;
      // (apart by more than their half widths at one end of their common stretch, on the other side at the other)
      const d0 = across(a, u0) - across(b, u0), d1 = across(a, u1) - across(b, u1), half = (a.w + b.w) / 2;
      if (Math.sign(d0) !== Math.sign(d1) && Math.abs(d0) > half && Math.abs(d1) > half) warnOnce(`cross ${a.key} ${b.key}`, `Sankey: the ribbons ${a.from.id} -> ${a.to.id} and ${b.from.id} -> ${b.to.id} cross: list the nodes in an order that keeps them apart`);
    }
  }

  /** A node's tone as CSS at alpha a (on 'print', its share of the plate's type ink). */
  private paint(b: Bar, a: number) { return this.o.on === 'print' ? this.sw.type(a * (0.3 + 0.12 * (b.i % 5))) : rgba(b.tone, a); }

  /** Lays the graph out with d3-sankey (once); returns px per unit (0 when there is nothing to draw). */
  private lay(): number {
    const o = this.o, [rx, ry, rw, rh] = o.rect;
    const down = this.dir === 'down';
    // (along the flow: u; across it: v)
    const [ua, ul, va, vl] = down ? [ry, rh, rx, rw] : [rx, rw, ry, rh];
    const ids = new Set<string>(), nodes: DN[] = [];
    for (const n of o.nodes ?? []) {
      if (!n || typeof n.id !== 'string') continue;
      // (an id names one stage: a duplicate merges two stages into one mislabeled bar)
      if (ids.has(n.id)) { warnOnce(`dup node ${n.id}`, `Sankey: two nodes share the id '${n.id}': the later one is left out; give every stage its own id`); continue; }
      ids.add(n.id);
      nodes.push(Number.isFinite(n.value) && n.value! > 0 ? { id: n.id, fixedValue: n.value } : { id: n.id });
    }
    const links: DL[] = [];
    for (const l of o.links ?? []) {
      if (!l || !ids.has(l.from) || !ids.has(l.to) || l.from === l.to) { warnOnce(`link ${l?.from}>${l?.to}`, `Sankey: the link ${l?.from} -> ${l?.to} names a node that is not there (or itself): left out`); continue; }
      if (!(Number.isFinite(l.value) && l.value > 0)) { warnOnce(`value ${l.from}>${l.to}`, `Sankey: the link ${l.from} -> ${l.to} carries ${l.value}: a ribbon needs a value above 0 (left out)`); continue; }
      links.push({ source: l.from, target: l.to, value: l.value, of: links.length });
    }
    const named = new Map((o.nodes ?? []).map((n) => [n?.id, n]));
    const bar = o.bar ?? 14, gap = o.gap ?? 26;
    const run = (v0: number, v1: number, ns: DN[], ls: DL[], align: Align) => {
      const g = { nodes: ns.map((n) => ({ ...n })), links: ls.map((l) => ({ ...l })) };
      const lay = d3Sankey<DN, DL>().nodeId((d) => d.id).nodeAlign(align).nodeWidth(bar).nodePadding(gap)
        .nodeSort(o.order === 'auto' ? undefined : null).iterations(32).extent([[ua, v0], [ua + ul, v1]]);
      return lay(g as Parameters<typeof lay>[0]);
    };
    // (a lone column has no width to spread over: d3-sankey divides by its column count less one)
    const connected = new Set(links.flatMap((l) => [l.source, l.target]));
    for (const n of nodes) if (!connected.has(n.id) && n.fixedValue === undefined) warnOnce(`lone ${n.id}`, `Sankey: "${n.id}" has no links and no value: left out`);
    const kept = nodes.filter((n) => connected.has(n.id) || n.fixedValue !== undefined);
    if (!kept.length) return 0;
    let g: ReturnType<typeof run>;
    try {
      if (!links.length) return this.column(kept, named, ua, va, vl, bar, gap);
      let ns = nodes, ls = links, align: Align = ALIGN[o.align ?? 'left'];
      g = run(va, va + vl, ns, ls, align);
      const laned = lanes(g, nodes, links);
      if (laned) { ({ ns, ls, align } = laned); g = run(va, va + vl, ns, ls, align); }
      if (o.scale !== undefined && Number.isFinite(o.scale) && o.scale > 0) {
        // the breadth that gives exactly this scale: the fullest column's values at `scale` and its gaps
        const cols = new Map<number, { sum: number; n: number }>();
        for (const n of g.nodes) { const c = cols.get(layerOf(n)) ?? { sum: 0, n: 0 }; c.sum += n.value ?? 0; c.n++; cols.set(layerOf(n), c); }
        const B = Math.max(...[...cols.values()].map((c) => o.scale! * c.sum + (c.n - 1) * gap));
        if (B > vl + 0.5) warnOnce(`scale ${B}`, `Sankey: at ${o.scale} px a unit the flow is ${Math.round(B)} px across, wider than its rect (${Math.round(vl)} px)`);
        g = run(va + (vl - B) / 2, va + (vl + B) / 2, ns, ls, align);
      }
    } catch (e) {
      warnOnce(`layout ${String(e)}`, `Sankey: ${String((e as Error)?.message ?? e)} (a flow cannot run in a circle): nothing drawn`);
      return 0;
    }
    const layers = Math.max(0, ...g.nodes.map(layerOf));
    const stops = o.stops && o.stops.length === layers + 1 && o.stops.every(Number.isFinite) ? o.stops : null;
    if (o.stops && !stops) warnOnce(`stops ${o.stops.length}`, `Sankey: stops has ${o.stops.length} entries for ${layers + 1} columns: spaced evenly instead`);
    const uOf = (n: D3Node<DN, DL>) => (stops ? ua + clamp(stops[layerOf(n)]!) * (ul - bar) : n.x0!);
    const map = new Map<D3Node<DN, DL>, Bar>();
    for (const n of g.nodes) {
      if (n.lane) continue;
      const layer = layerOf(n), u0 = uOf(n), src = named.get(n.id);
      const b: Bar = { i: this.bars.length, id: n.id, name: src?.label ?? n.id, value: n.value ?? 0, layer, u0, u1: u0 + bar, v0: n.y0!, v1: n.y1!, ins: [], outs: [], tag: null, tone: '' };
      map.set(n, b);
      this.bars.push(b);
      this.byId.set(b.id, b);
    }
    // each link as one ribbon: its pieces (one, or one more for each lane it passes through) from its source on
    const pieces = new Map<number, D3Link<DN, DL>[]>();
    for (const l of g.links) pieces.set(l.of, [...(pieces.get(l.of) ?? []), l]);
    [...pieces.keys()].sort((p, q) => p - q).forEach((of, i) => {
      const parts = pieces.get(of)!.sort((p, q) => layerOf(p.source as D3Node<DN, DL>) - layerOf(q.source as D3Node<DN, DL>));
      const s = map.get(parts[0]!.source as D3Node<DN, DL>)!, tg = map.get(parts[parts.length - 1]!.target as D3Node<DN, DL>)!;
      // (a leg from each bar or lane to the next, and straight through each lane)
      const legs: Leg[] = [];
      parts.forEach((l, k) => {
        const to = l.target as D3Node<DN, DL>, a = k ? uOf(l.source as D3Node<DN, DL>) + bar : s.u1, b = to.lane ? uOf(to) : tg.u0;
        legs.push([a, l.y0!, b, l.y1!]);
        if (to.lane) legs.push([b, l.y1!, b + bar, l.y1!]);
      });
      const r = this.ribbon(i, s, tg, parts[0]!.value, parts[0]!.width ?? 0, legs);
      s.outs.push(r); tg.ins.push(r);
      this.ribs.push(r);
    });
    let ky = 0;
    for (const b of this.bars) if (b.value > 0) ky = Math.max(ky, (b.v1 - b.v0) / b.value);
    return ky;
  }

  /** Nodes with no links at all: one column of bars, each as wide as its value. */
  private column(nodes: DN[], named: Map<string | undefined, SankeyNode | undefined>, ua: number, va: number, vl: number, bar: number, gap: number) {
    const sum = nodes.reduce((a, n) => a + (n.fixedValue ?? 0), 0);
    const ky = this.o.scale && this.o.scale > 0 ? this.o.scale : (vl - (nodes.length - 1) * gap) / sum;
    if (!(ky > 0) || !Number.isFinite(ky)) return 0;
    let v = va + (vl - (sum * ky + (nodes.length - 1) * gap)) / 2;
    nodes.forEach((n, i) => {
      const w = (n.fixedValue ?? 0) * ky;
      const b: Bar = { i, id: n.id, name: named.get(n.id)?.label ?? n.id, value: n.fixedValue ?? 0, layer: 0, u0: ua, u1: ua + bar, v0: v, v1: v + w, ins: [], outs: [], tag: null, tone: '' };
      this.bars.push(b); this.byId.set(b.id, b);
      v += w + gap;
    });
    return ky;
  }

  /** A ribbon's middle line: a cubic leg from each face it leaves to the next it meets, square to both (a lane's own length straight), sampled. */
  private ribbon(i: number, s: Bar, tg: Bar, value: number, w: number, legs: Leg[]): Rib {
    const us: number[] = [], vs: number[] = [];
    legs.forEach(([ua, va, ub, vb], k) => {
      const m = va === vb ? 2 : SAMPLES, um = (ua + ub) / 2;
      for (let j = k ? 1 : 0; j <= m; j++) {
        const q = j / m, a = (1 - q) ** 3, b = 3 * (1 - q) ** 2 * q, c = 3 * (1 - q) * q * q, d = q ** 3;
        us.push(a * ua + (b + c) * um + d * ub);
        vs.push((a + b) * va + (c + d) * vb);
      }
    });
    const n = us.length - 1, L = new Float64Array(n + 1);
    for (let j = 1; j <= n; j++) L[j] = L[j - 1]! + Math.hypot(us[j]! - us[j - 1]!, vs[j]! - vs[j - 1]!);
    return { i, key: `${s.id}>${tg.id}`, from: s, to: tg, value, w, va: legs[0]![1], vb: legs[legs.length - 1]![3], us: Float64Array.from(us), vs: Float64Array.from(vs), L, n, len: L[n]!, lag: Math.min(w * 0.25, 26) };
  }

  /** A point in the rect's px from along (u) and across (v). */
  private xy(u: number, v: number): P { return this.dir === 'down' ? [v, u] : [u, v]; }

  /** The point `ell` px along a ribbon's middle, `q` (-1..1) of the way from its middle to a wall. */
  private at(r: Rib, ell: number, q: number): P {
    const L = r.L, s = clamp(ell, 0, r.len);
    let lo = 0, hi = r.n;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (L[m]! < s) lo = m; else hi = m; }
    const seg = L[hi]! - L[lo]!, k = seg > 0 ? (s - L[lo]!) / seg : 0;
    return this.xy(r.us[lo]! + (r.us[hi]! - r.us[lo]!) * k, r.vs[lo]! + (r.vs[hi]! - r.vs[lo]!) * k + (q * r.w) / 2);
  }

  /** A wall (or a line parallel to it, q -1..1) from length a to b, appended to the path. */
  private wall(c: CanvasRenderingContext2D, r: Rib, a: number, b: number, q: number, move: boolean) {
    const p = this.at(r, a, q);
    move ? c.moveTo(p[0], p[1]) : c.lineTo(p[0], p[1]);
    const up = b >= a;
    for (let j = up ? 1 : r.n - 1; up ? j < r.n : j > 0; j += up ? 1 : -1) {
      const l = r.L[j]!;
      if (up ? l > a && l < b : l < a && l > b) { const [x, y] = this.xy(r.us[j]!, r.vs[j]! + (q * r.w) / 2); c.lineTo(x, y); }
    }
    const e = this.at(r, b, q);
    c.lineTo(e[0], e[1]);
  }

  /** The liquid's front at length f across a ribbon: its middle at f, its walls `lag` behind (clamped to the ribbon). */
  private front(c: CanvasRenderingContext2D, r: Rib, f: number, from: number, to: number) {
    const K = 8;
    for (let k = 0; k <= K; k++) {
      const q = from + ((to - from) * k) / K, p = this.at(r, clamp(f - r.lag * q * q, 0, r.len), q);
      c.lineTo(p[0], p[1]);
    }
  }

  /** The band of liquid between two fronts (back b, front f, lengths along the middle) and two lines across it (q0..q1, -1..1 wall to wall), as a path. */
  private band(c: CanvasRenderingContext2D, r: Rib, b: number, f: number, q0 = -1, q1 = 1) {
    const lb = (q: number) => clamp(b - r.lag * q * q, 0, r.len), lf = (q: number) => clamp(f - r.lag * q * q, 0, r.len);
    c.beginPath();
    this.wall(c, r, lb(q0), lf(q0), q0, true);
    this.front(c, r, f, q0, q1);
    this.wall(c, r, lf(q1), lb(q1), q1, false);
    this.front(c, r, b, q1, q0);
    c.closePath();
  }

  /** When each ribbon starts and arrives, each bar is full, and the hero runs, for these options. */
  private run(o: SankeyDraw): Run {
    const speed = Math.max(60, o.speed ?? 520), t0 = o.t0 ?? -Infinity;
    const start = new Map<Rib, number>(), arrive = new Map<Rib, number>(), full = new Map<Bar, number>();
    const order = [...this.bars].sort((a, b) => a.layer - b.layer || a.i - b.i);
    for (const b of order) {
      const ready = b.ins.length ? Math.max(...b.ins.map((r) => arrive.get(r) ?? t0)) : (o.at?.[b.id] ?? t0);
      full.set(b, ready);
      const pour = Math.max(ready, o.at?.[b.id] ?? -Infinity);
      for (const r of b.outs) { start.set(r, pour); arrive.set(r, pour + (r.len + r.lag) / speed); }
    }
    const heroStart = new Map<Rib, number>(), heroArrive = new Map<Rib, number>(), heroBars = new Map<Bar, number>(), heroRibs = new Set<Rib>();
    const path = (o.hero ?? []).filter((id) => this.byId.has(id));
    let tH = o.heroAt ?? -Infinity;
    const heroFirst = path.length ? this.byId.get(path[0]!)! : null, list: Rib[] = [];
    for (let i = 0; i + 1 < path.length; i++) {
      const r = this.byId.get(path[i]!)!.outs.find((x) => x.to.id === path[i + 1]);
      if (!r) { warnOnce(`hero ${path[i]}>${path[i + 1]}`, `Sankey: the hero path has no ribbon ${path[i]} -> ${path[i + 1]}`); break; }
      list.push(r);
    }
    // the hero's share of each ribbon, from the last one back: all of the last; of each one before it, the part
    // that feeds the next (a node mixes what flows in, in proportion), set against the wall nearest the next
    const heroQ = new Map<Rib, [number, number]>();
    let share = list.length ? list[list.length - 1]!.value : 0;
    for (let i = list.length - 1; i >= 0; i--) {
      const r = list[i]!, next = list[i + 1];
      if (next) { const into = r.to.ins.reduce((a, x) => a + x.value, 0); share = Math.min(r.value, (share * r.value) / Math.max(1e-9, into)); }
      const half = clamp(share / r.value), mid = next ? clamp((next.va - r.vb) / Math.max(1e-9, r.w / 2), -1 + half, 1 - half) : 0;
      heroQ.set(r, [mid - half, mid + half]);
    }
    for (let i = 0; i < list.length; i++) {
      const r = list[i]!;
      heroRibs.add(r);
      const s = o.heroAt === undefined ? start.get(r)! : Math.max(tH, start.get(r)!);
      heroStart.set(r, s);
      if (!i) heroBars.set(r.from, s);
      tH = s + (r.len + r.lag) / speed;
      heroArrive.set(r, tH);
      heroBars.set(r.to, tH);
    }
    return { start, arrive, full, heroStart, heroArrive, heroBars, heroRibs, heroFirst, heroQ };
  }

  /** How far a ribbon's liquid has run at t, px along its middle (its front's middle; len + lag once full). */
  private reach(t: number, s: number | undefined, speed: number, r: Rib) {
    if (s === undefined) return 0;
    if (s === -Infinity) return r.len + r.lag;
    return clamp((t - s) * speed, 0, r.len + r.lag);
  }

  /** The node `id` as laid out (its bar on screen in the rect's px, its value), or null. */
  node(id: string): SankeyBox | null {
    const b = this.byId.get(id);
    if (!b) return null;
    const [x0, y0] = this.xy(b.u0, b.v0), [x1, y1] = this.xy(b.u1, b.v1);
    return { id, value: b.value, box: [x0, y0, x1 - x0, y1 - y0], depth: b.layer, label: b.name };
  }

  /** Every node as laid out, in the order given. */
  nodes(): SankeyBox[] { return this.bars.map((b) => this.node(b.id)!); }

  /** A point along the ribbon from -> to: `f` (0..1) of its length, `q` (-1..1) across it from its middle to a wall. Null without that ribbon. */
  point(from: string, to: string, f = 0.5, q = 0): P | null {
    const r = this.ribs.find((x) => x.from.id === from && x.to.id === to);
    return r ? this.at(r, f * r.len, clamp(q, -1, 1)) : null;
  }

  /** When node `id` is full (its last ribbon in has arrived; a source: when it starts to pour) under these draw options. */
  arrives(id: string, o: SankeyDraw): number | undefined {
    const b = this.byId.get(id);
    if (!b || o.t0 === undefined) return undefined;
    return this.run(o).full.get(b);
  }

  /**
   * Where node `id`'s bar (its middle) or the ribbon [from, to]'s end (where it meets `to`; `end` 'start': where
   * it leaves `from`) is at t, for a carry or a match cut: on the sheet, or on screen through `view` (a Cam2D,
   * read at t, or a function of the sheet point; the size scaled and the direction turned with it). `shown`
   * follows the draw options in `o` (the same ones draw() gets): a bar once it is full, a ribbon's start once
   * the liquid leaves it, its end once it arrives; always with no t0. Null for an unknown id or ribbon.
   */
  anchor(at: string | [string, string], t: number, o: SankeyDraw & { end?: 'start' | 'end'; view?: { toScreen(t: number, p: [number, number]): [number, number] } | ((p: [number, number]) => [number, number]) } = {}): SankeyAnchor | null {
    let a: SankeyAnchor;
    const live = o.t0 !== undefined, R = live ? this.run(o) : null, along = this.dir === 'down' ? Math.PI / 2 : 0;
    if (typeof at === 'string') {
      const b = this.byId.get(at);
      if (!b) return null;
      const [x, y] = this.xy((b.u0 + b.u1) / 2, (b.v0 + b.v1) / 2);
      a = { x, y, size: b.v1 - b.v0, angle: along, shown: !R || t >= (R.full.get(b) ?? Infinity) };
    } else {
      const r = this.ribs.find((x) => x.from.id === at[0] && x.to.id === at[1]);
      if (!r) return null;
      // (a ribbon leaves and meets its bars square: along the flow at both ends)
      const start = o.end === 'start', [x, y] = this.at(r, start ? 0 : r.len, 0);
      const when = R ? (start ? R.start.get(r) : R.arrive.get(r)) : -Infinity;
      a = { x, y, size: r.w, angle: along, shown: when !== undefined && t >= when };
    }
    const v = o.view;
    if (!v) return a;
    const map = typeof v === 'function' ? v : (q: [number, number]) => v.toScreen(t, q);
    const p = map([a.x, a.y]), q = map([a.x + Math.cos(a.angle), a.y + Math.sin(a.angle)]);
    return { x: p[0], y: p[1], size: a.size * Math.hypot(q[0] - p[0], q[1] - p[1]), angle: Math.atan2(q[1] - p[1], q[0] - p[0]), shown: a.shown };
  }

  /** A value with its unit, as the labels set it. */
  text(v: number) { return `${numberText(v, this.o.decimals)}${this.unitText()}`; }

  /** The unit's width beside a value, with its space. */
  private unitWidth() { return this.unit ? 8 + layout(this.unit, F.grotesk(88, 700), NAME).width : 0; }

  private unitText() { const u = this.unit; return !u ? '' : /^[A-Za-z$€£]/.test(u) ? ` ${u}` : u; }

  /** The tag's size on screen: its width and height (value line over name line). */
  private tagSize(b: Bar): [number, number] {
    const vs = this.vSize, fw = layout(numberText(b.value, this.o.decimals), TYPE.claim, vs).width + this.unitWidth();
    const nw = b.name ? labelWidth(b.name, NAME) : 0;
    return [Math.max(fw, nw) + 8, vs + (b.name ? 6 + NAME * 1.12 : 0) + 4];
  }

  /** Is screen point (x, y) inside a ribbon other than those in `own`. */
  private inRibbon(x: number, y: number, own: Set<Rib>) { return this.ribbonAt(x, y, own) !== null; }

  /** A ribbon's middle line across the flow at `u` along it. */
  private acrossAt(r: Rib, u: number) {
    let lo = 0, hi = r.n;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (r.us[m]! < u) lo = m; else hi = m; }
    const du = r.us[hi]! - r.us[lo]!, k = du > 0 ? (u - r.us[lo]!) / du : 0;
    return r.vs[lo]! + (r.vs[hi]! - r.vs[lo]!) * k;
  }

  /** The ribbon (other than those in `own`) under screen point (x, y), or null. */
  private ribbonAt(x: number, y: number, own: Set<Rib>): Rib | null {
    const [u, v] = this.dir === 'down' ? [y, x] : [x, y];
    for (const r of this.ribs) {
      if (own.has(r) || u < r.us[0]! || u > r.us[r.n]!) continue;
      let lo = 0, hi = r.n;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (r.us[m]! < u) lo = m; else hi = m; }
      const du = r.us[hi]! - r.us[lo]!, k = du > 0 ? (u - r.us[lo]!) / du : 0, vc = r.vs[lo]! + (r.vs[hi]! - r.vs[lo]!) * k;
      if (Math.abs(v - vc) <= r.w / 2) return r;
    }
    return null;
  }

  /**
   * Sets every node's tag where it fits (once), in the ground, never on a plate:
   * - the ends of the flow in a row: each sink's tag past its bar, each source's before it, the row spread
   *   across the flow so no two collide (each pushed aside no further than it must, inside the safe area) and
   *   a tag pushed off its bar's span led back to it on a hairline;
   * - every other node (and an end the row could not hold) at the cheapest free place by its own: beside its
   *   bar on either side, past it or before it (rows out and shifted across, on a hairline), or on one of its
   *   own ribbons or right beside it anywhere along it, the nearer its bar the cheaper (so a bar under
   *   `wordsAbove` is named up its own ribbon). Over a ribbon its type gets a halo of the ground; over another
   *   node's ribbon it costs far more.
   * Never over a bar, another tag or a keep-out, never outside the safe area or under `wordsAbove`; a hairline
   * never crosses another node's ribbon or a tag. A node with no such place is warned and left to the scene.
   * The rest are set greedily in three orders (by value, and across the flow each way); the cheapest wins.
   */
  private place() {
    const below = this.o.wordsAbove ?? READ_FOOT - 12, down = this.dir === 'down', none = new Set<Rib>();
    const keep: Rect[] = [...(this.o.keepOut ?? [])];
    const barRects = this.bars.map((b) => { const [x0, y0] = this.xy(b.u0, b.v0), [x1, y1] = this.xy(b.u1, b.v1); return [x0 - 6, y0 - 6, x1 - x0 + 12, y1 - y0 + 12] as Rect; });
    const hit = (a: Rect, b: Rect, m = 0) => a[0] < b[0] + b[2] + m && a[0] + a[2] + m > b[0] && a[1] < b[1] + b[3] + m && a[1] + a[3] + m > b[1];
    const fits = (box: Rect) => box[0] >= SAFE.left && box[0] + box[2] <= SAFE.right && box[1] >= SAFE.top && box[1] + box[3] <= below && !barRects.some((r) => hit(box, r)) && !keep.some((r) => hit(box, r, 10));
    // what a box (and a margin round it) stands over: 0 open ground; 1 wholly inside one ribbon (its type then
    // gets a halo of the ground); over 2 across the edges of ribbons (one more for each, and its share of them)
    const over = (box: Rect) => {
      const seen = new Set<Rib>(), [x, y, w, h] = [box[0] - 10, box[1] - 10, box[2] + 20, box[3] + 20];
      let ground = 0;
      const ni = Math.ceil(w / 14), nj = Math.ceil(h / 14);
      for (let i = 0; i <= ni; i++) for (let j = 0; j <= nj; j++) { const r = this.ribbonAt(x + (w * i) / ni, y + (h * j) / nj, none); if (r) seen.add(r); else ground++; }
      const all = (ni + 1) * (nj + 1);
      return !seen.size ? 0 : seen.size === 1 && !ground ? 1 : 1 + seen.size + (0.99 * (all - ground)) / all;
    };
    const boxAt = (u: number, v: number, ta: number, tc: number): Rect => { const [x0, y0] = this.xy(u, v), [x1, y1] = this.xy(u + ta, v + tc); return [x0, y0, x1 - x0, y1 - y0]; };
    const extent = (b: Bar) => { const [tw, th] = this.tagSize(b); return down ? [th, tw] : [tw, th]; };
    const taken: Rect[] = [], rest: Bar[] = [];
    const set = (b: Bar, tag: Tag) => { b.tag = tag; taken.push(tag.box); this.tagBoxes.push(tag.box); };
    // 1. the ends of the flow, row by row
    const rows = new Map<string, { after: boolean; bars: Bar[] }>();
    for (const b of this.bars) {
      if (!(b.value > 0)) continue;
      const after = !b.outs.length;
      if (!after && b.ins.length) { rest.push(b); continue; }
      const key = `${after ? 'a' : 'b'}${Math.round(after ? b.u1 : b.u0)}`;
      const row = rows.get(key) ?? { after, bars: [] };
      row.bars.push(b);
      rows.set(key, row);
    }
    const [lo, hi] = down ? [SAFE.left, SAFE.right] : [SAFE.top, below], GAP = 18;
    for (const { after, bars } of rows.values()) {
      const items = bars.map((b) => { const [ta, tc] = extent(b) as [number, number]; return { b, ta, tc, v: (b.v0 + b.v1) / 2 }; }).sort((p, q) => p.v - q.v);
      const pos = items.map((it) => it.v), n = items.length, space = (i: number) => (items[i]!.tc + items[i + 1]!.tc) / 2 + GAP;
      // (pushed apart forward, pulled back inside the far bound, pushed back inside the near one)
      for (let i = 1; i < n; i++) pos[i] = Math.max(pos[i]!, pos[i - 1]! + space(i - 1));
      pos[n - 1] = Math.min(pos[n - 1]!, hi - items[n - 1]!.tc / 2);
      for (let i = n - 2; i >= 0; i--) pos[i] = Math.min(pos[i]!, pos[i + 1]! - space(i));
      pos[0] = Math.max(pos[0]!, lo + items[0]!.tc / 2);
      for (let i = 1; i < n; i++) pos[i] = Math.max(pos[i]!, pos[i - 1]! + space(i - 1));
      const aside = (i: number) => Math.abs(pos[i]! - items[i]!.v) > Math.max((items[i]!.b.v1 - items[i]!.b.v0) / 2 - 2, items[i]!.tc / 2 - 14);
      const reach = items.some((_, i) => aside(i)) ? 40 : 16;
      // (a tag that would stand over a ribbon slides along the row toward open ground, no further than keeps it
      // under its bar's middle and clear of its neighbours)
      const spot = (it: (typeof items)[number], p: number) => boxAt(after ? it.b.u1 + reach : it.b.u0 - reach - it.ta, p - it.tc / 2, it.ta, it.tc);
      items.forEach((it, i) => {
        if (aside(i) || !over(spot(it, pos[i]!))) return;
        const room = it.tc / 2 - 14, p0 = Math.max(lo + it.tc / 2, it.v - room, i ? pos[i - 1]! + space(i - 1) : -Infinity);
        const p1 = Math.min(hi - it.tc / 2, it.v + room, i < n - 1 ? pos[i + 1]! - space(i) : Infinity);
        let best = pos[i]!, cost = over(spot(it, best));
        for (let p = p0; p <= p1; p += 4) { const k = over(spot(it, p)); if (k < cost || (k === cost && Math.abs(p - it.v) < Math.abs(best - it.v))) { best = p; cost = k; } }
        pos[i] = best;
      });
      items.forEach((it, i) => {
        const b = it.b, u = after ? b.u1 + reach : b.u0 - reach - it.ta, box = boxAt(u, pos[i]! - it.tc / 2, it.ta, it.tc);
        if (!fits(box) || taken.some((r) => hit(box, r, 10))) { rest.push(b); return; }
        const face = after ? b.u1 : b.u0, sg = after ? 1 : -1, near = after ? u : u + it.ta;
        const leader = aside(i) ? [this.xy(face + sg * 4, it.v), this.xy(face + sg * 14, it.v), this.xy(near - sg * 8, pos[i]!)] : null;
        set(b, { box, align: down ? 'center' : after ? 'left' : 'right', leader, over: over(box) > 0 });
      });
    }
    // 2. the rest, at the cheapest free place by its own bar or on its own ribbons
    type Cand = { box: Rect; cost: number; tag: Tag };
    const options = new Map<Bar, Cand[]>();
    // what a box (and a margin round it) stands over: any ribbon at all (its type then gets a halo of the
    // ground), and how much of other nodes' ribbons (their count, and their share of it)
    const cover = (box: Rect, own: Set<Rib>) => {
      const seen = new Set<Rib>(), [x, y, w, h] = [box[0] - 10, box[1] - 10, box[2] + 20, box[3] + 20];
      let any = 0, foreign = 0;
      const ni = Math.ceil(w / 14), nj = Math.ceil(h / 14);
      for (let i = 0; i <= ni; i++) for (let j = 0; j <= nj; j++) {
        const r = this.ribbonAt(x + (w * i) / ni, y + (h * j) / nj, none);
        if (!r) continue;
        any++;
        if (!own.has(r)) { foreign++; seen.add(r); }
      }
      return { over: any > 0, foreign: seen.size ? seen.size + foreign / ((ni + 1) * (nj + 1)) : 0 };
    };
    for (const b of rest) {
      const [ta, tc] = extent(b) as [number, number], um = (b.u0 + b.u1) / 2, vm = (b.v0 + b.v1) / 2, own = new Set(b.ins.length ? b.ins : b.outs);
      const raw: { u: number; v: number; cost: number; align: Tag['align']; from: [number, number] | null }[] = [];
      // beside the bar on either side, level with it or a little before or after it
      for (const sh of [0, -0.5, 0.5]) {
        const u = um - ta / 2 + sh * ta;
        raw.push({ u, v: b.v0 - 18 - tc, cost: 2 + 6 * Math.abs(sh), align: down ? 'right' : 'center', from: null });
        raw.push({ u, v: b.v1 + 18, cost: 2 + 6 * Math.abs(sh), align: down ? 'left' : 'center', from: null });
      }
      // past it or before it: rows out, shifted across, on a hairline once it leaves the bar's span
      for (let k = 0; k < 3; k++) for (const sh of [0, -0.6, 0.6, -1.2, 1.2]) {
        const v = vm - tc / 2 + sh * tc, lead = k > 0 || Math.abs(sh * tc) > (b.v1 - b.v0) / 2, vAt = clamp(v + tc / 2, b.v0 + 2, b.v1 - 2);
        raw.push({ u: b.u1 + 16 + k * (ta + 12), v, cost: 12 + 26 * k + 10 * Math.abs(sh), align: down ? 'center' : 'left', from: lead ? [b.u1, vAt] : null });
        raw.push({ u: b.u0 - 16 - ta - k * (ta + 12), v, cost: 16 + 26 * k + 10 * Math.abs(sh), align: down ? 'center' : 'right', from: lead ? [b.u0, vAt] : null });
      }
      // on one of its own ribbons (what flows into it; a source's, what flows out), or right beside it, anywhere
      // along it (a bar under `wordsAbove` is named up its ribbon where words may stand): the nearer its bar the
      // cheaper, no hairline
      for (const r of own) for (let u = r.us[0]! + 10; u + ta <= r.us[r.n]! - 10; u += 20) {
        const vc = this.acrossAt(r, u + ta / 2), lo = vc - r.w / 2 - 12 - tc, hi = vc + r.w / 2 + 12, far = r.to === b ? b.u0 - (u + ta) : u - b.u1;
        for (let j = 0; j <= 10; j++) {
          const v = lo + ((hi - lo) * j) / 10;
          // (read as its ribbon's: of the ribbons there, its own is the nearest to the tag's middle)
          const uc = u + ta / 2, vt = v + tc / 2, gapTo = (q: Rib) => (uc < q.us[0]! || uc > q.us[q.n]! ? Infinity : Math.max(0, Math.abs(this.acrossAt(q, uc) - vt) - q.w / 2));
          if (this.ribs.some((q) => !own.has(q) && gapTo(q) < gapTo(r))) continue;
          raw.push({ u, v, cost: 8 + 0.04 * Math.abs(far), align: down ? (v + tc <= vc - r.w / 2 ? 'right' : v >= vc + r.w / 2 ? 'left' : 'center') : 'center', from: null });
        }
      }
      const list: Cand[] = [];
      for (const cd of raw) {
        const box = boxAt(cd.u, cd.v, ta, tc);
        if (!fits(box)) continue;
        const on = cover(box, own);
        let leader: P[] | null = null;
        if (cd.from) {
          const [fu, fv] = cd.from, eu = clamp(fu, cd.u, cd.u + ta), ev = clamp(fv, cd.v, cd.v + tc);
          leader = [this.xy(fu, fv), this.xy(eu, ev)];
          // (a hairline only ever runs over its own ribbons and the ground: never across another node's)
          let crossed = false;
          for (let i = 1; i < 12 && !crossed; i++) crossed = this.inRibbon(leader[0]![0] + ((leader[1]![0] - leader[0]![0]) * i) / 12, leader[0]![1] + ((leader[1]![1] - leader[0]![1]) * i) / 12, own);
          if (crossed) continue;
        }
        list.push({ box, cost: cd.cost + (on.over ? 20 : 0) + 250 * on.foreign, tag: { box, align: cd.align, leader, over: on.over } });
      }
      options.set(b, list.sort((p, q) => p.cost - q.cost));
    }
    const across = (b: Bar) => (b.v0 + b.v1) / 2;
    const orders = [
      [...options.keys()].sort((a, b) => b.value - a.value),
      [...options.keys()].sort((a, b) => a.layer - b.layer || across(a) - across(b)),
      [...options.keys()].sort((a, b) => a.layer - b.layer || across(b) - across(a)),
    ];
    // (a hairline never runs through another tag, nor a tag over another's hairline)
    const cuts = (l: P[] | null, r: Rect) => !!l && l.slice(1).some((q, i) => { for (let k = 0; k <= 12; k++) { const x = l[i]![0] + ((q[0] - l[i]![0]) * k) / 12, y = l[i]![1] + ((q[1] - l[i]![1]) * k) / 12; if (x > r[0] && x < r[0] + r[2] && y > r[1] && y < r[1] + r[3]) return true; } return false; });
    const leaders = this.bars.map((b) => b.tag?.leader ?? null).filter((l): l is P[] => !!l);
    let best: { score: number; set: Map<Bar, Cand> } | null = null;
    for (const order of orders) {
      const used = [...taken], lines = [...leaders], picks = new Map<Bar, Cand>();
      let score = 0;
      for (const b of order) {
        const pick = options.get(b)!.find((cd) => !used.some((r) => hit(cd.box, r, 10) || cuts(cd.tag.leader, r)) && !lines.some((l) => cuts(l, cd.box)));
        if (!pick) { score += 1000; continue; }
        used.push(pick.box); if (pick.tag.leader) lines.push(pick.tag.leader); picks.set(b, pick); score += pick.cost;
      }
      if (!best || score < best.score) best = { score, set: picks };
    }
    for (const b of options.keys()) {
      const pick = best?.set.get(b);
      if (!pick) { warnOnce(`tag ${b.id}`, `Sankey: no room for the label of "${b.id}" inside the safe area above y ${below}: set it yourself (node())`); continue; }
      set(b, pick.tag);
    }
  }

  /**
   * Draws the flow at t: the empty channels and bars as hairlines (drawn on from `build`), the liquid running
   * in from t0 at `speed` behind its hot front, shaded from tone to tone, each bar filling part by part in its
   * tone as its ribbons arrive, the sheen drifting down what is filled, the hero in the accent, and each
   * node's tag (its value rolling in, its name typed) as the node fills.
   */
  draw(c: CanvasRenderingContext2D, t: number, o: SankeyDraw = {}) {
    if (!this.ribs.length && !this.bars.length) return;
    const R = this.run(o), sw = this.sw, speed = Math.max(60, o.speed ?? 520), on = this.o.on ?? 'ink';
    const dark = on !== 'bone';
    const hot = (a: number) => (on === 'print' ? sw.accent(a) : rgba(dark ? 'ember' : 'signal', a));
    const built = o.build === undefined ? 1 : EASE.enter(clamp((t - o.build) / 0.4));
    if (o.build !== undefined) logEnter('flow', 'draw', o.build, o.build + 0.4, { via: 'sankey channels' });
    for (const r of this.ribs) logEnter('flow', 'draw', R.start.get(r), R.arrive.get(r)!, { via: 'sankey', link: r.key });
    for (const r of R.heroRibs) if (o.heroAt !== undefined) logEnter('flow', 'draw', R.heroStart.get(r), R.heroArrive.get(r)!, { via: 'sankey hero', link: r.key });
    // the rest gives way once the hero runs
    const dimK = o.dim === undefined || o.heroAt === undefined ? 1 : 1 - (1 - clamp(o.dim)) * EASE.enterSoft(clamp((t - o.heroAt) / 0.5));
    c.save();
    c.lineJoin = 'round';
    // 1. the empty channels: hairline walls drawn on from the source
    if (built > 0) {
      c.strokeStyle = sw.type(dark ? 0.2 : 0.28); c.lineWidth = 1.5;
      for (const r of this.ribs) {
        const e = r.len * built;
        c.beginPath(); this.wall(c, r, 0, e, -1, true); this.wall(c, r, 0, e, 1, true); c.stroke();
      }
    }
    // 2. the liquid: each ribbon shaded from its source's tone to its target's along the flow, a sheen drifting
    // down it, cut from its neighbours by a hairline of the ground and edged inside by a light hairline
    const live = o.live ?? true, light = (a: number) => (on === 'print' ? sw.type(a) : rgba('bone', a));
    for (const r of this.ribs) {
      const f = this.reach(t, R.start.get(r), speed, r);
      if (f <= 0) continue;
      const [ax, ay] = this.at(r, 0, 0), [bx, by] = this.at(r, r.len, 0), g = c.createLinearGradient(ax, ay, bx, by);
      g.addColorStop(0.06, this.paint(r.from, 0.86 * dimK)); g.addColorStop(0.94, this.paint(r.to, 0.86 * dimK));
      // (solid: laid on the ground's own colour, so the paper under it never shows through)
      this.band(c, r, -r.lag, f);
      c.fillStyle = sw.ground(1); c.fill();
      c.fillStyle = g; c.fill();
      if (live) this.sheen(c, r, t, f, (a) => light(0.2 * a * dimK), -1, 1);
    }
    const walls = (r: Rib, e: number, q: number) => { c.beginPath(); this.wall(c, r, 0, e, -q, true); this.wall(c, r, 0, e, q, true); c.stroke(); };
    c.strokeStyle = sw.ground(1); c.lineWidth = 2.5;
    for (const r of this.ribs) {
      const e = clamp(this.reach(t, R.start.get(r), speed, r) - r.lag, 0, r.len);
      if (e > 0) walls(r, e, 1);
    }
    c.strokeStyle = light((dark ? 0.42 : 0.5) * dimK); c.lineWidth = 1.25;
    for (const r of this.ribs) {
      const e = clamp(this.reach(t, R.start.get(r), speed, r) - r.lag, 0, r.len);
      if (e > 0 && r.w > 12) walls(r, e, 1 - 6 / r.w);
    }
    // 3. the hero: its share of each of its ribbons in the accent, running with the fill, or over it from its own word
    for (const r of R.heroRibs) {
      const f = Math.min(this.reach(t, R.heroStart.get(r), speed, r), this.reach(t, R.start.get(r), speed, r)), [q0, q1] = R.heroQ.get(r)!;
      if (f <= 0) continue;
      c.fillStyle = sw.accent(0.94);
      this.band(c, r, -r.lag, f, q0, q1); c.fill();
      if (live) this.sheen(c, r, t, f, (a) => hot(0.55 * a), q0, q1);
      c.strokeStyle = sw.accent(1); c.lineWidth = 3;
      c.beginPath();
      for (const q of [q0, q1]) this.wall(c, r, 0, clamp(f - r.lag * q * q, 0, r.len), q, true);
      c.stroke();
    }
    // 4. the hot fronts: a ramp behind each front running hot, cooling once it lands
    const fronts = (r: Rib, s: number | undefined, arr: number, q0: number, q1: number) => {
      if (s === undefined || s === -Infinity || t < s) return;
      const f = this.reach(t, s, speed, r), cool = 1 - clamp((t - arr) / 0.4);
      if (cool <= 0) return;
      // (along the flow, from clear D px back to hot at the front's middle)
      const D = Math.min(70, r.len * 0.5 + r.lag), [ax, ay] = this.at(r, f - D, 0), [bx, by] = this.at(r, f, 0);
      const g = c.createLinearGradient(ax, ay, bx, by);
      g.addColorStop(0, hot(0)); g.addColorStop(0.7, hot(0.32 * cool)); g.addColorStop(1, hot(0.62 * cool));
      c.fillStyle = g;
      this.band(c, r, f - D, f, q0, q1); c.fill();
      c.strokeStyle = hot(0.95 * cool); c.lineWidth = 3;
      c.beginPath(); const p = this.at(r, clamp(f - r.lag * q0 * q0, 0, r.len), q0); c.moveTo(p[0], p[1]); this.front(c, r, f, q0, q1); c.stroke();
    };
    for (const r of this.ribs) fronts(r, R.start.get(r), R.arrive.get(r)!, -1, 1);
    if (o.heroAt !== undefined) for (const r of R.heroRibs) fronts(r, R.heroStart.get(r), R.heroArrive.get(r)!, ...R.heroQ.get(r)!);
    // 5. the bars
    for (const b of this.bars) this.bar(c, b, t, R, built, dimK);
    c.restore();
    // 6. the tags
    if (o.labels ?? true) for (const b of this.bars) {
      const at = R.full.get(b);
      if (!b.tag || at === undefined) continue;
      const lit = R.heroBars.has(b) && b !== R.heroFirst && t >= R.heroBars.get(b)!;
      this.tag(c, b, t, at === -Infinity ? undefined : at, lit, dimK);
    }
  }

  /**
   * The sheen on a filled ribbon (between the lines q0..q1 across it): soft bands of light shaped like its
   * front, one every 300 px, drifting down it at 60 px/s as a pure function of t, inside the liquid only.
   * `ink(a)` is their colour at a share a of their strength.
   */
  private sheen(c: CanvasRenderingContext2D, r: Rib, t: number, f: number, ink: (a: number) => string, q0: number, q1: number) {
    const P = 300, V = 60, D = 64, end = Math.min(f, r.len + r.lag);
    for (let s = ((t * V + hash(r.i, 7) * P) % P) - P; s - D < end; s += P) {
      if (s + D <= 0) continue;
      const [ax, ay] = this.at(r, clamp(s - D, 0, r.len), 0), [bx, by] = this.at(r, clamp(s + D, 0, r.len), 0);
      if (Math.hypot(bx - ax, by - ay) < 4) continue;
      const g = c.createLinearGradient(ax, ay, bx, by);
      g.addColorStop(0, ink(0)); g.addColorStop(0.5, ink(1)); g.addColorStop(1, ink(0));
      c.fillStyle = g;
      this.band(c, r, s - D, Math.min(s + D, end), q0, q1); c.fill();
    }
  }

  /** A bar at t: its outline and end stops from `build`; filled part by part as its ribbons arrive; notched where they part; ruled with the scale's ticks. */
  private bar(c: CanvasRenderingContext2D, b: Bar, t: number, R: Run, built: number, dimK: number) {
    const sw = this.sw, [x0, y0] = this.xy(b.u0, b.v0), [x1, y1] = this.xy(b.u1, b.v1);
    if (built <= 0) return;
    c.save();
    c.globalAlpha *= built;
    // the empty bar's hairline, and its end stops past it on both sides, as a drawing's extension lines
    c.fillStyle = sw.ground(1); c.fillRect(x0, y0, x1 - x0, y1 - y0);
    c.strokeStyle = sw.type(0.32); c.lineWidth = 1.5; c.strokeRect(x0, y0, x1 - x0, y1 - y0);
    c.strokeStyle = sw.type(0.55);
    c.beginPath();
    for (const v of [b.v0, b.v1]) { const p = this.xy(b.u0 - 6, v), q = this.xy(b.u1 + 6, v); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); }
    c.stroke();
    // its parts: a source fills across from its middle as it starts to pour, another part by part as each
    // ribbon arrives (stacked as d3-sankey stacked them into it), the hero's share in the accent
    const part = (v0: number, v1: number, at: number | undefined, hero: boolean) => {
      if (at === undefined) return;
      const k = at === -Infinity ? 1 : EASE.enter(clamp((t - at) / DUR.move));
      if (k <= 0) return;
      const vm = (v0 + v1) / 2, h = ((v1 - v0) / 2) * k, [a0, b0] = this.xy(b.u0, vm - h), [a1, b1] = this.xy(b.u1, vm + h);
      c.fillStyle = hero ? sw.accent(1) : this.paint(b, dimK);
      c.fillRect(a0, b0, a1 - a0, b1 - b0);
    };
    let v = b.v0;
    if (!b.ins.length) { part(b.v0, b.v1, R.full.get(b), false); v = b.v1; }
    for (const r of b.ins) {
      part(r.vb - r.w / 2, r.vb + r.w / 2, R.arrive.get(r), false);
      v = Math.max(v, r.vb + r.w / 2);
      const hq = R.heroQ.get(r), ha = R.heroArrive.get(r);
      if (hq && ha !== undefined && t >= ha) part(r.vb + (hq[0] * r.w) / 2, r.vb + (hq[1] * r.w) / 2, ha, true);
    }
    if (v < b.v1 - 0.5) part(v, b.v1, R.full.get(b), false);
    for (const r of b.outs) {
      const hq = R.heroQ.get(r), hs = R.heroStart.get(r);
      if (R.heroFirst === b && hq && hs !== undefined && t >= hs) part(r.va + (hq[0] * r.w) / 2, r.va + (hq[1] * r.w) / 2, hs, true);
    }
    // the scale's ticks along the bar (knocked out of it), and a notch where each ribbon out parts from the next
    const step = niceStep(this.scale, 14), n = Math.floor(b.value / step + 1e-6);
    c.strokeStyle = sw.ground(0.55); c.lineWidth = 1;
    c.beginPath();
    for (let i = 1; i <= n; i++) {
      const v = b.v0 + i * step * this.scale;
      if (v >= b.v1 - 1) break;
      const major = i % 5 === 0, p = this.xy(b.u0, v), q = this.xy(b.u0 + (b.u1 - b.u0) * (major ? 0.75 : 0.42), v);
      c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]);
    }
    c.stroke();
    c.strokeStyle = sw.ground(1); c.lineWidth = 2;
    c.beginPath();
    const cuts = [...b.outs].sort((p, q) => p.va - q.va).map((r) => r.va + r.w / 2);
    for (const v of cuts.slice(0, -1)) { const p = this.xy(b.u0, v), q = this.xy(b.u1, v); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); }
    c.stroke();
    c.restore();
  }

  /**
   * A node's tag at t, on no plate: its value large, rolling in from `at` (drawFigure), its unit small beside
   * it, its name typed under it; a hairline drawn out from its bar first when it was pushed aside; a halo of
   * the ground under its type when it stands over a ribbon.
   */
  private tag(c: CanvasRenderingContext2D, b: Bar, t: number, at: number | undefined, lit: boolean, dimK: number) {
    const g = b.tag!, sw = this.sw, vs = this.vSize, on = this.o.on ?? 'ink';
    if (at !== undefined && t < at) { rollValue(t, at, b.value); return; }
    const [x, y, w] = g.box;
    const fam = TYPE.claim, num = numberText(b.value, this.o.decimals), nw = layout(num, fam, vs).width, uw = this.unitWidth();
    const fw = nw + uw, name = b.name, nameW = name ? labelWidth(name, NAME) : 0;
    const xFor = (width: number) => (g.align === 'left' ? x : g.align === 'right' ? x + w - width : x + (w - width) / 2);
    const base = y + vs * 0.86, fade = lit ? 1 : Math.max(dimK, g.over ? 0.85 : 0.5);
    c.save();
    c.globalAlpha *= fade;
    if (g.leader) {
      // (drawn out from the bar over 0.2 s, a dot where it leaves)
      const k = at === undefined ? 1 : EASE.enter(clamp((t - at) / 0.2)), pts = g.leader;
      let total = 0;
      for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
      c.strokeStyle = sw.type(0.5); c.fillStyle = sw.type(0.75); c.lineWidth = 1.5; c.lineJoin = 'round';
      c.beginPath(); c.arc(pts[0]![0], pts[0]![1], 3, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.moveTo(pts[0]![0], pts[0]![1]);
      let left = total * k;
      for (let i = 1; i < pts.length && left > 0; i++) {
        const [ax, ay] = pts[i - 1]!, [bx, by] = pts[i]!, l = Math.hypot(bx - ax, by - ay), q = Math.min(1, left / Math.max(1e-9, l));
        c.lineTo(ax + (bx - ax) * q, ay + (by - ay) * q);
        left -= l;
      }
      c.stroke();
    }
    const fx = xFor(fw), nameAt = at === undefined ? undefined : at + 0.1;
    if (g.over) {
      // a knock-out of the ground under its type (as print sets a name over its fills): the lines' own shapes,
      // thickened, crisp (a soft one reads as a glow); the figure knocks out its own rolling digits (drawFigure's knock)
      const k = at === undefined ? 1 : clamp((t - at) / 0.25), typed = name.slice(0, nameAt === undefined ? name.length : Math.max(0, Math.floor((t - nameAt) / 0.012)));
      const halo = (text: string, fam: Parameters<typeof font>[0], size: number, hx: number, hy: number, base: CanvasTextBaseline) => {
        if (!text) return;
        c.font = font(fam, size); c.textBaseline = base; c.textAlign = 'left';
        c.strokeText(text, hx, hy); c.fillText(text, hx, hy);
      };
      c.save();
      c.globalAlpha *= k; c.fillStyle = c.strokeStyle = sw.ground(1); c.lineWidth = 7; c.lineJoin = 'round';
      if (this.unit) halo(this.unit, F.grotesk(88, 700), NAME, fx + nw + 8, base, 'alphabetic');
      halo(typed, TYPE.label, NAME, xFor(nameW), y + vs + 6, 'top');
      c.restore();
    }
    drawFigure(c, rollValue(t, at, b.value), { x: fx, y: base, size: vs, align: 'left', target: b.value, decimals: this.o.decimals ?? Math.min(2, (String(parseFloat(b.value.toFixed(2))).split('.')[1] ?? '').length), commas: true, on, accent: lit, ...(g.over ? { knock: sw.ground(1) } : {}) });
    if (this.unit) {
      const uf = F.grotesk(88, 700), css = lit ? sw.accentType(1) : sw.type(0.8);
      c.font = font(uf, NAME); c.textBaseline = 'alphabetic'; c.textAlign = 'left'; c.fillStyle = css;
      c.fillText(this.unit, fx + nw + 8, base);
      markCanvas(c, { text: this.unit, box: [fx + nw + 8, base - NAME * 0.72, fx + fw, base], color: typeColor(on, css), family: uf, kind: 'label' });
    }
    if (name) label(c, name, xFor(nameW), y + vs + 6, t, nameAt, { on, size: NAME, base: 'top', accent: lit, knock: false });
    c.restore();
  }

  /** The key's box for a scale bar `w` px long and `tw` px of words: the words beside it on 'down', under it on 'right'. */
  private keySize(w: number, tw: number): [number, number] {
    return this.dir === 'down' ? [w + 18 + tw, NAME * 1.24] : [Math.max(28, tw), w + 14 + NAME * 1.24];
  }

  /** A free spot (the key's top left) for a key of this size: inside the rect, above `wordsAbove`, off the bars and tags, over as little ribbon as there is. */
  private keySpot(bw: number, bh: number): P | null {
    const [rx, ry, rw, rh] = this.o.rect, below = this.o.wordsAbove ?? READ_FOOT - 12, none = new Set<Rib>();
    const near = (a: Rect, b: Rect) => a[0] < b[0] + b[2] + 14 && a[0] + a[2] + 14 > b[0] && a[1] < b[1] + b[3] + 14 && a[1] + a[3] + 14 > b[1];
    const bars = this.bars.map((b) => { const [x0, y0] = this.xy(b.u0 - 10, b.v0 - 10), [x1, y1] = this.xy(b.u1 + 10, b.v1 + 10); return [x0, y0, x1 - x0, y1 - y0] as Rect; });
    let best: [number, P] | null = null;
    for (let y = Math.max(ry, SAFE.top); y + bh <= Math.min(ry + rh, below); y += 12) for (let x = Math.max(rx, SAFE.left); x + bw <= Math.min(rx + rw, SAFE.right); x += 12) {
      const box: Rect = [x, y, bw, bh];
      if (this.tagBoxes.some((b) => near(box, b)) || bars.some((b) => near(box, b)) || (this.o.keepOut ?? []).some((b) => near(box, b))) continue;
      let inside = 0;
      for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) if (this.inRibbon(x + (bw * (i + 0.5)) / 5, y + (bh * (j + 0.5)) / 3, none)) inside++;
      // (as little ribbon under it as there is; then low in the drawing)
      const cost = inside * 10 + (below - y - bh) / 80;
      if (!best || cost < best[0]) best = [cost, [x, y]];
    }
    return best?.[1] ?? null;
  }

  /**
   * The scale's key, as a map sets its scale bar: a bar exactly `value` units long between two end ticks, its
   * worth typed beside it ("10 MW"; under it on 'right'), from t0 (default value: a round number near a tenth
   * of the largest node). `at` is the key's top left in the rect's px; without it the key finds a free spot
   * in the rect, above `wordsAbove`, clear of the bars and tags, over as little ribbon as there is. Returns
   * its box.
   */
  key(c: CanvasRenderingContext2D, t: number, t0: number | undefined, o: { at?: P; value?: number; text?: string } = {}) {
    if (!(this.scale > 0)) return null;
    logEnter('mark', 'draw', t0, (t0 ?? 0) + DUR.move, { via: 'sankey key' });
    const sw = this.sw, on = this.o.on ?? 'ink', down = this.dir === 'down';
    const big = Math.max(...this.bars.map((b) => b.value)), value = o.value ?? niceStep(this.scale, big * this.scale * 0.1);
    const w = value * this.scale, words = o.text ?? this.text(value), [bw, bh] = this.keySize(w, labelWidth(words, NAME));
    if (!o.at && !this.keySpots.has(value)) this.keySpots.set(value, this.keySpot(bw, bh));
    const spot = o.at ?? this.keySpots.get(value);
    if (!spot) { warnOnce(`key ${value}`, `Sankey: no free spot for the key of ${value}: give key() an \`at\``); return null; }
    const box: Rect = [spot[0], spot[1], bw, bh];
    if (t0 !== undefined && t < t0) return box;
    const k = t0 === undefined ? 1 : EASE.enter(clamp((t - t0) / DUR.move));
    // the bar, value x scale long, and its end ticks
    const [sx, sy, sw2, sh] = down ? [spot[0], spot[1] + bh / 2 - 5, w, 10] : [spot[0] + (bw - 10) / 2, spot[1], 10, w];
    c.save();
    c.globalAlpha *= k;
    c.fillStyle = on === 'print' ? sw.type(0.6) : rgba(sankeyTones(on)[1]!, 1); c.fillRect(sx, sy, sw2, sh);
    c.strokeStyle = sw.type(0.8); c.lineWidth = 1.5;
    c.beginPath();
    if (down) { c.moveTo(sx, sy - 7); c.lineTo(sx, sy + sh + 7); c.moveTo(sx + sw2, sy - 7); c.lineTo(sx + sw2, sy + sh + 7); }
    else { c.moveTo(sx - 7, sy); c.lineTo(sx + sw2 + 7, sy); c.moveTo(sx - 7, sy + sh); c.lineTo(sx + sw2 + 7, sy + sh); }
    c.stroke();
    c.restore();
    if (down) label(c, words, spot[0] + w + 18, spot[1] + bh / 2, t, t0, { on, size: NAME, base: 'middle', knock: false });
    else label(c, words, spot[0] + bw / 2, spot[1] + w + 14, t, t0, { on, size: NAME, align: 'center', base: 'top', knock: false });
    return box;
  }
}
