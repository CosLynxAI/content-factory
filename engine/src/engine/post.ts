// Global post-processing: the emission glow (the glow pass: what a layer or material emits) and the bloom of light past
// display white, halation, chromatic aberration, the tone curve, film grain, vignette, fades/flash. Operates on the
// composited HDR (linear) frame.
import * as THREE from 'three';
import { FSPass, makeRT, W, H, SCALE, PASSES, passTex } from './gl';
import { FPS } from '../format';
import { hexToLinear } from './util';
import { loadLut, lutDomain, type Lut } from './media';
import * as LOOK from '../look';

// (an alpha render's key passes, render.ts --alpha: no dither, so a flat key stays exactly 0 or 255 and the matte reads clear as 0)
const KEYED = typeof location !== 'undefined' && new URLSearchParams(location.search).has('key');
/** Grain and its dither share the exported frame clock, so shutter sub-samples cannot change the still's texture. @internal */
export const postFrameTime = (time: number) => Math.round(time * FPS) / FPS;

/**
 * The tone curves (linear HDR -> 0..1 linear) for what a Stage's lit materials drew (the `lit` pass masks it,
 * so 2D keeps its drawn hex): 'neutral' (default) Khronos PBR Neutral, identity below 0.76 so a brand's base colour
 * under neutral light reads true, highlights compressed toward white without a hue turn; 'agx' Troy Sobotka's AgX
 * (three's fit), a cinematic, filmic roll-off for a look that wants it. Both MIT/Apache, as three ships them.
 * @internal
 */
export const TONE_GLSL = /* glsl */ `
vec3 toneNeutral(vec3 c) {
  const float start = 0.76, desat = 0.15, d = 1.0 - start;
  float x = min(c.r, min(c.g, c.b));
  c -= x < 0.08 ? x - 6.25 * x * x : 0.04;
  float peak = max(c.r, max(c.g, c.b));
  if (peak < start) return c;
  float np = 1.0 - d * d / (peak + d - start);
  c *= np / peak;
  return mix(c, vec3(np), 1.0 - 1.0 / (desat * (peak - np) + 1.0));
}
vec3 agxContrast(vec3 x) { vec3 x2 = x * x, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232; }
vec3 toneAgx(vec3 c) {
  const mat3 toRec2020 = mat3(vec3(0.6274, 0.0691, 0.0164), vec3(0.3293, 0.9195, 0.0880), vec3(0.0433, 0.0113, 0.8956));
  const mat3 toSrgb = mat3(vec3(1.6605, -0.1246, -0.0182), vec3(-0.5876, 1.1329, -0.1006), vec3(-0.0728, -0.0083, 1.1187));
  const mat3 inset = mat3(vec3(0.856627153315983, 0.137318972929847, 0.11189821299995), vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903), vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859));
  const mat3 outset = mat3(vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826), vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294), vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405));
  c = inset * (toRec2020 * c);
  c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0);
  c = outset * agxContrast(c);
  return clamp(toSrgb * pow(max(c, 0.0), vec3(2.2)), 0.0, 1.0);
}
vec3 tone(vec3 c, float curve) { return curve > 0.5 ? toneAgx(c) : toneNeutral(max(c, 0.0)); }`;

/** The grade's linear part, shared by the shot's own (shot.ts) and the film's: white balance, contrast around mid grey, a split by display light. */
/**
 * Where a screen uv samples the frame for a zoom, a shake (px, x right, y down) and a roll (radians, clockwise on screen), the
 * frame turned about its centre in its own aspect: the final pass applies it to the frame, and the sub-frame accumulation to each
 * sub-frame (engine.ts), so a hit's jolt blurs along its direction as a camera's move does.
 * @internal
 */
export const FRAME_UV_GLSL = /* glsl */ `
vec2 frameUv(vec2 uv, float zoom, vec2 shake, float roll, vec2 res) {
  float asp = res.x / res.y;
  vec2 p = (uv - 0.5) * vec2(asp, 1.0);
  float c = cos(roll), s = sin(roll);
  p = mat2(c, s, -s, c) * p / zoom;
  return p / vec2(asp, 1.0) + 0.5 - vec2(shake.x, -shake.y) / res;
}
`;

const GRADE_LIN_GLSL = /* glsl */ `
vec3 gradeLin(vec3 col, vec3 wb, float contrast, vec3 lo, vec3 hi, float amt) {
  col *= wb;
  col = pow(max(col, 0.0) / 0.18, vec3(contrast)) * 0.18;
  // (the split by display light: the shadows toward one colour, the highlights toward the other)
  float w = smoothstep(0.12, 0.88, toSRGB(vec3(min(luma(col), 1.0))).r);
  return col * mix(vec3(1.0), mix(lo, hi, w), amt);
}`;

