// EXAMPLE (a starting point, not a look): THE SUBJECT DRAWN OR PAINTED BY HAND AS IT IS SAID, ITS OBJECT ACTING THE
// SENTENCE OUT. One picture on one sheet that fills the 9:16 frame: the subject's own parts (the thing itself, its
// places, its mechanism, a person at work), made stage by stage as a painter works (inkReveal: the big masses, then the
// shapes on them, the detail, the texture), each on its word if it has one; in a line look each drawn on by one pen
// and filled after its outline (hatched by a hand, its tone falling off to the light; crossed or engraved in the darks;
// coloured in with a marker), in a painted look each laid in by its own material, pixel by pixel (a wash floods in, a
// dry brush drags lane by lane, a gouge cuts, a spot ink prints down the sheet); its label written beside it; then on
// the stressed word the object does what the sentence says (a level rises, a drop falls, a part pops in, tilts,
// squeezes, drops, slides, leaves), in poses stepped at 12 a second inside the 30 fps render while the camera creeps
// on smoothly; a figure is written in the accent and ringed. Every shape is built once in init (each its own seed) by
// graphics/ink.ts; nothing appears that is not drawn, painted or does not act.
// also: `inkLine(a, b, opts)` (a line from a to b as an InkShape, drawn and revealed like the rest of the ink kit);
//   `scalePath(d, k)` (SVG path data scaled by k: a traced shape at the size it is drawn); `inkTip(s, t, t0)` (where
//   the pen is, for a spark or a hand riding it); `InkPicture` (made new with picture, rect, {start, said, until}: a picture of
//   words drawn part by part as each is said); `lettered(on)` (a note's lettering for `inkWrite` on a drawing's sheet)
// with: the real subject in ink: `alphaOutline(mediaCanvas(cut))` via `toScreen` into `inkPoly(contour, {closed:
//   true})`, `drawInk` on twos (moving: the clip `Matte`'s `cut.frame(ct).outline`); a ring or note riding a tracked
//   point: `ride(c, {follow, m, view, ct}, () => drawInk(...))`; an icon by hand, the brand's own glyph first:
//   `inkPath(iconPath(name, size), o)`; the brand's mark traced from `alphaOutline(mediaCanvas(logo))`; a word on a
//   tracked page: `inkWrite` into a `planeLayer`, `drawOnPlane` on `trackAt`; over footage (the layer is transparent);
//   a spark or hand riding the pen: `inkTip(s, t, t0)`.
// options: every shape (inkRect, inkEllipse, inkPoly, inkArrow, inkPath) {seed, hand, bow, pen, width, ink, fill, fillInk, gap (hatch px), angle (hatch degrees), tone,
//   fillWidth, twice, outline, light, screen (hatch held on screen under a zoom), role, part}; inkFill {mode, union,
//   paint, res, ...the same}; a painted fill's paint {blend, fade (a second colour it grades into), strength, angle,
//   soft, edge (wet-edge dark), gran (pigment in the tooth), vary, bloom (back-runs), dry, lane, length (a carve's
//   cut), dotsInk, shift (out of register), from, along (paint along a stroke), light, clip (only inside these
//   polygons)}; inkWrite {on, size, font 'felix' | 'script' | 'tech', ink, color, width, dur, align, pen, alpha, knock
//   (a patch of ground under it), nib 'marker' | 'brush' | 'technical', caps, texture (never read)}; inkScrawl {size,
//   font, color, width, scribble, until, align, seed}; inkPicture {start, said, until, on, pen, font, wordsAbove,
//   labelTop, labelInset, width, pace, labelSize, fill, labelMode (one callout slot cycled), ghostAll}.
// params: { look?: one of ink's INK_LOOKS (default 'brush'); pick the one the film's look names:
//     the libraries' own: rough (rough.js on a white page: wobbling, overshooting outlines gone round twice, its own
//       hachure and cross-hatch in each part's fillInk, its words lettered by the same line: a diagram drawn by hand),
//       pen (perfect-freehand's bold round pen on white: each shape one stroke round, the ink pooling wide where the
//       hand slows (setting off, a corner, the stop) and running lean where it cruises, every letter the same; drawn on
//       as the pen moves, each fill a flat pale tint of its fillInk: a doodled icon, a word written fast);
//     drawn in line: whiteboard (a bullet marker on a bone board, every outline gone round twice), notebook (pencil
//       on cream: it wanders, lifts, goes over a line twice), brush (a brush pen on cream, thick and thin), engraving (a burin on bone paper, three
//       crossing sets by tone), charcoal (in the paper's tooth on newsprint, crossed in the darks);
//     painted: watercolor (transparent glazes on cold-press, wet edges, granulation, no line: compose in overlapping
//       washes, a dark blot on a pale one), penwash (a fineliner drawing, then washes spilling past its line, on card),
//       drybrush (opaque dry-brush planes with combed ends on cream; set each plane's `paint.angle`: a jacket's lit
//       half one way, its dark half another), linocut (a black key block cut by V-gouges, a light block with ridges
//       left standing, one spot colour; give the black block first, then the light things on it), riso (spot inks in
//       grain with halftone shade, overprinting, a loose navy key line after) and cyanotype (a brushed Prussian-blue
//       coat as a `bleed` part with fill 'dry', then pale objects that blocked the sun),
//   title?: string (at most 5 words, written across the top), titleWord?: string,
//   print?: boolean (the whole frame printed through one fixed halftone screen at 45 degrees, its plates 2-3 px out
//     of register: a storybook print),
//   parts?: Part[] (in drawing order: back to front; the defaults only exercise the API: draw the subject's own parts),
//   notes?: { text: string (at most 16 chars), at: [x, y] (near the thing it sizes), word?: string,
//     ring?: boolean (default true) }[] (the figures, in the accent: '200 L a week', '3 m higher'),
//   accent?: '#RRGGBB' (the one accent: notes, accent fills and inks; default the film's),
//   fit?: false (the picture composed edge to edge on the board, never scaled on 9:16: a painting, its subject above
//     the board's y 1316 (FLOOR on 9:16, over the caption band) and only its ground under it; on another
//     frame the board is fitted whole into it, centred on the paper),
//   image?: 'media/<file>' (a photo the drawing is made on, cover-fitted, in place of the paper: no demo parts; in
//     rough and pen the page stays white and the photo is never pasted: draw what it shows as parts),
//   scrawl?: { text: string (1-3 words), word?: string (it arrives on), leave?: string (it leaves on; default 0.45 s
//     before the end), at?: [x, y] (its middle, on the board: the same place in the frame on any frame), size?: px (default 150), color?: '#RRGGBB',
//     font?: a stroke font (default 'script', joined up) }[] (a word
//     lettered by hand on the picture where it belongs, at 15 drawings a second: a scribble growing in, the letters
//     boiling, a scribble out; graphics/ink.ts inkScrawl) }
// Part: one shape key, in drawing px (0,0 top left, y down; draw on a 1080 x 1920 board): rect: [x, y, w, h] |
//   ellipse: [cx, cy, rx, ry] | poly: [[x, y], ...] (closed) | line: [[x, y], ...] (open; painted looks paint it as a
//   stroke `width` px wide) | arrow: [[x0, y0], [x1, y1]] (+ curve?: -0.4..0.4) | path: string (SVG path data: a
//   tap's spout, a coast, a gear's teeth); and fill?: 'hatch' | 'cross' | 'engrave' | 'marker' | 'solid' (laid after
//   its outline; in a painted look every part takes the look's paint, or 'wash' | 'dry' | 'carve' | 'grain' named
//   here), tone?: 0..1 (the fill's darkness; default by the light), outline?: false (the fill alone: a sea, a
//   shadow), ink?: 'type' | 'accent' | '#RRGGBB' (its outline), fillInk?: the same (its paint's or fill's colour;
//   default 'accent'), angle?: number (its hatch's, degrees), paint?: { angle, strength, soft, edge, gran, bloom, dry,
//   lane, fade, dotsInk, shift, blend } (ink's InkPaintOpts: a wash's feather and wet edge, a brush's way and lane, a
//   carve's cut density and row spacing, a sky's fade colour), stage?: 'masses' | 'shapes' | 'detail' | 'texture'
//   (when a painter makes it; default 'shapes'), bleed?: true (a backdrop painted edge to edge on the board (as `fit: false` places it), never fitted
//   or labelled: a sky, a sea, a wall, a block), width?: px (a painted stroke's), cut?: true (a paper cut-out: torn
//   from card in its fillInk, a stitch sewn round it, no ink outline unless outline: true), label?: string (at most 3
//   words and 26 characters: a longer label is cut and warned), labelAt?: [x, y], word?: string (made as this word is said; default in its stage), group?: string (parts
//   of one group act together), pivot?: [x, y] (what it turns and scales about; default its middle), acts?: Act[],
//   clip?: [[x, y], ...] (a painted part only inside this polygon: a cheek inside the face; left out of a line look).
// Or a figure, drawn whole as a painter makes it (planes, then features, then dry touches; one group, its label and
//   word on the whole; px as above): head: { at, size: [w, h], tilt?, turn?: -1..1, light?: -1 | 1, skin?, lit?,
//   shade?, warm?, ear?, hair?, hairShade?, glasses?, beard?, beardShade? } | hand: { at, size, angle?, grip?: false
//   (laid out, steadying), cuff?, holds?: { to, from?, kind?: 'chopsticks' | 'stick', ink? } } | jacket: { neck,
//   shoulders: [xl, yl, xr, yr], bottom, lit?, shade?, dark?, shirt?, collar?, light? } | bowl: { at: [cx, rimY],
//   size, band?, inside?, noodles?: { lift? } | null } | bottle: { at: [x, base], size, colour?, label?: { ink, from,
//   to, mark? }, cap? } | cup: { at: [cx, base], size, level?, tea? } | toaster: { at: [cx, base], size, slice?: 0..1,
//   toast?: 0..1, on?: { warm?, bend?, trip?, pop? } (words), labels?: { strip?, latch?, element?, slice? } } (a
//   pop-up toaster opened up: slots, lever, bread, the element, the bimetal strip and its latch) | walker: { hip, h,
//   facing?: 1 | -1, stride?, top?, legs?, skin?, hair?, holds?: 'can' } (a figure walking, an arm held out).
// Act (what the object does, on its word: plan one per sentence, on the stressed word): { word?: string (else
//   `at`, seconds after the part is drawn), kind: 'pop' (it appears whole, 8% over and back, in 4 frames) | 'drop'
//   (falls in from above and settles) | 'rise' (from below) | 'slide' (in from the right) | 'leave' (out to the
//   right) | 'squeeze' (a squash and stretch pulse) | 'tilt' (turns to `deg` about its pivot and holds) | 'move'
//   (travels `by` [dx, dy] px from its word until the part's next act or the plate's end:
//   a train running down its block, a box riding the hoist, a piston on its stroke) | 'fill' (its fill's level
//   rises or falls to `to`, 0..1 of its height, over the same span: a tank to 0.7, a glass to the brim) | 'fall' (a
//   copy falls `dy` px from it every `every` s, a drip, a coin; until its next act or the end) }.
// Draw the thing itself working, never boxes standing for steps: in a line look 6-16 parts, in a painted look the
// whole picture edge to edge (a bleed backdrop, then 20-60 parts: masses, shapes, detail), its real outlines as
// paths, the hero larger than what serves it, one act a sentence on its stressed word, a proportion drawn as a level
// or a size. Its mechanism is seen mid-action: give the part that does the work a 'move' or 'fill' (it is still on its
// way when the frame is seen), a 'fall' for what flows. Compose for the frame's shape: on a tall frame the parts
// span the board from y 300 to 1800 (stack what is wide: the signal over its track, the section under the ground, the
// parts of a chain one under the next), never one band across its middle; on 16:9 a fitted drawing is laid across (it
// is fitted whatever its shape), the stages of a chain side by side. Its two stills: one while the working part is half way
// through its move or fill (a cue word plus about half its span), one after the next act has begun: two different
// states of the mechanism, never the same finished picture twice.
// The drawing (its parts that are not `bleed`) is fitted to the frame (scaled to the board's width or height, up to
// 1.5x, centred under the title; a short one sits up under it). Words are read only in the safe area over the captions (x 90..930, y 250..1340 on 9:16): every
// label is placed there by one solver (inkLabels: never on another label, a leader under 260 px, off the drawing's
// lines); in a painted look it is lettered in the medium (the look's face, nib and ink, no patch under it), in the
// paper's colour where the paint under it is too dark for its ink, in the key's where too light.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { SAFE, READ_FOOT } from '../engine/spoken';
import { clamp, smootherstep, cadence, lerp, ease, mulberry32 } from '../engine/util';
import { catmull } from '../engine/graphics/ink';
import { MIN_LABEL, endsOnLittleWord } from '../engine/legible';
import { W, H, K, TK, FIT, REEL } from '../format';
import { loadImage, mediaCanvas, type Media } from '../engine/media';
import { STROKE_FONTS, strokeText, type StrokeFontName } from '../engine/stroke';
import {
  Cam2D, Ground, ScreenPrint, paperGround, piece, bbox, inkRect, inkPath, inkArrow, inkEllipse, inkPoly, inkFill, drawInk, inkWrite, inkWidth, inkLabels, PENS, capText,
  inkTube, inkTooth, inkReveal, inkScrawl, INK_LOOKS, INK_STAGES,
  type InkShape, type InkFillMode, type Ink, type InkOpts, type InkPaintOpts, type InkStage, type InkLook, type InkLookSpec,
} from '../engine/graphics';
/** This scene's own floor: its words end 24 px over READ_FOOT (the safe area's foot on 9:16, over the caption band). */
const FLOOR = READ_FOOT - 24;

type P = [number, number];
type Rect = [number, number, number, number];

