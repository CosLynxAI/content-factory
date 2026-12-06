// The collage: the story's own photos and things made into paper and pictures on the beat, never generated. Three
// registers, one kit. (1) Cut paper (Vox's look, and the editorial collage it comes from): sheets torn and cut, the
// photos printed on them as a newspaper would (halftone, engraving), taped down; type cut from card or typed on slips;
// every piece casts the shadow of its height and lands by hand, on twos. (2) Word props: a real thing cut out of a
// photo (the line's "cutout:" material) printed in black and white, springing in beside its key word on a ground lit
// through a blind, as hand-made word-prop reels do. (3) Word plates: a real picture per stressed word (the line's
// "pictures:" material), graded as one, the layout switching on every word (full bleed, a stacked pair, a 2x2 grid,
// framed on black, a cut-out on paper) as fast as 0.3 s a word, one anchor held across them all.
//
//   paperGround(c, 'slate');                                            // the table under everything
//   print(c, this.photo, [160, 420, 760, 520], { lift: 0.3, style: { screen: 'halftone' } });
//   tape(c, 190, 430, 170, -0.7, tf, said('ship') + 0.1);
//   cutType(c, 'ACCIDENT', 540, 360, tf, said('accident'), { size: 190 });
//   const pr = propPrint(this.clock, { screen: 'halftone', spot: 'signal' });      // once: a print of the cut-out
//   prop(c, pr, [140, 440, 800, 700], tf, beats[0].t0, { in: 'slide', from: 'right', outAt: beats[0].t1 });
//   const plates = wordPlates(wordBeats(words.map((w) => this.said(w)), this.ctx.end), this.pics);   // in init()
//   drawWordPlate(c, beatAt(plates, tf)!, this.prints, tf, { anchor: { pill: 'HOW TO COME UP WITH IDEAS' } });
//
// Every call is a pure function of t: nothing is kept between frames but the prints (made once per photo and look).
import { HEX, mix, shade, light, BRANDED } from '../palette';
import { paintRamp } from './lightField';
import { castShadow } from './shadow';
import { W, H, K, FIT, REEL, SAFE } from '../../format';
import { clamp, lerp, hash, mulberry32, noise1, fbm1, cadence, frameIdx, TWOS, spring, EASE } from '../util';
import { F, font, layout, textPath2D } from '../type';
import { logEnter } from '../motionlog';
import { markCanvas, cssLinear } from '../legible';
import { mediaCanvas, type Media } from '../media';
import { GROUND, FROZEN_CANVASES } from '../gl';
import { wordPair } from './statement';

type P = [number, number];
type Rect = [number, number, number, number];
type RGB = [number, number, number];

// ---- colour ----

/** [r, g, b] 0-255 of a palette role ('signal', 'bone'...) or a '#RRGGBB' / '#RGB' colour. */
function rgbOf(colour: string): RGB {
  const v = (HEX as Record<string, string>)[colour] ?? colour;
  const s = /^#[0-9a-f]{3}$/i.test(v) ? '#' + [...v.slice(1)].map((ch) => ch + ch).join('') : v;
  if (!/^#[0-9a-f]{6}$/i.test(s)) throw new Error(`paper: "${colour}" is not a palette role or a #RRGGBB colour`);
  const n = parseInt(s.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const css = (c: RGB, a = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;
const hexOf = (c: RGB) => '#' + c.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
/** The pale fibrous core a sheet bares where it tears, and the light edge of cut card. */
const CORE: RGB = [240, 235, 224];
/** Ink on a print or a typed slip: near black, a little warm (a brand's: its own dark). */
const INK_BLACK: RGB = BRANDED ? rgbOf('ink') : [28, 26, 24];

// ---- paper ----

/**
 * The papers: kraft (brown wrapping paper and card), cream (an old page), newsprint (grey-white, fibrous),
 * white (cartridge), slate (charcoal card: the dark table), card (coloured construction paper: give `tint`,
 * a palette role or a colour; default the accent). Under a brand every paper is one of its tones: white its light, slate
 * its dark lifted, cream and newsprint its light warmed by the accent's tint or greyed, kraft its accent's shade softened.
 */
export type PaperKind = 'kraft' | 'cream' | 'newsprint' | 'white' | 'slate' | 'card';
const BASE: Record<Exclude<PaperKind, 'card'>, string> = BRANDED
  ? { kraft: mix('blood', 'bone', 0.45), cream: mix('bone', 'ember', 0.12), newsprint: mix('bone', 'graphite', 0.22), white: HEX.bone, slate: mix('ink', 'graphite', 0.3) }
  : { kraft: '#A9845B', cream: '#E8DECA', newsprint: '#D8D3C6', white: '#F1EEE7', slate: '#2C2E30' };
// how much each paper varies: its slow cloud, its mottle, its grain, its fibres (count, strength) and specks
const GRAIN: Record<PaperKind, { cloud: number; mottle: number; grain: number; fibres: number; fibre: number; specks: number }> = {
  kraft: { cloud: 0.08, mottle: 0.05, grain: 0.07, fibres: 1500, fibre: 0.11, specks: 70 },
  cream: { cloud: 0.05, mottle: 0.03, grain: 0.03, fibres: 700, fibre: 0.05, specks: 26 },
  newsprint: { cloud: 0.04, mottle: 0.03, grain: 0.05, fibres: 1000, fibre: 0.06, specks: 40 },
  white: { cloud: 0.025, mottle: 0.02, grain: 0.025, fibres: 500, fibre: 0.04, specks: 10 },
  slate: { cloud: 0.11, mottle: 0.06, grain: 0.08, fibres: 700, fibre: 0.07, specks: 34 },
  card: { cloud: 0.05, mottle: 0.04, grain: 0.045, fibres: 650, fibre: 0.06, specks: 16 },
};
/** The colour a paper is (its tint for card). */
function baseOf(kind: PaperKind, tint?: string): RGB {
  return rgbOf(tint ?? (kind === 'card' ? 'signal' : BASE[kind]));
}
/** A paper's own colour (its base under the grain), as CSS: what a shadow on the sheet is a shade of (shadowStyle `on`). */
export const paperColour = (kind: PaperKind = 'cream', tint?: string) => hexOf(baseOf(kind, tint));

const TILE = 512;
/** Value noise that repeats every TILE px (`cells` lattice cells across it), -1..1. */
function tiledNoise(x: number, y: number, cells: number, seed: number) {
  const X = (x / TILE) * cells, Y = (y / TILE) * cells, ix = Math.floor(X), iy = Math.floor(Y);
  const fx = X - ix, fy = Y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const w = (n: number) => ((n % cells) + cells) % cells;
  const h = (a: number, b: number) => hash(w(a), w(b), seed);
  return lerp(lerp(h(ix, iy), h(ix + 1, iy), u), lerp(h(ix, iy + 1), h(ix + 1, iy + 1), u), v) * 2 - 1;
}

const tilesMade = new Map<string, HTMLCanvasElement>();
/** A TILE x TILE texture of the paper that repeats seamlessly: its cloud, mottle and grain, fibres and specks. */
function tileOf(kind: PaperKind, base: RGB): HTMLCanvasElement {
  const key = `${kind}|${hexOf(base)}`;
  const made = tilesMade.get(key);
  if (made) return made;
  const cv = document.createElement('canvas');
  cv.width = cv.height = TILE;
  const c = cv.getContext('2d')!, img = c.createImageData(TILE, TILE), g = GRAIN[kind];
  const seed = 17 + Object.keys(GRAIN).indexOf(kind) * 31;
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const cloud = 0.6 * tiledNoise(x, y, 3, seed) + 0.4 * tiledNoise(x, y, 7, seed + 1);
    const mottle = tiledNoise(x, y, 23, seed + 2) * 0.6 + tiledNoise(x, y, 61, seed + 3) * 0.4;
    const v = 1 + g.cloud * cloud + g.mottle * mottle + g.grain * (hash(x, y, seed + 4) - 0.5) * 2;
    const i = (y * TILE + x) * 4;
    img.data[i] = clamp(base[0] * v, 0, 255); img.data[i + 1] = clamp(base[1] * v, 0, 255); img.data[i + 2] = clamp(base[2] * v, 0, 255); img.data[i + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  // fibres: short curved strands, lighter and darker than the sheet, drawn across the tile's seams
  const rnd = mulberry32(seed + 5), dark = kind === 'slate';
  c.lineCap = 'round';
  for (let i = 0; i < g.fibres; i++) {
    const x0 = rnd() * TILE, y0 = rnd() * TILE, L = 5 + rnd() * rnd() * 46, an = rnd() * Math.PI * 2, bend = (rnd() - 0.5) * L * 0.6;
    const light = dark ? rnd() < 0.8 : rnd() < 0.45, a = g.fibre * (0.35 + rnd() * 0.65);
    c.strokeStyle = light ? `rgba(255,252,244,${a})` : `rgba(40,28,14,${a})`;
    c.lineWidth = 0.5 + rnd() * 0.9;
    const x1 = x0 + Math.cos(an) * L, y1 = y0 + Math.sin(an) * L, mx = (x0 + x1) / 2 - Math.sin(an) * bend, my = (y0 + y1) / 2 + Math.cos(an) * bend;
    for (const dx of [-TILE, 0, TILE]) for (const dy of [-TILE, 0, TILE]) {
      c.beginPath(); c.moveTo(x0 + dx, y0 + dy); c.quadraticCurveTo(mx + dx, my + dy, x1 + dx, y1 + dy); c.stroke();
    }
  }
  for (let i = 0; i < g.specks; i++) {
    const x = rnd() * TILE, y = rnd() * TILE, r = 0.5 + rnd() * rnd() * 1.6;
    c.fillStyle = dark ? `rgba(220,216,206,${0.12 + rnd() * 0.2})` : `rgba(30,20,10,${0.18 + rnd() * 0.35})`;
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  }
  tilesMade.set(key, cv);
  FROZEN_CANVASES.add(cv);
  return cv;
}

const patterns = new WeakMap<CanvasRenderingContext2D, Map<string, CanvasPattern>>();
/**
 * The paper as a fill for `c` (a repeating pattern in the context's own px: it moves and zooms with the camera
 * the context has applied). `tint` colours card, or any paper (a palette role or a colour).
 */
export function paper(c: CanvasRenderingContext2D, kind: PaperKind = 'cream', tint?: string): CanvasPattern {
  const base = baseOf(kind, tint), key = `${kind}|${hexOf(base)}`;
  let m = patterns.get(c);
  if (!m) patterns.set(c, (m = new Map()));
  let p = m.get(key);
  if (!p) { p = c.createPattern(tileOf(kind, base), 'repeat')!; m.set(key, p); }
  return p;
}

/** The sheet everything lies on: `rect` (default far past the frame at any framing) filled with the paper. */
export function paperGround(c: CanvasRenderingContext2D, kind: PaperKind = 'cream', o: { tint?: string; rect?: Rect } = {}) {
  if (GROUND.none) return; // (a layer over other pictures: no sheet under it, gl.ts GROUND)
  const [x, y, w, h] = o.rect ?? [-4000, -4000, 9080, 9920];
  c.save();
  c.fillStyle = paper(c, kind, o.tint);
  c.fillRect(x, y, w, h);
  c.restore();
}

// ---- torn and cut edges ----

export interface TornOpts {
  /** The piece's own tear (default 1): two pieces with one seed tear alike. */
  seed?: number;
  /** Which edges are torn (true) or cut clean (false): one for all, or one per edge (a rect: top, right, bottom, left). Default all torn. */
  edges?: boolean | boolean[];
  /** How far a torn edge wanders, px (default 7). */
  rough?: number;
  /** The width of the pale core a torn edge bares, px (default 5). */
  rim?: number;
}

/** A piece's outline (`path`), its body inside the torn core (`body`), the fibres standing off its torn edges (`hairs`) and its box. */
export interface Torn { path: Path2D; body: Path2D; hairs: Path2D; box: Rect }

const tornMade = new Map<string, Torn>();
/**
 * The outline of a piece of paper: `shape` a rect [x, y, w, h] or a polygon, each edge torn (a ragged wander
 * with a fine bite, baring the paper's core) or cut (a scissor line, a hair off true). A rect's corners are cut
 * a little off square, by hand. The outline is the same wherever the piece is: move a piece with the
 * context's transform (translate, rotate), never by moving its shape, so its edge never shimmers.
 */
export function torn(shape: Rect | P[], o: TornOpts = {}): Torn {
  const key = JSON.stringify([shape, o.seed ?? 1, o.edges ?? true, o.rough ?? 7, o.rim ?? 5]);
  const made = tornMade.get(key);
  if (made) return made;
  const seed = o.seed ?? 1, rough = o.rough ?? 7, rim = o.rim ?? 5;
  const isRect = shape.length === 4 && typeof shape[0] === 'number';
  let pts: P[];
  if (isRect) {
    const [x, y, w, h] = shape as Rect, j = (i: number) => (hash(i, seed, 71) - 0.5) * 3;
    pts = [[x + j(0), y + j(1)], [x + w + j(2), y + j(3)], [x + w + j(4), y + h + j(5)], [x + j(6), y + h + j(7)]];
  } else pts = (shape as P[]).map((p) => [p[0], p[1]] as P);
  let area = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i]!, b = pts[(i + 1) % pts.length]!; area += a[0] * b[1] - b[0] * a[1]; }
  const out = area >= 0 ? 1 : -1;
  const path = new Path2D(), body = new Path2D(), hairs = new Path2D();
  let first = true, minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let e = 0; e < pts.length; e++) {
    const A = pts[e]!, B = pts[(e + 1) % pts.length]!, L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (L < 1e-6) continue;
    const dx = (B[0] - A[0]) / L, dy = (B[1] - A[1]) / L, nx = dy * out, ny = -dx * out;
    const isTorn = Array.isArray(o.edges) ? o.edges[e] ?? true : o.edges ?? true, n = Math.max(2, Math.ceil(L / 3)), es = seed * 13.7 + e * 5.3;
    for (let i = 0; i < n; i++) {
      const s = (L * i) / n, bx = A[0] + dx * s, by = A[1] + dy * s;
      // (a tear eases into the corners, so two edges always meet)
      const taper = 1 - (1 - clamp(Math.min(s, L - s) / 14)) ** 2;
      let d: number, r = 0;
      if (isTorn) {
        d = rough * (0.74 * fbm1(s / 46 + es, 3, seed) + 0.26 * noise1(s / 5.5 + es, seed + 3)) * taper;
        r = rim * (0.3 + 0.7 * (0.5 + 0.5 * noise1(s / 15 + es, seed + 9))) * taper;
      } else d = 0.45 * noise1(s / 28 + es, seed + 5);
      const px = bx + nx * d, py = by + ny * d, qx = px - nx * r, qy = py - ny * r;
      if (first) { path.moveTo(px, py); body.moveTo(qx, qy); first = false; } else { path.lineTo(px, py); body.lineTo(qx, qy); }
      minX = Math.min(minX, px); maxX = Math.max(maxX, px); minY = Math.min(minY, py); maxY = Math.max(maxY, py);
      if (isTorn && hash(i, es, 11) < 0.32) {
        const an = Math.atan2(ny, nx) + (hash(i, es, 12) - 0.5) * 1.3, len = 1.2 + hash(i, es, 13) * 3.6;
        hairs.moveTo(px - nx * 0.6, py - ny * 0.6); hairs.lineTo(px + Math.cos(an) * len, py + Math.sin(an) * len);
      }
    }
  }
  path.closePath(); body.closePath();
  const t: Torn = { path, body, hairs, box: Number.isFinite(minX) ? [minX, minY, maxX - minX, maxY - minY] : [0, 0, 0, 0] };
  if (tornMade.size > 600) tornMade.clear();
  tornMade.set(key, t);
  return t;
}

// ---- pieces ----

export interface PieceOpts extends TornOpts {
  /** The paper (default 'newsprint'). */
  paper?: PaperKind;
  /** Its colour: a palette role or a colour (card's own; any paper may take one). */
  tint?: string;
  /** How high it lies above what is under it (castShadow; default 0.25). */
  lift?: number;
  /** Turned about its box's centre, radians (default 0). */
  angle?: number;
  /** Its opacity (default 1). */
  alpha?: number;
  /** The light across it, brighter to the top left (default 1; 0 for none). */
  shade?: number;
  /** A stitch sewn round it 7 px in from its edge (dashes 6 on 5, like sewn felt), in this colour (true: the paper's core). */
  stitch?: boolean | string;
}

/** A polygon moved `d` px in along its edges' normals (each corner on its two edges' offset lines, its spike held to 3d). */
function inset(pts: P[], d: number): P[] {
  let area = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i]!, b = pts[(i + 1) % pts.length]!; area += a[0] * b[1] - b[0] * a[1]; }
  const s = area >= 0 ? 1 : -1, n = pts.length;
  return pts.map((p, i) => {
    const a = pts[(i - 1 + n) % n]!, b = pts[(i + 1) % n]!;
    const e0 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1, e1 = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    // (the inward normals of the edges in and out of this corner, y down: a positive area runs clockwise)
    const n0: P = [(-(p[1] - a[1]) / e0) * s, ((p[0] - a[0]) / e0) * s], n1: P = [(-(b[1] - p[1]) / e1) * s, ((b[0] - p[0]) / e1) * s];
    const bx = n0[0] + n1[0], by = n0[1] + n1[1], bl = Math.hypot(bx, by) || 1, k = Math.min(3, 1 / Math.max(0.33, (bx * n0[0] + by * n0[1]) / bl));
    return [p[0] + (bx / bl) * d * k, p[1] + (by / bl) * d * k];
  });
}