export interface PostParams {
  exposure: number;
  bloom: number;
  bloomThreshold: number; // linear luminance where bloom starts
  bloomKnee: number;
  bloomRadius: number; // 0..1 upsample spread
  glow: number; // the glow pass's strength (what layers and materials emit: a white-hot core, a saturated halo); 0 off
  streak: number; // an anamorphic streak through what emits (the glow pass blurred sideways only): 0 off, 0.3-1
  halation: number; // red-orange film halation around highlights
  ca: number; // chromatic aberration in px at the frame edge
  grain: number; // grain amplitude (sRGB units), 0 off (the default), ~0.01-0.04: a look choice, never a default
  grainSize: number; // a grain cell in logical px (default 2)
  grainMotion: 'held' | 'film'; // held: one pattern per entry, still while the entry holds, new on a cut (a plate's grain); film: new every frame, at most FILM_GRAIN_MAX
  grainSeed: number; // the entry's seed for the held pattern (the engine sets it)
  vignette: number; // 0..1
  fade: number; // fade to black 0..1
  flash: number; // additive bone-white flash 0..1+
  shake: [number, number]; // frame offset in px (screen: x right, y down)
  zoom: number; // frame zoom (1 = none), for punch-ins on hits
  roll: number; // frame roll in radians (clockwise on screen), for a hit's jolt (motion.ts kick)
  invert: number; // 0..1 invert (ink <-> bone), applied before grain
  saturation: number; // colour 0..1 (1 = as drawn, 0 = each pixel its own grey, its light kept): a drain or flood inside a 3D Stage
  twoTone: number; // impact frames (graphics/cel.ts impactAt): 0 off, 1 positive (light to bone, dark to ink), -1 negative, 2 the accent on ink
  twoToneAt: number; // the two-tone's threshold on the tone-mapped frame's display light (0..1)
  tone: number; // the tone curve's share over what a Stage's lit materials drew (the engine sets 1 for a Stage entry; 2D, photos and type are never tone-mapped)
  toneCurve: 'neutral' | 'agx'; // 'neutral' (default: a product's base colour reads true) or 'agx' (a filmic roll-off, a look choice)
  // The shot's grade and light (ENGINE.md 2.1; shot.ts builds them): each is skipped whole at its default, so a scene
  // that sets none renders exactly as before.
  temp: number; // white balance: + warmer (amber), - cooler (blue), about -1..1 (0 as drawn)
  tint: number; // + magenta, - green, about -1..1 (0 as drawn)
  contrast: number; // around mid grey, in linear light (1 as drawn; 1.15 punchier, 0.85 flatter)
  split: SplitTone | null; // the shadows and the highlights pulled toward two colours (a split tone)
  distort: number; // barrel at the frame's edges (a wide lens 0.04-0.1, a CRT's glass 0.1-0.2; 0 none): the corners past the glass go black
  key: KeyLight | null; // a motivated key over the finished frame: its source, falloff, key-to-fill ratio, colours and a rim
}

/** A split tone: `shadows` and `highlights` (linear RGB, any brightness: only their hue counts) mixed in by `amount` (0..1). */
export interface SplitTone { shadows: [number, number, number]; highlights: [number, number, number]; amount: number }

/**
 * A key light over the finished frame (2D: a drawn frame lit by nothing in particular gets a source). `at` is the source
 * in screen px (logical, y down; off the frame for a window or a sun); the light falls from it to the fill over `reach`
 * px (default the frame's diagonal), `soft` 0..1 how gradual the fall is (1 a soft window, 0.2 a hard pool), `ratio`
 * key to fill (2 calm, 4-8 tension: the fill is 1/ratio of the key), `warm` the key's temperature and `cool` the
 * fill's (-1..1, as `temp`), `gain` the key's own level (default 1.1), `rim` (0..1) a rim of the key's colour on the
 * edges that face it.
 */
export interface KeyLight { at: [number, number]; reach?: number; soft?: number; ratio?: number; warm?: number; cool?: number; gain?: number; rim?: number }

/**
 * The film's grade (src/look.ts GRADE): one look over every beat and every source, applied in the final pass after each
 * entry's own post (a scene adds to it, never replaces it). Temp and tint as the shot's (-1..1), contrast around mid grey,
 * saturation (1 as drawn), a split tone (hex shadows and highlights, `amount` 0..1), `black` and `white` the colours the
 * picture's black and white become (hex: the references' blue-black, a cream white), `lut` a .cube file under public/
 * ('media/grade.cube') mixed in by `lutMix`. Every field neutral at its default, so a film that sets none renders as drawn.
 */
export interface FilmGrade { temp: number; tint: number; contrast: number; saturation: number; split: { shadows: string; highlights: string; amount: number } | null; black: string | null; white: string | null; lut: string | null; lutMix: number }

// (a look.ts that dropped a key, or the whole GRADE, keeps the neutral value)
export const GRADE: FilmGrade = { temp: 0, tint: 0, contrast: 1, saturation: 1, split: null, black: null, white: null, lut: null, lutMix: 1, ...(LOOK as { GRADE?: Partial<FilmGrade> }).GRADE };

