// EXAMPLE (a starting point, not a look): ANY BOARD, CHIP OR CIRCUIT DRAWN AS ITS LAYOUT AND DIVED INTO, SCALE BY SCALE. The circuits kit at every scale on one
// sheet: a graphics card's board drawn as its layout (twelve memory chips round the GPU's package, each wired
// to it by a 16-trace bus escaping the package's balls at 0/45/90 degrees, the ground pour pulled back from
// every trace, stitching vias, rows of decoupling caps, the VRM's chokes, power stages and polymer caps on
// their plane, mounting holes, the PCIe fingers, silkscreen and reference designators), the package with its
// substrate, caps and die, and the die as its floorplan (GPCs of SMs round an L2 cache, memory PHYs and their
// controllers on three edges, PCIe, display and PLLs on the fourth, the I/O and seal rings, the power straps).
// The camera dives from the board onto the package, into the die and into one SM (1x to ~50x), the drawing
// finding finer detail as it closes in (standard-cell rows, cells and poly gates, SRAM bit lines, PE grids).
// On its words: the memory chip is named and x-rayed, its balls and their escape showing, and its bus fills
// toward the GPU; the package is named as the signal crosses its substrate into the die's PHY; the die's width
// lands as a dimension and its L2 is named as the signal runs through the memory controller and the L2 to one
// SM, which lights as the signal lands on the core's word and is named; the camera holds, then dives into the SM, where its width, its L1 and its tensor cores are named.
// Its default data (a large GPU's plan) only exercises the API: build your story's own board, die and path.
// also: `chipLayout(size, items, {ring, channel})` (a die floorplan from shares, value-true: an item with a 'side' a strip
//   along that edge, the rest a squarified treemap, largest first); `circuitBus(c, paths, t, t0, {stagger})` (a whole
//   bus filling, trace after trace); pcb.traces(id) (a bus's paths: a cut-out, a logo or a packet riding one);
//   `widthMark(c, a, b, text, t, t0)` (a narrow width dimensioned); a die's flip-chip bumps
// options: ChipDie: `scale` (sheet px a mm), `pitch` (the I/O ring's cell pitch, mm), `straps` (the power grid's
//   strap pitch, false none), `seed`; Pcb: `scale`, `parts`, `routes`, `planes` (copper polygons), `silk` (text on the board), `pour` (ground pour with
//   stitching vias, default on), `seed`; chipLit `until` (when a lit block goes dark); circuitName: `accent` (the lit
//   block's name), `alpha` (a name giving way as the camera leaves), `leader` (a callout off the block's edge);
//   circuitSignal: `dur` (its speed: path length over dur), `ease` (default linear, one speed), `hot` (the head's
//   length px), `until` (when it goes out).
// params: { title?: string (at most 6 words, default 'Inside a GPU') + titleWord?: string, words?: string[]
//   (the four words the beats land on: the memory, the GPU, its die, the core; without one, 1.0, 3.0, 5.0 and
//   7.8 s in), names?: string[] (the six names set on them: default 'memory', 'GPU', 'L2 cache', 'SM',
//   'L1 cache', 'tensor cores'), die?: { size: [w, h] mm, blocks: ChipBlock[] } (another die on the package),
//   path?: string[] (the blocks the signal runs through, default ['mc-t', 'l2']), lit?: string (the block it
//   lights and the camera dives into: a core tile, default 'gpc8:5'), from?: [x, y, w, h] (a match cut in:
//   the screen rect where the last beat left its chip; the camera opens with the package on it (circuitMatch)
//   and eases out to the board), loupe?: true (a magnifier opening over the die on the core's word, only for an inspection beat) }
// Every word stays above the caption band at its station (on 9:16 the factory captions the narration in y 1366..1496).
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { READ_FOOT, SAFE } from '../engine/spoken';
import { clamp, DUR, EASE } from '../engine/util';
import { W, H, FIT } from '../format';
import { OVERSCAN } from '../engine/graphics/cam2d';
import { Cam2D, Ground, drawStatement, keyWords, Pcb, circuitSignal, circuitFrame, circuitMatch, octilinear, type CamKey, type ChipBlock, type ChipDie, type PcbPart, type PcbRoute, type StatementStyle } from '../engine/graphics';
/** This scene's own floor: its words end 24 px over READ_FOOT (the safe area's foot on 9:16, over the caption band). */
const FLOOR = READ_FOOT - 24;