type ActKind = 'pop' | 'drop' | 'rise' | 'slide' | 'leave' | 'squeeze' | 'tilt' | 'move' | 'fill' | 'fall';
interface Act { word?: string; at?: number; kind: ActKind; deg?: number; to?: number; every?: number; dy?: number; by?: P }
export interface Part { rect?: Rect; ellipse?: Rect; poly?: P[]; line?: P[]; arrow?: [P, P]; curve?: number; path?: string; fill?: InkFillMode; tone?: number; outline?: boolean; ink?: Ink; fillInk?: Ink; angle?: number; paint?: InkPaintOpts; stage?: InkStage; bleed?: boolean; width?: number; cut?: boolean; label?: string; labelAt?: P; word?: string; group?: string; pivot?: P; acts?: Act[]; clip?: P[]; head?: HeadSpec; hand?: HandSpec; jacket?: JacketSpec; bowl?: BowlSpec; bottle?: BottleSpec; cup?: CupSpec; toaster?: ToasterSpec; walker?: WalkerSpec }
interface Note { text: string; at: P; word?: string; ring?: boolean }
interface Scrawl { text: string; word?: string; leave?: string; at?: P; size?: number; color?: string; font?: StrokeFontName }

/** The defaults only exercise the API: a leaky tap filling a bathtub in a week, the drip falling on "wastes", the level rising on "bathtub", "every" and "week". */
const DEFAULT_PARTS: Part[] = [
  { path: 'M 60 600 L 470 600 C 590 600 670 670 676 790 L 678 850 L 572 850 L 570 800 C 566 735 530 700 470 700 L 60 700 Z', fill: 'hatch', fillInk: 'type', word: 'tap', group: 'tap' },
  { rect: [380, 516, 52, 86], fill: 'solid', fillInk: 'type', group: 'tap' },
  { path: 'M 280 488 C 280 462 296 452 322 452 L 490 452 C 516 452 532 462 532 488 C 532 514 516 524 490 524 L 322 524 C 296 524 280 514 280 488 Z', fill: 'cross', fillInk: 'type', group: 'tap', label: 'worn washer', labelAt: [720, 430] },
  { ellipse: [625, 905, 18, 26], fill: 'solid', fillInk: 'accent', word: 'leaky', acts: [{ word: 'wastes', kind: 'fall', dy: 560, every: 0.55 }] },
  { path: 'M 96 1208 L 984 1208 C 996 1208 1004 1218 1000 1232 C 996 1480 880 1650 696 1672 L 384 1672 C 200 1650 84 1480 80 1232 C 76 1218 84 1208 96 1208 Z', fill: 'hatch', fillInk: 'type', tone: 0.3, label: 'bathtub', labelAt: [860, 1130], word: 'bathtub' },
  { path: 'M 132 1238 C 150 1238 176 1238 200 1240 L 880 1240 C 904 1238 930 1238 948 1238 C 952 1470 848 1612 690 1632 L 390 1632 C 232 1612 128 1470 132 1238 Z', fill: 'marker', fillInk: 'accent', outline: false, acts: [{ word: 'bathtub', kind: 'fill', to: 0.34 }, { word: 'every', kind: 'fill', to: 0.68 }, { word: 'week', kind: 'fill', to: 0.97 }] },
  { path: 'M 246 1650 C 230 1700 214 1740 196 1772 L 270 1772 C 280 1736 300 1700 318 1664 Z', fill: 'solid', fillInk: 'type' },
  { path: 'M 834 1650 C 850 1700 866 1740 884 1772 L 810 1772 C 800 1736 780 1700 762 1664 Z', fill: 'solid', fillInk: 'type' },
];
const DEFAULT_NOTES: Note[] = [{ text: '200 L a week', at: [760, 1060], word: 'week' }];

const isP = (p: unknown): p is P => Array.isArray(p) && p.length === 2 && p.every((v) => Number.isFinite(v));
const isPts = (v: unknown): v is P[] => Array.isArray(v) && v.length >= 2 && v.every(isP);
const isNums = (v: unknown, n: number): v is Rect => Array.isArray(v) && v.length === n && v.every((x) => Number.isFinite(x));
const FILLS: InkFillMode[] = ['hatch', 'cross', 'engrave', 'marker', 'solid', 'wash', 'dry', 'carve', 'grain'];
const PAINTS: InkFillMode[] = ['wash', 'dry', 'carve', 'grain'];
/** Where a word may sit (the safe area over the captions), kept 10 px in for the camera's creep. */
// (a label's lettering reaches past its box's foot: on another frame it keeps 30 px over the captions; 9:16 keeps its own 18)
const WORDS0: Rect = [SAFE.left + 10, SAFE.top + 60, SAFE.right - 10, READ_FOOT - (REEL ? 18 : 30 * K)];
// (off 9:16 the margin is thin: the area is drawn in toward the middle by the creep's 3%, so a word it carries out stays in)
const WORDS: Rect = REEL ? WORDS0 : [W / 2 - (W / 2 - WORDS0[0]) / 1.03, H / 2 - (H / 2 - WORDS0[1]) / 1.03, W / 2 + (WORDS0[2] - W / 2) / 1.03, H / 2 + (WORDS0[3] - H / 2) / 1.03];
const LABEL = 56 * TK;
/** The title's baseline, under the top of the safe area. */
const TITLE_Y = SAFE.top + 90 * K;
/** A polygon's area (its first ring's), px². */
const areaOf = (q: P[]) => Math.abs(q.reduce((a, p, i) => { const n = q[(i + 1) % q.length]!; return a + p[0] * n[1] - n[0] * p[1]; }, 0)) / 2;

// ---- the figures and things a film reuses: each a compound part laid down as a painter makes it (planes, then
// features, then dry touches), returned as plain parts in drawing px. head, hand, jacket, bowl, bottle and cup are
// ported from claude-drawing-skill's drybrush.py, walker from its editorial_ideas.py (MIT, Copyright (c) 2026 cloveric). ----

const r1 = (v: number) => Math.round(v * 10) / 10;
/** A unit frame: (-1..1, -1..1) of a w x h box centred at (cx, cy), turned `tilt` degrees, to drawing px. */
const frameOf = (cx: number, cy: number, w: number, h: number, tilt = 0) => {
  const a = (tilt * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return (q: P[]): P[] => q.map(([u, v]) => { const x = (u * w) / 2, y = (v * h) / 2; return [r1(cx + x * c - y * s), r1(cy + x * s + y * c)]; });
};
const smooth = (q: P[]): P[] => catmull(q, true).map(([x, y]) => [r1(x), r1(y)]);
const oval = (cx: number, cy: number, rx: number, ry: number, n = 20): P[] => Array.from({ length: n }, (_, i) => [r1(cx + Math.cos((i / n) * 2 * Math.PI) * rx), r1(cy + Math.sin((i / n) * 2 * Math.PI) * ry)]);
const pathOf = (rings: P[][]) => rings.map((q) => `M ${q.map((p) => `${p[0]} ${p[1]}`).join(' L ')} Z`).join(' ');
const angOf = (q: P[]) => (Math.atan2(q[q.length - 1]![1] - q[0]![1], q[q.length - 1]![0] - q[0]![0]) * 180) / Math.PI;
/** '#RRGGBB' mixed toward another by u (0..1). */
const toward = (a: string, b: string, u: number) => '#' + [0, 2, 4].map((i) => Math.round(lerp(parseInt(a.slice(1 + i, 3 + i), 16), parseInt(b.slice(1 + i, 3 + i), 16), clamp(u))).toString(16).padStart(2, '0')).join('');
/** A colour's luminance 0..1 ('#RRGGBB'; null for a palette name). */
const lumOf = (c: string) => { const m = /^#([0-9a-f]{6})$/i.exec(c); if (!m) return null; const n = parseInt(m[1]!, 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
const insidePoly = (q: P[], [x, y]: P) => { let n = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const a = q[i]!, b = q[j]!; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) n = !n; } return n; };
/** A painted plane: no ink line, its paint's way and lane, only inside `clip`. */
const plane = (poly: P[], fillInk: string, stage: InkStage, paint: InkPaintOpts, clip?: P[]): Part => ({ poly, fillInk, outline: false, stage, paint, ...(clip ? { clip } : {}) });
/** A brush stroke along a path, `width` px. */
const stroke = (line: P[], width: number, fillInk: string, stage: InkStage, paint: InkPaintOpts = {}, clip?: P[]): Part => ({ line, width: r1(width), fillInk, outline: false, stage, paint: { angle: angOf(line), dry: 0.45, ...paint }, ...(clip ? { clip } : {}) });
/** Dry strokes dragged over a region (drybrush.py's scumble): `n` of them, `len` and `wid` px ranges, at `angle` (or by place). */
function scumble(region: P[], ink: string, n: number, len: [number, number], wid: [number, number], angle: number | ((p: P) => number), seed: number, stage: InkStage = 'texture'): Part[] {
  const R = mulberry32(seed), [x0, y0, x1, y1] = bbox(region), out: Part[] = [];
  for (let k = 0, tries = 0; k < n && tries < n * 30; tries++) {
    const p: P = [x0 + R() * (x1 - x0), y0 + R() * (y1 - y0)];
    if (!insidePoly(region, p)) continue;
    const a = ((typeof angle === 'number' ? angle : angle(p)) + (R() - 0.5) * 16) * (Math.PI / 180), L = (len[0] + R() * (len[1] - len[0])) / 2, d: P = [Math.cos(a) * L, Math.sin(a) * L], bend = (R() - 0.5) * L * 0.2;
    out.push(stroke([[r1(p[0] - d[0]), r1(p[1] - d[1])], [r1(p[0] - d[1] * bend / L), r1(p[1] + d[0] * bend / L)], [r1(p[0] + d[0]), r1(p[1] + d[1])]], wid[0] + R() * (wid[1] - wid[0]), ink, stage, { dry: 0.6, strength: 0.85 }, region));
    k++;
  }
  return out;
}

