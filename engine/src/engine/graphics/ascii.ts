// Text mode (ported from ascii.rest's kit, MIT: THIRD_PARTY.md): real material, fields and words drawn as characters
// in Martian Mono on a grid of 1:2 cells, each cell one glyph in its own colour on a dark page. The algorithms are the
// source's own: a picture is averaged over 2x4 blocks a cell; a photo is shaded (each cell the character of a ramp as
// dense as the picture is bright there, its range the image's 2nd to 98th percentile) and a logo matched (each cell
// the character whose ink in those 2x4 blocks is nearest the picture's, 8 where it is solid), its colours the
// picture's own k-means palette lifted until they read on the page. Fields are functions of x, y and t on the source's
// geometry (the shorter side -1..1, rows counted twice), shaded through a ramp with its Bayer dither and coloured by
// value; the fx (glint, scan, glitch, dissolve, type-in) work cell by cell on a grid, as the source's do on a piece.
// Everything is a pure function of t and a seed (the source's hash).
//
//   const g = new AsciiGrid(Math.ceil(W / 14), Math.ceil(H / 28), 14);                               // in init(): builds the glyph atlas
//   const art = asciiPicture(mediaCanvas(cut), rect, { x: 0, y: 0, cols: g.cols, rows: g.rows, cw: 14, ch: 28 });
//   const relook = new AsciiRelook(mediaCanvas(photo), mediaCanvas(cut), rect, { cw: 14 });          // in init()
//   relook.draw(ctx, t, { drain: [t0, t0 + 1], trace: [t1, t1 + 0.6], flood: [t2, t2 + 0.6] });       // render
//   asciiField(g, FIELDS.plasma.fn, t, FIELDS.plasma); g.draw(ctx, 0, 0);
import { clamp, smoothstep, fract, TAU } from '../util';
import { font } from '../type';
import { SCALE, W, H } from '../gl';
import { HEX, mix, light } from '../palette';
import { alphaOutline } from './morph';

/** RGBA pixels, row by row (ImageData's layout). */
export interface Pixels { data: ArrayLike<number>; width: number; height: number }
export type RGB = [number, number, number];

// ---------------------------------------------------------------- the source's tables

/** The source's ramps, from no ink to the most (a space is not drawn). `shade` is /make/'s photo ramp. */
export const RAMPS = {
  standard: ' .:-=+*#%@',
  shade: '.:-=+*#%@',
  detailed: ' .\'`^",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$',
  blocks: ' ░▒▓█',
  dots: ' .·•●',
  lines: ' .-=≡',
  stars: ' .·+*',
  sea: ' .-~=≈',
} as const;

/**
 * Blocks across and down a cell, in which its ink is measured (the source's GX by GY), and sub-samples a block.
 * @internal
 */
export const GX = 2, GY = 4;
const SUB = 2;
/** What a solid cell is drawn with. @internal */
export const FILL = '8';
// Each edge character's ink in its 2x4 blocks, row by row, measured in Martian Mono on a 24x48 cell (the source's table).
const GLYPHS: readonly { ch: string; v: readonly number[] }[] = [
  { ch: '.', v: [0, 0, 0, 0, 0.15573, 0.15566, 0.10222, 0.10207] },
  { ch: ',', v: [0, 0, 0, 0, 0.1372, 0.18145, 0.41383, 0.0891] },
  { ch: ':', v: [0, 0, 0.25802, 0.2578, 0.15573, 0.15566, 0.10222, 0.10207] },
  { ch: "'", v: [0.10585, 0.10585, 0.21273, 0.21273, 0, 0, 0, 0] },
  { ch: '"', v: [0.21147, 0.2117, 0.42502, 0.42554, 0, 0, 0, 0] },
  { ch: '^', v: [0.0888, 0.0891, 0.71744, 0.75132, 0.10874, 0.11467, 0, 0] },
  { ch: '-', v: [0, 0, 0, 0, 0.36936, 0.36936, 0, 0] },
  { ch: '_', v: [0, 0, 0, 0, 0, 0, 0.53806, 0.53806] },
  { ch: '~', v: [0, 0, 0.28456, 0.09488, 0.40323, 0.59151, 0, 0] },
  { ch: '=', v: [0, 0, 0.48973, 0.48973, 0.48973, 0.48973, 0, 0] },
  { ch: '/', v: [0, 0.24313, 0.01831, 0.63457, 0.55378, 0.09903, 0.40642, 0] },
  { ch: '\\', v: [0.24313, 0, 0.63479, 0.01823, 0.09873, 0.554, 0, 0.40642] },
  { ch: '|', v: [0.1186, 0.1186, 0.31755, 0.31755, 0.31755, 0.31755, 0.19695, 0.19695] },
  { ch: '(', v: [0, 0.26329, 0.46779, 0.17293, 0.59966, 0.0441, 0.03358, 0.39656] },
  { ch: ')', v: [0.26447, 0, 0.17278, 0.46705, 0.0441, 0.59907, 0.39767, 0.03313] },
  { ch: 'd', v: [0, 0.22178, 0.62694, 0.93966, 0.84212, 0.83589, 0.24164, 0.22] },
  { ch: 'b', v: [0.22178, 0, 0.94003, 0.62664, 0.83582, 0.84167, 0.22044, 0.24127] },
  { ch: 'q', v: [0, 0, 0.62694, 0.62108, 0.84212, 0.83589, 0.24164, 0.70388] },
  { ch: 'p', v: [0, 0, 0.62145, 0.62664, 0.83582, 0.84167, 0.70432, 0.24127] },
  { ch: 'P', v: [0.31755, 0.22052, 0.93373, 1, 0.95916, 0.23097, 0.12282, 0] },
  { ch: 'Y', v: [0.14432, 0.14143, 0.83041, 0.81758, 0.42762, 0.42791, 0.06137, 0.06137] },
  { ch: 'o', v: [0, 0, 0.54585, 0.54555, 0.79616, 0.79668, 0.19754, 0.19739] },
  { ch: 'O', v: [0.20703, 0.20695, 0.8396, 0.83952, 0.84397, 0.8439, 0.19709, 0.19702] },
  { ch: '0', v: [0.20703, 0.20695, 0.92061, 0.92047, 0.9215, 0.92128, 0.19709, 0.19702] },
  { ch: '8', v: [0.24201, 0.24186, 0.92402, 0.92373, 0.92929, 0.92862, 0.23586, 0.23453] },
];
/** The source's dark page and the light ink a black is drawn in there. */
export const PAGE: RGB = [19, 21, 24];
const LIGHT: RGB = [232, 235, 239];