const HEX = /^#[0-9a-f]{6}$/i;
const srgb = (hex: string | null, d: number): [number, number, number] => (hex && HEX.test(hex) ? ([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]) : [d, d, d]);

/** White-balance gains (linear RGB, mean light kept) for a temperature and a tint, each about -1..1. @internal */
export function whiteBalance(temp = 0, tint = 0): [number, number, number] {
  const g: [number, number, number] = [Math.exp(0.22 * temp + 0.08 * tint), Math.exp(0.03 * temp - 0.16 * tint), Math.exp(-0.34 * temp + 0.08 * tint)];
  const l = 0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2];
  return [g[0] / l, g[1] / l, g[2] / l];
}

/** A colour (linear RGB) at luminance 1: its hue and saturation only. */
const unitLight = (c: [number, number, number]): [number, number, number] => {
  const l = Math.max(1e-4, 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]);
  return [c[0] / l, c[1] / l, c[2] / l];
};

/** Film grain stays under this: per-frame grain at CRF 18 costs 20 times the bitrate of a held one and smears to mottle. @internal */
export const FILM_GRAIN_MAX = 0.02;

/**
 * The lens look (a long, soft 3D film camera: vignette, chromatic fringe, halation, a little barrel), a named preset a
 * shot asks for (`{ post: LENS_LOOK }` on its timeline entry, or `return { ...LENS_LOOK }` from a scene): never a default.
 * (shot.ts's LENS is the camera's lens table: focal length and depth.)
 */
export const LENS_LOOK: Partial<PostParams> = { vignette: 0.35, ca: 1.2, halation: 0.12, distort: 0.03 };

// Neutral: a brand, UI or paper frame keeps its drawn colours (white stays white, no vignette, fringe or grain). A Stage
// entry gets the tone curve from the engine (on its lit surfaces only); a look asks for the rest (LENS_LOOK, grain). (Only what emits glows: a layer's
// or a material's emission in the glow pass, never the frame by its brightness, so bone type and the accent stay crisp;
// the bloom takes only light past display white, a lit core or a 3D highlight.)
/** @internal */
export const DEFAULT_POST: PostParams = {
  exposure: 1,
  bloom: 0.55,
  bloomThreshold: 1.0,
  bloomKnee: 0.25,
  bloomRadius: 0.75,
  glow: 1,
  streak: 0,
  halation: 0,
  ca: 0,
  grain: 0,
  grainSize: 2,
  grainMotion: 'held',
  grainSeed: 0,
  vignette: 0,
  fade: 0,
  flash: 0,
  shake: [0, 0],
  zoom: 1,
  roll: 0,
  invert: 0,
  saturation: 1,
  twoTone: 0,
  twoToneAt: 0.5,
  tone: 0,
  toneCurve: 'neutral',
  temp: 0,
  tint: 0,
  contrast: 1,
  split: null,
  distort: 0,
  key: null,
};

const MIPS = 7;
// (the glow's radii: 6 levels from half size, each twice the last's, about 4 to 130 logical px; `GLOW_FAR` each wider
// radius's weight against the one inside it, so the sum falls off like an exponential and the halo still reaches wide)
const GLOW_MIPS = 6, GLOW_FAR = 0.92, GLOW_NORM = (1 - GLOW_FAR) / (1 - GLOW_FAR ** GLOW_MIPS);

export class Post {
  private prefilter: FSPass;
  private down: FSPass;
  private up: FSPass;
  private final: FSPass;
  private mips: THREE.WebGLRenderTarget[] = [];
  private ups: THREE.WebGLRenderTarget[] = [];
  private gmips: THREE.WebGLRenderTarget[] = [];
  private gups: THREE.WebGLRenderTarget[] = [];
  private streaks: THREE.WebGLRenderTarget[] = [];
  private hblur: FSPass;
  private lut: Lut | null = null;

  /** Reads the film's LUT (GRADE.lut), if it names one: once, before the first frame. */
  async loadGrade() { if (GRADE.lut) this.lut = await loadLut(GRADE.lut); }

  /** The film's grade into the final pass (GRADE never changes in a render): off whole at its defaults. */
  private setGrade(f: Record<string, THREE.IUniform>, graded: boolean) {
    const g = GRADE, split = g.split && g.split.amount > 0 && HEX.test(g.split.shadows) && HEX.test(g.split.highlights) ? g.split : null;
    const black = srgb(g.black, 0), white = srgb(g.white, 1);
    f.filmOn!.value = graded && (g.temp !== 0 || g.tint !== 0 || g.contrast !== 1 || g.saturation !== 1 || !!split || black.some((v) => v !== 0) || white.some((v) => v !== 1) || !!this.lut);
    (f.fgWb!.value as THREE.Vector3).set(...whiteBalance(g.temp, g.tint));
    f.fgContrast!.value = g.contrast;
    f.fgSat!.value = g.saturation;
    f.fgSplit!.value = split ? Math.min(1, split.amount) : 0;
    (f.fgLo!.value as THREE.Vector3).set(...(split ? unitLight(hexToLinear(split.shadows)) : ([1, 1, 1] as [number, number, number])));
    (f.fgHi!.value as THREE.Vector3).set(...(split ? unitLight(hexToLinear(split.highlights)) : ([1, 1, 1] as [number, number, number])));
    (f.fgBlack!.value as THREE.Vector3).set(...black);
    (f.fgWhite!.value as THREE.Vector3).set(...white);
    f.lut!.value = this.lut?.tex ?? null;
    f.lutSize!.value = this.lut?.size ?? 2;
    const dom = lutDomain(this.lut);
    (f.lutLo!.value as THREE.Vector3).set(...dom.lo);
    (f.lutSpan!.value as THREE.Vector3).set(...dom.span);
    f.fgLutMix!.value = this.lut ? Math.min(1, Math.max(0, g.lutMix)) : 0;
  }

