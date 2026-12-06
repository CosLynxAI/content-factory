// EXAMPLE (a starting point, not a look): ONE THING CROSSING A NETWORK, EVERY LINK AS WIDE AS ITS CAPACITY. One request crossing the web, on an off-white page (`ground`: any Ground kind): a
// mesh of routers (a seeded force layout, baked once), a phone pinned low on the left, a server high on the
// right, every cable as wide as its capacity. The mesh draws in from the cut; on its word a wave spreads from
// the phone, each router lighting at its hop count (typed beside it) and the wave's tree drawn hot; then the
// request takes the fastest route the graph gives, lit hop by hop with its packet riding it, each hop's
// milliseconds typed where it lands while the hop count and the latency (summed from the graph's weights)
// roll up in the figures above, and the rest of the mesh gives way. Its default data (the mesh, its latencies) only exercises the API: build the graph
// your story's source gives.
// also: net.pos(id) and net.places() (each node's spot and degree: stand a logo, an avatar or a cut-out on a node,
//   or pin nodes' at to a map's or a photo's own points with layout 'given'); `layout: 'layers'` (rows top to bottom:
//   a model's layers, an org chart); net.label(c, t, id, text, t0); net.anchor(trip, t, {view}) (the moving
//   packet's spot and heading: a camera that rides it, or a match cut out of it)
// options: Network's `rect`, `curve` (how far a cable bows; 0 straight), `directed` (edges one way), `iterations` (the force
//   layout's ticks), `size` (a glyph's radius px), `wordsAbove`, `keepOut` (rects its labels avoid).
// params: { ground?: GroundKind (the sheet: default 'paper'), title?: string (at most 6 words: "One request, hop by hop") + titleWord?: string, emphasis?:
//   string[], nodes?: NetNode[], edges?: NetEdge[] (the graph; default a seeded 34-router mesh with a phone and a
//   server), from?: string + to?: string (the route's ends, default 'phone' and 'server'), by?: 'weight' | 'hops',
//   names?: Record<string, string> (the nodes to label, by id), seed?: number (the mesh and its layout), unit?:
//   string (the weights', default 'ms'), drawWord?: string, waveWord?: string (the wave from `from` on it; ''
//   leaves it out), routeWord?: string (the packet leaves on it), hopWords?: string[] (one per node on the
//   route, from the first: the packet lands on each; the ones not given are timed by latency), costs?: boolean
//   (each leg's latency typed beside the node it lands on, default true) }
// The picture runs to the frame's foot; every word stands above the caption band (y 1168 on 9:16).
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { SAFE, READ_FOOT } from '../engine/spoken';
import { DUR } from '../engine/util';
import { W, H, K, REEL } from '../format';
import { FIRST_FRAME } from '../engine/legible';
import { Cam2D, Ground, type GroundKind, drawStatement, keyWords, keyWordsSaid, fitKeyWords, statementBox, Network, netMesh, drawFigure, label, type CamKey, type NetNode, type NetEdge, type NetTrip, type StatementStyle } from '../engine/graphics';
/** This scene's own floor: its words end 24 px over READ_FOOT (the safe area's foot on 9:16, over the caption band). */
const FLOOR = READ_FOOT - 24;

const FIG = 120;

export default class ExampleNetwork extends Scene {
  private ground = new Ground({ kind: (this.ctx.params.ground as GroundKind) ?? 'paper' });
  private on = this.ground.on === 'ink' ? 'ink' as const : 'bone' as const;
  private layer = new Layer2D();
  private cam!: Cam2D;
  private net!: Network;
  private trip: NetTrip | null = null;
  private title: ReturnType<typeof keyWords> | null = null;
  private style: StatementStyle = { size: 104, x: SAFE.left, y: SAFE.top + 4, maxWidth: SAFE.right - SAFE.left, mode: 'wipe', emphasis: this.ctx.params.emphasis, on: this.on };
  private times = { t0: 0, wave: undefined as number | undefined, route: 0 };
  private figs = { y: 0, labelY: 0 };

