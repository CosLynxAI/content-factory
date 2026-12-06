// Seven looks over a real picture, each one call (ENGINE.md 2.1 and 7): the picture's placement, crop and grade as
// drawMedia takes them (a View), the subject's cut-out from the lift gate as `mask` where the look needs one. Each look
// is built from its mechanism (a codec's broken blocks, a machine's detections, a flash burning the subject, a thermal
// head's dots, a scan beam bent by the light, an ordered dither, an overdriven phosphor), never laid on as a tint.
//
//   const photo = await loadImage('media/<still>.jpg', { canvas: true });       // in init(): the looks read its pixels
//   const cut = await loadImage('media/<still>.cut.png', { canvas: true });     // its subject (datamosh, flash, tracker)
//   const { post } = drawLook(r, out, photo, { look: 'datamosh', mask: cut, t: f.t, at: word });
//   return { ...post };                                                          // the post the look needs (dither: no grain)
// A clip works as a photo does: Footage.load(dir, { canvas: true }) and clip.at(ct) as the picture (the state a look
// reads off it, its damage map and detections, is made once a clip, from its first frame drawn), so does another
// kit's render (targetMedia(r, tex, { canvas: true })).
//
// Each look has a card (LOOKS): what it is, the numbers that make it, and the way it fails, which a judge holds a still to.
// lookCheck() measures what can be measured before a frame is drawn (block sizes, the clean share of a datamosh, the
// tracker's detections) and warns in the BROWSER LOG, as ParallaxShot.check does.
import * as THREE from 'three';
import { FSPass, Layer2D, W, H, setBlend } from './gl';
import { K } from '../format';
import { GRADE_GLSL, markDrawn, mediaCanvas, place, lumaMap, flowMove, type Media, type View, type Placement, type Matte, type Flow } from './media';
import type { PostOverrides } from './scene';
import { F, font } from './type';
import { rgba, LIN } from './palette';
import { clamp, hash, mulberry32, EASE, frameIdx } from './util';

export type LookName = 'datamosh' | 'tracker' | 'flash' | 'receipt' | 'crt' | 'dither' | 'phosphor';

/** Each look's card: what it is, and how it fails (a still showing its failure is held back by the judge). */
export const LOOKS: Record<LookName, { is: string; fails: string }> = {
  datamosh: { is: 'the subject smears out of itself in hard square blocks of 8-16 px along its motion, in straight runs of 30-300 px that end on a block edge; the rest of the frame stays clean', fails: 'the glitch spreads evenly over the frame or blurs: under two fifths of it clean, an RGB split or scan lines added' },
  tracker: { is: 'the picture as a machine sees it: the frame darkened about 80%, 15-40 imperfect 1 px boxes locking on in turn, node links, inset crops and tiny mono data labels', fails: 'it reads as a neat sci-fi HUD: glowing marks, words to read, perfect boxes on nothing' },
  flash: { is: 'the subject burnt past white into a soft halo, flat inside, a 1-2 px colour fringe on its edge; the scene keeps its own light', fails: 'the subject keeps its detail (a face survives), or the whole frame blows out with it' },
  receipt: { is: 'the picture burnt into a thermal till slip in coarse dots at a 3-5 px pitch between lines of shop text, the curled paper running off the frame', fails: 'a small receipt sitting in a scene, or the picture printed in smooth greys instead of dots' },
  crt: { is: 'the subject redrawn as thin scan lines bent up by its light (a Rutt-Etra scan), deep blue to cyan to a white core, glowing on absolute black, the glass bulging', fails: 'a tinted photo with scan lines laid over it: continuous tone between the lines, or lines so dense the shape or the type stops reading' },
  dither: { is: 'only two colours: the levels crushed, then every tone an ordered Bayer pattern of 2-4 px cells, hard edges stepped', fails: 'grey left in the transitions or dots of varying size; the mid-tones collapse to mush and faces or the subject vanish' },
  phosphor: { is: 'one hue only, overdriven magenta on absolute black, the screen\'s round dot matrix showing in the mid-tones, the highlights haloed, darker scan rows', fails: 'a dark grey ground instead of black, or the dot matrix smoothed away' },
};

export interface LookOpts {
  look: LookName;
  /** The film time (f.t). */
  t: number;
  /** When the look arrives (film time: its word; default 0). The datamosh's runs and the tracker's boxes build from it. */
  at?: number;
  /** The picture's placement, crop and grade, as drawMedia's (receipt: the printed block's rect on the paper). */
  view?: View;
  /** The subject's cut-out (the lift gate's <still>.cut.png, the picture's size), loaded with { canvas: true }. */
  mask?: Media | null;
  /**
   * On moving footage (drawLook(r, out, clip.at(ct), o)): the clip time and what the lift gate read of the clip.
   * `matte` (Matte.load: the clip's cut) is the subject frame by frame in place of `mask`: the flash burns each frame's
   * own subject, the tracker keeps it bright, the datamosh drags it. `flow` (loadFlow: --flow) carries the tracker's
   * boxes and the datamosh's runs with the picture's own motion from the look's first frame, never held where that
   * frame had them.
   */
  clip?: { ct: number; matte?: Matte; flow?: Flow };
  seed?: number;
  /** datamosh: the block (px, 8-16, default 12), the run's direction ('left' default), its length range (px, default 60-300) and the keyframe (film time) where it snaps clean. */
  block?: number;
  dir?: 'left' | 'right' | 'up' | 'down';
  run?: [number, number];
  keyframe?: number;
  /** tracker: how many boxes (15-40, default 28). */
  boxes?: number;
  /** receipt: the dot pitch (3-5 px); crt: the line pitch (3-6 px). */
  pitch?: number;
  /** dither, phosphor: the cell (2-4 px). */
  cell?: number;
  /** receipt: its text (default a plain till's), and how fast the paper feeds up (px a second, default 24). */
  receipt?: { title?: string; head?: string[]; items?: [string, string][]; total?: [string, string]; foot?: string };
  feed?: number;
  /** dither: its two colours (linear RGB; default the film's ink and bone: the channel's own pair, never a fixed black and white). */
  ink?: [number, number, number];
  paper?: [number, number, number];
}

// ---- pure parts (tests run them under bun) ----

/** The 8x8 Bayer threshold at cell (x, y), in (0, 1): 64 distinct levels, (k + 0.5) / 64. The shader's bayer8. @internal */
export function bayerAt(x: number, y: number): number {
  const b2 = (a: number, b: number) => { a = Math.floor(a); b = Math.floor(b); const v = (a * 0.5 + b * b * 0.75) % 1; return v < 0 ? v + 1 : v; };
  const b4 = (a: number, b: number) => b2(a * 0.5, b * 0.5) * 0.25 + b2(a, b);
  const b8 = (a: number, b: number) => b4(a * 0.5, b * 0.5) * 0.25 + b2(a, b);
  return b8(((x % 8) + 8) % 8, ((y % 8) + 8) % 8) + 0.5 / 64;
}

