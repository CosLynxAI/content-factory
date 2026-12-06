import { hexToLinear } from './util';
import { PALETTE, EXTRA_FONTS } from '../look';

/**
 * Whether this piece is cast in a brand (prepareEngine staged its faces into src/look.ts EXTRA_FONTS, its colours into
 * PALETTE): the house's fixed faces (type.ts F) and materials (a ground's black, the props' papers and inks) give way to the
 * brand's type roles and colour roles. The plates are drawn in the house's own.
 */
export const BRANDED = EXTRA_FONTS.length > 0;

// The whole film lives in a restrained palette: ink, bone, and one signal colour. The values are the
// piece's own (src/look.ts); the ROLES are fixed, because the GLSL constants (C_INK, C_SIGNAL...) use them.
const ROLES = ['ink', 'ink2', 'graphite', 'ash', 'bone', 'signal', 'ember', 'blood', 'acid'] as const;

/** '#RRGGBB' from '#RRGGBB' or '#RGB'; anything else is an error (a NaN colour would turn every shader that reads it black). */
function hex6(v: unknown, what: string): string {
  const s = String(v ?? '').trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s;
  if (/^#[0-9a-f]{3}$/i.test(s)) return '#' + [...s.slice(1)].map((c) => c + c).join('');
  throw new Error(`${what}: "${s}" is not a #RRGGBB colour`);
}

for (const r of ROLES) if (!(r in PALETTE)) throw new Error(`src/look.ts: PALETTE is missing the role "${r}" (keep every key: ${ROLES.join(', ')})`);

export const HEX = Object.fromEntries(Object.entries(PALETTE).map(([k, v]) => [k, hex6(v, `src/look.ts PALETTE.${k}`)])) as typeof PALETTE;

export type PaletteKey = keyof typeof HEX;

/** Linear RGB triplets for GL uniforms. */
export const LIN: Record<PaletteKey, [number, number, number]> = Object.fromEntries(
  Object.entries(HEX).map(([k, v]) => [k, hexToLinear(v)]),
) as Record<PaletteKey, [number, number, number]>;

/** CSS rgba() for Canvas2D, from a role or a '#RRGGBB' / '#RGB' colour. */
export function rgba(key: PaletteKey | string, a = 1): string {
  const hex = (HEX as Record<string, string>)[key] ?? hex6(key, 'rgba()');
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// ---- colour: the one place a tone is made ----
// Every kit's tones come from here, mixed in oklch (Björn Ottosson's Oklab, public domain; the matrices are lib/looks.js's):
// an sRGB mix greys its middle and a shade toward black is the colour dirtied. A shade turns toward the film's shadow role
// (ink: cool when ink has no hue of its own), a light toward its light role (bone: warm when it has none), both keeping
// chroma; chroma is reduced into the sRGB gamut, never clipped. Alpha is for transparency only, never a tone.

type RGB = [number, number, number];
/** A colour: a palette role, '#RRGGBB' / '#RGB', or 'rgb()' / 'rgba()'. */
export type Colour = PaletteKey | string;

const toLin = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const toSrgb = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

export function parseColour(c: Colour): { lin: RGB; a: number } {
  const s = String(c ?? '').trim();
  const m = /^rgba?\(([^)]+)\)$/i.exec(s);
  if (m) {
    const v = m[1]!.split(',').map(Number);
    if (v.length >= 3 && v.slice(0, 3).every(Number.isFinite)) return { lin: [toLin(v[0]! / 255), toLin(v[1]! / 255), toLin(v[2]! / 255)], a: Number.isFinite(v[3]) ? clamp01(v[3]!) : 1 };
  }
  return { lin: hexToLinear((HEX as Record<string, string>)[s] ?? hex6(s, 'colour')), a: 1 };
}

/** Linear sRGB to Oklab [L, a, b]. */
export function oklab([r, g, b]: RGB): RGB {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function labToLin([L, A, B]: RGB): RGB {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
const inGamut = (c: RGB) => c.every((v) => v >= -1e-5 && v <= 1 + 1e-5);
/** Oklch [L, C, h (radians)] to linear sRGB, its chroma reduced until it fits the gamut (hue and lightness held). */
function fromOklch(L: number, C: number, h: number): RGB {
  L = clamp01(L);
  const at = (c: number) => labToLin([L, c * Math.cos(h), c * Math.sin(h)]);
  let out = at(C);
  if (!inGamut(out)) {
    let lo = 0, hi = C;
    for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; if (inGamut(at(mid))) lo = mid; else hi = mid; }
    out = at(lo);
  }
  return out.map(clamp01) as RGB;
}
/** Linear sRGB to Oklch [L, C, h (radians)]. */
export function oklch(lin: RGB): RGB {
  const [L, a, b] = oklab(lin);
  return [L, Math.hypot(a, b), Math.atan2(b, a)];
}
/** Below this chroma a colour has no hue of its own (CSS Color 4's powerless hue): a mix takes the other's. */
const GREY = 0.02;
/** The signed shorter arc from hue a to hue b (radians). */
const arc = (a: number, b: number) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };

/** Linear sRGB and alpha as '#RRGGBB' (opaque) or 'rgba()'. */
export function css(lin: RGB, a = 1): string {
  const v = lin.map((x) => Math.round(clamp01(toSrgb(x)) * 255));
  return a >= 1 ? '#' + v.map((x) => x.toString(16).padStart(2, '0')).join('') : `rgba(${v.join(',')},${+clamp01(a).toFixed(4)})`;
}

/** Two colours mixed in oklch, k (0..1) of the way from a to b: the shorter hue arc, chroma reduced to the gamut; alpha mixed.
 * @internal
 */
export function mixLin(a: RGB, b: RGB, k: number): RGB {
  const [La, Ca, ha] = oklch(a), [Lb, Cb, hb] = oklch(b);
  const h0 = Ca < GREY ? hb : ha, h1 = Cb < GREY ? ha : hb;
  return fromOklch(La + (Lb - La) * k, Ca + (Cb - Ca) * k, h0 + arc(h0, h1) * k);
}
/** A kit's colour as 0..255 sRGB channels (the Canvas2D kits' RGB arrays). */
export type Rgb255 = readonly number[];
const from255 = (c: Rgb255): RGB => [toLin(clamp01(c[0]! / 255)), toLin(clamp01(c[1]! / 255)), toLin(clamp01(c[2]! / 255))];
const to255 = (c: RGB): [number, number, number] => [toSrgb(c[0]) * 255, toSrgb(c[1]) * 255, toSrgb(c[2]) * 255];
const isArr = (c: unknown): c is Rgb255 => Array.isArray(c);

/** Two colours mixed in oklch, k of the way from a to b: roles or CSS give CSS (alpha mixed), 0..255 channel arrays give an array. */
export function mix(a: Colour, b: Colour, k: number): string;
export function mix(a: Rgb255, b: Rgb255, k: number): [number, number, number];
export function mix(a: Colour | Rgb255, b: Colour | Rgb255, k: number): string | [number, number, number] {
  const t = clamp01(k);
  if (isArr(a) && isArr(b)) return to255(mixLin(from255(a), from255(b), t));
  const A = parseColour(a as Colour), B = parseColour(b as Colour);
  return css(mixLin(A.lin, B.lin, t), A.a + (B.a - A.a) * t);
}

/** How far a shade or a light turns the hue toward the shadow's or the light's (at k = 1, of an arc held to 45°). */
const HUE_PULL = 0.8;
const MAX_TURN = (45 * Math.PI) / 180;
/** The film's shadow and light: ink's and bone's lightness and hue, or a cool shadow and a warm light where they have no hue. */
const POLES = (() => {
  const [Ls, Cs, hs] = oklch(LIN.ink), [Ll, Cl, hl] = oklch(LIN.bone);
  return { shadow: { L: Ls, h: Cs >= GREY ? hs : (265 * Math.PI) / 180 }, light: { L: Ll, h: Cl >= GREY ? hl : (80 * Math.PI) / 180 } };
})();
function toward(lin: RGB, k: number, pole: 'shadow' | 'light'): RGB {
  const [L, C, h] = oklch(lin), t = clamp01(k), P = POLES[pole];
  // (the pole's lightness, or half way to black or white for a colour already past it: a shade always darkens, a light lifts)
  const Lt = pole === 'shadow' ? Math.min(P.L, L / 2) : Math.max(P.L, (L + 1) / 2);
  const turn = Math.max(-MAX_TURN, Math.min(MAX_TURN, arc(h, P.h))) * HUE_PULL * t;
  return fromOklch(L + (Lt - L) * t, C, h + (C < GREY ? 0 : turn));
}
function tone(c: Colour | Rgb255, k: number, pole: 'shadow' | 'light'): string | [number, number, number] {
  if (isArr(c)) return to255(toward(from255(c), k, pole));
  const { lin, a } = parseColour(c);
  return css(toward(lin, k, pole), a);
}
/** The colour shaded k (0..1) toward the film's shadow: darker, its hue turned toward the shadow's, its chroma kept. */
export function shade(c: Colour, k: number): string;
export function shade(c: Rgb255, k: number): [number, number, number];
export function shade(c: Colour | Rgb255, k: number) { return tone(c, k, 'shadow'); }
/** The colour lit k (0..1) toward the film's light: lighter, its hue turned toward the light's, its chroma kept. */
export function light(c: Colour, k: number): string;
export function light(c: Rgb255, k: number): [number, number, number];
export function light(c: Colour | Rgb255, k: number) { return tone(c, k, 'light'); }
/** `steps` tones of one colour, dark to light: its shades, itself, its lights (an odd count has the colour at its middle). */
export function ramp(c: Colour, steps: number): string[] {
  const n = Math.max(2, Math.round(steps));
  return Array.from({ length: n }, (_, i) => { const u = -1 + (2 * i) / (n - 1); return u < 0 ? shade(c, -u * 0.8) : u > 0 ? light(c, u * 0.8) : mix(c, c, 0); });
}
