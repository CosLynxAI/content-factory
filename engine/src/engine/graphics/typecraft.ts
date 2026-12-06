// Type craft: the moves a motion designer sets type with, as pure functions of film time, usable by any kit on any
// ground (a photo, footage, a 3D render under the layer). Each one is a technique, never a look: its face, size and
// colours are the call's (this film's TYPE roles, a tone read off the picture with situationColour, or a palette role),
// so the same move reads as a different film in every cast.
//   lit          the fill and edge type is set in when it belongs to the picture: a vertical ramp of one tone (its light
//                at the top, the tone low in the letters), a soft halo of the same tint and a soft dark drop, no stroke
//                (typeRamp makes the ramp from any colour); every move below takes it as `lit`
//   maskReveal   glyphs rising one by one from behind the line's own mask, a real shutter blur on the move, a settle
//                past the mark and back, the halo flaring as the line lands; the same mask on the way out
//   decodeText   each glyph scrambling through seeded glyphs of its own kind and settling (a word really decoded:
//                a password, a model's output)
//   axisText     a variable face's width or weight moving glyph by glyph, so the axis says the word (squeeze, swell)
//   typeWindow   the frame covered in a quiet ground (a flat colour) with the word cut
//                out of it: whatever is drawn under the layer shows through the letters, the ground's own shadow
//                falling into them; `fly` dives through one glyph until it fills
//   numberReveal a plate covers the figure's slot, then the figure steps on twos with a near miss before it lands
//                (numberSteps gives the steps' times: the ticks to cue)
//   glowLockup   a small line over one key word locked tight under it, the key word landing lit in the picture's own
//                light (never a coloured band or glow under it)
//   situationColour  the type and accent colours a region of the picture wants (its luminance, its own hue)
// Every per-glyph move here is a preset on the text animator (type.ts textState / drawText): its timing spread
// by where each glyph stands (motion.ts stagger), never a hand-rolled index loop.
// The shutter blur is computed, not sampled: each moving glyph is drawn along the path it travels in one shutter
// (1/30 s by default) and averaged, so a still at any time shows the streak its speed leaves, the same on every render.
import { TYPE, layout, font, textPath2D, textState, drawText, axisFace, axisFamily, type TextAnimator, type TextRun, type AxisAt } from '../type';
import { clamp, lerp, chamferDistance, EASE, type StaggerFrom } from '../util';
import { FPS, K } from '../../format';
import { W, H } from '../gl';
import { logEnter } from '../motionlog';
import { markCanvas } from '../legible';
import { swatch, typeColor, type Surface } from './swatch';
import { rgba, shade, mix, css, parseColour, type Colour } from '../palette';
import { SAFE } from '../spoken';

export type { AxisAt } from '../type';

type Box = [number, number, number, number];
type Align = 'left' | 'center' | 'right';

/** A colour from the call, else the ground's type colour. */
const typeOn = (on: Surface | undefined, color?: string) => color ?? swatch(on ?? 'ink').type(1);
/** The left edge of a run `w` wide set at x with `align`. */
const leftOf = (x: number, w: number, align: Align = 'left') => (align === 'center' ? x - w / 2 : align === 'right' ? x - w : x);

/**
 * Draws `paint` into a canvas the size of `box` (logical px) at the context's own scale, and hands it back to draw
 * where the box is: a run drawn additively off the frame (a shutter's copies) or a light swept only over its letters.
 */
function offscreen(c: CanvasRenderingContext2D, box: Box, paint: (o: CanvasRenderingContext2D) => void) {
  const m = c.getTransform(), s = Math.max(1, Math.hypot(m.a, m.b));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.ceil((box[2] - box[0]) * s)); cv.height = Math.max(1, Math.ceil((box[3] - box[1]) * s));
  const o = cv.getContext('2d')!;
  o.setTransform(s, 0, 0, s, -box[0] * s, -box[1] * s);
  paint(o);
  return cv;
}

// ---- lit type ----

/**
 * Lit type: the letters filled with `ramp` top to bottom over the type's own height (light high in them, the tone low,
 * as gold's lit heroes are: never one flat colour), `glow` a soft halo of that tint round them (blur `halo` px, default
 * 20 at 1080 wide; a flare multiplies it as a line lands) and `drop` a soft dark drop under them (4 px down, 9 px blur).
 * `shade` a wide soft dark halo under all of it (HF.lit's shade): over a busy or bright picture the fill holds on it, and
 * the picture is never washed. No stroke, no bevel, no slant.
 */
export interface Lit { ramp: string[]; glow?: string; drop?: string; halo?: number; shade?: string }