/** A head (drybrush.py's head, glasses and beard): `at` its middle, `size` [w, h] px; `turn` -1..1 moves the features to a side; light -1 from the viewer's left. */
export interface HeadSpec { at: P; size: P; tilt?: number; turn?: number; light?: number; skin?: string; lit?: string; shade?: string; warm?: string; ear?: string | null; hair?: string | null; hairShade?: string; glasses?: string | null; beard?: string | null; beardShade?: string; seed?: number }
export function headParts(o: HeadSpec): Part[] {
  if (!isP(o.at) || !isP(o.size)) return [];
  const [cx, cy] = o.at, [w, h] = o.size, tilt = Number(o.tilt) || 0, turn = clamp(Number(o.turn) || 0, -1, 1), L = Number(o.light) > 0 ? 1 : -1, sx = -L, seed = Number(o.seed) || 31;
  const skin = o.skin ?? '#BF9A6C', lit = o.lit ?? '#DCB48A', shade = o.shade ?? '#5A3521', warm = o.warm ?? '#E65A37', brown = '#3B2417', P = frameOf(cx, cy, w, h, tilt), out: Part[] = [];
  const face = smooth(P([[-0.8, -0.78], [-0.35, -0.98], [0.1, -1], [0.55, -0.92], [0.86, -0.62], [0.96, -0.18], [0.92, 0.28], [0.74, 0.66], [0.42, 0.92], [0.02, 1], [-0.42, 0.92], [-0.74, 0.66], [-0.92, 0.28], [-0.96, -0.2]]));
  out.push(plane(face, skin, 'shapes', { angle: tilt - 90, lane: w * 0.3, dry: 0.25, gran: 0.15 }));
  // the shadow plane down the side away from the light, the brow's band, the lit forehead and cheek, a warm cheek
  const tb = 0.34 * sx + turn * 0.3;
  out.push(plane(P([[tb + 0.12 * sx, -0.95], [1.1 * sx, -0.95], [1.1 * sx, 0.95], [0.25 * sx + turn * 0.2, 1.05], [tb + 0.02 * sx, 0.55], [tb + 0.14 * sx, 0.25], [tb - 0.02 * sx, -0.05], [tb + 0.1 * sx, -0.4]]), shade, 'shapes', { angle: tilt - 90 + 8 * sx, lane: w * 0.16, dry: 0.45, gran: 0.3 }, face));
  out.push(plane(P([[-0.9, -0.3], [0.9, -0.3], [0.9, -0.06], [-0.9, -0.02]]), shade, 'detail', { angle: tilt, lane: h * 0.08, dry: 0.5, gran: 0.4, strength: 0.7 }, face));
  out.push(plane(smooth(P([[-0.15 * sx + turn * 0.3, -0.9], [-0.85 * sx, -0.7], [-0.9 * sx, 0.15], [-0.55 * sx, 0.45], [-0.2 * sx + turn * 0.3, 0.2], [-0.12 * sx + turn * 0.3, -0.35]])), lit, 'shapes', { angle: tilt - 90 - 10 * sx, lane: w * 0.14, dry: 0.55, gran: 0.45, strength: 0.9 }, face));
  out.push(plane(smooth(P([[-0.66 * sx, 0.14], [-0.42 * sx + turn * 0.2, 0.1], [-0.36 * sx + turn * 0.2, 0.3], [-0.5 * sx, 0.42], [-0.68 * sx, 0.36]])), warm, 'detail', { angle: tilt - 70, lane: w * 0.06, dry: 0.55, gran: 0.45, strength: 0.8 }, face));
  if (o.ear !== null) {
    const ex = 0.97 * sx;
    out.push(plane(smooth(P([[ex - 0.06 * sx, -0.22], [ex + 0.16 * sx, -0.28], [ex + 0.2 * sx, 0.1], [ex + 0.08 * sx, 0.32], [ex - 0.06 * sx, 0.26]])), o.ear ?? '#BC6845', 'shapes', { angle: tilt - 90, lane: w * 0.1, dry: 0.35, gran: 0.2 }));
    out.push(plane(P([[ex + 0.02 * sx, -0.12], [ex + 0.12 * sx, -0.1], [ex + 0.1 * sx, 0.16], [ex, 0.12]]), shade, 'detail', { angle: tilt - 90, lane: 8, dry: 0.4, strength: 0.8 }));
  }
  // the nose: its shadow side, a lit bridge, a warm tip, the shadow under it
  const nx = turn * 0.32;
  out.push(plane(smooth(P([[nx, -0.22], [nx + 0.1 * sx, -0.2], [nx + 0.2 * sx, 0.12], [nx + 0.22 * sx, 0.36], [nx + 0.02 * sx, 0.4], [nx + 0.02 * sx, 0.1]])), brown, 'detail', { angle: tilt - 90, lane: w * 0.06, dry: 0.35, gran: 0.2 }));
  out.push(stroke(P([[nx - 0.03 * sx, -0.16], [nx - 0.05 * sx, 0.1], [nx - 0.08 * sx, 0.3]]), w * 0.06, lit, 'detail'));
  const tip = P([[nx + 0.04 * sx, 0.34]])[0]!;
  out.push(plane(oval(tip[0], tip[1], w * 0.075, h * 0.045, 14), warm, 'detail', { lane: 10, dry: 0.35, strength: 0.9 }));
  out.push(plane(P([[nx - 0.1 * sx, 0.4], [nx + 0.24 * sx, 0.38], [nx + 0.18 * sx, 0.46], [nx - 0.06 * sx, 0.47]]), brown, 'detail', { lane: 8, dry: 0.4, strength: 0.9 }));
  // cropped hair over the top and down the temples, its shadow side, dry strands
  if (o.hair) {
    const hp = smooth(P([[-1, -0.2], [-0.98, -0.7], [-0.82, -0.96], [-0.3, -1.06], [0.3, -1.06], [0.82, -0.96], [0.98, -0.7], [1, -0.2], [0.9, -0.22], [0.86, -0.55], [0.5, -0.66], [0, -0.7], [-0.5, -0.66], [-0.86, -0.55], [-0.9, -0.22]]));
    out.push(plane(hp, o.hair, 'detail', { angle: tilt - 90 - 12 * sx, lane: w * 0.06, dry: 0.5, gran: 0.4 }));
    out.push(plane(P([[0.3 * sx, -1.3], [1.3 * sx, -1.3], [1.3 * sx, 0], [0.45 * sx, 0]]), o.hairShade ?? '#BDB7A6', 'detail', { angle: tilt - 80 * sx, lane: w * 0.06, dry: 0.6, gran: 0.5, strength: 0.9 }, hp));
    out.push(...scumble(hp, o.hair, 10, [0.08 * w, 0.2 * w], [0.02 * w, 0.04 * w], tilt - 90, seed + 1));
  }
  out.push(...scumble(P([[-0.7 * sx, -0.62], [-0.35 * sx, -0.75], [-0.3 * sx, -0.45], [-0.62 * sx, -0.38]]), '#EFE8D6', 4, [0.12 * w, 0.3 * w], [0.03 * w, 0.05 * w], tilt - 80 * sx, seed + 2));
  const eyes = P([[-0.42 + turn * 0.25, -0.12], [0.42 + turn * 0.25, -0.12]]);
  // rough glasses: thick dry frames, a heavier top bar, the bridge, the arm to the ear, a tint and one glint
  if (o.glasses) {
    const g = o.glasses, fw = 0.07 * w, lw = 0.34 * w, lh = 0.19 * h;
    eyes.forEach(([ex, ey], k) => {
      const far = (k === 1) === (L < 0), Q = frameOf(ex, ey, lw * (far ? 0.86 : 1), lh, tilt);
      const outer = smooth(Q([[-1, -1], [1, -1], [1, 0.75], [0.6, 1], [-0.6, 1], [-1, 0.75]])), inner = smooth(Q([[-0.8, -0.52], [0.8, -0.52], [0.82, 0.52], [0.52, 0.78], [-0.52, 0.78], [-0.82, 0.52]]));
      out.push({ ...plane(inner, '#5A3521', 'detail', { angle: tilt - 90, lane: 12, dry: 0.5, strength: 0.22, blend: 'multiply' }) });
      out.push({ path: pathOf([outer, inner]), fillInk: g, outline: false, stage: 'detail', paint: { angle: tilt, lane: fw * 1.2, dry: 0.4, gran: 0.2 } });
      const bar = 0.8 * fw / lh;
      out.push(plane(Q([[-1.08, -1.12], [1.08, -1.12], [1.04, -1 + bar], [-1.04, -1 + bar]]), g, 'detail', { angle: tilt, lane: fw, dry: 0.4, gran: 0.2 }));
      if (!far) out.push(stroke([Q([[-0.5, -0.25]])[0]!, Q([[-0.05, -0.38]])[0]!], fw * 0.8, '#EFE8D6', 'texture', { dry: 0.6, strength: 0.8 }));
    });
    const [[lx, ly], [rx, ry]] = eyes as [P, P];
    out.push(stroke([[r1(lx + lw * 0.45), r1(ly - lh * 0.35)], [r1((lx + rx) / 2), r1((ly + ry) / 2 - lh * 0.5)], [r1(rx - lw * 0.4), r1(ry - lh * 0.35)]], fw * 0.9, g, 'detail', { dry: 0.3 }));
    const [ax, ay] = L < 0 ? [rx, ry] : [lx, ly];
    out.push(stroke([[r1(ax - L * lw * 0.48), r1(ay - lh * 0.4)], P([[0.98 * -L, -0.18]])[0]!], fw * 0.85, g, 'detail'));
  }
  // a beard brushed downward, fanning past its edge, its shadow side, the moustache under the nose
  if (o.beard) {
    const b = o.beard, bs = o.beardShade ?? '#E2D9C3', wd = 0.96, len = 0.12;
    const bm = smooth(P([[-0.9 * wd, 0.25], [-0.5 * wd + nx, 0.5], [nx, 0.56], [0.5 * wd + nx, 0.5], [0.9 * wd, 0.25], [0.82 * wd, 0.7], [0.45 * wd, 1 + len * 0.7], [nx * 0.5, 1 + len], [-0.45 * wd, 1 + len * 0.7], [-0.82 * wd, 0.7]]));
    out.push(plane(bm, b, 'detail', { angle: tilt + 90, lane: w * 0.1, dry: 0.6, gran: 0.45 }));
    out.push(plane(P([[0.35 * sx + nx, 0.3], [1.2 * sx, 0.3], [1.2 * sx, 1.6], [0.2 * sx, 1.6]]), bs, 'detail', { angle: tilt + 90, lane: w * 0.08, dry: 0.6, gran: 0.5, strength: 0.85 }, bm));
    const mid = P([[nx, 0.5]])[0]!, fan = (p: P) => tilt + 90 - 28 * clamp((p[0] - mid[0]) / (w * 0.5), -1, 1);
    out.push(...scumble(bm, b, 22, [0.1 * w, 0.3 * w], [0.025 * w, 0.055 * w], fan, seed + 3));
    out.push(...scumble(bm, bs, 6, [0.08 * w, 0.2 * w], [0.02 * w, 0.04 * w], fan, seed + 4));
    for (const k of [-1, 1]) out.push(stroke(P([[nx + 0.04 * k, 0.48], [nx + 0.24 * k, 0.5], [nx + 0.42 * k, 0.6]]), w * 0.12, b, 'detail', { dry: 0.55 }));
  }
  return out;
}

/** A hand from the thumb side (drybrush.py's): `at` its middle, `size` px, `angle` the way the fingers point; `grip` a fist (round a utensil), else laid out (steadying a bowl); `holds` a utensil from behind the hand to its tip. */
export interface HandSpec { at: P; size: number; angle?: number; grip?: boolean; skin?: string; lit?: string; shade?: string; cuff?: string | null; holds?: { to: P; kind?: 'chopsticks' | 'stick'; ink?: string; from?: P }; seed?: number }
export function handParts(o: HandSpec): Part[] {
  if (!isP(o.at) || !(Number(o.size) > 0)) return [];
  const [x, y] = o.at, size = Number(o.size), angle = Number(o.angle) || 0, grip = o.grip !== false, P = frameOf(x, y, size, size * 0.85, angle);
  const skin = o.skin ?? '#BF9A6C', lit = o.lit ?? '#DCB48A', shade = o.shade ?? '#5A3521', out: Part[] = [];
  // (the utensil first: the hand closes over it)
  if (o.holds && isP(o.holds.to)) {
    const from = isP(o.holds.from) ? o.holds.from : P([[-0.6, -0.7]])[0]!, ink = o.holds.ink ?? '#E2D9C3', to = o.holds.to;
    out.push(stroke([from, to], size * 0.075, ink, 'detail', { dry: 0.2 }));
    if (o.holds.kind !== 'stick') out.push(stroke([[r1(from[0] + size * 0.15), r1(from[1] + size * 0.24)], [r1(to[0] + size * 0.07), r1(to[1] + size * 0.06)]], size * 0.066, '#EFE8D6', 'detail', { dry: 0.2 }));
  }
  const reach = grip ? 0.92 : 1.35, back = smooth(P([[-1, -0.4], [-0.2, -0.56], [0.45, -0.56], [0.45, 0.62], [-0.2, 0.55], [-0.95, 0.38]]));
  out.push(plane(back, lit, 'detail', { angle, lane: size * 0.14, dry: 0.4, gran: 0.3 }));
  [[-0.44, -0.14], [-0.14, 0.16], [0.16, 0.46], [0.46, 0.76]].forEach(([v0, v1], i) => {
    const x1 = reach - 0.06 * i * (grip ? 1 : -1);
    out.push(plane(smooth(P([[0.28, v0! + 0.02], [x1 - 0.12, v0!], [x1, v0! + 0.06], [x1 + 0.04, (v0! + v1!) / 2], [x1, v1! - 0.04], [x1 - 0.12, v1!], [0.28, v1! - 0.02]])), [skin, lit, skin, shade][i]!, 'detail', { angle, lane: size * 0.08, dry: 0.4, gran: 0.3 }));
    if (i) out.push(stroke(P([[0.34, v0!], [x1 - 0.08, v0! + 0.01]]), size * 0.04, '#3B2417', 'texture', { dry: 0.45, strength: 0.85 }));
  });
  out.push(plane(smooth(P([[-0.6, -0.46], [0.1, -0.7], [0.6, -0.72], [0.74, -0.58], [0.3, -0.44], [-0.4, -0.3]])), lit, 'detail', { angle: angle - 8, lane: size * 0.08, dry: 0.4 }));
  out.push(stroke(P([[-0.2, -0.44], [0.55, -0.56]]), size * 0.035, shade, 'texture', { dry: 0.5, strength: 0.8 }));
  out.push(stroke(P([[0.3, -0.3], [0.36, 0.4]]), size * 0.07, '#EFE8D6', 'texture', { dry: 0.65, strength: 0.7 }));
  if (o.cuff) out.push(plane(P([[-1.14, -0.46], [-0.88, -0.5], [-0.86, 0.5], [-1.12, 0.46]]), o.cuff, 'detail', { angle: angle + 90, lane: size * 0.1, dry: 0.4 }));
  return out;
}

/** A jacket in planes (drybrush.py's): `neck` the throat, `shoulders` [xl, yl, xr, yr], `bottom` its lowest y; the lit half brushed one way, the dark half another, a shirt's V, lapels, a collar. */
export interface JacketSpec { neck: P; shoulders: [number, number, number, number]; bottom: number; lit?: string; shade?: string; dark?: string; shirt?: string; collar?: string | null; light?: number; lapel?: number; open?: number; seed?: number }
export function jacketParts(o: JacketSpec): Part[] {
  if (!isP(o.neck) || !isNums(o.shoulders, 4) || !Number.isFinite(o.bottom)) return [];
  const [nx, ny] = o.neck, [xl, yl, xr, yr] = o.shoulders, W = xr - xl, bottom = o.bottom, ls = Number(o.light) > 0 ? 1 : -1, R = mulberry32(Number(o.seed) || 21);
  const lit = o.lit ?? '#14566B', shade = o.shade ?? '#173A57', dark = o.dark ?? '#0C1611', open = o.open ?? 0.07, vh = (o.lapel ?? 0.18) * W * 0.9, out: Part[] = [];
  const body: P[] = [[xl + W * 0.08, yl - W * 0.02], [nx - W * 0.12, ny - W * 0.03], [nx + W * 0.12, ny - W * 0.03], [xr - W * 0.08, yr - W * 0.02], [xr + W * 0.03, yr + W * 0.12], [xr + W * 0.06, bottom], [xl - W * 0.06, bottom], [xl - W * 0.03, yl + W * 0.12]].map(([a, b]) => [r1(a!), r1(b!)] as P);
  const mid = nx + W * 0.02 * -ls, far = ls < 0 ? xr + 80 : xl - 80, near = ls < 0 ? xl - 80 : xr + 80;
  const darkHalf: P[] = [[mid, ny - 60], [far, ny - 60], [far, bottom + 5], [mid, bottom + 5]], litHalf: P[] = [[mid, ny - 60], [near, ny - 60], [near, bottom + 5], [mid, bottom + 5]];
  out.push(plane(darkHalf.map(([a, b]) => [r1(a), r1(b)] as P), dark, 'masses', { angle: -90 + 22 * -ls, lane: W * 0.08, dry: 0.35, gran: 0.12, fade: shade }, body));
  out.push(plane(litHalf.map(([a, b]) => [r1(a), r1(b)] as P), lit, 'masses', { angle: -90 - 25 * -ls, lane: W * 0.07, dry: 0.4, gran: 0.2 }, body));
  for (let k = 0; k < 3; k++) {
    const x0 = mid - ls * (0.1 + R() * 0.32) * W, y0 = ny + 0.1 * W + R() * (bottom - ny - 0.2 * W), a = (-120 + R() * 60) * (Math.PI / 180), Lh = (0.08 + R() * 0.12) * W;
    out.push(stroke([[r1(x0 - Math.cos(a) * Lh), r1(y0 - Math.sin(a) * Lh)], [r1(x0 + Math.cos(a) * Lh), r1(y0 + Math.sin(a) * Lh)]], (0.03 + R() * 0.03) * W, shade, 'texture', { dry: 0.7, strength: 0.8 }, darkHalf));
  }
  out.push(plane([[r1(nx - open * W), ny - 6], [r1(nx + open * W), ny - 6], [r1(nx + 0.01 * W), r1(ny + vh)]], o.shirt ?? '#EFE8D6', 'shapes', { angle: -90, lane: open * W, dry: 0.4, gran: 0.3 }));
  for (const k of [-1, 1]) out.push(plane([[r1(nx + k * open * W), ny - 8], [r1(nx + k * (open + 0.12) * W), r1(ny + 0.02 * W)], [r1(nx + k * 0.05 * W), r1(ny + vh * 1.08)], [r1(nx + k * 0.01 * W), r1(ny + vh * 0.98)]], (k < 0) === (ls < 0) ? shade : dark, 'shapes', { angle: -90 + k * 25, lane: 0.05 * W, dry: 0.35, gran: 0.2 }));
  if (o.collar) out.push(plane([[r1(nx - (open + 0.06) * W), r1(ny - 0.07 * W)], [r1(nx + (open + 0.06) * W), r1(ny - 0.07 * W)], [r1(nx + (open + 0.04) * W), r1(ny + 0.01 * W)], [r1(nx - (open + 0.04) * W), r1(ny + 0.01 * W)]], o.collar, 'shapes', { lane: 0.04 * W, dry: 0.4 }));
  return out;
}

