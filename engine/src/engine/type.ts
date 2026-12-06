// Typography: font registry (Canvas2D via FontFace + outlines via opentype.js),
// glyph layout, text outlines as Path2D, and point sampling of text for particle effects.
import * as opentype from 'opentype.js';
import { EXTRA_FONTS, TYPE } from '../look';
import { clamp, hash, EASE, DUR, stagger, type StaggerOpts } from './util';
import { mix, BRANDED } from './palette';
/** The piece's type roles (key, claim, label, tag, keyScale: src/look.ts), the faces every kit sets its words in. */
export { TYPE } from '../look';

/**
 * The type library: engine/fonts/fonts.json (copied to public/fonts) lists every face a reel may show, each file by
 * its family key, with what the face is for and its licence. loadFonts registers them all; F names the role faces.
 * A face with a variable font (Anybody, Mona Sans, Tektur, Reem Kufi...) is set at any instance by its key, <family>-<wdth*10>-<wght>
 * (<family>-<wght> without a width axis), each key registered from the variable font the first time it is set, so
 * Anybody's width and weight animate smoothly (in Chrome's steps of a quarter unit). Every canvas font falls back
 * per glyph run to the library's script faces (fonts.json `fallback`), at the face's width and weight.
 */

/** `features`: OpenType features switched on for the face (Canvas2D has no font-feature-settings). `weight`: how heavy a face whose key has no weight looks (its fallbacks match it). */
type FontDef = { family: string; file: string; features?: string; weight?: number };
/** A variable font: its keys' family, its file and its axes' ranges. */
type VarDef = { family: string; file: string; axes: { wdth?: [number, number]; wght: [number, number] } };
/** The library's manifest (engine/fonts/fonts.json), as type.ts reads it. */
type Library = { faces: { face: string; files: FontDef[]; variable?: VarDef[] }[]; fallback?: { faces: string[] } };

/**
 * The brand's face for the first of `roles` (src/look.ts TYPE) that is cast in one of its own files (EXTRA_FONTS), at the
 * width and weight asked as near as its file goes (a variable file at any instance, a static one as it is); '' when no
 * brand is cast or no such role is.
 */
function brandFace(roles: ('key' | 'claim' | 'label' | 'tag')[], width: number, weight: number): string {
  if (!BRANDED) return '';
  const fam = roles.map((r) => TYPE[r]).find((f) => f && EXTRA_FONTS.some((e) => e.family === f));
  const v = fam ? variables.get(fam) : undefined;
  if (!fam || !v) return fam ?? '';
  const w = Math.round(clamp(weight, ...v.axes.wght));
  return v.axes.wdth ? `${fam}-${Math.round(clamp(width, ...v.axes.wdth) * 10)}-${w}` : `${fam}-${w}`;
}

/**
 * Convenience family names: the role faces of the library (any other face by its key in fonts.json). With a brand cast,
 * each is the brand's face for its role instead (brandFace: the display ones its key face, the text ones its label face),
 * so no kit sets a word in a face the brand does not have; mathematics (tex) and code (mono) keep the library's.
 */
export const F = {
  /** Anybody at any width (50..150, percent: 62 is ultra-condensed, 125 wide and flat) and weight (100..900). */
  grotesk(width = 100, weight = 700): string {
    return brandFace(['key', 'claim'], width, weight) || `Anybody-${Math.round(clamp(width, 50, 150) * 10)}-${Math.round(clamp(weight, 100, 900))}`;
  },
  /** Mona Sans, the neutral text grotesk, at any width (75..125) and weight (200..900): UI words, labels, running type. */
  sans(width = 100, weight = 500): string {
    return brandFace(['label', 'claim', 'key'], width, weight) || `MonaSans-${Math.round(clamp(width, 75, 125) * 10)}-${Math.round(clamp(weight, 200, 900))}`;
  },
  groteskItalic(width = 100, weight = 800): string {
    return brandFace(['key', 'claim'], width, weight) || `AnybodyItalic-${Math.round(clamp(width, 50, 150) * 10)}-${Math.round(clamp(weight, 100, 900))}`;
  },
  /** Bodoni Moda, a high-contrast Didone, roman or italic. */
  serif(weight = 500, italic = false): string {
    return brandFace(['key', 'claim'], 100, weight) || `${italic ? 'BodoniModaItalic' : 'BodoniModa'}-${weight < 600 ? 500 : 700}`;
  },
  /** CMU Serif (Knuth's Computer Modern): mathematics as TeX sets it, a variable italic, a number or an operator roman. */
  tex(italic = false): string {
    return italic ? 'CMUSerif-Italic' : 'CMUSerif-Roman';
  },
  /** Commit Mono at 0.6 em a letter, 400 or 700 (the nearest); italic is Courier Prime's (Commit Mono's files here have none). For code, data and measures only. */
  mono(weight = 400, italic = false): string {
    if (italic) return 'CourierPrimeItalic-400';
    return `CommitMono-${nearest([400, 700], weight)}`;
  },
  /** A typewriter's face (Special Elite, one weight): typed slips and labels on paper (graphics/props.ts tiles). */
  typewriter(): string {
    return brandFace(['label', 'claim', 'key'], 100, 400) || 'Typewriter';
  },
  /** A formal script (Carattere, one weight): one accent word tucked over a heavy hero word, never a sentence. */
  script(): string {
    return brandFace(['tag', 'key', 'claim'], 100, 400) || 'Script';
  },
};

/**
 * The variable face an axis move (graphics/typecraft.ts axisText) is set in when it names none: the brand's own when one of
 * its type roles is cast in a variable file of the brand's, else Mona Sans (a brand with static files only has no axis to move).
 */