/**
 * The ramp lit type takes from one tone (a role, a hex, a colour read off the picture): near white, a tint, itself, a
 * little of its shade. The tints are mixed toward white, keeping the tone's own hue (a light turned toward the film's
 * warm light walks a blue through violet).
 */
export const typeRamp = (tone: Colour): string[] => [mix(tone, '#FFFFFF', 0.85), mix(tone, '#FFFFFF', 0.45), mix(tone, tone, 0), shade(tone, 0.22)];

/** Lit type's own default from one tone: its ramp, a halo of its light at 45%, the drop 60% of the ink. */
export const litOf = (tone: Colour): Lit => ({ ramp: typeRamp(tone), glow: css(parseColour(mix(tone, '#FFFFFF', 0.4)).lin, 0.45), drop: rgba('ink', 0.6) });

/**
 * Paints `paint` (the letters in any opaque colour) off the frame inside `box`, fills them with lit's ramp over `top`..`bot`
 * (the type's cap line to its baseline) and draws them where they are with lit's halo and drop; `flare` 0..1 brightens and
 * widens the halo (a landing's bloom). With no lit, the letters as painted.
 */
function drawLit(c: CanvasRenderingContext2D, box: Box, top: number, bot: number, lit: Lit | undefined, paint: (o: CanvasRenderingContext2D) => void, flare = 0, after?: (o: CanvasRenderingContext2D) => void) {
  const cv = offscreen(c, box, (o) => {
    paint(o);
    if (lit) {
      o.globalCompositeOperation = 'source-in';
      const g = o.createLinearGradient(0, top, 0, bot);
      lit.ramp.forEach((col, i) => g.addColorStop(i / Math.max(1, lit.ramp.length - 1), col));
      o.fillStyle = g; o.fillRect(box[0], box[1], box[2] - box[0], box[3] - box[1]);
    }
    after?.(o);
  });
  c.save();
  if (lit) {
    const r = (lit.halo ?? 20 * K) * (1 + 0.8 * flare);
    c.filter = [lit.shade && `drop-shadow(0 0 ${(r * 1.5).toFixed(1)}px ${lit.shade})`, lit.glow && `drop-shadow(0 0 ${r.toFixed(1)}px ${lit.glow})`, lit.glow && flare > 0.02 && `drop-shadow(0 0 ${(r * 0.4).toFixed(1)}px ${lit.glow})`, lit.drop && `drop-shadow(0 ${(4 * K).toFixed(1)}px ${(9 * K).toFixed(1)}px ${lit.drop})`].filter(Boolean).join(' ') || 'none';
  }
  c.drawImage(cv, box[0], box[1], box[2] - box[0], box[3] - box[1]);
  c.restore();
}

// ---- masked per-glyph reveal ----

export interface RevealOpts {
  family?: string; size?: number; tracking?: number; align?: Align;
  on?: Surface; color?: string;
  /** The spread of the glyphs' starts (s, default 0.028 a glyph) and each glyph's rise (default 0.95, EASE.enter). */
  stagger?: number; dur?: number;
  /** Where the starts spread from (motion.ts stagger: default the line's start, so it reads left to right). */
  from?: StaggerFrom;
  /** How far a glyph travels to its place, in ems (default 1.5: it rises from fully under the mask). */
  travel?: number;
  /** 'up' rises from under the line (default), 'down' drops from over it. */
  dir?: 'up' | 'down';
  /** The shutter (s, default 1/30: a 180-degree shutter at 15 fps reads heavier, 1/60 lighter); 0 for no blur. */
  shutter?: number;
  /** A light sweeping once across the settled word: at (s), dur (default 1.1), colour (default white). */
  sheen?: { at: number; dur?: number; color?: string };
  /** The word leaves through the same mask from `outAt` (s), faster than it came (0.42 s, EASE.exit). */
  outAt?: number;
  /** Lit type (Lit: a ramp, a halo that flares as the line lands, a drop) in place of a flat `color`. */
  lit?: Lit;
  /** Each glyph rises 6% past its mark and settles back (EASE.pop): the weight of a hero landing. Once a film, on its hero. */
  settle?: boolean;
}

/** maskReveal's animators: the rise in (and the leave through the same mask), on the text animator. */
function revealMoves(n: number, t0: number, o: RevealOpts): TextAnimator[] {
  const per = o.stagger ?? 0.028, travel = (o.travel ?? 1.5) * (o.dir === 'down' ? -1 : 1);
  const moves: TextAnimator[] = [{ at: t0, dur: o.dur ?? 0.95, ease: o.settle ? EASE.pop : undefined, stagger: { from: o.from ?? 'start', span: per * (n - 1) }, props: { y: travel } }];
  if (o.outAt !== undefined) moves.push({ at: o.outAt, dur: 0.42, ease: EASE.exit, out: true, stagger: { from: o.from ?? 'start', span: per * 0.43 * (n - 1) }, props: { y: -travel } });
  return moves;
}

