// A MACHINE FROM DATA, DRAWN: Anatomy's isometric method (iso, lathe, tube) with the subject's own assembly given as
// params, so a scene draws ANY subject's real parts instead of one fixed object relabelled. A rig is a list of
// parts, each a primitive with a name (box, cylinder, tube, cone, turned profile, sphere, gear, prism, spring), the
// moves that work it (slide, turn, spin: its working is the concept), the pipes and cables routed between parts,
// and how it comes apart (groups exploding along an axis, unevenly, the farthest first). `IsoRig` paints it as a
// technical illustration on a sheet (vellum in ink, a cyanotype, chalk on slate: sheetTones): each solid's outline
// heavy, its creases and seams light, one light from the upper left shading its four sides and top, depth-sorted
// pipes; `drawOn` makes it draw itself, part by part from the ground up, each part's lines going down as a pen
// goes before its tone washes in, and its groups come apart and home with weight (a gather, a throw past the
// mark, a settle).
//
//   const spec = readRig(params);                                    // the scene's params, checked
//   const rig = new IsoRig(spec, { when: (w, share) => said(w) ?? start + share * (end - start) });
//   const P = k.fitInto(rig.points(), rect, { azimuth: 45 });        // fitted to every pose it takes
//   rig.build(P, R.sheetTones('vellum'));                            // the static parts' paths, once
//   rig.drawOn(start, 2.6);                                          // (optional) it draws itself from start
//   rig.paint(c, tf);                                                // every part, pipe and packet at tf, back to front
//   rig.anchor('impeller', tf);                                      // a part's centre on screen (a push-in's spot)
//   rig.spots(['impeller'], tf, [1]);                                // where its label's leader lands on what of it is seen
//
// World units are the real thing's millimetres (any unit: the fit scales it), x and y on the floor, z up; the
// viewer looks from +x +y, above (azimuth 45, elevation 30: RigShot raises a low, wide assembly to 50), so a pipe on the +x or +y side passes in front.
import { W, H, SAFE, REEL } from '../../format';
import * as k from './iso';
import * as G from './anatomy/lathe.js';
import * as tube from './anatomy/tube.js';
import { clamp, ease, chamferDistance } from '../util';
import { logEnter } from '../motionlog';
import { DUR, spring } from '../motion';
import { Cam2D, type CamKey } from './cam2d';
import { F, TYPE, font, layout } from '../type';
import { markCanvas } from '../legible';
import { GROUND } from '../gl';
import { mix, rgba } from '../palette';
import { blueprintGround } from './drafting';
import { paper } from './props';

type V = k.Point3;
type Draw = (c: CanvasRenderingContext2D) => void;
export type Axis = 'x' | 'y' | 'z';
/** @internal */
export const SHAPES = ['box', 'cylinder', 'tube', 'cone', 'turned', 'sphere', 'gear', 'prism', 'spring', 'fan'] as const;
export type Shape = (typeof SHAPES)[number];
const DETAILS = ['bolts', 'ribs', 'seams', 'spokes', 'ticks', 'knurl', 'vents', 'pins', 'grid', 'screen'] as const;
export type Detail = (typeof DETAILS)[number];
export type Side = '+x' | '-x' | '+y' | '-y' | '+z';

/** One part as the params give it (checked and filled in by readRig). */
export interface RigPart {
  /** Its id (pipes, moves and labels name it). */
  name: string;
  /** Its label, typed on a leader to it ('' for none). */
  label: string;
  shape: Shape;
  /** box: the centre of its bottom face; a round part, gear, prism or spring: the centre of the end it starts from, on its axis; sphere: its centre. */
  at: V;
  /** The axis a round part, gear, prism or spring runs along (a box is always upright). */
  axis: Axis;
  /** box: [w, d, h] along x, y, z. */
  size: V;
  /** radius (a gear's: its tips), the bore of a tube, a cone's far radius, its length along the axis. */
  r: number;
  rIn: number;
  r1: number;
  length: number;
  /** turned: [s, r] knots along the axis from `at` ([s, r, 1] a smooth one); prism: its section [u, v] across the axis. */
  profile: number[][];
  outline: k.Plane[];
  teeth: number;
  coils: number;
  tone: 'lo' | 'mid' | 'hi';
  lit: boolean;
  detail: Detail[];
  /** The assembly it comes apart with ('' stays on the base). */
  group: string;
  /** Its group's explode vector, when given (else the rig's axis, unevenly). */
  out: V | null;
  /** What it is made of (MATERIAL_NAMES: 'steel', 'brass'...; '' the plate's pale solid). */
  material: string;
  /** A casing or vessel drawn as glass over what runs inside it (its pipes and passages too: a trapway in its bowl). */
  glass: boolean;
}
/** A move: parts that slide (`by`), turn (`turn` degrees about `about` through `pivot`) or spin (`spin` turns a second) from its time. */
export interface RigMove {
  parts: string[];
  by: V;
  turn: number;
  about: Axis | null;
  pivot: V | null;
  spin: number;
  word: string;
  at: number;
  dur: number;
  back: boolean;
  /** It goes once and stays there (a key slid home, a valve opened, a pin lifted to its line): a step in a story, never a repeating stroke. */
  stay: boolean;
}
/** A pipe or cable between two parts; a `stream` is no pipe but what travels between them in the open (ions, bubbles, light, a signal): accent beads running its route. */
export interface RigPipe { from: string; to: string; r: number; side: Side; flow: boolean; cable: boolean; stream: boolean; via: V[]; lit: boolean; material: string }
export interface RigApart { axis: Axis; word: string; at: number; closeWord: string; gap: number }
export interface RigSpec { parts: RigPart[]; moves: RigMove[]; pipes: RigPipe[]; apart: RigApart | null }

// ---- the look: the sheet a drawing is made on, its line weights ----

/** The outline weight where no sheet sets one (px at 1080 wide). @internal */
export const EDGE = 1.25;
/** The sheets a drawing is made on: drafting vellum in ink, a cyanotype blueprint (white lines on Prussian blue), chalk on slate. */
export const SHEETS = ['vellum', 'blueprint', 'slate'] as const;
export type Sheet = (typeof SHEETS)[number];
/** Each sheet's ground, its line (ink, the cyanotype's white, chalk), and the light and dark its faces shade toward. */
const SHEET: Record<Sheet, { ground: string; ink: string; light: string; dark: string }> = {
  vellum: { ground: '#EDEDEB', ink: '#10151E', light: '#FBFBF8', dark: '#3E4A58' },
  blueprint: { ground: '#1C3D6E', ink: '#EEF4FF', light: '#4D74A8', dark: '#0B1E3F' },
  slate: { ground: '#2A3130', ink: '#F1EFE6', light: '#56605C', dark: '#121716' },
};
/** A sheet's tones: the iso tones its solids are drawn in, with the sheet, its ground, its line and its accent. */
export type SheetTones = k.IsoTones & { sheet: Sheet; ground: string; ink: string; accent: string; accentLine: string };
/**
 * The tones a drawing on `sheet` takes: every solid is the sheet itself shaded by one light from the upper left (its
 * top lightest, its four sides darkening away from the light), its lines the sheet's ink, the outline heavy (3.4 px)
 * over creases (1.3) and seams (1.1), as a draughtsman weights a line by what it is; the lit part in the channel's
 * accent (`signal`), its line deepened toward the ink on vellum and lifted toward white on the dark sheets.
 */
export function sheetTones(sheet: Sheet = 'vellum'): SheetTones {
  const s = SHEET[sheet], accent = mix(rgba('signal'), '#000000', 0), dark = sheet !== 'vellum';
  const face = (v: number) => (v >= 0 ? mix(s.ground, s.light, v) : mix(s.ground, s.dark, -v));
  const shadeOf = (b: number) => ({ fill: face(0.3 + b), shades: [face(-0.82 + b), face(-0.44 + b), face(0 + b), face(0.32 + b)], top: face(0.88 + b) });
  // (on vellum the solids take a real marker tone, a step under the paper, so the drawing never reads as pale grey on off-white)
  const base = dark ? 0 : -0.3;
  const body = (tone: k.Tone) => shadeOf(base + (tone === 'lo' ? -0.16 : tone === 'mid' || tone === 'faint' ? -0.05 : 0));
  const hi = shadeOf(base), toward = (c: string, f: number) => mix(c, accent, f);
  // (the accent's line and type stand 3:1 or more off the sheet: a pale accent deepened toward the ink on vellum, a dark
  // one lifted toward white on the dark sheets, as far as it takes)
  const lum = (hex: string) => { const n = parseInt(hex.slice(1, 7), 16), ch = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * ch((n >> 16) & 255) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255); };
  const ratio = (x: string, y: string) => { const a = lum(x), b = lum(y); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
  let accentLine = accent;
  for (let f = 0.3; f <= 1.001 && ratio(accentLine = mix(accent, dark ? '#ffffff' : s.ink, f), s.ground) < 3.4; f += 0.1);
  return {
    on: dark ? 'ink' : 'bone', sheet, ground: s.ground, ink: s.ink, accent, accentLine, body,
    // (the lit part is the accent itself, hot, its sides a little shaded; the contrast loop above holds only its line and type)
    lit: { fill: accent, shades: hi.shades.map((c, i) => toward(c, 0.92 - i * 0.05)), top: toward(hi.top, 0.8) },
    line: { hi: s.ink, mid: mix(s.ink, s.ground, 0.1), lo: mix(s.ink, s.ground, 0.22), faint: mix(s.ink, s.ground, 0.5), lit: accentLine },
    halo: 'rgba(0,0,0,0.25)',
    weights: dark ? { edge: 3.4, crease: 1.3, seam: 1.1, tick: 1.2 } : { edge: 4, crease: 1.6, seam: 1.3, tick: 1.4 },
  };
}
const isSheet = (T: k.IsoTones): T is SheetTones => 'sheet' in T;
/** The accent's tones (a packet, a stream, a move's cue): the sheet's own lit tones. */
const accentTones = (T: k.IsoTones): k.IsoTones => T;
/** The outline width for these tones. */
const edgeOf = (T: k.IsoTones) => T.weights?.edge ?? EDGE;
/**
 * Anatomy's materials (kit/turn.mjs T3_MATERIALS, MIT, wheresryan22/anatomy): per theme, its tokens in the order paper,
 * face, top, shade-0..3, lit-top, lit-shade, hi, mid, lo, faint, dot, lit, then a tube's body, shine, shade, edge.
 */
const MATERIALS: Record<string, { light: string[]; dark: string[] }> = {
  gold: {
    light: ["#d3bb88", "#e4d2a8", "#f1e5c6", "#a1844f", "#bc9f69", "#d3bb88", "#e4d2a8", "#f8efd8", "#dfcb9c", "#4b3920", "#86693f", "#a98c5b", "#c1a676", "#4a381f", "#2a1d0c", "#cdb07a", "#f3e8cc", "#8e7044", "#4b3920"],
    dark: ["#3f3521", "#4b3f28", "#5a4c31", "#2b2416", "#352c1b", "#3f3521", "#4b3f28", "#6a5a3b", "#4f4329", "#e6d2a3", "#8a7550", "#5e4e33", "#463a26", "#e6d2a3", "#fff3d6", "#4a3e27", "#8c7853", "#251f13", "#e6d2a3"],
  },
  chrome: {
    light: ["#8e959c", "#c3c8cd", "#f7f8f9", "#a2a9b0", "#6f767d", "#454b52", "#cacfd4", "#ffffff", "#bcc2c8", "#202428", "#585e65", "#878d94", "#a9afb5", "#2a2e33", "#000000", "#8b9299", "#fbfcfd", "#3c4248", "#202428"],
    dark: ["#2a2e32", "#4a5056", "#6e757c", "#2e3236", "#24272b", "#1a1d20", "#4a5056", "#848b92", "#3a3f44", "#dfe3e7", "#7c838a", "#4d5359", "#363b40", "#e4e7ea", "#ffffff", "#34393e", "#9aa1a8", "#16191b", "#dfe3e7"],
  },
  steel: {
    light: ["#b8bdc1", "#cdd1d4", "#e5e8ea", "#8f959b", "#a4aaaf", "#b8bdc1", "#cdd1d4", "#f1f3f4", "#c6cacd", "#2b2f33", "#6b7177", "#959ba1", "#aeb3b8", "#33373b", "#000000", "#b3b8bd", "#eef0f2", "#7d8389", "#2b2f33"],
    dark: ["#2c3034", "#34393d", "#3e4348", "#1f2225", "#25292c", "#2c3034", "#34393d", "#4a5056", "#33383c", "#d0d4d8", "#727980", "#4a5056", "#33383d", "#d8dce0", "#ffffff", "#30353a", "#5c6369", "#1a1d20", "#d0d4d8"],
  },
  gunmetal: {
    light: ["#444a51", "#50575e", "#5f666e", "#2f3439", "#393f45", "#444a51", "#50575e", "#6d757d", "#4b5258", "#0f1113", "#1d2125", "#272b30", "#30353a", "#b0b5ba", "#000000", "#3d4349", "#6e757c", "#24282c", "#0f1113"],
    dark: ["#1d2125", "#22272b", "#2a2f34", "#15181b", "#191c20", "#1d2125", "#22272b", "#323840", "#20252a", "#a9b0b7", "#5c636a", "#3a4046", "#2a2f34", "#b8bec4", "#ffffff", "#1f2327", "#3a4046", "#111316", "#a9b0b7"],
  },
  rubber: {
    light: ["#2a2b2e", "#34363a", "#46484d", "#1b1c1e", "#222326", "#2a2b2e", "#34363a", "#55575c", "#2f3134", "#070708", "#111214", "#18191b", "#1f2023", "#6a6c70", "#000000", "#27282b", "#5b5d62", "#121314", "#050506"],
    dark: ["#121213", "#161618", "#1c1c1f", "#0c0c0d", "#0f0f10", "#121213", "#161618", "#232327", "#141416", "#8c8e92", "#4a4c50", "#2c2d30", "#1f2023", "#9a9ca0", "#ffffff", "#131315", "#2b2c30", "#0a0a0b", "#8c8e92"],
  },
  brass: {
    light: ["#bd9646", "#d2ad5b", "#e6c87e", "#8a6a2c", "#a47f38", "#bd9646", "#d2ad5b", "#f0d796", "#c8a252", "#3f2e0e", "#765a24", "#9a7a3c", "#b08c46", "#3a2a0c", "#1f1606", "#b8913f", "#efd795", "#7d5f26", "#3f2e0e"],
    dark: ["#3d3017", "#49391c", "#574523", "#2a210f", "#332813", "#3d3017", "#49391c", "#66522b", "#45371b", "#e9cf8a", "#8e7438", "#5e4c25", "#44371c", "#e9cf8a", "#fff0c8", "#433419", "#8a6f36", "#21190b", "#e9cf8a"],
  },
  copper: {
    light: ["#b3633e", "#c9784f", "#df9670", "#7c4128", "#9a5132", "#b3633e", "#c9784f", "#eaa985", "#be6d46", "#3a1a0c", "#6e3820", "#925037", "#a65d3f", "#3a1a0c", "#1c0b04", "#ad5f3b", "#f0b896", "#6e3720", "#3a1a0c"],
    dark: ["#3d1f13", "#492617", "#582e1c", "#2a160d", "#331a10", "#3d1f13", "#492617", "#673722", "#432215", "#eaa985", "#8f5236", "#5f3624", "#45271a", "#eaa985", "#ffe0cc", "#42221a", "#8a4c31", "#1f0f08", "#eaa985"],
  },
};
/** @internal */
export const MATERIAL_NAMES = Object.keys(MATERIALS);
/** A part's tones in its material (a pipe's, `tube`, with its body, shine and shade): the accent kept for the lit edge. @internal */
export function materialTones(name: string, T: k.IsoTones, tube = false): k.IsoTones {
  const m = MATERIALS[name];
  if (!m) return T;
  // (on a sheet a material is the drawing's: on vellum its colour washed toward the paper under the same ink; on a
  // cyanotype or slate, where a drawing has no colour, its value: metal a step lighter, rubber and gunmetal darker)
  if (isSheet(T)) {
    if (T.sheet === 'vellum') {
      const v = m.light, w = (c: string) => mix(c, T.ground, 0.08);
      const body = tube ? { fill: w(v[15]!), shades: [w(v[17]!), w(v[15]!), w(v[15]!), w(v[16]!)], top: w(v[16]!) } : { fill: w(v[0]!), shades: [v[3]!, v[4]!, v[5]!, v[6]!].map(w), top: w(v[2]!) };
      return { ...T, body: () => body };
    }
    const step = name === 'rubber' || name === 'gunmetal' ? -0.5 : name === 'chrome' || name === 'steel' ? 0.16 : 0.08;
    const lift = (c: string) => (step > 0 ? mix(c, T.ink, step * 0.5) : mix(c, '#000000', -step * 0.6));
    const b = T.body('hi'), body = { fill: lift(b.fill), shades: b.shades.map(lift), top: lift(b.top) };
    return { ...T, body: () => body };
  }
  const v = T.on === 'ink' ? m.dark : m.light;
  const body = tube ? { fill: v[15]!, shades: [v[17]!, v[15]!, v[15]!, v[16]!], top: v[16]! } : { fill: v[0]!, shades: [v[3]!, v[4]!, v[5]!, v[6]!], top: v[2]! };
  return { ...T, body: () => body, lit: { fill: v[1]!, shades: [v[8]!, v[8]!, v[8]!, v[8]!], top: v[7]! }, line: { ...T.line, hi: tube ? v[18]! : v[9]!, mid: v[10]!, lo: v[11]!, faint: v[12]! } };
}
/** paintSolid at Anatomy's weights. */
const solid = (c: CanvasRenderingContext2D, S: k.SolidPaths, T: k.IsoTones, st: k.SolidStyle) => k.paintSolid(c, S, T, { width: edgeOf(T) + (st.lit ? 0.5 : 0), ...st });

// ---- reading the params ----

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const vec = (v: unknown, d: V | null): V | null => (Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x)) ? [v[0], v[1], v[2]] : d);
const axisOf = (v: unknown, d: Axis): Axis => (v === 'x' || v === 'y' || v === 'z' ? v : d);
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const pairs = (v: unknown, n: number) => (Array.isArray(v) ? v.filter((p) => Array.isArray(p) && p.length >= n && p.slice(0, n).every((x: unknown) => typeof x === 'number' && Number.isFinite(x))) as number[][] : []);

/**
 * The rig the params describe: `parts` (at most 120), `moves` (8), `pipes` (10), `apart`. A part that is malformed is dropped with a warning naming it, never drawn wrong; a move or pipe naming no
 * part is dropped too. `fallback` is used when the params give no part.
 */