export function axisFamily(): string {
  if (BRANDED) for (const r of ['key', 'claim', 'label'] as const) if (TYPE[r] && variables.has(TYPE[r]) && EXTRA_FONTS.some((e) => e.family === TYPE[r])) return TYPE[r];
  return 'MonaSans';
}

/** The value of `list` (ascending) nearest v; a tie goes to the lower one. */
function nearest(list: number[], v: number) {
  let best = list[0]!;
  for (const x of list) if (Math.abs(x - v) < Math.abs(best - v)) best = x;
  return best;
}

/** CSS font string for Canvas2D. A role left uncast in src/look.ts TYPE ('') stops here, saying so. */
export const font = (family: string, sizePx: number) => {
  if (!family) throw new Error("a type role is uncast: cast this film's faces in src/look.ts TYPE (family keys of public/fonts/fonts.json)");
  return `${sizePx}px "${family}"`;
};

const otCache = new Map<string, opentype.Font>();
const bufCache = new Map<string, ArrayBuffer>();
/** The registered family keys (a variable font's as each is first set). */
const known = new Set<string>();
/** The variable fonts by their keys' family, with their bytes. */
const variables = new Map<string, VarDef & { buf: ArrayBuffer }>();
/** A variable key's font and instance. */
const instances = new Map<string, { family: string; wdth: number; wght: number }>();
/** How heavy a face looks whose key has no weight (fonts.json `weight`). */
const looks = new Map<string, number>();
/** The script faces every canvas font falls back to, in order (fonts.json `fallback`). */
let fallbacks: string[] = [];

/** @internal */
export async function loadFonts(): Promise<void> {
  const lib = (await (await fetch('fonts/fonts.json')).json()) as Library;
  const vars = lib.faces.flatMap((f) => f.variable ?? []);
  // a piece's own faces (src/look.ts EXTRA_FONTS) beside the library's; a face with a variable font is set from it
  const defs: FontDef[] = [...lib.faces.flatMap((f) => (f.variable ? [] : f.files)), ...EXTRA_FONTS];
  const own = new Set(EXTRA_FONTS.map((f) => f.family));
  for (const d of lib.faces.flatMap((f) => f.files)) if (d.weight) looks.set(d.family, d.weight);
  await Promise.all([
    ...defs.map(async (d) => {
      const buf = await (await fetch(`fonts/${d.file}`)).arrayBuffer();
      bufCache.set(d.family, buf);
      // (a piece's own face at a weight clamps a variable file to it: the brand's display face drawn bold from the one file)
      const ff = new FontFace(d.family, buf, { ...(d.features ? { featureSettings: d.features } : {}), ...(own.has(d.family) && d.weight ? { weight: String(d.weight) } : {}) });
      await ff.load();
      document.fonts.add(ff);
      known.add(d.family);
    }),
    ...vars.map(async (v) => { variables.set(v.family, { ...v, buf: await (await fetch(`fonts/${v.file}`)).arrayBuffer() }); }),
  ]);
  // (a piece's own face in a variable file is set at any instance too, as the library's are: F's brand faces keep a kit's widths and weights)
  for (const d of EXTRA_FONTS) {
    if (variables.has(d.family)) continue;
    const axes = Object.fromEntries((ot(d.family).tables.fvar?.axes ?? []).filter((a: { tag: string }) => a.tag === 'wght' || a.tag === 'wdth').map((a: { tag: string; minValue: number; maxValue: number }) => [a.tag, [a.minValue, a.maxValue]]));
    if (axes.wght) variables.set(d.family, { family: d.family, file: d.file, axes: axes as VarDef['axes'], buf: bufCache.get(d.family)! });
  }
  await document.fonts.ready;
  fallbacks = lib.fallback?.faces ?? [];
  onlyLibraryFaces();
  spacingKeptOverSave();
  glidingText();
}

/**
 * Chrome's letterSpacing and wordSpacing getters read '' after save() (Chrome 156), while the spacing still applies, so
 * a copy of the state (glidingText's run canvas, `g.letterSpacing = c.letterSpacing`) lost its tracking: a tracked run
 * drew wider than its measured box and its last glyphs were cut ("Written," drawn as "Writter."). Each context keeps
 * the values set, a level per save(), and a getter that reads '' hands back its level's. (A canvas resized or reset()
 * keeps its levels: no engine code resets a canvas while saved.)
 */
function spacingKeptOverSave() {
  // (a page with no 2D canvas, as under the engine's tests, has no spacing to keep)
  if (typeof CanvasRenderingContext2D === 'undefined') return;
  const PROPS = ['letterSpacing', 'wordSpacing'] as const;
  type Level = Record<(typeof PROPS)[number], string>;
  const levels = new WeakMap<object, Level[]>();
  const top = (c: object) => { let l = levels.get(c); if (!l) levels.set(c, (l = [{ letterSpacing: '0px', wordSpacing: '0px' }])); return l[l.length - 1]!; };
  const probe = document.createElement('canvas').getContext('2d')!;
  const native = Object.fromEntries(PROPS.map((k) => [k, Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, k)!])) as Record<(typeof PROPS)[number], PropertyDescriptor>;
  for (const proto of [CanvasRenderingContext2D.prototype, typeof OffscreenCanvasRenderingContext2D === 'undefined' ? null : OffscreenCanvasRenderingContext2D.prototype]) {
    if (!proto) continue;
    const save = proto.save, restore = proto.restore;
    proto.save = function (this: CanvasRenderingContext2D) { const l = top(this); levels.get(this)!.push({ ...l }); save.call(this); };
    proto.restore = function (this: CanvasRenderingContext2D) { const l = levels.get(this); if (l && l.length > 1) l.pop(); restore.call(this); };
    for (const k of PROPS) {
      const d = Object.getOwnPropertyDescriptor(proto, k);
      if (!d?.get || !d.set) continue;
      const pd = native[k];
      Object.defineProperty(proto, k, {
        configurable: true,
        get(this: CanvasRenderingContext2D) { return (d.get!.call(this) as string) || top(this)[k]; },
        set(this: CanvasRenderingContext2D, v: string) {
          // (what the context now holds: an invalid value leaves the one before, as the browser does; the probe is never saved)
          const l = top(this);
          pd.set!.call(probe, l[k]); pd.set!.call(probe, v);
          l[k] = pd.get!.call(probe) as string;
          d.set!.call(this, v);
        },
      });
    }
  }
}

