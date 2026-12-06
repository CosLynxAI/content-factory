// EXAMPLE (a starting point, not a look): A TECHNICAL DRAWING THAT BUILDS ITSELF TO EXPLAIN HOW A THING WORKS: the
// subject built as its own real machine out of many small, precise parts, every one from the params, so ANY subject
// is drawn truthfully, and drawn as a draughtsman's isometric on a sheet. It does three things, each from its params:
// (1) IT DRAWS ITSELF (always, from `build`): the parts from the ground up, each part's lines going down as a pen goes
// (its outline and creases growing from their starts), its tone washing in as they close, the next part a step after;
// a pipe is drawn along its run once both its ends are; then its overall height is dimensioned (`dims`: extension
// lines, a dimension line with its arrowheads, its figure in mm read off the parts) and its labelled parts named on
// leaders drawn out from a dot on each part to a level shoulder and the note. (2) IT WORKS (`moves`, `pipes`): its
// parts slide, turn and spin on their words, beads of what travels run along its pipes and streams, the readout counts
// what the same move piles up. (3) IT COMES APART (`apart`): on its word its groups lift off along the axis with
// weight (a gather, a throw a little past the mark, a settle), the farthest first, the axis drawn as a chain line,
// each group's travel dashed from its seat; and home on `closeWord`, each landing with one small bounce off its seat.
// Without `parts` it draws a gear pair, only to exercise the API.
// THE SHEET (`sheet`, the drawing's medium: pick the one the subject and the film's look live in, never the same one
// beat after beat): 'vellum' (default): pale drafting film, the drawing in ink, the solids the film itself shaded by one
// light from the upper left in a real marker grey, metal parts in their own material, a double border with zone ticks;
// 'blueprint': a cyanotype, white lines on uneven Prussian blue paler where the light stood, the grid it was set out
// on, one fold, the solids in its blues (metal a step lighter, rubber darker); 'slate': chalk on a slate board, its
// wiped clouds of old chalk, the lines and faces broken by the board's tooth. On every sheet the outline is heavy
// (3.4 px; 4 on vellum), creases and seams light, the dimension and leaders thin, and the lit part the channel's accent
// itself. Its title (62 px, heavy), hint and readout stand at the top in the sheet's ink, its labels at 54 px.
// The machine fills the sheet's room, seen from about the azimuth asked and the height that shows it largest: on a
// tall frame under its type down to SAFE.bottom (Instagram's caption covers what is below), left of a column its
// labels read in where that costs it little; on a wide frame the safe area's full height beside its title. A label
// never sits on the machine (one with no free place is left out, said by name), half a line clear of the next. Down to SAFE.bottom: the factory captions the narration in y 1366..1496, and the machine and every label
// stay above it. Its stills: the drawing is down by `build`'s end (default 2.4 s in), its height read, then named 1.5 s after (0.3 s with dims false); sample one
// still mid-build only when the build is the point, and the others with it drawn and working.
// HOW TO BUILD IT (judged on whether a stranger names the thing at a glance and sees it working):
// - The object is the subject's own machine, device, organ or structure at its real proportions. A subject with no
//   body of its own (a rule, a fee, a protocol, a signal) is drawn as the physical thing it really happens in, at the
//   one place its mechanism shows (the meter and its counter wheels, the reader's coil and the card's chip, the lock's
//   pin stacks), never a stack of labelled slabs or plates standing for steps, figures or tokens.
// - 40-70 parts, as a real one is built: a housing has its lid, seam, screws and feet; a shaft its bearings, collars
//   and key; a board its chips, connectors and traces; a tank its flanges, ports and gauge. Every part rests on, sits
//   in or is bolted to another (nothing floats), sized in the thing's own millimetres (the dimension prints them),
//   each with its own shape. Most of them small and gathered where it works, so the eye reads its working density
//   there; never a few big flat slabs carrying the frame: a big panel is split into its real pieces or made `glass`
//   over what it holds. No bench, floor or slab of its own: the drawing stands on the sheet; earth it really grows
//   from or sits in (soil, rock) is a low rim no wider than its own footprint.
//   Each part in its real material: 'steel' shafts, castings, screws and springs, 'chrome' rods and pins, 'brass'
//   fittings, valves and gears, 'copper' coils and wire, 'gold' contacts; 'gunmetal' and 'rubber' only on small parts
//   (a seal, a grip, a foot, a hose); housings, covers and moulded plastic stay the sheet's own (no material).
//   Recipes from the primitives:
//   * a vial, bottle or jar: 'turned' [[0, r], [h * 0.8, r], [h * 0.86, n], [h, n]] (n its neck) with a cap 'cylinder'
//     on it and what it holds inside, a shorter 'turned' or 'cylinder' of its own; a cup or bowl: 'tube' or 'turned'
//   * a chip: a 'box' a few mm high with detail ['pins'] on a board 'box'; a display or window: ['screen']; keys,
//     cells, a comb, wells: ['grid'] (or real keys: a 'box' repeated with a step)
//   * a motor: 'cylinder' ['ribs'] with an end bell 'turned' and its shaft 'cylinder'; a valve: a 'turned' bulge on its
//     pipe with a handwheel 'cylinder' ['spokes']; a gauge or dial: a thin 'cylinder' ['ticks'] in a 'tube' bezel; a
//     knob or screw: 'cylinder' ['knurl']; a fan, rotor or impeller: 'fan'; gears: 'gear' pairs whose tips touch; a
//     spring: 'spring' round its rod; a heat sink: thin 'box' fins repeated with a step
// - Its working, MID-ACTION in the stills after the build: a part partway along its move (a lid halfway down, a
//   plunger half pressed), a rotor spinning, beads of what travels on their way. Give the move 2-4 s (or `back: true`,
//   out and home) so it spans the stills, light the moving part (`lit`), and set "at" inside it. Move it far enough
//   that two stills differ in the picture itself: a slide a fifth of the machine's size or more, a turn of 20 degrees
//   or more. Show the cause meeting what it acts on, both seen and touching, the second answering: a key pressed until
//   its contacts meet, a chain seated on the teeth it drives, a pawl dropping into its ratchet.
// - Label 3-6 parts (<= 18 chars), each one the eye finds apart (a tenth of the machine's width or more), never one
//   hidden inside another; the lit part is labelled.
// - Stand a tall subject up along z: the frame is 9:16. A low, wide one is seen from higher up (30-50 degrees) on its own.
// FOR A ROUND SUBJECT: write every round part as its profile from one end to the other in mm: a shoulder is a step
//   in r at one s ([6, 12], [6, 9]), a curve is several smooth knots ([s, r, 1]: a dome, a bell, a fillet into a
//   flange), a groove or a band is a dip and a rise; never a plain cylinder where the real part steps, swells or necks.
//   Parts that turn on one shaft share its axis and `at` line; a ring round a body is its own 'tube' at the body's
//   radius; a thread or a grip is ['knurl'], a bolt circle ['bolts'], a scale ['ticks']. The working part turns
//   (`spin`) or travels along its axis (`by`): a cap unscrewing, a plunger pressing, a stem lowering, what flows out
//   of it running as a `stream`.
// FOR A SUBJECT OF CONNECTIONS: draw every unit as its real shape with its ports (a short 'cylinder' boss or
//   flange where a run lands), then 3-8 runs, each `from` the part it leaves `to` the part it feeds, with `via` points
//   that follow the structure (along a body, round a corner, down beside a post) so no run crosses the subject's face or
//   stops in the air; main lines thick (r 5-8 mm), feed lines thinner (r 2-4), cables `cable: true` (r 1-2). What the
//   story is about travels: `flow: true` on the runs that carry it, `stream: true` for what crosses open space (a
//   signal, light, ions), a valve or a pump on the line doing its job. Label the units, never a run.
// FOR A SUBJECT THAT COMES APART: give each part that leaves a `group` (parts that leave together share one; parts
//   without one stay), nest what fits inside or around another (a stator in its frame, a rotor in its stator), and give
//   the close word when the story puts it back. Explode it along z when you can: the frame is 9:16.
// also: `extrudeAlong(section, a0, a1, P, axis)` (a prism lying along x or y: a convex section extruded between two ends,
//   for a bar, a plug, a cam lever); `turnSection(section, angle, [cu, cv])` (a section's points turned about a point: a
//   plug, a cam or a key turning about its axis); `faceText(c, m, text, tones, opts)` (text set in a solid's face plane,
//   marked for the legibility check when meant to be read); `frameBox(box, into)` (the Cam2D key that frames a screen
//   box); `gearOutline(r, teeth)` and `prismAlong(F, section, s0, s1, P)` (a gear, a cam or a bracket as a solid along
//   any axis); `R.sheetTones(sheet)`, `R.paintSheet(c, T)` and `R.sheetTooth(c, T)` (a sheet's tones, its ground and
//   slate's chalk break, for anything else drawn on the same sheet); `boxCorners(plan, z0, z1)`, `isoTones(on)` and
//   `slabOf(plan, z, h, P, steps, bevel)` (a box's corners to fit, its tones, a rounded slab: iso.ts's own pieces)
// with: on a tracked surface in footage: drawn into a `planeLayer`, then `drawOnPlane` on `trackAt` (a drawing on a
//   real wall, desk or page); over a face or footage as an element: `--alpha` (no sheet under it); turned to cel:
//   `celObject(c, s, key, (g) => ...)`; the lit part in the channel's accent; the sheet as the cut: `peel(r, f, out,
//   {mode: 'curl', radius: 'page'})`.
// params: { title?: string (<= 5 words: the drawing's name, top left) + titleWord?: string,
//   hint?: string (<= 40 chars: what to watch, e.g. 'turn the crank to lift the load'),
//   sheet?: 'vellum' | 'blueprint' | 'slate' (default 'vellum'),
//   parts: Part[] (the machine, see below), moves?: Move[], pipes?: Pipe[], apart?: Apart,
//   build?: { word?: string | at?: number (0..1 of the scene, default 0), dur?: number (s, default 2.4: 1.6-4) },
//   dims?: boolean (default true: its overall height dimensioned in mm once drawn, until its labels come; false when its units are not mm),
//   focus?: { part: string, word?: string, at?: number (0..1 of the scene) } (a lean of a few percent: the part to watch
//   is shown by its move, its accent and its label, never by a push-in),
//   readout?: { from: number, to: number, unit: string (<= 16 chars), name?: string (<= 20 chars: what it reads,
//   before the figure), word?: string, at?: number, dur?: number } (it counts from -> to over dur: count only what the
//   move piles up, teeth escaped, litres pumped, packets sent; a fixed fact gives from = to, the true figure),
//   labelWord?: string (the labels from it, never before the drawing is down), view?: number (azimuth 35-60, default 45) }
// World: millimetres of the real thing, x and y on the floor, z up; the viewer looks from +x +y, above, so a part at
// larger x + y is nearer.
// Part: { name: string (unique id), label?: string (<= 18 chars: written on its leader), shape: 'box' | 'cylinder' |
//   'tube' | 'cone' | 'turned' | 'sphere' | 'gear' | 'prism' | 'spring' | 'fan', at: [x, y, z] (box: the centre of its
//   bottom face; sphere: its centre; any other: the centre of the end it starts from, on its axis), axis?: 'x' |
//   'y' | 'z' (default z), size?: [w, d, h] (box), r?: number (radius; gear: its tips), length?: number (along the
//   axis), rIn?: number (tube's bore), r1?: number (cone's far radius), profile?: [[s, r], ...] (turned: radius r at
//   s along the axis from at; [s, r, 1] a smooth knot for domes and bells), outline?: [[u, v], ...] (prism: its
//   section across the axis, axis z: (x, y), x: (y, z), y: (x, z), concave allowed: a cam, a key, a bracket),
//   teeth?: number (gear; fan: its blades), coils?: number (spring), tone?: 'lo' (base, feet) | 'mid' (structure) |
//   'hi' (the subject, default), lit?: true (exactly one: the part to watch, in the accent), detail?: ['bolts' |
//   'ribs' | 'seams' | 'spokes' | 'ticks' (a dial's scale and pointer on a round face; a ruler on a box) | 'knurl' |
//   'vents' | 'pins' (a box: a chip's legs) | 'grid' (a box: cells across its top) | 'screen' (a box: a display set
//   into its top)], group?: string (the assembly it comes apart with), out?: [dx, dy, dz] (its group's explode
//   vector), repeat?: { n: number (copies in all, <= 48), step?: [dx, dy, dz] (a row) | around?: [x, y, z] (a ring
//   round this centre) + axis?: axis } (the copies are named name#2, name#3...; a move naming the part moves every
//   copy), material?: 'steel' | 'chrome' | 'brass' | 'copper' | 'gunmetal' | 'rubber' | 'gold' (what it is made of;
//   none: the sheet's own), glass?: true (a casing or vessel drawn as glass over what sits in it; any part but a tube
//   goes glass by itself while another sits inside it; a tube is drawn open, its bore and inner wall seen) }
//   A fan: a hub (rIn) and `teeth` pitched blades out to r, `length` deep along the axis.
// Move: { parts: string[] (move together), by?: [dx, dy, dz] (slide), turn?: number (degrees) + about?: axis +
//   pivot?: [x, y, z] (default the first part's axis and at), spin?: number (turns a second, about each part's own
//   axis: gears, fans, rotors; give meshing gears opposite signs, speeds in their teeth's ratio), word?: string |
//   at?: number (0..1 of the scene, default 0.3), dur?: number (s, default 1), back?: true (goes and returns) |
//   stay?: true (goes once and holds: a key pushed home, a lever thrown); neither: a working stroke, repeating }.
//   Moves compose in the order they start; a spring slid along its own axis compresses, its far end held; a 'ticks'
//   dial turned on its own axis turns its pointer, not its face. A moving part draws its own cues once it is drawn:
//   its dashed ghost where it stood, with an arrow for a slide and an arc round its axis for a turn.
// Pipe: { from: part, to: part, side?: '+x' | '-x' | '+y' | '-y' | '+z' (the side it leaves both by and is routed
//   along: +x and +y pass in front), r?: number, flow?: true (beads of what it carries run along it), cable?: true,
//   stream?: true (no pipe: what travels between the two parts in the open, drawn as accent beads with chevrons running
//   the route), lit?: true, material?: (as a part's), via?: [[x, y, z], ...] (its own route: give one so it follows
//   the structure instead of crossing the subject's face) }
// Apart: { axis?: axis (default z), word?: string | at?: number (default 0.45), closeWord?: string, gap?: number (mm
//   between neighbours, default about a fifth of the assembly) }
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { SAFE, READ_FOOT } from '../engine/spoken';
import { W, H } from '../format';
import { rig as R, iso as K, isNum } from '../engine/graphics';
import { clamp } from '../engine/util';