/**
 * A word or line whose glyphs rise one after another from behind its own mask (the line's box: nothing shows
 * outside it), each with the blur its speed leaves; t0 the first glyph's start. Returns the line's box, or null
 * before it starts. TR's e1 title (the Caslon hero) set with this engine's faces. A preset on the text animator.
 */
export function maskReveal(c: CanvasRenderingContext2D, text: string, x: number, y: number, t: number, t0: number | undefined, o: RevealOpts = {}): Box | null {
  const size = o.size ?? 96, fam = o.family ?? TYPE.claim, L = layout(text, fam, size, o.tracking ?? 0);
  const n = L.glyphs.length, per = o.stagger ?? 0.028, dur = o.dur ?? 0.95;
  logEnter('word', 'move', t0, (t0 ?? 0) + per * n + dur, { via: 'maskReveal', text });
  if (t0 === undefined || t < t0) return null;
  if (o.outAt !== undefined && t > o.outAt + per * 0.43 * n + 0.42 + 0.2) return null;
  // the mask holds the line's real ink too: a face whose declared descent is short would cut a j or a p flat
  c.save(); c.font = font(fam, size); const ink = c.measureText(text); c.restore();
  const capTop = y - Math.max(L.ascent, ink.actualBoundingBoxAscent || 0);
  const x0 = leftOf(x, L.width, o.align), top = y - Math.max(L.ascent, ink.actualBoundingBoxAscent || 0) * 1.04, bot = y + Math.max(L.descent, ink.actualBoundingBoxDescent || 0) * 1.1;
  // (the settle carries a glyph a little past its mark: the box keeps room over the line for it; the mask is the line's foot)
  const box: Box = [x0 - size * 0.1, top - (o.settle ? 0.12 * size : 0), x0 + L.width + size * 0.1, bot];
  const run: TextRun = { L, x: x0, y }, moves = revealMoves(n, t0, o), shutter = o.shutter ?? 1 / FPS, color = typeOn(o.on, o.color);
  const now = textState(run, t, moves), was = shutter > 0 ? textState(run, t - shutter, moves) : undefined;
  // (the halo flares as the last glyph lands, then breathes back)
  const land = t0 + per * (n - 1) + dur * 0.62, flare = o.lit ? Math.max(0, 1 - Math.abs(t - land) / 0.3) ** 2 : 0;
  drawLit(c, box, capTop, y, o.lit, (oc) => {
    // (copies along the way each glyph went in one shutter, added up: its streak)
    oc.globalCompositeOperation = 'lighter';
    drawText(oc, now, { color: o.lit ? '#FFFFFF' : color, from: was });
  }, flare, (oc) => {
    if (o.sheen && t >= o.sheen.at) {
      // the light: a narrow bright band crossing the letters once, only where they are
      const p = EASE.move(clamp((t - o.sheen.at) / (o.sheen.dur ?? 1.1))), w = L.width, cx = lerp(x0 - w * 0.3, x0 + w * 1.3, p);
      const gr = oc.createLinearGradient(cx - size * 0.9, top, cx + size * 0.9, bot);
      const lit = o.sheen.color ?? rgba('ember');
      gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, lit); gr.addColorStop(1, 'rgba(255,255,255,0)');
      oc.globalCompositeOperation = 'source-atop'; oc.globalAlpha = 0.85 * Math.sin(Math.PI * p);
      oc.fillStyle = gr; oc.fillRect(box[0], box[1], box[2] - box[0], box[3] - box[1]);
    }
  });
  if (t >= t0 + per * n + dur && t < (o.outAt ?? Infinity)) markCanvas(c, { text, box: [x0, top, x0 + L.width, bot], color: typeColor(o.on, o.lit ? o.lit.ramp[1] : color), family: fam, kind: 'label', size });
  return box;
}

// ---- scramble decode ----

export interface DecodeOpts {
  family?: string; size?: number; tracking?: number; align?: Align; on?: Surface; color?: string;
  /** The spread of the glyphs' starts (s a glyph, default 0.028) and how long each scrambles before it settles (default 0.12). */
  per?: number; flicker?: number;
  /** Where the settling spreads from (default the line's start). */
  from?: StaggerFrom;
  /** The scramble's own glyphs (default: letters of each glyph's own kind, so the word keeps its shape). */
  pool?: string;
  seed?: number;
  /** The glyph about to settle lit in this colour, the still scrambled ones in `dim` (text-scramble's pending glyph, awesome-ai-motion, MIT). */
  next?: string; dim?: string;
}