/**
 * A piece of paper: its shadow, its torn core, the paper, then `content` drawn inside it (clipped to its body,
 * in the same px: a print, a drawing, type), the light across it and the fibres off its torn edges. Returns
 * its outline (for a second piece to tuck under it, or a string to pin to its corner).
 */
export function piece(c: CanvasRenderingContext2D, shape: Rect | P[], o: PieceOpts = {}, content?: (c: CanvasRenderingContext2D) => void): Torn {
  const tn = torn(shape, { seed: o.seed, edges: o.edges, rough: o.rough, rim: o.rim });
  const [bx, by, bw, bh] = tn.box, kind = o.paper ?? 'newsprint', base = baseOf(kind, o.tint), core = mix(base, CORE, kind === 'white' ? 0.5 : 0.74);
  c.save();
  c.globalAlpha *= clamp(o.alpha ?? 1);
  if (o.angle) { c.translate(bx + bw / 2, by + bh / 2); c.rotate(o.angle); c.translate(-bx - bw / 2, -by - bh / 2); }
  castShadow(c, tn.path, { height: o.lift ?? 0.25 });
  c.fillStyle = css(core); c.fill(tn.path);
  c.fillStyle = paper(c, kind, o.tint); c.fill(tn.body);
  if (content) { c.save(); c.clip(tn.body); content(c); c.restore(); }
  const shade = o.shade ?? 1;
  if (shade > 0 && bw > 0 && bh > 0) {
    const g = c.createLinearGradient(bx, by, bx + bw, by + bh);
    g.addColorStop(0, `rgba(255,250,238,${0.08 * shade})`);
    g.addColorStop(0.5, 'rgba(255,250,238,0)');
    g.addColorStop(1, `rgba(24,16,8,${0.1 * shade})`);
    c.fillStyle = g; c.fill(tn.path);
  }
  c.strokeStyle = css(core, 0.55); c.lineWidth = 0.8; c.lineCap = 'round';
  c.stroke(tn.hairs);
  if (o.stitch) {
    const isRect = shape.length === 4 && typeof shape[0] === 'number', [x, y, w, h] = shape as Rect;
    const ring = inset(isRect ? [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] : (shape as P[]), 7);
    c.strokeStyle = typeof o.stitch === 'string' ? o.stitch : css(core, 0.9); c.lineWidth = 2.2; c.setLineDash([6, 5]);
    c.beginPath(); ring.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py))); c.closePath(); c.stroke();
    c.setLineDash([]);
  }
  c.restore();
  return tn;
}

/**
 * Torn strips of paper along a frame's edges (a collage's border: kraft at the top and the foot, as the
 * sheets a collage is laid on show): `rect` the frame in the context's px (default the screen), `depth` how far
 * they reach in (px, default 70), only the inner edge torn.
 */
export function edges(c: CanvasRenderingContext2D, rect: Rect = [0, 0, W, H], o: { sides?: ('top' | 'bottom' | 'left' | 'right')[]; depth?: number; paper?: PaperKind; tint?: string; seed?: number } = {}) {
  const [x, y, w, h] = rect, d = o.depth ?? 70, m = 80, seed = o.seed ?? 5;
  const shapes: Record<string, [Rect, boolean[]]> = {
    top: [[x - m, y - m, w + 2 * m, d + m], [false, false, true, false]],
    bottom: [[x - m, y + h - d, w + 2 * m, d + m], [true, false, false, false]],
    left: [[x - m, y - m, d + m, h + 2 * m], [false, true, false, false]],
    right: [[x + w - d, y - m, d + m, h + 2 * m], [false, false, false, true]],
  };
  (o.sides ?? ['top', 'bottom']).forEach((s, i) => {
    const [shape, torned] = shapes[s]!;
    piece(c, shape, { paper: o.paper ?? 'kraft', tint: o.tint, edges: torned, seed: seed + i * 7, rough: 16, rim: 7, lift: 0.18 });
  });
}

// ---- prints: the story's photos on paper ----

export interface PrintStyle {
  /**
   * How the photo is printed: 'halftone' (a newspaper's dot screen at 45 degrees), 'engrave' (a line screen
   * whose lines swell with the dark), 'mono' (a grey photo with grain), 'colour' (its own colours, a little
   * faded, as a magazine cutting), 'graded' (its own colours under the one grade a run of word plates shares: levels
   * set, a soft S, a fifth of the colour drained, the shadows warmed), 'threshold' (two tones cut at `level`, a photocopy's
   * hard black and white).
   * Default 'halftone'.
   */
  screen?: 'halftone' | 'engrave' | 'mono' | 'colour' | 'graded' | 'threshold';
  /** Where 'threshold' cuts, 0..1 of the dark (default 0.5: lower inks more). */
  level?: number;
  /** The screen's cell, px of the print (default 5; 4-9). */
  cell?: number;
  /** Contrast after the levels are set (default 1.05). */
  contrast?: number;
  /** The ink: a palette role or a colour (default near black). */
  ink?: string;
  /**
   * Lift the picture off its background: 'alpha' (a transparent PNG's own), 'white' (an engraving or a product
   * on white), 'auto' (its own transparency when it has any, else white), or none (default).
   */
  key?: 'alpha' | 'white' | 'auto';
  /** The source region to print [x, y, w, h], source px (default all of it). */
  crop?: Rect;
  /** The print's long side at most, px (default 1400). */
  max?: number;
  /** Its mid-tone set to the screen's middle grey (a gamma by its median, 0.4-2.5): a dark photo prints as a picture, not a blot of ink. */
  balance?: boolean;
  /** A picture smaller than `max` is scaled up to it first (at most 6x), so its dots are screened at the size it is drawn, never blown up after. */
  up?: boolean;
}

const printsMade = new WeakMap<Media, Map<string, HTMLCanvasElement>>();
/**
 * The photo printed as `s` asks: a canvas of the print, white where no ink lies (draw it with
 * `globalCompositeOperation = 'multiply'` on a piece, so the paper shows through it), transparent outside the
 * picture when `key` lifts it. Made once per photo and style. Load the photo with loadImage(url, { canvas: true }).
 */