/** The default: a pinion driving a wheel with a dial on its shaft (only the API). */
const DEFAULT = {
  parts: [
    { name: 'frame', shape: 'box', at: [0, 0, 0], size: [150, 70, 14], tone: 'mid', detail: ['bolts'] },
    { name: 'post', shape: 'cylinder', at: [-40, 0, 14], r: 6, length: 40, tone: 'mid' },
    { name: 'post2', shape: 'cylinder', at: [30, 0, 14], r: 6, length: 40, tone: 'mid' },
    { name: 'pinion', label: 'pinion', shape: 'gear', at: [-40, 0, 54], r: 22, teeth: 12, length: 8, lit: true },
    { name: 'wheel', label: 'wheel', shape: 'gear', at: [30, 0, 54], r: 50, teeth: 28, length: 8, detail: ['spokes'] },
    { name: 'dial', label: 'dial', shape: 'cylinder', at: [30, 0, 66], r: 30, length: 4, detail: ['ticks'] },
  ],
  moves: [
    { parts: ['pinion'], spin: 0.7, at: 0.1 },
    { parts: ['wheel', 'dial'], spin: -0.3, at: 0.1 },
  ],
};

export default class ExampleDrawing extends Scene {
  private layer = new Layer2D();
  private shot!: R.RigShot;
  private read: { from: number; to: number; unit: string; name: string; t0: number; dur: number } | null = null;
  private times = { title: 0, labels: 0 };
  /** Each leaving group, by its first part: its travel is dashed from its seat. */
  private travellers: string[] = [];