/**
 * Type that moves glides: Chromium snaps each glyph fillText draws to whole device pixels, so a line drifting
 * 3 px a second (a Cam2D creep, a slow push) held still for frames and then jumped a pixel (tests/typeDrift.test.js
 * measured steps of 0, 0, 0, 0, 1.0 px). Where a run lands off the pixel grid, or under a scale, it is drawn by the
 * browser as ever, but into a canvas of its own at a whole pixel (a scaled run at a fixed scale a step above it), and
 * that drawing is set where the run is with the canvas' smooth resampling: the same glyphs, ligatures, kerning,
 * fallbacks and features, landing where they are put. A run on the grid at scale 1 is drawn directly (the same pixels);
 * a rotated, sheared or squashed run, a gradient or pattern fill, or a maxWidth is drawn directly too.
 */
function glidingText() {
  const runs = new Map<string, { cv: HTMLCanvasElement; ox: number; oy: number }>();
  if (typeof CanvasRenderingContext2D === 'undefined') return;
  // (the run's own canvas is drawn by the browser's own fillText, never this one)
  const own = { fillText: CanvasRenderingContext2D.prototype.fillText, strokeText: CanvasRenderingContext2D.prototype.strokeText };
  const protos = [typeof CanvasRenderingContext2D === 'undefined' ? null : CanvasRenderingContext2D.prototype, typeof OffscreenCanvasRenderingContext2D === 'undefined' ? null : OffscreenCanvasRenderingContext2D.prototype];
  for (const proto of protos) {
    if (!proto) continue;
    for (const k of ['fillText', 'strokeText'] as const) {
      const native = proto[k] as (this: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth?: number) => void;
      proto[k] = function (this: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth?: number) {
        const m = this.getTransform(), style = k === 'fillText' ? this.fillStyle : this.strokeStyle, s = m.a;
        if (maxWidth !== undefined || m.b || m.c || !(s > 0) || Math.abs(m.d - s) > 1e-9 || typeof style !== 'string' || !String(text).trim()) return native.call(this, text, x, y, maxWidth);
        const dx = s * x + m.e, dy = s * y + m.f, off = (v: number) => Math.abs(v - Math.round(v)) > 1 / 64;
        if (s === 1 && !off(dx) && !off(dy)) return native.call(this, text, x, y, maxWidth);
        // (a scaled run drawn at the next eighth of an octave up, so a creeping scale resamples one drawing, never re-snaps its glyphs)
        const at = s === 1 ? 1 : 2 ** (Math.ceil(Math.log2(s) * 8) / 8);
        const key = [k, this.font, this.letterSpacing, this.wordSpacing, this.fontKerning, this.textAlign, this.textBaseline, this.direction, style, k === 'strokeText' ? [this.lineWidth, this.lineJoin, this.miterLimit, this.getLineDash().join(',')].join(',') : '', at, text].join('|');
        let r = runs.get(key);
        if (r) { runs.delete(key); runs.set(key, r); }
        else {
          const mt = this.measureText(String(text)), pad = 2 + (k === 'strokeText' ? this.lineWidth * (this.lineJoin === 'miter' ? this.miterLimit : 1) : 0);
          const ox = Math.ceil((mt.actualBoundingBoxLeft + pad) * at), oy = Math.ceil((mt.actualBoundingBoxAscent + pad) * at);
          const cv = document.createElement('canvas');
          cv.width = Math.max(1, ox + Math.ceil((mt.actualBoundingBoxRight + pad) * at));
          cv.height = Math.max(1, oy + Math.ceil((mt.actualBoundingBoxDescent + pad) * at));
          const o = cv.getContext('2d')!;
          o.setTransform(at, 0, 0, at, ox, oy);
          o.font = this.font; o.letterSpacing = this.letterSpacing; o.wordSpacing = this.wordSpacing; o.fontKerning = this.fontKerning; o.direction = this.direction;
          o.textAlign = this.textAlign; o.textBaseline = this.textBaseline;
          if (k === 'fillText') o.fillStyle = style;
          else { o.strokeStyle = style; o.lineWidth = this.lineWidth; o.lineJoin = this.lineJoin; o.miterLimit = this.miterLimit; o.lineCap = this.lineCap; o.setLineDash(this.getLineDash()); o.lineDashOffset = this.lineDashOffset; }
          own[k].call(o, text, 0, 0);
          // (the oldest drawing goes first: a held line stays drawn, a rolling figure's past frames leave)
          if (runs.size >= 160) runs.delete(runs.keys().next().value!);
          runs.set(key, (r = { cv, ox, oy }));
        }
        const q = s / at;
        this.save();
        this.setTransform(1, 0, 0, 1, 0, 0);
        this.imageSmoothingEnabled = true; this.imageSmoothingQuality = q === 1 ? 'low' : 'high';
        this.drawImage(r.cv, dx - r.ox * q, dy - r.oy * q, r.cv.width * q, r.cv.height * q);
        this.restore();
      };
    }
  }
}