/** decodeText's animators: each glyph shows from its start, scrambles `flicker` s, then settles; `lead` lights the next to settle. */
function decodeMoves(n: number, t0: number, o: DecodeOpts): TextAnimator[] {
  const per = o.per ?? 0.028, flicker = o.flicker ?? 0.12, st = { from: o.from ?? 'start', span: per * (n - 1), seed: o.seed };
  const step = (x: number) => (x > 0 ? 1 : 0), held = (x: number) => (x >= 1 ? 1 : 0);
  const moves: TextAnimator[] = [
    { at: t0, dur: 1e-3, ease: step, stagger: st, props: { opacity: 0 } },
    { at: t0, dur: flicker, ease: held, stagger: st, seed: o.seed, props: { scramble: o.pool ?? true } },
  ];
  // (the lit one is the next to settle: lit until it settles, dim over it until its last fifth)
  if (o.next) moves.push({ at: t0, dur: flicker, ease: held, stagger: st, props: { color: o.next } });
  if (o.dim) moves.push({ at: t0, dur: o.next ? flicker * 0.8 : flicker, ease: held, stagger: st, props: { color: o.dim } });
  return moves;
}

/**
 * Each glyph scrambles through seeded glyphs (default letters of its own kind: a capital for a capital, so the word
 * keeps its shape as Pulse It's "Fekymf" to "Demand" does) for `flicker` s, then settles, the starts spread from `from`
 * `per` s a glyph; the scramble changes on twos, the same frame by frame on every render, each glyph centred on its
 * real one's advance so the line never jitters. Returns the line's box, or null before it starts. A preset on the text animator.
 */
export function decodeText(c: CanvasRenderingContext2D, text: string, x: number, y: number, t: number, t0: number | undefined, o: DecodeOpts = {}): Box | null {
  const size = o.size ?? 64, fam = o.family ?? TYPE.label, L = layout(text, fam, size, o.tracking ?? 0);
  const per = o.per ?? 0.028, flicker = o.flicker ?? 0.12, n = L.glyphs.length;
  logEnter('word', 'type', t0, (t0 ?? 0) + per * n + flicker, { via: 'decodeText', text });
  if (t0 === undefined || t < t0) return null;
  const x0 = leftOf(x, L.width, o.align), color = typeOn(o.on, o.color);
  drawText(c, textState({ L, x: x0, y }, t, decodeMoves(n, t0, o)), { color });
  const box: Box = [x0, y - L.ascent, x0 + L.width, y + L.descent];
  if (t >= t0 + per * n + flicker) markCanvas(c, { text, box, color: typeColor(o.on, color), family: fam, kind: 'label', size });
  return box;
}

// ---- a variable axis that says the word ----

/**
 * A word in a variable face (MonaSans, Anybody, NotoSerifDisplay, Tektur: a width and a weight; SchibstedGrotesk,
 * AtkinsonHyperlegibleNext, SourceSerif4: a weight) moving from one instance to another glyph by glyph, the starts
 * `stagger` s a glyph apart, each over `dur` s, the line relaid every frame so it grows or squeezes from its anchor:
 * 'squeeze' from wide to condensed, 'heavy' from light to black, 'thin out' the other way. The axis carries the word's
 * meaning or it is a gimmick. `face` defaults to the brand's variable face (type.ts axisFamily), else Mona Sans. Returns the
 * line's box. A preset on the text animator.
 */
export function axisText(c: CanvasRenderingContext2D, text: string, x: number, y: number, t: number, t0: number | undefined, o: { face?: string; from: AxisAt; to: AxisAt; size?: number; dur?: number; stagger?: number; align?: Align; on?: Surface; color?: string; tracking?: number; lit?: Lit }): Box {
  const face = o.face ?? axisFamily(), size = o.size ?? 120, dur = o.dur ?? 0.6, per = o.stagger ?? 0.03, n = Array.from(text).length;
  logEnter('word', 'scale', t0, (t0 ?? 0) + per * n + dur, { via: 'axisText', text });
  const L = layout(text, axisFace(face, o.to), size, o.tracking ?? 0), color = typeOn(o.on, o.color);
  const gs = textState({ L, x, y, align: o.align }, t, [{ at: t0, dur, ease: EASE.move, stagger: { span: per * (n - 1) }, props: { axis: { face, from: o.from, to: o.to } } }]);
  const box: Box = [Math.min(...gs.map((g) => g.x - g.w / 2)), y - size * 0.8, Math.max(...gs.map((g) => g.x + g.w / 2)), y + size * 0.22];
  drawLit(c, [box[0] - size * 0.1, y - size * 1.05, box[2] + size * 0.1, y + size * 0.35], y - size * 0.74, y, o.lit, (oc) => drawText(oc, gs, { color: o.lit ? '#FFFFFF' : color }));
  markCanvas(c, { text, box, color: typeColor(o.on, o.lit ? o.lit.ramp[1] : color), family: gs[gs.length - 1]?.face ?? face, kind: 'label', size });
  return box;
}

