// EXAMPLE (a starting point, not a look): THE HARD CUT THAT CARRIES ONE THING ACROSS. Two ways a cut carries:
// - medium 'meter' (the default): the pinned meter. One meter fixed at the top of the frame, its value set
//   big in heavy type and its bar under it, never moving a pixel while the whole picture under it hard-cuts on each
//   word: each cut a new flat picture of the subject (graphics/objects.ts' FlatScene: its own graded ground, every part a filled
//   shape with a lit face, a shade crescent and its thickness as a darker side, its texture and its copies; its named
//   parts on leaders to dark tags at the frame's sides), a chunky arrow bobbing onto the part the line is about, and
//   at each cut the meter counts to that cut's value and its bar fills to it, each cut's stretch in its own colour.
//   params: { meter?: { from?: number, to?: number (the bar's ends), prefix?: string ('$'), unit?: string
//   (' Billion', ' °C', '% full'), digits?: number, label?: string (what it measures, at most 5 words) },
//   cuts?: Cut[] (2-4; the defaults only exercise the API: draw the subject's own pictures) }
//   Cut: { value: number (the meter at this cut), word?: string (the cut lands on it; the first opens the beat),
//   fill?: '#RRGGBB' (its stretch of the bar), point?: string (the name of the part the arrow points at: the whole hero thing the line is about, never a sliver of it),
//   picture: { ground?: ['#RRGGBB', ...] (top to foot: saturated, deep or vivid, never pale grey), parts: Part[]
//   (back to front, 12-30), specks?: number (dust, cells, stars drifting; at most 12), bokeh?: true } }
//   Part (in board px, 0,0 top left, y down, on a 1080 x 1920 board whatever the frame: the picture lives under the
//   meter, x 0..1080, y 600..1180, fitted into the frame there down to the picture's foot over the caption band, or
//   beside the meter on a wide frame; only its ground runs on down the board under the band): one of
//   rect: [x, y, w, h] (+ round?: px) | circle: [cx, cy, r] | ellipse: [cx, cy, rx, ry] | ring: [cx, cy, r, band] |
//   box: [cx, cy, w, d, h] (a true isometric box, its footprint's centre on the ground, its width, depth and height:
//   a building, a crate, a block; stack two for a setback) | cylinder: [cx, cy, r, h] (a tank, a can, a silo) |
//   poly: [[x, y], ...] | path: string (SVG path data: a coast, a train's side, a dish) | line: [[x, y], ...] (+
//   width: a rail, a cable, a beam, an orbit) | arrow: [[x, y], ...] (+ width: a flow, a signal, a force) | text +
//   at: [x, y] (the words' centre, not their start; words on a sign are fitted inside it) + size (a sign's or a
//   screen's own words); and name?: string, label?: true | string (1-3 words, on a
//   leader; at most 2 a cut, the arrow's part first), fill: '#RRGGBB', finish?: 'matte' | 'metal' | 'glass' | 'glow' | 'liquid', thick?:
//   px (its side face: a board, a coin), pattern?: 'stripes' | 'dots' | 'grid' | 'cells' | 'bricks' |
//   'waves' | 'rings' | 'hatch', repeat?: { n, step: [dx, dy] } | { cols, rows, step: [dx, dy] } | { n, around:
//   [x, y] } (a row of windows, a grid of panels, spokes), rotate?: degrees, move?: [dx, dy] (+ moveWord?, moveFor?:
//   s: a train along its track, a pan dipping), spin?: degrees a second, pulse?: true (a light, a signal), word?:
//   string (it pops up on it).
//   Each cut a different picture of the subject, the thing itself with its real parts (an Earth with its continents,
//   a ship with its hull, deck and mast, a crane with its jib, cab and counterweight), every support drawn
//   (a pan hangs from its beam on its chains), a move or pulse that shows it working, the hero big at the picture's
//   middle, from under the meter to past the caption band, on its own soft shadow over a clean vivid ground (one thing
//   drawn as a flat explainer draws one, never a busy diorama; texture only on its small parts); a solid thing (a building, a tank, a city of towers) stands as boxes and
//   cylinders on an isometric ground, never as flat rects; the meter's value changing at every cut. Every word sits in board x 90..930,
//   y 250..1340 (the factory captions the narration in y 1366..1496): tags stack at the frame's sides, so the parts
//   they name sit in y 600..1150 beside them. Parts that join touch (blades on their hub, a cab on its chassis), and
//   no part's own words sit where a tag stacks. Every cut is caught mid-action: the hero doing its job (a move,
//   spin or pulse on it), never a diagram at rest. The `point` part is the biggest thing in its picture (the phone
//   that receives, the river that splits), the rest small context round it. A pulse ring rings the acting part itself (the answering slot, the
//   lit record), never the empty ground under a box.
//   Its stills: two different cuts, each 1.6-2.4 s after its cut's word, before the next cut's word (the meter
//   counted, the tags on, the arrow on its part, its move or pulse running), so the cuts' words come 2.5 s or more apart.
// - medium 'die' | 'heat': a carried hard cut between two entries. A chip's die drawn as its
// floorplan (the circuits kit: cores, caches, an NPU, a GPU of eight shader cores, PHYs, the I/O and seal rings)
// with one core lit in the accent, and a thermal survey of another chip (the fields kit: isotherms every 2 °C over
// the die's faint floorplan, the band over 90 °C in the accent, a key with its unit, a probe reading the true
// temperature) whose hottest core is the same carrier. A Handoff declared once in the timeline joins them: the
// die's camera dives onto its lit core and leaves with it rising through the cut's spot at the cut's speed,
// pushing in, on EASE.exit (exitKeys); the survey opens with its hot core on that spot, the same size, rising and
// growing at the same rates, and brakes on EASE.enter before it settles on the whole die (entryKeys). Nothing
// else crosses: the hard cut changes the whole picture and the eye rides the core across it. Each side logs what
// it shows at the cut (measureHandoff), and the render pairs the two and reports a miss.
// with: `handoffOf(id, t, probe)` reads a hand-off off any carrier that already moves (a Board's travel, a Cam2D, a tracked
//   point); `exitKeys`, `entryKeys` key a `Cam2D` to leave and enter on it; `heldAt`, `measureHandoff`; `shotSpot(shots, t,
//   world, size)` the same off a 3D `Shots` camera, so a 2D kit hands its subject to a 3D set and back
// params: { medium?: 'meter' (default: the pinned meter over hard cuts) | 'die' | 'heat' (a carried cut between two entries), meter?: { from?: number, to?: number (the bar's ends),
//   prefix?: string, unit?: string, digits?: number, label?: string (at most 5 words) } and cuts?: { value: number, word?: string, fill?: '#RRGGBB', point?: string,
//   picture: { ground?: '#RRGGBB'[], parts: Part[], specks?: number, bokeh?: true } }[] (meter: 2-4 cuts, each a picture of the subject; Part as in this scene's header
//   (src/scenes/example-handoff.ts); with no cuts the sample reservoir (92 to 61 to 23%) is drawn and warned), in?: Handoff (the cut this entry opens on: its carrier opens
//   there), out?: Handoff (the cut it leaves on: its carrier leaves through it), litWord?: string (die: the core
//   lights on it; default 0.5 s in, or lit from the first frame when it opens on a cut), name?: string (die: the
//   core's name, default 'CPU core'), probeWord?: string (heat: the probe reads the core; default once the camera
//   has settled) }
//   One timeline of two entries plays the cut (src/timeline.ts):
//     const h: Handoff = { id: 'die>heat', t: cut('hot'), at: [540, 700], size: 240, v: [0, -1000], zv: 1.2, ratio: 1 };
//     E('die', 'example-handoff', sceneCut(2), h.t, { params: { medium: 'die', out: h } }),
//     E('heat', 'example-handoff', h.t, sceneCut(3), { params: { medium: 'heat', in: h } }),
// Its two chips only exercise the API: carry your story's own object, the one thing both beats show.
// Every word and thing stays above FLOOR (the factory captions the narration in y 1366..1496); only the ground runs on below it.
import type * as THREE from 'three';
import { Scene, type Frame, type SceneCtx } from '../engine/scene';
import { Layer2D, clearRT } from '../engine/gl';
import { SAFE, READ_FOOT } from '../engine/spoken';
import { F, font, layout } from '../engine/type';
import { markCanvas } from '../engine/legible';
import { HEX } from '../engine/palette';
import { clamp, DUR, EASE } from '../engine/util';
import { W, H, K } from '../format';
import { Cam2D, Ground, ChipDie, ContourField, FlatScene, shade, spreadFrom, fieldProbe, circuitScreenRect, type CamKey, type ChipBlock, type FlatPart, type FlatPicture } from '../engine/graphics';
import { exitKeys, entryKeys, measureHandoff, spotOf, type Handoff, type HandoffSide } from '../engine/handoff';
/** This scene's own floor: its words end 24 px over READ_FOOT (the safe area's foot on 9:16, over the caption band). */
const FLOOR = READ_FOOT - 24;