type P = [number, number];

/** The board: its size in mm, where it sits on the sheet and how many sheet px a mm is. */
const BOARD: P = [110, 165], AT: P = [45, 430], SCALE = 9, CREEP = 0.012;

/** A large GPU's die (24.6 x 24.7 mm): GPCs of 12 SMs each round an L2, memory PHYs on three edges, PCIe and display on the fourth. */
function gpuDie(): { size: P; blocks: ChipBlock[] } {
  const blocks: ChipBlock[] = [
    { id: 'phy-t', kind: 'phy', rect: [3.2, 0.55, 18.2, 1.15] },
    { id: 'phy-l', kind: 'phy', rect: [0.55, 3.0, 1.15, 18.7] },
    { id: 'phy-r', kind: 'phy', rect: [22.9, 3.0, 1.15, 18.7] },
    { id: 'pll-tl', kind: 'analog', rect: [0.55, 0.55, 2.2, 2.3] },
    { id: 'pll-tr', kind: 'analog', rect: [21.85, 0.55, 2.2, 2.3] },
    { id: 'pll-bl', kind: 'analog', rect: [0.55, 21.9, 2.2, 2.25] },
    { id: 'pll-br', kind: 'analog', rect: [21.85, 21.9, 2.2, 2.25] },
    { id: 'pcie', kind: 'phy', rect: [3.2, 22.95, 9.6, 1.2] },
    { id: 'disp', kind: 'phy', rect: [13.0, 22.95, 4.6, 1.2] },
    { id: 'pll-b', kind: 'analog', rect: [17.8, 22.95, 3.6, 1.2] },
    { id: 'mc-t', kind: 'logic', rect: [3.2, 1.85, 18.2, 0.75] },
    { id: 'mc-l', kind: 'logic', rect: [1.85, 3.0, 0.8, 18.7] },
    { id: 'mc-r', kind: 'logic', rect: [21.95, 3.0, 0.8, 18.7] },
    { id: 'l2', kind: 'sram', rect: [2.85, 10.75, 18.9, 3.2] },
    { id: 'media', kind: 'logic', rect: [2.85, 22.05, 18.9, 0.8] },
  ];
  for (let i = 0; i < 6; i++) {
    const x = 2.85 + i * 3.175;
    blocks.push({ id: `gpc${i}`, kind: 'core', rect: [x, 2.75, 3.025, 7.85], repeat: [2, 6] }, { id: `gpc${i + 6}`, kind: 'core', rect: [x, 14.1, 3.025, 7.85], repeat: [2, 6] });
  }
  return { size: [24.6, 24.7], blocks };
}

