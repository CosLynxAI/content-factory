// EXAMPLE (a starting point, not a look): WHERE A WHOLE GOES, AS A SANKEY: EVERY RIBBON AS WIDE AS ITS SHARE. Where a whole goes, as a Sankey drawn top to bottom on an
// off-white page (`ground`: any Ground kind): a data centre's 100 MW from the grid, split into its loads, every ribbon as wide as its
// megawatts on one scale. Each node has its own grey of the palette (the source lightest, the losses darkest)
// and each ribbon shades from its source's tone to its target's, solid, edged by a light hairline and cut from
// its neighbours by the ground; the accent is the hero's alone. The empty channels stand from the cut as
// hairlines; on its word the power runs in from the grid behind a hot front, filling each bar as its ribbons
// land; the servers' share fans out to the chips on its own word; the grid's own losses run down the right
// edge (a lane through the servers' column) to merge with the servers' at "lost"; then cooling, the hero, runs
// in the accent and the rest gives way. A sheen keeps drifting down the filled ribbons, so the flow is live
// while the frame holds. Labels sit in the ground: the source's over it, cooling's under its bar, the servers'
// on their wide ribbon over their bar on a halo, and each load's on (or right beside) its own ribbon above the
// captions (the flow runs on down to the frame's foot). Its default data (the loads and their megawatts) only
// exercises the API: build the flow your story's source gives.
// also: `flow.point(from, to, f, q)` (a spot along a ribbon, f of its length, q across it: a cut-out, a coin or a label
//   riding the liquid down it); `flow.arrives(id, drawOpts)` (when a node fills: cue its sound or its word);
//   `flow.anchor(id | [from, to], t, {view: cam})` (a bar's or a ribbon end's spot, size and direction: a match cut
//   or a camera dive into the flow); live: false (no sheen: a still flow)
// options: Sankey's `rect`, `dir` ('down' sources at the top, 'right' at the left), `align` ('left', 'justify', 'right',
//   'center': where each node's column stands), `stops` (each column's place, 0..1), `order` ('given' keeps your
//   order so the hero runs where the film says, 'auto'), `gap` (between bars, px), `decimals`, `valueSize` (px),
//   `wordsAbove`, `keepOut` (rects its labels avoid: a title, a figure).
// params: { title?: string (at most 6 words: "Where 100 MW goes") + titleWord?: string, emphasis?: string[]
//   (words of the title in the accent), nodes?: SankeyNode[], links?: SankeyLink[] (the flow; default the
//   data centre), tones?: Record<string, string> (a node's tone: a palette role or '#RRGGBB'), unit?: string,
//   scale?: number (px a unit; default 6 for the default data, else the largest that fits), pourWord?: string
//   (the flow runs in on it), splitWord?: string + splitNode?: string (that node's outflow waits for its
//   word), hero?: string[] (node ids, source to sink) + heroWord?: string, ground?: GroundKind (default 'paper') }
// The flow fills the safe width and every word ends above the captions, so the camera only creeps.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { READ_FOOT, SAFE } from '../engine/spoken';
import { W, H, K } from '../format';
import { FIRST_FRAME } from '../engine/legible';
import { Cam2D, Ground, type GroundKind, drawStatement, keyWords, keyWordsSaid, fitKeyWords, statementBox, Sankey, sankeyTones, type SankeyNode, type SankeyLink, type StatementStyle } from '../engine/graphics';
/** This scene's own floor: its words end 24 px over READ_FOOT (the safe area's foot on 9:16, over the caption band). */
const FLOOR = READ_FOOT - 24;

// (listed in the order they stand across the flow: cooling then the servers under the grid, so cooling's
// label stands in open ground; the loads left to right along the foot, the losses last, where the grid's own
// losses run down the edge to meet the servers')
const NODES: SankeyNode[] = [
  { id: 'grid', label: 'from the grid' },
  { id: 'cooling', label: 'cooling' },
  { id: 'servers', label: 'servers' },
  { id: 'gpu', label: 'GPUs' },
  { id: 'cpu', label: 'CPUs' },
  { id: 'io', label: 'disks' },
  { id: 'losses', label: 'lost' },
];
// (the losses merge: the grid's transformers and the servers' power supplies both shed heat there)
const LINKS: SankeyLink[] = [
  { from: 'grid', to: 'servers', value: 70 },
  { from: 'grid', to: 'losses', value: 5 },
  { from: 'grid', to: 'cooling', value: 25 },
  { from: 'servers', to: 'gpu', value: 44 },
  { from: 'servers', to: 'cpu', value: 13 },
  { from: 'servers', to: 'io', value: 10 },
  { from: 'servers', to: 'losses', value: 3 },
];
// (a tone per node from the palette's greys: the source lightest, the losses darkest)
const tones = (on: 'ink' | 'bone') => { const T = sankeyTones(on); return { grid: T[0]!, cooling: T[2]!, servers: T[1]!, gpu: T[0]!, cpu: T[2]!, io: T[3]!, losses: T[4]! } as Record<string, string>; };