type P = [number, number];
type R = [number, number, number, number];

/** The circuits medium's chip (mm): three big cores across the top, the core the cut carries in the middle. */
const SOC: { size: P; blocks: ChipBlock[]; at: P; scale: number; carrier: string } = {
  size: [15, 19], at: [150, 520], scale: 52, carrier: 'cpu:1',
  blocks: [
    { id: 'cpu', kind: 'core', rect: [0.6, 0.6, 9.3, 3.0], repeat: [3, 1] },
    { id: 'l2', kind: 'sram', rect: [10.2, 0.6, 4.2, 3.0] },
    { id: 'npu', kind: 'npu', rect: [0.6, 3.9, 6.6, 4.4] },
    { id: 'slc', kind: 'sram', rect: [7.5, 3.9, 6.9, 4.4] },
    { id: 'gpu', kind: 'core', rect: [0.6, 8.6, 13.8, 7.2], repeat: [4, 2] },
    { id: 'ddr', kind: 'phy', rect: [0.6, 16.1, 13.8, 1.0] },
    { id: 'isp', kind: 'logic', rect: [0.6, 17.4, 6.6, 1.0] },
    { id: 'pll', kind: 'analog', rect: [7.5, 17.4, 2.0, 1.0] },
    { id: 'pcie', kind: 'phy', rect: [9.8, 17.4, 4.6, 1.0] },
  ],
};

