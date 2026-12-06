// Legibility of the film's type, measured on the finished frame (after post, as the viewer sees it):
//   contrast   each said word against what is really behind it (amber on amber figures, dark type on
//              a dark housing, bone on a bright sky): under 3:1 (WCAG's floor for large type) is reported;
//   layering   type whose box overlaps other type in the same frame (narration over a label, two lines);
//   weight     narration set in a weight under 600, or other type (key words, labels) under 500 set
//              smaller than 64 px (hairline faces break up on a phone after compression).
// The graphics kit (drawStatement, drawFigure, drawChip, Chart, the marks, drawUnits, drawSection, flow,
// faceText), drawPhrase (spoken.ts) and WorldPhrase (words.ts) mark the type they draw, on every surface
// (type printed on a PrintPlate is marked in the colour the plate prints it in); the engine checks the
// marks of an exported frame or still (every 6th frame of a video) and reports each problem once per
// word, scene and place in the BROWSER LOG as `legibility: ...`. Every mark is held to the frame and safe area.
// Size is checked on a kit mark only when it supplies `size`, and on scene-owned type from its measured font:
//   the edge   a word the frame's edge cuts;
//   size       type under 14 pt (MIN_LABEL: 39 px on a 1080 px wide frame);
//   safe area  a word outside x 90..930, y 250..1340 (SAFE, above the captions' band: Instagram's buttons and caption,
//              and the film's captions, cover the rest).
// The strings a scene draws itself (fillText, strokeText from src/scenes) are traced and checked like marks when
// they reach the screen (traceText), unless the scene marks them itself (markType(), or markCanvas() through a
// transform: their true colour, as the kit does). A video's frames also hand on how long each key word and line
// stays up (recordShown: the kit's marks and every string a scene traced, onScreen), which the render measures against
// READ_TIME (readCheck.ts). A mark's kind 'texture' (decoration: exempt from size, edge, weight and reading time) and
// 'monument' (type cropped past the frame on purpose: exempt from the edge note) say what a note would get wrong.
import type * as THREE from 'three';
import { PW, PH, SCALE, W, H, SHOWN } from './gl';
import { LIN } from './palette';
import { SAFE, CAPTIONS, READ_FOOT } from './spoken';
import { PT, REEL } from '../format';
import type { ReadRun } from './api';
import { missingGlyphs } from './type';
export { READ_TIME, readNotes, readNeed } from './readCheck';

type RGB = [number, number, number];

export interface TypeMark {
  /** The word or line (it names the report). */
  text: string;
  /** Its box on screen, logical px [x0, y0, x1, y1]. */
  box: [number, number, number, number];
  /** Its colour as drawn, linear (values over 1 clip at display white). */
  color: RGB;
  /**
   * Type filled with a gradient (a light field's ramp, LightField.typeOn): every colour its fill takes, linear; its
   * contrast is measured with each and the worst is the one reported (a gradient's contrast IS measured).
   */
  colors?: RGB[];
  /** Font family key (its weight is the last number: Anybody-1000-900, MartianMono-500, BodoniModa-700). */
  family?: string;
  /**
   * narration (default: drawPhrase, WorldPhrase) is held to 600 at any size; a label (key words, a chart's
   * labels: the kit's own marks) only under 500 and under 64 px, so a 300 secondary line at display size is legal.
   * 'texture': decoration (a number string, a hex dump, a scramble's noise): never information, so no size, edge, weight
   * or reading-time note. 'monument': a key word cropped past the frame on purpose: a label with no edge note.
   */
  kind?: 'narration' | 'label' | 'texture' | 'monument';
  /** The timeline entry that drew it (set by the engine while the entry renders). */
  scene?: string;
  /** The line it is a word of (drawStatement's): the line's reading time is measured as well as the word's. */
  line?: string;
  /** Its size in px on screen, where its box is not about 0.9 of it (a traced string's box hugs its glyphs). */
  size?: number;
}

/** A kit mark has an authoritative type size only when it supplies one; scene traces keep their measured size check.
 * @internal
 */
export const checksMarkSize = (m: TypeMark & { own?: boolean }) => !!m.own || m.size !== undefined;

/** Contrast under this is reported (WCAG's minimum for large type). */
const MIN_CONTRAST = 3;
/** Type size (px) under which a label set under weight 500 is reported as thin. */
const THIN_SIZE = 64;
/** Type under this (px) is reported: labels at least 14 pt, 39 px on a 1080 wide frame and 69 on 16:9 (ENGINE.md section 2). */
export const MIN_LABEL = Math.round(PT(14));
/** A box this far (px) past the frame's edge or the safe area is out of it (the kit's boxes are a word's, not its ink's). */
const EDGE_SLACK = 4;
/** At most this many contrast reports for one word in one scene (it may move through several places). */
const MAX_PLACES = 3;
/** This frame's marks; `own`: a scene marked it itself (markType or markCanvas called from src/scenes). */
const marks = new Map<string, TypeMark & { own?: boolean }>();
/** This page's reports by key: the problem each is (a word's contrast at each of its places is one) and its log line. */
const reported = new Map<string, { problem: string; line: string }>();
const places = new Map<string, number>();
let marking = true;
let scene = '';

/**
 * Notes a piece of type drawn in this output frame. Sub-frames of one frame share one mark per word,
 * scene and place (a word moving a little between sub-frames is one mark; the same word elsewhere is another).
 */
export function markType(m: TypeMark) {
  put(m, tracing && fromScene());
}

