// EXAMPLE (a starting point, not a look): REAL MATERIAL AS AN ENGRAVED PLATE. The subject's own picture (a
// footage clip or a still) redrawn as P(doom)'s scratchboard engraving (its shoggoth and basilisk plates): bone
// lines on the black plate whose width is the light, bent over the subject's surface as the shoggoth's contours
// wrap its body and lit from one side (the surface read from the depth map the lift gate writes beside a still,
// `<photo>.depth.png`: lift the still first; without one, from the picture's broad light), a lit lip cut where
// the surface turns toward the light, a hand-cut wobble in the lines, the picture's edges cut as ink contours;
// what stands up out of the depth (its mask: never the floor nearing the frame's foot or the sky) is drawn full,
// exposed for itself (a black crank on a white sweep is drawn in its own lines), its silhouette cut as one clean
// line, and the rest of the medallion is the engraver's even ground of fine straight lines (never the picture's own
// background, so no photo's rectangle shows), so the thing itself reads first by its outline, drawn and never
// pasted. The plate is an oval medallion round that subject, the subject set whole inside it at every moment of the
// push (as wide as the subject lies: a long body gets the basilisk's wide oval), its lines fading toward its raised rim, set in the
// kit's own ground, P(doom)'s field of engraved plates lit by the picture's broad light (the whole frame is
// engraved, never a photo round it). It is cut on by a burin wiping across the lines over the plate's faint
// ghost on its word: its front white-hot, its hot head running along the line it cuts, sparks flying off it; as the cut ends, a scope rings the parts `spots` names in hairline
// circles, each keyed on a chip with its name (1a Spine), as a treatise keys the parts its text names; then the
// burin keeps passing, a band of lines lit in the accent sweeping down the plate, while the light swings across it
// (the lit flanks and lips travel), the camera pushes in on the medallion and the ground drifts the other way, so every moment of it moves. A plate in a treatise is captioned: its
// number (`fig`, when given) over the label, set wide and heavy as written on a dark strip with a rule under it (the
// stressed words in the accent), over the plate's top (or low, `labelAt: 'low'`), never over its middle.
// With no picture of the subject (none was found, or none shows it whole and clear: a thumbnail, a diagram, a
// screenshot), give `parts` instead of `clip`: the subject drawn as the plate's relief, as the engraver's die would cut
// it (each closed part a raised, lit step, a part inside another a step higher, a line a raised rib), engraved and cut
// on the same way, its named parts ringed and keyed (the hero's first) unless `spots` says otherwise. Given with a
// `clip` as well, the parts stand in for a picture too poor to engrave (flat light, or the subject a speck in it).
// with: `engraveMedia(r, out, m, o)` any Media: a clip, a photo, another kit's render (`targetMedia`), as line work under
//   the View's push and crop; `engraveGround` the engraved ground alone; `scratchMaterial` bone lines cut into black on any
//   3D mesh in a Stage
// options: engraveMedia's `density` (lines per 100 px: 6 bold, 12 fine), `angle`, `reveal` (0..1, cut on as a wipe with the voice),
//   `accent` (a region in the accent), `color` (0 pure line, 0.3 a tinted print), `gamma`, `relief` (P(doom)'s
//   scratchboard: lines bent over the light, with `depth` and `light`), `vignette` (a medallion), `mask` and `maskLuma`
//   (the subject exposed for itself), `sharp` (a drawing or page kept crisp); engraveGround's `cell` (a plate's size),
//   `density`, `follow` (how much the picture's light sets each plate), `reveal`, `drift` (the field moving under a held
//   plate).
// params: { clip?: 'media/<frames dir>' or 'media/<picture>' (the still whose description shows the subject best,
//   whole and close: a photograph of the real thing, never a drawing, diagram, chart or screenshot with words in it,
//   whose lines and words the cut lines melt; a still before a clip: its depth map sets the subject whole in the
//   medallion on its own ground, where a clip is cut over its whole picture), ink?: 'light' (bone lines on the black plate, default) | 'dark' (ink lines
//   on bone paper), word?: string (the plate is cut on as it is said, over 3 s; default from the cut), focus?:
//   [x, y] (0..1 of the picture: the subject the medallion holds; set it on the subject when the picture holds
//   other things beside it (more than one thing stands in it): only the thing standing there is drawn, the rest is
//   ground; by default all its depth finds standing, else its most detailed part), spots?: { name: string (1-3 words, at most 18 characters: the part as the narration names it), at:
//   [x, y] (0..1 of the picture: that part's centre, where the picture shows it) }[] (0-3: only parts you can
//   place on the picture; none rings nothing), label?: string
//   (at most 6 words: a place, a name or a date), emphasis?: string[] (words of the label in the accent), fig?:
//   string (the plate's number, at most 10 characters: "Fig. 3"; none by default), labelAt?: 'top' | 'low',
//   parts?: (without a clip: the subject's 6-16 real parts in the print plate's vocabulary (circle,
//     ellipse, rect, arc, coil, pts with smooth and closed, repeat, around; x 0..100 across, y up), each label?:
//     string (1-3 words, at most 18 characters; only 3 labelled parts are ringed, the hero's first, the rest warned: a ring keys it), hero?: true (the one the line is about: lit brightest, keyed first); the
//     parts that hold others drawn as closed outlines, so what sits inside them stands a step higher) }
// The medallion is centred at y 1000 on 9:16 (at most y 430..1570; on another frame from under the label to above the
// picture's foot, and on a frame wider than tall as wide as the subject lies). Its two key moments: the plate half cut (1.5 s after
// its word) and fully cut and ringed (3.6 s after it). The label keeps out of the caption band (y 1366..1496):
// the factory captions the narration there.
import * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { FSPass, Layer2D } from '../engine/gl';
import { LineBatch } from '../engine/lines';
import { Footage, loadImage, lumaMap, toScreen, place, type Media, type View } from '../engine/media';
import { engraveMedia, engraveGround } from '../engine/engrave';
import { SAFE, READ_FOOT } from '../engine/spoken';
import { F, TYPE, font } from '../engine/type';
import { LIN, rgba } from '../engine/palette';
import { prog, ease, clamp, lerp, TAU } from '../engine/util';
import { W, H, K, REEL } from '../format';
import { capText, drawStatement, statementBox, keyWords, fitKeyWords, label, busiestBox, subjectBox, sparks, spark, inkPrim, bbox, expandRows, checkParts, type StatementStyle, type PrimIn } from '../engine/graphics';