/** The fields medium's chip (mm): four cores in a cluster, one of them under load, a cache, an NPU, a GPU. */
const SURVEY: { size: P; blocks: ChipBlock[]; at: P; scale: number; carrier: string } = {
  size: [16, 20], at: [156, 640], scale: 48, carrier: 'cpu:1',
  blocks: [
    { id: 'cpu', kind: 'core', rect: [0.6, 0.6, 7.4, 7.6], repeat: [2, 2] },
    { id: 'l3', kind: 'sram', rect: [8.3, 0.6, 7.1, 3.6] },
    { id: 'npu', kind: 'npu', rect: [8.3, 4.5, 7.1, 3.7] },
    { id: 'gpu', kind: 'core', rect: [0.6, 8.6, 14.8, 6.4], repeat: [4, 2] },
    { id: 'media', kind: 'logic', rect: [0.6, 15.3, 7.2, 1.4] },
    { id: 'disp', kind: 'logic', rect: [8.1, 15.3, 7.3, 1.4] },
    { id: 'ddr', kind: 'phy', rect: [0.6, 17.0, 14.8, 1.0] },
    { id: 'pll', kind: 'analog', rect: [0.6, 18.3, 2.4, 1.1] },
    { id: 'usb', kind: 'phy', rect: [3.3, 18.3, 12.1, 1.1] },
  ],
};

/** Each block's power over the survey (the heat it puts in, °C at its middle): the loaded core, its neighbours, the rest idling. */
const POWER: Record<string, number> = { 'cpu:1': 47, 'cpu:0': 20, 'cpu:3': 16, 'cpu:2': 12, npu: 9, l3: 4 };

// ---- the pinned meter over hard cuts (medium 'meter') ----

interface Cut { value?: number; word?: string; fill?: string; point?: string | P; picture?: FlatPicture }
interface Meter { from?: number; to?: number; prefix?: string; unit?: string; digits?: number; label?: string }

/** The defaults only exercise the API: a city's water, a reservoir drawn down over three summers. */
const METER: Meter = { from: 0, to: 100, unit: '% full', label: 'the reservoir' };
/**
 * The basin every default cut draws, one thing drawn flat: a single isometric block of land floating at the
 * picture's middle on its own soft shadow, its water a diamond on the block's top shrinking to `k` of it, the dry bed
 * bared round it; the ground the film's own (src/look.ts), nothing else in the frame but what the line is about.
 */
const basin = (k: number, sky: string[], shadow: string, named: string[], extra: FlatPart[]): FlatPicture => {
  const dia = (s: number): [number, number][] => [[540 - 433 * s, 900], [540, 900 + 250 * s], [540 + 433 * s, 900], [540, 900 - 250 * s]];
  return {
    ground: sky, specks: { n: 8, color: '#FFFFFF', size: 5 },
    parts: ([
      { name: 'shadow', ellipse: [550, 1160, 480, 130], fill: shadow, finish: 'flat' },
      { name: 'basin', box: [540, 1020, 500, 500, 120], fill: '#2FA36B' },
      { name: 'mud', label: 'dry bed', poly: dia(0.84), fill: '#9C7650', finish: 'flat' },
      { name: 'water', label: 'reservoir', poly: dia(k), fill: '#2B7BD6', finish: 'liquid', pattern: 'waves', step: 26 },
      { name: 'intake', label: 'intake tower', cylinder: [640, 930, 26, 150], fill: '#E9EEF4' },
      ...extra,
    ] as FlatPart[]).map((p) => (p.label && !named.includes(String(p.name)) ? { ...p, label: false } : p)),
  };
};
const CUTS: Cut[] = [
  { value: 92, picture: basin(0.8, [HEX.ink2, HEX.ink], HEX.ink, ['water'], []), point: 'water' },
  { value: 61, word: 'summer', picture: basin(0.58, [HEX.blood, HEX.ink], HEX.ink, ['heat'], [
    { name: 'sun', circle: [860, 690, 80], fill: '#FFD23F', finish: 'glow', pulse: true },
    { name: 'heat', label: 'evaporation', arrow: [[440, 880], [440, 720]], width: 16, fill: '#E6F4FF', repeat: { n: 3, step: [90, 0] }, move: [0, -40], moveFor: 3 },
  ]), point: 'sun' },
  { value: 23, word: 'third', picture: basin(0.3, [HEX.ink, HEX.graphite], HEX.ink, ['mud', 'boat'], [
    { name: 'boat', label: 'stranded boat', path: 'M 250 875 L 370 875 L 348 908 L 272 908 Z', fill: '#E8618C', thick: 10, rotate: -12 },
  ]), point: 'mud' },
];
// (a cut's ground and its bar's fill when it gives none: the film's palette, never a stock gradient)
const GROUNDS: string[][] = [[HEX.ink2, HEX.ink], [HEX.blood, HEX.ink], [HEX.ink, HEX.graphite], [HEX.ink, HEX.ink2]];
const FILLS = [HEX.signal, HEX.ember, HEX.acid, HEX.bone];
/** The most parts a cut names on leaders. */
const LABELS = 2;
/** Where each cut's picture is drawn on its 1080 x 1920 board: under the meter, down to the board's row on the picture's foot (its ground runs on). */
const PICTURE: R = [0, 600, 1080, 1180];
/**
 * The meter's place in the frame and the board's picture in it: on a tall frame the meter across the top (its value's
 * middle `x`, its top `y`, its value `w` wide at most) over the picture, fitted to the frame's width; on a wide
 * one the meter in a column at the left, middle high over the captions, and the picture beside it (the board's
 * reading part, y 600..1180, fitted between the frame's top and the picture's foot over the caption band; only the
 * ground runs on past them).
 * `zone` is the meter's: the picture's things never reach under it (y over it, or x left of it on a wide frame).
 */