// ---- type as a window ----

/**
 * The frame covered in `ground` (a colour, default this film's ink) with `text` cut out of it, so whatever is drawn
 * under this layer (footage, a photo, the 3D set, another kit) shows only through the letters. The ground stays quiet
 * (a flat colour): the same picture dimmed round the letters leaves no letter shapes. The ground's own
 * shadow falls into the letters (`depth` 0..1, default 0.7; 0 none), so they read as cut through something. It opens
 * from t0 (the ground fading in round the word over 0.3 s, the picture full before it); with `fly` the camera dives
 * through the letters from fly.at over fly.dur (default 1.2, EASE.cam), scaled about fly.through (screen px: a point
 * inside a counter or a stem, default the word's centre) until the ground has left the frame and the picture fills
 * it. Returns the word's box at that moment.
 */
export function typeWindow(c: CanvasRenderingContext2D, text: string, x: number, y: number, t: number, t0: number | undefined, o: { family?: string; size?: number; tracking?: number; align?: Align; ground?: string; depth?: number; fly?: { at: number; dur?: number; through?: [number, number]; scale?: number } } = {}): Box | null {
  const size = o.size ?? 300, fam = o.family ?? TYPE.key, L = layout(text, fam, size, o.tracking ?? 0);
  logEnter('word', 'draw', t0, (t0 ?? 0) + 0.3, { via: 'typeWindow', text });
  if (t0 === undefined || t < t0) return null;
  const x0 = leftOf(x, L.width, o.align), box: Box = [x0, y - L.ascent, x0 + L.width, y + L.descent];
  const f = o.fly, through = f?.through ?? (f ? wordOpening(textPath2D(text, fam, size, x0, y, o.tracking ?? 0), box).at : [0, 0]);
  const k = f ? EASE.cam(clamp((t - f.at) / (f.dur ?? 1.2))) : 0;
  if (k >= 1) return null;
  // (the scale grows exponentially, so the dive keeps one speed to the eye; it ends far past the frame)
  const s = Math.exp(Math.log(f?.scale ?? 60) * k);
  c.save();
  c.globalAlpha = EASE.enterSoft(clamp((t - t0) / 0.3)) * (1 - clamp((k - 0.85) / 0.15));
  c.translate(through[0], through[1]); c.scale(s, s); c.translate(-through[0], -through[1]);
  const hole = new Path2D(), letters = textPath2D(text, fam, size, x0, y, o.tracking ?? 0);
  hole.rect(through[0] - (through[0] + 10) / s - W, through[1] - (through[1] + 10) / s - H, 3 * W, 3 * H);
  hole.addPath(letters);
  c.fillStyle = o.ground ?? swatch('ink').ground(1); c.fill(hole, 'evenodd');
  const depth = o.depth ?? 0.7;
  if (depth > 0) {
    // the ground's shadow inside the letters: the ground drawn far off the frame, only its shadow thrown back, clipped to the letters
    const m = c.getTransform(), far = 4 * Math.max(W, H) * Math.hypot(m.a, m.b);
    c.save(); c.clip(letters);
    c.shadowColor = rgba('ink', depth); c.shadowBlur = 26 * K * Math.hypot(m.a, m.b); c.shadowOffsetX = far; c.shadowOffsetY = 8 * K * Math.hypot(m.a, m.b);
    c.translate(-far / Math.hypot(m.a, m.b), 0); c.fillStyle = '#000'; c.fill(hole, 'evenodd');
    c.restore();
  }
  c.restore();
  return box;
}

/**
 * The deepest point inside a word's letters (`path` in screen px, `box` [x0, y0, x1, y1] round it): the middle of its thickest
 * stroke, and `r` its distance to the nearest edge, px. Where a dive through the word enters (typeWindow's fly), or a seam
 * opens through it (into({ shape: the word's Layer2D, at, from: r })): grown about it, the letter covers the frame first.
 */
export function wordOpening(path: Path2D, box: Box): { at: [number, number]; r: number } {
  // (sampled at most 480 px across: at a monument size the depth is off by a pixel or two)
  const k = Math.min(1, 480 / Math.max(1, box[2] - box[0], box[3] - box[1])), w = Math.ceil((box[2] - box[0]) * k) + 2, h = Math.ceil((box[3] - box[1]) * k) + 2;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.translate(1, 1); g.scale(k, k); g.translate(-box[0], -box[1]); g.fill(path);
  const px = g.getImageData(0, 0, w, h).data, D = new Float32Array(w * h);
  for (let i = 0; i < D.length; i++) D[i] = px[i * 4 + 3]! > 127 ? 1e9 : 0;
  chamferDistance(D, w, h);
  let deep = 0;
  for (let i = 1; i < D.length; i++) if (D[i]! > D[deep]!) deep = i;
  return { at: [box[0] + ((deep % w) - 0.5) / k, box[1] + (Math.floor(deep / w) - 0.5) / k], r: D[deep]! / k };
}