type P2 = [number, number];
/** The medallion (px: under the label, down to above the picture's foot), how long the burin takes to cut it (s), and its lit band's pass (s) and height (share of the picture's). */
const PLATE_TOP = SAFE.top + 180 * K;
const PLATE: [number, number, number, number] = [40, PLATE_TOP, W - 80, Math.min(1140 * K, SAFE.bottom - (H * 180) / 1920 - PLATE_TOP)];
/** Its least height (a frame wider than tall: its least width), and a whole picture's height. */
const PLATE_MIN = Math.min(780 * K, PLATE[3]), PLATE_WHOLE = Math.min(820 * K, PLATE[3]);
const CUT = 3, PASS = 3.2, BAND = 0.02;
/** The scope's rings: how many, their radius (px), and when the first lands (s after the word) and each after it. */
/** How far the medallion pushes in over the scene. */
const PUSH = 1.18;
const RINGS = 3, RING_R = 46 * K, RING0 = 2, RING_STEP = 0.4;

/**
 * A picture too poor to engrave: its light flat (the 5th to 95th percentile of its luminance under 0.08 apart, or
 * under a third of its highlights: fog, a grey screenshot, a night shot with nothing lit), or, by its depth map, the
 * subject a speck in it (what stands up under 2.5% of the frame).
 */
function poor(m: Media, depth: Media | null): boolean {
  const map = lumaMap(m);
  if (map) {
    const v = [...map.l].sort((a, b) => a - b), lo = v[Math.floor(0.05 * (v.length - 1))]!, hi = v[Math.floor(0.95 * (v.length - 1))]!;
    if (hi - lo < 0.08 || hi - lo < 0.35 * hi) return true;
  }
  const dm = depth ? lumaMap(depth) : null;
  if (dm) { const sm = subjectMask(upright(dm.l, dm.w, dm.h), dm.w, dm.h); if (!sm || sm.share < 0.025) return true; }
  return false;
}

/**
 * A depth grid less each row's 8th-percentile depth: the ground plane and the sky fall to nothing and what stands up
 * out of them is left, so a floor nearing the frame's foot is never taken for the subject (a low percentile: a
 * subject that fills most of a row, a stone slab shot close, keeps its rows).
 */
function upright(d: ArrayLike<number>, w: number, h: number) {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = Array.from({ length: w }, (_, x) => d[y * w + x]!).sort((a, b) => a - b), base = row[Math.floor(0.08 * (w - 1))]!;
    for (let x = 0; x < w; x++) out[y * w + x] = Math.max(0, d[y * w + x]! - base);
  }
  return out;
}

/**
 * The subject's mask off an upright depth grid (1 where it stands up, 0 on the floor and sky: a soft step at a share of
 * its 95th percentile) and its box (0..1 of the picture, its 2nd to 98th percentiles), or null when nothing stands up.
 * With `at` (0..1 of the picture: the params' focus), only the thing standing there (the connected piece of the mask
 * nearest it), so a picture of several things keeps the one the line is about.
 */
function subjectMask(u: Float32Array, w: number, h: number, at?: P2) {
  const hi = [...u].sort((a, b) => a - b)[Math.floor(0.95 * (u.length - 1))]!;
  if (!(hi > 1e-3)) return null;
  const m = new Float32Array(w * h), xs: number[] = [], ys: number[] = [];
  for (let i = 0; i < w * h; i++) { const k = clamp((u[i]! - 0.28 * hi) / (0.27 * hi)); m[i] = k * k * (3 - 2 * k); }
  if (at) {
    // (the piece nearest the focus, flood-filled over the mask's soft edge too)
    let best = -1, bd = Infinity;
    for (let i = 0; i < w * h; i++) if (m[i]! > 0.5) { const d = Math.hypot(i % w - at[0] * w, Math.floor(i / w) - at[1] * h); if (d < bd) { bd = d; best = i; } }
    const keep = new Uint8Array(w * h), stack = best >= 0 ? [best] : [];
    while (stack.length) {
      const i = stack.pop()!;
      if (keep[i] || m[i]! <= 0.15) continue;
      keep[i] = 1;
      const x = i % w;
      if (x > 0) stack.push(i - 1);
      if (x < w - 1) stack.push(i + 1);
      if (i >= w) stack.push(i - w);
      if (i < w * (h - 1)) stack.push(i + w);
    }
    if (keep.reduce((a, v) => a + v, 0) >= 0.003 * w * h) for (let i = 0; i < w * h; i++) if (!keep[i]) m[i] = 0;
  }
  for (let i = 0; i < w * h; i++) if (m[i]! > 0.5) { xs.push(i % w); ys.push(Math.floor(i / w)); }
  const share = xs.length / (w * h);
  if (share < (at ? 0.003 : 0.02)) return null;
  xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
  const q = (v: number[], k: number) => v[Math.min(v.length - 1, Math.floor(k * v.length))]!;
  return { m, share, box: [q(xs, 0.02) / w, q(ys, 0.02) / h, (q(xs, 0.98) + 1) / w, (q(ys, 0.98) + 1) / h] as [number, number, number, number] };
}