const matOf = (m: unknown) => (typeof m === 'string' && MATERIAL_NAMES.includes(m) ? m : '');
export function readRig(p: Record<string, unknown>, fallback?: Record<string, unknown>, strict = false): RigSpec {
  const src = Array.isArray(p.parts) && p.parts.length ? p : fallback ?? p;
  const parts: RigPart[] = [], seen = new Set<string>();
  const warn = (m: string) => console.warn(`rig: ${m}`);
  if (fallback && src === fallback) warn('no parts given: the sample rig is drawn as an API demo, not the subject');
  const rawParts = (Array.isArray(src.parts) ? src.parts : []) as Record<string, unknown>[];
  // (the raw 120-part and 200-instance budgets drop real geometry past them: said out loud, never silently)
  if (rawParts.length > 120) warn(`${rawParts.length - 120} parts past the 120-part budget are dropped`);
  for (const [i, raw] of rawParts.slice(0, 120).entries()) {
    if (!raw || typeof raw !== 'object') continue;
    const shape = SHAPES.includes(raw.shape as Shape) ? (raw.shape as Shape) : null;
    let name = str(raw.name) || `part${i}`;
    if (seen.has(name)) { warn(`parts[${i}] repeats the name '${name}': renamed, so moves and pipes naming it reach the first part only`); while (seen.has(name)) name += "'"; }
    const at = vec(raw.at, null);
    if (!shape || !at) { warn(`part '${name}' has no shape of ${SHAPES.join(', ')} or no at [x, y, z]: dropped`); continue; }
    const size = vec(raw.size, null) ?? [20, 20, 20];
    const r = Math.abs(num(raw.r, 10)), length = Math.abs(num(raw.length, shape === 'sphere' ? 0 : 20));
    const profile = pairs(raw.profile, 2).map((q) => (q[2] ? [q[0]!, Math.max(0, q[1]!), 1] : [q[0]!, Math.max(0, q[1]!)])).sort((a, b) => a[0]! - b[0]!);
    const outline = pairs(raw.outline, 2).map((q) => [q[0]!, q[1]!] as k.Plane);
    const missing = strict && (shape === 'box' ? !vec(raw.size, null) : shape === 'turned' ? profile.length < 2 : shape === 'prism' ? outline.length < 3 || !(num(raw.length, 0) > 0) : !(num(raw.r, 0) > 0) || (shape !== 'sphere' && !(num(raw.length, 0) > 0)));
    const bad = missing || (shape === 'box' && !(size[0] > 0 && size[1] > 0 && size[2] > 0)) || (shape === 'turned' && profile.length < 2) || (shape === 'prism' && outline.length < 3) || (shape !== 'box' && shape !== 'turned' && shape !== 'prism' && !(r > 0)) || (['cylinder', 'tube', 'cone', 'gear', 'prism', 'spring', 'fan'].includes(shape) && !(length > 0));
    if (bad) { warn(`part '${name}' (${shape}) has no size, radius, length, profile or outline to draw: dropped`); continue; }
    seen.add(name);
    const detail = (Array.isArray(raw.detail) ? raw.detail : typeof raw.detail === 'string' ? [raw.detail] : []).filter((d): d is Detail => DETAILS.includes(d as Detail));
    const part: RigPart = {
      name, label: typeof raw.label === 'string' ? shortLabel(raw.label) : '', shape, at, axis: axisOf(raw.axis, 'z'), size, r, length,
      rIn: clamp(Math.abs(num(raw.rIn, r * (shape === 'fan' ? 0.28 : 0.6))), 0, r * 0.97), r1: Math.abs(num(raw.r1, r * 0.5)), profile, outline,
      teeth: clamp(Math.round(num(raw.teeth, shape === 'fan' ? 7 : 18)), shape === 'fan' ? 2 : 6, 120), coils: clamp(num(raw.coils, 6), 1, 40),
      tone: raw.tone === 'lo' || raw.tone === 'mid' ? raw.tone : 'hi', lit: raw.lit === true, detail,
      group: str(raw.group), out: vec(raw.out, null), material: matOf(raw.material), glass: raw.glass === true,
    };
    parts.push(part);
    // repeat: copies in a row (step) or round a centre (around, about the part's axis or repeat.axis), named name#2...
    const rp = raw.repeat as Record<string, unknown> | undefined;
    const n = rp && typeof rp === 'object' ? clamp(Math.round(num(rp.n, 1)), 1, 48) : 1, step = vec(rp?.step, null), around = vec(rp?.around, null);
    const had = parts.length;
    if (n > 1 && !step && !around) warn(`part '${name}' asks for ${n} copies with no repeat.step or repeat.around: one part is drawn`);
    for (let j = 1; j < n && parts.length < 200 && (step || around); j++) {
      const w = AX[axisOf(rp!.axis, part.axis)];
      const cat: V = step ? G.add3(at, G.mul3(step, j)) : G.add3(around!, rot(G.sub3(at, around!), w, (j / n) * Math.PI * 2));
      const copy = { ...part, name: `${name}#${j + 1}`, label: '', at: cat };
      seen.add(copy.name); parts.push(copy);
    }
    if ((step || around) && parts.length - had < n - 1) warn(`part '${name}' asks for ${n} copies: the 200-instance budget keeps ${parts.length - had + 1} of them, the rest are left out`);
  }
  const named = (n: unknown) => typeof n === 'string' && seen.has(n);
  const moves: RigMove[] = [];
  const rawMoves = (Array.isArray(src.moves) ? src.moves : []) as Record<string, unknown>[];
  if (rawMoves.length > 8) warn(`${rawMoves.length - 8} moves past the rig's 8-move capacity are dropped (first dropped: ${rawMoves.slice(8, 10).map((m) => `'${str(m?.word) || str(m?.part) || '?'}` ).join(', ')})`);
  for (const m of rawMoves.slice(0, 8)) {
    // (a move naming a repeated part moves every copy)
    const list = ((Array.isArray(m?.parts) ? m.parts : [m?.part]).filter(named) as string[]).flatMap((nm) => [nm, ...[...seen].filter((x) => x.startsWith(`${nm}#`))]);
    if (!list.length) { warn(`a move names no part of the rig: dropped`); continue; }
    moves.push({ parts: list, by: vec(m.by, [0, 0, 0])!, turn: num(m.turn, 0), about: m.about === undefined ? null : axisOf(m.about, 'z'), pivot: vec(m.pivot, null), spin: num(m.spin, 0), word: str(m.word), at: clamp(num(m.at, 0.3), 0, 1), dur: clamp(num(m.dur, 1), 0.2, 6), back: m.back === true, stay: m.stay === true && m.back !== true });
  }
  const pipes: RigPipe[] = [];
  const SIDES: Side[] = ['+x', '-y', '-x', '+y'];
  const rawPipes = (Array.isArray(src.pipes) ? src.pipes : []) as Record<string, unknown>[];
  if (rawPipes.length > 10) warn(`${rawPipes.length - 10} pipes past the 10-connection capacity are dropped (first dropped: ${rawPipes.slice(10, 12).map((q) => `'${str(q?.from)}' to '${str(q?.to)}'`).join(', ')})`);
  for (const [i, q] of rawPipes.slice(0, 10).entries()) {
    if (!named(q?.from) || !named(q?.to) || q.from === q.to) { warn(`a pipe from '${q?.from}' to '${q?.to}' does not join two parts: dropped`); continue; }
    const side = (['+x', '-x', '+y', '-y', '+z'] as Side[]).includes(q.side as Side) ? (q.side as Side) : SIDES[i % SIDES.length]!;
    pipes.push({ from: q.from as string, to: q.to as string, r: Math.abs(num(q.r, 0)), side, flow: q.flow === true, cable: q.cable === true, stream: q.stream === true, via: pairs(q.via, 3).map((v) => [v[0]!, v[1]!, v[2]!] as V), lit: q.lit === true, material: matOf(q.material) });
  }
  const a = src.apart as Record<string, unknown> | undefined;
  const apart = a && typeof a === 'object' ? { axis: axisOf(a.axis, 'z'), word: str(a.word), at: clamp(num(a.at, 0.45), 0, 1), closeWord: str(a.closeWord), gap: Math.abs(num(a.gap, 0)) } : null;
  return { parts, moves, pipes, apart };
}

// ---- vectors and poses ----

const AX: Record<Axis, V> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
/** A part's rest frame: on its axis, (u, v) its section's axes (box: x, y; axis x: y, z; axis y: x, z). */
function restFrame(p: RigPart): G.Frame {
  const a = p.shape === 'box' ? 'z' : p.axis;
  return a === 'z' ? G.frameOf(p.at, [0, 0, 1], [1, 0, 0], [0, 1, 0]) : a === 'x' ? G.frameOf(p.at, [1, 0, 0], [0, 1, 0], [0, 0, 1]) : G.frameOf(p.at, [0, 1, 0], [1, 0, 0], [0, 0, 1]);
}
/** v turned by `ang` radians about the unit axis w (Rodrigues). */
function rot(v: V, w: V, ang: number): V {
  const c = Math.cos(ang), s = Math.sin(ang), d = G.dot3(w, v), x = G.cross3(w, v);
  return [v[0] * c + x[0] * s + w[0] * d * (1 - c), v[1] * c + x[1] * s + w[1] * d * (1 - c), v[2] * c + x[2] * s + w[2] * d * (1 - c)];
}
/**
 * A rigid pose: its moves' turns (about axes through pivots) and shifts in the order they happen, so a pin lifted and
 * then turned with its plug turns about the plug's axis from where it was lifted to. `by` is the shifts' sum; `squeeze`
 * how far a spring is pushed along its own axis (its far end stays: it compresses); `needle` how far a dial's needle has
 * turned (a dial turned on its own axis turns its needle over its fixed scale).
 */
type Op = { w: V; o: V; a: number } | { by: V };
interface Pose { ops: Op[]; by: V; squeeze: number; needle: number }
const REST: Pose = { ops: [], by: [0, 0, 0], squeeze: 0, needle: 0 };
const pointIn = (q: Pose, p: V): V => { let x = p; for (const t of q.ops) x = 'by' in t ? G.add3(x, t.by) : G.add3(t.o, rot(G.sub3(x, t.o), t.w, t.a)); return x; };
const vecIn = (q: Pose, v: V): V => { let x = v; for (const t of q.ops) if (!('by' in t)) x = rot(x, t.w, t.a); return x; };
const frameIn = (q: Pose, F: G.Frame): G.Frame => G.frameOf(pointIn(q, F.o), vecIn(q, F.a), vecIn(q, F.u), vecIn(q, F.v));
// (exact: a rounded key reused the paths of a nearby pose, so a frame drew as the frame before it had, and two render
// workers, each rendering its own chunks, wrote different films)
const poseKey = (q: Pose) => q.ops.map((t) => ('by' in t ? t.by.join(' ') : t.a)).join(',') + '|' + q.squeeze + '|' + q.needle;

/** A part's extent along its axis ([s0, s1]) and its largest radius (round parts). */
function spanOf(p: RigPart): { s0: number; s1: number; R: number } {
  if (p.shape === 'turned') return { s0: p.profile[0]![0]!, s1: p.profile[p.profile.length - 1]![0]!, R: Math.max(...p.profile.map((q) => q[1]!)) };
  if (p.shape === 'prism') return { s0: 0, s1: p.length, R: Math.max(...p.outline.map(([u, v]) => Math.hypot(u, v))) };
  if (p.shape === 'cone') return { s0: 0, s1: p.length, R: Math.max(p.r, p.r1) };
  return { s0: 0, s1: p.length, R: p.r };
}

/** A part's corners (world, at rest): what it fills, for fitting and bounds. */
function cornersOf(p: RigPart): V[] {
  if (p.shape === 'sphere') return [-1, 1].flatMap((sx) => [-1, 1].flatMap((sy) => [-1, 1].map((sz) => [p.at[0] + sx * p.r, p.at[1] + sy * p.r, p.at[2] + sz * p.r] as V)));
  const F = restFrame(p);
  if (p.shape === 'box') return [-0.5, 0.5].flatMap((x) => [-0.5, 0.5].flatMap((y) => [0, 1].map((z) => G.add3(p.at, [x * p.size[0], y * p.size[1], z * p.size[2]]))));
  const { s0, s1, R } = spanOf(p);
  const sec: k.Plane[] = p.shape === 'prism' ? p.outline : [[-R, -R], [R, -R], [R, R], [-R, R]];
  return [s0, s1].flatMap((s) => sec.map(([u, v]) => G.add3(G.add3(F.o, G.mul3(F.a, s)), G.add3(G.mul3(F.u, u), G.mul3(F.v, v)))));
}
const boundsOf = (pts: V[]) => {
  const lo: V = [Infinity, Infinity, Infinity], hi: V = [-Infinity, -Infinity, -Infinity];
  for (const q of pts) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i]!, q[i]!); hi[i] = Math.max(hi[i]!, q[i]!); }
  return { lo, hi, mid: G.mul3(G.add3(lo, hi), 0.5) as V, size: G.sub3(hi, lo) as V };
};
type Box = ReturnType<typeof boundsOf>;

/** A gear's outline: `teeth` trapezoid teeth round its tips at r (their depth about a module and a quarter). */
export function gearOutline(r: number, teeth: number): k.Plane[] {
  const depth = Math.min(r * 0.25, (2.5 * r) / teeth), root = r - depth, out: k.Plane[] = [];
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2, w = (Math.PI * 2) / teeth;
    for (const [f, rr] of [[0, root], [0.18, root], [0.32, r], [0.58, r], [0.72, root]] as const) out.push([Math.cos(a + f * w) * rr, Math.sin(a + f * w) * rr]);
  }
  return out;
}

// ---- solids on any frame ----

const area2 = (pts: k.Flat[]) => pts.reduce((s, [ax, ay], i) => { const [bx, by] = pts[(i + 1) % pts.length]!; return s + ax * by - bx * ay; }, 0) / 2;
const orient = (pts: k.Flat[]) => (area2(pts) < 0 ? [...pts].reverse() : pts);
const isConvex = (ring: k.Plane[]) => {
  let sign = 0;
  for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i]!, [bx, by] = ring[(i + 1) % ring.length]!, [cx, cy] = ring[(i + 2) % ring.length]!;
    const z = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
    if (Math.abs(z) < 1e-9) continue;
    if (sign && Math.sign(z) !== sign) return false;
    sign = Math.sign(z);
  }
  return true;
};

/**
 * A prism of any section (concave too: a gear, a cam, a key, a bracket) along a frame's axis from s0 to s1: the
 * kit's extrude on any axis. The cap facing the viewer is its top; the sides shade by facing the light.
 */
export function prismAlong(F: G.Frame, section: k.Plane[], s0: number, s1: number, P: k.Projection): k.SolidPaths {
  const ring = area2(section) < 0 ? [...section].reverse() : section, n = ring.length;
  const Vw = G.viewOf(P), L = G.lightOf(P);
  const at = (s: number, [x, y]: k.Plane): V => [F.o[0] + F.a[0] * s + F.u[0] * x + F.v[0] * y, F.o[1] + F.a[1] * s + F.u[1] * x + F.v[1] * y, F.o[2] + F.a[2] * s + F.u[2] * x + F.v[2] * y];
  const nearS = G.dot3(F.a, Vw) >= 0 ? s1 : s0, farS = nearS === s1 ? s0 : s1;
  const near = ring.map((q) => k.iso(at(nearS, q), P)), far = ring.map((q) => k.iso(at(farS, q), P));
  const normals = ring.map(([ax, ay], i) => { const [bx, by] = ring[(i + 1) % n]!; return G.unit3(G.add3(G.mul3(F.u, by - ay), G.mul3(F.v, -(bx - ax)))); });
  const facing = normals.map((m) => G.dot3(m, Vw) > 1e-9);
  const outline: string[] = [], crease: string[] = [];
  const buckets: string[][] = [[], [], [], []];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (!facing[i]) { outline.push(k.pathOf([near[i]!, near[j]!])); continue; }
    outline.push(k.pathOf([far[i]!, far[j]!]));
    crease.push(k.pathOf([near[i]!, near[j]!]));
    buckets[Math.min(3, G.bandOf(G.dot3(normals[i]!, L)))]!.push(k.pathOf(orient([near[i]!, near[j]!, far[j]!, far[i]!]), true));
    if (!facing[(i + n - 1) % n]) outline.push(k.pathOf([near[i]!, far[i]!]));
    if (!facing[j]) outline.push(k.pathOf([near[j]!, far[j]!]));
  }
  const fill = isConvex(ring) ? k.pathOf(G.hullOf([...near, ...far]), true) : [k.pathOf(orient(near), true), k.pathOf(orient(far), true), ...buckets.flat()].join('');
  return { fill, outline: outline.join(''), crease: crease.join(''), top: k.pathOf(orient(near), true), shades: buckets.map((b) => b.join('')) };
}

/** A ring of a prism's section at s, its seen edges only (a seam round a box, a groove). */
function prismSeam(F: G.Frame, section: k.Plane[], s: number, P: k.Projection) {
  const ring = area2(section) < 0 ? [...section].reverse() : section, n = ring.length, Vw = G.viewOf(P);
  const at = ([x, y]: k.Plane): V => G.add3(G.add3(F.o, G.mul3(F.a, s)), G.add3(G.mul3(F.u, x), G.mul3(F.v, y)));
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const [ax, ay] = ring[i]!, [bx, by] = ring[(i + 1) % n]!;
    if (G.dot3(G.add3(G.mul3(F.u, by - ay), G.mul3(F.v, -(bx - ax))), Vw) > 1e-9) out.push(k.pathOf([k.iso(at(ring[i]!), P), k.iso(at(ring[(i + 1) % n]!), P)]));
  }
  return out.join('');
}

/** A turned profile's radius at s, straight between its knots (at a shoulder, two knots at one s, the larger). */
function profileRadius(profile: number[][], s: number) {
  let best = 0;
  for (let i = 0; i + 1 < profile.length; i++) {
    const [a, ra] = profile[i]!, [b, rb] = profile[i + 1]!;
    if (s >= a! - 1e-9 && s <= b! + 1e-9) best = Math.max(best, b! - a! < 1e-9 ? Math.max(ra!, rb!) : ra! + (rb! - ra!) * ((s - a!) / (b! - a!)));
  }
  return best;
}

const rect = (w: number, d: number, r: number): k.Plane[] => k.roundedPlan({ x: -w / 2, y: -d / 2, w, d, r }, r > 0 ? 3 : 1);

/** A part drawn at a pose: its centre (world) and its painting. */
interface Built { centre: V; draw: Draw; outline?: string; /** A glass part's body, painted behind what it holds (draw is then its rim and edges, in front). */ back?: Draw }

/**
 * Anatomy's smooth tone bands on a round body (a nozzle's, a drum's): across each slice of the body, from one
 * silhouette to the other, the light's fall-off as a gradient over its flat shades (white toward the lit side, a
 * little ink toward the shadow and the far edges), clipped to the body's side so its seen end stays flat. One slice a
 * stretch of its radius (a cylinder one, a turned profile up to 16), so a bell narrows its bands with its radius.
 */
function roundBands(F: G.Frame, rAt: (s: number) => number, s0: number, s1: number, S: k.SolidPaths, P: k.Projection): Draw | null {
  const Vw = G.viewOf(P), Lt = G.lightOf(P);
  if (Math.abs(G.dot3(F.a, Vw)) > 0.94) return null;
  const av = Math.atan2(G.dot3(Vw, F.v), G.dot3(Vw, F.u)), stops = 12, n = clamp(Math.round((s1 - s0) / Math.max(1e-6, Math.max(rAt(s0), rAt(s1), rAt((s0 + s1) / 2)) * 0.35)), 1, 16);
  const slices = Array.from({ length: n }, (_, i) => {
    const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n, r = Math.max(rAt((a + b) / 2), 1e-6);
    // (the slice's quad runs past its ends at the body's own ends, so the caps' curved rims are banded too)
    const ea = i === 0 ? a - r : a, eb = i === n - 1 ? b + r : b;
    const quad = [k.iso(G.pointOf(F, ea, r * 1.3, av - Math.PI / 2), P), k.iso(G.pointOf(F, eb, r * 1.3, av - Math.PI / 2), P), k.iso(G.pointOf(F, eb, r * 1.3, av + Math.PI / 2), P), k.iso(G.pointOf(F, ea, r * 1.3, av + Math.PI / 2), P)];
    const m = (a + b) / 2, L = k.iso(G.pointOf(F, m, r, av - Math.PI / 2), P), R = k.iso(G.pointOf(F, m, r, av + Math.PI / 2), P);
    return { quad: k.pathOf(quad, true), L, R };
  });
  const tone = Array.from({ length: stops + 1 }, (_, j) => {
    const f = j / stops, u = 2 * f - 1, lit = G.dot3(G.radialOf(F, av + Math.asin(u)), Lt), edge = u ** 6;
    return [f, lit > 0 ? `rgba(255,255,255,${(0.5 * lit * lit).toFixed(3)})` : `rgba(0,0,0,${(0.12 * -lit + 0.07 * edge).toFixed(3)})`] as const;
  });
  return (cc) => {
    cc.save();
    const side = new Path2D(); side.rect(-1e5, -1e5, 2e5, 2e5); side.addPath(new Path2D(S.top));
    cc.clip(new Path2D(S.fill)); cc.clip(side, 'evenodd');
    for (const sl of slices) {
      const g = cc.createLinearGradient(sl.L[0], sl.L[1], sl.R[0], sl.R[1]);
      for (const [f, col] of tone) g.addColorStop(f, col);
      cc.fillStyle = g; cc.fill(new Path2D(sl.quad));
    }
    cc.restore();
  };
}