function put(m: TypeMark, own: boolean) {
  if (!marking || !(m.box[2] > m.box[0] && m.box[3] > m.box[1]) || !m.box.every(Number.isFinite)) return;
  const s = m.scene ?? scene;
  marks.set(`${s}|${m.text}|${Math.round((m.box[0] + m.box[2]) / 240)}|${Math.round((m.box[1] + m.box[3]) / 240)}`, { ...m, scene: s, own });
}

/**
 * markType for type drawn through a Canvas2D transform (a Cam2D, a scale, a rotation): the box is given
 * in the canvas's own coordinates and marked where it lands on screen. (A Layer2D's context reports its
 * transform in logical px at every output scale: see gl.ts scaleContext2D.)
 */
export function markCanvas(c: CanvasRenderingContext2D, m: TypeMark) {
  const t = c.getTransform();
  const pts = [[m.box[0], m.box[1]], [m.box[2], m.box[1]], [m.box[0], m.box[3]], [m.box[2], m.box[3]]].map(([x, y]) => [t.a * x! + t.c * y! + t.e, t.b * x! + t.d * y! + t.f]);
  const xs = pts.map((p) => p[0]!), ys = pts.map((p) => p[1]!);
  put({ ...m, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }, tracing && fromScene());
}

/** Under this time a frame is the film's first: an entry that opens on it opens the film (its hook).
 * @internal
 */
export const FIRST_FRAME = 1 / 30;

/**
 * Notes a word set under the screen line its graphic keeps its words above (a chart's wordsAbove: the
 * caption band's top), where the captions cover it; reported once per word and scene, with `fix`.
 */
export function markCovered(text: string, y: number, above: number, fix: string) {
  if (!marking) return;
  report(`c|${scene}|${text}`, `"${text}"${scene ? ` in [${scene}]` : ''} sits at y ${Math.round(y)} on screen, under y ${Math.round(above)}: the captions cover what is under it (the factory's${REEL ? ", then the app's" : ''}): ${fix}`);
}

/** A chart drew data with no source line (Chart's `source` unset): every figure on screen comes from a fact.
 * @internal
 */
export function markUnsourced(what: string) {
  if (!marking) return;
  report(`s|${scene}|${what}`, `${what}${scene ? ` in [${scene}]` : ''} shows data with no source line: set its source (the fact's, from the facts file) or source: null when it is an illustration, not data`);
}

// ---- the strings a scene draws itself ----

/** Under this opacity (the context's alpha times its colour's) a string is arriving, leaving or a ghost: not read yet. */
const AT_REST = 0.9;
/** This frame's strings drawn from a scene's own code, by word, scene and place; `known`: its colour is a plain one. */
const raw = new Map<string, { m: TypeMark; known: boolean; canvas: object }>();
let tracing = false;
/** On while a frame whose type is checked renders (the engine sets it): only then are strings traced.
 * @internal
 */
export function setTracing(on: boolean) { tracing = on; }

/** The alpha of a CSS colour as Chrome hands fillStyle back (#rrggbbaa, rgba(), hsla(), a slash); 1 for a gradient or a pattern. */
function alphaOf(style: unknown) {
  if (typeof style !== 'string') return 1;
  const s = style.trim().toLowerCase(), h = /^#(?:[0-9a-f]{3}([0-9a-f])|[0-9a-f]{6}([0-9a-f]{2}))$/.exec(s);
  if (h) return parseInt(h[1] ? h[1] + h[1] : h[2]!, 16) / 255;
  const f = /^(?:rgba?|hsla?)\(([^)]*)\)$/.exec(s)?.[1];
  if (!f) return s === 'transparent' ? 0 : 1;
  const a = (f.includes('/') ? f.split('/')[1] : f.split(',')[3])?.trim();
  return a ? (a.endsWith('%') ? parseFloat(a) / 100 : parseFloat(a)) : 1;
}

/** True when the code that called the text call is a scene's own (src/scenes), by the call stack's next frame. */
function fromScene() {
  // (V8's: three frames, this function, the wrapped call and its caller, after the stack's "Error" line)
  const E = Error as ErrorConstructor & { stackTraceLimit: number }, lim = E.stackTraceLimit;
  E.stackTraceLimit = 3;
  const caller = new Error().stack?.split('\n')[3] ?? '';
  E.stackTraceLimit = lim;
  return /[\\/]src[\\/]scenes[\\/]/.test(caller);
}

/** Notes a string a scene draws at (x, y) with `c` (its box through the context's transform, its size and colour). */
function noteString(c: CanvasRenderingContext2D, text: string, x: number, y: number, stroke: boolean) {
  const mt = c.measureText(text), t = c.getTransform();
  const pts = [[x - mt.actualBoundingBoxLeft, y - mt.actualBoundingBoxAscent], [x + mt.actualBoundingBoxRight, y - mt.actualBoundingBoxAscent], [x - mt.actualBoundingBoxLeft, y + mt.actualBoundingBoxDescent], [x + mt.actualBoundingBoxRight, y + mt.actualBoundingBoxDescent]].map(([px, py]) => [t.a * px! + t.c * py! + t.e, t.b * px! + t.d * py! + t.f]);
  const xs = pts.map((p) => p[0]!), ys = pts.map((p) => p[1]!);
  const box: TypeMark['box'] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  if (!box.every(Number.isFinite) || !(box[2] > box[0] && box[3] > box[1])) return;
  const key = `${scene}|${text}|${Math.round((box[0] + box[2]) / 240)}|${Math.round((box[1] + box[3]) / 240)}`;
  if (raw.has(key)) return;
  const style = stroke ? c.strokeStyle : c.fillStyle, color = typeof style === 'string' ? cssLinear(style) : null;
  const size = Number(/([\d.]+)px/.exec(c.font)?.[1] ?? 0) * Math.sqrt(Math.abs(t.a * t.d - t.b * t.c));
  const family = /px\s+"?([^",]+)/.exec(c.font)?.[1]?.trim();
  raw.set(key, { m: { text, box, color: color ?? [1, 1, 1], family, kind: 'label', scene, size }, known: !!color, canvas: c.canvas });
}