export default class ExampleFlows extends Scene {
  private ground = new Ground({ kind: (this.ctx.params.ground as GroundKind) ?? 'paper' });
  private on = this.ground.on === 'ink' ? 'ink' as const : 'bone' as const;
  private layer = new Layer2D();
  private cam!: Cam2D;
  private flow!: Sankey;
  private title: ReturnType<typeof keyWords> | null = null;
  private style: StatementStyle = { size: 96, x: SAFE.left, y: SAFE.top + 4, maxWidth: SAFE.right - SAFE.left, mode: 'wipe', emphasis: this.ctx.params.emphasis, on: this.on };
  private times = { t0: 0, split: 0, hero: 0 };

  override init() {
    const s = this.ctx.start, e = this.ctx.end, P = this.ctx.params;
    let top = SAFE.top;
    const title = P.title ?? 'Where 100 MW goes';
    if (title) {
      // (as the film's first entry its title is the hook: it builds word by word as it is said, nothing of it on frame 0)
      const hook = s < FIRST_FRAME;
      this.title = hook ? keyWordsSaid(String(title), this.ctx.lyrics, s, e) : keyWords(String(title), this.said(P.titleWord) ?? s + 0.15);
      if (hook) this.style.unsaid = 'hidden';
      this.style.size = fitKeyWords(this.title, this.style, { lines: 2, min: 80, max: 96 });
      top = statementBox(this.title, this.style)[3];
    }
    // the drawing between the source's label under the title and the frame's foot; the servers stand a
    // quarter of the way down, so their ribbons out to the loads run a band above the captions where each
    // load's label stands on its own ribbon (a column under the captions has no room to be named); set in from
    // the left, so cooling's label stands clear of the GPUs' ribbon
    // (the sample's links name the sample's nodes: a custom set without its own links would draw a false flow)
    if (P.nodes && !P.links) throw new Error('example-flows: nodes is given without links: the sample links name the sample nodes, so a custom flow needs its own');
    const custom = !!P.nodes, rectTop = top + 176, rectBottom = FLOOR - 40;
    this.flow = new Sankey(this.opts('Sankey', {
      nodes: P.nodes ?? NODES, links: P.links ?? LINKS, tones: P.tones ?? (custom ? undefined : tones(this.on)), unit: P.unit ?? 'MW', on: this.on,
      rect: [SAFE.left + (custom ? 0 : 60), rectTop, SAFE.right - SAFE.left - (custom ? 0 : 60), rectBottom - rectTop],
      scale: P.scale ?? (custom ? undefined : 6 * K), gap: 76, bar: 12, valueSize: 48, stops: custom ? undefined : [0, 0.27, 1],
      keepOut: this.title ? [[SAFE.left, SAFE.top, SAFE.right - SAFE.left, top - SAFE.top + 10]] : [],
    }));
    const t0 = this.said(P.pourWord) ?? s + 0.6;
    this.times = { t0, split: this.said(P.splitWord) ?? t0 + 1.4, hero: this.said(P.heroWord) ?? t0 + 3.4 };
    // the flow fills the safe width, so the camera only creeps (a push would carry its labels off the safe area)
    this.cam = new Cam2D([{ t: s, x: W / 2, y: H / 2, z: 1 }], { creep: 0.012 / Math.max(1, e - s) });
  }

  override dispose() { this.ground.dispose(); this.layer.texture.dispose(); }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, P = this.ctx.params, { t0, split, hero } = this.times;
    this.ground.render(r, out, { t: f.t, cam: this.cam, light: [W / 2, (H * 820) / 1920, 1000] });
    if (this.layer.stale(this.layer.at(f))) {
      const tf = this.layer.at(f), c = this.layer.ctx;
      this.layer.clear();
      if (this.title) drawStatement(c, this.title, tf, this.style);
      c.save();
      this.cam.apply(c, tf);
      this.flow.draw(c, tf, { t0, at: { [P.splitNode ?? 'servers']: split }, hero: P.hero ?? ['grid', 'cooling'], heroAt: hero, dim: 0.72 });
      c.restore();
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, out, this.cam.smear(f.t, this.layer.at(f)));
    // (no glow: a page is lit, it does not shine)
    if (this.on === 'bone') return { ca: 0 };
  }
}