// ---- a figure covered, stepped and landed ----

/**
 * The values a figure steps through to `value`: round values rising (1-2-5 steps of the value's magnitude, about a
 * dozen), then a near miss one unit short (399 before 400; 76.9 before 77.0 with one decimal) unless `nearMiss` is
 * false, then the value.
 */
export function numberSteps(value: number, o: { decimals?: number; nearMiss?: boolean; from?: number; count?: number } = {}): number[] {
  const d = o.decimals ?? 0, unit = Math.pow(10, -d), from = o.from ?? 0, span = value - from, count = o.count ?? 12;
  const raw = Math.abs(span) / count, mag = Math.pow(10, Math.floor(Math.log10(Math.max(raw, unit))));
  const inc = ([1, 2, 5, 10].map((m) => m * mag).find((v) => v >= raw) ?? 10 * mag) * Math.sign(span || 1);
  const out: number[] = [];
  for (let v = from + inc; Math.abs(v - from) < Math.abs(span) - unit / 2 && out.length < 40; v += inc) out.push(Number(v.toFixed(d)));
  const near = Number((value - unit * Math.sign(span || 1)).toFixed(d));
  if (o.nearMiss !== false && span !== 0 && out[out.length - 1] !== near) out.push(near);
  out.push(Number(value.toFixed(d)));
  return out;
}

/**
 * When each of numberSteps' values shows, from t0: the plate's cover first (plateDur s), then a step every two frames
 * (12 a second, on twos), the near miss held two of the film's frames longer (the beat the eye catches). The ticks to
 * cue: one short dry tick a step, or one 'tick' cue whose seconds span them all.
 */
export function stepTimes(steps: number[], t0: number, o: { plateDur?: number; fps?: number; nearMiss?: boolean } = {}): number[] {
  const fps = o.fps ?? 12, start = t0 + (o.plateDur ?? 0.2);
  return steps.map((_, i) => start + i / fps + (o.nearMiss !== false && i === steps.length - 1 && steps.length > 1 ? 2 / FPS : 0));
}

/**
 * The figure that matters, revealed as an editor sets it: a plate (a block in `plate`'s colour, default the accent)
 * wipes over the figure's slot in 0.12 s, the figure steps up under it on twos (numberSteps, stepTimes), the plate
 * wipes off to the right as the steps begin, the near miss holds, the value lands; tabular figures, so the slot
 * never moves. `plate: false` steps it with no cover. Returns the slot's box and the step times.
 */
export function numberReveal(c: CanvasRenderingContext2D, value: number, x: number, y: number, t: number, t0: number | undefined, o: { size?: number; family?: string; align?: Align; on?: Surface; color?: string; plate?: string | false; decimals?: number; from?: number; nearMiss?: boolean; prefix?: string; unit?: string; sep?: string; lit?: Lit } = {}): { box: Box; ticks: number[] } | null {
  const d = o.decimals ?? 0, steps = numberSteps(value, { decimals: d, nearMiss: o.nearMiss, from: o.from }), size = o.size ?? 240, fam = o.family ?? TYPE.claim;
  const ticks = t0 === undefined ? [] : stepTimes(steps, t0, { nearMiss: o.nearMiss });
  logEnter('figure', 'type', t0, ticks[ticks.length - 1] ?? 0, { via: 'numberReveal', text: String(value), ticks });
  if (t0 === undefined || t < t0) return null;
  // a word unit stands apart (6 pins); a sign hugs the figure (40%, 3x, 12k)
  const unit = o.unit ? (/^[a-z]{2,}/i.test(o.unit) ? ` ${o.unit}` : o.unit) : '';
  const fmt = (v: number) => `${o.prefix ?? ''}${v.toFixed(d).replace(/\B(?=(\d{3})+(?!\d))/g, o.sep ?? ',')}${unit}`;
  const last = fmt(steps[steps.length - 1]!), L = layout(last, fam, size);
  const x0 = leftOf(x, L.width, o.align), box: Box = [x0 - size * 0.06, y - L.ascent * 0.92, x0 + L.width + size * 0.06, y + L.descent * 0.5];
  let i = -1;
  for (let j = 0; j < ticks.length; j++) if (t >= ticks[j]!) i = j;
  const color = typeOn(o.on, o.color), landed = i === ticks.length - 1 ? t - ticks[i]! : -1;
  // (the value lands with its weight: 5% large, settling back over 0.3 s, the halo flaring with it)
  const k = landed >= 0 ? 1 + 0.05 * (1 - EASE.enter(clamp(landed / 0.3))) : 1, cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2;
  if (i >= 0) drawLit(c, [box[0] - size * 0.2, box[1] - size * 0.25, box[2] + size * 0.2, box[3] + size * 0.25], y - L.ascent * 0.92, y, o.lit, (oc) => {
    oc.translate(cx, cy); oc.scale(k, k); oc.translate(-cx, -cy);
    oc.font = font(fam, size); oc.textBaseline = 'alphabetic'; oc.fillStyle = o.lit ? '#FFFFFF' : color;
    // (tabular figures where the face has them)
    (oc as CanvasRenderingContext2D & { fontVariantNumeric?: string }).fontVariantNumeric = 'tabular-nums';
    oc.fillText(fmt(steps[i]!), x0, y);
  }, landed >= 0 ? Math.max(0, 1 - landed / 0.5) ** 2 : 0);
  c.save();
  if (o.plate !== false) {
    const pin = clamp((t - t0) / 0.12), pout = ticks.length ? EASE.exit(clamp((t - ticks[0]!) / 0.15)) : 0;
    const l = lerp(box[0], box[2], pout), r = lerp(box[0], box[2], EASE.enter(pin));
    if (r > l) { c.fillStyle = o.plate ?? swatch(o.on ?? 'ink').accent(1); c.fillRect(l, box[1], r - l, box[3] - box[1]); }
  }
  c.restore();
  if (i === ticks.length - 1) markCanvas(c, { text: last, box: [x0, y - L.ascent, x0 + L.width, y + L.descent], color: typeColor(o.on, o.lit ? o.lit.ramp[1] : color), family: fam, kind: 'label', size });
  return { box, ticks };
}