/** A bowl seen a little from above (drybrush.py's): `at` [cx, rim y], [w, h]; a band under the rim, the shadow side, what is inside; `noodles` lifted to a point, with chilli and scallion. */
export interface BowlSpec { at: P; size: P; colour?: string; band?: string | null; inside?: string; shade?: string; foot?: number; noodles?: { lift?: P; ink?: string; chilli?: string; leaf?: string } | null; seed?: number }
export function bowlParts(o: BowlSpec): Part[] {
  if (!isP(o.at) || !isP(o.size)) return [];
  const [cx, ry0] = o.at, [w, h] = o.size, foot = o.foot ?? 0.42, ry = h * 0.16, colour = o.colour ?? '#F6F2E8', R = mulberry32(Number(o.seed) || 53), out: Part[] = [];
  const side = (sgn: number) => Array.from({ length: 17 }, (_, k) => { const s = k / 16; return [r1(cx + sgn * (w / 2) * (1 - (1 - foot) * s ** 1.6)), r1(ry0 + h * s * 0.92)] as P; });
  const body: P[] = [...side(-1), [r1(cx - (w * foot) / 2), r1(ry0 + h)], [r1(cx + (w * foot) / 2), r1(ry0 + h)], ...side(1).reverse()];
  out.push(plane(body, colour, 'shapes', { angle: -6, lane: h * 0.22, dry: 0.12, gran: 0.06 }));
  out.push(plane([[r1(cx + w * 0.14), ry0 - 5], [r1(cx + w), ry0 - 5], [r1(cx + w), r1(ry0 + h + 5)], [r1(cx + w * 0.02), r1(ry0 + h + 5)]], o.shade ?? '#E2D9C3', 'shapes', { angle: -78, lane: h * 0.16, dry: 0.45, gran: 0.3 }, body));
  if (o.band !== null) out.push(plane([[cx - w, r1(ry0 + h * 0.14)], [cx + w, r1(ry0 + h * 0.14)], [cx + w, r1(ry0 + h * 0.3)], [cx - w, r1(ry0 + h * 0.3)]], o.band ?? '#0D6B67', 'detail', { lane: h * 0.16, dry: 0.4, gran: 0.25 }, body));
  out.push(plane(oval(cx, ry0, w / 2, ry, 28), colour, 'shapes', { lane: ry, dry: 0.2 }));
  const inner = oval(cx, r1(ry0 + ry * 0.12), (w / 2) * 0.94, ry * 0.8, 28);
  out.push(plane(inner, o.inside ?? '#9B7F56', 'detail', { lane: ry * 0.6, dry: 0.35, gran: 0.25 }));
  if (o.noodles !== null) {
    const nd = o.noodles ?? {}, ink = nd.ink ?? '#EFE8D6';
    for (let k = 0; k < 11; k++) { const x = cx - w * 0.33 + k * w * 0.064 + (R() - 0.5) * 8, yb = ry0 + ry * 0.3; out.push(stroke([[r1(x), r1(yb + (R() - 0.5) * 6)], [r1(x + (R() - 0.5) * 40), r1(yb - ry * 0.5)], [r1(x + w * 0.1), r1(yb - ry * 0.05)]], Math.max(4, w * 0.023), ink, 'texture', { dry: 0.4 }, inner)); }
    out.push(plane(smooth([[cx - w * 0.14, ry0 - 4], [cx + w * 0.07, ry0 - 12], [cx + w * 0.2, ry0], [cx + w * 0.04, ry0 + 12], [cx - w * 0.16, ry0 + 8]].map(([a, b]) => [r1(a!), r1(b!)] as P)), nd.chilli ?? '#E0431F', 'texture', { lane: 12, dry: 0.2 }, inner));
    for (let k = 0; k < 6; k++) { const px = cx + (R() - 0.5) * w * 0.7, py = ry0 + (R() - 0.5) * ry; out.push(plane(oval(r1(px), r1(py), Math.max(5, w * 0.016), Math.max(4, w * 0.012), 10), nd.leaf ?? '#4F9A52', 'texture', { lane: 8, dry: 0.2 }, inner)); }
    if (isP(nd.lift)) for (const [k, dx] of [-8, -2, 4, 10].entries()) out.push(stroke([[r1(nd.lift[0] + dx), r1(ry0 + ry * 0.3)], [r1(nd.lift[0] + dx + k), r1((ry0 + nd.lift[1]) / 2)], [r1(nd.lift[0] + dx * 0.6), r1(nd.lift[1])]], Math.max(3, w * 0.014), ink, 'texture', { dry: 0.3 }));
  }
  return out;
}

/** A bottle standing on `base` (drybrush.py's): `at` [x, base], [w, h]; a dark side, a light streak, a label (from, to as fractions of its height up from the base) with a second block on it, a cap. */
export interface BottleSpec { at: P; size: P; colour?: string; dark?: string | null; light?: string | null; label?: { ink: string; from: number; to: number; mark?: string } | null; cap?: string | null; shoulder?: number; neck?: number; seed?: number }
export function bottleParts(o: BottleSpec): Part[] {
  if (!isP(o.at) || !isP(o.size)) return [];
  const [x, base] = o.at, [w, h] = o.size, hw = w / 2, nw = (w * 0.36) / 2, lip = 0.05, sh = o.shoulder ?? 0.4, nk = o.neck ?? 0.3, ys = base - h * (1 - sh - nk - lip), yn = base - h * (1 - nk - lip), yt = base - h, out: Part[] = [];
  const curve = (sgn: number) => Array.from({ length: 8 }, (_, k) => { const t = (k + 1) / 8; return [r1(x + sgn * (hw - (hw - nw) * (1 - Math.cos((t * Math.PI) / 2)))), r1(ys + (yn - ys) * Math.sin((t * Math.PI) / 2))] as P; });
  const B: P[] = [[r1(x - hw), base], [r1(x - hw), r1(ys)], ...curve(-1), [r1(x - nw), r1(yt + h * lip)], [r1(x - nw * 1.15), r1(yt + h * lip * 0.9)], [r1(x - nw * 1.15), r1(yt)], [r1(x + nw * 1.15), r1(yt)], [r1(x + nw * 1.15), r1(yt + h * lip * 0.9)], [r1(x + nw), r1(yt + h * lip)], ...curve(1).reverse(), [r1(x + hw), r1(ys)], [r1(x + hw), base]];
  out.push(plane(B, o.colour ?? '#1D5636', 'shapes', { angle: -90, lane: w * 0.22, dry: 0.4, gran: 0.25 }));
  if (o.dark !== null) out.push(plane([[r1(x + hw * 0.35), r1(yt - 5)], [r1(x + hw + 20), r1(yt - 5)], [r1(x + hw + 20), base + 5], [r1(x + hw * 0.3), base + 5]], o.dark ?? '#0C1611', 'detail', { angle: -90, lane: w * 0.12, dry: 0.5, gran: 0.3, strength: 0.9 }, B));
  if (o.light !== null) out.push(stroke([[r1(x - hw * 0.45), r1(base - h * 0.08)], [r1(x - hw * 0.45 + 1), r1(ys + h * 0.02)], [r1(x - nw * 0.4), r1(yn + h * 0.04)]], Math.max(4, w * 0.09), o.light ?? '#77A26F', 'texture', { dry: 0.55, strength: 0.9 }));
  if (o.cap !== null) out.push(plane([[r1(x - nw * 1.2), r1(yt - 2)], [r1(x + nw * 1.2), r1(yt - 2)], [r1(x + nw * 1.2), r1(yt + h * (lip + 0.04))], [r1(x - nw * 1.2), r1(yt + h * (lip + 0.04))]], o.cap ?? '#0C1611', 'detail', { lane: 8, dry: 0.3 }));
  if (o.label) {
    const y0 = base - h * o.label.to, y1 = base - h * o.label.from;
    out.push(plane([[r1(x - hw * 0.98), r1(y0)], [r1(x + hw * 0.98), r1(y0)], [r1(x + hw * 0.98), r1(y1)], [r1(x - hw * 0.98), r1(y1)]], o.label.ink, 'detail', { lane: (y1 - y0) * 0.5, dry: 0.3, gran: 0.2 }));
    if (o.label.mark) out.push(plane([[r1(x - hw * 0.3), r1(y0 + (y1 - y0) * 0.2)], [r1(x + hw * 0.1), r1(y0 + (y1 - y0) * 0.2)], [r1(x + hw * 0.1), r1(y0 + (y1 - y0) * 0.8)], [r1(x - hw * 0.3), r1(y0 + (y1 - y0) * 0.8)]], o.label.mark, 'texture', { angle: 90, lane: w, dry: 0.2 }));
  }
  return out;
}

/** A drinking glass on `base` (drybrush.py's cup): `at` [cx, base], [w, h]; pale glass laid as a glaze, the tea's level, a rim and a glint. */
export interface CupSpec { at: P; size: P; colour?: string; level?: number; tea?: string | null }
export function cupParts(o: CupSpec): Part[] {
  if (!isP(o.at) || !isP(o.size)) return [];
  const [cx, base] = o.at, [w, h] = o.size, G: P[] = [[r1(cx - w * 0.5), r1(base - h)], [r1(cx + w * 0.5), r1(base - h)], [r1(cx + w * 0.42), base], [r1(cx - w * 0.42), base]], out: Part[] = [];
  out.push(plane(G, o.colour ?? '#C4DABF', 'shapes', { angle: -90, lane: w * 0.25, dry: 0.4, gran: 0.35, blend: 'multiply' }));
  if (o.tea !== null) { const tl = r1(base - h * (o.level ?? 0.6)); out.push(plane([[cx - w, tl], [cx + w, tl], [cx + w, base + 4], [cx - w, base + 4]], o.tea ?? '#8D8B66', 'detail', { lane: w * 0.2, dry: 0.45, gran: 0.35, strength: 0.75, blend: 'multiply' }, G)); }
  out.push(stroke([[r1(cx - w * 0.48), r1(base - h + 3)], [r1(cx + w * 0.48), r1(base - h + 3)]], Math.max(3, w * 0.05), '#F6F2E8', 'texture', { dry: 0.5 }));
  out.push(stroke([[r1(cx - w * 0.3), r1(base - h * 0.85)], [r1(cx - w * 0.26), r1(base - h * 0.2)]], Math.max(3, w * 0.06), '#F6F2E8', 'texture', { dry: 0.6, strength: 0.8 }));
  return out;
}

/**
 * A pop-up toaster seen from the front, a little from above, opened up: `at` [cx, base] where it stands, `size` [w, h]
 * its body; the chrome body and its shaded side, the top with its two slots, `slice` 0..1 how far the bread stands out
 * of them (and how brown it is: `toast`), the lever in its track and the dial; a cutaway window torn in the front
 * showing the glowing element, the carriage on its spring, the bimetal strip (brass over steel) fixed at its right end
 * and the latch hooked over the carriage's tab at the left. `on` names the words: the element glows on `warm`, the strip bends up
 * on `bend`, the latch tips off the tab on `trip`, the bread and the lever jump up on `pop`; `labels` names the strip,
 * the latch, the element and the slice.
 */