/** Builds one part's paths at a pose (cheap enough to rebuild each frame for the parts that move). */
function buildPart(p: RigPart, q: Pose, P: k.Projection, T: k.IsoTones, glass = false): Built {
  const style: k.SolidStyle = p.lit ? { lit: true, crease: 'none' } : { tone: p.tone, crease: 'lo' };
  const lineTone: k.LineTone = p.lit ? 'lit' : p.tone === 'hi' ? 'lo' : 'faint';
  const Vw = G.viewOf(P), extra: Draw[] = [];
  const has = (d: Detail) => p.detail.includes(d);
  // (a part that holds others is drawn as glass round them, as a phantom view draws a casing: its pale body behind
  // what it holds (backOf), its rim and silhouette in front, so what it holds keeps its own crisp edges and shades
  // instead of showing through a veil)
  let bands: Draw | null = null;
  const paintBody = (cc: CanvasRenderingContext2D, S: k.SolidPaths) => {
    if (!glass) { solid(cc, S, T, style); bands?.(cc); return; }
    k.paintLine(cc, S.top + S.outline, T, { tone: p.lit ? 'lit' : 'mid', width: edgeOf(T) });
  };
  const backOf = (S: k.SolidPaths): Draw | undefined => (glass ? (cc) => { cc.save(); cc.globalAlpha *= 0.55; solid(cc, S, T, { ...style, crease: 'none' }); cc.restore(); } : undefined);
  if (p.shape === 'sphere') {
    const c = pointIn(q, p.at), S = G.sphereOf(c, p.r, P);
    return { centre: c, draw: (cc) => solid(cc, S, T, style) };
  }
  const F = frameIn(q, restFrame(p));
  if (p.shape === 'spring') {
    // (a coil along a world axis: a spring that turns with its part keeps its rest axis)
    const ax = p.axis, o = F.o, along = ax === 'x' ? 0 : ax === 'y' ? 1 : 2;
    const centre: k.Plane = ax === 'x' ? [o[1], o[2]] : ax === 'y' ? [o[0], o[2]] : [o[0], o[1]];
    const len = Math.max(p.length * 0.25, p.length - q.squeeze), sp = k.coil(o[along]!, o[along]! + len, centre, p.r, p.coils, ax, P);
    return { centre: G.add3(o, G.mul3(F.a, len / 2)), draw: (cc) => { k.paintLine(cc, sp.back, T, { tone: 'lo', width: 1.3 }); k.paintLine(cc, sp.front, T, { tone: p.lit ? 'lit' : 'mid', width: 1.6 }); } };
  }
  if (p.shape === 'box') {
    const [w, d, h] = p.size, ring = rect(w, d, Math.min(w, d) * 0.06), px = G.scaleOf(P), short = Math.min(w, d);
    // Anatomy's housings are built, not extruded: a block big enough to read is a body with its lid stepped in on top
    // (the joint a seam) and a screw at each corner of the lid, a ring and its head
    const craft = !glass && short * px >= 40 && h * px >= 24 && h >= short * 0.15 && G.dot3(F.a, Vw) > 0.05;
    const lidAt = craft ? h - Math.min(h * 0.16, short * 0.12) : h, inset = short * 0.045;
    const S = prismAlong(F, ring, 0, lidAt, P), lid = craft ? prismAlong(F, rect(w - 2 * inset, d - 2 * inset, short * 0.04), lidAt, h, P) : null;
    if (lid) extra.push((cc) => solid(cc, lid, T, style));
    const top = (u: number, v: number): V => G.add3(G.add3(F.o, G.mul3(F.a, h)), G.add3(G.mul3(F.u, u), G.mul3(F.v, v)));
    if (craft && !has('bolts')) {
      const rs = short * 0.03, corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => top(a! * (w / 2 - inset - short * 0.08), b! * (d / 2 - inset - short * 0.08)));
      const rings = corners.map((c) => G.circleOf(G.frameOf(c, F.a, F.u, F.v), 0, rs, P, 16)).join(''), heads = corners.map((c) => k.iso(c, P));
      extra.push((cc) => { k.paintLine(cc, rings, T, { tone: lineTone, width: 1 }); k.paintDots(cc, heads, T, { size: 1.4, tone: p.lit ? 'lit' : 'mid' }); });
    }
    // and on each seen side tall enough to carry it, an access panel set in (its outline, a screw at two corners)
    if (craft && lidAt * px >= 56) for (const [n, along, half, depth] of [[F.u, F.v, d / 2, w / 2], [F.v, F.u, w / 2, d / 2]] as const) for (const sgn of [-1, 1]) {
      if (G.dot3(G.mul3(n, sgn), Vw) <= 0.05 || half * 2 * px < 48) continue;
      const at = (a: number, z: number): V => G.add3(G.add3(F.o, G.mul3(n, sgn * depth)), G.add3(G.mul3(along, a), G.mul3(F.a, z)));
      const a0 = half * 0.72, z0 = lidAt * 0.2, z1 = lidAt * 0.8, corners = [at(-a0, z0), at(a0, z0), at(a0, z1), at(-a0, z1)];
      const outline = k.pathOf(corners.map((c) => k.iso(c, P)), true), screws = [at(-a0 * 0.86, z1 - (z1 - z0) * 0.1), at(a0 * 0.86, z0 + (z1 - z0) * 0.1)].map((c) => k.iso(c, P));
      extra.push((cc) => { k.paintLine(cc, outline, T, { tone: lineTone, width: 1 }); k.paintDots(cc, screws, T, { size: 1.2, tone: 'mid' }); });
    }
    if (has('seams')) extra.push((cc) => k.paintLine(cc, prismSeam(F, ring, h * 0.5, P), T, { tone: lineTone, width: 1.1 }));
    // (a plain block's top face set in by its machined lip, as Anatomy's housings and lids are: never a bare slab)
    if (!p.detail.length && G.dot3(F.a, Vw) > 0.05) {
      const m = Math.min(w, d) * 0.08, lip = rect(w - 2 * m, d - 2 * m, Math.min(w, d) * 0.05).map(([u, v]) => k.iso(top(u, v), P));
      extra.push((cc) => k.paintLine(cc, k.pathOf(lip, true), T, { tone: lineTone, width: 1 }));
    }
    if (has('bolts')) {
      const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => k.iso(top(a! * w * 0.4, b! * d * 0.4), P));
      extra.push((cc) => k.paintDots(cc, pts, T, { size: 1.7, tone: p.lit ? 'lit' : 'mid' }));
    }
    if (has('ribs')) {
      const n = 5, long = w >= d;
      const d2 = Array.from({ length: n }, (_, i) => { const f = -0.35 + (0.7 * i) / (n - 1); return long ? k.pathOf([k.iso(top(f * w, -d * 0.32), P), k.iso(top(f * w, d * 0.32), P)]) : k.pathOf([k.iso(top(-w * 0.32, f * d), P), k.iso(top(w * 0.32, f * d), P)]); }).join('');
      extra.push((cc) => k.paintLine(cc, d2, T, { tone: lineTone, width: 1.6 }));
    }
    if (has('vents')) {
      // Anatomy's vents: slots as closed thin outlines (never a stroke that stops on a bare face), across the top's short way
      const n = 7, long = w >= d, L = long ? w : d, S = long ? d : w, sw = (L * 0.7) / n * 0.38;
      const d2 = Array.from({ length: n }, (_, i) => {
        const f = -0.35 * L + (0.7 * L * i) / (n - 1), slot = rect(long ? sw : S * 0.6, long ? S * 0.6 : sw, sw * 0.45);
        return k.pathOf(slot.map(([u, v]) => k.iso(top(u + (long ? f : 0), v + (long ? 0 : f)), P)), true);
      }).join('');
      extra.push((cc) => k.paintLine(cc, d2, T, { tone: lineTone, width: 1.2 }));
    }
    if (has('pins')) {
      // a chip's or a connector's legs: a row down each long side, out from the body and down to the floor it sits on
      const long = w >= d, L = long ? w : d, n = clamp(Math.round(L / Math.max(h * 1.4, L / 16)), 4, 16), d2: string[] = [];
      // (only the rows on the sides facing the viewer: the far rows are behind the body)
      for (const sgn of [-1, 1].filter((g) => G.dot3(G.mul3(long ? F.v : F.u, g), Vw) > 0)) for (let i = 0; i < n; i++) {
        const f = -0.4 + (0.8 * (i + 0.5)) / n, side = (long ? d : w) / 2, out = Math.max(h * 0.5, side * 0.1);
        const p0: V = long ? [f * w, sgn * side, h * 0.4] : [sgn * side, f * d, h * 0.4], p1: V = long ? [f * w, sgn * (side + out), h * 0.25] : [sgn * (side + out), f * d, h * 0.25], p2: V = long ? [f * w, sgn * (side + out), 0] : [sgn * (side + out), f * d, 0];
        const W3 = (q: V): V => G.add3(F.o, G.add3(G.add3(G.mul3(F.u, q[0]), G.mul3(F.v, q[1])), G.mul3(F.a, q[2])));
        d2.push(k.pathOf([p0, p1, p2].map((q) => k.iso(W3(q), P))));
      }
      extra.push((cc) => k.paintLine(cc, d2.join(''), T, { tone: 'mid', width: 2.2 }));
    }
    if (has('grid')) {
      // cells across the top (keys, battery cells, a comb, flash cells, a tray of wells): square-ish, edge to edge of an inset
      const m = Math.min(w, d) * 0.06, cw = w - 2 * m, cd = d - 2 * m, cell = Math.max(cw, cd) / clamp(Math.round(Math.max(cw, cd) / (Math.min(cw, cd) / 3)), 3, 10);
      const nx = Math.max(1, Math.round(cw / cell)), ny = Math.max(1, Math.round(cd / cell)), d2: string[] = [];
      for (let i = 0; i <= nx; i++) d2.push(k.pathOf([k.iso(top(-cw / 2 + (cw * i) / nx, -cd / 2), P), k.iso(top(-cw / 2 + (cw * i) / nx, cd / 2), P)]));
      for (let j = 0; j <= ny; j++) d2.push(k.pathOf([k.iso(top(-cw / 2, -cd / 2 + (cd * j) / ny), P), k.iso(top(cw / 2, -cd / 2 + (cd * j) / ny), P)]));
      extra.push((cc) => k.paintLine(cc, d2.join(''), T, { tone: lineTone, width: 1.2 }));
    }
    if (has('screen')) {
      // a display or a window set into the top: a darker inset panel with its bezel line and three lines of its readout
      const m = Math.min(w, d) * 0.12, panel = rect(w - 2 * m, d - 2 * m, Math.min(w, d) * 0.04).map(([u, v]) => k.iso(top(u, v), P));
      const lines = [0.5, 0.75, 0.35].map((f, i) => k.pathOf([k.iso(top(-(w - 2 * m) * 0.38, -(d - 2 * m) * 0.25 + i * (d - 2 * m) * 0.22), P), k.iso(top(-(w - 2 * m) * 0.38 + (w - 2 * m) * 0.76 * f, -(d - 2 * m) * 0.25 + i * (d - 2 * m) * 0.22), P)])).join('');
      extra.push((cc) => { cc.save(); cc.fillStyle = T.body('lo').shades[0]!; cc.fill(new Path2D(k.pathOf(panel, true))); cc.restore(); k.paintLine(cc, k.pathOf(panel, true), T, { tone: 'mid', width: 1.2 }); k.paintLine(cc, lines, T, { tone: p.lit ? 'lit' : 'lo', width: 2.4 }); });
    }
    if (has('ticks')) {
      // a ruler along the top's edge nearer the viewer
      const sv = G.dot3(F.v, Vw) >= 0 ? 1 : -1, n = 20, d2: string[] = [];
      for (let i = 0; i <= n; i++) { const u = -w * 0.44 + (w * 0.88 * i) / n, len = i % 5 ? 0.06 : 0.12; d2.push(k.pathOf([k.iso(top(u, sv * d * 0.46), P), k.iso(top(u, sv * d * (0.46 - len)), P)])); }
      extra.push((cc) => k.paintLine(cc, d2.join(''), T, { tone: p.lit ? 'lit' : 'mid', width: 1.05 }));
    }
    return { centre: G.add3(F.o, G.mul3(F.a, h / 2)), draw: (cc) => { paintBody(cc, S); extra.forEach((x) => x(cc)); }, outline: S.outline + (lid ? lid.outline : ''), back: backOf(S) };
  }
  if (p.shape === 'fan') {
    // a hub and its blades (a fan, a propeller, a turbine or compressor stage, an impeller): each blade a thin plate
    // out from the hub, pitched, painted back to front; a spin turns the frame, so the blades go round
    const Vw2 = G.viewOf(P), hub = G.disc(0, p.length, p.rIn, F, P), nose = G.solidOf([[p.length, p.rIn * 0.9], [p.length + p.rIn * 0.5, p.rIn * 0.5, 1], [p.length + p.rIn * 0.8, 0]], F, P);
    const chord = p.length * 0.95, th = Math.max(p.r * 0.035, p.length * 0.08), pitch = 0.6;
    const blades = Array.from({ length: p.teeth }, (_, j) => {
      const ang = (j / p.teeth) * Math.PI * 2, rad = G.radialOf(F, ang), tan = G.tangentOf(F, ang);
      const BF = G.frameOf(G.add3(F.o, G.mul3(F.a, p.length / 2)), rad, F.a, tan);
      const c = Math.cos(pitch), sn = Math.sin(pitch), sec: k.Plane[] = [[-chord / 2, -th / 2], [chord / 2, -th / 2], [chord / 2, th / 2], [-chord / 2, th / 2]].map(([u, v]) => [u! * c - v! * sn, u! * sn + v! * c]);
      const mid = G.add3(BF.o, G.mul3(rad, (p.rIn + p.r) / 2));
      return { d: G.dot3(mid, Vw2), S: prismAlong(BF, sec, p.rIn * 0.9, p.r, P) };
    }).sort((a, b) => a.d - b.d);
    const hd = G.dot3(G.add3(F.o, G.mul3(F.a, p.length / 2)), Vw2);
    return { centre: G.add3(F.o, G.mul3(F.a, p.length / 2)), draw: (cc) => {
      for (const b of blades) if (b.d < hd) solid(cc, b.S, T, style);
      solid(cc, hub, T, p.lit ? style : { tone: 'mid', crease: 'lo' }); solid(cc, nose, T, p.lit ? style : { tone: 'mid', crease: 'lo' });
      for (const b of blades) if (b.d >= hd) solid(cc, b.S, T, style);
    } };
  }
  const { s0, s1, R } = spanOf(p);
  let S: k.SolidPaths;
  if (p.shape === 'gear') S = prismAlong(F, gearOutline(p.r, p.teeth), 0, p.length, P);
  else if (p.shape === 'prism') S = prismAlong(F, p.outline, 0, p.length, P);
  else if (p.shape === 'tube') S = G.ringBand(0, p.length, p.rIn, p.r, F, P);
  else if (p.shape === 'cone') S = G.solidOf([[0, p.r], [p.length, p.r1]], F, P);
  else if (p.shape === 'turned') S = G.solidOf(p.profile, F, P);
  else S = G.solidOf([[0, p.r], [p.length, p.r]], F, P);
  if (!glass && p.shape !== 'gear' && p.shape !== 'prism') bands = roundBands(F, (x) => (p.shape === 'cone' ? p.r + (p.r1 - p.r) * (x / p.length) : p.shape === 'turned' ? profileRadius(p.profile, x) : R), s0, s1, S, P);
  // details on the round body and on the end that faces the viewer
  const sEnd = G.dot3(F.a, Vw) >= 0 ? s1 : s0;
  const rEnd = p.shape === 'cone' ? (sEnd === s1 ? p.r1 : p.r) : p.shape === 'turned' ? (sEnd === s1 ? p.profile[p.profile.length - 1]![1]! : p.profile[0]![1]!) : p.shape === 'gear' ? p.r * 0.7 : R;
  const body = p.shape === 'cylinder' || p.shape === 'tube' || p.shape === 'gear' || (p.shape === 'turned' && p.profile.length === 2);
  if (has('bolts') && rEnd > 0) { const pts = G.dotsOf(F, sEnd, (p.shape === 'tube' ? (p.r + p.rIn) / 2 : rEnd * 0.8), 8, P, { all: true }); extra.push((cc) => k.paintDots(cc, pts, T, { size: 1.7, tone: p.lit ? 'lit' : 'mid' })); }
  if (has('spokes') && rEnd > 0) {
    const d2 = G.spokesOf(F, sEnd, rEnd * 0.22, rEnd * 0.82, 6, P) + G.circleOf(F, sEnd, rEnd * 0.82, P) + G.circleOf(F, sEnd, rEnd * 0.22, P);
    extra.push((cc) => k.paintLine(cc, d2, T, { tone: p.lit ? 'lit' : 'mid', width: 1.2 }));
  }
  if (has('ticks') && rEnd > 0) {
    // Anatomy's dial gauge on its face: a bezel ring, 50 ticks a major every fifth, the needle from its hub ring (it
    // turns with the part), a knurled band round the rim's side; on a ring (a chapter ring, a scale collar) the ticks
    // run across its band, with no needle of its own
    const ring = p.shape === 'tube', w = ring ? (rEnd - p.rIn) / rEnd : 0.28;
    const minor: string[] = [], major: string[] = [], at = (r: number, a: number) => k.iso(G.pointOf(F, sEnd, r, a), P);
    for (let i = 0; i < 50; i++) { const a = (i / 50) * Math.PI * 2, r0 = rEnd * (1 - w * 0.5); (i % 5 ? minor : major).push(k.pathOf([at(r0, a), at(rEnd * (1 - w * (i % 5 ? 0.72 : 0.94)), a)])); }
    const bezel = G.circleOf(F, sEnd, rEnd * (1 - w * 0.28), P), hub = ring ? '' : G.circleOf(F, sEnd, rEnd * 0.07, P), needle = ring ? '' : k.pathOf([at(rEnd * 0.16, Math.PI + q.needle), at(rEnd * 0.74, q.needle)]);
    const band = body && p.length > rEnd * 0.08 ? G.ribsOf(F, sEnd === s1 ? s1 - Math.min(p.length * 0.35, rEnd * 0.2) : s0, sEnd === s1 ? s1 : s0 + Math.min(p.length * 0.35, rEnd * 0.2), R, 84, P, { fade: [0.04, 0.42], seams: true }) : [];
    extra.push((cc) => {
      band.forEach((x) => k.paintLine(cc, x.d, T, { tone: 'lo', width: 1, alpha: x.alpha }));
      k.paintLine(cc, bezel, T, { tone: 'lo', width: 1.2 });
      k.paintLine(cc, minor.join(''), T, { tone: 'lo', width: 1.1 }); k.paintLine(cc, major.join(''), T, { tone: 'mid', width: 1.4 });
      if (needle) { k.paintLine(cc, needle, T, { tone: p.lit ? 'lit' : 'hi', width: 1.8 }); k.paintLine(cc, hub, T, { tone: 'hi', width: 1.2 }); }
    });
  }
  if (has('knurl') && body && p.length < R * 1.6 && !has('ticks')) {
    // a knurled knob's pointer on its face, as Anatomy's knobs carry (it turns with the knob)
    const ptr = k.pathOf([k.iso(G.pointOf(F, sEnd, R * -0.45, 0), P), k.iso(G.pointOf(F, sEnd, R * 0.76, 0), P)]);
    extra.push((cc) => k.paintLine(cc, ptr, T, { tone: p.lit ? 'lit' : 'hi', width: 1.4 }));
  }
  if (body && (has('ribs') || has('knurl'))) {
    const rr = p.shape === 'gear' ? p.r : R, ribs = G.ribsOf(F, s0 + (s1 - s0) * 0.08, s1 - (s1 - s0) * 0.08, rr, has('knurl') ? 56 : 20, P, { fade: [0.04, 0.42], seams: true });
    extra.push((cc) => ribs.forEach((x) => k.paintLine(cc, x.d, T, { tone: lineTone, width: 1.05, alpha: x.alpha })));
  }
  const rAt = (s: number) => (p.shape === 'cone' ? p.r + (p.r1 - p.r) * (s / p.length) : p.shape === 'turned' ? profileRadius(p.profile, s) : R);
  if (has('seams') && p.shape !== 'gear' && p.shape !== 'prism') {
    const d2 = [0.33, 0.66].map((f) => { const s = s0 + (s1 - s0) * f; return G.arcOf(F, s, rAt(s), P); }).join('');
    extra.push((cc) => k.paintLine(cc, d2, T, { tone: lineTone, width: 1.1 }));
  }
  if (!glass && p.shape !== 'gear' && p.shape !== 'prism' && R * G.scaleOf(P) >= 10) {
    // Anatomy's shine: one mid line down the round body, 0.95 rad round from the view toward the light
    const Lt = G.lightOf(P), av = Math.atan2(G.dot3(Vw, F.v), G.dot3(Vw, F.u));
    const a = av + 0.95 * (G.dot3(Lt, G.tangentOf(F, av)) >= 0 ? 1 : -1), n = 14;
    const d2 = k.pathOf(Array.from({ length: n + 1 }, (_, i) => { const s = s0 + (s1 - s0) * (0.06 + (0.88 * i) / n); return k.iso(G.pointOf(F, s, rAt(s) * 1.002, a), P); }));
    extra.push((cc) => k.paintLine(cc, d2, T, { tone: p.lit ? 'lit' : 'mid', width: 1.1 }));
  }
  if (p.shape === 'gear') { const hub = G.disc(p.length, p.length + p.length * 0.3, p.r * 0.22, F, P); extra.push((cc) => solid(cc, hub, T, { tone: p.lit ? 'hi' : 'mid', crease: 'lo' })); }
  // Anatomy's turned stock is machined, never a plain can: a long round body has a collar at each end, its seen end a
  // chamfer ring, a bore or a centre and, when it is big enough, a bolt circle; a big gear has its bore and its
  // lightening holes (all only where the part is large enough on screen to carry them)
  const px = G.scaleOf(P), plain = !has('ticks') && !has('spokes');
  if (!glass && (p.shape === 'cylinder' || p.shape === 'tube') && R * px >= 14) {
    if (p.length >= R * 2.2) {
      const c = Math.max(p.length * 0.045, R * 0.18), a = G.ringBand(s0, s0 + c, R * 0.98, R * 1.12, F, P), b = G.ringBand(s1 - c, s1, R * 0.98, R * 1.12, F, P);
      extra.push((cc) => { solid(cc, a, T, { tone: p.lit ? 'hi' : 'mid', crease: 'lo' }); solid(cc, b, T, { tone: p.lit ? 'hi' : 'mid', crease: 'lo' }); });
    }
    if (plain && p.shape === 'cylinder') {
      const d2 = G.circleOf(F, sEnd, rEnd * 0.8, P) + G.circleOf(F, sEnd, rEnd * 0.16, P);
      const bolts = rEnd * px >= 30 && !has('bolts') && !has('knurl') ? G.dotsOf(F, sEnd, rEnd * 0.6, 6, P, { all: true }) : [];
      extra.push((cc) => { k.paintLine(cc, d2, T, { tone: lineTone, width: 1 }); if (bolts.length) k.paintDots(cc, bolts, T, { size: 1.4, tone: p.lit ? 'lit' : 'mid' }); });
    }
  }
  if (!glass && p.shape === 'gear' && p.r * px >= 34 && !has('spokes')) {
    const holes = Array.from({ length: 5 }, (_, j) => G.circleOf(G.frameOf(G.pointOf(F, sEnd, p.r * 0.47, (j / 5) * Math.PI * 2), F.a, F.u, F.v), 0, p.r * 0.11, P, 18)).join('');
    extra.push((cc) => k.paintLine(cc, holes + G.circleOf(F, sEnd, p.r * 0.62, P), T, { tone: lineTone, width: 1.1 }));
  }
  // a tube is open: its bore shows at the end that faces the viewer, its inner wall in shade down to the far mouth,
  // and through that what lies behind it (a chapter ring's train, a pipe's other end)
  if (p.shape === 'tube' && !glass && p.rIn > 0) {
    const sFar = sEnd === s1 ? s0 : s1, mouth = G.circleOf(F, sEnd, p.rIn, P, 72), far = G.circleOf(F, sFar, p.rIn, P, 72), cavity = (p.lit ? T.lit : T.body(p.tone)).shades[0]!;
    return { centre: G.add3(F.o, G.mul3(F.a, (s0 + s1) / 2)), outline: S.outline, draw: (cc) => {
      const cut = new Path2D(); cut.rect(-1e5, -1e5, 2e5, 2e5); cut.addPath(new Path2D(mouth));
      cc.save(); cc.clip(cut, 'evenodd'); paintBody(cc, S); extra.forEach((x) => x(cc)); cc.restore();
      cc.save(); cc.clip(new Path2D(mouth)); cc.fillStyle = cavity; cc.fill(new Path2D(mouth + far), 'evenodd'); k.paintLine(cc, far, T, { tone: 'faint', width: 1 }); cc.restore();
      k.paintLine(cc, mouth, T, { tone: lineTone, width: edgeOf(T) });
    } };
  }
  return { centre: G.add3(F.o, G.mul3(F.a, (s0 + s1) / 2)), draw: (cc) => { paintBody(cc, S); extra.forEach((x) => x(cc)); }, outline: S.outline, back: backOf(S) };
}