const WIDE = W > H, COL = W * 0.36;
const METER_AT = WIDE ? { x: (SAFE.left + COL) / 2, y: (SAFE.top + READ_FOOT) / 2 - 176 * K, w: COL - SAFE.left - 40 } : { x: W / 2, y: SAFE.top, w: 840 * K };
const PIC = (() => {
  // (the board's reading part, y 600..1180 between the meter and the picture's foot, fitted between the frame's)
  const [rx, ry, rw, rh] = WIDE ? [COL, SAFE.top, W - COL, FLOOR - SAFE.top] : [0, SAFE.top + 350 * K, W, FLOOR - SAFE.top - 350 * K];
  const sc = Math.min(rw / 1080, rh / 580);
  return { s: sc, x: rx + (rw - 1080 * sc) / 2, y: ry + rh / 2 - 890 * sc, zone: WIDE ? COL + 20 : SAFE.top + 340 * K };
})();
/** The whole frame, overscanned, as a box of the board's px under PIC's fit (x0, y0, x1, y1): the ground is drawn over it. */
const FRAME_ON_BOARD: R = [(-40 - PIC.x) / PIC.s, (-60 - PIC.y) / PIC.s, (W + 40 - PIC.x) / PIC.s, (H + 60 - PIC.y) / PIC.s];
// The meter's arrow's ways in, as the unit step from its tip back to its tail: from the upper left, the upper right,
// level from the left, level from the right; and the turn that lays its downward drawing along each.
const BACK: P[] = [[-Math.SQRT1_2, -Math.SQRT1_2], [Math.SQRT1_2, -Math.SQRT1_2], [-1, 0], [1, 0]];
const TURN = [-Math.PI / 4, Math.PI / 4, -Math.PI / 2, Math.PI / 2];

/** '#rrggbb' lightness 0..1 (its luma). */
const lightness = (hex: string) => { const n = parseInt(/^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : '444444', 16); return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };

/**
 * The pinned meter's beat: a meter fixed at the top (its value set big, its bar under it) that steps at each hard cut
 * while the whole picture under it changes, each cut its own flat picture of the subject (graphics/objects.ts' FlatScene).
 */
class PinnedMeter {
  private layer = new Layer2D();
  private meter: Meter;
  private cuts: { c: Cut; t: number; ground: string; fill: string; pic: FlatScene; bare: FlatScene; target: { at: P; box: [number, number, number, number]; reach?: (number | null)[] } | null; arrowAt?: { d: number; off: number }; hero?: string }[] = [];
  private size = 116;

