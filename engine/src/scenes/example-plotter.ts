// EXAMPLE (a starting point, not a look): THE SUBJECT PLOTTED ON A DARK CONSTRUCTION SHEET BY A HOT PEN, P(doom)'s
// unicorn plate (open.ts: the TikZ sheet, ported for any subject). Black graph paper with tooth, its help lines revealed
// from the origin as the spark strikes, the paper warming round the pen; the axes
// shoot out of the spark at the drawing's origin, the hero's centre, right across the field with their ticks and
// numbers (broken under every name), construction rays racing with them, a big protractor round the hero, its every
// 30th degree figured, its rings r = 1, r = 2 in the axes' steps. The title is lettered by
// the pen in single-stroke Hershey capitals (one even weight, one cap height), white-hot at the nib and cooling through the accent to bone; a mono
// prompt types over it and the TikZ listing under it, each line lighting up as its primitive is plotted, beside the
// drawing's title block, lettered in the same capitals. The whole drawing is laid out at once in faint construction line (by 1.5 s: a drafter's
// underdrawing, so the sheet stands whole from the first still). Then the pen inks it, part by part on its words:
// each part's construction set out ahead of the pen (its dashed box, a circle's centre cross, the compass swept
// round the hero as a protractor), its line drawn by the pen (a hot head, a cooling trail, sparks sputtering off
// it), its name lettered by the pen on a short leader in a clear slot, a dimension ruled across it; the hero in the
// accent, hatched as a section; then the pen rides `flow` (what the mechanism moves: the water, the current, the
// signal) and pulses keep running along it, so every still catches the pen mid-stroke on the working mechanism
// (with no flow, the pen goes back over the hero, inking it again: never parked). A drawing too tall for the words'
// band stands in the middle of the sheet below the head.
// Its stills: one with the pen mid-way through the parts (about 40% in: the hero inked, the rest still faint), one
// with the flow running (its word + 1.6 s, the labels and notes set). Every shape is the subject's own part in true
// proportion: never boxes standing for steps, never a chart for the thing, never a plain box or an icon standing for
// a part: each drawn to its real outline with the features that tell it apart (its slot, its coil, its teeth), and
// what repeats in it (cells, bars, keys, rungs) drawn as its rows.
// params: { title: string (at most 6 words: lettered across the top by the pen), titleWord?: string,
//   emphasis?: string[] (words of the title that stay in the accent),
//   kicker?: string (the request typed over it in mono as the sheet's prompt line: 'Plot a bike's gears.', at most
//     38 chars, no quote marks: the sheet sets it as % prompt: "..."),
//   parts: { one shape of: rect?: [x, y, w, h] (x, y its lower-left corner; round?: r rounds its corners: a phone,
//       a card, a chip's package, a tank) | circle?: [cx, cy, r] | ellipse?: [cx, cy, rx, ry] | arc?: [cx, cy, r,
//       fromDeg, toDeg] | gear?: [cx, cy, r, teeth] (a cog, its real tooth count) | coil?: [x0, y0, x1, y1, turns,
//       r] (a spring, a screw's thread, a winding: its loops from one end to the other) | pts?: [x, y][] (an
//       outline, a route, a wire; closed?: true to close it; smooth?: true draws a smooth curve through the points:
//       whatever curves (a blade, a finger, a hull, a cam, a key's bow) is a smooth outline, never a polygon),
//     in the sheet's units: x 0..100 across, y up from 0 (square units; as tall as the subject is: 0..140 for a
//     tall one); the parts are fitted to the sheet whole, in true proportion (the sheet is tall: a chain of stages
//     stands down it, not in a row across it, or the drawing is a thin band),
//     label?: string (at most 3 words, lettered by the pen beside it), word?: string (plotted as it is said),
//     hero?: boolean (the one part the line turns on: in the accent, hatched as a section, the compass round it),
//     dash?: boolean (a limit, a gap, a hidden edge), dim?: string (a dimension ruled across it: '2.4 m', '34 T'),
//     fill?: boolean (a closed part hatched as a cut solid: a section's walls, a body cut through),
//     repeat?: [n, dx, dy] | [n, dx, dy, rows, rx, ry] (the part plotted n times, each dx, dy on, in rows each rx,
//     ry on: a row of cells, teeth, bars or keys from one part; the copies unlabelled; at most 48 parts in all),
//     around?: [cx, cy, n] (the part plotted n times turned evenly round cx, cy: a fan's blades, a wheel's spokes,
//     a flange's bolts, a flower's petals, drawn once as one of them) }[]
//     (5-14 connected parts of the real thing, back to front, in the order the pen should draw them),
//   flow?: { pts: [x, y][] (the path what the mechanism moves takes through its parts), word?: string, label?: string (at most 20 characters: a longer one is cut and warned) }
//     (the pen rides it in the accent once the parts stand, an arrowhead at its end, pulses running on along it;
//     give it whenever the thing moves anything: air, water, current, a signal, a force, so the hot pen ends on it),
//   notes?: { text: string (at most 14 chars: '100 ms', '3 MW'), word?: string }[] (1-2 figures lettered in the
//     accent beside the hero, underlined by the pen), sheet?: string (the title block's TITLE: default the title) }
// Words are read only in the safe area above the caption band (x 90..930, y 250..1340 on 9:16): the title, the prompt,
// the listing and the title block head the sheet (on a wide frame they stand in a column on its left, the drawing
// right of them); every label and note is placed there by one solver (inkLabels: never on another label or a line, a
// leader under 260 px); the drawing runs on down past the captions' band toward the foot, unlabelled there.
import * as THREE from 'three';
import { Scene, type Frame, type PostOverrides } from '../engine/scene';
import { FSPass, Layer2D, W, H } from '../engine/gl';
import { LineBatch } from '../engine/lines';
import { LIN, rgba } from '../engine/palette';
import { F, font, measure, layout } from '../engine/type';
import { strokeText } from '../engine/stroke';
import { SAFE, CAPTIONS, READ_FOOT } from '../engine/spoken';
import { clamp, lerp, ease, prog, pulse, noise1, TAU } from '../engine/util';
import { capText, sparks, spark, inkLabels, smoothPts, roundRect, coilPts, expandRows } from '../engine/graphics';
import { boolParam } from '../engine/graphics/params';
/** This scene's own floor: its words end 24 px over READ_FOOT (the safe area's foot on 9:16, over the caption band). */
const FLOOR = READ_FOOT - 24;

type P = [number, number];
type Rect = [number, number, number, number];
type RGB = [number, number, number];
type Kind = 'axis' | 'cons' | 'prim' | 'hero' | 'dim' | 'hatch' | 'plot' | 'flow' | 'frame' | 'grid' | 'curve';

interface PartIn { rect?: number[]; circle?: number[]; ellipse?: number[]; arc?: number[]; gear?: number[]; coil?: number[]; pts?: number[][]; closed?: boolean; smooth?: boolean; round?: number; fill?: boolean; label?: string; word?: string; hero?: boolean; dash?: boolean; dim?: string }
interface FlowIn { pts?: number[][]; word?: string; label?: string }
interface NoteIn { text?: string; word?: string }

interface Stroke {
  pts: P[]; L: number[]; tot: number; t0: number; t1: number; kind: Kind; pen: boolean; alpha: number; width: number; dash: number;
  /** The inked share of each dash (default 0.55). */
  duty?: number;
  /** When the head reaches each point. */
  tD: number[];
  /** Alpha after it is drawn, by time (construction fades). */
  fade?: (t: number) => number;
  ez: (x: number) => number;
}
interface Note { text: string; x: number; y: number; size: number; t0: number; dur: number; col: string; a: number; align: CanvasTextAlign; hot: number; fade?: (t: number) => number; weight?: number; /** Turned (radians: -PI/2 reads up an axis). */ rot?: number; /** Letter spacing (px). */ track?: number; /** Construction text that gives way to a name, a dimension or a line. */ give?: boolean }

/** The defaults only exercise the API: a bicycle's chain drive, the pedal turning the chainring, the chain carrying the turn to the sprocket. */
const DEFAULT: { title: string; kicker: string; parts: PartIn[]; flow: FlowIn; notes: NoteIn[] } = {
  title: 'One turn, three turns',
  kicker: 'Plot how a chain gears a bike up.',
  parts: [
    { gear: [26, 30, 22, 48], label: 'chainring 48T', hero: true },
    { circle: [26, 30, 5] },
    { pts: [[26, 30], [12, 6]], label: 'crank' },
    { rect: [5, 0, 14, 5], label: 'pedal' },
    { gear: [82, 30, 8, 16], label: 'sprocket 16T' },
    { pts: [[26, 52.5], [82, 38.5]], label: 'chain' },
    { pts: [[26, 7.5], [82, 21.5]] },
    { circle: [82, 30, 3] },
  ],
  flow: { pts: [[12, 6], [26, 52.5], [82, 38.5], [82, 21.5]], label: 'the turn' },
  notes: [{ text: '48 / 16 = 3' }],
};

/** example-plot's defaults: a kettle's water climbing to 100 °C and held there, the kettle drawn under its chart. */
const DEFAULT_PLOT: { parts: PartIn[]; flow: FlowIn; notes: NoteIn[]; series: number[]; line: string; x: AxisIn; y: AxisIn; run: string; marks: MarkIn[] } = {
  parts: [
    { rect: [14, -6, 62, 6] },
    { pts: [[18, 0], [72, 0], [66, 62], [24, 62]], closed: true },
    { pts: [[20.5, 3], [69.5, 3], [64.8, 44], [25.2, 44]], closed: true, label: 'water', hero: true },
    { pts: [[26, 6], [30, 11], [34, 6], [38, 11], [42, 6], [46, 11], [50, 6], [54, 11], [58, 6], [62, 11], [66, 6]], label: 'element' },
    { rect: [26, 62, 38, 5] },
    { rect: [40, 67, 10, 4] },
    { pts: [[22, 52], [6, 50], [4, 22], [19, 12]], label: 'handle' },
    { pts: [[69, 44], [86, 60], [90, 60], [71, 30]], label: 'spout' },
  ],
  flow: { pts: [[45, 44], [58, 50], [74, 53], [88, 62], [94, 74]], label: 'steam' },
  notes: [],
  series: [18, 26, 35, 44, 53, 61, 69, 76, 83, 89, 94, 98, 100, 100, 100, 100, 100],
  line: 'Stuck at 100',
  x: { from: 0, to: 240, label: 'time (s)' },
  y: { label: 'water (°C)' },
  run: 'kettle/temp   run: 1.7 L at 3 kW',
  marks: [{ i: 12, text: 'boils: 100 °C' }],
};
interface AxisIn { from?: number; to?: number; label?: string; log?: boolean }
interface MarkIn { i?: number; text?: string; word?: string }
/**
 * A wide frame's sheet: its head (the prompt, the title, the listing and the title block; or the chart, example-plot's)
 * in a column on the left, HEAD px wide, the drawing's field right of it; a tall one's head runs across the top.
 */
const WIDE = W > H, HEAD = 760;
/** The chart's plot area (px): its left edge is set by its widest tick label. */
// (on a tall frame the chart takes the top 45% of the room over FLOOR, the drawing the rest)
const CH = WIDE ? { T: SAFE.top + 100, B: READ_FOOT - 110, R: SAFE.left + HEAD } : { T: SAFE.top + 100, B: SAFE.top + Math.round(0.45 * (FLOOR - SAFE.top)), R: SAFE.right - 50 };
/** A clean tick step: 1, 2, 2.5 or 5 times a power of ten. */
const niceStep = (x: number) => { const e = 10 ** Math.floor(Math.log10(Math.max(1e-12, x))), m = x / e; return (m < 1.5 ? 1 : m < 2.25 ? 2 : m < 3.5 ? 2.5 : m < 7.5 ? 5 : 10) * e; };
/** A tick's number in the axis's unit (k, M, B by its largest tick) with the decimals its step needs: 5k, 1.5M, 0.25. */
const tickText = (v: number, step: number, top: number) => {
  const m = Math.abs(top), [d, suf] = m >= 1e9 ? [1e9, 'B'] : m >= 1e6 ? [1e6, 'M'] : m >= 1e4 ? [1e3, 'k'] : [1, ''];
  let dec = 0;
  while (dec < 3 && Math.abs(Math.round((step / d) * 10 ** dec) - (step / d) * 10 ** dec) > 1e-6) dec++;
  return v === 0 ? '0' : `${(v / d).toFixed(dec)}${suf}`;
};
/** loss.ts heatCss: a glyph just set white-hot, cooling through the ember to bone. */
function heatCss(heat: number, alpha: number) {
  if (heat < 0.02) return rgba('bone', 0.96 * alpha);
  const k = 1 - heat;
  return `rgba(${Math.round(lerp(255, 238, k))},${Math.round(lerp(150, 233, k))},${Math.round(lerp(70, 223, k))},${alpha})`;
}

