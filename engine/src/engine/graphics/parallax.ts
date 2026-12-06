// Parallax from one photo (gold-parallax-from-one-photo): the photo taken apart by its own depth map into bands
// (far, mid, near, front) and its cut-out subject, the hole behind each band filled from that band's own pixels, and one
// camera moving through them at depths 8 : 4 : 2 : 1, the near band soft, the far one hazed, the subject bobbing on its
// own path. Everything is built from the lift gate's files in init (ENGINE.md 7.1: <name>.cut.png, .depth.png)
// with no generated pixels: the bands are the photo's own pixels, and a hole is a mirrored fill of its band's own
// pixels (mirrorFill) with the photo's grain laid back over it. A frame only places the layers (drawMedia, so they blur with
// the camera as GL does).
//
//   const photo = await loadImage('media/bernina.jpg', { canvas: true });                       // in init()
//   const depth = await loadImage('media/bernina.depth.png', { canvas: true }), cut = await loadImage('media/bernina.cut.png', { canvas: true });
//   const lift = await (await fetch('media/bernina.lift.json')).json();
//   this.shot = new ParallaxShot(await parallaxLayers(photo, depth, cut, { subjectDepth: lift.depth.subject }), cam, { subject: { bob: 8, travel: [60, 0] } });
//   render: this.shot.draw(r, out, f.t);   // check once in init: this.shot.check(start, end)
import * as THREE from 'three';
import { drawMedia, place, mediaCanvas, canvasMedia, type Media, type View, type Grade } from '../media';
import { clamp, lerp, EASE } from '../util';
import { LIN } from '../palette';
import { W, H } from '../gl';
import type { Cam2D, CamKey } from './cam2d';

/** RGBA pixels, row by row (ImageData's layout). */
export interface Px { data: ArrayLike<number>; width: number; height: number }

// ---- the bands, pure (RGBA in, RGBA out) ----

/**
 * The k-1 depths that split a depth histogram (256 bins, near = 255) into k bands: 1-D k-means from its
 * quantiles, each cut half-way between neighbouring centres. Ascending (far to near).
 */
export function depthCuts(hist: ArrayLike<number>, k = 3): number[] {
  const tot = Array.from(hist).reduce((s, v) => s + v, 0);
  if (!(tot > 0) || k < 2) return [];
  const quant = (q: number) => { let acc = 0; for (let b = 0; b < 256; b++) { acc += hist[b] ?? 0; if (acc >= q * tot) return b; } return 255; };
  let c = Array.from({ length: k }, (_, i) => quant((i + 0.5) / k) + 0.5);
  for (let it = 0; it < 40; it++) {
    const cuts = c.slice(1).map((v, i) => (v + c[i]!) / 2), s = new Float64Array(k), n = new Float64Array(k);
    for (let b = 0; b < 256; b++) { let j = 0; while (j < k - 1 && b + 0.5 > cuts[j]!) j++; s[j]! += (b + 0.5) * (hist[b] ?? 0); n[j]! += hist[b] ?? 0; }
    const next = c.map((v, j) => (n[j]! > 0 ? s[j]! / n[j]! : v)).sort((a, b) => a - b);
    if (next.every((v, j) => Math.abs(v - c[j]!) < 1e-3)) { c = next; break; }
    c = next;
  }
  return c.slice(1).map((v, i) => (v + c[i]!) / 2);
}

/**
 * Fills the unknown pixels of `c` (`ch` channels a pixel) from the known ones, weights `wt` (1 known, 0 a hole,
 * between: partly), by push-pull (the lift gate's fill): averaged down a pyramid, then pulled back up into the
 * holes. In place; returns c.
 */