/**
 * Traces every string drawn with a 2D context's fillText or strokeText (the export calls it once), so the type a
 * scene sets itself is checked like the kit's. The kit marks its own as each word lands (an arriving word, a ghost
 * and a glyph drawn one by one are not up yet), so a string is noted only when the code drawing it is a scene's
 * (src/scenes, by the call stack), at rest (AT_REST), two characters or more, in a frame-sized canvas. A canvas is on
 * screen once Compositor.draw has put it on a scene's picture as it is (gl.ts SHOWN, known when the frame is drawn),
 * so strings on a PrintPlate, a mask, a texture on a 3D mesh or a work canvas are not traced as screen type.
 * (After animate's tools/textcheck.mjs, MIT, (c) 2026 cth9191: the prototype's text calls wrapped while checking.)
 * @internal
 */
export function traceText() {
  const P = CanvasRenderingContext2D.prototype;
  for (const name of ['fillText', 'strokeText'] as const) {
    const draw = P[name];
    P[name] = function (this: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth?: number) {
      const s = String(text), cv = this.canvas, stroke = name === 'strokeText';
      if (tracing) noteGlyphs(this.font, s);
      if (tracing && marking && Array.from(s.trim()).length >= 2 && cv && ((cv.width === PW && cv.height === PH) || (cv.width === W && cv.height === H))
        && this.globalAlpha * alphaOf(stroke ? this.strokeStyle : this.fillStyle) >= AT_REST && fromScene()) noteString(this, s, x, y, stroke);
      return maxWidth === undefined ? draw.call(this, text, x, y) : draw.call(this, text, x, y, maxWidth);
    };
  }
}

/** The size of a mark in px: its own, else its box's height over the 0.9 the kit marks a word's box at. */
const sizeOf = (m: TypeMark) => m.size ?? (m.box[3] - m.box[1]) / 0.9;

/**
 * True when a traced string stands on the screen: on a picture the compositor shows (SHOWN), in an entry whose type
 * counts (`shown`), and not one the scene marked itself (its mark, same text on the same spot, carries it).
 */
function onScreen(r: { m: TypeMark; canvas: object }, shown: (scene: string) => boolean, marked: TypeMark[]) {
  return SHOWN.has(r.canvas) && shown(r.m.scene ?? '') && !marked.some((k) => k.scene === r.m.scene && k.text.trim() === r.m.text.trim() && overlap(k.box, r.m.box) > 0);
}
const tracedOn = (shown: (scene: string) => boolean) => {
  const marked = [...marks.values()].filter((m) => shown(m.scene ?? ''));
  return [...raw.values()].filter((r) => onScreen(r, shown, marked));
};

/** The last frame's type on screen, the kits' marks and the strings scenes drew, decoration and monuments (cropped on purpose) left out: what a cover keeps whole.
 * @internal
 */
export const frameType = () => [...marks.values(), ...tracedOn(() => true).map((r) => r.m)].filter((m) => m.kind !== 'texture' && m.kind !== 'monument').map((m) => ({ text: m.text, box: m.box }));

/** The characters each scene set in a face without their glyph, by scene and face. */
const gaps = new Map<string, { scene: string; family: string; chars: Set<string> }>();

/** Notes the characters of a string drawn in `font` (a context's) that its face has no glyph for. */
function noteGlyphs(font: string, text: string) {
  const family = /px\s+"?([^",]+)/.exec(font)?.[1]?.trim();
  if (!family) return;
  const miss = missingGlyphs(family, text, true);
  if (!miss.length) return;
  const key = `${scene}|${family}`, g = gaps.get(key) ?? gaps.set(key, { scene, family, chars: new Set() }).get(key)!;
  for (const ch of miss) g.chars.add(ch);
}

/** Every string's characters this page drew in a face that has no glyph for them: [{scene, family, chars}]. */
export function glyphGaps(): { scene: string; family: string; chars: string }[] { return [...gaps.values()].map((g) => ({ scene: g.scene, family: g.family, chars: [...g.chars].join('') })); }

// ---- reading time ----

/** This page's runs of exported frames each key word and line was up on: the open run of each key, and those closed. */
const reading = new Map<string, ReadRun>();
const read: ReadRun[] = [];

/**
 * Notes which key words and lines (label marks of the entries `shown` says are on screen, inside the frame) are up
 * on exported frame `frame`: a word by its text, and a drawStatement word's line too. The render merges every page's
 * runs (readRuns) and measures them (readCheck.ts readNotes).
 * @internal
 */
