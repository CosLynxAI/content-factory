// The type kit: every key word a plate sets, in the piece's type roles (src/look.ts TYPE, read through type.ts).
//   drawStatement   a line of key words, its one stressed word in the key face (TYPE.keyScale, the accent)
//   drawFigure      the figure that matters, its digits rolling like drums (rollValue), a delta chip (drawChip)
//   wordPair        a hero word with a tiny modifier tucked on its corner; typeTag a script, handwritten or sticker tag
//   glyphFlight     the same letters flying into a new word; flipCard a card turned over to the answer
//
// Kinetic statements: a beat's KEY WORDS set as its headline, the way an editorial explainer (Vox, the
// FT, Johnny Harris) sets the number, the name, the quoted line or a chart's narrative title, never the
// narration word for word (the factory captions the narration itself, in y 1366..1496; type that repeats
// it is the strongest tell of a generated film and hurts comprehension). Words keep the slots they will end in
// from the first frame (a centred line never re-centres), each arrives on its time, hot, and cools to rest.
// The default arrival is a wipe (a karaoke fill runs across each word as it lands); JIZURA's lyric motion gives the
// rest: 'glyphs' (letter by letter), 'stroke' (outlines drawn, then filled), 'snap' (the tracking snaps shut),
// 'slam' (3x onto the line in 3 frames) and 'stamp' hit; 'rise' (fade and slide up) is the generic look of generated
// motion: only when it is asked for. The stressed word punches as it lands; `exit` and `outAt` throw the phrase off
// ('scatter'), cut it in two ('slice') or leave its afterimage ('ghost').
//
//   const title = keyWords('Building near rivers grew 46%', said('46%') ?? start + 0.3);
//   drawStatement(ctx, title, tf, { size: 112, x: 90, y: 256, maxWidth: 840, mode: 'slam', emphasis: ['46%'], on: 'ink' });
//
// Sizes (9:16): key words 96-140 px, at most 6 words in 2 lines (fitKeyWords); a slam or a single figure up to
// the frame's width (fitStatement). Never under 64 px. The word that matters (`emphasis`) is set in TYPE.key at
// TYPE.keyScale times the rest (the film's ratio: the gold's 3 seeded); over 1.8 the rest drop so the pair takes about the
// old line's room ("Heat follows the WORK": the line 60 px, "work" 180 px).
// The hook line builds word by word as the voice says it (keyWordsSaid gives each word its spoken time), with
// unsaid 'hidden': nothing of it is up on frame 0, and its last word lands by the hook's claim time (the factory's
// lib/forms.js HOOK.claim). The reel's cover is taken apart from frame 0, at the hook's frame with its line complete.
import { Lyrics, norm, type Word } from '../lyrics';
import type { Phrase } from '../spoken';
import { TYPE, font, layout, smart, textState } from '../type';
import { markCanvas, printPlateDark, contrast, luminance } from '../legible';
import { clamp, lerp, hash, smoothstep, ease, EASE, DUR, STAGGER, cadence, noise1 } from '../util';
import { logEnter, motionSpan } from '../motionlog';
import { HEX, rgba, mix } from '../palette';
import { W } from '../gl';
import { bezierEase } from './morph';
import { inkWrite } from './ink';
import { swatch, typeColor, type Surface } from './swatch';
import { castShadow, shadowStyle } from './shadow';

export type Entrance = 'wipe' | 'glyphs' | 'stroke' | 'snap' | 'slam' | 'stamp' | 'rise';
/** How a phrase leaves (JIZURA's exits): its letters thrown apart, the word cut in two, or its afterimage drifting off. */
export type Exit = 'scatter' | 'slice' | 'ghost';

/** How each entrance moves, as the motion log names it (a wipe and a stroke are drawn on in place; glyphs pop; a snap and a rise travel; a slam and a stamp scale down onto the line). */
const ARRIVES = { wipe: 'draw', glyphs: 'pop', stroke: 'draw', snap: 'move', rise: 'move', slam: 'scale', stamp: 'scale' } as const;

export interface StatementStyle {
  /** Font family key of the line (default TYPE.claim: a heavy grotesk, legible at a glance). */
  family?: string;
  /** The emphasis words' face (default TYPE.key). */
  keyFamily?: string;
  /** Size of the statement's words (px). */
  size: number;
  /** The block's left edge (align 'left'), centre or right edge. */
  x: number;
  /** The top of the block. */
  y: number;
  maxWidth: number;
  align?: 'left' | 'center' | 'right';
  /**
   * How a word arrives as it is said (JIZURA's lyric motion, keyed to the word's spoken time):
   *   'wipe'    default: a karaoke fill, a soft-edged mask across the word over its span (DUR.move to DUR.hero)
   *   'glyphs'  each letter pops up out of its baseline from nothing, one after another across the word's span
   *             (0.025-0.06 s apart), on twos, a chromatic ghost either side closing in
   *   'stroke'  each letter's outline drawn on, then filled (a display word written as it is said)
   *   'snap'    the letters arrive spread over 2.2x the line's width and the tracking snaps shut (hold, then snap: 0.42 s)
   *   'slam'    the line drops from 3x onto its place in 3 frames, chromatic ghosts closing in, then creeps
   *   'stamp'   1.6x onto the line with a slight turn (0.1 s); 'rise' fade and slide up (0.43 s: the generic look, only on request)
   * The stressed word (`emphasis`) punches as it lands, whatever the mode: 1.4x and a heavier stroke, settling in 0.32 s.
   */
  mode?: Entrance;
  /**
   * How the phrase leaves at `outAt` (film seconds), each word 0.05 s after the one before: 'scatter' (each letter
   * thrown off on its own seeded path, turning, 0.45 s), 'slice' (cut along a slash, the halves sliding apart, 0.4 s),
   * 'ghost' (gone in two frames, its afterimage in TYPE.ghost drifting up and fading, 0.6 s). Without one it stays.
   */
  exit?: Exit;
  outAt?: number;
  /** The letters' surface (default flat): halftone, outline, hard shadow, burnt edge (GlyphSurface). */
  surface?: GlyphSurface;
  /** A slice-glitch hold as the stressed word (or the first) lands: 2-4 bands thrown sideways for 6 frames, then clean. */
  glitch?: boolean;
  /**
   * Words (any case, punctuation ignored) set in the key face, in the accent, `emphasisScale` times the rest
   * (default TYPE.keyScale, the film's ratio). Over 1.8 the rest of the line drops to size x 1.8 / emphasisScale (0.6 at 3), never under 44 px.
   */
  emphasis?: string[];
  emphasisScale?: number;
  /** The unsaid part: 'ghost' (a faint fill, default), 'outline' (P(doom)'s unsung outline) or 'hidden'. */
  unsaid?: 'ghost' | 'outline' | 'hidden';
  upper?: boolean;
  /** Line height in sizes (default 0.98). */
  leading?: number;
  /** Tracking in em of each word's own size (default -0.03: display type wants -0.03 to -0.05): laid out and drawn alike. */
  tracking?: number;
  /** What it is drawn on: picks legible colours (default 'ink': a dark ground or footage). */
  on?: Surface;
  /** A soft shadow under the words (0..1; for type over footage). */
  shadow?: number;
  /** Words left out of the headline (the figure set as the image already says them: "293,800"). */
  omit?: string[];
}

type Slot = { w: Word; text: string; x: number; y: number; size: number; width: number; em: boolean; fam: string; tr: number };

/** Where every word of the phrase sits when the whole phrase is up (fixed from its first frame). */
function slots(p: Phrase, s: StatementStyle): { slots: Slot[]; box: [number, number, number, number] } {
  const fam = s.family ?? TYPE.claim, keyFam = s.keyFamily ?? TYPE.key, tr = s.tracking ?? -0.03, lead = s.leading ?? 0.98;
  const emph = new Set((s.emphasis ?? []).map(norm));
  const omit = new Set((s.omit ?? []).map(norm));
  const k = s.emphasisScale ?? TYPE.keyScale;
  const kept = p.words.filter((w) => !omit.has(norm(w.w)));
  // (a line with its key word: the rest drop so the key word stands k times them in about the old line's room,
  // never under 44 px: legible.ts holds every label to 40; the key word keeps its size)
  const keyed = kept.some((w) => emph.has(norm(w.w))), base = keyed ? s.size * Math.min(1, 1.8 / k) : s.size;
  const rest = keyed ? Math.max(base, Math.min(s.size, 44)) : s.size;
  const words = kept.map((w) => {
    const em = emph.has(norm(w.w));
    const size = em ? base * k : rest, f = em ? keyFam : fam, t = em ? -0.01 : tr;
    const text = s.upper && !em ? w.w.toUpperCase() : w.w;
    return { w, text, size, em, fam: f, tr: t, width: layout(text, f, size, t * size).width };
  });
  // (no words, or all of them omitted: an empty block at its anchor, never an infinite box)
  if (!words.length) return { slots: [], box: [s.x, s.y, s.x, s.y] };
  // (the space between two words is the smaller one's: a small word beside a key word stays close to it)
  const gap = (a: { size: number }, b: { size: number }) => Math.min(a.size, b.size) * 0.26;
  const lines: (typeof words)[] = [[]];
  let lw = 0;
  for (const it of words) {
    const ln = lines[lines.length - 1]!, prev = ln[ln.length - 1];
    if (prev && lw + gap(prev, it) + it.width > s.maxWidth) { lines.push([]); lw = 0; }
    const cur = lines[lines.length - 1]!, before = cur[cur.length - 1];
    lw += (before ? gap(before, it) : 0) + it.width;
    cur.push(it);
  }
  const out: Slot[] = [];
  let y = s.y;
  let x0 = Infinity, x1 = -Infinity;
  for (const ln of lines) {
    const lh = Math.max(...ln.map((it) => it.size));
    const width = ln.reduce((a, it, i) => a + it.width + (i ? gap(ln[i - 1]!, it) : 0), 0);
    let x = s.align === 'center' ? s.x - width / 2 : s.align === 'right' ? s.x - width : s.x;
    y += lh * 0.8;
    ln.forEach((it, i) => {
      if (i) x += gap(ln[i - 1]!, it);
      out.push({ ...it, x, y });
      x0 = Math.min(x0, x); x1 = Math.max(x1, x + it.width);
      x += it.width;
    });
    y += lh * (lead - 0.8);
  }
  return { slots: out, box: [x0, s.y, x1, y] };
}

/** The size at which `text` fills `maxWidth` (for a slam or a single figure set as the image): `max` down in 4 px steps (tracking as drawStatement's default). */
export function fitStatement(text: string, maxWidth: number, family: string = TYPE.claim, max = 420) {
  let size = max;
  while (size > 40 && layout(text, family, size, -0.03 * size).width > maxWidth) size -= 4;
  return size;
}

/**
 * KEY WORDS as a phrase drawStatement sets: a short line of the piece's own (the number, the name, the
 * quoted line, a chart's narrative title: at most ~6 words), never the narration. Its words land together
 * on t0 (when the word that matters is said), `stagger` s apart (default STAGGER.word, 0.08); before t0 they
 * are unsaid (drawStatement's `unsaid` ghosts or hides them). A number keeps a short unit after it ("50 m", "1 km").
 */
export function keyWords(text: string, t0: number, stagger: number = STAGGER.word): Phrase {
  const toks = smart(text).split(/\s+/).filter(Boolean);
  const glued: string[] = [];
  for (const w of toks) {
    const prev = glued[glued.length - 1];
    if (prev && /^[$€£+−-]?\d[\d,.]*$/.test(prev) && /^[a-zA-Z]{1,2}[.,;:]?$/.test(w)) glued[glued.length - 1] = `${prev} ${w}`;
    else glued.push(w);
  }
  const words: Word[] = glued.map((w, i) => ({ w, start: t0 + i * stagger, end: t0 + i * stagger + 0.2, line: -1, index: i, gi: -1 }));
  return { words, text: glued.join(' '), start: t0, end: words.length ? words[words.length - 1]!.end : t0, line: -1 };
}