/** Linear light to display (sRGB) light, as the shaders' toSRGB. */
const display = (l: number) => (l <= 0.0031308 ? 12.92 * l : 1.055 * Math.pow(l, 1 / 2.4) - 0.055);

/**
 * The dither's levels from a picture's linear luminances: its darkest 25% to black and its lightest 15% to white, as
 * [lo, hi] in display light (the 25th and 85th percentiles), never closer than 0.1.
 * @internal
 */
export function ditherLevels(lumas: ArrayLike<number>): [number, number] {
  const v = Array.from(lumas, (l) => display(clamp(l))).sort((a, b) => a - b);
  if (!v.length) return [0.25, 0.85];
  const at = (k: number) => v[Math.min(v.length - 1, Math.floor(k * v.length))]!;
  const lo = at(0.25), hi = Math.max(lo + 0.1, at(0.85));
  return [lo, Math.min(1, hi)];
}

const DIRS = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] } as const;

/**
 * The datamosh's damage, block by block (`cols` x `rows` blocks of the frame, `subject(cx, cy)` the subject's mask at a
 * block, 0..1): a run of 30-300 px grown from the subject along `dir`, each block of it showing a subject block it
 * dragged along (a whole number of blocks back: straight runs that end on a block edge), a quarter of the subject's
 * own blocks smeared by one or two, floating blocks within 20% of the frame's width of it, and a colour decoupling on
 * under 10% of the damaged blocks. Returns the map (RGBA a block: the offset in blocks + 128, the flags: 1 damaged, 2
 * decoupled, 4 floating; and the share of its run where it appears, 0..255) and the share of the frame left clean.
 * @internal
 */
export function moshMap(subject: (cx: number, cy: number) => number, cols: number, rows: number, o: { block?: number; dir?: keyof typeof DIRS; run?: [number, number]; seed?: number } = {}) {
  const B = o.block ?? 12, [dx, dy] = DIRS[o.dir ?? 'left'], seed = o.seed ?? 7;
  const [r0, r1] = o.run ?? [60, 300];
  const data = new Uint8Array(cols * rows * 4);
  const subj = new Uint8Array(cols * rows);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) subj[y * cols + x] = subject(x, y) > 0.5 ? 1 : 0;
  const set = (x: number, y: number, ox: number, oy: number, flags: number, frac: number) => {
    const i = (y * cols + x) * 4;
    data[i] = 128 + ox; data[i + 1] = 128 + oy; data[i + 2] = flags; data[i + 3] = Math.round(clamp(frac) * 255);
  };
  // (lines along the run: rows for a sideways run, columns for an upward one; each walked the way the run grows)
  const horiz = dx !== 0, lines = horiz ? rows : cols, len = horiz ? cols : rows;
  const cell = (line: number, k: number): [number, number] => {
    const along = (horiz ? dx : dy) > 0 ? k : len - 1 - k;
    return horiz ? [along, line] : [line, along];
  };
  let damaged = 0;
  for (let line = 0; line < lines; line++) {
    let since = -1, segment = 0, runLen = 0;
    for (let k = 0; k < len; k++) {
      const [x, y] = cell(line, k);
      if (subj[y * cols + x]) {
        // (a run's length is shared by a band of 2-4 lines: the smear moves in chunks, as a codec's blocks do)
        if (since !== 0) { segment++; const band = Math.floor(line / (2 + Math.floor(hash(seed, segment) * 3))); runLen = Math.round((r0 + (r1 - r0) * hash(seed, band, segment)) / B); }
        since = 0;
        // (a quarter of the subject smears by a block or two, out of itself)
        const h = hash(seed + 1, x, y);
        if (h < 0.25) { const n = 1 + (h < 0.08 ? 1 : 0); set(x, y, -dx * n, -dy * n, 1, 0.3); damaged++; }
        continue;
      }
      if (since < 0) continue;
      since++;
      if (since > runLen) { since = -1; continue; }
      // (the block it drags: the subject's edge block, or one or two behind it)
      const back = since + 1 + Math.floor(hash(seed + 2, x, y) * 4);
      const flags = 1 | (hash(seed + 3, x, y) < 0.08 ? 2 : 0);
      set(x, y, -dx * back, -dy * back, flags, since / Math.max(1, runLen));
      damaged++;
    }
  }
  // floating blocks: copies of subject blocks set loose near it (within 20% of the frame's width)
  const own: number[] = [];
  for (let i = 0; i < cols * rows; i++) if (subj[i]) own.push(i);
  if (own.length) {
    let x0 = cols, x1 = 0, y0 = rows, y1 = 0;
    for (const i of own) { const x = i % cols, y = Math.floor(i / cols); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const reach = Math.round((0.2 * W) / B), rnd = mulberry32(seed + 4), n = Math.min(80, Math.ceil(own.length * 0.05) + 6);
    for (let j = 0; j < n; j++) {
      const x = clamp(Math.round(x0 - reach + rnd() * (x1 - x0 + 2 * reach)), 0, cols - 1), y = clamp(Math.round(y0 + rnd() * (y1 - y0)), 0, rows - 1);
      const i = (y * cols + x) * 4;
      if (subj[y * cols + x] || data[i + 2]) continue;
      const from = own[Math.floor(rnd() * own.length)]!;
      const ox = (from % cols) - x, oy = Math.floor(from / cols) - y;
      if (Math.abs(ox) > 120 || Math.abs(oy) > 120) continue;
      set(x, y, ox, oy, 1 | 4 | (rnd() < 0.1 ? 2 : 0), 0.2 + rnd() * 0.7);
      damaged++;
    }
  }
  return { data, clean: 1 - damaged / (cols * rows), damaged };
}

/** One detection of the tracker: its box (trackPoints: screen px; a look's state keeps it in the picture's px), how it is drawn, its label and whether it is on the subject. */
export interface Detection { box: [number, number, number, number]; kind: 'box' | 'corners' | 'double' | 'node'; label: string; subject: boolean; score: number }

/**
 * The tracker's detections on a light grid (`l`: w x h display light, a cell `cellPx` screen px; `m` the subject's
 * mask on the same grid or null): local contrast peaks, spaced, about two fifths on the subject when there is one,
 * the strongest first, `n` of them (15-40) as imperfect boxes of mixed sizes, each with a data label; then up to 24
 * weaker peaks as bare nodes (kind 'node') for the network.
 * @internal
 */