export function recordShown(frame: number, shown: (scene: string) => boolean) {
  const now = new Map<string, { text: string; scene: string; box: TypeMark['box']; m: TypeMark }>();
  const add = (key: string, text: string, sc: string, b: TypeMark['box'], m: TypeMark) => {
    const o = now.get(key);
    now.set(key, o ? { ...o, box: [Math.min(o.box[0], b[0]), Math.min(o.box[1], b[1]), Math.max(o.box[2], b[2]), Math.max(o.box[3], b[3])] } : { text, scene: sc, box: b, m });
  };
  const inFrame = (b: TypeMark['box']) => b[2] > 0 && b[0] < W && b[3] > 0 && b[1] < H;
  for (const m of marks.values()) {
    const sc = m.scene ?? '';
    if (!(m.kind === 'label' || m.kind === 'monument') || !shown(sc) || !inFrame(m.box)) continue;
    add(`${sc}|w|${m.text}`, m.text, sc, m.box, m);
    if (m.line && m.line !== m.text) add(`${sc}|l|${m.line}`, m.line, sc, m.box, m);
  }
  // (a string a scene draws itself is a line: the type table sees what the hand-written scenes set, as it sees the kit's)
  for (const r of tracedOn(shown)) if (inFrame(r.m.box)) add(`${r.m.scene ?? ''}|l|${r.m.text}`, r.m.text, r.m.scene ?? '', r.m.box, r.m);
  for (const [key, v] of now) {
    const r = reading.get(key);
    if (r && frame >= r.from && frame <= r.to + 1) { if (frame > r.to) { r.to = frame; r.box1 = v.box; } continue; }
    if (r) read.push(r);
    reading.set(key, { key, text: v.text, scene: v.scene, words: v.text.split(/\s+/).filter(Boolean).length, from: frame, to: frame, box0: v.box, box1: v.box, family: v.m.family, size: Math.round(sizeOf(v.m)), kind: v.m.kind });
  }
}

/** Every run this page has noted (recordShown), for the render to merge with the other pages'.
 * @internal
 */
export function readRuns(): ReadRun[] { return [...read, ...reading.values()]; }

/**
 * Type this big (its box's height in logical px: a word set at about 96 px and up) owns the frame; the
 * export reports the seconds it does on the frame the factory audits of each (`type-owned: <s>`, gathered
 * into the render's sidecar for the factory: engine.ts).
 */
const BIG_TYPE = Math.round(PT(32));
/** Big type owns the frame when its words span this much of the width, or sit on two lines or more. */
const OWNED_WIDTH = 0.55 * W;

/**
 * True when big type (of the entries `shown` says are on screen) owns this frame: its words together span
 * most of the width, or run to two lines. One big label on an empty field does not own it (the factory
 * still measures that frame's empty ground).
 * @internal
 */
export function typeOwns(shown: (scene: string) => boolean = () => true) {
  const big = [...[...marks.values()].filter((m) => m.kind !== 'texture'), ...tracedOn(shown).map((r) => r.m)].filter((m) => shown(m.scene ?? '') && m.box[3] - m.box[1] >= BIG_TYPE);
  if (!big.length) return false;
  if (Math.max(...big.map((m) => m.box[2])) - Math.min(...big.map((m) => m.box[0])) >= OWNED_WIDTH) return true;
  // lines: word centres more than half a word's height apart
  const mids = big.map((m) => [(m.box[1] + m.box[3]) / 2, m.box[3] - m.box[1]] as const).sort((a, b) => a[0] - b[0]);
  return mids.some(([y], i) => i > 0 && y - mids[i - 1]![0] > mids[i - 1]![1] / 2);
}

/**
 * Over an overlap an entry's type counts while the frame is at least this much its own. A crossfade mixes
 * the two pictures' light: a tenth of a bone ground left behind the accent on ink pulls it from 6:1 to 2.8:1
 * (a report the word alone does not earn), a twentieth only to 3.7:1 (in LIN's colours). A seam's eased edge
 * has all but landed by then.
 * @internal
 */
export const SHOWN_SHARE = 0.95;

/**
 * The ids of the entries whose type a frame at t shows, of the timeline entries on screen at t. One alone is
 * shown whole. Two at once are a seam or a crossfade, the two pictures mixed: an entry counts while the frame
 * is nearly all its own (SHOWN_SHARE), the outgoing's until the cut begins to cover it and the incoming's
 * once it has nearly landed, and over the middle of the overlap neither does. Each one's share is the mix the
 * engine composites: how far it has come in over its overlap with the one before (as the frame's tin), less
 * what the entries after it have covered. (A seam's eased edge is further along than this at both ends.)
 * @internal
 */
export function shownEntries(on: { id: string; start: number; end: number }[], t: number) {
  const by = [...on].sort((a, b) => a.start - b.start);
  const tin = (i: number) => (i > 0 ? Math.min(1, Math.max(0, (t - by[i]!.start) / Math.max(1e-3, by[i - 1]!.end - by[i]!.start))) : 1);
  const share = (i: number) => by.slice(i + 1).reduce((k, _, j) => k * (1 - tin(i + 1 + j)), tin(i));
  return new Set(by.filter((_, i) => share(i) >= SHOWN_SHARE).map((e) => e.id));
}

/** Starts a new output frame (marking on again, whatever the last frame left).
 * @internal
 */
export function clearMarks() { marks.clear(); raw.clear(); marking = true; scene = ''; pictures.length = 0; }

/** Off while the engine replays a stateful scene's past (its frames are not shown); returns what it was, for a caller to put back. */
export function setMarking(on: boolean) { const was = marking; marking = on; return was; }

/** The timeline entry drawing now (the engine sets it around each entry's render; '' outside).
 * @internal
 */
export function setMarkScene(id: string) { scene = id; pictures.length = 0; }

type Box = [number, number, number, number];
/**
 * The pictures this entry has drawn so far in its render, newest last: drawMedia notes each one as what it
 * shows under a screen box (its mean light there, lumaUnder; null off it), so type that sets its own backing
 * (label()'s knock plate) can read what it sits on. Emptied with each entry and each output frame.
 */
const pictures: ((box: Box) => number | null)[] = [];
/** Notes a picture drawn into this entry's frame (drawMedia does: a scene never calls it).
 * @internal
 */