/**
 * keyWords timed by the voice: each word that the narration says between `from` and `to` takes its SPOKEN
 * time (in order: a word said twice is found at its next saying), so the hook builds word by word with the
 * voice and its emphasis word lands as it is said. A word the voice does not say there follows the one
 * before it (`stagger` s on), or the first said word; with none said, the words land together as keyWords
 * does, on the first word the voice says in the window (from + 0.1 in a silent one).
 *
 *   const hook = keyWordsSaid('Your oven lies', this.ctx.lyrics, this.ctx.start, this.ctx.end);
 */
export function keyWordsSaid(text: string, ly: Lyrics, from: number, to: number, stagger: number = STAGGER.word): Phrase {
  const spoken = ly.words.filter((w) => w.start >= from && w.start < to);
  const p = keyWords(text, spoken[0]?.start ?? from + 0.1, stagger);
  let next = 0;
  // ("50 m" glued by keyWords is found by its number)
  const heard = p.words.map((w) => {
    const q = norm(w.w.split(' ')[0]!);
    const i = q ? spoken.findIndex((s, k) => k >= next && norm(s.w) === q) : -1;
    if (i < 0) return null;
    next = i + 1;
    return spoken[i]!;
  });
  const first = heard.find((h) => h);
  if (!first) return p;
  let last: number | null = null;
  const words: Word[] = p.words.map((w, i) => {
    const h = heard[i];
    const start = h ? h.start : last !== null ? last + stagger : first.start;
    if (h || last !== null) last = start;
    return { ...w, start, end: h ? Math.max(h.end, start + 0.05) : start + 0.2 };
  });
  return { ...p, words, start: Math.min(...words.map((w) => w.start)), end: Math.max(...words.map((w) => w.end)) };
}

/** Key words are never set under this (legible.ts holds a label under 64 px to weight 500). */
const KEY_FLOOR = 64;

/**
 * The largest size (`max` down to `min` in 4 px steps) at which the phrase sets in at most `lines` lines,
 * every line inside `maxWidth`. A word wider than `maxWidth` even at `min` ("Instagram" at 168 px, an emphasis
 * word at 1.35x) goes on down, to 64 px at the least: smaller type, never a word running off the frame.
 */
export function fitKeyWords(p: Phrase, s: StatementStyle, o: { lines?: number; min?: number; max?: number } = {}) {
  const lines = o.lines ?? 2, min = o.min ?? 96;
  const set = (size: number) => slots(p, { ...s, size });
  const tooWide = (size: number) => { const b = set(size).box; return b[2] - b[0] > s.maxWidth + 0.5; };
  let size = o.max ?? 140;
  while (size > min && (new Set(set(size).slots.map((it) => it.y)).size > lines || tooWide(size))) size -= 4;
  while (size > KEY_FLOOR && tooWide(size)) size -= 4;
  return size;
}

/**
 * Where the wipe's edge of the word arriving at t is ([x, y] at the word's middle height), or null while none is
 * mid-wipe: P(doom)'s burning type throws its sparks from there (`sparks(lb, t, (tb) => wipeEdge(p, s, tb))`).
 */
export function wipeEdge(p: Phrase | null, s: StatementStyle, t: number): { x: number; y: number } | null {
  if (!p || (s.mode ?? 'wipe') !== 'wipe') return null;
  for (const it of slots(p, s).slots) {
    const a = clamp((t - it.w.start) / clamp(it.w.end - it.w.start, DUR.move, DUR.hero));
    if (a <= 0 || a >= 1) continue;
    const fe = Math.min(it.width * 0.5, it.size * 0.7);
    return { x: it.x + EASE.enterSoft(a) * (it.width + fe) - fe * 0.5, y: it.y - it.size * 0.35 };
  }
  return null;
}

/** The block a phrase takes when it is all up (to lay out around it before it is said). */
export const statementBox = (p: Phrase, s: StatementStyle) => slots(p, s).box;

// JIZURA's lyric motion (github.com/852wa/JIZURA, MIT, through vocaloid-style-mv-pipeline's engine: core/draw.js
// D.htext's per-glyph reveal, util.js's hold-then-snap, effect-cookbook T01/T02/T09/T13/T15): every move keyed to
// the word's spoken time, drawn letters stepping on twos (cadence(t, 2)) while the camera stays on ones.
/** A letter's pop, its outline's draw and the fill after it; a tracking snap; a slam's drop (s). */
const POP = 0.22, STROKE = 0.2, STROKE_STEP = 0.05, FILL = 0.1, SNAP_DUR = 0.42, SLAM = 0.1;
const EXIT_DUR: Record<Exit, number> = { scatter: 0.45, slice: 0.4, ghost: 0.6 };

/** JIZURA's hold-then-snap (util.js Z.ease.snap): 90% of the way over 85% of the time, then home.
 * @internal */
export const holdSnap = (k: number) => (k < 0.85 ? 0.9 * ease.outCubic(k / 0.85) : 0.9 + 0.1 * ease.outExpo((k - 0.85) / 0.15));

/** The time between two letters of a word arriving one by one: its spoken span shared out, 0.025-0.06 s. */
const glyphStep = (w: Word, n: number) => clamp((w.end - w.start) / Math.max(1, n), 0.025, 0.06);

/** How long a word's entrance runs from its spoken start (s), its letters `n`. */
export function entrySpan(mode: Entrance, w: Word, n: number) {
  if (mode === 'wipe') return clamp(w.end - w.start, DUR.move, DUR.hero);
  if (mode === 'glyphs') return glyphStep(w, n) * (n - 1) + POP;
  if (mode === 'stroke') return STROKE_STEP * (n - 1) + STROKE + FILL;
  return mode === 'snap' ? SNAP_DUR : mode === 'slam' ? SLAM : mode === 'stamp' ? 0.1 : 0.43;
}

/** One shared scale and centre for every word on a slammed line, so the spaces grow with the text: 3x onto the line in 3 frames (JIZURA's word slam), then a creep of 3.5% a second.
 * @internal */
export function slamBlock(items: { x: number; width: number; w: { start: number } }[], t: number) {
  const start = Math.min(...items.map((q) => q.w.start)), since = t - start;
  // (a slam meets the page at speed and stops: EASE.contact, the hit's shake carrying the impact)
  const k = EASE.contact(clamp(since / SLAM));
  return { scale: 3 - 2 * k + Math.min(0.05, 0.035 * Math.max(0, since - SLAM)), center: (Math.min(...items.map((q) => q.x)) + Math.max(...items.map((q) => q.x + q.width))) / 2 };
}

// ---- the glyph's surface: JIZURA's monument art (scenes/typo.js glyphArt and drawWord) ----
// The letters drawn as usual into a buffer the layer's size, then rebuilt on the layer from it: a hard shadow, a dark
// ink outline (the silhouette stamped round a ring), the letters' own fill with halftone dots graded from their top to
// their foot; burning, the fill a deep orange foot to a pale yellow top with an inner glowing rim (the mask less its
// erosion), and thin tapered flame tongues off the OUTER contour only (sampled on a coarse grid of the mask, never in
// a counter), out and up, added onto the dark, with small sharp embers. A slice-glitch hold cuts the result into 2-4 offset bands for 6 frames on the
// stressed word, then it snaps clean. Deterministic: every jitter is a hash of the seed and the frame.

/** A glyph's surface: flat by default; any field turns its part on (sizes in em of the letters' size). */
export interface GlyphSurface {
  /** Halftone dots inside the letters, their pitch in em (0.04-0.07), the dots growing from the letters' top to their foot. */
  halftone?: number;
  /** A dark ink outline round the letters, em (0.03-0.06). */
  outline?: number;
  /** A hard shadow down and right, no blur, em (0.03-0.08). */
  shadow?: number;
  /** Burning, 0..1: the fill a deep orange foot to a pale yellow top, an inner glowing rim, flame tongues off the outer contour (the top's longest, the sides' too), embers. */
  burn?: number;
  /** The ink of the outline and the shadow (default a warm near-black). */
  ink?: string;
  seed?: number;
}

/** How long a slice-glitch hold runs from its word (s): 6 frames.
 * @internal */
export const GLITCH = 0.2;
const bufs: CanvasRenderingContext2D[] = [];
/** Scratch canvas i at w x h (kept between frames: their size is the layer's). */
function buf(i: number, w: number, h: number) {
  let b = bufs[i];
  if (!b) { b = document.createElement('canvas').getContext('2d')!; bufs[i] = b; }
  if (b.canvas.width !== w || b.canvas.height !== h) { b.canvas.width = w; b.canvas.height = h; }
  b.setTransform(1, 0, 0, 1, 0, 0); b.globalAlpha = 1; b.globalCompositeOperation = 'source-over'; b.filter = 'none';
  return b;
}
const dotTiles = new Map<string, HTMLCanvasElement>();
/** A tile of halftone dots `pitch` device px apart over w x h, each dot's radius growing down the tile (cached by size, rounded up to 64 px). */
function dots(w: number, h: number, pitch: number) {
  const tw = Math.ceil(w / 64) * 64, th = Math.ceil(h / 64) * 64, key = `${tw}x${th}x${Math.round(pitch)}`;
  let cv = dotTiles.get(key);
  if (cv) return cv;
  cv = document.createElement('canvas'); cv.width = tw; cv.height = th;
  const c = cv.getContext('2d')!;
  c.fillStyle = 'rgba(0,0,0,0.3)';
  c.beginPath();
  for (let y = pitch / 2, row = 0; y < th; y += pitch * 0.866, row++) {
    const r = pitch * (0.12 + 0.3 * (y / th));
    for (let x = (row % 2) * pitch / 2; x < tw; x += pitch) { c.moveTo(x + r, y); c.arc(x, y, r, 0, Math.PI * 2); }
  }
  c.fill();
  dotTiles.set(key, cv);
  return cv;
}

/**
 * Draws `draw` (which returns the box it drew, in its own coordinates) through the glyph surface and the
 * slice-glitch hold: `glitchAt` the word it hits on. `full`: the rect is the whole layer (a slam's 3x, letters
 * thrown off). `key` names letters standing still (their flames' roots are cached under it). With neither a surface nor a glitch in progress it draws straight onto c.
 */
export function treated(c: CanvasRenderingContext2D, size: number, t: number, o: { surface?: GlyphSurface; glitchAt?: number; full?: boolean; key?: string }, draw: (c: CanvasRenderingContext2D) => Rect4 | null): Rect4 | null {
  const sf = o.surface, gl = o.glitchAt !== undefined && t >= o.glitchAt && t < o.glitchAt + GLITCH;
  if (!sf && !gl) return draw(c);
  const m = c.getTransform(), k = Math.hypot(m.a, m.b), cw = c.canvas.width, ch = c.canvas.height, em = size * k;
  const a = buf(0, cw, ch);
  a.clearRect(0, 0, cw, ch);
  a.setTransform(m);
  const box = draw(a);
  a.setTransform(1, 0, 0, 1, 0, 0);
  if (!box) return null;
  // (the box on the layer, padded for the outline, the shadow and the flames)
  const pad = em * (0.25 + 0.7 * (sf?.burn ?? 0)), xs = [box[0], box[2]].flatMap((x) => [box[1], box[3]].map((y) => m.a * x + m.c * y + m.e));
  const ys = [box[0], box[2]].flatMap((x) => [box[1], box[3]].map((y) => m.b * x + m.d * y + m.f));
  const x0 = o.full ? 0 : clamp(Math.floor(Math.min(...xs) - pad), 0, cw), y0 = o.full ? 0 : clamp(Math.floor(Math.min(...ys) - pad * 1.6), 0, ch);
  const x1 = o.full ? cw : clamp(Math.ceil(Math.max(...xs) + pad), 0, cw), y1 = o.full ? ch : clamp(Math.ceil(Math.max(...ys) + pad), 0, ch);
  const w = x1 - x0, h = y1 - y0;
  if (w <= 0 || h <= 0) return box;
  const out = sf ? surfaceOf(a, x0, y0, w, h, em, sf, t, { top: Math.min(...ys), foot: Math.max(...ys), m, key: o.key }) : a.canvas;
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  if (!gl) c.drawImage(out, x0, y0, w, h, x0, y0, w, h);
  else {
    // 2-4 bands of the letters' height thrown sideways, re-cut on twos, the rest standing; then clean
    const ph = Math.floor((t - o.glitchAt!) * 15), seed = Math.round(o.glitchAt! * 1000), n = 2 + Math.floor(hash(seed, ph, 1) * 3);
    const top = Math.max(y0, Math.min(...ys)), tall = Math.max(1, Math.min(y1, Math.max(...ys)) - top);
    const bands = Array.from({ length: n }, (_, j) => {
      const by = top + hash(seed, ph, j, 3) * tall * 0.85, bh = tall * (0.07 + 0.16 * hash(seed, ph, j, 5));
      return [Math.round(by), Math.round(Math.min(y1, by + bh)), (hash(seed, ph, j, 7) - 0.5) * 0.7 * em] as const;
    }).sort((p, q) => p[0] - q[0]);
    let cur = y0;
    for (const [b0, b1, off] of bands) {
      const s0 = Math.max(cur, b0);
      if (s0 > cur) c.drawImage(out, x0, cur, w, s0 - cur, x0, cur, w, s0 - cur);
      if (b1 > s0) {
        c.drawImage(out, x0, s0, w, b1 - s0, x0 + off, s0, w, b1 - s0);
        // (a band's chromatic split: its ghost a little further on)
        c.globalAlpha = 0.45; c.globalCompositeOperation = 'lighter';
        c.drawImage(out, x0, s0, w, b1 - s0, x0 + off * 1.25, s0, w, b1 - s0);
        c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
      }
      cur = Math.max(cur, b1);
    }
    if (cur < y1) c.drawImage(out, x0, cur, w, y1 - cur, x0, cur, w, y1 - cur);
  }
  c.restore();
  return box;
}