// ---- the lockup ----

/**
 * A line in `lineFamily` (default TYPE.claim) with one key word locked flush-left under it at `keySize` (no leading to
 * speak of: the two lines read as one block). The key word lands at `landAt` (default t0 + 0.37) out of a soft blur,
 * 5% large, settling back, lit (`lit`) where the film lights its heroes: the picture's own light is in its fill, never a
 * coloured band or glow under it (the neon edge tells.md names). The gold (gold-glow-bar-type-stat-breakouts) set a sans
 * line over a condensed roman: any pairing this film casts works. Returns the block's box.
 */
export function glowLockup(c: CanvasRenderingContext2D, line: string, key: string, x: number, y: number, t: number, t0: number | undefined, o: { lineFamily?: string; keyFamily?: string; lineSize?: number; keySize?: number; maxWidth?: number; on?: Surface; color?: string; landAt?: number; lit?: Lit } = {}): Box | null {
  const lf = o.lineFamily ?? TYPE.claim, kf = o.keyFamily ?? TYPE.key, room = o.maxWidth ?? SAFE.right - x;
  // (each line no wider than the room: the key word shrinks to fit before it is cut)
  const ls = Math.min(o.lineSize ?? 54, (room * (o.lineSize ?? 54)) / Math.max(1, layout(line, lf, o.lineSize ?? 54).width));
  const ks0 = o.keySize ?? Math.round(ls * 2.2), ks = Math.min(ks0, (room * ks0) / Math.max(1, layout(key, kf, ks0).width));
  const landAt = o.landAt ?? (t0 ?? 0) + 0.37;
  logEnter('word', 'draw', landAt, landAt + 0.12, { via: 'glowLockup', text: key });
  if (t0 === undefined || t < t0) return null;
  const color = typeOn(o.on, o.color);
  const LL = layout(line, lf, ls), KL = layout(key, kf, ks), ky = y + KL.ascent * 0.86;
  c.save(); c.textBaseline = 'alphabetic';
  // the line: each word in, 0.1 s apart, from a soft blur (a ghost sharpening in three frames)
  const words = line.split(' ');
  let wx = x;
  words.forEach((w, i) => {
    const a = t0 + i * 0.1, k = clamp((t - a) / 0.1);
    const ww = layout(w + ' ', lf, ls).width;
    // (a soft dark drop under the small line: it holds on a busy picture)
    if (k > 0) { c.globalAlpha = 0.4 + 0.6 * k; c.filter = k < 1 ? `blur(${(1 - k) * 6}px)` : 'none'; c.shadowColor = rgba('ink', 0.75); c.shadowBlur = 12 * K; c.shadowOffsetY = 3 * K; c.font = font(lf, ls); c.fillStyle = color; c.fillText(w, wx, y); }
    wx += ww;
  });
  c.filter = 'none'; c.globalAlpha = 1; c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetY = 0;
  c.restore();
  const kk = clamp((t - landAt) / 0.1);
  if (kk > 0) {
    const sc = 1 + 0.05 * (1 - EASE.enter(clamp((t - landAt) / 0.35))), cx = x + KL.width / 2, cy = ky - KL.ascent * 0.4;
    drawLit(c, [x - ks * 0.15, ky - KL.ascent * 1.25, x + KL.width + ks * 0.15, ky + KL.descent + ks * 0.15], ky - KL.ascent * 0.74, ky, o.lit, (oc) => {
      oc.translate(cx, cy); oc.scale(sc, sc); oc.translate(-cx, -cy);
      oc.globalAlpha = 0.4 + 0.6 * kk; oc.filter = kk < 1 ? `blur(${(1 - kk) * 8}px)` : 'none'; oc.font = font(kf, ks); oc.textBaseline = 'alphabetic'; oc.fillStyle = o.lit ? '#FFFFFF' : color; oc.fillText(key, x, ky);
    }, Math.max(0, 1 - (t - landAt) / 0.5) ** 2);
  }
  const box: Box = [x, y - LL.ascent, x + Math.max(LL.width, KL.width), ky + KL.descent];
  if (t >= t0 + words.length * 0.1) markCanvas(c, { text: line, box: [x, y - LL.ascent, x + LL.width, y + LL.descent], color: typeColor(o.on, color), family: lf, kind: 'label', size: ls });
  if (kk >= 1) markCanvas(c, { text: key, box: [x, ky - KL.ascent, x + KL.width, ky + KL.descent], color: typeColor(o.on, o.lit ? o.lit.ramp[1] : color), family: kf, kind: 'label', size: ks });
  return box;
}