const PRINTS_KEPT = 12;
export function printOf(m: Media, s: PrintStyle = {}): HTMLCanvasElement {
  const key = JSON.stringify(s);
  let mm = printsMade.get(m);
  if (!mm) printsMade.set(m, (mm = new Map()));
  const made = mm.get(key);
  if (made) return made;
  if (mm.size >= PRINTS_KEPT) mm.delete(mm.keys().next().value!);
  const src = mediaCanvas(m), [cx, cy, cw, ch] = s.crop ?? [0, 0, src.width, src.height];
  const k = Math.min(s.up ? 6 : 1, (s.max ?? 1400) / Math.max(cw, ch)), w = Math.max(1, Math.round(cw * k)), h = Math.max(1, Math.round(ch * k));
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d', { willReadFrequently: true })!;
  c.drawImage(src, cx, cy, cw, ch, 0, 0, w, h);
  const img = c.getImageData(0, 0, w, h), d = img.data, n = w * h, lum = new Float32Array(n), alpha = new Float32Array(n);
  let keyBy = s.key;
  if (keyBy === 'auto') { keyBy = 'white'; for (let i = 3; i < d.length; i += 4) if (d[i]! < 250) { keyBy = 'alpha'; break; } }
  for (let i = 0; i < n; i++) lum[i] = (0.2126 * d[i * 4]! + 0.7152 * d[i * 4 + 1]! + 0.0722 * d[i * 4 + 2]!) / 255;
  // the white that is background: the light pixels joined to the picture's border (a white face inside the
  // subject stays), flooded in from the edges
  const ground = new Uint8Array(n);
  if (keyBy === 'white') {
    const stack: number[] = [];
    const seed = (i: number) => { if (!ground[i] && lum[i]! > 0.86) { ground[i] = 1; stack.push(i); } };
    for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
    while (stack.length) {
      const i = stack.pop()!, x = i % w;
      if (x > 0) seed(i - 1);
      if (x < w - 1) seed(i + 1);
      if (i >= w) seed(i - w);
      if (i < n - w) seed(i + w);
    }
  }
  for (let i = 0; i < n; i++) alpha[i] = keyBy === 'alpha' ? d[i * 4 + 3]! / 255 : keyBy === 'white' && ground[i] ? clamp((0.965 - lum[i]!) / 0.07) : 1;
  // the levels: the darkest and lightest half percent of the picture set black and white
  const seen = Array.from(lum.filter((_, i) => alpha[i]! > 0.5)).sort((a, b) => a - b);
  const lo = seen.length ? seen[Math.floor(seen.length * 0.005)]! : 0, hi = seen.length ? seen[Math.floor(seen.length * 0.995)]! : 1;
  const con = s.contrast ?? 1.05, screen = s.screen ?? 'halftone', cell = Math.max(2, s.cell ?? 5), ink = rgbOf(s.ink ?? hexOf(INK_BLACK));
  const mid = seen.length ? clamp((seen[Math.floor(seen.length / 2)]! - lo) / Math.max(1e-3, hi - lo), 0.02, 0.98) : 0.5;
  const gamma = s.balance ? clamp(Math.log(0.5) / Math.log(mid), 0.4, 2.5) : 1;
  /** The dark at a point: 0 paper, 1 solid ink. */
  const dark = (i: number) => {
    const v = clamp((lum[i]! - lo) / Math.max(1e-3, hi - lo)) ** gamma;
    return clamp(0.5 + (0.5 - v) * con);
  };
  const ca = Math.cos(Math.PI / 4), sa = Math.sin(Math.PI / 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    let cover: number;
    if (screen === 'halftone') {
      // the dot of the screen cell this pixel is in, sized by the dark at the cell's centre
      const u = (x * ca + y * sa) / cell, v = (-x * sa + y * ca) / cell, ru = Math.round(u), rv = Math.round(v);
      const sx = clamp(Math.round((ru * ca - rv * sa) * cell), 0, w - 1), sy = clamp(Math.round((ru * sa + rv * ca) * cell), 0, h - 1);
      const r = Math.sqrt(dark(sy * w + sx)) * 0.74, dist = Math.hypot(u - ru, v - rv);
      cover = clamp((r - dist) / 0.09 + 0.5);
    } else if (screen === 'engrave') {
      // lines at 30 degrees, a slow wave in them, each as wide as the dark under it
      const u = (x * 0.866 + y * 0.5) / cell, v = (-x * 0.5 + y * 0.866) / cell + 0.18 * Math.sin(u * 0.55);
      const half = dark(i) * 0.5, dist = Math.abs(v - Math.round(v));
      cover = clamp((half - dist) / 0.08 + 0.5);
    } else if (screen === 'threshold') cover = clamp((dark(i) - (s.level ?? 0.5)) / 0.04 + 0.5);
    else cover = dark(i);
    const grain = (hash(x, y, 7) - 0.5) * 0.08;
    const o = i * 4;
    if (screen === 'graded') {
      // (one grade, so a burst of pictures from many cameras reads as one film's)
      const rgb = [0, 1, 2].map((ch) => { const v = clamp((d[o + ch]! / 255 - lo) / Math.max(1e-3, hi - lo)); return lerp(v, v * v * (3 - 2 * v), 0.35); });
      const l = 0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]!, warm = 0.035 * (1 - l);
      d[o] = (lerp(l, rgb[0]!, 0.8) + warm) * 255 + grain * 160; d[o + 1] = lerp(l, rgb[1]!, 0.8) * 255 + grain * 160; d[o + 2] = (lerp(l, rgb[2]!, 0.8) - warm + 0.012 * l) * 255 + grain * 160;
    } else if (screen === 'colour') {
      // the photo's own colours, faded toward the paper and warmed a little
      const f = 0.82;
      d[o] = lerp(246, d[o]! * 0.97 + 6, f) + grain * 255; d[o + 1] = lerp(242, d[o + 1]! * 0.95 + 4, f) + grain * 255; d[o + 2] = lerp(232, d[o + 2]! * 0.9, f) + grain * 255;
    } else {
      const c2 = clamp(cover + (screen === 'mono' ? grain : grain * 0.4));
      d[o] = lerp(255, ink[0], c2); d[o + 1] = lerp(255, ink[1], c2); d[o + 2] = lerp(255, ink[2], c2);
    }
    d[o + 3] = Math.round(alpha[i]! * 255);
  }
  c.putImageData(img, 0, 0);
  mm.set(key, cv);
  return cv;
}

/**
 * Draws a print (printOf) into `rect`, covering it (`fit: 'cover'`, the default, cropped about `focus`, 0..1 of
 * the print, default the centre) or fitting inside it ('contain'), multiplied onto what is under it (a piece's
 * paper) unless `normal`.
 * @internal
 */
export function printIn(c: CanvasRenderingContext2D, pr: HTMLCanvasElement, rect: Rect, o: { fit?: 'cover' | 'contain'; focus?: P; normal?: boolean } = {}) {
  const [x, y, w, h] = rect, k = (o.fit ?? 'cover') === 'cover' ? Math.max(w / pr.width, h / pr.height) : Math.min(w / pr.width, h / pr.height);
  const dw = pr.width * k, dh = pr.height * k, [fx, fy] = o.focus ?? [0.5, 0.5];
  const ox = x + (w - dw) * clamp(fx), oy = y + (h - dh) * clamp(fy);
  c.save();
  if (!o.normal) c.globalCompositeOperation = 'multiply';
  c.drawImage(pr, ox, oy, dw, dh);
  c.restore();
}

/**
 * A photo printed on a piece of paper: piece() with the print in it (printOf, `style`), covering the piece's
 * box less `margin` (px of bare paper round the print; default 0, a print to its torn edges). The print is made
 * at 1.25x the piece's size unless the style says otherwise, so its screen reads as a newspaper's on screen.
 */
export function print(c: CanvasRenderingContext2D, m: Media, shape: Rect, o: PieceOpts & { style?: PrintStyle; margin?: number; focus?: P } = {}): Torn {
  // (the print's size in 128 px steps: a piece that grows reuses a few prints rather than making one a frame)
  const [x, y, w, h] = shape, mg = o.margin ?? 0, pr = printOf(m, { max: Math.max(128, Math.ceil((Math.max(w, h) * 1.25) / 128) * 128), ...o.style });
  return piece(c, shape, o, (cc) => printIn(cc, pr, [x + mg, y + mg, w - 2 * mg, h - 2 * mg], { focus: o.focus }));
}

const stickersMade = new WeakMap<HTMLCanvasElement, Map<number, HTMLCanvasElement>>();
const STICKERS_KEPT = 12;
/**
 * A picture cut out round its own outline (a print keyed off its background: printOf with `key`), with a white
 * border `rim` px round it as scissors leave it (default 8; 0 for none), lying `lift` above the sheet. `rect`
 * is where the cut-out's box goes (the picture contained in it); `contact` strengthens its contact shadow (castShadow, default 1).
 */
export function cutout(c: CanvasRenderingContext2D, pr: HTMLCanvasElement, rect: Rect, o: { rim?: number; lift?: number; angle?: number; alpha?: number; contact?: number } = {}) {
  const rim = Math.max(0, o.rim ?? 8), [x, y, w, h] = rect, k = Math.min(w / pr.width, h / pr.height);
  if (!(k > 0) || !Number.isFinite(k) || !pr.width || !pr.height) return;
  // the cut-out in print px: the picture over its white border (a dilation of its outline), made once per
  // border width in print px (to a quarter px), so the border is `rim` on screen at any size
  const r = Math.round((rim / k) * 4) / 4, pad = Math.ceil(r) + 2;
  let mm = stickersMade.get(pr);
  if (!mm) stickersMade.set(pr, (mm = new Map()));
  let st = mm.get(r);
  if (!st) {
    if (mm.size >= STICKERS_KEPT) mm.delete(mm.keys().next().value!);
    st = document.createElement('canvas');
    st.width = pr.width + 2 * pad; st.height = pr.height + 2 * pad;
    const sc = st.getContext('2d')!;
    if (r > 0) {
      const sil = document.createElement('canvas');
      sil.width = st.width; sil.height = st.height;
      const s2 = sil.getContext('2d')!;
      s2.drawImage(pr, pad, pad);
      s2.globalCompositeOperation = 'source-in';
      s2.fillStyle = '#F7F4EE'; s2.fillRect(0, 0, sil.width, sil.height);
      for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; sc.drawImage(sil, Math.cos(a) * r, Math.sin(a) * r); }
      sc.drawImage(sil, 0, 0);
    }
    sc.drawImage(pr, pad, pad);
    mm.set(r, st);
  }
  const dw = pr.width * k, dh = pr.height * k, ox = x + (w - dw) / 2 - pad * k, oy = y + (h - dh) / 2 - pad * k, sw = st.width * k, sh = st.height * k;
  c.save();
  c.globalAlpha *= clamp(o.alpha ?? 1);
  if (o.angle) { c.translate(x + w / 2, y + h / 2); c.rotate(o.angle); c.translate(-x - w / 2, -y - h / 2); }
  castShadow(c, () => c.drawImage(st!, ox, oy, sw, sh), { height: o.lift ?? 0.3, contact: o.contact });
  c.drawImage(st, ox, oy, sw, sh);
  c.restore();
}

/**
 * A shape cut from paper: `shape` a Path2D (type from textPath2D, or any outline a scene
 * builds) filled with the paper, its cut edge catching the light, a white border `rim` px round it as a
 * sticker has (default 0), lying `lift` above the sheet. `rule` 'evenodd' cuts the holes in a shape.
 */
export function cutPaper(c: CanvasRenderingContext2D, shape: Path2D, o: { paper?: PaperKind; tint?: string; rim?: number; lift?: number; alpha?: number; rule?: CanvasFillRule } = {}) {
  const kind = o.paper ?? 'card', base = baseOf(kind, o.tint), rim = o.rim ?? 0, rule = o.rule ?? 'nonzero';
  c.save();
  c.globalAlpha *= clamp(o.alpha ?? 1);
  castShadow(c, () => c.fill(shape, rule), { height: o.lift ?? 0.2, grow: rim });
  c.lineJoin = 'round';
  if (rim > 0) { c.strokeStyle = '#F7F4EE'; c.lineWidth = rim * 2; c.stroke(shape); c.fillStyle = '#F7F4EE'; c.fill(shape, rule); }
  c.fillStyle = paper(c, kind, o.tint); c.fill(shape, rule);
  c.strokeStyle = css(mix(base, CORE, 0.6), 0.42); c.lineWidth = 1.3; c.stroke(shape);
  c.restore();
}

// ---- tape ----

/**
 * A strip of masking tape `len` px long centred on (x, y) at `angle`, holding a piece down: translucent, its
 * ends torn in teeth, a faint crease or two, its shadow barely off the sheet. It is slapped down at t0 (on
 * twos: lifted and a touch large on its first frame, flat by its third). `width` default 44 px. `peel` (0..0.8): its far end that much of its length still up off
 * the sheet, a hand still pressing it down.
 */
export function tape(c: CanvasRenderingContext2D, x: number, y: number, len: number, angle: number, t: number, t0: number | undefined, o: { width?: number; seed?: number; tint?: string; alpha?: number; peel?: number } = {}) {
  logEnter('tape', 'pop', t0, (t0 ?? 0) + 0.17);
  if (t0 === undefined || cadence(t, 2) < cadence(t0, 2)) return;
  const k = clamp((cadence(t, 2) - cadence(t0, 2)) / (2 * TWOS)), wd = o.width ?? 44, seed = o.seed ?? Math.round(x * 3 + y * 7), base = rgbOf(o.tint ?? '#E7DBB4');
  const half = len / 2, hw = wd / 2, tooth = (i: number, e: number) => (hash(i, seed, e) - 0.5) * 6 + (i % 2 ? 2 : -2);
  const shape = new Path2D();
  shape.moveTo(-half + tooth(0, 1), -hw);
  for (let s = -half + 6; s < half - 6; s += 12) shape.lineTo(s, -hw + noise1(s / 40, seed) * 0.6);
  for (let i = 0, yy = -hw; yy <= hw; i++, yy += 3.4) shape.lineTo(half + tooth(i, 2), Math.min(yy, hw));
  for (let s = half - 6; s > -half + 6; s -= 12) shape.lineTo(s, hw + noise1(s / 40, seed + 1) * 0.6);
  for (let i = 0, yy = hw; yy >= -hw; i++, yy -= 3.4) shape.lineTo(-half + tooth(i, 3), Math.max(yy, -hw));
  shape.closePath();
  c.save();
  c.translate(x, y); c.rotate(angle);
  const s = lerp(1.06, 1, EASE.enter(k));
  c.scale(s, s);
  c.globalAlpha *= clamp(o.alpha ?? 1);
  const body = (lift: number) => {
    castShadow(c, shape, { height: lift });
    c.globalAlpha *= 0.8;
    c.fillStyle = css(base); c.fill(shape);
    c.globalAlpha *= 0.3;
    c.fillStyle = paper(c, 'white'); c.fill(shape);
    c.globalAlpha /= 0.3;
    c.clip(shape);
    // creases across it and the faint streaks of its backing along it
    c.lineWidth = 1.2;
    for (let i = 0; i < 3; i++) {
      const at = (hash(i, seed, 4) - 0.5) * len * 0.8, tilt = (hash(i, seed, 5) - 0.5) * 0.5;
      c.strokeStyle = 'rgba(255,255,250,0.35)'; c.beginPath(); c.moveTo(at - hw * tilt, -hw); c.lineTo(at + hw * tilt, hw); c.stroke();
      c.strokeStyle = 'rgba(90,70,40,0.1)'; c.beginPath(); c.moveTo(at + 1.6 - hw * tilt, -hw); c.lineTo(at + 1.6 + hw * tilt, hw); c.stroke();
    }
    c.strokeStyle = 'rgba(120,96,56,0.16)'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(-half, -hw + 0.8); c.lineTo(half, -hw + 0.8); c.moveTo(-half, hw - 0.8); c.lineTo(half, hw - 0.8); c.stroke();
  };
  // (a strip still being pressed down: its far end `peel` of its length up off the sheet, turned and its shadow wide)
  const peel = clamp(o.peel ?? 0, 0, 0.8), fold = half - peel * len;
  if (!peel) body(lerp(0.35, 0.03, k));
  else {
    c.save(); c.beginPath(); c.rect(-half - 12, -hw - 12, fold + half + 12, wd + 24); c.clip(); body(lerp(0.35, 0.03, k)); c.restore();
    c.save(); c.translate(fold, 0); c.rotate(-0.09); c.scale(1.05, 1.1); c.translate(-fold, 0);
    c.beginPath(); c.rect(fold, -hw - 40, half - fold + 40, wd + 80); c.clip(); body(0.7);
    c.fillStyle = 'rgba(255,253,245,0.28)'; c.fillRect(fold, -hw, half - fold + 8, wd); c.restore();
  }
  c.restore();
}