/**
 * Registers a variable font's key (Anybody-803-650: wdth 80.3, wght 650) as its own family, the instance set by the
 * face's stretch and weight descriptors (Chrome applies them to the font's axes, clamped to its ranges; a face made
 * from bytes is ready at once, so the key draws in the frame that first sets it). False when `key` is no such key.
 */
function variableKey(key: string): boolean {
  if (known.has(key)) return true;
  for (const v of variables.values()) {
    if (!key.startsWith(`${v.family}-`)) continue;
    const n = key.slice(v.family.length + 1).split('-').map(Number);
    if (n.length !== (v.axes.wdth ? 2 : 1) || !n.every(Number.isFinite)) return false;
    const wdth = v.axes.wdth ? clamp(n[0]! / 10, ...v.axes.wdth) : 100, wght = clamp(n[n.length - 1]!, ...v.axes.wght);
    document.fonts.add(new FontFace(key, v.buf, { stretch: `${wdth}%`, weight: String(wght) }));
    bufCache.set(key, v.buf);
    instances.set(key, { family: v.family, wdth, wght });
    known.add(key);
    return true;
  }
  return false;
}

/** The weight in a family key (Anybody-1000-900 -> 900), or null. */
const keyWeight = (family: string) => { const m = /-(\d{3})$/.exec(family); return m ? Number(m[1]) : null; };

const chains = new Map<string, string[]>();
/**
 * The faces a run `family` has no glyph for is drawn in: the library's script faces, a variable one at the face's
 * width and weight (as near as its axes go), so a Cyrillic word in Anybody 62/900 comes out condensed and black.
 * @internal
 */
export function fallbackFor(family: string): string[] {
  let c = chains.get(family);
  if (!c) {
    const own = instances.get(family);
    const wdth = own?.wdth ?? 100, wght = own?.wght ?? keyWeight(family) ?? looks.get(family) ?? 400;
    c = fallbacks.map((f) => {
      const v = variables.get(f);
      if (!v) return f;
      const w = Math.round(clamp(wght, ...v.axes.wght));
      const key = v.axes.wdth ? `${f}-${Math.round(clamp(wdth, ...v.axes.wdth) * 10)}-${w}` : `${f}-${w}`;
      variableKey(key);
      return key;
    }).filter((f) => f !== family);
    chains.set(family, c);
  }
  return c;
}

/**
 * Never a system face: a canvas font whose family is not one the library registered throws where it is set (a
 * system or generic family, or a mistyped key, would draw in the browser's default sans: the generic look the
 * library replaces). Set type with font(<a library family>, px). A font of one family gets the script fallbacks
 * after it (fallbackFor); a list is one this setter completed, read back and set again.
 */