/** A flame's root on the letters' outer contour, in the letters' own coordinates: its outward normal and how far a tongue may lick before it meets the letters again. */
type Flame = { x: number; y: number; nx: number; ny: number; free: number };
const roots = new Map<string, Flame[]>();
let gridCtx: CanvasRenderingContext2D | null = null;
type Affine = { a: number; b: number; c: number; d: number; e: number; f: number };

/**
 * The roots of the flames: points along the letters' OUTER contour only, read off a coarse grid of the mask (the
 * outside flood-filled in from the rect's border, so a counter is never outside), every few px a point facing
 * anywhere but down whose way out stays outside for 0.45 em (a bay's lip, a stroke over it, grows none), with its
 * outward normal (the mask's gradient) and its free run (marched up the flame's way). Returned in the letters' own
 * coordinates (m inverted), so a figure at rest caches them once.
 */
function flameRoots(mask: HTMLCanvasElement, x: number, y: number, w: number, h: number, em: number, m: Affine, seed: number): Flame[] {
  const cell = Math.max(2, Math.round(em * 0.018)), gw = Math.ceil(w / cell), gh = Math.ceil(h / cell);
  if (!gridCtx) gridCtx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const g = gridCtx;
  if (g.canvas.width !== gw || g.canvas.height !== gh) { g.canvas.width = gw; g.canvas.height = gh; }
  g.clearRect(0, 0, gw, gh);
  g.drawImage(mask, x, y, w, h, 0, 0, gw, gh);
  const d = g.getImageData(0, 0, gw, gh).data, A = (i: number, j: number) => (i < 0 || j < 0 || i >= gw || j >= gh ? 0 : d[(j * gw + i) * 4 + 3]!);
  // the outside: every empty cell reached from the border
  const outside = new Uint8Array(gw * gh), q: number[] = [];
  const seedCell = (i: number, j: number) => { const k = j * gw + i; if (!outside[k] && A(i, j) < 128) { outside[k] = 1; q.push(k); } };
  for (let i = 0; i < gw; i++) { seedCell(i, 0); seedCell(i, gh - 1); }
  for (let j = 0; j < gh; j++) { seedCell(0, j); seedCell(gw - 1, j); }
  while (q.length) { const k = q.pop()!, i = k % gw, j = (k - i) / gw; if (i > 0) seedCell(i - 1, j); if (i < gw - 1) seedCell(i + 1, j); if (j > 0) seedCell(i, j - 1); if (j < gh - 1) seedCell(i, j + 1); }
  const isOut = (i: number, j: number) => i < 0 || j < 0 || i >= gw || j >= gh || outside[j * gw + i] === 1;
  const det = m.a * m.d - m.b * m.c, keep = clamp(cell / (em * 0.05), 0.05, 1), out: Flame[] = [];
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    if (A(i, j) < 128 || !(isOut(i - 1, j) || isOut(i + 1, j) || isOut(i, j - 1) || isOut(i, j + 1))) continue;
    let nx = A(i - 1, j) - A(i + 1, j), ny = A(i, j - 1) - A(i, j + 1);
    const len = Math.hypot(nx, ny);
    if (!len || hash(i, j, seed, 11) > keep) continue;
    nx /= len; ny /= len;
    if (ny > 0.55) continue;
    // the way a tongue goes: out and up; its free run through the outside, in cells
    const dl = Math.hypot(nx * 0.5, ny * 0.5 - 0.5) || 1, dx = (nx * 0.5) / dl, dy = (ny * 0.5 - 0.5) / dl;
    let free = 0;
    while (free < 40 && isOut(Math.round(i + nx * 0.8 + dx * (free + 1)), Math.round(j + ny * 0.8 + dy * (free + 1)))) free++;
    // (a root whose way out meets the letters again within 0.45 em is in a bay, a stroke over it: no flame there)
    if (free * cell < em * 0.45) continue;
    const px = x + (i + 0.5 + nx * 0.5) * cell - m.e, py = y + (j + 0.5 + ny * 0.5) * cell - m.f;
    // (back to the letters' own coordinates: m's linear part inverted)
    out.push({ x: (m.d * px - m.c * py) / det, y: (-m.b * px + m.a * py) / det, nx: (m.d * nx - m.c * ny) / det, ny: (-m.b * nx + m.a * ny) / det, free: (free * cell) / Math.sqrt(Math.abs(det)) });
  }
  return out;
}

/** The surface rebuilt from the letters in `a` (inside the rect): shadow, outline, the fill (burning: its gradient and inner glow) with its dots, the flames, embers. */
function surfaceOf(a: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, em: number, sf: GlyphSurface, t: number, gl: { top: number; foot: number; m: Affine; key?: string }) {
  const cw = a.canvas.width, ch = a.canvas.height, b = buf(1, cw, ch), tint = buf(2, cw, ch);
  b.clearRect(x, y, w, h);
  const ink = sf.ink ?? '#160C08', seed = sf.seed ?? 0, burn = clamp(sf.burn ?? 0);
  // the letters' silhouette in one colour
  const tinted = (col: string) => {
    tint.globalCompositeOperation = 'source-over'; tint.clearRect(x, y, w, h);
    tint.drawImage(a.canvas, x, y, w, h, x, y, w, h);
    tint.globalCompositeOperation = 'source-in'; tint.fillStyle = col; tint.fillRect(x, y, w, h);
    tint.globalCompositeOperation = 'source-over';
    return tint.canvas;
  };
  const blit = (src: HTMLCanvasElement, dx: number, dy: number) => b.drawImage(src, x, y, w, h, x + dx, y + dy, w, h);
  let rim: CanvasRenderingContext2D | null = null, flames: Flame[] = [];
  if (burn > 0) {
    // the inner glow: the mask less the mask eroded by 0.035 em (eight shifted copies intersected), in a pale yellow
    const mask = tinted('#FFFFFF'), r = em * 0.035, er = buf(4, cw, ch);
    rim = buf(3, cw, ch);
    rim.clearRect(x, y, w, h); rim.drawImage(mask, x, y, w, h, x, y, w, h);
    er.clearRect(x, y, w, h); er.drawImage(mask, x, y, w, h, x, y, w, h);
    er.globalCompositeOperation = 'destination-in';
    for (let i = 0; i < 8; i++) er.drawImage(mask, x, y, w, h, x + Math.cos((i / 8) * Math.PI * 2) * r, y + Math.sin((i / 8) * Math.PI * 2) * r, w, h);
    rim.globalCompositeOperation = 'destination-out'; rim.drawImage(er.canvas, x, y, w, h, x, y, w, h);
    rim.globalCompositeOperation = 'source-in'; rim.fillStyle = '#FFF0B4'; rim.fillRect(x, y, w, h);
    rim.globalCompositeOperation = 'source-over';
    // the flames' roots: cached in the letters' own coordinates while they stand still
    const known = gl.key ? roots.get(gl.key) : undefined;
    flames = known ?? flameRoots(mask, x, y, w, h, em, gl.m, seed);
    if (gl.key && !known) roots.set(gl.key, flames);
  }
  if (sf.shadow) { b.globalAlpha = 0.92; blit(tinted(ink), sf.shadow * em, sf.shadow * em); b.globalAlpha = 1; }
  if (sf.outline) {
    const src = tinted(ink), r = sf.outline * em;
    for (let i = 0; i < 16; i++) blit(src, Math.cos((i / 16) * Math.PI * 2) * r, Math.sin((i / 16) * Math.PI * 2) * r);
  }
  // the fill: burning, a deep orange at the foot to a pale yellow at the top under its dots, its inner rim glowing
  if (burn > 0) {
    const gr = a.createLinearGradient(0, gl.foot, 0, gl.top);
    gr.addColorStop(0, '#C23A12'); gr.addColorStop(0.45, '#F08A2A'); gr.addColorStop(1, '#FFF0A6');
    a.globalCompositeOperation = 'source-atop'; a.fillStyle = gr; a.fillRect(x, y, w, h);
  }
  if (sf.halftone) { a.globalCompositeOperation = 'source-atop'; a.drawImage(dots(w, h, Math.max(4, sf.halftone * em)), x, y); }
  if (rim) { a.globalCompositeOperation = 'source-atop'; a.filter = `blur(${(em * 0.018).toFixed(1)}px)`; a.globalAlpha = 0.9; a.drawImage(rim.canvas, x, y, w, h, x, y, w, h); a.filter = 'none'; a.globalAlpha = 1; }
  a.globalCompositeOperation = 'source-over';
  blit(a.canvas, 0, 0);
  if (burn > 0) {
    // the tongues: off the outer rim, out and up, tapered and curved, each flickering on its own seeded noise, a
    // yellow root going to a red tip, added onto the dark; then a paler core in each
    const m = gl.m, k = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
    b.globalCompositeOperation = 'lighter';
    flames.forEach((f, i) => {
      const px = m.a * f.x + m.c * f.y + m.e, py = m.b * f.x + m.d * f.y + m.f;
      let nx = m.a * f.nx + m.c * f.ny, ny = m.b * f.nx + m.d * f.ny;
      const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
      const up = clamp(-ny), wt = 0.35 + 0.65 * up, dl = Math.hypot(nx * 0.5, ny * 0.5 - 0.5) || 1, dx = (nx * 0.5) / dl, dy = (ny * 0.5 - 0.5) / dl;
      const flick = 0.5 + 0.5 * (0.5 + 0.5 * noise1(t * 7 + i * 1.37, seed)), L = Math.min(f.free * k, em * (0.05 + 0.2 * wt) * burn) * flick;
      if (L < em * 0.02) return;
      const bw = em * (0.016 + 0.02 * wt), sway = noise1(t * 4 + i * 0.71, seed + 5) * 0.45 * L, ex = -dy, ey = dx;
      const tongue = (len: number, wd: number, sw: number, stops: [number, string][]) => {
        const tx = px + dx * len + ex * sw, ty = py + dy * len + ey * sw, cx = px + dx * len * 0.55 - ex * sw * 0.4, cy = py + dy * len * 0.55 - ey * sw * 0.4;
        const g = b.createLinearGradient(px, py, tx, ty);
        for (const [o, col] of stops) g.addColorStop(o, col);
        b.fillStyle = g;
        b.beginPath();
        b.moveTo(px - ex * wd / 2, py - ey * wd / 2);
        b.quadraticCurveTo(cx - ex * wd * 0.3, cy - ey * wd * 0.3, tx, ty);
        b.quadraticCurveTo(cx + ex * wd * 0.3, cy + ey * wd * 0.3, px + ex * wd / 2, py + ey * wd / 2);
        b.closePath(); b.fill();
      };
      tongue(L, bw, sway, [[0, 'rgba(255,226,120,0.95)'], [0.35, 'rgba(255,150,40,0.9)'], [0.75, 'rgba(226,52,24,0.75)'], [1, 'rgba(190,24,16,0)']]);
      tongue(L * 0.5, bw * 0.45, sway * 0.5, [[0, 'rgba(255,250,220,0.9)'], [1, 'rgba(255,200,90,0)']]);
    });
    // small sharp embers rising off the top, each on its own loop
    for (let i = 0; i < Math.round(22 * burn); i++) {
      const life = 1 + hash(i, seed, 1) * 1.4, kk = ((t + hash(i, seed, 2) * life) / life) % 1;
      const ex = x + hash(i, seed, 3) * w + noise1(t * 1.3 + i, seed) * em * 0.12, ey = gl.top + em * 0.1 - kk * em * 0.9;
      const r = Math.max(1, em * (0.002 + 0.003 * hash(i, seed, 5)) * (1 - kk * 0.5)), al = Math.sin(kk * Math.PI) * (0.6 + 0.4 * Math.sin(t * 13 + i * 3.1));
      if (al <= 0.02 || ey < y) continue;
      b.fillStyle = `rgba(255,${180 + Math.round(60 * (1 - kk))},90,${al})`;
      b.beginPath(); b.arc(ex, ey, r, 0, Math.PI * 2); b.fill();
    }
    b.globalCompositeOperation = 'source-over';
  }
  return b.canvas;
}