// ---- type: cut from card, typed on slips ----

export interface CutTypeOpts {
  /** Cap size, px (default 180). */
  size?: number;
  /** Anybody's width, 62-125 (default 62: condensed, as a poster's letters are cut). */
  width?: number;
  /** The card's colour: a palette role or a colour (default the accent). */
  tint?: string;
  /** The paper it is cut from (default 'card'). */
  paper?: PaperKind;
  align?: 'left' | 'center' | 'right';
  /** Extra space between letters, px (default size x 0.02). */
  tracking?: number;
  /** Seconds between letters landing (default 0.06: the word lands within half a second). */
  stagger?: number;
  seed?: number;
  /** How high the letters lie above the sheet once down (default 0.12). */
  lift?: number;
  /** A pale border round each letter, px, as a letter cut from card stuck on a cut of paper has (default 0). */
  rim?: number;
}

/** The width of `text` cut from card at `size` (cutType's own layout), to fit a line before it is drawn. */
export const cutWidth = (text: string, size: number, o: { width?: number; tracking?: number } = {}) => layout(text, F.grotesk(o.width ?? 62, 900), size, o.tracking ?? size * 0.02).width;

/**
 * A word set in letters cut from card (`x` its anchor by `align`, `y` its baseline), each a touch off true,
 * landing one after another from t0 (on twos: held up and large on its first frame, down by its fourth) and
 * casting its shadow. The reel's one slam, a label stuck on the thing it names. Returns its box once it is up.
 */
export function cutType(c: CanvasRenderingContext2D, text: string, x: number, y: number, t: number, t0: number | undefined, o: CutTypeOpts = {}): Rect | null {
  const size = o.size ?? 180, fam = F.grotesk(o.width ?? 62, 900), tracking = o.tracking ?? size * 0.02, st = o.stagger ?? 0.06, seed = o.seed ?? 3;
  const chars = Array.from(text), L = layout(text, fam, size, tracking);
  logEnter('cut type', 'pop', t0, (t0 ?? 0) + st * Math.max(0, chars.length - 1) + 0.25, { text });
  if (t0 === undefined || cadence(t, 2) < cadence(t0, 2)) return null;
  const x0 = o.align === 'center' ? x - L.width / 2 : o.align === 'right' ? x - L.width : x;
  const kind = o.paper ?? 'card', tint = o.tint ?? 'signal', tt = cadence(t, 2);
  let shown = 0;
  L.glyphs.forEach((g, i) => {
    if (g.ch === ' ') { shown++; return; }
    const ti = cadence(t0 + i * st, 2);
    if (tt < ti) return;
    shown++;
    const k = EASE.enter(clamp((tt - ti) / (3 * TWOS)));
    const gx = x0 + g.x, gy = y + (hash(i, seed, 1) - 0.5) * size * 0.03, a = (hash(i, seed, 2) - 0.5) * 0.07;
    const cx = gx + g.w / 2, cy = gy - size * 0.36, s = lerp(1.24, 1, k);
    c.save();
    c.translate(cx, cy); c.rotate(a * lerp(2.2, 1, k)); c.scale(s, s); c.translate(-cx, -cy);
    cutPaper(c, textPath2D(g.ch, fam, size, gx, gy), { paper: kind, tint, lift: lerp(0.8, o.lift ?? 0.12, k), rim: o.rim });
    c.restore();
  });
  const box: Rect = [x0, y - size * 0.74, L.width, size * 0.74];
  if (shown === chars.length && tt >= cadence(t0 + (chars.length - 1) * st, 2) + 3 * TWOS)
    markCanvas(c, { text, box: [box[0], box[1], box[0] + box[2], box[1] + box[3]], color: cssLinear(hexOf(baseOf(kind, tint))) ?? [1, 1, 1], family: fam, kind: 'label' });
  return box;
}

export interface TilesOpts {
  /** Type size, px (default 64). */
  size?: number;
  /** A tile per letter (default: a ransom note's tiles), or one slip per word. */
  per?: 'letter' | 'word';
  /** The tiles' paper (default 'white'). */
  paper?: PaperKind;
  tint?: string;
  /** The type's ink (default near black). */
  ink?: string;
  align?: 'left' | 'center' | 'right';
  seed?: number;
  /** Seconds a character takes to type (default 0.07: a typist's even pace; typing never eases). */
  rate?: number;
  /** The tiles' height above the sheet once down (default 0.1). */
  lift?: number;
  /** The line's width at most, px: the size is cut to fit it. */
  fit?: number;
  /** Its last `tumble` letters still falling off the line, each lower, more turned and higher off the sheet than the one before. */
  tumble?: number;
  /**
   * A ransom note: every tile cut from a different print source, its face, size, case, paper, ink, cut edge and
   * tilt picked from curated sets by this seed (true: the line's `seed`), so no two neighbours match. Off: one
   * typewriter on one paper.
   */
  ransom?: boolean | number;
}

/** One tile's print source: its face and size (a share of the line's), case (null as typed), paper, ink, cut and tilt. */
interface TileLook { fam: string; k: number; upper: boolean | null; paper: PaperKind; tint?: string; ink: string; cut: 'clean' | 'snip' | 'torn'; tilt: number }

// The print sources the letters are cut from: a newspaper's headline, a magazine's Didone, a poster's wide and
// condensed grotesk, a packet's fat serif and sticker face, a book's crafted serif, a typed or typeset document (the
// library's faces only: fonts.json, every one licensed to embed).
const RANSOM_FACES = ['Anton', 'Gloock', 'BodoniModa-700', 'BodoniModaItalic-700', 'Anybody-1250-900', 'Anybody-620-900', 'Anybody-1000-300', 'Caprasimo', 'BagelFatOne', 'Basteleur-Bold', 'CourierPrime-700', 'Typewriter'];
// ...and the stock each was printed on, with its ink (a dark stock's letters print light; card untinted is the accent)
const RANSOM_STOCK: { paper: PaperKind; tint?: string; ink: string }[] = [
  { paper: 'newsprint', ink: '#1C1A18' }, { paper: 'white', ink: '#1C1A18' }, { paper: 'cream', ink: '#3A2A1E' },
  { paper: 'card', tint: '#8FB49A', ink: '#1C1A18' }, { paper: 'card', tint: '#E9C23A', ink: '#1C1A18' }, { paper: 'card', tint: '#1D1C1E', ink: '#F1EEE7' },
  { paper: 'white', ink: '#C23A2E' }, { paper: 'card', ink: '#F1EEE7' }, { paper: 'slate', ink: '#E8DECA' }, { paper: 'card', tint: '#3A5BA8', ink: '#F1EEE7' },
];
// Under a brand, the letters are cut from its own faces at the weights and widths their files have, printed on its tones.
const BRAND_STOCK: { paper: PaperKind; tint?: string; ink: string }[] = [
  { paper: 'newsprint', ink: HEX.ink }, { paper: 'white', ink: HEX.ink }, { paper: 'cream', ink: HEX.blood }, { paper: 'card', tint: 'ember', ink: HEX.ink },
  { paper: 'card', tint: 'ink2', ink: HEX.bone }, { paper: 'white', ink: HEX.signal }, { paper: 'card', ink: HEX.bone }, { paper: 'slate', ink: HEX.bone }, { paper: 'kraft', ink: HEX.ink },
];
const ransomFaces = () => (BRANDED ? [...new Set([F.serif(700), F.serif(700, true), F.grotesk(125, 900), F.grotesk(62, 900), F.grotesk(100, 300), F.sans(100, 700), F.typewriter()])] : RANSOM_FACES);

/** Tile i's print source in a ransom note with this seed (a tile never shares its face or its stock with the one before). */
function ransomLook(i: number, seed: number): TileLook {
  const pick = (n: number, salt: number) => {
    const at = (j: number) => Math.floor(hash(j, seed, salt) * n);
    return i > 0 && at(i) === at(i - 1) ? (at(i) + 1) % n : at(i);
  };
  const stocks = BRANDED ? BRAND_STOCK : RANSOM_STOCK, faces = ransomFaces();
  const stock = stocks[pick(stocks.length, 41)]!, r = hash(i, seed, 44), c = hash(i, seed, 43);
  return {
    fam: faces[pick(faces.length, 40)]!, k: 0.86 + 0.42 * hash(i, seed, 42), upper: c < 0.35 ? null : c < 0.7, ...stock,
    cut: r < 0.45 ? 'snip' : r < 0.75 ? 'clean' : 'torn', tilt: (hash(i, seed, 45) - 0.5) * 0.4,
  };
}

/** The tiles of `text` at `size`, laid left to right: each unit (a letter, or a word), its x from the line's start, its print source in a ransom note, and the line's width. */
function tileRun(text: string, size: number, per: 'letter' | 'word', ransom: number | null = null) {
  const padX = size * (per === 'letter' ? 0.16 : 0.3), gap = size * 0.1, space = size * 0.42;
  const units: { text: string; at: number; w: number; look: TileLook | null }[] = [];
  const unit = (s: string, at: number) => {
    if (ransom === null) return units.push({ text: s, at, w: layout(s, F.typewriter(), size).width, look: null });
    // (a ransom tile's padding grows with its letter, so a big letter sits on a big scrap)
    const look = ransomLook(units.length, ransom), shown = look.upper === null ? s : look.upper ? s.toUpperCase() : s.toLowerCase();
    units.push({ text: shown, at, w: layout(shown, look.fam, size * look.k).width + 2 * padX * (look.k - 1), look });
  };
  if (per === 'letter') Array.from(text).forEach((ch, i) => ch !== ' ' && unit(ch, i));
  else { let at = 0; for (const wd of text.split(' ')) { if (wd) unit(wd, at); at += wd.length + 1; } }
  let run = 0;
  const xs = units.map((u, i) => {
    if (i) run += text.slice(units[i - 1]!.at + units[i - 1]!.text.length, u.at).includes(' ') ? space : gap;
    const at = run;
    run += u.w + 2 * padX;
    return at;
  });
  return { units, xs, total: run, padX };
}

/** The ransom seed `o` asks for (null: plain tiles). */
const ransomSeed = (o: Pick<TilesOpts, 'ransom' | 'seed'>) => (o.ransom === undefined || o.ransom === false ? null : o.ransom === true ? o.seed ?? 9 : o.ransom);

/** The width of `text` typed as tiles at `size` (tiles' own layout, `ransom` and `seed` as tiles takes them), to fit a line before it is typed. */
export const tilesWidth = (text: string, size: number, per: 'letter' | 'word' = 'letter', o: Pick<TilesOpts, 'ransom' | 'seed'> = {}) => tileRun(text, size, per, ransomSeed(o)).total;

/** A scrap cut with scissors in a few strokes: the rect with about half its corners snipped off, each by its own share of the shorter side. */
function snipped([x, y, w, h]: Rect, seed: number): P[] {
  const corners: P[] = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], pts: P[] = [];
  corners.forEach(([cx, cy], j) => {
    if (hash(j, seed, 62) < 0.5) { pts.push([cx, cy]); return; }
    const [px, py] = corners[(j + 3) % 4]!, [nx, ny] = corners[(j + 1) % 4]!, d = Math.min(w, h) * (0.1 + 0.22 * hash(j, seed, 61));
    pts.push([cx + Math.sign(px - cx) * d, cy + Math.sign(py - cy) * d], [cx + Math.sign(nx - cx) * d * 0.8, cy + Math.sign(ny - cy) * d * 0.8]);
  });
  return pts;
}