// ---- colour from the situation ----

/** The relative luminance (WCAG) of an sRGB colour, 0..255 a channel. */
const lum = (r: number, g: number, b: number) => {
  const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const hexOf = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

/**
 * The colours a region of a picture wants for type set over it, read off its pixels (a canvas the picture is drawn
 * in, `box` in its px): `type` (near-white or near-black, whichever reads at 4.5:1 or better on the region's mean),
 * `accent` (the first of `candidates`, this film's accent and the channel's colour, that reads at 3:1 on the region;
 * else the picture's own light, its most saturated colour weighted by its brightness, lightened or darkened until it
 * does), `mean` and `light` (that light as it is, unadjusted: the tone lit type is lit in; null in a picture with no
 * colour of its own). So a word over a sky
 * takes the sky's opposite, a word on a dark set the set's own neon, and no colour is fixed.
 */
export function situationColour(src: HTMLCanvasElement | OffscreenCanvas, box: Box, candidates: string[] = []): { type: string; accent: string; mean: string; light: string | null } {
  const [x, y, w, h] = box.map(Math.round) as Box;
  const px = (src.getContext('2d') as CanvasRenderingContext2D).getImageData(x, y, Math.max(1, w), Math.max(1, h)).data;
  let r = 0, g = 0, b = 0, n = 0, best: [number, number, number] | null = null, bestSat = 0;
  for (let i = 0; i < px.length; i += 16) {
    const R = px[i]!, G = px[i + 1]!, B = px[i + 2]!, mx = Math.max(R, G, B), mn = Math.min(R, G, B), sat = mx ? (mx - mn) / mx : 0;
    r += R; g += G; b += B; n++;
    // (the picture's light: a saturated colour weighted by how bright it is, so a lit lamp beats a deep sky)
    const lit = sat * (mx / 255) ** 2;
    if (sat > 0.25 && mx > 60 && lit > bestSat) { bestSat = lit; best = [R, G, B]; }
  }
  const mean: [number, number, number] = [r / n, g / n, b / n], L = lum(...mean);
  // (white wherever it reads at 3:1: over a picture a light word with the film's shadow is what an editor sets)
  const type = contrast(lum(245, 245, 242), L) >= 3 ? '#F5F5F2' : '#0E0E10';
  const fits = candidates.find((hex) => contrast(lum(...rgbOf(hex)), L) >= 3);
  const own0 = best ? hexOf(...best) : null;
  if (fits) return { type, accent: fits, mean: hexOf(...mean), light: own0 };
  let own: [number, number, number] = best ?? rgbOf(type === '#F5F5F2' ? '#FFFFFF' : '#000000');
  // its own hue, pushed toward white on a dark region (black on a light one) until it reads
  for (let s = 0; s < 10 && contrast(lum(...own), L) < 3; s++) own = own.map((v) => (type === '#F5F5F2' ? v + (255 - v) * 0.25 : v * 0.75)) as [number, number, number];
  return { type, accent: hexOf(...own), mean: hexOf(...mean), light: own0 };
}