/**
 * Draws the phrase as it stands at t: said words in, the word being said arriving (`mode`), the rest
 * unsaid (`unsaid`), all of it leaving from `outAt` (`exit`); through its `surface` and its `glitch` when it has
 * them. On dark grounds a fresh word runs hot toward the accent and cools over ~0.3 s. Returns the block's box
 * [x0, y0, x1, y1], or null without a phrase.
 */
export function drawStatement(c: CanvasRenderingContext2D, p: Phrase | null, t: number, s: StatementStyle) {
  if (!p) return null;
  if (!s.surface && !s.glitch) return drawPhrase(c, p, t, s);
  const ss = slots(p, s).slots, size = Math.max(s.size, ...ss.map((q) => q.size)), first = Math.min(...ss.map((q) => q.w.start));
  // (a slam's 3x and letters thrown off reach past the block: the whole layer)
  const full = (s.mode === 'slam' && t < first + SLAM + 0.05) || (!!s.exit && s.outAt !== undefined && t >= s.outAt);
  // (a phrase whose words are all in, not slammed (a slam creeps on) and not leaving, stands still: its flames' roots are cached)
  const still = s.mode !== 'slam' && !full && ss.every((q) => t >= q.w.start + entrySpan(s.mode ?? 'wipe', q.w, Array.from(q.text).length) + 0.35);
  return treated(c, size, t, { surface: s.surface, glitchAt: s.glitch ? (ss.find((q) => q.em) ?? ss[0])?.w.start : undefined, full, key: still ? `say|${p.text}|${s.size}|${s.x}|${s.y}|${s.align ?? ''}` : undefined }, (a) => drawPhrase(a, p, t, s));
}

function drawPhrase(c: CanvasRenderingContext2D, p: Phrase, t: number, s: StatementStyle) {
  const sw = swatch(s.on ?? 'ink');
  const { slots: ss, box } = slots(p, s);
  c.save();
  c.textBaseline = 'alphabetic';
  c.textAlign = 'left';
  if (s.shadow) shadowStyle(c, { height: s.size / 90, strength: 2 * s.shadow });
  const mode = s.mode ?? 'wipe', tq = cadence(t, 2);
  // (chromatic ghosts add light on a dark ground and multiply on paper)
  const ghostOp: GlobalCompositeOperation = s.on === 'bone' ? 'multiply' : 'lighter';
  const ghosts = (text: string, x: number, y: number, off: number, al: number) => {
    if (al <= 0.01) return;
    c.save();
    c.shadowColor = 'transparent'; c.globalCompositeOperation = ghostOp;
    c.fillStyle = rgba(TYPE.ghost, al); c.fillText(text, x - off, y);
    c.fillStyle = sw.accent(al); c.fillText(text, x + off, y);
    c.restore();
  };
  // (each word's reading time is measured, and its line's: legible.ts recordShown)
  const line = ss.map((it) => it.text).join(' ');
  ss.forEach((it, wi) => {
    const pr = Lyrics.wordProgress(it.w, t);
    const since = t - it.w.start, sinceQ = tq - it.w.start;
    const perGlyph = mode === 'glyphs' || mode === 'stroke' || mode === 'snap' || s.exit === 'scatter';
    const n = Math.max(1, perGlyph ? layout(it.text, it.fam, it.size, it.tr * it.size).glyphs.filter((g) => g.ch !== ' ').length : 0);
    const span = entrySpan(mode, it.w, n), a = clamp(since / span);
    // (the motion log: each word's arrival)
    logEnter('word', ARRIVES[mode], it.w.start, it.w.start + span, { text: it.text, mode });
    // leaving: from outAt, each word 0.05 s after the one before
    const out = s.exit && s.outAt !== undefined ? clamp((t - s.outAt - wi * 0.05) / EXIT_DUR[s.exit]) : 0;
    if (out >= 1) return;
    // (a drawn entrance is in once it has run, a slam, a stamp or a rise once the word is said)
    const done = mode === 'slam' || mode === 'stamp' || mode === 'rise' ? pr >= 0.999 : a >= 1;
    c.font = font(it.fam, it.size);
    // (in px of this word's size, after its font: the tracking slots() laid it out with)
    c.letterSpacing = `${it.tr * it.size}px`;
    // unsaid: a faint fill, an outline, or nothing
    if (!done && !out && (s.unsaid ?? 'ghost') !== 'hidden') {
      c.save();
      c.shadowColor = 'transparent';
      if (s.unsaid === 'outline') { c.strokeStyle = sw.type(0.32); c.lineWidth = Math.max(1.5, it.size * 0.018); c.strokeText(it.text, it.x, it.y); }
      else { c.fillStyle = sw.type(s.on === 'bone' ? 0.14 : 0.18); c.fillText(it.text, it.x, it.y); }
      c.restore();
    }
    if (pr <= 0) return;
    const k = mode === 'stamp' ? ease.inQuad(a) : mode === 'wipe' ? EASE.enterSoft(a) : EASE.enter(a);
    const hot = Math.exp(-Math.max(0, t - it.w.end) / 0.3);
    const rest = it.em ? sw.accentType : sw.type;
    c.save();
    c.globalAlpha = mode === 'rise' ? 0.4 + 0.6 * k : mode === 'snap' ? clamp(since / 0.08) : mode === 'slam' || mode === 'stamp' ? Math.min(1, k * 1.6) : 1;
    let dy = 0, sc = 1, rot = 0;
    if (mode === 'rise') dy = (1 - k) * it.size * 0.32;
    // (a slammed word keeps creeping toward the viewer, 3.5% a second, while it holds)
    const lineSlots = mode === 'slam' ? ss.filter((q) => q.y === it.y) : [];
    const slam = mode === 'slam' ? slamBlock(lineSlots, t) : undefined;
    if (slam) sc = slam.scale;
    if (mode === 'stamp') { sc = 1.6 - 0.6 * k; rot = (1 - k) * -0.06; }
    // the stressed word punches as it lands: 1.4x and a heavier stroke, settling in 0.32 s
    const punch = it.em && !out ? 1 - ease.outCubic(clamp(since / 0.32)) : 0;
    sc *= 1 + 0.4 * punch;
    const scaleX = slam?.center ?? it.x + it.width / 2, mid = it.y - it.size * 0.35;
    c.translate(scaleX, mid + dy);
    c.rotate(rot);
    c.scale(sc, sc);
    c.translate(-scaleX, -mid);
    // fresh words are a touch hotter (the accent's light), then settle into their rest colour
    const ink = (al: number) => (hot > 0.05 && !it.em && s.on !== 'bone' && s.on !== 'print' ? mix(rest(al), sw.accent(1), hot * 0.35) : rest(al));
    // a fill, with the punch's heavier stroke in the same ink
    const paint = (text: string, x: number, y: number) => {
      c.fillText(text, x, y);
      if (punch > 0.01) { c.save(); c.shadowColor = 'transparent'; c.lineJoin = 'round'; c.lineWidth = it.size * 0.07 * punch; c.strokeStyle = c.fillStyle; c.strokeText(text, x, y); c.restore(); }
    };
    if (out > 0) leave(c, s.exit!, it, out, wi, ink(1));
    else if (a < 1 && perGlyph && mode !== 'wipe' && mode !== 'slam' && mode !== 'stamp' && mode !== 'rise') {
      c.letterSpacing = '0px';
      const step = glyphStep(it.w, n), L = it.size * 3.2, run = { L: layout(it.text, it.fam, it.size, it.tr * it.size), x: it.x, y: it.y };
      // the letters' moves on the text animator (type.ts), on twos for a pop (tq), the starts spread along the word
      const st = { span: step * (n - 1), jitter: 0.2 };
      const gs = textState(run, mode === 'snap' ? t : tq, mode === 'snap'
        // the letters wide apart about the line's middle (2.2x its width), the tracking snapping shut
        ? [{ at: it.w.start, dur: SNAP_DUR, ease: holdSnap, stagger: { span: 0, jitter: 0 }, origin: [(box[0] + box[2]) / 2, it.y], props: { spread: 1.2 } }]
        // each letter up out of its baseline from nothing (the rise springs a hair past it, EASE.pop; the scale never overshoots)
        : mode === 'glyphs' ? [{ at: it.w.start, dur: POP, ease: EASE.pop, stagger: st, props: { y: 0.35 } }, { at: it.w.start, dur: POP, ease: ease.outCubic, stagger: st, props: { scale: 0 } }, { at: it.w.start, dur: POP / 3, ease: (x: number) => x, stagger: st, props: { opacity: 0 } }]
        // the letter's outline drawn on, then its fill: the fill's share as the animator's opacity
        : [{ at: it.w.start + STROKE, dur: FILL, ease: (x: number) => x, stagger: { span: STROKE_STEP * (n - 1), jitter: 0, ease: (x: number) => x }, props: { opacity: 0 } }]);
      gs.forEach((g, j) => {
        if (!g.ch.trim()) return;
        const gx = g.x - g.w / 2;
        if (mode === 'snap') { c.fillStyle = ink(1); paint(g.ch, gx, it.y); return; }
        if (mode === 'glyphs') {
          if (g.scale <= 0.001) return;
          c.save();
          c.translate(g.x, g.y); c.scale(g.scale, g.scale);
          ghosts(g.ch, -g.w / 2, 0, (1 - g.scale) * it.size * 0.18, (1 - g.scale) * 0.8);
          c.fillStyle = ink(g.opacity);
          paint(g.ch, -g.w / 2, 0);
          c.restore();
          return;
        }
        const kj = clamp((sinceQ - j * STROKE_STEP) / STROKE);
        if (kj <= 0) return;
        c.save();
        c.shadowColor = 'transparent';
        c.setLineDash([L * kj, L * 2]); c.lineDashOffset = 0;
        c.lineWidth = Math.max(2, it.size * 0.03); c.lineJoin = 'round'; c.strokeStyle = ink(1);
        c.strokeText(g.ch, gx, it.y);
        c.restore();
        if (g.opacity > 0) { c.fillStyle = ink(g.opacity); paint(g.ch, gx, it.y); }
      });
    } else {
      if (slam) ghosts(it.text, it.x, it.y, (1 - ease.outCubic(clamp((since - SLAM) / 0.2))) * it.size * 0.12, (1 - clamp((since - SLAM) / 0.2)) * 0.7);
      if (mode === 'wipe' && a < 1) {
        // the mask's edge runs from the word's left to past its right, ink solid behind a soft edge
        // (`fe` wide) and nothing ahead of it: the ghost shows through until the edge passes
        const fe = Math.min(it.width * 0.5, it.size * 0.7), edge = it.x + k * (it.width + fe);
        const g = c.createLinearGradient(edge - fe, 0, edge, 0);
        g.addColorStop(0, ink(1));
        g.addColorStop(1, ink(0));
        c.fillStyle = g;
      } else c.fillStyle = ink(1);
      paint(it.text, it.x, it.y);
    }
    c.restore();
    // (key words, not the narration: a light secondary line, 900 against 300, is legal at display size)
    if (done && !out) markCanvas(c, { text: it.text, box: [it.x, it.y - it.size * 0.78, it.x + it.width, it.y + it.size * 0.12], color: typeColor(s.on, rest(1)), family: it.fam, kind: 'label', line });
  });
  c.restore();
  return box;
}