const num = (v: number) => String(Math.round(v * 10) / 10);
// (a missing coordinate is never a zero: JSON null and blank strings convert to 0 through Number())
const isNum = (x: unknown): x is number => x !== null && typeof x !== 'boolean' && !(typeof x === 'string' && x.trim() === '') && Number.isFinite(typeof x === 'number' ? x : Number(x));
const isNums = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length >= n && v.slice(0, n).every(isNum);
const isPts = (v: unknown): v is number[][] => Array.isArray(v) && v.length >= 2 && v.every((p) => isNums(p, 2));
const lengths = (pts: P[]) => { const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1])); return L; };
/** The point at arc length s along pts. */
const at = (pts: P[], L: number[], s: number): P => {
  if (s <= 0) return pts[0]!;
  for (let i = 1; i < pts.length; i++) if (L[i]! >= s) { const k = (s - L[i - 1]!) / Math.max(1e-6, L[i]! - L[i - 1]!); return [lerp(pts[i - 1]![0], pts[i]![0], k), lerp(pts[i - 1]![1], pts[i]![1], k)]; }
  return pts[pts.length - 1]!;
};
const bboxOf = (pts: P[]): Rect => pts.reduce<Rect>((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);
const ring = (cx: number, cy: number, rx: number, ry: number, a0 = Math.PI / 2, a1 = Math.PI / 2 - TAU, n = 96): P[] => Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a0, a1, i / n); return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)] as P; });
/** A cog's outline: `teeth` trapezoid teeth on a pitch radius r (units, y up). */
function cog(cx: number, cy: number, r: number, teeth: number): P[] {
  const n = clamp(Math.round(teeth), 6, 80), d = Math.min(r * 0.14, (TAU * r) / n * 0.45), out: P[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + Math.PI / 2, w = TAU / n;
    for (const [f, rr] of [[0, r - d], [0.2, r - d], [0.32, r + d * 0.8], [0.68, r + d * 0.8], [0.8, r - d]] as const) out.push([cx + rr * Math.cos(a + f * w), cy + rr * Math.sin(a + f * w)]);
  }
  out.push(out[0]!);
  return out;
}
/** A leader's dot on a closed part: a step in from its outline toward its middle, so it reads as on the part, not on the line beside it. */
function landOn(poly: P[] | null, p: P): P {
  if (!poly || poly.length < 4) return p;
  const c = poly.reduce<P>((a, q) => [a[0] + q[0] / poly.length, a[1] + q[1] / poly.length], [0, 0]), dx = c[0] - p[0], dy = c[1] - p[1], d = Math.hypot(dx, dy);
  // (only as far as the step stays inside: through a thin wall it would land on its neighbour)
  const within = (q: P) => poly.reduce((n, a, j) => { const b = poly[(j + 1) % poly.length]!; return (a[1] > q[1]) !== (b[1] > q[1]) && q[0] < a[0] + ((q[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1]) ? !n : n; }, false);
  return (d > 1 ? [14, 9, 5].map((m): P => [p[0] + (dx * Math.min(m, d * 0.4)) / d, p[1] + (dy * Math.min(m, d * 0.4)) / d]).find(within) : undefined) ?? p;
}
/** Even-odd hatch of a closed polygon: parallel segments `gap` px apart at `deg`. */
function hatchOf(poly: P[], gap: number, deg: number): [P, P][] {
  const a = (deg * Math.PI) / 180, ux = Math.cos(a), uy = Math.sin(a), nx = -uy, ny = ux, out: [P, P][] = [];
  const ds = poly.map(([x, y]) => x * nx + y * ny), d0 = Math.min(...ds), d1 = Math.max(...ds);
  for (let d = d0 + gap / 2; d < d1; d += gap) {
    const hits: number[] = [];
    for (let i = 1; i < poly.length; i++) {
      const p = poly[i - 1]!, q = poly[i]!, dp = p[0] * nx + p[1] * ny - d, dq = q[0] * nx + q[1] * ny - d;
      if ((dp < 0) !== (dq < 0)) { const k = dp / (dp - dq); hits.push((p[0] + (q[0] - p[0]) * k) * ux + (p[1] + (q[1] - p[1]) * k) * uy); }
    }
    hits.sort((x, y) => x - y);
    for (let i = 0; i + 1 < hits.length; i += 2) out.push([[hits[i]! * ux + d * nx, hits[i]! * uy + d * ny], [hits[i + 1]! * ux + d * nx, hits[i + 1]! * uy + d * ny]]);
  }
  return out;
}

// The sheet (open.ts's BG_FRAG on a 9:16 sheet): TikZ help lines in the sheet's units, revealed from the origin with a
// hot front, a fine tooth and a slow cloud, and the paper warming round the pen.
const BG_FRAG = /* glsl */ `
uniform vec3 uCam;       // centre x, y (screen px) and zoom
uniform vec3 uOrigin;    // the units' origin on the sheet (px) and px per unit
uniform float uReveal;   // grid reveal radius (units)
uniform vec3 uPen;       // pen on screen (px, y down), intensity
uniform float uGrid;     // the graph paper's strength (0: a chart's plain dark sheet)
void main() {
  vec2 sp = vec2(vUv.x * ${W.toFixed(1)}, (1.0 - vUv.y) * ${H.toFixed(1)});
  vec2 sh = (sp - uCam.xy) / uCam.z + vec2(${(W / 2).toFixed(1)}, ${(H / 2).toFixed(1)});
  vec2 p = vec2(sh.x - uOrigin.x, uOrigin.y - sh.y) / uOrigin.z;   // units, y up
  float z = uOrigin.z * uCam.z;                                      // screen px per unit
  vec3 col = C_INK;
  // tooth: a slow cloud and a fine grain fixed to the sheet
  float cloud = fbm(sh * 0.0021, 4);
  float grain = hash12(floor(sh * 1.4)) - 0.5;
  col *= 1.0 + 0.22 * cloud + 0.10 * grain;
  // graph paper: minor every 2.5 units, major every 10
  vec2 g1 = abs(fract(p / 2.5 + 0.5) - 0.5) * 2.5 * z;
  vec2 g4 = abs(fract(p / 10.0 + 0.5) - 0.5) * 10.0 * z;
  float minor = max(1.0 - smoothstep(0.0, 1.0, g1.x), 1.0 - smoothstep(0.0, 1.0, g1.y));
  float major = max(1.0 - smoothstep(0.25, 1.35, g4.x), 1.0 - smoothstep(0.25, 1.35, g4.y));
  float rr = length(p);
  float rev = smoothstep(uReveal, uReveal - 30.0, rr);
  float front = exp(-abs(rr - uReveal) * 0.16) * step(0.01, uReveal) * (1.0 - smoothstep(170.0, 260.0, uReveal));
  col += C_BONE * (minor * 0.016 + major * 0.042) * rev * uGrid;
  col += C_SIGNAL * (minor * 0.5 + major) * front * 0.09 * uGrid;
  // the pen warms the paper right around it
  float wd = length(sp - uPen.xy);
  col += C_SIGNAL * 0.06 * uPen.z * exp(-wd * wd / (2.0 * 150.0 * 150.0));
  fragColor = vec4(col, 1.0);
}`;

const TITLE_TOP = SAFE.top + 68;
/** The axes' step in the drawing's units: one numbered tick, one major line of the graph paper. */
const STEP = 10;
/** Where a word may sit, kept inside the safe area against the camera's push. */
const WORDS: Rect = [SAFE.left + 8, SAFE.top + 8, SAFE.right - 8, READ_FOOT - 16];
/** The head's right edge: the title's, the listing's and the title block's. */
const HEAD_R = WIDE ? SAFE.left + HEAD : WORDS[2];
/** The title block's left edge (the listing stops short of it). */
const TB_X = HEAD_R - 310;
const LABEL = 44;

export default class ExamplePlotter extends Scene {
  /** The chart mode (example-plot.ts): the head of the sheet is a chart the pen plots, the subject drawn under it. */
  protected plotMode = false;
  /** The line riding the curve (loss.ts): each glyph set where the pen has passed, white-hot as it lands. */
  private ride: { ch: string; x: number; y: number; w: number; ang: number; t: number; fam: string; size: number }[] = [];
  private curve: Stroke | null = null;
  private lines = new LineBatch(120000, { blend: 'add' });
  private fx = new LineBatch(12000, { blend: 'add' });
  private text = new Layer2D();
  private bg = new FSPass(BG_FRAG, {
    uCam: { value: new THREE.Vector3(W / 2, H / 2, 1) }, uOrigin: { value: new THREE.Vector3() }, uReveal: { value: 0 },
    uPen: { value: new THREE.Vector3() }, uGrid: { value: 1 },
  });
  private strokes: Stroke[] = [];
  private pens: Stroke[] = [];
  private notes: Note[] = [];
  private flowPath: { pts: P[]; L: number[]; t0: number } | null = null;
  private heroLand = -1;
  /** The units' origin on the sheet (px) and px per unit. */
  private O: P = [0, 0];
  /** The axes' origin on the sheet (px): the graph paper is ruled from it. */
  private axisO: P = [0, 0];
  private s = 1;
  private tIgnite = 0;
  /** The light pool's centre: the drawing's middle. */

  override init() {
    const P = this.ctx.params, st = this.ctx.start, en = this.ctx.end, span = en - st;
    const given = Array.isArray(P.parts) && P.parts.length ? (P.parts as PartIn[]) : null, D = this.plotMode ? DEFAULT_PLOT : DEFAULT;
    const title = this.plotMode ? '' : typeof P.title === 'string' && P.title.trim() ? P.title.trim() : given ? '' : DEFAULT.title;
    // (the request alone, its quote marks set by the sheet: a reply never has to nest quotes)
    const ask = typeof P.kicker === 'string' ? P.kicker.trim().replace(/^prompt:\s*/i, '').replace(/^["'“]+|["'”]+$/g, '').trim() : '';
    const kicker = ask ? `prompt: "${ask.slice(0, 38)}"` : given ? (title ? `plot: ${title.toLowerCase()}` : 'plot') : `prompt: "${DEFAULT.kicker}"`;
    const flowIn: FlowIn | null = P.flow && typeof P.flow === 'object' ? (P.flow as FlowIn) : given ? null : D.flow;
    const notesIn: NoteIn[] = this.plotMode ? [] : Array.isArray(P.notes) ? (P.notes as NoteIn[]) : given ? [] : DEFAULT.notes;
    const emphasis = new Set((Array.isArray(P.emphasis) ? P.emphasis : []).map((w: unknown) => String(w).toLowerCase().replace(/[^\p{L}\p{N}%]/gu, '')));
    this.tIgnite = st + 0.05;

    // ---- the parts in units, their listing lines
    const parts = expandRows((given ?? D.parts).slice(0, 16)).flatMap((p) => {
      if (!p || typeof p !== 'object') return [];
      const n = (v: number[] | undefined, k: number) => (isNums(v, k) ? v.slice(0, k).map(Number) : null);
      let pts: P[] | null = null, code = '', closed = true, centre: P | null = null, r = 0;
      const r1 = n(p.rect, 4), c1 = n(p.circle, 3), e1 = n(p.ellipse, 4), a1 = n(p.arc, 5), g1 = n(p.gear, 4), k1 = n(p.coil, 6), rd = Number(p.round);
      if (r1) { const [x, y, w, h] = r1 as [number, number, number, number]; pts = rd > 0 ? roundRect(x, y, w, h, rd) : [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]]; code = `\\draw${rd > 0 ? `[rounded corners=${num(rd)}]` : ''} (${num(x)},${num(y)}) rectangle ++(${num(w)},${num(h)});`; }
      else if (k1 && k1[5]! > 0) { const [x0, y0, x1, y1, k, rr] = k1 as [number, number, number, number, number, number]; pts = coilPts(x0, y0, x1, y1, k, Math.abs(rr)); closed = false; code = `\\draw[coil, turns=${Math.round(k)}] (${num(x0)},${num(y0)}) -- (${num(x1)},${num(y1)});`; }
      else if (c1) { const [x, y, rr] = c1 as [number, number, number]; pts = ring(x, y, Math.abs(rr), Math.abs(rr)); centre = [x, y]; r = Math.abs(rr); code = `\\draw (${num(x)},${num(y)}) circle (${num(rr)});`; }
      else if (e1) { const [x, y, rx, ry] = e1 as [number, number, number, number]; pts = ring(x, y, Math.abs(rx), Math.abs(ry)); centre = [x, y]; r = Math.max(Math.abs(rx), Math.abs(ry)); code = `\\draw (${num(x)},${num(y)}) ellipse (${num(rx)} and ${num(ry)});`; }
      else if (a1) { const [x, y, rr, f, t] = a1 as [number, number, number, number, number]; pts = ring(x, y, Math.abs(rr), Math.abs(rr), (f * Math.PI) / 180, (t * Math.PI) / 180, 64); closed = false; centre = [x, y]; r = Math.abs(rr); code = `\\draw (${num(x)},${num(y)}) ++(${num(f)}:${num(rr)}) arc (${num(f)}:${num(t)}:${num(rr)});`; }
      else if (g1) { const [x, y, rr, k] = g1 as [number, number, number, number]; pts = cog(x, y, Math.abs(rr), k); centre = [x, y]; r = Math.abs(rr); code = `\\pic at (${num(x)},${num(y)}) {gear=${Math.round(k)}/${num(rr)}};`; }
      else if (isPts(p.pts)) {
        const raw = p.pts.map((q) => [Number(q[0]), Number(q[1])] as P), sm = !!p.smooth && raw.length > 2, join = sm ? ' .. ' : ' -- ';
        closed = !!p.closed;
        pts = sm ? smoothPts(raw, closed) : closed ? [...raw, raw[0]!] : raw;
        code = `\\draw${sm ? ` plot[smooth${closed ? ' cycle' : ''}]` : ''} ${raw.slice(0, 3).map((q) => `(${num(q[0])},${num(q[1])})`).join(join)}${raw.length > 3 ? (closed ? `${join}...${join}cycle;` : `${join}..;`) : closed ? `${join}cycle;` : ';'}`;
      }
      if (!pts) { console.warn('example-plotter: a part names no shape (rect, circle, ellipse, arc, gear, pts): left out'); return []; }
      const label = typeof p.label === 'string' ? p.label.trim().slice(0, 24) : '';
      return [{ p, pts, closed, centre, r, code: `${code}${label ? ` % ${label}` : ''}`, label }];
    });
    const flowU: P[] | null = flowIn && isPts(flowIn.pts) ? flowIn.pts.map((q) => [Number(q[0]), Number(q[1])] as P) : null;

    // ---- the head of the sheet: prompt, title, listing and title block
    const titleRows = this.titleRows(title);
    const tSize = titleRows.size, rowH = tSize * 1.12;
    const titleBottom = TITLE_TOP + (titleRows.rows.length ? rowH * titleRows.rows.length : 0);
    const lstTop = Math.max(titleBottom + 22, TITLE_TOP + 20), LH = 22, LROWS = 4;
    const fieldTop = WIDE ? SAFE.top - 14 : this.plotMode ? CH.B + 110 : lstTop + LROWS * LH + 40;
    // the drawing fitted to the field whole, in true proportion: scaled to its width or height, centred
    const all = [...parts.flatMap((q) => q.pts), ...(flowU ?? [])];
    const [ux0, uy0, ux1, uy1] = all.length ? bboxOf(all) : [0, 0, 100, 100];
    const field: Rect = [WIDE ? HEAD_R + 40 : 70, fieldTop + 24, W - 70, FLOOR - 20];
    const s = Math.min((field[2] - field[0]) / Math.max(1, ux1 - ux0), (field[3] - field[1]) / Math.max(1, uy1 - uy0), 40);
    this.s = s;
    const cxU = (ux0 + ux1) / 2, cyU = (uy0 + uy1) / 2, fcx = (field[0] + field[2]) / 2;
    // (centred in the field, which ends over the caption band: its slack shared above and below)
    const fcy = (field[1] + field[3]) / 2;
    this.O = [fcx - cxU * s, fcy + cyU * s];
    const px = (q: P): P => [this.O[0] + q[0] * s, this.O[1] - q[1] * s];

    // ---- the plot program
    const S = (pts: P[], t0: number, t1: number, kind: Kind, o: Partial<Pick<Stroke, 'pen' | 'alpha' | 'width' | 'dash' | 'fade' | 'ez'>> = {}) => this.addStroke(pts, t0, t1, kind, o);
    const t0 = this.tIgnite;
    // ignition: the axes shoot out of the spark at the drawing's own origin, the hero's centre (as a TikZ sheet sets
    // (0,0) in the body), right across the field both ways, ticks and numbers cascading in steps of ten units
    const heroP = parts.find((q) => q.p.hero), hb = heroP ? bboxOf(heroP.pts) : null;
    const C: P = heroP?.centre ?? (hb ? [(hb[0] + hb[2]) / 2, (hb[1] + hb[3]) / 2] : [cxU, cyU]);
    const origin = this.plotMode ? px([Math.floor(ux0 / 10) * 10, Math.floor(uy0 / 10) * 10]) : px(C), step = STEP * s;
    this.axisO = this.plotMode ? this.O : origin;
    // every line of the drawing as segments (a ring's 96 edges, the flow's), and a box none of them crosses
    const screen = parts.map((q) => q.pts.map(px));
    const segs: [P, P][] = [];
    screen.forEach((pts) => { for (let j = 1; j < pts.length; j++) segs.push([pts[j - 1]!, pts[j]!]); });
    if (flowU) { const f = flowU.map(px); for (let j = 1; j < f.length; j++) segs.push([f[j - 1]!, f[j]!]); }
    const clear = (b: Rect) => !segs.some(([p, q]) => { const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 6)); for (let m = 0; m <= n; m++) { const x = lerp(p[0], q[0], m / n), y = lerp(p[1], q[1], m / n); if (x > b[0] && x < b[2] && y > b[1] && y < b[3]) return true; } return false; });
    // (the axes' numbers and lines: no name or figure is set over them)
    const axisBoxes: Rect[] = [];
    /** Rules the axes once the names are set, broken where a name, figure or dimension sits, as a drafter breaks a line for its lettering. */
    let ruleAxes = (_gaps: Rect[]) => {};
    this.wp(origin, t0 - 0.002, 0.22);
    if (!this.plotMode) {
    const [fx0, fy0, fx1, fy1] = field;
    const axes: [P, number][] = [[[fx1, origin[1]], 0], [[fx0, origin[1]], 0.01], [[origin[0], fy0], 0.03], [[origin[0], fy1], 0.04]];
    ruleAxes = (gaps) => {
      for (const [to, d] of axes) {
        const len = Math.hypot(to[0] - origin[0], to[1] - origin[1]), ux = (to[0] - origin[0]) / len, uy = (to[1] - origin[1]) / len, at = (l: number): P => [origin[0] + ux * l, origin[1] + uy * l];
        // (the stretches of the ray under a box, 8 px clear of it)
        const cut: [number, number][] = gaps.flatMap((g) => { const ts = [0, 1].flatMap((k) => (ux ? [((g[k * 2]! + (k ? 8 : -8)) - origin[0]) / ux] : [((g[k * 2 + 1]! + (k ? 8 : -8)) - origin[1]) / uy])); const along = ux ? origin[1] > g[1] - 8 && origin[1] < g[3] + 8 : origin[0] > g[0] - 8 && origin[0] < g[2] + 8; return along ? [[Math.min(...ts), Math.max(...ts)] as [number, number]] : []; }).sort((a, b) => a[0] - b[0]);
        let from = 0;
        const piece = (a: number, b: number) => { if (b - a > 2) S([at(a), at(b)], d + reach(a, len), d + reach(b, len), 'axis', { width: 1.1 }); };
        for (const [a, b] of cut) { if (b <= from) continue; piece(from, Math.min(a, len)); from = Math.max(from, b); }
        piece(from, len);
      }
    };
    for (let d = 30; d < 360; d += 30) {
      if (d % 90 === 0) continue;
      const a = (d * Math.PI) / 180, R = Math.hypot(W, H);
      S([[origin[0] + 22 * Math.cos(a), origin[1] - 22 * Math.sin(a)], [origin[0] + R * Math.cos(a), origin[1] - R * Math.sin(a)]], t0 + 0.02, t0 + 0.62, 'cons', { ez: ease.outExpo, alpha: 0.5, dash: 10, width: 1.0, fade: (t) => 1 - 0.55 * prog(t, t0 + 1.2, t0 + 2.2) });
    }
    const numBox = (txt: string, x: number, y: number, align: 'center' | 'right' | 'left'): Rect => { const w = measure(txt, F.mono(400), 17), x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x; return [x0 - 4, y - 16, x0 + w + 4, y + 5]; };
    const reach = (dist: number, len: number) => { let lo = 0, hi = 1; for (let k = 0; k < 16; k++) { const m = (lo + hi) / 2; if (ease.outExpo(m) * len < dist) lo = m; else hi = m; } return t0 + 0.55 * hi; };
    // (a number printed over a line of the drawing is left out; its tick still stands)
    const number = (k: number, x: number, y: number, align: 'center' | 'right' | 'left', ti: number) => {
      const b = numBox(String(k), x, y, align);
      if (!clear(b)) return;
      this.note(String(k), x, y, ti + 0.02, { size: 17, align, col: 'ash', a: 0.75, dur: 0.03 });
      axisBoxes.push(b);
    };
    for (let k = -40; k <= 40; k++) {
      const q: P = [origin[0] + k * step, origin[1]], sg = Math.sign(k);
      if (!k || q[0] < fx0 + 6 || q[0] > fx1 - 6) continue;
      const ti = reach(Math.abs(q[0] - origin[0]), sg > 0 ? fx1 - origin[0] : origin[0] - fx0);
      S([[q[0], q[1] - 7], [q[0], q[1] + 7]], ti, ti + 0.04, 'axis', { width: 1.0 });
      for (let j = 1; j < 4; j++) { const mx = q[0] - sg * (step * j) / 4; S([[mx, q[1] - 3], [mx, q[1] + 3]], ti, ti + 0.04, 'axis', { width: 1.0, alpha: 0.6 }); }
      number(k, q[0], q[1] + 26, 'center', ti);
    }
    for (let k = -40; k <= 40; k++) {
      const q: P = [origin[0], origin[1] - k * step];
      if (!k || q[1] < fy0 + 6 || q[1] > fy1 - 6) continue;
      const ti = reach(Math.abs(origin[1] - q[1]), k > 0 ? origin[1] - fy0 : fy1 - origin[1]);
      S([[q[0] - 7, q[1]], [q[0] + 7, q[1]]], ti, ti + 0.04, 'axis', { width: 1.0 });
      // (outside the axis, or inside it where the sheet's edge leaves no room)
      const inside = q[0] - 12 - measure(String(k), F.mono(400), 17) < WORDS[0] + 2;
      number(k, inside ? q[0] + 12 : q[0] - 12, q[1] + 6, inside ? 'left' : 'right', ti);
    }
    this.note('(0,0)', origin[0] + 10, origin[1] + 26, t0 + 0.1, { size: 17, col: 'ash', dur: 0.05, give: true });

    // the prompt typed over the sheet, then the title lettered by the pen
    this.note(`% ${kicker}`, WORDS[0], SAFE.top + 38, t0 + 0.05, { size: 23, col: 'bone', a: 0.85, dur: clamp(kicker.length * 0.018, 0.3, 0.8) });
    }
    let tp = t0 + 0.25;
    const tTitle = this.said(P.titleWord as string) ?? tp;
    if (titleRows.rows.length) {
      const total = titleRows.rows.reduce((a, r) => a + r.st.total, 0), dur = clamp(total / 5200, 0.45, 1.0);
      let acc = 0;
      titleRows.rows.forEach((row, ri) => {
        const base = TITLE_TOP + rowH * ri + row.st.capHeight, x0 = WORDS[0];
        const words = row.text.split(/(\s+)/);
        let ci = 0;
        const hotChar = new Set<number>();
        for (const w of words) { if (emphasis.has(w.toLowerCase().replace(/[^\p{L}\p{N}%]/gu, ''))) for (let k = 0; k < w.length; k++) hotChar.add(ci + k); ci += w.length; }
        row.st.strokes.forEach((sk, i) => {
          const len = row.st.lens[i]![row.st.lens[i]!.length - 1] ?? 0;
          const a = tTitle + (dur * acc) / total, b = tTitle + (dur * (acc + len)) / total;
          acc += len;
          if (sk.length >= 2) S(sk.map((q) => [x0 + q.x, base + q.y] as P), a, b, hotChar.has(row.st.charOf[i]!) ? 'hero' : 'plot', { pen: true, width: Math.max(3, tSize * 0.062) });
        });
      });
      tp = tTitle + dur + 0.05;
    }

    // the listing (left) and the title block (right), under the title
    const listing: [string, number, boolean][] = [];
    const tBegin = t0 + 0.4;
    listing.push(['\\begin{tikzpicture}', tBegin, false]);
    const tb: Rect = [TB_X, lstTop - 4, HEAD_R, lstTop - 4 + 3 * 34];
    const tbT = t0 + 0.6;
    if (!this.plotMode) {
    S([[tb[0], tb[1]], [tb[2], tb[1]], [tb[2], tb[3]], [tb[0], tb[3]], [tb[0], tb[1]]], tbT, tbT + 0.25, 'cons', { alpha: 0.75 });
    for (let k = 1; k < 3; k++) S([[tb[0], tb[1] + 34 * k], [tb[2], tb[1] + 34 * k]], tbT + 0.1, tbT + 0.25, 'cons', { alpha: 0.55 });
    S([[tb[0] + 168, tb[1] + 34], [tb[0] + 168, tb[3]]], tbT + 0.15, tbT + 0.28, 'cons', { alpha: 0.55 });
    const sheet0 = typeof P.sheet === 'string' && P.sheet.trim() ? P.sheet.trim() : title || 'plate';
    // (its cells lettered in the drawing's own single-stroke capitals, as a drafter fills a title block)
    const cell = (txt: string, x: number, r: number, d: number, kind: Kind = 'dim', size = 19) => {
      const st = strokeText(txt.toUpperCase(), 'sans', size), x0 = tb[0] + x, y0 = tb[1] + 34 * r + 17 + st.capHeight / 2;
      let acc = 0;
      st.strokes.forEach((sk, i) => {
        const len = st.lens[i]![st.lens[i]!.length - 1] ?? 0, a = tbT + d + (0.25 * acc) / Math.max(1, st.total);
        acc += len;
        if (sk.length >= 2) this.addStroke(sk.map((q) => [x0 + q.x, y0 + q.y] as P), a, a + (0.25 * len) / Math.max(1, st.total), kind, { width: 1.3, alpha: kind === 'dim' ? 0.8 : 1 });
      });
    };
    // (the title cell holds the whole title, set smaller to fit (19 down to 12 px); only past that are its last words left out)
    const words0 = sheet0.split(/\s+/), avail = tb[2] - tb[0] - 20, wAt = (ws: string[], z: number) => strokeText(`TITLE  ${ws.join(' ')}`.toUpperCase(), 'sans', z).width;
    const tz = clamp((19 * avail) / Math.max(1, wAt(words0, 19)), 12, 19);
    while (words0.length > 1 && wAt(words0, tz) > avail) words0.pop();
    cell(`TITLE  ${words0.join(' ')}`, 10, 0, 0.2, 'plot', tz);
    cell('DRAWN  PEN', 10, 1, 0.25);
    cell('SCALE  1:1', 178, 1, 0.3);
    cell(`PARTS  ${parts.length}`, 10, 2, 0.35);
    cell('SHEET  1/1', 178, 2, 0.4);
    }

    // ---- the subject, part by part: construction ahead of the pen, the part, its name on a leader
    const heroI = Math.max(0, parts.findIndex((q) => q.p.hero));
    const hasHero = parts.some((q) => q.p.hero);
    const lenOf = (pts: P[]) => { const L = lengths(pts); return L[L.length - 1]!; };
    // (the drawing runs through most of the shot, so a still late in it still catches the pen on a part)
    const budget = st + span * (this.plotMode ? 0.6 : 0.72);
    const durs0 = screen.map((pts) => clamp(lenOf(pts) / 1500, 0.16, 0.8));
    const free0 = tp + 0.05;
    const needs = durs0.reduce((a, d) => a + d + 0.08, 0);
    const k = needs > budget - free0 ? Math.max(0.12, (budget - free0) / needs) : 1;
    let tFree = free0;
    const placed: { i: number; t0: number; t1: number }[] = [];
    // (one pen: a part on its word when it is said, the unworded ones in their order in the time between, so the
    // sheet is never left waiting for a late word)
    const due = parts.map((q) => this.said(q.p.word));
    const left = parts.map((_, i) => i);
    while (left.length) {
      const free = left.find((i) => due[i] === undefined), worded = left.filter((i) => due[i] !== undefined).sort((a, b) => due[a]! - due[b]!)[0];
      const i = free !== undefined && (worded === undefined || tFree + durs0[free]! * k <= due[worded]! + 0.15) ? free : worded ?? free!;
      const a = Math.max(tFree, due[i] ?? tFree), d = durs0[i]! * k;
      placed.push({ i, t0: a, t1: a + d });
      tFree = a + d + 0.08 * k;
      left.splice(left.indexOf(i), 1);
    }
    // the protractor round the hero (on the sheet's origin) as the axes stand: one ring as wide as the hero, in whole
    // steps of the axes so it reads r = 1, r = 2 like the TikZ sheet, ticks every 5 degrees, every 30th longer and
    // figured; a ring at r = 1 inside it
    // (placed runs in drawing order, which the parts' words can change: the hero's own entry, never placed[heroI])
    const hero = parts[heroI], heroPlaced = placed.find((x) => x.i === heroI)!;
    if (hero && hasHero && (hero.centre || !this.plotMode)) {
      const hc = hero.centre ? px(hero.centre) : origin, [bx0, by0, bx1, by1] = bboxOf(screen[heroI]!);
      const want = clamp(Math.max(bx1 - bx0, by1 - by0) / 2 + 30, 170, 340), n = Math.max(1, Math.round(want / step));
      // (never up into the sheet's head: a hero near the top keeps a smaller ring)
      const R = Math.min(clamp(n * step, 150, 380), Math.max(60, hc[1] - fieldTop));
      const tc = Math.min(heroPlaced.t0 - 0.42, t0 + 0.7), keep = (t: number) => 1 - 0.2 * prog(t, tc + 2, tc + 3);
      const circ = S(ring(hc[0], hc[1], R, R, 0, -TAU, 128), tc, tc + 0.36, 'cons', { pen: true, ez: ease.inOutCubic, alpha: 0.8, width: 1.1, fade: keep });
      for (let d = 0; d < 360; d += 5) {
        const a = (d * Math.PI) / 180, tt = circ.tD[Math.round((d / 360) * 128)]!, l = d % 30 === 0 ? 16 : d % 10 === 0 ? 10 : 6;
        S([[hc[0] + R * Math.cos(a), hc[1] - R * Math.sin(a)], [hc[0] + (R + l) * Math.cos(a), hc[1] - (R + l) * Math.sin(a)]], tt, tt + 0.03, 'cons', { alpha: d % 30 === 0 ? 0.9 : 0.6, width: 1.0, fade: keep });
        // (each 30th figured just past its tick, off the axes; a figure on a line or a name gives way)
        if (d % 30 === 0 && !this.plotMode && R >= 120) { const fa = a + 0.12, fr = R + 34; this.note(`${d}°`, hc[0] + fr * Math.cos(fa), hc[1] - fr * Math.sin(fa) + 6, tt + 0.03, { size: 15, align: 'center', col: 'ash', a: 0.6, give: true }); }
      }
      if (step <= R - 40 && step >= 48) {
        S(ring(hc[0], hc[1], step, step, 0, -TAU, 96), tc + 0.1, tc + 0.4, 'cons', { alpha: 0.45, width: 1.0, dash: 6, fade: keep });
        this.note('r = 1', hc[0] + step * 0.72 + 6, hc[1] + step * 0.72 + 18, tc + 0.35, { size: 17, col: 'ash', give: true });
      }
      S([[hc[0] - 14, hc[1]], [hc[0] + 14, hc[1]]], tc, tc + 0.05, 'cons', { alpha: 0.8 });
      S([[hc[0], hc[1] - 14], [hc[0], hc[1] + 14]], tc + 0.02, tc + 0.07, 'cons', { alpha: 0.8 });
      this.note(`r = ${num(R / step)}`, hc[0] + R * 0.7 + 8, hc[1] + R * 0.7 + 20, tc + 0.3, { size: 17, col: 'ash', give: true });
      this.heroLand = heroPlaced.t1;
    }
    // each part: its dashed box (or centre cross) set out ahead, the pen's line, its listing line hot as it is plotted
    // the whole drawing laid out first in faint construction line, part after part (a drafter's underdrawing), so
    // the sheet stands whole from the first second and the pen inks over it
    const tg = t0 + 0.35, per = clamp(1.1 / Math.max(1, screen.length), 0.04, 0.12);
    if (!this.plotMode) for (const { i, t1: b } of placed) S(screen[i]!, tg + i * per, tg + i * per + 0.3, 'cons', { alpha: 0.4, width: 1.0, dash: parts[i]!.p.dash ? 12 : 0, fade: (t) => 1 - prog(t, b, b + 0.5) });
    const maxArea = Math.max(1, ...screen.map((pts) => { const r = bboxOf(pts); return (r[2] - r[0]) * (r[3] - r[1]); }));
    for (const { i, t0: a, t1: b } of placed) {
      const q = parts[i]!, pts = screen[i]!, bb = bboxOf(pts), isHero = q.p.hero && i === heroI;
      const late = (t: number) => 1 - 0.65 * prog(t, b + 0.3, b + 1.2);
      if (q.centre) {
        const c = px(q.centre);
        S([[c[0] - 10, c[1]], [c[0] + 10, c[1]]], a - 0.2, a - 0.15, 'cons', { alpha: 0.75, fade: late });
        S([[c[0], c[1] - 10], [c[0], c[1] + 10]], a - 0.18, a - 0.13, 'cons', { alpha: 0.75, fade: late });
      } else if (pts.length > 2 && bb[2] - bb[0] > 30 && bb[3] - bb[1] > 30) S([[bb[0], bb[1]], [bb[2], bb[1]], [bb[2], bb[3]], [bb[0], bb[3]], [bb[0], bb[1]]], a - 0.24, a - 0.04, 'cons', { alpha: 0.3, dash: 9, fade: (t) => 1 - prog(t, b + 0.2, b + 0.9) });
      // (key lines by weight: the biggest part's outline heaviest, a small part's detail fine, the hero heavier still)
      const ar = Math.sqrt(((bb[2] - bb[0]) * (bb[3] - bb[1])) / maxArea);
      S(pts, a, b, isHero ? 'hero' : 'prim', { pen: true, ez: ease.inOutQuad, width: this.plotMode ? (isHero ? 2.6 : 1.9) : isHero ? 3.4 : 1.5 + 1.7 * clamp(ar), dash: q.p.dash ? 12 : 0 });
      listing.push([q.code, a, true]);
      // the hero hatched as a section once it stands; a part given `fill` hatched as a cut solid the other way
      if ((isHero || q.p.fill) && q.closed) {
        const hl = hatchOf(pts, isHero ? 13 : 11, isHero ? 45 : -45), th = b + 0.05, per = clamp(0.5 / Math.max(1, hl.length), 0.008, 0.03);
        hl.forEach(([u, v], j) => S([u, v], th + j * per, th + j * per + 0.05, isHero ? 'hatch' : 'cons', { width: isHero ? 1.2 : 1.0, alpha: isHero ? 1 : 0.75 }));
      }
    }
    // the construction behind the parts, as the TikZ sheet carries it: the largest parts' boxes carried to the axes by
    // dashed help lines, their edges figured where the lines meet the axes and their sizes on their corners, in the
    // axes' steps (the source's 0.60, 4.00); faint, and every figure gives way to a name or a line
    if (!this.plotMode) {
      const fig = (v: number) => v.toFixed(2), area = (i: number) => { const r = bboxOf(screen[i]!); return (r[2] - r[0]) * (r[3] - r[1]); };
      const big = parts.map((_, i) => i).filter((i) => parts[i]!.closed || parts[i]!.centre).sort((a, b) => (a === heroI && hasHero ? -1 : b === heroI && hasHero ? 1 : area(b) - area(a))).slice(0, 4);
      for (const i of big) {
        const [x0, y0, x1, y1] = bboxOf(screen[i]!), tb = placed.find((x) => x.i === i)!.t1 + 0.05, keep = (t: number) => 1 - 0.45 * prog(t, tb + 1.2, tb + 2.2);
        if (x1 - x0 < 24 || y1 - y0 < 24) continue;
        // (a help line only where it runs off the part to an axis, never across the part itself)
        const ox = origin[0] < x0 ? x0 - 6 : origin[0] > x1 ? x1 + 6 : null, oy = origin[1] > y1 ? y1 + 6 : origin[1] < y0 ? y0 - 6 : null;
        if (ox !== null) for (const [k, y] of [y0, y1].entries()) {
          S([[ox, y], [origin[0], y]], tb + k * 0.05, tb + 0.25 + k * 0.05, 'cons', { alpha: 0.5, dash: 7, fade: keep, ez: ease.outCubic });
          this.note(fig((origin[1] - y) / step), origin[0] + (origin[0] < x0 ? -10 : 10), y - 6, tb + 0.25, { size: 15, align: origin[0] < x0 ? 'right' : 'left', col: 'ash', a: 0.65, give: true });
        }
        if (oy !== null) for (const [k, x] of [x0, x1].entries()) {
          S([[x, oy], [x, origin[1]]], tb + 0.08 + k * 0.05, tb + 0.33 + k * 0.05, 'cons', { alpha: 0.5, dash: 7, fade: keep, ez: ease.outCubic });
          this.note(fig((x - origin[0]) / step), x + 6, origin[1] + (origin[1] > y1 ? -10 : 22), tb + 0.33, { size: 15, col: 'ash', a: 0.65, give: true });
        }
        this.note(`${fig((x1 - x0) / step)} x ${fig((y1 - y0) / step)}`, x1 + 8, y0 - 8, tb + 0.4, { size: 15, col: 'ash', a: 0.7, give: true });
      }
    }
    // the dimensions, ruled across their parts once the parts stand (under a wide part, beside a tall one)
    const dimsTaken: Rect[] = [...axisBoxes];
    const lastPart = placed.length ? Math.max(...placed.map((x) => x.t1)) : tp;
    parts.forEach((q, i) => {
      if (typeof q.p.dim !== 'string' || !q.p.dim.trim()) return;
      const pts = screen[i]!, [x0, y0, x1, y1] = bboxOf(pts), label = String(q.p.dim).slice(0, 12), td = lastPart + 0.1 + (dimsTaken.length - axisBoxes.length) * 0.15;
      const wide = x1 - x0 >= y1 - y0;
      // (above or under a wide part, right or left of a tall one: the first side where its value sits clear)
      const sides: [P, P][] = wide ? [[[x0, y0 - 26], [x1, y0 - 26]], [[x0, y1 + 26], [x1, y1 + 26]]] : [[[x1 + 26, y0], [x1 + 26, y1]], [[x0 - 26, y1], [x0 - 26, y0]]];
      for (const [a, b] of sides) if (this.dimension(a, b, label, td, dimsTaken, clear)) break;
    });

    // ---- the labels: each by the pen in a clear slot, on a short leader, in the order the parts were drawn (smaller
    // under a chart, where their band is narrow)
    const LB = this.plotMode ? 36 : LABEL;
    const taken: Rect[] = [this.plotMode ? [SAFE.left, SAFE.top, WIDE ? CH.R + 40 : SAFE.right, CH.B + 112] : [SAFE.left, SAFE.top, WIDE ? HEAD_R + 20 : SAFE.right, lstTop + Math.max(LROWS * LH, 102)], ...dimsTaken.slice(axisBoxes.length)];
    // (at most six names, the hero's first: more crowd the sheet; the rest stay plotted but unnamed, said out loud)
    const named = placed.filter(({ i }) => parts[i]!.label), keepI = new Set(named.filter(({ i }) => parts[i]!.p.hero).concat(named.filter(({ i }) => !parts[i]!.p.hero)).slice(0, 6).map(({ i }) => i));
    if (named.length > keepI.size) console.warn(`example-plotter: ${named.length - keepI.size} part label(s) past the six-name sheet are left off (${named.filter(({ i }) => !keepI.has(i)).slice(0, 3).map(({ i }) => `'${parts[i]!.label}'`).join(', ')}${named.length - keepI.size > 3 ? ', ...' : ''})`);
    const labelled = named.filter(({ i }) => keepI.has(i));
    // (a name's leader may land anywhere along its part: points every 24 px of it, those near the words' band first,
    // so a long line (a rail, a branch, a cable) is named where it passes the band, not only at its first point)
    const anchorOf = (pts: P[]) => {
      const out: P[] = [];
      for (let j = 1; j < pts.length; j++) { const a = pts[j - 1]!, b = pts[j]!, n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 24)); for (let m = j === 1 ? 0 : 1; m <= n; m++) out.push([lerp(a[0], b[0], m / n), lerp(a[1], b[1], m / n)]); }
      if (pts.length === 1) out.push(pts[0]!);
      const near = out.filter((q) => q[1] < CAPTIONS.top + 200);
      return near.length ? near : out;
    };
    const want = labelled.map(({ i }) => { const st2 = strokeText(parts[i]!.label.toUpperCase(), 'sans', LB); return { w: st2.width + 8, h: LB * 1.15, anchor: anchorOf(screen[i]!), st: st2 }; });
    const flowLabel = flowIn && typeof flowIn.label === 'string' && flowIn.label.trim() && flowU ? strokeText(capText('example-plotter', 'flow.label', flowIn.label.trim().toUpperCase(), 20), 'sans', LB) : null;
    const heroPoly = hasHero && parts[heroI]!.closed ? [screen[heroI]!] : [];
    // (a name sits on bare sheet: off every closed part, not only off its lines)
    const closedRings = parts.flatMap((q, i) => (q.closed && q.pts.length > 3 ? [[screen[i]!]] : []));
    const items = [...want.map((x) => ({ w: x.w, h: x.h, anchor: x.anchor })), ...(flowLabel ? [{ w: flowLabel.width + 8, h: LB * 1.15, anchor: anchorOf(flowU!.map(px)) }] : [])];
    // (a name with no clear slot is left out: the solver's least-bad place would sit on a line or inside a part)
    // (nor one set inside a closed part: a name on a part's face reads as a collision with it)
    const within = (c: P) => closedRings.some(([ring]) => ring!.reduce((n, a, k) => { const b = ring![(k + 1) % ring!.length]!; return (a[1] > c[1]) !== (b[1] > c[1]) && c[0] < a[0] + ((c[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1]) ? !n : n; }, false));
    const got = inkLabels(items, { segs, keep: taken, taken: axisBoxes, area: WORDS, avoid: heroPoly, masses: closedRings, margin: 10, gap: 10 }).map((g, j) => { const b: Rect = g ? [g.at[0], g.at[1] - items[j]!.h / 2, g.at[0] + items[j]!.w, g.at[1] + items[j]!.h / 2] : [0, 0, 0, 0]; return g && clear(b) && !within([g.at[0] + items[j]!.w / 2, g.at[1]]) ? g : null; });
    // (nor one whose leader runs through another name, or under whose words another's leader runs: a struck-through name)
    const boxOf = (j: number): Rect => [got[j]!.at[0] - 2, got[j]!.at[1] - items[j]!.h / 2, got[j]!.at[0] + items[j]!.w, got[j]!.at[1] + items[j]!.h / 2];
    const strikes = (j: number, k: number) => { const g = got[j]!, r = boxOf(k); for (let m = 1; m < 24; m++) { const x = lerp(g.from[0], g.to[0], m / 24), y = lerp(g.from[1], g.to[1], m / 24); if (x > r[0] && x < r[2] && y > r[1] && y < r[3]) return true; } return false; };
    for (let j = 0; j < got.length; j++) if (got[j] && got.some((o, k) => k < j && o && (strikes(j, k) || strikes(k, j)))) got[j] = null;
    let tl = Math.max(lastPart + 0.05, ...placed.map((x) => x.t1));
    // (the pen letters each name as soon as its part and the parts before it stand)
    labelled.forEach(({ i, t1 }, j) => {
      const g = got[j], st2 = want[j]!.st;
      if (!g) return;
      const ta = Math.max(t1 + 0.05, j ? tl : t1 + 0.05), from = landOn(parts[i]!.closed ? screen[i]! : null, g.from);
      S([from, g.to], ta, ta + 0.1, 'dim', { width: 1.7 });
      S(ring(from[0], from[1], 4, 4, 0, -TAU, 12), ta, ta + 0.04, 'dim', { width: 1.7 });
      const d = clamp(st2.total / 2600, 0.22, 0.6);
      this.plotText(st2, g.at[0] + 4, g.at[1] + st2.capHeight / 2, ta + 0.08, ta + 0.08 + d, parts[i]!.p.hero ? 'hero' : 'plot');
      tl = ta + 0.1 + d;
      void i;
    });

    // ---- a detail: where the sheet runs on under the caption band (9:16), the hero is drawn again there, enlarged, in a
    // frame tied to a dashed circle round it (a drafter's DETAIL A), its neighbours' lines cut at the frame's edge
    const allB = bboxOf(screen.flat()), dTop = Math.max(allB[3] + 70, CAPTIONS.bottom + 20), dBot = H - 150;
    // (never of a plain round hero: a lamp's circle enlarged in a box teaches nothing and reads as an orphan shape)
    if (hasHero && dBot - dTop > 220 && !(parts[heroI]!.centre && !parts[heroI]!.p.gear)) {
      const hb = bboxOf(screen[heroI]!), pad = Math.max(24, 0.15 * Math.max(hb[2] - hb[0], hb[3] - hb[1]));
      let f: Rect = [hb[0] - pad, hb[1] - pad, hb[2] + pad, hb[3] + pad], fw = f[2] - f[0], fh = f[3] - f[1];
      // (a modest inset tucked under the drawing, at most 640 x 400 px: never heavier than the drawing it serves)
      let k = Math.min((dBot - dTop - 20) / fh, 640 / fw, 400 / fh, 2.6);
      // (a hero too big to enlarge whole: its middle (a gear's hub, a tank's valve) at 2.2 times, where its
      // neighbours meet it, so the sheet's foot is never a dead band)
      const whole = k >= 1.5;
      if (!whole) { const c: P = [(hb[0] + hb[2]) / 2, (hb[1] + hb[3]) / 2]; k = 2.2; fw = 640 / k; fh = Math.min(400, dBot - dTop - 20) / k; f = [c[0] - fw / 2, c[1] - fh / 2, c[0] + fw / 2, c[1] + fh / 2]; }
      // (only where the hero has company: a detail of a lone band is an empty box)
      const company = screen.filter((pts) => pts.some((q, j) => { const p = pts[Math.max(0, j - 1)]!; for (let m = 0; m <= 8; m++) { const x = lerp(p[0], q[0], m / 8), y = lerp(p[1], q[1], m / 8); if (x > f[0] && x < f[2] && y > f[1] && y < f[3]) return true; } return false; })).length;
      if (k >= 1.5 && company >= (whole ? 2 : 3)) {
        // (tucked under the drawing it serves, not floating in the foot)
        const dc: P = [(field[0] + field[2]) / 2, dTop + (fh * k) / 2], fc: P = [(f[0] + f[2]) / 2, (f[1] + f[3]) / 2];
        const win: Rect = [dc[0] - (fw * k) / 2, dc[1] - (fh * k) / 2, dc[0] + (fw * k) / 2, dc[1] + (fh * k) / 2];
        const map = (q: P): P => [dc[0] + (q[0] - fc[0]) * k, dc[1] + (q[1] - fc[1]) * k];
        const inside = (q: P) => q[0] >= win[0] && q[0] <= win[2] && q[1] >= win[1] && q[1] <= win[3];
        const t0d = (placed.find((x) => x.i === heroI)?.t1 ?? tp) + 0.25, R0 = Math.hypot(fw, fh) / 2;
        S(ring(fc[0], fc[1], R0, R0, 0, -TAU, 96), t0d, t0d + 0.3, 'cons', { alpha: 0.8, width: 1.2, dash: 10 });
        S([[fc[0], fc[1] + R0], [dc[0], win[1]]], t0d + 0.25, t0d + 0.45, 'cons', { alpha: 0.6, width: 1.0, dash: 8 });
        S([[win[0], win[1]], [win[2], win[1]], [win[2], win[3]], [win[0], win[3]], [win[0], win[1]]], t0d + 0.2, t0d + 0.6, 'cons', { alpha: 0.8, width: 1.2 });
        let td = t0d + 0.45;
        screen.forEach((pts, i) => {
          const runs: P[][] = [];
          let cur: P[] = [];
          for (let j = 1; j < pts.length; j++) {
            const a = map(pts[j - 1]!), b = map(pts[j]!), n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4));
            for (let m = j === 1 ? 0 : 1; m <= n; m++) { const q: P = [lerp(a[0], b[0], m / n), lerp(a[1], b[1], m / n)]; if (inside(q)) cur.push(q); else if (cur.length) { runs.push(cur); cur = []; } }
          }
          if (cur.length) runs.push(cur);
          for (const r of runs) if (r.length > 1) { const L = lengths(r)[r.length - 1]!; S(r, td, td + clamp(L / 2200, 0.12, 0.6), i === heroI ? 'hero' : 'prim', { width: i === heroI ? 3 : 2, dash: parts[i]!.p.dash ? 12 : 0 }); td += 0.04; }
        });
      }
    }

    // ---- the flow: the pen rides what the mechanism moves, in the accent, an arrowhead at its end, pulses running on
    let tEnd = Math.max(tl, lastPart + 0.2);
    if (flowU) {
      const f = flowU.map(px), tf = Math.max(tEnd, this.said(flowIn!.word) ?? tEnd), L = lengths(f), d = clamp(L[L.length - 1]! / 1300, 0.4, 1.2);
      S(f, tf, tf + d, 'flow', { pen: true, width: 2.4, ez: ease.inOutQuad });
      const e = f[f.length - 1]!, pv = f[f.length - 2]!, ang = Math.atan2(e[1] - pv[1], e[0] - pv[0]);
      S([[e[0] - 22 * Math.cos(ang - 0.4), e[1] - 22 * Math.sin(ang - 0.4)], e, [e[0] - 22 * Math.cos(ang + 0.4), e[1] - 22 * Math.sin(ang + 0.4)]], tf + d, tf + d + 0.08, 'flow', { pen: true, width: 2.4 });
      this.flowPath = { pts: f, L, t0: tf + d };
      tEnd = tf + d + 0.1;
      const fg = got[want.length];
      if (flowLabel && fg) {
        S([fg.from, fg.to], tEnd, tEnd + 0.1, 'dim', { width: 1.7 });
        const dl = clamp(flowLabel.total / 2600, 0.22, 0.6);
        this.plotText(flowLabel, fg.at[0] + 4, fg.at[1] + flowLabel.capHeight / 2, tEnd + 0.08, tEnd + 0.08 + dl, 'hero');
        tEnd += 0.15 + dl;
      }
    }
    // the notes: figures in the accent, lettered beside the hero and underlined by the pen
    // (a figure a name already carries is not lettered twice)
    const squash = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const names = labelled.map(({ i }) => squash(parts[i]!.label));
    const noteSt = notesIn.filter((n) => n && typeof n.text === 'string' && n.text.trim() && !names.some((nm) => nm.includes(squash(String(n.text))))).slice(0, 2).map((n) => ({ n, st: strokeText(String(n.text).trim().slice(0, 14), 'sans', 64) }));
    const heroAnchor = hasHero ? anchorOf(screen[heroI]!) : screen.flat().filter((_, j) => j % 6 === 0);
    const gotN = inkLabels(noteSt.map((x) => ({ w: x.st.width + 16, h: 100, anchor: heroAnchor, reach: 520 })), { segs, keep: [...taken, ...got.flatMap((g, j) => { const w = j < want.length ? want[j]!.w : (flowLabel?.width ?? 0); return g ? [[g.at[0], g.at[1] - LB * 0.6, g.at[0] + w, g.at[1] + LB * 0.6] as Rect] : []; })], taken: axisBoxes, area: WORDS, avoid: heroPoly, masses: closedRings, margin: 10, gap: 14 });
    noteSt.forEach(({ n, st: ns }, j) => {
      const g = gotN[j];
      // (a figure the solver could only set across a line or on a part's face is left out, as a name is)
      const nb: Rect | null = g ? [g.at[0], g.at[1] - 40, g.at[0] + ns.width + 16, g.at[1] + 40] : null;
      if (!g || !nb || !clear(nb) || within([g.at[0] + ns.width / 2 + 8, g.at[1]])) { gotN[j] = null; return; }
      const ta = Math.max(tEnd, this.said(n.word) ?? tEnd), d = clamp(ns.total / 3000, 0.3, 0.8), base = g.at[1] + ns.capHeight / 2;
      // (on a short leader from the hero, as a name is: never a figure floating free)
      S([g.from, g.to], ta - 0.12, ta, 'dim', { width: 1.7 });
      S(ring(g.from[0], g.from[1], 4, 4, 0, -TAU, 12), ta - 0.12, ta - 0.08, 'dim', { width: 1.7 });
      this.plotText(ns, g.at[0] + 8, base, ta, ta + d, 'hero');
      S([[g.at[0] + 4, base + 16], [g.at[0] + 12 + ns.width, base + 16]], ta + d, ta + d + 0.15, 'flow', { pen: true, width: 2.2 });
      tEnd = ta + d + 0.2;
    });
    // the axes ruled with their breaks: under every name, figure and dimension
    ruleAxes([...dimsTaken.slice(axisBoxes.length), ...got.flatMap((g, j) => (g ? [[g.at[0], g.at[1] - items[j]!.h / 2, g.at[0] + items[j]!.w, g.at[1] + items[j]!.h / 2] as Rect] : [])), ...gotN.flatMap((g, j) => (g ? [[g.at[0], g.at[1] - 50, g.at[0] + noteSt[j]!.st.width + 16, g.at[1] + 50] as Rect] : []))]);
    // the construction's own figures (a radius) give way to every name,
    // dimension, axis number and line
    const overlap = (a: Rect, b: Rect) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
    const wordsAt: Rect[] = [...dimsTaken, ...got.flatMap((g, j) => (g ? [[g.at[0], g.at[1] - items[j]!.h / 2, g.at[0] + items[j]!.w, g.at[1] + items[j]!.h / 2] as Rect] : [])), ...gotN.flatMap((g, j) => (g ? [[g.at[0], g.at[1] - 50, g.at[0] + noteSt[j]!.st.width + 16, g.at[1] + 50] as Rect] : []))];
    this.notes = this.notes.filter((n) => {
      if (!n.give) return true;
      const w = measure(n.text, F.mono(n.weight ?? 400), n.size), x0 = n.align === 'center' ? n.x - w / 2 : n.align === 'right' ? n.x - w : n.x, b: Rect = [x0 - 2, n.y - n.size * 0.8, x0 + w + 2, n.y + n.size * 0.25];
      return clear(b) && !wordsAt.some((r) => overlap(b, r));
    });
    // (with no flow to ride, the pen goes back over the hero, inking it again, so a late still has it working a line,
    // never parked hot on the end of a name)
    if (!flowU && hasHero && !this.plotMode) {
      const hp = screen[heroI]!, d = clamp(lenOf(hp) / 700, 0.6, 2.2);
      for (let ta = tEnd + 0.2; ta + d < en; ta += d + 0.3) S(hp, ta, ta + d, 'hero', { pen: true, width: 3.4, alpha: 0.55, ez: ease.inOutQuad });
    }
    listing.push(['\\end{tikzpicture}', tEnd, false]);
    // the listing: the last six lines as they are printed, the one being plotted hot
    const shown = (t: number) => listing.filter((l) => l[1] <= t);
    if (!this.plotMode) this.listing = { rows: listing, top: lstTop, LH, rows0: LROWS, shown };
    this.pens.sort((a, b) => a.t0 - b.t0);
    // (the chart's pen is the curve's alone: the subject under it is inked hot, with no spark of its own)
    if (this.plotMode) { this.chart(P, t0, en); for (const s of this.strokes) s.pen = s === this.curve; this.pens = this.curve ? [this.curve] : []; }
    void en;
  }

  /**
   * loss.ts's chart, for example-plot: hairline axes shot out of the origin, ticks and their numbers staggering in,
   * dashed levels, the mono run header typed; the observed values plotted by the hot pen as one stroke that grows
   * until the shot ends, the line riding the curve where the pen has passed, each mark on a leader as the pen
   * reaches its reading.
   */
  private chart(P: Record<string, unknown>, t0: number, en: number) {
    const S = (pts: P[], a: number, b: number, kind: Kind, o: Partial<Pick<Stroke, 'pen' | 'alpha' | 'width' | 'dash' | 'duty' | 'ez'>> = {}) => this.addStroke(pts, a, b, kind, o);
    const obj = <T,>(v: unknown, d: T): T => (v && typeof v === 'object' && !Array.isArray(v) ? (v as T) : d);
    const given = Array.isArray(P.series) && P.series.length >= 2;
    // (a plot is a measurement, never the sample kettle: too few readings are refused, and under the kit's six a warning)
    if (this.plotMode && Array.isArray(P.series) && P.series.length < 2) throw new Error(`example-plot: series has ${P.series.length} reading(s): plot 6-60 observed values, never the sample curve`);
    if (this.plotMode && given && (P.series as unknown[]).length < 6) console.warn(`example-plot: series has ${(P.series as unknown[]).length} readings, under the kit's 6-60: the chart draws but is below the documented minimum`);
    const xIn = obj<AxisIn>(P.x, given ? {} : DEFAULT_PLOT.x), yIn = obj<AxisIn>(P.y, given ? {} : DEFAULT_PLOT.y);
    const nOr = (v: unknown, d: number) => (isNum(v) ? Number(v) : d);
    // the readings: values spread evenly from x.from to x.to, or [x, y] pairs; in order along x
    const full = given ? (P.series as unknown[]) : DEFAULT_PLOT.series;
    if (full.length > 400) console.warn(`example-plotter: ${full.length - 400} samples past the 400-sample capacity are dropped (kept entries 0..399 of ${full.length}; a mark past entry 399 lands on the last kept reading)`);
    const raw = full.slice(0, 400);
    let data = raw.flatMap((v): [number, number][] => (isNums(v, 2) ? [[Number(v[0]), Number(v[1])]] : !Array.isArray(v) && isNum(v) ? [[NaN, Number(v)]] : []));
    const n = data.length, xf = nOr(xIn.from, 0), xt = nOr(xIn.to, Math.max(1, n - 1));
    const placed = data.map(([x, y], i): [number, number] => [Number.isFinite(x) ? x : xf + ((xt - xf) * i) / Math.max(1, n - 1), y]);
    // (marks name submitted observations: the sort below moves entries, so each input index keeps its sorted seat)
    const order = placed.map((_, i) => i).sort((a, b) => placed[a]![0] - placed[b]![0]);
    const rank: number[] = new Array(n);
    order.forEach((input, sorted) => { rank[input] = sorted; });
    data = order.map((i) => placed[i]!);
    if (n < 2) return;
    const markAt = (i: number) => rank[clamp(Math.round(i), 0, n - 1)] ?? clamp(Math.round(i), 0, n - 1);
    // clean ticks fitted to what was observed (a log axis in decades), a step of headroom over the top reading
    const ys = data.map((d) => d[1]), y0 = Math.min(...ys), y1 = Math.max(...ys), log = !!boolParam('example-plotter', 'y.log', yIn.log) && y0 > 0;
    let yT: number[], yStep = 1;
    if (log) {
      const d0 = Math.floor(Math.log10(y0) + 1e-9);
      let d1 = Math.ceil(Math.log10(y1) - 1e-9);
      if (d1 - Math.log10(y1) < 0.2 || d1 === d0) d1++;
      yT = Array.from({ length: d1 - d0 + 1 }, (_, i) => 10 ** (d0 + i));
    } else {
      yStep = niceStep(Math.max(1e-9, y1 - y0 || Math.abs(y1) || 1) / 4);
      let lo = Math.floor(y0 / yStep + 1e-9) * yStep, hi = Math.ceil(y1 / yStep - 1e-9) * yStep;
      if (hi - y1 < 0.3 * yStep) hi += yStep;
      if (lo > 0 && lo <= yStep) lo = 0;
      yT = Array.from({ length: Math.round((hi - lo) / yStep) + 1 }, (_, i) => lo + i * yStep);
    }
    const xs = data.map((d) => d[0]), xStep = niceStep(Math.max(1e-9, Math.max(...xs) - Math.min(...xs)) / 5);
    const xLo = Math.floor(Math.min(...xs) / xStep + 1e-9) * xStep, xHi = Math.ceil(Math.max(...xs) / xStep - 1e-9) * xStep;
    const xT = Array.from({ length: Math.round((xHi - xLo) / xStep) + 1 }, (_, i) => xLo + i * xStep);
    const yLab = (v: number) => (log ? (v >= 1e9 ? `${v / 1e9}B` : v >= 1e6 ? `${v / 1e6}M` : v >= 1e3 ? `${v / 1e3}k` : String(Number(v.toPrecision(1)))) : tickText(v, yStep, yT[yT.length - 1]!));
    const mono = F.mono(400), TS = 21;
    const wTick = Math.max(...yT.map((v) => measure(yLab(v), mono, TS)));
    const yTitle = String(yIn.label ?? '').trim().toUpperCase().slice(0, 28) + (log && yIn.label ? ' (LOG)' : '');
    // (the plot's left edge leaves room for the turned axis title and the widest tick number inside the words' area)
    const L = Math.max(200, WORDS[0] + (yTitle ? 26 : 0) + 22 + wTick + 22), { T, B, R } = CH;
    const fy = (v: number) => (log ? Math.log10(v) : v), Y = (v: number) => B - ((fy(v) - fy(yT[0]!)) / (fy(yT[yT.length - 1]!) - fy(yT[0]!))) * (B - T);
    const X = (v: number) => L + ((v - xLo) / Math.max(1e-9, xHi - xLo)) * (R - L);

    // ---- the frame shoots out of the origin, ticks stagger after it
    S([[L, B], [L, T - 18]], t0, t0 + 0.3, 'frame', { ez: ease.outExpo, width: 1.4 });
    S([[L, B], [R + 10, B]], t0 + 0.02, t0 + 0.32, 'frame', { ez: ease.outExpo, width: 1.4 });
    yT.forEach((v, k) => {
      const y = Y(v), ta = t0 + 0.04 + k * 0.04;
      S([[L - 14, y], [L, y]], ta, ta + 0.18, 'frame', { ez: ease.outExpo, width: 1.3 });
      if (k < yT.length - 1) {
        const minor = log ? [2, 3, 4, 5, 6, 7, 8, 9].map((m) => Y(v * m)) : [Y(v + yStep / 2)];
        for (const my of minor) S([[L - 6, my], [L, my]], ta, ta + 0.18, 'axis', { width: 1.0 });
      }
      if (k > 0) S([[L + 8, y], [R, y]], ta + 0.05, ta + 0.45, 'grid', { dash: 26, duty: 0.22, ez: ease.outCubic, width: 1.0 });
      this.note(yLab(v), L - 22, y + 7, ta + 0.04, { size: TS, align: 'right', col: 'bone', a: 0.72, dur: 0.1 });
    });
    xT.forEach((v, i) => {
      const x = X(v), ta = t0 + 0.05 + i * 0.025;
      S([[x, B], [x, B + 12]], ta, ta + 0.17, 'frame', { ez: ease.outExpo, width: 1.3 });
      this.note(tickText(v, xStep, xT[xT.length - 1]!), x, B + 42, ta + 0.05, { size: TS, align: 'center', col: 'bone', a: 0.6, dur: 0.1 });
    });
    if (yTitle) {
      const size = 20, fit = (s: string) => measure(s, F.mono(500), size, 3) <= B - T - 20;
      let s = yTitle;
      while (s.length > 3 && !fit(s)) s = s.slice(0, -1);
      this.note(s, L - 22 - wTick - 26, T, t0 + 0.08, { size, weight: 500, align: 'right', col: 'bone', a: 0.75, dur: 0.3, rot: -Math.PI / 2, track: 3 });
    }
    const xTitle = String(xIn.label ?? '').trim().toUpperCase().slice(0, 26);
    if (xTitle) this.note(/[→>]$/.test(xTitle) ? xTitle : `${xTitle} →`, R, B + 92, t0 + 0.12, { size: 20, weight: 500, align: 'right', col: 'bone', a: 0.75, dur: 0.3, track: 3 });
    const run = String(P.run ?? (given ? '' : DEFAULT_PLOT.run)).trim();
    let runS = run;
    while (runS.length > 4 && measure(runS, mono, 20, 1) > R - L - 10) runS = runS.slice(0, -1);
    if (runS) this.note(runS, L + 14, T - 56, t0 + 0.1, { size: 20, col: 'ash', a: 0.9, dur: clamp(runS.length * 0.014, 0.3, 0.6), track: 1 });

    // ---- the readings, plotted by the hot pen as one stroke that grows until the shot ends (a hand's slight wobble)
    const pts = data.map(([x, y]): P => [X(x), Y(y)]), rough = clamp(nOr(P.rough, 0.35), 0, 1);
    const smooth: P[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)]!, p1 = pts[i]!, p2 = pts[i + 1]!, p3 = pts[Math.min(pts.length - 1, i + 2)]!, m = Math.max(3, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 5));
      for (let k = 0; k < m; k++) {
        const u = k / m, u2 = u * u, u3 = u2 * u, cr = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (-a + 3 * b - 3 * c + d) * u3);
        smooth.push([cr(p0[0], p1[0], p2[0], p3[0]), clamp(cr(p0[1], p1[1], p2[1], p3[1]), T - 10, B)]);
      }
    }
    smooth.push(pts[pts.length - 1]!);
    const dense = smooth.map(([x, y]): P => [x, clamp(y + rough * 6 * (0.6 * noise1(x * 0.06, 3) + 0.4 * noise1(x * 0.21, 7)), T - 10, B)]);
    const tC0 = this.said(P.penWord as string) ?? t0 + 0.45, tC1 = Math.max(tC0 + 1.2, en - 0.3);
    this.curve = S(dense, tC0, tC1, 'curve', { pen: true, width: 2.6 });
    const curve = this.curve;
    const reachX = (x: number) => { const i = dense.findIndex((q) => q[0] >= x); return i < 0 ? tC1 : curve.tD[i]!; };
    const yAt = (x: number) => { const i = smooth.findIndex((q) => q[0] >= x); if (i < 0) return smooth[smooth.length - 1]![1]; if (i === 0) return smooth[0]![1]; const a = smooth[i - 1]!, b = smooth[i]!; return lerp(a[1], b[1], (x - a[0]) / Math.max(1e-6, b[0] - a[0])); };

    // ---- the line riding the curve (over it where there is room, under it where there is not), set as the pen passes
    const fam = F.grotesk(100, 800);
    let words = String(P.line ?? (given ? '' : DEFAULT_PLOT.line)).trim().split(/\s+/).filter(Boolean).slice(0, 6), size = 0;
    const room = (R - L) * 0.94 - 34;
    const asked = [...words];
    while (words.length) { size = Math.min(108, (100 * room) / Math.max(1, layout(words.join(' '), fam, 100).width)); if (size >= 54) break; words.pop(); }
    if (words.length < asked.length) console.warn(`example-plotter: the line is too long to set at 54 px or more across the plot: dropped ${JSON.stringify(asked.slice(words.length).join(' '))}${words.length ? '' : ', so no line rides the curve'}; shorten it to 2-4 words`);
    const boxes: Rect[] = [];
    if (words.length) {
      const lay = layout(words.join(' '), fam, size), x0 = L + 34, cap = size * 0.74;
      const span = (gx: number, w: number, f: (a: number, b: number) => number, init: number) => { let v = init; for (let x = gx - w / 2 - 10; x <= gx + w / 2 + 10; x += 4) v = f(v, yAt(x)); return v; };
      const gl = lay.glyphs.filter((g) => g.ch.trim()).map((g) => { const gx = x0 + g.x + g.w / 2; return { g, gx, over: span(gx, g.w, Math.min, Infinity) - 18, under: span(gx, g.w, Math.max, -Infinity) + cap + 24 }; });
      const okOver = (b: number) => b - cap >= T - 34, okUnder = (b: number) => b + size * 0.2 <= B - 6;
      const side = gl.every((q) => okOver(q.over)) ? 'over' : gl.every((q) => okUnder(q.under)) ? 'under' : 'each';
      const base = gl.map((q) => (side === 'over' ? q.over : side === 'under' ? q.under : okOver(q.over) ? q.over : okUnder(q.under) ? q.under : Math.max(q.over, T - 34 + cap)));
      // (each glyph's word: the line's words joined by single spaces)
      const wordOf: number[] = [];
      words.forEach((w, wi) => { for (let k = 0; k <= w.length; k++) wordOf.push(wi); });
      gl.forEach((q, i) => {
        const wi = wordOf[q.g.i] ?? 0, tw = this.said(words[wi]), j = q.g.i - words.slice(0, wi).reduce((a, w) => a + w.length + 1, 0);
        const prevB = base[Math.max(0, i - 1)]!, nextB = base[Math.min(base.length - 1, i + 1)]!, dx = gl[Math.min(gl.length - 1, i + 1)]!.gx - gl[Math.max(0, i - 1)]!.gx;
        const ang = dx > 0 ? clamp(0.6 * Math.atan2(nextB - prevB, dx), -0.3, 0.3) : 0;
        this.ride.push({ ch: q.g.ch, x: q.gx, y: base[i]!, w: q.g.w, ang, t: Math.max((tw ?? tC0) + j * 0.035, reachX(q.gx)), fam, size });
        boxes.push([q.gx - q.g.w / 2, base[i]! - cap - 4, q.gx + q.g.w / 2, base[i]! + size * 0.22]);
      });
    }

    // ---- the marks: a ring on the reading, a leader, its words in mono, as the pen reaches it
    const marks = (Array.isArray(P.marks) ? (P.marks as MarkIn[]) : given ? [] : DEFAULT_PLOT.marks).filter((m) => m && typeof m.text === 'string' && m.text.trim() && Number.isFinite(Number(m.i))).slice(0, 3);
    const MS = 22, mf = F.mono(500);
    const segs: [P, P][] = [];
    for (let i = 2; i < dense.length; i += 2) segs.push([dense[i - 2]!, dense[i]!]);
    segs.push([[L, B], [L, T]], [[L, B], [R, B]]);
    const mt = marks.map((m) => String(m.text).trim().slice(0, 24));
    const got = inkLabels(marks.map((m, k) => ({ w: measure(mt[k]!, mf, MS, 1) + 12, h: 34, anchor: [pts[markAt(Number(m.i))]!] })), { segs, keep: boxes, taken: [[L, T - 80, R, T - 30]], area: [L + 12, T - 20, R, B - 12], margin: 8, gap: 10 });
    marks.forEach((m, k) => {
      const g = got[k], p = pts[markAt(Number(m.i))]!;
      if (!g) return;
      const tm = Math.max(reachX(p[0]) + 0.05, this.said(m.word) ?? 0);
      S(ring(p[0], p[1], 8, 8, 0, -TAU, 32), tm, tm + 0.12, 'dim', { width: 1.3 });
      S([g.from, g.to], tm + 0.08, tm + 0.2, 'dim', { alpha: 0.85, width: 1.1 });
      this.note(mt[k]!, g.at[0] + 6, g.at[1] + 8, tm + 0.16, { size: MS, weight: 500, col: 'bone', a: 0.95, dur: 0.25, track: 1 });
    });
  }

  private listing: { rows: [string, number, boolean][]; top: number; LH: number; rows0: number; shown: (t: number) => [string, number, boolean][] } | null = null;

  /** The title in one or two rows of technical capitals, as large as the safe width allows. */
  private titleRows(title: string) {
    if (!title) return { rows: [] as { text: string; st: ReturnType<typeof strokeText> }[], size: 0 };
    const T = title.toUpperCase(), maxW = HEAD_R - WORDS[0];
    const wAt = (t: string, size: number) => strokeText(t, 'sans', size).width;
    let size = Math.min(78, (100 * maxW) / Math.max(1, wAt(T, 100)));
    let rows = [T];
    if (size < 56) {
      const words = T.split(/\s+/);
      let best: string[] = [T], bestW = Infinity;
      for (let i = 1; i < words.length; i++) { const r = [words.slice(0, i).join(' '), words.slice(i).join(' ')], w = Math.max(...r.map((x) => wAt(x, 100))); if (w < bestW) { bestW = w; best = r; } }
      rows = best;
      size = Math.min(68, (100 * maxW) / Math.max(1, bestW));
    }
    size = Math.max(40, size);
    return { rows: rows.map((text) => ({ text, st: strokeText(text, 'sans', size) })), size };
  }

  private addStroke(pts: P[], t0: number, t1: number, kind: Kind, o: Partial<Pick<Stroke, 'pen' | 'alpha' | 'width' | 'dash' | 'duty' | 'fade' | 'ez'>> = {}): Stroke {
    const L = lengths(pts), tot = L[L.length - 1]!, ez = o.ez ?? ease.linear;
    // (when does the head reach point i: the ease inverted)
    const tD = L.map((l) => { const target = tot > 0 ? l / tot : 1; let lo = 0, hi = 1; for (let k = 0; k < 18; k++) { const m = (lo + hi) / 2; if (ez(m) < target) lo = m; else hi = m; } return t0 + (t1 - t0) * hi; });
    const s: Stroke = { pts, L, tot, t0, t1, kind, pen: o.pen ?? false, alpha: o.alpha ?? 1, width: o.width ?? 1.2, dash: o.dash ?? 0, duty: o.duty, fade: o.fade, ez, tD };
    this.strokes.push(s);
    if (s.pen) this.pens.push(s);
    return s;
  }
  /** A pen waypoint: the pen is at p at time t. */
  private wp(p: P, t: number, hold = 0) { this.addStroke([p, [p[0] + 1e-3, p[1]]], t, t + Math.max(1e-3, hold), 'cons', { pen: true, alpha: 0 }); }
  private note(text: string, x: number, y: number, t0: number, o: Partial<Omit<Note, 'text' | 'x' | 'y' | 't0'>> = {}) {
    this.notes.push({ text, x, y, t0, size: o.size ?? 18, dur: o.dur ?? clamp(0.012 * text.length + 0.05, 0.05, 0.5), col: o.col ?? 'ash', a: o.a ?? 0.9, align: o.align ?? 'left', hot: o.hot ?? 0, fade: o.fade, weight: o.weight, rot: o.rot, track: o.track, give: o.give });
  }
  /** Single-stroke technical lettering written by the pen (its hot tip at the end of a word half-written), baseline at y. */
  private plotText(st: ReturnType<typeof strokeText>, x: number, y: number, t0: number, t1: number, kind: Kind) {
    let acc = 0;
    st.strokes.forEach((sk, i) => {
      const len = st.lens[i]![st.lens[i]!.length - 1] ?? 0, a = t0 + ((t1 - t0) * acc) / Math.max(1, st.total), b = t0 + ((t1 - t0) * (acc + len)) / Math.max(1, st.total);
      acc += len;
      if (sk.length >= 2) this.addStroke(sk.map((q) => [x + q.x, y + q.y] as P), a, b, kind, { pen: true, width: 2.2 });
    });
  }
  /** An engineering dimension: extension ticks, arrowheads, its value centred beside it; only where the value sits in the words' area on bare sheet, off every line and figure (false: not drawn). */
  private dimension(a: P, b: P, label: string, t0: number, taken: Rect[], clear: (b: Rect) => boolean) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, nx = -uy, ny = ux;
    const m: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], vert = Math.abs(dy) > Math.abs(dx), w = measure(label, F.mono(500), 21);
    // (a tall part's value on the dimension's outer side: the side its normal points away from)
    const out = nx > 0 ? -1 : 1;
    const box: Rect = vert ? (out > 0 ? [m[0] + 10, m[1] - 14, m[0] + 14 + w, m[1] + 12] : [m[0] - 14 - w, m[1] - 14, m[0] - 10, m[1] + 12]) : [m[0] - w / 2 - 4, m[1] - 32, m[0] + w / 2 + 4, m[1] - 6];
    if (box[0] < WORDS[0] || box[2] > WORDS[2] || box[1] < WORDS[1] || box[3] > WORDS[3] || !clear(box) || taken.some((r) => r[0] < box[2] && r[2] > box[0] && r[1] < box[3] && r[3] > box[1])) return false;
    const D = (pts: P[], ta: number, tb: number) => this.addStroke(pts, ta, tb, 'dim', { alpha: 0.85, width: 1.1 });
    D([a, b], t0, t0 + 0.14);
    for (const [p, sg] of [[a, 1], [b, -1]] as const) {
      D([[p[0] + sg * ux * 12 + nx * 4, p[1] + sg * uy * 12 + ny * 4], p, [p[0] + sg * ux * 12 - nx * 4, p[1] + sg * uy * 12 - ny * 4]], t0 + 0.1, t0 + 0.14);
      D([[p[0] - nx * 10, p[1] - ny * 10], [p[0] + nx * 10, p[1] + ny * 10]], t0, t0 + 0.05);
    }
    taken.push(box);
    this.note(label, vert ? m[0] + 12 * out : m[0], vert ? m[1] + 7 : m[1] - 12, t0 + 0.12, { size: 21, weight: 500, align: vert ? (out > 0 ? 'left' : 'right') : 'center', col: 'bone', a: 0.9, dur: 0.1 });
    return true;
  }

  /** Where the pen is at t (sheet px): on its stroke, or travelling between strokes as a plotter's rapid move. */
  private penAt(t: number): P {
    let prev: Stroke | null = null;
    for (const s of this.pens) {
      if (t < s.t0) {
        const from = prev ? prev.pts[prev.pts.length - 1]! : s.pts[0]!, to = s.pts[0]!, tPrev = prev ? prev.t1 : s.t0 - 1;
        const dur = Math.min(s.t0 - tPrev, clamp(0.08 + Math.hypot(to[0] - from[0], to[1] - from[1]) * 0.00025, 0.08, 0.3));
        const k = ease.inOutCubic(clamp((t - (s.t0 - dur)) / Math.max(1e-4, dur)));
        return [lerp(from[0], to[0], k), lerp(from[1], to[1], k)];
      }
      if (t <= s.t1) return at(s.pts, s.L, s.ez(clamp((t - s.t0) / Math.max(1e-4, s.t1 - s.t0))) * s.tot);
      prev = s;
    }
    // done: the pen rides the flow again (or goes round the hero), so it is never parked
    const fp = this.plotMode ? null : this.flowPath;
    if (fp) { const tot = fp.L[fp.L.length - 1]!, per = clamp(tot / 900, 0.8, 2.2), u = ((t - fp.t0) / per) % 1; return at(fp.pts, fp.L, ease.inOutQuad(u) * tot); }
    return prev ? prev.pts[prev.pts.length - 1]! : [W / 2, H / 2];
  }
  /** Is the pen working (drawing, not travelling or parked) at t. */
  private penDown(t: number) { return this.pens.some((s) => s.alpha > 0 && t >= s.t0 && t <= s.t1) || (!this.plotMode && !!this.flowPath && t > this.flowPath.t0 && t > (this.pens[this.pens.length - 1]?.t1 ?? 0)); }

  /** The camera: a slow push onto the drawing, leaning a hair toward the pen. */
  private cam(t: number): [number, number, number] {
    const st = this.ctx.start, en = this.ctx.end, k = ease.inOutQuad(clamp((t - st) / Math.max(1, en - st)));
    const p = this.penAt(t);
    return [W / 2 + (p[0] - W / 2) * 0.015, H / 2 + (p[1] - H / 2) * 0.012, 1 + 0.015 * k];
  }

  override dispose() { this.lines.dispose(); this.fx.dispose(); this.text.texture.dispose(); this.bg.dispose(); }

  override render(f: Frame, out: THREE.WebGLRenderTarget): PostOverrides {
    const { renderer, comp } = this.ctx, t = f.t, [ccx, ccy, z] = this.cam(t);
    const toS = (p: P): P => [(p[0] - W / 2) * z + ccx, (p[1] - H / 2) * z + ccy];
    const pen = toS(this.penAt(t)), ignite = prog(t, this.tIgnite - 0.012, this.tIgnite + 0.01), down = this.penDown(t);

    // ---- the sheet
    const u = this.bg.u;
    (u.uCam!.value as THREE.Vector3).set(ccx, ccy, z);
    (u.uOrigin!.value as THREE.Vector3).set(this.axisO[0], this.axisO[1], this.s);
    u.uReveal!.value = 240 * ease.outCubic(prog(t, this.tIgnite + 0.1, this.tIgnite + 2.2));
    (u.uPen!.value as THREE.Vector3).set(pen[0], pen[1], ignite * (down ? 1 : 0.5));
    u.uGrid!.value = this.plotMode ? 0 : 1;
    this.bg.render(renderer, out);

    // ---- the drawing (open.ts drawStrokes: the head white-hot, cooling through the accent to its ink)
    const L = this.lines;
    L.clear();
    const bone = LIN.bone, ash = LIN.ash, sig = LIN.signal, emb = LIN.ember;
    for (const s of this.strokes) {
      if (t < s.t0 || s.alpha <= 0) continue;
      const ga = s.fade ? clamp(s.fade(t)) : 1;
      if (ga <= 0.002) continue;
      const head = s.ez(clamp((t - s.t0) / Math.max(1e-4, s.t1 - s.t0))) * s.tot;
      let base: RGB, a0: number, hot: number;
      switch (s.kind) {
        case 'axis': base = ash; a0 = 0.55; hot = 0.8; break;
        case 'cons': base = ash; a0 = 0.5; hot = 0.6; break;
        case 'dim': base = ash; a0 = 0.85; hot = 0.5; break;
        case 'hatch': base = sig; a0 = 0.5; hot = 1; break;
        case 'hero': case 'flow': base = sig; a0 = 1; hot = 1; break;
        case 'frame': base = bone; a0 = 0.8; hot = 0.3; break;
        case 'grid': base = LIN.graphite; a0 = 0.5; hot = 0; break;
        case 'curve': base = sig; a0 = 1; hot = 1; break;
        default: base = bone; a0 = 0.86; hot = 1;
      }
      const A = a0 * s.alpha * ga;
      let prev: P | null = null, acc = 0;
      for (let i = 0; i < s.pts.length; i++) {
        let p = s.pts[i]!, stop = false;
        if (s.L[i]! > head) { if (i === 0) break; p = at(s.pts, s.L, head); stop = true; }
        const cur = toS(p);
        if (prev) {
          const segLen = Math.hypot(cur[0] - prev[0], cur[1] - prev[1]), age = t - Math.min(s.tD[i]!, t);
          // (a white-hot length behind the head, then the accent cooling slowly to the line's own colour, so a still shows
          // the heat running back along what was just drawn)
          const h1 = hot * Math.exp(-age / (this.plotMode ? 0.06 : 0.12)), h2 = hot * Math.exp(-age / (this.plotMode ? 0.9 : 0.85)), kc = Math.exp(-age / 0.16);
          // (loss.ts drawTrail: the curve's fresh end white-hot, cooling fast to the accent it keeps)
          const col: RGB = s.kind === 'curve' ? [lerp(sig[0] * 1.35, 4, kc), lerp(sig[1] * 1.35, 2.1, kc), lerp(sig[2] * 1.35, 0.9, kc)] : [base[0] * (1 - h2) + sig[0] * 1.5 * h2 + emb[0] * 2.8 * h1, base[1] * (1 - h2) + sig[1] * 1.5 * h2 + emb[1] * 2.8 * h1, base[2] * (1 - h2) + sig[2] * 1.5 * h2 + emb[2] * 2.8 * h1];
          const al = Math.min(1, A + h2 * 0.8 * ga), wd = s.width * (1 + 0.7 * h1);
          if (s.dash > 0) {
            let u0 = 0;
            while (u0 < segLen) {
              const du = s.dash * (s.duty ?? 0.55), ph = (acc + u0) % s.dash, on = ph < du, run = Math.min(segLen - u0, on ? du - ph : s.dash - ph);
              if (on && run > 0.05) { const a1 = u0 / segLen, b1 = (u0 + run) / segLen; L.seg2(lerp(prev[0], cur[0], a1), lerp(prev[1], cur[1], a1), lerp(prev[0], cur[0], b1), lerp(prev[1], cur[1], b1), wd, col, al); }
              u0 += Math.max(run, 0.05);
            }
          } else L.seg2(prev[0], prev[1], cur[0], cur[1], wd, col, al);
          acc += segLen;
        }
        prev = cur;
        if (stop) break;
      }
    }
    // the flow keeps working: pulses running along it, hot, three at a time
    const fp = this.flowPath;
    if (fp && t > fp.t0) {
      const tot = fp.L[fp.L.length - 1]!, per = clamp(tot / 900, 0.8, 2.2);
      for (let j = 0; j < 3; j++) {
        const u0 = ((t - fp.t0) / per + j / 3) % 1, I = Math.min(1, (t - fp.t0) / 0.3);
        let prev: P | null = null;
        for (let q = 0; q <= 8; q++) {
          const cur = toS(at(fp.pts, fp.L, Math.max(0, u0 * tot - 70 + (q / 8) * 70)));
          if (prev) L.seg2(prev[0], prev[1], cur[0], cur[1], 3.2, [emb[0] * 3 * I * q / 8, emb[1] * 3 * I * q / 8, emb[2] * 3 * I * q / 8], 1);
          prev = cur;
        }
      }
    }
    L.render(renderer, out);

    // ---- type: the prompt, the ticks, the title block, the listing, the dimensions (mono, typed)
    const T = this.text, tf = T.at({ t });
    if (T.stale(tf)) {
      T.clear();
      const c = T.ctx;
      c.setTransform(z, 0, 0, z, ccx - (W / 2) * z, ccy - (H / 2) * z);
      c.textBaseline = 'alphabetic';
      for (const n of this.notes) {
        if (tf < n.t0) continue;
        const ga = n.fade ? clamp(n.fade(tf)) : 1;
        if (ga <= 0.003) continue;
        if (n.x < WORDS[0] - 40 || n.x > WORDS[2] + 40 || n.y < WORDS[1] || n.y > WORDS[3] + 4) continue;
        const shown = Math.floor(n.text.length * clamp((tf - n.t0) / Math.max(0.01, n.dur)) + 1e-3);
        if (shown <= 0) continue;
        c.font = font(F.mono(n.weight ?? 400), n.size);
        c.textAlign = n.align;
        c.letterSpacing = `${n.track ?? 0}px`;
        // (a turned axis title: fitted to its axis where it was set, fading in)
        if (n.rot) { c.save(); c.translate(n.x, n.y); c.rotate(n.rot); c.fillStyle = rgba(n.col, n.a * ga * clamp((tf - n.t0) / Math.max(0.01, n.dur))); c.fillText(n.text, 0, 0); c.restore(); c.letterSpacing = '0px'; continue; }
        const s = n.align === 'left' ? n.text.slice(0, shown) : n.text;
        // (a word that would cross the safe area's edge is left out, never cut)
        const w = measure(n.text, F.mono(n.weight ?? 400), n.size, n.track ?? 0), x0 = n.align === 'left' ? n.x : n.align === 'right' ? n.x - w : n.x - w / 2;
        if (x0 < WORDS[0] - 2 || x0 + w > WORDS[2] + 2) { c.letterSpacing = '0px'; continue; }
        c.fillStyle = rgba(n.col, n.a * ga);
        c.fillText(s, n.x, n.y);
        if (shown < n.text.length && n.align === 'left') { c.fillStyle = rgba('signal', ga); c.fillRect(n.x + measure(s, F.mono(n.weight ?? 400), n.size, n.track ?? 0) + 3, n.y - n.size * 0.74, n.size * 0.55, n.size * 0.88); }
        c.letterSpacing = '0px';
      }
      // the line riding the curve: each glyph springs up where the pen has passed, white-hot, cooling to bone
      for (const g of this.ride) {
        if (tf < g.t) continue;
        const ap = ease.outBack(clamp((tf - g.t) / 0.16));
        c.save();
        c.translate(g.x, g.y);
        c.rotate(g.ang);
        c.scale(1, 0.3 + 0.7 * ap);
        c.font = font(g.fam, g.size);
        c.textAlign = 'left';
        c.fillStyle = heatCss(Math.exp(-(tf - g.t) / 0.28), 1);
        c.fillText(g.ch, -g.w / 2, 0);
        c.restore();
      }
      // the listing: its last rows, the one being plotted hot
      const lst = this.listing;
      if (lst) {
        const rows = lst.shown(tf).slice(-lst.rows0), fam = F.mono(400), maxW = TB_X - 24 - WORDS[0];
        rows.forEach(([txt, t0, isPart], ri) => {
          // (a long line set smaller first; only past 12 px is its tail cut)
          const size = clamp((18 * maxW) / Math.max(1, measure(txt, fam, 18)), 12, 18);
          let s = txt;
          while (s.length > 4 && measure(s, fam, size) > maxW) s = s.slice(0, -2);
          if (s !== txt) s = s.slice(0, -1) + '…';
          const typed = Math.floor(s.length * clamp((tf - t0) / 0.12));
          const hk = isPart ? 1 - prog(tf, t0 + 0.2, t0 + 0.9) : 0;
          c.font = font(fam, size);
          c.textAlign = 'left';
          c.fillStyle = hk > 0.02 ? mixCss('signal', 'ash', 1 - hk, 0.95) : rgba(ri === 0 && !isPart ? 'bone' : 'ash', 0.78);
          c.fillText(s.slice(0, typed), WORDS[0], lst.top + 18 + ri * lst.LH);
        });
      }
      // the sheet's crop marks
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.strokeStyle = rgba('bone', 0.55);
      c.lineWidth = 1.5;
      c.beginPath();
      if (!this.plotMode) for (const [x, y, sx, sy] of [[34, 34, 1, 1], [W - 34, 34, -1, 1], [34, H - 34, 1, -1], [W - 34, H - 34, -1, -1]] as const) { c.moveTo(x, y + sy * 34); c.lineTo(x, y); c.lineTo(x + sx * 34, y); }
      c.stroke();
      T.upload();
    }
    comp.draw(renderer, T.texture, out);

    // ---- the pen: a hot trail, sputtering sparks and the spark head
    const X = this.fx;
    X.clear();
    if (ignite > 0) {
      let prev = pen, trail = 0;
      // (the head's trail: white-hot at the tip, through the ember, dimming to nothing within ~260 px; only while the
      // pen is down, and a jump (the flow's ride starting over) ends it, so a rapid move leaves no streak)
      for (let i = 1; i <= 24; i++) {
        const tt = t - i * 0.007;
        if (tt < this.tIgnite || !this.penDown(tt)) break;
        const q = toS(this.penAt(tt)), k = 1 - i / 25, wh = clamp((k - 0.7) / 0.3);
        if (Math.hypot(q[0] - prev[0], q[1] - prev[1]) > 60) break;
        trail += Math.hypot(q[0] - prev[0], q[1] - prev[1]);
        const fade = 1 - clamp((trail - 170) / 90);
        if (fade <= 0) break;
        X.seg2(prev[0], prev[1], q[0], q[1], 2.2 * k + 0.6, [0, 1, 2].map((c) => (emb[c]! * (1 - wh) + 1.2 * wh) * 3 * k * fade) as [number, number, number], k * fade);
        prev = q;
      }
      const burst = pulse(t, this.tIgnite, 0.16);
      // (sparks fly only off ink being laid: a rapid move between strokes strews none across the sheet)
      sparks(X, t, (tb) => (tb < this.tIgnite || (tb > this.tIgnite + 0.2 && !this.penDown(tb)) ? null : (() => { const q = toS(this.penAt(tb)); return { x: q[0], y: q[1] }; })()), { rate: 130 + 700 * burst * 0.6, intensity: 1, speed: 260 + 420 * burst, seed: 17, life: 0.5 });
      spark(X, pen[0], pen[1], t, { scale: 1.45 + 1.5 * burst + 0.4 * pulse(t, this.heroLand, 0.12), intensity: ignite * (down ? 1.15 : 0.7) });
    }
    X.render(renderer, out);

    // ---- post: the ignition punch, a punch as the hero lands
    const punch = 0.012 * pulse(t, this.tIgnite, 0.09) + (this.heroLand > 0 ? 0.01 * pulse(t, this.heroLand, 0.08) : 0);
    const shakeA = 7 * pulse(t, this.tIgnite, 0.07);
    return { bloom: 0.72 - 0.3 * pulse(t, this.tIgnite, 0.25), bloomThreshold: 0.82, flash: 0.012 * pulse(t, this.tIgnite, 0.03), shake: [shakeA * noise1(t * 45, 3), shakeA * noise1(t * 51, 4)], zoom: 1 + punch, ca: 1.0 };
  }
}

/** A css colour between two palette roles. */
function mixCss(a: string, b: string, k: number, alpha = 1) {
  const pa = rgba(a).match(/\d+/g)!.map(Number), pb = rgba(b).match(/\d+/g)!.map(Number);
  return `rgba(${[0, 1, 2].map((i) => Math.round(pa[i]! + (pb[i]! - pa[i]!) * k)).join(',')},${alpha})`;
}