function onlyLibraryFaces() {
  // (none outside a browser: a test's canvas stand-in)
  const protos = [typeof CanvasRenderingContext2D === 'undefined' ? null : CanvasRenderingContext2D.prototype, typeof OffscreenCanvasRenderingContext2D === 'undefined' ? null : OffscreenCanvasRenderingContext2D.prototype];
  for (const proto of protos) {
    const d = proto && Object.getOwnPropertyDescriptor(proto, 'font');
    if (!proto || !d?.set || !d.get) continue;
    const set = d.set;
    Object.defineProperty(proto, 'font', {
      configurable: true,
      get: d.get,
      set(this: CanvasRenderingContext2D, v: string) {
        const s = String(v);
        // the first family after the size ("700 48px "Anybody-1000-700", serif" -> Anybody-1000-700)
        const family = /(?:^|\s)[\d.]+px(?:\/\S+)?\s+["']?([^"',]+)/.exec(s)?.[1]?.trim();
        if (family && !variableKey(family)) throw new Error(`font "${family}" is not a face of the type library (public/fonts/fonts.json): set type with font(<a library family>, px)`);
        set.call(this, family && !s.includes(',') ? `${s}, ${fallbackFor(family).map((f) => `"${f}"`).join(', ')}` : s);
      },
    });
  }
}

/**
 * opentype.js Font for outline work (lazy-parsed); a variable key's draws its instance (pass it to a glyph's getPath).
 * @internal
 */
export function ot(family: string): opentype.Font {
  let f = otCache.get(family);
  if (!f) {
    // (a variable key read for its outlines before any canvas set it: an ExtrudedType in the brand's display face)
    if (!instances.has(family) && !bufCache.has(family)) variableKey(family);
    const at = instances.get(family);
    if (at) {
      // one parse a variable font; each key a view of it drawing its own instance
      const base = ot(at.family);
      f = Object.create(base, { defaultRenderOptions: { value: { ...base.defaultRenderOptions, variation: { ...(variables.get(at.family)!.axes.wdth ? { wdth: at.wdth } : {}), wght: at.wght } } } }) as opentype.Font;
    } else {
      const buf = bufCache.get(family) ?? variables.get(family)?.buf;
      if (!buf) throw new Error(`font not loaded: ${family}`);
      f = opentype.parse(buf);
    }
    otCache.set(family, f);
  }
  return f;
}

/** Each face's answer per character: whether its cmap has a glyph for it. */
const covered = new Map<string, Map<string, boolean>>();
/** Characters no face draws: spaces, joiners, direction marks and variation selectors. */
const UNSEEN = /^[\s­​-‏⁠︀-️]$/u;

/** Whether the face `family` has a glyph for `ch` (false for a face not loaded or one opentype.js cannot read). */
function hasGlyph(family: string, ch: string) {
  let has = covered.get(family);
  if (!has) covered.set(family, (has = new Map()));
  let ok = has.get(ch);
  if (ok === undefined) { try { ok = ot(family).hasChar(ch); } catch { ok = false; } has.set(ch, ok); }
  return ok;
}

/**
 * The characters of `text` the face `family` has no glyph for, each once. With `fallback`, those none of its script
 * fallbacks has either: Canvas2D draws them in the browser's default face. [] for a face not loaded or one
 * opentype.js cannot read.
 */
export function missingGlyphs(family: string, text: string, fallback = false): string[] {
  try { ot(family); } catch { return []; }
  const faces = [family, ...(fallback ? fallbackFor(family) : [])];
  return [...new Set(Array.from(text))].filter((ch) => !UNSEEN.test(ch) && !faces.some((f) => hasGlyph(f, ch)));
}

/** The face that draws `ch` set in `family`: the face itself when it has the glyph, else its first fallback that has it. */
export function faceFor(family: string, ch: string): string {
  return hasGlyph(family, ch) ? family : fallbackFor(family).find((f) => hasGlyph(f, ch)) ?? family;
}

/**
 * Glyph `ch` of `family` (or of the fallback that draws it) as opentype commands at (x, baselineY).
 * @internal
 */
export function glyphCommands(family: string, ch: string, x: number, y: number, size: number): opentype.PathCommand[] {
  const f = ot(faceFor(family, ch));
  return f.charToGlyph(ch).getPath(x, y, size, undefined, f).commands;
}


export interface Glyph {
  ch: string;
  i: number; // char index in string
  x: number; // left edge (px), relative to the text origin
  w: number; // advance width (px)
}
export interface TextLayout {
  text: string;
  family: string;
  size: number;
  width: number; // total advance width
  ascent: number;
  descent: number;
  glyphs: Glyph[];
}

const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
let measureCtx: CanvasRenderingContext2D | null = null;
function mctx() {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d')!;
  return measureCtx;
}

/**
 * Per-glyph horizontal layout with the font's kerning, for drawing glyphs one by one.
 * Glyph i sits at the width of text[0..i] minus its own advance, so the kerning between it and the
 * previous glyph moves *it* (the width of text[0..i) alone leaves that pair out: every kern would land
 * one glyph late, e.g. the Y–o kern of "Your" pushing the u into the o). `w` is the glyph's own advance.
 * `tracking` is extra letter spacing in px. A glyph is a grapheme: an accent, a vowel sign or a joined emoji stays on its letter.
 */
export function layout(text: string, family: string, size: number, tracking = 0): TextLayout {
  const c = mctx();
  c.font = font(family, size);
  const glyphs: Glyph[] = [];
  const chars = Array.from(GRAPHEMES.segment(text), (g) => g.segment);
  let prefix = '';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]!;
    prefix += ch;
    const w = c.measureText(ch).width;
    glyphs.push({ ch, i, x: c.measureText(prefix).width - w + i * tracking, w });
  }
  const m = c.measureText(text || 'M');
  return {
    text, family, size,
    width: (text ? m.width : 0) + Math.max(0, chars.length - 1) * tracking,
    ascent: m.fontBoundingBoxAscent ?? size * 0.8,
    descent: m.fontBoundingBoxDescent ?? size * 0.2,
    glyphs,
  };
}

/**
 * Typographic punctuation for display text: curly apostrophes and quotes, the ellipsis character.
 * Leading elisions (’cause, ’til, ’em, ’90s) get an apostrophe, not an opening quote.
 */