/**
 * The subject drawn as the plate's relief when no picture of it is given: its parts (the print plate's vocabulary, x
 * 0..100 across, y up) raised out of the plate as the engraver's die would cut them, a picture lit from the upper
 * left (each closed part a lit face, darker toward its lower right, the hero brightest, its outline cut dark, a line
 * a raised rib) and the depth map they stand on (each closed part a raised step, rounded, the parts inside it
 * higher), so the scratchboard bends its lines over the subject itself. Its named parts are its spots, the hero's
 * first. Null when no part can be drawn.
 */
export function reliefOf(given: unknown[]): { pic: Media; depth: Media; spots: { name: string; at: P2 }[] } | null {
  const parts = expandRows(given.filter((g): g is PrimIn & { label?: string; hero?: boolean } => !!g && typeof g === 'object' && !Array.isArray(g)).slice(0, 16))
    .flatMap((g) => { const prim = inkPrim(g, [0, 0, 100, 120], [0, 1]); return prim ? [{ g, prim }] : []; });
  if (!parts.length) return null;
  const [x0, y0, x1, y1] = bbox(parts.flatMap((p) => p.prim.pts)), bw = Math.max(1, x1 - x0), bh = Math.max(1, y1 - y0);
  // (a picture of the drawing's shape, its long side 1400 px, a margin round it so the medallion's oval holds it whole)
  const k = 1400 / Math.max(bw, bh) / 1.3, cw = Math.round(bw * k * 1.3), ch = Math.round(bh * k * 1.3);
  const at = ([x, y]: P2): P2 => [(x - x0) * k + (cw - bw * k) / 2, ch - ((y - y0) * k + (ch - bh * k) / 2)];
  const canvas = () => { const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; return cv; };
  const path = (c: CanvasRenderingContext2D, pts: P2[], close: boolean) => { c.beginPath(); pts.forEach((q, i) => { const [x, y] = at(q); if (i) c.lineTo(x, y); else c.moveTo(x, y); }); if (close) c.closePath(); };
  const big = (p: { prim: { pts: P2[] } }) => { const b = bbox(p.prim.pts); return (b[2] - b[0]) * (b[3] - b[1]); };
  // (the biggest parts first, so a part inside another is cut over it)
  const order = [...parts].sort((a, b) => big(b) - big(a));
  const pic = canvas(), c = pic.getContext('2d')!;
  c.fillStyle = 'rgb(22,22,22)'; c.fillRect(0, 0, cw, ch);
  c.lineJoin = 'round'; c.lineCap = 'round';
  for (const { g, prim } of order) {
    const [ax, ay, bx2, by2] = bbox(prim.pts.map(at));
    if (prim.closed) {
      const lit = c.createLinearGradient(ax, ay, bx2, by2), hi = g.hero ? 250 : 205, lo = g.hero ? 150 : 95;
      lit.addColorStop(0, `rgb(${hi},${hi},${hi})`); lit.addColorStop(1, `rgb(${lo},${lo},${lo})`);
      c.fillStyle = lit; path(c, prim.pts, true); c.fill();
      c.strokeStyle = 'rgb(8,8,8)'; c.lineWidth = 7; c.stroke();
    } else {
      path(c, prim.pts, false);
      c.strokeStyle = 'rgb(8,8,8)'; c.lineWidth = 26; c.stroke();
      c.strokeStyle = g.hero ? 'rgb(245,245,245)' : 'rgb(200,200,200)'; c.lineWidth = 14; c.stroke();
    }
  }
  // the depth: each closed part a raised step, a part inside another a step higher, a line a rib, all rounded (in
  // levels the depth reader takes as standing: it reads the map's light linear, so the lowest step is already high)
  const inPoly = (poly: P2[], [x, y]: P2) => poly.reduce((n, a, j) => { const b = poly[(j + 1) % poly.length]!; return (a[1] > y) !== (b[1] > y) && x < a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]) ? !n : n; }, false);
  const level = (i: number) => { const b = bbox(order[i]!.prim.pts), m: P2 = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; return order.slice(0, i).filter((o) => o.prim.closed && inPoly(o.prim.pts, m)).length; };
  const flat = canvas(), d = flat.getContext('2d')!;
  d.fillStyle = '#000'; d.fillRect(0, 0, cw, ch); d.lineJoin = 'round'; d.lineCap = 'round';
  order.forEach(({ prim }, i) => {
    const v = Math.round(Math.min(255, 200 + 28 * level(i)));
    path(d, prim.pts, prim.closed);
    if (prim.closed) { d.fillStyle = `rgb(${v},${v},${v})`; d.fill(); } else { d.strokeStyle = `rgb(${v + 12},${v + 12},${v + 12})`; d.lineWidth = 30; d.stroke(); }
  });
  const dep = canvas(), dc = dep.getContext('2d')!;
  dc.filter = `blur(${Math.round(Math.max(cw, ch) / 90)}px)`; dc.drawImage(flat, 0, 0); dc.filter = 'none';
  const media = (cv: HTMLCanvasElement, name: string): Media => {
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.NoColorSpace; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
    return { tex, w: cw, h: ch, name };
  };
  const named = [...parts.filter((p) => p.g.hero), ...parts.filter((p) => !p.g.hero)].filter((p) => String(p.g.label ?? '').trim());
  // (only RINGS parts are keyed, the hero's first: the rest stay in the plate unringed, said out loud)
  if (named.length > RINGS) console.warn(`example-engrave: parts has ${named.length} labelled parts but only ${RINGS} are ringed, the hero's first: ${named.slice(RINGS).map((p) => `"${String(p.g.label).trim()}"`).slice(0, 4).join(', ')} stay unringed`);
  const spots = named.slice(0, RINGS).map((p) => {
    // (its ring on the part itself: a closed part's middle, a line's middle point)
    const b = bbox(p.prim.pts), q = at(p.prim.closed ? [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] : p.prim.pts[Math.floor(p.prim.pts.length / 2)]!);
    return { name: capText('example-engrave', 'parts[].label', String(p.g.label).trim(), 18), at: [q[0] / cw, q[1] / ch] as P2 };
  });
  return { pic: media(pic, 'drawn relief'), depth: media(dep, 'drawn relief depth'), spots };
}