  constructor() {
    // the bloom pyramid stays at the logical resolution at every output scale (same radii, same look)
    let w = W >> 1, h = H >> 1;
    for (let i = 0; i < MIPS; i++) {
      this.mips.push(makeRT(Math.max(2, w), Math.max(2, h), { depthBuffer: false, pxScale: 1 }));
      this.ups.push(makeRT(Math.max(2, w), Math.max(2, h), { depthBuffer: false, pxScale: 1 }));
      w >>= 1; h >>= 1;
    }
    // the glow's own pyramid (made on the first frame something emits) and its sideways streak at a quarter size
    w = W >> 1; h = H >> 1;
    for (let i = 0; i < GLOW_MIPS; i++, w >>= 1, h >>= 1) for (const a of [this.gmips, this.gups]) a.push(makeRT(Math.max(2, w), Math.max(2, h), { depthBuffer: false, pxScale: 1 }));
    for (let i = 0; i < 2; i++) this.streaks.push(makeRT(W >> 2, H >> 2, { depthBuffer: false, pxScale: 1 }));
    this.hblur = new FSPass(/* glsl */ `
      uniform sampler2D src; uniform vec2 texel; uniform float stepPx;
      void main() {
        // 9 taps along x only, falling off exponentially: three passes at steps 1, 4 and 16 reach about half the frame
        vec3 s = vec3(0.0); float n = 0.0;
        for (int i = -4; i <= 4; i++) { float w = exp(-abs(float(i)) * 0.45); s += texture(src, vUv + vec2(texel.x * stepPx * float(i), 0.0)).rgb * w; n += w; }
        fragColor = vec4(s / n, 1.0);
      }`, { src: { value: null }, texel: { value: new THREE.Vector2() }, stepPx: { value: 1 } });
    this.prefilter = new FSPass(/* glsl */ `
      uniform sampler2D src; uniform vec2 texel; uniform float threshold, knee, gain;
      void main() {
        // 4-tap box downsample + soft threshold on luminance
        vec3 c = vec3(0.0);
${SCALE === 1 ? `        c += texture(src, vUv + texel * vec2(-1, -1)).rgb; c += texture(src, vUv + texel * vec2(1, -1)).rgb;
        c += texture(src, vUv + texel * vec2(-1, 1)).rgb;  c += texture(src, vUv + texel * vec2(1, 1)).rgb;
        c *= 0.25 * gain;` : `        // output scale > 1: the same 4x4-logical-px box from a SCALE x larger source, as 2x2-texel bilinear taps
        const int N = ${SCALE * 2};
        for (int j = 0; j < N; j++) for (int i = 0; i < N; i++)
          c += texture(src, vUv + texel * (vec2(float(i), float(j)) * 2.0 - float(N - 1)) / PX_SCALE).rgb;
        c *= gain / float(N * N);`}
        c = min(c, vec3(40.0));
        float l = max(c.r, max(c.g, c.b));
        float rq = clamp(l - threshold + knee, 0.0, 2.0 * knee);
        rq = rq * rq / (4.0 * knee + 1e-5);
        float w = max(rq, l - threshold) / max(l, 1e-5);
        fragColor = vec4(c * w, 1.0);
      }`, { src: { value: null }, texel: { value: new THREE.Vector2() }, threshold: { value: 1 }, knee: { value: 0.5 }, gain: { value: 1 } });
    this.down = new FSPass(/* glsl */ `
      uniform sampler2D src; uniform vec2 texel;
      void main() {
        // 13-tap downsample (Jimenez 2014)
        vec3 a = texture(src, vUv + texel * vec2(-2, -2)).rgb, b = texture(src, vUv + texel * vec2(0, -2)).rgb, c = texture(src, vUv + texel * vec2(2, -2)).rgb;
        vec3 d = texture(src, vUv + texel * vec2(-1, -1)).rgb, e = texture(src, vUv + texel * vec2(1, -1)).rgb;
        vec3 f = texture(src, vUv + texel * vec2(-2, 0)).rgb, g = texture(src, vUv).rgb, h = texture(src, vUv + texel * vec2(2, 0)).rgb;
        vec3 i = texture(src, vUv + texel * vec2(-1, 1)).rgb, j = texture(src, vUv + texel * vec2(1, 1)).rgb;
        vec3 k = texture(src, vUv + texel * vec2(-2, 2)).rgb, l = texture(src, vUv + texel * vec2(0, 2)).rgb, m = texture(src, vUv + texel * vec2(2, 2)).rgb;
        vec3 o = (d + e + i + j) * 0.125 + (a + b + g + f) * 0.03125 + (b + c + h + g) * 0.03125 + (f + g + l + k) * 0.03125 + (g + h + m + l) * 0.03125;
        fragColor = vec4(o, 1.0);
      }`, { src: { value: null }, texel: { value: new THREE.Vector2() } });
    this.up = new FSPass(/* glsl */ `
      uniform sampler2D src; uniform sampler2D prev; uniform vec2 texel; uniform float radius, far;
      void main() {
        // 9-tap tent upsample of the smaller level, added to this level
        vec2 o = texel * radius;
        vec3 s = texture(src, vUv - o).rgb + 2.0 * texture(src, vUv + vec2(0, -o.y)).rgb + texture(src, vUv + vec2(o.x, -o.y)).rgb
          + 2.0 * texture(src, vUv + vec2(-o.x, 0)).rgb + 4.0 * texture(src, vUv).rgb + 2.0 * texture(src, vUv + vec2(o.x, 0)).rgb
          + texture(src, vUv + vec2(-o.x, o.y)).rgb + 2.0 * texture(src, vUv + vec2(0, o.y)).rgb + texture(src, vUv + o).rgb;
        fragColor = vec4(texture(prev, vUv).rgb + far * s / 16.0, 1.0);
      }`, { src: { value: null }, prev: { value: null }, texel: { value: new THREE.Vector2() }, radius: { value: 1 }, far: { value: 1 } });
    this.final = new FSPass(/* glsl */ `
      uniform sampler2D src; uniform sampler2D bloomTex; uniform sampler2D haloTex; uniform sampler2D glowTex, glowHalo, streakTex;
      uniform float glowOn, glowAmt, glowDiv, streakAmt;
      uniform float exposure, bloom, halation, ca, grain, vignette, fade, flash, time, zoom, roll, invert, saturation, twoTone, twoToneAt, toneAmt, toneCurve, litDiv;
      uniform sampler2D litTex;
      uniform vec2 shake; uniform vec2 res;
      uniform bool gradeOn, keyOn, filmOn; uniform vec3 wb, splitLo, splitHi, keyCol, fillCol; uniform vec2 keyAt;
      uniform float contrastAmt, splitAmt, distort, keyReach, keySoft, keyFill, keyGain, rimAmt;
      uniform float grainSize, grainFilm, grainSeed;
      uniform vec3 fgWb, fgLo, fgHi, fgBlack, fgWhite; uniform float fgContrast, fgSplit, fgSat, fgLutMix, lutSize; uniform vec3 lutLo, lutSpan;
      precision highp sampler3D;
      uniform sampler3D lut;
      ${TONE_GLSL}
      ${GRADE_LIN_GLSL}
      ${FRAME_UV_GLSL}
      // the frame's light at a screen px (logical, y down), compressed to 0..1: what the rim reads its edges from
      float litAt(vec2 p) { float l = luma(texture(src, vec2(p.x / res.x, 1.0 - p.y / res.y)).rgb); return l / (l + 0.25); }
      void main() {
        vec2 uv = frameUv(vUv, zoom, shake, roll, res);
        float glass = 1.0;
        if (distort != 0.0) {
          // barrel: the picture bulges, the middles of the edges farthest from the centre kept on the frame (a
          // portrait frame's top and foot, a landscape one's sides), the corners past the glass black
          vec2 d = (uv - 0.5) * vec2(res.x / res.y, 1.0);
          uv = 0.5 + (uv - 0.5) * (1.0 + distort * dot(d, d)) / (1.0 + distort * 0.25 * max(1.0, res.x * res.x / (res.y * res.y)));
          vec2 e = min(uv, 1.0 - uv) * res;
          glass = sat(min(e.x, e.y) + 0.5);
        }
        vec2 dc = uv - 0.5;
        float r2 = dot(dc * vec2(res.x / res.y, 1.0), dc * vec2(res.x / res.y, 1.0));
        vec2 off = dc * r2 * ca / res.x * 4.0;
        vec3 col;
        col.r = texture(src, uv + off).r;
        col.g = texture(src, uv).g;
        col.b = texture(src, uv - off).b;
        vec3 bl = texture(bloomTex, uv).rgb;
        vec3 ha = texture(haloTex, uv).rgb;
        col += bl * bloom;
        col += vec3(1.0, 0.18, 0.04) * luma(ha) * halation;
        if (glowOn > 0.5) {
          // the glow pass: a core that burns white where it is brightest, a halo summed over 6 radii whose tint
          // saturates as it falls off (neon: a white core, a saturated tint, a wide halo), and the streak
          vec3 g0 = texture(glowTex, uv).rgb * glowDiv;
          float m = max(g0.r, max(g0.g, g0.b));
          vec3 core = mix(g0, vec3(m), smoothstep(0.3, 1.0, m * glowAmt));
          vec3 halo = texture(glowHalo, uv).rgb * ${GLOW_NORM.toFixed(5)};
          halo = max(vec3(luma(halo)) + (halo - luma(halo)) * 1.35, 0.0);
          col += (core * 0.35 + halo * 6.0) * glowAmt + texture(streakTex, uv).rgb * streakAmt * 3.0;
        }
        col *= exposure;
        if (gradeOn) col = gradeLin(col, wb, contrastAmt, splitLo, splitHi, splitAmt);
        if (keyOn) {
          vec2 p = vec2(uv.x, 1.0 - uv.y) * res;
          float k = 1.0 - smoothstep(keyReach * (1.0 - keySoft), keyReach, length(p - keyAt));
          col *= mix(fillCol * keyFill, keyCol * keyGain, k);
          if (rimAmt > 0.0) {
            // the rim: on an edge (the light's gradient over 3 and 6 px), on its bright side, facing the source
            vec2 g = vec2(litAt(p + vec2(3.0, 0.0)) - litAt(p - vec2(3.0, 0.0)), litAt(p + vec2(0.0, 3.0)) - litAt(p - vec2(0.0, 3.0)))
              + 0.5 * vec2(litAt(p + vec2(6.0, 0.0)) - litAt(p - vec2(6.0, 0.0)), litAt(p + vec2(0.0, 6.0)) - litAt(p - vec2(0.0, 6.0)));
            float m = length(g);
            if (m > 1e-3) {
              vec2 away = -g / m;
              float facing = sat(dot(away, normalize(keyAt - p + 1e-3)));
              float bright = sat((litAt(p) - litAt(p + away * 4.0)) * 5.0);
              col += keyCol * rimAmt * smoothstep(0.06, 0.3, m) * facing * facing * bright * (0.4 + 0.6 * k);
            }
          }
        }
        // (toward the pixel's own luma: the light holds while the colour drains)
        col = mix(vec3(luma(col)), col, saturation);
        // (the curve where the lit pass says a lit surface shows: a 2D ground, a photo or type in the same frame keeps its hex)
        if (toneAmt > 0.0) col = mix(col, tone(col, toneCurve), toneAmt * min(1.0, texture(litTex, uv).r * litDiv));
        // impact frames: the frame thresholded on its display light to two flat tones (off at 0: the frame as it was)
        if (twoTone != 0.0) {
          float lit = step(twoToneAt, luma(toSRGB(sat(col))));
          vec3 hi = twoTone > 1.5 ? C_SIGNAL : C_BONE;
          col = twoTone < 0.0 ? mix(hi, C_INK, lit) : mix(C_INK, hi, lit);
        }
        col = mix(col, vec3(0.8515) - col * 0.84, invert); // ink<->bone in linear-ish space
        col += C_BONE * flash;
        if (distort != 0.0) col *= glass;
        // vignette
        float v = smoothstep(0.95, 0.25, length(dc * vec2(1.0, 0.8)));
        col *= mix(1.0, v, vignette);
        col *= (1.0 - fade);
        // the film's grade, after everything the entry did: its linear part, then in display values the black and white
        // points and the LUT (a .cube takes sRGB in and gives sRGB out)
        if (filmOn) {
          col = gradeLin(col, fgWb, fgContrast, fgLo, fgHi, fgSplit);
          col = mix(vec3(luma(col)), col, fgSat);
        }
        vec3 s = toSRGB(sat(col));
        if (filmOn) {
          s = mix(fgBlack, fgWhite, s);
          if (fgLutMix > 0.0) s = mix(s, texture(lut, (clamp((sat(s) - lutLo) / lutSpan, 0.0, 1.0) * (lutSize - 1.0) + 0.5) / lutSize).rgb, fgLutMix);
        }
        // film grain: cells of grainSize logical px (the same at every output scale), stronger in mid-tones; held, the
        // pattern is the entry's seed's (still while it holds, new on a cut), film, the frame's
        float gs = grainFilm > 0.5 ? fract(time * 13.37) * 1000.0 : grainSeed * 37.7;
        float lm = luma(s);
        s += (hash12(floor(FRAG_PX / grainSize) + gs) - 0.5) * grain * (0.55 + 1.2 * lm * (1.0 - lm));
        ${KEYED ? '' : 's += tpdf(gl_FragCoord.xy, gs) / 255.0;'} // TPDF dither, +-1 LSB: no 8-bit step survives even at grain 0 (held with the grain: a pattern that does not boil)
        fragColor = vec4(sat(s), 1.0);
      }`, {
      src: { value: null }, bloomTex: { value: null }, haloTex: { value: null }, glowTex: { value: null }, glowHalo: { value: null }, streakTex: { value: null },
      glowOn: { value: 0 }, glowAmt: { value: 1 }, glowDiv: { value: 1 }, streakAmt: { value: 0 },
      exposure: { value: 1 }, bloom: { value: 0.5 }, halation: { value: 0.2 }, ca: { value: 1 }, grain: { value: 0.05 },
      vignette: { value: 0.3 }, fade: { value: 0 }, flash: { value: 0 }, time: { value: 0 },
      zoom: { value: 1 }, roll: { value: 0 }, invert: { value: 0 }, saturation: { value: 1 }, twoTone: { value: 0 }, twoToneAt: { value: 0.5 }, toneAmt: { value: 0 }, toneCurve: { value: 0 }, litDiv: { value: 0 }, litTex: { value: null }, shake: { value: new THREE.Vector2() }, res: { value: new THREE.Vector2(W, H) },
      gradeOn: { value: false }, keyOn: { value: false }, wb: { value: new THREE.Vector3(1, 1, 1) }, splitLo: { value: new THREE.Vector3(1, 1, 1) }, splitHi: { value: new THREE.Vector3(1, 1, 1) },
      keyCol: { value: new THREE.Vector3(1, 1, 1) }, fillCol: { value: new THREE.Vector3(1, 1, 1) }, keyAt: { value: new THREE.Vector2() },
      contrastAmt: { value: 1 }, splitAmt: { value: 0 }, distort: { value: 0 }, keyReach: { value: 1 }, keySoft: { value: 1 }, keyFill: { value: 1 }, keyGain: { value: 1 }, rimAmt: { value: 0 },
      grainSize: { value: 2 }, grainFilm: { value: 0 }, grainSeed: { value: 0 },
      filmOn: { value: false }, fgWb: { value: new THREE.Vector3(1, 1, 1) }, fgLo: { value: new THREE.Vector3(1, 1, 1) }, fgHi: { value: new THREE.Vector3(1, 1, 1) },
      fgBlack: { value: new THREE.Vector3() }, fgWhite: { value: new THREE.Vector3(1, 1, 1) }, fgContrast: { value: 1 }, fgSplit: { value: 0 }, fgSat: { value: 1 },
      lut: { value: null }, lutSize: { value: 2 }, fgLutMix: { value: 0 }, lutLo: { value: new THREE.Vector3() }, lutSpan: { value: new THREE.Vector3(1, 1, 1) },
    });
  }