  constructor(private ctx: SceneCtx, said: (w?: string) => number | undefined) {
    const P = ctx.params, s = ctx.start, span = ctx.end - s;
    const own = Array.isArray(P.cuts) && P.cuts.length;
    if (!own) console.warn('example-handoff: no cuts: drawing the sample reservoir (92 to 61 to 23% full); give meter and cuts for the subject itself');
    this.meter = { ...(own ? {} : METER), ...((P.meter as Meter) ?? {}) };
    const list = ((own ? P.cuts : CUTS) as Cut[]).filter((c) => c && typeof c === 'object').slice(0, 5);
    // each cut on its word (the first opens the beat), never under 1.2 s after the one before
    const times: number[] = [];
    list.forEach((c, i) => times.push(i === 0 ? s : Math.max(times[i - 1]! + 1.2, said(c.word) ?? s + (span * i) / list.length)));
    this.cuts = list.map((c, i) => {
      const t = times[i]!, pic0 = c.picture && typeof c.picture === 'object' ? c.picture : {};
      const ground = pic0.ground ?? GROUNDS[i % GROUNDS.length]!;
      // (at most LABELS tags a cut, the part the arrow lands on first: one thing named, never a column of leaders)
      const parts = (Array.isArray(pic0.parts) ? pic0.parts : []).filter((p) => p && typeof p === 'object'), aim = typeof c.point === 'string' ? c.point.toLowerCase() : '';
      const tagged = parts.filter((p) => p.label), keep = new Set(tagged.filter((p) => String(p.name ?? '').toLowerCase() === aim).slice(0, 1));
      for (const p of tagged) if (keep.size < LABELS) keep.add(p);
      const pic = new FlatScene({ ...pic0, ground, specks: Math.min(12, Number(pic0.specks) || 0), parts: parts.map((p) => (p.label && !keep.has(p) ? { ...p, label: false } : p)) }, { said, start: t, end: times[i + 1] ?? ctx.end, frame: PICTURE, seed: 3 + i * 5 });
      // the arrow at the part the line is about (a part's name, or a point on the picture's sheet): its place and box
      const named = typeof c.point === 'string' ? pic.anchor(c.point) : null;
      const sheet = !named && Array.isArray(c.point) && c.point.length === 2 && c.point.every(Number.isFinite) ? pic.toScreen(c.point as P) : null;
      // (it aims at the top third of what of the part shows, where the gold's points, and stops short of the part's
      // own outline on its way in: from the upper left, the upper right, or level from either side)
      const aimAt: P | null = named ? pic.seen(String(c.point)) ?? named.at : null;
      const target = named ? { at: aimAt!, box: named.box, reach: BACK.map((u) => pic.reach(String(c.point), u, aimAt!)) } : sheet ? { at: sheet, box: [sheet[0], sheet[1], sheet[0], sheet[1]] as [number, number, number, number] } : null;
      const top = Array.isArray(ground) ? String(ground[0]) : String(ground);
      // (its ground alone, drawn over the meter's zone: nothing of the picture reaches up under the meter)
      const bare = new FlatScene({ ground, parts: [] }, { said, start: t, end: times[i + 1] ?? ctx.end, frame: PICTURE, seed: 3 + i * 5 });
      return { c, t, bare, ground: /^#[0-9a-f]{6}$/i.test(top) ? top : HEX.ink, fill: /^#[0-9a-f]{6}$/i.test(String(c.fill)) ? c.fill! : FILLS[i % FILLS.length]!, pic, target, ...(named ? { hero: String(c.point) } : {}) };
    });
    // the meter's value at its largest width, set to fit the stage
    const widest = Math.max(...this.cuts.map((q) => layout(this.valueText(Number(q.c.value) || 0), F.grotesk(112.5, 900), 116).width), 1);
    this.size = Math.min(116 * K, (116 * METER_AT.w) / widest);
  }

  private valueText(v: number) {
    // (its digits: the meter's, else as many as its cuts' values have, so a count lands on the value exactly)
    const m = this.meter, d = Number.isFinite(m.digits) ? Number(m.digits) : Math.max(0, ...this.cuts.map((q) => (String(q.c.value ?? '').split('.')[1] ?? '').length));
    // (one of a counted unit is singular: "1 cycle", never "1 cycles")
    const unit = Math.abs(v) === 1 && /^ [a-z]+s$/i.test(m.unit ?? '') ? m.unit!.slice(0, -1) : m.unit ?? '';
    return `${m.prefix ?? ''}${v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}${unit}`;
  }

  dispose() { this.layer.texture.dispose(); }

  render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, tf = this.layer.at(f);
    if (this.layer.stale(tf)) {
      const c = this.layer.ctx, cuts = this.cuts;
      this.layer.clear();
      let i = 0;
      while (i + 1 < cuts.length && tf >= cuts[i + 1]!.t) i++;
      const q = cuts[i];
      if (q) {
        const next = cuts[i + 1]?.t ?? this.ctx.end, life = clamp((tf - q.t) / Math.max(0.5, next - q.t));
        // the picture: its ground over the whole frame, a slow push the whole cut (4%), its named parts on leaders
        // (the picture is drawn on its board, fitted into the frame: PIC, nothing on 9:16)
        const push = 1 + 0.04 * EASE.dolly(life), cx = 540, cy = 1220, G = FRAME_ON_BOARD, zone = (PIC.zone - (WIDE ? PIC.x : PIC.y)) / PIC.s;
        c.save();
        c.translate(PIC.x, PIC.y); c.scale(PIC.s, PIC.s);
        c.save();
        c.translate(cx, cy); c.scale(push, push); c.translate(-cx, -cy);
        q.pic.draw(c, tf, G);
        c.beginPath();
        if (WIDE) c.rect(G[0], G[1], (zone - cx) / push + cx - G[0], G[3] - G[1]);
        else c.rect(-40, -60, 1160, (zone - cy) / push + cy + 60);
        c.clip();
        q.bare.draw(c, tf, G);
        c.restore();
        // the pointer: a chunky 3D arrow in the open space off the part's upper corner, aimed in at it
        // along the diagonal, its tip short of the part (never stamped on it), bobbing along its own line
        if (q.target) {
          const pa = EASE.pop(clamp((tf - q.t - 0.5) / 0.4));
          if (pa > 0) {
            const sp = (p: P): P => [(p[0] - cx) * push + cx, (p[1] - cy) * push + cy];
            // (riding the part's own move: a crane's spreader travelling, a train along its track)
            const mv = q.hero ? q.pic.shift(q.hero, tf) : [0, 0], at0 = sp(q.target.at), at: P = [at0[0] + mv[0] * push, at0[1] + mv[1] * push];
            const b0: P = [sp([q.target.box[0], q.target.box[1]])[0] + mv[0] * push, sp([q.target.box[0], q.target.box[1]])[1] + mv[1] * push], b1: P = [sp([q.target.box[2], q.target.box[3]])[0] + mv[0] * push, sp([q.target.box[2], q.target.box[3]])[1] + mv[1] * push];
            // (in the open: from the upper left, as the gold's, or the upper right, standing off the part until no
            // tag or thing of the picture is under it; the clearest place nearest the part, kept for the whole cut)
            const S = 1.15, L = 170 * S;
            const tipOf = (d: number, off: number): P => {
              // (back along its way in to where it leaves the part's own outline (else its box), then a gap; the
              // whole arrow kept in the frame under the meter)
              const u = BACK[d]!, rc = q.target!.reach?.[d];
              const edge = Math.min(...[u[0] < 0 ? (at[0] - b0[0]) / -u[0] : u[0] > 0 ? (b1[0] - at[0]) / u[0] : Infinity, u[1] < 0 ? (at[1] - b0[1]) / -u[1] : Infinity]);
              const out = (rc != null ? rc * push : edge) + 22 + off;
              return [clamp(at[0] + u[0] * out, 40 - Math.min(0, u[0] * L), 1040 - Math.max(0, u[0] * L)), clamp(at[1] + u[1] * out, 620 - u[1] * L, PICTURE[3])];
            };
            // (how far the frame pushed a tip off its line to the part: an arrow so pushed points at nothing)
            const offLine = (d: number, off: number) => { const t = tipOf(d, off), u = BACK[d]!; return Math.abs((t[0] - at[0]) * u[1] - (t[1] - at[1]) * u[0]); };
            const scr = (g: number[]) => { const a0 = sp([g[0]!, g[1]!]), a1 = sp([g[2]!, g[3]!]); return [a0[0], a0[1], a1[0], a1[1]]; };
            const tags = [...q.pic.tagBoxes, ...q.pic.wordBoxes.map(scr)], things = q.pic.thingBoxes.map(scr);
            const inside = (p: P, g: number[], m: number) => p[0] > g[0]! - m && p[0] < g[2]! + m && p[1] > g[1]! - m && p[1] < g[3]! + m;
            const cost = (d: number, off: number) => {
              const t = tipOf(d, off + 20), u = BACK[d]!;
              // (the gold's upper left first, level ways in last)
              let n = off / 60 + [0, 0.5, 1, 1.5][d]! + (offLine(d, off + 20) > 8 ? 100 : 0);
              for (let k = 0; k <= 6; k++) {
                const p: P = [t[0] + u[0] * (L * k) / 6, t[1] + u[1] * (L * k) / 6];
                n += tags.filter((g) => inside(p, g, 40)).length * 3 + things.filter((g) => inside(p, g, 20)).length;
              }
              return n;
            };
            q.arrowAt ??= BACK.flatMap((_, d) => [0, 40, 80, 120, 160].map((off) => ({ d, off, n: cost(d, off) }))).reduce((a, b) => (b.n < a.n ? b : a));
            const d = q.arrowAt.d, tip = tipOf(d, q.arrowAt.off + 10 * (1 + Math.sin((tf - q.t) * 5)));
            const arrow = new Path2D('M 0 0 L -70 -70 L -36 -70 L -36 -170 L 36 -170 L 36 -70 L 70 -70 Z');
            for (const [dx, dy, col] of [[7, 14, '#4FB8CC'], [0, 0, '#E4F7FF']] as const) {
              c.save(); c.translate(tip[0] + dx, tip[1] + dy); c.rotate(TURN[d]!); c.scale(S * pa, S * pa);
              c.fillStyle = col; c.fill(arrow);
              c.restore();
            }
          }
        }
        // (the tags over the arrow: a pointer never hides a name)
        q.pic.labels(c, tf, q.t + 0.35, 1, q.hero);
        c.restore();
        // the meter, pinned: it never moves a pixel at a cut; its value counts to this cut's over 0.7 s, its bar
        // fills to it, each cut's stretch in its own colour; its type dark on a pale ground, white on a deep one
        // (a percentage's bar is the whole 0-100, so 93% reads as 93% of it)
        const m = this.meter, pct = /%/.test(m.unit ?? '');
        const lo = pct ? 0 : Number.isFinite(m.from) ? Number(m.from) : 0, hi = pct ? 100 : Number.isFinite(m.to) && m.to !== lo ? Number(m.to) : Math.max(lo + 1, ...cuts.map((x) => Number(x.c.value) || 0));
        const prev = i ? Number(cuts[i - 1]!.c.value) || 0 : lo, now = Number(q.c.value) || 0, kv = EASE.enter(clamp((tf - q.t - 0.1) / 0.7)), v = prev + (now - prev) * kv;
        const val = this.valueText(v), pale = lightness(q.ground) > 0.62, ink = pale ? '#16123A' : '#FFFFFF', inkRGB: [number, number, number] = pale ? [0.08, 0.07, 0.22] : [1, 1, 1];
        const face = F.grotesk(112.5, 900);
        // (on a wide frame the picture is beside the meter: its type on the picture's ground, which its top colour stands for)
        const { x: mx, y: my } = METER_AT, vy = my + 130 * K;
        c.save();
        c.font = font(face, this.size); c.textAlign = 'center'; c.textBaseline = 'alphabetic';
        if (!pale) { c.fillStyle = 'rgba(20,8,40,0.35)'; c.fillText(val, mx + 3 * K, vy + 4 * K); }
        c.fillStyle = ink; c.fillText(val, mx, vy);
        const vw = layout(val, face, this.size).width;
        markCanvas(c, { text: val, box: [mx - vw / 2, vy - this.size * 0.74, mx + vw / 2, vy + this.size * 0.05], color: inkRGB, family: face, kind: 'label', size: this.size });
        const tw = Math.min(780 * K, METER_AT.w), [tx0, ty0, th] = [mx - tw / 2, my + 170 * K, 66 * K], share = (x: number) => clamp((x - lo) / (hi - lo));
        c.fillStyle = shade(q.ground, 0.45); c.beginPath(); c.roundRect(tx0 - 8 * K, ty0 - 8 * K, tw + 16 * K, th + 16 * K, 14 * K); c.fill();
        c.fillStyle = '#12124A'; c.beginPath(); c.roundRect(tx0, ty0, tw, th, 8 * K); c.fill();
        c.save(); c.beginPath(); c.roundRect(tx0, ty0, tw, th, 8 * K); c.clip();
        const vals = cuts.slice(0, i + 1).map((x) => Number(x.c.value) || 0);
        // each cut that rose past the bar's reach adds its stretch in its own colour (the last filling as the value
        // counts); a fall drains the bar to the value, the colours kept, what it held a pale ghost past it
        const a1 = share(v);
        let reach = lo, held = lo;
        for (let j = 0; j <= i; j++) {
          const vj = j === i ? v : vals[j]!, s0 = share(reach), s1 = Math.min(share(vj), a1);
          if (s1 > s0) { c.fillStyle = cuts[j]!.fill; c.fillRect(tx0 + tw * s0, ty0, tw * (s1 - s0), th); }
          reach = Math.max(reach, vj);
          if (j < i) held = Math.max(held, vj);
        }
        if (share(held) > a1) { c.fillStyle = 'rgba(255,255,255,0.22)'; c.fillRect(tx0 + tw * a1, ty0, tw * (share(held) - a1), th); }
        c.restore();
        if (m.label) {
          const lf = F.grotesk(100, 700), text = String(m.label).slice(0, 32);
          const ly = my + 298 * K;
          c.font = font(lf, 40 * K); c.fillStyle = ink; c.globalAlpha = 0.92; c.fillText(text, mx, ly); c.globalAlpha = 1;
          const lw = layout(text, lf, 40 * K).width;
          markCanvas(c, { text, box: [mx - lw / 2, ly - 30 * K, mx + lw / 2, ly + 8 * K], color: inkRGB, family: lf, kind: 'label', size: 40 * K });
        }
        c.restore();
      }
      this.layer.upload();
    }
    // (the frame starts clean: nothing drawn before it can show through where the layer is clear)
    clearRT(r, out, [0, 0, 0]);
    this.ctx.comp.draw(r, this.layer.texture, out);
  }
}