export function trackPoints(l: ArrayLike<number>, w: number, h: number, m: ArrayLike<number> | null, n: number, cellPx: number, seed = 5): Detection[] {
  // local contrast: the light against its 5x5 neighbourhood's mean
  const score = new Float32Array(w * h);
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    let s = 0, s2 = 0;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const v = l[(y + j) * w + x + i]!; s += v; s2 += v * v; }
    score[y * w + x] = Math.sqrt(Math.max(0, s2 / 25 - (s / 25) ** 2));
  }
  const peaks: { x: number; y: number; s: number; on: boolean }[] = [];
  for (let y = 3; y < h - 3; y++) for (let x = 3; x < w - 3; x++) {
    const s = score[y * w + x]!;
    if (s < 0.03) continue;
    let top = true;
    for (let j = -3; j <= 3 && top; j++) for (let i = -3; i <= 3; i++) if ((i || j) && score[(y + j) * w + x + i]! > s) { top = false; break; }
    if (top) peaks.push({ x, y, s: s * (0.75 + 0.5 * hash(seed, x, y)), on: !!m && m[y * w + x]! > 0.5 });
  }
  peaks.sort((a, b) => b.s - a.s);
  const want = clamp(Math.round(n), 15, 40), onShare = m ? 0.4 : 0;
  const picked: typeof peaks = [], far = (p: { x: number; y: number }, d: number) => picked.every((q) => Math.hypot(q.x - p.x, q.y - p.y) >= d);
  for (const on of [true, false]) {
    const quota = on ? Math.round(want * onShare) : want;
    for (const p of peaks) if (picked.length < quota && p.on === on && far(p, on ? 7 : 6)) picked.push(p);
  }
  for (const p of peaks) if (picked.length < want && far(p, 5)) picked.push(p);
  const boxes = picked.length;
  for (const p of peaks) if (picked.length < boxes + 24 && far(p, 4)) picked.push(p);
  const rnd = mulberry32(seed + 9);
  const hex = () => Math.floor(rnd() * 65535).toString(16).toUpperCase().padStart(4, '0');
  return picked.map((p, i) => {
    const size = i >= boxes ? 6 : (p.on ? 48 : 24) + rnd() * (p.on ? 110 : 80), aspect = 0.7 + rnd() * 0.7;
    const cx = (p.x + 0.5) * cellPx + (rnd() - 0.5) * size * 0.2, cy = (p.y + 0.5) * cellPx + (rnd() - 0.5) * size * 0.2;
    const r = rnd(), kind: Detection['kind'] = i >= boxes ? 'node' : r < 0.62 ? 'box' : r < 0.84 ? 'corners' : 'double';
    const labels = [`obj_${String(Math.floor(rnd() * 9000) + 1000)}`, `0x${hex()}`, `x${Math.round(cx)} y${Math.round(cy)}`, (0.5 + rnd() * 0.49).toFixed(2), `id ${hex()}`];
    return { box: [cx - (size * aspect) / 2, cy - size / aspect / 2, cx + (size * aspect) / 2, cy + size / aspect / 2], kind, label: labels[i % labels.length]!, subject: p.on, score: p.s };
  });
}

/** The numbers each look holds to, before a frame is drawn: its problems ([] when it holds), as the BROWSER LOG says them. @internal */
export function lookNumbers(o: LookOpts, measured: { clean?: number; boxes?: number } = {}): string[] {
  const bad: string[] = [], range = (name: string, v: number, a: number, b: number) => { if (!(v >= a && v <= b)) bad.push(`look ${o.look}: ${name} ${v} is outside ${a}-${b}`); };
  if (o.look === 'datamosh') {
    range('block (px)', o.block ?? 12, 8, 16);
    if (!o.mask && !o.clip?.matte) bad.push('look datamosh: no subject mask (the lift gate\'s cut, a clip\'s matte): the blocks have nothing to drag, so they would spray evenly');
    if (measured.clean !== undefined && measured.clean < 0.4) bad.push(`look datamosh: only ${Math.round(measured.clean * 100)}% of the frame is clean (at least 40%): shorter runs, or a smaller subject`);
  }
  if (o.look === 'tracker' && measured.boxes !== undefined) range('boxes', measured.boxes, 15, 40);
  if (o.look === 'flash' && !o.mask && !o.clip?.matte) bad.push('look flash: no subject mask (the lift gate\'s cut, a clip\'s matte): nothing to burn, so the whole frame would blow out');
  if (o.look === 'receipt') range('dot pitch (px)', o.pitch ?? 4, 3, 5);
  if (o.look === 'crt') range('line pitch (px)', o.pitch ?? 6, 3, 6);
  if (o.look === 'dither' || o.look === 'phosphor') range('cell (px)', o.cell ?? 3, 2, 4);
  return bad;
}

// ---- the passes ----

const HEADER = /* glsl */ `
uniform sampler2D tex, mask;
uniform bool hasMask;
uniform vec4 rect;
uniform vec2 center, span, srcSize, screen;
uniform float exposure, contrast, lift, saturation, tintAmt, opacity, time, seed;
uniform vec3 tint;
${GRADE_GLSL}
vec2 srcOf(vec2 px) { vec2 q = (px - rect.xy) / rect.zw; return center + (q - 0.5) * span; }
vec2 uvOf(vec2 s) { return clamp(vec2(s.x / srcSize.x, 1.0 - s.y / srcSize.y), 0.0, 1.0); }
vec3 picAt(vec2 s, float lod) { vec4 c = textureLod(tex, uvOf(s), lod); return gradeCol(toLinear(c.rgb / max(c.a, 1e-4)), exposure, contrast, lift, saturation, tint, tintAmt); }
vec3 pic(vec2 px) { return picAt(srcOf(px), 0.0); }
float subjAt(vec2 s, float lod) { return hasMask ? textureLod(mask, uvOf(s), lod).a : 0.0; }
float subj(vec2 px) { return subjAt(srcOf(px), 0.0); }
float shown(float l) { return toSRGB(vec3(clamp(l, 0.0, 1.0))).r; }
`;

const MAIN = /* glsl */ `
void main() {
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * screen;
  fragColor = vec4(look(px) * opacity, opacity);
}`;