// ---- what of a part is seen (its label's leader lands there) ----

/** The silhouettes' colours, one a labelled part (as many as LABELS): far apart, so a blended edge matches none. */
const MASK = ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff'];
/** Tones that paint everything in one flat colour (a silhouette). */
function flatTones(col: string): k.IsoTones {
  const b = { fill: col, shades: [col, col, col, col], top: col };
  return { on: 'bone', body: () => b, lit: b, line: { hi: col, mid: col, lo: col, faint: col, lit: col }, halo: 'rgba(0,0,0,0)' };
}

/**
 * Where in an RGBA image (w x h) the pixels of colour `col` ('#rrggbb') are best pointed at: of those at least
 * `inset` px in from the colour's outline (or the most inset, for a sliver), the one farthest toward `side` (-1
 * left, 1 right) near the seen face's middle height. Null when none of the colour shows.
 * @internal
 */
export function visibleSpot(px: ArrayLike<number>, w: number, h: number, col: string, side: -1 | 1, inset: number): [number, number] | null {
  const rgb = [1, 3, 5].map((i) => parseInt(col.slice(i, i + 2), 16)), n = w * h, D = new Float32Array(n);
  let count = 0, ySum = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 4, on = px[o + 3]! > 250 && Math.abs(px[o]! - rgb[0]!) < 60 && Math.abs(px[o + 1]! - rgb[1]!) < 60 && Math.abs(px[o + 2]! - rgb[2]!) < 60;
    D[i] = on ? 1e9 : 0;
    if (on) { count++; ySum += Math.floor(i / w); }
  }
  if (!count) return null;
  // (the distance to the nearest pixel not of the colour; past the image's edge counts as not)
  chamferDistance(D, w, h);
  let deepest = 0;
  for (let i = 0; i < n; i++) deepest = Math.max(deepest, D[i]!);
  const need = Math.min(inset, deepest), cy = ySum / count;
  let best = -Infinity, spot: [number, number] | null = null;
  for (let i = 0; i < n; i++) {
    if (D[i]! < need) continue;
    const x = i % w, y = Math.floor(i / w), score = side * x - 0.35 * Math.abs(y - cy);
    if (score > best) { best = score; spot = [x + 0.5, y + 0.5]; }
  }
  return spot;
}

// ---- the rig in motion ----

export interface RigTimes { moves: { t0: number }[]; apart: number | null; close: number | null }

/** How far a part's drawing has gone at t: its lines drawn on (0..1, as a pen goes), then its tone washed in (0..1). */
export interface Pen { line: number; fill: number }
const DRAWN: Pen = { line: 1, fill: 1 };
/**
 * A part's draw while it is being drawn: each of its strokes runs only its first `line` of the part's reach (a dash
 * as long as the pen has gone: the canvas starts a dash afresh on every subpath, so each of its lines grows from its
 * own start), its fills at `fill`; null before its first stroke. The whole draw once it is drawn.
 */
function penned(draw: Draw, pen: Pen, reach: number): Draw | null {
  if (pen.line <= 0) return null;
  if (pen.line >= 1 && pen.fill >= 1) return draw;
  return (c) => {
    const own = c as unknown as Record<'stroke' | 'fill', unknown>, stroke = c.stroke, fill = c.fill;
    own.stroke = function (this: CanvasRenderingContext2D, ...a: unknown[]) {
      this.save();
      if (pen.line < 1) this.setLineDash([pen.line * reach, reach * 4]);
      (stroke as (...x: unknown[]) => void).apply(this, a);
      this.restore();
    };
    own.fill = function (this: CanvasRenderingContext2D, ...a: unknown[]) {
      if (pen.fill <= 0) return;
      this.save(); this.globalAlpha *= pen.fill;
      (fill as (...x: unknown[]) => void).apply(this, a);
      this.restore();
    };
    try { draw(c); } finally { delete own.stroke; delete own.fill; }
  };
}
/**
 * A group's share of its way out at u s after its release, with weight: it gathers (a few percent back toward its
 * seat over 0.16 s), is thrown, runs past its mark and settles (a spring at damping 0.6: about 8% past, settled in
 * about a second), as a part with mass is lifted off.
 */
const weighed = (u: number) => (u <= 0 ? 0 : u < 0.16 ? -0.05 * Math.sin((Math.PI * u) / 0.16) : spring(u - 0.16, 0.6, 1.25));

/**
 * A rig drawn as a technical illustration on a sheet. `when(word, share)` gives a time: the word's, else `share` (0..1)
 * of the scene. Fit a projection to `points()`, then `build(P, T)` once (and `drawOn` for a drawing that draws itself)
 * and `paint(c, t)` each frame.
 */
export class IsoRig {
  readonly times: RigTimes;
  private P!: k.Projection;
  private T!: k.IsoTones;
  /** Each group's explode vector, by group name ('' stays), and its release order. */
  private outs = new Map<string, V>();
  private order = new Map<string, number>();
  /** The moves in the order they start (a pose composes them so). */
  private moveOrder: number[] = [];
  private unit = 1;
  /** Every part's box at rest. */
  readonly bounds: ReturnType<typeof boundsOf>;
  private cache = new Map<number, { key: string; built: Built }>();
  /** The drawing's build (drawOn): each part's and pipe's first stroke time, and how long its lines and its tone take; null: drawn whole. */
  private pens: { parts: number[]; pipes: number[]; line: number; fill: number } | null = null;
  /** Each part's reach on screen (no camera): the dash a pen runs to draw its longest line. */
  private reach: number[] = [];
  private maskCanvas: HTMLCanvasElement | null = null;
  /** The parts that hold another wholly inside them at rest (a jar and its contents, a barrel and its rod), drawn as glass after what they hold. */
  private holds = new Map<number, number[]>();
  /** The floor slabs the subject stands on (a bench, an apron, a board under it all): framed out, so the subject fills the card. */
  private stage = new Set<number>();
  private spotCache: { key: string; spots: { left: (k.Flat | null)[]; right: (k.Flat | null)[] } } | null = null;
  constructor(readonly spec: RigSpec, o: { when: (word: string, share: number) => number }) {
    const { parts, apart } = spec;
    this.bounds = boundsOf(parts.flatMap(cornersOf));
    this.unit = Math.max(...this.bounds.size, 1) / 270;
    this.times = {
      moves: spec.moves.map((m) => ({ t0: o.when(m.word, m.at) })),
      apart: apart ? o.when(apart.word, apart.at) : null,
      close: apart?.closeWord ? o.when(apart.closeWord, 1.5) : null,
    };
    if (this.times.close !== null && this.times.apart !== null && this.times.close <= this.times.apart + 1) this.times.close = null;
    this.moveOrder = spec.moves.map((_, j) => j).sort((a, b) => this.times.moves[a]!.t0 - this.times.moves[b]!.t0);
    if (apart) this.explode(apart);
    const rest = parts.map((p) => boundsOf(cornersOf(p)));
    rest.forEach((a, i) => {
      const vol = (b: Box) => b.size[0] * b.size[1] * b.size[2];
      // (well inside: a port, a bolt or a boss on its skin sits in its box's margin, not in it)
      // (or, in a tube, in its bore: a round part on its axis, no wider than it, within its length: a stator in its
      // frame, a rotor in its stator)
      const P = parts[i]!, A = AX[P.axis], round = (q: RigPart) => q.shape !== 'box' && q.shape !== 'prism' && q.shape !== 'spring' && q.axis === P.axis;
      const bore = (j: number) => {
        const q = parts[j]!, d = G.sub3(q.at, P.at), off = G.len3(G.sub3(d, G.mul3(A, G.dot3(d, A)))), sp = spanOf(q), along = G.dot3(d, A);
        return round(q) && off < 0.05 * P.r && sp.R <= P.r * 1.001 && along + sp.s0 >= -0.02 * P.length && along + sp.s1 <= P.length * 1.02;
      };
      const inside = rest.flatMap((b, j) => (j !== i && ((P.shape === 'tube' && bore(j)) || (vol(b) < 0.5 * vol(a) && [0, 1, 2].every((x) => b.lo[x]! >= a.lo[x]! + 0.08 * a.size[x]! && b.hi[x]! <= a.hi[x]! - 0.08 * a.size[x]!))) ? [j] : []));
      if ((inside.length || parts[i]!.glass) && parts[i]!.shape !== 'spring') this.holds.set(i, inside);
    });
    // (a thin slab under most of the footprint, at the bottom: what it stands on, not what it is)
    const b = this.bounds;
    rest.forEach((a, i) => { if (a.size[2] < 0.08 * Math.max(a.size[0], a.size[1]) && a.size[0] * a.size[1] >= 0.3 * b.size[0] * b.size[1] && a.hi[2] <= b.lo[2] + 0.12 * b.size[2]) this.stage.add(i); });
    // (and the feet under it)
    const floor = Math.max(...[...this.stage].map((i) => rest[i]!.hi[2]!));
    if (this.stage.size) rest.forEach((a, i) => { if (a.hi[2]! <= floor + 1e-6 * b.size[2]!) this.stage.add(i); });
    if (this.stage.size === parts.length) this.stage.clear();
  }

  /**
   * The groups' explode vectors, along the axis from the bottom group up: each clears whatever is under it in its
   * footprint (so a part nested in another comes fully out) by a gap that grows with its size (uneven, as a real
   * explode's are); a group off the axis also moves out from it, and one below the parts that stay goes down.
   */
  private explode(a: RigApart) {
    const A = AX[a.axis], groups = new Map<string, V[]>();
    for (const p of this.spec.parts) if (p.group) groups.set(p.group, [...(groups.get(p.group) ?? []), ...cornersOf(p)]);
    const all = this.bounds, axial = G.dot3(all.size, A) || Math.max(...all.size);
    const list = [...groups].map(([g, pts]) => ({ g, b: boundsOf(pts) })).sort((x, y) => G.dot3(x.b.mid, A) - G.dot3(y.b.mid, A));
    const across = ([0, 1, 2] as const).filter((i) => A[i] === 0);
    const overlaps = (x: ReturnType<typeof boundsOf>, y: ReturnType<typeof boundsOf>) => across.every((i) => x.lo[i]! < y.hi[i]! && x.hi[i]! > y.lo[i]!);
    const shift = (b: ReturnType<typeof boundsOf>, v: V) => boundsOf([G.add3(b.lo, v), G.add3(b.hi, v)]);
    // the ungrouped parts stay (or, with none, the lowest group); a group past their middle leaves along the axis,
    // one short of it the other way, each clearing what lies between it and them (groups placed before it, and the
    // ungrouped parts on that side of its middle)
    const fixed = this.spec.parts.filter((p) => !p.group).map((p) => boundsOf(cornersOf(p)));
    const gap = a.gap > 0 ? a.gap : Math.max(axial * 0.12, Math.max(...all.size) * 0.07);
    let groupsLeft = list;
    if (!fixed.length && list.length) { this.outs.set(list[0]!.g, [0, 0, 0]); fixed.push(list[0]!.b); groupsLeft = list.slice(1); }
    const pivot = G.dot3(boundsOf(fixed.flatMap((q) => [q.lo, q.hi])).mid, A);
    const span = (q: ReturnType<typeof boundsOf>, D: V) => { const x = G.dot3(q.lo, D), y = G.dot3(q.hi, D); return [Math.min(x, y), Math.max(x, y)] as const; };
    for (const D of [A, G.mul3(A, -1) as V]) {
      const up = ({ b }: { b: ReturnType<typeof boundsOf> }) => G.dot3(b.mid, A) >= pivot;
      const mine = groupsLeft.filter((x) => up(x) === (D === A)).sort((x, y) => G.dot3(x.b.mid, D) - G.dot3(y.b.mid, D));
      // (each placed box with its middle at rest: what lies before a group is judged where the parts were)
      const placed = fixed.map((q) => ({ q, at: G.dot3(q.mid, D) }));
      for (const { g, b } of mine) {
        const given = this.spec.parts.find((p) => p.group === g && p.out)?.out;
        if (given) { const v = G.mul3(A, G.dot3(given, A)); this.outs.set(g, v); placed.push({ q: shift(b, v), at: G.dot3(b.mid, D) }); continue; }
        const radial: V = [0, 0, 0], side = shift(b, radial);
        const under = placed.filter((x) => x.at <= G.dot3(b.mid, D) + 1e-6 && overlaps(x.q, side));
        const [lo] = span(b, D), floor = Math.max(lo, ...under.map((x) => span(x.q, D)[1]));
        const lift = floor - lo + gap * (0.9 + 0.6 * clamp(G.dot3(b.size, A) / axial, 0, 1));
        const v = G.mul3(D, lift);
        this.outs.set(g, v);
        placed.push({ q: shift(b, v), at: G.dot3(b.mid, D) });
      }
    }
    // the farthest leaves first, so nothing passes through what it leaves
    [...this.outs].filter(([, v]) => G.len3(v) > 0).sort((x, y) => G.len3(y[1]) - G.len3(x[1])).forEach(([g], i) => this.order.set(g, i));
  }

  /**
   * How far apart at t (0..1, past it a moment as it settles) a group is: released 60 ms after the one before it, the
   * farthest first, each with weight (weighed); from the close word they come home in the reverse order, and one
   * that lands bounces once off its seat, never through it.
   */
  share(group: string, t: number) {
    const i = this.order.get(group);
    if (i === undefined || this.times.apart === null) return 0;
    const n = this.order.size, st = 0.06, out = weighed(t - (this.times.apart + i * st)), t1 = this.times.close;
    if (t1 === null || t < t1) return out;
    return out * Math.abs(1 - weighed(t - (t1 + (n - 1 - i) * st)));
  }

  /**
   * Makes the rig draw itself from t0 over about `dur` s: the parts from the ground up (the lowest first, the bigger
   * first at one height), each part's lines drawn on in about a third of `dur` (0.35-0.7 s) and its tone washed in
   * over 0.3 s as they close, the next part starting a step after; a pipe once both its parts are drawn. Returns when
   * the last line is down and its tone in. Without it the rig is drawn whole from the first frame.
   */
  drawOn(t0: number, dur: number) {
    const parts = this.spec.parts, n = parts.length, line = clamp(dur * 0.32, 0.35, 0.7), fill = 0.3;
    const rest = parts.map((p) => boundsOf(cornersOf(p))), vol = (b: Box) => b.size[0] * b.size[1] * b.size[2];
    // (a part's foot to the nearest tenth of the rig's height: parts standing on one level are drawn biggest first)
    const level = (b: Box) => Math.round((b.lo[2] - this.bounds.lo[2]) / Math.max(1e-6, this.bounds.size[2] * 0.1));
    const order = parts.map((_, i) => i).sort((a, b) => level(rest[a]!) - level(rest[b]!) || vol(rest[b]!) - vol(rest[a]!));
    const step = n > 1 ? Math.max(0, dur - line - fill) / (n - 1) : 0, at = new Array<number>(n).fill(t0);
    order.forEach((i, r) => { at[i] = t0 + r * step; });
    const idx = (name: string) => parts.findIndex((p) => p.name === name);
    const pipes = this.spec.pipes.map((q) => Math.max(at[idx(q.from)]!, at[idx(q.to)]!) + line * 0.8);
    this.pens = { parts: at, pipes, line, fill };
    logEnter('drawing', 'draw', t0, Math.max(t0, ...at, ...pipes) + line + fill, { via: 'IsoRig.drawOn', parts: n });
    return Math.max(t0, ...at, ...pipes) + line + fill;
  }