/** A hand-off from params, or null (none given). */
const handoffParam = (x: unknown): Handoff | null => (x && typeof x === 'object' ? (x as Handoff) : null);

export default class ExampleHandoff extends Scene {
  private heat = this.ctx.params.medium === 'heat';
  /** The pinned meter's beat (medium 'meter', the default), or null on a die or heat side of a carried cut. */
  private pinned: PinnedMeter | null = null;
  private ground = new Ground({ kind: 'black' });
  /** The medium, drawn through the camera (smeared with it). */
  private layer = new Layer2D();
  /** The survey's key, fixed on screen. */
  private hud: Layer2D | null = this.heat ? new Layer2D() : null;
  private die!: ChipDie;
  private field: ContourField | null = null;
  private cam!: Cam2D;
  private carrier: R = [0, 0, 0, 0];
  /** When the core lights (die) or the probe reads (heat), when the core is named and the key lands, and when this beat's words give way. */
  private at = { lit: 0, name: 0, key: 0, leave: Infinity };

  override init() {
    if (this.ctx.params.medium !== 'die' && !this.heat) { this.pinned = new PinnedMeter(this.ctx, (w) => this.said(w)); return; }
    const P = this.ctx.params, s = this.ctx.start, chip = this.heat ? SURVEY : SOC;
    const hin = handoffParam(P.in), hout = handoffParam(P.out);
    this.die = new ChipDie({ size: chip.size, blocks: chip.blocks, at: chip.at, scale: chip.scale, seed: this.heat ? 7 : 3, straps: !this.heat });
    this.carrier = this.die.block(chip.carrier)!;
    if (this.heat) {
      // the survey: every block idles warm, the loaded core runs hot, the heat spreading out of each (sigma 38 px)
      // under a broad rise centred on the core cluster; it holds still, so the hot core is the same shape at the cut
      const ids = chip.blocks.flatMap((b) => (b.repeat ? Array.from({ length: b.repeat[0] * b.repeat[1] }, (_, i) => `${b.id}:${i}`) : [b.id]));
      const src = ids.map((id) => ({ r: this.die.block(id)!, p: POWER[id] ?? (id.startsWith('gpu') ? 6 : 2.5) }));
      const [dx, dy, dw, dh] = this.die.rect, core: R = [dx + 14, dy + 14, dw - 28, dh - 28];
      this.field = new ContourField({
        rect: core, cell: 7, levels: { from: 40, to: 110, step: 2 }, hot: 90, still: true, clip: core,
        f: (x, y) => {
          let v = 44 + 9 * Math.exp(-((x - 400) ** 2 + (y - 820) ** 2) / (2 * 420 ** 2));
          for (const q of src) {
            // (a source too far to reach this point adds nothing)
            if (x < q.r[0] - 120 || x > q.r[0] + q.r[2] + 120 || y < q.r[1] - 120 || y > q.r[1] + q.r[3] + 120) continue;
            v += q.p * spreadFrom(q.r, 38, x, y);
          }
          return v;
        },
      });
    }
    // the carrier on its sheet: the lit core's rect (die), the hot band round the loaded core (heat), by height
    const mid: P = [this.carrier[0] + this.carrier[2] / 2, this.carrier[1] + this.carrier[3] / 2];
    const sheetSpot = (t: number) => (this.field ? spotOf(this.field.anchor(t, null, { at: mid }), 'height') : spotOf(this.carrier));
    const probe = (t: number) => (this.field ? this.field.anchor(t, this.cam, { at: mid }) : circuitScreenRect(this.cam, t, this.carrier));
    // the camera: the whole die (under the key on the survey), or opening on the carrier where the cut before
    // left it; then, before a cut out, a dive that leaves with the carrier through the next cut's spot
    // (the die centred in the room under the meter's scale (or from the safe top beside it on a wide frame) down to the
    // picture's foot, over the caption band, 85% of its height: its sides may run off the frame, never its foot into the band)
    const roomTop = WIDE ? SAFE.top : METER_AT.y + 140 * K;
    const home: CamKey = { t: s, ...this.die.frame(undefined, { fill: this.heat ? 1.2 : 1.06, at: [W / 2, (roomTop + FLOOR) / 2], tall: 0.85 * (FLOOR - roomTop) }) };
    const keys: CamKey[] = [];
    if (hin) {
      // (it settles on the whole die only when the next cut leaves it time to: else it carries on from the settle)
      const spot = sheetSpot(hin.t)!, settle = 0.6, roomy = !hout || hout.t - 0.33 - 0.6 > hin.t + settle + DUR.camera;
      keys.push(...entryKeys(hin, spot.at, hin.size / spot.size, roomy ? { x: home.x, y: home.y, z: home.z } : null, { settle }));
    } else keys.push(home);
    // the words land as the camera settles (the key, the probe, the core's name), or on their word
    const settled = keys[keys.length - 1]!.t;
    this.at.key = hin ? settled - 0.3 : s + 0.15;
    this.at.lit = this.heat ? this.said(P.probeWord) ?? Math.max(settled + 0.1, s + 0.6) : hin ? s - 1 : this.said(P.litWord) ?? s + 0.5;
    this.at.name = hin ? settled + 0.2 : this.at.lit + 0.15;
    if (hout) {
      const spot = sheetSpot(hout.t)!, [A, B] = exitKeys(hout, spot.at, hout.size / spot.size);
      // (the dive starts once this beat has landed and its core is named, and gives its words 0.1 s to leave first)
      const from = Math.max(settled + 0.3, this.at.name + 0.6, A!.t - 1.1);
      if (from < A!.t - 0.2) A!.move = A!.t - from;
      keys.push(A!, B!);
      this.at.leave = Math.min(from, A!.t) - 0.1;
    }
    this.cam = new Cam2D(keys, { creep: 0.012 });
    // each side of a cut logs what it shows of its carrier there (the render pairs the two and reports a miss)
    for (const [h, side] of [[hin, 'in'], [hout, 'out']] as [Handoff | null, HandoffSide][]) if (h) measureHandoff(h, side, probe, this.field ? { by: 'height' } : {});
  }