/** Each look's own uniforms and its body: vec3 look(vec2 px), px the screen's logical px (y down). */
const BODIES: Record<LookName, { uniforms: Record<string, THREE.IUniform>; glsl: string }> = {
  datamosh: {
    uniforms: { moshMap: { value: null }, block: { value: 12 }, grow: { value: 0 } },
    glsl: /* glsl */ `
uniform sampler2D moshMap; uniform float block, grow;
vec3 look(vec2 px) {
  vec2 c = floor(px / block);
  vec4 e = texelFetch(moshMap, ivec2(c), 0) * 255.0;
  float flags = floor(e.b + 0.5), frac = e.a / 255.0;
  bool hit = mod(flags, 2.0) > 0.5 && frac <= grow;
  if (!hit) return pic(px);
  // the block it dragged, a whole number of blocks back, flattened toward its own mean as a codec's block is
  vec2 from = px + (floor(e.rg + 0.5) - 128.0) * block;
  vec3 col = mix(pic(from), picAt(srcOf((floor(from / block) + 0.5) * block), 3.0), 0.4);
  if (mod(floor(flags / 2.0), 2.0) > 0.5) {
    // the colour decoupled: its light kept, its chroma a pale green or magenta
    vec3 hue = hash12(c + seed) > 0.5 ? vec3(0.42, 1.0, 0.52) : vec3(1.0, 0.36, 0.92);
    col = luma(col) * hue / luma(hue);
  }
  return col;
}`,
  },
  tracker: {
    uniforms: {},
    glsl: /* glsl */ `
vec3 look(vec2 px) {
  vec2 s = srcOf(px);
  vec3 c = picAt(s, 0.0);
  float m = hasMask ? smoothstep(0.3, 0.7, subjAt(s, 1.0)) : 0.0;
  // the frame darkened about 80% and drained; the subject kept brighter, as the machine's attention
  return mix(vec3(luma(c)), c, mix(0.12, 0.55, m)) * mix(0.05, 0.55, m);
}`,
  },
  flash: {
    uniforms: { burn: { value: 1.9 }, base: { value: new THREE.Vector2() } },
    glsl: /* glsl */ `
uniform float burn; uniform vec2 base;
vec3 look(vec2 px) {
  vec2 s = srcOf(px);
  vec3 c = picAt(s, 0.0);
  // the shadows' cast: green-teal, under 10%
  c = mix(c, c * vec3(0.9, 1.05, 1.02), 1.0 - smoothstep(0.0, 0.2, luma(c)));
  float k = 1.0 / (rect.z / span.x);
  float m = smoothstep(0.25, 0.75, subjAt(s, 0.0));
  // the ground at its base lifted by the flash's spill (the subject's mask above it, blurred, within half its height)
  float spill = textureLod(mask, uvOf(s - vec2(0.0, base.y * 0.18)), 5.0).a * step(base.x, s.y + base.y * 0.5);
  c *= 1.0 + 0.55 * spill * (1.0 - m);
  // past white, flat inside: the halo is the post's bloom
  vec3 white = vec3(1.0, 0.985, 0.96) * burn;
  vec3 col = mix(c, white, m);
  // a 1-2 px fringe on its edge: cyan on one side, magenta on the other
  float ml = smoothstep(0.25, 0.75, subjAt(s - vec2(1.6 * k, 0.0), 0.0)), mr = smoothstep(0.25, 0.75, subjAt(s + vec2(1.6 * k, 0.0), 0.0));
  col += vec3(0.0, 0.7, 1.0) * sat(ml - m) * burn * 0.5 + vec3(1.0, 0.0, 0.8) * sat(mr - m) * burn * 0.5;
  return col;
}`,
  },
  receipt: {
    uniforms: { pitch: { value: 4 }, scroll: { value: 0 }, textTex: { value: null }, textH: { value: H }, levels: { value: new THREE.Vector2(0.15, 0.9) }, paperX: { value: new THREE.Vector2(70, W - 70) } },
    glsl: /* glsl */ `
uniform float pitch, scroll, textH; uniform sampler2D textTex; uniform vec2 levels, paperX;
vec3 look(vec2 sp) {
  vec2 px = sp + vec2(0.0, scroll);  // paper space: the paper feeds up
  // the paper: its edges wavering, curled (darker toward them), its tone drifting, its grain
  float wob = snoise(vec2(px.y * 0.0021, seed)) * 7.0;
  float x0 = paperX.x + wob, x1 = paperX.y - wob * 0.6;
  float on = smoothstep(x0 - 0.8, x0 + 0.8, sp.x) * (1.0 - smoothstep(x1 - 0.8, x1 + 0.8, sp.x));
  float u = (sp.x - x0) / (x1 - x0);
  float curl = 1.0 - 0.16 * pow(abs(u * 2.0 - 1.0), 3.0) - 0.05 * fbm(px * vec2(0.0012, 0.004), 3);
  vec3 paper = vec3(0.86, 0.845, 0.80) * curl * (1.0 + (hash12(floor(sp)) - 0.5) * 0.05);
  // the table under it, dark, with the paper's soft shadow
  float shade = 1.0 - 0.6 * smoothstep(40.0, 0.0, min(abs(sp.x - x0), abs(sp.x - x1)));
  vec3 ground = vec3(0.012, 0.012, 0.014) * shade;
  // the thermal head's fade: weak bands across the paper, and the ink's own unevenness
  float fade = 0.62 + 0.38 * smoothstep(-0.6, 0.4, snoise(vec2(px.y * 0.006, seed * 3.1))) * (0.85 + 0.15 * hash12(floor(px / pitch) + seed));
  vec3 ink = vec3(0.03, 0.026, 0.04);
  // the picture: one dot a cell, its radius the darkness (a clustered dot), only inside the block (and the subject's cut)
  vec2 c = floor(px / pitch), f = fract(px / pitch) - 0.5;
  vec2 q = (px - rect.xy) / rect.zw;
  float inBlock = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
  vec2 cs = srcOf((c + 0.5) * pitch);
  if (hasMask) inBlock *= step(0.5, subjAt(cs, 0.0));
  float d = sat((shown(luma(picAt(cs, 0.0))) - levels.x) / (levels.y - levels.x));
  float r = sqrt(1.0 - d) * 0.66;
  float dotInk = (1.0 - smoothstep(r - 0.1, r + 0.1, length(f))) * step(0.04, 1.0 - d) * inBlock;
  // the shop's text, set on the paper (a canvas in paper space), printed by the same head
  float text = texture(textTex, vec2(px.x / screen.x, 1.0 - px.y / textH)).a;
  float printed = max(dotInk, text) * fade;
  return mix(ground, mix(paper, ink, printed), on);
}`,
  },
  crt: {
    uniforms: { pitch: { value: 5 }, raise: { value: 26 } },
    glsl: /* glsl */ `
uniform float pitch, raise;
vec3 ramp(float d) {
  vec3 a = vec3(0.01, 0.03, 0.35), b = vec3(0.05, 0.75, 1.0), w = vec3(1.0);
  return d < 0.6 ? mix(a, b, d / 0.6) : mix(b, w, (d - 0.6) / 0.4);
}
// a band of rows torn sideways: 1-2 of them, drifting down the frame
float tearAt(float y) {
  float s = 0.0;
  for (int i = 0; i < 2; i++) {
    float cy = fract(hash11(seed + float(i) * 7.1) + time * (0.05 + 0.04 * float(i))) * screen.y, hh = 18.0 + 30.0 * hash11(seed + float(i) * 3.3);
    s += step(abs(y - cy), hh) * (14.0 + 26.0 * hash11(floor(time * 6.0) + float(i) + seed));
  }
  return s;
}
vec3 look(vec2 px) {
  vec3 col = vec3(0.0);
  float k0 = floor(px.y / pitch);
  for (int j = -1; j <= 12; j++) {
    float y0 = (k0 + float(j) + 0.5) * pitch;
    float sx = px.x - tearAt(y0);
    vec2 s = srcOf(vec2(sx, y0));
    float d = shown(luma(picAt(s, 1.0)));
    if (hasMask) d *= mix(0.3, 1.0, smoothstep(0.3, 0.7, subjAt(s, 1.0)));
    // a bright point lifts its line: the line bends over the form
    float yd = y0 - raise * d;
    float w = 0.3 + 0.5 * d;
    float on = 1.0 - smoothstep(w - 0.35, w + 0.35, abs(px.y - yd));
    // where it is dark the beam breaks into dots
    float duty = smoothstep(0.04, 0.5, d);
    on *= step(fract(sx / 7.0 + hash11(k0 + float(j) + seed)), duty);
    col = max(col, ramp(d) * on * (0.35 + 2.8 * d * d));
  }
  return col;
}`,
  },
  dither: {
    uniforms: { cell: { value: 3 }, levels: { value: new THREE.Vector2(0.25, 0.85) }, inkC: { value: new THREE.Vector3(0, 0, 0) }, paperC: { value: new THREE.Vector3(1, 1, 1) } },
    glsl: /* glsl */ `
uniform float cell; uniform vec2 levels; uniform vec3 inkC, paperC;
float bayer2(vec2 a) { a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
float bayer8(vec2 a) { return bayer4(0.5 * a) * 0.25 + bayer2(a); }
vec3 look(vec2 px) {
  vec2 c = floor(px / cell);
  float d = sat((shown(luma(pic((c + 0.5) * cell))) - levels.x) / (levels.y - levels.x));
  return d > bayer8(mod(c, 8.0)) + 0.5 / 64.0 ? paperC : inkC;
}`,
  },
  phosphor: {
    uniforms: { cell: { value: 3 }, levels: { value: new THREE.Vector2(0.1, 0.9) } },
    glsl: /* glsl */ `
uniform float cell; uniform vec2 levels;
vec3 look(vec2 px) {
  vec2 c = floor(px / cell), f = fract(px / cell) - 0.5, cc = (c + 0.5) * cell;
  float v = sat((shown(luma(pic(cc))) - levels.x) / (levels.y - levels.x));
  // the highlights smear down the tube a little
  float smear = 0.0;
  for (int i = 1; i <= 4; i++) smear = max(smear, sat((shown(luma(pic(cc - vec2(0.0, float(i) * cell)))) - levels.y * 0.85) / (1.0 - levels.y * 0.85)) * (1.0 - 0.2 * float(i)));
  v = max(pow(v, 2.2), smear * 0.45);
  // a round dot a cell, swelling a little with the beam
  float r = 0.3 + 0.16 * v;
  float spot = 1.0 - smoothstep(r - 0.12, r + 0.08, length(f));
  float row = mod(c.y, 3.0) < 0.5 ? 0.6 : 1.0;
  // overdriven: the brightest past 1 (the post's bloom haloes them) and whitening at the core
  float over = 1.0 + 2.2 * smoothstep(0.86, 1.0, v);
  vec3 hue = mix(vec3(1.0, 0.03, 0.3), vec3(1.0, 0.42, 0.75), smoothstep(0.85, 1.0, v));
  return hue * v * spot * row * over;
}`,
  },
};