export interface ToasterSpec { at: P; size: P; body?: string; shade?: string; dark?: string; crumb?: string; crust?: string; slice?: number; toast?: number; on?: { warm?: string; bend?: string; trip?: string; pop?: string }; labels?: { strip?: string; latch?: string; element?: string; slice?: string } }
export function toasterParts(o: ToasterSpec): Part[] {
  if (!isP(o.at) || !isP(o.size)) return [];
  const [cx, base] = o.at, [W, H] = o.size, U = (u: number, v: number): P => [r1(cx + (u * W) / 2), r1(base - v * H)], out: Part[] = [];
  const body = o.body ?? '#C9CFD2', shade = o.shade ?? '#8E989E', dark = o.dark ?? '#2A2624', on = o.on ?? {}, lab = o.labels ?? {};
  const brown = clamp(Number(o.toast ?? 0.5)), crumb = o.crumb ?? (brown > 0.5 ? '#C98C4A' : '#E6C58C'), crust = o.crust ?? '#9C6630', up = clamp(Number(o.slice ?? 0.2));
  const act = (word: string | undefined, a: Omit<Act, 'word'>): Act[] => (word ? [{ word, ...a }] : []);
  // the body: rounded at its corners, its right side in shade, a lit streak down the left; its feet
  const r = 0.14, bodyPoly = smooth([U(-1, r), U(-1 + r * 0.5, 0.02), U(1 - r * 0.5, 0.02), U(1, r), U(1, 1 - r), U(1 - r * 0.5, 0.98), U(-1 + r * 0.5, 0.98), U(-1, 1 - r)]);
  out.push({ poly: bodyPoly, fillInk: body, stage: 'masses', paint: { strength: 0.5 } });
  out.push(plane([U(0.55, -0.05), U(1.1, -0.05), U(1.1, 1.05), U(0.62, 1.05)], shade, 'shapes', { strength: 0.6 }, bodyPoly));
  out.push(stroke([U(-0.84, 0.18), U(-0.86, 0.8)], W * 0.025, '#F4F6F6', 'texture', { strength: 0.9 }));
  for (const u of [-0.78, 0.78]) out.push({ poly: [U(u - 0.08, 0.02), U(u + 0.08, 0.02), U(u + 0.07, -0.05), U(u - 0.07, -0.05)], fillInk: dark, stage: 'shapes', paint: { strength: 0.9 } });
  // the top seen from a little above, its two slots
  const top = [U(-0.96, 0.97), U(0.96, 0.97), U(1.04, 1.07), U(-0.88, 1.07)];
  out.push({ poly: top, fillInk: shade, stage: 'shapes', paint: { strength: 0.45 } });
  const slot = (v: number): P[] => [U(-0.72 + v, 1.0 + v * 0.3), U(0.66 + v, 1.0 + v * 0.3), U(0.67 + v, 1.022 + v * 0.3), U(-0.71 + v, 1.022 + v * 0.3)];
  out.push({ poly: slot(0.1), fillInk: dark, stage: 'detail', paint: { strength: 0.9 } });
  out.push({ poly: slot(0), fillInk: dark, stage: 'detail', paint: { strength: 0.9 } });
  // the slices standing in the slots (the far one first), their crown's two bumps, browned; they jump on `pop`
  // (a group's act is carried by one of its parts: every part of the group takes it)
  const lift = 0.06 + up * 0.5, pop = act(on.pop, { kind: 'move', by: [0, r1(-H * 0.42)] });
  const slice = (v: number, first: boolean): Part[] => {
    const y0 = 1.01 + v * 0.3, y1 = y0 + lift, crown = smooth([U(-0.66 + v, y0), U(-0.68 + v, y1), U(-0.6 + v, y1 + 0.13), U(-0.34 + v, y1 + 0.16), U(-0.04 + v, y1 + 0.1), U(0.28 + v, y1 + 0.16), U(0.56 + v, y1 + 0.12), U(0.62 + v, y1), U(0.6 + v, y0)]);
    return [
      { poly: crown, fillInk: crust, stage: 'shapes', group: 'slice', paint: { strength: 0.75 }, ...(first ? { acts: pop } : {}), ...(first && lab.slice ? { label: lab.slice } : {}) },
      { ...plane(smooth([U(-0.6 + v, y0 + 0.01), U(-0.62 + v, y1 - 0.01), U(-0.55 + v, y1 + 0.09), U(-0.33 + v, y1 + 0.11), U(-0.04 + v, y1 + 0.06), U(0.27 + v, y1 + 0.11), U(0.5 + v, y1 + 0.08), U(0.56 + v, y1 - 0.01), U(0.55 + v, y0 + 0.01)]), crumb, 'detail', { strength: 0.6 + 0.3 * brown, gran: 0.5 }), group: 'slice' },
    ];
  };
  out.push(...slice(0.1, false), ...slice(0, true));
  // the lever in its track down the front's right, the dial under it
  out.push({ poly: [U(0.76, 0.24), U(0.8, 0.24), U(0.8, 0.86), U(0.76, 0.86)], fillInk: dark, stage: 'detail', paint: { strength: 0.85 } });
  const lv = 0.3 + up * 0.4;
  out.push({ poly: smooth([U(0.68, lv - 0.05), U(0.95, lv - 0.05), U(0.97, lv + 0.04), U(0.7, lv + 0.04)]), fillInk: dark, stage: 'detail', group: 'slice', paint: { strength: 0.95 } });
  const dial = U(0.78, 0.12);
  out.push({ ellipse: [dial[0], dial[1], r1(W * 0.035), r1(W * 0.035)], fillInk: dark, stage: 'detail', paint: { strength: 0.9 } });
  // the cutaway: a window torn in the front, the dark inside
  const R = mulberry32(17), torn: P[] = [];
  const edge = (a: P, b: P, n: number) => { for (let k = 0; k < n; k++) { const t = k / n; torn.push([r1(a[0] + (b[0] - a[0]) * t + (R() - 0.5) * W * 0.012), r1(a[1] + (b[1] - a[1]) * t + (R() - 0.5) * H * 0.02)]); } };
  edge(U(-0.86, 0.1), U(0.52, 0.1), 14); edge(U(0.52, 0.1), U(0.52, 0.88), 8); edge(U(0.52, 0.88), U(-0.86, 0.88), 14); edge(U(-0.86, 0.88), U(-0.86, 0.1), 8);
  out.push({ poly: torn, fillInk: '#4A403A', stage: 'shapes', paint: { strength: 0.85, gran: 0.4 } });
  // the element: a glowing zigzag across the top of the opening, a bright core on `warm`
  const zig: P[] = []; for (let k = 0; k <= 16; k++) zig.push(U(-0.8 + k * 0.08, k % 2 ? 0.66 : 0.8));
  out.push({ line: zig, ink: '#E8743B', fillInk: '#E8743B', stage: 'detail', group: 'glow', acts: act(on.warm, { kind: 'pop' }), ...(lab.element ? { label: lab.element } : {}) });
  out.push({ poly: [U(-0.82, 0.6), U(0.48, 0.6), U(0.48, 0.86), U(-0.82, 0.86)], fillInk: '#F2A04A', outline: false, stage: 'detail', group: 'glow', paint: { strength: 0.35, soft: 6 } });
  // (the works mirrored in the window: the latch on its left, nearest the words)
  const M = (u: number, v: number) => U(-0.34 - u, v);
  // the carriage the bread sits on, its tab on the left, the spring under it
  out.push({ poly: [M(-0.7, 0.3), M(0.24, 0.3), M(0.24, 0.35), M(-0.7, 0.35)], fillInk: shade, stage: 'detail', paint: { strength: 0.7 } });
  out.push({ poly: [M(0.24, 0.31), M(0.36, 0.31), M(0.36, 0.35), M(0.24, 0.35)], fillInk: shade, stage: 'detail', paint: { strength: 0.8 } });
  const spr: P[] = []; for (let k = 0; k <= 10; k++) spr.push(M(-0.34 + (k % 2 ? 0.05 : -0.05), 0.13 + k * 0.017));
  out.push({ line: spr, ink: '#D9DDDF', fillInk: '#D9DDDF', stage: 'detail' });
  // the bimetal strip: brass over steel, fixed at its right end, its free end bending up on `bend`
  const pivot = M(-0.8, 0.48), bend = act(on.bend, { kind: 'tilt', deg: 9 });
  out.push({ poly: [M(-0.8, 0.5), M(0.18, 0.5), M(0.18, 0.525), M(-0.8, 0.525)], fillInk: '#C9A23F', stage: 'detail', group: 'strip', pivot, paint: { strength: 0.9 }, acts: bend, ...(lab.strip ? { label: lab.strip } : {}) });
  out.push({ poly: [M(-0.8, 0.475), M(0.18, 0.475), M(0.18, 0.5), M(-0.8, 0.5)], fillInk: '#7E878C', stage: 'detail', group: 'strip', pivot, paint: { strength: 0.9 } });
  out.push({ ellipse: [pivot[0], pivot[1], r1(W * 0.018), r1(W * 0.018)], fillInk: dark, stage: 'detail', paint: { strength: 0.95 } });
  // the latch: a hook over the carriage's tab, pivoted above it, tipping off it on `trip`
  const lp = M(0.33, 0.47);
  out.push({ poly: [M(0.3, 0.47), M(0.36, 0.47), M(0.36, 0.36), M(0.25, 0.355), M(0.25, 0.385), M(0.3, 0.39)], fillInk: dark, stage: 'detail', group: 'latch', pivot: lp, paint: { strength: 0.95 }, acts: act(on.trip, { kind: 'tilt', deg: 20 }), ...(lab.latch ? { label: lab.latch } : {}) });
  out.push({ ellipse: [lp[0], lp[1], r1(W * 0.014), r1(W * 0.014)], fillInk: '#D9DDDF', stage: 'texture', paint: { strength: 0.9 } });
  return out;
}

/** A walking figure (editorial_ideas.py's gardener): `hip` where its hips are, `h` its height foot to crown, `facing` 1 right or -1; legs scissored, the near arm held out; `holds` 'can' a sprinkling can at the hand. */
export interface WalkerSpec { hip: P; h: number; facing?: number; stride?: number; top?: string; legs?: string; skin?: string; hair?: string; shoe?: string; holds?: 'can' | null; can?: string }
export function walkerParts(o: WalkerSpec): Part[] {
  if (!isP(o.hip) || !(Number(o.h) > 0)) return [];
  const s = Number(o.h) / 580, f = Number(o.facing) < 0 ? -1 : 1, st = o.stride ?? 1, [hx, hy] = o.hip, out: Part[] = [];
  const Q = (q: P[]): P[] => q.map(([x, y]) => [r1(hx + x * s * f), r1(hy + y * s)]);
  const top = o.top ?? '#FF6B57', legs = o.legs ?? '#26335C', skin = o.skin ?? '#F2C4A8', hair = o.hair ?? '#26335C', shoe = o.shoe ?? '#FF6B57';
  // the far leg back, the near leg forward, each a tapering band, a shoe at its foot
  for (const [fx, fy] of [[-60 * st, 250], [90 * st, 255]] as P[]) {
    out.push({ poly: inkTube(Q([[fx * 0.15, 0], [fx * 0.55, 130], [fx, fy]]), 36 * s, 30 * s, 5).map(([a, b]) => [r1(a), r1(b)] as P), fillInk: legs, stage: 'shapes' });
    out.push({ ellipse: [...Q([[fx + 22, fy + 8]])[0]!, r1(40 * s), r1(16 * s)] as Rect, fillInk: shoe, stage: 'detail' });
  }
  out.push({ poly: smooth(Q([[-70, 0], [-80, -100], [-40, -170], [50, -178], [90, -120], [80, 0]])), fillInk: top, stage: 'masses' });
  out.push({ poly: Q([[-14, -222], [16, -222], [16, -168], [-14, -168]]), fillInk: skin, stage: 'shapes', outline: false });
  out.push({ ellipse: [...Q([[10, -258]])[0]!, r1(52 * s), r1(54 * s)] as Rect, fillInk: skin, stage: 'shapes' });
  out.push({ poly: smooth(Q([[-44, -222], [-52, -282], [-12, -318], [42, -314], [64, -282], [40, -290], [-10, -282], [-30, -222]])), fillInk: hair, stage: 'detail' });
  out.push({ line: Q([[34, -250], [46, -246]]), fillInk: hair, stage: 'detail' });
  out.push({ line: Q([[42, -224], [50, -226]]), fillInk: hair, stage: 'detail' });
  // the arm held out, the hand
  out.push({ poly: inkTube(Q([[60, -160], [150, -100], [250, -80], [298, -92]]), 32 * s, 26 * s, 9).map(([a, b]) => [r1(a), r1(b)] as P), fillInk: top, stage: 'shapes' });
  out.push({ ellipse: [...Q([[305, -92]])[0]!, r1(21 * s), r1(21 * s)] as Rect, fillInk: skin, stage: 'detail' });
  if (o.holds === 'can') {
    const can = o.can ?? '#1B9AAA';
    out.push({ path: pathOf([smooth(Q([[310, -147], [380, -150], [450, -147], [452, -78], [448, -26], [380, -24], [312, -26], [308, -78]]))]), fillInk: can, stage: 'shapes' });
    out.push({ line: Q([[318, -140], [370, -200], [432, -142]]), fillInk: hair, stage: 'detail' });
    out.push({ poly: Q([[450, -70], [570, -120], [580, -106], [450, -46]]), fillInk: can, stage: 'detail' });
  }
  return out;
}

const MAKERS = { head: headParts, hand: handParts, jacket: jacketParts, bowl: bowlParts, bottle: bottleParts, cup: cupParts, toaster: toasterParts, walker: walkerParts } as const;
type Maker = keyof typeof MAKERS;
/** Compound parts expanded into the plain parts they are made of (one group each, so they act as one, or a named piece of it its own: a lever, a slice; the label and word on the whole). */
export function expandParts(parts: Part[]): Part[] {
  return parts.flatMap((p, i) => {
    const k = p && typeof p === 'object' ? (Object.keys(MAKERS) as Maker[]).find((m) => p[m] && typeof p[m] === 'object') : undefined;
    if (!k) return [p];
    const subs = (MAKERS[k] as (o: object) => Part[])({ seed: 31 + i * 17, ...(p[k] as object) });
    if (!subs.length) console.warn(`example-ink: part ${i}'s ${k} is missing its place or size: left out`);
    const group = typeof p.group === 'string' ? p.group : `${k}${i}`;
    return subs.map((s, j) => ({ ...s, group: s.group ? `${group}-${s.group}` : group, ...(p.word ? { word: p.word } : {}), ...(j === 0 && p.acts ? { acts: p.acts } : {}), ...(j === 0 && p.label ? { label: p.label, labelAt: p.labelAt } : {}), ...(p.pivot ? { pivot: p.pivot } : {}) }));
  });
}

/** A part's outline (with its fill when it has no acts on its level), the region it paints and an open line's path; null for a part with no shape this kit draws. `opts`: the scene's Scene.opts. */
function shapeOf(p: Part, i: number, look: InkLookSpec, accent: string, opts: <T extends object>(call: string, base: T) => T): { line: InkShape; region: P[][]; path: P[] | null } | null {
  const ink = (v: Ink | undefined, d: Ink) => (v === 'accent' ? accent : v ?? d);
  // (a painted look with no line: the paint alone, an open line painted as a stroke round its path)
  const pen = look.outline || !look.paint;
  const o: InkOpts = { seed: 11 + i * 7, pen: look.pen, hand: look.hand, bow: 1.4, twice: look.twice, ink: ink(p.ink, 'type'), width: look.width, fill: false, outline: p.outline !== false && pen };
  let line: InkShape | null = null, path: P[] | null = null;
  if (isNums(p.rect, 4)) line = inkRect(p.rect, opts('inkRect', o));
  else if (isNums(p.ellipse, 4)) line = inkEllipse(p.ellipse[0], p.ellipse[1], p.ellipse[2], p.ellipse[3], opts('inkEllipse', o));
  else if (isPts(p.poly)) line = inkPoly(p.poly, opts('inkPoly', { ...o, closed: true }));
  else if (isPts(p.line)) { line = inkPoly(p.line, opts('inkPoly', { ...o, twice: look.pen === 'rough' })); path = p.line; }
  else if (Array.isArray(p.arrow) && p.arrow.length === 2 && p.arrow.every(isP)) { line = inkArrow(p.arrow[0], p.arrow[1], opts('inkArrow', { ...o, twice: look.pen === 'rough', curve: Number(p.curve ?? 0.12) })); path = p.arrow; }
  else if (typeof p.path === 'string' && /^\s*[Mm]/.test(p.path)) line = inkPath(p.path, opts('inkPath', o));
  if (!line) return null;
  if (path && look.paint && (!look.outline || p.outline === false)) { const w = Number(p.width) || look.stroke || 8; return { line, region: [inkTube(path, w, w * 0.4, 13 + i * 7)], path }; }
  return { line, region: line.region, path };
}