  override dispose() { this.ground.dispose(); this.layer.texture.dispose(); this.hud?.texture.dispose(); this.pinned?.dispose(); }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    if (this.pinned) return this.pinned.render(f, out);
    const r = this.ctx.renderer, cam = this.cam, tf = this.layer.at(f), A = this.at;
    const away = 1 - clamp((tf - A.leave) / 0.25);
    this.ground.render(r, out, { t: f.t, cam, depth: this.heat ? 0.7 : 0.6, light: [W / 2, (H * 860) / 1920, 1150] });
    if (this.layer.stale(this.layer.at(f))) {
      const c = this.layer.ctx, die = this.die, k = SOC.carrier;
      this.layer.clear();
      c.save();
      cam.apply(c, tf);
      if (this.field) {
        // the survey: the floorplan faint under the bands and isotherms, their values laddered up out of the hot
        // core, the probe on its peak reading the true temperature
        die.draw(c, tf, { alpha: 0.42, sheen: 0 });
        const pk = this.field.peak(tf);
        this.field.draw(c, tf, { on: 'ink', labels: { at: A.lit + 0.35, format: (v) => `${v}°`, ladder: [pk.x, pk.y, 40], wordsAbove: READ_FOOT - 12 } });
        if (away > 0) {
          c.globalAlpha = away;
          fieldProbe(c, [pk.x, pk.y], [pk.x + 150, pk.y - 120], `${Math.round(this.field.probe(pk.x, pk.y, tf))} °C`, tf, A.lit, { on: 'ink', size: 44 });
          c.globalAlpha = 1;
        }
      } else {
        // the die: its floorplan, the carried core lit in the accent and named, the name giving way before the dive
        die.draw(c, tf);
        die.light(c, tf, k, A.lit);
        die.name(c, tf, k, String(this.ctx.params.name ?? 'CPU core'), A.name, { leader: [150, -110], size: 48, accent: true, alpha: away });
      }
      c.restore();
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, out, cam.smear(f.t, tf));
    if (this.hud && this.field) {
      if (this.hud.stale(this.hud.at(f))) {
        this.hud.clear();
        this.field.drawKey(this.hud.ctx, tf, { x: SAFE.left + 20, y: SAFE.top + 40, w: SAFE.right - SAFE.left - 40, unit: '°C', on: 'ink', t0: A.key });
        this.hud.upload();
      }
      this.ctx.comp.draw(r, this.hud.texture, out);
    }
  }
}