/** The card's parts (mm on the board): the package, twelve memory chips round it, caps, the VRM, holes, the connector, the fingers. */
function boardParts(die: { size: P; blocks: ChipBlock[] }): PcbPart[] {
  const mem = (id: string, at: P, size: P): PcbPart => ({ id, kind: 'bga', at, size, marking: ['16G X6', 'MEM 2340'] });
  return [
    { id: 'U1', kind: 'bga', at: [55, 75], size: [45, 45], marking: ['G102-300-A1', '2341A1 TAIWAN'], die },
    mem('M1', [40, 37.5], [14, 12]), mem('M2', [55, 37.5], [14, 12]), mem('M3', [70, 37.5], [14, 12]),
    mem('M4', [92.5, 60], [12, 14]), mem('M5', [92.5, 75], [12, 14]), mem('M6', [92.5, 90], [12, 14]),
    mem('M7', [70, 112.5], [14, 12]), mem('M8', [55, 112.5], [14, 12]), mem('M9', [40, 112.5], [14, 12]),
    mem('M10', [17.5, 90], [12, 14]), mem('M11', [17.5, 75], [12, 14]), mem('M12', [17.5, 60], [12, 14]),
    // decoupling: a block at each corner of the package, a row behind each bank of memory
    { id: 'C101', kind: 'cap', at: [29.5, 49.5], array: [3, 3], gap: 0.6 },
    { id: 'C111', kind: 'cap', at: [80.5, 49.5], array: [3, 3], gap: 0.6 },
    { id: 'C121', kind: 'cap', at: [29.5, 100.5], array: [3, 3], gap: 0.6 },
    { id: 'C131', kind: 'cap', at: [80.5, 100.5], array: [3, 3], gap: 0.6 },
    { id: 'C201', kind: 'cap', at: [8.5, 75], array: [1, 30], gap: 1.0 },
    { id: 'C241', kind: 'cap', at: [101.5, 75], array: [1, 30], gap: 1.0 },
    { id: 'C281', kind: 'cap', at: [55, 28.5], size: [0.5, 1], array: [24, 1], gap: 1.3 },
    { id: 'C311', kind: 'cap', at: [55, 121.5], size: [0.5, 1], array: [24, 1], gap: 1.3 },
    // the VRM: seven phases, a choke, a power stage and a polymer cap each, its controller beside them
    ...Array.from({ length: 7 }, (_, i): PcbPart[] => [
      { id: `L${i + 1}`, kind: 'choke', at: [13 + i * 14, 133], marking: ['R22'] },
      { id: `Q${i + 1}`, kind: 'qfn', at: [13 + i * 14, 145], size: [5, 6], marking: ['70A'] },
      { id: `C${401 + i}`, kind: 'polycap', at: [13 + i * 14, 154.5] },
    ]).flat(),
    { id: 'U2', kind: 'qfn', at: [101, 118], size: [6, 6], marking: ['VR'] },
    { id: 'U3', kind: 'qfn', at: [24, 14], size: [4, 4] },
    { id: 'U4', kind: 'qfn', at: [59, 12.5], size: [5, 5], marking: ['FW'] },
    { id: 'R501', kind: 'res', at: [40, 12], array: [6, 2], gap: 0.8 },
    { id: 'R511', kind: 'res', at: [24, 21.5], array: [4, 1], gap: 0.8 },
    { id: 'C501', kind: 'cap', at: [46, 20], array: [8, 2], gap: 0.7 },
    { id: 'C521', kind: 'cap', at: [80, 21.5], array: [10, 1], gap: 0.8 },
    { id: 'C531', kind: 'cap', at: [12, 31], array: [2, 5], gap: 0.8 },
    { id: 'C541', kind: 'cap', at: [98, 31], array: [2, 5], gap: 0.8 },
    { id: 'J1', kind: 'conn', at: [80, 12], size: [21, 9] },
    { id: 'H1', kind: 'hole', at: [22, 42] }, { id: 'H2', kind: 'hole', at: [88, 42] },
    { id: 'H3', kind: 'hole', at: [22, 108] }, { id: 'H4', kind: 'hole', at: [88, 108] },
    { id: 'FID1', kind: 'fiducial', at: [5, 5] }, { id: 'FID2', kind: 'fiducial', at: [105, 26] }, { id: 'FID3', kind: 'fiducial', at: [5, 122] },
    { id: 'P1', kind: 'fingers', at: [55, 162.75], size: [80, 4.5] },
  ];
}

/** A 16-trace bus from every memory chip to the package. */
const ROUTES: PcbRoute[] = Array.from({ length: 12 }, (_, i) => ({ id: `b${i + 1}`, from: `M${i + 1}`, to: 'U1', n: 16 }));