export function smart(s: string): string {
  return s
    .replace(/\.\.\./g, '…')
    .replace(/(^|[\s([{—–-])'(?=(?:cause|cos|til|em|round|n|tis|twas|\d0s)\b)/gi, '$1’')
    .replace(/(^|[\s([{—–-])'/g, '$1‘')
    .replace(/'/g, '’')
    .replace(/(^|[\s([{—–-])"/g, '$1“')
    .replace(/"/g, '”');
}

/** Typewriter quotes back (mono text that shows the narration as typed input or code). */
export const plain = (s: string) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...');

export function measure(text: string, family: string, size: number, tracking = 0) {
  const c = mctx();
  c.font = font(family, size);
  return c.measureText(text).width + Math.max(0, Array.from(text).length - 1) * tracking;
}

/** Largest font size (<= max) at which text fits in maxWidth. */
export function fitSize(text: string, family: string, maxWidth: number, max = 400, tracking = 0) {
  const w = measure(text, family, 100, tracking * 100 / max);
  return Math.min(max, (100 * maxWidth) / Math.max(1, w));
}

/**
 * Outline of text as opentype commands at (x, baselineY), each glyph from the face that draws it (faceFor: a script
 * fallback for what the face lacks, as fillText). Glyphs are placed one by one at the
 * Canvas2D-measured positions (so outlines line up with fillText) — this also sidesteps
 * opentype.js's unsupported GSUB lookups (e.g. a face's ccmp) that crash font.getPath().
 * @internal
 */
export function textPathCommands(text: string, family: string, size: number, x = 0, y = 0, tracking = 0) {
  const lay = layout(text, family, size, tracking);
  const cmds: opentype.PathCommand[] = [];
  for (const g of lay.glyphs) cmds.push(...glyphCommands(family, g.ch, x + g.x, y, size));
  return cmds;
}

/** Outline of text as a Path2D at (x, baselineY). */
export function textPath2D(text: string, family: string, size: number, x = 0, y = 0, tracking = 0): Path2D {
  // (built from the commands, not opentype's toPathData: its rounding writes NaN for a coordinate a float hair off a
  // whole number, e.g. 720.0000000000001, and the path stops there, so a letter at some sizes drew only its first part)
  const p = new Path2D();
  for (const k of textPathCommands(text, family, size, x, y, tracking)) {
    if (k.type === 'M') p.moveTo(k.x, k.y);
    else if (k.type === 'L') p.lineTo(k.x, k.y);
    else if (k.type === 'C') p.bezierCurveTo(k.x1, k.y1, k.x2, k.y2, k.x, k.y);
    else if (k.type === 'Q') p.quadraticCurveTo(k.x1, k.y1, k.x, k.y);
    else p.closePath();
  }
  return p;
}

/**
 * Sample points inside the filled text (rasterized at `size`) on a jittered grid with spacing `step`.
 * Returns points relative to the text origin (left, baseline): type made of points or particles.
 */
export function textPoints(text: string, family: string, size: number, step = 6, seed = 1): { x: number; y: number }[] {
  const lay = layout(text, family, size);
  const pad = Math.ceil(size * 0.3);
  const W = Math.ceil(lay.width + pad * 2), H = Math.ceil(size * 1.6);
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d', { willReadFrequently: true })!;
  c.font = font(family, size);
  c.fillStyle = '#fff';
  c.textBaseline = 'alphabetic';
  const base = Math.round(size * 1.15);
  c.fillText(text, pad, base);
  const data = c.getImageData(0, 0, W, H).data;
  const out: { x: number; y: number }[] = [];
  let s = seed >>> 0;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let y = 0; y < H; y += step) {
    for (let x = 0; x < W; x += step) {
      const jx = x + (rnd() - 0.5) * step * 0.8, jy = y + (rnd() - 0.5) * step * 0.8;
      const ix = Math.max(0, Math.min(W - 1, Math.round(jx))), iy = Math.max(0, Math.min(H - 1, Math.round(jy)));
      if (data[(iy * W + ix) * 4 + 3]! > 128) out.push({ x: jx - pad, y: jy - base });
    }
  }
  return out;
}

// ---- the text animator ----
// After Effects' text animator on this engine's layout: each animator SELECTS units (characters, words or lines) with a
// range (start, end, offset, a shape, eased, in a seeded random order) and moves any of their properties (x, y, z, scale,
// rotation, blur, opacity, tracking, a variable axis, colour, a scramble) by how much each is selected. With `at` the
// properties fall from their values to rest, each unit `dur` s from its own start, the starts spread by WHERE the unit
// stands (motion.ts stagger: from a point, the centre or the edges, eased, a seeded jitter), never by index alone; with
// `out` they grow from rest to their values (a leave). Animators stack (offsets add, scales and opacities multiply).
// The named type moves (typecraft.ts maskReveal, decodeText, axisText; statement.ts's glyph entrances and its
// scatter) are presets on it, and ExtrudedType letters take the same states (type3d.ts pose). Pure in t.
//
//   const runs = [{ L: layout('MONUMENT', F.grotesk(62, 900), 320), x: 540, y: 900, align: 'center' as const }];
//   drawText(c, textState(runs, t, [{ at: said, stagger: { from: 'center' }, props: { y: 0.6, opacity: 0, blur: 0.2 } }]), { color: ink });

/** A property's value: one number, or [lo, hi] for a seeded value per unit between them (AE's randomise). */
export type TextVal = number | [number, number];
/** A variable face's instance (a width where the face has one, a weight). */
export interface AxisAt { wdth?: number; wght: number }
export interface TextProps {
  /** Offsets in em of the glyph's size (z: depth, for ExtrudedType letters). */
  x?: TextVal; y?: TextVal; z?: TextVal;
  /** A scale (1 at rest), a turn (radians), a blur (em) and an opacity (1 at rest). */
  scale?: TextVal; rot?: TextVal; blur?: TextVal; opacity?: TextVal;
  /** A turn about the glyph's own horizontal axis (radians, AE's X rotation): a split-flap's flap, a card turning over. */
  flip?: TextVal;
  /** A turn about the glyph's own vertical axis (radians, AE's Y rotation): a letter swinging round to face the viewer. */
  spin?: TextVal;
  /** Extra space between units, em: the run opens about its middle. */
  tracking?: TextVal;
  /** Positions pushed out from the animator's `origin` by this share of their distance (1.2: 2.2x as wide; glyph sizes kept). */
  spread?: TextVal;
  /** A variable face's instance when selected, `to` at rest (the run's glyphs are then set in `face`'s instances). */
  axis?: { face: string; from: AxisAt; to: AxisAt };
  /** A colour the unit takes when fully selected (mixed in oklch by drawText). */
  color?: string;
  /** Glyphs swapped for seeded glyphs while selected, changing on twos: true takes letters of the glyph's own kind (a capital for a capital, a digit for a digit: the word keeps its shape), a string its own pool. */
  scramble?: string | true;
}
export type TextShape = 'square' | 'rampUp' | 'rampDown' | 'triangle' | 'round' | 'smooth';
/** AE's range selector: units from `start` to `end` (shares of the units, 0..1) moved by `offset`, shaped, in a seeded order. */
export interface TextSelect { start?: number; end?: number; offset?: number; shape?: TextShape; ease?: (x: number) => number; random?: number }
export interface TextAnimator {
  by?: 'char' | 'word' | 'line';
  select?: TextSelect;
  /** Film time the move starts; undefined: the selection holds the properties. */
  at?: number;
  /** Each unit's move (s, default DUR.move), on `ease` (default EASE.enter). */
  dur?: number;
  ease?: (x: number) => number;
  /** How the starts spread (motion.ts stagger; default from the runs' start along x, its default span and jitter). */
  stagger?: StaggerOpts;
  /** A leave: the properties grow from rest to their values. */
  out?: boolean;
  /** The point `spread` pushes from (px; default each unit's centre). */
  origin?: [number, number];
  /** The seed of its randomised values and its scramble (default the selector's random order's, else 3). */
  seed?: number;
  props: TextProps;
}
/** A laid line: its layout, its anchor (the baseline's y) and what the anchor is (default its left edge). */
export interface TextRun { L: TextLayout; x: number; y: number; align?: 'left' | 'center' | 'right' }
/** One glyph at t: its centre on the baseline (px), its turn and scale about it, depth and blur (px), opacity, colour and how much of it, face and size. */
export interface GlyphState { ch: string; run: number; i: number; x: number; y: number; z: number; scale: number; rot: number; flip: number; spin: number; blur: number; opacity: number; color: string | null; tint: number; face: string; size: number; w: number }

const runLeft = (r: TextRun, width: number) => (r.align === 'center' ? r.x - width / 2 : r.align === 'right' ? r.x - width : r.x);
function shapeAt(s: TextShape, u: number) {
  if (s === 'rampUp') return u;
  if (s === 'rampDown') return 1 - u;
  const v = 1 - Math.abs(2 * u - 1);
  if (s === 'triangle') return v;
  if (s === 'round') return Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2));
  return s === 'smooth' ? v * v * (3 - 2 * v) : 1;
}
/** How much the range selector takes unit i of n (0..1). */
function selected(sel: TextSelect | undefined, i: number, n: number) {
  if (!sel) return 1;
  const order = sel.random === undefined ? i : Array.from({ length: n }, (_, k) => k).sort((a, b) => hash(sel.random!, a) - hash(sel.random!, b)).indexOf(i);
  const lo = (sel.start ?? 0) + (sel.offset ?? 0), hi = (sel.end ?? 1) + (sel.offset ?? 0), u = (order + 0.5) / Math.max(1, n);
  // (a ramp holds its full value past its high end, as AE's does)
  if (u < lo || u > hi) return (sel.shape === 'rampUp' && u > hi) || (sel.shape === 'rampDown' && u < lo) ? 1 : 0;
  const v = shapeAt(sel.shape ?? 'square', hi > lo ? (u - lo) / (hi - lo) : 0);
  return sel.ease ? sel.ease(v) : v;
}
const UPPER = Array.from('ABCDEFGHJKLMNPQRSTUVWXYZ'), LOWER = Array.from('abcdefghijkmnopqrstuvwxyz'), DIGITS = Array.from('0123456789');
/** The letters a scrambled glyph is drawn from: its own kind's (a glyph of no kind, punctuation or another script, its own). */
const kindOf = (ch: string) => (/[A-Z]/.test(ch) ? UPPER : /[a-z]/.test(ch) ? LOWER : /[0-9]/.test(ch) ? DIGITS : [ch]);
const valAt = (v: TextVal | undefined, rest: number, seed: number, u: number) => (v === undefined ? rest : typeof v === 'number' ? v : v[0] + (v[1] - v[0]) * hash(seed, u, 17));
/**
 * The face key of a variable instance (rounded to a unit of width and 10 of weight: each instance registered once).
 * @internal
 */
export function axisFace(face: string, a: AxisAt) {
  const g = Math.round(a.wght / 10) * 10;
  // (a face with no width axis, a brand's weight-only file, moves its weight alone)
  const v = variables.get(face);
  return a.wdth === undefined || (v && !v.axes.wdth) ? `${face}-${g}` : `${face}-${Math.round(a.wdth) * 10}-${g}`;
}

/** Every glyph's state at t under `anims` (pure: the drawing, a 3D word and a test read the same numbers). Spaces are kept (a word's unit needs them) and never drawn. */
export function textState(runs: TextRun | TextRun[], t: number, anims: TextAnimator[]): GlyphState[] {
  const rs = Array.isArray(runs) ? runs : [runs];
  const gs: GlyphState[] = [];
  rs.forEach((r, ri) => {
    const x0 = runLeft(r, r.L.width);
    for (const g of r.L.glyphs) gs.push({ ch: g.ch, run: ri, i: g.i, x: x0 + g.x + g.w / 2, y: r.y, z: 0, scale: 1, rot: 0, flip: 0, spin: 0, blur: 0, opacity: 1, color: null, tint: 0, face: r.L.family, size: r.L.size, w: g.w });
  });
  for (const an of anims) {
    // the units (each glyph's unit index) and each unit's centre: its pivot and where its start is read from
    const by = an.by ?? 'char', unit: number[] = [];
    let u = -1, prevRun = -1, prevSpace = true;
    for (const g of gs) {
      const space = !g.ch.trim();
      if (by === 'char') u += 1;
      else if (by === 'line') u += g.run !== prevRun ? 1 : 0;
      else if (!space && (prevSpace || g.run !== prevRun)) u += 1;
      unit.push(Math.max(0, u)); prevRun = g.run; prevSpace = space;
    }
    const n = u + 1, piv = Array.from({ length: n }, () => [0, 0, 0]);
    gs.forEach((g, k) => { const p = piv[unit[k]!]!; p[0] += g.x; p[1] += g.y - g.size * 0.35; p[2] += 1; });
    for (const p of piv) { p[0] /= p[2] || 1; p[1] /= p[2] || 1; }
    const delays = an.at === undefined ? [] : stagger(piv.map((p) => [p[0]!, p[1]!]), { from: 'start', ...an.stagger });
    const amt = piv.map((_, k) => {
      const s = selected(an.select, k, n);
      if (an.at === undefined) return s;
      const p = (an.ease ?? EASE.enter)(clamp((t - an.at - delays[k]!) / (an.dur ?? DUR.move)));
      return s * (an.out ? p : 1 - p);
    });
    const P = an.props, seed = an.seed ?? an.select?.random ?? 3, mid = (n - 1) / 2;
    const pool = typeof P.scramble === 'string' ? Array.from(P.scramble) : [];
    if (P.axis) for (const g of gs) g.face = axisFace(P.axis.face, P.axis.to);
    gs.forEach((g, k) => {
      const ui = unit[k]!, a = amt[ui]!;
      if (a <= 0) return;
      const em = g.size, sc = 1 + (valAt(P.scale, 1, seed, ui) - 1) * a, rot = valAt(P.rot, 0, seed + 1, ui) * a;
      // (scale and turn about the unit's centre: a word turns as one, its letters keeping their places in it)
      const [px, py] = piv[ui]!, dx = g.x - px!, dy = g.y - em * 0.35 - py!, cs = Math.cos(rot), sn = Math.sin(rot);
      g.x = px! + (dx * cs - dy * sn) * sc + (valAt(P.x, 0, seed + 2, ui) + valAt(P.tracking, 0, seed + 3, ui) * (ui - mid)) * em * a;
      g.y = py! + (dx * sn + dy * cs) * sc + em * 0.35 + valAt(P.y, 0, seed + 4, ui) * em * a;
      if (P.spread !== undefined) { const [ox, oy] = an.origin ?? [px!, py! + em * 0.35], k = valAt(P.spread, 0, seed + 9, ui) * a; g.x += (g.x - ox) * k; g.y += (g.y - oy) * k; }
      g.z += valAt(P.z, 0, seed + 5, ui) * em * a;
      g.scale *= sc; g.rot += rot; g.flip += valAt(P.flip, 0, seed + 8, ui) * a; g.spin += valAt(P.spin, 0, seed + 10, ui) * a;
      g.blur += valAt(P.blur, 0, seed + 6, ui) * em * a;
      g.opacity *= 1 + (valAt(P.opacity, 1, seed + 7, ui) - 1) * a;
      if (P.color) { g.color = P.color; g.tint = Math.max(g.tint, a); }
      // (a scrambled glyph keeps the real one's place, so the line never jitters)
      if (P.scramble && a > 0.02 && g.ch.trim()) {
        const from = pool.length ? pool : kindOf(g.ch), r = hash(seed, k, Math.floor(t * 12));
        g.ch = from[Math.floor(r * from.length) % from.length]!;
      }
      if (P.axis) {
        const f = P.axis.from, to = P.axis.to;
        g.face = axisFace(P.axis.face, { wdth: f.wdth === undefined || to.wdth === undefined ? undefined : to.wdth + (f.wdth - to.wdth) * a, wght: to.wght + (f.wght - to.wght) * a });
      }
    });
    // a variable axis changes the advances: each run is set again from its anchor at its glyphs' own widths
    if (P.axis) rs.forEach((r, ri) => {
      const run = gs.filter((g) => g.run === ri);
      const ws = run.map((g) => layout(g.ch, g.face, g.size).width), width = ws.reduce((s, w) => s + w, 0);
      let x = runLeft(r, width);
      run.forEach((g, k) => { const rest = runLeft(r, r.L.width) + r.L.glyphs[k]!.x + r.L.glyphs[k]!.w / 2; g.x += x + ws[k]! / 2 - rest; g.w = ws[k]!; x += ws[k]!; });
    });
  }
  return gs;
}

/**
 * Draws glyph states on a Canvas2D: each glyph in its face about its centre, turned, scaled, blurred, at its opacity, in
 * `color` mixed toward its own. `from`: the same glyphs one shutter earlier; each moving glyph is then drawn as copies
 * along the way it went, each 1/k of it (on a transparent canvas with 'lighter', they add up to its streak).
 */
export function drawText(c: CanvasRenderingContext2D, gs: GlyphState[], o: { color: string; from?: GlyphState[] }) {
  c.save();
  c.textBaseline = 'alphabetic'; c.textAlign = 'center';
  const base = c.globalAlpha;
  gs.forEach((g, k) => {
    if (!g.ch.trim() || g.opacity <= 0.002 || g.scale <= 0.002) return;
    const b = o.from?.[k], n = b ? Math.min(24, Math.max(1, Math.ceil(Math.hypot(g.x - b.x, g.y - b.y) / 3))) : 1;
    c.font = font(g.face, g.size);
    c.fillStyle = g.color && g.tint > 0 ? mix(o.color, g.color, g.tint) : o.color;
    c.filter = g.blur > 0.3 ? `blur(${g.blur.toFixed(1)}px)` : 'none';
    c.globalAlpha = (base * g.opacity) / n;
    for (let j = 0; j < n; j++) {
      const q = n === 1 ? 0 : j / (n - 1), x = b ? b.x + (g.x - b.x) * q : g.x, y = b ? b.y + (g.y - b.y) * q : g.y;
      c.save();
      c.translate(x, y - g.size * 0.35); c.rotate(g.rot); c.scale(g.scale * Math.cos(g.spin), g.scale * Math.cos(g.flip));
      c.fillText(g.ch, 0, g.size * 0.35);
      c.restore();
    }
  });
  c.restore();
}