  /** How far part i's drawing (or pipe i's, `pipe`) has gone at t. */
  pen(i: number, t: number, pipe = false): Pen {
    if (!this.pens) return DRAWN;
    const t0 = (pipe ? this.pens.pipes : this.pens.parts)[i] ?? -Infinity, { line, fill } = this.pens;
    // (a hand's line: off at speed, slowing as it reaches its end)
    return { line: ease.outCubic(clamp((t - t0) / line)), fill: clamp((t - t0 - line * 0.75) / fill) };
  }

  /**
   * How far move j is along its stroke at t (0 at rest, 1 out, eased). A machine at work repeats its stroke: out over
   * `dur`, a beat, home, a beat, and again (a `back` move goes out and home within `dur`), so any two moments show it
   * working, never one finished pose twice; it stops at home before a later move of the same parts starts. A rig that
   * comes apart makes its move once: its story is the opening.
   */
  stroke(j: number, t: number) {
    const m = this.spec.moves[j]!, t0 = this.times.moves[j]!.t0, tt = t - t0;
    if (tt <= 0) return 0;
    if (m.stay) return ease.inOutCubic(clamp(tt / m.dur));
    const leg = m.back ? m.dur / 2 : m.dur;
    if (this.times.apart !== null) return ease.inOutCubic(m.back ? (tt < leg ? tt / leg : clamp(2 - tt / leg)) : clamp(tt / leg));
    const out = m.back ? 0 : leg * 0.25, rest = leg * 0.25, per = 2 * leg + out + rest;
    const next = Math.min(...this.spec.moves.map((x, i) => (i !== j && this.times.moves[i]!.t0 > t0 && x.parts.some((n) => m.parts.includes(n)) ? this.times.moves[i]!.t0 : Infinity)));
    if (tt >= Math.max(1, Math.floor((next - t0 + rest) / per)) * per - rest) return 0;
    const ph = tt % per;
    return ease.inOutCubic(ph < leg ? ph / leg : ph < leg + out ? 1 : ph < 2 * leg + out ? 1 - (ph - leg - out) / leg : 0);
  }

  /** A part's pose at t: its moves, then its group's explode. */
  poseOf(i: number, t: number, skip = -1): Pose {
    const p = this.spec.parts[i]!, q: Pose = { ops: [], by: [0, 0, 0], squeeze: 0, needle: 0 };
    const dial = p.detail.includes('ticks') && p.shape !== 'box' && p.shape !== 'tube';
    const shift = (v: V) => { if (v[0] || v[1] || v[2]) { q.ops.push({ by: v }); q.by = G.add3(q.by, v); } };
    // (in the order they start: a key slid in and then turned with the plug turns where it was slid to)
    this.moveOrder.forEach((j) => {
      const m = this.spec.moves[j]!;
      if (j === skip || !m.parts.includes(p.name)) return;
      const t0 = this.times.moves[j]!.t0, k1 = this.stroke(j, t);
      const lead = this.spec.parts.find((x) => x.name === m.parts[0])!;
      const w = AX[m.about ?? (lead.shape === 'box' ? 'z' : lead.axis)];
      const o = m.pivot ?? lead.at;
      // (a dial turned or spun on its own axis, alone, is its needle going over its scale: the face stays)
      const own = dial && m.parts.length === 1 && (m.about ?? p.axis) === p.axis && !m.pivot;
      if (m.turn) { if (own) q.needle += (m.turn * Math.PI / 180) * k1; else q.ops.push({ w, o, a: (m.turn * Math.PI / 180) * k1 }); }
      if (m.spin && t > t0) { const a = m.spin * Math.PI * 2 * (t - t0); if (own) q.needle += a; else q.ops.push({ w: AX[m.about ?? p.axis], o: m.pivot ?? p.at, a }); }
      const by = G.mul3(m.by, k1);
      // (a spring pushed along its own axis keeps its far end where it is: it compresses, or stretches)
      if (p.shape === 'spring') q.squeeze += G.dot3(by, AX[p.axis]);
      shift(by);
    });
    const out = this.outs.get(p.group);
    if (out) shift(G.mul3(out, this.share(p.group, t)));
    return q;
  }

  /** The action's swept bounds keep a held portrait camera from cropping a turned or sliding part mid-move. */
  private motionPoints(): V[] {
    const times = new Set<number>([0]);
    this.spec.moves.forEach((m, j) => {
      const t0 = this.times.moves[j]!.t0, limit = this.times.apart ?? Infinity;
      for (let n = 0; n <= 8; n++) {
        const t = t0 + (m.back ? m.dur / 2 : m.dur) * n / 8;
        if (t <= limit) times.add(t);
      }
      if (m.spin && Math.abs(m.spin) > 1e-4) {
        for (let n = 0; n <= 16; n++) {
          const t = t0 + n / (16 * Math.abs(m.spin));
          if (t <= limit) times.add(t);
        }
      }
    });
    return [...times].flatMap((t) => [...this.spec.parts.flatMap((p, i) => (this.stage.has(i) ? [] : cornersOf(p).map((c) => pointIn(this.poseOf(i, t), c)))), ...this.pipePoints(t)]);
  }

  /** Every point the rig fills, at rest and apart (fit a projection to it), with its bench plate's inner part. */
  points(which: 'all' | 'rest' | 'apart' = 'all', includeBase = true): V[] {
    // (without the base, without the floor slabs it stands on either)
    const rest = this.spec.parts.filter((_, i) => includeBase || !this.stage.has(i)).flatMap(cornersOf);
    const apart = [...this.spec.parts.flatMap((p) => { const o = this.outs.get(p.group) ?? [0, 0, 0]; return cornersOf(p).map((c) => G.add3(c, o)); }), ...this.pipePoints(this.apartFrameTime())];
    const moved = this.motionPoints();
    return which === 'rest' ? [...rest, ...moved] : which === 'apart' ? apart : [...rest, ...apart, ...moved];
  }

  /** Sets the projection and tones the parts are built for, once (each part is built again only when its pose changes). */
  build(P: k.Projection, T: k.IsoTones) {
    this.P = P; this.T = T; this.cache.clear();
    this.reach = this.spec.parts.map((p) => { const [x0, y0, x1, y1] = k.extent(cornersOf(p).map((q) => k.iso(q, P))); return Math.max(8, 2 * (x1 - x0 + y1 - y0)); });
    return this;
  }

  /** The parts a casing holds at t: those of its rest contents still inside it (a frame lifted off its rotor holds none). */
  private holding(i: number, t: number): number[] {
    const inside = this.holds.get(i);
    if (!inside?.length) return [];
    const box = (j: number) => boundsOf(cornersOf(this.spec.parts[j]!).map((c) => pointIn(this.poseOf(j, t), c))), a = box(i);
    return inside.filter((j) => { const m = box(j).mid; return [0, 1, 2].every((x) => m[x]! > a.lo[x]! && m[x]! < a.hi[x]!); });
  }

  /**
   * Whether a part is drawn as glass at t: asked to be, or a closed body holding parts inside it then (a tube is open:
   * what sits in its bore is seen down it, and it paints after what it holds as any casing does).
   */
  private glassAt(i: number, t: number) { const p = this.spec.parts[i]!; return p.glass || (p.shape !== 'tube' && this.holding(i, t).length > 0); }

  /** A part's paths at t (rebuilt only when its pose changes). */
  private part(i: number, t: number): Built {
    const q = this.poseOf(i, t), key = poseKey(q) + (this.glassAt(i, t) ? '|g' : ''), hit = this.cache.get(i);
    if (hit && hit.key === key) return hit.built;
    const glass = this.glassAt(i, t), p = this.spec.parts[i]!, built = buildPart(p, q, this.P, p.material ? materialTones(p.material, this.T) : this.T, glass);
    this.cache.set(i, { key, built });
    return built;
  }

  /** Where a part's surface point toward `side` is at t (a pipe's port), and that side's direction. */
  private port(i: number, side: Side, t: number): { at: V; n: V } {
    const p = this.spec.parts[i]!, q = this.poseOf(i, t), b = boundsOf(cornersOf(p).map((c) => pointIn(q, c)));
    const n: V = side === '+x' ? [1, 0, 0] : side === '-x' ? [-1, 0, 0] : side === '+y' ? [0, 1, 0] : side === '-y' ? [0, -1, 0] : [0, 0, 1];
    const at: V = [b.mid[0], b.mid[1], side === '+z' ? b.hi[2] : b.mid[2]];
    if (side !== '+z') { const j = side[1] === 'x' ? 0 : 1; at[j] = side[0] === '+' ? b.hi[j]! : b.lo[j]!; }
    return { at, n };
  }

  /** A pipe's route at t: out of its first part's side, along a lane outside both parts, into the second. */
  route(j: number, t: number): V[] {
    const pipe = this.spec.pipes[j]!, idx = (n: string) => this.spec.parts.findIndex((p) => p.name === n);
    const A = this.port(idx(pipe.from), pipe.side, t), B = this.port(idx(pipe.to), pipe.side, t), r = this.pipeR(pipe);
    const a0 = A.at, b0 = B.at;
    // (a route of its own leaves each part where it starts: the point of the part's box nearest its first and last
    // waypoint, so a trapway leaves the bowl's outlet and a tubule its capsule, not the middle of a face)
    if (pipe.via.length) {
      const near = (i: number, q: V): V => { const b = boundsOf(cornersOf(this.spec.parts[i]!).map((c) => pointIn(this.poseOf(i, t), c))); return [0, 1, 2].map((x) => clamp(q[x]!, b.lo[x]!, b.hi[x]!)) as V; };
      const pts = [near(idx(pipe.from), pipe.via[0]!), ...pipe.via, near(idx(pipe.to), pipe.via[pipe.via.length - 1]!)];
      return G.fillet(pts.filter((q, i) => i === 0 || G.len3(G.sub3(q, pts[i - 1]!)) > r * 0.5), r * 2.4);
    }
    // (each pipe on a side gets its own lane, so pipes beside one another never share a line)
    const lane = this.spec.pipes.slice(0, j).filter((x) => x.side === pipe.side).length;
    const n = A.n, depth = Math.max(G.dot3(a0, n), G.dot3(b0, n)) + this.unit * 26 + lane * r * 3.4;
    const ax = G.add3(a0, G.mul3(n, depth - G.dot3(a0, n))), bx = G.add3(b0, G.mul3(n, depth - G.dot3(b0, n)));
    const pts: V[] = [a0, ax];
    // across the lane: up or down first, then along the floor (or, on top, along x then y)
    const mid: V = pipe.side === '+z' ? [bx[0], ax[1], ax[2]] : [ax[0], ax[1], bx[2]];
    pts.push(mid, bx, b0);
    const clean = pts.filter((q, i) => i === 0 || G.len3(G.sub3(q, pts[i - 1]!)) > r * 0.5);
    return G.fillet(clean, r * 2.4);
  }

  // (never thinner than a run that reads as a tube with its shine band: a big site's real 8 mm line would be a hairline)
  private pipeR(p: RigPipe) { return p.r > 0 ? Math.max(p.r, (p.cable ? 1 : 1.8) * this.unit) : (p.cable ? 2.6 : 4.6) * this.unit; }

  /** When the rig is seen fully apart (the frame its apart view is fitted to). */
  apartFrameTime() {
    if (this.times.apart === null) return 0;
    return this.times.close === null ? this.times.apart + 2 : Math.min(this.times.apart + 2, this.times.close - 0.2);
  }