/** An act's pose at t: its offset, turn, scale and level. */
interface Pose { dx: number; dy: number; rot: number; sx: number; sy: number; level: number; show: number }
const REST: Pose = { dx: 0, dy: 0, rot: 0, sx: 1, sy: 1, level: 1, show: 1 };
/** A drawing point carried by a pose about its pivot (scaled, turned, then moved: the order render draws it in), and back. */
export const posed = (pv: P, ps: Pose, [x, y]: P): P => {
  const u = (x - pv[0]) * ps.sx, v = (y - pv[1]) * ps.sy, c = Math.cos(ps.rot), s = Math.sin(ps.rot);
  return [pv[0] + u * c - v * s + ps.dx, pv[1] + u * s + v * c + ps.dy];
};
export const unposed = (pv: P, ps: Pose, [x, y]: P): P => {
  const u = x - ps.dx - pv[0], v = y - ps.dy - pv[1], c = Math.cos(ps.rot), s = Math.sin(ps.rot);
  return [pv[0] + (u * c + v * s) / (ps.sx || 1), pv[1] + (-u * s + v * c) / (ps.sy || 1)];
};

export default class ExampleInk extends Scene {
  private ground!: Ground;
  private sheet = new Layer2D();
  private press: ScreenPrint | null = null;
  private cam!: Cam2D;
  private look!: InkLookSpec;
  private lookName: InkLook = 'brush';
  private accent = '#2F6DB5';
  private on = 'bone' as const;
  private parts: { p: Part; s: InkShape; fill: InkShape | null; t0: number; dur: number; acts: (Act & { t: number })[]; label: { at: P; from: P; to: P; ink?: string; w: number } | null; leader: InkShape | null; box: Rect; pivot: P; group: string; end: Pose; from: P; bleed: boolean }[] = [];
  private notes: { n: Note; size: number; t0: number; ring: InkShape | null }[] = [];
  private title: { text: string; t0: number; size: number; lines?: string[]; step: number } | null = null;
  /** The title's centre and baseline: over the board, or on a wide frame beside a painting or a drawing. */
  private titleAt: P = [W / 2, TITLE_Y];
  /** On a wide frame, the left edge of what the title stands beside (the painting's board, or the room the drawing fills); 0 where it stands over it. */
  private titleEdge = 0;
  /** The 1080 x 1920 board a bleed backdrop and a `fit: false` picture are composed on, fitted whole into the frame and centred (the frame itself on 9:16). */
  private board = { k: FIT, dx: (W - 1080 * FIT) / 2, dy: (H - 1920 * FIT) / 2 };
  private onBoard(q: P): P { return [q[0] * this.board.k + this.board.dx, q[1] * this.board.k + this.board.dy]; }
  /** The drawing's fit to the frame: screen = drawn * k + d. */
  private fit = { k: 1, dx: 0, dy: 0 };
  /** The photo the drawing is made on, in place of the paper (`image`). */
  private photo: Media | null = null;
  private scrawls: { text: string; at: P; size: number; color?: string; font: StrokeFontName; t0: number; until: number }[] = [];