export function pushPull(c: Float32Array, wt: Float32Array, w: number, h: number, ch: number): Float32Array {
  const levels = [{ c, a: Float32Array.from(wt), w, h }];
  while (levels[levels.length - 1]!.w > 1 || levels[levels.length - 1]!.h > 1) {
    const f = levels[levels.length - 1]!, W2 = Math.ceil(f.w / 2), H2 = Math.ceil(f.h / 2);
    const cc = new Float32Array(W2 * H2 * ch), a = new Float32Array(W2 * H2);
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
      const i = y * f.w + x, j = (y >> 1) * W2 + (x >> 1), k = f.a[i]!;
      if (!(k > 0)) continue;
      a[j]! += k;
      for (let q = 0; q < ch; q++) cc[j * ch + q]! += k * f.c[i * ch + q]!;
    }
    for (let j = 0; j < W2 * H2; j++) { if (a[j]! > 0) for (let q = 0; q < ch; q++) cc[j * ch + q]! /= a[j]!; a[j] = Math.min(1, a[j]!); }
    levels.push({ c: cc, a, w: W2, h: H2 });
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const f = levels[l]!, g = levels[l + 1]!;
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
      const i = y * f.w + x, k = f.a[i]!;
      if (k >= 1) continue;
      const gx = Math.min(g.w - 1, Math.max(0, (x + 0.5) / 2 - 0.5)), gy = Math.min(g.h - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
      const x0 = Math.floor(gx), y0 = Math.floor(gy), x1 = Math.min(g.w - 1, x0 + 1), y1 = Math.min(g.h - 1, y0 + 1), fx = gx - x0, fy = gy - y0;
      for (let q = 0; q < ch; q++) {
        const at = (xx: number, yy: number) => g.c[(yy * g.w + xx) * ch + q]!;
        const v = (at(x0, y0) * (1 - fx) + at(x1, y0) * fx) * (1 - fy) + (at(x0, y1) * (1 - fx) + at(x1, y1) * fx) * fy;
        f.c[i * ch + q] = k * f.c[i * ch + q]! + (1 - k) * v;
      }
      f.a[i] = 1;
    }
  }
  return c;
}

/**
 * Fills the unknown pixels of `c` (`ch` channels a pixel; `wt` 1 known, 0 a hole) by a mirrored stretch of their
 * column's own pixels (the ground's texture goes on into the hole, reflected at its edge, instead of a
 * smooth average), softened by a blur of about `blur` px (default 8) inside the hole; where the mirror lands in
 * another hole, the push-pull fill. In place; returns c.
 */
export function mirrorFill(c: Float32Array, wt: Float32Array, w: number, h: number, ch: number, blur = 8): Float32Array {
  const src = Float32Array.from(c), fb = pushPull(Float32Array.from(c), wt, w, h, ch);
  for (let x = 0; x < w; x++) {
    let y = 0;
    while (y < h) {
      if (wt[y * w + x]! >= 0.5) { y++; continue; }
      let y1 = y;
      while (y1 < h && wt[y1 * w + x]! < 0.5) y1++;
      // (a run of hole y..y1-1: reflected at its nearer open edge; a run touching the frame at the other)
      for (let yy = y; yy < y1; yy++) {
        const up = y > 0 ? 2 * y - 1 - yy : -1, down = y1 < h ? 2 * y1 - 1 - yy : -1;
        const pick = y === 0 ? down : y1 === h ? up : yy - y < y1 - yy ? up : down;
        const ok = pick >= 0 && pick < h && wt[pick * w + x]! >= 0.5, i = yy * w + x, j = pick * w + x;
        for (let q = 0; q < ch; q++) c[i * ch + q] = ok ? src[j * ch + q]! : fb[i * ch + q]!;
      }
      y = y1;
    }
  }
  // (the hole's pixels softened, the known ones kept: the seam of the reflection and its copy read as out of focus)
  const r = Math.max(0, Math.round(blur / 2.5));
  if (!r) return c;
  for (let q = 0; q < ch; q++) {
    const one = feather(Float32Array.from({ length: w * h }, (_, i) => c[i * ch + q]!), w, h, r);
    for (let i = 0; i < w * h; i++) { const k = clamp(wt[i]!); c[i * ch + q] = k * c[i * ch + q]! + (1 - k) * one[i]!; }
  }
  return c;
}