  override init() {
    const p = this.ctx.params, s = this.ctx.start, e = this.ctx.end;
    const when = (w: string, share: number) => this.said(w) ?? s + (e - s) * share;
    const r = p.readout;
    if (r && isNum(r.from) && isNum(r.to)) {
      this.read = { from: Number(r.from), to: Number(r.to), unit: String(r.unit ?? '').slice(0, 16), name: String(r.name ?? '').slice(0, 20), t0: when(r.word, Number(r.at ?? 0.3)), dur: Math.max(0.5, Number(r.dur ?? 2)) };
    }
    const sheet: R.Sheet = R.SHEETS.includes(p.sheet) ? p.sheet : 'vellum';
    const type = { title: p.title ? String(p.title) : undefined, hint: p.hint ? String(p.hint).slice(0, 40) : undefined, readout: this.read ? this.readout(1) : undefined };
    const rows = R.typeRows(type), header = R.ROWS[rows - 1]! + 40;
    // (the drawing is the frame: on a tall frame it fills the room under its type to the safe area's foot; on a wide one it
    // stands the safe area's full height beside its title and hint, under the readout at the top right)
    const wide = W > H, left = wide ? Math.max(...R.typeBoxes({ T: R.sheetTones(sheet), title: type.title, hint: type.hint }).map((b) => b[2])) + 48 : undefined;
    const spec = R.readRig(p, DEFAULT, true);
    // (a coming-apart that reads: a gap asked is at least a sixth of the assembly's length along its axis)
    if (spec.apart && Number(spec.apart.gap) > 0) {
      const ai = spec.apart.axis === 'x' ? 0 : spec.apart.axis === 'y' ? 1 : 2, along = new R.IsoRig(spec, { when }).points('rest', false).map((q) => q[ai]!);
      spec.apart.gap = Math.max(Number(spec.apart.gap), (Math.max(...along) - Math.min(...along)) / 6);
    }
    // (on a tall frame an exploded stack along its height is a thin column: seen from 60 degrees up (RigShot), its gaps
    // close, down to a fifteenth of its length (its parts still read apart), until it stands at least 0.62 as wide as it is tall, its parts large)
    if (spec.apart && W <= H) {
      const ai = spec.apart.axis === 'x' ? 0 : spec.apart.axis === 'y' ? 1 : 2, along = new R.IsoRig(spec, { when }).points('rest', false).map((q) => q[ai]!);
      const L = Math.max(...along) - Math.min(...along), az = clamp(Number(p.view ?? 45), 35, 60);
      const aspect = (gap: number) => {
        const [x0, y0, x1, y1] = K.extent(new R.IsoRig({ ...spec, apart: { ...spec.apart!, gap } }, { when }).points('apart', false).map((q) => K.iso(q, { origin: [0, 0], scale: 1, azimuth: az, elevation: 60 })));
        return (x1 - x0) / Math.max(y1 - y0, 1e-6);
      };
      const g0 = Number(spec.apart.gap) > 0 ? Number(spec.apart.gap) : 0.12 * L, gaps = [g0, ...[0.1, 0.08, 0.065].map((f) => f * L).filter((g) => g < g0)];
      spec.apart.gap = gaps.find((g) => aspect(g) >= 0.62) ?? gaps[gaps.length - 1]!;
    }
    this.travellers = [...new Map(spec.parts.filter((part) => part.group).map((part) => [part.group, part.name])).values()];
    const named = [...spec.parts.filter((part) => part.lit && part.label), ...spec.parts.filter((part) => part.label && !part.lit)].slice(0, R.LABELS);
    const labels = new Set(named.map((part) => part.name));
    const dropped = spec.parts.filter((part) => part.label && !labels.has(part.name));
    if (dropped.length) console.warn(`example-drawing: ${dropped.length} label(s) past the ${R.LABELS}-label sheet are cleared (${dropped.slice(0, 3).map((x) => `'${x.name}'`).join(', ')}${dropped.length > 3 ? ', ...' : ''})`);
    spec.parts.forEach((part) => { if (part.label && !labels.has(part.name)) part.label = ''; });
    const f = p.focus && typeof p.focus.part === 'string' ? { part: String(p.focus.part), t: when(p.focus.word, Number(p.focus.at ?? 0.6)) } : null;
    const b = p.build && typeof p.build === 'object' ? p.build : {};
    const build = { t0: b.word ? when(String(b.word), 0) : s + (e - s) * clamp(Number(b.at ?? 0)), dur: clamp(Number(b.dur ?? 2.4), 1.6, 4) };
    this.shot = new R.RigShot(spec, { when, start: s, top: wide ? (type.readout ? R.ROWS[0]! + 30 : SAFE.top + 10) : header, labelTop: header, labelBottom: READ_FOOT - 44, left, bottom: SAFE.bottom, sheet, azimuth: clamp(Number(p.view ?? 45), 35, 60), focus: f, maxZoom: 3.4, build, dims: p.dims !== false });
    // (the labels never before the drawing is down and its height read; on a coming-apart, once it has settled apart;
    // the dimension gives way to them, so a figure and a name never fight for the sheet's margin)
    const drawn = this.shot.drawn + (p.dims !== false ? 1.5 : 0.3), apart = this.shot.rig.times.apart;
    this.times = { title: this.said(p.titleWord) ?? s + 0.1, labels: Math.max(drawn, apart !== null && apart > drawn ? apart + 0.9 : when(p.labelWord, 0)) };
    if (spec.parts.some((part) => part.label)) this.shot.dimUntil = this.times.labels;
  }