  /**
   * The glow pass (gl.ts PASSES: what layers and materials emitted this frame, summed over its sub-frames) into the final
   * pass: its own pyramid weighted toward the narrow radii (GLOW_FAR), and the streak, three sideways blurs of its quarter.
   */
  private glow(renderer: THREE.WebGLRenderer, f: Record<string, THREE.IUniform>, p: PostParams) {
    const tex = passTex('glow'), on = !!tex && p.glow > 0;
    f.glowOn!.value = on ? 1 : 0;
    if (!on) return;
    const div = 1 / Math.max(1, PASSES.subs);
    this.prefilter.u.src!.value = tex;
    this.prefilter.u.threshold!.value = 0;
    this.prefilter.u.knee!.value = 1e-5;
    this.prefilter.u.gain!.value = div;
    this.prefilter.render(renderer, this.gmips[0]!);
    for (let i = 1; i < GLOW_MIPS; i++) {
      const s = this.gmips[i - 1]!;
      this.down.u.src!.value = s.texture;
      (this.down.u.texel!.value as THREE.Vector2).set(1 / s.width, 1 / s.height);
      this.down.render(renderer, this.gmips[i]!);
    }
    let prev = this.gmips[GLOW_MIPS - 1]!;
    for (let i = GLOW_MIPS - 2; i >= 0; i--) {
      this.up.u.src!.value = prev.texture;
      this.up.u.prev!.value = this.gmips[i]!.texture;
      (this.up.u.texel!.value as THREE.Vector2).set(1 / prev.width, 1 / prev.height);
      this.up.u.radius!.value = 1.25;
      this.up.u.far!.value = GLOW_FAR;
      this.up.render(renderer, this.gups[i]!);
      prev = this.gups[i]!;
    }
    f.glowTex!.value = tex;
    f.glowHalo!.value = this.gups[0]!.texture;
    f.glowDiv!.value = div;
    f.glowAmt!.value = p.glow;
    f.streakAmt!.value = p.streak;
    if (p.streak > 0) {
      let src = this.gmips[1]!.texture;
      [1, 4, 16].forEach((step, i) => {
        const out = this.streaks[i % 2]!;
        this.hblur.u.src!.value = src;
        (this.hblur.u.texel!.value as THREE.Vector2).set(1 / out.width, 1 / out.height);
        this.hblur.u.stepPx!.value = step;
        this.hblur.render(renderer, out);
        src = out.texture;
      });
      f.streakTex!.value = src;
    } else f.streakTex!.value = this.gups[0]!.texture;
  }

