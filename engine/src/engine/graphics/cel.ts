// Cel: the anime background painter's medium, in code (html-anime's method, the timing measured frame by frame on
// its film, Kokuyō): the story's PLACE or OBJECT painted in flat local colour with one hard shadow and a line,
// silhouettes stacked by value under one practical light, every colour from a closed colour script; held on a
// few drawings while the weather, the light and the camera move on ones; and the reel's one action played as a
// sakuga hit: a pause (or black frames), the action's drawings on twos, a smear, impact frames (the post's
// two-tone, flipped on threes or ones), the hard cut back to colour in a surge of bloom, and a hold. The hit is the
// mechanism (a vault's bolts, a key, a courier's leap); celStage (below) stages a hero in a place in three planes,
// and celFigure.ts draws a figure from a pose. Its lines are ink.ts's brushStroke. Every call is a pure function of the frame: drawings,
// flicker and fields switch on frame boundaries (frameIdx), seeded (hash, mulberry32), never Math.random.
//
//   const s = scriptAt(tf, [{ t: start, script: SCRIPTS.indigo }, { t: hit + 0.2, script: SCRIPTS.eclipse }]);
//   celSky(c, s, [0, 0, 1080, 1920]);                                          // the one gradient
//   silhouette(c, s, skyline, { depth: 0.8, rim: 2, windows: { n: 40, seed: 3, at: tf } });
//   celPaint(c, s, { shape: door, fill: 'moon', shadow: { dir: 0.8, depth: 18 }, lines: rings });
//   rainField(c, s, [0, 0, 1080, 1920], tf, { seed: 2 });                     // on ones
//   const k = sakuga(tf, hit, { pause: 4, action: 3, smears: 1 });            // which drawing shows, which phase
//   return { bloom: 0.8, ...impactAt(f.t, hit, IMPACT.hit) };                 // two-tone frames, then the surge
import { FPS, W, H } from '../../format';
import { clamp, lerp, hash, mulberry32, frameIdx, cadence, ease, TAU } from '../util';
import { mix as mixRGB } from '../palette';
import { paintRamp } from './lightField';
import { logMotion, logEnter, motionScene } from '../motionlog';
import { F } from '../type';
import { markCanvas, cssLinear } from '../legible';
import { emissionOf } from '../gl';
import type { PostParams } from '../post';
import type { CamKey, Cam2D } from './cam2d';
import { brushStroke } from './ink';

type P = [number, number];
type Rect = [number, number, number, number];
type RGB = [number, number, number];

// ---- the colour script: closed, one a shot ----

/** The six roles a cel script paints its world with (html-anime's ten less a figure's four: FigureRoles). */
export type CelRole = 'sky' | 'ink' | 'moon' | 'accent' | 'practical' | 'line';
const CEL_ROLES: readonly CelRole[] = ['sky', 'ink', 'moon', 'accent', 'practical', 'line'];

/** A figure's four roles (html-anime's): its skin, its hair (and a pupil), its iris, the whites of its eyes. */
export interface FigureRoles { skin: string; hair: string; iris: string; sclera: string }
/** A closed palette: every colour a cel shot paints is one of its six (a figure's four more), or two of them mixed (paint). */
export interface ColorScript { readonly id: string; readonly name: string; readonly colors: Readonly<Record<CelRole, string>>; readonly figure: Readonly<FigureRoles> }

const rgbOf = (hex: string): RGB => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
/** @internal */
export const hexOf = (c: RGB) => '#' + c.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
// (two of the script's colours mixed: palette.ts mix, in oklch, one colour space for every kit)
export { mixRGB };

/** '#rrggbb' from '#RRGGBB' or '#RGB'; anything else throws (a NaN colour draws nothing and says nothing). */
function hex6(v: unknown, what: string): string {
  const s = String(v ?? '').trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return '#' + [...s.slice(1)].map((ch) => ch + ch).join('');
  throw new Error(`${what}: "${s}" is not a #RRGGBB colour`);
}

/**
 * A colour script of the piece's own, validated: an id (a-z, 0-9, dashes) and exactly the six roles, each a
 * #RRGGBB colour (a role missing or one more is an error: the script is the closed set of hexes a shot may use),
 * and a figure's four (each defaults to html-anime's: skin #f0c2ae, the hair a near ink, the iris the accent, sclera #f6f3ee).
 */
export function colorScript(id: string, colors: Record<CelRole, string>, name = id, figure: Partial<FigureRoles> = {}): ColorScript {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(String(id))) throw new Error(`colorScript: "${id}" is not an id (a-z, 0-9 and dashes)`);
  const extra = Object.keys(colors ?? {}).filter((k) => !CEL_ROLES.includes(k as CelRole));
  if (extra.length) throw new Error(`colorScript ${id}: ${extra.join(', ')} is not a role (${CEL_ROLES.join(', ')})`);
  const out = {} as Record<CelRole, string>;
  for (const r of CEL_ROLES) out[r] = hex6(colors?.[r], `colorScript ${id}: ${r}`);
  const fig: FigureRoles = { skin: hex6(figure.skin ?? '#f0c2ae', `colorScript ${id}: skin`), hair: hex6(figure.hair ?? hexOf(mixRGB(rgbOf(out.ink), [0, 0, 0], 0.2)), `colorScript ${id}: hair`), iris: hex6(figure.iris ?? out.accent, `colorScript ${id}: iris`), sclera: hex6(figure.sclera ?? '#f6f3ee', `colorScript ${id}: sclera`) };
  return Object.freeze({ id, name, colors: Object.freeze(out), figure: Object.freeze(fig) });
}

/**
 * html-anime's four scripts (harness/compile.js). `eclipse` is the "light becomes dark" script: its moon is near
 * black and its practical white (an eclipsed disc, a corona in the accent); a hit or a cut flips one to another.
 */
export const SCRIPTS = {
  indigo: colorScript('indigo', { sky: '#1b2d6b', ink: '#101628', moon: '#d5e2ff', accent: '#e23b4a', practical: '#f0c36a', line: '#e7eefc' }, 'Indigo moon', { skin: '#f0c2ae', hair: '#16141c', iris: '#e7a04a', sclera: '#f6f3ee' }),
  eclipse: colorScript('eclipse', { sky: '#2a1016', ink: '#14080c', moon: '#100608', accent: '#ff3b3b', practical: '#f3f6ff', line: '#f6e4e4' }, 'Vermilion eclipse', { skin: '#e8b8a8', hair: '#1a1014', iris: '#ff5a4a', sclera: '#f6f3ee' }),
  noon: colorScript('noon', { sky: '#f2d7ae', ink: '#2c261f', moon: '#fff6e4', accent: '#c4452d', practical: '#fffaf2', line: '#241c16' }, 'Paper noon', { skin: '#f0c2ae', hair: '#241c16', iris: '#5c3d32', sclera: '#f6f3ee' }),
  festival: colorScript('festival', { sky: '#24143a', ink: '#140c1c', moon: '#ffd7a1', accent: '#ff4d6d', practical: '#ffb020', line: '#fff1ea' }, 'Festival', { skin: '#f0c2ae', hair: '#1a1020', iris: '#ffd0a1', sclera: '#f6f3ee' }),
} as const;

const cssOf = (c: RGB, a: number) => (a >= 1 ? hexOf(c) : `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${Math.max(0, a)})`);
/** A colour's light as the eye ranks it (display values, Rec. 709 weights). @internal */
export const lightOf = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
/** @internal */
export const roleRGB = (s: ColorScript, role: CelRole): RGB => {
  const v = s.colors[role];
  if (!v) throw new Error(`cel: "${role}" is not a role of the ${s.id} script (${CEL_ROLES.join(', ')})`);
  return rgbOf(v);
};

/** A script's lightest and darkest roles (a paper script's line is its dark: a rim or an impact's ground takes the light it really has). */
export const lightest = (s: ColorScript) => CEL_ROLES.reduce((a, r) => (lightOf(roleRGB(s, r)) > lightOf(roleRGB(s, a)) ? r : a), 'line' as CelRole);
export const darkest = (s: ColorScript) => CEL_ROLES.reduce((a, r) => (lightOf(roleRGB(s, r)) < lightOf(roleRGB(s, a)) ? r : a), 'ink' as CelRole);

/** The hard shadow's share of ink over the local colour (html-anime-cel says about 20%; 30% so the shape reads at phone size). */
export const SHADOW = 0.3;

/**
 * The only colours a cel layer paints: a role of the script, or that role mixed `k` of the way toward another
 * (`mix`; k defaults to the hard shadow's SHADOW, 0.3, so paint(s, 'sky', { mix: 'ink' }) is the sky's shadow), at an
 * alpha. Returns a CSS colour ('#rrggbb', or rgba() under 1).
 */
export function paint(s: ColorScript, role: CelRole, o: { mix?: CelRole; k?: number; alpha?: number } = {}): string {
  const base = roleRGB(s, role);
  return cssOf(o.mix ? mixRGB(base, roleRGB(s, o.mix), clamp(o.k ?? SHADOW)) : base, o.alpha ?? 1);
}

// a plane's value: ink up close to the sky at NEAR_SKY, then on into the haze (HAZE of the way to the light)
const NEAR_SKY = 0.75, HAZE = 0.32;
/** The light the far planes fade into: the moon, or under an eclipse (a moon darker than the sky) the accent's corona. */
const hazeOf = (s: ColorScript) => (lightOf(roleRGB(s, 'moon')) > lightOf(roleRGB(s, 'sky')) ? roleRGB(s, 'moon') : roleRGB(s, 'accent'));
function toneRGB(s: ColorScript, depth: number): RGB {
  const d = clamp(depth), ink = roleRGB(s, 'ink'), sky = roleRGB(s, 'sky');
  return d <= NEAR_SKY ? mixRGB(ink, sky, d / NEAR_SKY) : mixRGB(sky, hazeOf(s), ((d - NEAR_SKY) / (1 - NEAR_SKY)) * HAZE);
}

/**
 * A silhouette plane's one flat value at `depth` (0 near: the ink; 0.75 the sky; 1 the farthest, a third of the
 * way into the script's light): aerial perspective as a value ladder of one hue (Kokuyō's town: #0e1334, #293476,
 * #3d50a3, #6a83c0 under the moon), each plane lighter and lower in contrast as it goes back.
 */
export const planeTone = (s: ColorScript, depth: number, alpha = 1) => cssOf(toneRGB(s, depth), alpha);

/** A script's colours blended k of the way to another's, in display values (the one turn a reel may make: the reveal's red to blue). */
function blendScripts(a: ColorScript, b: ColorScript, k: number): ColorScript {
  const colors = {} as Record<CelRole, string>;
  for (const r of CEL_ROLES) colors[r] = hexOf(mixRGB(roleRGB(a, r), roleRGB(b, r), k));
  const figure = {} as FigureRoles;
  for (const r of ['skin', 'hair', 'iris', 'sclera'] as const) figure[r] = hexOf(mixRGB(rgbOf(a.figure[r]), rgbOf(b.figure[r]), k));
  return Object.freeze({ id: `${a.id}-${b.id}`, name: `${a.name} to ${b.name}`, colors: Object.freeze(colors), figure: Object.freeze(figure) });
}

export interface ScriptKey {
  /** When the script takes over (film time: a cut, or the hit's frame): it switches on that frame, never by a fade. */
  t: number;
  script: ColorScript;
  /** Seconds this one key turns from the script before it instead (0.6: Kokuyō's red to blue as the moon's light breaks out). */
  turn?: number;
}

/**
 * The colour script a shot paints with at t: the last key whose frame has come (the first before any), switched on
 * that frame; a key with `turn` blends from the one before it over that many seconds on in-out quad, a blend a frame
 * (every sub-frame of a frame paints one script).
 */
export function scriptAt(t: number, keys: ScriptKey[]): ColorScript {
  if (!keys.length || keys.some((k) => !Number.isFinite(k.t) || !k.script)) throw new Error('scriptAt: keys need a finite t and a script each (a word not found gives undefined)');
  const ks = [...keys].sort((a, b) => a.t - b.t), f = frameIdx(t);
  let i = 0;
  while (i + 1 < ks.length && frameIdx(ks[i + 1]!.t) <= f) i++;
  const k = ks[i]!;
  const turn = Math.max(0, k.turn ?? 0), u = (f - frameIdx(k.t)) / FPS / Math.max(1e-6, turn);
  if (i === 0 || !(turn > 0) || u < 0 || u >= 1) return k.script;
  return blendScripts(ks[i - 1]!.script, k.script, ease.inOutQuad(u));
}

// ---- painting: flat fill, one hard shadow, the line ----

/** Seeded value noise along a line, -1..1, smooth between its integer knots. @internal */
export const noise1 = (x: number, seed: number) => { const i = Math.floor(x), u = x - i, k = u * u * (3 - 2 * u); return lerp(hash(i, seed), hash(i + 1, seed), k) * 2 - 1; };

/** The line weights at the frame's short side (1080 px): the outer contour (heavy: about 3x an interior line), an interior line, a rim of light. */
export const CEL_LINE = { outer: 8, inner: 2.5, rim: 2 } as const;

/** Depths for Cam2D parallax (cam.apply(c, t, depth)): the sky barely moves, the weather and the near plane pass over the sheet. */
export const CEL_DEPTH = { sky: 0.2, far: 0.45, mid: 0.75, weather: 0.95, near: 1.2 } as const;

/** @internal */
export const pathOf = (shape: Path2D | P[]): Path2D => {
  if (!Array.isArray(shape)) return shape;
  const p = new Path2D();
  shape.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  p.closePath();
  return p;
};
/** A polygon's signed area (> 0 clockwise on screen, y down). @internal */
export const areaOf = (pts: P[]) => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i]!, q = pts[(i + 1) % pts.length]!; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
/** Whether (x, y) is inside the polygon (even-odd). */
function inside(pts: P[], x: number, y: number) {
  let on = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]!, [xj, yj] = pts[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) on = !on;
  }
  return on;
}
const boxOf = (pts: P[]): Rect => {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys);
  return [x0, y0, Math.max(...xs) - x0, Math.max(...ys) - y0];
};

/** One cel: a shape, its flat local colour, its one hard shadow and its line. */
export interface Cel {
  /** The outline (a polygon in the context's px, or a Path2D: only a polygon's line weight follows its light). */
  shape: Path2D | P[];
  /** The local colour: a role, or a '#rrggbb' paint() made. */
  fill: CelRole | string;
  /**
   * The one hard shadow: a polygon of its own (clipped to the shape), or `{dir, depth}`: the band `depth` px wide
   * along the side of the shape the shadow falls to (`dir`, radians: 0 to the right, PI / 2 down). Ink at SHADOW over the fill.
   */
  shadow?: P[] | { dir: number; depth: number };
  /** The contour's colour, or false for none (a silhouette); default 'ink'. */
  line?: CelRole | false;
  /** The contour's weight (CEL_LINE.outer, 8; under a camera zoom z pass 8 / z): on a polygon, heavier on its shadow side. */
  outer?: number;
  /** Interior lines (each a polyline, tapered at both ends) at `inner` (CEL_LINE.inner, 2.5). */
  lines?: P[][];
  inner?: number;
  /** A rim of light `rim` px on the edges facing the light (the side away from a {dir} shadow, or toward `light`, radians; default CEL_LINE.rim with a {dir} shadow, else none): a polygon only. */
  rim?: number;
  light?: number;
}

const colourOf = (s: ColorScript, v: CelRole | string): RGB => (CEL_ROLES.includes(v as CelRole) ? roleRGB(s, v as CelRole) : rgbOf(hex6(v, 'celPaint fill')));

/**
 * Paints one cel in the painting order (html-anime-cel): its flat fill, its one hard shadow, its interior lines,
 * its rim of light, then its contour on top. A polygon's contour is a brush line: heavier on the side its shadow
 * falls to (0.6x to 1.3x) and swelling and thinning along its length (seeded by the shape, the same every frame).
 */
export function celPaint(c: CanvasRenderingContext2D, s: ColorScript, cel: Cel) {
  const path = pathOf(cel.shape), fill = colourOf(s, cel.fill), fillCss = hexOf(fill);
  const shade = hexOf(mixRGB(fill, roleRGB(s, 'ink'), SHADOW));
  c.save();
  c.fillStyle = fillCss;
  c.fill(path);
  const sh = cel.shadow;
  if (sh) {
    c.save();
    c.clip(path);
    if (Array.isArray(sh)) { c.fillStyle = shade; c.fill(pathOf(sh)); }
    else {
      // (the shape shifted toward the light covers all but the band on the far side: one crisp shadow shape)
      c.fillStyle = shade; c.fill(path);
      c.translate(-Math.cos(sh.dir) * sh.depth, -Math.sin(sh.dir) * sh.depth);
      c.fillStyle = fillCss; c.fill(path);
    }
    c.restore();
  }
  const pts = Array.isArray(cel.shape) && cel.shape.length > 2 ? cel.shape : null;
  // the light's side: away from a {dir} shadow, or `light`
  const lightDir = cel.light ?? (sh && !Array.isArray(sh) ? sh.dir + Math.PI : undefined);
  const out = pts && areaOf(pts) >= 0 ? 1 : -1;
  const facing = (a: P, b: P, an: number) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return ((b[1] - a[1]) / L) * out * Math.cos(an) - ((b[0] - a[0]) / L) * out * Math.sin(an); };
  const line = cel.line === undefined ? 'ink' : cel.line;
  if (line) for (const l of cel.lines ?? []) brushStroke(c, l, cel.inner ?? CEL_LINE.inner, cel.inner ?? CEL_LINE.inner, s.colors[line], { taper: [0.12, 0.12] });
  // (a {dir} shadow brings its rim of light by default: the light that casts it catches the far edge)
  const rimW = cel.rim ?? (sh && !Array.isArray(sh) ? CEL_LINE.rim : 0);
  if (pts && rimW > 0 && lightDir !== undefined) {
    c.save(); c.clip(path);
    c.strokeStyle = s.colors[lightest(s)]; c.lineCap = 'round'; c.lineWidth = rimW * 2;
    c.beginPath();
    for (let i = 0; i < pts.length; i++) { const a = pts[i]!, b = pts[(i + 1) % pts.length]!; if (facing(a, b, lightDir) > 0.3) { c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); } }
    c.stroke();
    c.restore();
  }
  if (line) {
    const ink = s.colors[line], outer = cel.outer ?? CEL_LINE.outer;
    c.strokeStyle = ink;
    c.lineJoin = 'round'; c.lineCap = 'round';
    if (pts) {
      // a brush line: each short run of the contour its own weight (the edge's side, and a slow seeded swell)
      const seed = Math.round(pts[0]![0] * 7 + pts[0]![1] * 13 + pts.length), shadowDir = sh && !Array.isArray(sh) ? sh.dir : lightDir !== undefined ? lightDir + Math.PI : undefined;
      let run = 0;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i]!, b = pts[(i + 1) % pts.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (!(L > 0)) continue;
        const side = shadowDir === undefined ? 1 : 0.95 + 0.35 * facing(a, b, shadowDir), n = Math.max(1, Math.ceil(L / 14));
        for (let j = 0; j < n; j++) {
          const u0 = j / n, u1 = (j + 1) / n, sp = run + (L * (j + 0.5)) / n;
          c.lineWidth = outer * side * (0.82 + 0.36 * (noise1(sp / 60, seed) * 0.5 + 0.5));
          c.beginPath(); c.moveTo(lerp(a[0], b[0], u0), lerp(a[1], b[1], u0)); c.lineTo(lerp(a[0], b[0], u1), lerp(a[1], b[1], u1)); c.stroke();
        }
        run += L;
      }
    } else { c.lineWidth = outer; c.stroke(path); }
  }
  c.restore();
}

/** Lit windows (or a rack's status lights) on a silhouette: grid cells inside its outline, `lit` of them on. */
export interface Windows {
  seed: number;
  /** At most this many lit. */
  n: number;
  /** The share of the cells lit (default 0.25). */
  lit?: number;
  /** A window's size, px (default [10, 16]); the grid's pitch is 2.4x it across and 2x it down. */
  size?: [number, number];
  /** The role they are lit in (default 'practical'). */
  role?: CelRole;
  /** Film time: a tenth of them change on threes (a light going off, another coming on), the rest steady. */
  at?: number;
}

/**
 * A silhouette plane at a depth (planeTone: 0 near and darkest, 1 far and lightest): one flat value, a rim of the
 * script's line along the edges that face up (`rim` px: the light catching its eaves; Kokuyō's mid roofs, 1-2 px),
 * and seeded practical windows. Wide shots are silhouettes: detail belongs to the close shot.
 */
export function silhouette(c: CanvasRenderingContext2D, s: ColorScript, outline: P[], o: { depth: number; rim?: number; rimAlpha?: number; windows?: Windows }) {
  if (outline.length < 3) return;
  c.save();
  c.fillStyle = planeTone(s, o.depth);
  c.fill(pathOf(outline));
  // (painted, not flat: the brush's tooth in it, softer as it goes back into the haze)
  c.save(); c.clip(pathOf(outline)); mottle(c, boxOf(outline), 0.9 - 0.4 * clamp(o.depth)); c.restore();
  if (o.rim && o.rim > 0) {
    // the edges whose outward normal points up catch the light
    const out = areaOf(outline) >= 0 ? 1 : -1;
    c.strokeStyle = paint(s, 'line', { alpha: o.rimAlpha ?? 0.55 * (1 - 0.5 * clamp(o.depth)) });
    c.lineWidth = o.rim; c.lineCap = 'round';
    c.beginPath();
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i]!, b = outline[(i + 1) % outline.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      if ((-(b[0] - a[0]) / L) * out < -0.35) { c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); }
    }
    c.stroke();
  }
  const w = o.windows;
  // (a window under a px would step the grid by nothing: the loop would never end)
  if (w && w.n > 0 && (w.size ?? [10, 16]).every((v) => v >= 1)) {
    const [ww, wh] = w.size ?? [10, 16], [bx, by, bw, bh] = boxOf(outline), px = ww * 2.4, py = wh * 2, lit = w.lit ?? 0.25;
    const step = w.at === undefined ? 0 : Math.floor(frameIdx(w.at) / 3);
    c.fillStyle = s.colors[w.role ?? 'practical'];
    let drawn = 0;
    for (let gy = by + py * 0.6; gy + wh < by + bh && drawn < w.n; gy += py) for (let gx = bx + px * 0.5; gx + ww < bx + bw && drawn < w.n; gx += px) {
      const i = Math.round(gx * 7.3 + gy * 131.1);
      // (a tenth of the windows flip on threes when `at` is given)
      const on = (hash(i, w.seed) < lit) !== (step > 0 && hash(i, w.seed, 1) < 0.1 && hash(i, w.seed, step) < 0.5);
      if (!on || !inside(outline, gx + ww / 2, gy + wh / 2) || !inside(outline, gx, gy) || !inside(outline, gx + ww, gy + wh)) continue;
      c.fillRect(gx, gy, ww, wh);
      drawn++;
    }
  }
  c.restore();
}