export function notePicture(under: (box: Box) => number | null) {
  pictures.push(under);
  if (pictures.length > 48) pictures.shift();
}
/**
 * The brightest mean light (linear) any picture drawn in this entry so far shows in `box` (canvas
 * coordinates of `c`, mapped through its transform to the screen), or null where no picture lies under it.
 * @internal
 */
export function pictureLight(c: CanvasRenderingContext2D, box: Box): number | null {
  if (!pictures.length) return null;
  const t = c.getTransform();
  const pts = [[box[0], box[1]], [box[2], box[1]], [box[0], box[3]], [box[2], box[3]]].map(([x, y]) => [t.a * x! + t.c * y! + t.e, t.b * x! + t.d * y! + t.f]);
  const xs = pts.map((q) => q[0]!), ys = pts.map((q) => q[1]!);
  const sb: Box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  let best: number | null = null;
  for (const under of pictures) {
    const l = under(sb);
    if (l !== null && Number.isFinite(l) && (best === null || l > best)) best = l;
  }
  return best;
}

const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** WCAG contrast ratio of two relative luminances. */
export const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
/** Relative luminance of a linear colour (a palette entry: LIN.bone). */
export const luminance = (c: RGB) => lum(c[0], c[1], c[2]);

/**
 * shadeFor's headroom over MIN_CONTRAST. Measured (bone key words on a bright daylight sky,
 * mean 0.58): the shade the bare 3:1 asks for (0.58) measured 2.7:1 on the finished frame; 1.2x (0.67) held.
 */
const SHADE_MARGIN = 1.2;

/**
 * The least black shade (alpha, laid over the picture in linear light, as a Layer2D composites) from
 * `floor` up to `most` that holds type of each luminance in `types` at MIN_CONTRAST over a picture whose
 * mean luminance there is `bg` (linear): the band behind key words on footage (example-footage). The
 * headroom covers what a mean leaves out (bright patches behind the letters, the sky's bloom, the tone
 * curve on the type); past `most` the picture is gone, and the frame's own report says what is left.
 */
export function shadeFor(bg: number, types: number[], floor = 0.5, most = 0.85) {
  let a = floor;
  for (const lt of types) {
    // (contrast(lt, bg * (1 - a)) at MIN_CONTRAST with the headroom, solved for a)
    const under = (lt + 0.05) / (MIN_CONTRAST * SHADE_MARGIN) - 0.05;
    a = Math.max(a, under <= 0 ? most : 1 - under / Math.max(1e-4, bg));
  }
  return Math.min(most, Math.max(floor, a));
}

/**
 * The light a finished frame spreads over a label's knock plate on a bright picture (bloom, halation), as a
 * share of the picture's own mean light there; and how bright thin mono strokes read against their own
 * colour once anti-aliased. Measured (40 px mono labels on a white diagram, mean 0.9): plates
 * of 0.82 / 0.90 / 0.95 of ink read 2.6 / 3.4 / 4.2:1 on the finished frame, where the bare sums say 4 / 6 / 8.8.
 */
const PLATE_SPREAD = 0.11, STROKE_READ = 0.92;

/**
 * The opacity of a label's knock plate (a plate of luminance `plate` under type of luminance `type`, both
 * linear) that holds the type at MIN_CONTRAST with shadeFor's headroom over a picture whose mean light
 * under the plate is `bg` (pictureLight): from `floor` (on the film's own ground, where the plate only
 * knocks out hatching and grid) up to `most` (the picture still shows through: a plate, not a sticker).
 * Light type on a dark plate keeps the picture's light that passes the plate, and the light the frame
 * spreads over it, under the type's; dark type on a light plate lifts a dark picture over the type's.
 * @internal
 */
export function plateFor(bg: number | null, type: number, plate: number, floor = 0.82, most = 0.96) {
  if (bg === null || !(bg >= 0)) return floor;
  const need = MIN_CONTRAST * SHADE_MARGIN;
  let a: number;
  if (type > plate) {
    const room = (type * STROKE_READ + 0.05) / need - 0.05 - PLATE_SPREAD * bg;
    a = bg <= room ? floor : (bg - room) / Math.max(1e-4, bg - plate);
  } else {
    const least = need * (type + 0.05) - 0.05;
    a = bg >= least ? floor : (least - bg) / Math.max(1e-4, plate - bg);
  }
  return Math.min(most, Math.max(floor, a));
}

/** The weight in a family key (Anybody-1000-900 -> 900), or null. */
function weightOf(family?: string) {
  const m = /-(\d{3})$/.exec(family ?? '');
  return m ? Number(m[1]) : null;
}

/**
 * The type's and the background's luminance in its box, from the box's pixels and the colour the type
 * ended up on screen in (`lt`): the quarter of the pixels nearest that colour is the type as it ended up
 * on screen (fog, opacity, bloom, the tone curve), the half farthest from it the background between and
 * around the letters; each is its median. When the background is close to the type, so is that half.
 */
function typeAndBackground(lums: Float32Array | number[], lt: number) {
  const a = Array.from(lums);
  if (!a.length) return { type: lt, bg: lt };
  a.sort((x, y) => Math.abs(x - lt) - Math.abs(y - lt));
  const med = (xs: number[]) => { const s = [...xs].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]!; };
  return { type: med(a.slice(0, Math.max(1, Math.floor(a.length / 4)))), bg: med(a.slice(Math.floor(a.length / 2))) };
}

/**
 * A drawn colour (linear) as it shows after post's invert (ink <-> bone, `post.invert` 0..1): the same
 * mapping as the final pass, so with the frame inverted the type is still looked for in its own pixels.
 */