  /** Apply the chain: src (HDR linear) -> out (sRGB 8-bit target or screen). */
  render(renderer: THREE.WebGLRenderer, src: THREE.Texture, out: THREE.WebGLRenderTarget | null, p: PostParams, time: number, graded = true) {
    this.prefilter.u.src!.value = src;
    (this.prefilter.u.texel!.value as THREE.Vector2).set(1 / W, 1 / H);
    this.prefilter.u.threshold!.value = p.bloomThreshold;
    this.prefilter.u.knee!.value = p.bloomKnee;
    this.prefilter.u.gain!.value = 1;
    this.prefilter.render(renderer, this.mips[0]!);
    for (let i = 1; i < MIPS; i++) {
      const s = this.mips[i - 1]!;
      this.down.u.src!.value = s.texture;
      (this.down.u.texel!.value as THREE.Vector2).set(1 / s.width, 1 / s.height);
      this.down.render(renderer, this.mips[i]!);
    }
    let prevTex = this.mips[MIPS - 1]!.texture;
    for (let i = MIPS - 2; i >= 0; i--) {
      const small = i === MIPS - 2 ? this.mips[MIPS - 1]! : this.ups[i + 1]!;
      this.up.u.src!.value = prevTex;
      this.up.u.prev!.value = this.mips[i]!.texture;
      (this.up.u.texel!.value as THREE.Vector2).set(1 / small.width, 1 / small.height);
      this.up.u.radius!.value = 0.5 + p.bloomRadius;
      this.up.u.far!.value = 1;
      this.up.render(renderer, this.ups[i]!);
      prevTex = this.ups[i]!.texture;
    }
    const f = this.final.u;
    this.glow(renderer, f, p);
    f.src!.value = src;
    f.bloomTex!.value = this.ups[0]!.texture;
    f.haloTex!.value = this.ups[3]!.texture;
    f.exposure!.value = p.exposure;
    f.bloom!.value = p.bloom / 3; // the pyramid sums its levels: normalised
    f.halation!.value = p.halation;
    f.ca!.value = p.ca;
    f.grain!.value = p.grainMotion === 'film' ? Math.min(p.grain, FILM_GRAIN_MAX) : p.grain;
    f.grainSize!.value = Math.max(1, p.grainSize);
    f.grainFilm!.value = p.grainMotion === 'film' ? 1 : 0;
    f.grainSeed!.value = p.grainSeed;
    f.vignette!.value = p.vignette;
    f.fade!.value = p.fade;
    f.flash!.value = p.flash;
    f.time!.value = postFrameTime(time);
    f.zoom!.value = p.zoom;
    f.roll!.value = p.roll;
    f.invert!.value = p.invert;
    f.saturation!.value = p.saturation;
    const lit = passTex('lit');
    f.toneAmt!.value = lit ? p.tone : 0;
    f.toneCurve!.value = p.toneCurve === 'agx' ? 1 : 0;
    f.litTex!.value = lit;
    f.litDiv!.value = 1 / Math.max(1, PASSES.subs);
    f.twoTone!.value = p.twoTone;
    f.twoToneAt!.value = p.twoToneAt;
    (f.shake!.value as THREE.Vector2).set(p.shake[0], p.shake[1]);
    // the shot's grade and key: each off at its default, its branch skipped
    const split = p.split && p.split.amount > 0 ? p.split : null;
    f.gradeOn!.value = p.temp !== 0 || p.tint !== 0 || p.contrast !== 1 || !!split;
    (f.wb!.value as THREE.Vector3).set(...whiteBalance(p.temp, p.tint));
    f.contrastAmt!.value = p.contrast;
    f.splitAmt!.value = split ? Math.min(1, split.amount) : 0;
    (f.splitLo!.value as THREE.Vector3).set(...(split ? unitLight(split.shadows) : ([1, 1, 1] as [number, number, number])));
    (f.splitHi!.value as THREE.Vector3).set(...(split ? unitLight(split.highlights) : ([1, 1, 1] as [number, number, number])));
    f.distort!.value = p.distort;
    this.setGrade(f, graded);
    const k = p.key;
    f.keyOn!.value = !!k;
    if (k) {
      (f.keyAt!.value as THREE.Vector2).set(k.at[0], k.at[1]);
      f.keyReach!.value = Math.max(1, k.reach ?? Math.hypot(W, H));
      f.keySoft!.value = Math.min(1, Math.max(0.02, k.soft ?? 0.7));
      f.keyFill!.value = 1 / Math.max(1, k.ratio ?? 2);
      f.keyGain!.value = k.gain ?? 1.1;
      f.rimAmt!.value = Math.max(0, k.rim ?? 0);
      (f.keyCol!.value as THREE.Vector3).set(...whiteBalance(k.warm ?? 0, 0));
      (f.fillCol!.value as THREE.Vector3).set(...whiteBalance(k.cool ?? 0, 0));
    }
    this.final.render(renderer, out);
  }
}