  /** Routed center-lines and tube radius belong in the camera bounds as well as the painted rig. */
  private pipePoints(t: number): V[] {
    return this.spec.pipes.flatMap((pipe, j) => {
      const r = this.pipeR(pipe) * 2.4;
      return this.route(j, t).flatMap(([x, y, z]) => [-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [-1, 1].map((c) => [x + a * r, y + b * r, z + c * r] as V))));
    });
  }

  /**
   * Paints the whole rig at t, back to front: base, parts, pipes (each piece at its depth), packets. With `mask`
   * (part index to a colour) it paints silhouettes instead: those parts each in its flat colour, every other part
   * and pipe in black, no plate, marks or packets (what of a part is seen, for its label's leader).
   */
  paint(c: CanvasRenderingContext2D, t: number, mask?: Map<number, string>) {
    const P = this.P, T = mask ? flatTones('#000000') : this.T, A = mask ? T : accentTones(T), L = new k.IsoList(P, T);
    const built = this.spec.parts.map((p, i) => (mask ? buildPart(p, this.poseOf(i, t), P, mask.has(i) ? flatTones(mask.get(i)!) : T) : this.part(i, t)));
    // (the pipes' pieces and collars, each with its box: sorted with the parts as one set, below, so a run passing in
    // front of a big part is never painted behind it for lying past the part's centre)
    const runs: { box: Box; at: V; draw: (cc: CanvasRenderingContext2D) => void; slugOf?: number }[] = [];
    const pieceBox = (piece: { points?: V[]; radii?: number[]; mid: V }, r: number) => { const b = boundsOf(piece.points?.length ? piece.points : [piece.mid]), e = Math.max(r, ...(piece.radii ?? [])); return boundsOf([G.sub3(b.lo, [e, e, e]), G.add3(b.hi, [e, e, e])]); };
    this.spec.pipes.forEach((pipe, j) => {
      if (pipe.stream) return;
      // (chunk length and sample spacing in the rig's own units: a rig drawn in metres has pipes a hundredth of a
      // mm-drawn one's, and a port drawn in mm would sample its pipes every 2 mm, hundreds of thousands of points)
      const route = this.route(j, t), r = this.pipeR(pipe), maxLength = Math.max(8 * this.unit, r * 2.6), spacing = Math.max(2.2, this.unit * 0.6);
      // (a pipe is its own material, pale without one, as Anatomy's lines are: the accent is only ever what it carries)
      const PT = pipe.material && !mask ? materialTones(pipe.material, T, true) : T;
      const own = runs.length, pen = mask ? DRAWN : this.pen(j, t, true);
      if (pen.line <= 0) return;
      // (drawn on as a pen runs along it: its pieces in order from where it leaves, each edged, then its tone washed in)
      const tubes = tube.tubePieces(route, r, P, { maxLength, spacing, rings: pipe.cable ? { pitch: r * 1.4 } : null }), shown = Math.ceil(pen.line * tubes.length);
      const inked = (draw: Draw) => penned(draw, { line: 1, fill: pen.fill }, 1)!;
      for (const piece of tubes.slice(0, shown)) runs.push({ box: pieceBox(piece, r), at: piece.mid, draw: inked((cc) => k.paintTube(cc, piece, PT, { tone: pipe.cable ? 'lo' : 'mid', width: edgeOf(T) * 0.8 })) });
      const pieces = runs.length;
      // a collar where it leaves each part
      for (const [q, back] of [[route[0]!, route[1]!], [route[route.length - 1]!, route[route.length - 2]!]] as const) {
        const dir = G.unit3(G.sub3(back, q)), F = G.frameAlong(G.sub3(q, G.mul3(dir, r * 1.8)), dir), S = G.ringBand(0, r * 1.9, r * 0.9, r * 1.55, F, P);
        runs.push({ box: boundsOf([G.sub3(q, [r * 2, r * 2, r * 2]), G.add3(q, [r * 2, r * 2, r * 2])]), at: q, draw: inked((cc) => solid(cc, S, T, { tone: 'mid', crease: 'lo' })) });
      }
      // slugs of what it carries running along it, round and round: a streak down the pipe's middle, in the
      // accent on the lit pipe (the one flow the story is about) and in the pipe's own shade on the others; each
      // painted just after the piece of its pipe it lies on
      if (pipe.flow && !mask && pen.line >= 1) {
        const ST = pipe.lit ? A : PT;
        const total = G.pathLength(route), period = clamp(total / (90 * this.unit), 1.2, 2.6), len = Math.min(total * 0.08, r * 3.5);
        for (const f of [0, 1 / 3, 2 / 3]) {
          const d = total * (((t / period) + f) % 1), a = Math.max(0, d - len / 2), b = Math.min(total, d + len / 2);
          if (b - a < r) continue;
          const slug = Array.from({ length: 6 }, (_, j) => G.pointAlong(route, a + ((b - a) * j) / 5));
          const mid = slug[3]!, streak = k.pathOf(slug.map((q) => k.iso(q, P))), width = clamp(r * G.scaleOf(P) * 0.5, 2, 7);
          let near = own;
          for (let i = own; i < pieces; i++) if (G.len3(G.sub3(runs[i]!.at, mid)) < G.len3(G.sub3(runs[near]!.at, mid))) near = i;
          runs.push({ box: pieceBox({ points: slug, mid }, r), at: mid, draw: (cc) => k.paintLine(cc, streak, ST, { tone: pipe.lit ? 'lit' : 'mid', width }), slugOf: near });
        }
      }
    });
    const solids = runs.filter((x) => x.slugOf === undefined);
    const keys = k.paintKeys([...this.spec.parts.map((p, i) => { const q = this.poseOf(i, t); return boundsOf(cornersOf(p).map((c) => pointIn(q, c))); }), ...solids.map((x) => x.box)], P);
    // (a part that holds others paints after them, as glass; in a silhouette it goes behind everything, as what is
    // seen through it is seen, so their leaders land)
    const held = new Map([...this.holds.keys()].map((i) => [i, this.holding(i, t)] as const));
    const own = keys.slice();
    if (!mask) for (let pass = 0; pass < 3; pass++) held.forEach((inside, i) => { keys[i] = Math.max(keys[i]!, ...inside.map((j) => keys[j]! + 1e-3)); });
    else held.forEach((inside, i) => { if (inside.length || this.spec.parts[i]!.glass) keys[i] = -1e9 + i; });
    // (each part as far as its drawing has gone: a part not yet begun is not on the sheet)
    const pens = this.spec.parts.map((_, i) => (mask ? DRAWN : this.pen(i, t)));
    built.forEach((b, i) => { const d = penned(b.draw, pens[i]!, this.reach[i] ?? 1e3); if (d) L.add(b.centre, d, { group: 4, lift: keys[i]! - k.depthOf(b.centre, P) }); });
    // (a glass part's body goes just before the first thing it holds, or where it would stand when it holds nothing)
    if (!mask) built.forEach((b, i) => { const back = b.back && penned(b.back, pens[i]!, this.reach[i] ?? 1e3); if (back) L.add(b.centre, back, { group: 4, lift: Math.min(own[i]!, ...(held.get(i) ?? []).map((j) => keys[j]!)) - 1e-4 - k.depthOf(b.centre, P) }); });
    const n = this.spec.parts.length, keyOf = new Map(solids.map((x, i) => [x, keys[n + i]!]));
    for (const x of runs) {
      const key = x.slugOf === undefined ? keyOf.get(x)! : keyOf.get(runs[x.slugOf]!)! + 5e-4;
      L.add(x.at, x.draw, { group: 4, lift: key - k.depthOf(x.at, P) });
    }
    if (!mask) this.spec.moves.forEach((move, j) => {
      // (the cue shows while the part is off its rest, or while it spins)
      const t0 = this.times.moves[j]!.t0, kk = this.stroke(j, t);
      if (move.spin ? t <= t0 : kk <= 0.02) return;
      // (a step that stays done lets its cue go a beat after it lands: the next step's cue is the one to read)
      const fade = move.stay ? clamp(1 - (t - t0 - move.dur) / 1.2) : 1;
      if (fade <= 0) return;
      const faded = (draw: Draw): Draw => (cc) => { cc.save(); cc.globalAlpha *= fade; draw(cc); cc.restore(); };
      const indices = move.parts.map((name) => this.spec.parts.findIndex((part) => part.name === name)).filter((i) => i >= 0);
      // (a move's cue is drawn once what it moves is: no arrow over a part still being drawn)
      if (!indices.length || indices.some((i) => pens[i]!.fill < 1)) return;
      const pivot = move.pivot ?? this.spec.parts[indices[0]!]!.at;
      // (where the parts were without this move: a step after another starts from where the other left them)
      const rests = indices.map((i) => ({ i, built: buildPart(this.spec.parts[i]!, this.poseOf(i, t, j), P, T) }));
      const moving = rests.map(({ i, built }) => ({ i, rest: built.centre })).sort((a, b) => G.len3(G.sub3(b.rest, pivot)) - G.len3(G.sub3(a.rest, pivot)))[0]!;
      const i = moving.i, rest = moving.rest, now = this.part(i, t).centre;
      const delta = G.sub3(now, rest), len = G.len3(delta);
      const tone = accentTones(T);
      // (a drawn arrow, its head filled, as an engineering drawing marks travel)
      const arrowHead = (cc: CanvasRenderingContext2D, tip: V, back: V, side: V, size: number) => {
        const pts = [tip, G.add3(back, G.mul3(side, size * 0.5)), G.sub3(back, G.mul3(side, size * 0.5))].map((q) => k.iso(q, P));
        cc.save(); cc.fillStyle = tone.line.lit; cc.beginPath(); cc.moveTo(pts[0]![0], pts[0]![1]); cc.lineTo(pts[1]![0], pts[1]![1]); cc.lineTo(pts[2]![0], pts[2]![1]); cc.closePath(); cc.fill(); cc.restore();
      };
      if (!move.turn && !move.spin && len >= this.unit * 2) {
        // where it came from, as a dashed ghost of the moving parts at rest, and the travel as an arrow from there
        const ghost = rests.slice(0, 4).map((x) => x.built.outline ?? '').join('');
        const dir = G.mul3(delta, 1 / len), ref: V = Math.abs(dir[2]) < 0.85 ? [0, 0, 1] : [0, 1, 0], side = G.unit3(G.cross3(dir, ref)), head = Math.min(Math.max(this.unit * 7, len * 0.16), 34 / G.scaleOf(P));
        const from = G.sub3(now, G.mul3(dir, Math.max(len, this.unit * 28))), back = G.sub3(now, G.mul3(dir, head));
        // (the ghost goes behind every solid, as a hidden line does: what stands in front of it covers it)
        if (ghost) L.add(rest, faded((cc) => k.paintLine(cc, ghost, tone, { tone: 'lit', width: 1.1, dash: [5, 5], alpha: 0.55 })), { group: 3 });
        L.add(now, faded((cc) => {
          k.paintLine(cc, k.segment(from, back, P), tone, { tone: 'lit', width: 2.2, alpha: 0.95 });
          arrowHead(cc, now, back, side, head * 0.9);
        }), { group: 5 });
        return;
      }
      if (!move.spin && !move.turn) return;
      // (a turn leaves its ghost too, the parts dashed where they stood, so a still shows how far a lever or a
      // pendulum has swung, not only which way)
      if (move.turn && !move.spin && Math.abs(move.turn * kk) >= 3) {
        const ghost = rests.slice(0, 4).map((x) => x.built.outline ?? '').join('');
        if (ghost) L.add(rest, faded((cc) => k.paintLine(cc, ghost, tone, { tone: 'lit', width: 1.1, dash: [5, 5], alpha: 0.55 })), { group: 3 });
      }
      // A spinning shaft can turn in place: its centreline has no translation vector, so show the rotation itself.
      const part = this.spec.parts[i]!, axis = AX[move.about ?? (move.spin ? part.axis : this.spec.parts[indices[0]!]!.axis)];
      const box = boundsOf(cornersOf(part)), r = Math.max(this.unit * 8, Math.min(...box.size.filter((_, n) => Math.abs(axis[n]!) < 0.5)) * 0.62);
      const e1: V = Math.abs(axis[0]) < 0.5 ? [1, 0, 0] : [0, 1, 0], e2 = G.unit3(G.cross3(axis, e1));
      const angle = move.spin ? move.spin * Math.PI * 2 * (t - t0) : (move.turn! * Math.PI / 180) * kk, sign = angle < 0 ? -1 : 1, center = move.spin ? part.at : pivot;
      const arc = Array.from({ length: 11 }, (_, n) => {
        const a = angle - sign * 1.25 + sign * 1.25 * n / 10;
        return G.add3(center, G.add3(G.mul3(e1, r * Math.cos(a)), G.mul3(e2, r * Math.sin(a))));
      });
      const tip = arc[arc.length - 1]!, tangent = G.add3(G.mul3(e1, -Math.sin(angle) * sign), G.mul3(e2, Math.cos(angle) * sign)), head = Math.max(this.unit * 5, r * 0.2), side = G.unit3(G.cross3(axis, tangent));
      const back = G.sub3(tip, G.mul3(tangent, Math.min(head, 30 / G.scaleOf(P)))), shaft = arc.slice(0, -1);
      L.add(center, faded((cc) => { k.paintLine(cc, shaft.slice(1).map((q, n) => k.segment(shaft[n]!, q, P)).join('') + k.segment(shaft[shaft.length - 1]!, back, P), tone, { tone: 'lit', width: 2.2, alpha: 0.95 }); arrowHead(cc, tip, back, side, Math.min(head, 30 / G.scaleOf(P)) * 0.9); }), { group: 5 });
    });
    if (!mask) this.spec.pipes.forEach((pipe, j) => { if (pipe.stream && this.pen(j, t, true).line >= 1) this.paintStream(L, j, t, A); });
    // apart: a faint chain line along the explode axis through the rig, and each travelling group's path
    if (this.spec.apart && this.times.apart !== null && t > this.times.apart && !mask) {
      const A = AX[this.spec.apart.axis], m = this.bounds.mid, far = Math.max(...[...this.outs.values()].map((v) => G.dot3(v, A)), 0);
      const lo = G.add3(m, G.mul3(A, -G.dot3(this.bounds.size, A) * 0.6)), hi = G.add3(m, G.mul3(A, G.dot3(this.bounds.size, A) * 0.6 + far));
      const sh = Math.max(...[...this.outs.keys()].map((g) => this.share(g, t)));
      L.add(m, (cc) => k.paintLine(cc, k.segment(lo, hi, P), T, { tone: 'faint', width: 1.1, dash: [22, 7, 4, 7], alpha: clamp(sh) }), { group: 2 });
    }
    L.paint(c);
  }

  /**
   * A stream at t: beads of what travels (an ion, a bubble, a photon, a packet) running its route from its first part
   * to its second, evenly spaced and looping, each with a chevron pointing the way it goes; the route itself a faint
   * dotted guide, so a still shows where they come from and where they are going.
   */
  private paintStream(L: k.IsoList, j: number, t: number, A: k.IsoTones) {
    const P = this.P, route = this.route(j, t), total = G.pathLength(route), r = Math.min(this.pipeR(this.spec.pipes[j]!) * 0.9, this.unit * 2.6);
    if (total < r * 4) return;
    const n = clamp(Math.round(total / (r * 9)), 3, 7), period = clamp(total / (70 * this.unit), 1.4, 3.2);
    L.add(G.pointAlong(route, total / 2), (cc) => k.paintLine(cc, route.slice(1).map((q, i) => k.segment(route[i]!, q, P)).join(''), A, { tone: 'lit', width: 2, dash: [2, 6], alpha: 0.9 }), { group: 4, lift: -1e3 });
    for (let i = 0; i < n; i++) {
      const d = total * (((t / period) + i / n) % 1), at = G.pointAlong(route, d), ahead = G.pointAlong(route, Math.min(total, d + r * 2.6));
      const S = G.sphereOf(at, r, P), dir = G.sub3(ahead, at), len = G.len3(dir);
      // (it fades in leaving its part and out arriving, so no bead pops)
      const alpha = clamp(Math.min(d, total - d) / (r * 3));
      L.add(at, (cc) => {
        cc.save(); cc.globalAlpha *= alpha;
        solid(cc, S, A, { lit: true, crease: 'none' });
        if (len > 1e-6) {
          const u = G.mul3(dir, 1 / len), tip = G.add3(at, G.mul3(u, r * 2.4)), back = G.add3(at, G.mul3(u, r * 1.5));
          const side = G.unit3(G.cross3(u, Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
          k.paintLine(cc, k.segment(G.add3(back, G.mul3(side, r * 0.8)), tip, P) + k.segment(tip, G.sub3(back, G.mul3(side, r * 0.8)), P), A, { tone: 'lit', width: 1.8 });
        }
        cc.restore();
      }, { group: 4 });
    }
  }

  /** A part's centre on screen at t (no camera). */
  anchor(name: string, t: number): k.Flat | null {
    const i = this.spec.parts.findIndex((p) => p.name === name);
    if (i < 0) return null;
    return k.iso(this.part(i, t).centre, this.P);
  }

  /**
   * Where each named part's label leader lands at t (no camera), for a label on either side: on what of the part is
   * seen, the rig painted as silhouettes (every other part and pipe in front of it hides it), a little in from that
   * face's outline toward the label (`left` the spots toward the left, `right` toward the right); null for a part
   * wholly hidden. Kept while the rig holds its pose.
   */
  spots(names: string[], t: number): { left: (k.Flat | null)[]; right: (k.Flat | null)[] } {
    const idx = names.slice(0, MASK.length).map((n) => this.spec.parts.findIndex((p) => p.name === n));
    const key = `${this.spec.parts.map((_, i) => poseKey(this.poseOf(i, t))).join(';')}|${names.join(',')}`;
    if (this.spotCache?.key === key) return this.spotCache.spots;
    const [x0, y0, x1, y1] = this.screenBox(t, false), pad = 8, s = Math.min(1, 480 / Math.max(x1 - x0, y1 - y0, 1));
    const W = Math.ceil((x1 - x0 + 2 * pad) * s), H = Math.ceil((y1 - y0 + 2 * pad) * s);
    const cv = (this.maskCanvas ??= document.createElement('canvas'));
    cv.width = W; cv.height = H;
    const c = cv.getContext('2d', { willReadFrequently: true })!;
    c.setTransform(s, 0, 0, s, (pad - x0) * s, (pad - y0) * s);
    this.paint(c, t, new Map(idx.flatMap((i, j) => (i < 0 ? [] : [[i, MASK[j]!] as const]))));
    const px = c.getImageData(0, 0, W, H).data;
    const side = (sd: -1 | 1) => idx.map((i, j) => {
      const at = i < 0 ? null : visibleSpot(px, W, H, MASK[j]!, sd, 10 * s);
      return at ? ([at[0] / s + x0 - pad, at[1] / s + y0 - pad] as k.Flat) : null;
    });
    const spots = { left: side(-1), right: side(1) };
    this.spotCache = { key, spots };
    return spots;
  }

  /** The screen box ([x0, y0, x1, y1], no camera) of every part (and the plate) in a pose: rest, apart or at t; `stage` false leaves out the floor slabs too. */
  screenBox(pose: 'rest' | 'apart' | number, includeBase = true, stage = true): [number, number, number, number] {
    const parts = this.spec.parts.filter((_, i) => stage || !this.stage.has(i)), pts: V[] = pose === 'rest' ? [...parts.flatMap(cornersOf), ...this.motionPoints()] : [];
    if (pose !== 'rest') this.spec.parts.forEach((p, i) => {
      if (!stage && this.stage.has(i)) return;
      const by = this.outs.get(p.group) ?? [0, 0, 0], q: Pose = typeof pose === 'number' ? this.poseOf(i, pose) : { ...REST, ops: [{ by }], by };
      for (const c of cornersOf(p)) pts.push(pointIn(q, c));
    });
    if (pose !== 'rest') for (const q of this.pipePoints(pose === 'apart' ? this.apartFrameTime() : pose)) pts.push(q);
    const f = pts.map((q) => k.iso(q, this.P));
    return k.extent(f);
  }

  /** Whether the rig comes apart, and the parts that are labelled, in the parts' order. */
  /** The labelled parts named on screen: at most six (the lit one first in the choosing), in the parts' order. */
  get labelled() {
    // (one part per name, the lit one if any: labels are keyed by their text, so a second part of the same name would
    // draw its leader to the first)
    const by = new Map<string, RigPart>();
    for (const p of this.spec.parts) if (p.label && (!by.has(p.label) || (p.lit && !by.get(p.label)!.lit))) by.set(p.label, p);
    const all = this.spec.parts.filter((p) => p.label && by.get(p.label) === p), keep = new Set([...all.filter((p) => p.lit), ...all].slice(0, LABELS));
    return all.filter((p) => keep.has(p));
  }
}

// ---- framing and labels (the scenes' shared film logic) ----

/** The most labels a frame carries (more crowd into run-on columns over the machine), and their size. */
export const LABELS = 6;
const LABEL_SIZE = 54;
/** A label of two words or more broken at the space nearest its middle (a tall frame only: its side columns are narrow), with the wider line's width. */
const twoLines = (text: string): { lines?: [string, string]; w2?: number } => {
  const at = [...text.matchAll(/ /g)].map((m) => m.index!).sort((a, b) => Math.abs(a - text.length / 2) - Math.abs(b - text.length / 2))[0];
  if (W > H || at === undefined) return {};
  const lines: [string, string] = [text.slice(0, at), text.slice(at + 1)];
  return { lines, w2: Math.max(...lines.map((s) => cornerWidth(s, LABEL_SIZE, 0, NOTE))) };
};
/** A label at most 18 characters, cut at a word when it can be. */
const shortLabel = (s: string) => { const t = s.trim(); if (t.length <= 18) return t; const cut = t.slice(0, 19).lastIndexOf(' '); return (cut > 8 ? t.slice(0, cut) : t.slice(0, 18)).trim(); };

/** The zoom and centre (Cam2D key x, y, z) that frame a screen box into `into`, the box held whole in it (at most `max`). */
export function frameBox([x0, y0, x1, y1]: [number, number, number, number], [rx, ry, rw, rh]: [number, number, number, number], o: { max?: number } = {}) {
  const z = Math.min(rw / Math.max(1, x1 - x0), rh / Math.max(1, y1 - y0), o.max ?? 2.2);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, tx = rx + rw / 2, ty = ry + rh / 2;
  return { x: cx - (tx - W / 2) / z, y: cy - (ty - H / 2) / z, z };
}

/** Labels placed, with the point each was placed for (its spot, or its part's middle): see relabel. */
export type Placed = { at: Map<string, k.Flat>; rows: ReturnType<typeof placeLabels> };

/**
 * The labels placed again only where a part moved: a label whose point (`mark`, else its spot) stays within 96 px of
 * where it was placed keeps its place, and only the others are placed around them. A whole layout re-placed as one
 * part slides would jump every still label, and a frame's shutter across that jump averages into a faded second set.
 */
export function relabel(placed: Placed | null, list: (LabelAt & { w: number; atLeft?: k.Flat; atRight?: k.Flat; mark?: k.Flat })[], cover: () => (x0: number, y0: number, x1: number, y1: number) => number, area: [number, number, number, number], h: number, solid?: () => (x0: number, y0: number, x1: number, y1: number) => number): Placed {
  const mark = (l: (typeof list)[number]) => l.mark ?? l.at;
  const still = (l: (typeof list)[number]) => { const was = placed?.at.get(l.text); return !!was && Math.hypot(mark(l)[0] - was[0], mark(l)[1] - was[1]) <= 96; };
  if (placed && placed.at.size === list.length && list.every(still)) return placed;
  const keep = placed ? placed.rows.filter((r) => list.some((l) => l.text === r.text && still(l))) : [];
  return { at: new Map(list.map((l) => [l.text, still(l) ? placed!.at.get(l.text)! : mark(l)])), rows: placeLabels(list, cover(), area, { h, keep, solid: solid?.() }) };
}

/** A label row: its text, the screen point its leader ends on, its side, whether it is lit. */
export interface LabelAt { text: string; at: k.Flat; lit: boolean; side: 'left' | 'right' }

/**
 * Where each label stands (its text's baseline point and alignment): in the card's free space on its own side of its
 * part, as near its spot as it fits, so its leader is short and runs over as little of the drawing as it can. `cover`
 * says how many 4 px cells of a screen box are drawn on (RigShot.busy: a plain face or the card is free); `area` is the card's free type area
 * [x0, y0, x1, y1]. A label goes where nothing is drawn under it (its own side a little preferred), else where the
 * least is; never where `solid` (RigShot's silhouette of the subject) says the drawing stands, and half a line clear of
 * another label. The lit label is placed first, then those below the area (the farthest first), then from the top down; no
 * two boxes overlap and no two leaders cross. A name is left out, said by name, when no box off the subject is free for it.
 */
export function placeLabels(list: (LabelAt & { w: number; atLeft?: k.Flat; atRight?: k.Flat; lines?: [string, string]; w2?: number })[], cover: (x0: number, y0: number, x1: number, y1: number) => number, area: [number, number, number, number], o: { h: number; keep?: { text: string; x: number; y: number; align: 'left' | 'right'; lit: boolean; two?: [string, string] }[]; solid?: (x0: number, y0: number, x1: number, y1: number) => number }) {
  const h = o.h, gap = Math.max(10, h * 0.5), boxes: [number, number, number, number][] = [], leaders: [k.Flat, k.Flat][] = [], out: { text: string; x: number; y: number; align: 'left' | 'right'; at: k.Flat; lit: boolean; two?: [string, string] }[] = [];
  // (rows kept from before stand first, their leaders re-aimed at their spots now; the rest are placed around them)
  const kept = new Set<string>(), cross = segCross;
  for (const r of o.keep ?? []) {
    const l = list.find((x) => x.text === r.text);
    if (!l) continue;
    const at = (r.align === 'right' ? l.atLeft : l.atRight) ?? l.at, end: k.Flat = [r.align === 'right' ? r.x + 12 : r.x - 12, r.y - h * 0.3];
    // (a kept row whose leader, re-aimed at its part's spot now, would cross one kept before it is placed again)
    if (leaders.some(([a, b]) => cross(a, b, end, at))) continue;
    const kw = r.two && l.w2 ? l.w2 : l.w;
    boxes.push([r.align === 'right' ? r.x - kw - 8 : r.x - 8, r.y - h * 0.82, r.align === 'right' ? r.x + 8 : r.x + kw + 8, r.y + h * (r.two ? 1.4 : 0.28)]);
    leaders.push([end, at]);
    out.push({ text: r.text, x: r.x, y: r.y, align: r.align, at, lit: r.lit, ...(r.two ? { two: r.two } : {}) });
    kept.add(r.text);
  }
  // (how much drawing a leader runs over, sampled every 8 px, leaving out its last 26 px: it must land on its part)
  const over = (a: k.Flat, b: k.Flat) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor(Math.max(0, len - 26) / 8);
    let hit = 0;
    for (let i = 0; i <= n; i++) { const f = (i * 8) / Math.max(len, 1e-6), x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f; if (cover(x - 2, y - 2, x + 2, y + 2) > 0) hit++; }
    return hit * 8;
  };
  // (a part below the type area is reached from above it, on the longest leaders: the farthest is placed first, before
  // the labels that would block its way up)
  const low = (i: number) => Math.max(0, list[i]!.at[1] - area[3]);
  const order = list.map((_, i) => i).sort((i, j) => Number(list[j]!.lit) - Number(list[i]!.lit) || low(j) - low(i) || list[i]!.at[1] - list[j]!.at[1]);
  for (const i of order) {
    const l = list[i]!;
    if (kept.has(l.text)) continue;
    type Spot = { cost: number; x: number; y: number; align: 'left' | 'right'; end: k.Flat; at: k.Flat; len: number; ran: number; lw: number; two: boolean };
    let best = null as Spot | null;
    // (a name of two words that has no place on one line may break at its middle space onto two, its leader at the first)
    for (const pass of [0, 1]) for (const two of l.lines && l.w2 ? [false, true] : [false]) {
      const lw = two ? l.w2! : l.w;
      if (best) continue;
      for (let y = area[1] + h; y <= area[3] - (two ? h * 1.12 : 0); y += 12) for (let x0 = area[0] + 8; x0 + lw + 8 <= area[2]; x0 += 16) {
        // (the label left of its spot reads into it from the left, and lands on the part's left; right likewise)
        const side: 'left' | 'right' = x0 + lw / 2 < l.at[0] ? 'left' : 'right', at = (side === 'left' ? l.atLeft : l.atRight) ?? l.at;
        const end: k.Flat = [side === 'left' ? x0 + lw + 12 : x0 - 12, y - h * 0.3];
        if (Math.hypot(at[0] - end[0], at[1] - end[1]) < 18) continue;
        const box: [number, number, number, number] = [x0 - 8, y - h * 0.82, x0 + lw + 8, y + h * (two ? 1.4 : 0.28)];
        // (air between labels: half a line, so two names never read as one stack)
        if (boxes.some((b) => b[0] < box[2] + gap && box[0] < b[2] + gap && b[1] < box[3] + gap && box[1] < b[3] + gap)) continue;
        if (o.solid && o.solid(...box) > 0) continue;
        if (leaders.some(([a, b]) => cross(a, b, end, at)) || [...boxes, box].some((b) => cross(end, at, [b[0], b[1]], [b[2], b[3]]) || cross(end, at, [b[0], b[3]], [b[2], b[1]]))) continue;
        const covered = cover(...box);
        if (pass === 0 && covered > 0) continue;
        const len = Math.hypot(at[0] - end[0], at[1] - end[1]);
        const ran = over(end, at), cost = len + 4 * ran + 0.4 * Math.abs(end[1] - at[1]) + covered * 40 + (side === l.side ? 0 : 60);
        if (!best || cost < best.cost) best = { cost, x: side === 'left' ? x0 + lw : x0, y, align: side === 'left' ? 'right' : 'left', end, at, len, ran, lw, two };
      }
    }
    // (a name with no place off the subject is left out, said by name: a label never sits on the drawing)
    if (!best) { console.warn(`labels: '${l.text}' has no place clear of the drawing and is left out`); continue; }
    boxes.push([best.align === 'right' ? best.x - best.lw - 8 : best.x - 8, best.y - h * 0.82, best.align === 'right' ? best.x + 8 : best.x + best.lw + 8, best.y + h * (best.two ? 1.4 : 0.28)]);
    leaders.push([best.end, best.at]);
    out.push({ text: l.text, x: best.x, y: best.y, align: best.align, at: best.at, lit: l.lit, ...(best.two ? { two: l.lines! } : {}) });
  }
  return out;
}