function afterInvert(c: RGB, invert: number): RGB {
  if (!(invert > 0)) return c;
  return c.map((v) => { const x = Math.min(1, Math.max(0, v)); return x + (0.8515 - x * 0.84 - x) * Math.min(1, invert); }) as RGB;
}

/** Overlap of two boxes as a share of the smaller one. */
function overlap(a: TypeMark['box'], b: TypeMark['box']) {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / Math.min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1]));
}

function report(key: string, msg: string, problem = key) {
  if (reported.has(key)) return;
  const line = `legibility: ${msg}`;
  reported.set(key, { problem, line });
  console.warn(line);
}

/**
 * Every report this page made: [its key, the problem it is, its `legibility:` line]. Each page reports what it rendered
 * (two pages that share a word's frames both report it), so the render counts each problem once, whichever pages met
 * it (scripts/render.ts): the count is the film's, never the way its frames were shared out among the pages.
 */
export function reports(): [string, string, string][] { return [...reported].map(([key, r]) => [key, r.problem, r.line]); }

const where = (m: TypeMark) => (m.scene ? ` in [${m.scene}]` : '');

/**
 * Checks this frame's marks against the finished frame in `rt` (8-bit, display colour) at time t;
 * `invert` is the frame's post.invert (the type's colour is looked for as the frame shows it); `shown`
 * says which entries' marks count (those on screen at t).
 * @internal
 */