/**
 * A word leaving, `out` (0..1) of its exit: 'scatter' throws each letter off on its own seeded path (mostly up,
 * 2.4-4.6 em, turning, fast off the mark), 'slice' cuts it along a slash (a 3-frame cut line in the accent) and
 * slides the halves apart, 'ghost' drops it in two frames and lets its afterimage drift up and fade.
 */
function leave(c: CanvasRenderingContext2D, how: Exit, it: Slot, out: number, wi: number, fill: string) {
  c.fillStyle = fill;
  if (how === 'scatter') {
    // each letter thrown off on its own seeded path (mostly up, turning, fast off the mark), the text animator's leave
    c.letterSpacing = '0px';
    const run = { L: layout(it.text, it.fam, it.size, it.tr * it.size), x: it.x, y: it.y }, from = { span: 0.12, jitter: 1, seed: wi };
    const gs = textState(run, out * EXIT_DUR.scatter, [
      { at: 0, dur: 0.33, ease: ease.outQuad, out: true, stagger: from, seed: wi + 3, props: { x: [-2.6, 2.6], y: [-4.6, -1.2], rot: [-1.6, 1.6] } },
      { at: 0.16, dur: 0.17, ease: (x: number) => x * x * (3 - 2 * x), out: true, stagger: from, props: { opacity: 0 } },
    ]);
    for (const g of gs) {
      if (!g.ch.trim()) continue;
      c.save();
      c.globalAlpha *= g.opacity;
      c.translate(g.x, g.y - it.size * 0.35); c.rotate(g.rot);
      c.fillText(g.ch, -g.w / 2, it.size * 0.35);
      c.restore();
    }
    return;
  }
  if (how === 'ghost') {
    const e = ease.outCubic(out);
    c.save(); c.globalAlpha *= 1 - clamp(out * EXIT_DUR.ghost / 0.066); c.fillText(it.text, it.x, it.y); c.restore();
    c.save(); c.shadowColor = 'transparent'; c.globalAlpha *= 0.85 * (1 - out); c.fillStyle = rgba(TYPE.ghost, 1);
    c.fillText(it.text, it.x + (0.08 + 0.25 * e) * it.size, it.y - (0.04 + 0.5 * e) * it.size);
    c.restore();
    return;
  }
  // slice: the cut through the word's middle at a slant, each half sliding its own way along it
  const e = ease.outCubic(out), ang = -0.18, cx = it.x + it.width / 2, cy = it.y - it.size * 0.35;
  const ux = Math.cos(ang), uy = Math.sin(ang), R = it.width + it.size * 2, d = e * it.size * 0.5, nrm = e * it.size * 0.06;
  for (const side of [-1, 1]) {
    c.save();
    c.globalAlpha *= 1 - smoothstep(0.45, 1, out);
    c.beginPath();
    c.moveTo(cx - ux * R, cy - uy * R); c.lineTo(cx + ux * R, cy + uy * R);
    c.lineTo(cx + ux * R - uy * R * side, cy + uy * R + ux * R * side); c.lineTo(cx - ux * R - uy * R * side, cy - uy * R + ux * R * side);
    c.closePath(); c.clip();
    c.fillText(it.text, it.x - ux * d * side - uy * nrm * side, it.y - uy * d * side + ux * nrm * side);
    c.restore();
  }
  if (out * EXIT_DUR.slice < 0.1) {
    c.save(); c.shadowColor = 'transparent'; c.globalCompositeOperation = 'lighter';
    c.strokeStyle = rgba('signal', 1 - (out * EXIT_DUR.slice) / 0.1); c.lineWidth = Math.max(3, it.size * 0.02);
    const r = it.width / 2 + it.size * 0.2;
    c.beginPath(); c.moveTo(cx - ux * r, cy - uy * r); c.lineTo(cx + ux * r, cy + uy * r); c.stroke();
    c.restore();
  }
}

// ---- the figure ----
// The figure that matters, set as the image: digits that roll like a counter's drums (with real carries,
// never a crossfade), the unit set small beside it, a delta chip that lands with the number. P(doom)'s
// odometer: flat, or with `style: 'drums'` each column a drum seen through its window.
//
//   const v = rollValue(f.t, said, 293800, { from: 0.88 });       // counts in 0.6 s, from 88% of it (NaN before)
//   drawFigure(ctx, v, { x: 90, y: 760, size: 300, commas: true, unit: 'people', on: 'ink', accent: true, target: 293800 });
//   drawChip(ctx, '+46% since 2016', { x: 90, y: 820, t: f.t, t0: said, on: 'ink' });

/**
 * The value shown at t when a figure counts in at t0: from `from` of it (default 0.88: a count that starts
 * near its target reads as precise, one from zero as a slot machine) over `dur` s (default 0.6; 0 jumps), on
 * EASE.enterSoft (the drums spin fast, then click into the figure); never past the target. Before t0 it is
 * NaN: the figure is not up (drawFigure draws nothing, or its true value as a ghost), never a held starting
 * value (a 98% standing at "86%" until its word is a false number on screen). At t0 the start is rounded to
 * `decimals` (default: the value's own, up to 3), so the drums start from a figure. `start` instead of `from`:
 * the figure it stood at before (0 for a count, the old figure, the normal), rolled geometrically between two
 * positive figures (the high drums wait while the low ones spin, as P(doom)'s odometer counts), from zero by its
 * power of ten, else straight; give a count from far off its `dur` (2-2.4 s).
 */
export function rollValue(t: number, t0: number | undefined, value: number, o: { from?: number; start?: number; dur?: number; decimals?: number } = {}) {
  if (t0 === undefined) return value;
  const dur = o.dur ?? 0.6, from = o.from ?? 0.88;
  logEnter('figure', 'build', t0, t0 + Math.max(0, dur), { value });
  if (t < t0) return NaN;
  const k = dur > 0 ? EASE.enterSoft(clamp((t - t0) / dur)) : 1;
  if (k >= 1) return value;
  const a = o.start;
  const v = a === undefined ? value * (from + (1 - from) * k)
    : a > 0 && value > 0 ? a * (value / a) ** k
    : a === 0 && value > 0 ? 10 ** (Math.log10(value + 1) * k) - 1
    : a + (value - a) * k;
  if (k > 0) return v;
  const p = 10 ** (o.decimals ?? Math.min(3, (String(parseFloat(value.toFixed(3))).split('.')[1] ?? '').length));
  return Math.round(v * p) / p;
}

export interface FigureStyle {
  x: number;
  /** Baseline. */
  y: number;
  size: number;
  /** Default TYPE.claim. */
  family?: string;
  decimals?: number;
  commas?: boolean;
  prefix?: string;
  /** A unit or noun beside it: '%' at 0.6x, tight; a word ("people", "m") at 0.35x, after a space. */
  unit?: string;
  align?: 'left' | 'center' | 'right';
  on?: Surface;
  /** The figure in the accent (the number that matters). */
  accent?: boolean;
  /**
   * The value it rolls to (or from): its digits set the columns from the first frame, so a roll across
   * a power of ten (88 to 146) never adds a column mid-roll (the new one rolls in from blank), and the
   * figure snaps to whole digits at it. `minDigits` sets the column count directly.
   */
  target?: number;
  minDigits?: number;
  /** false: never a turning drum (every column snaps to its nearest digit); default: rolling unless v is at `target` or on a whole figure. */
  rolling?: boolean;
  /** Before its word (v NaN: rollValue before t0), its true `target` as a faint outline instead of nothing. */
  ghost?: boolean;
  /** A knock-out of the ground in this colour under every glyph as it is drawn (a figure set over a fill): it rolls with its digit, never the target's shape standing behind the drums. */
  knock?: string;
  /** 'drums': each column a drum seen through its window (a lit face shaded to its lips, a leading drum at a grey 0); default flat type. */
  style?: 'flat' | 'drums';
  /** The digits' surface (default flat), and the time it is drawn at (its flames and embers move with it). */
  surface?: GlyphSurface;
  t?: number;
}

/**
 * Draws v as a rolling figure: each digit column turns like a drum (the ones turn smoothly, a column
 * turns only while every column right of it rolls from 9 to 0). Pass rollValue(...) as v to roll it in
 * on its word, and its value as `target`. A negative figure gets a minus sign. Returns the box (before its
 * word too: the box it will stand in). Before its word (v NaN) nothing is drawn, or with `ghost` the true
 * target as a faint outline: a figure never shows a number it is not. `surface` draws it through a GlyphSurface.
 */
export function drawFigure(c: CanvasRenderingContext2D, v: number, s: FigureStyle): Rect4 {
  if (!s.surface) return figure(c, v, s);
  let box: Rect4 | null = null;
  // (a figure at its target stands still: its flames' roots are cached under its setting)
  const still = s.target !== undefined && v === s.target;
  treated(c, s.size, s.t ?? 0, { surface: s.surface, key: still ? `fig|${s.family ?? ''}|${s.size}|${v}|${s.x}|${s.y}|${s.align ?? ''}|${s.unit ?? ''}` : undefined }, (a) => (box = figure(a, v, s)));
  return box!;
}