/** A mask softened by a box blur of radius r px run twice (close to a Gaussian of r): a band's feathered edge. */
export function feather(m: Float32Array, w: number, h: number, r: number): Float32Array {
  const R = Math.max(0, Math.round(r));
  if (!R) return m;
  let a = m, b = new Float32Array(w * h);
  const run = (src: Float32Array, dst: Float32Array, n: number, lines: number, step: number, stride: number) => {
    for (let j = 0; j < lines; j++) {
      let s = 0;
      for (let i = -R; i <= R; i++) s += src[j * stride + Math.min(n - 1, Math.max(0, i)) * step]!;
      for (let i = 0; i < n; i++) {
        dst[j * stride + i * step] = s / (2 * R + 1);
        s += src[j * stride + Math.min(n - 1, i + R + 1) * step]! - src[j * stride + Math.max(0, i - R) * step]!;
      }
    }
  };
  for (let pass = 0; pass < 2; pass++) {
    run(a, b, w, h, 1, w);
    const c = a === m ? new Float32Array(w * h) : a;
    run(b, c, h, w, w, 1);
    a = c;
  }
  return a;
}

/** The photo's own grain: the median absolute difference of a pixel's light from its neighbours' mean, 0..255. */
export function grainOf(img: Px): number {
  const { data, width: w, height: h } = img, hist = new Float64Array(256);
  const L = (x: number, y: number) => { const i = (y * w + x) * 4; return 0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!; };
  let n = 0;
  for (let y = 1; y < h - 1; y += 2) for (let x = 1; x < w - 1; x += 2) {
    hist[Math.min(255, Math.round(Math.abs(L(x, y) - (L(x - 1, y) + L(x + 1, y) + L(x, y - 1) + L(x, y + 1)) / 4)))]!++;
    n++;
  }
  let acc = 0;
  for (let b = 0; b < 256; b++) { acc += hist[b]!; if (acc >= n / 2) return b; }
  return 0;
}

/** A pixel's grain, -0.5..0.5 (an integer hash: cheap for every pixel). */
const noiseAt = (x: number, y: number) => { let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y + 7919, 0x165667b1); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h ^= h >>> 12; return (h >>> 0) / 4294967296 - 0.5; };

/** One band of the photo: its pixels (the photo's own, its holes filled), its depth range and its share of the picture. */
export interface Band { rgba: Uint8ClampedArray<ArrayBuffer>; lo: number; hi: number; share: number }

/** How bandsOf cuts a photo. */
export interface BandOpts {
  /** How many depth bands (default 4: far, mid, near, front; 3 for a photo with one clear ground). */
  bands?: number;
  /** The subject's depth (0..1, near = 1): lift.json's `depth.subject`. Without it the subject sits in the band below the middle. */
  subjectDepth?: number;
  /**
   * Each band's edge feathered over about this many px where the depth jumps there (default 3; 2-4: a ridge, a
   * pole), and over `soft` px where it runs on smoothly (default 24: a ground receding, cut into bands only by
   * the thresholds, blends from one band's speed and blur into the next with no seam).
   */
  feather?: number;
  soft?: number;
  /** The photo's grain laid over its fills (default true): a fill without it reads as a smear when it slides out. */
  grain?: boolean;
}

/**
 * The photo split by its depth map into `bands` layers, far first, and the subject's band. Band k holds the
 * pixels at its depth or nearer (alpha), its colour the photo's own where the pixel is in band k and a mirrored
 * fill of band k's own pixels (mirrorFill) wherever a nearer band or the subject covers it, so no hole shows when the nearer
 * layers slide; the far band is the whole frame. The subject (the cut's matte) is in no band: the depth under it is
 * filled from round it first, so its hole belongs to the band behind it; a band nearer than the subject's is
 * clear over the subject (nothing of the ground under it stands in front of it). Each band's edge is feathered.
 */