/**
 * Key words typed on paper (`x` the anchor by `align`, `y` the middle of the line): a typewriter's letters,
 * each on its own small tile (or a word to a slip), each tile a touch turned and off the line, laid down as it
 * is typed from t0. A date, a name, a label stuck on the thing it names ('NO IDEA', '1902', 'SEAWATER').
 * Returns the line's box.
 */
export function tiles(c: CanvasRenderingContext2D, text: string, x: number, y: number, t: number, t0: number | undefined, o: TilesOpts = {}): Rect | null {
  const fam = F.typewriter(), rate = o.rate ?? 0.07, seed = o.seed ?? 9, per = o.per ?? 'letter';
  logEnter('tiles', 'type', t0, (t0 ?? 0) + text.length * rate, { text });
  if (t0 === undefined || cadence(t, 2) < cadence(t0, 2)) return null;
  // the tiles: one per letter (a space a gap) or one per word, laid left to right, the size cut to `fit`
  const ransom = ransomSeed(o), size = Math.min(o.size ?? 64, o.fit ? ((o.size ?? 64) * o.fit) / Math.max(1, tilesWidth(text, o.size ?? 64, per, o)) : Infinity);
  const { units, xs, total, padX } = tileRun(text, size, per, ransom);
  const x0 = o.align === 'center' ? x - total / 2 : o.align === 'right' ? x - total : x, ink = rgbOf(o.ink ?? hexOf(INK_BLACK));
  const tt = cadence(t, 2);
  let shown = 0;
  units.forEach((u, i) => {
    const ti = cadence(t0 + u.at * rate, 2);
    if (tt < ti) return;
    shown++;
    // (a ransom tile is its print source's size, face, stock, cut and tilt; a plain one the typewriter's on the line's paper)
    const L = u.look, sz = size * (L?.k ?? 1), hgt = sz * 1.18, px = padX * (L?.k ?? 1), fam = L?.fam ?? F.typewriter();
    const k = clamp((tt - ti) / (2 * TWOS)), tw = u.w + 2 * padX;
    const tx = x0 + xs[i]!, ty0 = y - hgt / 2 + (hash(i, seed, 1) - 0.5) * size * (L ? 0.16 : per === 'letter' ? 0.09 : 0.04);
    const fall = Math.max(0, i - (units.length - (o.tumble ?? 0)) + 1), ty = ty0 + fall * size * 0.62;
    const a = (L ? L.tilt : (hash(i, seed, 2) - 0.5) * (per === 'letter' ? 0.1 : 0.05)) + fall * (0.16 + 0.3 * (hash(i, seed, 8) - 0.5)), s = lerp(1.08, 1, k);
    const rect: Rect = [tx, ty, tw, hgt], tint = rgbOf(L?.ink ?? hexOf(ink));
    c.save();
    c.translate(tx + tw / 2, ty + hgt / 2); c.rotate(a); c.scale(s, s); c.translate(-tx - tw / 2, -ty - hgt / 2);
    piece(c, L?.cut === 'snip' ? snipped(rect, seed + i) : rect, { paper: L?.paper ?? o.paper ?? 'white', tint: L ? L.tint : o.tint, edges: L?.cut === 'torn', rough: L ? 3.5 : undefined, rim: L ? 3 : undefined, seed: seed + i, lift: lerp(0.45, (o.lift ?? 0.1) + 0.2 * fall, k), shade: 0.6 }, (cc) => {
      cc.font = `${sz}px "${fam}"`;
      cc.textBaseline = 'middle';
      cc.fillStyle = css(tint, 0.92); cc.fillText(u.text, tx + px, ty + hgt / 2 + sz * 0.04);
      // the ribbon's ink: a faint second strike a hair off the typed letter (a printed one has none)
      if (fam === F.typewriter()) { cc.fillStyle = css(tint, 0.22); cc.fillText(u.text, tx + px + 0.7, ty + hgt / 2 + sz * 0.04 + 0.5); }
    });
    c.restore();
  });
  // (a ransom line's box holds its biggest scrap; it is measured as its first letter's face and ink)
  const hgt = size * 1.18 * Math.max(1, ...units.map((u) => u.look?.k ?? 1)), box: Rect = [x0, y - hgt / 2, total, hgt], first = units[0]?.look;
  if (shown === units.length && tt >= cadence(t0 + (units[units.length - 1]?.at ?? 0) * rate, 2) + 2 * TWOS)
    markCanvas(c, { text, box: [box[0], box[1], box[0] + box[2], box[1] + box[3]], color: cssLinear(first?.ink ?? hexOf(ink)) ?? [0, 0, 0], family: first?.fam ?? fam, kind: 'label' });
  return box;
}

// ---- paint ----

/**
 * A swash of thick paint from a to b, `width` px wide, laid on from t0 over `dur` (default 0.3 s, on twos): a
 * loaded brush's solid body, its bristles' ridges streaking it lighter and darker along the stroke, its start
 * pressed round and its far end breaking into dry bristle tails, its two edges wandering together as a hand's
 * stroke does. A label set on it reads as painted over ('SEAWATER' on a teal stroke); a print laid on it, as
 * pasted over a daub. Multiplied into a light paper unless `blend: 'normal'`.
 */
export function brush(c: CanvasRenderingContext2D, a: P, b: P, width: number, t: number, t0: number | undefined, o: { tint?: string; seed?: number; dur?: number; blend?: 'multiply' | 'normal'; alpha?: number } = {}) {
  const dur = o.dur ?? 0.3;
  logEnter('brush', 'draw', t0, (t0 ?? 0) + dur);
  if (t0 === undefined || cadence(t, 2) < cadence(t0, 2)) return;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, seed = o.seed ?? 2, col = rgbOf(o.tint ?? 'signal');
  const k = EASE.enterSoft(clamp((cadence(t, 2) - cadence(t0, 2)) / dur)), n = Math.round(clamp(width / 2.4, 14, 220));
  // the bristles in a few shades of the paint, a path each (fine and overlapping, so the body is solid and only
  // their ridges streak it), then a few hairs of light and shade along it where the paint stands up
  const SHADES = [-0.08, -0.04, 0, 0.03, 0.06], paths = SHADES.map(() => new Path2D()), ridges = [new Path2D(), new Path2D()];
  const bend = (s: number) => noise1(s / 260, seed + 4) * width * 0.06;
  // the paint's body under the bristles, solid from the pressed start to where the brush begins to run dry
  const body = new Path2D(), bA = width * 0.18, bB = Math.min(L - width * 0.55, bA + (L + width * 0.3) * k), side = (s: number, e: number): P => [a[0] + ux * s - uy * (e + bend(s)), a[1] + uy * s + ux * (e + bend(s))];
  if (bB > bA) {
    for (let s = bA; s <= bB; s += 8) { const [x, y] = side(s, -width * 0.43); if (s === bA) body.moveTo(x, y); else body.lineTo(x, y); }
    for (let s = bB; s >= bA; s -= 8) { const [x, y] = side(s, width * 0.43); body.lineTo(x, y); }
    body.closePath();
  }
  for (let j = 0; j < n; j++) {
    const v = j / (n - 1), edge = Math.abs(v - 0.5) * 2, off = (v - 0.5) * width;
    // (the outer bristles touch down later and lift sooner: a round pressed start, a far end split into tails)
    const s0 = width * (0.3 * edge ** 2 + 0.12 * hash(j, seed, 1)), s1 = L - width * 0.35 * edge ** 2 + (hash(j, seed, 2) - 0.25) * width * 0.7;
    const dry = width * (0.35 + 0.6 * hash(j, seed, 5)), end = Math.min(s1, s0 + (s1 - s0 + width * 0.3) * k);
    const p = paths[Math.floor(hash(j, seed, 3) * SHADES.length)]!, r = hash(j, seed, 6) < 0.22 ? ridges[hash(j, seed, 7) < 0.6 ? 0 : 1]! : null;
    let down = false;
    for (let s = s0; s <= end; s += 4) {
      // dry toward its tail: broken ever more often; and now and then a hair's skip in the body
      const u = clamp((s - (s1 - dry)) / dry), wet = noise1(s / 17 + j * 1.7, seed) > -1 + 2.1 * u ** 1.5 && noise1(s / 41 + j * 2.3, seed + 7) > -0.95;
      // the whole stroke bends as one (its edges wander together), each bristle a hair off its line
      const w = off + bend(s) + noise1(s / 23 + j, seed + 5) * 1.3, x = a[0] + ux * s - uy * w, y = a[1] + uy * s + ux * w;
      if (!wet) { down = false; continue; }
      if (down) { p.lineTo(x, y); r?.lineTo(x, y - 0.8); } else { p.moveTo(x, y); r?.moveTo(x, y - 0.8); }
      down = true;
    }
  }
  c.save();
  c.globalAlpha *= clamp(o.alpha ?? 1);
  if ((o.blend ?? 'multiply') === 'multiply') c.globalCompositeOperation = 'multiply';
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.fillStyle = css(col); c.fill(body);
  c.lineWidth = (width / n) * 1.8;
  SHADES.forEach((d, i) => { c.strokeStyle = css(d < 0 ? shade(col, -d) : light(col, d)); c.stroke(paths[i]!); });
  c.lineWidth = Math.max(0.8, (width / n) * 0.5);
  c.strokeStyle = css(light(col, 0.35), 0.4); c.stroke(ridges[0]!);
  c.strokeStyle = css(shade(col, 0.3), 0.35); c.stroke(ridges[1]!);
  c.restore();
}

// ---- string ----

/** A polyline sampled every ~4 px: its points and running lengths. */
function sampled(pts: P[]): { pts: P[]; len: number[] } {
  const len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  return { pts, len };
}

/** Draws the first `upto` px of a sampled string: its shadow, its body and its ply twisting along it. */
function drawString(c: CanvasRenderingContext2D, s: { pts: P[]; len: number[] }, upto: number, col: RGB, width: number) {
  if (upto <= 0) return;
  const path = new Path2D();
  let last = 0;
  for (let i = 0; i < s.pts.length && s.len[i]! <= upto; i++) { const [x, y] = s.pts[i]!; if (i) path.lineTo(x, y); else path.moveTo(x, y); last = i; }
  if (last + 1 < s.pts.length) {
    const a = s.pts[last]!, b = s.pts[last + 1]!, u = clamp((upto - s.len[last]!) / Math.max(1e-6, s.len[last + 1]! - s.len[last]!));
    path.lineTo(lerp(a[0], b[0], u), lerp(a[1], b[1], u));
  }
  c.save();
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.lineWidth = width;
  castShadow(c, () => c.stroke(path), { height: 0.08 });
  c.strokeStyle = css(shade(col, 0.25)); c.lineWidth = width + 1.2; c.stroke(path);
  c.strokeStyle = css(col); c.lineWidth = width; c.stroke(path);
  // the ply: short twists across the strand, dark then light, every few px
  c.lineWidth = Math.max(0.9, width * 0.3);
  for (let i = 1; i < s.pts.length && s.len[i]! <= upto; i += 1) {
    if (Math.floor(s.len[i]! / (width * 0.8)) === Math.floor(s.len[i - 1]! / (width * 0.8))) continue;
    const [x, y] = s.pts[i]!, [px, py] = s.pts[i - 1]!, d = Math.hypot(x - px, y - py) || 1, tx = (x - px) / d, ty = (y - py) / d, h = width * 0.55;
    const dx = (tx * 0.6 - ty) * h, dy = (ty * 0.6 + tx) * h;
    c.strokeStyle = css(shade(col, 0.45), 0.6); c.beginPath(); c.moveTo(x - dx, y - dy); c.lineTo(x + dx, y + dy); c.stroke();
    c.strokeStyle = css(light(col, 0.4), 0.45); c.beginPath(); c.moveTo(x - dx + tx * 1.5, y - dy + ty * 1.5); c.lineTo(x + dx * 0.4 + tx * 1.5, y + dy * 0.4 + ty * 1.5); c.stroke();
  }
  c.restore();
}

/**
 * A loop of string laid round a thing (a circled answer, the subject the question is about): an ellipse
 * (rx, ry) about (cx, cy), a hand's wobble in it, its end crossing its start, laid from t0 over `dur` (default
 * 0.6 s). `tint` default the accent.
 */