const passes = new Map<LookName, FSPass>();
function passOf(look: LookName) {
  let p = passes.get(look);
  if (!p) {
    const b = BODIES[look];
    p = new FSPass(`${HEADER}\n${b.glsl}\n${MAIN}`, {
      tex: { value: null }, mask: { value: null }, hasMask: { value: false }, rect: { value: new THREE.Vector4() }, center: { value: new THREE.Vector2() }, span: { value: new THREE.Vector2() },
      srcSize: { value: new THREE.Vector2() }, screen: { value: new THREE.Vector2(W, H) }, exposure: { value: 1 }, contrast: { value: 1 }, lift: { value: 0 }, saturation: { value: 1 },
      tint: { value: new THREE.Vector3(1, 1, 1) }, tintAmt: { value: 0 }, opacity: { value: 1 }, time: { value: 0 }, seed: { value: 0 }, ...b.uniforms,
    }, { blending: THREE.CustomBlending, transparent: true });
    setBlend(p.mat, 'normal');
    passes.set(look, p);
  }
  return p;
}

// ---- what a look reads off its picture, once ----

/** The pixels of a picture loaded with { canvas: true }, once. */
const pixelsOf = (() => {
  const known = new WeakMap<Media, ImageData>();
  return (m: Media) => {
    let d = known.get(m);
    if (!d) { const cv = mediaCanvas(m); d = cv.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, cv.width, cv.height); known.set(m, d); }
    return d;
  };
})();

/** A picture's value at a source px (alpha for a mask, display light for a photo), nearest pixel; 0 off it. */
function valueAt(d: ImageData, sx: number, sy: number, alpha: boolean) {
  const x = Math.floor(sx), y = Math.floor(sy);
  if (x < 0 || y < 0 || x >= d.width || y >= d.height) return 0;
  const i = (y * d.width + x) * 4;
  return alpha ? d.data[i + 3]! / 255 : (0.2126 * d.data[i]! + 0.7152 * d.data[i + 1]! + 0.0722 * d.data[i + 2]!) / 255;
}

/** A source px's screen px under a placement. */
const screenOf = (p: Placement, sx: number, sy: number): [number, number] => [p.rect[0] + ((sx - p.center[0]) / p.span[0] + 0.5) * p.rect[2], p.rect[1] + ((sy - p.center[1]) / p.span[1] + 0.5) * p.rect[3]];

/** A screen px's source px under a placement. */
const sourceOf = (p: Placement, x: number, y: number): [number, number] => [p.center[0] + ((x - p.rect[0]) / p.rect[2] - 0.5) * p.span[0], p.center[1] + ((y - p.rect[1]) / p.rect[3] - 0.5) * p.span[1]];

interface State { key: string; map?: THREE.DataTexture; clean?: number; dets?: Detection[]; layer?: Layer2D; drawn?: boolean; levels?: [number, number]; warned?: boolean; ct0?: number; laid?: Uint8Array; movedTo?: number }

/** Whether source px (x, y) is inside a closed outline (even-odd). */
function inside(poly: [number, number][], x: number, y: number) {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!, [xj, yj] = poly[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) r = !r;
  }
  return r;
}

/**
 * The datamosh's damage map carried by the clip's motion to clip time ct: each block shows the block of the map laid
 * on the look's first frame whose content has moved onto it (whole blocks: the runs still end on a block edge).
 */
function carryMosh(s: State, fl: Flow, p: Placement, ct: number, B: number) {
  if (!s.map || !s.laid || s.ct0 === undefined || s.movedTo === ct) return;
  const cols = s.map.image.width, rows = s.map.image.height, out = s.map.image.data as Uint8Array;
  out.fill(0);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const [qx, qy] = screenOf(p, ...flowMove(fl, sourceOf(p, (x + 0.5) * B, (y + 0.5) * B), ct, s.ct0));
    const bx = Math.floor(qx / B), by = Math.floor(qy / B);
    if (bx < 0 || by < 0 || bx >= cols || by >= rows) continue;
    for (let c = 0; c < 4; c++) out[(y * cols + x) * 4 + c] = s.laid[(by * cols + bx) * 4 + c]!;
  }
  s.map.needsUpdate = true;
  s.movedTo = ct;
}
// (by the picture's name, not its object: a clip's frames are one picture, so its damage map and detections are made
// once a clip, never once a frame, and a map made for an old placement is freed when the next replaces it)
const states = new Map<string, Map<LookName, State>>();
function stateOf(m: Media, look: LookName, key: string): State {
  let all = states.get(m.name);
  if (!all) states.set(m.name, (all = new Map()));
  let s = all.get(look);
  if (!s || s.key !== key) {
    s?.map?.dispose();
    s = { key, layer: s?.layer, warned: s?.warned };
    all.set(look, s);
  }
  return s;
}