  override async init() {
    const P = this.ctx.params, st = this.ctx.start, en = this.ctx.end, span = en - st;
    // (on a photo the drawing is the plan's own: no demo parts. No parts and no photo is the API demo — said
    // out loud, because its "200 L a week" is sample data, never the film's subject.)
    const parts = Array.isArray(P.parts) ? (P.parts as Part[]) : P.image ? [] : null;
    if (parts === null) console.warn('example-ink: no parts and no image: drawing the API demo (a tap filling a tub; its "200 L a week" is sample data, not the film\'s subject): supply parts or an image');
    else if (!parts.length && !P.image) console.warn('example-ink: an empty parts list draws nothing: supply the subject\'s own parts or an image');
    if (typeof P.image === 'string') this.photo = await loadImage(P.image, { canvas: true });
    this.lookName = (Object.keys(INK_LOOKS) as InkLook[]).includes(P.look) ? P.look : 'brush';
    this.look = INK_LOOKS[this.lookName];
    const look = this.look, painted = !!look.paint;
    this.ground = new Ground({ kind: 'plain', polarity: this.on, step: 60, strength: 0.5 });
    if (typeof P.accent === 'string' && /^#[0-9a-f]{6}$/i.test(P.accent)) this.accent = P.accent;
    if (P.print) this.press = new ScreenPrint();
    const given = expandParts(parts ?? DEFAULT_PARTS).filter((p) => painted || !(p && isPts(p.clip)));
    const built = given.map((p, i) => ({ p, s: p && typeof p === 'object' ? shapeOf(p, i, look, this.accent, (c, b) => this.opts(c, b)) : null })).filter((x): x is { p: Part; s: NonNullable<ReturnType<typeof shapeOf>> } => !!x.s);
    if (given.length && built.length < given.length) console.warn(`example-ink: ${given.length - built.length} part(s) name no shape this kit draws (rect, ellipse, poly, line, arrow, path): left out`);
    for (const { p } of built) if (p.fill && !FILLS.includes(p.fill)) console.warn(`example-ink: fill "${p.fill}" is not one of ${FILLS.join(', ')}: drawn with none`);
    const title = typeof P.title === 'string' && P.title.trim() ? P.title.trim() : parts ? '' : 'A week of drips';
    const first = title ? this.said(P.titleWord as string) ?? st + 0.2 : st;
    const from = first + (title ? 0.8 : 0.25), until = st + span * (painted ? 0.72 : 0.55);
    // the drawing fitted to the frame: its parts' box (a bleed backdrop is the frame's own) scaled to fill the board's
    // width or height, up to 1.5x, centred under the title (and where they move to: a balloon that rises stays under the title)
    const moves = (p: Part): P[] => [[0, 0], ...(Array.isArray(p.acts) ? p.acts.filter((a) => a?.kind === 'move' && isP(a.by)).map((a) => a.by as P) : [])];
    const box = built.filter(({ p }) => !p.bleed).reduce<Rect | null>((u, { p, s }) => {
      // (a part with no outline is boxed by its region, never by an empty box at the origin)
      const rb = bbox(s.region.flat()), [x0, y0, w, h] = s.line.box.every((v) => v === 0) || s.line.strokes.length === 0 ? [rb[0], rb[1], rb[2] - rb[0], rb[3] - rb[1]] : s.line.box, by = [...moves(p), ...built.filter((b) => b.p.group && b.p.group === p.group).flatMap((b) => moves(b.p))];
      const lo = [Math.min(...by.map((m) => x0 + m[0])), Math.min(...by.map((m) => y0 + m[1]))], hi = [Math.max(...by.map((m) => x0 + w + m[0])), Math.max(...by.map((m) => y0 + h + m[1]))];
      return u ? [Math.min(u[0], lo[0]!), Math.min(u[1], lo[1]!), Math.max(u[2], hi[0]!), Math.max(u[3], hi[1]!)] : [lo[0]!, lo[1]!, hi[0]!, hi[1]!];
    }, null) ?? [0, 0, 1080, 1920];
    // (on a wide frame a painting stands larger, the board's band a phone sees clear of its title and the app's foot,
    // y 400..1750, filling the height: at the right, its title beside it at the left)
    const beside = W > H && P.fit === false;
    if (beside) { const bk = H / 1350; this.board = { k: bk, dx: title ? W - SAFE.left - 1080 * bk : (W - 1080 * bk) / 2, dy: -400 * bk }; }
    // (a drawing's title on a wide frame stands in a column at the left, as a painting's does, and the drawing fills the height
    // to its right: a tall drawing over the title's own row would stand in a narrow column of the frame)
    const side = W > H && !beside && !!title, sideEdge = 0.36 * W + 40;
    this.titleEdge = beside ? this.board.dx : side ? sideEdge : 0;
    const top = title && !side ? SAFE.top + 150 * K : SAFE.top + 20, foot = FLOOR, bw = Math.max(1, box[2] - box[0]), bh = Math.max(1, box[3] - box[1]);
    const across = side ? W - SAFE.left - sideEdge : W - 120;
    // (`fit: false`: the picture is composed edge to edge on the board, as a painting is: never scaled on 9:16)
    const k = P.fit === false ? this.board.k : Math.min(across / bw, (foot - top) / bh, 1.5);
    // (a short drawing sits up under the title, its words round it above the captions, a ringed note's room over it; a tall one fills the board)
    const cy = side ? (top + foot) / 2 : Math.min((top + foot) / 2, top + 80 * K + (Array.isArray(P.notes) && P.notes.length ? 190 * K : 0) + (bh * k) / 2);
    const cx = side ? sideEdge + across / 2 : W / 2;
    this.fit = P.fit === false ? { k, dx: this.board.dx, dy: this.board.dy } : { k, dx: cx - ((box[0] + box[2]) / 2) * k, dy: cy - ((box[1] + box[3]) / 2) * k };
    const map = (q: P): P => [q[0] * k + this.fit.dx, q[1] * k + this.fit.dy];
    // stage by stage, as a painter works (each part on its word if it has one): by its size, a painted part by its area
    const plan = inkReveal(built.map(({ p, s }) => ({
      stage: INK_STAGES.includes(p.stage as InkStage) ? p.stage : 'shapes',
      weight: painted ? Math.sqrt(Math.max(400, areaOf(s.region[0] ?? []))) * (p.bleed ? this.board.k : k) : clamp(s.line.length / 1900, 0.3, 1.2),
      at: this.said(p.word),
    })), from, until, { hand: painted ? 0.7 : 0.85 });
    this.parts = built.map(({ p, s }, i) => {
      const { t0, dur } = plan[i]!, acts = (Array.isArray(p.acts) ? p.acts : []).filter((a) => a && typeof a.kind === 'string').map((a) => ({ ...a, t: this.said(a.word) ?? t0 + dur + (Number(a.at) || 0.4) })).sort((a, b) => a.t - b.t);
      const mode = p.fill && FILLS.includes(p.fill) ? p.fill : null;
      // (a painted look paints every part: in its own paint, or the one the part names; an open line only where there is no pen to draw it)
      // (a tinted look lays every fill as one flat tint of its colour, toward the paper by its tone: its pen's lines carry the drawing)
      const fillMode: InkFillMode | null = painted ? (s.path && look.outline && p.outline !== false ? null : mode && PAINTS.includes(mode) ? mode : look.fill) : look.tint && mode && !PAINTS.includes(mode) ? 'solid' : mode;
      const ink0 = p.fillInk === 'accent' || p.fillInk === undefined ? this.accent : p.fillInk === 'type' ? '#1E1E1E' : p.fillInk;
      const fillInk = look.tint && !painted && /^#[0-9a-f]{6}$/i.test(ink0) ? toward(ink0, '#FFFFFF', look.tint * (1.35 - 0.7 * clamp(Number(p.tone ?? 0.5)))) : ink0;
      const fill = fillMode && s.region.length ? inkFill(s.region, this.opts('inkFill', { seed: 211 + i * 13, mode: fillMode, pen: look.pen, width: look.width, fillInk, gap: look.gap, angle: p.angle ?? -41 + ((i * 23) % 50), tone: p.tone, res: p.bleed ? this.board.k : k, paint: { ...look.paint, ...(p.paint ?? {}), ...(s.path && (!look.outline || p.outline === false) ? { along: s.path } : {}), ...(isPts(p.clip) ? { clip: [p.clip] } : {}) } })) : null;
      const [bx, by, bw2, bh2] = s.line.box.every((v) => v === 0) && fill ? fill.box : s.line.box;
      return { p, s: s.line, fill, t0: acts.some((a) => a.kind === 'pop') ? acts.find((a) => a.kind === 'pop')!.t - 10 : t0, dur, acts, label: null, leader: null, box: [bx, by, bw2, bh2] as Rect, pivot: isP(p.pivot) ? p.pivot : [bx + bw2 / 2, by + bh2 / 2] as P, group: typeof p.group === 'string' ? p.group : `#${i}`, end: REST, from: [0, 0] as P, bleed: !!p.bleed };
    });
    // a group acts as one: every part takes the acts of its group
    for (const q of this.parts) if (!q.group.startsWith('#')) {
      const mates = this.parts.filter((m) => m.group === q.group), acts = mates.flatMap((m) => m.acts).filter((a) => a.kind !== 'fill' && a.kind !== 'fall');
      const [x0, y0, x1, y1] = mates.reduce((u, m) => [Math.min(u[0], m.box[0]), Math.min(u[1], m.box[1]), Math.max(u[2], m.box[0] + m.box[2]), Math.max(u[3], m.box[1] + m.box[3])], [Infinity, Infinity, -Infinity, -Infinity]);
      for (const m of mates) { m.acts = [...acts.filter((a) => !m.acts.includes(a)), ...m.acts].sort((a, b) => a.t - b.t); if (!isP(m.p.pivot)) m.pivot = [(x0 + x1) / 2, (y0 + y1) / 2]; }
    }
    // (words are placed on the last pose, where every move has ended; a moving part's label rides to it)
    for (const q of this.parts) q.end = this.pose(q, Infinity);
    const last = Math.max(...this.parts.map((q) => q.t0 + q.dur), from);
    // the notes in the accent, ringed, then every label by one solver: off every word before it, off the drawing's lines, near its part
    const notes = Array.isArray(P.notes) ? (P.notes as Note[]) : parts ? [] : DEFAULT_NOTES;
    // (the libraries' own looks letter and ring every word by their own pen)
    const own = this.ownPen();
    // (the brush look's labels in a careful print: a brush nib smears at label size)
    const font = look.label?.font ?? (look.pen === 'brush' ? 'readable' : look.font === 'script' ? 'felix' : look.font);
    const at = (q: ExampleInk['parts'][number]) => (pt: P) => (q.bleed ? this.onBoard(pt) : map(posed(q.pivot, q.end, pt)));
    // (a label keeps off the drawing's lines and its fills: words sit on bare paper; on a painted picture, edge to
    // edge, there is none: they keep off its lines and sit on a patch of the paper)
    const drawn = this.parts.filter((q) => !q.bleed);
    const segs: [P, P][] = drawn.flatMap((q) => [...q.s.strokes, ...(q.fill?.strokes ?? [])].flatMap((sk) => sk.pts.filter((_, j, a) => j % 3 === 0 || j === a.length - 1).map(at(q)).flatMap((a, j, arr) => (j ? [[arr[j - 1]!, a] as [P, P]] : []))));
    const avoid = painted ? [] : drawn.filter((q) => q.fill || q.p.cut).map((q) => ((q.fill ?? q.s).region[0] ?? []).map(at(q)));
    // (in the libraries' own looks every word keeps off the drawing's fills too: a flat tint has no strokes to keep off)
    const tints = own && !painted ? drawn.filter((q) => q.fill).map((q) => q.fill!.region.map((r) => r.map(at(q)))) : [];
    const taken: Rect[] = title && !beside ? [side ? [SAFE.left, SAFE.top, sideEdge - 20, FLOOR] : [SAFE.left, SAFE.top, SAFE.right, SAFE.top + 140 * K]] : [];
    // (a painting's words stay on the board it is painted on: off it, on a frame of another shape, is bare paper; 60 px in, as the camera's creep carries a word outward)
    const area: Rect = P.fit === false || drawn.length < this.parts.length ? [Math.max(WORDS[0], this.board.dx + 60), Math.max(WORDS[1], this.board.dy + 60), Math.min(WORDS[2], this.board.dx + 1080 * this.board.k - 60), Math.min(WORDS[3], this.board.dy + 1920 * this.board.k - 60)] : WORDS;
    const noteItems = notes.filter((n) => n && typeof n.text === 'string' && isP(n.at)).map((n) => ({ n: { ...n, text: n.text.slice(0, 16) }, w: inkWidth(n.text.slice(0, 16), 74, 'felix') }));
    // (each note off the title and every note before it, a hard rule: smaller where it is crowded, left out where even
    // that has no room, never one ring over another figure)
    // (and, where there is room, off the whole path of a part that travels: its lines and labels sweep over the page)
    const sweep: Rect[] = drawn.filter((q) => q.end.dx || q.end.dy).map((q) => {
      const [bx, by, bw, bh] = q.box, cs = ([[bx, by], [bx + bw, by + bh]] as P[]).flatMap((pt) => [map(pt), at(q)(pt)]);
      return [Math.min(...cs.map((p) => p[0])) - 60, Math.min(...cs.map((p) => p[1])) - 60, Math.max(...cs.map((p) => p[0])) + 60, Math.max(...cs.map((p) => p[1])) + 60] as Rect;
    });
    this.notes = noteItems.flatMap((x, i) => {
      for (const [size, keep] of [[74 * K, [...taken, ...sweep]], [58 * K, [...taken, ...sweep]], [74 * K, taken], [58 * K, taken]] as [number, Rect[]][]) {
        const w = inkWidth(x.n.text, size, 'felix'), h = size * 2;
        const pl = inkLabels([{ w: w + 70, h, anchor: [map(x.n.at)], prefer: map(x.n.at), reach: 900 }], { segs, keep, area, avoid, gap: 12, ...(tints.length ? { masses: tints } : {}) })[0];
        if (!pl) continue;
        const at: P = [pl.at[0] + 35 + w / 2, pl.at[1] + size * 0.35];
        taken.push([at[0] - w / 2 - 40, at[1] - size * 1.35, at[0] + w / 2 + 40, at[1] + size * 0.68]);
        return [{ n: { ...x.n, at }, size, t0: this.said(x.n.word) ?? Math.max(last + 0.4, st + span * 0.62) + i * 0.6, ring: x.n.ring === false ? null : inkEllipse(at[0], at[1] - size * 0.35, w / 2 + 38, size, this.opts('inkEllipse', { seed: 301 + i * 5, pen: own ? look.pen : 'marker', ...(own ? { width: look.label!.width } : {}), ink: this.accent, twice: true, hand: 1.2 })) }];
      }
      return [];
    });
    // the words lettered on the picture: each on its word, gone as a scribble on its `leave` (default before the end; in
    // the libraries' own looks it stays, never in white on their white page); no label sits on one
    this.scrawls = (Array.isArray(P.scrawl) ? (P.scrawl as Scrawl[]) : []).filter((w) => w && typeof w.text === 'string' && w.text.trim()).map((w, i) => {
      const t0 = this.said(w.word) ?? st + 0.3 + i * 0.8;
      return { text: w.text.trim().slice(0, 24), at: isP(w.at) ? [(w.at[0] * W) / 1080, (w.at[1] * H) / 1920] as P : [W / 2, (H * (620 + i * 220)) / 1920] as P, size: K * clamp(Number(w.size) || 150, 90, 260), font: w.font && w.font in STROKE_FONTS ? w.font : 'script', color: typeof w.color === 'string' && /^#[0-9a-f]{6}$/i.test(w.color) && !(own && (lumOf(w.color) ?? 0) > 0.7) ? w.color : own ? (this.accent.startsWith('#') ? this.accent : '#1E1E1E') : undefined, t0, until: Math.max(t0 + 0.6, this.said(w.leave) ?? (own ? en + 1 : en - 0.45)) };
    });
    for (const w of this.scrawls) { const sw = inkWidth(w.text, w.size, w.font); taken.push([w.at[0] - sw / 2 - 20, w.at[1] - w.size * 0.8, w.at[0] + sw / 2 + 20, w.at[1] + w.size * 0.35]); }
    // (a name is written once: the first part that gives it; copies of a thing are one thing named)
    const labelled = drawn.filter((q, i, a) => q.p.label && a.findIndex((u) => String(u.p.label).trim().toLowerCase() === String(q.p.label).trim().toLowerCase()) === i);
    for (const q of labelled) capText('example-ink', 'parts[].label', String(q.p.label), 26);
    const anchorOf = (q: ExampleInk['parts'][number]) => { const pts = q.s.strokes.filter((x) => !x.fill).flatMap((x) => x.pts); return (pts.length ? pts : (q.fill?.region[0] ?? [])).filter((_, j) => j % 4 === 0).map(at(q)); };
    // (on a painted picture a label keeps 24 px clear of every part's mass but the backdrops its part lies on (a bleed or
    // a 'masses' part under its anchor) and the texture: off a card's edge onto the card, off the smoke onto the sky)
    // (the libraries' own looks the same by their tinted parts: a label sits on bare paper, its own big mass or the
    // backdrop its part lies on, never on another part's tint)
    const massOf = painted || tints.length ? this.parts.filter((u) => u.p.stage !== 'texture' && (painted || u.fill)).map((u) => ({ u, rings: (isPts(u.p.clip) ? [u.p.clip] : (u.fill ?? u.s).region ?? []).map((r) => r.map(at(u))) })).filter((m) => m.rings.length && m.rings[0]!.length > 2) : [];
    // (a part lies on a backdrop when half its outline is inside it: a slice whose edge dips into its toaster's body does not)
    const within = (rings: P[][], pts: P[]) => pts.filter((pt) => rings.reduce((n, r) => n !== insidePoly(r, pt), false)).length * 2 >= pts.length && pts.length > 0;
    const placed = inkLabels(labelled.map((q) => {
      const anchor = anchorOf(q), backdrop = (m: (typeof massOf)[number]) => (m.u.bleed || m.u.p.stage === 'masses') && within(m.rings, anchor);
      // (placed where its part ends; a part that travels carries its label from where it starts, so the label is kept
      // clear there too: the still parts as the label sees them before the move)
      // shortcut: the other parts are taken at their end pose and turns are ignored; pose them at rest if a label lands on a moving neighbour
      const ms = massOf.filter((m) => !backdrop(m) && !(!painted && m.u === q && q.p.stage === 'masses')), sh: P = [q.end.dx * k, q.end.dy * k];
      const still = Math.hypot(sh[0], sh[1]) < 1 ? [] : ms.filter((m) => m.u !== q && !(q.p.group && m.u.p.group === q.p.group)).map((m) => m.rings.map((r) => r.map(([x, y]): P => [x + sh[0], y + sh[1]])));
      // (and its words stay in the area from where it starts to where it ends)
      const room: Rect = [Math.max(area[0], area[0] + sh[0]), Math.max(area[1], area[1] + sh[1]), Math.min(area[2], area[2] + sh[0]), Math.min(area[3], area[3] + sh[1])];
      return { w: inkWidth(String(q.p.label).slice(0, 26), LABEL, font), h: LABEL * 1.05, anchor, prefer: isP(q.p.labelAt) ? at(q)(q.p.labelAt) : undefined, masses: [...ms.map((m) => m.rings), ...still], area: room };
    }), { segs, keep: taken, area, avoid, margin: 24 });
    labelled.forEach((q, i) => {
      const pl = placed[i];
      if (!pl) return;
      // (lettered in the medium with no patch under it: where its ink would sink into the paint below, the paper's colour or the key's instead)
      // (the paint under it: the topmost painted part at each of 15 points over its box, their mean lightness; bare paper 0.9;
      // a part screened on lightens what is under it, so the paint below it counts)
      const lab = look.label, lw = inkWidth(String(q.p.label).slice(0, 26), LABEL, font), rings = lab ? [...this.parts].reverse().filter((u) => !u.p.clip && u.fill?.paint && (u.p.paint?.blend ?? look.paint?.blend) !== 'screen').map((u) => ({ u, rs: u.fill!.region.map((r) => r.map(at(u))) })) : [];
      const lightAt = (pt: P) => { const hit = rings.find(({ rs }) => rs.reduce((n, r) => n !== insidePoly(r, pt), false)); return hit ? lumOf(String(hit.u.p.fillInk === 'accent' || !hit.u.p.fillInk ? this.accent : hit.u.p.fillInk)) ?? 0.9 : 0.9; };
      const samples = lab ? Array.from({ length: 15 }, (_, j) => lightAt([pl.at[0] + (lw * ((j % 5) + 0.5)) / 5, pl.at[1] + (Math.floor(j / 5) - 1) * LABEL * 0.3])) : [0.9];
      const bg = samples.reduce((a, v) => a + v, 0) / samples.length, own = lumOf(lab?.ink ?? '#1E1E1E') ?? 0.1;
      q.label = { ...pl, w: lw, ...(lab && Math.abs(own - bg) < 0.4 ? { ink: bg < 0.5 ? '#F4EFE4' : '#1C1A19' } : {}) };
      q.from = unposed(q.pivot, q.end, [(pl.from[0] - this.fit.dx) / k, (pl.from[1] - this.fit.dy) / k]);
      // (the leader: from the part to the label's edge, by the same pen, thinner)
      q.leader = this.leaderOf([pl.from, pl.to], this.parts.indexOf(q), q.label.ink);
    });
    // (the title kept inside the board's width: a wide face at its size shrinks to fit; off 9:16 with room for its
    // lettering's reach past what inkWidth measures)
    // (its floor the em that reads 40 px by the legibility check, which measures a stroke face by its caps)
    if (title) {
      const face = look.font === 'readable' ? 'felix' : look.font, size0 = Array.from(title).length > 16 ? 70 : 86, tw = inkWidth(title, size0, face), room = ((this.titleEdge ? this.titleEdge - 40 - SAFE.left : SAFE.right - SAFE.left) * (REEL ? 1 : 0.92)) / K;
      const floor = Math.max(48, Math.ceil((MIN_LABEL * 0.7 * 100) / strokeText(title, face, 100).capHeight / K));
      // (one too long for the board's width even at that floor is set at it on two lines, broken at the space nearest its
      // middle, the two centred on the one line's baseline, half a cap apart, so the camera's creep keeps the first under the safe area's top)
      const sp = [...title.matchAll(/ /g)].map((m) => m.index!).sort((a, b) => Math.abs(a - title.length / 2) - Math.abs(b - title.length / 2))[0];
      const lines = (tw * floor) / size0 > room && sp !== undefined ? [title.slice(0, sp), title.slice(sp + 1)] : undefined;
      const size = K * (lines ? floor : tw > room ? Math.max(floor, Math.floor((size0 * room) / tw)) : size0), cap = strokeText(title, face, size).capHeight;
      this.title = { text: title, t0: first, size, lines, step: cap * 1.5 + size * 0.12 };
      // (beside a painting, the title fills the half left of it: as large as three lines across that room and the
      // picture's height take it, centred down the frame, so the frame is two full halves and never a caption by a card)
      if (this.titleEdge) {
        const words = title.split(/ +/), tall = (FLOOR - SAFE.top) / K;
        // (every way to break the title into at most 3 lines with none ending on a little word, "and" or "the"; the title's own
        // greedy lines where there is none)
        const splits: string[][] = [];
        const go = (i: number, ls: string[]) => {
          if (i === words.length) { splits.push(ls); return; }
          if (ls.length < 3) for (let j = i + 1; j <= words.length; j++) if (j === words.length || !endsOnLittleWord(words[j - 1]!)) go(j, [...ls, words.slice(i, j).join(' ')]);
        };
        go(0, []);
        const greedy = (sz: number) => words.reduce<string[]>((ls, w) => { const last = ls.at(-1); return last !== undefined && inkWidth(`${last} ${w}`, sz, face) <= room ? [...ls.slice(0, -1), `${last} ${w}`] : [...ls, w]; }, []);
        const widest = (ls: string[], sz: number) => Math.max(...ls.map((l) => inkWidth(l, sz, face)));
        // (the largest size that sets it as such lines: the broken ones at any size before the greedy ones at one)
        const setAt = (lay: (sz: number) => string[] | undefined) => {
          for (let sz = 220; sz > size / K; sz -= 6) {
            const ls = lay(sz), c1 = strokeText(title, face, sz * K).capHeight, step = c1 * 1.5 + sz * K * 0.12;
            if (ls && ls.length <= 3 && ls.every((l) => inkWidth(l, sz, face) <= room) && (ls.length * step) / K <= tall * 0.8) return { text: title, t0: first, size: sz * K, lines: ls, step };
          }
          return null;
        };
        this.title = setAt((sz) => splits.filter((ls) => widest(ls, sz) <= room).sort((a, b) => a.length - b.length || widest(a, sz) - widest(b, sz))[0]) ?? setAt(greedy) ?? this.title;
        // (centred down the room the drawing fills: a painting's is the whole frame's height, a drawing's stops over the captions)
        this.titleAt = [(SAFE.left + this.titleEdge - 40) / 2, (side ? (SAFE.top + FLOOR) / 2 : H / 2) + strokeText(title, face, this.title.size).capHeight / 2];
      }
    }
    // the camera creeps in 3% over the span on the board's middle (smooth at 30 fps, under the drawing's 12)
    this.cam = new Cam2D([{ t: st, x: W / 2, y: H / 2, z: 1 }], { creep: 0.03 / Math.max(1, span) });
  }

  /**
   * A leader from a part to its label's edge, by the same pen, thinner (none under 34 px: the label sits on it): a grey
   * rule, or with the libraries' own pens in the line's own black, as their demos draw every line.
   */
  private leaderOf([a, b]: [P, P], i: number, ink?: string): InkShape | null {
    return Math.hypot(b[0] - a[0], b[1] - a[1]) > 34 ? inkPoly([a, b], this.opts('inkPoly', { seed: 401 + i * 3, pen: this.look.pen, hand: this.look.hand ? 0.7 : 0, width: Math.max(2, PENS[this.look.pen].width * 0.45), ink: ink ?? this.look.label?.ink ?? (this.ownPen() ? 'type' : 'rule') })) : null;
  }

  /** rough.js's or perfect-freehand's look: every word, ring and leader by the look's own pen. */
  private ownPen() { return this.look.pen === 'rough' || this.look.pen === 'freehand'; }

  override dispose() { this.ground.dispose(); this.sheet.texture.dispose(); this.press?.dispose(); }

  /**
   * How long a travel or a level takes: until the part's next act, or the plate's end (0.6 s at least), so the thing
   * is caught on its way whenever it is seen, never already parked.
   */
  private actSpan(q: ExampleInk['parts'][number], a: Act & { t: number }) {
    return Math.max(0.6, (q.acts.find((b) => b.t > a.t && b.kind !== 'fall')?.t ?? this.ctx.end - 0.25) - a.t);
  }

  /** A part's pose at t from its acts (stepped at 12 a second: a drawn pose, never a tween). */
  private pose(q: ExampleInk['parts'][number], t: number): Pose {
    const tt = cadence(t, 2), p: Pose = { dx: 0, dy: 0, rot: 0, sx: 1, sy: 1, level: q.acts.some((a) => a.kind === 'fill') ? 0 : 1, show: 1 };
    for (const a of q.acts) {
      const u = (tt - a.t) / 0.3, k = clamp(u);
      if (a.kind === 'pop') { if (tt < a.t) p.show = 0; else { const s = u < 1 ? 1.08 * smootherstep(0, 1, u / 0.7) - 0.08 * smootherstep(0.7, 1, u) * (u > 0.7 ? 1 : 0) : 1; p.sx *= Math.max(0.01, s); p.sy *= Math.max(0.01, s); } }
      else if (a.kind === 'drop') { if (tt < a.t) p.show = 0; else p.dy += -(q.box[1] + q.box[3] + 200) * (1 - ease.outBack(k)); }
      else if (a.kind === 'rise') { if (tt < a.t) p.show = 0; else p.dy += (2100 - q.box[1]) * (1 - ease.outCubic(k)); }
      else if (a.kind === 'slide') { if (tt < a.t) p.show = 0; else p.dx += (1200 - q.box[0]) * (1 - ease.outCubic(k)); }
      else if (a.kind === 'leave') p.dx += (1200 - q.box[0]) * ease.inCubic(k);
      else if (a.kind === 'squeeze') { const s = Math.sin(Math.PI * k); p.sx *= 1 + 0.1 * s; p.sy *= 1 - 0.12 * s; }
      else if (a.kind === 'move' && isP(a.by)) { const m = ease.inOutQuad(clamp((tt - a.t) / this.actSpan(q, a))); p.dx += a.by[0] * m; p.dy += a.by[1] * m; }
      else if (a.kind === 'tilt') p.rot = lerp(p.rot, ((Number(a.deg) || 0) * Math.PI) / 180, ease.inOutCubic(clamp((tt - a.t) / 0.4)));
      else if (a.kind === 'fill') p.level = lerp(p.level, clamp(Number(a.to ?? 1)), smootherstep(0, 1, (tt - a.t) / this.actSpan(q, a)));
    }
    return p;
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, cam = this.cam, tf = this.sheet.at(f), tc = this.sheet.held(f), target = this.press ? this.press.target : out;
    this.ground.render(r, target, { t: f.t, cam });
    if (this.sheet.stale(tf)) {
      const c = this.sheet.ctx, on = this.on, look = this.look, painted = !!look.paint;
      this.sheet.clear();
      c.save();
      cam.apply(c, tc);
      // the sheet's paper under the drawing, its grain fixed to the sheet (a camera move carries it)
      // (the libraries' own looks keep their white page: a photo is never pasted there, the drawing redraws what it shows)
      if (this.photo && !this.ownPen()) {
        // (a photo in place of the paper: cover-fitted a little past the frame, so the creep never shows its edge)
        const m = this.photo, s = Math.max((W + 80) / m.w, (H + 80) / m.h);
        c.drawImage(mediaCanvas(m), W / 2 - (m.w * s) / 2, H / 2 - (m.h * s) / 2, m.w * s, m.h * s);
      } else if (this.ownPen()) {
        // (the libraries' own page is a screen's flat white, as their demos draw on it: no fibre, no tooth)
        c.fillStyle = '#FFFFFF'; c.fillRect(-200, -200, W + 400, H + 400);
      } else if (look.sheet !== 'board') paperGround(c, look.sheet, { rect: [-200, -200, W + 400, H + 400] });
      if (this.title) {
        // (two lines: centred on the one line's baseline, the second written once the first is)
        const T = this.title, lines = T.lines ?? [T.text];
        lines.forEach((text, i) => inkWrite(c, text, this.titleAt[0], this.titleAt[1] + (i - (lines.length - 1) / 2) * T.step, tf, T.t0 + i * clamp(0.055 * Array.from(lines[0]!).length, 0.35, 1.4), this.opts('inkWrite', { size: T.size, align: 'center', pen: look.pen === 'marker', font: look.font === 'readable' ? 'felix' : look.font, nib: look.pen, on, ...(look.pen === 'brush' ? { width: T.size * 0.12 } : look.pen === 'freehand' ? { width: T.size * 0.13 } : this.ownPen() ? { width: look.label!.width * 1.15 } : {}) })));
      }
      const { k, dx, dy } = this.fit;
      const current = this.parts.reduce((j, q, i) => (q.t0 <= tf && (j < 0 || q.t0 >= this.parts[j]!.t0) ? i : j), -1);
      const poses: Pose[] = [];
      this.parts.forEach((q, i) => {
        const ps = this.pose(q, tf);
        poses[i] = ps;
        if (ps.show <= 0) return;
        c.save();
        // (a bleed backdrop is on the board; the rest fitted, then posed)
        if (q.bleed) { c.translate(this.board.dx, this.board.dy); c.scale(this.board.k, this.board.k); }
        else {
          c.translate(dx, dy); c.scale(k, k);
          c.translate(ps.dx, ps.dy);
          c.translate(q.pivot[0], q.pivot[1]); c.rotate(ps.rot); c.scale(ps.sx, ps.sy); c.translate(-q.pivot[0], -q.pivot[1]);
        }
        // a paper cut-out: the piece under its ink, torn, a stitch sewn round it
        if (q.p.cut && q.s.region[0] && tf >= q.t0) piece(c, q.s.region[0], { paper: 'card', tint: q.p.fillInk === 'accent' || !q.p.fillInk ? this.accent : String(q.p.fillInk), seed: 5 + i, stitch: true, lift: 0.2, rough: 4, rim: 4 });
        // the copies a 'fall' drops: each from its place, accelerating, gone at the end (12 drawings a second)
        for (const a of q.acts) if (a.kind === 'fall' && tf >= a.t) {
          const every = Math.max(0.15, Number(a.every) || 0.5), dyy = Number(a.dy) || 400, stop = q.acts.find((b) => b !== a && b.t > a.t && b.kind === 'fall')?.t ?? Infinity, tt = cadence(tf, 2);
          for (let n = 0; ; n++) {
            const born = a.t + n * every;
            if (born > tt || born > stop) break;
            const u = (tt - born) / 0.45;
            if (u >= 1) continue;
            c.save(); c.translate(0, dyy * u * u); c.globalAlpha *= 1 - smootherstep(0.85, 1, u);
            drawInk(c, q.s, tf, q.t0 - 9, { on }); if (q.fill) drawInk(c, q.fill, tf, q.t0 - 9, { on });
            c.restore();
          }
        }
        // a painted part: its paint over its whole time, or its line first and the paint after (a wash spilling past
        // the line), or the paint first and the line after (a print's key line)
        const lineAt = painted ? (look.lineAfter ? q.t0 + q.dur * 0.45 : q.t0) : q.t0, lineDur = painted ? q.dur * 0.55 : q.dur;
        if (!(q.p.cut && q.p.outline !== true)) drawInk(c, q.s, tf, lineAt, { dur: lineDur, pen: i === current && look.pen === 'marker', fillAfter: 0.8, on, boil: look.pen === 'marker' || look.pen === 'charcoal' });
        if (q.fill) {
          // the fill after its outline; a level clips it from the foot of its box (a tank filling)
          const [bx, by, bw, bh] = q.fill.box, lv = ps.level;
          if (lv > 0) {
            c.save();
            if (lv < 1) { c.beginPath(); c.rect(bx - 20, by + bh * (1 - lv), bw + 40, bh * lv + 20); c.clip(); }
            const levelled = q.acts.some((a) => a.kind === 'fill');
            if (q.fill.paint) drawInk(c, q.fill, tf, levelled ? q.t0 - 9 : look.outline && !look.lineAfter ? q.t0 + q.dur * 0.35 : q.t0, { dur: look.outline && !look.lineAfter ? q.dur * 0.65 : look.lineAfter ? q.dur * 0.62 : q.dur, on });
            else drawInk(c, q.fill, tf, levelled ? q.t0 - 9 : q.t0 + q.dur * 0.8, { dur: 0.6, fillDur: clamp(q.fill.strokes.length * 0.02, 0.3, 0.9), on });
            c.restore();
          }
        }
        c.restore();
      });
      // the paper's tooth over the finished picture (under the words: they are written on it afterwards)
      if (!this.photo || this.ownPen()) inkTooth(c, [-200, -200, W + 400, H + 400], look.tooth);
      // the words last, over every line: leaders, then labels (a moving part's ride with it), then the notes, ringed
      const lab = look.label;
      this.parts.forEach((q, i) => {
        if (!q.label) return;
        // (a label rides its part's travel; a part that turns or squeezes takes its leader's foot with it)
        const ps = poses[i] ?? q.end, e = q.end, ride: P = [(ps.dx - e.dx) * k, (ps.dy - e.dy) * k];
        // (a label the camera's creep and drift, or its part's travel, would carry past the safe area is held at its edge
        // there, its leader drawn to where it is held)
        const L = q.label, a0 = this.cam.toScreen(tc, [L.at[0] + ride[0], L.at[1] + ride[1] - LABEL * 0.45]), a1 = this.cam.toScreen(tc, [L.at[0] + ride[0] + L.w, L.at[1] + ride[1] + LABEL * 0.5]), zs = (a1[0] - a0[0]) / Math.max(1, L.w);
        const held: P = [(Math.max(0, SAFE.left + 4 - a0[0]) - Math.max(0, a1[0] - SAFE.right + 4)) / zs, (Math.max(0, SAFE.top + 4 - a0[1]) - Math.max(0, a1[1] - READ_FOOT + 4)) / zs];
        if (held[0] || held[1]) { ride[0] += held[0]; ride[1] += held[1]; }
        const leader = held[0] || held[1] || ps.rot !== e.rot || ps.sx !== e.sx || ps.sy !== e.sy ? this.leaderOf([((m) => [m[0] * k + dx, m[1] * k + dy] as P)(posed(q.pivot, ps, q.from)), [q.label.to[0] + ride[0], q.label.to[1] + ride[1]]], i, q.label.ink) : null;
        // (a painted part is labelled once it is mostly laid in)
        const lt = q.t0 + q.dur * (painted ? 0.75 : 0.5);
        if (leader !== null) drawInk(c, leader, tf, lt, { dur: 0.25, on, alpha: 0.8 });
        c.save(); c.translate(ride[0], ride[1]);
        if (q.leader && leader === null && !held[0] && !held[1]) drawInk(c, q.leader, tf, lt, { dur: 0.25, on, alpha: 0.8 });
        inkWrite(c, String(q.p.label).slice(0, 26), q.label.at[0], q.label.at[1] + LABEL * 0.36, tf, lt + q.dur * 0.1, this.opts('inkWrite', { size: LABEL, on, ...(lab ? { font: lab.font, nib: lab.nib, width: Math.max(lab.width, this.press?.stroke ?? 0), ...(q.label.ink ?? lab.ink ? { color: q.label.ink ?? lab.ink } : {}) } : { font: look.pen === 'brush' ? 'readable' : look.font === 'script' ? 'felix' : look.font, nib: 'marker', width: Math.max(5, this.press?.stroke ?? 0) }) }));
        c.restore();
      });
      for (const q of this.notes) {
        inkWrite(c, q.n.text, q.n.at[0], q.n.at[1], tf, q.t0, this.opts('inkWrite', { size: q.size, align: 'center', color: this.accent.startsWith('#') ? this.accent : undefined, ink: 'accent', pen: look.pen === 'marker', font: look.font === 'tech' ? 'tech' : 'felix', nib: this.ownPen() || look.pen === 'brush' ? look.pen : 'marker', on, ...(look.pen === 'brush' ? { width: Math.max(9, this.press?.stroke ?? 0) } : this.ownPen() ? { width: Math.max(look.label!.width * 1.1, this.press?.stroke ?? 0) } : {}) }));
        if (q.ring) drawInk(c, q.ring, tf, q.t0 + 0.7, { dur: 0.45, pen: look.pen === 'marker', on });
      }
      for (const w of this.scrawls) inkScrawl(c, w.text, w.at[0], w.at[1], tf, w.t0, this.opts('inkScrawl', { size: w.size, font: w.font, align: 'center', until: w.until, seed: 7, ...(w.color ? { color: w.color } : {}) }));
      c.restore();
      this.sheet.upload();
    }
    this.ctx.comp.draw(r, this.sheet.texture, target, cam.smear(f.t, tc));
    if (this.press) this.press.render(r, out);
    // (a light sheet: the bloom held over the paper, or it and the halation bleed warm into the thin dark lines)
    // (the libraries' white page stays a screen's white to its corners: no shoulder greying it, no glow)
    if (this.ownPen() && !this.press) return { bloom: 0 };
    return { bloom: 0.15, bloomThreshold: 1.6, halation: 0 };
  }
}