export function loop(c: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, t: number, t0: number | undefined, o: { tint?: string; width?: number; dur?: number; seed?: number } = {}) {
  const dur = o.dur ?? 0.6;
  logEnter('string', 'draw', t0, (t0 ?? 0) + dur, { via: 'loop' });
  if (t0 === undefined || t < t0) return;
  const seed = o.seed ?? 4, a0 = -Math.PI * 0.62 + (hash(seed) - 0.5) * 0.6, n = 180, span = Math.PI * 2 + 0.42, pts: P[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + (span * i) / n, w = 1 + 0.03 * noise1(i / 22, seed) + 0.025 * (i / n);
    pts.push([cx + Math.cos(a) * rx * w, cy + Math.sin(a) * ry * w]);
  }
  const s = sampled(pts);
  drawString(c, s, s.len[s.len.length - 1]! * EASE.move(clamp((t - t0) / dur)), rgbOf(o.tint ?? 'signal'), o.width ?? 6);
}

/** A push pin seen from above at (x, y): its round head in `tint` (default the accent), lit from the top left, its shadow cast. */
export function pin(c: CanvasRenderingContext2D, x: number, y: number, o: { tint?: string; r?: number } = {}) {
  const r = o.r ?? 13, col = rgbOf(o.tint ?? 'signal');
  c.save();
  castShadow(c, () => { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }, { height: 0.35 });
  const g = c.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.1, x, y, r);
  g.addColorStop(0, css(light(col, 0.65))); g.addColorStop(0.45, css(col)); g.addColorStop(1, css(shade(col, 0.45)));
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  c.restore();
}

/**
 * A string pulled from a pin at `a` to a pin at `b`, from cause to effect: it runs from a with a hand's slack in it
 * (`sag`, px at its middle, default 4% of its length), laid from t0 over `dur` (default 0.7 s) and pinned at b as it
 * arrives. `tint` the string's (default the accent), `pinTint` the pins'.
 */
export function strand(c: CanvasRenderingContext2D, a: P, b: P, t: number, t0: number | undefined, o: { tint?: string; pinTint?: string; width?: number; dur?: number; sag?: number; seed?: number } = {}) {
  const dur = o.dur ?? 0.7;
  logEnter('string', 'draw', t0, (t0 ?? 0) + dur, { via: 'strand' });
  if (t0 === undefined || t < t0) return;
  const seed = o.seed ?? 6, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, sag = o.sag ?? L * 0.04, nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L, n = Math.max(24, Math.round(L / 6)), pts: P[] = [];
  // (the slack falls toward the sheet's foot: the normal that points down)
  const sd = ny >= 0 ? 1 : -1;
  for (let i = 0; i <= n; i++) {
    const u = i / n, d = sag * 4 * u * (1 - u) + noise1(u * 6, seed) * 3;
    pts.push([lerp(a[0], b[0], u) + nx * d * sd, lerp(a[1], b[1], u) + ny * d * sd]);
  }
  const s = sampled(pts), k = EASE.move(clamp((t - t0) / dur)), pt = o.pinTint ?? o.tint;
  drawString(c, s, s.len[s.len.length - 1]! * k, rgbOf(o.tint ?? 'signal'), o.width ?? 6);
  pin(c, a[0], a[1], { tint: pt });
  if (k >= 1) pin(c, b[0], b[1], { tint: pt });
}

// ---- stop motion ----

/**
 * The few px and the touch of turn a cut-out shifts by from one frame of stop motion to the next, on twos:
 * [dx, dy, angle]. Give each piece its own seed; `px` default 1 (0.6-1.6 reads as a hand-animated collage,
 * past 2 as a tremor). Apply it to a piece at rest, never to type being read.
 */
export function boil(t: number, seed: number, px = 1): [number, number, number] {
  const k = Math.floor(frameIdx(t) / 2);
  return [(hash(k, seed) - 0.5) * 2 * px, (hash(k, seed, 1) - 0.5) * 2 * px, (hash(k, seed, 2) - 0.5) * px * 0.007];
}

/** Where a piece is as a hand lays it down: its offset from its place, its turn, its height (a shadow's lift) and its scale. */
export interface Lay { x: number; y: number; a: number; lift: number; s: number }

/**
 * A piece laid down by hand, landing on its place at t0: it comes in over `dur` (default 0.35 s) from `from`
 * (px off its place, default [0, -70]: down from above), turned `turn` (default 0.07 rad) and held up (its
 * shadow wide and soft), settling flat to `lift` (default 0.2), on twos as stop motion is. null before it is
 * in the frame. Translate and rotate by it about the piece's centre, and pass `lift` to the piece. `what` names
 * the piece in the motion log.
 */
export function lay(t: number, t0: number | undefined, what: string, o: { from?: P; turn?: number; dur?: number; lift?: number } = {}): Lay | null {
  const dur = o.dur ?? 0.35;
  logEnter(what, 'move', t0 === undefined ? undefined : t0 - dur, t0 ?? 0);
  if (t0 === undefined) return null;
  const start = cadence(t0 - dur, 2), tt = cadence(t, 2);
  if (tt < start) return null;
  const k = EASE.enterSoft(clamp((tt - start) / dur)), [fx, fy] = o.from ?? [0, -70];
  return { x: fx * (1 - k), y: fy * (1 - k), a: (o.turn ?? 0.07) * (1 - k), lift: lerp(0.95, o.lift ?? 0.2, k), s: lerp(1.04, 1, k) };
}

// ---------------------------------------------------------------- word props

type Edge = 'left' | 'right' | 'top' | 'bottom';

/** A palette role ('signal', 'bone'...) or a '#RRGGBB' colour, as CSS. */
const cssOf = (colour: string) => (HEX as Record<string, string>)[colour] ?? colour;

// ---- the print ----

export interface PropLook {
  /** How it is printed (default 'halftone': a fine newspaper dot; 'threshold' a photocopy's two tones; 'mono' grey with grain; 'engrave'). */
  screen?: PrintStyle['screen'];
  /** The screen's cell, px of the print (default 4). */
  cell?: number;
  /** Contrast after the levels (default 1.25: a prop reads at a glance). */
  contrast?: number;
  /** Where 'threshold' cuts (default 0.5). */
  level?: number;
  /** The ink: a palette role or a colour (default near black). */
  ink?: string;
  /** The accent as a spot colour under the ink: the print's light tones take it (a duotone), inside `spotAt` only when given. */
  spot?: string;
  /** The ellipse of the print the spot covers, its box 0..1 of the print [x, y, w, h] (a clock's face, a cuff). */
  spotAt?: Rect;
  /** The print's long side at most, px (default 900). */
  max?: number;
  /** A small picture scaled up toward `max` before it is screened (at most 6x): crisp dots on a prop drawn big. */
  up?: boolean;
}

const spotted = new WeakMap<HTMLCanvasElement, Map<string, HTMLCanvasElement>>();
const trimmed = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();

/** A print cropped to what it shows: its transparent margins cut away (a full-size cut keeps its subject only), made once a print. */
function trim(pr: HTMLCanvasElement): HTMLCanvasElement {
  const made = trimmed.get(pr);
  if (made) return made;
  const w = pr.width, h = pr.height, d = pr.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3]! > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  let out = pr;
  if (x1 >= 0 && (x1 - x0 + 1) * (y1 - y0 + 1) < w * h * 0.92) {
    const m = 6, l = Math.max(0, x0 - m), t = Math.max(0, y0 - m), cw = Math.min(w, x1 + m + 1) - l, ch = Math.min(h, y1 + m + 1) - t;
    out = document.createElement('canvas');
    out.width = cw; out.height = ch;
    out.getContext('2d')!.drawImage(pr, l, t, cw, ch, 0, 0, cw, ch);
  }
  trimmed.set(pr, out);
  return out;
}

/**
 * Whether a picture reads as a prop: a thing, solid and sharp enough to print big. Not one when its subject (its opaque
 * pixels' box; a picture with no transparency is all subject) is under 160 px on its long side (printed big it is
 * mush), when it fills under a fifth of that box (a hairline drawing, a spray of specks), or when most of it is near
 * white (a diagram's lines on its white page). Made once a picture.
 */
const readsMade = new WeakMap<Media, boolean>();
export function propReads(m: Media): boolean {
  const made = readsMade.get(m);
  if (made !== undefined) return made;
  const c = mediaCanvas(m), w = c.width, h = c.height, d = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1, solid = 0, light = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4;
    if (d[o + 3]! <= 128) continue;
    solid++;
    if (0.2126 * d[o]! + 0.7152 * d[o + 1]! + 0.0722 * d[o + 2]! > 0.85 * 255) light++;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const ok = x1 >= 0 && Math.max(bw, bh) >= 160 && solid >= 0.2 * bw * bh && light <= 0.75 * solid;
  readsMade.set(m, ok);
  return ok;
}

/**
 * The cut-out printed for a prop: printOf with the picture lifted off its own transparency (a .cut.png, cropped to
 * its subject) or, for a photo without one, off a white ground; a photo on any other ground stays a rectangular print
 * (draw it with a `rim`, a print card). With `spot`, the light tones under the ink take the accent. Made once per
 * photo and look.
 */
export function propPrint(m: Media, look: PropLook = {}): HTMLCanvasElement {
  const pr = trim(printOf(m, { screen: look.screen ?? 'halftone', cell: look.cell ?? 4, contrast: look.contrast ?? 1.25, level: look.level, ink: look.ink, key: 'auto', max: look.max ?? 900, up: look.up, balance: true }));
  if (!look.spot) return pr;
  const key = JSON.stringify([look.spot, look.spotAt ?? null]);
  let mm = spotted.get(pr);
  if (!mm) spotted.set(pr, (mm = new Map()));
  const made = mm.get(key);
  if (made) return made;
  const cv = document.createElement('canvas');
  cv.width = pr.width; cv.height = pr.height;
  const c = cv.getContext('2d')!;
  // the spot inside the picture's own outline, the print multiplied over it, the paper white kept outside the spot
  c.fillStyle = cssOf(look.spot);
  if (look.spotAt) {
    const [sx, sy, sw, sh] = look.spotAt;
    c.beginPath(); c.ellipse((sx + sw / 2) * pr.width, (sy + sh / 2) * pr.height, (sw / 2) * pr.width, (sh / 2) * pr.height, 0, 0, Math.PI * 2); c.fill();
  } else c.fillRect(0, 0, pr.width, pr.height);
  c.globalCompositeOperation = 'destination-in';
  c.drawImage(pr, 0, 0);
  c.globalCompositeOperation = 'destination-over';
  c.drawImage(pr, 0, 0);
  c.globalCompositeOperation = 'multiply';
  c.drawImage(pr, 0, 0);
  mm.set(key, cv);
  return cv;
}

// ---- the motion ----

export type PropIn = 'pop' | 'slide' | 'swing' | 'drop' | 'none';

export interface PropMove {
  /** The entrance on t0 (default 'pop'): a pop past full size and back, a slide in from the frame's edge, a swing on a pivot, a drop that bounces. */
  in?: PropIn;
  /** The edge a slide comes from (default 'bottom'), or a drop falls past ('top'). */
  from?: Edge;
  /** The entrance's length, s (default by kind: pop 0.5, slide 0.55, swing 0.9, drop 0.8: the spring's settle). */
  dur?: number;
  /** A swing's pivot, 0..1 of the prop's rect (default [0, 0]: its top-left corner, a hinge off the frame). */
  pivot?: P;
  /** A swing's opening angle, radians (default -0.9: swung up and away). */
  turn?: number;
  /** The exit at `outAt` (default 'cut': gone on the next beat's cut); 'pop' shrinks it away, 'slide' sends it back to its edge. */
  out?: 'cut' | 'pop' | 'slide';
  outAt?: number;
  /** The bob at rest, px (default 5; 0 holds it still). */
  idle?: number;
  /** The sway at rest, radians (default 0.012). */
  sway?: number;
  /** The angle it lands at, radians (default 0): it arrives turned past it and rocks onto it on a spring. */
  tilt?: number;
  seed?: number;
}

export interface PropPose {
  /** Offset of the prop from its rest, px. */
  dx: number; dy: number;
  /** Scale and turn about `at` (screen px). */
  s: number; a: number; at: P;
  alpha: number;
  /** How far it is off the ground: 1 entering (a big soft shadow), 0 at rest. */
  lift: number;
  phase: 'before' | 'in' | 'idle' | 'out' | 'gone';
}

const DUR_IN: Record<PropIn, number> = { pop: 0.5, slide: 0.55, swing: 0.9, drop: 0.8, none: 0 };

/** How far off the frame a rect must travel to leave by `edge`, px. */
function offFrame(r: Rect, edge: Edge) {
  const [x, y, w, h] = r, pad = 60;
  return edge === 'left' ? x + w + pad : edge === 'right' ? W - x + pad : edge === 'top' ? y + h + pad : H - y + pad;
}
const dirOf = (edge: Edge): P => (edge === 'left' ? [-1, 0] : edge === 'right' ? [1, 0] : edge === 'top' ? [0, -1] : [0, 1]);

/**
 * A drop's height left above the floor, 0..1 of the fall, `u` s after release: a fall under gravity in 0.32 s,
 * then bounces each 0.3 of the one before, landing for good by about 0.8 s. Never below the floor.
 */