export default class ExampleCircuits extends Scene {
  private ground = new Ground();
  private layer = new Layer2D();
  private pcb!: Pcb;
  private die!: ChipDie;
  private cam!: Cam2D;
  private title: ReturnType<typeof keyWords> | null = null;
  private style: StatementStyle = { size: 108, x: SAFE.left, y: SAFE.top + 6, maxWidth: SAFE.right - SAFE.left, mode: 'wipe', on: this.ground.on, unsaid: 'hidden' };
  /** When each beat's word is said, and when the camera leaves each station for the next. */
  private at = { mem: 0, gpu: 0, die: 0, core: 0, deep: 0 };
  private leave = { mem: 0, gpu: 0, die: 0 };
  private names: string[] = [];
  private lit = 'gpc8:5';
  /** The signal's legs on the sheet: across the package's substrate to the die's pad, then across the die to the lit block. */
  private legs: { sub: P[]; die: P[] } = { sub: [], die: [] };
  /** Where the loupe stands on screen at the die: over the half of the die away from the lit block. */
  private lens: P = [W / 2 + 250, (H * 660) / 1920];

  override init() {
    const s = this.ctx.start, p = this.ctx.params, words = (Array.isArray(p.words) ? p.words : []) as string[];
    this.at.mem = this.said(words[0]) ?? s + 1.0;
    this.at.gpu = Math.max(this.at.mem + 2.0, this.said(words[1]) ?? s + 3.0);
    this.at.die = Math.max(this.at.gpu + 2.0, this.said(words[2]) ?? s + 5.0);
    this.at.core = Math.max(this.at.die + 2.8, this.said(words[3]) ?? s + 7.8);
    const given = (Array.isArray(p.names) ? p.names : []) as string[];
    this.names = ['memory', 'GPU', 'L2 cache', 'SM', 'L1 cache', 'tensor cores'].map((d, i) => String(given[i] ?? d));
    if (p.title !== '') this.title = keyWords(String(p.title ?? 'Inside a GPU'), this.said(p.titleWord) ?? s);
    const die = p.die && Array.isArray(p.die.blocks) && Array.isArray(p.die.size) ? { size: p.die.size as P, blocks: p.die.blocks as ChipBlock[] } : gpuDie();
    this.pcb = new Pcb(this.opts('Pcb', { size: BOARD, at: AT, scale: SCALE, parts: boardParts(die), routes: ROUTES, planes: [[[5, 125.5], [105, 125.5], [105, 149], [5, 149]]], silk: [{ text: 'REV 1.0', at: [88, 23] }, { text: '12V', at: [70, 4.5] }], on: 'bone' }));
    this.die = this.pcb.die('U1')!;
    this.lit = String(p.lit ?? 'gpc8:5');
    // (a supplied id that is not on the die is refused, never retargeted to another block; the fallback is for the default `lit` on a custom die)
    if (p.lit !== undefined && !this.die.block(this.lit)) throw new Error(`example-circuits: lit '${this.lit}' is not a block of the die (${this.die.ids.slice(0, 12).join(', ')}...)`);
    if (!this.die.block(this.lit)) this.lit = this.die.ids.find((id) => /:\d+$/.test(id)) ?? this.die.ids[0] ?? '';

    // the signal: down the middle of M2's bus to the package's edge, across the substrate to the die's top PHY,
    // through the memory controller and the L2 to the lit block's near edge
    const edge = this.pcb.edge('b2') ?? this.die.toSheet([this.die.size[0] / 2, 0]), dr = this.die.rect;
    const pad = this.die.pad('top', clamp((edge[0] - dr[0]) / dr[2]));
    this.legs.sub = octilinear([edge, pad], { first: 'v' });
    if (Array.isArray(p.path)) p.path.forEach((id: unknown, i: number) => { if (!this.die.block(String(id))) throw new Error(`example-circuits: path[${i}] '${String(id)}' is not a block of the die`); });
    const via = ((Array.isArray(p.path) ? p.path : ['mc-t', 'l2']) as string[]).filter((id) => this.die.block(id));
    const litR = this.die.block(this.lit), last = via.length ? this.die.point(via[via.length - 1]!)! : pad;
    const entry: P = litR ? [last[0] > litR[0] + litR[2] / 2 ? litR[0] + litR[2] : litR[0], litR[1] + litR[3] / 2] : pad;
    this.legs.die = this.die.route([pad, ...via, entry], { first: 'v' });

    // the camera: the whole board (or the package on the last beat's chip), a push onto the memory and the GPU's
    // top edge, the package, the die; a hold on the lit SM, then a dive into it
    // (the stations' screen points are 9:16's as shares of the frame; a zoom held at a station shows as much of the
    // sheet's height on any frame, more of its width on a wide one)
    const sp = (y: number): P => [W / 2, (H * y) / 1920];
    const sm = litR ? circuitFrame(litR, { fill: 0.82, at: sp(720) }) : this.die.frame(undefined, { fill: 0.96, at: sp(790) });
    const A = this.at, from = Array.isArray(p.from) && p.from.length === 4 && p.from.every(Number.isFinite) ? (p.from as [number, number, number, number]) : null;
    this.at.deep = A.core + 3.3;
    this.leave = { mem: A.gpu - 1.05, gpu: A.die - 1.05, die: A.core + 1.7 };
    // (on a wide frame the die's height sets its zoom, at most 2.72x there: the memory chips' names the frame's sides cut
    // stay the board's small print (Pcb reads its print from 40 px: their 1.6 mm at 2.78x, past the hold's creep), not words cut at the edge)
    const held = (k: number, y = sp(900)[1]) => this.die.frame(undefined, { fill: 1.1 * k, at: [W / 2, y], tall: (H * 1200 * k) / 1920 }), at0 = held(1);
    // (on a tall frame the die as close as keeps its dimension under the safe area's top and the
    // package's marking below it over the hero's foot, FLOOR (its lines end 3 mm past the middle of the substrate under the die),
    // held as high as that lets it: the package's corners and their names off the frame)
    // (where the package's sides meet the frame's through the hold (9:16), its corner names there stay the board's small
    // print past the creep and the drift (Pcb reads its 1.6 mm print from 40 px), not words cut at the edge)
    const u = this.pcb.part('U1')!, foot = (dr[1] + dr[3] + u[1] + u[3]) / 2 + 3 * SCALE - (dr[1] + dr[3] / 2), z1 = (FLOOR - SAFE.top - 125) / (dr[3] / 2 + foot);
    const crept = 1 + CREEP * (A.deep - 1.6 - (A.die + 0.25)), side = (z: number) => W / 2 - (u[2] / 2) * z;
    const zTall = side(z1 * crept) < 60 && side(z1) > -60 ? Math.min(z1, 40 / (1.6 * SCALE) / crept / OVERSCAN) : z1;
    const at = W > H ? (at0.z > 2.72 ? held(2.72 / at0.z) : at0) : at0.z > zTall ? held(zTall / at0.z, SAFE.top + 125 + (dr[3] / 2) * zTall) : at0, lp = this.die.point(this.lit) ?? [at.x, at.y];
    const onScreen: P = [(lp[0] - at.x) * at.z + W / 2, (lp[1] - at.y) * at.z + H / 2];
    this.lens = [onScreen[0] < W / 2 ? W / 2 + 250 : W / 2 - 250, (H * (onScreen[1] > (H * 900) / 1920 ? 660 : 990)) / 1920];
    // the board whole under the title, its top 180 px under the safe area's, its foot over the caption band (FLOOR)
    const top = SAFE.top + 180, z0 = Math.min((W - 90) / (BOARD[0] * SCALE), (FLOOR - top) / (BOARD[1] * SCALE));
    const open: CamKey = from ? circuitMatch(s, this.pcb.part('U1')!, from) : { t: s, x: AT[0] + (BOARD[0] * SCALE) / 2, y: AT[1] - (top - H / 2) / z0, z: z0 };
    this.cam = new Cam2D([
      open,
      { t: A.mem + 0.8, x: 540, y: 940, z: 1.9 * FIT, move: DUR.camera },
      { t: A.gpu + 0.35, ...this.pcb.frame('U1', { fill: 1, at: sp(820) }), move: DUR.camera },
      { t: A.die + 0.25, ...at, move: 1.3, ease: 'push' },
      { t: A.deep, ...sm, move: 1.6, ease: 'push' },
    ], { creep: CREEP });
  }