function figure(c: CanvasRenderingContext2D, v: number, s: FigureStyle): Rect4 {
  const fam = s.family ?? TYPE.claim, size = s.size, dec = s.decimals ?? 0, p10 = 10 ** dec;
  const sw = swatch(s.on ?? 'ink');
  const ink = s.accent ? sw.accentType(1) : sw.type(1);
  // (not up yet, it lays out as its target: the columns and the box are the ones it will stand in)
  const unsaid = !Number.isFinite(v);
  if (unsaid) v = s.target !== undefined && Number.isFinite(s.target) ? s.target : 0;
  let scaled = Math.abs(v) * p10;
  // at rest (at its target, on a whole figure, or told so) every drum stands on a digit: never half-turned
  const atTarget = s.target !== undefined && Math.abs(v - s.target) <= 1e-9 * Math.max(1, Math.abs(s.target));
  if (s.rolling === false || atTarget || Math.abs(scaled - Math.round(scaled)) < 1e-6) scaled = Math.round(scaled);
  const negative = v < 0 && scaled > 0;
  const whole = Math.floor(scaled);
  // (at least one whole digit before the decimal point: 0.5 is drawn "0.5"; as many as the target needs)
  const need = (x: number) => String(Math.max(Math.floor(Math.abs(x) * p10), 1)).length;
  const digits = Math.max(need(whole / p10), s.target !== undefined && Number.isFinite(s.target) ? need(s.target) : 0, s.minDigits ?? 0, dec + 1);
  // the columns, right to left: their position (digit + fraction while it rolls)
  const cols: number[] = [];
  for (let i = 0; i < digits; i++) {
    const per = 10 ** i;
    let pos = Math.floor(scaled / per) % 10;
    pos += i === 0 ? scaled - Math.floor(scaled) : clamp((scaled % per) - (per - 1));
    cols.push(pos);
  }
  // a leading zero is blank (the column's next digit still rolls in from below); a column that is all
  // blank, and a separator right of one, draw nothing
  const lead0 = (i: number) => i > dec && Math.floor(scaled / 10 ** i) === 0;
  const empty = (i: number) => lead0(i) && cols[i]! - Math.floor(cols[i]!) <= 0.001;
  // the characters left to right, with separators
  const chars: ({ col: number } | { ch: string; after: number })[] = [];
  for (let i = digits - 1; i >= 0; i--) {
    chars.push({ col: i });
    if (dec && i === dec) chars.push({ ch: '.', after: i });
    else if (s.commas && i > dec && (i - dec) % 3 === 0) chars.push({ ch: ',', after: i });
  }
  const drums = s.style === 'drums' && !unsaid;
  const dw = layout('0', fam, size).width * (drums ? 1.22 : 1.02);
  const glyphW = (ch: { col: number } | { ch: string }) => ('col' in ch ? dw : layout(ch.ch, fam, size).width * 0.9);
  const sign = negative ? '\u2212' : '', signW = sign ? layout(sign, fam, size).width : 0;
  const pre = s.prefix ? layout(s.prefix, fam, size).width : 0;
  const numW = signW + pre + chars.reduce((a, ch) => a + glyphW(ch), 0);
  const uSize = size * 0.35, uGap = s.unit === '%' ? size * 0.02 : size * 0.12;
  const unitW = s.unit ? (s.unit === '%' ? layout('%', fam, size * 0.6).width : layout(s.unit, TYPE.label, uSize).width) + uGap : 0;
  const total = numW + unitW;
  let x = s.align === 'center' ? s.x - total / 2 : s.align === 'right' ? s.x - total : s.x;
  const x0 = x;
  const text = `${sign}${s.prefix ?? ''}${(whole / p10).toFixed(dec)}${s.unit ?? ''}`, capTop = s.y - size * 0.74, capH = size * 0.86;
  const box = [x0, capTop, x0 + total, s.y] as [number, number, number, number];
  if (unsaid && (!s.ghost || s.target === undefined)) return box;
  // a figure is filled; one not up yet (with `ghost`) is its true value as a faint outline
  const paint = (ch: string, px: number, py: number) => {
    if (unsaid) return c.strokeText(ch, px, py);
    if (s.knock) { c.save(); c.strokeStyle = s.knock; c.lineWidth = size * 0.14; c.lineJoin = 'round'; c.strokeText(ch, px, py); c.restore(); }
    c.fillText(ch, px, py);
  };
  c.save();
  c.font = font(fam, size);
  c.textBaseline = 'alphabetic';
  c.textAlign = 'left';
  c.fillStyle = ink;
  if (unsaid) { c.strokeStyle = sw.type(0.32); c.lineWidth = Math.max(1.5, size * 0.018); }
  if (sign) { paint(sign, x, s.y); x += signW; }
  if (s.prefix) { paint(s.prefix, x, s.y); x += pre; }
  for (const ch of chars) {
    if ('ch' in ch) { if (!empty(ch.after)) paint(ch.ch, x, s.y); x += glyphW(ch); continue; }
    // (a knocked-out digit travels its knock's width further: its rim never shows in the window's margin)
    const pos = cols[ch.col]!, d = Math.floor(pos) % 10, f = pos - Math.floor(pos), step = capH * 1.2 + (s.knock ? size * 0.14 : 0);
    c.save();
    const win: [number, number, number, number] = [x + size * 0.03, capTop - size * 0.1, dw - size * 0.06, capH + size * 0.2];
    // (a drum: its window's face, lit on paper, dark on ink, under a soft contact shadow)
    if (drums) {
      c.save();
      const face = () => { c.beginPath(); c.roundRect(win[0], win[1], win[2], win[3], size * 0.05); c.fill(); };
      castShadow(c, face, { height: size / 400 });
      c.fillStyle = s.on === 'bone' ? '#FBFAF6' : rgba('ink2');
      face();
      c.restore();
    }
    c.beginPath(); if (drums) c.rect(win[0], win[1], win[2], win[3]); else c.rect(x - 2, capTop - size * 0.08, dw + 4, capH + size * 0.16); c.clip();
    // the digit leaving upward (none for a leading zero: a drum's stands at a grey 0), the next arriving from below
    if (!lead0(ch.col)) paint(String(d), x + (dw - layout(String(d), fam, size).width) / 2, s.y - f * step);
    else if (drums) { c.fillStyle = sw.rule(0.6); paint('0', x + (dw - layout('0', fam, size).width) / 2, s.y - f * step); c.fillStyle = ink; }
    if (f > 0.001) paint(String((d + 1) % 10), x + (dw - layout(String((d + 1) % 10), fam, size).width) / 2, s.y + (1 - f) * step);
    if (drums) {
      // the cylinder turning away to its lips, top and bottom
      const g = c.createLinearGradient(0, win[1], 0, win[1] + win[3]), sh = s.on === 'bone' ? '30,26,20' : '0,0,0';
      g.addColorStop(0, `rgba(${sh},0.55)`); g.addColorStop(0.28, `rgba(${sh},0)`); g.addColorStop(0.72, `rgba(${sh},0)`); g.addColorStop(1, `rgba(${sh},0.55)`);
      c.fillStyle = g; c.fillRect(win[0], win[1], win[2], win[3]);
      c.fillStyle = ink;
    }
    c.restore();
    x += dw;
  }
  if (s.unit === '%') { c.font = font(fam, size * 0.6); paint('%', x + uGap, s.y - size * 0.02); }
  else if (s.unit) { c.font = font(TYPE.label, uSize); paint(s.unit, x + uGap, s.y); }
  c.restore();
  // (a ghost is not type up on screen: nothing to check)
  if (unsaid) return box;
  // (the box marked is the figure as drawn: blank leading columns are not type)
  const lead = chars.slice(0, Math.max(0, chars.findIndex((ch) => 'col' in ch && !empty(ch.col)))).reduce((a, ch) => a + glyphW(ch), 0);
  const bx0 = x0 + (sign || s.prefix ? 0 : lead);
  markCanvas(c, { text, box: [bx0, capTop, x0 + total, s.y], color: typeColor(s.on, ink), family: fam, kind: 'label' });
  return box;
}

/**
 * A delta chip ("+46% since 2016"): a solid accent tag in TYPE.label (default 44 px) that drops into place on
 * its word (t0) on EASE.enter in 0.25 s, never a ghost; on 'print' its text is printed in the type ink over
 * the accent on paper, and knocked out of it on slate. Returns its box.
 */
export function drawChip(c: CanvasRenderingContext2D, text: string, o: { x: number; y: number; t: number; t0?: number; size?: number; on?: Surface; align?: 'left' | 'center' | 'right' }) {
  logEnter('chip', 'move', o.t0, (o.t0 ?? 0) + 0.25, { text });
  if (o.t0 !== undefined && o.t < o.t0) return null;
  const k = o.t0 === undefined ? 1 : EASE.enter(clamp((o.t - o.t0) / 0.25));
  const size = o.size ?? 44, fam = TYPE.label, sw = swatch(o.on ?? 'ink');
  const w = layout(text, fam, size).width + size * 0.9, h = size * 1.45;
  const x = o.align === 'center' ? o.x - w / 2 : o.align === 'right' ? o.x - w : o.x;
  const y = o.y - (1 - k) * size * 0.6;
  c.save();
  c.globalAlpha = k;
  c.fillStyle = sw.accent(1);
  c.beginPath(); c.roundRect(x, y, w, h, size * 0.18); c.fill();
  // (its text in the ground's colour on a dark ground, in ink on paper: bone on the accent cannot be read;
  // on a print plate's paper the type ink overprints the accent, on its slate the text is knocked out)
  const knock = o.on === 'print' && printPlateDark();
  const ink = o.on === 'print' ? (knock ? 'rgba(0,0,0,1)' : sw.type(1)) : o.on === 'bone' ? sw.type(1) : sw.ground(1);
  c.fillStyle = ink;
  if (knock) { c.globalCompositeOperation = 'destination-out'; c.fillStyle = 'rgba(0,0,255,1)'; }
  else if (o.on === 'print') c.globalCompositeOperation = 'lighter';
  c.font = font(fam, size); c.textBaseline = 'middle';
  c.fillText(text, x + size * 0.45, y + h / 2 + size * 0.04);
  c.restore();
  if (k >= 1) markCanvas(c, { text, box: [x + size * 0.45, y + h / 2 - size * 0.34, x + w - size * 0.45, y + h / 2 + size * 0.42], color: typeColor(o.on, ink), family: fam, kind: 'label' });
  return [x, y, x + w, y + h] as [number, number, number, number];
}

// ---- the title pairing: a hero word, a modifier tucked on it, a tag ----

export interface WordPairOpts {
  /** The hero's size, px (default 150). */
  size?: number;
  /** The hero's face (default TYPE.claim, a heavy grotesque). */
  family?: string;
  /** The modifier's face (default TYPE.label: the kicker's light grotesk); TYPE.tag (or TYPE.key) for the pairing's tucked script. */
  modFamily?: string;
  /** The modifier's size as a share of the hero's (default 0.3). */
  modScale?: number;
  /** Where the modifier tucks: 'tr' (default: over the hero's right shoulder, nested on its lowercase), 'tl', 'br', 'bl' (under its foot), 'above', 'below'; one wider than the letters it would sit on clears their ascenders or descenders). */
  corner?: 'tr' | 'tl' | 'br' | 'bl' | 'above' | 'below';
  /** The hero's colour (default '#1E1C18', a warm black) and the modifier's (default the hero's): a palette role or a colour. */
  colour?: string;
  modColour?: string;
  /** (x, y) is the hero's baseline at its centre (default), left or right end. */
  align?: 'center' | 'left' | 'right';
  /** The hero's entrance on t0: 'slide' in from `from` (default), 'rise' up out of its baseline, 'wipe' left to right, 'none'. Type never overshoots. */
  in?: 'slide' | 'rise' | 'wipe' | 'none';
  from?: 'left' | 'right';
  /** The modifier lands this long after the hero, s (default 0.1; negative: before it, as "no" lands before "plan"). */
  modDelay?: number;
  /** The soft drop shadow under the type (default true). */
  shadow?: boolean;
  /** When the pair leaves (a quick slide back out the way it came, 0.18 s), or never. */
  outAt?: number;
}

type Rect4 = [number, number, number, number];
export interface WordPairBox { box: Rect4; hero: Rect4; mod: Rect4 | null }

/** A palette role ('signal', 'bone'...) or a '#RRGGBB' colour, as CSS. */
const cssOf = (colour: string) => (HEX as Record<string, string>)[colour] ?? colour;

/**
 * The beat's key word set as the image, a tiny modifier tucked onto it: the hero heavy and large, the modifier at a
 * third of its size nested on its corner (the font pairing of craft card eng-font-pair: one subject word, its
 * kicker or script word tucked on it). The hero slides in from the side (or rises, or wipes) on t0 and the modifier
 * follows; both carry a soft drop shadow. Returns the boxes, or null before either lands. Keep it above y 1340: the
 * factory captions the narration in y 1366..1496.
 */