  override init() {
    const s = this.ctx.start, e = this.ctx.end, P = this.ctx.params;
    let top = SAFE.top;
    const title = P.title ?? 'One request, hop by hop';
    if (title) {
      // (as the film's first entry its title is the hook: it builds word by word as it is said, nothing of it on frame 0)
      const hook = s < FIRST_FRAME;
      this.title = hook ? keyWordsSaid(String(title), this.ctx.lyrics, s, e) : keyWords(String(title), this.said(P.titleWord) ?? s + 0.15);
      if (hook) this.style.unsaid = 'hidden';
      this.style.size = fitKeyWords(this.title, this.style, { lines: 2, min: 80, max: 104 });
      top = statementBox(this.title, this.style)[3];
    }
    // the figures' row under the title, the network from under it to the frame's foot
    this.figs = { labelY: top + 30, y: top + 30 + 56 + FIG * 0.74 };
    const rect: [number, number, number, number] = [SAFE.left + 6, this.figs.y + 56, SAFE.right - SAFE.left - 12, FLOOR - 40 - (this.figs.y + 56)];
    const from = String(P.from ?? 'phone'), to = String(P.to ?? 'server');
    let nodes: NetNode[] = P.nodes, edges: NetEdge[] = P.edges, names: Record<string, string> = P.names ?? {};
    // (one half of a graph would be paired with the demo mesh's other half: a false network)
    if (!!P.nodes !== !!P.edges) throw new Error(`example-network: ${P.nodes ? 'nodes is' : 'edges is'} given without ${P.nodes ? 'edges' : 'nodes'}: a custom graph needs both`);
    if (!nodes || !edges) {
      // a seeded mesh of routers; the phone pinned low on the left (its label and its first leg's cost above the captions,
      // off 9:16 with room for the push, which carries them down), the server
      // high on the right, each plugged into the routers nearest it (the phone's radio slow, the server's link a trunk)
      const mesh = netMesh(34, { rect, seed: P.seed ?? 4 });
      const phone: [number, number] = [rect[0] + 40, READ_FOOT - (REEL ? 110 : 150 * K)], server: [number, number] = [rect[0] + rect[2] - 50, rect[1] + 30];
      const nearest = (p: [number, number], k: number) => [...mesh.nodes].sort((a, b) => Math.hypot(a.near![0] - p[0], a.near![1] - p[1]) - Math.hypot(b.near![0] - p[0], b.near![1] - p[1])).slice(0, k).map((n) => n.id);
      nodes = [{ id: 'phone', kind: 'end', at: phone }, { id: 'server', kind: 'switch', at: server }, ...mesh.nodes];
      edges = [...nearest(phone, 2).map((id, i) => ({ from: 'phone', to: id, weight: 4 + 2 * i, width: 1 })), ...nearest(server, 2).map((id) => ({ from: id, to: 'server', weight: 0.6, width: 3 })), ...mesh.edges];
      names = P.names ?? { phone: 'your phone', server: 'the server' };
    }
    this.net = new Network(this.opts('Network', { nodes, edges, rect, seed: P.seed ?? 4, size: 17, unit: P.unit ?? 'ms', names, keepOut: [[SAFE.left, SAFE.top, SAFE.right - SAFE.left, this.figs.y + 24 - SAFE.top]], on: this.on }));
    const t0 = this.said(P.drawWord) ?? s + 0.3;
    const wave = P.waveWord === '' ? undefined : this.said(P.waveWord) ?? t0 + 0.9;
    const far = wave === undefined ? 0 : Math.max(0, ...this.net.hops(from).values());
    const leaves = this.said(P.routeWord) ?? (wave === undefined ? t0 + 1 : wave + far * 0.22 + 0.9);
    const route = this.net.route(from, to, P.by === 'hops' ? 'hops' : 'weight');
    // (a custom graph that cannot route from to would skip the trip it is about)
    if (!route && P.nodes) throw new Error(`example-network: no route from '${from}' to '${to}' in the given nodes and edges: set from and to to nodes that are linked`);
    if (route) {
      const hopWords: (string | undefined)[] = P.hopWords ?? [];
      const hopAt = route.path.map((_, i) => (i === 0 ? this.said(hopWords[0]) ?? leaves : this.said(hopWords[i])));
      // (the trip trusts its times: a hop said before the one ahead of it sends the packet backwards)
      hopAt.forEach((h, i) => { const prev = hopAt.slice(0, i).reverse().find((x) => x !== undefined); if (h !== undefined && prev !== undefined && h <= prev) console.warn(`example-network: hopWords[${i}] is said at ${h.toFixed(2)} s, not after the hop before it (${prev.toFixed(2)} s): the packet's hops are out of order`); });
      this.trip = this.net.trip(route, hopAt);
    }
    this.times = { t0, wave, route: leaves };
    // a creep on the whole mesh, then a small push as the request sets off (DUR.dive)
    const keys: CamKey[] = [{ t: s, x: W / 2, y: H / 2, z: 1 }];
    if (leaves + DUR.dive + DUR.dwell <= e) keys.push({ t: leaves + DUR.dive, x: W / 2, y: (H * 990) / 1920, z: 1.04, move: DUR.dive, ease: 'push' });
    this.cam = new Cam2D(keys, { creep: 0.03 / Math.max(1, e - s) });
  }

  override dispose() { this.ground.dispose(); this.layer.texture.dispose(); }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, P = this.ctx.params, { t0, wave, route } = this.times;
    this.ground.render(r, out, { t: f.t, cam: this.cam, light: [W / 2, (H * 900) / 1920, 1100] });
    if (this.layer.stale(this.layer.at(f))) {
      const tf = this.layer.at(f), c = this.layer.ctx, from = String(P.from ?? 'phone');
      this.layer.clear();
      if (this.title) drawStatement(c, this.title, tf, this.style);
      // the figures: the hops and the latency the trip has run, from the graph
      if (this.trip) {
        const at = this.trip.leave[0], read = this.net.readout(this.trip, tf), { labelY, y } = this.figs, mid = (SAFE.left + SAFE.right) / 2;
        label(c, 'hops', SAFE.left, labelY, tf, at, { base: 'top', on: this.on });
        label(c, 'latency', mid + 20, labelY, tf, at, { base: 'top', on: this.on });
        // (up from the packet's leaving)
        if (at !== undefined && tf >= at) {
          drawFigure(c, read.hops, { x: SAFE.left, y, size: FIG, target: this.trip.route.hops, on: this.on });
          drawFigure(c, read.cost, { x: mid + 20, y, size: FIG, decimals: 1, unit: P.unit ?? 'ms', target: this.trip.route.cost, accent: read.done, on: this.on });
        }
      }
      c.save();
      this.cam.apply(c, tf);
      this.net.draw(c, tf, { t0, recede: { at: route, to: 0.4 } });
      if (wave !== undefined) this.net.wave(c, tf, { from, at: wave, numbers: true, until: route });
      if (this.trip) this.net.travel(c, tf, this.trip, { costs: P.costs ?? true });
      this.net.names(c, tf, t0 + 0.4, { accent: this.trip && tf >= route ? this.trip.route.path : [] });
      c.restore();
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, out, this.cam.smear(f.t, this.layer.at(f)));
    // (no glow: a page is lit, it does not shine)
    if (this.on === 'bone') return { ca: 0 };
  }
}