export function checkLegibility(renderer: THREE.WebGLRenderer, rt: THREE.WebGLRenderTarget, t: number, invert = 0, shown: (scene: string) => boolean = () => true) {
  const marked = [...marks.values()].filter((m) => shown(m.scene ?? ''));
  // a scene's own strings on screen, but those it marked itself (the same text on the same spot: its mark's colour)
  const traced = tracedOn(shown);
  const list = [...marked, ...traced.map((r) => r.m)];
  if (!list.length) return;
  const at = `t=${t.toFixed(2)}`;
  // (a colour drawn as a gradient or a pattern is not known: such a string's contrast is not measured)
  const lit = [...marked, ...traced.filter((r) => r.known).map((r) => r.m)];
  // Kit marks are checked at their measured size only when the kit supplies it; scene type keeps the traced-size check.
  const mine = [...marked, ...traced.map((r) => ({ ...r.m, own: true }))];
  const px = (m: TypeMark) => [Math.max(0, Math.floor(m.box[0] * SCALE)), Math.max(0, Math.floor(m.box[1] * SCALE)), Math.min(PW, Math.ceil(m.box[2] * SCALE)), Math.min(PH, Math.ceil(m.box[3] * SCALE))] as const;
  // one read of the rows the marks span (one GPU sync per checked frame, not one per word)
  const boxes = lit.map(px).filter(([x0, y0, x1, y1]) => x1 - x0 >= 4 && y1 - y0 >= 4);
  if (boxes.length) {
    const top = Math.min(...boxes.map((b) => b[1])), bottom = Math.max(...boxes.map((b) => b[3]));
    const buf = new Uint8Array(PW * (bottom - top) * 4);
    // (the target's rows run up from the bottom)
    renderer.readRenderTargetPixels(rt, 0, PH - bottom, PW, bottom - top, buf);
    for (const m of lit) {
      const [x0, y0, x1, y1] = px(m);
      if (x1 - x0 < 4 || y1 - y0 < 4) continue;
      const step = Math.max(1, Math.floor(Math.sqrt(((x1 - x0) * (y1 - y0)) / 4000))); // ~4000 samples a word
      const lums: number[] = [];
      for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) {
        const i = ((bottom - 1 - y) * PW + x) * 4;
        lums.push(lum(lin(buf[i]! / 255), lin(buf[i + 1]! / 255), lin(buf[i + 2]! / 255)));
      }
      // (a gradient fill: its worst colour against what is behind it)
      let c = Infinity;
      for (const col of m.colors?.length ? m.colors : [m.color]) {
        const shown = afterInvert(col.map((v) => Math.min(1, v)) as RGB, invert);
        const { type, bg } = typeAndBackground(lums, lum(...shown));
        c = Math.min(c, contrast(type, bg));
      }
      if (c >= MIN_CONTRAST) continue;
      // once per word, scene and place (a 120 px cell of its centre), at most MAX_PLACES places a word and scene
      const word = `${m.scene ?? ''}|${m.text}`;
      const key = `c|${word}|${Math.round((m.box[0] + m.box[2]) / 240)}|${Math.round((m.box[1] + m.box[3]) / 240)}`;
      if (reported.has(key) || (places.get(word) ?? 0) >= MAX_PLACES) continue;
      places.set(word, (places.get(word) ?? 0) + 1);
      report(key, `"${m.text}"${where(m)} at ${at} (box ${m.box.map(Math.round).join(',')}) has ${c.toFixed(1)}:1 contrast with what is behind it (under ${MIN_CONTRAST}:1): change its colour, darken or lighten what is behind it, or move it`, `x|${word}`);
    }
  }
  // (type wholly off the frame is not on screen: a label the camera has left)
  const onFrame = ([x0, y0, x1, y1]: TypeMark['box']) => x1 > 0 && x0 < W && y1 > 0 && y0 < H;
  const cut = ([x0, y0, x1, y1]: TypeMark['box']) => x0 < -EDGE_SLACK || y0 < -EDGE_SLACK || x1 > W + EDGE_SLACK || y1 > H + EDGE_SLACK;
  // (a monument is cropped past the edge on purpose, texture is decoration: neither is a word the edge cuts)
  for (const m of list) if (m.kind !== 'monument' && m.kind !== 'texture' && onFrame(m.box) && cut(m.box)) report(`e|${m.scene ?? ''}|${m.text}`, `"${m.text}"${where(m)} at ${at} (box ${m.box.map(Math.round).join(',')}) is cut by the frame's edge: bring it inside x ${SAFE.left}..${SAFE.right}, y ${SAFE.top}..${READ_FOOT}`);
  // a scene's own type too small, or outside where a viewer reads: once a scene, naming what is
  const small = new Map<string, TypeMark[]>(), outside = new Map<string, TypeMark[]>();
  const add = (to: Map<string, TypeMark[]>, m: TypeMark) => to.set(m.scene ?? '', [...(to.get(m.scene ?? '') ?? []), m]);
  for (const m of mine) {
    if (m.kind === 'texture' || !onFrame(m.box)) continue;
    const [x0, y0, x1, y1] = m.box;
    if (checksMarkSize(m) && sizeOf(m) < MIN_LABEL) add(small, m);
    if (!cut(m.box) && (x0 < SAFE.left - EDGE_SLACK || x1 > SAFE.right + EDGE_SLACK || y0 < SAFE.top - EDGE_SLACK || y1 > READ_FOOT + EDGE_SLACK)) add(outside, m);
  }
  const named = (ms: TypeMark[], each: (m: TypeMark) => string) => `${ms.slice(0, 3).map((m) => `"${m.text}" (${each(m)})`).join(', ')}${ms.length > 3 ? ` and ${ms.length - 3} more` : ''}`;
  for (const [sc, ms] of small) report(`z|${sc}`, `${named(ms, (m) => `${Math.round(sizeOf(m))} px`)}${sc ? ` in [${sc}]` : ''} at ${at}: type under ${MIN_LABEL} px is lost on a phone; set it ${MIN_LABEL} px and up, or cut it`);
  for (const [sc, ms] of outside) report(`s|${sc}`, `${named(ms, (m) => `box ${m.box.map(Math.round).join(',')}`)}${sc ? ` in [${sc}]` : ''} at ${at}: outside x ${SAFE.left}..${SAFE.right}, y ${SAFE.top}..${READ_FOOT}, where a viewer reads (${REEL ? "the apps' buttons and captions cover the rest, and " : ''}the film's captions the band from y ${CAPTIONS.top}): move it in`);
  for (const m of list) {
    const size = sizeOf(m);
    const wt = weightOf(m.family);
    if (wt === null || m.kind === 'texture') continue;
    if ((m.kind ?? 'narration') === 'narration') {
      if (wt < 600) report(`w|${m.scene ?? ''}|${m.family}`, `narration in ${m.family} (weight ${wt})${where(m)} at ${at}: thin type breaks up on a phone; set it 600-900`);
    } else if (wt < 500 && size < THIN_SIZE) report(`w|${m.scene ?? ''}|${m.family}|label`, `"${m.text}" in ${m.family} (weight ${wt})${where(m)} at ${at} is about ${Math.round(size)} px: thin type that small breaks up on a phone; set it 500-900, or ${THIN_SIZE} px and up`);
  }
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i]!, b = list[j]!;
    if (a.text !== b.text && a.kind !== 'texture' && b.kind !== 'texture' && overlap(a.box, b.box) > 0.15) report(`o|${a.scene ?? ''}|${a.text}|${b.text}`, `"${a.text}"${where(a)} and "${b.text}"${where(b)} overlap at ${at}: type over type`);
  }
  // two stacked lines of one block (one scene, within 1.6 line heights, overlapping in x, up together) whose upper line ends on a
  // word that belongs to the next ("MADE BY A" over "GENERATOR"), the break to move
  const lines = new Map<string, TypeMark>();
  for (const m of list) {
    if (m.kind === 'texture') continue;
    const text = (m.line ?? m.text).trim(), key = `${m.scene ?? ''}|${text}`, o = lines.get(key);
    lines.set(key, o ? { ...o, box: [Math.min(o.box[0], m.box[0]), Math.min(o.box[1], m.box[1]), Math.max(o.box[2], m.box[2]), Math.max(o.box[3], m.box[3])] } : { ...m, text });
  }
  for (const a of lines.values()) {
    const last = a.text.split(/\s+/).pop() ?? '';
    if (!endsOnLittleWord(last) || a.text.split(/\s+/).length < 2) continue;
    const lh = a.box[3] - a.box[1];
    if ([...lines.values()].some((b) => b !== a && b.scene === a.scene && b.box[1] - a.box[1] >= 0.6 * lh && b.box[1] - a.box[1] <= 1.6 * lh && Math.min(a.box[2], b.box[2]) - Math.max(a.box[0], b.box[0]) > 0.3 * Math.min(a.box[2] - a.box[0], b.box[2] - b.box[0])))
      report(`b|${a.scene ?? ''}|${a.text}`, `"${a.text}"${where(a)} at ${at} ends on "${last.replace(/[^\p{L}\p{N}'’]+$/u, '')}": break before it (a line never ends on an article, a preposition, a conjunction or a possessive; the next line holds the rest of its phrase)`);
  }
}

/**
 * Words a display line never ends on: the article, preposition, conjunction, subject pronoun or auxiliary that belongs to
 * the next word, and a possessive ("Factory's", "users'"). The same words as lib/captions.js FUNCTION_WORD (the caption
 * pager's rule; tests/typeChecks.test.js holds the two equal).
 * @internal
 */