export function wordPair(c: CanvasRenderingContext2D, hero: string, modifier: string | null | undefined, x: number, y: number, t: number, t0: number, o: WordPairOpts = {}): WordPairBox | null {
  const size = o.size ?? 150, fam = o.family ?? TYPE.claim, mfam = o.modFamily ?? TYPE.label, ms = size * (o.modScale ?? 0.3);
  const L = layout(hero, fam, size), wv = L.width, align = o.align ?? 'center';
  const x0 = align === 'center' ? x - wv / 2 : align === 'right' ? x - wv : x, cap = size * 0.72, xh = size * 0.53;
  const heroBox: Rect4 = [x0, y - cap, wv, cap + size * 0.2];
  const mod = modifier ? String(modifier) : '', mw = mod ? layout(mod, mfam, ms).width : 0, corner = o.corner ?? 'tr';
  // the modifier's baseline origin: nested on the hero's lowercase at the top corners, under its foot at the bottom ones;
  // a modifier wider than the run of letters it would sit on (no ascender over it, no descender under it) clears them instead
  const top = corner === 'tr' || corner === 'tl', end = corner === 'tr' || corner === 'br';
  const low = top ? /[acegmnopqrsuvwxyz]/ : /[a-fhik-or-xzA-Z0-9]/, chars = [...hero];
  let n = 0;
  while (n < chars.length && low.test(chars[end ? chars.length - 1 - n : n]!)) n++;
  const runW = n === chars.length ? wv : end ? wv - layout(chars.slice(0, chars.length - n).join(''), fam, size).width : layout(chars.slice(0, n).join(''), fam, size).width;
  const nests = corner === 'below' ? n === chars.length : mw <= runW - size * (top ? 0.16 : 0.04);
  const inset = nests && top ? size * 0.12 : 0;
  const mx = corner === 'above' || corner === 'below' ? x0 + (wv - mw) / 2 : end ? x0 + wv - mw - inset : x0 + inset;
  const my = top ? (nests ? y - xh - size * 0.1 : y - cap - ms * 0.3) : corner === 'above' ? y - cap - ms * 0.35 : nests ? y + ms * 1.05 : y + size * 0.24 + ms * 0.8;
  const modBox: Rect4 | null = mod ? [mx, my - ms * 0.75, mw, ms * 0.95] : null;
  const tm = t0 + (o.modDelay ?? 0.1), first = Math.min(t0, mod ? tm : t0);
  if (t < first) return null;
  const outK = o.outAt !== undefined && t >= o.outAt ? EASE.exit(clamp((t - o.outAt) / 0.18)) : 0;
  if (outK >= 1) return null;
  logEnter(hero, 'move', t0, t0 + 0.35, { what: 'word' });
  const dir = (o.from ?? 'right') === 'right' ? 1 : -1;
  c.save();
  c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  if (o.shadow ?? true) shadowStyle(c, { height: size / 300, strength: 0.7 });
  const exitDx = outK * dir * (W * 0.7);
  if (t >= t0) {
    const u = t - t0, e = EASE.enter(clamp(u / 0.32)), kind = o.in ?? 'slide';
    c.save();
    c.fillStyle = cssOf(o.colour ?? '#1E1C18'); c.font = font(fam, size);
    if (kind === 'slide') { c.globalAlpha *= clamp(u / 0.12); c.fillText(hero, x0 + dir * (1 - e) * size * 2.2 + exitDx, y); }
    else if (kind === 'rise') {
      c.beginPath(); c.rect(x0 - size, y - cap - size * 0.4, wv + 2 * size, cap + size * 0.65); c.clip();
      c.fillText(hero, x0 + exitDx, y + (1 - e) * size * 1.05);
    } else if (kind === 'wipe') {
      c.beginPath(); c.rect(x0 - size * 0.2, y - cap - size * 0.4, (wv + size * 0.4) * e, cap + size); c.clip();
      c.fillText(hero, x0 + exitDx, y);
    } else c.fillText(hero, x0 + exitDx, y);
    c.restore();
  }
  if (mod && t >= tm) {
    const u = t - tm, e = EASE.enter(clamp(u / 0.25));
    c.globalAlpha *= clamp(u / 0.1);
    c.fillStyle = cssOf(o.modColour ?? o.colour ?? '#1E1C18'); c.font = font(mfam, ms);
    c.fillText(mod, mx + exitDx, my + (1 - e) * ms * 0.5);
  }
  c.restore();
  const bx = Math.min(heroBox[0], modBox?.[0] ?? Infinity), by = Math.min(heroBox[1], modBox?.[1] ?? Infinity);
  const ex = Math.max(heroBox[0] + heroBox[2], modBox ? modBox[0] + modBox[2] : -Infinity), ey = Math.max(heroBox[1] + heroBox[3], modBox ? modBox[1] + modBox[3] : -Infinity);
  return { box: [bx, by, ex - bx, ey - by], hero: heroBox, mod: modBox };
}

/** How a typeTag is made: set in the script face, written by hand, or printed on a die-cut sticker. */
export type TagStyle = 'script' | 'hand' | 'sticker';

/**
 * A tag on a title (the type-roles pairing: a small kicker, the heavy hero, a tag offset below-right over the hero's
 * baseline by 20-40% of its own height; or a sticker touching the letters). `text` with its baseline's left end at
 * (x, y) (a sticker: its lower-left corner), from t0:
 *   'script'   TYPE.tag (Carattere) in the accent, upright, rising 0.2 em into place over 0.25 s
 *   'hand'     written on by a marker (ink.ts inkWrite, its joined-up 'script' font), in the accent, on twos
 *   'sticker'  a die-cut sticker: TYPE.label at 700 on an accent pill with a paper rim and a soft contact shadow,
 *              popping in 0.15 s with a 12% overshoot (a sticker is an object: it may overshoot; type never does)
 * `size` is the tag's em (default 72, 'hand' 84; a sticker's text 40). Returns its box [x0, y0, x1, y1], null before t0.
 */
export function typeTag(c: CanvasRenderingContext2D, text: string, x: number, y: number, t: number, t0: number | undefined, o: { style?: TagStyle; size?: number; on?: Surface; keyline?: boolean } = {}) {
  const style = o.style ?? 'script', on = o.on ?? 'bone', sw = swatch(on);
  if (style === 'hand') return inkWrite(c, text, x, y, t, t0, { font: 'script', size: o.size ?? 84, ink: 'accent', on });
  logEnter('tag', style === 'sticker' ? 'pop' : 'move', t0, (t0 ?? 0) + (style === 'sticker' ? 0.15 : 0.25), { text, style });
  if (t0 !== undefined && t < t0) return null;
  const u = t0 === undefined ? 1 : t - t0;
  c.save();
  if (style === 'script') {
    const size = o.size ?? 72, fam = TYPE.tag, w = layout(text, fam, size).width, k = EASE.enter(clamp(u / 0.25));
    c.translate(x, y + (1 - k) * size * 0.2);
    c.globalAlpha *= clamp(u / 0.12);
    c.font = font(fam, size); c.textBaseline = 'alphabetic'; c.fillStyle = sw.accentType(1);
    // (on a coloured sheet the accent script gets a dark keyline under it: thin red on blue does not read)
    if (o.keyline) { c.save(); c.lineJoin = 'round'; c.lineWidth = size * 0.1; c.strokeStyle = 'rgba(14,10,24,0.92)'; c.strokeText(text, 0, 0); c.restore(); }
    c.fillText(text, 0, 0);
    if (k >= 1) markCanvas(c, { text, box: [0, -size * 0.7, w, size * 0.2], color: typeColor(on, sw.accentType(1)), family: fam, kind: 'label' });
    c.restore();
    return [x, y - size * 0.7, x + w, y + size * 0.2] as Rect4;
  }
  const size = o.size ?? 40, fam = TYPE.label.replace(/-\d{3}$/, '-700'), w = layout(text, fam, size).width + size * 1.1, h = size * 1.6, rim = size * 0.16;
  // (the pop: 0 to 1 in 0.15 s on an out-back 12% over the mark)
  const k = clamp(u / 0.15), sc = k >= 1 ? 1 : Math.max(0, ease.outBack(k, 2.3));
  c.translate(x + w / 2, y - h / 2); c.scale(sc, sc);
  c.fillStyle = 'rgba(20,16,10,0.28)'; c.filter = `blur(${size * 0.18}px)`;
  c.beginPath(); c.roundRect(-w / 2 - rim, -h / 2 - rim + size * 0.12, w + rim * 2, h + rim * 2, h / 2 + rim); c.fill();
  c.filter = 'none';
  c.fillStyle = '#FBF8F1'; c.beginPath(); c.roundRect(-w / 2 - rim, -h / 2 - rim, w + rim * 2, h + rim * 2, h / 2 + rim); c.fill();
  c.fillStyle = sw.accent(1); c.beginPath(); c.roundRect(-w / 2, -h / 2, w, h, h / 2); c.fill();
  // (the text in the paper's colour on the accent: bone on a mid accent reads where ink would muddy it; on a light one, ink)
  const bone = rgba('bone'), ink = contrast(luminance(typeColor('ink', bone)), luminance(typeColor('ink', sw.accent(1)))) < 3 ? rgba('ink') : bone;
  c.font = font(fam, size); c.textBaseline = 'middle'; c.textAlign = 'center'; c.fillStyle = ink;
  c.fillText(text, 0, size * 0.05);
  if (k >= 1) markCanvas(c, { text, box: [-w / 2 + size * 0.55, -size * 0.4, w / 2 - size * 0.55, size * 0.4], color: typeColor('ink', ink), family: fam, kind: 'label' });
  c.restore();
  return [x - rim, y - h - rim, x + w + rim, y + rim] as Rect4;
}

// ---- letters that fly to their new word ----
// The same letters, a new meaning. A scam domain one letter off the real one ("rnicrosoft.com" to
// "microsoft.com": the r and the n fold into the m), an acronym unpacked to its words ("GPU" to "Graphics /
// Processing / Unit": each initial travels to its word and the rest rise in), a name that hides another. Each
// letter of the first word is paired with one of the next: identical letters that keep their order first, then
// identical letters out of order, each with its nearest twin; the rest in order (a letter that changes swaps
// mid-flight, in the accent); leftovers fold into the letter they became or rise away, newcomers rise in. The
// nearest-twin pass follows Remocn's kinetic-morph-text (MIT, registry/remocn/kinetic-morph-text:
// matchKineticMorphGlyphs), as do the ease, the stagger and the echoes; the orbit every letter takes there is
// left out: a letter that stays stays.
//
//   glyphFlight(c, 'rnicrosoft.com', 'microsoft.com', tf, said('real'), { x: 540, y: 760, size: 120, trails: 2 });


interface Glyph { ch: string; x: number; y: number; w: number }
/** A letter's pairing: its index in the first word, in the next (either may be missing), and the letter. */
export interface GlyphPair { from?: number; to?: number; ch: string }

/**
 * Identical letters that keep their order first (the longest common run of letters, so "icrosoft.com" stays put
 * under "rnicrosoft.com"), then identical letters out of order, each target taking its nearest unused twin (an
 * anagram's letters trading places), then the rest in order; a source left over goes alone.
 */
function pairGlyphs(a: Glyph[], b: Glyph[]): GlyphPair[] {
  // longest common subsequence: L[i][j] = its length over a[i..], b[j..]
  const L = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i]![j] = a[i]!.ch === b[j]!.ch ? L[i + 1]![j + 1]! + 1 : Math.max(L[i + 1]![j]!, L[i]![j + 1]!);
  const twin = new Array<number>(b.length).fill(-1), unused = new Set(a.map((_, i) => i));
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i]!.ch === b[j]!.ch) { twin[j] = i; unused.delete(i); i++; j++; } else if (L[i + 1]![j]! >= L[i]![j + 1]!) i++; else j++;
  }
  b.forEach((g, j) => {
    if (twin[j]! >= 0) return;
    let best = -1, d = Infinity;
    for (const i of unused) {
      if (a[i]!.ch !== g.ch) continue;
      const di = Math.hypot(a[i]!.x - g.x, (a[i]!.y - g.y) * 2);
      if (di < d) { d = di; best = i; }
    }
    if (best >= 0) { twin[j] = best; unused.delete(best); }
  });
  const rest = [...unused];
  const out: GlyphPair[] = b.map((g, j) => {
    const i = twin[j]! >= 0 ? twin[j]! : rest.shift();
    return { from: i, to: j, ch: g.ch };
  });
  for (const i of rest) out.push({ from: i, ch: a[i]!.ch });
  return out;
}

/** A word's letters where a monospaced setting puts them, each line centred (spaces left out): to pair by place without a font. */
const mono = (s: string): Glyph[] => s.split('\n').flatMap((line, row) => Array.from(line).map((ch, i) => ({ ch, x: i - (Array.from(line).length - 1) / 2, y: row, w: 1 })).filter((g) => g.ch !== ' '));

/**
 * How the letters of `from` pair with those of `to` (lines split at '\n', spaces left out; indices count the
 * letters that are not spaces): identical letters that keep their order first, then identical letters out of
 * order, each with its nearest twin as a centred monospaced setting places them, then the rest in order; a letter of `from` left over has no `to`, a newcomer no `from`.
 */
export function matchGlyphs(from: string, to: string): GlyphPair[] {
  return pairGlyphs(mono(from), mono(to));
}

/** in-out, slow off and onto the mark (Remocn's bezier(.65, 0, .25, 1)). */
const FLY = bezierEase(0.65, 0, 0.25, 1);
const warned = new Set<string>();