export function bandsOf(photo: Px, depth: Px, cut: Px | null, o: BandOpts = {}): { bands: Band[]; cuts: number[]; subject: number } {
  const { width: w, height: h } = photo, n = w * h, B = Math.max(2, Math.round(o.bands ?? 4));
  if (depth.width !== w || depth.height !== h || (cut && (cut.width !== w || cut.height !== h))) throw new Error(`parallax: the photo, its depth and its cut must be one size (the lift gate writes them so): ${w}x${h}, ${depth.width}x${depth.height}${cut ? `, ${cut.width}x${cut.height}` : ''}`);
  // the depth with the subject's place filled from round it (the subject is a layer of its own)
  const subj = new Float32Array(n);
  if (cut) for (let i = 0; i < n; i++) subj[i] = cut.data[4 * i + 3]! / 255;
  const near = feather(Float32Array.from(subj, (a) => (a > 0.02 ? 1 : 0)), w, h, 4);
  const d = Float32Array.from({ length: n }, (_, i) => depth.data[4 * i]!), dw = Float32Array.from(near, (a) => (a > 0.001 ? 0 : 1));
  pushPull(d, dw, w, h, 1);
  const hist = new Float64Array(256);
  for (let i = 0; i < n; i++) hist[Math.min(255, Math.max(0, Math.round(d[i]!)))]! += dw[i]!;
  const cuts = depthCuts(hist, B), band = new Uint8Array(n);
  for (let i = 0; i < n; i++) { let k = 0; while (k < B - 1 && d[i]! > cuts[k]!) k++; band[i] = k; }
  // (the subject's band: the one its depth falls in)
  let sb = Math.floor((B - 1) / 2);
  if (o.subjectDepth !== undefined && Number.isFinite(o.subjectDepth)) { sb = 0; while (sb < B - 1 && o.subjectDepth * 255 > cuts[sb]!) sb++; }
  const sigma = o.grain === false ? 0 : grainOf(photo) * 1.5;
  // (how sharply the depth changes round each pixel: 1 at a jump, 0 on a smooth ramp)
  const jump = new Float32Array(n), g = 3;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const D = (xx: number, yy: number) => d[Math.min(h - 1, Math.max(0, yy)) * w + Math.min(w - 1, Math.max(0, xx))]!;
    jump[y * w + x] = clamp((Math.abs(D(x + g, y) - D(x - g, y)) + Math.abs(D(x, y + g) - D(x, y - g)) - 6) / 18);
  }
  const bands: Band[] = [];
  for (let k = 0; k < B; k++) {
    // what this band covers (itself and every nearer band), feathered; its own pixels known, the rest filled
    const mask = Float32Array.from(band, (b) => (b >= k ? 1 : 0)), sharp = feather(mask, w, h, o.feather ?? 3), soft = feather(mask, w, h, o.soft ?? 24);
    const cover = sharp.map((v, i) => lerp(soft[i]!, v, jump[i]!));
    const known = new Float32Array(n), col = new Float32Array(n * 3);
    let own = 0;
    for (let i = 0; i < n; i++) {
      const mine = band[i] === k ? 1 - near[i]! : 0;
      known[i] = mine; own += band[i] === k ? 1 : 0;
      col[3 * i] = photo.data[4 * i]!; col[3 * i + 1] = photo.data[4 * i + 1]!; col[3 * i + 2] = photo.data[4 * i + 2]!;
    }
    mirrorFill(col, known, w, h, 3);
    const rgba = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) {
      const x = i % w, y = (i - x) / w, g = sigma * (1 - known[i]!) * noiseAt(x, y) * 2;
      rgba[4 * i] = col[3 * i]! + g; rgba[4 * i + 1] = col[3 * i + 1]! + g; rgba[4 * i + 2] = col[3 * i + 2]! + g;
      rgba[4 * i + 3] = k === 0 ? 255 : Math.round(255 * clamp(cover[i]!) * (k > sb ? 1 - subj[i]! : 1));
    }
    bands.push({ rgba, lo: k ? cuts[k - 1]! / 255 : 0, hi: k < B - 1 ? cuts[k]! / 255 : 1, share: own / n });
  }
  return { bands, cuts: cuts.map((c) => c / 255), subject: sb };
}

// ---- the layers, as media ----

/** RGBA pixels on a canvas of their size. */
function canvasOf(rgba: Uint8ClampedArray<ArrayBuffer>, w: number, h: number): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  cv.getContext('2d')!.putImageData(new ImageData(rgba, w, h), 0, 0);
  return cv;
}