const placeKey = (p: Placement) => [...p.rect, ...p.center, ...p.span].map((v) => Math.round(v * 10)).join(',');

/** The post overrides each look needs (the scene returns them): what the look's mechanism needs of the frame. */
const POST: Record<LookName, PostOverrides> = {
  datamosh: { ca: 0 },
  tracker: { bloom: 0, halation: 0, ca: 0 },
  flash: { bloom: 0.75, bloomThreshold: 1.05, bloomKnee: 0.2, bloomRadius: 0.72, ca: 0 },
  receipt: { bloom: 0, halation: 0, ca: 0, vignette: 0.18 },
  crt: { bloom: 0.95, bloomThreshold: 0.9, bloomRadius: 0.6, grain: 0, ca: 0, distort: 0.12, vignette: 0.6 },
  dither: { grain: 0, ca: 0, bloom: 0, halation: 0, vignette: 0, tone: 0 },
  phosphor: { bloom: 0.8, bloomThreshold: 1.15, bloomKnee: 0.3, bloomRadius: 0.8, grain: 0, ca: 0, distort: 0.14, vignette: 0.6 },
};

/**
 * The look's problems for these options before a frame is drawn (lookNumbers, with the datamosh's clean share and the
 * tracker's detections measured for its view at t), each warned once in the BROWSER LOG; [] when it holds.
 * @internal
 */
export function lookCheck(m: Media, o: LookOpts): string[] {
  const p = place(m, o.view ?? {});
  const s = prepare(m, o, p);
  const bad = lookNumbers(o, { clean: s.clean, boxes: s.dets?.filter((d) => d.kind !== 'node').length });
  if (bad.length && !s.warned) { s.warned = true; for (const b of bad) console.warn(b); }
  return bad;
}

/** What a look reads off its picture for a placement (its damage map, its detections, its levels), made once. */
function prepare(m: Media, o: LookOpts, p: Placement): State {
  const seed = o.seed ?? 7;
  // (the tracker's detections are the picture's own, in its px, found once in the first frame's view: they ride a push)
  const s = stateOf(m, o.look, `${o.look === 'tracker' ? '' : placeKey(p)}|${o.block}|${o.dir}|${o.run}|${o.boxes}|${seed}|${o.mask?.name ?? ''}`);
  // (the subject at a source px on the look's first frame: the cut-out's alpha, or inside the clip's matte outline then)
  if (!s.map && !s.dets) s.ct0 = o.clip?.ct;
  const subject = () => {
    const mk = o.mask ? pixelsOf(o.mask) : null, outline = !mk && o.clip?.matte && s.ct0 !== undefined ? o.clip.matte.frame(s.ct0).outline : null;
    return mk ? (sx: number, sy: number) => valueAt(mk, sx * (mk.width / m.w), sy * (mk.height / m.h), true) : outline ? (sx: number, sy: number) => Number(inside(outline, sx, sy)) : null;
  };
  if (o.look === 'datamosh' && !s.map) {
    const B = o.block ?? 12, cols = Math.ceil(W / B), rows = Math.ceil(H / B);
    const at = subject(), r = moshMap((cx, cy) => (at ? at(...sourceOf(p, (cx + 0.5) * B, (cy + 0.5) * B)) : 0), cols, rows, { block: B, dir: o.dir, run: o.run, seed });
    const tex = new THREE.DataTexture(r.data.slice(), cols, rows, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.minFilter = tex.magFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    s.map = tex; s.clean = r.clean; s.laid = r.data;
  }
  if (o.look === 'tracker' && !s.dets) {
    const px = pixelsOf(m), cell = 8, w = Math.ceil(W / cell), h = Math.ceil(H / cell);
    const at = subject(), l = new Float32Array(w * h), mm = at ? new Float32Array(w * h) : null;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const [sx, sy] = sourceOf(p, (x + 0.5) * cell, (y + 0.5) * cell);
      l[y * w + x] = valueAt(px, sx * (px.width / m.w), sy * (px.height / m.h), false);
      if (mm && at) mm[y * w + x] = at(sx, sy);
    }
    s.dets = trackPoints(l, w, h, mm, o.boxes ?? 28, cell, seed).map((d) => {
      const [a, b] = [sourceOf(p, d.box[0], d.box[1]), sourceOf(p, d.box[2], d.box[3])];
      return { ...d, box: [a[0], a[1], b[0], b[1]] };
    });
  }
  if ((o.look === 'dither' || o.look === 'phosphor' || o.look === 'receipt') && !s.levels) {
    // (the levels of what is printed: the subject's own light when it is cut out)
    const g = lumaMap(m), mk = o.mask ? pixelsOf(o.mask) : null;
    const lit = g && mk ? Array.from(g.l).filter((_, i) => valueAt(mk, ((i % g.w) + 0.5) * (mk.width / g.w), (Math.floor(i / g.w) + 0.5) * (mk.height / g.h), true) > 0.5) : null;
    s.levels = g ? ditherLevels(lit && lit.length > 20 ? lit : g.l) : [0.25, 0.85];
  }
  return s;
}