/** Whether segments a-b and c-d cross (touching ends do not). */
function segCross(a: k.Flat, b: k.Flat, c: k.Flat, d: k.Flat) {
  const o1 = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), o2 = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
  const o3 = (d[0] - c[0]) * (a[1] - c[1]) - (d[1] - c[1]) * (a[0] - c[0]), o4 = (d[0] - c[0]) * (b[1] - c[1]) - (d[1] - c[1]) * (b[0] - c[0]);
  return o1 * o2 < 0 && o3 * o4 < 0;
}

/** A placed label's leader start: beside its text, on the side facing its part (`h` the type's size). @internal */
export const leaderEnd = (r: { x: number; y: number; align: 'left' | 'right' }, h: number): k.Flat => [r.x + (r.align === 'right' ? 12 : -12), r.y - h * 0.3];

/**
 * The placed rows as drawn at a frame, each with its leader's end `to` on its own part's spot now (`atLeft` for a
 * label left of its part, else `atRight`). Between the poses labels are placed at, only the leaders follow their parts,
 * so two can come to cross: then the labels trade places, the placed places dealt out again as crosses fewest leaders,
 * then moves fewest labels, then runs the shortest leaders (a frame with no cross keeps every label where it was
 * placed). It reads only this frame's points, so a frame always draws the same.
 * @internal
 */
export function untangle<R extends { x: number; y: number; align: 'left' | 'right'; atLeft: k.Flat; atRight: k.Flat }>(rows: R[], h: number): (R & { to: k.Flat })[] {
  const deal = (perm: number[]) => rows.map((r, i) => { const s = rows[perm[i]!]!; return { ...r, x: s.x, y: s.y, align: s.align, to: s.align === 'right' ? r.atLeft : r.atRight }; });
  const score = (perm: number[]) => {
    const out = deal(perm), ends = out.map((r) => leaderEnd(r, h));
    let crossings = 0, length = 0;
    out.forEach((r, i) => { length += Math.hypot(r.to[0] - ends[i]![0], r.to[1] - ends[i]![1]); for (let j = i + 1; j < out.length; j++) if (segCross(ends[i]!, r.to, ends[j]!, out[j]!.to)) crossings++; });
    return [crossings, perm.filter((p, i) => p !== i).length, length] as const;
  };
  const id = rows.map((_, i) => i);
  if (score(id)[0] === 0) return deal(id);
  // (every way to deal the places, at most 720 for LABELS = 6, only on a frame whose leaders would cross)
  let best = id, most = score(id);
  const walk = (perm: number[], left: number[]) => {
    if (!left.length) { const s = score(perm); if (s[0] < most[0] || (s[0] === most[0] && (s[1] < most[1] || (s[1] === most[1] && s[2] < most[2])))) { best = perm; most = s; } return; }
    for (const p of left) walk([...perm, p], left.filter((q) => q !== p));
  };
  walk([], id);
  return deal(best);
}

/** The motion log's line for a rig's working: each move over its time. */
function logRig(rig: IsoRig) {
  rig.spec.moves.forEach((m, j) => logEnter(m.parts[0]!, 'move', rig.times.moves[j]!.t0, rig.times.moves[j]!.t0 + m.dur, { via: 'rig' }));
}

// ---- the rig as a shot ----

/** The drawing's room on the frame: x0 y0 x1 y1, inside the sheet's border, run nearly to the frame's edges. */
const CARD: [number, number, number, number] = [24, 24, W - 24, H - 24];
/** The sheet's rows of corner type (its title; its hint and readout, the readout on a third row when both do not fit one): baselines, from the safe area's top. */
export const ROWS = [0, 66, 126].map((d) => SAFE.top + 52 + d);
/** Where the corner type and the labels run across the sheet: close to its edges on 9:16 (Instagram's bands are top and foot), else the safe area's. */
// (inside where a viewer reads on 9:16: x 90..930, clear of the apps' buttons)
const TYPE_X: [number, number] = REEL ? [90, 930] : [SAFE.left, SAFE.right];
/** @internal */
export const LABEL_X: [number, number] = REEL ? [90, 930] : [SAFE.left, SAFE.right];

/** A sheet's corner line or label as written, in the film's label face (`fam`: the mono for a readout): typed on from t0 at 12 ms a character, marked for the legibility check once up. @internal */
export function cornerText(c: CanvasRenderingContext2D, text: string, x: number, y: number, t: number, t0: number, o: { size?: number; color: string; align?: 'left' | 'right'; track?: number; fam?: string }) {
  if (t < t0 || !text) return null;
  const size = o.size ?? 32, fam = o.fam ?? TYPE.label, track = o.track ?? 0;
  const n = Math.min(text.length, Math.floor((t - t0) / 0.012)), shown = text.slice(0, n).replace(/[\uD800-\uDBFF]$/, '');
  const wOf = (x: string) => [...x].reduce((a, ch) => a + layout(ch, fam, size).width + track * size, 0);
  const w = wOf(text), x0 = o.align === 'right' ? x - w : x;
  c.save();
  c.font = font(fam, size); c.textBaseline = 'alphabetic'; c.textAlign = 'left'; c.fillStyle = o.color;
  let cx = x0;
  for (const ch of shown) { c.fillText(ch, cx, y); cx += layout(ch, fam, size).width + track * size; }
  c.restore();
  if (n >= text.length) markCanvas(c, { text, box: [x0, y - size * 0.74, x0 + w, y], color: [1, 3, 5].map((i) => parseInt(o.color.slice(i, i + 2), 16) / 255) as [number, number, number], family: fam, kind: 'label' });
  return [x0, y - size * 0.74, x0 + w, y] as [number, number, number, number];
}
/** A corner line's width at a size and tracking. @internal */
export const cornerWidth = (text: string, size: number, track = 0, fam = TYPE.label) => [...text].reduce((a, ch) => a + layout(ch, fam, size).width + track * size, 0);
// (700: at 40 px a 400 mono breaks up on a phone)
const MONO = F.mono(700);
/** The drawing's title: the film's sans, bold (a thin face that small breaks up on a phone). */
const TITLE = F.sans(100, 800);
/** Its hint, a step lighter. */
const HINT = F.sans(100, 500);
/** Its notes and figures (a 400 face at 40 px breaks up on a phone). */
const NOTE = F.sans(100, 600);

type SheetType = { T: SheetTones; title?: string; hint?: string; readout?: string; lit?: boolean; t0?: number };

/** The sheet's corner type as sheetType sets it: each line's text, baseline point, size, tracking, face, colour, alignment and start. */
function typeLines(o: SheetType) {
  const [L, R] = TYPE_X, t0 = o.t0 ?? 0, muted = mix(o.T.ink, o.T.ground, 0.3);
  type Line = { text: string; x: number; y: number; size: number; track: number; fam?: string; color: string; align: 'left' | 'right'; t0: number };
  const out: Line[] = [];
  const row = readoutRow(o);
  if (o.title) { const fam = TITLE, room = R - L - (o.readout && row === 0 ? cornerWidth(o.readout, RS, 0.04, MONO) + 50 : 0), full = cornerWidth(o.title, TS, 0, fam); out.push({ text: o.title, x: L, y: ROWS[0]!, size: full > room ? Math.max(28, (TS * room) / full) : TS, track: 0, fam, color: o.T.ink, align: 'left', t0 }); }
  if (o.hint) { const room = R - L - (o.readout && row === 1 ? cornerWidth(o.readout, RS, 0.04, MONO) + 50 : 0), full = cornerWidth(o.hint, HS, 0, HINT); out.push({ text: o.hint, x: L, y: ROWS[1]!, size: full > room ? Math.max(30, (HS * room) / full) : HS, track: 0, fam: HINT, color: muted, align: 'left', t0: t0 + 0.3 }); }
  if (o.readout) out.push({ text: o.readout, x: R, y: ROWS[row]!, size: RS, track: 0.04, fam: MONO, color: o.lit ? o.T.accentLine : o.T.ink, align: 'right', t0: t0 + 0.4 });
  return out;
}

/** The screen boxes of the sheet's corner type (as sheetType sets it): what a picture rising over the sheet's top keeps clear of. */
export const typeBoxes = (o: SheetType) => typeLines(o).map((l) => { const w = cornerWidth(l.text, l.size, l.track, l.fam), x0 = l.align === 'right' ? l.x - w : l.x; return [x0, l.y - l.size * 0.82, x0 + w, l.y + l.size * 0.28] as [number, number, number, number]; });

/** The sheet's corner type, in its ink: `title` on the first row, `hint` (muted) and `readout` (in the mono: a measure, in the accent once `lit`) on the second. */
export function sheetType(c: CanvasRenderingContext2D, t: number, o: SheetType) {
  for (const l of typeLines(o)) cornerText(c, l.text, l.x, l.y, t, l.t0, { size: l.size, color: l.color, align: l.align, track: l.track, fam: l.fam });
}

/** The corner type's sizes (px at 1080 wide): the title, the hint, the readout. */
const TS = 62, HS = 52, RS = 44;
/** The row the readout takes: beside the title where both fit, else beside the hint (shrunk to no less than 46 px), else its own third row. */
function readoutRow(o: { title?: string | undefined; hint?: string | undefined; readout?: string | undefined }) {
  if (!o.readout) return 1;
  const room = TYPE_X[1] - TYPE_X[0] - cornerWidth(o.readout, RS, 0.04, MONO) - 50;
  if (!o.title || cornerWidth(o.title, TS, 0, TITLE) <= room) return 0;
  return !o.hint || cornerWidth(o.hint, HS, 0, HINT) * (46 / HS) <= room ? 1 : 2;
}
/** How many rows of corner type the sheet takes: two, or three when the readout fits beside neither the title nor the hint. @internal */
export function typeRows(o: { title?: string | undefined; hint?: string | undefined; readout?: string | undefined }) {
  return readoutRow(o) === 2 ? 3 : 2;
}

/** A seeded random stream (the sheet's marks are the same every frame and every run). */
const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
/** A hex colour at alpha a, as rgba(). */
const alphaOf = (hex: string, a: number) => { const n = parseInt(hex.slice(1, 7), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };
const tooth = new WeakMap<CanvasRenderingContext2D, CanvasPattern>();

/**
 * The sheet under the drawing, fixed on the frame (the camera moves the drawing on it, never the sheet): drafting
 * vellum (pale plotter film, its grain, a double border with zone ticks), a cyanotype (uneven Prussian blue paler where
 * the light stood, its grain, the grid it was set out on, one fold, its border) or a slate (its grain and the soft
 * clouds of chalk wiped off it before). Nothing on a layer over other pictures (gl.ts GROUND).
 */
export function paintSheet(c: CanvasRenderingContext2D, T: SheetTones) {
  if (GROUND.none) return;
  if (T.sheet === 'vellum') {
    // (the plotter paper's mottle laid under a wash of the film's own tone: drafting film is even)
    c.save();
    c.fillStyle = paper(c, 'card', T.ground); c.fillRect(-2000, -2000, W + 4000, H + 4000);
    c.fillStyle = alphaOf(T.ground, 0.55); c.fillRect(0, 0, W, H);
    // its border, ruled twice, the zones ticked along it as a drawing sheet is divided
    const m = 22, ink = (a: number) => alphaOf(T.ink, a);
    c.strokeStyle = ink(0.55); c.lineWidth = 2.5; c.strokeRect(m, m, W - 2 * m, H - 2 * m);
    c.lineWidth = 1.2; c.strokeRect(m + 8, m + 8, W - 2 * m - 16, H - 2 * m - 16);
    c.lineWidth = 2; c.beginPath();
    for (let i = 1; i < 6; i++) { const zx = m + ((W - 2 * m) * i) / 6; c.moveTo(zx, m); c.lineTo(zx, m + 8); c.moveTo(zx, H - m); c.lineTo(zx, H - m - 8); }
    for (let i = 1; i < 10; i++) { const zy = m + ((H - 2 * m) * i) / 10; c.moveTo(m, zy); c.lineTo(m + 8, zy); c.moveTo(W - m, zy); c.lineTo(W - m - 8, zy); }
    c.stroke(); c.restore();
    return;
  }
  if (T.sheet === 'blueprint') return blueprintGround(c, { tint: 'blueprint', grid: 48, fold: 0.64, margin: 22 });
  c.save();
  c.fillStyle = paper(c, 'card', T.ground); c.fillRect(-2000, -2000, W + 4000, H + 4000);
  const rnd = seeded(11);
  for (let i = 0; i < 11; i++) {
    const x = rnd() * W, y = rnd() * H, r = 160 + rnd() * 420, g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, alphaOf(T.ink, 0.035 + rnd() * 0.05)); g.addColorStop(1, alphaOf(T.ink, 0));
    c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  c.restore();
}

/**
 * Chalk's break on slate, over what is drawn: the board's tooth in its own colour, specks the chalk skipped, so a
 * line reads as dragged chalk rather than a vector stroke. Nothing on vellum or a cyanotype, or over other pictures.
 */
export function sheetTooth(c: CanvasRenderingContext2D, T: SheetTones) {
  if (T.sheet !== 'slate' || GROUND.none) return;
  let pat = tooth.get(c);
  if (!pat) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 160;
    const g = cv.getContext('2d')!, rnd = seeded(5);
    for (let i = 0; i < 2600; i++) { g.fillStyle = alphaOf(T.ground, 0.35 + rnd() * 0.6); const s = 0.8 + rnd() * 1.8; g.fillRect(rnd() * 160, rnd() * 160, s, s * (0.5 + rnd())); }
    pat = c.createPattern(cv, 'repeat')!;
    tooth.set(c, pat);
  }
  c.save(); c.fillStyle = pat; c.fillRect(0, 0, W, H); c.restore();
}

/** A polyline's first k (0..1) of its length. */
function partOf(pts: k.Flat[], f: number): k.Flat[] {
  const lens = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i]![0], q[1] - pts[i]![1])), total = lens.reduce((a, b) => a + b, 0);
  let left = total * clamp(f);
  const out: k.Flat[] = [pts[0]!];
  for (let i = 0; i < lens.length; i++) {
    const a = pts[i]!, b = pts[i + 1]!, l = lens[i]!;
    if (left >= l) { out.push(b); left -= l; continue; }
    if (l > 0) out.push([a[0] + ((b[0] - a[0]) * left) / l, a[1] + ((b[1] - a[1]) * left) / l]);
    break;
  }
  return out;
}

/** A drafting arrowhead at `tip` pointing away from `from`: slender (3:1), filled. */
function arrowhead(c: CanvasRenderingContext2D, tip: k.Flat, from: k.Flat, size: number) {
  const dx = tip[0] - from[0], dy = tip[1] - from[1], d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
  c.beginPath(); c.moveTo(tip[0], tip[1]);
  c.lineTo(tip[0] - ux * size - uy * size / 3.2, tip[1] - uy * size + ux * size / 3.2);
  c.lineTo(tip[0] - ux * size + uy * size / 3.2, tip[1] - uy * size - ux * size / 3.2);
  c.closePath(); c.fill();
}

/**
 * A rig as a shot, drawn on its sheet: fitted from `top` to `bottom` (the safe area's foot), a camera that frames it
 * assembled, widens to follow it apart and back, and leans toward the part `focus` names at its time; `build` makes it
 * draw itself from its t0 over its dur (IsoRig.drawOn); `dims` sets its overall height as a draughtsman dimensions an
 * isometric once it is drawn; its labelled parts named on leaders (`labels`), each drawn out from its own part.
 */
export class RigShot {
  readonly rig: IsoRig;
  readonly cam: Cam2D;
  readonly P: k.Projection;
  readonly T: SheetTones;
  /** When the drawing is down (its build's end; the start when it is drawn whole). */
  readonly drawn: number;
  private top: number;
  /** The labels' room's top: under the sheet's type. */
  private labelTop: number;
  private dimAt: number | null;
  /** When the dimension gives way (to the labels: they share the sheet's margins), or never. */
  dimUntil: number | null = null;
  /** The labels' places at each pose they are placed for (labels): when they come, when each move ends, when it has come apart and closed. */
  private layouts = new Map<number, Placed>();