// a painted surface's tooth: soft blotches of light and dark and dry-brush streaks, made once (seeded, wrapping)
let mottleTile: HTMLCanvasElement | null = null;
/** A background painter's brush texture laid soft-light into `rect` (clipped by the caller): a held background reads painted, never a flat vector fill. */
function mottle(c: CanvasRenderingContext2D, [x, y, w, h]: Rect, alpha: number) {
  if (!mottleTile) {
    const N = 512, rnd = mulberry32(431);
    mottleTile = document.createElement('canvas'); mottleTile.width = mottleTile.height = N;
    const g = mottleTile.getContext('2d')!;
    g.fillStyle = '#808080'; g.fillRect(0, 0, N, N);
    const at = (fn: (ox: number, oy: number) => void) => { for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) fn(ox, oy); };
    for (let i = 0; i < 160; i++) {
      const cx = rnd() * N, cy = rnd() * N, r = 24 + 110 * rnd() ** 2, v = rnd() < 0.5 ? 255 : 0, a = 0.2 + 0.4 * rnd();
      at((ox, oy) => { const gr = g.createRadialGradient(cx + ox, cy + oy, 0, cx + ox, cy + oy, r); gr.addColorStop(0, `rgba(${v},${v},${v},${a})`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`); g.fillStyle = gr; g.fillRect(cx + ox - r, cy + oy - r, r * 2, r * 2); });
    }
    // (the flat brush's streaks: long and thin, along the plane, a little off level)
    for (let i = 0; i < 90; i++) {
      const cx = rnd() * N, cy = rnd() * N, l = 40 + 160 * rnd(), th = 1 + 3 * rnd(), v = rnd() < 0.55 ? 255 : 0, an = (rnd() - 0.5) * 0.12;
      g.fillStyle = `rgba(${v},${v},${v},${0.15 + 0.25 * rnd()})`;
      at((ox, oy) => { g.save(); g.translate(cx + ox, cy + oy); g.rotate(an); g.beginPath(); g.ellipse(0, 0, l / 2, th, 0, 0, TAU); g.fill(); g.restore(); });
    }
  }
  const pat = c.createPattern(mottleTile, 'repeat');
  if (!pat) return;
  c.save(); c.globalCompositeOperation = 'soft-light'; c.globalAlpha = alpha; c.fillStyle = pat; c.fillRect(x, y, w, h); c.restore();
}

/**
 * The one gradient a cel shot may paint (html-anime-cel): the sky from near ink at the top of `rect` to the sky at
 * its `horizon` (0..1 down it, default 0.68: lifted a little into the script's light there) and back toward ink at
 * its foot, painted by the light field's Canvas2D form (lightField.ts paintRamp: mixed in oklch in float, TPDF-dithered
 * before its 8-bit write) so the encode does not band it (ENGINE.md section 2).
 * `top` and `bottom` are the sky's share at the edges (0 ink, 1 the sky).
 */
export function celSky(c: CanvasRenderingContext2D, s: ColorScript, rect: Rect, o: { horizon?: number; top?: number; bottom?: number; glow?: number } = {}) {
  const ink = roleRGB(s, 'ink'), sky = roleRGB(s, 'sky');
  const hz = clamp(o.horizon ?? 0.68, 0.05, 0.95);
  paintRamp(c, rect, { stops: [[0, hexOf(mixRGB(ink, sky, clamp(o.top ?? 0.2)))], [hz, hexOf(mixRGB(sky, hazeOf(s), clamp(o.glow ?? 0.1)))], [1, hexOf(mixRGB(ink, sky, clamp(o.bottom ?? 0.45)))]] });
}

/**
 * The shot's one light, a flat shape in the practical (or the moon, or the accent), emitting (its layer's glow pass:
 * the post's white core and halo round it, the only glow); `halo` px of one flat, hard-edged band of its light round it (a cel's glow: one
 * step of paint, never concentric rings or an airbrush).
 */
export function practical(c: CanvasRenderingContext2D, s: ColorScript, shape: Path2D | P[], o: { role?: 'practical' | 'moon' | 'accent'; halo?: number; alpha?: number } = {}) {
  const path = pathOf(shape), col = s.colors[o.role ?? 'practical'], a = o.alpha ?? 1;
  c.save();
  if (o.halo && o.halo > 0) { c.strokeStyle = col; c.lineJoin = 'round'; c.globalAlpha = 0.16 * a; c.lineWidth = 2 * o.halo; c.stroke(path); }
  c.globalAlpha = a;
  c.fillStyle = col;
  c.fill(path);
  const g = emissionOf(c);
  if (g) { g.save(); g.fillStyle = col; g.fill(path); g.restore(); }
  c.restore();
}

/**
 * A light's glow (the moon, a flare, a lit crack, a ring lamp): `draw` painted sharp, and drawn again into its layer's
 * glow canvas at `alpha` (0.6), so the post's glow pass gives it a white-hot core and a wide halo in its own hue. Only
 * for what emits light. On a canvas that is not a layer's (a sprite drawn once), the glow is painted into it soft
 * (blurred `radius` px, 32, screened): nothing else carries its light.
 */
export function glow(c: CanvasRenderingContext2D, draw: (c: CanvasRenderingContext2D) => void, o: { radius?: number; alpha?: number } = {}) {
  if (!emissionOf(c)) {
    c.save();
    c.globalCompositeOperation = 'screen'; c.globalAlpha = o.alpha ?? 0.6; c.filter = `blur(${o.radius ?? 32}px)`;
    draw(c);
    c.restore();
  }
  c.save(); draw(c); c.restore();
  // (after the sharp drawing: what `c` paints erases the glow under it)
  const g = emissionOf(c);
  if (g) { g.save(); g.globalAlpha *= o.alpha ?? 0.6; draw(g); g.restore(); }
}

/**
 * A lamp's light thrown as a cone from `from` (its mouth `w0` px wide) to `to` (`w1` wide): one flat, hard-edged
 * tone of the light's role (`alpha` 0.16), or `steps` of them falling off (a cel's falloff: steps of paint, never a
 * gradient).
 */
export function lightCone(c: CanvasRenderingContext2D, s: ColorScript, from: P, to: P, w0: number, w1: number, o: { role?: CelRole; steps?: number; alpha?: number } = {}) {
  const n = Math.max(1, Math.round(o.steps ?? 1)), dx = to[0] - from[0], dy = to[1] - from[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, a = o.alpha ?? 0.16;
  const at = (u: number, side: number): P => { const hw = lerp(w0, w1, u) / 2; return [from[0] + dx * u + nx * hw * side, from[1] + dy * u + ny * hw * side]; };
  c.save();
  c.fillStyle = s.colors[o.role ?? 'practical'];
  for (let i = 0; i < n; i++) {
    // each step reaches less far, so the near end piles up brightest
    const u = 1 - i / n;
    c.globalAlpha = a / n * (1 + i * 0.4);
    c.beginPath(); c.moveTo(...at(0, -1)); c.lineTo(...at(0, 1)); c.lineTo(...at(u, 1)); c.lineTo(...at(u, -1)); c.closePath(); c.fill();
  }
  c.restore();
}

/**
 * An eclipse's corona (Kokuyō 38-58 s): `n` tapered rays standing out of a disc's rim in `bursts` (6) clumps with
 * gaps between them, longest at a clump's heart, each ray its own length (0.3-1 of `len`) and weight (0.25-1.5 of
 * `width`), a third of them flickering on ones, round a solid rim band of the same colour (the accent by default).
 */
export function corona(c: CanvasRenderingContext2D, s: ColorScript, at: P, r: number, t: number, o: { n?: number; len?: number; seed?: number; role?: CelRole; width?: number; alpha?: number; on?: number; bursts?: number } = {}) {
  const n = o.n ?? 96, len = o.len ?? 0.34 * r, seed = o.seed ?? 5, col = s.colors[o.role ?? 'accent'], wd = o.width ?? 4, al = o.alpha ?? 1, B = Math.max(1, Math.round(o.bursts ?? 6));
  const step = Math.floor(frameIdx(t) / Math.max(1, o.on ?? 1));
  // each burst's centre and its half-width (radians), seeded; a ray belongs to the burst it falls in, or to the sparse gaps
  // (no two alike: each its own place, spread and reach)
  const bursts = Array.from({ length: B }, (_, b) => ({ a: ((b + 0.9 * hash(b, seed, 7)) / B) * TAU, w: (TAU / B) * (0.08 + 0.4 * hash(b, seed, 8) ** 1.5), k: 0.45 + 0.55 * hash(b, seed, 9) }));
  c.save();
  c.globalAlpha = al;
  c.strokeStyle = col; c.lineWidth = Math.max(3, wd * 1.4);
  c.beginPath(); c.arc(at[0], at[1], r + c.lineWidth / 2, 0, TAU); c.stroke();
  for (let i = 0; i < n; i++) {
    const b = bursts[Math.floor(hash(i, seed, 10) * B)]!, inBurst = hash(i, seed, 4) < 0.62;
    // (most rays crowd a burst, densest at its heart; the rest are short strays in the gaps)
    const an = inBurst ? b.a + (hash(i, seed) - 0.5) * 2 * b.w * hash(i, seed, 6) : hash(i, seed) * TAU;
    const heart = inBurst ? 1 - Math.abs(an - b.a) / b.w : 0;
    const flick = hash(i, seed, 1) < 0.34 ? 0.55 + 0.45 * hash(i, seed, step) : 1;
    const l = len * (inBurst ? b.k * (0.3 + 0.7 * Math.max(heart, hash(i, seed, 2)) ** 1.4) : 0.18 + 0.2 * hash(i, seed, 2)) * flick;
    const r0 = r * 1.01, cs = Math.cos(an), sn = Math.sin(an), w = wd * (0.25 + 1.25 * hash(i, seed, 3) ** 2) * (inBurst ? 1 : 0.6);
    brushStroke(c, [[at[0] + cs * r0, at[1] + sn * r0], [at[0] + cs * (r0 + l), at[1] + sn * (r0 + l)]], w, 0, col);
  }
  c.restore();
}

/**
 * A bank of scalloped cloud (Kokuyō's night sky, full_61): `rows` rows of overlapping puffs in the light's role at
 * a low alpha, denser toward the front, their feet cut flat, drifting on the wind (`drift` px a second, on ones).
 */
export function cloudBank(c: CanvasRenderingContext2D, s: ColorScript, rect: Rect, t: number, o: { seed?: number; puffs?: number; rows?: number; role?: CelRole; alpha?: number; drift?: number } = {}) {
  const [x, y, w, h] = rect, rows = o.rows ?? 3, puffs = o.puffs ?? 7, seed = o.seed ?? 3, al = o.alpha ?? 0.16, dx = (o.drift ?? 6) * t;
  c.save();
  c.fillStyle = s.colors[o.role ?? 'moon'];
  for (let r = 0; r < rows; r++) {
    const foot = y + (h * (r + 1)) / rows, ry = (h / rows) * 0.95;
    c.save();
    c.beginPath(); c.rect(x - w, y - h, w * 3, foot - y + h); c.clip();
    c.globalAlpha = al * (0.55 + (0.45 * (r + 1)) / rows);
    c.beginPath();
    for (let i = 0; i < puffs; i++) {
      const u = (i + 0.5 * hash(i, r, seed)) / puffs, rx = (w / puffs) * (0.8 + 0.7 * hash(i, r, seed + 1));
      const cx = x + u * w + dx * (0.6 + 0.4 * r / rows) + (r % 2) * (w / puffs) * 0.45, cy = foot - ry * (0.15 + 0.35 * hash(i, r, seed + 2));
      c.moveTo(cx + rx, cy); c.ellipse(cx, cy, rx, ry * (0.6 + 0.4 * hash(i, r, seed + 3)), 0, 0, TAU);
    }
    c.fill();
    c.restore();
  }
  c.restore();
}

// ---- drawings on a cadence ----

// (cadence(t, n), the film's one way to draw on twos or threes, is util.ts's; every drawing here steps on it)

/** A drawing of a shot: its id (the same id again is a swap back, not a new drawing) and when it goes up. */
export interface DrawingKey { id: string; at: number }

/** Distinct drawings a shot may hold (html-anime-timing): 3 in every shot, 8 in the one sakuga. */
export const DRAWING_BUDGET = { shot: 3, sakuga: 8 } as const;

/**
 * A shot's drawings (limited animation): which one shows at t, swapped on frame boundaries, each up at least `hold`
 * frames (default 2: a drawing on twos at the fastest; a calm shot's hold 15 or more). It refuses, in the BROWSER
 * LOG, a drawing past `budget` distinct ones (default 3: DRAWING_BUDGET), and logs each swap as a motion event
 * (`drawing`: id, i, t), which the factory's sound cues can land on.
 */
export class Drawings {
  private keys: { id: string; frame: number }[] = [];
  private logged = false;
  constructor(keys: DrawingKey[], private o: { budget?: number; hold?: number; scene?: string } = {}) {
    if (!keys.length || keys.some((k) => !Number.isFinite(k.at) || !k.id)) throw new Error('Drawings: keys need an id and a finite at each (a word not found gives undefined)');
    const budget = Math.max(1, o.budget ?? DRAWING_BUDGET.shot), hold = Math.max(1, Math.round(o.hold ?? 2)), ids = new Set<string>();
    for (const k of [...keys].sort((a, b) => a.at - b.at)) {
      if (!ids.has(k.id) && ids.size >= budget) {
        console.warn(`cel: ${o.scene || motionScene() || 'a shot'} has more than ${budget} drawings: "${k.id}" and the ones after it are refused (limited animation: 3 drawings a shot, 8 in the sakuga)`);
        break;
      }
      const prev = this.keys[this.keys.length - 1];
      // (a swap that comes too soon waits until the drawing before it has been up `hold` frames)
      this.keys.push({ id: k.id, frame: prev ? Math.max(frameIdx(k.at), prev.frame + hold) : frameIdx(k.at) });
      ids.add(k.id);
    }
  }

  /** The drawings as they swap: id and frame, in order. */
  get swaps(): readonly { id: string; frame: number }[] { return this.keys; }

  /** The drawing up at t: its id, its index among the swaps, and how long it has been up (seconds; 0 on its first frame). */
  at(t: number): { id: string; i: number; since: number } {
    if (!this.logged) this.log();
    const f = frameIdx(t), K = this.keys;
    let i = 0;
    while (i + 1 < K.length && K[i + 1]!.frame <= f) i++;
    return { id: K[i]!.id, i, since: Math.max(0, f - K[i]!.frame) / FPS };
  }

  private log() {
    const scene = this.o.scene || motionScene();
    if (!scene) return;
    this.logged = true;
    this.keys.forEach((k, i) => logMotion({ k: 'drawing', id: k.id, i, t: k.frame / FPS, scene }));
  }
}

export type SakugaPhase = 'before' | 'pause' | 'action' | 'smear' | 'settle' | 'hold';
export interface SakugaOpts {
  /** Frames of held stillness before the word (default 4: the drawing before, its lights out, nothing moving but the weather). */
  pause?: number;
  /** Black frames instead of the pause (2-7: Kokuyō's 27.77 s and 53.93 s; at most 8). */
  black?: number;
  /** The action's drawings (default 3, at most 5), from the word. */
  action?: number;
  /** Frames each action drawing holds (default 2: twos). */
  on?: number;
  /** Smear frames after the action (default 1; 0-2): the last action drawing echoed along its travel (smear). */
  smears?: number;
  /** Frames the settled drawing holds before the shot may cut (default 15, never under 15: half a second). */
  hold?: number;
}
export interface Sakuga {
  phase: SakugaPhase;
  /** The drawing to show: 0 before and through the pause, 1..action through the action and its smear, action + 1 settled. */
  drawing: number;
  /** Frames into the phase (before: frames until the pause, a negative count). */
  k: number;
  /** True on a black pause frame: draw nothing (or return { fade: 1 }). */
  black: boolean;
  /** When the settled drawing lands, and the earliest the shot may cut (its hold done). */
  settled: number;
  cut: number;
}

/**
 * The expensive shot's anatomy, from the word (`said`: the hit's own frame): a pause before it (`pause` frames held,
 * or `black` frames), the action's drawings on twos from the word, 1-2 smear frames, the settled drawing, its hold.
 * Everything the scene needs to draw the hit, as a function of t; the camera stays locked but for its shake.
 */
export function sakuga(t: number, said: number, o: SakugaOpts = {}): Sakuga {
  if (!Number.isFinite(said)) throw new Error('sakuga: said is not a time (a word not found gives undefined: give it a fallback)');
  const h = frameIdx(said), black = clamp(Math.round(o.black ?? 0), 0, 8), pause = black > 0 ? black : Math.max(0, Math.round(o.pause ?? 4));
  const action = clamp(Math.round(o.action ?? 3), 1, 5), on = Math.max(1, Math.round(o.on ?? 2)), smears = clamp(Math.round(o.smears ?? 1), 0, 2), hold = Math.max(15, Math.round(o.hold ?? 15));
  const f = frameIdx(t), a1 = h + action * on, settle = a1 + smears;
  const at = (phase: SakugaPhase, drawing: number, k: number): Sakuga => ({ phase, drawing, k, black: phase === 'pause' && black > 0, settled: settle / FPS, cut: (settle + hold) / FPS });
  if (f < h - pause) return at('before', 0, f - (h - pause));
  if (f < h) return at('pause', 0, f - (h - pause));
  if (f < a1) return at('action', 1 + Math.floor((f - h) / on), f - h);
  if (f < settle) return at('smear', action, f - a1);
  if (f === settle) return at('settle', action + 1, 0);
  return at('hold', action + 1, f - settle);
}

/**
 * A smear frame: the drawing (draw(c) draws it at `to`) with `copies` echoes back along its travel toward `from`,
 * each fainter by `falloff` (Kokuyō's afterimage: 3 stepped copies), or `mode: 'stretch'`, the one drawing
 * stretched `stretch` times along the travel about its middle (the skill's smear), never a blur.
 */
export function smear(c: CanvasRenderingContext2D, draw: (c: CanvasRenderingContext2D) => void, from: P, to: P, o: { mode?: 'echo' | 'stretch'; copies?: number; falloff?: number; stretch?: number } = {}) {
  const dx = from[0] - to[0], dy = from[1] - to[1];
  if (o.mode === 'stretch') {
    const k = Math.max(1, o.stretch ?? 1.6), a = Math.atan2(dy, dx), m: P = [to[0] + dx / 2, to[1] + dy / 2];
    c.save();
    c.translate(m[0], m[1]); c.rotate(a); c.scale(k, 1 / Math.sqrt(k)); c.rotate(-a); c.translate(-to[0], -to[1]);
    draw(c);
    c.restore();
    return;
  }
  const n = Math.max(1, Math.round(o.copies ?? 3)), fo = clamp(o.falloff ?? 0.55, 0, 1);
  for (let j = n; j >= 1; j--) {
    c.save();
    c.globalAlpha *= Math.pow(fo, j);
    c.translate((dx * j) / n, (dy * j) / n);
    draw(c);
    c.restore();
  }
  draw(c);
}

/**
 * The hold push (html-anime-camera): 1 to 1.06 (`by`) over the shot on in-out quad, toward `at` (a sheet point that
 * stays on its spot), from the framing `from` (default the sheet as the screen): keys for a Cam2D with `creep: 0`.
 * The establish or the aftermath only; the sakuga shot is locked.
 */
export function holdPush(t0: number, t1: number, at: P = [W / 2, H / 2], o: { from?: { x: number; y: number; z: number }; by?: number } = {}): CamKey[] {
  const a = o.from ?? { x: W / 2, y: H / 2, z: 1 }, z1 = a.z * (o.by ?? 1.06);
  return [{ t: t0, x: a.x, y: a.y, z: a.z }, { t: t1, x: at[0] + ((a.x - at[0]) * a.z) / z1, y: at[1] + ((a.y - at[1]) * a.z) / z1, z: z1, move: t1 - t0, ease: ease.inOutQuad }];
}

// ---- seeded fields, on ones ----

/**
 * Rain (html-anime's roof, measured): straight strokes in the script's line on three layers of parallax, the near one
 * at alpha 0.45 (`layers` [near, far]), 1.3x `len` (92 px) and 1.4x as fast, the far one at 0.27, a half as long,
 * thinner and slower, the middle between; 11.3 degrees off the vertical, falling to the left, 2 px, 180 px a second; on ones (`step` 2 or 4 steps them, as the site's CSS rain does). Seeded.
 */
export function rainField(c: CanvasRenderingContext2D, s: ColorScript, rect: Rect, t: number, o: { seed?: number; n?: number; angle?: number; len?: number; width?: number; speed?: number; layers?: [number, number]; step?: number; role?: CelRole } = {}) {
  const [x0, y0, w, h] = rect, seed = o.seed ?? 1, n = o.n ?? 28, an = o.angle ?? (11.3 * Math.PI) / 180, len = o.len ?? 92, wd = o.width ?? 2, speed = o.speed ?? 180;
  const [aNear, aFar] = o.layers ?? [0.45, 0.27], tt = cadence(t, o.step ?? 1), dx = -Math.sin(an), dy = Math.cos(an), col = roleRGB(s, o.role ?? 'line');
  c.save();
  c.lineCap = 'butt';
  for (const [li, al] of [[2, aFar], [1, (aFar + aNear) / 2], [0, aNear]] as const) {
    const k = [1.3, 0.85, 0.48][li]!, count = Math.round(n * [0.6, 0.8, 0.9][li]!), L = len * k, sp = speed * [1.4, 0.9, 0.55][li]!, span = h + L * dy;
    c.lineWidth = wd * [1.1, 0.8, 0.55][li]!;
    // three alpha buckets a layer: the strokes vary without a stroke() call each
    for (let b = 0; b < 3; b++) {
      c.strokeStyle = cssOf(col, al * (0.6 + 0.2 * b));
      c.beginPath();
      for (let i = b; i < count; i += 3) {
        const l = L * (0.6 + 0.6 * hash(i, li, seed + 3)), v = sp * (0.85 + 0.3 * hash(i, li, seed + 4));
        const yHead = y0 - L + ((((hash(i, li, seed + 1) * span + v * tt) % span) + span) % span) + L;
        // (the column drifts with the fall's slant and wraps across the rect)
        const xHead = x0 + ((((hash(i, li, seed) * w + (dx / dy) * (yHead - y0)) % w) + w) % w);
        c.moveTo(xHead, yHead); c.lineTo(xHead - dx * l, yHead - dy * l);
      }
      c.stroke();
    }
  }
  c.restore();
}

/**
 * Sparks from `at` at t0, on ones: `n` short streaks along their seeded velocities (`speed` px a second, within
 * `spread` [a0, a1] radians, or all round), falling under `gravity`, each dying over its own share of `life` (0.3 s).
 */
export function sparkField(c: CanvasRenderingContext2D, s: ColorScript, at: P, t: number, t0: number | undefined, o: { seed?: number; n?: number; speed?: number; life?: number; role?: CelRole; spread?: [number, number]; gravity?: number; width?: number } = {}) {
  if (t0 === undefined || !Number.isFinite(t0) || t < t0) return;
  const n = o.n ?? 24, seed = o.seed ?? 7, life = o.life ?? 0.3, g = o.gravity ?? 1400, wd = o.width ?? 3, tau = t - t0, col = s.colors[o.role ?? 'practical'];
  logEnter('sparks', 'pop', t0, t0 + life);
  if (tau > life * 1.3) return;
  for (let i = 0; i < n; i++) {
    const li = life * (0.5 + 0.8 * hash(i, seed, 2));
    if (tau >= li) continue;
    const an = o.spread ? lerp(o.spread[0], o.spread[1], hash(i, seed)) : hash(i, seed) * TAU, v = (o.speed ?? 900) * (0.35 + 0.65 * hash(i, seed, 1));
    const vx = Math.cos(an) * v, vy = Math.sin(an) * v + g * tau, x = at[0] + Math.cos(an) * v * tau, y = at[1] + Math.sin(an) * v * tau + 0.5 * g * tau * tau;
    // a streak as long as two frames of its travel
    const k = 2 / FPS;
    brushStroke(c, [[x - vx * k, y - vy * k], [x, y]], 0, wd * (1 - tau / li), col, { taper: [0, 0.2] });
  }
}

/**
 * Speed lines (inside the sakuga shot only, few and straight): `focus` wedges from the frame's edge toward `at` in
 * clusters with gaps between them, stopping short of it (`clear` px), each thick at the edge and pointed at the centre; or `parallel` long
 * lines at `angle` across `rect`. Re-drawn every `on` frames (3: they jump as an animator's do). Context px.
 */
export function speedLines(c: CanvasRenderingContext2D, s: ColorScript, t: number, o: { mode: 'focus' | 'parallel'; at?: P; angle?: number; n?: number; seed?: number; weight?: [number, number]; on?: number; role?: CelRole; alpha?: number; clear?: number; rect?: Rect }) {
  const step = Math.floor(frameIdx(t) / Math.max(1, o.on ?? 1)), seed = (o.seed ?? 11) + step * 7919, [w0, w1] = o.weight ?? [2, 10];
  const col = paint(s, o.role ?? 'line', { alpha: o.alpha ?? 1 }), [x, y, w, h] = o.rect ?? [0, 0, W, H];
  if (o.mode === 'focus') {
    const at = o.at ?? [x + w / 2, y + h / 2], n = o.n ?? 64, clear = o.clear ?? 0.28 * Math.min(w, h);
    // (clusters: 6-9 bundles round the frame, each its own spread and weight, the gaps between them empty)
    const K = 6 + Math.floor(hash(seed, 1) * 4), base = o.seed ?? 11;
    for (let i = 0; i < n; i++) {
      if (hash(i, seed, 1) < 0.2) continue;
      const k = i % K, an = ((k + 0.7 * hash(k, base, 4)) / K) * TAU + (hash(i, seed) - 0.5) * (TAU / K) * (0.25 + 0.35 * hash(k, base, 5));
      const cs = Math.cos(an), sn = Math.sin(an), r0 = clear * (1 + 0.6 * hash(i, seed, 2));
      // its root on the frame's edge: where the ray from `at` leaves the rect, and a little past
      const tx = cs > 0 ? (x + w - at[0]) / cs : cs < 0 ? (x - at[0]) / cs : Infinity, ty = sn > 0 ? (y + h - at[1]) / sn : sn < 0 ? (y - at[1]) / sn : Infinity, edge = Math.min(tx, ty) + 20;
      if (edge <= r0) continue;
      brushStroke(c, [[at[0] + cs * edge, at[1] + sn * edge], [at[0] + cs * r0, at[1] + sn * r0]], lerp(w0, w1, hash(i, seed, 3)) * (0.7 + 0.6 * hash(k, base, 6)), 0, col);
    }
    return;
  }
  const an = o.angle ?? -0.35, n = o.n ?? 22, cs = Math.cos(an), sn = Math.sin(an), diag = Math.hypot(w, h);
  // (kept inside the rect: lines along a thing's travel stay round the thing)
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
  for (let i = 0; i < n; i++) {
    // each line at its own offset across the travel, its own length and place along it
    const off = (hash(i, seed) - 0.5) * diag, along = (hash(i, seed, 1) - 0.5) * diag * 0.6, l = diag * (0.25 + 0.55 * hash(i, seed, 2));
    const mx = x + w / 2 - sn * off + cs * along, my = y + h / 2 + cs * off + sn * along;
    brushStroke(c, [[mx - (cs * l) / 2, my - (sn * l) / 2], [mx + (cs * l) / 2, my + (sn * l) / 2]], lerp(w0, w1, hash(i, seed, 3)), lerp(w0, w1, hash(i, seed, 3)), col, { taper: [0.3, 0.3] });
  }  c.restore();
}

interface Web { cracks: P[][][]; rings: { level: number; pts: P[] }[]; forks: { level: number; pts: P[] }[] }
const webs = new Map<string, Web>();
/** A jagged run from a to b: `n` inner points pushed off the line by up to `jag` of its length each way (seeded). */
const jagged = (a: P, b: P, n: number, jag: number, seed: number, k: number): P[] => {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
  return Array.from({ length: n }, (_, i) => { const u = (i + 1) / (n + 1), off = (hash(k, i, seed) - 0.5) * 2 * jag * L; return [a[0] + dx * u - (dy / L) * off, a[1] + dy * u + (dx / L) * off] as P; });
};
/**
 * The crack web's geometry (cached): `branches` jagged radials from the strike point, each a run of points a step
 * (its corners kinked, never a straight polyline), forks off them, and the web's rings between neighbours.
 */
function webOf(at: P, r: number, steps: number, branches: number, seed: number, dir?: number): Web {
  const key = [at, r, steps, branches, seed, dir].join('|');
  const made = webs.get(key);
  if (made) return made;
  // (bounded: a strike point that moves every frame would otherwise keep a web a frame for the whole render)
  if (webs.size > 64) webs.clear();
  const cracks: P[][][] = [], rings: Web['rings'] = [], forks: Web['forks'] = [];
  const angles = Array.from({ length: branches }, (_, i) => ((i + 0.7 * hash(i, seed)) / branches) * TAU);
  for (let i = 0; i < branches; i++) {
    const runs: P[][] = [[at]];
    let an = angles[i]!, prev = at;
    // (a radial's own reach: some stop short of the rim, so the web is uneven)
    // (driven by a blow: the cracks run on along its line into the material, the ones back toward it stubs)
    const reach = r * (0.72 + 0.34 * hash(i, seed, 9)) * (dir === undefined ? 1 : 0.22 + 0.78 * Math.max(0, Math.cos(an - dir)) ** 1.5);
    for (let k = 1; k <= steps; k++) {
      an += (hash(i, k, seed) - 0.5) * 0.55;
      const rr = reach * Math.pow(k / steps, 0.8) * (0.9 + 0.16 * hash(i, k, seed + 1)), p: P = [at[0] + Math.cos(an) * rr, at[1] + Math.sin(an) * rr];
      runs.push([...jagged(prev, p, 2, 0.08, seed + 20 + i, k), p]);
      if (k < steps && k > 1 && hash(i, k, seed + 2) < 0.3) {
        // a fork kinks off at a sharp angle and runs a third of the radius, jagged
        const fa = an + (hash(i, k, seed + 3) < 0.5 ? -1 : 1) * (0.45 + 0.5 * hash(i, k, seed + 4)), fl = r * (0.18 + 0.2 * hash(i, k, seed + 5));
        const e: P = [p[0] + Math.cos(fa) * fl, p[1] + Math.sin(fa) * fl];
        forks.push({ level: k + 1, pts: [p, ...jagged(p, e, 3, 0.2, seed + 40 + i, k), e] });
      }
      prev = p;
    }
    cracks.push(runs);
  }
  // the web's rings: from a crack's point at a level to its neighbour's, bowed toward the centre and kinked
  for (let k = 2; k <= steps; k++) for (let i = 0; i < branches; i++) {
    if (k < 3 || hash(i, k, seed + 6) > 0.3) continue;
    const ra = cracks[i]![k]!, rb = cracks[(i + 1) % branches]![k]!, a = ra[ra.length - 1]!, b = rb[rb.length - 1]!;
    const toC = 0.12 + 0.1 * hash(i, k, seed + 7), m: P = [lerp(lerp(a[0], b[0], 0.5), at[0], toC), lerp(lerp(a[1], b[1], 0.5), at[1], toC)];
    rings.push({ level: k, pts: [a, ...jagged(a, m, 1, 0.12, seed + 60 + i, k), m, ...jagged(m, b, 1, 0.12, seed + 80 + i, k), b] });
  }
  const web = { cracks, rings, forks };
  webs.set(key, web);
  return web;
}

/** A bolt from a to b by midpoint displacement: `levels` halvings, each pushing its midpoint off the line by up to `disp` of its length. */
function bolt(a: P, b: P, levels: number, disp: number, seed: number): P[] {
  let pts: P[] = [a, b];
  for (let l = 0; l < levels; l++) {
    const next: P[] = [pts[0]!];
    for (let i = 0; i + 1 < pts.length; i++) {
      const p = pts[i]!, q = pts[i + 1]!, dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy) || 1, off = (hash(l, i, seed) - 0.5) * 2 * disp * L;
      next.push([(p[0] + q[0]) / 2 - (dy / L) * off, (p[1] + q[1]) / 2 + (dx / L) * off], q);
    }
    pts = next;
  }
  return pts;
}

/**
 * Inks a set of lines as light (a glow pass in `col`, then a white-hot core a third as wide: Kokuyō's cracks of
 * light) or, `fissure`, as a crack in a material (a dark fissure in the script's darkest role with a hair of lit lip
 * on the side toward `lip`, radians). Each line [pts, w0, w1].
 */
function inkCracks(c: CanvasRenderingContext2D, s: ColorScript, lines: [P[], number, number][], col: string, o: { fissure?: boolean; glow?: number; lip?: number }) {
  if (o.fissure) {
    const dark = s.colors[darkest(s)], lit = s.colors[lightest(s)], lx = Math.cos(o.lip ?? -Math.PI / 2) * 1.6, ly = Math.sin(o.lip ?? -Math.PI / 2) * 1.6;
    c.save(); c.globalAlpha = 0.7;
    for (const [pts, w0] of lines) brushStroke(c, pts.map(([x, y]) => [x + lx * Math.max(1, w0 / 3), y + ly * Math.max(1, w0 / 3)] as P), Math.max(1, w0 * 0.25), 0.4, lit);
    c.restore();
    for (const [pts, w0, w1] of lines) brushStroke(c, pts, w0, w1, dark);
    // spall: chips knocked out of the face at the main fissures' kinks, dark, as wide as the crack there
    c.fillStyle = dark;
    lines.slice(0, 12).forEach(([pts, w0], j) => pts.forEach((p, i) => {
      if (i === 0 || i % 3 || hash(i, j, 77) > 0.5) return;
      const r = w0 * (1 - i / pts.length) * (0.9 + 1.2 * hash(i, j, 78)), a = hash(i, j, 79) * TAU;
      c.beginPath(); for (let q = 0; q < 4; q++) { const b = a + (q / 4) * TAU + hash(i, q, 80) * 0.8; c[q ? 'lineTo' : 'moveTo'](p[0] + Math.cos(b) * r, p[1] + Math.sin(b) * r); } c.closePath(); c.fill();
    }));
    return;
  }
  c.save();
  c.shadowColor = col; c.shadowBlur = o.glow ?? 18;
  for (const [pts, w0, w1] of lines) brushStroke(c, pts, w0, w1, col);
  c.restore();
  const core = s.colors[lightest(s)];
  for (const [pts, w0, w1] of lines) brushStroke(c, pts, Math.max(1, w0 * 0.38), Math.max(0.5, w1 * 0.38), core);
}

/**
 * A crack web spreading from the strike point `at` over a disc of radius r in steps (Kokuyō 44-46 s on the blade,
 * 58-59 s on the moon): one step a time in `steps` (the said words or the SFX's onsets), each landing whole and hot
 * for two frames. Each radial is one inked polygon narrowing from `width` (7 px) at the strike to a hair at its tip,
 * its corners kinked; forks branch off it, thinner by their depth; thin kinked rings join neighbours (a spider's web).
 * Drawn as light (a glow under a white-hot core: a crack the light behind shows through) or, `fissure: true`, as a
 * crack in a material (concrete, steel, glass: a dark fissure with a lit lip on the side toward `lip`, radians).
 * `tendrils` lightning bolts (midpoint displacement, forked, glowing) run from the disc's rim out past the frame's
 * edge (`reach`, default 2200 px), each living `flicker` frames (2) before another takes its place; a bolt that
 * would cross one of `avoid` (rects: the type) is not drawn. `dir` (radians): the blow's direction; the web runs on
 * along it from the strike, the radials back toward the blow short. Returns the tips (the radials' ends so far).
 */
export function crackWeb(c: CanvasRenderingContext2D, s: ColorScript, at: P, r: number, t: number, steps: number[], o: { seed?: number; branches?: number; flicker?: number; role?: CelRole; width?: number; tendrils?: number; reach?: number; rim?: P; fissure?: boolean; lip?: number; glow?: number; avoid?: Rect[]; dir?: number } = {}): { tips: P[] } {
  const ts = steps.filter(Number.isFinite).sort((a, b) => a - b), S = ts.length;
  if (!S) return { tips: [] };
  const f = frameIdx(t), m = ts.filter((x) => frameIdx(x) <= f).length;
  if (!m) return { tips: [] };
  logEnter('cracks', 'build', ts[0], ts[S - 1]!);
  const seed = o.seed ?? 13, web = webOf(at, r, S, o.branches ?? 9, seed, o.dir), wd = o.width ?? 7, col = s.colors[o.role ?? 'practical'];
  const hot = f - frameIdx(ts[m - 1]!) < 2 ? 1.45 : 1;
  const lines: [P[], number, number][] = [];
  for (const runs of web.cracks) lines.push([runs.slice(0, m + 1).flat(), wd * hot, 1]);
  for (const ring of web.rings) if (ring.level <= m) lines.push([ring.pts, wd * 0.3, wd * 0.3]);
  for (const fk of web.forks) if (fk.level <= m) lines.push([fk.pts, wd * 0.55 * Math.pow(1 - (fk.level - 1) / (S + 1), 1.5), 0.6]);
  const tips = web.cracks.map((runs) => { const run = runs[m]!; return run[run.length - 1]!; });
  const nT = o.tendrils ?? 0;
  if (nT > 0) {
    // lightning from the rim (the disc round `rim`, default `at`) out past the frame: re-seeded every `flicker` frames
    const fl = Math.max(1, o.flicker ?? 2), st = Math.floor(f / fl), reach = o.reach ?? 2200, C = o.rim ?? at;
    const hits = (pts: P[]) => (o.avoid ?? []).some(([x, y, w, h]) => pts.some(([px, py]) => px > x && px < x + w && py > y && py < y + h));
    for (let j = 0; j < nT; j++) {
      if (hash(j, st, seed + 9) < 0.3) continue;
      const an = ((j + 0.8 * hash(j, seed + 10)) / nT) * TAU + (hash(j, st, seed + 11) - 0.5) * 0.5, far = reach * (0.7 + 0.3 * hash(j, st, seed + 12));
      const a: P = [C[0] + Math.cos(an) * r * 0.99, C[1] + Math.sin(an) * r * 0.99], b: P = [C[0] + Math.cos(an) * far, C[1] + Math.sin(an) * far];
      const main = bolt(a, b, 6, 0.2, seed * 31 + st * 7 + j);
      if (hits(main)) continue;
      lines.push([main, wd * 0.55, 0.8]);
      // its forks: off its first half, each a shorter bolt of its own, thinner by depth
      for (let q = 0; q < 2; q++) {
        const k = Math.floor(main.length * (0.12 + 0.35 * hash(j, q, st + seed + 13))), p = main[k]!, fa = an + (hash(j, q, st + seed + 14) < 0.5 ? -1 : 1) * (0.35 + 0.4 * hash(j, q, seed + 15)), L = r * (0.5 + 0.8 * hash(j, q, st + seed + 16));
        const br = bolt(p, [p[0] + Math.cos(fa) * L, p[1] + Math.sin(fa) * L], 4, 0.22, seed * 17 + st + j * 5 + q);
        if (!hits(br)) lines.push([br, wd * 0.3, 0.5]);
      }
    }
  }
  inkCracks(c, s, lines, col, { fissure: o.fissure, glow: o.glow, lip: o.lip });
  return { tips };
}

interface Shard { pts: P[]; c: P; dir: P; v: number; spin: number }
const shardSets = new Map<string, Shard[]>();
/** A polygon cut into 2n angular pieces round its centroid: n wedges, each broken across at a seeded share of its reach (cached). */
function shardsOf(poly: P[], n: number, seed: number): Shard[] {
  const key = JSON.stringify([poly, n, seed]);
  const made = shardSets.get(key);
  if (made) return made;
  if (shardSets.size > 64) shardSets.clear();
  const C: P = [poly.reduce((a, p) => a + p[0], 0) / poly.length, poly.reduce((a, p) => a + p[1], 0) / poly.length];
  // the polygon's reach from C along an angle (the ray's farthest crossing)
  const reach = (an: number) => {
    const dx = Math.cos(an), dy = Math.sin(an);
    let best = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]!, b = poly[(i + 1) % poly.length]!, ex = b[0] - a[0], ey = b[1] - a[1], den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const u = ((a[0] - C[0]) * ey - (a[1] - C[1]) * ex) / den, v = ((a[0] - C[0]) * dy - (a[1] - C[1]) * dx) / den;
      if (u > 0 && v >= 0 && v <= 1) best = Math.max(best, u);
    }
    return best;
  };
  const cuts = Array.from({ length: n }, (_, i) => ((i + 0.8 * hash(i, seed)) / n) * TAU);
  const out: Shard[] = [];
  const at = (an: number, k: number): P => { const r = reach(an) * k; return [C[0] + Math.cos(an) * r, C[1] + Math.sin(an) * r]; };
  for (let i = 0; i < n; i++) {
    const a0 = cuts[i]!, a1 = i + 1 < n ? cuts[i + 1]! : cuts[0]! + TAU, br = 0.35 + 0.35 * hash(i, seed, 1), jag = 0.08 * (hash(i, seed, 2) - 0.5);
    const arc = (k: number) => [0, 0.5, 1].map((u) => at(lerp(a0, a1, u), u === 0.5 ? k + jag : k));
    const innerEdge = arc(br), outerEdge = arc(1);
    const pieces = [[C, ...innerEdge], [...innerEdge, ...outerEdge.reverse()]];
    for (const pts of pieces) {
      const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length, d = Math.hypot(cx - C[0], cy - C[1]) || 1;
      const j = out.length, ja = (hash(j, seed, 3) - 0.5) * 0.5, ux = (cx - C[0]) / d, uy = (cy - C[1]) / d;
      out.push({ pts, c: [cx, cy], dir: [ux * Math.cos(ja) - uy * Math.sin(ja), ux * Math.sin(ja) + uy * Math.cos(ja)], v: 0.6 + 0.8 * hash(j, seed, 4), spin: (hash(j, seed, 5) - 0.5) * 2 });
    }
  }
  shardSets.set(key, out);
  return out;
}

/**
 * The shatter (Kokuyō 58.5-59.9 s): the polygon (a disc, a lock's face, a floor of a chart) broken into angular
 * pieces that fly out from its centre from t0 (`v` px a second, slowing), turning (`spin`), shrinking a little and
 * fading over `fade` s (0.9); each a flat fill (`role`, default 'ink') with a rim of the script's light on the edges
 * that face the light (`light`, default the centre it breaks from: the light it reveals). `drag` (a second) slows
 * them in the air instead, so a long `fade` leaves them hanging in the frame, still turning (an aftermath held).
 * Draw that light first, under it. Nothing before t0 (draw the whole shape yourself until then). `push` (a unit
 * vector) bends their flight toward a blow's way; `fill` paints them in the broken thing's own colour.
 */
export function shards(c: CanvasRenderingContext2D, s: ColorScript, poly: P[], t: number, t0: number | undefined, o: { push?: P; fill?: string; seed?: number; n?: number; v?: number; spin?: number; fade?: number; role?: CelRole; rim?: number; gravity?: number; light?: P; drag?: number } = {}) {
  if (t0 === undefined || !Number.isFinite(t0) || t < t0 || poly.length < 3) return;
  const fade = o.fade ?? 0.9, tau = t - t0;
  logEnter('shards', 'pop', t0, t0 + fade);
  if (tau >= fade) return;
  const set = shardsOf(poly, Math.max(2, o.n ?? 9), o.seed ?? 21), v = o.v ?? 520, spin = o.spin ?? 3, g = o.gravity ?? 0, u = tau / fade;
  const C: P = [poly.reduce((a, p) => a + p[0], 0) / poly.length, poly.reduce((a, p) => a + p[1], 0) / poly.length], L = o.light ?? C;
  c.save();
  for (const p of set) {
    // (a blow's shards fly on the way it struck: each one's own way bent toward `push`)
    const pd: P = o.push ? (() => { const x = p.dir[0] + o.push![0] * 1.3, y = p.dir[1] + o.push![1] * 1.3, l = Math.hypot(x, y) || 1; return [x / l, y / l] as P; })() : p.dir;
    const d = o.drag ? (v * p.v * (1 - Math.exp(-o.drag * tau))) / o.drag : v * p.v * tau * (1 - 0.35 * u), sc = 1 - 0.3 * u, x = p.c[0] + pd[0] * d, y = p.c[1] + pd[1] * d + 0.5 * g * tau * tau, rot = spin * p.spin * tau;
    c.save();
    c.globalAlpha = 1 - u * u;
    c.translate(x, y); c.rotate(rot); c.scale(sc, sc); c.translate(-p.c[0], -p.c[1]);
    // (the light's direction in the shard's own turned frame)
    const la = Math.atan2(L[1] - y, L[0] - x) - rot;
    litPiece(c, s, p.pts, o.role ?? 'ink', o.rim ?? 2, [Math.cos(la), Math.sin(la)], false, o.fill);
    c.restore();
  }
  c.restore();
}

/** A flat piece in `role` with a rim of the script's lightest role on the edges whose outward normal faces `toLight` (a unit vector). */
function litPiece(c: CanvasRenderingContext2D, s: ColorScript, pts: P[], role: CelRole, rim: number, toLight: P, one = false, fill?: string) {
  c.fillStyle = fill ?? s.colors[role];
  c.fill(pathOf(pts));
  if (one) {
    // (a thrown piece's second tone: the facet toward the light, from its centre to its most lit edge)
    const fc = pts.map((a, i) => { const b = pts[(i + 1) % pts.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return ((b[1] - a[1]) / L) * (areaOf(pts) >= 0 ? 1 : -1) * toLight[0] - ((b[0] - a[0]) / L) * (areaOf(pts) >= 0 ? 1 : -1) * toLight[1]; });
    const bi = fc.indexOf(Math.max(...fc)), cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    c.fillStyle = paint(s, role, { mix: lightest(s), k: 0.3 });
    c.beginPath(); c.moveTo(cx, cy); c.lineTo(...pts[bi]!); c.lineTo(...pts[(bi + 1) % pts.length]!); c.closePath(); c.fill();
  }
  if (!(rim > 0)) return;
  const out = areaOf(pts) >= 0 ? 1 : -1;
  c.strokeStyle = s.colors[lightest(s)]; c.lineWidth = rim; c.lineCap = 'round';
  // (each edge's facing; `one`: only the edge that faces the light most, a single highlight)
  const face = pts.map((a, i) => { const b = pts[(i + 1) % pts.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return ((b[1] - a[1]) / L) * out * toLight[0] - ((b[0] - a[0]) / L) * out * toLight[1]; });
  const best = face.indexOf(Math.max(...face));
  c.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
    if (one ? i === best && face[i]! > 0 : face[i]! > 0.2) { c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); }
  }
  c.stroke();
}

/**
 * Debris thrown from `from` at t0 (a bolt sheared, a strike's chips; Kokuyō's shards round the moon): `n` (10)
 * angular 4-6-sided pieces `size` [20, 70] px long, each thrown along its seeded line within `spread` (radians, all
 * round by default) at up to `speed` px a second, slowed by the air (`drag` a second) and pulled by `gravity`,
 * long along its throw and turned to it, spinning slowly; a dark flat fill (`role`, 'ink') with a 2 px rim of the
 * script's light on the side facing `light` (default `from`), fading over the last third of `life` (1.6 s). Seeded, pure in t.
 */
export function debris(c: CanvasRenderingContext2D, s: ColorScript, from: P, t: number, t0: number | undefined, o: { seed?: number; n?: number; size?: [number, number]; speed?: number; spread?: [number, number]; drag?: number; gravity?: number; life?: number; role?: CelRole; rim?: number; light?: P } = {}) {
  if (t0 === undefined || !Number.isFinite(t0) || t < t0) return;
  const life = o.life ?? 1.6, tau = t - t0, n = o.n ?? 10, seed = o.seed ?? 17, [s0, s1] = o.size ?? [20, 70], drag = o.drag ?? 2.2, g = o.gravity ?? 0, L = o.light ?? from;
  logEnter('debris', 'pop', t0, t0 + life);
  if (tau >= life) return;
  // distance under drag: v (1 - e^(-drag tau)) / drag
  const travel = (1 - Math.exp(-drag * tau)) / drag;
  c.save();
  for (let i = 0; i < n; i++) {
    const an = o.spread ? lerp(o.spread[0], o.spread[1], hash(i, seed)) : hash(i, seed) * TAU, v = (o.speed ?? 1400) * (0.35 + 0.65 * hash(i, seed, 1));
    const x = from[0] + Math.cos(an) * v * travel, y = from[1] + Math.sin(an) * v * travel + 0.5 * g * tau * tau;
    const len = lerp(s0, s1, hash(i, seed, 2)), sides = 4 + Math.floor(hash(i, seed, 3) * 3), rot = an + (hash(i, seed, 4) - 0.5) * 0.6 + (hash(i, seed, 5) - 0.5) * 2.4 * tau;
    // a piece: its corners round its centre at uneven angles and reaches, long along its throw
    // (convex: its corners at rising angles round an ellipse, each pushed a little in, never in past its neighbours)
    const pts: P[] = Array.from({ length: sides }, (_, j) => {
      const a = ((j + 0.5 * (hash(i, j, seed + 6) - 0.5)) / sides) * TAU, q = 0.82 + 0.18 * hash(i, j, seed + 7);
      return [Math.cos(a) * q * len * 0.5, Math.sin(a) * q * len * 0.34] as P;
    });
    c.save();
    c.globalAlpha = clamp((life - tau) / (life / 3));
    // its streak: where it was two frames ago, a thin tail in the script's light
    const back = Math.exp(-drag * tau) * v * (2 / FPS), sx = x - Math.cos(an) * back, sy = y - Math.sin(an) * back - g * tau * (2 / FPS);
    if (back > len * 0.4) { c.globalAlpha *= 0.5; brushStroke(c, [[sx, sy], [x, y]], 0, len * 0.3, s.colors[lightest(s)]); c.globalAlpha = clamp((life - tau) / (life / 3)); }
    c.translate(x, y); c.rotate(rot);
    const la = Math.atan2(L[1] - y, L[0] - x) - rot;
    litPiece(c, s, pts, o.role ?? 'ink', o.rim ?? 2, [Math.cos(la), Math.sin(la)], true);
    c.restore();
  }
  c.restore();
}

/**
 * A strike's smear (Kokuyō's blade trails, 57.0 s): a long ribbon along the arc round `at` of radius r from a0 to a1
 * (radians; it travels toward a1), its width `width` px (default a twelfth of r) swelling as sin^0.6 so both ends
 * are points and the tail thinner than the head; a saturated body (`band`, the accent) with a glow round it and a
 * white-hot core (`core`, the practical) a third as wide down its middle; `echoes` (2) fainter copies back along
 * the arc, and a dry-brush tail of `streaks` (4) broken lines behind it. Show it on the 1-2 frames before the impact
 * (or as the thing whips); context px. strikeArc(from, to) gives the arc between two points.
 */
export function arcSmear(c: CanvasRenderingContext2D, s: ColorScript, at: P, r: number, a0: number, a1: number, o: { width?: number; core?: CelRole; band?: CelRole; coreShare?: number; echoes?: number; streaks?: number; seed?: number; glow?: number } = {}) {
  const w = o.width ?? r / 12, span = a1 - a0, N = 64, seed = o.seed ?? 3, core = s.colors[o.core ?? 'practical'], body = s.colors[o.band ?? 'accent'];
  const th = (u: number) => w * Math.pow(Math.sin(Math.PI * clamp(u)), 0.6) * (0.45 + 0.55 * clamp(u));
  const ribbonOf = (b0: number, k: number): P[] => {
    const outer: P[] = [], inner: P[] = [];
    for (let i = 0; i <= N; i++) { const u = i / N, a = b0 + span * u, h = (th(u) * k) / 2; outer.push([at[0] + Math.cos(a) * (r + h), at[1] + Math.sin(a) * (r + h)]); inner.push([at[0] + Math.cos(a) * (r - h), at[1] + Math.sin(a) * (r - h)]); }
    return [...outer, ...inner.reverse()];
  };
  c.save();
  for (let j = Math.max(0, Math.round(o.echoes ?? 2)); j >= 1; j--) {
    c.globalAlpha = j === 1 ? 0.35 : 0.15;
    c.fillStyle = body;
    c.fill(pathOf(ribbonOf(a0 - span * 0.16 * j, 0.8)));
  }
  c.globalAlpha = 1;
  // the dry-brush tail: thin broken lines behind it, across its width
  const nS = Math.max(0, Math.round(o.streaks ?? 4));
  for (let k = 0; k < nS; k++) {
    const rr = r + (hash(k, seed) - 0.5) * w * 1.1, from = a0 - span * (0.3 + 0.4 * hash(k, seed, 1)), to = a0 + span * (0.2 + 0.35 * hash(k, seed, 2)), dashes = 3 + Math.floor(hash(k, seed, 3) * 3);
    for (let d = 0; d < dashes; d++) {
      const u0 = lerp(from, to, d / dashes), u1 = lerp(from, to, (d + 0.35 + 0.45 * hash(k, d, seed + 4)) / dashes);
      brushStroke(c, Array.from({ length: 12 }, (_, i) => { const a = lerp(u0, u1, i / 11); return [at[0] + Math.cos(a) * rr, at[1] + Math.sin(a) * rr] as P; }), 1 + 2.5 * hash(k, d, seed + 5), 0.4, d % 2 ? core : body, { taper: [0.2, 0] });
    }
  }
  c.save();
  c.shadowColor = body; c.shadowBlur = o.glow ?? Math.max(10, w * 0.5);
  c.fillStyle = body;
  c.fill(pathOf(ribbonOf(a0, 1)));
  c.restore();
  c.fillStyle = core;
  c.fill(pathOf(ribbonOf(a0, clamp(o.coreShare ?? 0.36, 0.05, 1))));
  c.restore();
}

/**
 * The arc a strike travels from `from` to `to`, bowed `bend` (0.35) of its chord to its left (negative: to its
 * right): {at, r, a0, a1} for arcSmear (it travels toward `to`).
 */
export function strikeArc(from: P, to: P, bend = 0.35): { at: P; r: number; a0: number; a1: number } {
  const dx = to[0] - from[0], dy = to[1] - from[1], L = Math.hypot(dx, dy) || 1, b = Math.max(0.02, Math.abs(bend)) * L, sg = bend < 0 ? -1 : 1;
  // the circle through both ends whose sagitta is b: radius (L^2/4 + b^2) / 2b, its centre on the chord's bisector away from the bow
  const r = (L * L / 4 + b * b) / (2 * b), m: P = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], nx = (-dy / L) * sg, ny = (dx / L) * sg;
  const at: P = [m[0] + nx * (r - b), m[1] + ny * (r - b)];
  const a0 = Math.atan2(from[1] - at[1], from[0] - at[0]);
  let a1 = Math.atan2(to[1] - at[1], to[0] - at[0]);
  // (the short way round, through the bow)
  while (a1 - a0 > Math.PI) a1 -= TAU;
  while (a0 - a1 > Math.PI) a1 += TAU;
  return { at, r, a0, a1 };
}

/** The convex hull of points (monotone chain), clockwise on screen. @internal */
export function hullOf(pts: P[]): P[] {
  const q = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (q.length < 3) return q;
  const cross = (o: P, a: P, b: P) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: P[]) => { const h: P[] = []; for (const p of list) { while (h.length >= 2 && cross(h[h.length - 2]!, h[h.length - 1]!, p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
  return [...half(q), ...half([...q].reverse())];
}

/**
 * The smear of a moving thing made of its own travel (Kokuyō's blade trails, the judge's swept area): `shapeAt(t)` is
 * the moving part's outline at film time t (context px), sampled `steps` (10) times over the last `span` s (2 frames:
 * the travel since the drawing before). Each pair of neighbouring outlines is swept into its hull, the older ones
 * shrunk toward their centre so the ribbon tapers to its trailing end; the hulls filled as one in the `band` (the
 * accent) with a glow, a white-hot `core` (the practical) inside it a third as wide, and `streaks` (4) broken
 * dry-brush lines along the paths of the outline's own points behind it. Draw the part itself at t on top. With
 * `echo` (the part's own colour), a solid thing smears as an animator draws one: the newer half of its swept volume
 * filled solid in its colour, tearing into 2-4 (`streaks`) dry-brush strands along its points' paths.
 */
export function motionSmear(c: CanvasRenderingContext2D, s: ColorScript, shapeAt: (t: number) => P[], t: number, o: { span?: number; steps?: number; band?: CelRole; core?: CelRole; streaks?: number; seed?: number; glow?: number; alpha?: number; echo?: string } = {}) {
  const span = o.span ?? 2 / FPS, N = Math.max(2, Math.round(o.steps ?? 10)), seed = o.seed ?? 5;
  const outlines = Array.from({ length: N + 1 }, (_, i) => shapeAt(t - span * (1 - i / N)));
  if (outlines.some((p) => p.length < 3)) return;
  const centre = (p: P[]): P => [p.reduce((a, q) => a + q[0], 0) / p.length, p.reduce((a, q) => a + q[1], 0) / p.length];
  const shrink = (p: P[], k: number): P[] => { const m = centre(p); return p.map(([x, y]) => [m[0] + (x - m[0]) * k, m[1] + (y - m[1]) * k] as P); };
  // (no travel, no smear)
  const a = centre(outlines[0]!), b = centre(outlines[N]!);
  const swept = (share: number) => {
    const path = new Path2D();
    for (let i = 0; i < N; i++) {
      const k0 = share * Math.pow(0.04 + (0.96 * i) / N, 0.85), k1 = share * Math.pow(0.04 + (0.96 * (i + 1)) / N, 0.85);
      path.addPath(pathOf(hullOf([...shrink(outlines[i]!, k0), ...shrink(outlines[i + 1]!, k1)])));
    }
    return path;
  };
  const moved = Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(outlines[N]![0]![0] - outlines[0]![0]![0], outlines[N]![0]![1] - outlines[0]![0]![1]);
  if (moved < 4) return;
  const body = s.colors[o.band ?? 'accent'], core = s.colors[o.core ?? 'practical'];
  c.save();
  c.globalAlpha *= o.alpha ?? 1;
  if (o.echo) {
    // a solid thing's smear (an animator's, not a camera's): one filled sweep in the thing's own colour, solid where it
    // is now and tearing into dry-brush strands toward where it was, its edge in a fine line
    const lead = Math.round(N * 0.45), sweep = new Path2D();
    for (let i = lead; i < N; i++) sweep.addPath(pathOf(hullOf([...outlines[i]!, ...outlines[i + 1]!])));
    const [, , bw, bh] = boxOf(outlines[N]!), wide = Math.min(bw, bh), n = outlines[N]!.length, nS = clamp(Math.round(o.streaks ?? 4), 2, 4);
    c.fillStyle = o.echo; c.fill(sweep, 'nonzero');
    for (let k = 0; k < nS; k++) {
      // each strand the path of one outline point, back past the sweep, thinning to nothing; a gap where the brush ran dry
      const j = Math.floor(((k + 0.2 + 0.6 * hash(k, seed, 9)) / nS) * n) % n, path = (u: number): P => shapeAt(t - span * 1.5 * (1 - u))[j]!;
      const w = wide * (0.16 + 0.12 * hash(k, seed, 10)), gap = 0.3 + 0.25 * hash(k, seed, 11);
      brushStroke(c, Array.from({ length: 12 }, (_, i) => path(lerp(0, gap, i / 11))), 0.5, w * 0.6, o.echo, { taper: [0, 0.2] });
      brushStroke(c, Array.from({ length: 12 }, (_, i) => path(lerp(gap + 0.06, 0.8, i / 11))), w * 0.6, w, o.echo, { taper: [0, 0.2] });
    }
    c.restore();
    return;
  }
  // the dry-brush tail: the paths of a few of the outline's points over the travel before, broken into dashes
  const nS = Math.max(0, Math.round(o.streaks ?? 6)), pts = outlines[N]!.length;
  for (let k = 0; k < nS; k++) {
    const j = Math.floor(hash(k, seed) * pts), dashes = 3 + Math.floor(hash(k, seed, 1) * 3), back = 1.2 + 0.8 * hash(k, seed, 2);
    const path = (u: number): P => shapeAt(t - span * back * (1 - u))[j]!;
    for (let d = 0; d < dashes; d++) {
      const u0 = d / dashes, u1 = (d + 0.35 + 0.45 * hash(k, d, seed + 3)) / dashes;
      brushStroke(c, Array.from({ length: 12 }, (_, i) => path(lerp(u0, u1, i / 11))), 0.5, 1.5 + 3 * hash(k, d, seed + 4), d % 2 ? core : body, { taper: [0, 0.3] });
    }
  }
  c.save();
  c.shadowColor = body; c.shadowBlur = o.glow ?? 24; c.globalAlpha *= 0.85;
  c.fillStyle = body; c.fill(swept(1), 'nonzero');
  c.restore();
  c.fillStyle = core; c.fill(swept(0.36), 'nonzero');
  // (the dry brush over the body too: a few hairlines of the core along its points' paths, broken where the brush ran dry)
  for (let k = 0; k < nS; k++) {
    const j = Math.floor(hash(k, seed, 7) * pts), path = (u: number): P => shapeAt(t - span * (1 - u))[j]!;
    brushStroke(c, Array.from({ length: 12 }, (_, i) => path(lerp(0.15, 0.95, i / 11))), 0.3, 1 + 1.5 * hash(k, seed, 8), core, { taper: [0, 0.4] });
  }
  c.restore();
}


/**
 * A polygon's edge torn (an ink mass's rough brush edge): resampled every `step` px and pushed out or in along its
 * normal by seeded low-frequency noise up to `amp` px (never more than a tenth of the shape's narrow side, so a
 * tower leg stays straight and a cable a cable), with a rare soft drag of ink outward. Returned clockwise (so masses that overlap fill as one). Seeded.
 * @internal
 */
export function tornEdge(pts: P[], amp: number, seed: number, step = 9): P[] {
  if (areaOf(pts) < 0) pts = [...pts].reverse();
  const [, , bw, bh] = boxOf(pts);
  amp = Math.min(amp, Math.min(bw, bh) / 10);
  const out: P[] = [], dir = 1;
  let s0 = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!(L > 0)) continue;
    const nx = ((b[1] - a[1]) / L) * dir, ny = (-(b[0] - a[0]) / L) * dir, n = Math.max(1, Math.ceil(L / step));
    for (let j = 0; j < n; j++) {
      const u = j / n, sp = s0 + u * L, k = Math.floor(sp / step);
      let off = amp * (0.9 * noise1(sp / 80, seed) + 0.1 * noise1(sp / 40, seed + 1));
      // (a drag: ink pulled out past the edge over three samples, round, never a tooth)
      const fl = (q: number) => (hash(q, seed, 2) < 0.02 ? amp * (1 + hash(q, seed, 3)) : 0);
      off += fl(k) + 0.6 * (fl(k - 1) + fl(k + 1));
      out.push([a[0] + (b[0] - a[0]) * u + nx * off, a[1] + (b[1] - a[1]) * u + ny * off]);
    }
    s0 += L;
  }
  return out;
}

/** An impact drawing's ink masses, torn once and cached (one drawing holds under all its frames). */
const tornSets = new Map<string, P[][]>();

/** A separable box blur of radius r over a W x H field, in place (two running sums). */
function boxBlur(v: Float32Array, w: number, h: number, r: number) {
  const tmp = new Float32Array(Math.max(w, h)), n = 2 * r + 1;
  for (let y = 0; y < h; y++) { let acc = 0; for (let x = -r; x <= r; x++) acc += v[y * w + Math.min(w - 1, Math.max(0, x))]!; for (let x = 0; x < w; x++) { tmp[x] = acc / n; acc += v[y * w + Math.min(w - 1, x + r + 1)]! - v[y * w + Math.max(0, x - r)]!; } v.set(tmp.subarray(0, w), y * w); }
  for (let x = 0; x < w; x++) { let acc = 0; for (let y = -r; y <= r; y++) acc += v[Math.min(h - 1, Math.max(0, y)) * w + x]!; for (let y = 0; y < h; y++) { tmp[y] = acc / n; acc += v[Math.min(h - 1, y + r + 1) * w + x]! - v[Math.max(0, y - r) * w + x]!; } for (let y = 0; y < h; y++) v[y * w + x] = tmp[y]!; }
}

let inkCanvas: HTMLCanvasElement | null = null;
/**
 * The scene's own picture as one bit of ink: `draw` paints it on a W x H canvas, each pixel's light read through a
 * 2 px box blur (grain and rain fall out, the cels' edges stay hard: a drawn two-tone cel, never a melted blot) and
 * split at `thr`; the `strike` line flips what it crosses. Returns the canvas (painted in the two tones) and the mask
 * (1 light, 0 ink).
 */
function sceneInk(draw: (g: CanvasRenderingContext2D) => void, thr: number, ink: RGB, light: RGB, strike: [P, P] | undefined, sw: number): { canvas: HTMLCanvasElement; mask: Uint8Array } {
  if (!inkCanvas) { inkCanvas = document.createElement('canvas'); inkCanvas.width = W; inkCanvas.height = H; }
  const g = inkCanvas.getContext('2d', { willReadFrequently: true })!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  g.save(); draw(g); g.restore();
  g.setTransform(1, 0, 0, 1, 0, 0);
  const img = g.getImageData(0, 0, W, H), d = img.data, Lm = new Float32Array(W * H), mask = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) Lm[i] = (0.2126 * d[i * 4]! + 0.7152 * d[i * 4 + 1]! + 0.0722 * d[i * 4 + 2]!) / 255;
  // (a box blur of 2 px each way before the split: dither, grain and rain fall out, the cels' edges stay hard)
  boxBlur(Lm, W, H, 2);
  const [sa, sb] = strike ?? [[0, 0], [0, 0]], sdx = sb[0] - sa[0], sdy = sb[1] - sa[1], sl2 = sdx * sdx + sdy * sdy;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let lit = Lm[y * W + x]! > thr;
      if (sl2 > 0) {
        // (the strike: a line `sw` wide, a point at both ends, flipping the tone it crosses)
        const u = ((x - sa[0]) * sdx + (y - sa[1]) * sdy) / sl2;
        if (u > 0 && u < 1) { const ex = x - sa[0] - u * sdx, ey = y - sa[1] - u * sdy; if (ex * ex + ey * ey < (sw * Math.min(1, Math.min(u, 1 - u) * 4) / 2) ** 2) lit = !lit; }
      }
      const i = y * W + x, col = lit ? light : ink;
      mask[i] = lit ? 1 : 0;
      d[i * 4] = col[0]; d[i * 4 + 1] = col[1]; d[i * 4 + 2] = col[2]; d[i * 4 + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return { canvas: inkCanvas, mask };
}

/**
 * An impact frame's own drawing (Kokuyō 28-30 s, 56 s): the shot reduced to solid ink masses on a light ground,
 * for the post's two-tone (impactAt) to flip. Give it the `scene` (a function that paints the shot's picture: its
 * own lit places become the light, the rest the ink, split at `threshold` (0.3) of its light, its edges kept hard), or `masses` (polygons in context px: the door, the walls, the disc, the
 * town) filled in the script's darkest role on its lightest (whatever the script) with torn edges (`rough` px, 6: a
 * low boil, re-seeded every two frames when `t` is given), `splatter` (30) ink blobs and flicked drops round their
 * edges, `spikes` (64) filled wedges standing out of the hit point `at` past `clear` px, `len` [80, 760] long and
 * `base` [6, 22] wide, `lines` ([points, width] each: cables, rails, struts, inked as they are), `holes` (light cut back out of the masses, torn too: a window, a gate the water
 * bursts, the light behind a disc), and an optional `strike` [from, to]: one long line through the frame, light
 * across the masses and ink across the ground. Everything else of the shot is left out: the impact frame is a new drawing.
 */
export function inkFrame(c: CanvasRenderingContext2D, s: ColorScript, o: { rect?: Rect; masses?: P[][]; scene?: (g: CanvasRenderingContext2D) => void; threshold?: number; holes?: P[][]; lines?: [P[], number][]; at: P; t?: number; clear?: number; seed?: number; rough?: number; splatter?: number; spikes?: number; len?: [number, number]; base?: [number, number]; strike?: [P, P]; strikeWidth?: number }) {
  // (with `t`, the torn edges boil: re-seeded every two frames, as an animator redraws a held impact)
  const [x, y, w, h] = o.rect ?? [0, 0, W, H], seed = (o.seed ?? 31) + (o.t === undefined ? 0 : Math.floor(frameIdx(o.t) / 2) * 101), rough = o.rough ?? 6, ink = s.colors[darkest(s)], light = s.colors[lightest(s)];
  const torn = (ms: P[][], k: number) => {
    const key = JSON.stringify([ms, rough, seed + k]);
    let out = tornSets.get(key);
    if (!out) { if (tornSets.size > 64) tornSets.clear(); out = ms.filter((m) => m.length > 2).map((m, i) => tornEdge(m, rough, seed + k + i * 13)); tornSets.set(key, out); }
    return out;
  };
  // (a mass that reaches the frame's edge runs on past it before it is torn, so no torn edge shows along the frame)
  const bleed = (ms: P[][]) => ms.map((m) => m.map(([px, py]) => [px <= x + 1 ? px - 80 : px >= x + w - 1 ? px + 80 : px, py <= y + 1 ? py - 80 : py >= y + h - 1 ? py + 80 : py] as P));
  const masses = torn(bleed(o.masses ?? []), 0), holes = torn(o.holes ?? [], 500);
  const all = new Path2D();
  for (const m of masses) all.addPath(pathOf(m));
  c.save();
  let mask: Uint8Array | null = null;
  if (o.scene) {
    // the scene's own picture, split into its two tones (the strike drawn into it), then the masses over it
    const r = sceneInk(o.scene, clamp(o.threshold ?? 0.3, 0.02, 0.98), roleRGB(s, darkest(s)), roleRGB(s, lightest(s)), o.strike, o.strikeWidth ?? 14);
    mask = r.mask;
    c.drawImage(r.canvas, 0, 0, W, H);
  } else { c.fillStyle = light; c.fillRect(x, y, w, h); }
  c.fillStyle = ink; c.fill(all, 'nonzero');
  for (const [pts, lw] of o.lines ?? []) brushStroke(c, pts, lw, lw, ink);
  c.fillStyle = light;
  for (const m of holes) c.fill(pathOf(m));
  c.fillStyle = ink;
  // splatter: blobs off the masses' edges, and drops flicked further out, each an uneven round
  // (splatter only off the edges that face the hit, the nearer the bigger)
  const edgePts = masses.flatMap((m) => m.filter((p, i) => { const a = m[(i + m.length - 1) % m.length]!, b = m[(i + 1) % m.length]!, nx = b[1] - a[1], ny = -(b[0] - a[0]); return nx * (o.at[0] - p[0]) + ny * (o.at[1] - p[1]) > 0; }));
  if (mask) {
    // (the scene's edges: light pixels with ink a few px further from the hit, searched on a seeded scatter)
    for (let i = 0; i < 4000 && edgePts.length < 400; i++) {
      const px = Math.floor(hash(i, seed, 20) * W), py = Math.floor(hash(i, seed, 21) * H), an = Math.atan2(py - o.at[1], px - o.at[0]);
      const qx = Math.round(px + Math.cos(an) * 10), qy = Math.round(py + Math.sin(an) * 10);
      if (qx >= 0 && qy >= 0 && qx < W && qy < H && mask[py * W + px] === 1 && mask[qy * W + qx] === 0) edgePts.push([qx, qy]);
    }
  }
  const nSp = o.splatter ?? 30;
  const reach = Math.hypot(w, h) * 0.6;
  for (let i = 0; i < nSp && edgePts.length; i++) {
    const p = edgePts[Math.floor(hash(i, seed, 4) * edgePts.length)]!, an = Math.atan2(p[1] - o.at[1], p[0] - o.at[0]) + (hash(i, seed, 5) - 0.5) * 1.2;
    const near = clamp(1 - Math.hypot(p[0] - o.at[0], p[1] - o.at[1]) / reach, 0.25, 1), d = rough * (1 + 7 * hash(i, seed, 6) ** 2) * near, rr = (2 + 14 * hash(i, seed, 7) ** 2) * near, cx = p[0] + Math.cos(an) * d, cy = p[1] + Math.sin(an) * d;
    c.beginPath();
    for (let j = 0; j < 9; j++) { const a = (j / 9) * TAU, q = rr * (0.6 + 0.5 * hash(i, j, seed + 8)); c[j ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * q * (1 + 0.6 * Math.abs(Math.cos(a - an))), cy + Math.sin(a) * q); }
    c.closePath(); c.fill();
    // (a drop flicked out: a tapered tail back to the blob)
    if (hash(i, seed, 9) < 0.4) brushStroke(c, [[cx, cy], [cx + Math.cos(an) * rr * 4, cy + Math.sin(an) * rr * 4]], rr * 1.1, 0, ink);
  }
  // the spikes out of the hit point: thick at the root, a point at the tip; each frame its own burst (with `t`), turned and scaled
  const [l0, l1] = o.len ?? [80, 760], [b0, b1] = o.base ?? [6, 22], clear = o.clear ?? 0, nK = o.spikes ?? 64, fk = o.t === undefined ? 0 : frameIdx(o.t), turn = hash(fk, seed, 30) * TAU, sc = [1, 1.04, 0.97][fk % 3]!;
  for (let i = 0; i < nK; i++) {
    const an = hash(i, seed, 10) * TAU + turn, r0 = clear * (1 + 0.15 * hash(i, seed, 11)), l = lerp(l0, l1, hash(i, seed, 12) ** 1.5), bw = lerp(b0, b1, hash(i, seed, 13) ** 2);
    const cs = Math.cos(an), sn = Math.sin(an), px = -sn * bw / 2, py = cs * bw / 2, ax = o.at[0] + cs * r0, ay = o.at[1] + sn * r0;
    c.beginPath(); c.moveTo(ax + px, ay + py); c.lineTo(o.at[0] + cs * (r0 + l * sc), o.at[1] + sn * (r0 + l * sc)); c.lineTo(ax - px, ay - py); c.closePath(); c.fill();
  }
  if (o.strike && !o.scene) {
    const [a, b] = o.strike, sw = o.strikeWidth ?? 14;
    brushStroke(c, [a, b], sw, sw, ink, { taper: [0.35, 0.35] });
    c.save(); c.clip(all); brushStroke(c, [a, b], sw, sw, light, { taper: [0.35, 0.35] }); c.restore();
  }
  c.restore();
}

/**
 * A shock ring from `at` at t0 (Kokuyō 57.3-57.8 s): two rings, the second just inside the first, growing from r0 to
 * r1 over `dur` (8 frames) fast then slowing, thinning and fading as they go; `squash` flattens them (0.4: a ring on
 * the ground seen from above it).
 */
export function shockRing(c: CanvasRenderingContext2D, s: ColorScript, at: P, t: number, t0: number | undefined, o: { r0?: number; r1?: number; dur?: number; width?: number; role?: CelRole; squash?: number; rings?: number } = {}) {
  if (t0 === undefined || !Number.isFinite(t0) || t < t0) return;
  const dur = o.dur ?? 8 / FPS, u = (t - t0) / dur;
  logEnter('ring', 'scale', t0, t0 + dur);
  if (u >= 1) return;
  const e = ease.outCubic(u), r0 = o.r0 ?? 40, r1 = o.r1 ?? 520, wd = o.width ?? 12, sq = o.squash ?? 1;
  c.save();
  c.strokeStyle = s.colors[o.role ?? 'line'];
  for (let i = 0; i < Math.max(1, o.rings ?? 2); i++) {
    const r = lerp(r0, r1, e) * (1 - 0.1 * i);
    c.globalAlpha = (1 - u) * (i ? 0.6 : 1);
    c.lineWidth = Math.max(0.5, wd * Math.pow(1 - u, 0.7) * (i ? 0.45 : 1));
    c.beginPath(); c.ellipse(at[0], at[1], r, r * sq, 0, 0, TAU); c.stroke();
  }
  c.restore();
}

/**
 * An anamorphic lens streak through `at` from t0 (Kokuyō 15.0 s, 18.0 s): a thin horizontal line `len` px long,
 * flashing out over 3 frames and fading over `life` (0.5 s), a wider faint one under a bright core.
 */
export function lensStreak(c: CanvasRenderingContext2D, s: ColorScript, at: P, t: number, t0: number | undefined, o: { len?: number; role?: CelRole; width?: number; life?: number } = {}) {
  if (t0 === undefined || !Number.isFinite(t0) || t < t0) return;
  const life = o.life ?? 0.5, u = (t - t0) / life;
  if (u >= 1) return;
  const grow = ease.outCubic(clamp((t - t0) / (3 / FPS))), l = (o.len ?? 900) * grow * (1 + 0.15 * u), a = 1 - u, wd = o.width ?? 6, col = s.colors[o.role ?? 'practical'];
  c.save();
  c.globalAlpha = 0.35 * a;
  brushStroke(c, [[at[0] - l / 2, at[1]], [at[0] + l / 2, at[1]]], wd * 3, wd * 3, col, { taper: [0.5, 0.5] });
  c.globalAlpha = a;
  brushStroke(c, [[at[0] - l * 0.4, at[1]], [at[0] + l * 0.4, at[1]]], wd, wd, s.colors.line, { taper: [0.5, 0.5] });
  // (the streak is light: its core emits in its role's hue, the glow pass widens it)
  const g = emissionOf(c);
  if (g) { g.save(); g.globalAlpha *= a; brushStroke(g, [[at[0] - l * 0.45, at[1]], [at[0] + l * 0.45, at[1]]], wd * 1.5, wd * 1.5, col, { taper: [0.5, 0.5] }); g.restore(); }
  c.restore();
}

// ---- type ----

/**
 * Key words set on a cel shot (the painting order's last layer): Anybody 300 at 112.5 width, tracked wide (or
 * `face` 'serif': Bodoni Moda italic, the second voice), cut in on their frame with no tween, white-hot (the
 * practical) for their first two frames, then the script's lightest role (or `role`), a soft bloom of its darkest
 * round them; shrunk to `max` px wide. Anchored at its baseline; returns its box on the canvas, or null before t0.
 */
export function celType(c: CanvasRenderingContext2D, s: ColorScript, text: string, x: number, y: number, t: number, t0: number | undefined, o: { size?: number; role?: CelRole; align?: 'left' | 'center' | 'right'; face?: 'grotesk' | 'serif'; weight?: number; width?: number; tracking?: number; max?: number } = {}): Rect | null {
  if (t0 === undefined || !Number.isFinite(t0) || frameIdx(t) < frameIdx(t0)) return null;
  logEnter('word', 'pop', t0, t0 + 2 / FPS, { text });
  // (an anime title card's type: a light, wide-tracked grotesk, or a Didone italic for the second voice; never a heavy edged meme face)
  const serif = o.face === 'serif', fam = serif ? F.serif(o.weight ?? 500, true) : F.grotesk(o.width ?? 112.5, o.weight ?? 300), track = o.tracking ?? (serif ? 0 : 0.14);
  const col = frameIdx(t) - frameIdx(t0) < 2 ? s.colors.practical : s.colors[o.role ?? lightest(s)];
  c.save();
  let size = o.size ?? 96;
  const set = () => { c.font = `${size}px "${fam}"`; c.letterSpacing = `${track * size}px`; };
  set();
  c.textBaseline = 'alphabetic';
  // (shrunk to `max` px wide when it would run past it)
  if (o.max && c.measureText(text).width > o.max) { size = Math.floor((size * o.max) / c.measureText(text).width); set(); }
  const w = c.measureText(text).width, x0 = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x;
  c.textAlign = 'left';
  // (it reads on any sky by a soft dark bloom round it, not an edge)
  c.shadowColor = paint(s, darkest(s), { alpha: 0.85 }); c.shadowBlur = size * 0.45;
  c.fillStyle = col;
  c.fillText(text, x0, y);
  c.shadowBlur = 0; c.shadowColor = 'transparent';
  c.fillText(text, x0, y);
  const box: Rect = [x0, y - size * 0.74, w, size * 0.8];
  markCanvas(c, { text, box: [box[0], box[1], box[0] + box[2], box[1] + box[3]], color: cssLinear(col) ?? [1, 1, 1], family: fam, kind: 'label', size });
  c.restore();
  return box;
}

// ---- impact frames and the bloom surge after them: post overrides, read at one point of the frame's shutter ----

/** The impact frames' treatments: P positive two-tone (light to bone, dark to ink), N negative, C the real colour frame under a surge of bloom, G the real frame drained grey, A the accent on ink. */
export type ImpactFrame = 'P' | 'N' | 'C' | 'G' | 'A';
export interface ImpactOpts {
  /** The treatments in order, one a letter (P, N, C, G, A), each held `on` frames; '' for the surge alone. Default 'PN'. */
  pattern?: string;
  /** Frames a letter holds (3: 10 Hz at 30 fps, as Kokuyō flips them; 1 for a strike's flicker). */
  on?: number;
  /**
   * The surge after the last letter: the colour comes back on a hard cut, its practicals blooming (bloom up by 2x
   * `veil`, the exposure by 0.18x) and decaying x0.6 a frame over 6 frames, the darks staying true (never an
   * additive white wash). 1 by default; 0 for none.
   */
  veil?: number;
  /** The shot's own bloom, which the surge rises from and falls back to (0.8). */
  bloom?: number;
  /** Frames of anticipation before t0 held darker (exposure 0.7: the frame gathers before the hit). 0 by default. */
  dim?: number;
  /** The two-tone's threshold on the frame's display light (0.5); set it between the shot's dark planes and its light. */
  threshold?: number;
  /** A shake of the whole frame on the hit, px (24: a stamp's), halving every 0.08 s. */
  shake?: number;
}

/** Kokuyō's impacts, measured frame by frame (ext/anime-frames ff_impact, ff_dash, ff_clash). */
export const IMPACT = {
  /** 28.00 s: P x3, N x3, then the surge (6 frames). */
  hit: { pattern: 'PN', on: 3 },
  /** A single strike (ff_impact f1680-1708 on ones): negative, positive, negative, one colour frame in bloom, negative, then the cut to colour. */
  flip: { pattern: 'NPNCN', on: 1, dim: 4 },
  /** 30.00 s: three positive, three negative, one positive, on ones, then the surge. */
  clash: { pattern: 'PPPNNNP', on: 1 },
  /** 56.00-57.00 s: one drawing held 30 frames through P x6, N, P, G, N, G, N, G, P on threes. */
  strobe: { pattern: 'PPNPGNGNGP', on: 3 },
  /** 36.00 s: the accent on ink for 3 frames, then the surge. */
  accent: { pattern: 'A', on: 3 },
  /** 57.00-60.00 s: a cut opened by the surge alone. */
  veil: { pattern: '', on: 3 },
} as const satisfies Record<string, ImpactOpts>;

/** The shake's half-life, s (Kokuyō's veil decays x0.8 a frame, about 2.5 frames). */
const SHAKE_HL = 0.08;
/** The surge's decay a frame, and its length in frames. */
const SURGE = { k: 0.6, frames: 6 } as const;

/** The impact's frames and treatment at t: the letter on screen (or null), its frame index from t0, and the run's length in frames. */
export function impactFrame(t: number, t0: number | undefined, o: ImpactOpts = {}): { letter: ImpactFrame | null; k: number; frames: number } {
  const pattern = (o.pattern ?? 'PN').toUpperCase(), on = Math.max(1, Math.round(o.on ?? 3));
  if (!/^[PNCGA]*$/.test(pattern)) throw new Error(`impactAt: pattern "${o.pattern}" holds a letter that is not P, N, C, G or A`);
  const frames = pattern.length * on;
  if (t0 === undefined || !Number.isFinite(t0)) return { letter: null, k: -1, frames };
  const k = frameIdx(t) - frameIdx(t0);
  return { letter: k >= 0 && k < frames ? (pattern[Math.floor(k / on)] as ImpactFrame) : null, k, frames };
}

/**
 * Kokuyō's impact frames as the post's overrides for the scene to return (`return { ...mine, ...impactAt(f.t, hit) }`):
 * `dim` frames of held, darker anticipation before t0; from t0's frame, each letter of `pattern` held `on` frames (P:
 * the picture thresholded to bone on ink, N: the other way, A: the accent on ink, with bloom, halation, the vignette
 * and the colour fringe off so the two tones stay flat; C: the colour frame in a surge of bloom; G: the real frame
 * drained to grey and lifted), then the hard cut back to colour with its practicals blooming and decaying over 6
 * frames (`veil`), the lens fringing on its first two, with an optional shake. One drawing may hold under all of it:
 * the frames do the work. Logs the run once (`impact`: t0, t1, pattern), for the sound. Every override is read at one
 * point of the frame's shutter, so no frame blends two.
 */
export function impactAt(t: number, t0: number | undefined, o: ImpactOpts = {}): Partial<PostParams> {
  const { letter, k, frames } = impactFrame(t, t0, o);
  if (t0 === undefined) return {};
  if (k < 0) return k >= -Math.max(0, Math.round(o.dim ?? 0)) ? { exposure: 0.7 } : {};
  logMotion({ k: 'impact', t: t0, t0, t1: t0 + frames / FPS, pattern: (o.pattern ?? 'PN').toUpperCase(), on: Math.max(1, Math.round(o.on ?? 3)) });
  const tf = frameIdx(t) / FPS, px = (o.shake ?? 0) * Math.pow(0.5, (tf - t0) / SHAKE_HL);
  const shake: Partial<PostParams> = px > 0.25 ? { shake: [Math.sin(tf * 97.3) * px, Math.cos(tf * 83.1) * px] } : {};
  const base = o.bloom ?? 0.8, v = o.veil ?? 1;
  if (letter === 'G') return { saturation: 0.08, exposure: 1.35, ...shake };
  if (letter === 'C') return { bloom: base + 2.4 * v, exposure: 1 + 0.25 * v, ca: 3, ...shake };
  if (letter) return { twoTone: letter === 'P' ? 1 : letter === 'N' ? -1 : 2, twoToneAt: clamp(o.threshold ?? 0.5, 0.01, 0.99), bloom: 0, halation: 0, ca: 0, vignette: 0, grain: 0.025, ...shake };
  const n = k - frames;
  if (!(v > 0) || n >= SURGE.frames) return shake;
  const d = Math.pow(SURGE.k, n);
  return { bloom: base + 2 * v * d, exposure: 1 + 0.18 * v * d, ...(n < 2 ? { ca: 3 } : {}), ...shake };
}

// ---- the stage: a hero set into a place in three planes ----

// Cel staging (the painter above, laid out): a hero (an object built from parts, an objects-kit drawing turned
// to cel, or a figure from celFigure.ts) set into a PLACE in three planes, the default every cel shot gets for free:
//   far   the place's light (the moon, a window, the sea's surface: html-anime's one practical) behind the hero, so the
//         hero stands dark against the brightest thing in the frame, its rays and the place's far silhouettes hazed
//         toward it; the sky never left flat (stars, cloud banks, rays, bokeh)
//   mid   the place's own props flanking the hero on its ground, the ground in stepped value bands with its texture,
//         the hero's cast shadow and (on a wet ground) its broken reflection
//   near  near-black framing pieces of the place's own vocabulary (a tank on legs and a parapet on a roof, trunks and a
//         leafy overhang in a forest, a pipe and a girder in a plant), rim-lit on the edges that face the light
// and the place's air on top (rain, motes, embers, bubbles, leaves). The same stage drawn `ink` is the impact frame's
// picture: the far plane and the sky left out (one light ground, no seam), the light a solid disc with its rays, the
// props, the ground's lines and the framing in solid ink, the hero split into its two tones at its own light.
//
//   const L = celStage(c, s, { place: 'forest', t: tf, cam }, (c, light) => celParts(c, s, parts, heroBox(), light));
//   celStage(c, s, { place: 'forest', t: tf, cam, ink: { at: hitPt } }, hero);             // the impact frame's drawing

type Ctx = CanvasRenderingContext2D;

// ---- the stage's layout on its sheet (CEL_SHEET: 1920 px tall, as wide as the frame's shape) ----

/**
 * The stage's sheet: 1920 px tall (its heights are drawn for that) and as wide as the frame's shape makes it (1080 on
 * 9:16, 1440 on 3:4, 1536 on 4:5, 3413 on 16:9); `z` (H / 1920) fits it to the frame, so a camera on the stage
 * multiplies its zoom by it. The places keep their props round the sheet's middle, their full-width planes across
 * it, and their framing at the edges of its middle 1920 px at most (a 16:9 sheet runs on past them).
 * @internal
 */
export const CEL_SHEET = { w: (W * 1920) / H, h: 1920, z: H / 1920 } as const;
const SW = CEL_SHEET.w, DX = (SW - 1080) / 2, EL = (SW - Math.min(SW, 1920)) / 2, ER = SW - EL;
/** A count of things spread across the sheet, kept as dense as on 9:16's. */
const nW = (n: number) => Math.round((n * SW) / 1080);
/** An x drawn across 9:16's 1080 px, stretched across the sheet. */
const sx = (x: number) => (x * SW) / 1080;

/**
 * Where the stage puts things (sheet px): the horizon the far plane stands on, the hero's foot and its box's side
 * (its centre of mass about half way down the frame), its light behind it (`dx` toward the light's side, `y`, `r`),
 * and the line the near plane's foot rises from. The words go above the hero's box (y 200-560).
 * @internal
 */
export const STAGE = { horizon: 1240, foot: 1400, size: 760, light: { dx: 150, y: 790, r: 270 }, near: 1700 } as const;
/** Where the ground and the near plane run down to (sheet px): past the sheet's foot, as far as a camera that sets the
 * hero over the caption band looks down the sheet. */
const GROUND_FOOT = 2300;

/** The width a panned place tiles at. */
const TILE = SW + 160;

/** The hero's box on the sheet: a square of `size` standing on the foot line, centred on x (default the frame's middle). @internal */
export const heroBox = (x = SW / 2, size: number = STAGE.size, foot: number = STAGE.foot): Rect => [x - size / 2, foot - size, size, size];

export type CelPlace = 'city' | 'industry' | 'harbour' | 'hall' | 'room' | 'kitchen' | 'forest' | 'mountain' | 'desert' | 'field' | 'space' | 'sea' | 'close';
export const CEL_PLACES: readonly CelPlace[] = ['city', 'industry', 'harbour', 'hall', 'room', 'kitchen', 'forest', 'mountain', 'desert', 'field', 'space', 'sea', 'close'];

/** The light the hero is painted under: its centre on the sheet, its radius, the direction its shadows fall (radians), and its side (-1 left, 1 right). */
export interface StageLight { at: P; r: number; dir: number; side: -1 | 1; ink?: boolean; reflection?: boolean }

export interface StageOpts {
  place: CelPlace;
  /** Film time (the air on ones, the windows on threes). */
  t: number;
  /** The shot's camera: each plane parallaxes at its depth (CEL_DEPTH). */
  cam?: Cam2D;
  seed?: number;
  /** The light's side of the hero (-1 left, default 1 right). */
  side?: -1 | 1;
  /** The lights out (the pause before a hit): the light and the windows dark, the rays gone. */
  dim?: boolean;
  /** Px the place has panned past a hero running on the spot (an anime pan background): each plane scrolls at its depth, tiled every sheet's width + 160 px. */
  pan?: number;
  /** The hero's foot x (default the frame's middle) and box side, to place the shadow and the reflection. */
  hero?: { x?: number; size?: number };
  /** Draw the stage as the impact frame's picture (inkFrame) instead: its hit point, strike line and the rest of inkFrame's look. */
  ink?: { at: P; strike?: [P, P]; strikeWidth?: number; clear?: number; seed?: number; splatter?: number; spikes?: number; threshold?: number };
}

// ---- a place's vocabulary ----

type Light = 'moon' | 'window' | 'surface' | 'sun' | 'none';
type Ground = 'roof' | 'floor' | 'deck' | 'water' | 'grass' | 'rows' | 'sand' | 'rock' | 'seabed' | 'table' | 'limb';
type Air = 'rain' | 'motes' | 'embers' | 'bubbles' | 'leaves' | 'snow' | 'stars' | 'dust';
interface G { c: Ctx; s: ColorScript; t: number; seed: number; ink: boolean; L: StageLight; dim: boolean; hx: number; hs: number }
interface PlaceDef {
  light: Light;
  /** The sky's kind: the open sky, an interior's wall and ceiling, space, the water above. */
  sky: 'open' | 'interior' | 'space' | 'water';
  ground: Ground;
  air: Air[];
  /** The mist bands along the horizon (atmosphere between the planes). */
  mist?: boolean;
  far: (g: G) => void;
  mid: (g: G) => void;
  near: (g: G) => void;
}

/** A filled mass at a depth: its plane's flat value with a rim on its top edges, or solid ink on the impact frame. */
function mass(g: G, pts: P[], depth: number, o: { rim?: number; windows?: number; lit?: number } = {}) {
  if (pts.length < 3) return;
  if (g.ink) { g.c.fillStyle = '#000'; g.c.fill(pathOf(pts)); return; }
  silhouette(g.c, g.s, pts, { depth, rim: o.rim ?? (depth < 0.3 ? 2.5 : 1.5), windows: o.windows ? { n: o.windows, seed: g.seed + pts.length, lit: o.lit ?? 0.2, size: [8 + 6 * (1 - depth), 6 + 6 * (1 - depth)], at: g.t, role: g.dim ? 'ink' : 'practical' } : undefined });
}
/** A near piece: a cel of the near plane (its flat dark value, one hard shadow away from the light, its line; no rim, whose long straight runs read as rules on the frame), solid ink on the impact frame. */
function piece(g: G, pts: P[], depth = 0.06, o: { lines?: P[][]; lift?: number } = {}) {
  if (pts.length < 3) return;
  if (g.ink) { g.c.fillStyle = '#000'; g.c.fill(pathOf(pts)); return; }
  const [, , w, h] = bbox(pts);
  celPaint(g.c, g.s, { shape: pts, fill: planeTone(g.s, depth + (o.lift ?? 0)), shadow: { dir: g.L.dir, depth: clamp(Math.min(w, h) * 0.3, 4, 40) }, outer: 6, line: 'ink', lines: o.lines, inner: 2.5, rim: 0 });
}
/** A line of the place (a cable, a strut, a rail) at a depth, or ink. */
function rod(g: G, pts: P[], w0: number, w1: number, depth: number) { brushStroke(g.c, pts, w0, w1, g.ink ? '#000' : planeTone(g.s, depth)); }
/** A lit point (a window, a warning light): the practical, white on the impact frame, dark with the lights out. */
const litColour = (g: G, role: CelRole = 'practical') => (g.ink ? '#fff' : g.dim ? planeTone(g.s, 0.1) : g.s.colors[role]);
const bbox = (pts: P[]): Rect => { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys); return [x0, y0, Math.max(...xs) - x0, Math.max(...ys) - y0]; };
const rect = (x: number, y: number, w: number, h: number): P[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const circle = (c: P, r: number, n = 48, ry = r): P[] => Array.from({ length: n }, (_, i) => [c[0] + Math.cos((i / n) * TAU) * r, c[1] + Math.sin((i / n) * TAU) * ry] as P);

// ---- silhouette generators (sheet px; each closed down past the frame's foot) ----

/** A skyline of blocks from x0 to x1 on `base`: heights in hs, widths in ws, rooftop plant or stepped crowns. */
function skyline(x0: number, x1: number, base: number, hs: [number, number], ws: [number, number], seed: number, plant = true): P[] {
  const pts: P[] = [[x0, base + 900]];
  let x = x0;
  for (let i = 0; x < x1; i++) {
    const w = lerp(ws[0], ws[1], hash(i, seed, 1)), h = lerp(hs[0], hs[1], hash(i, seed, 2)), top = base - h;
    pts.push([x, top]);
    if (plant && hash(i, seed, 3) < 0.6) { const a = x + w * (0.15 + 0.3 * hash(i, seed, 4)), ph = 10 + 22 * hash(i, seed, 5); pts.push([a, top], [a, top - ph], [a + w * 0.22, top - ph], [a + w * 0.22, top]); }
    if (hash(i, seed, 6) < 0.3) { const sx = x + w * 0.75, sh = 30 + 60 * hash(i, seed, 7); pts.push([sx, top], [sx + 3, top - sh], [sx + 7, top - sh], [sx + 10, top]); }
    pts.push([x + w, top]);
    x += w + (hash(i, seed, 8) < 0.4 ? 0 : 5);
    pts.push([x, top + (hash(i, seed, 9) < 0.5 ? 50 : 0)]);
  }
  pts.push([x, base + 900]);
  return pts;
}
/** A mountain ridge from x0 to x1: peaks `amp` px over `base`, sharp at their tops (seeded noise, three octaves). */
function ridge(x0: number, x1: number, base: number, amp: number, seed: number, scale = 260): P[] {
  const pts: P[] = [[x0, base + 900]];
  for (let x = x0; x <= x1; x += 10) {
    const n = 0.6 * noise1(x / scale, seed) + 0.28 * noise1(x / (scale / 2.7), seed + 1) + 0.12 * noise1(x / (scale / 8), seed + 2);
    pts.push([x, base - amp * (0.5 + 0.5 * Math.sign(n) * Math.pow(Math.abs(n), 0.8))]);
  }
  pts.push([x1, base + 900]);
  return pts;
}
/** A tree line: overlapping crowns of radius r0..r1 on `base` (round) or pines (spiky), one outline. */
function treeLine(x0: number, x1: number, base: number, r: [number, number], seed: number, pines: boolean): P[] {
  const pts: P[] = [[x0, base + 900], [x0, base]];
  let x = x0;
  for (let i = 0; x < x1; i++) {
    const rr = lerp(r[0], r[1], hash(i, seed)), h = rr * (pines ? 2.6 : 1.4) * (0.7 + 0.5 * hash(i, seed, 1));
    if (pines) pts.push([x, base - h * 0.2], [x + rr * 0.5, base - h], [x + rr, base - h * 0.2]);
    else for (let k = 0; k <= 6; k++) { const a = Math.PI + (k / 6) * Math.PI; pts.push([x + rr + Math.cos(a) * rr, base - h * 0.5 + Math.sin(a) * h * 0.5 * (0.85 + 0.15 * hash(i, k, seed))]); }
    x += rr * (pines ? 0.8 : 1.4);
  }
  pts.push([x, base], [x, base + 900]);
  return pts;
}
/** One pine standing on `base`: three tiers of jagged boughs over a trunk. */
function pine(x: number, base: number, h: number, w: number, seed: number): P[] {
  const pts: P[] = [[x - w * 0.06, base], [x - w * 0.06, base - h * 0.12]];
  const tiers = 4, left: P[] = [], right: P[] = [];
  for (let k = 0; k < tiers; k++) {
    const y0 = base - h * (0.12 + (0.88 * k) / tiers), y1 = base - h * (0.12 + (0.88 * (k + 1)) / tiers), ww = w * (1 - k / (tiers + 0.6)) * (0.9 + 0.2 * hash(k, seed));
    left.push([x - ww / 2, y0], [x - ww * 0.18, y0 - (y0 - y1) * 0.35]);
    right.unshift([x + ww * 0.18, y0 - (y0 - y1) * 0.35], [x + ww / 2, y0]);
  }
  return [...pts, ...left, [x, base - h], ...right, [x + w * 0.06, base - h * 0.12], [x + w * 0.06, base]];
}
/** A round tree on `base`: a lumpy crown over a trunk, one outline. */
function roundTree(x: number, base: number, h: number, w: number, seed: number): P[] {
  const cy = base - h * 0.62, pts: P[] = [[x - w * 0.07, base], [x - w * 0.07, cy + h * 0.25]];
  for (let k = 0; k <= 18; k++) { const a = Math.PI * 0.62 + (k / 18) * Math.PI * 1.76, q = 0.85 + 0.2 * noise1(k * 0.9, seed); pts.push([x + Math.cos(a) * w * 0.5 * q, cy + Math.sin(a) * h * 0.38 * q]); }
  pts.push([x + w * 0.07, cy + h * 0.25], [x + w * 0.07, base]);
  return pts;
}
/** An angular rock on `base`, w wide, h high. */
function rock(x: number, base: number, w: number, h: number, seed: number): P[] {
  const n = 7, pts: P[] = [[x - w / 2, base + 4]];
  for (let k = 1; k < n; k++) { const u = k / n, a = Math.PI * (1 - u); pts.push([x + Math.cos(a) * w * 0.5 * (0.8 + 0.3 * hash(k, seed)), base - Math.sin(a) * h * (0.75 + 0.35 * hash(k, seed, 1))]); }
  pts.push([x + w / 2, base + 4]);
  return pts;
}
/** A lattice tower (a pylon, a crane's mast, a gantry): two legs from w0 at the foot to w1 at the top, braced in X's, `arms` cross-arms. */
function lattice(g: G, x: number, base: number, h: number, w0: number, w1: number, depth: number, lw: number, arms = 0) {
  const at = (u: number, side: number): P => [x + side * lerp(w0, w1, u) / 2, base - h * u];
  rod(g, [at(0, -1), at(1, -1)], lw * 1.4, lw, depth); rod(g, [at(0, 1), at(1, 1)], lw * 1.4, lw, depth);
  const n = Math.max(3, Math.round(h / Math.max(40, w0 * 0.8)));
  for (let k = 0; k < n; k++) { const u0 = k / n, u1 = (k + 1) / n; rod(g, [at(u0, -1), at(u1, 1)], lw * 0.6, lw * 0.6, depth); rod(g, [at(u0, 1), at(u1, -1)], lw * 0.6, lw * 0.6, depth); }
  for (let a = 0; a < arms; a++) { const u = 1 - a * 0.16, half = lerp(w0, w1, u) * (2.2 - a * 0.3); rod(g, [[x - half, base - h * u], [x + half, base - h * u]], lw, lw, depth); }
}
/** A pipe run along pts (`w` px thick): the pipe in its plane's value with its lit top line, flanges every `pitch` px. */
function pipe(g: G, pts: P[], w: number, depth: number, pitch = 220) {
  rod(g, pts, w, w, depth);
  if (!g.ink) brushStroke(g.c, pts.map(([x, y]) => [x, y - w * 0.28] as P), w * 0.12, w * 0.12, paint(g.s, 'line', { alpha: g.dim ? 0.05 : 0.35 }));
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!, b = pts[i + 1]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
    for (let d = pitch * 0.5; d < L; d += pitch) { const m: P = [a[0] + ux * d, a[1] + uy * d]; rod(g, [[m[0] - ux * w * 0.12, m[1] - uy * w * 0.12], [m[0] + ux * w * 0.12, m[1] + uy * w * 0.12]], w * 1.35, w * 1.35, depth * 0.7); }
  }
}

// ---- the places ----

const PLACES: Record<CelPlace, PlaceDef> = {
  city: {
    light: 'moon', sky: 'open', ground: 'roof', air: ['rain'],
    far: (g) => {
      mass(g, skyline(-200, SW + 220, STAGE.horizon, [140, 340], [70, 150], g.seed), 0.93, { windows: 26 });
      mass(g, skyline(-240, SW + 260, STAGE.horizon + 20, [50, 150], [110, 220], g.seed + 3, false), 0.84, { windows: 40, lit: 0.25 });
    },
    mid: (g) => {
      // the street's walls: tall blocks either side of the hero, their windows lit, a water tank on one roof
      const o = -g.L.side;
      mass(g, rect((o > 0 ? 830 : -60) + DX, 560, 310, 1000), 0.5, { windows: 46, lit: 0.22 });
      mass(g, rect((o > 0 ? -60 : 850) + DX, 840, 270, 700), 0.6, { windows: 24, lit: 0.2 });
      const tx = (o > 0 ? 960 : 120) + DX;
      mass(g, [[tx - 60, 470], [tx + 60, 470], [tx + 60, 400], [tx, 368], [tx - 60, 400]], 0.5);
      for (const dx of [-48, 48]) rod(g, [[tx + dx, 470], [tx + dx * 0.8, 560]], 6, 6, 0.5);
    },
    near: (g) => {
      const o = -g.L.side, ex = o > 0 ? ER : EL, dirx = o > 0 ? -1 : 1;
      // a water tank on legs, cropped by the frame's edge
      const tx = ex + dirx * 120;
      piece(g, [[tx - 150, 880], [tx + 150, 880], [tx + 150, 620], [tx, 560], [tx - 150, 620]], 0.05, { lines: [[[tx - 150, 700], [tx + 150, 700]], [[tx - 150, 790], [tx + 150, 790]]] });
      for (const dx of [-120, -40, 40, 120]) rod(g, [[tx + dx, 880], [tx + dx * 1.15, 1760]], 16, 18, 0.04);
      rod(g, [[tx - 140, 1150], [tx + 140, 1420]], 7, 7, 0.04); rod(g, [[tx + 140, 1150], [tx - 140, 1420]], 7, 7, 0.04);
      // the antenna mast on the other side, its warning light blinking
      const mx = SW - ex + dirx * -70;
      rod(g, [[mx, 1760], [mx, 420]], 12, 6, 0.04);
      for (const y of [560, 700, 840]) rod(g, [[mx - 50, y], [mx + 50, y]], 6, 6, 0.04);
      if (frameIdx(g.t) % 36 < 18) { g.c.fillStyle = litColour(g, 'accent'); g.c.beginPath(); g.c.arc(mx, 412, 9, 0, TAU); g.c.fill(); }
      // the parapet along the foot, its coping lit
      piece(g, [[-80, STAGE.near], [SW + 80, STAGE.near], [SW + 80, 2400], [-80, 2400]], 0.03, { lines: [[[-80, STAGE.near + 34], [SW + 80, STAGE.near + 34]]] });
      // wires from the mast sagging across
      for (let k = 0; k < 3; k++) rod(g, Array.from({ length: 24 }, (_, i) => { const u = i / 23; return [lerp(mx, ex, u), lerp(470 + k * 26, 330 + k * 40, u) + Math.sin(u * Math.PI) * 120] as P; }), 3, 3, 0.04);
    },
  },
  industry: {
    light: 'moon', sky: 'open', ground: 'deck', air: ['embers'], mist: true,
    far: (g) => {
      const base = STAGE.horizon;
      mass(g, skyline(-200, SW + 220, base, [60, 160], [90, 200], g.seed + 1, true), 0.9, { windows: 16, lit: 0.3 });
      for (let i = 0; i < nW(5); i++) { const x = -40 + i * 270 + hash(i, g.seed) * 90, h = 260 + 180 * hash(i, g.seed, 1); mass(g, [[x - 18, base], [x - 12, base - h], [x + 12, base - h], [x + 18, base]], 0.9); if (!g.ink) { g.c.fillStyle = litColour(g, 'accent'); g.c.fillRect(x - 12, base - h * 0.8, 24, 8); } }
      for (let i = 0; i < nW(3); i++) { const x = 140 + i * 380, r = 70 + 30 * hash(i, g.seed, 2); mass(g, [...circle([x, base - r * 1.3], r, 32)], 0.87); rod(g, [[x - r * 0.7, base], [x - r * 0.5, base - r]], 6, 6, 0.87); rod(g, [[x + r * 0.7, base], [x + r * 0.5, base - r]], 6, 6, 0.87); }
    },
    mid: (g) => {
      const o = -g.L.side, side = o > 0 ? 1 : -1;
      // a storage tank on the far side of the hero, a gantry on the near
      const tx = SW / 2 + side * 440;
      mass(g, [[tx - 210, 1420], [tx - 210, 980], [tx - 150, 930], [tx + 150, 930], [tx + 210, 980], [tx + 210, 1420]], 0.48);
      if (!g.ink) for (const y of [1050, 1170, 1290]) brushStroke(g.c, [[tx - 210, y], [tx + 210, y]], 2, 2, planeTone(g.s, 0.36));
      lattice(g, SW / 2 - side * 430, 1420, 620, 120, 70, 0.5, 6, 1);
      pipe(g, [[-80, 1110], [SW / 2 - side * 430, 1110], [SW / 2 - side * 430, 1180], [SW + 80, 1180]].map(([x, y]) => [side > 0 ? x : SW - x, y] as P), 26, 0.45);
    },
    near: (g) => {
      const o = -g.L.side, ex = o > 0 ? ER : EL, dirx = o > 0 ? -1 : 1;
      // a vertical pipe with its flanges and a valve wheel, an I-beam column on the other edge
      pipe(g, [[ex + dirx * 90, 2000], [ex + dirx * 90, -40]], 110, 0.05, 330);
      const vx = ex + dirx * 90, vy = 1180;
      if (!g.ink) { g.c.save(); g.c.strokeStyle = planeTone(g.s, 0.1); g.c.lineWidth = 14; g.c.beginPath(); g.c.arc(vx + dirx * 110, vy, 70, 0, TAU); g.c.stroke(); for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU + 0.4; g.c.beginPath(); g.c.moveTo(vx + dirx * 110, vy); g.c.lineTo(vx + dirx * 110 + Math.cos(a) * 70, vy + Math.sin(a) * 70); g.c.stroke(); } g.c.restore(); } else { g.c.strokeStyle = '#000'; g.c.lineWidth = 14; g.c.beginPath(); g.c.arc(vx + dirx * 110, vy, 70, 0, TAU); g.c.stroke(); }
      const bx = SW - ex - dirx * 70;
      piece(g, [[bx - 70, -40], [bx + 70, -40], [bx + 70, 2000], [bx - 70, 2000]], 0.04, { lines: [[[bx - 46, -40], [bx - 46, 2000]], [[bx + 46, -40], [bx + 46, 2000]]] });
      if (!g.ink) { g.c.fillStyle = planeTone(g.s, 0.16); for (let y = 60; y < 1900; y += 90) { g.c.beginPath(); g.c.arc(bx - 58, y, 5, 0, TAU); g.c.arc(bx + 58, y, 5, 0, TAU); g.c.fill(); } }
      // the walkway's grating and its rail along the foot
      piece(g, [[-80, STAGE.near + 40], [SW + 80, STAGE.near + 40], [SW + 80, 2400], [-80, 2400]], 0.03);
      rod(g, [[-80, STAGE.near - 60], [SW + 80, STAGE.near - 60]], 12, 12, 0.03);
      for (let x = -40; x < SW + 40; x += 150) rod(g, [[x, STAGE.near - 60], [x, STAGE.near + 40]], 10, 10, 0.03);
      // a pipe crossing the top of the frame
      pipe(g, [[-80, 120], [SW + 80, 60]], 70, 0.05, 280);
    },
  },
  harbour: {
    light: 'moon', sky: 'open', ground: 'water', air: ['rain'], mist: true,
    far: (g) => {
      const base = STAGE.horizon;
      mass(g, skyline(-200, SW + 220, base, [30, 90], [120, 260], g.seed + 5, false), 0.92, { windows: 20, lit: 0.3 });
      for (let i = 0; i < nW(3); i++) { const x = 60 + i * 420 + hash(i, g.seed) * 80, h = 300 + 80 * hash(i, g.seed, 1); lattice(g, x, base, h, 50, 30, 0.9, 4); rod(g, [[x - 160, base - h], [x + 200, base - h]], 9, 6, 0.9); rod(g, [[x + 120, base - h], [x + 120, base - h * 0.45]], 2, 2, 0.9); }
    },
    mid: (g) => {
      const o = -g.L.side, side = o > 0 ? 1 : -1;
      // container stacks on the quay and a ship's bow
      const qx = SW / 2 + side * 400;
      for (let r = 0; r < 3; r++) for (let k = 0; k < 2; k++) mass(g, rect(qx - 170 + k * 170 + (r % 2) * 30, 1250 - r * 110, 160, 104), 0.5 + 0.06 * ((r + k) % 2));
      if (!g.ink) for (let r = 0; r < 3; r++) for (let k = 0; k < 2; k++) for (let v = 1; v < 8; v++) brushStroke(g.c, [[qx - 170 + k * 170 + (r % 2) * 30 + v * 20, 1254 - r * 110], [qx - 170 + k * 170 + (r % 2) * 30 + v * 20, 1350 - r * 110]], 2, 2, planeTone(g.s, 0.4));
      const bx = SW / 2 - side * 420;
      mass(g, [[bx - 260 * side, 1330], [bx + 200 * side, 1330], [bx + 260 * side, 1080], [bx - 200 * side, 1120]], 0.46, { windows: 8, lit: 0.4 });
      mass(g, rect(bx - 90, 960, 180, 140), 0.5, { windows: 10, lit: 0.4 });
    },
    near: (g) => {
      const o = -g.L.side, ex = o > 0 ? ER : EL, dirx = o > 0 ? -1 : 1;
      // the pier's posts and planks, a bollard with its rope sagging into the water
      piece(g, rect(ex + dirx * 40 - 60, 940, 120, 1100), 0.04, { lines: [[[ex + dirx * 40 - 30, 960], [ex + dirx * 40 - 30, 2000]]] });
      piece(g, rect(SW - ex - dirx * 60 - 50, 1180, 100, 900), 0.04);
      piece(g, [[-80, STAGE.near], [SW + 80, STAGE.near - 30], [SW + 80, 2400], [-80, 2400]], 0.03, { lines: [[[-80, STAGE.near + 60], [SW + 80, STAGE.near + 30]], [[-80, STAGE.near + 130], [SW + 80, STAGE.near + 100]]] });
      const bx = SW / 2 - dirx * 230;
      piece(g, [[bx - 60, STAGE.near], [bx - 46, STAGE.near - 90], [bx - 70, STAGE.near - 110], [bx + 70, STAGE.near - 110], [bx + 46, STAGE.near - 90], [bx + 60, STAGE.near]], 0.05);
      rod(g, Array.from({ length: 20 }, (_, i) => { const u = i / 19; return [lerp(bx, ex + dirx * 40, u), lerp(STAGE.near - 80, 1000, u) + Math.sin(u * Math.PI) * 160] as P; }), 9, 9, 0.05);
    },
  },
  hall: {
    light: 'window', sky: 'interior', ground: 'floor', air: ['motes'],
    far: (g) => {
      // the far wall's racks either side of the lit doorway, their status lights
      for (const side of [-1, 1]) for (let k = 0; k < 3; k++) { const x = SW / 2 + side * (330 + k * 150); mass(g, rect(x - 62, 760, 124, STAGE.horizon - 760), 0.86, { windows: 30, lit: 0.35 }); }
    },
    mid: (g) => {
      // the rows of racks running back to the far wall either side of the aisle, in one-point perspective: each face
      // its plane's value, its server units inked across it toward the vanishing point, two columns of status lights
      const vp: P = [g.L.at[0], STAGE.horizon - 170];
      for (const side of [-1, 1]) {
        for (let k = 3; k >= 0; k--) {
          const xa = SW / 2 + side * (330 + k * 150), top = 380 - k * 70, foot = 1450 + k * 60, toV = (x: number, y: number, u: number): P => [lerp(x, vp[0], u), lerp(y, vp[1], u)], d = 0.36 + 0.07 * (3 - k);
          const face: P[] = [[xa, top], toV(xa, top, 0.3), toV(xa, foot, 0.3), [xa, foot]];
          mass(g, face, d);
          if (g.ink) continue;
          for (let v = 1; v < 16; v++) { const y = lerp(top, foot, v / 16); brushStroke(g.c, [[xa, y], toV(xa, y, 0.3)], 1.6, 1, planeTone(g.s, d - 0.16)); }
          for (let v = 0; v < 15; v++) for (const col of [0.05, 0.11]) {
            const id = side * 100 + k * 20 + v, on = (hash(id, g.seed, 1) < 0.6) !== (hash(id, g.seed, 2) < 0.12 && hash(id, Math.floor(frameIdx(g.t) / 3), 3) < 0.5);
            if (!on) continue;
            const y = lerp(top, foot, (v + 0.5) / 16), p = toV(xa, y, col), sz = 7 - k;
            g.c.fillStyle = litColour(g, hash(id, g.seed, 4) < 0.15 ? 'accent' : 'practical'); g.c.fillRect(p[0] - sz / 2, p[1] - sz * 0.35, sz, sz * 0.7);
          }
        }
      }
    },
    near: (g) => {
      // the near racks' ends just inside the frame's edges, the cable tray hung across the top, cables across the floor
      for (const side of [-1, 1]) {
        const x0 = side < 0 ? EL - 80 : ER + 80, x1 = side < 0 ? EL + 70 : ER - 70;
        piece(g, [[x0, -40], [x1, -40], [x1, 2000], [x0, 2000]], 0.04, { lines: Array.from({ length: 18 }, (_, i) => [[x1, 80 + i * 105], [x0, 80 + i * 105]] as P[]) });
        for (let i = 0; i < 18; i++) if (hash(i, side, g.seed) < 0.6) { g.c.fillStyle = litColour(g, hash(i, side, 3) < 0.2 ? 'accent' : 'practical'); g.c.fillRect(x1 - side * 24 - 5, 110 + i * 105, 10, 7); }
      }
      // the tray: two rails and their rungs, hung on rods
      // (the rungs follow the rails' slope, 40 px over the sheet's width)
      const ty = 150, TRAY = 1240 / (SW + 160);
      for (const dy of [0, 46]) rod(g, [[-80, ty + dy], [SW + 80, ty + dy - 40]], 12, 12, 0.05);
      for (let x = -40; x < SW + 80; x += 70) rod(g, [[x, ty + 2 - (x + 80) * 0.032 * TRAY], [x + 8, ty + 46 - (x + 80) * 0.032 * TRAY]], 7, 7, 0.05);
      for (const x of [160, 520, 880].map((v) => v + DX)) rod(g, [[x, -40], [x, ty - (x + 80) * 0.032 * TRAY]], 6, 6, 0.05);
      for (let k = 0; k < 4; k++) rod(g, Array.from({ length: 16 }, (_, i) => { const u = i / 15; return [lerp(-80, SW + 80, u), STAGE.near + 40 + k * 30 + Math.sin(u * Math.PI * (1 + k)) * 24] as P; }), 12, 12, 0.03);
      piece(g, [[-80, STAGE.near + 90], [SW + 80, STAGE.near + 70], [SW + 80, 2400], [-80, 2400]], 0.02);
    },
  },
  room: {
    light: 'window', sky: 'interior', ground: 'floor', air: ['motes'],
    far: (g) => {
      // the far wall's shelves and a frame either side of the window
      for (const side of [-1, 1]) {
        const x0 = (side < 0 ? 40 : 700) + DX;
        for (let k = 0; k < 3; k++) { const y = 700 + k * 150; mass(g, rect(x0, y, 340, 14), 0.8); for (let b = 0; b < 9; b++) if (hash(b, k, side + g.seed) < 0.7) { const bw = 18 + 16 * hash(b, k, 2), bh = 60 + 60 * hash(b, k, 3); mass(g, rect(x0 + 10 + b * 36, y - bh, bw, bh), 0.82 + 0.05 * hash(b, k, 4)); } }
      }
    },
    mid: (g) => {
      // a desk under the window with its lamp and a plant
      mass(g, [[120 + DX, 1300], [960 + DX, 1300], [960 + DX, 1330], [120 + DX, 1330]], 0.4);
      for (const x of [150 + DX, 930 + DX]) mass(g, rect(x - 12, 1330, 24, 220), 0.4);
      mass(g, roundTree(220 + DX, 1300, 260, 200, g.seed), 0.45);
      const lx = 860 + DX; rod(g, [[lx, 1300], [lx - 40, 1120], [lx + 50, 1040]], 8, 6, 0.45); mass(g, [[lx + 20, 1010], [lx + 110, 1040], [lx + 70, 1080]], 0.45);
    },
    near: (g) => {
      const o = -g.L.side, ex = o > 0 ? ER : EL, dirx = o > 0 ? -1 : 1;
      // a curtain's folds at one edge, a chair's back at the other, a hanging lamp's cord
      piece(g, [[ex, -40], [ex + dirx * 230, -40], [ex + dirx * 170, 600], [ex + dirx * 250, 1300], [ex + dirx * 190, 2000], [ex, 2000]], 0.06, { lines: [[[ex + dirx * 80, -40], [ex + dirx * 60, 2000]], [[ex + dirx * 150, -40], [ex + dirx * 120, 1300]]] });
      const cx = SW - ex - dirx * 160;
      piece(g, [[cx - 140, 1240], [cx + 140, 1240], [cx + 120, 1500], [cx + 150, 2000], [cx - 150, 2000], [cx - 120, 1500]], 0.04, { lines: [[[cx - 110, 1330], [cx + 110, 1330]], [[cx - 105, 1420], [cx + 105, 1420]]] });
      rod(g, [[300 + DX, -40], [300 + DX, 180]], 4, 4, 0.05); piece(g, [[230 + DX, 180], [370 + DX, 180], [330 + DX, 230], [270 + DX, 230]], 0.05);
      piece(g, [[-80, STAGE.near + 60], [SW + 80, STAGE.near + 60], [SW + 80, 2400], [-80, 2400]], 0.03);
    },
  },
  kitchen: {
    light: 'window', sky: 'interior', ground: 'floor', air: ['motes'],
    far: (g) => {
      // tiles on the far wall, the shelf of jars and the hood
      if (!g.ink) for (let y = 640; y < STAGE.horizon; y += 46) brushStroke(g.c, [[-40, y], [SW + 40, y]], 1.5, 1.5, planeTone(g.s, 0.62));
      for (const side of [-1, 1]) { const x0 = (side < 0 ? 30 : 720) + DX; mass(g, rect(x0, 820, 330, 12), 0.8); for (let b = 0; b < 6; b++) { const bw = 36 + 14 * hash(b, side, 5), bh = 50 + 40 * hash(b, side, 6); mass(g, [[x0 + 12 + b * 52, 820], [x0 + 12 + b * 52, 820 - bh], [x0 + 18 + b * 52, 820 - bh - 12], [x0 + 6 + b * 52 + bw, 820 - bh - 12], [x0 + 12 + b * 52 + bw, 820 - bh], [x0 + 12 + b * 52 + bw, 820]], 0.84); } }
      mass(g, [[330 + DX, 380], [750 + DX, 380], [880 + DX, 560], [200 + DX, 560]], 0.78);
    },
    mid: (g) => {
      // the counter running across behind the hero, the stove's flame, hanging pans
      mass(g, rect(-80, 1250, SW + 160, 60), 0.46);
      mass(g, rect(-80, 1310, SW + 160, 300), 0.36);
      if (!g.ink) for (let x = 40; x < SW; x += 230) { brushStroke(g.c, [[x, 1330], [x, 1600]], 2, 2, planeTone(g.s, 0.26)); g.c.fillStyle = planeTone(g.s, 0.5); g.c.fillRect(x + 90, 1440, 50, 10); }
      for (let k = 0; k < nW(4); k++) { const x = 120 + k * 270 + 40 * hash(k, g.seed); rod(g, [[x, 560], [x, 640 + 30 * k % 60]], 4, 4, 0.6); mass(g, circle([x, 690 + 30 * k % 60], 46, 24, 40), 0.58); }
      if (!g.ink && !g.dim) for (let k = 0; k < 9; k++) { const x = 820 + DX + k * 12, h = 26 + 20 * hash(k, frameIdx(g.t) >> 1, 3); brushStroke(g.c, [[x, 1250], [x + 3, 1250 - h]], 8, 0, g.s.colors[k % 3 ? 'practical' : 'accent']); }
    },
    near: (g) => {
      const o = -g.L.side, ex = o > 0 ? ER : EL, dirx = o > 0 ? -1 : 1;
      // a rack of ladles hung from the top, a near pot steaming on the counter's corner, the counter's edge along the foot
      const rx = ex + dirx * 170;
      rod(g, [[ex - dirx * 40, 200], [rx + dirx * 200, 200]], 12, 12, 0.05);
      for (let k = 0; k < 5; k++) { const x = ex + dirx * (40 + k * 70); rod(g, [[x, 200], [x, 420 + 40 * (k % 2)]], 7, 7, 0.05); piece(g, circle([x, 440 + 40 * (k % 2)], 26, 16, 18), 0.05); }
      const px = SW - ex - dirx * 150, py = STAGE.near - 40;
      piece(g, [[px - 190, py - 210], [px + 190, py - 210], [px + 170, py + 40], [px - 170, py + 40]], 0.05, { lines: [[[px - 186, py - 160], [px + 186, py - 160]]] });
      piece(g, [[px - 210, py - 230], [px + 210, py - 230], [px + 210, py - 205], [px - 210, py - 205]], 0.07);
      for (const d of [-1, 1]) rod(g, [[px + d * 190, py - 170], [px + d * 250, py - 190]], 16, 16, 0.05);
      if (!g.ink && !g.dim) for (let k = 0; k < 5; k++) { const x = px - 120 + k * 60, h = 200 + 120 * hash(k, 9); brushStroke(g.c, Array.from({ length: 12 }, (_, i) => { const u = i / 11; return [x + Math.sin(u * 5 + g.t * 2 + k) * 24 * u, py - 240 - h * u] as P; }), 18, 2, paint(g.s, 'line', { alpha: 0.16 }), { taper: [0.2, 0] }); }
      piece(g, [[-80, STAGE.near + 80], [SW + 80, STAGE.near + 80], [SW + 80, 2400], [-80, 2400]], 0.03, { lines: [[[-80, STAGE.near + 120], [SW + 80, STAGE.near + 120]]] });
    },
  },
  forest: {
    light: 'moon', sky: 'open', ground: 'grass', air: ['leaves'], mist: true,
    far: (g) => {
      mass(g, ridge(-200, SW + 220, STAGE.horizon - 60, 260, g.seed + 7), 0.94);
      mass(g, treeLine(-200, SW + 220, STAGE.horizon, [40, 80], g.seed + 8, true), 0.86);
    },
    mid: (g) => {
      // (a wider sheet: more trees on out, the outer ones at the third row's foot and depth)
      for (let i = 0; i < nW(6); i++) {
        const side = i % 2 ? 1 : -1, x = SW / 2 + side * (300 + 120 * Math.floor(i / 2) + 40 * hash(i, g.seed)), h = 520 + 220 * hash(i, g.seed, 1), row = Math.min(2, Math.floor(i / 2));
        mass(g, hash(i, g.seed, 2) < 0.6 ? pine(x, STAGE.horizon + 70 + 30 * row, h, h * 0.45, g.seed + i) : roundTree(x, STAGE.horizon + 70, h * 0.8, h * 0.6, g.seed + i), 0.5 + 0.08 * row);
      }
    },
    near: (g) => {
      const o = -g.L.side, ex = o > 0 ? ER : EL, dirx = o > 0 ? -1 : 1;
      // a big trunk at the frame's edge with its branch reaching over, a second further in, leaves overhead, ferns at the foot
      piece(g, [[ex, -40], [ex + dirx * 200, -40], [ex + dirx * 170, 900], [ex + dirx * 230, 1900], [ex, 2000]], 0.05, { lines: [[[ex + dirx * 90, 100], [ex + dirx * 70, 700]], [[ex + dirx * 120, 900], [ex + dirx * 140, 1500]]] });
      rod(g, Array.from({ length: 12 }, (_, i) => { const u = i / 11; return [ex + dirx * (160 + u * 520), 420 - u * 220 + Math.sin(u * 3) * 40] as P; }), 46, 10, 0.05);
      const over: P[] = [[ex, -40]];
      for (let k = 0; k <= 14; k++) { const u = k / 14; over.push([ex + dirx * u * 820, 120 + 160 * Math.sin(u * Math.PI) * (0.6 + 0.4 * hash(k, g.seed, 3)) + 30 * hash(k, g.seed, 4)]); }
      over.push([ex + dirx * 820, -40]);
      piece(g, over, 0.06);
      piece(g, [[SW - ex - dirx * 40, 2000], [SW - ex - dirx * 40, 700], [SW - ex - dirx * 120, 700], [SW - ex - dirx * 130, 2000]], 0.06);
      const fern: P[] = [[-80, 2400], [-80, STAGE.near]];
      for (let x = -80; x <= SW + 80; x += 22) fern.push([x, STAGE.near + 40 - (hash(Math.round(x), g.seed, 5) * 110 + 30) * (x % 44 === 0 ? 1 : 0.2)]);
      fern.push([SW + 80, 2400]);
      piece(g, fern, 0.03);
    },
  },
  mountain: {
    light: 'moon', sky: 'open', ground: 'rock', air: ['snow'], mist: true,
    far: (g) => {
      const far = ridge(-200, SW + 220, STAGE.horizon - 120, 560, g.seed + 9, 320);
      mass(g, far, 0.95);
      // snow on the far ridge's tops: the light's side of each peak
      if (!g.ink) { g.c.save(); g.c.clip(pathOf(far)); g.c.fillStyle = paint(g.s, 'moon', { alpha: g.dim ? 0.05 : 0.22 }); g.c.fillRect(-200, 0, SW + 420, STAGE.horizon - 460); g.c.restore(); }
      mass(g, ridge(-200, SW + 220, STAGE.horizon, 260, g.seed + 10, 200), 0.85);
    },
    mid: (g) => {
      for (let i = 0; i < nW(5); i++) { const side = i % 2 ? 1 : -1, x = SW / 2 + side * (320 + 130 * Math.floor(i / 2)), h = 360 + 160 * hash(i, g.seed); mass(g, pine(x, STAGE.horizon + 80, h, h * 0.42, g.seed + 20 + i), 0.55); }
      mass(g, rock(SW / 2 + g.L.side * 330, STAGE.horizon + 120, 360, 160, g.seed + 30), 0.5);
    },
    near: (g) => {
      const o = -g.L.side, ex = o > 0 ? ER : EL, dirx = o > 0 ? -1 : 1;
      piece(g, [[ex, 600], [ex + dirx * 160, 760], [ex + dirx * 260, 1100], [ex + dirx * 380, 1500], [ex + dirx * 330, 2000], [ex, 2000]], 0.05, { lines: [[[ex + dirx * 150, 900], [ex + dirx * 230, 1250]], [[ex + dirx * 60, 1100], [ex + dirx * 160, 1500]]] });
      piece(g, pine(SW - ex - dirx * 90, 1900, 1300, 360, g.seed + 40), 0.06);
      piece(g, [[-80, 2400], [-80, STAGE.near + 40], [sx(200), STAGE.near], [sx(420), STAGE.near + 50], [sx(700), STAGE.near + 10], [SW + 80, STAGE.near + 60], [SW + 80, 2400]], 0.03);
    },
  },
  desert: {
    light: 'sun', sky: 'open', ground: 'sand', air: ['dust'],
    far: (g) => {
      const base = STAGE.horizon;
      for (let i = 0; i < nW(4); i++) { const x = -60 + i * 340 + hash(i, g.seed) * 120, w = 160 + 140 * hash(i, g.seed, 1), h = 140 + 160 * hash(i, g.seed, 2); mass(g, [[x - w * 0.7, base], [x - w * 0.45, base - h * 0.85], [x - w * 0.4, base - h], [x + w * 0.4, base - h], [x + w * 0.45, base - h * 0.85], [x + w * 0.7, base]], 0.92); }
      mass(g, ridge(-200, SW + 220, base + 10, 60, g.seed + 11, 400), 0.86);
    },
    mid: (g) => {
      const dune = (y: number, amp: number, seed: number, depth: number) => mass(g, [[-100, 2400], ...Array.from({ length: nW(30) }, (_, i) => { const x = -100 + i * 44; return [x, y - amp * (0.5 + 0.5 * Math.sin(x / 230 + seed))] as P; }), [SW + 120, 2400]], depth);
      dune(STAGE.horizon + 60, 70, g.seed, 0.6);
      mass(g, rock(SW / 2 - g.L.side * 380, STAGE.horizon + 110, 300, 220, g.seed + 3), 0.5);
      for (const x of [SW / 2 + g.L.side * 360]) { rod(g, [[x, STAGE.horizon + 140], [x, STAGE.horizon - 200]], 10, 8, 0.5); rod(g, [[x - 40, STAGE.horizon - 180], [x + 40, STAGE.horizon - 180]], 6, 6, 0.5); }
    },
    near: (g) => {
      const o = -g.L.side, ex = o > 0 ? ER : EL, dirx = o > 0 ? -1 : 1;
      piece(g, [[ex, 860], [ex + dirx * 120, 820], [ex + dirx * 260, 980], [ex + dirx * 300, 1380], [ex + dirx * 420, 1700], [ex + dirx * 420, 2000], [ex, 2000]], 0.05, { lines: [[[ex + dirx * 140, 1000], [ex + dirx * 200, 1400]]] });
      rod(g, [[SW - ex - dirx * 120, 2000], [SW - ex - dirx * 160, 1300], [SW - ex - dirx * 260, 1080]], 26, 8, 0.05);
      rod(g, [[SW - ex - dirx * 160, 1400], [SW - ex - dirx * 60, 1200]], 14, 5, 0.05);
      piece(g, [[-80, 2400], ...Array.from({ length: nW(14) }, (_, i) => [-80 + i * 95, STAGE.near + 40 + 40 * Math.sin(i * 0.8 + g.seed)] as P), [SW + 80, 2400]], 0.04);
    },
  },
  field: {
    light: 'moon', sky: 'open', ground: 'rows', air: ['motes'], mist: true,
    far: (g) => {
      mass(g, treeLine(-200, SW + 220, STAGE.horizon, [30, 60], g.seed + 12, false), 0.9);
      for (let i = 0; i < nW(4); i++) lattice(g, -100 + i * 400, STAGE.horizon, 170, 34, 12, 0.9, 2.5, 2);
    },
    mid: (g) => {
      // the line's pylons either side, the wires sagging between them over the hero
      const xs = [SW / 2 - 430, SW / 2 + 430];
      for (const x of xs) lattice(g, x, STAGE.horizon + 90, 760, 150, 30, 0.5, 7, 3);
      for (let k = 0; k < 3; k++) rod(g, Array.from({ length: 30 }, (_, i) => { const u = i / 29; return [lerp(xs[0]! - 100 - 200, xs[1]! + 100 + 200, u), STAGE.horizon + 90 - 760 * (1 - k * 0.16) + 10 + Math.sin(u * Math.PI) * 130] as P; }), 3, 3, 0.5);
      mass(g, [[860 + DX, STAGE.horizon + 20], [860 + DX, STAGE.horizon - 90], [940 + DX, STAGE.horizon - 150], [1020 + DX, STAGE.horizon - 90], [1020 + DX, STAGE.horizon + 20]], 0.7, { windows: 4, lit: 0.6 });
    },
    near: (g) => {
      const o = -g.L.side, ex = o > 0 ? ER : EL, dirx = o > 0 ? -1 : 1;
      // a utility pole at the edge, a fence across the foot, tall grass
      rod(g, [[ex + dirx * 110, 2000], [ex + dirx * 110, 200]], 48, 34, 0.05);
      rod(g, [[ex + dirx * 10, 300], [ex + dirx * 260, 280]], 22, 22, 0.05);
      for (const dx of [40, 200]) { g.c.fillStyle = g.ink ? '#000' : planeTone(g.s, 0.3); g.c.fillRect(ex + dirx * dx - 8, 262, 16, 24); }
      for (let x = -40; x < SW + 40; x += 260) piece(g, [[x, STAGE.near - 330 - 30 * hash(x, 3)], [x + 34, STAGE.near - 340 - 30 * hash(x, 3)], [x + 38, STAGE.near + 300], [x - 4, STAGE.near + 300]], 0.04);
      for (const y of [STAGE.near - 280, STAGE.near - 170, STAGE.near - 60]) rod(g, Array.from({ length: 12 }, (_, i) => { const u = i / 11; return [lerp(-80, SW + 80, u), y + 14 * Math.sin(u * 4.4 * Math.PI) + 20 * u] as P; }), 4, 4, 0.04);
      const grass: P[] = [[-80, 2400], [-80, STAGE.near + 30]];
      for (let x = -80; x <= SW + 80; x += 16) grass.push([x, STAGE.near + 60 - (hash(Math.round(x), g.seed, 7) * 220 + 30) * ((x / 16) % 2 ? 1 : 0.15)]);
      grass.push([SW + 80, 2400]);
      piece(g, grass, 0.03);
    },
  },
  space: {
    light: 'sun', sky: 'space', ground: 'limb', air: ['stars'],
    far: (g) => {
      // a far moon and the station's distant module
      const m: P = [SW / 2 - g.L.side * 330, 520];
      if (g.ink) { g.c.fillStyle = '#000'; g.c.beginPath(); g.c.arc(m[0], m[1], 70, 0, TAU); g.c.fill(); }
      else celPaint(g.c, g.s, { shape: circle(m, 70, 40), fill: planeTone(g.s, 0.86), shadow: { dir: g.L.dir, depth: 36 }, line: false });
    },
    mid: () => {},
    near: (g) => {
      const o = -g.L.side, ex = o > 0 ? ER : EL, dirx = o > 0 ? -1 : 1;
      // the station's truss across the corner, its solar wing, an antenna boom
      const a: P = [ex, 420], b: P = [ex + dirx * 520, -40];
      for (const k of [0, 70]) rod(g, [[a[0], a[1] + k], [b[0], b[1] + k]], 14, 14, 0.06);
      for (let i = 0; i < 9; i++) { const u0 = i / 9, u1 = (i + 1) / 9; rod(g, [[lerp(a[0], b[0], u0), lerp(a[1], b[1], u0)], [lerp(a[0], b[0], u1), lerp(a[1], b[1], u1) + 70]], 6, 6, 0.06); }
      const wing: P[] = [[ex + dirx * 30, 1400], [ex + dirx * 330, 1290], [ex + dirx * 380, 1900], [ex + dirx * 60, 2000]];
      piece(g, wing, 0.1, { lines: Array.from({ length: 6 }, (_, i) => [[lerp(ex + dirx * 30, ex + dirx * 330, (i + 1) / 7), lerp(1400, 1290, (i + 1) / 7)], [lerp(ex + dirx * 60, ex + dirx * 380, (i + 1) / 7), lerp(2000, 1900, (i + 1) / 7)]] as P[]) });
      rod(g, [[SW - ex, 1000], [SW - ex - dirx * 260, 900]], 10, 6, 0.06);
    },
  },
  sea: {
    light: 'surface', sky: 'water', ground: 'seabed', air: ['bubbles'],
    far: (g) => {
      mass(g, ridge(-200, SW + 220, STAGE.horizon, 200, g.seed + 13, 180), 0.9);
    },
    mid: (g) => {
      // the reef's rocks and coral fans either side, kelp swaying
      for (const side of [-1, 1]) { mass(g, rock(SW / 2 + side * 400, STAGE.horizon + 120, 380, 260, g.seed + side), 0.5); }
      for (let i = 0; i < 6; i++) {
        const side = i % 2 ? 1 : -1, x = SW / 2 + side * (280 + 60 * i), h = 500 + 200 * hash(i, g.seed, 4), sway = 30 * Math.sin(g.t * 1.4 + i);
        rod(g, Array.from({ length: 14 }, (_, k) => { const u = k / 13; return [x + Math.sin(u * 4 + i) * 24 + sway * u * u, STAGE.horizon + 100 - h * u] as P; }), 26, 6, 0.48);
      }
    },
    near: (g) => {
      const o = -g.L.side, ex = o > 0 ? ER : EL, dirx = o > 0 ? -1 : 1;
      piece(g, [[ex, 1000], [ex + dirx * 200, 1080], [ex + dirx * 330, 1400], [ex + dirx * 300, 2000], [ex, 2000]], 0.05);
      for (let i = 0; i < 3; i++) { const x = ex + dirx * (60 + i * 80), h = 900 + 200 * i, sway = 40 * Math.sin(g.t * 1.1 + i); rod(g, Array.from({ length: 16 }, (_, k) => { const u = k / 15; return [x + Math.sin(u * 5 + i) * 30 + sway * u * u, 1900 - h * u] as P; }), 40, 8, 0.05); }
      piece(g, [[-80, 2400], [-80, STAGE.near + 60], [sx(300), STAGE.near + 20], [sx(600), STAGE.near + 80], [SW + 80, STAGE.near + 30], [SW + 80, 2400]], 0.04);
    },
  },
  close: {
    light: 'moon', sky: 'open', ground: 'table', air: ['rain'],
    far: (g) => {
      // the far world thrown out of focus: soft flat discs of its lights (bokeh), two sizes
      if (g.ink) return;
      g.c.save();
      for (let i = 0; i < nW(26); i++) {
        const x = hash(i, g.seed, 1) * SW, y = 120 + hash(i, g.seed, 2) * 1100, r = (i % 3 ? 40 : 90) * (0.7 + 0.6 * hash(i, g.seed, 3)), role: CelRole = hash(i, g.seed, 4) < 0.7 ? 'moon' : hash(i, g.seed, 4) < 0.85 ? 'practical' : 'accent';
        g.c.globalAlpha = g.dim ? 0.04 : 0.1 + 0.08 * hash(i, g.seed, 5);
        g.c.fillStyle = g.s.colors[role]; g.c.beginPath(); g.c.arc(x, y, r, 0, TAU); g.c.fill();
        g.c.globalAlpha *= 1.6; g.c.strokeStyle = g.s.colors[role]; g.c.lineWidth = 2; g.c.stroke();
      }
      g.c.restore();
    },
    mid: () => {},
    near: (g) => {
      // the table's near edge, out of focus
      piece(g, [[-80, STAGE.near + 40], [SW + 80, STAGE.near + 10], [SW + 80, 2400], [-80, 2400]], 0.04);
    },
  },
};

// ---- the planes every place shares: the sky, the light, the ground, the air ----

/** The sky: the one gradient, with stars at night, cloud banks or the interior's wall, and the place's light behind the hero. */
function sky(g: G, def: PlaceDef) {
  const c = g.c, s = g.s, L = g.L;
  if (g.ink) return;
  const night = lightOf(roleRGB(s, 'sky')) < 110;
  if (def.sky === 'interior') {
    // the far wall: a flat value with its panel seams, the ceiling in bands over it
    celSky(c, s, [-200, -200, SW + 400, STAGE.horizon + 400], { horizon: 0.72, top: 0.12, bottom: 0.5, glow: 0.18 });
    mottle(c, [-200, -200, SW + 400, STAGE.horizon + 400], 0.55);
    c.save(); c.strokeStyle = planeTone(s, 0.55); c.lineWidth = 2;
    for (let x = -60; x < SW + 60; x += 180) { c.beginPath(); c.moveTo(x, 420); c.lineTo(x, STAGE.horizon); c.stroke(); }
    c.restore();
    for (let k = 0; k < 4; k++) { c.fillStyle = planeTone(s, 0.3 + 0.1 * k); c.fillRect(-200, 300 - k * 70, SW + 400, 26); }
  } else if (def.sky === 'water') {
    celSky(c, s, [-200, -200, SW + 400, 2320], { horizon: 0.55, top: 0.85, bottom: 0.2, glow: 0.3 });
    mottle(c, [-200, -200, SW + 400, 2320], 0.4);
  } else {
    celSky(c, s, [-200, -200, SW + 400, STAGE.horizon + 600], { horizon: 0.78, top: def.sky === 'space' ? 0.02 : 0.15, bottom: 0.5, glow: 0.16 });
    mottle(c, [-200, -200, SW + 400, STAGE.horizon + 600], 0.4);
  }
  // stars: seeded points, a tenth of them twinkling on threes
  if ((night && def.sky === 'open') || def.sky === 'space') {
    const step = Math.floor(frameIdx(g.t) / 3), n = nW(def.sky === 'space' ? 220 : 90);
    c.save(); c.fillStyle = s.colors.line;
    for (let i = 0; i < n; i++) {
      const x = hash(i, g.seed, 11) * SW, y = hash(i, g.seed, 12) * (def.sky === 'space' ? 1900 : 1000), r = 0.8 + 2.2 * hash(i, g.seed, 13) ** 3;
      c.globalAlpha = (0.25 + 0.6 * hash(i, g.seed, 14)) * (hash(i, g.seed, 15) < 0.1 && hash(i, step, 16) < 0.5 ? 0.3 : 1);
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    c.restore();
  }
  if (def.sky === 'open') {
    // two cloud banks: one high, one across the light's foot (the light shows through between them)
    cloudBank(c, s, [-160, 160, SW + 320, 220], g.t, { seed: g.seed + 2, puffs: nW(7), rows: 2, alpha: night ? 0.07 : 0.16, drift: 4 });
    cloudBank(c, s, [-160, L.at[1] + L.r * 0.35, SW + 320, 200], g.t, { seed: g.seed + 3, puffs: nW(8), rows: 3, role: night ? 'moon' : 'line', alpha: night ? 0.09 : 0.14, drift: 7 });
  }
}

/** The place's light behind the hero: the moon (an eclipse's corona when the script's moon is dark), a lit window, the sun, the water's surface. */
function lightOfPlace(g: G, def: PlaceDef) {
  const c = g.c, s = g.s, L = g.L;
  const eclipse = lightOf(roleRGB(s, 'moon')) < lightOf(roleRGB(s, 'sky'));
  if (g.ink) {
    // a solid ink disc with its rays (Kokuyō 56.0 s), a window solid ink with its light-cut mullions
    c.fillStyle = '#000';
    if (def.light === 'window') { c.fill(pathOf(windowShape(L))); c.fillStyle = '#fff'; for (const l of mullions(L)) c.fillRect(...l); }
    else if (def.light === 'sun') { c.beginPath(); c.arc(L.at[0], L.at[1], L.r, 0, TAU); c.fill(); corona(c, s, L.at, L.r, g.t, { n: 120, len: L.r * 0.9, width: 5, seed: g.seed + 4, bursts: 7, role: darkest(s) }); }
    return;
  }
  if (g.dim) { if (def.light !== 'surface' && def.light !== 'moon') { c.fillStyle = planeTone(s, 0.4); if (def.light === 'window') c.fill(pathOf(windowShape(L))); else { c.beginPath(); c.arc(L.at[0], L.at[1], L.r, 0, TAU); c.fill(); } } return; }
  const rays = (role: CelRole, n: number, alpha: number, from: P, len: number, spread: [number, number]) => {
    for (let i = 0; i < n; i++) { const a = lerp(spread[0], spread[1], (i + 0.5 * hash(i, g.seed, 21)) / n), w1 = 90 + 160 * hash(i, g.seed, 22); lightCone(c, s, from, [from[0] + Math.cos(a) * len, from[1] + Math.sin(a) * len], 20, w1, { role, alpha: alpha * (0.5 + hash(i, g.seed, 23)) }); }
  };
  if (def.light === 'window') {
    // a tall lit window (a doorway's light): flat light, its mullions, the light thrown down across the floor in cones
    const win = windowShape(L);
    glow(c, (g2) => { g2.fillStyle = s.colors.moon; g2.fill(pathOf(win)); }, { radius: 40, alpha: 0.5 });
    c.fillStyle = planeTone(s, 0.35); for (const l of mullions(L)) c.fillRect(...l);
    rays('moon', 5, 0.07, [L.at[0], L.at[1] - L.r * 0.4], 1500, [Math.PI * 0.32, Math.PI * 0.68]);
    return;
  }
  if (def.light === 'surface') {
    // the surface overhead: a bright wavy band, Snell's window brightest over the light, shafts down through the water
    const band: P[] = [[-100, -100], [SW + 100, -100]];
    for (let x = SW + 100; x >= -100; x -= 20) band.push([x, 150 + 18 * Math.sin(x / 70 + g.t * 2) + 10 * Math.sin(x / 31 - g.t * 3)]);
    glow(c, (g2) => { g2.fillStyle = s.colors.moon; g2.fill(pathOf(band)); }, { radius: 30, alpha: 0.5 });
    c.fillStyle = s.colors.line; c.beginPath(); c.ellipse(L.at[0], 110, 220, 50, 0, 0, TAU); c.fill();
    for (let i = 0; i < 7; i++) { const x = L.at[0] + (i - 3) * 150 + 40 * Math.sin(g.t * 0.6 + i), w = 70 + 80 * hash(i, g.seed, 25); lightCone(c, s, [x, 140], [x + (x - L.at[0]) * 0.5, 1700], w * 0.5, w * 2.2, { role: 'moon', alpha: 0.08 + 0.05 * Math.sin(g.t * 1.3 + i * 2) }); }
    return;
  }
  if (def.light === 'moon') {
    // the place's own sky light low behind the hero (a town's glow, dusk over a field, a lit sky over the water) in
    // three flat steps of paint toward the light, its rays fanning up: never html-anime's moon or eclipse disc pasted
    // behind every subject (the eclipse script's light is its accent: a red dusk)
    const role: CelRole = eclipse ? 'accent' : 'moon', hy = STAGE.horizon, x = L.at[0];
    rays(role, 7, 0.05, [x, hy], 1700, [Math.PI * 1.08, Math.PI * 1.92]);
    for (const [rx, ry, k] of [[1150, 560, 0.78], [820, 360, 0.52], [520, 190, 0.22]] as const) { c.fillStyle = paint(s, role, { mix: 'sky', k }); c.beginPath(); c.ellipse(x, hy, rx, ry, 0, Math.PI, TAU); c.fill(); }
    return;
  }
  const disc = circle(L.at, L.r, 72);
  if (eclipse) {
    corona(c, s, L.at, L.r, g.t, { n: 150, len: L.r * 0.7, width: 6, seed: g.seed + 4, bursts: 6 });
    practical(c, s, disc, { role: 'accent', halo: L.r * 0.1, alpha: 0.8 });
    celPaint(c, s, { shape: disc, fill: 'moon', line: 'accent', outer: 4 });
    return;
  }
  // the sun: its rays first, then a halo of one flat band, the disc glowing
  rays(def.light === 'sun' ? 'practical' : 'moon', 7, 0.05, L.at, 1600, [0, TAU]);
  glow(c, (g2) => { practical(g2, s, disc, { role: 'moon', halo: L.r * 0.18 }); }, { radius: 60, alpha: 0.55 });
}
const windowShape = (L: StageLight): P[] => { const w = L.r * 1.25, h = L.r * 2.6, x = L.at[0], top = L.at[1] - h * 0.55; return [[x - w / 2, top + h], [x - w / 2, top + w / 2], ...Array.from({ length: 13 }, (_, i) => { const a = Math.PI + (i / 12) * Math.PI; return [x + Math.cos(a) * w / 2, top + w / 2 + Math.sin(a) * w / 2] as P; }), [x + w / 2, top + h]]; };
const mullions = (L: StageLight): Rect[] => { const w = L.r * 1.25, h = L.r * 2.6, x = L.at[0], top = L.at[1] - h * 0.55; return [[x - 7, top, 14, h], [x - w / 2, top + h * 0.45, w, 12], [x - w / 2, top + h * 0.72, w, 12]]; };

/** The ground from the horizon to the frame's foot in stepped value bands (nearer, darker), its texture, the light's reflection and the hero's cast shadow. */
function ground(g: G, def: PlaceDef, layer: 'texture' | 'over', hero: ((c: Ctx, light: StageLight) => void) | null = null) {
  const c = g.c, s = g.s, L = g.L, y0 = STAGE.horizon, y1 = GROUND_FOOT, n = 8;
  if (layer === 'over') return groundOver(g, def, hero);
  if (def.ground === 'limb') {
    // a planet's limb across the foot: its lit edge toward the light, an atmosphere band over it
    const R = 2600, cx = SW / 2 + L.side * 600, cy = STAGE.horizon + R - 120;
    if (g.ink) { c.fillStyle = '#000'; c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.fill(); return; }
    c.save(); c.strokeStyle = paint(s, 'moon', { alpha: g.dim ? 0.05 : 0.3 }); c.lineWidth = 40; c.beginPath(); c.arc(cx, cy, R + 20, 0, TAU); c.stroke(); c.restore();
    celPaint(c, s, { shape: circle([cx, cy], R, 360), fill: planeTone(s, 0.45), shadow: { dir: g.L.dir, depth: 260 }, line: false });
    c.save(); c.clip(pathOf(circle([cx, cy], R, 360))); c.strokeStyle = planeTone(s, 0.38); c.lineWidth = 14;
    for (let k = 0; k < 6; k++) { c.beginPath(); c.ellipse(cx - 300 + k * 120, cy - R + 140 + k * 70, 420 - k * 30, 40, 0.1, 0, TAU); c.stroke(); }
    c.restore();
    return;
  }
  const band = (k: number) => y0 + (y1 - y0) * Math.pow(k / n, 1.7);
  if (g.ink) {
    // the impact frame: the ground left as paper (the far plane's foot cut off at the horizon)
    c.fillStyle = '#fff'; c.fillRect(-200, y0, SW + 400, y1 - y0 + 200);
    return;
  }
  const deep = def.ground === 'water' || def.ground === 'seabed';
  for (let k = 0; k < n; k++) {
    // each band its own flat value, nearer and darker (planeTone): a cel's ground, never a gradient
    c.fillStyle = planeTone(s, lerp(deep ? 0.7 : 0.68, 0.1, Math.pow(k / (n - 1), 0.8)) + (k % 2 ? 0.025 : 0));
    c.fillRect(-200, band(k), SW + 400, band(k + 1) - band(k) + 1);
  }
  // the light's pool on the ground before the hero: two flat steps of a lighter value (a cel's falloff)
  if (!g.dim) for (const [rx, ry, a] of [[620, 150, 0.1], [380, 90, 0.12]] as const) { c.fillStyle = paint(s, 'moon', { alpha: a }); c.beginPath(); c.ellipse(L.at[0] - L.side * 60, y0 + ry * 0.9, rx, ry, 0, 0, TAU); c.fill(); }
  const vp: P = [L.at[0], y0 - 60];
  c.save(); c.lineCap = 'round';
  const line = (pts: P[], w: number, col: string) => brushStroke(c, pts, w, w, col);
  if (def.ground === 'floor' || def.ground === 'deck' || def.ground === 'roof') {
    // seams converging on the light, and across at each band
    const step = def.ground === 'deck' ? 260 : def.ground === 'roof' ? 340 : 150;
    for (let x = -1600; x <= SW + 1620; x += step) { const u = (y0 + 4 - vp[1]) / (y1 - vp[1]); line([[lerp(vp[0], x, u), y0 + 4], [x, y1]], 2.5, planeTone(s, 0.05)); }
    for (let k = 1; k < n; k++) line([[-200, band(k)], [SW + 200, band(k)]], 1.5 + k * 0.4, planeTone(s, 0.06));
  } else if (def.ground === 'water' || def.ground === 'table') {
    // ripples: short flat dashes of the light, more and longer near
    for (let i = 0; i < nW(90); i++) { const v = hash(i, g.seed, 41), y = lerp(y0 + 6, y1, v * v), x = hash(i, g.seed, 42) * (SW + 100) - 50 + Math.sin(g.t * 1.2 + i) * 6, l = 20 + 120 * v; line([[x, y], [x + l, y]], 1.5 + 3 * v, paint(s, 'line', { alpha: 0.12 + 0.12 * v })); }
  } else if (def.ground === 'grass' || def.ground === 'rows') {
    if (def.ground === 'rows') for (let x = -2000; x <= SW + 2020; x += 120) line([[lerp(vp[0], x, 0.04), y0 + 4], [x, y1]], 3, planeTone(s, 0.08));
    for (let i = 0; i < nW(160); i++) { const v = hash(i, g.seed, 43), y = lerp(y0 + 8, y1, v * v), x = hash(i, g.seed, 44) * (SW + 100) - 50, h = 6 + 40 * v; line([[x, y], [x + h * 0.15, y - h]], 2 + 3 * v, planeTone(s, 0.04 + 0.12 * (1 - v))); }
  } else if (def.ground === 'sand' || def.ground === 'seabed') {
    for (let k = 0; k < 22; k++) { const v = (k + 0.5) / 22, y = lerp(y0 + 10, y1, v * v); line(Array.from({ length: nW(24) }, (_, i) => { const x = -100 + i * 56; return [x, y + Math.sin(x / (60 + 200 * v) + k) * (4 + 14 * v)] as P; }), 1.5 + 3 * v, paint(s, 'line', { alpha: 0.08 + 0.1 * v })); }
  } else if (def.ground === 'rock') {
    for (let i = 0; i < nW(40); i++) { const v = hash(i, g.seed, 45), y = lerp(y0 + 10, y1, v * v), x = hash(i, g.seed, 46) * (SW + 100) - 50, w = 20 + 140 * v; c.fillStyle = planeTone(s, 0.08 + 0.1 * (1 - v)); c.fill(pathOf(rock(x, y, w, w * 0.4, i))); }
  }
  c.restore();
}
/** Over the ground, unpanned: the light's reflection on a wet ground, the hero's cast shadow and its broken reflection. */
function groundOver(g: G, def: PlaceDef, hero: ((c: Ctx, light: StageLight) => void) | null) {
  const c = g.c, s = g.s, L = g.L, y0 = STAGE.horizon, y1 = GROUND_FOOT;
  if (def.ground === 'limb') return;
  if (g.ink) { c.fillStyle = '#000'; c.fill(pathOf(castShadow(g))); return; }
  const wet = ['water', 'floor', 'roof', 'table', 'deck'].includes(def.ground);
  if (wet && !g.dim) {
    // the light's reflection down the wet ground: a column of broken flat strokes under it
    for (let i = 0; i < 26; i++) { const v = i / 25, y = lerp(y0 + 10, y1 - 200, v), w = (L.r * (0.5 + 0.8 * v)) * (0.4 + 0.6 * hash(i, g.seed, 47)), x = L.at[0] + (hash(i, g.seed, 48) - 0.5) * 60 + Math.sin(g.t * 2 + i) * 8; brushStroke(c, [[x - w / 2, y], [x + w / 2, y]], 3 + 6 * v, 3 + 6 * v, paint(s, 'moon', { alpha: 0.32 - 0.2 * v }), { taper: [0.3, 0.3] }); }
  }
  // the hero's cast shadow toward the camera, away from the light
  c.fillStyle = paint(s, 'ink', { alpha: 0.55 }); c.fill(pathOf(castShadow(g)));
  if (wet && hero) {
    // its reflection: the hero mirrored about its foot on a sheet, laid back in 4 px rows each pushed sideways by a
    // ripple that widens and fades away from the foot (a wet ground's reflection, not a striped copy)
    const [hc] = sheets(), m = c.getTransform(), foot = m.transformPoint(new DOMPoint(g.hx, STAGE.foot)).y, deep = g.hs * 0.9 * Math.hypot(m.c, m.d);
    hc.setTransform(1, 0, 0, 1, 0, 0); hc.clearRect(0, 0, hc.canvas.width, hc.canvas.height); hc.setTransform(m);
    hc.translate(0, STAGE.foot * 2); hc.scale(1, -1);
    hero(hc, { ...L, reflection: true });
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
    for (let y = Math.floor(foot); y < foot + deep; y += 4) {
      const v = (y - foot) / deep, dx = Math.sin(y * 0.11 + g.t * 5) * (1.5 + 14 * v) + Math.sin(y * 0.031 - g.t * 2) * 5 * v;
      c.globalAlpha = 0.3 * (1 - v);
      c.drawImage(hc.canvas, 0, y, hc.canvas.width, 4, dx, y, hc.canvas.width, 4);
    }
    c.restore();
  }
}
/** The hero's cast shadow: a flat skewed quad from its foot toward the camera, away from the light. */
const castShadow = (g: G): P[] => { const w = g.hs * 0.62, x = g.hx, y = STAGE.foot, sk = -g.L.side * 220; return [[x - w / 2, y - 6], [x + w / 2, y - 6], [x + w * 0.62 + sk, y + 300], [x - w * 0.62 + sk, y + 300]]; };

/** The mist: two flat bands of the light's role along the horizon, drifting (the haze between the far and the mid planes). */
function mist(g: G) {
  if (g.ink) return;
  cloudBank(g.c, g.s, [-200, STAGE.horizon - 140, SW + 400, 150], g.t, { seed: g.seed + 6, puffs: nW(9), rows: 2, role: 'moon', alpha: g.dim ? 0.03 : 0.1, drift: 9 });
}

/** The place's air on ones, over everything. */
function air(g: G, kinds: Air[]) {
  if (g.ink) return;
  const c = g.c, s = g.s, t = g.t;
  for (const k of kinds) {
    if (k === 'rain') rainField(c, s, [-200, -200, SW + 400, 2320], t, { seed: g.seed + 1, n: nW(44), layers: [0.42, 0.22] });
    else if (k === 'snow') { c.save(); c.fillStyle = s.colors.line; for (let i = 0; i < nW(90); i++) { const v = 40 + 60 * hash(i, g.seed, 51), x = (hash(i, g.seed, 52) * (SW + 100) + Math.sin(t * 0.8 + i) * 30) % (SW + 100) - 50, y = ((hash(i, g.seed, 53) * 2000 + v * t) % 2000) - 40, r = 1.5 + 4 * hash(i, g.seed, 54) ** 2; c.globalAlpha = 0.35 + 0.4 * hash(i, g.seed, 55); c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); } c.restore(); }
    else if (k === 'bubbles') { c.save(); c.strokeStyle = s.colors.line; c.lineWidth = 2; for (let i = 0; i < nW(40); i++) { const v = 60 + 90 * hash(i, g.seed, 56), x = hash(i, g.seed, 57) * SW + Math.sin(t * 3 + i) * 8, y = 1900 - ((hash(i, g.seed, 58) * 2000 + v * t) % 2000), r = 3 + 10 * hash(i, g.seed, 59) ** 2; c.globalAlpha = 0.4; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke(); } c.restore(); }
    else if (k === 'embers' || k === 'motes' || k === 'dust' || k === 'leaves' || k === 'stars') {
      const n = nW(k === 'stars' ? 0 : k === 'dust' ? 50 : 40);
      c.save();
      for (let i = 0; i < n; i++) {
        const speed = k === 'embers' ? -60 : k === 'leaves' ? 70 : k === 'dust' ? 0 : -10, drift = k === 'dust' ? 160 : k === 'leaves' ? 50 : 12;
        const x = ((hash(i, g.seed, 61) * (SW + 220) + drift * t * (0.6 + 0.6 * hash(i, g.seed, 62))) % (SW + 220)) - 110, y = ((hash(i, g.seed, 63) * 1900 + speed * t * (0.6 + 0.6 * hash(i, g.seed, 64))) % 1900 + 1900) % 1900;
        const l = k === 'dust' ? 30 + 50 * hash(i, g.seed, 65) : 6 + 10 * hash(i, g.seed, 65), col = k === 'embers' ? s.colors[hash(i, g.seed, 66) < 0.5 ? 'practical' : 'accent'] : k === 'leaves' ? planeTone(s, 0.15) : s.colors.line;
        c.globalAlpha = (k === 'leaves' ? 0.9 : 0.3 + 0.5 * hash(i, g.seed, 67)) * (k === 'embers' && frameIdx(t) % (5 + (i % 4)) === 0 ? 0.3 : 1);
        if (k === 'leaves') { const a = t * 3 + i; c.fillStyle = col; c.beginPath(); c.ellipse(x, y, 12, 5, a, 0, TAU); c.fill(); }
        // (motes are specks hanging in the light, never streaks: a stroke indoors reads as rain)
        else if (k === 'motes') { c.fillStyle = col; c.beginPath(); c.arc(x, y, 1.2 + 2.2 * hash(i, g.seed, 68), 0, TAU); c.fill(); }
        else brushStroke(c, [[x, y], [x + (k === 'dust' ? l : l * 0.3), y - (k === 'dust' ? 0 : l)]], (k === 'dust' ? 2 : 2.5) * (0.6 + hash(i, g.seed, 68)), 0, col);
      }
      c.restore();
    }
  }
}

// ---- the stage ----

let heroSheet: HTMLCanvasElement | null = null, haloSheet: HTMLCanvasElement | null = null;
/** The two frame-sized sheets the hero is drawn on alone (its reflection, the impact frame's halo). */
function sheets(): [CanvasRenderingContext2D, CanvasRenderingContext2D] {
  if (!heroSheet) { heroSheet = document.createElement('canvas'); heroSheet.width = W; heroSheet.height = H; haloSheet = document.createElement('canvas'); haloSheet.width = W; haloSheet.height = H; }
  return [heroSheet.getContext('2d')!, haloSheet!.getContext('2d')!];
}

/**
 * The hero staged in its place, in three planes (see the file's head): the sky and the place's light behind the hero,
 * the far silhouettes hazed toward it and the mist, the mid props and the ground (its bands, texture, the light's
 * reflection, the hero's cast shadow and broken reflection), the hero (`hero(c, light)` draws it in sheet px: paint
 * its cels with `light.dir` as their shadow's direction, its rim toward `light.at`), the near framing and the air.
 * With `ink`, the same stage as the impact frame's picture: the sky left out (one light ground), the light, the
 * props, the ground's lines and the framing solid ink, the hero thresholded at its own light (`ink.threshold`
 * 0.5), a white halo round it so it parts from the disc behind it, then inkFrame's splatter, spikes and strike.
 * Returns the light. Pure in t; seeded.
 */
export function celStage(c: Ctx, s: ColorScript, o: StageOpts, hero: (c: Ctx, light: StageLight) => void): StageLight {
  const def = PLACES[o.place];
  if (!def) throw new Error(`celStage: "${o.place}" is not a place (${CEL_PLACES.join(', ')})`);
  const side = o.side ?? 1, seed = o.seed ?? 7, hx = o.hero?.x ?? SW / 2, hs = o.hero?.size ?? STAGE.size;
  const at: P = def.light === 'surface' ? [hx + side * 120, 120] : [hx + side * STAGE.light.dx, STAGE.light.y];
  const L: StageLight = { at, r: STAGE.light.r, side, dir: Math.atan2(STAGE.foot - hs * 0.5 - at[1], hx - at[0]) };
  const paintAll = (cx: Ctx, ink: boolean) => {
    const pan = o.pan ?? 0, g: G = { c: cx, s, t: o.t, seed, ink, L: { ...L, ink }, dim: !!o.dim, hx, hs };
    const plane = (depth: number, fn: () => void, tiled = true) => {
      cx.save();
      if (o.cam) o.cam.apply(cx, o.t, depth);
      else cx.scale(CEL_SHEET.z, CEL_SHEET.z);
      // (panned: the plane scrolls at its depth, drawn twice so its tiles abut)
      const off = (((pan * depth) % TILE) + TILE) % TILE;
      for (const k of tiled && pan ? [0, TILE] : [0]) { cx.save(); if (tiled && pan) cx.translate(k - off, 0); fn(); cx.restore(); }
      cx.restore();
    };
    if (ink) {
      // the impact frame keeps the big shapes only (Kokuyō 28.0 s, 56.0 s): the light as a solid disc and its rays, the
      // far silhouettes as one strip of town on the horizon, the ground under the hero's feet, the hero itself in
      // a white halo; the sky, the mid props and the framing fall away, so the frame is paper and three masses
      cx.fillStyle = '#fff'; cx.fillRect(0, 0, W, H);
      plane(CEL_DEPTH.sky, () => lightOfPlace(g, def), false);
      // (an interior's far plane is its walls and fittings: they fall away too, leaving its light)
      if (def.sky !== 'interior') plane(CEL_DEPTH.far, () => def.far(g));
      plane(1, () => ground(g, def, 'texture'));
      plane(1, () => {
        const [hc, lc] = sheets();
        hc.setTransform(1, 0, 0, 1, 0, 0); hc.clearRect(0, 0, W, H); hc.setTransform(cx.getTransform());
        hero(hc, g.L);
        // (its halo: the hero's own shape in paper, laid round it at 12 offsets)
        lc.setTransform(1, 0, 0, 1, 0, 0); lc.globalCompositeOperation = 'source-over'; lc.clearRect(0, 0, W, H); lc.drawImage(hc.canvas, 0, 0);
        lc.globalCompositeOperation = 'source-in'; lc.fillStyle = '#fff'; lc.fillRect(0, 0, W, H); lc.globalCompositeOperation = 'source-over';
        cx.save(); cx.setTransform(1, 0, 0, 1, 0, 0);
        for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; cx.drawImage(haloSheet!, Math.cos(a) * 9, Math.sin(a) * 9); }
        cx.drawImage(hc.canvas, 0, 0);
        cx.restore();
      }, false);
      plane(CEL_DEPTH.near, () => { cx.fillStyle = '#000'; cx.fill(pathOf([[-80, 2400], ...Array.from({ length: nW(16) }, (_, i) => [-80 + i * 83, STAGE.near + 70 + 26 * noise1(i * 0.7, seed)] as P), [SW + 80, 2400]])); });
      return;
    }
    plane(CEL_DEPTH.sky, () => { sky(g, def); lightOfPlace(g, def); }, false);
    plane(CEL_DEPTH.far, () => def.far(g));
    // (layered air: a mist bank between the far plane and the mid, under any open sky)
    if (def.mist || def.sky === 'open') plane(CEL_DEPTH.far, () => mist(g));
    plane(CEL_DEPTH.mid, () => def.mid(g));
    plane(1, () => ground(g, def, 'texture'));
    plane(1, () => { ground(g, def, 'over', hero); hero(cx, g.L); }, false);
    // (a hero running past the place: the framing keeps below its feet, so nothing near crosses it)
    plane(CEL_DEPTH.near, () => { if (pan) { cx.save(); cx.beginPath(); cx.rect(-2000, STAGE.near - 120, 6000, 2000); cx.clip(); def.near(g); cx.restore(); } else def.near(g); });
    plane(CEL_DEPTH.weather, () => air(g, def.air), false);
  };
  if (!o.ink) { paintAll(c, false); return L; }
  const k = o.ink;
  inkFrame(c, s, { scene: (g2) => paintAll(g2, true), threshold: k.threshold ?? 0.5, at: k.at, t: o.t, clear: k.clear ?? hs * 0.22 * CEL_SHEET.z, seed: k.seed ?? seed + 17, splatter: k.splatter ?? 34, spikes: k.spikes ?? 56, strike: k.strike, strikeWidth: k.strikeWidth ?? 16 });
  return L;
}

// ---- the hero: parts ----

/** A part's tone, from the script (a lit local colour that reads against both the sky and the light behind it). */
export type HeroTone = 'body' | 'dark' | 'light' | 'metal' | 'accent' | 'glow';
export const HERO_TONES: readonly HeroTone[] = ['body', 'dark', 'light', 'metal', 'accent', 'glow'];
/** @internal */
export function heroTone(s: ColorScript, tone: HeroTone): string {
  const sky = roleRGB(s, 'sky'), ink = roleRGB(s, 'ink'), lit = roleRGB(s, lightest(s)), lightSky = lightOf(sky) > 128;
  const body = lightSky ? mixRGB(sky, ink, 0.42) : mixRGB(sky, lit, 0.34);
  switch (tone) {
    case 'dark': return hexOf(lightSky ? mixRGB(sky, ink, 0.72) : mixRGB(ink, sky, 0.45));
    case 'light': return hexOf(mixRGB(sky, lit, lightSky ? 0.75 : 0.68));
    case 'metal': return hexOf(mixRGB(body, lit, 0.22));
    case 'accent': return s.colors.accent;
    case 'glow': return s.colors.practical;
    default: return hexOf(body);
  }
}

/** One part of a hero object, in its box's units (0..1 across, 0 at its top, 1 at its foot). */
export interface CelPart {
  /** Names a part so a move, a hit or a pose finds it; the copies of a repeat share it. */
  name?: string;
  shape: 'box' | 'disc' | 'ring' | 'tri' | 'dome' | 'bar' | 'cyl' | 'poly';
  /** Its centre (default [0.5, 0.5]). */
  at?: [number, number];
  /** Its width and height (a disc's two diameters; a bar's thickness first; default [0.3, 0.3]). */
  size?: [number, number];
  /** A bar's two ends. */
  from?: [number, number];
  to?: [number, number];
  /** A poly's corners, in the box's units. */
  pts?: [number, number][];
  /** A turn about its centre, degrees. */
  angle?: number;
  tone?: HeroTone;
  /** Its surface: seams, ribs, a grille, rivets, bands, glass's streaks, status lights. */
  detail?: 'panels' | 'ribs' | 'grille' | 'rivets' | 'bands' | 'glass' | 'lights';
  /** Copies: `n` turned about `around` (radial: bolts, spokes, blades, petals) or stepped by `step` (a row: pins, slats). */
  repeat?: { n: number; around?: [number, number]; step?: [number, number] };
  /** A ring's hole, a share of its size (0.7). */
  hole?: number;
  /** Its lettering, set on its face (a keycap's letter, a type slug's, a sign's, a dial's number): with copies, one character each when it has as many. */
  text?: string;
}
/** A part's pose at a moment, px: a turn `rot` (radians) about `pivot`, then a move (dx, dy), then `grow`: drawn out `u` of its length along `dir` (a pour, a jet, a beam). */
export interface PartPose { rot?: number; pivot?: P; dx?: number; dy?: number; grow?: { u: number; dir: P; back?: number } }
export const PART_SHAPES = ['box', 'disc', 'ring', 'tri', 'dome', 'bar', 'cyl', 'poly'] as const;

/** A part's outline (sheet px) in a box, copy `copy` of its repeat, at a pose. @internal */
export function partOutline(p: CelPart, box: Rect, copy = 0, pose?: PartPose): P[] {
  const [bx, by, bw, bh] = box, U = (u: number, v: number): P => [bx + u * bw, by + v * bh];
  const [cu, cv] = p.at ?? [0.5, 0.5], [sw, sh] = p.size ?? [0.3, 0.3], cx = bx + cu * bw, cy = by + cv * bh, w = sw * bw, h = sh * bh;
  let pts: P[];
  switch (p.shape) {
    case 'disc': case 'ring': pts = circle([cx, cy], w / 2, 56, h / 2); break;
    case 'tri': pts = [[cx, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]]; break;
    case 'dome': pts = [[cx + w / 2, cy + h / 2], ...Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * Math.PI; return [cx + Math.cos(a) * w / 2, cy + h / 2 - Math.sin(a) * h] as P; }), [cx - w / 2, cy + h / 2]]; break;
    case 'cyl': { const e = Math.min(h * 0.25, w * 0.18); pts = [...Array.from({ length: 13 }, (_, i) => { const a = Math.PI + (i / 12) * Math.PI; return [cx + Math.cos(a) * w / 2, cy - h / 2 + e + Math.sin(a) * e] as P; }), ...Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI; return [cx + Math.cos(a) * w / 2, cy + h / 2 - e + Math.sin(a) * e] as P; })]; break; }
    case 'bar': { const a = U(...(p.from ?? [0.2, 0.5])), b = U(...(p.to ?? [0.8, 0.5])), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / L) * (w / 2), ny = ((b[0] - a[0]) / L) * (w / 2); pts = [[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]]; break; }
    case 'poly': pts = (p.pts ?? []).map(([u, v]) => U(u, v)); break;
    default: pts = rect(cx - w / 2, cy - h / 2, w, h);
  }
  const turn = (q: P[], an: number, o: P): P[] => { const cs = Math.cos(an), sn = Math.sin(an); return q.map(([x, y]) => [o[0] + (x - o[0]) * cs - (y - o[1]) * sn, o[1] + (x - o[0]) * sn + (y - o[1]) * cs] as P); };
  if (p.angle) pts = turn(pts, (p.angle * Math.PI) / 180, p.shape === 'bar' || p.shape === 'poly' ? centreOf(pts) : [cx, cy]);
  const r = p.repeat;
  if (r && copy > 0) {
    if (r.around) pts = turn(pts, (copy / Math.max(1, r.n)) * TAU, U(...r.around));
    else if (r.step) pts = pts.map(([x, y]) => [x + r.step![0] * bw * copy, y + r.step![1] * bh * copy] as P);
  }
  if (pose) {
    if (pose.rot) pts = turn(pts, pose.rot, pose.pivot ?? centreOf(pts));
    if (pose.dx || pose.dy) pts = pts.map(([x, y]) => [x + (pose.dx ?? 0), y + (pose.dy ?? 0)] as P);
    if (pose.grow) {
      // (drawn out from its back end along `dir`, `u` of its length so far: what runs past the front is held at it)
      // (and `back` of it gone from its back end: a stream let go, draining on through)
      const [dx, dy] = pose.grow.dir, sv = pts.map(([x, y]) => x * dx + y * dy), s0 = Math.min(...sv), len = Math.max(...sv) - s0, front = s0 + len * clamp(pose.grow.u), rear = s0 + len * clamp(pose.grow.back ?? 0);
      pts = pts.map(([x, y], i) => { const v = sv[i]!, to = v > front ? front : v < rear ? rear : v; return [x + dx * (to - v), y + dy * (to - v)] as P; });
    }
  }
  if (areaOf(pts) < 0) pts.reverse();
  return pts;
}
const centreOf = (pts: P[]): P => [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];

/** The copies a part draws (1, or its repeat's n). @internal */
export const copiesOf = (p: CelPart) => Math.max(1, Math.min(64, Math.round(p.repeat?.n ?? 1)));

/**
 * A hero object painted from its parts, in order (back to front), each a cel in its tone under the stage's light: a
 * flat fill, one hard shadow away from the light (a crescent on a disc), its rim of light toward it, its surface
 * detail, its brush line (6 px at the stage's size, 2.5 px inside); a glow part is the practical and blooms. `pose`
 * gives a named part's pose at this frame, `hide` leaves parts out (shattered, flown off). Returns each named part's
 * outlines (sheet px), for the smear, the cracks and the shards.
 */
export function celParts(c: Ctx, s: ColorScript, parts: CelPart[], box: Rect, light: StageLight, o: { t?: number; pose?: (name: string) => PartPose | undefined; hide?: (name: string) => boolean } = {}): Map<string, P[][]> {
  const out = new Map<string, P[][]>(), k = box[2] / STAGE.size, t = o.t ?? 0;
  for (const p of parts) {
    if (!PART_SHAPES.includes(p.shape as (typeof PART_SHAPES)[number])) continue;
    if (p.name && o.hide?.(p.name)) continue;
    const pose = p.name ? o.pose?.(p.name) : undefined;
    for (let i = 0; i < copiesOf(p); i++) {
      const pts = partOutline(p, box, i, pose);
      if (pts.length < 3) continue;
      if (p.name) { const l = out.get(p.name) ?? []; l.push(pts); out.set(p.name, l); }
      if (light.ink) { paintPartInk(c, p, pts, Math.max(3, 6 * k)); if (p.text) letter(c, s, p, pts, i, box, pose, true); continue; }
      const tone = p.tone ?? 'body';
      const [, , w, h] = bbox(pts), depth = clamp(Math.min(w, h) * 0.28, 3, 70);
      const shape: Path2D | P[] = p.shape === 'ring' ? ringPath(pts, p.hole ?? 0.7) : pts;
      if (tone === 'glow') {
        glow(c, (g) => { g.fillStyle = s.colors.practical; g.fill(pathOf(shape as P[])); }, { radius: 26 * k + 8, alpha: 0.7 });
        celPaint(c, s, { shape, fill: 'practical', line: 'accent', outer: 3 * k + 1 });
      } else {
        celPaint(c, s, { shape, fill: heroTone(s, tone), shadow: { dir: light.dir, depth }, outer: Math.max(2, 7 * k), line: 'ink', rim: Math.max(1.5, 3.5 * k), inner: Math.max(1.2, 2.5 * k) });
      }
      if (p.detail) detail(c, s, p, pts, t, k, light);
      if (p.text) letter(c, s, p, pts, i, box, pose, false);
    }
  }
  return out;
}
/** A part's lettering: centred on it and turned with it, as large as its face holds, in the tone that reads on it. */
function letter(c: Ctx, s: ColorScript, p: CelPart, pts: P[], copy: number, box: Rect, pose: PartPose | undefined, ink: boolean) {
  const n = copiesOf(p), txt = n > 1 && [...p.text!].length === n ? [...p.text!][copy]! : p.text!;
  const [, , bw, bh] = bbox(pts), [fw, fh] = p.size && p.shape !== 'poly' && p.shape !== 'bar' ? [p.size[0] * box[2], p.size[1] * box[3]] : [bw, bh];
  const tone = p.tone ?? 'body', m = centreOf(pts), dark = ink ? tone !== 'glow' && tone !== 'light' : lightOf(rgbOf(tone === 'glow' ? s.colors.practical : heroTone(s, tone))) < 128;
  c.save();
  c.translate(m[0], m[1]); c.rotate(((p.angle ?? 0) * Math.PI) / 180 + (pose?.rot ?? 0));
  c.font = `100px "${F.grotesk(100, 900)}"`;
  const size = Math.min(fh * 0.66, (fw * 0.8 * 100) / Math.max(1, c.measureText(txt).width));
  c.font = `${size}px "${F.grotesk(100, 900)}"`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = ink ? (dark ? '#fff' : '#000') : dark ? s.colors[lightest(s)] : s.colors.ink;
  c.fillText(txt, 0, size * 0.04);
  c.restore();
}
/** A ring's path: its outline and its hole (the outline scaled about its centre), wound against each other. */
function ringPath(pts: P[], hole: number): Path2D {
  const m = centreOf(pts), inner = pts.map(([x, y]) => [m[0] + (x - m[0]) * hole, m[1] + (y - m[1]) * hole] as P).reverse(), path = pathOf(pts);
  path.addPath(pathOf(inner));
  return path;
}
/**
 * A part on the impact frame: its tone's light decides it (the light and glow parts paper, the rest ink), its
 * outline cut in the other tone `lw` px wide, so parts drawn over each other keep their edges (a wheel in its arch, a
 * screen in its bezel) and the hero reads as a two-tone cel, never one black mass.
 */
function paintPartInk(c: Ctx, p: CelPart, pts: P[], lw: number) {
  const tone = p.tone ?? 'body', paper = tone === 'glow' || tone === 'light', path = p.shape === 'ring' ? ringPath(pts, p.hole ?? 0.7) : pathOf(pts);
  c.fillStyle = paper ? '#fff' : '#000';
  c.fill(path, 'nonzero');
  c.save(); c.strokeStyle = paper ? '#000' : '#fff'; c.lineWidth = lw; c.lineJoin = 'round'; c.stroke(path); c.restore();
}
/** A part's surface detail, clipped to it. */
function detail(c: Ctx, s: ColorScript, p: CelPart, pts: P[], t: number, k: number, light: StageLight) {
  const [x, y, w, h] = bbox(pts), ink = s.colors.ink, fine = Math.max(1.2, 2.2 * k), m = centreOf(pts);
  const along = w >= h, n = p.detail === 'ribs' ? 7 : 3;
  c.save();
  c.clip(pathOf(pts));
  if (p.detail === 'panels' || p.detail === 'ribs') {
    for (let i = 1; i < n; i++) { const u = i / n; brushStroke(c, along ? [[x + w * u, y], [x + w * u, y + h]] : [[x, y + h * u], [x + w, y + h * u]], fine, fine, ink, { taper: [0.05, 0.05] }); }
  } else if (p.detail === 'bands') {
    c.fillStyle = paint(s, 'ink', { alpha: 0.45 });
    for (const u of [0.22, 0.72]) { if (along) c.fillRect(x + w * u, y, w * 0.08, h); else c.fillRect(x, y + h * u, w, h * 0.08); }
  } else if (p.detail === 'grille') {
    c.fillStyle = paint(s, 'ink', { alpha: 0.7 });
    const pitch = Math.max(8, Math.min(w, h) / 7);
    for (let yy = y + pitch * 0.6; yy < y + h - pitch * 0.4; yy += pitch) c.fillRect(x + w * 0.12, yy, w * 0.76, pitch * 0.42);
  } else if (p.detail === 'rivets') {
    c.fillStyle = paint(s, 'ink', { alpha: 0.75 });
    for (let i = 0; i < pts.length; i += Math.max(1, Math.round(pts.length / 18))) { const q = pts[i]!, r = Math.max(2, 5 * k); c.beginPath(); c.arc(lerp(q[0], m[0], 0.12), lerp(q[1], m[1], 0.12), r, 0, TAU); c.fill(); }
  } else if (p.detail === 'glass') {
    // two flat streaks across it, toward the light
    c.fillStyle = paint(s, lightest(s), { alpha: 0.35 });
    const a = Math.atan2(light.at[1] - m[1], light.at[0] - m[0]) + Math.PI / 2, cs = Math.cos(a), sn = Math.sin(a), R = Math.hypot(w, h);
    for (const [off, ww] of [[-0.18, 0.12], [0.05, 0.05]] as const) { const ox = m[0] + Math.cos(a - Math.PI / 2) * R * off, oy = m[1] + Math.sin(a - Math.PI / 2) * R * off, hw = R * ww; c.beginPath(); c.moveTo(ox - cs * R - sn * hw, oy - sn * R + cs * hw); c.lineTo(ox + cs * R - sn * hw, oy + sn * R + cs * hw); c.lineTo(ox + cs * R + sn * hw, oy + sn * R - cs * hw); c.lineTo(ox - cs * R + sn * hw, oy - sn * R - cs * hw); c.closePath(); c.fill(); }
  } else if (p.detail === 'lights') {
    const step = Math.floor(frameIdx(t) / 3), pitch = Math.max(10, Math.min(w, h) / 6), sz = Math.max(3, pitch * 0.3);
    let i = 0;
    for (let yy = y + pitch * 0.7; yy < y + h - pitch * 0.3; yy += pitch) for (let xx = x + pitch * 0.7; xx < x + w - pitch * 0.3; xx += pitch * 1.6) {
      i++;
      const on = (hash(i, 5) < 0.55) !== (hash(i, 6) < 0.15 && hash(i, step, 7) < 0.5);
      if (!on) continue;
      c.fillStyle = s.colors[hash(i, 8) < 0.15 ? 'accent' : 'practical']; c.fillRect(xx - sz / 2, yy - sz * 0.35, sz, sz * 0.7);
    }
  }
  c.restore();
}

// ---- the hero: another kit's drawing, turned to cel ----

const celified = new Map<string, { cv: HTMLCanvasElement; box: Rect }>();
/** A separable max filter (a dilation) of radius r over a mask, in place. */
function dilate(m: Uint8Array, w: number, h: number, r: number) {
  const tmp = new Uint8Array(Math.max(w, h));
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) { let v = 0; for (let d = -r; d <= r && !v; d++) { const xx = x + d; if (xx >= 0 && xx < w) v = m[y * w + xx]!; } tmp[x] = v; } m.set(tmp.subarray(0, w), y * w); }
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) { let v = 0; for (let d = -r; d <= r && !v; d++) { const yy = y + d; if (yy >= 0 && yy < h) v = m[yy * w + x]!; } tmp[y] = v; } for (let y = 0; y < h; y++) m[y * w + x] = tmp[y]!; }
}
/**
 * Any kit's drawing (an everyday object from objects.ts, a mechanism, a chart) turned to cel in the script: `draw`
 * paints it on its own sheet; its light is read and split in three flat tones of the hero's body (the shadow, the
 * local colour, the lit side) and its saturated parts in the accent, its brightest in the practical (a screen, an
 * LED); its outline inked round it (`line` px, 6) and its sharp interior edges inked fine. Cached by `key` (the drawing's
 * state: a new key for a lid opened, a shackle sprung). On the impact frame (light.ink) its dark tones become ink.
 * Returns the box of what it drew (sheet px).
 */
export function celObject(c: Ctx, s: ColorScript, key: string, draw: (g: Ctx) => void, o: { line?: number; ink?: boolean } = {}): Rect {
  // (by the script's colours, not its id: a turning script keeps one id over every blended frame)
  const id = `${key}|${Object.values(s.colors).join('')}|${o.ink ? 1 : 0}`;
  let made = celified.get(id);
  if (!made) {
    // (each a frame-sized canvas, 8 MB: a turn's blended frames would pile up)
    if (celified.size > 8) celified.clear();
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d', { willReadFrequently: true })!;
    draw(g);
    const img = g.getImageData(0, 0, W, H), d = img.data, N = W * H, Lm = new Float32Array(N), sat = new Float32Array(N), m = new Uint8Array(N);
    const samples: number[] = [];
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (let i = 0; i < N; i++) {
      if (d[i * 4 + 3]! < 128) continue;
      m[i] = 1;
      const px = i % W, py = (i - px) / W; if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py;
      const r = d[i * 4]! / 255, gg = d[i * 4 + 1]! / 255, b = d[i * 4 + 2]! / 255, mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
      Lm[i] = 0.2126 * r + 0.7152 * gg + 0.0722 * b; sat[i] = mx > 0 ? (mx - mn) / mx : 0;
      if ((i & 63) === 0) samples.push(Lm[i]!);
    }
    samples.sort((a, b) => a - b);
    const lo = samples[Math.floor(samples.length * 0.06)] ?? 0, hi = samples[Math.floor(samples.length * 0.94)] ?? 1;
    const body = rgb(heroTone(s, 'body')), shade = mixRGB(body, roleRGB(s, 'ink'), SHADOW * 1.6), lit = mixRGB(body, roleRGB(s, lightest(s)), 0.42), acc = roleRGB(s, 'accent'), accShade = mixRGB(acc, roleRGB(s, 'ink'), SHADOW * 1.6), prac = roleRGB(s, 'practical'), inkC = roleRGB(s, 'ink');
    const outer = Uint8Array.from(m);
    dilate(outer, W, H, Math.round((o.line ?? 6) / 2));
    for (let i = 0; i < N; i++) {
      const p = i * 4;
      if (!m[i]) { if (outer[i]) { d[p] = inkC[0]; d[p + 1] = inkC[1]; d[p + 2] = inkC[2]; d[p + 3] = 255; } else d[p + 3] = 0; continue; }
      const u = (Lm[i]! - lo) / Math.max(1e-3, hi - lo), x = i % W;
      // (a sharp edge inside it: its light jumps across two px)
      const j = x + 2 < W ? i + 2 : i, k2 = i + 2 * W < N ? i + 2 * W : i, edge = Math.abs(Lm[j]! - Lm[i]!) > 0.3 || Math.abs(Lm[k2]! - Lm[i]!) > 0.3;
      let col: RGBt;
      if (edge) col = inkC;
      else if (Lm[i]! > 0.9 && sat[i]! > 0.25) col = prac;
      else if (sat[i]! > 0.45) col = u < 0.45 ? accShade : acc;
      else col = u < 0.36 ? shade : u < 0.8 ? body : lit;
      if (o.ink) col = u < 0.6 && col !== prac ? [0, 0, 0] : [255, 255, 255];
      d[p] = col[0]; d[p + 1] = col[1]; d[p + 2] = col[2]; d[p + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    made = { cv, box: x1 >= x0 ? [x0, y0, x1 - x0 + 1, y1 - y0 + 1] : [0, 0, 0, 0] };
    celified.set(id, made);
  }
  c.drawImage(made.cv, 0, 0, W, H);
  return made.box;
}
type RGBt = [number, number, number];
const rgb = (hex: string): RGBt => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