/** The source's hash: a seeded number 0..1 from up to four integers. @internal */
export function asciiHash(a: number, b = 0, c = 0, d = 0): number {
  let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2246822519) + Math.imul(d | 0, 3266489917);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth value noise 0..1 on whole-number lattice points, seeded (the source's). */
function valueNoise(x: number, y: number, seed = 0): number {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = asciiHash(xi, yi, seed), b = asciiHash(xi + 1, yi, seed), c = asciiHash(xi, yi + 1, seed), d = asciiHash(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);
const bayer = (x: number, y: number) => BAYER4[(y & 3) * 4 + (x & 3)]!;
/** mulberry32, seeded: the same numbers everywhere. */
function rng(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hexRGB = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
/** Colour stops spread to n colours along their fade (the source's gradient). @internal */
export function gradientOf(stops: readonly string[], n: number): RGB[] {
  const c = stops.map(hexRGB);
  return Array.from({ length: n }, (_, i) => {
    if (c.length === 1) return c[0]!;
    const k = n > 1 ? (i / (n - 1)) * (c.length - 1) : 0, a = Math.min(c.length - 2, Math.floor(k));
    return mix(c[a]!, c[a + 1]!, k - a).map(Math.round) as RGB;
  });
}

// ---------------------------------------------------------------- picking characters

/**
 * The character for a cell's ink in its 2x4 blocks (row by row, 0..1, from `at` in `v`): blank under 0.1 everywhere,
 * FILL when every block is over 0.8, else the glyph whose ink is nearest (squared distance), or blank when that beats
 * the nearest glyph (an empty cell beats a glyph mostly in the wrong place). The source's pick().
 */
export function pickGlyph(v: ArrayLike<number>, at = 0): string {
  const len = GX * GY;
  let min = 1, max = 0;
  for (let i = at; i < at + len; i++) (min = Math.min(min, v[i]!)), (max = Math.max(max, v[i]!));
  if (max < 0.1) return ' ';
  if (min > 0.8) return FILL;
  let best = ' ', bd = Infinity;
  for (const g of GLYPHS) {
    let d = 0;
    for (let i = 0; i < len; i++) d += (v[at + i]! - g.v[i]!) ** 2;
    if (d < bd) (bd = d), (best = g.ch);
  }
  let e = 0;
  for (let i = at; i < at + len; i++) e += v[i]! * v[i]!;
  return e < bd ? ' ' : best;
}

// ---- colours: the source's k-means palette, lifted on the dark page

const d2 = (a: readonly number[], b: readonly number[]) => 0.3 * (a[0]! - b[0]!) ** 2 + 0.59 * (a[1]! - b[1]!) ** 2 + 0.11 * (a[2]! - b[2]!) ** 2;
/** Up to k colours of the opaque pixels (alpha > 200): k-means from farthest-point seeds, near twins merged (the source's quantize). */
function quantize(px: Pixels, k = 8): RGB[] {
  const { data } = px, n = px.width * px.height;
  const counts = new Map<number, number>(), seeds: RGB[] = [];
  let total = 0;
  for (let p = 0; p < n; p++) {
    const i = p * 4;
    if (data[i + 3]! <= 200) continue;
    if (total++ % 7 === 0) seeds.push([data[i]!, data[i + 1]!, data[i + 2]!]);
    const key = (data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  if (!total) return [[0, 0, 0]];
  let C: number[][] = [seeds[0]!];
  while (C.length < k) {
    let far = seeds[0]!, fd = -1;
    for (const p of seeds) {
      let d = Infinity;
      for (const c of C) d = Math.min(d, d2(c, p));
      if (d > fd) (fd = d), (far = p);
    }
    if (fd < 40) break;
    C.push(far);
  }
  const keys = [...counts];
  for (let it = 0; it < 12; it++) {
    const sum = new Float64Array(C.length * 4);
    for (const [key, w] of keys) {
      const p = [key >> 16, (key >> 8) & 255, key & 255];
      let bi = 0, bd = Infinity;
      C.forEach((c, j) => { const d = d2(c, p); if (d < bd) (bd = d), (bi = j); });
      sum[bi * 4]! += p[0]! * w; sum[bi * 4 + 1]! += p[1]! * w; sum[bi * 4 + 2]! += p[2]! * w; sum[bi * 4 + 3]! += w;
    }
    const next: number[][] = [];
    for (let j = 0; j < C.length; j++) { const w = sum[j * 4 + 3]!; if (w > total * 0.004) next.push([sum[j * 4]! / w, sum[j * 4 + 1]! / w, sum[j * 4 + 2]! / w]); }
    C = next;
  }
  for (let merged = true; merged; ) {
    merged = false;
    for (let i = 0; i < C.length && !merged; i++)
      for (let j = i + 1; j < C.length && !merged; j++)
        if (d2(C[i]!, C[j]!) < 260) { C[i] = C[i]!.map((v, q) => (v + C[j]![q]!) / 2); C.splice(j, 1); merged = true; }
  }
  return C.map((c) => c.map(Math.round) as RGB);
}

const lum = (c: readonly number[]) => {
  const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(c[0]!) + 0.7152 * f(c[1]!) + 0.0722 * f(c[2]!);
};
const contrast = (a: readonly number[], b: readonly number[]) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
function hsl(c: readonly number[]): RGB {
  const [r, g, b] = c.map((v) => v / 255) as RGB, max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
function fromHsl([h, s, l]: RGB): RGB {
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t: number) => ((t = (t + 1) % 1) < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p);
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map((v) => Math.round(v * 255)) as RGB;
}
const isGrey = (c: readonly number[]) => Math.max(...c) - Math.min(...c) < 24 || (Math.max(...c) - Math.min(...c)) / Math.max(...c) < 0.3;
const isBlack = (c: readonly number[]) => Math.max(...c) < 64 && Math.max(...c) - Math.min(...c) < 24;
const isWhite = (c: readonly number[]) => c[0]! > 215 && c[1]! > 215 && c[2]! > 215;
/**
 * A colour lifted until it reads on the dark page (the source's lift): a brand colour to 2.8 contrast, a grey to 2.4,
 * a black drawn in the page's light ink; with `dim` (a shading, or beside white) a black is lifted as a grey instead.
 * `gain` raises both targets (a hero on a film frame wants more than a page's 2.8).
 */
export function liftColor(c: readonly number[], dim = false, gain = 1): RGB {
  if (isBlack(c) && !dim) return LIGHT;
  const [h, s, l] = hsl(c), g = isGrey(c), want = (g ? 2.4 : 2.8) * gain;
  let k = l, out = [c[0]!, c[1]!, c[2]!] as RGB;
  while (contrast(out, PAGE) < want && k < 0.8) out = fromHsl([h, g ? 0 : s, (k += 0.01)]);
  return out;
}

// ---------------------------------------------------------------- a picture as characters

/** A picture drawn as cells: each cell's character code (32 blank), its colour (index into `colors`) and its ink. */
export interface AsciiImage {
  cols: number;
  rows: number;
  chars: Uint16Array;
  ink: Uint8Array;
  /** The share of the cell's sub-samples with ink, 0..1. */
  cover: Float32Array;
  /** The cell's mean brightness 0..1 (sRGB-weighted, the source's). */
  light: Float32Array;
  /** The picture's own colours (up to `k`), and the same lifted to read on the dark page. */
  colors: RGB[];
  lifted: RGB[];
}

/** asciiImage's options. */
export interface AsciiImageOpts {
  /** 'shade' (a photo: each cell a ramp character as dense as it is bright) or 'logo' (each cell the glyph matching its edge, 8 solid). Default 'shade'. */
  style?: 'shade' | 'logo';
  /** The shade style's characters, light to dense (default RAMPS.shade, /make/'s). */
  ramp?: string;
  /** Colours in the palette (default 8). */
  k?: number;
  /** The shade style's tone curve over the picture's own range (default 1; under 1 lifts a dark subject's mid tones). */
  gamma?: number;
  /** liftColor's gain: how far past the source's page contrast the colours are lifted (default 1). */
  gain?: number;
  /**
   * The shade style's lowest ramp step for a cell at least half inked (default 0): with 4, a subject's darkest
   * pixels inside it still take a dense glyph, never a dot, so its body reads solid; its rim keeps the light steps.
   */
  floor?: number;
}

/**
 * RGBA pixels sampled at GX*2 by GY*2 a cell (cols*4 x rows*8 px, the picture as it lands on the grid) as cells: the
 * source's drawing(). Each cell is averaged over its 2x4 blocks; shaded, a cell with under 10% ink is blank and the
 * rest take the ramp's character at their brightness across the inked cells' 2nd-98th percentile; as a logo, each
 * takes pickGlyph() of its blocks. A cell's colour is the palette colour most of its opaque sub-samples are nearest.
 */
export function asciiImage(px: Pixels, cols: number, rows: number, o: AsciiImageOpts = {}): AsciiImage {
  const SX = cols * GX * SUB, SY = rows * GY * SUB;
  if (px.width !== SX || px.height !== SY) throw new Error(`asciiImage: ${cols}x${rows} cells take ${SX}x${SY} px (4x8 a cell), not ${px.width}x${px.height}`);
  const { data } = px, style = o.style ?? 'shade', shades = o.ramp ?? RAMPS.shade, gamma = o.gamma ?? 1, floor = o.floor ?? 0;
  const colors = quantize(px, o.k ?? 8);
  const near = new Map<number, number>();
  const nearest = (i: number) => {
    const key = (data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!;
    let q = near.get(key);
    if (q === undefined) { q = 0; let bd = Infinity; colors.forEach((c, j) => { const d = d2(c, [data[i]!, data[i + 1]!, data[i + 2]!]); if (d < bd) (bd = d), (q = j); }); near.set(key, q); }
    return q;
  };
  const n = cols * rows, per = GX * GY, area = SUB * SUB;
  const ink = new Uint8Array(n), cover = new Float32Array(n), light = new Float32Array(n), blocks = new Float32Array(n * per);
  const votes = new Uint32Array(colors.length);
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const c = y * cols + x;
      votes.fill(0);
      let sa = 0, sl = 0;
      for (let by = 0; by < GY; by++)
        for (let bx = 0; bx < GX; bx++) {
          let v = 0;
          for (let sy = 0; sy < SUB; sy++)
            for (let sx = 0; sx < SUB; sx++) {
              const i = (((y * GY + by) * SUB + sy) * SX + (x * GX + bx) * SUB + sx) * 4, a = data[i + 3]! / 255;
              if (!a) continue;
              if (a >= 0.5) votes[nearest(i)]!++;
              sa += a;
              sl += a * (0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!) / 255;
              v += a;
            }
          blocks[c * per + by * GX + bx] = v / area;
        }
      let b = 0;
      for (let q = 1; q < votes.length; q++) if (votes[q]! > votes[b]!) b = q;
      ink[c] = b;
      cover[c] = sa / (per * area);
      light[c] = sa ? sl / sa : 0;
    }
  const lit = [...light].filter((_, c) => cover[c]! >= 0.1).sort((a, b) => a - b);
  let lo = lit[Math.floor(lit.length * 0.02)] ?? 0, hi = lit[Math.floor(lit.length * 0.98)] ?? 1;
  if (hi - lo < 0.02) (lo = 0), (hi = 1);
  const chars = new Uint16Array(n), steps = shades.length;
  // (a step of the ramp by the cell's brightness over the picture's own range; a cell half inked or more starts at floor)
  const step = (c: number) => {
    const k = clamp((light[c]! - lo) / Math.max(1e-6, hi - lo)) ** gamma, f = cover[c]! >= 0.5 ? Math.min(floor, steps - 1) : 0;
    return Math.min(steps - 1, f + Math.floor(k * (steps - f)));
  };
  for (let c = 0; c < n; c++) {
    const ch = style === 'shade'
      ? (cover[c]! < 0.1 ? ' ' : shades[step(c)]!)
      : pickGlyph(blocks, c * per);
    chars[c] = ch.charCodeAt(0);
  }
  const dim = style === 'shade' || colors.some(isWhite);
  return { cols, rows, chars, ink, cover, light, colors, lifted: colors.map((c) => liftColor(c, dim, o.gain ?? 1)) };
}

/** Where a grid lies on the frame: its top-left in px, its size in cells and its cell (ch = 2 cw). */
export interface GridArea { x: number; y: number; cols: number; rows: number; cw: number; ch: number }

/**
 * The pixels `src` puts on a grid when drawn at `rect` ([x, y, w, h] in frame px), sampled 4x8 a cell (the canvas's
 * high-quality downscale averages each sample, as the source's taps do): what asciiImage() takes, registered to the
 * picture on screen. A browser call (a canvas): in init().
 * @internal
 */
export function samplePicture(src: CanvasImageSource, rect: [number, number, number, number], a: GridArea): Pixels {
  const cv = document.createElement('canvas'), SX = a.cols * GX * SUB, SY = a.rows * GY * SUB;
  cv.width = SX; cv.height = SY;
  const c = cv.getContext('2d', { willReadFrequently: true })!;
  c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
  const kx = SX / (a.cols * a.cw), ky = SY / (a.rows * a.ch);
  c.drawImage(src, (rect[0] - a.x) * kx, (rect[1] - a.y) * ky, rect[2] * kx, rect[3] * ky);
  return c.getImageData(0, 0, SX, SY);
}

/** A picture drawn at `rect` as characters on the grid `a` (samplePicture, then asciiImage). */
export function asciiPicture(src: CanvasImageSource, rect: [number, number, number, number], a: GridArea, o: AsciiImageOpts = {}): AsciiImage {
  return asciiImage(samplePicture(src, rect, a), a.cols, a.rows, o);
}

/**
 * A word set in `family` as a logo of characters, `cols` wide (a margin of one cell round it): its letters' edges
 * matched glyph by glyph, 8 where solid, as the source draws a banner from a font. In init().
 */
export function asciiText(text: string, family: string, cols: number): AsciiImage {
  const probe = document.createElement('canvas').getContext('2d')!;
  probe.font = font(family, 200);
  const m = probe.measureText(text), tw = m.actualBoundingBoxRight + m.actualBoundingBoxLeft, th = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  const inner = cols - 2, rows = Math.max(3, Math.round((inner * th) / tw / 2) + 2);
  const SX = cols * GX * SUB, SY = rows * GY * SUB, cv = document.createElement('canvas');
  cv.width = SX; cv.height = SY;
  const c = cv.getContext('2d', { willReadFrequently: true })!, k = (inner * GX * SUB) / tw;
  c.fillStyle = '#fff';
  c.font = font(family, 200 * k);
  c.fillText(text, GX * SUB + m.actualBoundingBoxLeft * k, GY * SUB + (rows - 2) * GY * SUB * 0.5 + (m.actualBoundingBoxAscent - th / 2) * k);
  return asciiImage(c.getImageData(0, 0, SX, SY), cols, rows, { style: 'logo', k: 1 });
}

// ---------------------------------------------------------------- the grid and its glyph atlas

// The characters the atlas holds: printable ASCII and the source's ramps' and fx's others.
const ATLAS_CHARS = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('') + '─│▌█▓▒░·•●≈≡▀▄';
interface Atlas { canvas: HTMLCanvasElement; gw: number; gh: number; slot: Int16Array }
const atlases = new Map<string, Atlas>();
/** The glyphs in white on clear, one cell each, at the backing scale: built once per cell size and weight. */
function atlasOf(cw: number, weight: number): Atlas {
  const key = `${cw} ${weight} ${SCALE}`;
  const had = atlases.get(key);
  if (had) return had;
  const gw = Math.max(1, Math.round(cw * SCALE)), gh = gw * 2, fs = (cw / 0.6) * SCALE;
  const canvas = document.createElement('canvas');
  canvas.width = gw * ATLAS_CHARS.length; canvas.height = gh;
  const c = canvas.getContext('2d')!, slot = new Int16Array(0x2600).fill(-1);
  c.fillStyle = '#fff';
  // (Martian Mono pinned: the GLYPHS table's ink was measured in it, and text mode is a mono medium)
  c.font = font(`MartianMono-${clamp(Math.round(weight / 100) * 100, 300, 700)}`, fs);
  c.textBaseline = 'alphabetic';
  [...ATLAS_CHARS].forEach((ch, i) => {
    slot[ch.charCodeAt(0)] = i;
    c.save(); c.beginPath(); c.rect(i * gw, 0, gw, gh); c.clip();
    // (a <pre> at line-height 2 cells: the mono's em box centred in the 1.2 em line, its baseline 0.975 em down)
    c.fillText(ch, i * gw, fs * 0.975);
    c.restore();
  });
  const a = { canvas, gw, gh, slot };
  atlases.set(key, a);
  return a;
}

/**
 * A grid of character cells, each a code (32 blank) and an RGBA colour (alpha its opacity), drawn through a glyph atlas
 * cached per cell size: the source's Surface. Build it in init() (the atlas is made then); draw(ctx, x, y) puts it on
 * a Canvas2D layer, glyphs masked and coloured cell by cell in two passes.
 */
export class AsciiGrid {
  readonly chars: Uint16Array;
  readonly rgba: Uint8ClampedArray;
  readonly ch: number;
  private atlas: Atlas | null = null;
  private mask: HTMLCanvasElement | null = null;
  private tint: HTMLCanvasElement | null = null;
  constructor(readonly cols: number, readonly rows: number, readonly cw: number, private weight = 500) {
    this.ch = cw * 2;
    this.chars = new Uint16Array(cols * rows).fill(32);
    this.rgba = new Uint8ClampedArray(cols * rows * 4);
    if (typeof document !== 'undefined' && document.fonts) this.atlas = atlasOf(cw, weight);
  }
  /** Where it lies, for samplePicture() and asciiPicture(), its top-left at x, y. */
  area(x = 0, y = 0): GridArea { return { x, y, cols: this.cols, rows: this.rows, cw: this.cw, ch: this.ch }; }
  clear() { this.chars.fill(32); this.rgba.fill(0); }
  /** Cell i takes `code` in [r, g, b] at alpha a (0..1). */
  put(i: number, code: number, c: readonly number[], a = 1) {
    this.chars[i] = code;
    const k = i * 4;
    this.rgba[k] = c[0]!; this.rgba[k + 1] = c[1]!; this.rgba[k + 2] = c[2]!; this.rgba[k + 3] = a * 255;
  }
  copyFrom(g: AsciiGrid) { this.chars.set(g.chars); this.rgba.set(g.rgba); }
  /** An AsciiImage laid on the grid, its top-left at cell (c0, r0): its drawn cells only, in its lifted colours or `color`. */
  stamp(img: AsciiImage, c0: number, r0: number, o: { color?: readonly number[]; alpha?: number } = {}) {
    for (let r = 0; r < img.rows; r++)
      for (let c = 0; c < img.cols; c++) {
        const j = r * img.cols + c, code = img.chars[j]!, x = c0 + c, y = r0 + r;
        if (code === 32 || x < 0 || y < 0 || x >= this.cols || y >= this.rows) continue;
        this.put(y * this.cols + x, code, o.color ?? img.lifted[img.ink[j]!]!, o.alpha ?? 1);
      }
  }
  /**
   * Draws the cells on `ctx` with the grid's top-left at x, y (logical px). `cached`: the cells as last drawn, not built
   * again (a grid that has not changed: a reflection, a still logo). `rowShift(r)`: each row moved across by that many
   * px as it is laid down (a ripple, a band slid). `glow`: a soft light of the glyphs' own colours under them, `glow` px
   * wide at `glowAlpha` (default 0.7), blurred at a quarter of the size, so a lit subject pops off its scene.
   */
  draw(ctx: CanvasRenderingContext2D, x = 0, y = 0, o: { cached?: boolean; rowShift?: (r: number) => number; glow?: number; glowAlpha?: number } = {}) {
    const at = this.atlas;
    if (!at) return;
    const { cols, rows } = this, sx = this.cw / at.gw, sy = this.ch / at.gh;
    if (!o.cached || !this.mask) this.build(at);
    const mask = this.mask!;
    if (o.glow) {
      if (!this.halo) { this.halo = document.createElement('canvas'); this.halo.width = Math.ceil(mask.width / 4); this.halo.height = Math.ceil(mask.height / 4); }
      const h = this.halo.getContext('2d')!;
      h.clearRect(0, 0, this.halo.width, this.halo.height);
      h.filter = `blur(${Math.max(1, (o.glow * SCALE) / 4 / 2)}px)`;
      h.drawImage(mask, 0, 0, this.halo.width, this.halo.height);
      h.filter = 'none';
      ctx.save();
      ctx.globalAlpha = o.glowAlpha ?? 0.7;
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(this.halo, x, y, cols * this.cw, rows * this.ch);
      ctx.restore();
    }
    if (!o.rowShift) { ctx.drawImage(mask, x, y, cols * this.cw, rows * this.ch); return; }
    for (let r = 0; r < rows; r++) ctx.drawImage(mask, 0, r * at.gh, mask.width, at.gh, x + o.rowShift(r), y + r * this.ch, mask.width * sx, at.gh * sy);
  }
  private halo: HTMLCanvasElement | null = null;
  // the glyphs masked and coloured into this.mask, at the backing scale
  private build(at: Atlas) {
    const { cols, rows, chars, rgba } = this, gw = at.gw, gh = at.gh;
    if (!this.mask) {
      this.mask = document.createElement('canvas'); this.mask.width = cols * gw; this.mask.height = rows * gh;
      this.tint = document.createElement('canvas'); this.tint.width = cols; this.tint.height = rows;
    }
    const m = this.mask.getContext('2d')!, tc = this.tint!.getContext('2d')!;
    m.globalCompositeOperation = 'source-over';
    m.clearRect(0, 0, this.mask.width, this.mask.height);
    let alpha = 1;
    m.globalAlpha = 1;
    for (let r = 0, i = 0; r < rows; r++)
      for (let c = 0; c < cols; c++, i++) {
        const code = chars[i]!, a = rgba[i * 4 + 3]!;
        if (code === 32 || !a) continue;
        const s = code < 0x2600 ? at.slot[code]! : -1;
        if (s < 0) continue;
        if (a !== alpha * 255) m.globalAlpha = alpha = a / 255;
        m.drawImage(at.canvas, s * gw, 0, gw, gh, c * gw, r * gh, gw, gh);
      }
    // (each cell's colour, opaque, scaled up a cell to a texel over the glyphs' alpha)
    const img = tc.createImageData(cols, rows);
    for (let i = 0; i < cols * rows; i++) { img.data[i * 4] = rgba[i * 4]!; img.data[i * 4 + 1] = rgba[i * 4 + 1]!; img.data[i * 4 + 2] = rgba[i * 4 + 2]!; img.data[i * 4 + 3] = 255; }
    tc.putImageData(img, 0, 0);
    m.globalAlpha = 1;
    m.globalCompositeOperation = 'source-in';
    m.imageSmoothingEnabled = false;
    m.drawImage(this.tint!, 0, 0, cols * gw, rows * gh);
    m.globalCompositeOperation = 'source-over';
  }
}

// ---------------------------------------------------------------- fields

/** Where a cell is, for a field's function (one object reused for every cell), and what the function may set. */
export interface FieldCell { col: number; row: number; u: number; v: number; r: number; a: number; cols: number; rows: number; width: number; height: number; phase: number; char?: string }
/** A field: the cell at x, y (centred, the shorter side -1..1, y down) at t: a brightness, true for solid ink, or null for nothing. */
export type FieldFn = (x: number, y: number, t: number, at: FieldCell) => number | boolean | null;
/** How a field is shaded (the source's FieldOptions). */
export interface FieldOpts {
  /** Characters from no ink to the most (default RAMPS.standard). */
  ramp?: string;
  /** Colour stops from the lowest value to the highest, spread to `steps` (default one bone ink). */
  colors?: readonly string[];
  steps?: number;
  /** The source's 4x4 Bayer dither between neighbouring characters. */
  dither?: boolean;
  gamma?: number;
  /** The values the function returns for 0 and 1 (default [0, 1]). */
  range?: readonly [number, number];
  /** Cells to draw in (default the whole grid). */
  region?: { x: number; y: number; cols: number; rows: number };
  /** The loop in seconds: at.phase runs from 0 to 1 through it. */
  period?: number;
  /** Opacity of every cell (default 1). */
  alpha?: number;
}

const luts = new WeakMap<readonly string[], Map<number, RGB[]>>();
/**
 * A field drawn into the grid at t, as the source's drawField(): each cell's value through `range` and `gamma`, its
 * character from the ramp (dithered), its colour the value's step of `colors`; a space or null leaves the cell as it
 * was, a character the function sets in at.char is drawn instead of the ramp's.
 */
export function asciiField(g: AsciiGrid, fn: FieldFn, t: number, o: FieldOpts = {}) {
  const R = o.region, x0 = R?.x ?? 0, y0 = R?.y ?? 0, cols = R?.cols ?? g.cols, rows = R?.rows ?? g.rows;
  const ramp = o.ramp ?? RAMPS.standard, n = ramp.length, steps = o.steps ?? 16, gamma = o.gamma ?? 1, alpha = o.alpha ?? 1;
  const [lo, hi] = o.range ?? [0, 1], scale = 1 / (hi - lo);
  const stops = o.colors ?? [HEX.bone];
  let byN = luts.get(stops);
  if (!byN) luts.set(stops, (byN = new Map()));
  let lut = byN.get(steps);
  if (!lut) byN.set(steps, (lut = gradientOf(stops, steps)));
  // (the source's geometry: half the shorter side, rows two cell widths tall, is the unit)
  const k = 2, half = Math.min(cols, rows * k) / 2;
  const at: FieldCell = { col: 0, row: 0, u: 0, v: 0, r: 0, a: 0, cols, rows, width: cols / half, height: (rows * k) / half, phase: o.period ? fract(t / o.period) : 0 };
  for (let r = 0; r < rows; r++) {
    const sy = y0 + r;
    if (sy < 0 || sy >= g.rows) continue;
    const y = ((r + 0.5 - rows / 2) * k) / half;
    at.row = r; at.v = (r + 0.5) / rows;
    for (let c = 0; c < cols; c++) {
      const sx = x0 + c;
      if (sx < 0 || sx >= g.cols) continue;
      const x = (c + 0.5 - cols / 2) / half;
      at.col = c; at.u = (c + 0.5) / cols; at.r = Math.hypot(x, y); at.a = Math.atan2(y, x);
      const got = fn(x, y, t, at), own = at.char;
      at.char = undefined;
      let v: number, solid = false;
      if (typeof got === 'number') { if (got !== got) continue; v = clamp((got - lo) * scale); if (gamma !== 1) v = v ** gamma; }
      else if (got === true) (v = 1), (solid = true);
      else continue;
      const jitter = o.dither && !solid ? bayer(sx, sy) : 0;
      let ch: number;
      if (own === undefined) { const q = Math.max(0, Math.min(n - 1, Math.floor(v * n + jitter))); ch = ramp.charCodeAt(q); if (ch === 32) continue; }
      else { if (!own) continue; ch = own.charCodeAt(0); }
      const q = Math.max(0, Math.min(steps - 1, Math.floor(v * steps + jitter)));
      g.put(sy * g.cols + sx, ch, lut[q]!, alpha);
    }
  }
}

/** A named field: its function and its options (the source's examples, their maths and their dark-page colours). */
export interface NamedField extends FieldOpts { fn: FieldFn }
/** The source's field examples: plasma (four sines folded through one more), sea (a swell drawn side on), storm (a cyclone drawn by its wind). */
export const FIELDS: Record<'plasma' | 'sea' | 'storm', NamedField> = {
  plasma: {
    period: 8, range: [-1, 1], steps: 8, colors: ['#1e1b4b', '#5b21b6', '#c026d3', '#fb7185', '#fde68a'],
    fn: (x, y, _t, at) => {
      const a = TAU * at.phase;
      const v = Math.sin(x * 3 + a) + Math.sin(y * 4 - 2 * a) + Math.sin((x + y) * 2.5 + 3 * a) + Math.sin(Math.hypot(x - Math.sin(a), y - 0.5 * Math.cos(2 * a)) * 6 - 4 * a);
      return Math.sin(v * 1.3);
    },
  },
  sea: {
    ramp: RAMPS.sea, dither: true, period: 4, colors: ['#0b2a5b', '#1f7ae0', '#e0f7ff'],
    fn: (x, y, _t, at) => {
      const w = TAU * at.phase, sea = (x: number) => -0.3 + 0.13 * Math.sin(x * 4 - w) + 0.04 * Math.sin(x * 9 - 2 * w + 1);
      const d = y - sea(x), row = at.height / at.rows;
      if (d < -row / 2) return null;
      if (d < row / 2) {
        const slope = (sea(x + 0.01) - sea(x - 0.01)) / 0.02;
        at.char = slope < -0.45 ? '/' : slope > 0.45 ? '\\' : '~';
        return 1;
      }
      return 0.3 + 0.5 * Math.exp(-d * 2) + 0.2 * Math.sin(y * 16 - x * 1.5 - 2 * w);
    },
  },
  storm: {
    period: 8, steps: 8, colors: ['#1e3a5f', '#22d3ee', '#ecfeff'],
    fn: (_x, _y, _t, at) => {
      const turn = at.a + TAU * at.phase, gust = valueNoise(3 * at.r * Math.cos(turn) + 9, 3 * at.r * Math.sin(turn) + 9, 4);
      const strength = Math.exp(-(((at.r - 0.55) * 2.2) ** 2)) * (0.45 + 0.75 * gust);
      if (asciiHash(at.col, at.row, 5) > strength) return null;
      const way = at.a + Math.PI / 2 + 0.4;
      at.char = '-\\|/'[((Math.round(way / (Math.PI / 4)) % 4) + 4) % 4];
      return strength;
    },
  },
};

/**
 * The source's starfield (math-starfield): `count` stars scattered evenly over the grid (seeded), each twinkling on its
 * own beat through RAMPS.stars in three inks, and every 4 s a shooting star easing across with its tail.
 */
export function asciiStars(g: AsciiGrid, t: number, o: { count?: number; seed?: number; colors?: readonly string[]; alpha?: number } = {}) {
  const count = o.count ?? Math.round((g.cols * g.rows) / 14), seed = o.seed ?? 7, inks = (o.colors ?? ['#f0f6fc', '#79c0ff', '#f2cc60']).map(hexRGB), al = o.alpha ?? 1;
  const rnd = rng(seed), shuffle = <T>(a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };
  let gx = Math.max(1, Math.min(g.cols, Math.round(Math.sqrt((count * g.cols) / (2 * g.rows))))), gy = Math.ceil(count / gx);
  if (gy > g.rows) (gy = g.rows), (gx = Math.ceil(count / g.rows));
  const twinkle = (i: number) => {
    const n = Math.round(i * 1000003) | 0, beats = 1 + Math.floor(asciiHash(n, 0x51) * 3), ph = asciiHash(n, 0x52);
    const k = 0.5 + 0.5 * Math.sin(TAU * (beats * fract(t / 4) + ph));
    return 0.2 + 0.8 * k * k * (3 - 2 * k);
  };
  shuffle(Array.from({ length: gx * gy }, (_, i) => i)).slice(0, count).forEach((b, i) => {
    const bx = b % gx, by = Math.floor(b / gx);
    const c0 = Math.floor((bx * g.cols) / gx), c1 = Math.floor(((bx + 1) * g.cols) / gx), r0 = Math.floor((by * g.rows) / gy), r1 = Math.floor(((by + 1) * g.rows) / gy);
    const x = c0 + Math.floor(rnd() * (c1 - c0)), y = r0 + Math.floor(rnd() * (r1 - r0)), k = rnd();
    const v = (0.4 + 0.6 * k) * twinkle(i), ch = RAMPS.stars[Math.max(0, Math.min(4, Math.floor(v * 5)))]!;
    if (ch !== ' ') g.put(y * g.cols + x, ch.charCodeAt(0), inks[k > 0.9 ? 2 : k > 0.75 ? 1 : 0]!, al * (0.45 + 0.55 * v));
  });
  // the shooting star: one of two paths each 4 s cycle, eased out over 1.4 s, its tail shortening as it slows
  const cyc = Math.floor(t / 4), go = rng(seed * 31 + cyc), sx = 2 + Math.floor(go() * 0.3 * g.cols), sy = 1 + Math.floor(go() * 0.12 * g.rows);
  const u = clamp(fract(t / 4) * 4 / 1.4), k = 1 - (1 - u) * (1 - u), len = 0.55 * g.cols;
  for (let j = Math.round(14 * (1 - k)); k > 0 && k < 1 && j >= 0; j--) {
    const p = k - j / 36;
    if (p <= 0) continue;
    const x = Math.round(sx + len * p), y = Math.round(sy + len * 0.3 * p);
    if (x >= 0 && y >= 0 && x < g.cols && y < g.rows) g.put(y * g.cols + x, (j ? '=-:.'[Math.floor(j / 4)]! : '*').charCodeAt(0), inks[j > 4 ? 1 : 0]!, al);
  }
}

// ---------------------------------------------------------------- fx (the source's, cell by cell)

const DENSE = RAMPS.detailed;
// (a character dense enough for the glint to turn to a slash: the source's isSolid, by its place on the detailed ramp)
const solidCode = (code: number) => { const k = DENSE.indexOf(String.fromCharCode(code)); return code === 0x2588 || (k > 0 ? k / (DENSE.length - 1) : 0.5) >= 0.45; };
const SLASH = 47;

/**
 * The source's glint: a slanted band (`width` cells of core, a cell of edge each side, leaning `slant` cells a row)
 * crossing the grid's ink at u (0 off its left, 1 off its right): solid characters in the core turn to "/", and every
 * cell it crosses is lifted toward white (0.6 in the core, 0.3 at the edge). In place.
 */
export function asciiGlint(g: AsciiGrid, u: number, o: { width?: number; slant?: number } = {}) {
  if (!(u > 0 && u < 1)) return;
  const width = o.width ?? 3, slant = o.slant ?? 1, reach = width / 2 + 1;
  let lo = Infinity, hi = -Infinity;
  for (let y = 0, i = 0; y < g.rows; y++) for (let x = 0; x < g.cols; x++, i++) if (g.chars[i] !== 32 && g.rgba[i * 4 + 3]) { const p = x + slant * y; if (p < lo) lo = p; if (p > hi) hi = p; }
  if (lo > hi) return;
  const at = lo - reach + (hi - lo + 2 * reach) * u;
  for (let y = 0, i = 0; y < g.rows; y++)
    for (let x = 0; x < g.cols; x++, i++) {
      if (g.chars[i] === 32 || !g.rgba[i * 4 + 3]) continue;
      const d = Math.abs(x + slant * y - at);
      if (d >= reach) continue;
      const core = d < width / 2, k = core ? 0.6 : 0.3;
      if (core && solidCode(g.chars[i]!)) g.chars[i] = SLASH;
      for (let q = 0; q < 3; q++) g.rgba[i * 4 + q] = g.rgba[i * 4 + q]! + (255 - g.rgba[i * 4 + q]!) * k;
    }
}

/**
 * The source's scan: a line ('─' across, '│' for 'right'/'left') at u through `src` into `out`. reveal: only what the
 * line has passed shows, the line at its front; else the whole picture with the line crossing it. `color` the line's
 * (default each cell's own where it crosses ink, the accent elsewhere).
 */
export function asciiScan(out: AsciiGrid, src: AsciiGrid, u: number, o: { reveal?: boolean; direction?: 'down' | 'up' | 'right' | 'left'; color?: readonly number[] } = {}) {
  const dir = o.direction ?? 'down', across = dir === 'down' || dir === 'up', forward = dir === 'down' || dir === 'right';
  // (the line crosses the ink's own box, as the source's crosses its piece, and only that box's width)
  let x0 = src.cols, x1 = -1, y0 = src.rows, y1 = -1;
  for (let y = 0, i = 0; y < src.rows; y++) for (let x = 0; x < src.cols; x++, i++) if (src.chars[i] !== 32 && src.rgba[i * 4 + 3]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = y; }
  if (x1 < 0) return;
  const along = across ? y1 - y0 + 1 : x1 - x0 + 1, from = across ? y0 : x0, reveal = o.reveal ?? false;
  const pos = reveal ? Math.floor(-1 + clamp(u) * (along + 1)) : Math.floor(-1 + clamp(u) * (along + 2));
  const line = from + (forward ? pos : along - 1 - pos), code = (across ? '─' : '│').charCodeAt(0), accent = o.color ?? hexRGB(HEX.signal);
  for (let y = 0, i = 0; y < src.rows; y++)
    for (let x = 0; x < src.cols; x++, i++) {
      const q = across ? y : x, span = across ? x >= x0 && x <= x1 : y >= y0 && y <= y1;
      if (q === line && u < 1 && span) {
        const inked = src.chars[i] !== 32 && src.rgba[i * 4 + 3];
        out.put(i, code, inked ? [src.rgba[i * 4]!, src.rgba[i * 4 + 1]!, src.rgba[i * 4 + 2]!] : accent, 1);
        if (inked) for (let k = 0; k < 3; k++) out.rgba[i * 4 + k] = out.rgba[i * 4 + k]! + (255 - out.rgba[i * 4 + k]!) * 0.5;
      } else if (!reveal || u >= 1 || (forward ? q < line : q > line)) {
        if (src.chars[i] === 32) continue;
        out.chars[i] = src.chars[i]!;
        for (let k = 0; k < 4; k++) out.rgba[i * 4 + k] = src.rgba[i * 4 + k]!;
      }
    }
}

/**
 * The source's glitch at `t` seconds into a burst: the damage changes 16 times a second; bands of two rows slide
 * sideways (some bands only, by up to 1 + 10 * amount cells) and cells turn to junk (`#%&@$/\|<>`). `src` into `out`.
 */
export function asciiGlitch(out: AsciiGrid, src: AsciiGrid, t: number, o: { amount?: number; seed?: number } = {}) {
  const amount = o.amount ?? 0.5, seed = o.seed ?? 1, reach = 1 + Math.round(amount * 10), junk = '#%&@$/\\|<>';
  const k = Math.floor(t * 16 + 1e-6), shift = Math.floor(asciiHash(seed, k, 1) * 3), cols = src.cols;
  for (let y = 0; y < src.rows; y++) {
    const band = (y + shift) >> 1;
    const dx = asciiHash(seed, k, 2, band) < amount * 0.7 ? Math.round((asciiHash(seed, k, 3, band) * 2 - 1) * reach) : 0;
    for (let x = 0; x < cols; x++) {
      const from = x - dx;
      if (from < 0 || from >= cols) continue;
      const j = y * cols + from;
      if (src.chars[j] === 32) continue;
      const i = y * cols + x, swap = asciiHash(seed, k, i, 4) < amount * 0.12;
      out.put(i, swap ? junk.charCodeAt(Math.floor(asciiHash(seed, k, i, 5) * junk.length)) : src.chars[j]!, [src.rgba[j * 4]!, src.rgba[j * 4 + 1]!, src.rgba[j * 4 + 2]!], src.rgba[j * 4 + 3]! / 255);
    }
  }
}

/** Each cell's threshold for asciiDissolve: smooth noise (patches `blob` cells across) with a little grain, ranked so the front moves evenly. */
export function dissolveRanks(cols: number, rows: number, o: { blob?: number; seed?: number } = {}): Float32Array {
  const n = cols * rows, s = 1 / (o.blob ?? 7), seed = o.seed ?? 1, v = new Float64Array(n), at = new Float32Array(n);
  for (let y = 0, i = 0; y < rows; y++) for (let x = 0; x < cols; x++, i++) v[i] = 0.8 * valueNoise(x * s, y * s * 2, seed) + 0.2 * asciiHash(x, y, seed, 3);
  Int32Array.from({ length: n }, (_, i) => i).sort((a, b) => v[a]! - v[b]!).forEach((i, rank) => (at[i] = (rank + 0.5) / n));
  return at;
}

/**
 * The source's dissolve at k (0..1): `src`'s cells come into `out` as the front passes their rank (dissolveRanks), a
 * sparse edge ('.:') where it is crossing; `out: true` takes them away instead, the same front leaving.
 */
export function asciiDissolve(out: AsciiGrid, src: AsciiGrid, k: number, ranks: Float32Array, o: { edge?: string; leave?: boolean } = {}) {
  const edge = o.edge ?? '.:', band = edge ? 0.12 : 0, front = clamp(k) * (1 + band);
  for (let i = 0; i < src.chars.length; i++) {
    if (src.chars[i] === 32) continue;
    const d = o.leave ? ranks[i]! + band - front : front - ranks[i]!;
    if (d <= 0) continue;
    const code = d >= band ? src.chars[i]! : edge.charCodeAt(Math.min(edge.length - 1, Math.floor((d / band) * edge.length)));
    out.put(i, code, [src.rgba[i * 4]!, src.rgba[i * 4 + 1]!, src.rgba[i * 4 + 2]!], src.rgba[i * 4 + 3]! / 255);
  }
}

/** The source's typeIn: `src`'s first n drawn cells in reading order into `out`, the cursor ('▌') solid on the next. */
export function asciiTypeIn(out: AsciiGrid, src: AsciiGrid, n: number, o: { cursor?: string; blink?: boolean } = {}) {
  let shown = 0;
  const cursor = (o.cursor ?? '▌').charCodeAt(0);
  for (let i = 0; i < src.chars.length; i++) {
    if (src.chars[i] === 32) continue;
    const c = [src.rgba[i * 4]!, src.rgba[i * 4 + 1]!, src.rgba[i * 4 + 2]!];
    if (shown >= n) { if (!o.blink) out.put(i, cursor, c, 1); return; }
    out.put(i, src.chars[i]!, c, src.rgba[i * 4 + 3]! / 255);
    shown++;
  }
}

// Each glyph upside down, where the font has one: what a matched edge looks like in a mirror under it.
const FLIP: Record<string, string> = { p: 'b', b: 'p', q: 'd', d: 'q', P: 'b', Y: '^', '^': 'Y', _: '"', '"': '_', "'": ',', ',': "'", '.': "'", '/': '\\', '\\': '/' };
const FLIPPED = new Int32Array(128).map((_, c) => (FLIP[String.fromCharCode(c)] ?? String.fromCharCode(c)).charCodeAt(0));
/**
 * The source's custom reflection: `src`'s ink mirrored under its own box (a `gap` of cells between), each row rippling
 * a cell either way on a sine (a crest every 3 rows, `period` s), fading with depth, in each cell's own colour at
 * `alpha`: each glyph turned upside down (p to b, / to \), or every cell in `char` (the source's '░').
 */
export function asciiReflect(out: AsciiGrid, src: AsciiGrid, t: number, o: { alpha?: number; gap?: number; period?: number; char?: string } = {}) {
  let y0 = src.rows, y1 = -1;
  for (let i = 0; i < src.chars.length; i++) if (src.chars[i] !== 32 && src.rgba[i * 4 + 3]) { const y = Math.floor(i / src.cols); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (y1 < 0) return;
  const code = o.char ? o.char.charCodeAt(0) : -1, alpha = o.alpha ?? 0.45, gap = o.gap ?? 1, period = o.period ?? 2;
  for (let y = y0; y <= y1; y++) {
    const ry = y1 + gap + (y1 - y) + 1, dx = Math.round(Math.sin(Math.PI * (t / (period / 2) + (y - y0) / 3)));
    if (ry >= out.rows) continue;
    // (fading with depth, as a reflection on a floor)
    const fade = 1 - (ry - y1) / (y1 - y0 + gap + 2);
    for (let x = 0; x < src.cols; x++) {
      const i = y * src.cols + x, tx = x + dx;
      if (src.chars[i] === 32 || !src.rgba[i * 4 + 3] || tx < 0 || tx >= out.cols) continue;
      const ch = src.chars[i]!;
      out.put(ry * out.cols + tx, code >= 0 ? code : ch < 128 ? FLIPPED[ch]! : ch, [src.rgba[i * 4]!, src.rgba[i * 4 + 1]!, src.rgba[i * 4 + 2]!], alpha * fade);
    }
  }
}

/** Seconds a typeIn takes, as the source paces it: 40 characters a second, or all of them in 3 s past 120. */
export const typeInSeconds = (cells: number) => cells / Math.max(40, cells / 3);

// ---------------------------------------------------------------- the relook: a real picture drained into characters

/** When AsciiRelook's moves run, each [t0, t1] in seconds (any may be left out). */
export interface RelookKeys {
  /** The picture drains into characters cell by cell, a wave across the frame. */
  drain?: [number, number];
  /** A glint crossing the characters. */
  glint?: [number, number];
  /** The outline traced in edge glyphs, along the cut-out's own contour. */
  trace?: [number, number];
  /** The characters flood back into the picture from the far side. */
  flood?: [number, number];
}

/** AsciiRelook's options. */
export interface RelookOpts {
  /** The cell width in px (default 14; the cell is twice as tall). */
  cw?: number;
  /** The shade style's ramp (default RAMPS.shade). */
  ramp?: string;
  /** The outline's colour when traced (default the accent). */
  edge?: string;
  /** The page once drained (default the source's dark page). */
  ground?: readonly number[];
  /** The wave's direction across the frame: [dx, dy] (default [1, 0.35]: left to right, a little down). */
  wave?: [number, number];
  seed?: number;
  /** The subject's glyph weight (default 700: a hero's stroke reads at a glance); the scene's is 500. */
  weight?: number;
  /** The shade's tone curve (asciiImage's gamma, default 0.7: a mid-toned subject reads dense). */
  gamma?: number;
  /** The subject's colours lifted this far past the page's contrast (asciiImage's gain, default 1.8: the hero lit). */
  gain?: number;
  /** The ramp step every cell inside the subject starts at (asciiImage's floor, default 4 of 9: its body solid). */
  floor?: number;
  /** The subject's glow in px (AsciiGrid.draw's glow at full strength, default 22; 0 for none). */
  glow?: number;
  /**
   * The cut's silhouette filled under the glyphs in the subject's mean lifted colour at this opacity (default 0; about
   * 0.15-0.25): the shape reads as one solid lit form, the gold's cut-out, with the glyphs as its texture.
   */
  backing?: number;
  /**
   * The rest of the photo as characters too, behind the subject, in one muted ink at this opacity (default 0: the
   * page alone; 0.5 sets it at about 30% brightness): the gold's lit cut-out over its own scene drained to one tone,
   * never the photo's pixels.
   */
  scene?: number;
  /** The scene's ink (default the ash grey). */
  sceneInk?: string;
}

/**
 * One real picture and its cut-out (the lift gate's .cut.png, the same size) relooked in place as characters: the
 * subject shaded through the ramp in its own lifted colours on a dark page, the rest of the photo gone. The cells are
 * sampled from the cut as drawn at `rect`, so every glyph sits on the pixels it came from. draw() runs the moves at t:
 * the drain (each cell flips to a block of its own colour as the wave reaches it, the block darkens to the page and
 * the subject's glyph burns in hot), the glint, the trace (the cut's edge drawn in the glyphs that match its shape
 * through each cell, the source's logo style, travelling along its contour while the fill dims) and the flood (the same
 * cells back to the photo from the far side). Built in init().
 */
export class AsciiRelook {
  readonly grid: AsciiGrid;
  readonly art: AsciiImage;
  private out: AsciiGrid;
  private at: Float32Array;
  private mean: Uint8ClampedArray;
  private edges: { i: number; code: number; pos: number }[] = [];
  private tiles: HTMLCanvasElement;
  private ground: readonly number[];
  private edgeRGB: RGB;
  private scene: Uint16Array | null = null;
  private sceneRGB: RGB;
  private sceneAlpha: number;
  private sceneOut: AsciiGrid;
  private sceneKey = '';
  private glow: number;
  private backing: number;
  private solid: HTMLCanvasElement | null = null;
  /** The backing cut by each cell's drain (a W x H scratch) and the cells' drain as alpha (cols x rows), while the wave is crossing the frame. */
  private backCut: HTMLCanvasElement | null = null;
  private backMask: HTMLCanvasElement | null = null;
  constructor(private photo: CanvasImageSource, cut: CanvasImageSource & { width: number; height: number }, private rect: [number, number, number, number], o: RelookOpts = {}) {
    const cw = o.cw ?? 14, cols = Math.ceil(W / cw), rows = Math.ceil(H / (cw * 2));
    this.grid = new AsciiGrid(cols, rows, cw, o.weight ?? 700);
    this.out = new AsciiGrid(cols, rows, cw, o.weight ?? 700);
    this.sceneOut = new AsciiGrid(cols, rows, cw, 500);
    this.glow = o.glow ?? 22;
    const area = this.grid.area();
    // (shaded over the cut's own pixels: its range, its palette, never the whole photo's)
    this.art = asciiPicture(cut, rect, area, { ramp: o.ramp, gamma: o.gamma ?? 0.7, gain: o.gain ?? 1.8, floor: o.floor ?? 4 });
    this.sceneAlpha = o.scene ?? 0;
    this.sceneRGB = hexRGB(o.sceneInk ?? HEX.ash);
    if (this.sceneAlpha > 0) {
      // (capped at '+': a white field in the scene, snow or sky, never outshines the subject)
      const ramp = RAMPS.standard, cap = ramp.indexOf('+');
      this.scene = asciiPicture(photo, rect, area, { ramp, k: 1 }).chars.map((c) => (ramp.indexOf(String.fromCharCode(c)) > cap ? ramp.charCodeAt(cap) : c));
    }
    this.backing = o.backing ?? 0;
    if (this.backing > 0) {
      // the mean of the subject's lifted colours, by how many cells each inks
      const m = [0, 0, 0];
      let k = 0;
      for (let i = 0; i < cols * rows; i++) if (this.art.chars[i] !== 32) { const c = this.art.lifted[this.art.ink[i]!]!; m[0]! += c[0]; m[1]! += c[1]; m[2]! += c[2]; k++; }
      this.solid = document.createElement('canvas');
      this.solid.width = W; this.solid.height = H;
      const b = this.solid.getContext('2d')!;
      b.drawImage(cut, ...rect);
      b.globalCompositeOperation = 'source-in';
      b.fillStyle = `rgb(${m.map((v) => Math.round(v / Math.max(1, k))).join(',')})`;
      b.fillRect(0, 0, W, H);
      this.backCut = Object.assign(document.createElement('canvas'), { width: W, height: H });
      this.backMask = Object.assign(document.createElement('canvas'), { width: cols, height: rows });
    }
    this.ground = o.ground ?? PAGE;
    this.edgeRGB = hexRGB(o.edge ?? HEX.signal);
    for (let i = 0; i < cols * rows; i++) if (this.art.chars[i] !== 32) this.grid.put(i, this.art.chars[i]!, this.art.lifted[this.art.ink[i]!]!);
    // each cell's mean colour of the photo: the block it flips to
    const px = samplePicture(photo, rect, area), SX = cols * GX * SUB;
    this.mean = new Uint8ClampedArray(cols * rows * 3);
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const s = [0, 0, 0, 0];
        for (let y = r * 8; y < r * 8 + 8; y++) for (let x = c * 4; x < c * 4 + 4; x++) { const j = (y * SX + x) * 4, a = px.data[j + 3]!; s[0]! += px.data[j]! * a; s[1]! += px.data[j + 1]! * a; s[2]! += px.data[j + 2]! * a; s[3]! += a; }
        const i = r * cols + c;
        for (let q = 0; q < 3; q++) this.mean[i * 3 + q] = s[3]! ? s[q]! / s[3]! : this.ground[q]!;
      }
    // the wave: each cell's place along it, with a little patchy noise, ranked so the front moves evenly
    const [wx, wy] = o.wave ?? [1, 0.35], seed = o.seed ?? 3, v = new Float64Array(cols * rows);
    for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) v[i] = 0.9 * ((c / cols) * wx + (r / rows) * wy) / (Math.abs(wx) + Math.abs(wy)) + 0.1 * valueNoise(c / 4, r / 2, seed);
    this.at = new Float32Array(cols * rows);
    Int32Array.from({ length: cols * rows }, (_, i) => i).sort((a, b) => v[a]! - v[b]!).forEach((i, rank) => (this.at[i] = (rank + 0.5) / (cols * rows)));
    // the edge: the cut's alpha matched as a logo, the cells that are neither blank nor solid, ordered along its contour
    const alpha = samplePicture(cut, rect, area), ad = alpha.data as Uint8ClampedArray;
    for (let j = 0; j < ad.length; j += 4) (ad[j] = 255), (ad[j + 1] = 255), (ad[j + 2] = 255);
    const shape = asciiImage(alpha, cols, rows, { style: 'logo', k: 1 });
    const contours = alphaOutline(cut as unknown as HTMLCanvasElement, { main: false, minArea: 0.01 });
    const sx = rect[2] / cut.width, sy = rect[3] / cut.height, pts: [number, number, number][] = [];
    let total = 0;
    for (const ring of contours) {
      for (let k = 0; k < ring.length; k++) {
        const a = ring[k]!, b = ring[(k + 1) % ring.length]!;
        const ax = rect[0] + a[0] * sx, ay = rect[1] + a[1] * sy, bx = rect[0] + b[0] * sx, by = rect[1] + b[1] * sy, len = Math.hypot(bx - ax, by - ay);
        for (let s = 0; s < len; s += cw / 2) pts.push([ax + ((bx - ax) * s) / len, ay + ((by - ay) * s) / len, total + s]);
        total += len;
      }
    }
    for (let i = 0; i < cols * rows; i++) {
      const code = shape.chars[i]!;
      if (code === 32 || code === 56) continue;
      const cx = ((i % cols) + 0.5) * cw, cy = (Math.floor(i / cols) + 0.5) * cw * 2;
      let best = 0, bd = Infinity;
      for (const p of pts) { const d = (p[0] - cx) ** 2 + (p[1] - cy) ** 2; if (d < bd) (bd = d), (best = p[2]); }
      this.edges.push({ i, code, pos: total ? best / total : 0 });
    }
    this.tiles = document.createElement('canvas');
    this.tiles.width = cols; this.tiles.height = rows;
  }

  /** Each cell's state at t: 0 the photo, 1 characters, between the flipped block; and the trace's head (-1 none). */
  private state(t: number, k: RelookKeys) {
    const prog = (w?: [number, number]) => (w ? clamp((t - w[0]) / Math.max(1e-6, w[1] - w[0])) : -1);
    const d = prog(k.drain), f = prog(k.flood);
    const band = 0.14;
    // (before a drain it is the photo; after a flood ends, the photo again)
    if (f > 0) return { mode: 'flood' as const, front: smoothstep(0, 1, f) * (1 + band), band };
    if (k.drain && t < k.drain[0]) return { mode: 'photo' as const, front: 0, band };
    if (d >= 0 && d < 1) return { mode: 'drain' as const, front: smoothstep(0, 1, d) * (1 + band), band };
    return { mode: k.drain || k.flood ? ('ascii' as const) : ('photo' as const), front: 0, band };
  }

  /** The relook at t on `ctx` (frame px), the moves timed by `keys`; returns how much of the frame is characters, 0..1. */
  draw(ctx: CanvasRenderingContext2D, t: number, keys: RelookKeys): number {
    const g = this.grid, out = this.out, { cols, rows, cw, ch } = g, n = cols * rows;
    const st = this.state(t, keys);
    if (st.mode === 'photo') { ctx.drawImage(this.photo, ...this.rect); return 0; }
    // each cell's s: 0 photo, 1 characters
    const s = new Float32Array(n);
    for (let i = 0; i < n; i++) s[i] = st.mode === 'ascii' ? 1 : st.mode === 'drain' ? clamp((st.front - this.at[i]!) / st.band) : 1 - clamp((st.front - (1 - this.at[i]!)) / st.band);
    let any = 0;
    for (let i = 0; i < n; i++) if (s[i]! < 1) { any++; break; }
    ctx.fillStyle = `rgb(${this.ground.join(',')})`;
    ctx.fillRect(0, 0, W, H);
    if (any) ctx.drawImage(this.photo, ...this.rect);
    // the blocks: a cell flips to its own mean colour, then darkens to the page
    const tc = this.tiles.getContext('2d')!, img = tc.createImageData(cols, rows);
    let share = 0;
    for (let i = 0; i < n; i++) {
      const v = s[i]!;
      share += v;
      if (v <= 0) continue;
      const dark = smoothstep(0.25, 0.85, v);
      for (let q = 0; q < 3; q++) img.data[i * 4 + q] = this.mean[i * 3 + q]! + (this.ground[q]! - this.mean[i * 3 + q]!) * dark;
      img.data[i * 4 + 3] = 255 * clamp(v / 0.12);
    }
    tc.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.tiles, 0, 0, cols * cw, rows * ch);
    ctx.imageSmoothingEnabled = true;
    const tr = keys.trace ? clamp((t - keys.trace[0]) / Math.max(1e-6, keys.trace[1] - keys.trace[0])) : -1;
    const tracing = keys.trace && t >= keys.trace[0];
    const dimFill = tracing ? 1 - 0.6 * smoothstep(keys.trace![0], keys.trace![0] + 0.25, t) : 1;
    // the backing fills in cell by cell behind the wave (each cell's own drain, softened over the cells), not the whole silhouette at once
    if (this.solid) {
      let src: HTMLCanvasElement = this.solid;
      if (share < n) {
        const mc = this.backMask!.getContext('2d')!, mi = mc.createImageData(cols, rows);
        for (let i = 0; i < n; i++) mi.data[i * 4 + 3] = 255 * s[i]!;
        mc.putImageData(mi, 0, 0);
        const bc = this.backCut!.getContext('2d')!;
        bc.globalCompositeOperation = 'copy';
        bc.drawImage(this.solid, 0, 0);
        bc.globalCompositeOperation = 'destination-in';
        bc.drawImage(this.backMask!, 0, 0, W, H);
        bc.globalCompositeOperation = 'source-over';
        src = this.backCut!;
      }
      ctx.globalAlpha = this.backing * dimFill;
      ctx.drawImage(src, 0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    // the characters: burnt in hot behind the front, settling to their colour
    out.clear();
    for (let i = 0; i < n; i++) {
      const code = g.chars[i]!, v = s[i]!;
      if (code === 32 || v < 0.35) continue;
      const a = smoothstep(0.35, 0.8, v), hot = 1 - smoothstep(0.6, 1, v), c = [g.rgba[i * 4]!, g.rgba[i * 4 + 1]!, g.rgba[i * 4 + 2]!];
      out.put(i, code, light(c, 0.75 * hot), a * dimFill);
    }
    if (keys.glint) asciiGlint(out, clamp((t - keys.glint[0]) / Math.max(1e-6, keys.glint[1] - keys.glint[0])));
    // the scene round the subject, in its one ink, where the subject has no glyph: built again only while it changes
    if (this.scene) {
      const key = st.mode === 'ascii' ? `a${dimFill}` : '';
      if (!key || key !== this.sceneKey) {
        const so = this.sceneOut;
        so.clear();
        for (let i = 0; i < n; i++) {
          const code = this.scene[i]!, v = s[i]!;
          if (code === 32 || v < 0.35 || g.chars[i] !== 32) continue;
          so.put(i, code, this.sceneRGB, this.sceneAlpha * smoothstep(0.35, 0.8, v) * (tracing ? dimFill : 1));
        }
      }
      this.sceneOut.draw(ctx, 0, 0, { cached: !!key && key === this.sceneKey });
      this.sceneKey = key;
    }
    if (tracing) {
      const head = tr * 1.08;
      for (const e of this.edges) {
        const v = s[e.i]!;
        if (e.pos > head || v < 0.35) continue;
        const age = head - e.pos, hot = Math.exp(-age / 0.05);
        out.put(e.i, e.code, light(this.edgeRGB, hot), smoothstep(0.35, 0.8, v));
      }
    }
    out.draw(ctx, 0, 0, { glow: this.glow, glowAlpha: 1 });
    return share / n;
  }
}