  constructor(spec: RigSpec, o: { when: (word: string, share: number) => number; start: number; top: number; bottom: number; sheet: Sheet; azimuth?: number; focus?: { part: string; t: number } | null; lockApartFrame?: boolean; fill?: number; maxZoom?: number; build?: { t0: number; dur: number } | null; dims?: boolean; left?: number; labelTop?: number; labelBottom?: number }) {
    this.top = o.top;
    this.labelTop = o.labelTop ?? o.top;
    const rig = (this.rig = new IsoRig(spec, { when: o.when }));
    // (the figure fills most of the sheet under its type, with air round it for its labels; the tall frame's room under
    // its type is about as wide as it is high, so the machine takes nearly all of the room's height and most of its
    // width, the sides left for its labels)
    const fill = clamp(o.fill ?? 0.98, 0.4, 1), wide = Math.min(REEL ? 0.86 : 0.94, fill), h = o.bottom - o.top, x0 = Math.max(W <= H ? SAFE.left : CARD[0] + 40, o.left ?? 0), card: [number, number, number, number] = [x0, o.top, CARD[2] - 40 - x0, h];
    // (on a tall frame the drawing stands left of a column its labels read in, as wide as its longest name, where that
    // costs the drawing little of its size: the frame is too narrow for a name either side of a tall subject that fills
    // it; a wide subject keeps the full width, its names above and below it)
    const names = spec.parts.filter((p) => p.label).map((p) => Math.min(cornerWidth(p.label, LABEL_SIZE, 0, NOTE), twoLines(p.label).w2 ?? Infinity));
    const region = (col: number): [number, number, number, number] => { const room = card[2] - col, across = col ? 0.97 : wide; return [card[0] + (room * (1 - across)) / 2, card[1] + (card[3] * (1 - fill)) / 2, room * across, card[3] * fill]; };
    // (seen from about the asked azimuth, which turns the face that carries the mechanism to the viewer, turned up to
    // 10 degrees where that stands a wide machine taller in the tall frame, and from 30-60 degrees up: a low, wide
    // assembly from higher up; the asked azimuth and the lowest view a little preferred)
    // (a stack come apart along its height on a tall frame is seen from higher up, up to 60 degrees: its height
    // foreshortens, so its parts stand larger across the frame)
    const restPts = rig.points('rest', false), asked = o.azimuth ?? 45, judged = W <= H && rig.times.apart !== null ? rig.points('apart', false) : restPts;
    const best = (box: [number, number, number, number]) => {
      let azimuth = asked, elevation = 30, size = -1;
      for (const a of [-10, -5, 0, 5, 10].map((d) => clamp(asked + d, 30, 60))) for (const e of [30, 35, 40, 45, 50, 55, 60]) {
        const [x0, y0, x1, y1] = k.extent(judged.map((p) => k.iso(p, { origin: [0, 0], scale: 1, azimuth: a, elevation: e })));
        const s = Math.min(box[2] / Math.max(x1 - x0, 1e-6), box[3] / Math.max(y1 - y0, 1e-6)) * (1 - (judged === restPts ? 0.006 * (e - 30) : 0) - 0.008 * Math.abs(a - asked));
        if (s > size) { size = s; azimuth = a; elevation = e; }
      }
      return { size, azimuth, elevation, box };
    };
    const open = best(region(0)), col = W <= H && names.length ? Math.min(400, Math.max(...names) + 60) : 0, side = col ? best(region(col)) : open;
    const { azimuth, elevation, box: all } = side.size >= 0.88 * open.size ? side : open;
    this.P = k.fitInto(restPts, all, { azimuth, elevation, pad: 0 });
    this.T = sheetTones(o.sheet);
    rig.build(this.P, this.T);
    this.drawn = o.build ? rig.drawOn(o.build.t0, o.build.dur) : o.start;
    this.dimAt = o.dims === false ? null : this.drawn + 0.1;
    const view = (box: [number, number, number, number]) => {
      const reg: [number, number, number, number] = [all[0], o.top + (o.bottom - o.top) * (1 - fill) / 2, all[2], (o.bottom - o.top) * fill], max = o.maxZoom ?? 2.2;
      const z = Math.min(reg[2] / Math.max(1, box[2] - box[0]), reg[3] / Math.max(1, box[3] - box[1]), max), spare = Math.max(0, reg[3] - (box[3] - box[1]) * z);
      return frameBox(box, [reg[0], reg[1] + spare / 3, reg[2], reg[3] - spare], { max });
    };
    const shot = (sc: number) => {
    const scaled = (f: { x: number; y: number; z: number }) => ({ ...f, z: f.z * sc });
    const apartView = rig.times.apart !== null ? scaled(view(rig.screenBox('apart', false, false))) : null;
    const rest = o.lockApartFrame && apartView ? apartView : scaled(view(rig.screenBox('rest', false, false)));
    const keys: CamKey[] = [{ t: o.start, ...rest }];
    const add = (t: number, f: { x: number; y: number; z: number }, move: number) => keys.push({ t, ...f, move, ease: 'smooth' });
    // (the camera widens with the parts as they leave, so none flies off the sheet mid-move)
    if (apartView && rig.times.apart !== null) add(rig.times.apart + 0.8, apartView, 1.1);
    if (rig.times.close !== null) add(rig.times.close + 1.1, rest, DUR.camera);
    if (o.focus) {
      const a = rig.anchor(o.focus.part, o.focus.t + 0.9);
      const before = [...keys].filter((x) => x.t <= o.focus!.t + 0.9).pop() ?? keys[0]!;
      // (a lean of 3%, no more: a push-in would carry the machine's foot past the safe area's foot)
      if (a) add(o.focus.t + 0.9, { x: before.x, y: before.y, z: before.z * 1.03 }, DUR.dive + 0.1);
    }
    keys.sort((x, y) => x.t - y.t);
    return new Cam2D(keys.filter((x, i) => i === 0 || x.t - keys[i - 1]!.t > 0.5), { creep: 0 });
    };
    this.cam = shot(1);
    // (on a tall frame every name finds a place off the drawing: where one would not, the drawing stands back a step,
    // up to a quarter smaller, before any name is left out; checked where its labels are placed, drawn and apart)
    if (W <= H && rig.labelled.length && typeof document !== 'undefined') {
      const at = [this.drawn + 1.6, ...(rig.times.apart !== null ? [rig.times.apart + 1.9] : [])], bottom = o.labelBottom ?? o.bottom - 44;
      const fits = () => at.every((t) => { const list = this.listAt(t); return relabel(null, list, () => this.busy(this.paintAt(t)), [LABEL_X[0], this.labelTop + 10, LABEL_X[1], bottom], LABEL_SIZE, () => this.silhouette(t)).rows.length >= list.length; });
      this.dimUntil = -1;
      const warn = console.warn; console.warn = () => {};
      try { for (const sc of [0.92, 0.85, 0.78]) { if (fits()) break; this.cam = shot(sc); } } finally { console.warn = warn; this.dimUntil = null; }
    }
    logRig(rig);
  }

  /** The rig at tf through its camera, clipped to the sheet's room from a little above its top (under the corner type), and its dimension. */
  draw(c: CanvasRenderingContext2D, tf: number, whole = false) {
    c.save();
    // (under the sheet's corner type: a push-in never runs over it)
    const y0 = Math.max(CARD[1] + 1.5, this.top - 24);
    c.beginPath(); c.rect(CARD[0] + 1.5, y0, CARD[2] - CARD[0] - 3, CARD[3] - 1.5 - y0); c.clip();
    this.cam.apply(c, tf);
    this.rig.paint(c, tf);
    c.restore();
    this.dimension(c, tf, whole);
  }

  /**
   * The assembly's top and foot as drawn (no camera): the topmost and lowest rows its silhouette fills at rest, each
   * with its leftmost point there, so the extension lines leave the drawing itself, never a corner of its box in the air;
   * and its leftmost point, which the dimension line stands clear of.
   */
  private ends: { top: k.Flat; foot: k.Flat; topR: k.Flat; footR: k.Flat; left: number; right: number } | null | undefined;
  private measure(t: number) {
    const [x0, y0, x1, y1] = this.rig.screenBox('rest', false), pad = 4, s = Math.min(1, 640 / Math.max(x1 - x0, y1 - y0, 1));
    const cv = document.createElement('canvas'), w = Math.ceil((x1 - x0 + 2 * pad) * s), h = Math.ceil((y1 - y0 + 2 * pad) * s);
    cv.width = w; cv.height = h;
    const c = cv.getContext('2d', { willReadFrequently: true })!;
    c.setTransform(s, 0, 0, s, (pad - x0) * s, (pad - y0) * s);
    this.rig.paint(c, t, new Map());
    const px = c.getImageData(0, 0, w, h).data, filled = (x: number, y: number) => px[(y * w + x) * 4 + 3]! > 40;
    const rows: number[] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (filled(x, y)) { rows.push(y); break; }
    if (rows.length < 4) return null;
    const left = (from: number, to: number) => { let best: k.Flat | null = null; for (let y = from; y <= to; y++) for (let x = 0; x < w; x++) if (filled(x, y)) { if (!best || x < best[0]) best = [x, y]; break; } return best!; };
    const right = (from: number, to: number): k.Flat => { let best: k.Flat = [0, from]; for (let y = from; y <= to; y++) for (let x = w - 1; x >= 0; x--) if (filled(x, y)) { if (x > best[0]) best = [x, y]; break; } return best; };
    const top = rows[0]!, foot = rows[rows.length - 1]!, band = Math.max(2, Math.round(h * 0.01));
    const back = (q: k.Flat): k.Flat => [q[0] / s + x0 - pad, q[1] / s + y0 - pad];
    return { top: back(left(top, top + band)), foot: back(left(foot - band, foot)), topR: back(right(top, top + band)), footR: back(right(foot - band, foot)), left: back(left(top, foot))[0], right: back(right(top, foot))[0] };
  }

  /**
   * The assembly's overall height dimensioned beside it, on screen: level extension lines out from its top and its
   * foot as drawn, the dimension line between them clear of the drawing's left side with an arrowhead at each end, broken for its figure
   * (its height in its own units, mm, read off the parts), set level. Drawn on from dimAt (the extension lines, then the
   * dimension line out from its middle, the arrowheads, the figure); it goes as the assembly comes apart and returns
   * once it has closed.
   */
  private dimension(c: CanvasRenderingContext2D, tf: number, whole = false) {
    const rt = this.rig.times;
    // (whole: as it will stand once drawn, for the labels to be placed clear of it)
    const t0 = this.dimAt === null ? null : whole ? Math.min(this.dimAt, tf - 2) : this.dimAt;
    if (t0 === null || tf < t0) return;
    let a = 1;
    if (rt.apart !== null && tf > rt.apart - 0.3) a = rt.close !== null && tf > rt.close + 1.6 ? clamp((tf - rt.close - 1.6) / 0.4) : clamp(1 - (tf - rt.apart + 0.3) / 0.3);
    // (the labels are placed at dimUntil itself, round the margin it leaves them)
    if (this.dimUntil !== null && tf >= this.dimUntil) a = whole ? 0 : Math.min(a, clamp(1 - (tf - this.dimUntil) / 0.3));
    if (a <= 0) return;
    if (this.ends === undefined) this.ends = this.measure(t0);
    if (!this.ends) return;
    const top = this.cam.toScreen(tf, this.ends.top), foot = this.cam.toScreen(tf, this.ends.foot);
    const text = `${Math.round(this.rig.bounds.size[2])} mm`, size = 46, w = cornerWidth(text, size, 0, NOTE);
    if (foot[1] - top[1] < 160) return;
    // (the line stands its figure's half width and more clear of the drawing, its figure inside where a viewer reads)
    // (on the drawing's left, or its right when the left has no room; none when neither has)
    const gap = w / 2 + 18, L = this.cam.toScreen(tf, [this.ends.left, this.ends.top[1]])[0] - gap, Rt = this.cam.toScreen(tf, [this.ends.right, this.ends.top[1]])[0] + gap;
    const side = L - w / 2 >= LABEL_X[0] ? -1 : Rt + w / 2 <= LABEL_X[1] ? 1 : 0;
    if (!side) return;
    const x = side < 0 ? L : Rt, ink = this.T.ink;
    const k1 = ease.outCubic(clamp((tf - t0) / 0.3)), k2 = ease.outCubic(clamp((tf - t0 - 0.22) / 0.45));
    c.save();
    c.globalAlpha *= a; c.strokeStyle = ink; c.fillStyle = ink; c.lineCap = 'round'; c.lineWidth = 1.3;
    const from = side < 0 ? [top, foot] : [this.cam.toScreen(tf, this.ends.topR), this.cam.toScreen(tf, this.ends.footR)];
    for (const q of from) { const x0 = q[0] + 10 * side, x1 = x + 14 * side; c.beginPath(); c.moveTo(x0, q[1]); c.lineTo(x0 + (x1 - x0) * k1, q[1]); c.stroke(); }
    const mid = (top[1] + foot[1]) / 2, half = ((foot[1] - top[1]) / 2) * k2, hole = size * 0.85;
    if (k2 > 0) {
      c.lineWidth = 1.5;
      for (const sgn of [-1, 1]) { if (half <= hole) continue; c.beginPath(); c.moveTo(x, mid + sgn * hole); c.lineTo(x, mid + sgn * half); c.stroke(); }
      if (k2 >= 1) { arrowhead(c, [x, top[1]], [x, mid], 17); arrowhead(c, [x, foot[1]], [x, mid], 17); }
    }
    c.restore();
    // (offscreen, for the labels' places: the figure set plainly, never marked for the frame's legibility check)
    if (whole) { c.save(); c.font = font(NOTE, size); c.fillStyle = ink; c.fillText(text, x - w / 2, mid + size * 0.36); c.restore(); }
    else if (a >= 1) cornerText(c, text, x - w / 2, mid + size * 0.36, tf, t0 + 0.6, { size, color: ink, fam: NOTE });
  }

  /**
   * Where the frame drawn so far in `c` is busy (an edge, a crease, a tick, type: any 4 px cell whose shades differ
   * by more than a hairline's), as a summed-area table at a quarter of the frame's px: how much of any box or line
   * would land on drawing rather than on a plain face or the sheet.
   */
  private busy(c: CanvasRenderingContext2D) {
    const cv = c.canvas, sc = cv.width / W, CW = Math.round(W / 4), CH = Math.round(H / 4), px = c.getImageData(0, 0, cv.width, cv.height).data, sat = new Int32Array((CW + 1) * (CH + 1));
    for (let y = 0; y < CH; y++) for (let x = 0, row = 0; x < CW; x++) {
      let lo = 255, hi = 0;
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        const o = (Math.floor((y * 4 + j) * sc) * cv.width + Math.floor((x * 4 + i) * sc)) * 4, v = (px[o]! + px[o + 1]! + px[o + 2]!) / 3;
        lo = Math.min(lo, v); hi = Math.max(hi, v);
      }
      row += hi - lo > 26 ? 1 : 0;
      sat[(y + 1) * (CW + 1) + x + 1] = sat[y * (CW + 1) + x + 1]! + row;
    }
    return (x0: number, y0: number, x1: number, y1: number) => {
      const a = clamp(Math.floor(x0 / 4), 0, CW), b = clamp(Math.floor(y0 / 4), 0, CH), cx = clamp(Math.ceil(x1 / 4), 0, CW), d = clamp(Math.ceil(y1 / 4), 0, CH);
      return cx <= a || d <= b ? 0 : sat[d * (CW + 1) + cx]! - sat[b * (CW + 1) + cx]! - sat[d * (CW + 1) + a]! + sat[b * (CW + 1) + a]!;
    };
  }

  /**
   * The labelled parts named from t0 (one after another, 0.12 s apart), each beside its own part in the sheet's free
   * space above `bottom` (placeLabels), as a draughtsman's leader: drawn out from a dot on what is seen of the part to a
   * short level shoulder at its note, then the note written on, in the sheet's ink (the lit part's in the accent).
   */
  labels(c: CanvasRenderingContext2D, tf: number, t0: number, o: { bottom: number; until?: number }) {
    if (tf < t0 || (o.until !== undefined && tf >= o.until)) return;
    // (placed at fixed poses, each keeping the places of the labels whose parts stayed (relabel), measured on the rig
    // painted at that pose; between them only the leaders follow their parts: the same frame gets the same places
    // whatever was drawn before it, so two frames in one shutter never average into a second, faded set)
    const rt = this.rig.times, size = LABEL_SIZE;
    const ends = [...this.rig.spec.moves.map((m, j) => rt.moves[j]!.t0 + m.dur), ...(rt.apart !== null ? [rt.apart + 1.9] : []), ...(rt.close !== null ? [rt.close + 1.1 + DUR.camera] : [])];
    let placed: Placed | null = null;
    for (const e of [t0, ...ends.filter((e) => e > t0 && e <= tf).sort((a, b) => a - b)]) {
      const was: Placed | null = placed;
      placed = this.layouts.get(e) ?? this.layouts.set(e, relabel(was, this.listAt(e), () => this.busy(this.paintAt(e)), [LABEL_X[0], this.labelTop + 10, LABEL_X[1], o.bottom], size, () => this.silhouette(e))).get(e)!;
    }
    const list = this.listAt(tf);
    // (each leader ends on its own part where it is now, none crossing another: untangle)
    const rows = placed!.rows.flatMap((r, i) => { const l = list.find((x) => x.text === r.text); return l ? [{ ...r, i, atLeft: l.atLeft, atRight: l.atRight }] : []; });
    for (const r of untangle(rows, size)) {
      const tl = t0 + r.i * 0.12, kl = ease.outCubic(clamp((tf - tl) / 0.28)), col = r.lit ? this.T.accentLine : this.T.ink;
      if (kl <= 0) continue;
      const end = leaderEnd(r, size), shoulder: k.Flat = [end[0] + (r.align === 'right' ? 1 : -1) * 22, end[1]];
      const path = partOf([r.to, shoulder, end], kl);
      c.save();
      c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 1.7; c.lineJoin = 'round'; c.lineCap = 'round';
      c.beginPath(); path.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
      c.beginPath(); c.arc(r.to[0], r.to[1], 4.2, 0, Math.PI * 2); c.fill();
      c.restore();
      if (r.two) r.two.forEach((line, n) => cornerText(c, line, r.x, r.y + n * size * 1.12, tf, tl + 0.2 + n * 0.12, { size, color: col, align: r.align, fam: NOTE }));
      else cornerText(c, r.text, r.x, r.y, tf, tl + 0.2, { size, color: col, align: r.align, fam: NOTE });
    }
  }

  /**
   * The subject's silhouette at t through the camera, as a summed-area table of 4 px cells it fills: a label's box goes
   * only where this is 0 (busy reads a plain face as free; the subject's outline is never written over).
   */
  private silhouette(t: number) {
    const CW = Math.round(W / 4), CH = Math.round(H / 4), cv = document.createElement('canvas');
    cv.width = CW; cv.height = CH;
    const c = cv.getContext('2d', { willReadFrequently: true })!;
    c.scale(0.25, 0.25); this.cam.apply(c, t); this.rig.paint(c, t, new Map());
    const px = c.getImageData(0, 0, CW, CH).data, sat = new Int32Array((CW + 1) * (CH + 1));
    for (let y = 0; y < CH; y++) for (let x = 0, row = 0; x < CW; x++) { row += px[(y * CW + x) * 4 + 3]! > 40 ? 1 : 0; sat[(y + 1) * (CW + 1) + x + 1] = sat[y * (CW + 1) + x + 1]! + row; }
    return (x0: number, y0: number, x1: number, y1: number) => {
      const a = clamp(Math.floor(x0 / 4), 0, CW), b = clamp(Math.floor(y0 / 4), 0, CH), cx = clamp(Math.ceil(x1 / 4), 0, CW), d = clamp(Math.ceil(y1 / 4), 0, CH);
      return cx <= a || d <= b ? 0 : sat[d * (CW + 1) + cx]! - sat[b * (CW + 1) + cx]! - sat[d * (CW + 1) + a]! + sat[b * (CW + 1) + a]!;
    };
  }

  /** The rig alone on its sheet's ground at t, offscreen: what its labels are placed around at that pose. */
  private paintAt(t: number) {
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const c = cv.getContext('2d', { willReadFrequently: true })!;
    c.fillStyle = this.T.ground; c.fillRect(0, 0, W, H);
    this.draw(c, t, true);
    return c;
  }

  /** The labelled parts at t whose middles are on the sheet, each with the spots its leader lands on from either side, on screen. */
  private listAt(t: number) {
    const safe = (p: k.Flat) => p[0] >= CARD[0] + 18 && p[0] <= CARD[2] - 18 && p[1] >= Math.min(this.top, this.labelTop) + 18 && p[1] <= CARD[3] - 24;
    const parts = this.rig.labelled.filter((p) => safe(this.cam.toScreen(t, this.rig.anchor(p.name, t)!)));
    if (!parts.length) return [];
    // (each label on the side of the machine its part is on, a little preferred, so its leader comes in from the near side;
    // its leader lands on what is seen of its own part, on the side its label takes: a part wholly hidden goes unnamed)
    const sb = this.rig.screenBox(t, false), mid = this.cam.toScreen(t, [(sb[0] + sb[2]) / 2, (sb[1] + sb[3]) / 2])[0];
    const spots = this.rig.spots(parts.map((p) => p.name), t);
    return parts.flatMap((p, i) => {
      const l = spots.left[i], r = spots.right[i];
      if (!l || !r) return [];
      const side = (this.cam.toScreen(t, this.rig.anchor(p.name, t)!)[0] < mid ? 'left' : 'right') as 'left' | 'right';
      return [{ text: p.label, at: this.cam.toScreen(t, side === 'left' ? l : r), atLeft: this.cam.toScreen(t, l), atRight: this.cam.toScreen(t, r), lit: p.lit, side, w: cornerWidth(p.label, LABEL_SIZE, 0, NOTE), ...twoLines(p.label) }];
    });
  }
}