/**
 * `from` set at (x, y) (its first baseline; centred on x, or `align: 'left'`), its letters flying to `to` from
 * t0 (the word that names the change) over `dur` s (default 1.2), each letter `stagger` of the window later
 * than the first at most (default 0.12, seeded), on bezier(.65, 0, .25, 1): a letter that moves left arcs up
 * and one that moves right arcs down, so two that trade places pass; a letter that changes lifts and swaps
 * halfway, landing in the accent (`accent: false` keeps it in the type; `moved: true` also accents a letter that lands
 * a letter or more from where it stood, an anagram's movers); a letter left over folds into the
 * changed letter it is next to (the r and n becoming an m) or rises away; a newcomer rises in. `trails` (0-3)
 * echoes each mover's outline 1.5 frames apart. Lines split at '\n' (an acronym unpacked to its words, a line
 * each), `size` px apart by 1.12. A letter in flight is out of focus by its speed, sharpening as it lands (one
 * fading in or out is soft until whole). Draw it on a layer opted into `subframe` while it flies (its letters cross
 * the frame fast). Before t0 `from` stands, after it `to`; with no t0, `to` stands. Two letter paths crossing,
 * or a word that holds under 0.7 s before its entry ends, are reported in the BROWSER LOG. Returns `to`'s box.
 */
export function glyphFlight(c: CanvasRenderingContext2D, from: string, to: string, t: number, t0: number | undefined, o: { x: number; y: number; size: number; family?: string; dur?: number; stagger?: number; trails?: 0 | 1 | 2 | 3; on?: Surface; align?: 'center' | 'left'; accent?: boolean; moved?: boolean; tracking?: number }) {
  const fam = o.family ?? TYPE.claim, size = o.size, dur = Math.max(1e-3, o.dur ?? 1.2), st = clamp(o.stagger ?? 0.12, 0, 0.5), sw = swatch(o.on ?? 'ink');
  const lead = size * 1.12, track = (o.tracking ?? -0.02) * size;
  // each word's letters where the font sets them
  const set = (s: string): { glyphs: Glyph[]; lines: { text: string; x: number; y: number; w: number }[] } => {
    const glyphs: Glyph[] = [], lines: { text: string; x: number; y: number; w: number }[] = [];
    s.split('\n').forEach((line, row) => {
      const lay = layout(line, fam, size, track), x0 = o.align === 'left' ? o.x : o.x - lay.width / 2, y = o.y + row * lead;
      lines.push({ text: line, x: x0, y, w: lay.width });
      for (const g of lay.glyphs) if (g.ch !== ' ') glyphs.push({ ch: g.ch, x: x0 + g.x, y, w: g.w });
    });
    return { glyphs, lines };
  };
  const A = set(from), B = set(to), pairs = pairGlyphs(A.glyphs, B.glyphs);
  logEnter('word', 'move', t0, (t0 ?? 0) + dur, { via: 'glyphFlight', text: to });
  const key = `${from}>${to}`;
  if (!warned.has(key)) {
    warned.add(key);
    // (two moving letters on one line that trade order cross; their arcs part them, but more crossings than letters is a scramble)
    const movers = pairs.filter((p) => p.from !== undefined && p.to !== undefined && Math.abs(A.glyphs[p.from]!.x - B.glyphs[p.to]!.x) > 1);
    let cross = 0;
    for (let i = 0; i < movers.length; i++) for (let j = i + 1; j < movers.length; j++) {
      const a = movers[i]!, b = movers[j]!, fa = A.glyphs[a.from!]!, fb = A.glyphs[b.from!]!, ta = B.glyphs[a.to!]!, tb = B.glyphs[b.to!]!;
      if (fa.y === fb.y && ta.y === tb.y && (fa.x - fb.x) * (ta.x - tb.x) < 0) cross++;
    }
    if (cross > Math.max(2, pairs.length)) console.warn(`glyphFlight: "${from}" to "${to}": ${cross} letter paths cross; a flight reads when most letters keep their order (an anagram's few trades)`);
    const span = motionSpan();
    if (t0 !== undefined && span && t0 + dur + 0.7 > span[1]) console.warn(`glyphFlight: "${to}" lands ${(span[1] - t0 - dur).toFixed(2)} s before its entry ends: hold the new word at least 0.7 s`);
  }
  const u = t0 === undefined ? 1 : (t - t0) / dur;
  const accent = o.accent ?? true, ink = sw.type(1), hot = sw.accentType(1);
  const box = (L: typeof B.lines): [number, number, number, number] => [Math.min(...L.map((l) => l.x)), L[0]!.y - size * 0.76, Math.max(...L.map((l) => l.x + l.w)), L[L.length - 1]!.y + size * 0.22];
  c.save();
  c.font = font(fam, size); c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  // (a still word is one run, its kerning kept, and is checked as a label)
  const still = (L: typeof A.lines, glyphs: Glyph[], tint?: (i: number) => boolean) => {
    glyphs.forEach((g, i) => { c.fillStyle = tint?.(i) ? hot : ink; c.fillText(g.ch, g.x, g.y); });
    for (const l of L) if (l.text.trim()) markCanvas(c, { text: l.text, box: [l.x, l.y - size * 0.76, l.x + l.w, l.y + size * 0.22], color: typeColor(o.on, ink), family: fam, kind: 'label' });
  };
  // (`moved`: a letter that lands a letter or more from where it stood counts as changed too: an anagram's accent)
  const changed = new Set(pairs.filter((p) => p.to !== undefined && p.from !== undefined && (A.glyphs[p.from]!.ch !== p.ch || (o.moved === true && Math.abs(A.glyphs[p.from]!.x - B.glyphs[p.to]!.x) > size * 0.3))).map((p) => p.to!));
  if (u <= 0) { still(A.lines, A.glyphs); c.restore(); return box(A.lines); }
  if (u >= 1) { still(B.lines, B.glyphs, (i) => accent && changed.has(i)); c.restore(); return box(B.lines); }
  // where each letter is at a time u of the flight: [x, y, alpha of its first letter, alpha of its second, the second's letter]
  const pose = (p: GlyphPair, i: number, uu: number) => {
    const q = clamp((uu - hash(i, 11) * st) / (1 - st)), e = FLY(q), arc = Math.sin(Math.PI * e);
    const a = p.from !== undefined ? A.glyphs[p.from]! : null, b = p.to !== undefined ? B.glyphs[p.to]! : null;
    if (a && b) {
      const dx = b.x - a.x, swap = a.ch !== b.ch;
      // (left movers arc up, right movers down, by up to half the size; a letter that only changes lifts)
      const lift = swap && Math.abs(dx) < size * 0.3 ? -size * 0.45 : Math.sign(dx) * Math.min(Math.abs(dx) * 0.3, size * 0.5);
      const blend = swap ? smoothstep(0.36, 0.64, q) : 1;
      return { x: lerp(a.x, b.x, e), y: lerp(a.y, b.y, e) + lift * arc, first: swap ? 1 - blend : 1, second: swap ? blend : 0, a, b, swap };
    }
    if (a) {
      // a leftover folds into the changed letter it sits next to (within 1.5 em), or rises away
      const near = pairs.filter((x) => x.from !== undefined && x.to !== undefined && A.glyphs[x.from]!.ch !== x.ch).map((x) => ({ s: A.glyphs[x.from!]!, d: B.glyphs[x.to!]! })).filter((x) => Math.abs(x.s.x - a.x) < size * 1.5 && x.s.y === a.y).sort((m, n) => Math.abs(m.s.x - a.x) - Math.abs(n.s.x - a.x))[0];
      const tx = near ? near.d.x : a.x, ty = near ? near.d.y : a.y - size * 0.8;
      return { x: lerp(a.x, tx, e), y: lerp(a.y, ty, e) - (near ? size * 0.3 * arc : 0), first: 1 - smoothstep(0.15, 0.75, q), second: 0, a, b: null, swap: false };
    }
    return { x: b!.x, y: b!.y + size * 0.45 * (1 - e), first: 0, second: smoothstep(0, 0.45, q), a: null, b, swap: false };
  };
  const trails = o.trails ?? 0;
  pairs.forEach((p, i) => {
    // echoes of the outline where it was 1.5, 3 and 4.5 frames ago, fading
    for (let j = trails; j >= 1; j--) {
      const q = pose(p, i, u - (j * 1.5) / 30 / dur), now = pose(p, i, u);
      if (Math.hypot(q.x - now.x, q.y - now.y) < 2) continue;
      c.strokeStyle = sw.type(0.3 / j); c.lineWidth = 2;
      c.strokeText((q.second > q.first ? q.b?.ch : q.a?.ch) ?? p.ch, q.x, q.y);
    }
    const s = pose(p, i, u), was = pose(p, i, u - 1 / 60 / dur);
    // (Remocn's focus resolve: a letter in flight is out of focus by its speed, and one fading in or out by how far
    // it is from whole, so even a still without motion blur reads which letters are moving and where to)
    const speed = Math.hypot(s.x - was.x, s.y - was.y), soft = (k: number) => Math.min(size * 0.06, speed * 0.3 + (1 - k) * size * 0.05);
    const draw = (ch: string, k: number) => { const b = soft(k); c.filter = b > 0.4 ? `blur(${b.toFixed(1)}px)` : 'none'; c.fillText(ch, s.x, s.y); };
    if (s.a && s.first > 0.01) { c.fillStyle = s.b ? (accent && !s.swap && o.moved === true && changed.has(p.to!) ? sw.accentType(s.first) : sw.type(s.first)) : sw.rule(s.first); draw(s.a.ch, s.first); }
    if (s.b && s.second > 0.01) { c.fillStyle = (s.swap || (o.moved === true && changed.has(p.to!))) && accent ? sw.accentType(s.second) : sw.type(s.second); draw(s.b.ch, s.second); }
    c.filter = 'none';
  });
  c.restore();
  return box(B.lines);
}

// ---- a card turned over on its word ----
// The guess, then the answer. Canvas2D, so a face is any drawing: a real picture through mediaCanvas(m)
// (loadImage(url, { canvas: true })), a figure, a line of key words.
//
//   flipCard(c, [140, 420, 800, 1000], tf, said('actually'), (c, w, h) => c.drawImage(mediaCanvas(guess), 0, 0, w, h),
//            (c, w, h) => c.drawImage(mediaCanvas(answer), 0, 0, w, h));


type Rect = [number, number, number, number];
/** Draws one face of the card in its own box: [0, 0] to [w, h]. */
export type Face = (c: CanvasRenderingContext2D, w: number, h: number) => void;

/**
 * A card [x, y, w, h] that turns over about its vertical axis from t0 over `dur` s (default 0.7; 0.5-1) on
 * EASE.enterSoft: the front narrows by cos θ with its near edge drawn taller (a hint of perspective) and darkening
 * toward edge-on, the back comes round from 90°, and a soft shadow narrows and widens under it. Before t0 the
 * front holds (the guess, 1-1.5 s); after, the back (the answer, 0.8-2 s). `radius` rounds its corners (default
 * 18). Returns the angle (0..PI).
 */
export function flipCard(c: CanvasRenderingContext2D, [x, y, w, h]: Rect, t: number, t0: number | undefined, front: Face, back: Face, o: { dur?: number; radius?: number } = {}) {
  // (the motion log: the answer arriving as the card turns, narrowing to edge-on and back)
  logEnter('card', 'scale', t0, (t0 ?? 0) + (o.dur ?? 0.7), { via: 'flipCard' });
  const k = t0 === undefined ? 0 : EASE.enterSoft(clamp((t - t0) / (o.dur ?? 0.7)));
  const th = Math.PI * k, cs = Math.cos(th), sx = Math.max(0.002, Math.abs(cs)), edge = Math.sin(th);
  const cx = x + w / 2, cy = y + h / 2, r = o.radius ?? 18;
  c.save();
  // the shadow on the ground, as wide as the card is now
  c.fillStyle = 'rgba(0,0,0,0.45)';
  c.filter = 'blur(18px)';
  c.beginPath(); c.ellipse(cx, y + h + 26, (w / 2) * sx + 20, 22, 0, 0, Math.PI * 2); c.fill();
  c.filter = 'none';
  c.translate(cx, cy);
  // (the edge turning toward the viewer stands taller: a vertical shear that changes sign at edge-on)
  c.transform(sx, 0.1 * edge * Math.sign(cs || 1), 0, 1, 0, 0);
  c.translate(-w / 2, -h / 2);
  c.beginPath(); c.roundRect(0, 0, w, h, r); c.clip();
  (cs >= 0 ? front : back)(c, w, h);
  // turned away from the light toward edge-on
  if (edge > 0.01) { c.fillStyle = rgba('ink', 0.55 * edge); c.fillRect(0, 0, w, h); }
  c.restore();
  return th;
}