  override dispose() { this.ground.dispose(); this.layer.texture.dispose(); }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, cam = this.cam, tf = this.layer.at(f);
    this.ground.render(r, out, { t: f.t, cam, depth: 0.6, light: [W / 2, (H * 900) / 1920, 1100] });
    if (this.layer.stale(this.layer.at(f))) {
      const c = this.layer.ctx, A = this.at, L = this.leave, N = this.names, die = this.die, pcb = this.pcb;
      const away = (t1: number) => 1 - clamp((tf - t1) / 0.3);
      this.layer.clear();
      c.save();
      cam.apply(c, tf);
      const xrayed = tf < L.mem + 0.65;
      pcb.draw(c, tf, { xray: [{ id: 'M2', at: A.mem - 0.1, until: L.mem + 0.3 }] });
      // the life: the memory's bus filling toward the GPU, the signal across the substrate to the die's PHY,
      // then through the memory controller and the L2, landing on the SM as the core is said; the SM lit
      pcb.fill(c, tf, 'b2', A.mem + 0.2, { dur: 1.2, show: xrayed ? ['M2'] : [] });
      circuitSignal(c, this.legs.sub, tf, A.gpu + 0.45, this.opts('circuitSignal', { dur: 0.7, width: 5, on: 'bone' }));
      circuitSignal(c, this.legs.die, tf, A.core - 1.9, this.opts('circuitSignal', { dur: 1.9, width: 6, on: 'bone' }));
      die.light(c, tf, this.lit, A.core - 0.05);
      if (this.ctx.params.loupe === true) die.loupe(c, tf, this.lit, A.core + 0.35, { at: this.lens, r: 200, fill: 0.7, lit: A.core - 0.05, until: L.die });
      // the words, over the drawing: each station's give way as the camera leaves it
      pcb.name(c, tf, 'M2', N[0]!, A.mem, { leader: [-140, -150], size: 48, alpha: away(L.mem) });
      pcb.name(c, tf, 'U1', N[1]!, A.gpu, { at: [0.2, 0.11], size: 48, alpha: away(L.gpu) });
      die.measure(c, tf, A.die + 0.05, { alpha: away(L.die) });
      die.name(c, tf, 'l2', N[2]!, A.die + 0.9, { at: [0.22, 0.5], size: 48, alpha: away(L.die) });
      die.name(c, tf, this.lit, N[3]!, A.core + 0.1, { leader: [this.lens[0] > W / 2 ? -150 : 150, -70], size: 64, accent: true, alpha: away(L.die) });
      // inside the SM: its width, its L1, its tensor cores
      die.measure(c, tf, A.deep - 0.1, { id: this.lit });
      die.name(c, tf, `${this.lit}/l1`, N[4]!, A.deep + 0.2);
      die.name(c, tf, `${this.lit}/tc`, N[5]!, A.deep + 0.5);
      c.restore();
      // the title, on the screen: it gives way as the memory is said
      if (this.title) {
        c.save();
        c.globalAlpha = 1 - EASE.exit(clamp((tf - A.mem + 0.2) / DUR.move));
        if (c.globalAlpha > 0) drawStatement(c, this.title, tf, this.style);
        c.restore();
      }
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, out, cam.smear(f.t, tf));
    return { bloom: 0 };
  }
}