export function dropFall(u: number) {
  const tf = 0.32;
  if (u <= 0) return 1;
  if (u < tf) return 1 - (u / tf) ** 2;
  let t = u - tf, h = 0.12, d = 0.2;
  for (let k = 0; k < 3; k++) {
    if (t < d) { const x = t / d; return h * 4 * x * (1 - x); }
    t -= d; h *= 0.3; d *= Math.sqrt(0.3);
  }
  return 0;
}

/**
 * Where a prop is at t, entering on t0 into its rest `rect` (screen px) as `o` asks: a pure function of t. A pop
 * scales from 0 past full size (about 12 %) and back; a slide travels in from its edge with a slight overshoot; a
 * swing turns in on its pivot like a sign on a hinge, swinging past and settling; a drop falls and bounces. At rest
 * it bobs and sways a hair (never enough to read as moving); it leaves at `outAt`.
 */
export function propPose(t: number, t0: number, rect: Rect, o: PropMove = {}): PropPose {
  const kind = o.in ?? 'pop', dur = o.dur ?? DUR_IN[kind], [x, y, w, h] = rect;
  const centre: P = [x + w / 2, y + h / 2];
  const pose: PropPose = { dx: 0, dy: 0, s: 1, a: 0, at: centre, alpha: 1, lift: 0, phase: 'idle' };
  if (t < t0) return { ...pose, alpha: 0, phase: 'before' };
  const u = t - t0;
  if (kind === 'pop') {
    pose.s = Math.max(0, spring(u, 0.5, 2.4));
    pose.alpha = clamp(u / 0.06);
  } else if (kind === 'slide') {
    const e = o.from ?? 'bottom', [ex, ey] = dirOf(e), d = offFrame(rect, e) * (1 - spring(u, 0.72, 2.1));
    pose.dx = ex * d; pose.dy = ey * d;
  } else if (kind === 'swing') {
    // (it swings about its pivot, but a tilt turns it about its centre: a tilted prop lands on its rect, never off it)
    const [px, py] = o.pivot ?? [0, 0], a = (o.turn ?? -0.9) * (1 - spring(u, 0.32, 1.5)), vx = w / 2 - px * w, vy = h / 2 - py * h;
    pose.a = a;
    pose.dx = vx * Math.cos(a) - vy * Math.sin(a) - vx; pose.dy = vx * Math.sin(a) + vy * Math.cos(a) - vy;
  } else if (kind === 'drop') {
    pose.dy = -offFrame(rect, 'top') * dropFall(u);
  }
  // (a tilted landing: turned past its angle as it arrives, rocking back onto it on the spring's overshoot)
  if (o.tilt) pose.a += o.tilt * (kind === 'none' ? 1 : 1 + 1.6 * (1 - spring(u, 0.5, 2.0)));
  pose.lift = kind === 'none' ? 0 : 1 - clamp(u / Math.max(0.05, dur));
  pose.phase = u < dur ? 'in' : 'idle';
  // the life at rest, eased in once it has landed so it never jumps
  const rest = clamp((u - dur * 0.6) / 0.5), seed = o.seed ?? 1, bob = o.idle ?? 5, sway = o.sway ?? 0.012;
  pose.dy += rest * bob * noise1(u * 0.55 + seed * 3.1, seed);
  pose.a += rest * sway * noise1(u * 0.4 + seed * 7.3, seed + 1);
  // the exit
  if (o.outAt !== undefined && t >= o.outAt) {
    const out = o.out ?? 'cut', v = t - o.outAt, k = EASE.exit(clamp(v / 0.22));
    if (out === 'cut' || k >= 1) return { ...pose, alpha: 0, phase: 'gone' };
    pose.phase = 'out';
    if (out === 'pop') pose.s *= 1 - k;
    else {
      const e = o.from ?? 'bottom', [ex, ey] = dirOf(e), d = offFrame(rect, e) * k;
      pose.dx += ex * d; pose.dy += ey * d;
    }
  }
  return pose;
}

export interface PropOpts extends PropMove {
  /** A white paper border round its outline, px (default 0; 6-12 a cut-out with scissors' edge, or a print card). */
  rim?: number;
  /** Its height above the ground at rest (castShadow's height; default 0.6: a soft drop shadow away from the shot's light). */
  shadow?: number;
  /** Its contact shadow's strength (castShadow; default 1): a flat thing lying on paper wants 1.5-2. */
  contact?: number;
  /** What it is, for the motion log (default 'prop'). */
  what?: string;
}

/**
 * Draws a prop's print `pr` (propPrint) contained in `rect` (screen px, or the context's sheet px) at its pose for t,
 * entering on t0 (propPose): its shadow, held higher while it arrives, landing under it. Returns the pose, or null
 * before t0 and once it has gone. Logs its entrance.
 */
export function prop(c: CanvasRenderingContext2D, pr: HTMLCanvasElement, rect: Rect, t: number, t0: number, o: PropOpts = {}): PropPose | null {
  const pose = propPose(t, t0, rect, o);
  if (pose.phase === 'before' || pose.phase === 'gone' || pose.alpha <= 0 || pose.s <= 0) return null;
  const kind = o.in ?? 'pop';
  logEnter(o.what ?? 'prop', kind === 'pop' ? 'pop' : 'move', t0, t0 + (o.dur ?? DUR_IN[kind]), { place: rect.map(Math.round) });
  c.save();
  c.translate(pose.at[0] + pose.dx, pose.at[1] + pose.dy);
  c.rotate(pose.a);
  c.scale(pose.s, pose.s);
  c.translate(-pose.at[0], -pose.at[1]);
  cutout(c, pr, rect, { rim: o.rim ?? 0, lift: (o.shadow ?? 0.6) + 0.5 * pose.lift, alpha: pose.alpha, contact: o.contact });
  c.restore();
  return pose;
}

// ---- the ground ----

export interface GoboOpts {
  /** The flat colour: a palette role or a colour (default '#F3F2EF', a warm white). */
  colour?: string;
  /** The light through something: window 'blinds' (soft diagonal bars), 'leaves' (a soft spray of leaf shadow from a corner), one 'streak' of light, or 'none'. */
  kind?: 'blinds' | 'leaves' | 'streak' | 'none';
  /** The bars' or the streak's angle, radians (default -0.62: down to the left, the light high on the right). */
  angle?: number;
  /** How dark the shadow falls, 0..1 (default 1: about 18 % on white). */
  strength?: number;
  /** The corner the leaves come from (default 'tl'). */
  corner?: 'tl' | 'tr' | 'bl' | 'br';
  /** How far the light drifts a second, px (default 6: a slow breath of the blind or the branch). */
  drift?: number;
  /** The paper's tooth under it (default true: never a dead flat fill). */
  tooth?: boolean;
  /**
   * The window's light in the ground (default true). false: the ground alone, and goboLight lays the same light over
   * everything standing on it once it is drawn, so the bars and leaves fall across the props and the word as they do
   * across the ground (a cut-out in the room's light, never pasted over it).
   */
  light?: boolean;
  seed?: number;
  rect?: Rect;
}

/** A leaf's outline: a pointed oval `len` long along angle `a` from its stem at (x, y). */
function leafPath(p: Path2D, x: number, y: number, len: number, a: number) {
  const wv = len * 0.2, ca = Math.cos(a), sa = Math.sin(a);
  const pt = (u: number, v: number): P => [x + ca * u - sa * v, y + sa * u + ca * v];
  const [ax, ay] = pt(0, 0), [bx, by] = pt(len, 0), [c1x, c1y] = pt(len * 0.35, wv * 1.6), [c2x, c2y] = pt(len * 0.35, -wv * 1.6);
  p.moveTo(ax, ay); p.quadraticCurveTo(c1x, c1y, bx, by); p.quadraticCurveTo(c2x, c2y, ax, ay); p.closePath();
}

/**
 * The ground of a word-props beat: a flat colour with the paper's tooth, lit through a window: soft diagonal blind
 * bars, a spray of out-of-focus leaves from a corner, or one soft streak of light, drifting a few px a second. The
 * shadow multiplies the colour (it darkens yellow to ochre, white to a cool grey), seeded: the same every frame.
 */
export function goboGround(c: CanvasRenderingContext2D, t: number, o: GoboOpts = {}) {
  if (GROUND.none) return; // (a layer over other pictures: no sheet under it, gl.ts GROUND)
  const [x, y, w, h] = o.rect ?? [0, 0, W, H], base = cssOf(o.colour ?? '#F3F2EF');
  c.save();
  c.beginPath(); c.rect(x, y, w, h); c.clip();
  c.fillStyle = base; c.fillRect(x, y, w, h);
  // (the caller's alpha kept: a ground faded in a seam fades whole)
  if (o.tooth ?? true) { const ga = c.globalAlpha; c.globalAlpha = ga * 0.5; c.fillStyle = paper(c, 'card', base); c.fillRect(x, y, w, h); c.globalAlpha = ga; }
  // the window's light: a little brighter where it comes in (the top right)
  // (the light field's Canvas2D form: dithered before its 8-bit write, so the ground-wide falloff never bands)
  paintRamp(c, [x, y, w, h], { radial: [x + w * 0.85, y + h * 0.12, h * 1.05], stops: [[0, 'rgba(255,255,255,0.10)'], [1, 'rgba(0,0,0,0.05)']] });
  c.restore();
  if (o.light !== false) goboLight(c, t, o);
}

/** The window's light of goboGround (its kind, angle, strength, corner, drift and seed) laid over what is drawn there: the ground's, or, after the props and the word, theirs too. */
export function goboLight(c: CanvasRenderingContext2D, t: number, o: GoboOpts = {}) {
  if (GROUND.none) return;
  const [x, y, w, h] = o.rect ?? [0, 0, W, H], k = clamp(o.strength ?? 1, 0, 2), drift = (o.drift ?? 6) * t;
  c.save();
  c.beginPath(); c.rect(x, y, w, h); c.clip();
  c.globalCompositeOperation = 'multiply';
  const kind = o.kind ?? 'blinds', seed = o.seed ?? 3;
  if (kind === 'blinds' || kind === 'streak') {
    // bars across the frame at the angle, soft-edged (a blind's slats thrown a long way), fading toward the far side
    const a = o.angle ?? -0.62, cx = x + w / 2, cy = y + h / 2, L = Math.hypot(w, h);
    c.translate(cx, cy); c.rotate(a);
    const step = kind === 'streak' ? L : 300, bar = kind === 'streak' ? 0 : 150;
    const shade = (alpha: number) => `rgba(60,62,70,${clamp(alpha * k)})`;
    if (kind === 'streak') {
      // the whole ground in soft shade, one band of light across it
      c.fillStyle = shade(0.1); c.fillRect(-L, -L, 2 * L, 2 * L);
      c.globalCompositeOperation = 'screen';
      const off = 80 + 200 * Math.sin(drift / 200), lg = c.createLinearGradient(0, off - 260, 0, off + 260);
      lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, `rgba(255,255,255,${0.35 * k})`); lg.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = lg; c.fillRect(-L, off - 260, 2 * L, 520);
    } else {
      const off = drift % step;
      for (let v = -L - step + off; v < L + step; v += step) {
        const lg = c.createLinearGradient(0, v - bar, 0, v + bar);
        lg.addColorStop(0, shade(0)); lg.addColorStop(0.3, shade(0.17)); lg.addColorStop(0.7, shade(0.17)); lg.addColorStop(1, shade(0));
        c.fillStyle = lg; c.fillRect(-L, v - bar, 2 * L, 2 * bar);
      }
    }
  } else if (kind === 'leaves') {
    // a spray of leaves on sprigs from the corner, thrown out of focus, swaying a hair
    const corner = o.corner ?? 'tl', fx = corner.endsWith('l') ? x : x + w, fy = corner.startsWith('t') ? y : y + h;
    const sx = corner.endsWith('l') ? 1 : -1, sy = corner.startsWith('t') ? 1 : -1, rnd = mulberry32(seed * 97 + 5);
    const leaves = new Path2D(), sway = 0.04 * Math.sin(t * 0.9 + seed);
    for (let s = 0; s < 4; s++) {
      // a sprig: a stem running in from the corner, leaves off both sides of it
      const a0 = Math.atan2(sy * (0.35 + rnd() * 0.9), sx * (0.6 + rnd() * 0.6)) + sway, len = 520 + rnd() * 380;
      const ox = fx + sx * (rnd() * 120 - 60), oy = fy + sy * (rnd() * 160 - 80);
      for (let i = 0; i < 8; i++) {
        const u = (i + 1) / 9, px = ox + Math.cos(a0) * len * u, py = oy + Math.sin(a0) * len * u, side = i % 2 ? 1 : -1;
        leafPath(leaves, px, py, 120 + rnd() * 90, a0 + side * (0.55 + rnd() * 0.35));
      }
    }
    // (a gobo: the leaves are out of frame, so only the wide layer lands, never a contact edge)
    c.globalAlpha *= clamp(0.6 * k);
    castShadow(c, leaves, { height: 0.5, contact: 0 });
  }
  c.restore();
}