  /** The readout at k (0..1) of its count: its name and the figure in finished digits. */
  private readout(k: number) {
    const { from, to, unit, name } = this.read!, v = from + (to - from) * k;
    const dec = Math.abs(to - from) < 10 && Math.round(to) !== to ? 1 : 0;
    return [name, `${v.toFixed(dec)} ${unit}`.trim()].filter(Boolean).join(' · ');
  }

  override dispose() { this.layer.texture.dispose(); }

  /** Each leaving group's travel over the drawing: a dashed line in the sheet's ink from its seat to where it is, a ring on the seat. */
  private travel(c: CanvasRenderingContext2D, tf: number) {
    const a = this.shot.rig.times.apart, rig = this.shot.rig, cam = this.shot.cam;
    if (a === null || tf < a) return;
    c.save();
    c.strokeStyle = this.shot.T.ink; c.globalAlpha = 0.6; c.lineWidth = 1.6; c.setLineDash([10, 7]);
    for (const name of this.travellers) {
      const seat = rig.anchor(name, a - 0.01), now = rig.anchor(name, tf);
      if (!seat || !now) continue;
      const p0 = cam.toScreen(tf, seat), p1 = cam.toScreen(tf, now);
      if (Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) < 30) continue;
      c.beginPath(); c.moveTo(p0[0], p0[1]); c.lineTo(p1[0], p1[1]); c.stroke();
      c.setLineDash([]); c.beginPath(); c.arc(p0[0], p0[1], 5, 0, Math.PI * 2); c.stroke(); c.setLineDash([10, 7]);
    }
    c.restore();
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, p = this.ctx.params;
    if (this.layer.stale(this.layer.at(f))) {
      const tf = this.layer.at(f), c = this.layer.ctx, T = this.shot.T;
      this.layer.clear();
      // the readout: what the same move does, as finished figures (a figure mid-roll reads as a broken glyph)
      let readout: string | undefined, lit = false;
      if (this.read && tf >= this.read.t0) {
        const k = clamp((tf - this.read.t0) / this.read.dur);
        readout = this.readout(k);
        lit = k >= 1;
      }
      R.paintSheet(c, T);
      this.shot.draw(c, tf);
      this.travel(c, tf);
      R.sheetTooth(c, T);
      R.sheetType(c, tf, { T, title: p.title ? String(p.title) : undefined, hint: p.hint ? String(p.hint).slice(0, 40) : undefined, readout, lit, t0: this.times.title });
      this.shot.labels(c, tf, this.times.labels, { bottom: READ_FOOT - 44 });
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, out);
    return { bloom: 0 };
  }
}