const pixels = (m: Media): Px => { const cv = mediaCanvas(m); return cv.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, cv.width, cv.height); };

/** One plane of a ParallaxShot: a picture registered with the photo, its distance from the camera and its softness. */
export interface ParallaxLayer {
  m: Media;
  /** Distance from the camera (the nearest band 1, each band behind it twice as far: depths 4 : 2 : 1 for three bands). */
  dist: number;
  /** Its blur, px on screen (3 px a distance doubling nearer than the subject, 1.5 farther, the subject 0: a shallow depth of field). */
  blur?: number;
  /** The subject: it bobs and travels on its own path (ParallaxShot's `subject`). */
  subject?: boolean;
  /** Which band it is ('far', 'mid', 'near', 'front' or 'subject'): for the check's report. */
  name: string;
}

/** How parallaxLayers builds the planes. */
export interface ParallaxLayersOpts extends BandOpts {
  /** Blur in px a band gets a distance doubling nearer than the subject (default 3) and farther (default 1.5). */
  nearBlur?: number;
  farBlur?: number;
}

/**
 * The planes of one photo (loaded with { canvas: true }), from its lift gate depth map and cut-out: the bands of
 * bandsOf, far to near, at distances doubling from the nearest band (8 : 4 : 2 : 1 for four), and the subject's cut in
 * its band's place, at that band's distance. Blur grows with the distance doublings from the subject.
 */
export async function parallaxLayers(photo: Media, depth: Media, cut: Media | null, o: ParallaxLayersOpts = {}): Promise<ParallaxLayer[]> {
  const img = pixels(photo), { bands, subject: sb } = bandsOf(img, pixels(depth), cut ? pixels(cut) : null, o);
  const B = bands.length, names = B === 4 ? ['far', 'mid', 'near', 'front'] : B === 3 ? ['far', 'mid', 'near'] : bands.map((_, k) => `band ${k + 1}`);
  const dist = (k: number) => Math.pow(2, B - 1 - k), stops = (k: number) => Math.log2(dist(k) / dist(sb));
  const blur = (k: number) => (stops(k) < 0 ? -stops(k) * (o.nearBlur ?? 3) : stops(k) * (o.farBlur ?? 1.5));
  const out: ParallaxLayer[] = [];
  for (let k = 0; k < B; k++) {
    out.push({ m: await canvasMedia(canvasOf(bands[k]!.rgba, img.width, img.height), `${photo.name} ${names[k]}`), dist: dist(k), blur: blur(k), name: names[k]! });
    if (cut && k === sb) out.push({ m: cut, dist: dist(k), blur: 0, subject: true, name: 'subject' });
  }
  return out;
}

// ---- the shot ----

/** How the subject moves inside the moving camera (a bob on its rails, a travel along them). */
export interface SubjectMove {
  /** The bob's height, screen px (default 0; about 8-10 px), its period in s (default 10 frames: 1/3 s) and its wave ('cos' a walker, 'tri' a vehicle on rails). */
  bob?: number;
  period?: number;
  wave?: 'cos' | 'tri';
  /** Its travel over the shot, screen px [dx, dy] (default none), on EASE.move from film time `t0` to `t1` (both needed with a travel). */
  travel?: [number, number];
  t0?: number;
  t1?: number;
}

/** How a ParallaxShot frames and grades the photo. */
export interface ParallaxShotOpts {
  /** The photo's framing at the camera's first key (a View: rect, crop, focus, zoom), before the overscan. */
  view?: View;
  /** Zoom over the framing so no layer's edge shows as the camera moves (default 1.2: the gold reel's 15%, and the front band's push). */
  overscan?: number;
  /** One grade on every layer, so they read as one photo. */
  grade?: Grade;
  /** Haze laid on the bands farther than the subject, per distance doubling (default 0.1; 0 for none): the atmosphere plane. */
  haze?: number;
  subject?: SubjectMove;
  /**
   * The film time at which every plane lines up with the photo (default the camera's first key): the middle of
   * the move halves the overscan a plane needs, as each one drifts both ways from its registration.
   */
  align?: number;
}