export default class ExampleEngrave extends Scene {
  private clip: Footage | null = null;
  private still: Media | null = null;
  /** The still's depth map, when one lies beside it: the surface its lines are cut over. */
  private depth: Media | null = null;
  private text = new Layer2D();
  /** The burin's sparks and its hot head. */
  private fx = new LineBatch(6000, { blend: 'add' });
  /** The subject's mask (off the depth map), so what lies behind it falls to the plate. */
  private mask: THREE.DataTexture | null = null;
  private maskLuma = 0;
  /** The mask's grid (where a ring may land), and whether the picture is a drawing or a printed page. */
  private sm: { m: Float32Array; w: number; h: number } | null = null;
  private drawing = false;
  /** No thing found standing in the picture: the whole picture is the plate. */
  private whole = false;
  private dark = this.ctx.params.ink === 'dark';
  private bg = new FSPass(`uniform vec3 c; void main(){ fragColor = vec4(c, 1.0); }`, { c: { value: null } });
  private w = this.ctx.params.word ? this.ctx.lyrics.findWords(this.ctx.params.word).find((x) => x.start >= this.ctx.start - 0.5 && x.start < this.ctx.end) : undefined;
  private cut0 = this.w?.start ?? this.ctx.start + 0.2;
  private label = this.ctx.params.label ? keyWords(String(this.ctx.params.label), this.cut0 + 0.3) : null;
  private low = this.ctx.params.labelAt === 'low';
  /** What the medallion centres on, and the scope's spots (picture px), read from the picture's light once it is up. */
  private focus: P2 | null = null;
  private spots: P2[] = [];
  /** The parts the params name for the scope (at most RINGS), and the names of the spots kept. */
  private named = (Array.isArray(this.ctx.params.spots) ? this.ctx.params.spots : []).filter((s: { name?: unknown; at?: unknown }) => s && String(s.name ?? '').trim() && Array.isArray(s.at)).slice(0, RINGS)
    .map((s: { name: unknown; at: unknown[] }) => ({ name: capText('example-engrave', 'spots[].name', String(s.name).trim(), 18), at: [clamp(Number(s.at[0])), clamp(Number(s.at[1]))] as P2 }));
  private names: string[] = [];
  /** How far the medallion is pushed in before its push: enough that the subject the depth map finds fills it. */
  private zoom0 = 1;
  /** The medallion's rect: PLATE, or a wider oval round a wide subject (as P(doom)'s basilisk plate lies), centred where PLATE is. */
  private plate: [number, number, number, number] = PLATE;
  // (on 9:16 the caption reaches 20 px past the safe area's sides and sits 60 px under its top, Instagram's header over
  // the margin; another frame's plain margin is kept, with room for the plate number over it)
  private style: StatementStyle = {
    family: F.grotesk(125, 900), keyFamily: F.grotesk(125, 900), emphasisScale: 1, size: 72 * K, x: SAFE.left - (REEL ? 20 : 0), y: SAFE.top + 60 + (REEL ? 0 : 40 * K), maxWidth: SAFE.right - SAFE.left + (REEL ? 40 : 0),
    // (on its strip: light on the dark one over the black plate, dark on the light one over paper)
    mode: 'wipe', emphasis: (this.ctx.params.emphasis as string[] | undefined)?.map((x) => String(x)), on: this.dark ? 'bone' : 'ink', unsaid: 'hidden',
  };