// ---- a beat per word ----

export interface WordBeat {
  /** The beat's index, and the words (their indices in the list given) it carries. */
  i: number; words: number[];
  /** When it starts (its first word is said) and ends (the next beat's start, or the end). */
  t0: number; t1: number;
}

/**
 * A beat per spoken key word: `times` the said() time of each key word in its order (undefined when the voice does
 * not say it there), `end` when the last beat ends. A word said under `min` s (default 0.3) after the beat before
 * it joins that beat (two props in one beat, never a beat too short to read); a word never said gets no beat.
 * With none said, the words are spread from `start` every `gap` s (default 0.8). Beats come in time order.
 */
export function wordBeats(times: (number | undefined)[], end: number, o: { min?: number; start?: number; gap?: number } = {}): WordBeat[] {
  const min = o.min ?? 0.3;
  let said = times.map((t, i) => ({ t, i })).filter((w): w is { t: number; i: number } => typeof w.t === 'number' && Number.isFinite(w.t));
  if (!said.length && times.length && o.start !== undefined) said = times.map((_, i) => ({ t: o.start! + i * (o.gap ?? 0.8), i }));
  said.sort((a, b) => a.t - b.t || a.i - b.i);
  const beats: WordBeat[] = [];
  for (const w of said) {
    const last = beats[beats.length - 1];
    if (last && w.t - last.t0 < min) last.words.push(w.i);
    else beats.push({ i: beats.length, words: [w.i], t0: w.t, t1: end });
  }
  for (let k = 0; k < beats.length - 1; k++) beats[k]!.t1 = beats[k + 1]!.t0;
  return beats;
}

/** The beat on screen at t (t0 <= t < t1), or null before the first and after the last. */
export const beatAt = (beats: WordBeat[], t: number) => beats.find((b) => t >= b.t0 && t < b.t1) ?? null;


// ---------------------------------------------------------------- word plates: a real picture per stressed word

/**
 * How a word's picture fills the frame: 'full' (one photo, full bleed), 'pair' (two stacked), 'grid4' (2 x 2),
 * 'framed' (one photo framed on black, the black used on purpose) or 'cutout' (a cut-out on paper, its paper edge and
 * shadow).
 */
export type PlateLayout = 'full' | 'pair' | 'grid4' | 'framed' | 'cutout';
const PLATE_N: Record<PlateLayout, number> = { full: 1, pair: 2, grid4: 4, framed: 1, cutout: 1 };

/** A beat's plate: its layout and the pictures it shows (indices into the pictures given). */
export interface WordPlate extends WordBeat { layout: PlateLayout; pictures: number[] }

/**
 * A plate per beat (wordBeats: a stressed word each, 0.3 s at the fastest), the layout changing on every one: the
 * next of `layouts` in turn (default full, framed, pair, cutout, grid4; `seed` picks where it starts) that differs
 * from the plate before it and that the pictures can fill: a 'cutout' takes a picture that is one (`cut`), a 'grid4'
 * a beat of 0.5 s or more (four pictures under it do not read), and no plate shows one picture twice. The pictures
 * are dealt in order, so each is new until all have been seen.
 */
export function wordPlates(beats: WordBeat[], pictures: { cut?: boolean }[], o: { layouts?: PlateLayout[]; seed?: number } = {}): WordPlate[] {
  const order = o.layouts?.length ? o.layouts : (['full', 'framed', 'pair', 'cutout', 'grid4'] as PlateLayout[]), n = pictures.length;
  let next = 0, turn = (o.seed ?? 0) % order.length, prev: PlateLayout | null = null;
  const deal = (want: number, cut: boolean): number[] => {
    const got: number[] = [];
    for (let k = 0; k < n && got.length < want; k++) {
      const i = (next + k) % n;
      if (!!pictures[i]!.cut === cut && !got.includes(i)) got.push(i);
    }
    return got;
  };
  return beats.map((b) => {
    for (let k = 0; k < order.length; k++) {
      const layout = order[(turn + k) % order.length]!, want = PLATE_N[layout];
      if ((layout === prev && order.length > 1) || (layout === 'grid4' && b.t1 - b.t0 < 0.5)) continue;
      const pics = deal(want, layout === 'cutout');
      if (pics.length < want) continue;
      turn = (turn + k + 1) % order.length; prev = layout;
      next = (Math.max(...pics) + 1) % Math.max(1, n);
      return { ...b, layout, pictures: pics };
    }
    // (nothing else fits: one whole picture, full bleed)
    const pics = deal(1, false).length ? deal(1, false) : deal(1, true);
    next = ((pics[0] ?? 0) + 1) % Math.max(1, n); prev = 'full';
    return { ...b, layout: 'full' as PlateLayout, pictures: pics };
  });
}

/** A picture made ready for word plates, once: whole photos under the run's one grade, a cut-out keyed off its transparency. */
export function platePrint(m: Media, o: { cut?: boolean; max?: number } = {}): HTMLCanvasElement {
  const pr = printOf(m, { screen: 'graded', key: o.cut ? 'auto' : undefined, max: o.max ?? 1600 });
  return o.cut ? trim(pr) : pr;
}

/** The black of a plate's frame: the gutters, the ground a framed picture sits on. */
const PLATE_BLACK = '#0B0B0C';
/** Where the carried object snaps to on each cut, in turn: drawn for 1080x1920 down to its foot (y 1800), placed by the frame's shares, the lowest foot on the safe area's foot. */
const ANCHOR_SLOTS: Rect[] = ([[350, 1380, 380, 420], [70, 1420, 330, 380], [680, 1420, 330, 380], [420, 1450, 260, 320]] as Rect[]).map(([x, y, w, h]): Rect => [(x * W) / 1080, SAFE.bottom - (1800 - y) * FIT, w * FIT, h * FIT]);
/** The pill's top: on 9:16 tucked 40 px into the apps' header band (210 on Instagram), else at the safe area's top. */
const PILL_Y = REEL ? SAFE.top - 40 : SAFE.top;

/** The top of a framed or cut-out picture's room, under the pill (and the cut-out's word); it ends at the safe area's foot. @internal */
export const plateRoomTop = (layout: 'framed' | 'cutout') => PILL_Y + (layout === 'framed' ? 120 : 350) * K;

/** The rects a layout's pictures fill (screen px), in dealing order. @internal */
export function plateRects(layout: PlateLayout, pr: HTMLCanvasElement | undefined): Rect[] {
  const g = 12;
  if (layout === 'pair') return [[0, 0, W, H / 2 - g / 2], [0, H / 2 + g / 2, W, H / 2 - g / 2]];
  if (layout === 'grid4') { const cw = (W - g) / 2, ch = (H - g) / 2; return [[0, 0, cw, ch], [cw + g, 0, cw, ch], [0, ch + g, cw, ch], [cw + g, ch + g, cw, ch]]; }
  if (layout === 'framed') {
    // whole, at its own shape (5:2 to 4:5): 60% of the width, 84% for a wide one, centred on y 720 under the pill (off
    // 9:16, 70% of a wider frame, in the room between the pill and the safe area's foot, never taller than it)
    const ar = pr ? clamp(pr.height / pr.width, 0.4, 1.25) : 1, top = plateRoomTop('framed'), room = SAFE.bottom - top;
    const w = REEL ? W * (ar < 0.8 ? 0.84 : 0.6) : Math.min(W * (ar < 0.8 ? 0.84 : 0.7), room / ar), h = w * ar;
    return [[(W - w) / 2, REEL ? Math.max(330, 720 - h / 2) : top + (room - h) / 2, w, h]];
  }
  if (layout === 'cutout') {
    // under the word, as big as the room down to the safe area's foot lets it (596 px on 9:16), centred; the paper runs on to every edge
    const top = plateRoomTop('cutout'), size = Math.min(860 * K, SAFE.bottom - top);
    return [[(W - size) / 2, top, size, size]];
  }
  return [[0, 0, W, H]];
}

/** A print covering `rect` (cropped about its middle), pushed in `zoom` about it. */
function coverIn(c: CanvasRenderingContext2D, pr: HTMLCanvasElement, [x, y, w, h]: Rect, zoom: number) {
  const k = Math.max(w / pr.width, h / pr.height) * zoom, dw = pr.width * k, dh = pr.height * k;
  c.save();
  c.beginPath(); c.rect(x, y, w, h); c.clip();
  c.drawImage(pr, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  c.restore();
}

export interface PlateAnchor {
  /** The topic held over every plate: heavy white type in a black rounded pill at the top. */
  pill?: string;
  /** The carried object: a cut-out print (platePrint with cut, or propPrint) snapping to a new place on each cut. */
  print?: HTMLCanvasElement;
}

/**
 * Draws a word plate at t (Canvas2D, a hard cut on its t0): its pictures in its layout, each pushed in 4% over its
 * beat, a pair's second and a grid's cells landing 0.06 s after one another (hard on, never faded); a framed picture on
 * black; a cut-out on cream paper with its white paper edge and its shadow from its height, popping in; then the
 * anchor, the same on every plate. `prints` are platePrint's, one a picture. Returns the pictures' rects and the
 * anchor's (the word's caption goes on a picture's bottom edge, above the captions' band). `word` is set heavy over a
 * cut-out, between the pill and it, landing with it; the cut-out ends at the safe area's foot, its paper running on to every edge.
 */
export function drawWordPlate(c: CanvasRenderingContext2D, plate: WordPlate | null, prints: HTMLCanvasElement[], t: number, o: { anchor?: PlateAnchor; ground?: PaperKind; push?: number; word?: string } = {}): { rects: Rect[]; anchor: Rect | null } {
  if (!plate) return { rects: [], anchor: null };
  logEnter('plate', 'pop', plate.t0, plate.t0 + 0.06 * (PLATE_N[plate.layout] - 1), { via: 'wordPlate', layout: plate.layout });
  const u = clamp((t - plate.t0) / Math.max(0.1, plate.t1 - plate.t0)), zoom = 1 + (o.push ?? 0.04) * EASE.move(u);
  const first = prints[plate.pictures[0]!], rects = plateRects(plate.layout, first), shown: Rect[] = [];
  c.save();
  if (plate.layout === 'cutout') paperGround(c, o.ground ?? 'cream');
  else { c.fillStyle = PLATE_BLACK; c.fillRect(0, 0, W, H); }
  plate.pictures.forEach((pi, j) => {
    const pr = prints[pi], r = rects[j];
    if (!pr || !r || t < plate.t0 + 0.06 * j) return;
    if (plate.layout === 'cutout') {
      if (prop(c, pr, r, t, plate.t0, { in: 'pop', dur: 0.12, rim: 10, shadow: 0.8, contact: 2, idle: 2, what: 'plate cut-out', seed: pi + 1 })) shown.push(r);
      if (o.word) wordPair(c, o.word, null, W / 2, PILL_Y + 260 * K, t, plate.t0, { size: 150 * K, in: 'none', shadow: false });
      return;
    }
    coverIn(c, pr, r, zoom);
    shown.push(r);
  });
  c.restore();
  // the anchor: one thing held across every cut
  let anchor: Rect | null = null;
  if (o.anchor?.pill) {
    const fam = F.grotesk(100, 800), size = 50 * K, words = o.anchor.pill.toUpperCase().split(/\s+/), lines: string[] = [];
    for (const wd of words) { const l = lines[lines.length - 1]; if (l && layout(`${l} ${wd}`, fam, size).width <= 820 * K) lines[lines.length - 1] = `${l} ${wd}`; else lines.push(wd); }
    const lw = Math.max(...lines.map((l) => layout(l, fam, size).width)), ph = lines.length * size * 1.08 + 40 * K, px = (W - lw) / 2 - 30 * K, py = PILL_Y;
    c.save();
    c.fillStyle = 'rgba(12,12,13,0.94)'; c.beginPath(); c.roundRect(px, py, lw + 60 * K, ph, 22 * K); c.fill();
    c.font = font(fam, size); c.fillStyle = '#FFFFFF'; c.textAlign = 'center'; c.textBaseline = 'middle';
    lines.forEach((l, i) => c.fillText(l, W / 2, py + 20 * K + size * 1.08 * (i + 0.5)));
    c.restore();
    markCanvas(c, { text: o.anchor.pill.toUpperCase(), box: [px + 30 * K, py + 20 * K, px + 30 * K + lw, py + ph - 20 * K], color: [1, 1, 1], family: fam, kind: 'label', size });
    anchor = [px, py, lw + 60 * K, ph];
  }
  if (o.anchor?.print) {
    // (it snaps to its next place on the cut, never travels: the plates change under it)
    const r = ANCHOR_SLOTS[plate.i % ANCHOR_SLOTS.length]!;
    cutout(c, o.anchor.print, r, { rim: 8, lift: 0.6 });
    anchor = r;
  }
  return { rects: shown, anchor };
}