export const FUNCTION_WORD = /^(and|or|but|nor|so|the|a|an|of|to|in|on|at|for|with|between|from|by|as|that|its|their|than|into|onto|about|over|under|through|across|after|before|within|without|your|my|our|his|her|this|these|those|every|each|i|we|you|they|he|she|is|are|was|were|will|would|can|could|should|must|has|have|had|do|does|did|not|don't|can't|won't|isn't|aren't|i'm|we're|you're|they're|it's)$/i;
export const endsOnLittleWord = (w: string) => {
  const bare = w.replace(/^["'“‘(]+|[\]"'”’),.;:!?…]+$/g, '').replace(/’/g, "'");
  return FUNCTION_WORD.test(bare) || /^\p{L}+'s$/iu.test(bare) || /\p{L}s['’]$/iu.test(w.replace(/[.,;:!?…"”)\]]+$/, ''));
};

// ---- colours ----

const byte = (v: number) => Math.min(255, Math.max(0, v));
const num = (s: string, full: number) => (s.trim().endsWith('%') ? (parseFloat(s) / 100) * full : parseFloat(s));
/** Degrees of a CSS hue (deg, turn, rad, grad or a bare number). */
function hue(s: string) {
  const v = parseFloat(s), u = /[a-z]+$/i.exec(s.trim())?.[0]?.toLowerCase();
  return u === 'turn' ? v * 360 : u === 'rad' ? (v * 180) / Math.PI : u === 'grad' ? v * 0.9 : v;
}
function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

/** sRGB 0-255 of a CSS colour written out (#RGB, #RGBA, #RRGGBB, #RRGGBBAA, rgb()/rgba(), hsl()/hsla()), or null. */
function cssRgb(css: string): [number, number, number] | null {
  const s = css.trim().toLowerCase();
  const h = /^#([0-9a-f]{3,8})$/.exec(s)?.[1];
  if (h && (h.length === 3 || h.length === 4)) return [0, 1, 2].map((i) => parseInt(h[i]! + h[i]!, 16)) as [number, number, number];
  if (h && (h.length === 6 || h.length === 8)) return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
  const f = /^(rgba?|hsla?)\(([^)]*)\)$/.exec(s);
  if (!f) return null;
  // (comma or space syntax; an alpha after "/" or as the fourth comma value is ignored: it is drawn, not mixed here)
  const parts = f[2]!.split('/')[0]!.split(/[\s,]+/).filter(Boolean);
  if (parts.length < 3) return null;
  const rgb = f[1]!.startsWith('rgb')
    ? ([num(parts[0]!, 255), num(parts[1]!, 255), num(parts[2]!, 255)] as [number, number, number])
    : hslToRgb(((hue(parts[0]!) % 360) + 360) % 360, num(parts[1]!, 1) / (parts[1]!.includes('%') ? 1 : 100), num(parts[2]!, 1) / (parts[2]!.includes('%') ? 1 : 100));
  return rgb.every(Number.isFinite) ? (rgb.map(byte) as [number, number, number]) : null;
}

let named: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null | undefined;
const namedCache = new Map<string, [number, number, number] | null>();
/** A named colour ('white', 'tomato', 'transparent') through the browser's own parser, or null. */
function namedRgb(css: string) {
  const k = css.trim().toLowerCase();
  if (namedCache.has(k)) return namedCache.get(k)!;
  if (named === undefined) {
    try { named = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1, 1).getContext('2d') : typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null; } catch { named = null; }
  }
  let out: [number, number, number] | null = null;
  if (named && /^[a-z]+$/.test(k)) {
    // (an unknown name leaves the sentinel in place)
    named.fillStyle = '#010203';
    named.fillStyle = k;
    const v = String(named.fillStyle);
    out = v === '#010203' && k !== 'transparent' ? null : cssRgb(v);
  }
  namedCache.set(k, out);
  return out;
}

/** Linear RGB of a CSS colour (#RGB, #RRGGBB, with alpha, rgb()/rgba(), hsl()/hsla(), a named colour) for 2D type, or null.
 * @internal
 */
export function cssLinear(css: string): RGB | null {
  const c = cssRgb(css) ?? namedRgb(css);
  return c ? [lin(c[0] / 255), lin(c[1] / 255), lin(c[2] / 255)] : null;
}

// ---- a print plate's inks, as printed ----

let printDark = false;
/** The print plate being drawn into (PrintPlate.begin sets it): its polarity decides how its inks print.
 * @internal
 */
export function setPrintPolarity(dark: boolean) { printDark = dark; }
/** True while the plate being drawn into is slate (dark), false for paper.
 * @internal
 */
export const printPlateDark = () => printDark;

/**
 * The colour (linear) a channel-coded ink of a PrintPlate prints in (INK.type, INK.print, INK.accent; no
 * ink, as a knock-out leaves it: the bare sheet), on the plate being drawn: its type, rules and accent as
 * the plate's shader lays them on paper (light) or slate (dark). Null for a colour that is not an ink.
 * @internal
 */
export function inkLinear(css: string): RGB | null {
  const c = cssRgb(css);
  if (!c) return null;
  const mix = (a: RGB, b: RGB, k: number) => a.map((v, i) => v + (b[i]! - v) * k) as RGB;
  const times = (a: RGB, k: number) => a.map((v) => v * k) as RGB;
  const sheet: RGB = printDark ? mix(LIN.ink, LIN.ink2, 0.7) : LIN.bone;
  const m = Math.max(...c);
  if (m < 13) return sheet;
  if (c[0] === m) return printDark ? times(LIN.bone, 0.88) : [0.03, 0.028, 0.03];
  if (c[1] === m) return printDark ? mix(sheet, times(LIN.ash, 0.55), 0.85) : LIN.graphite;
  return printDark ? times(LIN.signal, 1.25) : mix(LIN.signal, LIN.blood, 0.4);
}