/**
 * The gold reel's camera moves for a shot from t0 to t1 (sheet px round the frame's centre): it starts `high` above
 * (default 1.2% of the frame's height), eases down past rest to 0.3% low by t0 + 2 s on a steep in-out, then trucks
 * `truck` px right (default 2.5% of the frame's width) to t1, pushing in `push` (default 2%) over the whole shot.
 * (The front band moves 4x the subject's plane: these keep it inside a 15% overscan, aligned at the middle.)
 */
export function parallaxKeys(t0: number, t1: number, o: { high?: number; truck?: number; push?: number } = {}): CamKey[] {
  const hi = (o.high ?? 0.012) * H, mid = Math.min(t1, t0 + 2), push = 1 + (o.push ?? 0.02), zm = Math.exp(Math.log(push) * ((mid - t0) / Math.max(1e-3, t1 - t0)));
  return [
    { t: t0, x: W / 2, y: H / 2 - hi, z: 1 },
    { t: mid, x: W / 2, y: H / 2 + 0.003 * H, z: zm, move: mid - t0, ease: 'smooth' },
    { t: t1, x: W / 2 + (o.truck ?? 0.025 * W), y: H / 2 + 0.003 * H, z: push, move: t1 - mid, ease: EASE.move },
  ];
}

/**
 * One photo's planes moving at their own depths through one Cam2D (made without a drift: the shot's move is its
 * life, and a handheld drift's overscan would zoom the front band by its power): a plane at distance d sees the camera's
 * travel from `align` scaled by dist(subject) / d and its zoom by that power (Cam2D's depth, lined up at `align`
 * instead of the first key: the subject's plane is the sheet, the band in front of it moves twice as far, the
 * one behind half), so neighbours' speeds differ 2x at 4 : 2 : 1. A roll is not drawn (drawMedia has none); a
 * shake is. Draw it first: it covers the frame.
 */
export class ParallaxShot {
  private base: View;
  private ref: number;
  constructor(readonly layers: ParallaxLayer[], readonly cam: Cam2D, private o: ParallaxShotOpts = {}) {
    if (!layers.length) throw new Error('ParallaxShot: no layers (parallaxLayers builds them)');
    const v = o.view ?? {};
    this.base = { ...v, zoom: (v.zoom ?? 1) * (o.overscan ?? 1.2) };
    this.ref = layers.find((l) => l.subject)?.dist ?? layers[Math.floor(layers.length / 2)]!.dist;
    const s = o.subject;
    if (s?.travel && !(Number.isFinite(s.t0) && Number.isFinite(s.t1) && s.t1! > s.t0!)) throw new Error('ParallaxShot: a subject travel needs its film times t0 < t1');
  }

  /** Cam2D's depth for a plane at distance `dist`. */
  depthOf(dist: number) { return this.ref / dist; }

  /** The subject's own offset at t, screen px (its bob and its travel). */
  subjectAt(t: number): [number, number] {
    const s = this.o.subject ?? {}, P = s.period ?? 10 / 30, A = s.bob ?? 0, ph = (((t / P) % 1) + 1) % 1;
    const bob = A * (s.wave === 'tri' ? 1 - Math.abs(2 * ph - 1) : 0.5 - 0.5 * Math.cos(2 * Math.PI * ph));
    const k = s.travel ? EASE.move(clamp((t - s.t0!) / Math.max(1e-3, s.t1! - s.t0!))) : 0;
    return [lerp(0, s.travel?.[0] ?? 0, k), lerp(0, s.travel?.[1] ?? 0, k) + bob];
  }