/** The tracker's marks at film time t: each box locking on in turn from `at`, the network, some boxes lit, the inset crops, the labels. */
function drawTracker(c: CanvasRenderingContext2D, m: Media, found: Detection[], p: Placement, t: number, at: number, carry: (s: [number, number]) => [number, number]) {
  // (found in the picture's px on the look's first frame: carried by the clip's motion to now, placed as the view stands now)
  const dets = found.map((d) => {
    const [cx, cy] = carry([(d.box[0] + d.box[2]) / 2, (d.box[1] + d.box[3]) / 2]), hw = (d.box[2] - d.box[0]) / 2, hh = (d.box[3] - d.box[1]) / 2;
    const a = screenOf(p, cx - hw, cy - hh), b = screenOf(p, cx + hw, cy + hh);
    return { ...d, box: [a[0], a[1], b[0], b[1]] as Detection['box'] };
  });
  const white = 'rgba(255,255,255,0.94)', dim = 'rgba(255,255,255,0.42)', hot = rgba('signal', 0.98);
  const shown = dets.map((d, i) => ({ d, i, k: clamp((t - at - i * 0.04) / 0.22) })).filter((x) => x.k > 0);
  const snap = (v: number) => Math.round(v) + 0.5;
  const mid = (d: Detection): [number, number] => [(d.box[0] + d.box[2]) / 2, (d.box[1] + d.box[3]) / 2];
  const cv = mediaCanvas(m), k = cv.width / m.w;
  // a crop of the picture under a screen box, drawn into a screen box (lit grey, or inverted)
  const crop = (src: [number, number, number, number], dst: [number, number, number, number], filter: string) => {
    const [a, b] = [sourceOf(p, src[0], src[1]), sourceOf(p, src[2], src[3])];
    c.save(); c.filter = filter;
    c.drawImage(cv, a[0] * k, a[1] * k, (b[0] - a[0]) * k, (b[1] - a[1]) * k, dst[0], dst[1], dst[2] - dst[0], dst[3] - dst[1]);
    c.restore();
  };
  c.lineWidth = 1;
  // the network: every landed mark to its nearest one or two
  const landed = shown.filter((x) => x.k >= 1);
  c.strokeStyle = dim;
  c.beginPath();
  for (const a of landed) {
    const [ax, ay] = mid(a.d);
    const near = landed.filter((b) => b !== a).map((b) => ({ b, dd: Math.hypot(mid(b.d)[0] - ax, mid(b.d)[1] - ay) })).sort((x, y) => x.dd - y.dd).slice(0, 1 + (a.i % 2));
    for (const { b, dd } of near) if (b.i > a.i && dd < 420) { c.moveTo(snap(ax), snap(ay)); c.lineTo(snap(mid(b.d)[0]), snap(mid(b.d)[1])); }
  }
  c.stroke();
  c.font = font(F.mono(400), 12);
  c.textBaseline = 'bottom';
  const taken: [number, number, number, number][] = [];
  for (const { d, i, k: kk } of shown) {
    const [cx, cy] = mid(d);
    c.globalAlpha = kk < 1 ? (hash(i, frameIdx(t)) > 0.3 ? 1 : 0.35) : 1;
    if (d.kind === 'node') {
      c.fillStyle = white;
      c.fillRect(Math.round(cx) - 1, Math.round(cy) - 1, 3, 3);
      continue;
    }
    // (locking on: from 1.35x its size to its own, flickering as it settles)
    const grow = 1 + 0.35 * (1 - EASE.enter(kk));
    const hw = ((d.box[2] - d.box[0]) / 2) * grow, hh = ((d.box[3] - d.box[1]) / 2) * grow;
    const x0 = snap(cx - hw), y0 = snap(cy - hh), x1 = snap(cx + hw), y1 = snap(cy + hh);
    taken.push([x0, y0, x1, y1]);
    // (a few boxes show what they hold lit, two of them inverted: what the machine is looking at)
    if (kk >= 1 && i % 5 === 2) crop([x0, y0, x1, y1], [x0, y0, x1, y1], i % 2 ? 'grayscale(1) invert(1) contrast(1.2)' : 'grayscale(1) contrast(1.15) brightness(1.1)');
    c.strokeStyle = d.subject && i < 3 ? hot : white;
    c.fillStyle = c.strokeStyle;
    if (d.kind === 'corners') {
      const a = Math.min(14, hw * 0.5, hh * 0.5);
      c.beginPath();
      for (const [x, y, sx, sy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]] as const) { c.moveTo(x + sx * a, y); c.lineTo(x, y); c.lineTo(x, y + sy * a); }
      c.stroke();
    } else {
      c.strokeRect(x0, y0, x1 - x0, y1 - y0);
      if (d.kind === 'double') c.strokeRect(x0 + 5, y0 - 4, x1 - x0, y1 - y0);
    }
    if (kk >= 1) c.fillText(d.label, x0, y0 - 3);
  }
  c.globalAlpha = 1;
  // the inset crops: up to four of the subject's strongest detections, 2.2x, set where nothing else is, a leader to each
  const overlaps = (a: number[], b: number[]) => a[0]! < b[2]! + 8 && b[0]! < a[2]! + 8 && a[1]! < b[3]! + 8 && b[1]! < a[3]! + 8;
  const placed: number[][] = [];
  for (const { d } of landed.filter((x) => x.d.kind !== 'node').sort((a, b) => Number(b.d.subject) - Number(a.d.subject) || b.d.score - a.d.score)) {
    if (placed.length >= 4) break;
    const size = 136, [cx, cy] = mid(d), half = 46;
    const spots = [[cx + 120, cy - size - 90], [cx - 120 - size, cy - size - 90], [cx + 120, cy + 90], [cx - 120 - size, cy + 90], [cx - size / 2, cy - size - 170]];
    const at2 = spots.map(([x, y]) => [x!, y!, x! + size, y! + size]).find((r) => r[0]! >= 40 && r[2]! <= W - 40 && r[1]! >= 280 && r[3]! <= H - 300 && ![...taken, ...placed].some((q) => overlaps(r, q)));
    if (!at2) continue;
    placed.push(at2);
    crop([cx - half, cy - half, cx + half, cy + half], at2 as [number, number, number, number], 'grayscale(1) contrast(1.1)');
    c.strokeStyle = white; c.fillStyle = white;
    c.strokeRect(snap(at2[0]!), snap(at2[1]!), size, size);
    c.strokeRect(snap(cx - half), snap(cy - half), 2 * half, 2 * half);
    const ex = at2[0]! > cx ? at2[0]! : at2[2]!, ey = at2[1]! > cy ? at2[1]! : at2[3]!;
    c.beginPath(); c.moveTo(snap(cx + (ex > cx ? half : -half)), snap(cy + (ey > cy ? half : -half))); c.lineTo(snap(ex), snap(ey)); c.stroke();
    c.fillText(`x2.2  ${d.label}`, at2[0]!, at2[1]! - 3);
  }
}

/** The till slip's left and right edges (px): 940 px wide at a 1080 px short side, centred, never nearer the frame's sides than 70 px. @internal */
export function receiptPaper(): [number, number] {
  const half = Math.min(W / 2 - 70, 470 * K);
  return [W / 2 - half, W / 2 + half];
}

/** The till slip's text, set on a canvas in paper space (the receipt look's paper feeds up: the canvas is taller than the frame). */
function drawReceiptText(c: CanvasRenderingContext2D, block: [number, number, number, number], o: NonNullable<LookOpts['receipt']>, x0: number, x1: number) {
  const ink = '#000';
  const mono = (wt: number, px: number) => font(F.mono(wt), px);
  const L = x0 + 40, R = x1 - 40, mid = (L + R) / 2;
  c.fillStyle = ink;
  c.textBaseline = 'alphabetic';
  let y = block[1] - 40;
  const above = [...(o.head ?? ['12 HIGH STREET', 'OPEN 7 DAYS  07:00-23:00', '23/10/2026   09:41   TILL 3']).slice().reverse()];
  // (the head reads down to the picture: set it upward from the block's top)
  c.textAlign = 'center';
  c.font = mono(400, 30);
  for (const line of above) { c.fillText(line, mid, y); y -= 44; }
  c.font = mono(700, 74);
  c.fillText(o.title ?? 'CORNER SHOP', mid, y - 16);
  // a dashed rule over and under the picture
  const rule = (yy: number) => { c.save(); c.setLineDash([10, 8]); c.lineWidth = 3; c.strokeStyle = ink; c.beginPath(); c.moveTo(L, yy); c.lineTo(R, yy); c.stroke(); c.restore(); };
  rule(block[1] - 18);
  rule(block[1] + block[3] + 22);
  y = block[1] + block[3] + 78;
  c.font = mono(400, 32);
  for (const [item, price] of o.items ?? [['FLAT WHITE', '3.40'], ['CROISSANT', '2.80'], ['WATER 500ML', '1.10']]) {
    c.textAlign = 'left'; c.fillText(item, L, y);
    c.textAlign = 'right'; c.fillText(price, R, y);
    y += 46;
  }
  const total = o.total ?? ['TOTAL', '7.30'];
  rule(y - 20);
  y += 34;
  c.font = mono(700, 46);
  c.textAlign = 'left'; c.fillText(total[0], L, y);
  c.textAlign = 'right'; c.fillText(total[1], R, y);
  y += 64;
  c.font = mono(400, 32); c.textAlign = 'center';
  c.fillText('* * * * * * * * * * * * *', mid, y);
  y += 52;
  c.fillText(o.foot ?? 'THANK YOU', mid, y);
  // the barcode, running off the frame's foot
  y += 40;
  const rnd = mulberry32(11);
  for (let x = L + 20; x < R - 20;) { const w = 2 + Math.floor(rnd() * 3) * 2; if (rnd() > 0.35) c.fillRect(x, y, w, 150); x += w + 2 + Math.floor(rnd() * 2) * 2; }
}