  override async init() {
    const src = String(this.ctx.params.clip ?? '').trim(), drawn = Array.isArray(this.ctx.params.parts) ? reliefOf(this.ctx.params.parts as unknown[]) : null;
    // (no picture of the subject: its parts drawn as the plate's relief, named where the params name them)
    if (!src && Array.isArray(this.ctx.params.parts)) checkParts('example-engrave', this.ctx.params.parts);
    if (!src && drawn) {
      this.still = drawn.pic; this.depth = drawn.depth;
      if (!this.named.length) this.named = drawn.spots;
    } else if (/\.(jpe?g|png|webp)$/i.test(src)) {
      this.still = await loadImage(src);
      // (a picture with none is cut over its own light)
      this.depth = await loadImage(src.replace(/\.[^.]+$/, '.depth.png')).catch(() => null);
    }
    else {
      // (a clip's clearest frame, <clip>.still.jpg with its depth map, when one lies beside it: the subject is drawn
      // from that still as from a photo, whole and sharp, never cut over a moving blur)
      this.still = await loadImage(`${src}.still.jpg`).catch(() => null);
      if (this.still) this.depth = await loadImage(`${src}.still.depth.png`).catch(() => null);
      else this.clip = await Footage.load(src);
    }
    // (a still too poor to engrave gives way to the drawn relief when its parts are given)
    if (src && drawn && this.still && poor(this.still, this.depth)) {
      this.still.tex.dispose(); this.depth?.tex.dispose();
      this.still = drawn.pic; this.depth = drawn.depth;
      if (!this.named.length) this.named = drawn.spots;
    }
    if (this.label) {
      this.style.size = fitKeyWords(this.label, this.style, { lines: 2, min: 56 * K, max: 76 * K });
      // the low slot: the block's foot 40 px over the caption band
      if (this.low) { const [, y0, , y1] = statementBox(this.label, this.style); this.style.y = READ_FOOT - 40 - (y1 - y0); }
    }
  }
  override prepare(t: number) { return this.clip?.prepare(t - this.ctx.start); }
  override release() { this.clip?.release(); }