  /** The View that draws layer `l` at t (the photo's framing carried by the camera at the layer's depth), and the focus it asked for before the frame's edge held it. */
  viewOf(l: ParallaxLayer, t: number): { view: View; want: [number, number] } {
    // (the camera where every depth lines up, and at t, as a plane at depth d sees it)
    const p0 = place(l.m, this.base), k0 = this.cam.view(this.o.align ?? -1e9), d = this.depthOf(l.dist), c = this.cam.view(t), [sx, sy] = this.cam.shakeAt(t);
    const v = { x: k0.x + (c.x - k0.x) * d, y: k0.y + (c.y - k0.y) * d, z: k0.z * Math.pow(c.z / k0.z, d) };
    const zr = v.z / k0.z, s = p0.upscale * zr, [mx, my] = l.subject ? this.subjectAt(t) : [0, 0];
    // (sheet px at the first key are its screen px; a source px is p0.upscale of them)
    const want: [number, number] = [p0.center[0] + ((v.x - k0.x) * k0.z) / p0.upscale - (sx + mx) / s, p0.center[1] + ((v.y - k0.y) * k0.z) / p0.upscale - (sy + my) / s];
    const far = !l.subject && l.dist > this.ref ? Math.log2(l.dist / this.ref) * (this.o.haze ?? 0.1) : 0;
    const g = this.o.grade ?? {};
    const grade: Grade = far > 0 ? { ...g, tint: LIN.bone, tintAmt: clamp((g.tintAmt ?? 0) + far) } : g;
    // (a camera with a lens defocuses each plane by its depth, so a rack moves the sharp plane; else the plane's own blur)
    const bl = this.cam.lensed ? this.cam.defocus(t, d) : l.blur ?? 0;
    return { view: { ...this.base, zoom: (this.base.zoom ?? 1) * zr, focus: want, grade, blur: bl >= 1 ? Math.log2(bl) : 0 }, want };
  }

  /** Draws every plane, far to near, into `out` at film time t. */
  draw(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, t: number) {
    for (const l of this.layers) drawMedia(r, out, l.m, this.viewOf(l, t).view);
  }

  /**
   * The check over the shot t0..t1 (step 10): each plane's travel on screen, which must differ 1.8x or more from
   * its neighbour's; and on the first, middle and last frames, no plane held at the photo's edge (an edge or a
   * hole would show). The problems, each also warned in the BROWSER LOG; [] when it holds.
   */
  check(t0: number, t1: number): string[] {
    const bad: string[] = [], ts = [t0, (t0 + t1) / 2, t1];
    // (each plane's travel on screen from the camera's keys: its depth times the subject plane's, the drift aside)
    const a = this.cam.view(t0), b = this.cam.view(t1), k0 = this.cam.view(this.o.align ?? -1e9);
    const travel = this.layers.map((l) => this.depthOf(l.dist) * Math.hypot(b.x - a.x, b.y - a.y) * k0.z);
    const planes = this.layers.map((l, i) => ({ l, v: travel[i]! })).filter((p) => !p.l.subject);
    for (let i = 1; i < planes.length; i++) {
      const a = planes[i - 1]!, b = planes[i]!, ratio = Math.max(a.v, b.v) / Math.max(1e-6, Math.min(a.v, b.v));
      if (Math.max(a.v, b.v) > 2 && ratio < 1.8) bad.push(`parallax: the ${a.l.name} and ${b.l.name} planes travel ${Math.round(a.v)} and ${Math.round(b.v)} px: under 1.8x apart, they read as one sheet (move the camera more, or space their distances)`);
    }
    if (Math.max(...travel) < 8) bad.push('parallax: the camera hardly moves (under 8 px on every plane): nothing separates');
    if (ts.some((t) => this.cam.driftAt(t).some((v) => v !== 0))) bad.push('parallax: the camera drifts (Cam2D drift on): its overscan zooms each plane by the power of its depth, the front band 4x; give the shot its Cam2D without a drift');
    for (const t of ts) for (const l of this.layers) {
      const { view, want } = this.viewOf(l, t), got = place(l.m, view).center;
      if (Math.hypot(got[0] - want[0], got[1] - want[1]) > 0.5) bad.push(`parallax: at ${t.toFixed(2)} s the ${l.name} plane runs past the photo's edge (held there, it slips off its registration): more overscan or less travel`);
    }
    for (const b of bad) console.warn(b);
    return bad;
  }
}