/**
 * Draws a look of picture `m` into `out` (over what is there: it covers its view's rect, the whole frame by default) at
 * film time o.t. Returns the post overrides the look needs (the scene merges them into its own) and the placement.
 */
export function drawLook(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, m: Media, o: LookOpts): { post: PostOverrides; placement: Placement } {
  const v = o.view ?? {}, p = place(m, v), g = v.grade ?? {}, at = o.at ?? 0;
  markDrawn(m);
  const s = prepare(m, o, p);
  lookCheck(m, o);
  const pass = passOf(o.look), u = pass.u;
  u.tex!.value = m.tex;
  const ct = o.clip?.ct, matte = ct !== undefined ? o.clip?.matte : undefined;
  u.mask!.value = matte ? matte.at(ct!) : o.mask?.tex ?? null;
  u.hasMask!.value = !!(matte || o.mask);
  (u.rect!.value as THREE.Vector4).set(...p.rect);
  (u.center!.value as THREE.Vector2).set(...p.center);
  (u.span!.value as THREE.Vector2).set(...p.span);
  (u.srcSize!.value as THREE.Vector2).set(m.w, m.h);
  u.exposure!.value = g.exposure ?? 1;
  u.contrast!.value = g.contrast ?? 1;
  u.lift!.value = g.lift ?? 0;
  u.saturation!.value = g.sat ?? 1;
  (u.tint!.value as THREE.Vector3).set(...(g.tint ?? [1, 1, 1]));
  u.tintAmt!.value = g.tintAmt ?? 0;
  u.opacity!.value = v.opacity ?? 1;
  u.time!.value = o.t;
  u.seed!.value = o.seed ?? 7;
  if (o.look === 'datamosh') {
    if (o.clip?.flow) carryMosh(s, o.clip.flow, p, o.clip.ct, o.block ?? 12);
    u.moshMap!.value = s.map;
    u.block!.value = o.block ?? 12;
    // (the runs grow from the word over a second; a keyframe snaps the frame clean)
    u.grow!.value = o.keyframe !== undefined && o.t >= o.keyframe ? 0 : EASE.enter(clamp((o.t - at) / 1.1));
  }
  if (o.look === 'flash' && matte) {
    // (this frame's subject: its foot and height as the lift gate measured them, for the flash's spill on the ground)
    const b = matte.frame(ct!).box;
    (u.base!.value as THREE.Vector2).set(b ? b[1] + b[3] : m.h, Math.max(1, b ? b[3] : 1));
  } else if (o.look === 'flash' && o.mask) {
    // (the subject's foot and height on the source, for the flash's spill on the ground)
    const mk = pixelsOf(o.mask), k = m.h / mk.height;
    let y0 = mk.height, y1 = 0;
    for (let y = 0; y < mk.height; y += 4) for (let x = 0; x < mk.width; x += 4) if (mk.data[(y * mk.width + x) * 4 + 3]! > 128) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    (u.base!.value as THREE.Vector2).set(y1 * k, Math.max(1, (y1 - y0) * k));
  }
  if (o.look === 'receipt' || o.look === 'dither' || o.look === 'phosphor') (u.levels!.value as THREE.Vector2).set(...(s.levels ?? [0.25, 0.85]));
  if (o.look === 'receipt') {
    const extra = 600, [x0, x1] = receiptPaper();
    u.pitch!.value = o.pitch ?? 4;
    u.scroll!.value = Math.max(0, o.t - at) * (o.feed ?? 24);
    (u.paperX!.value as THREE.Vector2).set(x0, x1);
    // (set again for each placement: the layer is carried over from the last, but its text sits round the block's rect)
    if (!s.drawn) {
      s.layer ??= new Layer2D(W, H + extra);
      s.layer.clear();
      drawReceiptText(s.layer.ctx, p.rect, o.receipt ?? {}, x0, x1);
      s.layer.upload();
      s.drawn = true;
    }
    u.textTex!.value = s.layer!.texture;
    u.textH!.value = H + extra;
  }
  if (o.look === 'crt') { u.pitch!.value = o.pitch ?? 6; u.raise!.value = 1.5 * (o.pitch ?? 6) + 12; }
  if (o.look === 'dither') {
    u.cell!.value = o.cell ?? 3;
    (u.inkC!.value as THREE.Vector3).set(...(o.ink ?? LIN.ink));
    (u.paperC!.value as THREE.Vector3).set(...(o.paper ?? LIN.bone));
  }
  if (o.look === 'phosphor') u.cell!.value = o.cell ?? 3;
  pass.render(renderer, out);
  if (o.look === 'tracker' && s.dets) {
    s.layer ??= new Layer2D();
    if (s.layer.stale(s.layer.at({ t: o.t }))) {
      s.layer.clear();
      const fl = o.clip?.flow, from = s.ct0;
      drawTracker(s.layer.ctx, m, s.dets, p, o.t, at, (q) => (fl && from !== undefined ? flowMove(fl, q, from, o.clip!.ct) : q));
      s.layer.upload();
    }
    overlay(renderer, s.layer.texture, out);
  }
  return { post: POST[o.look], placement: p };
}

/** The tracker's marks over the frame (its own compositor: the marks are the look's, drawn with it). */
let comp: FSPass | null = null;
function overlay(r: THREE.WebGLRenderer, tex: THREE.Texture, out: THREE.WebGLRenderTarget) {
  comp ??= (() => {
    const p = new FSPass(`uniform sampler2D t; void main() { vec4 c = texture(t, vUv); fragColor = vec4(c.rgb * c.a, c.a); }`, { t: { value: null } }, { blending: THREE.CustomBlending, transparent: true });
    setBlend(p.mat, 'normal');
    return p;
  })();
  comp.u.t!.value = tex;
  comp.render(r, out);
}