  /** The medallion's centre and the scope's spots, from the picture's own light (its most detailed part, and spots in it). */
  private read(m: Media) {
    const P = this.ctx.params, map = lumaMap(m), dm = this.depth ? lumaMap(this.depth) : null;
    // (a drawing or a printed page (mostly bare paper, its marks dark, few mid tones) is engraved whole and sharp: its
    // own lines are the subject, and no depth model finds a thing standing in it)
    if (map) {
      const v = [...map.l].sort((a, b) => a - b), hi = Math.max(1e-4, v[Math.floor(0.95 * (v.length - 1))]!), share = (f: (x: number) => boolean) => v.filter(f).length / v.length;
      this.drawing = share((x) => x > 0.55 * hi) > 0.6 && share((x) => x > 0.18 * hi && x < 0.45 * hi) < 0.15 && share((x) => x < 0.15 * hi) > 0.01;
    }
    if (Array.isArray(P.focus) && !(P.focus.length >= 2 && P.focus.slice(0, 2).every((v: unknown) => typeof v === 'number' && v >= 0 && v <= 1))) console.warn(`example-engrave: focus ${JSON.stringify(P.focus).slice(0, 40)} must be [x, y] in 0..1: it is clamped to the picture's edge`);
    const at: P2 | undefined = Array.isArray(P.focus) ? [clamp(Number(P.focus[0])), clamp(Number(P.focus[1]))] : undefined;
    // (the piece at the focus, unless it is a speck: then all that stands up)
    let sm = dm && !this.drawing ? subjectMask(upright(dm.l, dm.w, dm.h), dm.w, dm.h, at) : null;
    if (dm && !this.drawing && at && (!sm || sm.share < 0.03)) sm = subjectMask(upright(dm.l, dm.w, dm.h), dm.w, dm.h);
    // (a mask that runs off three sides of the picture or covers most of it found a floor, a wall or the frame's edge,
    // not a thing: the whole picture is engraved instead)
    if (sm) { const [x0, y0, x1, y1] = sm.box, off = [x0 < 0.03, y0 < 0.03, x1 > 0.97, y1 > 0.97].filter(Boolean).length; if (off >= 3 || (x1 - x0 > 0.7 && y1 - y0 < 0.45) || sm.share > 0.7) sm = null; }
    this.whole = !sm && !!dm && !this.drawing;
    // (the whole picture exposed for its own middle, where the medallion looks)
    if (this.whole && map) { const v = [...map.l].sort((a, b) => a - b); this.maskLuma = Math.max(0.01, v[Math.floor(v.length / 2)]!); }
    // (the whole picture is the subject: a mask of ones, so it is drawn full and lit, faded into the ground at its edges)
    if (this.whole) { this.mask = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat); this.mask.needsUpdate = true; }
    this.sm = sm && dm ? { m: sm.m, w: dm.w, h: dm.h } : null;
    if (sm && dm) {
      // (the grid's first row is the picture's top, a texture's its foot: the plate samples it as the picture, y up)
      const px = new Uint8Array(dm.w * dm.h * 4);
      sm.m.forEach((v, i) => { const j = ((dm.h - 1 - Math.floor(i / dm.w)) * dm.w + (i % dm.w)) * 4; px[j] = px[j + 1] = px[j + 2] = Math.round(255 * v); px[j + 3] = 255; });
      this.mask = new THREE.DataTexture(px, dm.w, dm.h, THREE.RGBAFormat);
      this.mask.magFilter = THREE.LinearFilter; this.mask.minFilter = THREE.LinearFilter; this.mask.needsUpdate = true;
      // (the picture's own light under the mask: the subject is exposed for itself)
      if (map) {
        let sum = 0, n = 0;
        for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
          const k = sm.m[Math.min(dm.h - 1, Math.floor((y / map.h) * dm.h)) * dm.w + Math.min(dm.w - 1, Math.floor((x / map.w) * dm.w))]!;
          if (k > 0.5) { sum += map.l[y * map.w + x]!; n++; }
        }
        if (n) this.maskLuma = Math.max(0.01, sum / n);
      }
    }
    const sb = this.whole ? null : this.drawing ? ([0, 0, 1, 1] as [number, number, number, number]) : sm?.box ?? (dm ? subjectBox(upright(dm.l, dm.w, dm.h), dm.w, dm.h) : null) ?? (map ? subjectBox(map.l, map.w, map.h) : null);
    // (with a mask the medallion centres on the piece it keeps; else on the params' focus)
    if (at && !sm && !this.drawing) this.focus = [m.w * at[0], m.h * at[1]];
    // (a whole picture fills a wide medallion, its middle (or the focus) in it, its edges past the rim)
    if (this.whole) { this.plate = [PLATE[0], PLATE[1] + (PLATE[3] - PLATE_WHOLE) / 2, PLATE[2], PLATE_WHOLE]; this.focus ??= [m.w / 2, m.h / 2]; this.zoom0 = 1; }
    if (sb) {
      // (the subject that stands out of the depth (else what stands out of the picture's light: a diagram's marks on its
      // ground) set whole inside the medallion's oval, clear of its fading rim even at the end of the push, so it reads
      // by its outline: pushed in when small, drawn back when it fills the picture (past the picture is bare plate))
      // (as tall as the subject stands at the frame's width; on a frame wider than tall, as wide as it lies at the frame's height)
      const [x0, y0, x1, y1] = sb;
      if (W > H) { const pw = clamp((PLATE[3] * (x1 - x0) * m.w) / ((y1 - y0) * m.h * 1.2), PLATE_MIN, PLATE[2]); this.plate = [(W - pw) / 2, PLATE[1], pw, PLATE[3]]; }
      else { const ph = clamp((PLATE[2] * (y1 - y0) * m.h * 1.2) / ((x1 - x0) * m.w), PLATE_MIN, PLATE[3]); this.plate = [PLATE[0], PLATE[1] + (PLATE[3] - ph) / 2, PLATE[2], ph]; }
      this.focus ??= [m.w * (x0 + x1) / 2, m.h * (y0 + y1) / 2];
      const span = place(m, { rect: this.plate }).span, a = ((x1 - x0) * m.w) / span[0], b = ((y1 - y0) * m.h) / span[1];
      // (its box's corners on the oval at the push's end: a subject seldom fills its box's corners)
      this.zoom0 = clamp(1 / PUSH / Math.hypot(a, b), 0.45, 3.5);
    } else if (this.focus) { /* (the params' own focus) */ } else if (map) { const [bx, by, bw, bh] = busiestBox(map.l, map.w, map.h, 0.5, 0.9, 0.5); this.focus = [m.w * (bx + bw / 2), m.h * (by + bh / 2)]; }
    else this.focus = [m.w / 2, m.h / 2];
    // (the spots inside the medallion all through its push, clear of the label over its top)
    const inside = (z: number, lim: number) => (sp: P2) => {
      const [x, y] = toScreen(m, { rect: this.plate, zoom: z * this.zoom0, focus: this.focus! }, sp), [px, py, pw, ph] = this.plate;
      return Math.hypot((x - px - pw / 2) / (pw / 2), (y - py - ph / 2) / (ph / 2)) < lim && y > py + ph * 0.2;
    };
    // (a ring marks a part the params name where they place it; an unnamed speck is never ringed)
    // (and only on what is drawn: with a mask, on the subject, never on the bare ground round it)
    const drawn = (q: P2) => !this.sm || this.sm.m[Math.min(this.sm.h - 1, Math.floor((q[1] / m.h) * this.sm.h)) * this.sm.w + Math.min(this.sm.w - 1, Math.floor((q[0] / m.w) * this.sm.w))]! > 0.5;
    const kept = this.named.map((n) => ({ name: n.name, at: [m.w * n.at[0], m.h * n.at[1]] as P2 })).filter((n) => {
      const ok = inside(1, 0.92)(n.at) && inside(PUSH, 0.92)(n.at) && drawn(n.at);
      if (!ok) console.warn(`example-engrave: spot '${String(n.name).slice(0, 30)}' falls outside the medallion or off the subject: its ring and label are left out`);
      return ok;
    });
    this.spots = kept.map((n) => n.at);
    this.names = kept.map((n) => n.name);
  }

  /**
   * Where the burin is at t (screen px) while it cuts, else null: on the line at the cut's front (engraveMedia's wipe,
   * across its lines at angle -0.42), running to and fro along it inside the medallion's rim.
   */
  private burin(t: number): { x: number; y: number } | null {
    const c = ease.inOutCubic(prog(t, this.cut0, this.cut0 + CUT));
    if (c <= 0.01 || c >= 0.99) return null;
    const ang = -0.42, [x, y, pw, ph] = this.plate, A = pw / 2, B = ph / 2, n: P2 = [Math.sin(ang), Math.cos(ang)], d: P2 = [Math.cos(ang), -Math.sin(ang)];
    const ext = 0.5 * (Math.abs(n[0]) * pw + Math.abs(n[1]) * ph), k = (c * 1.04 - 0.02 - 0.5) * 2 * ext, o: P2 = [n[0] * k, n[1] * k];
    // (the front's chord inside the rim: |o + d s| on the ellipse at 0.92)
    const qa = (d[0] / A) ** 2 + (d[1] / B) ** 2, qb = 2 * ((o[0] * d[0]) / A ** 2 + (o[1] * d[1]) / B ** 2), qc = (o[0] / A) ** 2 + (o[1] / B) ** 2 - 0.92 ** 2, disc = qb * qb - 4 * qa * qc;
    if (disc <= 0) return null;
    const s0 = (-qb - Math.sqrt(disc)) / (2 * qa), s1 = (-qb + Math.sqrt(disc)) / (2 * qa), s = lerp(s0, s1, 0.5 + 0.5 * Math.sin(t * TAU * 0.9));
    return { x: x + A + o[0] + d[0] * s, y: y + B + o[1] + d[1] * s };
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, m = this.still ?? this.clip!.at(f.lpt);
    if (!this.focus) this.read(m);
    this.bg.u.c!.value = this.dark ? LIN.bone : LIN.ink;
    this.bg.render(r, out);
    const cut = ease.inOutCubic(prog(f.t, this.cut0, this.cut0 + CUT)), ink = this.dark ? 'dark' : 'light';
    // the push in on the medallion over its whole span, the ground drifting the other way
    // (the push travels a third of the way toward the most detailed spot, so the plate's two moments are two views)
    const k = ease.inOutQuad(f.p), f0 = this.focus!, s0 = this.spots[0] ?? f0, focus: P2 = [lerp(f0[0], s0[0], 0.35 * k), lerp(f0[1], s0[1], 0.35 * k)];
    const plate: View = { rect: this.plate, zoom: this.zoom0 * (1 + (PUSH - 1) * k), focus };
    // the kit's own ground: P(doom)'s engraved plates, lit by the picture's broad light, drifting against the push
    // (the light swings from the upper left over to the upper right through the scene: the lit flanks and lips travel)
    const light = lerp(2.5, 1.1, ease.inOutQuad(f.p));
    engraveGround(r, out, m, this.opts('engraveGround', { zoom: 1.2, focus: f0, ink, reveal: cut, cell: 150, density: 12, opacity: 0.6, drift: [70 * k, -50 * k], light }));
    // once cut, the burin's lit band passes down the plate again and again
    const done = this.cut0 + CUT, pass = ((f.t - done) / PASS) % 1, band: [number, number, number, number] | undefined = f.t > done ? [0, m.h * lerp(-BAND, 1, pass), m.w, m.h * BAND] : undefined;
    engraveMedia(r, out, m, this.opts('engraveMedia', { ...plate, density: 15, angle: -0.42, ink, reveal: cut, accent: band, gamma: 0.9, grade: { contrast: 1.25 }, relief: 1.2, vignette: 1, depth: this.drawing ? undefined : this.depth ?? undefined, mask: this.mask ?? undefined, maskLuma: this.maskLuma, sharp: this.drawing, light }));

    if (this.text.stale(this.text.at(f))) {
      const tf = this.text.at(f), c = this.text.ctx, P = this.ctx.params;
      this.text.clear();
      // the medallion's raised rim, ruled round it as the burin starts
      const pk = ease.outCubic(prog(tf, this.cut0 - 0.2, this.cut0 + 0.5)), [x, y, pw, ph] = this.plate, cx = x + pw / 2, cy = y + ph / 2, a0 = -Math.PI / 2, a1 = a0 + Math.PI * 2 * pk;
      c.save();
      c.lineWidth = 16; c.strokeStyle = rgba(this.dark ? 'bone' : 'ink', 0.95);
      c.beginPath(); c.ellipse(cx, cy, pw / 2 + 6, ph / 2 + 6, 0, a0, a1); c.stroke();
      c.lineWidth = 2; c.strokeStyle = rgba(this.dark ? 'graphite' : 'bone', 0.55);
      c.beginPath(); c.ellipse(cx, cy, pw / 2 + 15, ph / 2 + 15, 0, a0, a1); c.stroke();
      // (the bevel's lit top edge)
      c.strokeStyle = rgba(this.dark ? 'ink' : 'bone', 0.35 * pk); c.lineWidth = 1.5;
      c.beginPath(); c.ellipse(cx, cy, pw / 2 - 4, ph / 2 - 4, 0, Math.PI * 1.05, Math.PI * 1.95); c.stroke();
      c.restore();
      if (this.label && tf >= this.label.start - 0.1) {
        // the caption on a dark strip across the frame, a rule under it, its plate number (when given) typed over it
        const [x0, y0, x1, y1] = statementBox(this.label, this.style), kk = ease.outExpo(prog(tf, this.label.start - 0.1, this.label.start + 0.25));
        c.fillStyle = rgba(this.dark ? 'bone' : 'ink', 0.86);
        c.fillRect(0, y0 - 22, W * kk, y1 - y0 + 40);
        c.fillStyle = rgba('signal', 0.95); c.fillRect(0, y1 + 16, Math.max(0, (x1 + 40) * kk), 3);
        drawStatement(c, this.label, tf, this.style);
        if (P.fig) label(c, String(P.fig).slice(0, 10), x0, y0 - 52 * K, tf, this.label.start - 0.1, { on: this.dark ? 'bone' : 'ink', size: 40 * K, accent: true });
      }
      // the scope: each named part ringed in a hairline circle as the cut ends, its key and name on a chip beside it
      // (each ring and its chip set clear of the ones before it: a chip that would land on another ring or chip goes to
      // the ring's other side, or under it, and a part with no clear place is left unringed)
      c.font = font(TYPE.label, 40 * K);
      const boxes: [number, number, number, number][] = [];
      const hit = (q: [number, number, number, number]) => boxes.some((o) => q[0] < o[2] && q[2] > o[0] && q[1] < o[3] && q[3] > o[1]);
      const keys = this.spots.flatMap((sp, i) => {
        const at = toScreen(m, plate, sp), ring: [number, number, number, number] = [at[0] - RING_R, at[1] - RING_R, at[0] + RING_R, at[1] + RING_R];
        if (hit(ring)) return [];
        const code = `${P.fig ? `${String(P.fig).replace(/^\D*/, '') || '1'}${'abc'[i]}  ` : ''}${this.names[i] ?? ''}`.trim(), tw = c.measureText(code).width + 20 * K;
        const sides: [number, number][] = at[0] > W / 2
          ? [[at[0] - RING_R - 18 * K - tw, at[1] + RING_R * 0.4 - 6 * K], [at[0] + RING_R + 8 * K - 10 * K, at[1] + RING_R * 0.4 - 6 * K], [at[0] - tw / 2, at[1] + RING_R + 10 * K]]
          : [[at[0] + RING_R + 8 * K - 10 * K, at[1] + RING_R * 0.4 - 6 * K], [at[0] - RING_R - 18 * K - tw, at[1] + RING_R * 0.4 - 6 * K], [at[0] - tw / 2, at[1] + RING_R + 10 * K]];
        boxes.push(ring);
        const chip = sides.map(([x, y]): [number, number, number, number] => [x, y, x + tw, y + 54 * K]).find((q) => q[0] > 30 && q[2] < W - 30 && !hit(q));
        if (!chip) { boxes.pop(); return []; }
        boxes.push(chip);
        return [{ i, at, code, chip }];
      });
      for (const { i, at, code, chip } of keys) {
        const t0 = this.cut0 + RING0 + i * RING_STEP, kr = ease.outCubic(prog(tf, t0, t0 + 0.35));
        if (kr <= 0) continue;
        const col = rgba('signal', 0.95);
        c.save();
        c.strokeStyle = col; c.lineWidth = 2;
        c.beginPath(); c.arc(at[0], at[1], RING_R * (0.6 + 0.4 * kr), a0, a0 + Math.PI * 2 * kr); c.stroke();
        c.fillStyle = col; c.beginPath(); c.arc(at[0], at[1], 4, 0, Math.PI * 2); c.fill();
        // (its key, as a treatise plate keys the parts its text names (1a, 1b, 1c), and the part's name, on its own chip
        // ruled in the accent, as P(doom)'s tags, so it reads over any art)
        c.font = font(TYPE.label, 40 * K); c.textBaseline = 'top'; c.textAlign = 'left';
        c.globalAlpha = kr; c.fillStyle = rgba(this.dark ? 'bone' : 'ink', 0.92); c.fillRect(chip[0], chip[1], chip[2] - chip[0], 54 * K);
        c.strokeStyle = col; c.lineWidth = 1.5; c.strokeRect(chip[0], chip[1], chip[2] - chip[0], 54 * K);
        c.fillStyle = rgba(this.dark ? 'ink' : 'bone', 0.95);
        c.fillText(code, chip[0] + 10 * K, chip[1] + 7 * K);
        c.restore();
      }
      this.text.upload();
    }
    this.ctx.comp.draw(r, this.text.texture, out);
    // the burin itself while it cuts: its hot head running along the line at the front, chips of the plate flying off it
    const fx = this.fx;
    fx.clear();
    const head = this.burin(f.t);
    if (head) {
      sparks(fx, f.t, (tb) => this.burin(tb), { rate: 150, intensity: 1, speed: 280, seed: 5, life: 0.38 });
      spark(fx, head.x, head.y, f.t, { scale: 1.25 });
    }
    fx.render(r, out);
    return { bloom: this.dark ? 0 : 0.35, bloomThreshold: 0.9 };
  }
  override dispose() { this.text.texture.dispose(); this.fx.dispose(); this.bg.dispose(); this.mask?.dispose(); this.still?.tex.dispose(); this.depth?.tex.dispose(); }
}
