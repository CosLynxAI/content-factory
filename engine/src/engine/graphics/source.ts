// The source: real material shown as itself and used, never redrawn. A page capture, a post, a UI screen, a scan, a
// chart image or a frame of footage is (1) used as a person uses it: flicked to its line, clicked, typed into, a control
// on it rebuilt and acted on, read by a machine (scrollView, cursor, typeInto, control, scanRead); (2) cropped to the one
// block that proves the claim and floated as a card in a thin frame, the rest dimmed, its words highlighted as they are
// said (sourceCard, sourceFrame); (3) marked by hand on the spoken word (highlight, circle, arrow, underline, callout,
// dimension, scrim, redact; the freeze's held frame and chips); and (4) taken apart into its own pixels and brought back
// with intent (partsOf, assemble, lift, writeBack, regrow, peelPhoto). Each is a pure function of t, timed by word, on
// the source's own pixels (captureRect / toScreen of its source px).
//
//   const s = scrollView(page, { rect: [0, 0, W, H], from: 0, to: 2860, t: f.t, t0: said('thread') });
//   drawMedia(r, out, page, s.view);                                // the window, feathered top and bottom
//   highlight(c, box, tf, s.settled + 0.05);                        // the target line marked once it reads
//   const card = sourceCard(r, out, page, f.t, { block: pageBox(page, 'converts at')!, t0: said('writing'), words: [{ text: '12.8%', at: said('12.8%') }] });
//   cardHighlights(marker.ctx, card, tf);                          // its words swept on their saying, on the marker layer
//   this.ps = partsOf(shot, { region: [0, 470, 1170, 1150], join: 18 });        // in init(): bubbles, not glyphs
//   lift(r, out, this.ps, partAt(this.ps, 300, 1030)!, view, f.t, { t0: said('steals'), t1: said('so') });
import * as THREE from 'three';
import { W, H, GPU_RELEASE } from '../gl';
import { GLSL_COMMON } from '../glsl/common';
import { GRADE_GLSL, drawMedia, mediaCanvas, place, toScreen, ride, type Ride, type Media, type View, type CaptureBox, type InsetGeom } from '../media';
import { F, TYPE, font, layout } from '../type';
import { markCanvas, pictureLight, plateFor, luminance, cssLinear } from '../legible';
import { rgba, LIN, mix } from '../palette';
import { clamp, lerp, ease, hash, mulberry32, smoothstep, noise2, TAU, EASE, DUR } from '../util';
import { logEnter, logMotion, motionSpan } from '../motionlog';
import { FPS, W as FW, H as FH } from '../../format';
import { SAFE, CAPTIONS, READ_FOOT } from '../spoken';
import { swatch, typeColor, type Surface } from './swatch';
import { stampPose, INK } from './print';
import { bezierEase } from './morph';
import { castShadow } from './shadow';

export type { CaptureBox };

type P = [number, number];
type Rect = [number, number, number, number];
type RGB = [number, number, number];

// ---------------------------------------------------------------- a real capture, used

/** A scroll at t: the view to draw the capture with, where the window's top is (source px), and when it reads. */
export interface Scroll { view: View; y: number; settled: number; speed: number }

/** A pointer's stop: where it arrives (screen px) and when (a word's time); `click` presses there as it lands. */
export interface CursorStop { at: P; t: number | undefined; click?: boolean }

/**
 * Where a pointer is at t along its stops, gliding to each over `glide` s before its time (default 0.45, EASE.move)
 * on a gentle arc (a hand's path bows: `bow` of the leg's length, default 0.12), and the time of its last click
 * (the target reacts within 0.15 s of it). Before its first stop it waits there.
 */
export function cursorAt(stops: CursorStop[], t: number, o: { glide?: number; bow?: number } = {}): { at: P; click: number | undefined } {
  const ss = stops.filter((s) => s.t !== undefined && Number.isFinite(s.t)) as (CursorStop & { t: number })[];
  if (!ss.length) return { at: stops[0]?.at ?? [0, 0], click: undefined };
  let i = 0;
  while (i + 1 < ss.length && t >= ss[i + 1]!.t - (o.glide ?? 0.45)) i++;
  const a = ss[Math.max(0, i - 1)]!, b = ss[i]!, g = o.glide ?? 0.45;
  const k = i === 0 ? 1 : EASE.move(clamp((t - (b.t - g)) / g)), bow = o.bow ?? 0.12;
  const mx = (a.at[0] + b.at[0]) / 2 + (b.at[1] - a.at[1]) * bow, my = (a.at[1] + b.at[1]) / 2 - (b.at[0] - a.at[0]) * bow;
  const at: P = [(1 - k) ** 2 * a.at[0] + 2 * (1 - k) * k * mx + k * k * b.at[0], (1 - k) ** 2 * a.at[1] + 2 * (1 - k) * k * my + k * k * b.at[1]];
  const click = ss.filter((s) => s.click && t >= s.t).pop()?.t;
  return { at, click };
}

/**
 * A pointer drawn at its place at t (cursorAt): an arrow, `size` px tall (default 52: a phone reads it), white
 * with an ink rim and a soft shadow; on a click it squashes to 0.85 for two frames and an accent ring spreads
 * from its tip for 0.3 s. Returns cursorAt's {at, click}.
 */
export function cursor(c: CanvasRenderingContext2D, stops: CursorStop[], t: number, o: { size?: number; glide?: number; bow?: number } = {}) {
  // (the motion log: each glide to a stop after the first, which it waits at)
  const timed = stops.filter((st) => st.t !== undefined && Number.isFinite(st.t));
  timed.forEach((st, i) => { if (i > 0) logEnter('pointer', 'move', st.t! - (o.glide ?? 0.45), st.t!, { click: !!st.click }); });
  const p = cursorAt(stops, t, o), size = o.size ?? 52, [x, y] = p.at;
  const since = p.click === undefined ? Infinity : t - p.click;
  const press = since >= 0 && since < 2 / FPS ? 0.85 : 1;
  c.save();
  if (since >= 0 && since < 0.3) {
    const k = EASE.enterSoft(since / 0.3);
    c.strokeStyle = rgba('signal', 1 - k); c.lineWidth = 4;
    c.beginPath(); c.arc(x, y, 8 + 34 * k, 0, Math.PI * 2); c.stroke();
  }
  c.translate(x, y); c.scale(press * size / 52, press * size / 52);
  const arrow = new Path2D();
  arrow.moveTo(0, 0); arrow.lineTo(0, 40); arrow.lineTo(10, 31); arrow.lineTo(17, 47); arrow.lineTo(24, 44); arrow.lineTo(17, 28); arrow.lineTo(30, 28); arrow.closePath();
  castShadow(c, arrow, { height: 0.25 });
  c.fillStyle = '#ffffff'; c.fill(arrow);
  c.strokeStyle = rgba('ink', 1); c.lineWidth = 3; c.lineJoin = 'round'; c.stroke(arrow);
  c.restore();
  return p;
}

/**
 * When each character of `text` is typed between t0 and t1, as a person types: seeded uneven gaps (each weighs
 * 0.75 + 0.6 * a random draw), a space 0.7 of a letter, a pause of 2.2 after a full stop, spread to fill the span.
 */
export function typeTimes(text: string, t0: number, t1: number, seed = 7): number[] {
  const rnd = mulberry32(seed), chars = Array.from(text);
  const w = chars.map((ch, i) => (0.75 + rnd() * 0.6) * (ch === ' ' ? 0.7 : 1) + (i > 0 && /[.!?]/.test(chars[i - 1]!) ? 2.2 : 0));
  const total = w.reduce((a, b) => a + b, 0) || 1;
  let acc = 0;
  return w.map((x) => { acc += x; return t0 + ((acc - x) / total) * Math.max(0, t1 - t0); });
}

/**
 * Text typed into a field of a capture (a search box, a chat input, a form: `rect` in screen px) over [t0, t1]
 * at typeTimes' pace, each character hot in the accent as it lands and cooling to the type over 0.2 s, a caret
 * after the last; sized to the field's height (or `size`) in `family` (default mono 500), left-aligned with
 * a padding of a third of the height. `knock` fills the field first (its own colour: the placeholder goes).
 * Returns how many characters show.
 */
export function typeInto(c: CanvasRenderingContext2D, [x, y, w, h]: Rect, text: string, t: number, [t0, t1]: [number, number], o: { family?: string; size?: number; on?: Surface; knock?: string; seed?: number; caret?: boolean } = {}) {
  const fam = o.family ?? F.mono(500), size = o.size ?? Math.round(h * 0.5), sw = swatch(o.on ?? 'bone');
  logEnter('text', 'type', t0, Math.max(t0, t1), { text, via: 'typeInto' });
  const times = typeTimes(text, t0, t1, o.seed), chars = Array.from(text);
  const n = times.filter((x) => t >= x).length;
  c.save();
  if (o.knock) { c.fillStyle = o.knock; c.fillRect(x + 2, y + 2, w - 4, h - 4); }
  c.beginPath(); c.rect(x, y, w, h); c.clip();
  c.font = font(fam, size); c.textBaseline = 'middle';
  const pad = h / 3;
  // (a line longer than the field scrolls left with the caret, as a field does)
  const full = layout(chars.slice(0, n).join(''), fam, size).width, shift = Math.max(0, full - (w - 2 * pad - size * 0.6));
  let cx = x + pad - shift;
  for (let i = 0; i < n; i++) {
    const ch = chars[i]!, heat = 1 - EASE.enterSoft(clamp((t - times[i]!) / 0.2));
    c.fillStyle = heat > 0.02 ? mix(sw.type(1), sw.accentType(1), heat) : sw.type(1);
    c.fillText(ch, cx, y + h / 2);
    cx += c.measureText(ch).width;
  }
  // the caret blinks only while nothing is typed (a person mid-word holds it lit)
  const idle = n >= chars.length ? t - (times[chars.length - 1] ?? t0) : 0;
  if ((o.caret ?? true) && t >= t0 - 0.3 && (idle < 0.5 || Math.floor(idle / 0.5) % 2 === 1)) {
    c.fillStyle = sw.accent(1);
    c.fillRect(cx + 2, y + h / 2 - size * 0.55, Math.max(3, size * 0.09), size * 1.1);
  }
  c.restore();
  if (n >= chars.length && chars.length) markCanvas(c, { text, box: [x + pad - shift, y + h / 2 - size * 0.5, x + pad - shift + full, y + h / 2 + size * 0.5], color: typeColor(o.on, sw.type(1)), family: fam, kind: 'label' });
  return n;
}

/** One thing a scan finds: where it is on screen (captureRect of its box) and what the machine names it. */
export interface ScanTarget { rect: Rect; label: string }

/**
 * A control of a capture rebuilt as a live part over its own pixels (`rect` in screen px, from captureRect), so the
 * action the line names happens and shows its result. A `switch` slides its knob across while its track fills with
 * the accent, over 0.22 s from t0 (EASE.enter; `end: 'off'` turns it off instead); a `button` presses (0.94 for two
 * frames) at t0 and lands lit in the accent, its `label` turned to `result` (what it did: 'Share' to 'Shared') in
 * type that holds on it. `knock` paints the capture's own control out first (the page's colour there, the button's own until
 * it lights). Before t0 the part stands in its first state; its label is checked once it is at rest in either.
 * Returns how far it has gone (0..1).
 */
export function control(c: CanvasRenderingContext2D, [x, y, w, h]: Rect, t: number, t0: number | undefined, o: { kind: 'switch' | 'button'; end?: 'on' | 'off'; label?: string; result?: string; knock?: string; on?: Surface }) {
  const sw = swatch(o.on ?? 'bone'), k = t0 === undefined ? 0 : EASE.enter(clamp((t - t0) / 0.22));
  const lit = (o.end ?? 'on') === 'on' ? k : 1 - k;
  if (t0 !== undefined) logEnter(o.kind, o.kind === 'switch' ? 'move' : 'pop', t0, t0 + 0.22, { via: 'control' });
  c.save();
  if (o.knock) { c.fillStyle = o.knock; c.fillRect(x - 2, y - 2, w + 4, h + 4); }
  if (o.kind === 'switch') {
    c.fillStyle = mix(sw.rule(0.45), sw.accent(1), lit);
    c.beginPath(); c.roundRect(x, y, w, h, h / 2); c.fill();
    const knob = () => { c.beginPath(); c.arc(lerp(x + h / 2, x + w - h / 2, lit), y + h / 2, h / 2 - Math.max(2, h * 0.07), 0, Math.PI * 2); c.fill(); };
    castShadow(c, knob, { height: h / 400 });
    c.fillStyle = '#ffffff';
    knob();
  } else {
    // (pressed for two frames on its click, then up, lit)
    const since = t0 === undefined ? -1 : t - t0, s = since >= 0 && since < 2 / FPS ? 0.94 : 1, r = Math.min(h / 2, h * 0.3);
    c.translate(x + w / 2, y + h / 2); c.scale(s, s); c.translate(-x - w / 2, -y - h / 2);
    // (lit in the accent that holds type on this surface: the accent's dark under bone type on a light page, the
    // accent itself under ink type on a dark one)
    c.fillStyle = mix(o.knock ?? sw.ground(1), sw.accentType(1), lit);
    c.beginPath(); c.roundRect(x, y, w, h, r); c.fill();
    c.strokeStyle = mix(sw.rule(0.5), sw.accentType(1), lit); c.lineWidth = 2; c.stroke();
    const text = lit > 0.5 ? o.result ?? o.label : o.label;
    if (text) {
      const fam = F.grotesk(100, 700), size = Math.round(h * 0.42), col = mix(sw.type(1), rgba(o.on === 'ink' ? 'ink' : 'bone', 1), lit);
      c.font = font(fam, size); c.textBaseline = 'middle'; c.textAlign = 'center'; c.fillStyle = col;
      c.fillText(text, x + w / 2, y + h / 2);
      const half = layout(text, fam, size).width / 2;
      if (k === 0 || k === 1) markCanvas(c, { text, box: [x + w / 2 - half, y + h / 2 - size / 2, x + w / 2 + half, y + h / 2 + size / 2], color: typeColor(o.on, col), family: fam, kind: 'label' });
    }
  }
  c.restore();
  return k;
}

// ---------------------------------------------------------------- marks on the spoken word
//
// page, a circle drawn round the number, a strike through the old estimate, an arrow with its label, a
// callout pinned to a feature, a dimension line measuring it, a marker dropping on a map. Each takes the
// time its stroke starts (the word) and is a pure function of t. Strokes run on the motion tokens
// (motion.ts): a sweep or a line lands on EASE.enterSoft, a hit (strike, leader, dimension) on EASE.enter;
// a hand-drawn ring keeps a pen's in-out, a typed label its constant rate, a dropped marker gravity's
// accelerating fall and a one-frame squash where it lands.
//

const on = (s?: Surface) => swatch(s ?? 'ink');
/** A turn (rad) as the motion log carries it: degrees, 0 when none (lib/filmCheck.js tiltNotes reads it). */
const deg = (rad?: number) => ((rad ?? 0) * 180) / Math.PI;

/** How far a mark has been taken away at t: 0 until `until`, then to 1 over `dur` s (0.3) on EASE.enterSoft. */
const erased = (t: number, until: number | undefined, dur = 0.3) => (until === undefined || t < until ? 0 : EASE.enterSoft(clamp((t - until) / dur)));

/**
 * A hand's highlighter, for paper, scans and sketch media (a printed page, a filing): a product's screen or UI takes
 * uiMark, whose edges are the element's own. An accent highlighter sweeping across a region left to right on EASE.enterSoft in `dur` s (default 0.4), multiplied over
 * it (on 'print', added to the accent ink) so it never hides the text. `until` takes it away again over 0.3 s:
 * `erase: 'retract'` (default) wipes it off from its start the way it came, 'fade' fades it, so marks never pile up.
 */
export function highlight(c: CanvasRenderingContext2D, [x, y, w, h]: [number, number, number, number], t: number, t0: number | undefined, o: { track?: Ride; on?: Surface; dur?: number; until?: number; erase?: 'retract' | 'fade' } = {}): void {
  if (o.track) return ride(c, o.track, () => highlight(c, [x, y, w, h], t, t0, { ...o, track: undefined }));
  logEnter('mark', 'draw', t0, (t0 ?? 0) + (o.dur ?? 0.4), { via: 'highlight' });
  if (t0 === undefined || t < t0) return;
  const k = EASE.enterSoft(clamp((t - t0) / (o.dur ?? 0.4))), gone = erased(t, o.until);
  if (gone >= 1) return;
  const x0 = o.erase === 'fade' ? 0 : w * gone;
  c.save();
  c.globalCompositeOperation = o.on === 'print' ? 'lighter' : 'multiply';
  c.fillStyle = on(o.on).accent((o.on === 'print' ? 0.55 : 0.85) * (o.erase === 'fade' ? 1 - gone : 1));
  // a marker's edges are not ruler-straight
  c.beginPath();
  c.moveTo(x + x0, y + h * 0.06);
  c.lineTo(x + w * k, y);
  c.lineTo(x + w * k + h * 0.08, y + h * 0.96);
  c.lineTo(x + x0 - h * 0.04, y + h);
  c.closePath();
  c.fill();
  c.restore();
}

/**
 * A product's or a screen's mark, exact where a hand's is loose: on the element's own rect [x, y, w, h] (screen px:
 * captureRect, pageBox, a part's box) with its own corner `radius` (default 6), never turned. `kind`:
 *   'fill' (default)  a square-edged accent wash over it, swept left to right, multiplied (on 'print' added) so its
 *                     words stay readable; over a picture, on a marker layer of its own as highlight's (markerBlend)
 *   'box'             a crisp ring `width` px (default 2) `gap` px outside it (default 6), its corners concentric with
 *                     the element's (radius + gap), settling in from 8 px further out as it fades up; `handles` sets a
 *                     selection's square handles on its corners
 *   'rule'            a straight `width` px rule (default 2) `gap` px under it, drawn left to right
 * In the accent (or `color`) on EASE.enterSoft over `dur` s (default 0.3); `until` fades it over 0.3 s. One kind a beat;
 * to dim the rest, scrim with its hole on the same rect and radius (`bracket: false`). Returns its box, null before t0.
 */
export function uiMark(c: CanvasRenderingContext2D, [x, y, w, h]: [number, number, number, number], t: number, t0: number | undefined, o: { track?: Ride; kind?: 'fill' | 'box' | 'rule'; on?: Surface; color?: string; radius?: number; width?: number; gap?: number; handles?: boolean; dur?: number; until?: number } = {}): [number, number, number, number] | null {
  if (o.track) return ride(c, o.track, () => uiMark(c, [x, y, w, h], t, t0, { ...o, track: undefined }));
  const kind = o.kind ?? 'fill', dur = o.dur ?? 0.3;
  logEnter('mark', kind === 'box' ? 'fade' : 'draw', t0, (t0 ?? 0) + dur, { via: 'uiMark', kind, rot: 0 });
  if (t0 === undefined || t < t0) return null;
  const k = EASE.enterSoft(clamp((t - t0) / dur)), a = 1 - erased(t, o.until), sw = on(o.on);
  if (a <= 0) return null;
  const r = Math.max(0, Math.min(o.radius ?? 6, w / 2, h / 2)), lw = o.width ?? 2, col = o.color ?? sw.accent(1);
  c.save();
  c.globalAlpha *= a;
  if (kind === 'fill') {
    c.globalCompositeOperation = o.on === 'print' ? 'lighter' : 'multiply';
    c.beginPath(); c.roundRect(x, y, w, h, r); c.clip();
    c.fillStyle = o.color ?? sw.accent(o.on === 'print' ? 0.55 : 0.85);
    c.fillRect(x, y, w * k, h);
  } else if (kind === 'box') {
    const g = (o.gap ?? 6) + 8 * (1 - k);
    c.globalAlpha *= k;
    c.strokeStyle = col; c.lineWidth = lw;
    c.beginPath(); c.roundRect(x - g, y - g, w + 2 * g, h + 2 * g, r + g); c.stroke();
    if (o.handles) {
      // (a selection's handles: small squares in the ground's colour on its corners)
      const s = 4 + lw * 2;
      c.fillStyle = sw.ground(1);
      for (const [hx, hy] of [[x - g, y - g], [x + w + g, y - g], [x - g, y + h + g], [x + w + g, y + h + g]] as const) { c.fillRect(hx - s / 2, hy - s / 2, s, s); c.strokeRect(hx - s / 2, hy - s / 2, s, s); }
    }
  } else {
    c.fillStyle = col;
    c.fillRect(x, y + h + (o.gap ?? 6), w * k, lw);
  }
  c.restore();
  return [x, y, w, h] as [number, number, number, number];
}

/**
 * How a highlighter's own Layer2D goes over a picture: `comp.draw(r, marker.texture, out, markerBlend(light))`, `light`
 * the page's mean light under it (lumaUnder over 0.35). Multiplied over a light page or picture, its dark words stay
 * dark under the accent; screened at 0.8 over a dark one (a dark-mode app, a terminal, a log, night footage), its light
 * words stay light over the accent, at 3:1 and more, where a multiply would leave no mark at all. Either way the marked
 * words show through, which a sweep on an alpha-over layer covers.
 */
export function markerBlend(light: boolean): { mode: 'multiply' | 'screen'; opacity: number } {
  return light ? { mode: 'multiply', opacity: 1 } : { mode: 'screen', opacity: 0.8 };
}

/**
 * The pen a hand mark is drawn in: its colour (the accent on its surface unless `color` is given), its curve, and
 * `jitter` (px, default 0: a clean stroke; a felt tip's wobble, 2-6, only when the scene asks for one on hand media).
 */
type Pen = { on?: Surface; track?: Ride; color?: string; width?: number; dur?: number; ease?: (x: number) => number; alpha?: number; jitter?: number };
const penColor = (o: Pen) => o.color ?? on(o.on).accent(1);

/**
 * A hand's accent underline from x0 to x1 at y, rising a little along it (`jitter` px of felt tip when asked), drawn on in
 * `dur` s (default 0.3, EASE.enterSoft; `width` 8 px). On a product or UI, uiMark's 'rule' (straight, on the element).
 */
export function underline(c: CanvasRenderingContext2D, x0: number, x1: number, y: number, t: number, t0: number | undefined, o: Pen = {}): void {
  if (o.track) return ride(c, o.track, () => underline(c, x0, x1, y, t, t0, { ...o, track: undefined }));
  logEnter('mark', 'draw', t0, (t0 ?? 0) + (o.dur ?? 0.3), { via: 'underline' });
  if (t0 === undefined || t < t0) return;
  const k = (o.ease ?? EASE.enterSoft)(clamp((t - t0) / (o.dur ?? 0.3))), pts: P[] = [];
  for (let i = 0; i <= 24; i++) { const u = i / 24, x = x0 + (x1 - x0) * u; pts.push([x, y + 6 * (1 - u) - 4 * Math.sin(Math.PI * u) + (o.jitter ?? 0) * noise2(x * 0.04, y, 3)]); }
  markerStroke(c, pts, k, { color: penColor(o), width: o.width ?? 8, alpha: o.alpha ?? 1 });
}

/**
 * A hand-drawn accent ring round (cx, cy), one marker stroke (ringPoints: a superellipse of 1.08 turns closing 4% inside
 * its start, upright unless `rotate` (rad) turns it, `jitter` px of felt tip when asked), drawn on in `dur` s (default 0.45; 0.4-0.8: a pen's in-out
 * cubic, it speeds up and slows to close; the freeze's is 10 frames on SHOT.swift); `seed` varies the wobble. `until`
 * takes it away over 0.3 s: `erase: 'retract'` (default) undraws it from where it began, chasing its end, 'fade' fades
 * it, so rings never pile up.
 */
export function circle(c: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, t: number, t0: number | undefined, o: Pen & { seed?: number; until?: number; erase?: 'retract' | 'fade'; rotate?: number } = {}): void {
  if (o.track) return ride(c, o.track, () => circle(c, cx, cy, rx, ry, t, t0, { ...o, track: undefined }));
  logEnter('mark', 'draw', t0, (t0 ?? 0) + (o.dur ?? 0.45), { via: 'circle', rot: deg(o.rotate) });
  if (t0 === undefined || t < t0) return;
  const k = (o.ease ?? ease.inOutCubic)(clamp((t - t0) / (o.dur ?? 0.45))), gone = erased(t, o.until);
  if (gone >= 1) return;
  // (a small ring wobbles less: felt tip's 6 px on a 30 px ring is a scribble)
  const pts = ringPoints([cx, cy, rx, ry], { seed: o.seed ?? 11, rotate: o.rotate, jitter: Math.min(o.jitter ?? 0, 0.08 * Math.min(rx, ry)) });
  markerStroke(c, pts, k, { color: penColor(o), width: o.width ?? 7, alpha: (o.alpha ?? 1) * (o.erase === 'fade' ? 1 - gone : 1), from: o.erase === 'fade' ? 0 : k * gone });
}


/** A strike through (the old estimate, the wrong number): one hard stroke on EASE.enter in 0.18 s. */
export function strike(c: CanvasRenderingContext2D, [x0, y0]: P, [x1, y1]: P, t: number, t0: number | undefined, o: { on?: Surface; width?: number } = {}) {
  logEnter('mark', 'draw', t0, (t0 ?? 0) + 0.18, { via: 'strike' });
  if (t0 === undefined || t < t0) return;
  const k = EASE.enter(clamp((t - t0) / 0.18));
  c.save();
  c.strokeStyle = on(o.on).accent(1); c.lineWidth = o.width ?? 10; c.lineCap = 'round';
  c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k); c.stroke();
  c.restore();
}

/**
 * An accent arrow drawn from a to b on EASE.enterSoft in `dur` s (default 0.35; its head lands at the end). `curve` bows it
 * sideways (a fraction of its length); `label` is typed at its tail.

/**
 * A hand's hooked accent arrow from a to b: a quadratic bowed sideways by `curve` (a fraction of its length) or through
 * `bend` (a control point), `jitter` px of felt tip when asked (default 0), its shaft drawn on EASE.enterSoft over the first 0.7 of `dur` s
 * (default 0.35) and its two wings over the rest. `label` is typed at its tail. Returns 0..1 of it drawn.
 */
export function arrow(c: CanvasRenderingContext2D, a: P, b: P, t: number, t0: number | undefined, o: Pen & { label?: string; curve?: number; bend?: P; seed?: number } = {}): number {
  if (o.track) return ride(c, o.track, () => arrow(c, a, b, t, t0, { ...o, track: undefined }));
  const dur = o.dur ?? 0.35;
  logEnter('mark', 'draw', t0, (t0 ?? 0) + dur, { via: 'arrow' });
  if (t0 === undefined || t < t0) return 0;
  const shaft = (o.ease ?? EASE.enterSoft)(clamp((t - t0) / (dur * 0.7))), head = EASE.enterSoft(clamp((t - t0 - dur * 0.7) / (dur * 0.3)));
  const q = o.bend ?? [(a[0] + b[0]) / 2 - (b[1] - a[1]) * (o.curve ?? 0), (a[1] + b[1]) / 2 + (b[0] - a[0]) * (o.curve ?? 0)];
  const pts: P[] = [], seed = o.seed ?? 5, jit = o.jitter ?? 0;
  for (let i = 0; i <= 40; i++) {
    const u = i / 40, x = (1 - u) ** 2 * a[0] + 2 * (1 - u) * u * q[0] + u * u * b[0], y = (1 - u) ** 2 * a[1] + 2 * (1 - u) * u * q[1] + u * u * b[1];
    pts.push([x + jit * noise2(x * 0.03, y * 0.03, seed), y + jit * noise2(x * 0.03 + 9, y * 0.03, seed)]);
  }
  const w = o.width ?? 7, color = penColor(o), alpha = o.alpha ?? 1;
  markerStroke(c, pts, shaft, { color, width: w, alpha });
  if (head > 0) {
    const ang = Math.atan2(b[1] - q[1], b[0] - q[0]), len = w * 4.2;
    for (const s of [1, -1]) markerStroke(c, [b, [b[0] - Math.cos(ang + s * 0.5) * len, b[1] - Math.sin(ang + s * 0.5) * len]], head, { color, width: w, alpha });
  }
  if (o.label) label(c, o.label, a[0], a[1] - 18, t, t0, { on: o.on, align: 'left', base: 'bottom' });
  return shaft * 0.7 + head * 0.3;
}

/** How wide label() sets `text` at `size` px (default 40), its plate aside: to know where one has room. */
export function labelWidth(text: string, size = 40, family = TYPE.label) { return layout(text, family, size).width; }

/**
 * A label typed out at 12 ms a character from t0 (a constant rate: typing never eases; mono, default 40 px: the machine's voice), behind a
 * block cursor while it types; on a knock-out plate in the ground's colour unless `knock` is false (0.82 on the film's
 * own ground; over a picture as opaque as the picture's light under it asks, measured: plateFor, up to 0.96);
 * `accent` sets it in the accent; `alpha` (0..1) draws it, plate and all, at that opacity (a label giving
 * way). Returns its box.
 */
export function label(c: CanvasRenderingContext2D, text: string, x: number, y: number, t: number, t0: number | undefined, o: { track?: Ride; on?: Surface; size?: number; align?: 'left' | 'right' | 'center'; base?: 'top' | 'bottom' | 'middle'; accent?: boolean; knock?: boolean; alpha?: number; family?: string } = {}): [number, number, number, number] | null {
  // (a label rides the point level and at its size: words to read; `fixed: false` on the track turns and grows it too)
  if (o.track) return ride(c, { fixed: true, ...o.track }, () => label(c, text, x, y, t, t0, { ...o, track: undefined }));
  logEnter('label', 'type', t0, (t0 ?? 0) + text.length * 0.012, { text });
  if (t0 === undefined || t < t0) return null;
  const size = o.size ?? 40, fam = o.family ?? TYPE.label, sw = on(o.on), alpha = clamp(o.alpha ?? 1);
  const n = Math.min(text.length, Math.floor((t - t0) / 0.012));
  const shown = text.slice(0, n), w = labelWidth(text, size, fam);
  const x0 = o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x;
  const top = o.base === 'top' ? y : o.base === 'bottom' ? y - size : y - size * 0.55;
  c.save();
  c.globalAlpha *= alpha;
  // a knock-out plate in the ground's colour, as a technical drawing sets a label over its hatching; over a
  // picture (a white page, a bright map, a sky) the light under the whole plate sets how much of it it holds back
  if ((o.knock ?? true) && o.on !== 'print' && shown) {
    const ground = cssLinear(sw.ground(1)), under = pictureLight(c, [x0 - size * 0.25, top - size * 0.12, x0 + w + size * 0.25, top + size * 1.12]);
    const a = plateFor(under, luminance(typeColor(o.on, o.accent ? sw.accentType(1) : sw.type(1))), ground ? luminance(ground) : 0);
    c.fillStyle = sw.ground(a); c.fillRect(x0 - size * 0.25, top - size * 0.12, layout(shown, fam, size).width + size * 0.5, size * 1.24);
  }
  c.font = font(fam, size);
  c.textBaseline = o.base ?? 'middle';
  c.textAlign = 'left';
  c.fillStyle = o.accent ? sw.accentType(1) : sw.type(1);
  c.fillText(shown, x0, y);
  if (n < text.length) { c.fillStyle = sw.accent(1); c.fillRect(x0 + layout(shown, fam, size).width + 4, y - size * 0.5, size * 0.55, size); }
  c.restore();
  // (checked once it is up in full, as drawStatement's words are: a label still typing, or fading in or out,
  // is on its way and is not measured against its colour at full strength)
  if (n >= text.length && alpha >= 1) markCanvas(c, { text, box: [x0, top, x0 + w, top + size], color: typeColor(o.on, o.accent ? sw.accentType(1) : sw.type(1)), family: fam, kind: 'label', size });
  return [x0, top, x0 + w, top + size] as [number, number, number, number];
}

/**
 * A callout: an accent dot on the feature, an elbow leader shooting out to the label (EASE.enter, 0.2 s), then the
 * label typed. `at` is the feature (screen px: for a photo, toScreen() of its pixel), `to` where the label sits.
 */
export function callout(c: CanvasRenderingContext2D, at: P, to: P, text: string, t: number, t0: number | undefined, o: { track?: Ride; on?: Surface; size?: number } = {}): void {
  if (o.track) return ride(c, { fixed: true, ...o.track }, () => callout(c, at, to, text, t, t0, { ...o, track: undefined }));
  // (its leader; the label typed after it logs itself)
  logEnter('mark', 'draw', t0, (t0 ?? 0) + 0.2, { via: 'callout' });
  if (t0 === undefined || t < t0) return;
  const sw = on(o.on), k = EASE.enter(clamp((t - t0) / 0.2));
  const elbow: P = [at[0] + (to[0] - at[0]) * 0.25, to[1]];
  c.save();
  c.fillStyle = sw.accent(1);
  c.beginPath(); c.arc(at[0], at[1], 9 * Math.min(1, k * 2), 0, Math.PI * 2); c.fill();
  c.strokeStyle = sw.accent(1); c.lineWidth = 4; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(at[0], at[1]);
  const l1 = Math.hypot(elbow[0] - at[0], elbow[1] - at[1]), l2 = Math.abs(to[0] - elbow[0]), L = (l1 + l2) * k;
  if (L <= l1) c.lineTo(at[0] + (elbow[0] - at[0]) * (L / Math.max(1e-6, l1)), at[1] + (elbow[1] - at[1]) * (L / Math.max(1e-6, l1)));
  else { c.lineTo(elbow[0], elbow[1]); c.lineTo(elbow[0] + Math.sign(to[0] - elbow[0]) * (L - l1), elbow[1]); }
  c.stroke();
  c.restore();
  if (k >= 1) label(c, text, to[0] + (to[0] >= at[0] ? 14 : -14), to[1], t, t0 + 0.2, { on: o.on, size: o.size, align: to[0] >= at[0] ? 'left' : 'right' });
}

/**
 * A dimension line from a to b (an architect's: extension ticks, arrowheads, the value in its middle),
 * drawn out from its middle on EASE.enter in 0.35 s. `offset` moves it off the measured edge (perpendicular, px).
 * `struck` (a time) retires it: the line dims to 40% and its value is crossed out in the accent. `alpha` (0..1)
 * draws it, plate and all, at that opacity (a dimension giving way, as label's: under 1 it is not measured).
 */
export function dimension(c: CanvasRenderingContext2D, a: P, b: P, text: string, t: number, t0: number | undefined, o: { track?: Ride; on?: Surface; offset?: number; size?: number; struck?: number; alpha?: number } = {}): void {
  if (o.track) return ride(c, o.track, () => dimension(c, a, b, text, t, t0, { ...o, track: undefined }));
  logEnter('mark', 'draw', t0, (t0 ?? 0) + 0.35, { via: 'dimension', text });
  if (t0 !== undefined) logEnter('mark', 'draw', o.struck, (o.struck ?? 0) + 0.25, { via: 'struck', text });
  if (t0 === undefined || t < t0) return;
  const sw = on(o.on), k = EASE.enter(clamp((t - t0) / 0.35));
  const struck = o.struck !== undefined && t >= o.struck ? clamp((t - o.struck) / 0.25) : 0, dim = 1 - 0.6 * ease.outCubic(struck), fade = clamp(o.alpha ?? 1);
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy), nx = -dy / len, ny = dx / len, off = o.offset ?? 0;
  const A: P = [a[0] + nx * off, a[1] + ny * off], B: P = [b[0] + nx * off, b[1] + ny * off];
  const M: P = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
  const ea: P = [M[0] + (A[0] - M[0]) * k, M[1] + (A[1] - M[1]) * k], eb: P = [M[0] + (B[0] - M[0]) * k, M[1] + (B[1] - M[1]) * k];
  c.save();
  c.globalAlpha = dim * fade;
  c.strokeStyle = c.fillStyle = sw.type(0.95); c.lineWidth = 3; c.lineCap = 'butt';
  c.beginPath(); c.moveTo(ea[0], ea[1]); c.lineTo(eb[0], eb[1]); c.stroke();
  if (k > 0.9) {
    for (const [p, q] of [[a, A], [b, B]] as const) { c.beginPath(); c.moveTo(p[0] + nx * 6 * Math.sign(off || 1), p[1] + ny * 6 * Math.sign(off || 1)); c.lineTo(q[0] + nx * 14 * Math.sign(off || 1), q[1] + ny * 14 * Math.sign(off || 1)); c.stroke(); }
    const ux = dx / len, uy = dy / len, s = 16;
    for (const [p, d] of [[A, 1], [B, -1]] as const) { c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(p[0] + (ux * d) * s - nx * s * 0.4, p[1] + (uy * d) * s - ny * s * 0.4); c.lineTo(p[0] + (ux * d) * s + nx * s * 0.4, p[1] + (uy * d) * s + ny * s * 0.4); c.closePath(); c.fill(); }
  }
  c.restore();
  if (k > 0.6) {
    const size = o.size ?? 44, fam = F.grotesk(100, 700), w = layout(text, fam, size).width;
    c.save();
    c.translate(M[0], M[1]);
    c.rotate(Math.abs(dx) >= Math.abs(dy) ? 0 : -Math.PI / 2);
    c.globalAlpha *= fade;
    c.fillStyle = sw.ground(o.on === 'print' ? 1 : 0.85);
    if (o.on !== 'print') c.fillRect(-w / 2 - 12, -size * 0.62, w + 24, size * 1.24);
    c.font = font(fam, size); c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = sw.type(1); c.globalAlpha = clamp((k - 0.6) / 0.4) * dim * fade;
    c.fillText(text, 0, 2);
    // (a struck value is retired on purpose: only a standing one is held to the contrast floor)
    if (k >= 1 && struck === 0 && fade >= 1) markCanvas(c, { text, box: [-w / 2, 2 - size * 0.38, w / 2, 2 + size * 0.38], color: typeColor(o.on, sw.type(1)), family: fam, kind: 'label', size });
    if (struck > 0) {
      // crossed out as an editor would: one stroke through the value, slightly rising
      const sk = EASE.enter(clamp((t - o.struck!) / 0.18)), x0 = -w / 2 - 14, x1 = x0 + (w + 28) * sk;
      c.globalAlpha = fade; c.strokeStyle = sw.accent(1); c.lineWidth = Math.max(6, size * 0.16); c.lineCap = 'round';
      c.beginPath(); c.moveTo(x0, 6); c.lineTo(x1, 6 - 10 * sk); c.stroke();
    }
    c.restore();
  }
}

/**
 * An accent marker dropping onto a point (scale 3.6 -> 1 in 0.14 s, accelerating as a falling thing does),
 * squashed for the one frame it lands (1.3 x 0.72: a phone-sized exaggeration), a shock ring spreading on
 * EASE.enterSoft for 0.5 s as it lands.
 */
export function marker(c: CanvasRenderingContext2D, x: number, y: number, t: number, t0: number | undefined, o: { track?: Ride; on?: Surface; r?: number } = {}): void {
  if (o.track) return ride(c, o.track, () => marker(c, x, y, t, t0, { ...o, track: undefined }));
  logEnter('mark', 'pop', t0, (t0 ?? 0) + 0.14, { via: 'marker' });
  if (t0 === undefined || t < t0) return;
  const sw = on(o.on), r = o.r ?? 14, a = clamp((t - t0) / 0.14), s = 3.6 - 2.6 * ease.inQuad(a);
  // (the landing frame: the first frame at or after the drop ends)
  const land = t0 + 0.14, squash = t >= land && t < land + 1 / FPS;
  c.save();
  if (a >= 1) {
    const ring = clamp((t - land) / 0.5);
    if (ring < 1) { c.strokeStyle = sw.accent(1 - ring); c.lineWidth = 3; c.beginPath(); c.arc(x, y, r * (1 + 4 * EASE.enterSoft(ring)), 0, Math.PI * 2); c.stroke(); }
  }
  c.globalAlpha = Math.min(1, a * 2);
  c.fillStyle = sw.accent(1);
  c.beginPath(); c.ellipse(x, y, r * s * (squash ? 1.3 : 1), r * s * (squash ? 0.72 : 1), 0, 0, Math.PI * 2); c.fill();
  c.restore();
}

/** Jitter for hand-placed marks (deterministic). */
export const jitter = (i: number, amp: number) => (hash(i, 77) - 0.5) * 2 * amp;

/**
 * A loupe's marks, for inset()'s geometry at the layer's frame time (insetGeom): a ring round the region of
 * the page the lens shows, the lens's rim, and the two leaders tangent to both, drawn out from the page to
 * the lens over 0.2 s on EASE.enter from 4 frames after the lens starts. Nothing before its word.
 */
export function insetMarks(c: CanvasRenderingContext2D, g: InsetGeom | null, t: number, o: { on?: Surface; width?: number } = {}) {
  if (g) logEnter('mark', 'draw', g.t0 + 4 / FPS, g.t0 + 4 / FPS + 0.2, { via: 'inset' });
  if (!g || t < g.t0) return;
  const sw = on(o.on), k = EASE.enter(clamp((t - g.t0 - 4 / FPS) / 0.2));
  c.save();
  c.strokeStyle = sw.accent(1); c.lineWidth = o.width ?? 4; c.lineCap = 'round';
  c.beginPath(); c.arc(g.src[0], g.src[1], g.srcR, 0, Math.PI * 2); c.stroke();
  c.beginPath(); c.arc(g.at[0], g.at[1], g.r, 0, Math.PI * 2); c.stroke();
  // the outer tangents of the two circles (none while one holds the other)
  const dx = g.at[0] - g.src[0], dy = g.at[1] - g.src[1], d = Math.hypot(dx, dy);
  if (k > 0 && d > Math.abs(g.r - g.srcR) + 1) {
    const th = Math.atan2(dy, dx), ph = Math.acos((g.srcR - g.r) / d);
    c.beginPath();
    for (const s of [1, -1]) {
      const a = th + s * ph, x0 = g.src[0] + g.srcR * Math.cos(a), y0 = g.src[1] + g.srcR * Math.sin(a);
      const x1 = g.at[0] + g.r * Math.cos(a), y1 = g.at[1] + g.r * Math.sin(a);
      c.moveTo(x0, y0); c.lineTo(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k);
    }
    c.lineWidth = Math.max(2, (o.width ?? 4) * 0.6);
    c.stroke();
  }
  c.restore();
}

/**
 * Everything but the hero drains: a scrim in the ground's dark takes `dim` of the light (default 0.7: the
 * rest keeps 0.15-0.4) on EASE.enterSoft over `dur` s (default 0.4) from t0, with a hole round `hole` (a rect
 * [x, y, w, h], its corners rounded by `radius`, or a circle [cx, cy, r]) grown by `pad` px (default 12), and
 * an accent bracket round the hole `bracket` s after t0 (default 0.35; false for none). The hero keeps its own
 * light: draw it first, at the coordinates the hole is given (screen px, or sheet px under cam.apply). The
 * scrim covers whatever its canvas already holds outside the hole, so the type and marks that must keep their
 * light (a label, callouts, a ring on the hero) are drawn after it. `keep` leaves more regions undimmed, with
 * no bracket: rects [x, y, w, h] or circles [cx, cy, r] in the same px (a loupe's lens drawn under the layer,
 * a legend). On 'ink' (a dark ground, footage) the rest darkens, on 'bone' it pales. Returns the hole's box.
 */
export function scrim(c: CanvasRenderingContext2D, hole: [number, number, number, number] | [number, number, number], t: number, t0: number | undefined, o: { on?: Surface; dim?: number; dur?: number; pad?: number; radius?: number; bracket?: number | false; keep?: ([number, number, number, number] | [number, number, number])[] } = {}) {
  logEnter('scrim', 'fade', t0, (t0 ?? 0) + (o.dur ?? 0.4));
  if (t0 === undefined || t < t0) return null;
  const sw = on(o.on), pad = o.pad ?? 12, k = EASE.enterSoft(clamp((t - t0) / (o.dur ?? 0.4)));
  const round = hole.length === 3;
  const [x, y, w, h] = round ? [hole[0] - hole[2] - pad, hole[1] - hole[2] - pad, 2 * (hole[2] + pad), 2 * (hole[2] + pad)] : [hole[0] - pad, hole[1] - pad, hole[2] + 2 * pad, hole[3] + 2 * pad];
  c.save();
  // the whole frame in the drawing's own space (a camera may be applied)
  const m = c.getTransform(), det = m.a * m.d - m.b * m.c || 1;
  const back = (sx: number, sy: number): P => [(m.d * (sx - m.e) - m.c * (sy - m.f)) / det, (m.a * (sy - m.f) - m.b * (sx - m.e)) / det];
  const corners = [back(0, 0), back(W, 0), back(W, H), back(0, H)];
  const frame = () => { c.moveTo(...corners[0]!); for (const q of corners.slice(1)) c.lineTo(...q); c.closePath(); };
  if (o.keep?.length) {
    // (the kept regions are clipped out, the bracket with them: what the canvas holds there, or what shows
    // through it from below, stays as it is)
    c.beginPath(); frame();
    for (const q of o.keep) {
      if (q.length === 3) { c.moveTo(q[0] + q[2], q[1]); c.arc(q[0], q[1], q[2], 0, Math.PI * 2); }
      else c.rect(q[0], q[1], q[2], q[3]);
    }
    c.clip('evenodd');
  }
  // the frame, then the hole
  c.beginPath(); frame();
  if (round) { c.moveTo(x + w, y + h / 2); c.arc(x + w / 2, y + h / 2, w / 2, 0, Math.PI * 2); }
  else c.roundRect(x, y, w, h, o.radius ?? 0);
  // (the rest fades toward the ground: darker on ink or footage, paler on bone)
  c.fillStyle = sw.ground((o.dim ?? 0.7) * k);
  c.fill('evenodd');
  const b = o.bracket === false ? null : clamp((t - t0 - (o.bracket ?? 0.35)) / 0.25);
  if (b !== null && b > 0) {
    // corner brackets (a ring round a circle) in the accent, drawn out from each corner
    const e = EASE.enter(b), arm = Math.min(48, Math.min(w, h) * 0.18) * e;
    c.strokeStyle = sw.accent(1); c.lineWidth = 4; c.lineCap = 'square';
    c.beginPath();
    if (round) c.arc(x + w / 2, y + h / 2, w / 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * e);
    else for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]] as const) {
      c.moveTo(cx, cy + sy * arm); c.lineTo(cx, cy); c.lineTo(cx + sx * arm, cy);
    }
    c.stroke();
  }
  c.restore();
  return [x, y, w, h] as [number, number, number, number];
}


/**
 * A selection that travels down a list (steps, rows of a page, lines of a log): an accent band behind row i from
 * its word `at[i]`, sweeping in on the first row as highlight() does and handing off to each next row over
 * `handoff` s (default 0.2, EASE.move). `rows` are [x, y, w, h] in the drawing's px; `until` takes it away
 * (0.3 s). On 'bone' or a light page it multiplies, on 'ink' it is a translucent accent, on 'print' accent ink.
 * Returns the lit row (-1 before the first word, or once taken away): dim the others (focusList).
 */
export function travel(c: CanvasRenderingContext2D, rows: Rect[], at: (number | undefined)[], t: number, o: { on?: Surface; handoff?: number; until?: number } = {}) {
  // (the motion log: the band sweeping in on its first row, then handing off to each next one)
  const lead = at.findIndex((x) => x !== undefined);
  at.forEach((x, j) => { if (j < rows.length) logEnter('mark', j === lead ? 'draw' : 'move', x, (x ?? 0) + (j === lead ? 0.4 : o.handoff ?? 0.2), { via: 'travel', row: j }); });
  let i = -1;
  for (let j = 0; j < rows.length; j++) if (at[j] !== undefined && t >= at[j]!) i = j;
  const gone = erased(t, o.until);
  if (i < 0 || gone >= 1) return -1;
  const first = at.findIndex((x) => x !== undefined), r = rows[i]!;
  let [x, y, w, h] = r;
  if (i === first) w *= EASE.enterSoft(clamp((t - at[i]!) / 0.4));
  else {
    const p = rows[Math.max(first, i - 1)]!, k = EASE.move(clamp((t - at[i]!) / (o.handoff ?? 0.2)));
    [x, y, w, h] = [lerp(p[0], r[0], k), lerp(p[1], r[1], k), lerp(p[2], r[2], k), lerp(p[3], r[3], k)];
  }
  const sw = on(o.on), a = 1 - gone;
  c.save();
  c.globalCompositeOperation = o.on === 'print' ? 'lighter' : o.on === 'bone' ? 'multiply' : 'source-over';
  c.fillStyle = sw.accent((o.on === 'print' ? 0.55 : o.on === 'bone' ? 0.85 : 0.24) * a);
  const g = h * 0.12;
  c.beginPath(); c.roundRect(x - g, y - g * 0.5, w + 2 * g, h + g, Math.min(8, h * 0.15)); c.fill();
  c.restore();
  return i;
}

/** One item's look in a list lit in turn (focusList). */
export interface FocusItem { alpha: number; scale: number; check: number; lit: boolean; done: boolean }

/**
 * A redaction: an opaque ink bar over a field (a name, a figure, a line of a real page: [x, y, w, h], screen px
 * from toScreen, or sheet px under the camera), `pad` px past it on each side (default 8; 4-16), wiping on left
 * to right in 0.12 s (out-cubic) on its word, or `slam: true` striking down like a stamp (stampPose). `tag` (a
 * mono word in the accent, 'WITHHELD') is typed under the bar as it lands. `on` is the surface the bar sits on.
 */
export function redact(c: CanvasRenderingContext2D, [x, y, w, h]: Rect, t: number, t0: number | undefined, o: { pad?: number; slam?: boolean; tag?: string; on?: Surface } = {}) {
  if (t0 === undefined) return;
  // (a slammed bar is logged by stampPose, as a stamp)
  if (!o.slam) logEnter('mark', 'draw', t0, t0 + 0.12, { via: 'redact' });
  const pad = o.pad ?? 8, X = x - pad, Y = y - pad * 0.5, Wd = w + 2 * pad, Hd = h + pad;
  const pose = o.slam ? stampPose(t, t0) : null;
  if (o.slam ? !pose : t < t0) return;
  const k = o.slam ? 1 : ease.outCubic(clamp((t - t0) / 0.12));
  c.save();
  // (the film's ink on a page; on a print plate, its type ink)
  c.fillStyle = o.on === 'print' ? INK.type(1) : rgba('ink', 1);
  if (pose) { c.translate(X + Wd / 2, Y + Hd / 2); c.scale(pose.sx, pose.sy); c.translate(-(X + Wd / 2), -(Y + Hd / 2)); }
  // a bar laid by hand: its ends a touch off square
  c.beginPath();
  c.moveTo(X, Y + 1); c.lineTo(X + Wd * k, Y); c.lineTo(X + Wd * k + 1.5, Y + Hd); c.lineTo(X - 1, Y + Hd - 1); c.closePath();
  c.fill();
  c.restore();
  if (o.tag && k >= 1) label(c, o.tag, X, Y + Hd + 10, t, o.slam ? t0 + 0.1 : t0 + 0.12, { on: o.on, size: Math.max(24, Math.min(40, h * 0.7)), accent: true, base: 'top' });
}

// ---------------------------------------------------------------- a picture stopped dead and marked by hand
//
// A moving picture stopped dead and marked by hand, then let go: video-shotcraft's freeze-annotate
// (demos/rhythm/speed-ramp-freeze/FreezeAnnotateReal.tsx; Copyright 2026 Wei Yihao, Apache License 2.0,
// library/licences/Apache-2.0.txt; modified: redrawn for Canvas2D), its numbers and its marks redrawn for
// Canvas2D. The marker is one stroke: a superellipse ring of 1.08 turns that closes 4% inside itself (a hand's
// ring never meets its start), jittered like felt tip on a page (its feTurbulence, scale 6), drawn in 10 frames;
// a hooked arrow (shaft 6 frames, head 3); the note's underline in 10. The pause says so: a shutter flash, the
// frame's four corner brackets springing in, the LIVE chip turning PAUSED with the timecode stopped, FRAME HELD.
const FR = 1 / 30;

/** video-shotcraft's named curves (its Polish EASE), as cubic beziers. */
export const SHOT = {
  /** An entrance that lands hard (≈ out-expo). */
  snappy: bezierEase(0.16, 1, 0.3, 1),
  /** A softer entrance for what follows (≈ out-quint). */
  out: bezierEase(0.22, 1, 0.36, 1),
  /** The general move: a quick start, a very soft landing. */
  swift: bezierEase(0.4, 0, 0.2, 1),
  /** An exit at speed (≈ in-quart). */
  exit: bezierEase(0.7, 0, 0.84, 0),
  /** A pop 8% over and back: position or scale only. */
  overshoot: bezierEase(0.34, 1.45, 0.64, 1),
};

/** 0..1 of a move `dur` s long from t0 under `ease`. */
export const rampAt = (t: number, t0: number, dur: number, ease: (x: number) => number = SHOT.snappy) => ease(clamp((t - t0) / Math.max(1e-6, dur)));

/**
 * The points of the marker's one-stroke ring round [cx, cy] with radii rx, ry: a superellipse (exponent 2/3,
 * n = 3) from `start` rad (default -2.3, the upper left) clockwise over `turns` (1.08), its radius drawn in by
 * `shrink` (0.04) along the stroke, turned `rotate` rad (default 0), each point pushed up to `jitter` px
 * (default 0) by a seeded noise field: a hand's one-stroke ring; its wobble and turn only when a scene asks.
 */
export function ringPoints([cx, cy, rx, ry]: [number, number, number, number], o: { turns?: number; start?: number; shrink?: number; rotate?: number; jitter?: number; seed?: number; n?: number } = {}): P[] {
  const n = o.n ?? 140, a0 = o.start ?? -2.3, turns = o.turns ?? 1.08, shrink = o.shrink ?? 0.04, rot = o.rotate ?? 0;
  const jit = o.jitter ?? 0, seed = o.seed ?? 11, cr = Math.cos(rot), sr = Math.sin(rot), SE = 2 / 3;
  const out: P[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, a = a0 + u * TAU * turns, k = 1 - shrink * u, ca = Math.cos(a), sa = Math.sin(a);
    const px = Math.sign(ca) * Math.pow(Math.abs(ca), SE) * rx * k, py = Math.sign(sa) * Math.pow(Math.abs(sa), SE) * ry * k;
    const x = cx + px * cr - py * sr, y = cy + px * sr + py * cr;
    out.push([x + jit * noise2(x * 0.022, y * 0.022, seed), y + jit * noise2(x * 0.022 + 41, y * 0.022 - 17, seed)]);
  }
  return out;
}

/** A marker stroke along `pts`, its length from `from` (0..1, default 0) to `k` (0..1) drawn, round-capped: every hand mark's one pen. */
function markerStroke(c: CanvasRenderingContext2D, pts: P[], k: number, o: { color: string; width?: number; alpha?: number; from?: number }) {
  if (!(k > 0) || pts.length < 2) return;
  const L: number[] = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  const total = L[L.length - 1]!, end = total * Math.min(1, k), start = total * clamp(o.from ?? 0);
  if (!(end > start)) return;
  // (the point at length d along the stroke)
  const at = (d: number): P => {
    let i = 1;
    while (i < pts.length - 1 && L[i]! < d) i++;
    const f = (d - L[i - 1]!) / Math.max(1e-6, L[i]! - L[i - 1]!);
    return [pts[i - 1]![0] + (pts[i]![0] - pts[i - 1]![0]) * f, pts[i - 1]![1] + (pts[i]![1] - pts[i - 1]![1]) * f];
  };
  c.save();
  c.globalAlpha *= o.alpha ?? 0.92;
  c.strokeStyle = o.color; c.lineWidth = o.width ?? 11; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(...at(start));
  for (let i = 1; i < pts.length; i++) if (L[i]! > start && L[i]! < end) c.lineTo(pts[i]![0], pts[i]![1]);
  c.lineTo(...at(end));
  c.stroke();
  c.restore();
}


/**
 * The pause, said by the frame itself, from `at` to `until`: four corner brackets 64 px long sprung in from
 * outside the frame (`inset` from its edges, default 48) and FRAME HELD · 0 FPS at `label` y (default 40 px at
 * min(1176, H - 740); null hides the words), both gone over 8 frames from `until`. Returns 0..1 of them shown.
 */
export function heldFrame(c: CanvasRenderingContext2D, t: number, at: number, until: number, o: { color: string; inset?: number; w?: number; h?: number; label?: number | null; size?: number }) {
  if (t < at) return 0;
  const s = Math.min(1, SHOT.overshoot(clamp((t - at) / (9 * FR)))) * (1 - rampAt(t, until, 8 * FR, SHOT.exit));
  const sIn = SHOT.overshoot(clamp((t - at) / (9 * FR)));
  if (!(s > 0.001)) return 0;
  const W = o.w ?? FW, H = o.h ?? FH, m = o.inset ?? 48, L = 64, off = (1 - sIn) * 40;
  c.save();
  c.globalAlpha *= Math.min(1, s * 1.5);
  c.strokeStyle = o.color; c.lineWidth = 5; c.lineCap = 'square';
  for (const [x, y, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]] as const) {
    const ox = x - sx * off, oy = y - sy * off;
    c.beginPath(); c.moveTo(ox, oy + sy * L); c.lineTo(ox, oy); c.lineTo(ox + sx * L, oy); c.stroke();
  }
  if (o.label !== null) {
    const size = o.size ?? 40, fam = F.mono(700), text = 'FRAME HELD · 0 FPS';
    c.font = font(fam, size); c.letterSpacing = `${(size * 0.24).toFixed(1)}px`; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    c.fillStyle = o.color; c.globalAlpha *= s * 0.85;
    const y = o.label ?? Math.min(1176, H - 740), w = c.measureText(text).width;
    c.fillText(text, W / 2, y);
    if (s >= 1) markCanvas(c, { text, box: [W / 2 - w / 2, y - size * 0.75, W / 2 + w / 2, y + size * 0.1], color: cssLinear(o.color) ?? [1, 1, 1], family: fam, kind: 'label', size });
  }
  c.restore();
  return s;
}

/** A timecode HH:MM:SS:FF of `secs` at 30 fps (from `base` s, default 0). */
export function timecode(secs: number, base = 0) {
  const total = Math.max(0, Math.floor((secs + base) * 30));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(Math.floor(total / 108000))}:${p(Math.floor(total / 1800) % 60)}:${p(Math.floor(total / 30) % 60)}:${p(total % 30)}`;
}

/**
 * The deck's state chip at [x, y] (top left) and its timecode beside it: '● LIVE' on a faint plate, or, frozen,
 * '❚❚ PAUSED' white on the marker's colour and the timecode in it. `ink` the type's colour, `plate` the faint
 * plate's. Returns the chip's right edge.
 */
export function liveChip(c: CanvasRenderingContext2D, x: number, y: number, frozen: boolean, code: string, o: { color: string; ink: string; plate: string; live?: string; size?: number }) {
  const size = o.size ?? 40, fam = F.mono(700), label = frozen ? 'PAUSED' : 'LIVE';
  c.save();
  c.font = font(fam, size); c.letterSpacing = `${(size * 0.12).toFixed(1)}px`; c.textBaseline = 'middle'; c.textAlign = 'left';
  const icon = size * 0.62, tw = c.measureText(label).width, pw = 22 + icon + 14 + tw + 22, ph = size * 1.7;
  c.fillStyle = frozen ? o.color : o.plate;
  c.beginPath(); c.roundRect(x, y, pw, ph, 14); c.fill();
  const cy = y + ph / 2, ix = x + 22;
  if (frozen) { c.fillStyle = '#ffffff'; c.fillRect(ix + icon * 0.12, cy - icon * 0.45, icon * 0.26, icon * 0.9); c.fillRect(ix + icon * 0.62, cy - icon * 0.45, icon * 0.26, icon * 0.9); }
  else { c.fillStyle = o.live ?? '#e5484d'; c.beginPath(); c.arc(ix + icon / 2, cy, icon * 0.32, 0, TAU); c.fill(); }
  c.fillStyle = frozen ? '#ffffff' : o.ink;
  c.fillText(label, ix + icon + 14, cy + 1);
  markCanvas(c, { text: label, box: [ix + icon + 14, cy - size * 0.4, ix + icon + 14 + tw, cy + size * 0.4], color: cssLinear(frozen ? '#ffffff' : o.ink) ?? [1, 1, 1], family: fam, kind: 'label', size });
  const cfam = F.mono(600), csize = size * 1.25;
  c.font = font(cfam, csize); c.letterSpacing = '0px';
  c.fillStyle = frozen ? o.color : o.ink;
  const cx = x + pw + 22, cw = c.measureText(code).width;
  c.fillText(code, cx, cy + 1);
  markCanvas(c, { text: code, box: [cx, cy - csize * 0.4, cx + cw, cy + csize * 0.4], color: cssLinear(frozen ? o.color : o.ink) ?? [1, 1, 1], family: cfam, kind: 'label', size: csize });
  c.restore();
  return cx + cw;
}

/** The comment pin the marks leave on what they marked: a tear-drop badge at [x, y] (its tail at the lower left) holding `n`, sprung in by `s` (0..1). */
export function commentPin(c: CanvasRenderingContext2D, x: number, y: number, s: number, n: string, o: { color: string; r?: number }) {
  if (!(s > 0.001)) return;
  const r = (o.r ?? 30) * s;
  c.save();
  c.translate(x, y);
  const badge = () => { c.beginPath(); c.roundRect(-r, -r, 2 * r, 2 * r, [r, r, r, r * 0.25]); c.fill(); };
  castShadow(c, badge, { height: 0.6 });
  c.fillStyle = o.color;
  badge();
  c.fillStyle = '#ffffff'; c.font = font(F.grotesk(100, 900), r * 1.0); c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(n, 0, r * 0.05);
  c.restore();
}

/**
 * The busiest box of a picture: a `bw` x `bh` share of it (0..1) where its detail (the luma's gradient) is
 * densest, weighted toward the middle (`centre`, default 0.35: a frame's subject is rarely at its edge), read
 * from `luma` (a `w` x `h` grid, row by row). Returns [x, y, w, h] as shares of the picture: what a hand rings
 * on a frame it has never been told about.
 */
export function busiestBox(luma: ArrayLike<number>, w: number, h: number, bw = 0.42, bh = 0.46, centre = 0.35): [number, number, number, number] {
  const g = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    g[i] = Math.abs(luma[i + 1]! - luma[i - 1]!) + Math.abs(luma[i + w]! - luma[i - w]!);
  }
  // (a summed-area table: every candidate box's detail in four reads)
  const S = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) S[(y + 1) * (w + 1) + x + 1] = g[y * w + x]! + S[y * (w + 1) + x + 1]! + S[(y + 1) * (w + 1) + x]! - S[y * (w + 1) + x]!;
  const bx = Math.max(1, Math.round(bw * w)), by = Math.max(1, Math.round(bh * h));
  const sum = (x: number, y: number) => S[(y + by) * (w + 1) + x + bx]! - S[y * (w + 1) + x + bx]! - S[(y + by) * (w + 1) + x]! + S[y * (w + 1) + x]!;
  let best = -1, at: P = [Math.round((w - bx) / 2), Math.round((h - by) / 2)];
  const total = S[h * (w + 1) + w]!;
  // (a flat picture has no busiest part: its middle)
  if (!(total > 1e-6)) return [at[0] / w, at[1] / h, bx / w, by / h];
  for (let y = 0; y + by <= h; y++) for (let x = 0; x + bx <= w; x++) {
    const dx = (x + bx / 2) / w - 0.5, dy = (y + by / 2) / h - 0.5;
    const v = (sum(x, y) / total) * (1 - centre * 4 * (dx * dx + dy * dy));
    if (v > best) { best = v; at = [x, y]; }
  }
  return [at[0] / w, at[1] / h, bx / w, by / h];
}

/**
 * The subject's box on a depth grid (`w` x `h`, near high: lumaMap of a depth map, row by row): what stands nearer
 * than the surface round it (each cell against the mean of a neighbourhood a third of the picture across), its
 * stray cells trimmed. Returns [x0, y0, x1, y1] as shares of the picture, or null when nothing stands out or all does.
 */
export function subjectBox(depth: ArrayLike<number>, w: number, h: number): [number, number, number, number] | null {
  const r = Math.max(2, Math.round(w / 6)), W1 = w + 1, S = new Float64Array(W1 * (h + 1));
  let lo = Infinity, hi = -Infinity;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = depth[y * w + x]!;
    lo = Math.min(lo, v); hi = Math.max(hi, v);
    S[(y + 1) * W1 + x + 1] = v + S[y * W1 + x + 1]! + S[(y + 1) * W1 + x]! - S[y * W1 + x]!;
  }
  const xs: number[] = [], ys: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = Math.max(0, x - r), b = Math.max(0, y - r), c = Math.min(w, x + r + 1), d = Math.min(h, y + r + 1);
    const mean = (S[d * W1 + c]! - S[b * W1 + c]! - S[d * W1 + a]! + S[b * W1 + a]!) / ((c - a) * (d - b));
    if (depth[y * w + x]! - mean > 0.06 * (hi - lo)) { xs.push(x); ys.push(y); }
  }
  const share = xs.length / (w * h);
  if (hi - lo < 1e-3 || share < 0.02 || share > 0.6) return null;
  xs.sort((p, q) => p - q); ys.sort((p, q) => p - q);
  const at = (v: number[], k: number) => v[Math.min(v.length - 1, Math.floor(k * v.length))]!;
  return [at(xs, 0.03) / w, at(ys, 0.03) / h, (at(xs, 0.97) + 1) / w, (at(ys, 0.97) + 1) / h];
}

// ---------------------------------------------------------------- the source taken apart into its own pixels
//
// Real material taken apart into its own pixels, and brought back with intent: a page capture, a post, a UI screen, a
// document, a chart image or a logo on a flat ground is cut into the parts a line acts on (a thread's bubbles, a table's
// rows, a chart's bars, a field's words), each part its own pixels with its alpha back-solved against the ground behind
// it, beside a plate (the ground with every part taken out) for the hole a part leaves. The parts are drawn in GL under
// the source's own grade, so the render's motion blur smears them as it smears the source: they arrive in an order the
// cause sets (arrival), leave, lift out of the page with their hole showing, type themselves back (the real words), or
// regrow (a real chart's bars from their own pixels). When every part is home the kit draws nothing, so the frame is the
// source itself, by construction; the rebuild (the plate with every part composited back at home, in linear light as GL
// blends it, through the 8 bits a texture keeps) is checked against the source once, at init (BROWSER LOG).

// ---------------------------------------------------------------- the pixels (no DOM: the tests run these)

/** RGBA bytes, straight alpha, rows top to bottom (an ImageData's layout). */
export interface Pixels { data: Uint8ClampedArray | Uint8Array; width: number; height: number }

/** A box the capture tool measured in the page (`<name>.boxes.json` beside a capture), in the capture's px. */
export interface PartBox { box: Rect; role?: string; text?: string; bg?: string }

/** One part as cut: source px throughout (the region's origin added). */
export interface Cut {
  /** Tight bounds of the part's own pixels. */
  box: Rect;
  /** Pixels that are the part (its ink and what it encloses). */
  area: number;
  /** Its ink (the colour farthest from the ground in it) and the ground behind it, sRGB bytes. */
  ink: RGB;
  bg: RGB;
  /** The box's centre. */
  home: P;
  role?: string;
  text?: string;
  /** A bar's baseline (barsOf): the box's foot for upright bars, its left for bars along x. */
  base?: number;
  /** The part's pixels over the box padded by PAD (`spriteBox`), alpha back-solved; and the plate under the same box, opaque but where another part is. */
  sprite: Pixels;
  hole: Pixels;
  spriteBox: Rect;
}

export interface CutOpts {
  /** The region's origin in the source (added to every box). */
  at?: P;
  /** The ground's colour; default the median of the region's border. */
  bg?: RGB;
  /** A pixel this far from the ground (its largest channel difference, 0..1) is ink. */
  tol?: number;
  /** Gaps closed before parts are told apart, px [x, y]. */
  join?: [number, number];
  minArea?: number;
  /** The capture tool's boxes: each one part, its ground the ring just outside it (preferred over the pixels). */
  boxes?: PartBox[];
  /** A chart's bars: pixels near one of `colours` (default: the ink colours that cover most), in columns (axis 'y') or rows ('x'). */
  bars?: { colours?: RGB[]; axis: 'y' | 'x'; minWidth?: number };
  keep?: (c: { box: Rect; area: number; role?: string; text?: string }) => boolean;
  /** How the plate fills a hole: 'smooth' (from all round it), or along rows or columns, so a chart's gridlines run on behind a bar. */
  fill?: 'smooth' | 'rows' | 'cols';
}

/** Px round every part's sprite: transparent in it (the shadow and the clip feather never meet its pixels), the ground
 * in its hole (its filtered edge, shown as small as 0.4x, reads only ground). */
const PAD = 4;
/** How far past its cut (and its 1 px ring) a part keeps the faint rest of its anti-aliased edge, px. */
const EDGE = 2;
/** A rebuilt pixel this far off the source (of 255) counts as off. */
const OFF = 24;

const LIN8 = Float32Array.from({ length: 256 }, (_, v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const toByte = (l: number) => Math.round(clamp(l <= 0.0031308 ? l * 12.92 : 1.055 * Math.max(0, l) ** (1 / 2.4) - 0.055) * 255);
/** sRGB bytes from '#rrggbb' (or '#rgb'); null for anything else. @internal */
export function hexRGB(s: string | undefined): RGB | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(s ?? '').trim());
  if (!m) return null;
  const h = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join('') : m[1]!, n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Per-channel median of the given pixel indices' colours. */
function medianOf(d: Pixels['data'], idx: Iterable<number>): RGB {
  const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  let n = 0;
  for (const i of idx) { hist[0]![d[i * 4]!]!++; hist[1]![d[i * 4 + 1]!]!++; hist[2]![d[i * 4 + 2]!]!++; n++; }
  return hist.map((h) => { let acc = 0; for (let v = 0; v < 256; v++) { acc += h[v]!; if (acc * 2 >= n) return v; } return 255; }) as RGB;
}

function* border(w: number, h: number) {
  for (let x = 0; x < w; x++) { yield x; yield (h - 1) * w + x; }
  for (let y = 1; y < h - 1; y++) { yield y * w; yield y * w + w - 1; }
}

/** A picture's own ground, '#rrggbb': the per-channel median of its region `r`'s border (HF.edge's, in the engine). @internal */
export function ownGround(m: Media, r?: Rect): string {
  const px = pixelsOf(m, regionOf(m, r));
  return `#${medianOf(px.data, border(px.width, px.height)).map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

const far = (d: Pixels['data'], i: number, c: RGB) => Math.max(Math.abs(d[i * 4]! - c[0]), Math.abs(d[i * 4 + 1]! - c[1]), Math.abs(d[i * 4 + 2]! - c[2])) / 255;

/** A binary mask grown by rx, ry px (a box of 2r + 1 on each axis), by running counts along rows then columns. */
function dilate(m: Uint8Array, w: number, h: number, rx: number, ry: number): Uint8Array {
  if (rx <= 0 && ry <= 0) return m;
  const a = new Uint8Array(w * h), b = new Uint8Array(w * h), pre = new Int32Array(Math.max(w, h) + 1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) pre[x + 1] = pre[x]! + m[y * w + x]!;
    for (let x = 0; x < w; x++) a[y * w + x] = pre[Math.min(w, x + rx + 1)]! - pre[Math.max(0, x - rx)]! > 0 ? 1 : 0;
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) pre[y + 1] = pre[y]! + a[y * w + x]!;
    for (let y = 0; y < h; y++) b[y * w + x] = pre[Math.min(h, y + ry + 1)]! - pre[Math.max(0, y - ry)]! > 0 ? 1 : 0;
  }
  return b;
}

/** 8-connected components of a mask: each pixel's component (-1 off the mask) and how many there are. */
function components(m: Uint8Array, w: number, h: number): { lab: Int32Array; n: number } {
  const lab = new Int32Array(w * h).fill(-1), parent: number[] = [];
  const find = (x: number) => { while (parent[x] !== x) { parent[x] = parent[parent[x]!]!; x = parent[x]!; } return x; };
  const join = (a: number, b: number) => { a = find(a); b = find(b); if (a !== b) parent[Math.max(a, b)] = Math.min(a, b); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!m[i]) continue;
    // (the neighbours already labelled: left, and the three above)
    let l = -1;
    for (const j of [x > 0 ? i - 1 : -1, y > 0 && x > 0 ? i - w - 1 : -1, y > 0 ? i - w : -1, y > 0 && x < w - 1 ? i - w + 1 : -1]) {
      if (j < 0 || lab[j]! < 0) continue;
      if (l < 0) l = lab[j]!; else join(l, lab[j]!);
    }
    if (l < 0) { l = parent.length; parent.push(l); }
    lab[i] = l;
  }
  const map = new Map<number, number>();
  for (let i = 0; i < lab.length; i++) if (lab[i]! >= 0) { const r = find(lab[i]!); let k = map.get(r); if (k === undefined) { k = map.size; map.set(r, k); } lab[i] = k; }
  return { lab, n: map.size };
}

/** Bounds [x0, y0, x1, y1] (inclusive) and pixel count of each label. */
function boundsOf(lab: Int32Array, w: number, n: number) {
  const b = Array.from({ length: n }, () => ({ x0: Infinity, y0: Infinity, x1: -1, y1: -1, area: 0 }));
  for (let i = 0; i < lab.length; i++) {
    const k = lab[i]!;
    if (k < 0) continue;
    const x = i % w, y = (i - x) / w, q = b[k]!;
    if (x < q.x0) q.x0 = x; if (x > q.x1) q.x1 = x; if (y < q.y0) q.y0 = y; if (y > q.y1) q.y1 = y;
    q.area++;
  }
  return b;
}

/**
 * The holes a part encloses (inside its bounds, out of reach of the bounds' edge through pixels that are not it) filled
 * into it: a button's white letters go with the button, never stay on the page (a glyph's counter becomes its ground's
 * colour, which a lifted line's card sits under).
 */
function fillHoles(lab: Int32Array, w: number, k: number, q: { x0: number; y0: number; x1: number; y1: number; area: number }) {
  const bw = q.x1 - q.x0 + 1, bh = q.y1 - q.y0 + 1, seen = new Uint8Array(bw * bh), stack: number[] = [];
  const open = (j: number) => { const x = j % bw, y = (j - x) / bw; return lab[(q.y0 + y) * w + q.x0 + x] !== k; };
  for (const j of border(bw, bh)) if (!seen[j] && open(j)) { seen[j] = 1; stack.push(j); }
  const flood = (mark: number, out: number[] | null) => {
    while (stack.length) {
      const j = stack.pop()!, x = j % bw, y = (j - x) / bw;
      out?.push(j);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= bw || ny >= bh) continue;
        const n2 = ny * bw + nx;
        if (!seen[n2] && open(n2)) { seen[n2] = mark; stack.push(n2); }
      }
    }
  };
  flood(1, null);
  for (let j = 0; j < bw * bh; j++) {
    if (seen[j] || !open(j)) continue;
    const hole: number[] = [];
    seen[j] = 2; stack.push(j); flood(2, hole);
    // (only the ground inside it: another part enclosed there stays its own)
    for (const h2 of hole) { const x = h2 % bw, y = (h2 - x) / bw, i = (q.y0 + y) * w + q.x0 + x; if (lab[i]! < 0) { lab[i] = k; q.area++; } }
  }
}

/**
 * The plate: what is known (`known` 1) kept, each hole filled from round it, in linear light. `fill` 'rows' first runs
 * each row across its holes between the known pixels either side (a chart's gridlines go on behind a bar), 'cols' each
 * column; then a push-pull pyramid fills the rest smoothly (Gortler et al.'s pull of averages, pushed back down bilinearly).
 */
function plateOf(col: Float32Array, known: Uint8Array, w: number, h: number, fill: CutOpts['fill']) {
  const wt = Float32Array.from(known);
  if (fill === 'rows' || fill === 'cols') {
    const [n, m, at] = fill === 'rows' ? [h, w, (a: number, b: number) => a * w + b] : [w, h, (a: number, b: number) => b * w + a];
    for (let a = 0; a < n; a++) {
      let last = -1;
      for (let b = 0; b <= m; b++) {
        if (b < m && !known[at(a, b)]) continue;
        // (a run of holes between two known pixels on the line: interpolated; one touching the region's edge (a bar on the
        // plot's edge) carries on its one known end; a line with none is left to the pyramid)
        if (b - last > 1 && (last >= 0 || b < m)) {
          const i0 = at(a, last >= 0 ? last : b), i1 = at(a, b < m ? b : last);
          for (let c = last + 1; c < b; c++) {
            const u = (c - last) / (b - last), i = at(a, c);
            for (let ch = 0; ch < 3; ch++) col[i * 3 + ch] = col[i0 * 3 + ch]! * (1 - u) + col[i1 * 3 + ch]! * u;
            wt[i] = 1;
          }
        }
        last = b;
      }
    }
  }
  if (wt.every((x) => x === 1)) return col;
  const levels: { c: Float32Array; w: Float32Array; W: number; H: number }[] = [{ c: col, w: wt, W: w, H: h }];
  while (levels[levels.length - 1]!.W > 1 || levels[levels.length - 1]!.H > 1) {
    const L = levels[levels.length - 1]!, W2 = Math.ceil(L.W / 2), H2 = Math.ceil(L.H / 2);
    const c2 = new Float32Array(W2 * H2 * 3), w2 = new Float32Array(W2 * H2);
    for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) {
      let s = 0, r = 0, g = 0, b = 0;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
        const sx = 2 * x + i, sy = 2 * y + j;
        if (sx >= L.W || sy >= L.H) continue;
        const k = sy * L.W + sx, q = L.w[k]!;
        s += q; r += q * L.c[k * 3]!; g += q * L.c[k * 3 + 1]!; b += q * L.c[k * 3 + 2]!;
      }
      const o = y * W2 + x;
      w2[o] = Math.min(1, s);
      if (s > 0) { c2[o * 3] = r / s; c2[o * 3 + 1] = g / s; c2[o * 3 + 2] = b / s; }
    }
    levels.push({ c: c2, w: w2, W: W2, H: H2 });
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const L = levels[l]!, U = levels[l + 1]!;
    for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) {
      const k = y * L.W + x, q = L.w[k]!;
      if (q >= 1) continue;
      // (the coarser level sampled bilinearly at this pixel's centre)
      const ux = clamp((x + 0.5) / 2 - 0.5, 0, U.W - 1), uy = clamp((y + 0.5) / 2 - 0.5, 0, U.H - 1);
      const x0 = Math.floor(ux), y0 = Math.floor(uy), x1 = Math.min(U.W - 1, x0 + 1), y1 = Math.min(U.H - 1, y0 + 1), fx = ux - x0, fy = uy - y0;
      for (let ch = 0; ch < 3; ch++) {
        const v = (U.c[(y0 * U.W + x0) * 3 + ch]! * (1 - fx) + U.c[(y0 * U.W + x1) * 3 + ch]! * fx) * (1 - fy) + (U.c[(y1 * U.W + x0) * 3 + ch]! * (1 - fx) + U.c[(y1 * U.W + x1) * 3 + ch]! * fx) * fy;
        L.c[k * 3 + ch] = q * L.c[k * 3 + ch]! + (1 - q) * v;
      }
      L.w[k] = 1;
    }
  }
  return col;
}

/** Indices of `boxes` in reading order: rows top to bottom (boxes overlapping half their height share a row), each left to right. @internal */
export function readingOrder(boxes: Rect[]): number[] {
  const idx = boxes.map((_, i) => i).sort((a, b) => boxes[a]![1] - boxes[b]![1] || boxes[a]![0] - boxes[b]![0]);
  const rows: number[][] = [];
  let top = 0, bottom = -Infinity;
  for (const i of idx) {
    const [, y, , h] = boxes[i]!, row = rows[rows.length - 1];
    if (row && Math.min(bottom, y + h) - Math.max(top, y) > 0.5 * Math.min(h, bottom - top)) { row.push(i); bottom = Math.max(bottom, y + h); }
    else { rows.push([i]); top = y; bottom = y + h; }
  }
  return rows.flatMap((r) => r.sort((a, b) => boxes[a]![0] - boxes[b]![0]));
}

/**
 * Takes a region's pixels apart (`px`: the region, straight sRGB bytes): its parts in reading order, the ground behind
 * them, and the rebuild check (every part composited back at home over its plate, in linear light through 8-bit
 * premultiplied textures as GL blends them, against the region: `mean` error 0..1 and the share `off` by more than
 * 24/255). A part's alpha is back-solved against the plate under it, so the rebuild is the region itself: inside a part
 * (more than 2 px from the ground) alpha 1 and its own colour; at its edge the least alpha along its ink's direction
 * that keeps the colour in gamut, the colour solved from it.
 */
export function cutParts(px: Pixels, o: CutOpts = {}): { bg: RGB; cuts: Cut[]; err: { mean: number; off: number } } {
  const { width: w, height: h, data: d } = px, N = w * h, [ox, oy] = o.at ?? [0, 0];
  const tol = o.tol ?? 0.06, bg = o.bg ?? medianOf(d, border(w, h));
  let lab: Int32Array, info: { role?: string; text?: string; base?: number }[] = [];
  let n: number;
  if (o.boxes?.length) {
    // each box is a part: its pixels that differ from its own ground (the box's `bg`, the colour a knock-out of it is
    // painted in; without one, the ground just outside it, a ring 2-4 px out), a px of margin round its measured box
    lab = new Int32Array(N).fill(-1);
    n = 0;
    for (const b of o.boxes) {
      const x0 = Math.max(0, Math.floor(b.box[0] - ox) - 1), y0 = Math.max(0, Math.floor(b.box[1] - oy) - 1), x1 = Math.min(w, Math.ceil(b.box[0] - ox + b.box[2]) + 1), y1 = Math.min(h, Math.ceil(b.box[1] - oy + b.box[3]) + 1);
      if (x1 <= x0 || y1 <= y0) continue;
      const ring: number[] = [];
      for (let r = 2; r <= 4; r++) for (let x = x0 - r; x < x1 + r; x++) for (const y of [y0 - r, y1 - 1 + r]) if (x >= 0 && y >= 0 && x < w && y < h) ring.push(y * w + x);
      for (let r = 2; r <= 4; r++) for (let y = y0; y < y1; y++) for (const x of [x0 - r, x1 - 1 + r]) if (x >= 0 && x < w) ring.push(y * w + x);
      const ground = hexRGB(b.bg) ?? (ring.length ? medianOf(d, ring) : bg);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = y * w + x; if (lab[i]! < 0 && far(d, i, ground) > tol) lab[i] = n; }
      info[n++] = { role: b.role, text: b.text };
    }
  } else if (o.bars) {
    // a chart's bars: the colours that cover most of its ink (5 bits a channel), each a fifth of the most at least
    let cols = o.bars.colours;
    if (!cols?.length) {
      const hist = new Map<number, number>();
      for (let i = 0; i < N; i++) if (far(d, i, bg) > tol) { const k = ((d[i * 4]! >> 3) << 10) | ((d[i * 4 + 1]! >> 3) << 5) | (d[i * 4 + 2]! >> 3); hist.set(k, (hist.get(k) ?? 0) + 1); }
      const ranked = [...hist].sort((a, b) => b[1] - a[1]), top = ranked[0]?.[1] ?? 0;
      cols = [];
      for (const [k, c] of ranked) {
        if (c < top / 5) break;
        const rgb: RGB = [((k >> 10) & 31) * 8 + 4, ((k >> 5) & 31) * 8 + 4, (k & 31) * 8 + 4];
        if (!cols.some((q) => Math.max(...q.map((v, j) => Math.abs(v - rgb[j]!))) / 255 <= 0.1)) cols.push(rgb);
      }
    }
    const m = new Uint8Array(N);
    // (a pixel is an ink's only when it is nearer that ink than the paper: a pale ink, a grey a shade off white, never takes the page with it)
    for (let i = 0; i < N; i++) m[i] = cols.some((c) => far(d, i, c) <= Math.max(tol, 0.08) && far(d, i, c) < far(d, i, bg)) ? 1 : 0;
    ({ lab, n } = components(m, w, h));
    const minW = o.bars.minWidth ?? 8, along = o.bars.axis;
    // (a grey rule across the plot is a gridline, never a bar: thin across the axis, a quarter of the run or more, unsaturated)
    const chroma = new Float64Array(n);
    for (let i = 0; i < N; i++) if (lab[i]! >= 0) chroma[lab[i]!]! += Math.max(d[i * 4]!, d[i * 4 + 1]!, d[i * 4 + 2]!) - Math.min(d[i * 4]!, d[i * 4 + 1]!, d[i * 4 + 2]!);
    const b = boundsOf(lab, w, n);
    const rule = (q: (typeof b)[number], k: number) => chroma[k]! / Math.max(1, q.area) < 20 && (along === 'y' ? q.y1 - q.y0 + 1 <= 4 && q.x1 - q.x0 + 1 >= 0.25 * w : q.x1 - q.x0 + 1 <= 4 && q.y1 - q.y0 + 1 >= 0.25 * h);
    const ok = b.map((q, k) => !rule(q, k) && (along === 'y' ? q.x1 - q.x0 + 1 >= minW && q.y1 - q.y0 >= 2 : q.y1 - q.y0 + 1 >= minW && q.x1 - q.x0 >= 2));
    for (let i = 0; i < N; i++) if (lab[i]! >= 0 && !ok[lab[i]!]) lab[i] = -1;
  } else {
    // ink, its gaps closed by `join` so a word or a bubble is one part, each part its own unjoined pixels
    const fg = new Uint8Array(N);
    for (let i = 0; i < N; i++) fg[i] = far(d, i, bg) > tol ? 1 : 0;
    const [jx, jy] = o.join ?? [6, 6], grown = components(dilate(fg, w, h, Math.ceil(jx / 2), Math.ceil(jy / 2)), w, h);
    lab = grown.lab; n = grown.n;
    for (let i = 0; i < N; i++) if (!fg[i]) lab[i] = -1;
  }
  // the parts kept: big enough (and what `keep` says), numbered again in order
  let bounds = boundsOf(lab, w, n);
  // (at least a pixel: a box with none off its ground has no bounds)
  const minArea = Math.max(1, o.minArea ?? 12);
  bounds.forEach((q, k) => { if (q.area >= minArea) fillHoles(lab, w, k, q); });
  const keep = bounds.map((q, k) => q.area >= minArea && (!o.keep || o.keep({ box: [q.x0 + ox, q.y0 + oy, q.x1 - q.x0 + 1, q.y1 - q.y0 + 1], area: q.area, role: info[k]?.role, text: info[k]?.text })));
  const order = readingOrder(bounds.map((q) => [q.x0, q.y0, q.x1 - q.x0 + 1, q.y1 - q.y0 + 1] as Rect)).filter((k) => keep[k]);
  const re = new Int32Array(n).fill(-1);
  order.forEach((k, j) => { re[k] = j; });
  for (let i = 0; i < N; i++) if (lab[i]! >= 0) lab[i] = re[lab[i]!]!;
  info = order.map((k) => info[k] ?? {});
  bounds = boundsOf(lab, w, order.length);

  // each part's sprite: its pixels and a 1 px ring round them (the faint edge of its anti-aliasing), never another's
  const own = Int32Array.from(lab);
  for (let i = 0; i < N; i++) {
    if (lab[i]! >= 0) continue;
    const x = i % w, y = (i - x) / w;
    for (let dy = -1; dy <= 1 && own[i]! < 0; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h && lab[ny * w + nx]! >= 0) { own[i] = lab[ny * w + nx]!; break; }
    }
  }
  // ink cut at a high tol (one clear of pale gridlines) keeps the rest of its anti-aliased edge too: up to EDGE px more
  // of the pixels still off the ground (5/255) next to it, so no ghost of its outline stays in the plate when it moves
  if (!o.boxes?.length && !o.bars) for (let pass = 0; pass < EDGE; pass++) {
    const prev = Int32Array.from(own);
    for (let i = 0; i < N; i++) {
      if (prev[i]! >= 0 || far(d, i, bg) <= Math.min(tol, 0.02)) continue;
      const x = i % w, y = (i - x) / w;
      for (let dy = -1; dy <= 1 && own[i]! < 0; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && prev[ny * w + nx]! >= 0) { own[i] = prev[ny * w + nx]!; break; }
      }
    }
  }
  const lin = new Float32Array(N * 3), known = new Uint8Array(N);
  // (a chart's plate is its ground and grey rules only: a coloured pixel off every bar (a bar's tinted edge, a gap between
  // two bars) is no ground, and filled from round it would leave a ghost of the bars where they sank)
  const tinted = (i: number) => !!o.bars && Math.max(d[i * 4]!, d[i * 4 + 1]!, d[i * 4 + 2]!) - Math.min(d[i * 4]!, d[i * 4 + 1]!, d[i * 4 + 2]!) > 6 && far(d, i, bg) > 0.02;
  const ground = (i: number) => own[i]! < 0 && !tinted(i);
  for (let i = 0; i < N; i++) { for (let c = 0; c < 3; c++) lin[i * 3 + c] = LIN8[d[i * 4 + c]!]!; known[i] = ground(i) ? 1 : 0; }
  const plate = plateOf(Float32Array.from(lin), known, w, h, o.fill ?? (o.bars ? (o.bars.axis === 'y' ? 'rows' : 'cols') : 'smooth'));

  const cuts: Cut[] = bounds.map((q, k) => {
    const sx0 = q.x0 - PAD - 1, sy0 = q.y0 - PAD - 1, sw = q.x1 - q.x0 + 3 + 2 * PAD, sh = q.y1 - q.y0 + 3 + 2 * PAD;
    const sprite = new Uint8ClampedArray(sw * sh * 4), hole = new Uint8ClampedArray(sw * sh * 4);
    // the ink: the mean of the part's pixels farthest from the plate under them (the top fifth of that distance)
    let top = 0;
    const dist = (i: number) => Math.max(Math.abs(lin[i * 3]! - plate[i * 3]!), Math.abs(lin[i * 3 + 1]! - plate[i * 3 + 1]!), Math.abs(lin[i * 3 + 2]! - plate[i * 3 + 2]!));
    for (let y = q.y0; y <= q.y1; y++) for (let x = q.x0; x <= q.x1; x++) { const i = y * w + x; if (lab[i] === k) top = Math.max(top, dist(i)); }
    const ink = [0, 0, 0], under = [0, 0, 0];
    let ni = 0, nu = 0;
    for (let y = q.y0; y <= q.y1; y++) for (let x = q.x0; x <= q.x1; x++) {
      const i = y * w + x;
      if (lab[i] !== k) continue;
      for (let c = 0; c < 3; c++) under[c]! += plate[i * 3 + c]!;
      nu++;
      if (dist(i) >= 0.8 * top) { for (let c = 0; c < 3; c++) ink[c]! += lin[i * 3 + c]!; ni++; }
    }
    const inkL = ink.map((v) => v / Math.max(1, ni)) as RGB;
    // inside: the part on every side for 2 px (a 5x5 window wholly the part)
    const inside = (x: number, y: number) => {
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || lab[ny * w + nx] !== k) return false;
      }
      return true;
    };
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
      const gx = sx0 + x, gy = sy0 + y, o4 = (y * sw + x) * 4;
      if (gx < 0 || gy < 0 || gx >= w || gy >= h) continue;
      const i = gy * w + gx;
      // (the hole is opaque over the ground round the part too, to the box's edge: shown smaller, its filtered edge
      // would let the part's own edge through as a ghost outline; out there it is the picture itself)
      if (own[i]! < 0) { for (let c = 0; c < 4; c++) hole[o4 + c] = c < 3 ? d[i * 4 + c]! : 255; continue; }
      if (own[i] !== k) continue;
      for (let c = 0; c < 3; c++) hole[o4 + c] = toByte(plate[i * 3 + c]!);
      hole[o4 + 3] = 255;
      if (lab[i] === k && inside(gx, gy)) { for (let c = 0; c < 4; c++) sprite[o4 + c] = c < 3 ? d[i * 4 + c]! : 255; continue; }
      // the edge: its ink is the farthest of the part's pixels round it (else the part's ink)
      const s = [plate[i * 3]!, plate[i * 3 + 1]!, plate[i * 3 + 2]!], p = [lin[i * 3]!, lin[i * 3 + 1]!, lin[i * 3 + 2]!];
      let kk: number[] = inkL, best = -1;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const nx = gx + dx, ny = gy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || lab[ny * w + nx] !== k) continue;
        const j = ny * w + nx, e = (lin[j * 3]! - s[0]!) ** 2 + (lin[j * 3 + 1]! - s[1]!) ** 2 + (lin[j * 3 + 2]! - s[2]!) ** 2;
        if (e > best) { best = e; kk = [lin[j * 3]!, lin[j * 3 + 1]!, lin[j * 3 + 2]!]; }
      }
      let dot = 0, ee = 0, gamut = 0;
      for (let c = 0; c < 3; c++) {
        const dp = p[c]! - s[c]!, de = kk[c]! - s[c]!;
        dot += dp * de; ee += de * de;
        // (the least alpha that keeps this channel's solved colour inside 0..1)
        gamut = Math.max(gamut, dp > 0 ? (s[c]! < 1 ? dp / (1 - s[c]!) : 1) : dp < 0 ? (s[c]! > 0 ? -dp / s[c]! : 1) : 0);
      }
      const ab = Math.min(255, Math.max(Math.round(clamp(ee > 1e-9 ? dot / ee : 0) * 255), Math.ceil(gamut * 255 - 1e-6)));
      if (ab <= 0) continue;
      const a = ab / 255;
      for (let c = 0; c < 3; c++) sprite[o4 + c] = toByte((p[c]! - s[c]! * (1 - a)) / a);
      sprite[o4 + 3] = ab;
    }
    const box: Rect = [q.x0 + ox, q.y0 + oy, q.x1 - q.x0 + 1, q.y1 - q.y0 + 1];
    const base = o.bars ? (o.bars.axis === 'y' ? box[1] + box[3] : box[0]) : undefined;
    return {
      box, area: q.area, ink: inkL.map(toByte) as RGB, bg: under.map((v) => toByte(v / Math.max(1, nu))) as RGB, home: [box[0] + box[2] / 2, box[1] + box[3] / 2] as P,
      ...(info[k]?.role ? { role: info[k]!.role } : {}), ...(info[k]?.text ? { text: info[k]!.text } : {}), ...(base !== undefined ? { base } : {}),
      sprite: { data: sprite, width: sw, height: sh }, hole: { data: hole, width: sw, height: sh }, spriteBox: [sx0 + ox, sy0 + oy, sw, sh] as Rect,
    };
  });
  return { bg, cuts, err: rebuildError(px, cuts, [ox, oy]) };
}

/**
 * How far the parts composited back at home over their plates are from the region (`px`, its origin `at` in the
 * source): `mean` (0..1) over the region and the share `off` by more than 24/255. Composited as GL draws them: each
 * sprite through an 8-bit premultiplied texture, blended over its hole in linear light.
 * @internal
 */
export function rebuildError(px: Pixels, cuts: Cut[], [ox, oy]: P = [0, 0]): { mean: number; off: number } {
  const { width: w, height: h, data: d } = px;
  const rec = new Float32Array(w * h * 3), has = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) rec[i * 3 + c] = LIN8[d[i * 4 + c]!]!;
  for (const cut of cuts) {
    const [sx0, sy0, sw, sh] = cut.spriteBox;
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
      const o4 = (y * sw + x) * 4, gx = sx0 - ox + x, gy = sy0 - oy + y;
      if (cut.hole.data[o4 + 3] !== 255 || gx < 0 || gy < 0 || gx >= w || gy >= h) continue;
      const i = gy * w + gx, ab = cut.sprite.data[o4 + 3]!, a = ab / 255;
      has[i] = 1;
      for (let c = 0; c < 3; c++) {
        // (a canvas or a texture keeps colour premultiplied in 8 bits: the shader divides it back out)
        const pm = Math.round((cut.sprite.data[o4 + c]! * ab) / 255), straight = ab ? Math.min(255, (pm * 255) / ab) : 0;
        const sl = straight / 255, L = sl <= 0.04045 ? sl / 12.92 : ((sl + 0.055) / 1.055) ** 2.4;
        rec[i * 3 + c] = L * a + LIN8[cut.hole.data[o4 + c]!]! * (1 - a);
      }
    }
  }
  let sum = 0, off = 0;
  for (let i = 0; i < w * h; i++) {
    if (!has[i]) continue;
    let e = 0;
    for (let c = 0; c < 3; c++) e = Math.max(e, Math.abs(toByte(rec[i * 3 + c]!) - d[i * 4 + c]!));
    sum += e; if (e > OFF) off++;
  }
  return { mean: sum / (w * h * 255), off: off / (w * h) };
}

/**
 * Start times by cause, for `parts` in that order: `by` 'reading' (their reading order), 'distance' (nearest `from`
 * first, source px; default the first part's home), 'size' (largest first) or a key of your own (smallest first).
 * `even` (default true) spaces them by rank across t0..t1, so the cascade keeps an even pace whatever the gaps
 * between the parts (equal keys share a time); false spaces them by the key itself, a wave at one speed.
 */
export function arrival(parts: { home: P; area: number }[], o: { t0: number; t1: number; by?: 'reading' | 'distance' | 'size' | ((p: { home: P; area: number }, i: number) => number); from?: P; even?: boolean }): number[] {
  const n = parts.length, from = o.from ?? parts[0]?.home ?? [0, 0];
  const by = o.by ?? 'reading';
  const key = parts.map((p, i) => (by === 'reading' ? i : by === 'distance' ? Math.hypot(p.home[0] - from[0], p.home[1] - from[1]) : by === 'size' ? -p.area : by(p, i)));
  if (n <= 1) return key.map(() => o.t0);
  if (o.even === false) {
    const lo = Math.min(...key), hi = Math.max(...key);
    return key.map((k) => o.t0 + (o.t1 - o.t0) * (hi > lo ? (k - lo) / (hi - lo) : 0));
  }
  // (rank equalised: equal keys share their ranks' mean)
  const sorted = key.map((k, i) => [k, i] as const).sort((a, b) => a[0] - b[0]), rank = new Array<number>(n);
  for (let s = 0; s < n;) {
    let e = s;
    while (e + 1 < n && sorted[e + 1]![0] === sorted[s]![0]) e++;
    for (let j = s; j <= e; j++) rank[sorted[j]![1]] = (s + e) / 2;
    s = e + 1;
  }
  return rank.map((r) => o.t0 + ((o.t1 - o.t0) * r) / (n - 1));
}

/** How far a regrowing bar stands at t (0..1): EASE.enterSoft over `dur` from `at`, rollValue's own curve, so a counter rolled with rollValue(t, at, v, {from: 0, dur}) reads the bar's height every frame and lands on its frame. */
export const regrowK = (t: number, at: number, dur: number = DUR.build) => (t < at ? 0 : EASE.enterSoft(clamp((t - at) / dur)));

// ---------------------------------------------------------------- the parts of a picture (in init)

/** A part of a picture: what was cut (source px), and its number in its Parts. */
export interface Part extends Omit<Cut, 'sprite' | 'hole'> { id: number }

export interface Parts {
  m: Media;
  region: Rect;
  /** The ground's colour (sRGB bytes). */
  bg: RGB;
  /** In reading order (rows top to bottom, then left to right). */
  parts: Part[];
  /** The rebuild check (cutParts): over 1/255 mean, or 0.2% of pixels off, and the parts would not settle invisibly. */
  err: { mean: number; off: number };
  /** The words of it a viewer reads (the source must stay whole and still that long: lib/filmCheck.js realNotes). */
  read: number;
  /** Upright bars ('y') or bars along x (barsOf). */
  axis?: 'y' | 'x';
  dispose(): void;
  [GPU_RELEASE](): void;
}

export interface PartsOpts {
  /** The source px taken apart (default the whole source). */
  region?: Rect;
  /** The ground's colour, '#rrggbb' (default the median of the region's border: one flat ground). */
  bg?: string;
  /** How far from the ground a pixel is ink (its largest channel difference, 0..1; default 0.06). */
  tol?: number;
  /** Gaps closed so what moves together is one part: 2 a glyph, 6-10 a word or a line (default 6), 16-24 a block (a bubble, a card); [x, y] for rows ([600, 6]: each line of a table one row). */
  join?: number | [number, number];
  minArea?: number;
  keep?: (p: { box: Rect; area: number; role?: string; text?: string }) => boolean;
  /** The capture tool's boxes for this capture (`<name>.boxes.json`, the capture's px): each box one part, exact; the pixels are only read inside them. */
  boxes?: PartBox[];
  /** The words of it the line asks the viewer to read (default: its boxes' words, else 4; at most 12). */
  read?: number;
  fill?: CutOpts['fill'];
}

const cache = new WeakMap<THREE.Texture, Map<string, Parts>>();
/** A `keep` function's own number in the cache's key (its source would let two closures over other values collide). */
const keepIds = new WeakMap<NonNullable<PartsOpts['keep']>, number>();
let keepCount = 0;
const textures = new WeakMap<Part, { sprite: THREE.DataTexture; hole: THREE.DataTexture; alpha: Uint8Array; w: number; h: number }>();

/** A sprite as a texture the shader reads as it reads a photo's: premultiplied sRGB bytes, rows bottom up, mipmapped. */
function texOf(px: Pixels) {
  const { width: w, height: h, data } = px, d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = (y * w + x) * 4, o = ((h - 1 - y) * w + x) * 4, a = data[s + 3]!;
    for (let c = 0; c < 3; c++) d[o + c] = Math.round((data[s + c]! * a) / 255);
    d[o + 3] = a;
  }
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

function made(m: Media, region: Rect, res: ReturnType<typeof cutParts>, read: number, axis?: 'y' | 'x'): Parts {
  const parts = res.cuts.map((c, id) => {
    const { sprite, hole, ...rest } = c, part: Part = { ...rest, id };
    const alpha = new Uint8Array(sprite.width * sprite.height);
    for (let i = 0; i < alpha.length; i++) alpha[i] = sprite.data[i * 4 + 3]!;
    textures.set(part, { sprite: texOf(sprite), hole: texOf(hole), alpha, w: sprite.width, h: sprite.height });
    return part;
  });
  const release = () => { for (const p of parts) { const t = textures.get(p); t?.sprite.dispose(); t?.hole.dispose(); } };
  if (!parts.length) console.warn(`parts ${m.name} [${region.map(Math.round).join(', ')}]: no parts found there (a region off the material, a ground the parts share: give its bg, a lower tol, or the bars' colour)`);
  if (res.err.mean > 1 / 255 || res.err.off > 0.002) console.warn(`parts ${m.name} [${region.map(Math.round).join(', ')}]: the parts rebuild the source ${(res.err.mean * 255).toFixed(1)}/255 off on average, ${(res.err.off * 100).toFixed(2)}% of its pixels by more than ${OFF}/255: they would not settle invisibly (a ground that is not flat there: tighten tol, give its colour, or take a smaller, flatter region)`);
  return { m, region, bg: res.bg, parts, err: res.err, read, ...(axis ? { axis } : {}), dispose: release, [GPU_RELEASE]: release };
}

/** The region's pixels, read once from the picture's canvas copy (loadImage(url, { canvas: true })). */
function pixelsOf(m: Media, [x, y, w, h]: Rect): Pixels {
  const c = mediaCanvas(m).getContext('2d', { willReadFrequently: true })!;
  return c.getImageData(x, y, w, h);
}

const regionOf = (m: Media, r?: Rect): Rect => {
  const [x, y, w, h] = r ?? [0, 0, m.w, m.h], x0 = clamp(Math.round(x), 0, m.w - 1), y0 = clamp(Math.round(y), 0, m.h - 1);
  return [x0, y0, clamp(Math.round(w), 1, m.w - x0), clamp(Math.round(h), 1, m.h - y0)];
};

/**
 * Takes a picture on a flat ground apart into its own pixels (load it with loadImage(url, { canvas: true })): the
 * parts of `region` in reading order, each its own pixels, and the plate behind them. Once in init(): it is cached
 * for the picture and these options. The parts are its pixels exactly, so the frame with every part home is the
 * source itself; a BROWSER LOG line names a region they would not rebuild invisibly (a ground that is not flat).
 */
export function partsOf(m: Media, o: PartsOpts = {}): Parts {
  const region = regionOf(m, o.region), key = JSON.stringify({ ...o, region, keep: o.keep && (keepIds.get(o.keep) ?? keepIds.set(o.keep, ++keepCount).get(o.keep)) });
  const known = cache.get(m.tex)?.get(key);
  if (known) return known;
  const join: [number, number] = Array.isArray(o.join) ? o.join : [o.join ?? 6, o.join ?? 6];
  const res = cutParts(pixelsOf(m, region), { at: [region[0], region[1]], bg: hexRGB(o.bg) ?? undefined, tol: o.tol, join, minArea: o.minArea, boxes: o.boxes, keep: o.keep, fill: o.fill });
  const words = (o.boxes ?? []).reduce((a, b) => a + (b.text?.trim() ? b.text.trim().split(/\s+/).length : 0), 0);
  // (a viewer reads the line the narration names, never a whole page: at most 12 words of it)
  const ps = made(m, region, res, Math.min(12, o.read ?? (words || 4)));
  if (!cache.has(m.tex)) cache.set(m.tex, new Map());
  cache.get(m.tex)!.set(key, ps);
  return ps;
}

/**
 * The bars of a real chart image inside `plot` (source px): the runs of the bar colour(s) (default: the ink colours
 * that cover most of the plot), upright (`axis` 'y', each `base` its foot) or along x (its left), each one part, in
 * the chart's order (left to right; top to bottom along x). The plate runs the gridlines on behind them. Its labels are a partsOf of their own.
 */
export function barsOf(m: Media, plot: Rect, o: { colour?: string | string[]; axis?: 'y' | 'x'; tol?: number; minWidth?: number; read?: number; bg?: RGB } = {}): Parts {
  const region = regionOf(m, plot), axis = o.axis ?? 'y', key = JSON.stringify({ bars: o, region });
  const known = cache.get(m.tex)?.get(key);
  if (known) return known;
  const colours = (Array.isArray(o.colour) ? o.colour : o.colour ? [o.colour] : []).map(hexRGB).filter((c): c is RGB => !!c);
  // (the ground: the commonest colour of a ring just outside the plot, since the plot's own edge runs along its axis and bars)
  const ring = regionOf(m, [region[0] - 6, region[1] - 6, region[2] + 12, region[3] + 12]), rp = pixelsOf(m, ring), d = rp.data, bins = new Map<number, number[]>();
  for (let i = 0; i < rp.width * rp.height; i++) {
    const x = ring[0] + (i % rp.width), y = ring[1] + Math.floor(i / rp.width);
    if (x >= region[0] && y >= region[1] && x < region[0] + region[2] && y < region[1] + region[3]) continue;
    const k = ((d[i * 4]! >> 3) << 10) | ((d[i * 4 + 1]! >> 3) << 5) | (d[i * 4 + 2]! >> 3), e = bins.get(k) ?? bins.set(k, [0, 0, 0, 0]).get(k)!;
    e[0]!++; e[1]! += d[i * 4]!; e[2]! += d[i * 4 + 1]!; e[3]! += d[i * 4 + 2]!;
  }
  const top = [...bins.values()].sort((a, b) => b[0]! - a[0]!)[0], bg = o.bg ?? (top ? (top.slice(1).map((v) => Math.round(v / top[0]!)) as RGB) : undefined);
  const res = cutParts(pixelsOf(m, region), { at: [region[0], region[1]], tol: o.tol, bg, bars: { colours, axis, minWidth: o.minWidth } });
  // (along the chart's run, never reading order: a tall bar's box starts higher than a short one's)
  res.cuts.sort((a, b) => (axis === 'x' ? a.box[1] - b.box[1] : a.box[0] - b.box[0]));
  // (a bar stands on the baseline the most bars share: a legend's swatch or a mark floating off it is no bar)
  if (res.cuts.length > 2) {
    const foot = (b: Rect) => (axis === 'x' ? b[0] : b[1] + b[3]), tol = Math.max(4, 0.02 * (axis === 'x' ? region[2] : region[3]));
    const feet = res.cuts.map((c) => foot(c.box)), base = feet.reduce((m, f) => (feet.filter((g) => Math.abs(g - f) <= tol).length > feet.filter((g) => Math.abs(g - m) <= tol).length ? f : m), feet[0]!);
    res.cuts = res.cuts.filter((c) => Math.abs(foot(c.box) - base) <= tol);
  }
  const ps: Parts = made(m, region, res, Math.min(12, o.read ?? 4), axis);
  if (!cache.has(m.tex)) cache.set(m.tex, new Map());
  cache.get(m.tex)!.set(key, ps);
  return ps;
}

/** The part under a source point (the bubble with the link, the price row), or the nearest within 24 px; null when none. */
export function partAt(ps: Parts, sx: number, sy: number): Part | null {
  let best: Part | null = null, bd = 24;
  for (const p of ps.parts) {
    const [x, y, w, h] = p.box, dx = Math.max(x - sx, 0, sx - x - w), dy = Math.max(y - sy, 0, sy - y - h), dd = Math.hypot(dx, dy);
    if (dd < bd || (dd === 0 && bd === 0 && best && p.area < best.area)) { bd = dd; best = p; }
  }
  return best;
}

// ---------------------------------------------------------------- drawing (GL, every sub-frame)

const VERT = /* glsl */ `precision highp float;
in vec3 position;
uniform vec2 screen, origin, axU, axV;
uniform vec4 span;
out vec2 vS;
out vec2 vP;
void main() {
  // (vS: the sprite's own coordinates, 0..1 across it, y down; the quad covers span of them; vP: screen px)
  vS = mix(span.xy, span.zw, position.xy);
  vec2 px = origin + axU * vS.x + axV * vS.y;
  vP = px;
  gl_Position = vec4(px.x / screen.x * 2.0 - 1.0, 1.0 - px.y / screen.y * 2.0, 0.0, 1.0);
}`;

const FRAG = /* glsl */ `precision highp float;
precision highp int;
in vec2 vS;
in vec2 vP;
out vec4 fragColor;
${GLSL_COMMON}
${GRADE_GLSL}
uniform int mode;          // 0 the sprite's own pixels, 1 its soft shadow, 2 a flat rounded rect (a card, its shadow, a caret, a dim),
                           // 3 the recess a lifted part leaves (a rounded rect pressed in, its rim dashed), 4 a sprite's paper edge
uniform int graded;        // modes 2, 4: its colour is the picture's (graded) or a shade (black, as is)
uniform sampler2D tex;
uniform vec4 clipS;        // mode 0: what of the sprite shows; mode 2: the rect (sprite units, y down)
uniform vec2 feather, pxPerS, shift, blur;
uniform float radius, soft, opacity, lod, line;
uniform vec2 dash;         // mode 3: the rim's dash and gap, px
uniform vec4 round;        // mode 0 with radius > 0: a rounded rect (screen px) it is drawn inside (a sheet of the picture in its card)
uniform vec2 torn;         // mode 2 with torn.x > 0: its top and bottom edges torn, up to torn.x px in, torn.y its seed
uniform vec3 colour;
uniform float exposure, contrast, lift, saturation, tintAmt;
uniform vec3 tint;
float keep1(float x, float a, float b, float f) { return clamp((x - a) / f + 0.5, 0.0, 1.0) * clamp((b - x) / f + 0.5, 0.0, 1.0); }
float within(vec2 s) { return step(0.0, s.x) * step(s.x, 1.0) * step(0.0, s.y) * step(s.y, 1.0); }
// (the shadow's taps fade out over a blur's width past the sprite's edge, never a step: a hard window drew its box)
float soft2(vec2 s, vec2 f) { return keep1(s.x, 0.0, 1.0, f.x) * keep1(s.y, 0.0, 1.0, f.y); }
// (a torn edge: value noise along it, a long wave and a short one, from 0 to 2 torn.x px in; its two sides apart)
float vn(float x) { float i = floor(x), f = fract(x); float a = fract(sin(i * 127.1 + torn.y * 311.7) * 43758.5453), b = fract(sin((i + 1.0) * 127.1 + torn.y * 311.7) * 43758.5453); return mix(a, b, f * f * (3.0 - 2.0 * f)); }
float tornIn(float x, float side) { return torn.x * 2.0 * (vn(x / 15.0 + side * 37.0) * 0.6 + vn(x / 4.0 + side * 91.0) * 0.4); }
void main() {
  if (mode == 0) {
    vec4 c = texture(tex, vec2(vS.x, 1.0 - vS.y));
    float k = keep1(vS.x, clipS.x, clipS.z, feather.x) * keep1(vS.y, clipS.y, clipS.w, feather.y) * within(vS);
    if (radius > 0.0) {
      vec2 d = abs(vP - round.xy - round.zw * 0.5) - (round.zw * 0.5 - radius);
      k *= clamp(0.5 - (length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - radius), 0.0, 1.0);
    }
    // premultiplied sRGB bytes -> straight linear colour, graded as drawMedia grades the picture
    vec3 col = gradeCol(toLinear(c.rgb / max(c.a, 1e-4)), exposure, contrast, lift, saturation, tint, tintAmt);
    float a = c.a * k * opacity;
    fragColor = vec4(col * a, a);
  } else if (mode == 1) {
    float a = 0.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 q = vS - shift + vec2(float(i), float(j)) * blur;
      a += textureLod(tex, vec2(q.x, 1.0 - q.y), lod).a * soft2(q, max(blur, vec2(1e-4))) * keep1(q.x, clipS.x, clipS.z, feather.x) * keep1(q.y, clipS.y, clipS.w, feather.y) * (i == 0 && j == 0 ? 0.25 : (i == 0 || j == 0) ? 0.125 : 0.0625);
    }
    a *= opacity;
    fragColor = vec4(0.0, 0.0, 0.0, a);
  } else if (mode == 4) {
    // the part's alpha grown by blur (sprite units) all round: a cut-out's paper edge
    float m = 0.0;
    // (24 taps round its rim and 12 half way in, so a thin stroke between two rim taps still grows)
    for (int i = 0; i < 36; i++) {
      float an = i < 24 ? float(i) * 0.2617994 : float(i - 24) * 0.5235988 + 0.2617994, r = i < 24 ? 1.0 : 0.5;
      vec2 q = vS + vec2(cos(an), sin(an)) * blur * r;
      m = max(m, textureLod(tex, vec2(q.x, 1.0 - q.y), lod).a * keep1(q.x, clipS.x, clipS.z, feather.x) * keep1(q.y, clipS.y, clipS.w, feather.y) * within(q));
    }
    float a = smoothstep(0.15, 0.55, m) * opacity;
    vec3 col = graded == 1 ? gradeCol(colour, exposure, contrast, lift, saturation, tint, tintAmt) : colour;
    fragColor = vec4(col * a, a);
  } else {
    vec2 c = (clipS.xy + clipS.zw) * 0.5, h = abs(clipS.zw - clipS.xy) * 0.5 * pxPerS, q = (vS - c) * pxPerS;
    vec2 d = abs(q) - (h - radius);
    if (torn.x > 0.0) d.y += tornIn(q.x + h.x, q.y < 0.0 ? 0.0 : 1.0);
    float sd = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - radius;
    if (mode == 2) {
      float a = (soft > 1.0 ? 1.0 - smoothstep(-soft * 0.3, soft, sd) : clamp(0.5 - sd, 0.0, 1.0)) * opacity;
      vec3 col = graded == 1 ? gradeCol(colour, exposure, contrast, lift, saturation, tint, tintAmt) : colour;
      fragColor = vec4(col * a, a);
    } else {
      // pressed in: a shade over it, deeper toward its rim and under its top edge; the rim dashed in the colour
      // (the dashes by the distance round it from its top's middle, mirrored in each quarter, so they meet evenly)
      vec2 aq = abs(q), e = max(h - radius, 0.0);
      float s = aq.y <= e.y ? e.x + radius * 1.5707963 + (e.y - aq.y) : aq.x <= e.x ? aq.x : e.x + radius * atan(aq.x - e.x, aq.y - e.y);
      float on = step(fract(s / (dash.x + dash.y)), dash.x / (dash.x + dash.y));
      float inside = clamp(0.5 - sd, 0.0, 1.0), top = smoothstep(0.0, 1.0, (h.y - q.y) / max(1.0, 2.0 * h.y));
      float shade = soft < 0.0 ? 0.0 : inside * (soft + 0.16 * (1.0 - smoothstep(0.0, 16.0, -sd)) * (0.4 + 0.6 * top));
      float rim = clamp(line * 0.5 + 0.5 - abs(sd + line * 0.5 + 1.0), 0.0, 1.0) * on;
      float a = (rim + shade * (1.0 - rim)) * opacity;
      fragColor = vec4(colour * rim * opacity, a);
    }
  }
}`;

let pass: { scene: THREE.Scene; cam: THREE.OrthographicCamera; mat: THREE.RawShaderMaterial } | null = null;
function quadPass() {
  if (pass) return pass;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3));
  geo.setIndex([0, 1, 2, 2, 1, 3]);
  const u = (v: unknown) => ({ value: v });
  const mat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide,
    uniforms: {
      screen: u(new THREE.Vector2(W, H)), origin: u(new THREE.Vector2()), axU: u(new THREE.Vector2()), axV: u(new THREE.Vector2()), span: u(new THREE.Vector4(0, 0, 1, 1)),
      mode: u(0), graded: u(0), tex: u(null), clipS: u(new THREE.Vector4(0, 0, 1, 1)), feather: u(new THREE.Vector2()), pxPerS: u(new THREE.Vector2()), shift: u(new THREE.Vector2()), blur: u(new THREE.Vector2()),
      radius: u(0), soft: u(0), opacity: u(1), lod: u(0), line: u(0), dash: u(new THREE.Vector2(14, 9)), round: u(new THREE.Vector4()), torn: u(new THREE.Vector2()), colour: u(new THREE.Vector3()),
      exposure: u(1), contrast: u(1), lift: u(0), saturation: u(1), tintAmt: u(0), tint: u(new THREE.Vector3(1, 1, 1)),
    },
  });
  // premultiplied over, as drawMedia blends
  mat.blending = THREE.CustomBlending;
  mat.blendEquation = THREE.AddEquation;
  mat.blendSrc = THREE.OneFactor; mat.blendDst = THREE.OneMinusSrcAlphaFactor;
  mat.blendSrcAlpha = THREE.OneFactor; mat.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  pass = { scene, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), mat };
  return pass;
}

/** Where a sprite stands on screen: its origin (its top-left corner) and the screen px its two axes span. */
interface Quad { o: P; u: P; v: P }

/** A part's sprite at its pose: home rect `r` (screen) moved by d, scaled by s about `anchor` (default its centre), turned by a. */
function quadAt(r: Rect, d: P = [0, 0], s = 1, a = 0, anchor?: P): Quad {
  const cx = r[0] + r[2] / 2, cy = r[1] + r[3] / 2, [ax, ay] = anchor ?? [cx, cy], cs = Math.cos(a), sn = Math.sin(a);
  const rx = (cx - ax) * s, ry = (cy - ay) * s;
  const c: P = [ax + rx * cs - ry * sn + d[0], ay + rx * sn + ry * cs + d[1]];
  const u: P = [r[2] * s * cs, r[2] * s * sn], v: P = [-r[3] * s * sn, r[3] * s * cs];
  return { o: [c[0] - u[0] / 2 - v[0] / 2, c[1] - u[1] / 2 - v[1] / 2], u, v };
}

interface Paint {
  mode: 0 | 1 | 2 | 3 | 4;
  tex?: THREE.Texture | null;
  span?: [number, number, number, number];
  clip?: [number, number, number, number];
  feather?: P;
  opacity?: number;
  colour?: RGB;
  graded?: boolean;
  radius?: number;
  soft?: number;
  lod?: number;
  shift?: P;
  blur?: P;
  grade?: View['grade'];
  line?: number;
  dash?: P;
  round?: Rect;
  torn?: P;
}

function paint(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, q: Quad, p: Paint) {
  const { scene, cam, mat } = quadPass(), U = mat.uniforms, g = p.grade ?? {};
  (U.origin!.value as THREE.Vector2).set(...q.o);
  (U.axU!.value as THREE.Vector2).set(...q.u);
  (U.axV!.value as THREE.Vector2).set(...q.v);
  (U.span!.value as THREE.Vector4).set(...(p.span ?? [0, 0, 1, 1]));
  (U.clipS!.value as THREE.Vector4).set(...(p.clip ?? [0, 0, 1, 1]));
  (U.feather!.value as THREE.Vector2).set(...(p.feather ?? [1e-4, 1e-4]));
  (U.pxPerS!.value as THREE.Vector2).set(Math.hypot(...q.u), Math.hypot(...q.v));
  (U.shift!.value as THREE.Vector2).set(...(p.shift ?? [0, 0]));
  (U.blur!.value as THREE.Vector2).set(...(p.blur ?? [0, 0]));
  (U.colour!.value as THREE.Vector3).set(...(p.colour ?? [0, 0, 0]));
  (U.tint!.value as THREE.Vector3).set(...(g.tint ?? [1, 1, 1]));
  U.mode!.value = p.mode; U.graded!.value = p.graded ? 1 : 0; U.tex!.value = p.tex ?? null;
  U.radius!.value = p.radius ?? 0; U.soft!.value = p.soft ?? 0; U.opacity!.value = p.opacity ?? 1; U.lod!.value = p.lod ?? 0; U.line!.value = p.line ?? 0;
  (U.dash!.value as THREE.Vector2).set(...(p.dash ?? [14, 9]));
  (U.round!.value as THREE.Vector4).set(...(p.round ?? [0, 0, 0, 0]));
  (U.torn!.value as THREE.Vector2).set(...(p.torn ?? [0, 0]));
  U.exposure!.value = g.exposure ?? 1; U.contrast!.value = g.contrast ?? 1; U.lift!.value = g.lift ?? 0; U.saturation!.value = g.sat ?? 1; U.tintAmt!.value = g.tintAmt ?? 0;
  r.setRenderTarget(out);
  r.render(scene, cam);
}

const linOf = (c: RGB): RGB => [LIN8[c[0]]!, LIN8[c[1]]!, LIN8[c[2]]!];
/** A colour's light, 0..1 (Rec. 709 weights over sRGB bytes). */
const lumaOf = (c: RGB) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;

/** A part's sprite box on screen (its home), under the view the picture is drawn with. */
const homeRect = (ps: Parts, p: Part, view: View) => screenRect(ps.m, view, p.spriteBox);

/** Where source px [x, y, w, h] land on screen under a view (captureRect would snap a rect to a measured box: the parts are registered to the px). */
function screenRect(m: Media, view: View, [x, y, w, h]: Rect): Rect {
  const [x0, y0] = toScreen(m, view, [x, y]), [x1, y1] = toScreen(m, view, [x + w, y + h]);
  return [x0, y0, x1 - x0, y1 - y0];
}

/** A part's own pixels at a pose, `opacity` 0..1 (and the view's), `clip` what of it shows (sprite units). */
function sprite(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, p: Part, q: Quad, view: View, o: { opacity?: number; clip?: [number, number, number, number]; hole?: boolean } = {}) {
  const t = textures.get(p);
  if (!t) return;
  paint(r, out, q, { mode: 0, tex: o.hole ? t.hole : t.sprite, clip: o.clip, feather: [0.5 / t.w, 0.5 / t.h], opacity: (o.opacity ?? 1) * (view.opacity ?? 1), grade: view.grade });
}

type Span = [number, number, number, number];
const meet = (a: Span, b: Span): Span => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];

/** The plate under a part at its home (or `d` screen px off it, as a sheet carries it): the page without it (its hole), `clip` of it only (sprite units). */
function holeOf(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, ps: Parts, p: Part, view: View, clip: Span = [0, 0, 1, 1], d: P = [0, 0]) {
  // (inside the picture's frame on screen: a part at the crop's edge never paints its hole past the card)
  const h0 = homeRect(ps, p, view), h: Rect = [h0[0] + d[0], h0[1] + d[1], h0[2], h0[3]], v = place(ps.m, view).rect;
  sprite(r, out, p, quadAt(h), view, { hole: true, clip: meet(clip, [(v[0] - h[0]) / h[2], (v[1] - h[1]) / h[3], (v[0] + v[2] - h[0]) / h[2], (v[1] + v[3] - h[1]) / h[3]]) });
}

/** A soft shadow of a sprite's own shape (`clip` of it), `px` blur and `off` offset in screen px. */
function shapeShadow(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, p: Part, q: Quad, opacity: number, px: number, off: P, clip?: Span) {
  const t = textures.get(p);
  if (!t || opacity <= 0.002) return;
  const sw = Math.hypot(...q.u), sh = Math.hypot(...q.v), m: P = [(px * 2 + Math.abs(off[0])) / sw, (px * 2 + Math.abs(off[1])) / sh];
  // (the offset is the screen's, turned into the sprite's own axes)
  const det = q.u[0] * q.v[1] - q.u[1] * q.v[0] || 1, shift: P = [(off[0] * q.v[1] - off[1] * q.v[0]) / det, (q.u[0] * off[1] - q.u[1] * off[0]) / det];
  paint(r, out, q, { mode: 1, tex: t.sprite, span: [-m[0], -m[1], 1 + m[0], 1 + m[1]], shift, clip: clip ?? [-1, -1, 2, 2], feather: [px / sw, px / sh], blur: [px / sw, px / sh], lod: Math.log2(Math.max(1, (px * t.w) / sw / 1.5)), opacity });
}

/** A sprite's paper edge: its own shape (`clip` of it) grown by `px` screen px all round, in `colour`, as a cut-out's white rim. */
function edgeOf(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, p: Part, q: Quad, px: number, o: { colour: RGB; opacity: number; clip?: Span; grade?: View['grade']; lod?: number }) {
  const t = textures.get(p);
  if (!t || o.opacity <= 0.002) return;
  const sw = Math.hypot(...q.u), sh = Math.hypot(...q.v), m: P = [(px + 2) / sw, (px + 2) / sh];
  paint(r, out, q, { mode: 4, tex: t.sprite, span: [-m[0], -m[1], 1 + m[0], 1 + m[1]], clip: o.clip, feather: [0.5 / t.w, 0.5 / t.h], blur: [px / sw, px / sh], colour: o.colour, graded: true, opacity: o.opacity, grade: o.grade, lod: o.lod });
}

/** A flat rounded rect over `rect` (sprite units of quad q): a card, its shadow (soft > 1, black), a caret; `torn` [px, seed]: its top and bottom edges torn up to 2 px in. */
function rectAt(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, q: Quad, rect: [number, number, number, number], o: { colour: RGB; graded?: boolean; opacity: number; radius?: number; soft?: number; grade?: View['grade']; torn?: P }) {
  if (o.opacity <= 0.002) return;
  const sw = Math.hypot(...q.u), sh = Math.hypot(...q.v), mx = ((o.soft ?? 0) * 1.2 + 2) / sw, my = ((o.soft ?? 0) * 1.2 + 2) / sh;
  paint(r, out, q, { mode: 2, span: [rect[0] - mx, rect[1] - my, rect[2] + mx, rect[3] + my], clip: rect, colour: o.colour, graded: o.graded, opacity: o.opacity, radius: o.radius, soft: o.soft, grade: o.grade, torn: o.torn });
}

/** The recess a lifted part leaves: `rect` (sprite units of q) pressed in (a `fill` of shade, deeper at its rim; below 0 its rim alone) and its rim dashed in `colour`, `line` px wide. */
function recessAt(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, q: Quad, rect: Span, o: { colour: RGB; opacity: number; radius: number; fill?: number; line?: number }) {
  if (o.opacity <= 0.002) return;
  const sw = Math.hypot(...q.u), sh = Math.hypot(...q.v), mx = 2 / sw, my = 2 / sh;
  paint(r, out, q, { mode: 3, span: [rect[0] - mx, rect[1] - my, rect[2] + mx, rect[3] + my], clip: rect, colour: o.colour, opacity: o.opacity, radius: o.radius, soft: o.fill ?? 0.06, line: o.line ?? 3, dash: [14, 9] });
}

/** One time a part, or one for all; undefined each when none. */
const per = (x: number | (number | undefined)[] | undefined, n: number): (number | undefined)[] =>
  Array.from({ length: n }, (_, i) => { const v = Array.isArray(x) ? x[i] : x; return v !== undefined && Number.isFinite(v) ? v : undefined; });

/**
 * Logs the stretches a picture is not itself (some part of it off its home), merged, as `real` events (motionlog.ts): what
 * lib/filmCheck.js realNotes reads to hold the source whole and still long enough in every line that takes it apart, and
 * home at the line's end. `open`: away from the entry's start (a build from the plate); `stays`: never back.
 */
function logReal(ps: Parts, via: string, spans: [number, number][]) {
  const s = spans.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]), merged: [number, number][] = [];
  for (const x of s) { const last = merged[merged.length - 1]; if (last && x[0] <= last[1]) last[1] = Math.max(last[1], x[1]); else merged.push([x[0], x[1]]); }
  for (const [a, b] of merged) {
    const open = !Number.isFinite(a), stays = !Number.isFinite(b);
    // (stamped at its start, inside the entry, so the log keeps a span that runs past the cut: still apart there; one
    // never whole at all at the entry's start)
    logMotion({ k: 'real', what: ps.m.name, via, t0: a, t1: b, t: open ? (stays ? motionSpan()?.[0] ?? NaN : b) : a, ...(open ? { open } : {}), ...(stays ? { stays } : {}), read: ps.read });
  }
}

export type Arrive = 'pop' | 'rise' | 'drop' | 'slide' | 'scatter';

export interface AssembleOpts {
  /** The parts that move (default all of them, in reading order); `at` and `leave` go with them in this order. */
  parts?: Part[];
  /** When each part starts home (arrival(); it is home `dur` later), or one time for all. Omitted: a part that leaves stays away. */
  at?: number | (number | undefined)[];
  /** When each part leaves home (gone DUR.exit(dur) later), or one time for all. Omitted: away until it arrives (a build from the plate). */
  leave?: number | (number | undefined)[];
  /** The move's seconds (default DUR.move). */
  dur?: number;
  /** How it comes and goes: 'pop' a chat bubble from its own corner, 'rise' up into place (the default), 'drop' down onto it, 'slide' in from its own side, 'scatter' from a seeded direction, turning. */
  from?: Arrive;
  /** Its travel in screen px (default from its height: 24-80 px, heavier parts further). */
  dist?: number;
  /** A soft shadow under a part in the air. */
  shadow?: boolean;
  seed?: number;
}

/**
 * Parts of the picture (drawn first with `view`) arriving and leaving, each at its own time: before it leaves and once it
 * has landed a part is not drawn (the source shows), so at rest the frame is the source. While a part is away its home
 * shows the plate (the hole it left). Returns how many of `parts` are away at t.
 */
export function assemble(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, ps: Parts, view: View, t: number, o: AssembleOpts = {}): number {
  const list = o.parts ?? ps.parts, n = list.length, at = per(o.at, n), leave = per(o.leave, n);
  const dur = o.dur ?? DUR.move, dOut = DUR.exit(dur), kind = o.from ?? 'rise';
  const arr = at.filter((x): x is number => x !== undefined), lv = leave.filter((x): x is number => x !== undefined);
  if (arr.length) logEnter('part', 'move', Math.min(...arr), Math.max(...arr) + dur, { via: 'assemble', n: arr.length });
  if (lv.length) logEnter('part', 'move', Math.min(...lv), Math.max(...lv) + dOut, { via: 'assemble', leave: true, n: lv.length });
  logReal(ps, 'assemble', list.map((_, i) => [leave[i] ?? -Infinity, at[i] !== undefined ? at[i]! + dur : Infinity]));
  const mid = ps.region[0] + ps.region[2] / 2;
  // each part's state: home, leaving (k 0..1), away, or arriving (k 0..1)
  const st = list.map((p, i) => {
    const a = at[i], l = leave[i];
    if (l !== undefined && t < l && !(a !== undefined && a < l && t >= a)) return null;
    if (a !== undefined && t >= a + dur) return null;
    // (one called back before its leave is over turns round from where it is: `from` its home-ness then)
    if (a !== undefined && t >= a) return { p, i, k: (t - a) / dur, arriving: true, from: l !== undefined && a >= l ? 1 - EASE.exit(clamp((a - l) / dOut)) : 0 };
    if (l !== undefined && t < l + dOut) return { p, i, k: (t - l) / dOut, arriving: false };
    return { p, i, k: 1, arriving: false, gone: true };
  });
  // the holes first, then what moves over them
  for (const s of st) if (s) holeOf(r, out, ps, s.p, view);
  for (const s of st) {
    if (!s || s.gone) continue;
    const rect = homeRect(ps, s.p, view), rnd = mulberry32((o.seed ?? 7) * 7919 + s.p.id * 131), side = s.p.home[0] < mid ? -1 : 1;
    const dist = o.dist ?? clamp(rect[3] * 0.5, 24, 80);
    // h: how home it is (0 away .. 1 home); arriving it lands on EASE.enter (scale on EASE.pop), leaving it goes on EASE.exit
    const h0 = s.from ?? 0, h = s.arriving ? h0 + (1 - h0) * EASE.enter(s.k) : 1 - EASE.exit(s.k), q = s.arriving ? h0 + (1 - h0) * EASE.pop(s.k) : h;
    const alpha = smoothstep(0, s.arriving && !h0 ? 0.4 : 0.6, h);
    let d: P = [0, 0], sc = 1, ang = 0, anchor: P | undefined;
    if (kind === 'pop') { sc = 0.55 + 0.45 * q; d = [0, 0.35 * dist * (1 - h)]; anchor = [side < 0 ? rect[0] : rect[0] + rect[2], rect[1] + rect[3]]; }
    else if (kind === 'rise') { d = [0, dist * (1 - h)]; sc = 0.97 + 0.03 * q; }
    else if (kind === 'drop') { d = [0, -dist * (1 - q)]; sc = 1 + 0.04 * (1 - h); }
    else if (kind === 'slide') d = [side * dist * (1 - h), 0];
    else { const th = rnd() * Math.PI * 2; d = [Math.cos(th) * dist * 1.6 * (1 - h), Math.sin(th) * dist * 1.6 * (1 - h)]; ang = (rnd() - 0.5) * 0.14 * (1 - h); sc = 0.92 + 0.08 * q; }
    const quad = quadAt(rect, d, sc, ang, anchor);
    if (o.shadow) shapeShadow(r, out, s.p, quad, 0.3 * (1 - h) * alpha, 8 + 18 * (1 - h), [0, 6 + 14 * (1 - h)]);
    sprite(r, out, s.p, quad, view, { opacity: alpha });
  }
  return st.filter(Boolean).length;
}

// ---------------------------------------------------------------- lifting a part out: where it goes, and the room it makes

const hits = (a: Rect, b: Rect) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
const grown = ([x, y, w, h]: Rect, g: number): Rect => [x - g, y - g, w + 2 * g, h + 2 * g];
const area = (r: Rect) => Math.max(0, r[2]) * Math.max(0, r[3]);
/** Where two rects meet (w or h <= 0 when they don't). */
const both = (a: Rect, b: Rect): Rect => { const x = Math.max(a[0], b[0]), y = Math.max(a[1], b[1]); return [x, y, Math.min(a[0] + a[2], b[0] + b[2]) - x, Math.min(a[1] + a[3], b[1] + b[3]) - y]; };

/** Where a picture has something on it, in cells of `cell` source px: summed-area tables of its cells of ink (`strong`: type, a bar, an icon) and of those only filled (`weak`: a pale bubble or card). */
export interface InkMap { cell: number; cols: number; rows: number; strong: Int32Array; weak: Int32Array }

/**
 * The cells of a picture (`px`, its whole source) that hold something: ink, any pixel more than 0.2 from its ground
 * (type, a bar, an icon: a lifted part never covers it), and fill, 40% of the cell more than 0.06 off it (a pale bubble
 * or card: it may, at a cost). A pale gridline or hairline rule (under 40% of a cell) is free. A cell's ground is the one
 * of `grounds` most of the 9 x 9 cells round it lie on (dark type on a page in a dark margin is ink on the page); where
 * two grounds meet (a page's edge on its margin, two cells either side) neither is ink, so a card may overhang it.
 * @internal
 */
export function inkMap(px: Pixels, grounds: RGB[], cell = 6): InkMap {
  const { width: w, height: h, data: d } = px, cols = Math.ceil(w / cell), rows = Math.ceil(h / cell);
  const strong = new Uint8Array(cols * rows), weak = new Uint16Array(cols * rows), G = grounds.length;
  // (each cell's pixels near each ground, then the ground of most of its neighbourhood, and the grounds of the cells
  // two round it, a bit each)
  const near = new Int32Array(cols * rows * G), of = new Uint8Array(cols * rows), by = new Uint8Array(cols * rows);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let g = 0; g < G; g++) if (far(d, y * w + x, grounds[g]!) <= 0.06) near[(Math.floor(y / cell) * cols + Math.floor(x / cell)) * G + g]!++;
  if (G > 1) for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    let best = 0, most = -1;
    for (let g = 0; g < G; g++) {
      let n = 0;
      for (let rr = Math.max(0, r - 4); rr <= Math.min(rows - 1, r + 4); rr++) for (let cc = Math.max(0, c - 4); cc <= Math.min(cols - 1, c + 4); cc++) n += near[(rr * cols + cc) * G + g]!;
      if (n > most) { most = n; best = g; }
    }
    of[r * cols + c] = best;
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) for (let rr = Math.max(0, r - 2); rr <= Math.min(rows - 1, r + 2); rr++) for (let cc = Math.max(0, c - 2); cc <= Math.min(cols - 1, c + 2); cc++) by[r * cols + c]! |= 1 << of[rr * cols + cc]!;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = Math.floor(y / cell) * cols + Math.floor(x / cell), i = y * w + x;
    // (off its cell's ground but on another ground that lies beside it: the edge where they meet)
    const f = Math.min(...grounds.map((g, k) => (k === of[c] || (by[c]! >> k) & 1 ? far(d, i, g) : 1)));
    if (f > 0.2) strong[c] = 1; else if (f > 0.06) weak[c]!++;
  }
  const W1 = cols + 1, sat = (on: (i: number, n: number) => boolean) => {
    const s = new Int32Array(W1 * (rows + 1));
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c, n = Math.min(cell, w - c * cell) * Math.min(cell, h - r * cell);
      s[(r + 1) * W1 + c + 1] = (on(i, n) ? 1 : 0) + s[r * W1 + c + 1]! + s[(r + 1) * W1 + c]! - s[r * W1 + c]!;
    }
    return s;
  };
  return { cell, cols, rows, strong: sat((i) => !!strong[i]), weak: sat((i, n) => !strong[i] && weak[i]! > 0.4 * n) };
}

/** How many of the map's cells of ink (or of fill) a source rect touches. */
function inkIn(m: InkMap, [x, y, w, h]: Rect, of: 'strong' | 'weak' = 'strong'): number {
  if (w <= 0 || h <= 0) return 0;
  const c0 = clamp(Math.floor(x / m.cell), 0, m.cols), r0 = clamp(Math.floor(y / m.cell), 0, m.rows), s = m[of];
  const c1 = clamp(Math.ceil((x + w) / m.cell), 0, m.cols), r1 = clamp(Math.ceil((y + h) / m.cell), 0, m.rows), W1 = m.cols + 1;
  return c1 <= c0 || r1 <= r0 ? 0 : s[r1 * W1 + c1]! - s[r0 * W1 + c1]! - s[r1 * W1 + c0]! + s[r0 * W1 + c0]!;
}

/** The corner of a lifted card its tag is pinned to. */
export type TagCorner = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';

/** A tag of `size` [w, h] pinned over `corner` of card c: past its side by an eighth of its height, and as far onto it (its paper edge, never its words). @internal */
export function tagAt(c: Rect, [tw, th]: P, corner: TagCorner): Rect {
  const ov = th / 8, right = corner.endsWith('right'), top = corner.startsWith('top');
  return [right ? c[0] + c[2] + ov - tw : c[0] - ov, top ? c[1] - th + ov : c[1] + c[3] - ov, tw, th];
}

/** The picture opening round a lifted part: everything past source row `cut` moves `d` source px (`dir` 1 down, -1 up), the card growing by `grow` of it (what goes past slides under its edge); `rides`: the part's home is past the cut and moves with it. */
export interface Sheet { cut: number; d: number; dir: 1 | -1; grow: number; rides?: boolean }

/**
 * Where a part lifted out of `home` (its card, source px) goes, its card `size` once lifted (turned, grown, its paper
 * edge on), inside `bounds` (the frame) and off `keepOut` (the caption band, a title; `wordsOut` its tag only: the band
 * for a part with no words in it, a bar's step), a tag of `tag` size pinned to the
 * corner that finds room (top-right first). Never over ink (`ink`'s, `gap` clear: another part's type, a bar), its tag
 * never on the recess it leaves, at least half of that recess showing; over fill, past the picture as shown (`card`),
 * over its own home or the rest of its own part (`own`, default its home: the bar a step is lifted from) it may go, each
 * at a cost on top of the way it travels. In this order:
 *   1. the cheapest place within reach (one and a half times its height, and its tag's);
 *   2. (`sheet`, default on) the picture opening round it: cut along a clean row (`clean`: a row of ground) just under
 *      its home (or over it), everything past the cut slides on by what it needs, and it sits in the gap opened (a list
 *      makes room); the card grows by as much, up to `grow` [up, down] (source px; default any), and what goes past
 *      slides under its edge: only bare ground on paper, anything on a screen (`scroll`: a list scrolls on);
 *   3. the cheapest place further off; 4. the place over the least ink.
 * Returns its travel (source px), its tag's corner and the sheet that opens, if one does.
 */
export function placeLift(o: { ink: InkMap | null; home: Rect; size: P; tag?: P | null; bounds: Rect; card?: Rect; keepOut?: Rect[]; wordsOut?: Rect[]; gap: number; clean?: (y: number) => boolean; grow?: [number, number]; sheet?: boolean; own?: Rect; scroll?: boolean }): { to: P; corner: TagCorner; sheet: Sheet | null } {
  const { ink, home, size: [sw, sh], gap, bounds: B } = o, cx = home[0] + home[2] / 2, cy = home[1] + home[3] / 2, tag = o.tag ?? null, th = tag?.[1] ?? 0;
  if (!ink) return { to: [gap, -sh / 3], corner: 'top-right', sheet: null };
  const inside = (f: Rect) => f[0] >= B[0] && f[1] >= B[1] && f[0] + f[2] <= B[0] + B[2] && f[1] + f[3] <= B[1] + B[3];
  const free = (f: Rect) => !(o.keepOut ?? []).some((k) => hits(f, k)), said = (f: Rect) => free(f) && !(o.wordsOut ?? []).some((k) => hits(f, k));
  // (ink under f, not its own part's: its home leaves with it, the rest is its own; the rest's cells under f)
  const own = o.own ?? home, inkOf = (f: Rect, of: 'strong' | 'weak' = 'strong') => inkIn(ink, f, of) - inkIn(ink, both(f, own), of);
  const ownOf = (f: Rect) => inkIn(ink, both(f, own)) - inkIn(ink, both(f, home));
  const corners: TagCorner[] = tag ? ['top-right', 'top-left', 'bottom-right', 'bottom-left'] : ['top-right'];
  const step = Math.max(3, gap / 2), reach = 1.5 * Math.max(sh, home[3]) + th + gap, cell2 = ink.cell ** 2;
  type Pick = { to: P; corner: TagCorner; cost: number; d: number };
  let clear: Pick | null = null, least: Pick | null = null;
  for (const corner of corners) for (let dy = B[1] - cy; dy <= B[1] + B[3] - cy; dy += step) for (let dx = B[0] - cx; dx <= B[0] + B[2] - cx; dx += step) {
    const c: Rect = [cx + dx - sw / 2, cy + dy - sh / 2, sw, sh], g = tag ? tagAt(c, tag, corner) : null;
    if (!inside(c) || !free(c) || (g && (!inside(g) || !said(g) || hits(g, grown(home, gap))))) continue;
    const cover = area(both(c, home)) / area(home);
    if (cover > 0.5) continue;
    const d = Math.hypot(1.25 * dx, dy), off = o.card ? 1 - area(both(c, o.card)) / area(c) : 0;
    // (over fill, past the picture, over its own home or part it may go, at a cost; a tag on another corner than top-right costs a little)
    const cost = d + sh * ((cell2 * (0.8 * inkOf(c, 'weak') + 1.2 * ownOf(c))) / area(c) + 1.2 * off + 2.5 * cover) + (corner === 'top-right' ? 0 : 2 * gap);
    const strong = inkOf(grown(c, gap)) + (g ? inkOf(grown(g, gap)) : 0);
    if (!strong && (!clear || cost < clear.cost)) clear = { to: [dx, dy], corner, cost, d };
    if (!least || cost + 1e3 * strong < least.cost) least = { to: [dx, dy], corner, cost: cost + 1e3 * strong, d };
  }
  if (clear && clear.d <= reach) return { to: clear.to, corner: clear.corner, sheet: null };
  // the picture opening: under its home (the card below it, its tag between), over its home with the home and all under
  // it sliding down (the card lifts where it was), or over it with all above sliding up
  if (o.sheet !== false && o.clean) for (const [dir, rides] of [[1, false], [1, true], [-1, false]] as const) {
    const corner: TagCorner = dir > 0 ? 'top-right' : 'bottom-right', edge = dir > 0 && !rides ? home[1] + home[3] : home[1], look = rides ? -1 : dir;
    let at = -1;
    for (let y = Math.round(edge); look > 0 ? y <= edge + 3 * gap && y < B[1] + B[3] - 2 : y >= edge - 3 * gap && y > B[1] + 2; y += look) {
      if (o.clean(y)) { at = y; break; }
      if (inkIn(ink, [B[0], Math.min(y, edge), B[2], Math.abs(y - edge) + 1]) > 0 && Math.abs(y - edge) > gap) break;
    }
    if (at < 0) continue;
    // (a step to the right when it fits inside the picture; a card as wide as it overhangs it, as a lifted one may)
    const C = o.card ?? B, dx = clamp(gap, C[0] + gap - (cx - sw / 2), C[0] + C[2] - gap - (cx + sw / 2)), lead = tag ? th * 0.875 : 0;
    const to: P = [Number.isFinite(dx) && C[2] > sw + 2 * gap ? dx : 0, rides ? at + gap + lead + sh / 2 - cy : dir * (home[3] / 2 + sh / 2 + gap + lead)];
    const c: Rect = [cx + to[0] - sw / 2, cy + to[1] - sh / 2, sw, sh], fs = tag ? [c, tagAt(c, tag, corner)] : [c];
    const far = dir > 0 ? Math.max(...fs.map((f) => f[1] + f[3])) + gap - at : at - (Math.min(...fs.map((f) => f[1])) - gap);
    const d = Math.max(0, far), grow = Math.min(d, o.grow?.[dir > 0 ? 1 : 0] ?? Infinity), past = d - grow, S = o.card ?? B;
    // (what slides past the card's edge: on paper only bare ground may, never a line of it)
    const gone: Rect = dir > 0 ? [S[0], S[1] + S[3] - past, S[2], past] : [S[0], S[1], S[2], past];
    // (a screen's list may scroll on past its foot, never its header past its top)
    if ((!o.scroll || dir < 0) && past > 0.5 && inkIn(ink, gone) + inkIn(ink, gone, 'weak') > 0) continue;
    if (free(c) && fs.every(said)) return { to, corner, sheet: { cut: at, d, dir, grow, rides } };
  }
  const pick = clear ?? least;
  return pick ? { to: pick.to, corner: pick.corner, sheet: null } : { to: [gap, -sh / 3], corner: 'top-right', sheet: null };
}

/**
 * The step between two bars of a chart (barsOf), as a slice of the longer one (source px): the part of `to` past
 * `from`'s top (upright bars) or end (bars along x), the growth a line names; lift it with `slice`. Null when `to` is no
 * longer.
 */
export function stepOf(bars: Parts, from: Part, to: Part): Rect | null {
  if ((bars.axis ?? 'y') === 'y') return to.box[1] < from.box[1] - 1 ? [to.box[0] - 2, to.box[1] - 2, to.box[2] + 4, from.box[1] - to.box[1] + 2] : null;
  const e0 = from.box[0] + from.box[2], e1 = to.box[0] + to.box[2];
  return e1 > e0 + 1 ? [e0, to.box[1] - 2, e1 - e0 + 2, to.box[3] + 4] : null;
}

/** A shape's corner radius, source px, read off its own top-left edge (a bubble's 46, a bar's 0). */
function cornerOf(p: Part): number {
  const t = textures.get(p);
  if (!t) return 0;
  const x = Math.round(p.box[0] - p.spriteBox[0]) + 1, y0 = Math.round(p.box[1] - p.spriteBox[1]);
  let y = 0;
  while (y < p.box[3] / 2 && (t.alpha[(y0 + y) * t.w + x] ?? 0) < 128) y++;
  return y ? Math.min(p.box[3] / 2, y + Math.sqrt(2 * y + 1)) : 0;
}

const plans = new WeakMap<Part, Map<string, { to: P; corner: TagCorner; sheet: Sheet | null; scale?: number }>>();
/** The whole picture's pixels and its grounds' ink maps, read once (a lift plans with them). */
const looks = new WeakMap<THREE.Texture, { px: Pixels; maps: Map<string, InkMap> }>();
/** The tag a lifted part's note is set on: its type size and face, its padding (screen px). */
const TAG = { size: 34, padX: 14, h: 34 * 1.45, family: F.grotesk(100, 700) };
/** A tag's width for its text, px (drawTag's). */
export const tagW = (text: string) => layout(text, TAG.family, TAG.size).width + 2 * TAG.padX;

/**
 * Where a lifted part is at t: how far up it is (0 home .. 1), its card's bounds and corners on screen (top-left,
 * top-right, bottom-right, bottom-left), its turn, scale and travel, the recess it left (`home`, screen px), its note's
 * tag, and how far it has landed on the bar
 * it is set on (`onto`: 0..1, and its paper edge then, px).
 */
export interface LiftPose {
  up: number; rect: Rect; corners: P[]; angle: number; scale: number; to: P; home: Rect;
  tag?: { text: string; x: number; y: number; w: number; h: number; angle: number };
  /** Set on a bar: how far it has come home, its paper edge, whether its marks go light (a bar near the accent), and where it set out from (screen px from where it is). */
  landed?: { k: number; edge: number; light: boolean; from: P };
  /** A switch on the lifted card (gesture 'switch'): its rect on the card (screen px from its top-left corner, before its turn), its state, when it flips, the card's colour, at t. */
  toggle?: { rect: Rect; on: boolean; t0: number; t: number; knock: string; dark: boolean };
}

/**
 * How a part comes out of its material (lift's `gesture`): 'lift' a shape or bubble lifted off as a cut-out; 'tear' a
 * line of paper torn out as a strip, a torn gap left in the page; 'pull' a row pulled out of a screen's list, the rows
 * under it closing up over its slot; 'switch' a row whose switch flips once it is up.
 */
export type Gesture = 'lift' | 'tear' | 'pull' | 'switch';

export interface LiftOpts {
  t0: number | undefined;
  /** When it goes back home (0.45 s on EASE.move; omitted: it stays up). */
  t1?: number;
  /** Its travel, screen px (default: placeLift's). */
  to?: P;
  scale?: number;
  angle?: number;
  /** Lift the card its thin ink sits on (default for a row of text or a line: its ground's colour, rounded), else the shape itself. */
  card?: boolean;
  /** The rest of the picture dims by this under it (default 0.12). */
  dim?: number;
  dur?: number;
  /** Source px: only this of the part lifts (a bar's step, stepOf), the rest stays. */
  slice?: Rect;
  /** Its name, set on a tag in the accent pinned over a corner of the lifted card (partTag). */
  note?: string;
  /** How long it takes to go home from t1, s (default 0.45): it hangs, then drops (1 - x^3), so a still taken on the way is a beat before rest. */
  back?: number;
  /** Screen rects it keeps clear of besides the picture's own ink and the caption band (a title, a figure above the card). */
  avoid?: Rect[];
  /** The picture is a screen (a phone's): opening round the part it scrolls on under its edge, never growing past it. */
  scroll?: boolean;
  /**
   * A bar of its chart (barsOf) the step (stepOf) is measured from: a copy of the step rises off the end of this shorter
   * bar, then slides home onto the longer bar's own step at the same height (0.3 s after it is up), hatched as the
   * difference, a dashed guide at the shorter bar's level and the trail of its slide left behind; the other bars wash
   * back a fifth of the way into the ground (still read whole).
   */
  onto?: Part;
  /** How it comes out (default gestureOf: from what the part is and what it is on). */
  gesture?: Gesture;
}

const toggles = new WeakMap<Part, { box: Rect; on: boolean } | null>();
/**
 * The switch in a row (source px), if it has one: the tallest shape at its right end, a filled pill 1.4-2.3 times as
 * wide as it is tall, as tall as the row; `on` when it is in a colour (a grey one is off).
 */
function toggleOf(ps: Parts, part: Part): { box: Rect; on: boolean } | null {
  if (toggles.has(part)) return toggles.get(part)!;
  const [x, y, w, h] = part.box, x0 = Math.max(0, Math.floor(x) - 2), y0 = Math.max(0, Math.floor(y) - 2);
  const px = pixelsOf(ps.m, [x0, y0, Math.min(ps.m.w - x0, Math.ceil(w) + 4), Math.min(ps.m.h - y0, Math.ceil(h) + 4)]);
  let best: Cut | null = null;
  for (const c of cutParts(px, { at: [x0, y0], bg: part.bg, join: [2, 2] }).cuts) {
    const [cx, , cw, chh] = c.box;
    // (a filled pill: three quarters of its box or more, as no run of type is)
    if (chh >= 0.7 * h && cw >= 1.4 * chh && cw <= 2.3 * chh && c.area >= 0.72 * cw * chh && cx + cw >= x + 0.75 * w && (!best || cx > best.box[0])) best = c;
  }
  const sat = (c: RGB) => (Math.max(...c) - Math.min(...c)) / Math.max(1, ...c);
  const res = best ? { box: best.box, on: sat(best.ink) > 0.3 } : null;
  toggles.set(part, res);
  return res;
}

/**
 * The gesture a part comes out of its material with: a row with a switch flips it ('switch'); a line of type lifted as
 * its card is torn out of paper ('tear': a warm ground, ivory or newsprint, never a phone's) or pulled out of a screen's
 * list ('pull': `screen`, or a neutral or cool ground); a notification (a shape on a screen nearly as wide as its list)
 * is pulled out too; a bubble or any other shape lifts off ('lift').
 */
function gestureOf(ps: Parts, part: Part, o: { screen: boolean; card: boolean }): Gesture {
  if (!o.card) return o.screen && part.box[2] >= 0.8 * ps.region[2] ? 'pull' : 'lift';
  if (toggleOf(ps, part)) return 'switch';
  const [r, , b] = part.bg;
  return o.screen || r - b < 6 ? 'pull' : 'tear';
}

/**
 * A part lifting out of its picture toward the camera from t0 (EASE.enter over `dur`, default 0.5 s, its scale on
 * EASE.pop), set back home from t1, as a cut-out: grown to `scale` (1.05 wide, 1.1 small), upright (turned only by an
 * `angle` the scene passes, rad), a white paper edge (up to 12 px), a contact shadow and a
 * drop shadow from its height. `gesture` (default gestureOf) is how it comes out: lifted off, torn out of paper, pulled
 * out of a list (the rows under it closing up) or a row whose switch flips (in place). Where it goes: with dead ground under the
 * picture clear of the caption band (and no `to`, `onto` or `slice`), set down there larger (up to 1.35x), the frame's
 * payoff; a pulled row at the foot its list closed up from; else placeLift's: the cheapest bare ground near it, anywhere
 * in the frame (it may overhang the picture), never over another part's ink, the caption band or `avoid`, with half its
 * recess showing at least; with none in reach the picture opens round it (a list making room; never for a slice), else
 * it goes further off.
 * The recess it leaves is pressed in, its rim dashed in the accent, a 15% ghost of it there; the rest of the picture dims
 * by `dim`. Returns its pose (null before t0) for its tag (partTag) and anything that rides it.
 */
export function lift(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, ps: Parts, part: Part, view: View, t: number, o: LiftOpts): LiftPose | null {
  if (o.t0 === undefined || !Number.isFinite(o.t0)) return null;
  const dur = o.dur ?? 0.5, back = o.back ?? 0.45, t1 = o.t1 !== undefined && Number.isFinite(o.t1) ? Math.max(o.t1, o.t0) : undefined;
  logEnter('part', 'move', o.t0, o.t0 + dur, { via: 'lift', rot: deg(o.angle) });
  if (o.onto) logEnter('part', 'move', o.t0 + dur, o.t0 + dur + LAND, { via: 'lift', land: true });
  if (t1 !== undefined) logEnter('part', 'move', t1, t1 + back, { via: 'lift', back: true });
  logReal(ps, 'lift', [[o.t0, t1 !== undefined ? t1 + back : Infinity]]);
  if (t < o.t0 || (t1 !== undefined && t >= t1 + back)) return null;
  const rect = homeRect(ps, part, view), [bx, by, bw, bh] = part.spriteBox, k = rect[2] / bw;
  const up = t1 !== undefined && t >= t1 ? 1 - clamp((t - t1) / back) ** 3 : EASE.enter(clamp((t - o.t0) / dur));
  const grow = t1 !== undefined && t >= t1 ? up : EASE.pop(clamp((t - o.t0) / dur));
  // (held up, it keeps pushing in, 1.5% a second for up to 3 s, so a still taken while it is up is mid-move)
  const push = 1 + 0.015 * clamp((t1 !== undefined ? Math.min(t, t1) : t) - o.t0 - dur, 0, 3) * up;
  // (set on a bar: how far it has landed, 0 up .. 1 down on it, lifted again first as it goes back; landed, it keeps a
  // third of its height, so its edge and shadow tell it from the bar it is set on, and partTag rings it in the accent)
  const L = !o.onto ? 0 : t1 !== undefined && t >= t1 ? 1 - clamp((t - t1) / 0.15) : EASE.enter(clamp((t - o.t0 - dur) / LAND)), hgt = up * (1 - 0.7 * L);
  // what lifts (source px): the part, or its slice; thin ink lifts as the card it sits on (padded 16 x 12 screen px)
  const sl = o.slice, box: Rect = [...part.box];
  if (sl) { const x0 = Math.max(box[0], sl[0]), y0 = Math.max(box[1], sl[1]); box.splice(0, 4, x0, y0, Math.min(part.box[0] + part.box[2], sl[0] + sl[2]) - x0, Math.min(part.box[1] + part.box[3], sl[1] + sl[3]) - y0); }
  const card = o.card ?? (!sl && part.area / (part.box[2] * part.box[3]) < 0.4), px = card ? 16 / k : 1, py = card ? 12 / k : 1;
  const cardSrc: Rect = [box[0] - px, box[1] - py, box[2] + 2 * px, box[3] + 2 * py];
  const toS = ([x, y, w, h]: Rect): Span => [(x - bx) / bw, (y - by) / bh, (x + w - bx) / bw, (y + h - by) / bh];
  const cardS = toS(cardSrc), clip: Span = sl ? toS(box) : [0, 0, 1, 1], radius = card ? 14 : sl ? 2 : cornerOf(part) * k + 1;
  const cw = cardSrc[2] * k, ch = cardSrc[3] * k, S = o.scale ?? (cw > 500 ? 1.05 : 1.1);
  const gest: Gesture = sl || o.onto ? 'lift' : o.gesture ?? gestureOf(ps, part, { screen: !!o.scroll, card });
  const A = o.angle ?? 0;
  // its paper edge (screen px: a tenth of its short side, 6 to 12)
  const E = clamp(0.1 * Math.min(cw, ch), 6, 12), tw = o.note ? tagW(o.note) : 0;
  // where it goes (source px, worked out once for the part and its options)
  const key = JSON.stringify([sl, o.note, o.to, S, A, o.avoid, o.onto?.box, o.scroll, gest, Math.round(k * 100)]);
  let plan = plans.get(part)?.get(key);
  if (!plan) {
    const m = ps.m, pl = place(m, view), src = (q: P): P => [pl.center[0] + ((q[0] - pl.rect[0] - pl.rect[2] / 2) / pl.rect[2]) * pl.span[0], pl.center[1] + ((q[1] - pl.rect[1] - pl.rect[3] / 2) / pl.rect[3]) * pl.span[1]];
    const srcRect = ([x, y, w, h]: Rect): Rect => { const a = src([x, y]), b = src([x + w, y + h]); return [a[0], a[1], b[0] - a[0], b[1] - a[1]]; };
    // the picture as shown (source px), and the frame it may go anywhere in (24 px in, down to the picture's foot)
    const vis = srcRect(pl.rect), x0 = Math.max(0, vis[0]), y0 = Math.max(0, vis[1]);
    const shown: Rect = [x0, y0, Math.min(m.w, vis[0] + vis[2]) - x0, Math.min(m.h, vis[1] + vis[3]) - y0], frame = srcRect([24, 24, W - 48, READ_FOOT - 48]);
    // (the caption band: its tag keeps out of it, and the part too unless it is a bar's step, with no words in it)
    const band = [srcRect([0, CAPTIONS.top, W, CAPTIONS.bottom - CAPTIONS.top])], keepOut = [...(sl ? [] : band), ...(o.avoid ?? []).map(srcRect)];
    const cs = Math.abs(Math.cos(A)), sn = Math.abs(Math.sin(A)), ow = cardSrc[2] * S + (2 * E) / k, oh = cardSrc[3] * S + (2 * E) / k;
    const size: P = [ow * cs + oh * sn, ow * sn + oh * cs];
    if (!looks.has(m.tex)) looks.set(m.tex, { px: pixelsOf(m, [0, 0, m.w, m.h]), maps: new Map() });
    const look = looks.get(m.tex)!, { width: pw, data: pd } = look.px;
    // its grounds: the parts' own, and the one round the card's edge (a page round a panel of rows)
    const ring: number[] = [];
    for (let x = Math.ceil(shown[0]); x < shown[0] + shown[2] - 1; x += 3) for (const y of [shown[1] + 1, shown[1] + shown[3] - 2]) ring.push(Math.floor(y) * pw + x);
    for (let y = Math.ceil(shown[1]); y < shown[1] + shown[3] - 1; y += 3) for (const x of [shown[0] + 1, shown[0] + shown[2] - 2]) ring.push(y * pw + Math.floor(x));
    const grounds = [ps.bg, medianOf(pd, ring)], gk = String(grounds);
    if (!look.maps.has(gk)) look.maps.set(gk, inkMap(look.px, grounds));
    // (a clean row: the same in the rows either side of it across the card, so stretched it reads as more of its ground)
    const clean = (y: number) => {
      if (y < 1 || y >= m.h - 1) return false;
      for (let x = Math.max(0, Math.floor(shown[0])); x < Math.min(m.w, shown[0] + shown[2]); x++) for (const dy of [-1, 1]) {
        const i = (y * pw + x) * 4, j = ((y + dy) * pw + x) * 4;
        if (Math.abs(pd[i]! - pd[j]!) > 3 || Math.abs(pd[i + 1]! - pd[j + 1]!) > 3 || Math.abs(pd[i + 2]! - pd[j + 2]!) > 3) return false;
      }
      return true;
    };
    const gap = 16 / k, tag: P | null = o.note ? [tw / k, TAG.h / k] : null;
    // (the card may grow down to the frame's foot, and up to what it keeps clear of above it, or the safe top)
    const above = Math.max(SAFE.top, ...(o.avoid ?? []).filter((a) => a[1] < pl.rect[1]).map((a) => a[1] + a[3] + 16));
    const room: [number, number] = o.scroll ? [0, 0] : [Math.max(0, pl.rect[1] - above) / k, Math.max(0, READ_FOOT - 24 - pl.rect[1] - pl.rect[3]) / k];
    // (dead ground under the picture, clear of the caption band: the part is set down in it, larger, the frame's payoff;
    // pulled out of a list, the foot of the picture its list closed up from)
    const pb = pl.rect[1] + pl.rect[3] + 36, th0 = o.note ? TAG.h : 0, hr0 = screenRect(m, view, cardSrc);
    const foot = pl.rect[1] + pl.rect[3] - ((slotOf(ps, part, k)[1] - slotOf(ps, part, k)[0]) * k) / 2 - 6;
    let pay: { to: P; corner: TagCorner; sheet: null; scale: number } | null = null;
    if (!o.to && !o.onto && !sl) for (const [a, b] of [[pb, READ_FOOT - 24], [Math.max(pb, CAPTIONS.bottom + 24), SAFE.bottom - 12]] as P[]) {
      const S2 = Math.min(1.35, (W - 96) / (cw + 2 * E), (b - a - th0 * 0.875) / (ch + 2 * E));
      if (S2 < S * 0.98) continue;
      const cy = a + th0 * 0.875 + (b - a - th0 * 0.875) / 2;
      pay = { to: [(W / 2 - hr0[0] - hr0[2] / 2) / k, (cy - hr0[1] - hr0[3] / 2) / k], corner: 'top-right', sheet: null, scale: S2 };
      break;
    }
    const lastLine = foot - (ch * S + 2 * E) / 2 - th0;
    if (!pay && gest === 'pull' && (lastLine >= CAPTIONS.bottom + 8 || foot + (ch * S + 2 * E) / 2 <= CAPTIONS.top - 8)) pay = { to: [(W / 2 - hr0[0] - hr0[2] / 2) / k, (foot - hr0[1] - hr0[3] / 2) / k], corner: 'top-right', sheet: null, scale: S };
    // (its tag left of the rail the app's buttons cover)
    if (pay && W / 2 + (cw * pay.scale) / 2 + E + TAG.h / 8 > SAFE.right) pay.corner = 'top-left';
    // (sent somewhere: its tag left of the rail the app's buttons cover when its right corner is past it)
    plan = o.to ? { to: [o.to[0] / k, o.to[1] / k], corner: hr0[0] + hr0[2] / 2 + o.to[0] + (cw * S) / 2 + E > SAFE.right ? 'top-left' : 'top-right', sheet: null } : gest === 'switch' ? { to: [0, 0], corner: 'top-left', sheet: null } : pay ?? (o.onto ? stackPlan(ps, box, o.onto, { ink: look.maps.get(gk)!, tag, bounds: frame, keepOut: [...band, ...keepOut], gap }) : placeLift({ ink: look.maps.get(gk)!, home: cardSrc, size, tag, bounds: frame, card: shown, keepOut, wordsOut: [...band, srcRect([SAFE.right, 0, W - SAFE.right, H])], gap, clean, grow: room, sheet: !sl && gest !== 'pull', own: sl ? part.box : cardSrc, scroll: o.scroll }));
    if (!plans.has(part)) plans.set(part, new Map());
    plans.get(part)!.set(key, plan);
  }
  // (set on a bar: it rises off the shorter bar's end where the plan puts it, then slides home onto its own step)
  const go = o.onto ? 1 - L : up, to: P = [plan.to[0] * k * go, plan.to[1] * k * go], op = view.opacity ?? 1, S1 = plan.scale ?? S, seed = (part.box[0] * 0.37 + part.box[1] * 0.11) % 17;
  // the picture opening round it (the rest of the page sliding on, its ground stretched into the gap), then its hole
  if (plan.sheet) openSheet(r, out, ps.m, view, plan.sheet, up);
  // (a step set on another bar is a copy: the bar it came from stays whole)
  // (its home carried by the sheet when the sheet opened over it)
  const hs: P = plan.sheet?.rides ? [0, plan.sheet.d * k * up] : [0, 0], hq = quadAt(rect, hs);
  if (!o.onto) holeOf(r, out, ps, part, view, clip, hs);
  // (pulled out of a list: the rows under its slot close up over it)
  const slot = gest === 'pull' ? slotOf(ps, part, k) : null;
  if (slot) closeSheet(r, out, ps.m, view, slot[1], (slot[1] - slot[0]) * up);
  // the rest of the picture dims evenly under it (its rect on screen, inside the view's, and what the card grew by)
  const vr = place(ps.m, view).rect, src = screenRect(ps.m, view, [0, 0, ps.m.w, ps.m.h]);
  const x0 = Math.max(vr[0], src[0]), y0 = Math.max(vr[1], src[1]), x1 = Math.min(vr[0] + vr[2], src[0] + src[2]), y1 = Math.min(vr[1] + vr[3], src[1] + src[3]);
  if (x1 > x0 && y1 > y0) rectAt(r, out, quadAt(sheetCard([x0, y0, x1 - x0, y1 - y0], plan.sheet, k * up)), [0, 0, 1, 1], { colour: [0, 0, 0], opacity: (o.dim ?? 0.12) * up * op, radius: view.radius ?? 0 });
  // the recess it left, over the dim: pressed in, its rim dashed in the accent, a ghost of it there (what was there)
  const seen = smoothstep(0, 0.6, up);
  if (gest === 'tear') {
    // torn out: the page's torn fibres round the gap, the gap dark through it (the same tear as the strip's edge)
    rectAt(r, out, hq, cardS, { colour: [0.96, 0.95, 0.92], graded: true, opacity: seen * op, radius: 2, torn: [5, seed + 3], grade: view.grade });
    rectAt(r, out, hq, cardS, { colour: [0.006, 0.006, 0.007], opacity: seen * op, radius: 2, torn: [4, seed] });
  } else if (!slot) {
    // (a step set on a bar comes home to its own: its recess rim fades as it lands)
    recessAt(r, out, hq, cardS, { colour: LIN.signal, opacity: seen * (1 - L) * op, radius: radius + 2, fill: o.onto ? -1 : undefined });
    if (!o.onto) sprite(r, out, part, hq, view, { opacity: 0.15 * seen, clip });
  }
  // (set on a bar: the other bars wash back a fifth of the way, so the two it compares lead and every bar still reads)
  if (o.onto) for (const b of ps.parts) if (b !== part && b !== o.onto) rectAt(r, out, quadAt(screenRect(ps.m, view, [b.box[0] - 2, b.box[1] - 2, b.box[2] + 4, b.box[3] + 4])), [0, 0, 1, 1], { colour: linOf(ps.bg), graded: true, opacity: 0.2 * up * op, grade: view.grade });
  // it, turned and grown about its card's centre: its shadows from its height, its paper edge, its card, its pixels
  const anchor: P = [rect[0] + ((cardS[0] + cardS[2]) / 2) * rect[2], rect[1] + ((cardS[1] + cardS[3]) / 2) * rect[3]];
  const quad = quadAt(rect, to, (1 + (S1 - 1) * grow * (1 - L)) * push, A * up * (1 - L), anchor);
  const edge = E * hgt, ex = edge / Math.hypot(...quad.u), ey = edge / Math.hypot(...quad.v), outer: Span = [cardS[0] - ex, cardS[1] - ey, cardS[2] + ex, cardS[3] + ey];
  const shade = (soft: number, off: number, a: number) => {
    const qs = { ...quad, o: [quad.o[0], quad.o[1] + off] as P };
    if (card) rectAt(r, out, qs, outer, { colour: [0, 0, 0], opacity: a, radius: 14 + edge, soft });
    else shapeShadow(r, out, part, quad, a, soft * 0.5 + edge * 0.5, [0, off], sl ? clip : undefined);
  };
  shade(3 + 5 * hgt, 2 + 3 * hgt, 0.28 * up);
  shade(20 + 40 * hgt, 10 + 26 * hgt, 0.42 * hgt);
  // (its paper edge white; on a dark screen's card a shade lighter than the card, a lit rim, never a selection box)
  const lb = linOf(part.bg), rim: RGB = lumaOf(part.bg) < 0.4 ? [lb[0] * 0.8 + 0.07, lb[1] * 0.8 + 0.07, lb[2] * 0.8 + 0.07] : [1, 1, 1];
  if (gest === 'tear') {
    // a strip of paper: its torn top and bottom edges white with fibres, its sides cut straight
    rectAt(r, out, quad, [cardS[0], cardS[1] - ey * 0.6, cardS[2], cardS[3] + ey * 0.6], { colour: [0.97, 0.96, 0.93], graded: true, opacity: op, radius: 2, torn: [5, seed + 3], grade: view.grade });
    rectAt(r, out, quad, cardS, { colour: lb, graded: true, opacity: op, radius: 2, torn: [4, seed], grade: view.grade });
  } else if (card) {
    rectAt(r, out, quad, outer, { colour: rim, graded: true, opacity: op, radius: 14 + edge, grade: view.grade });
    rectAt(r, out, quad, cardS, { colour: lb, graded: true, opacity: op, radius: 14, grade: view.grade });
  } else edgeOf(r, out, part, quad, edge, { colour: rim, opacity: op, clip, grade: view.grade });
  // (a lifted line of type: a highlighter swept under its words once it is up, left to right over 0.35 s)
  // (a marker on paper or a light screen only: on a dark one it reads as a smear)
  // (one line of words only: a block of lines is not marked; going home it keeps its mark whole)
  const hl = !card || lumaOf(part.bg) < 0.4 || box[3] * k > 64 ? 0 : t1 !== undefined && t >= t1 ? 1 : EASE.move(clamp((t - o.t0 - dur - 0.1) / 0.35));
  if (hl > 0) {
    // (over its words' own box, a little past it all round: on the type, never under or over it)
    const b = toS(box), py = 0.14 * (b[3] - b[1]), px = (py * ch) / cw, x0 = Math.max(cardS[0], b[0] - px), x1 = Math.min(cardS[2], b[2] + px);
    rectAt(r, out, quad, [x0, Math.max(cardS[1], b[1] - py), x0 + (x1 - x0) * hl, Math.min(cardS[3], b[3] + py)], { colour: LIN.signal, opacity: 0.24 * op, radius: 5 });
  }
  sprite(r, out, part, quad, view, { clip });
  const at = (sx: number, sy: number): P => [quad.o[0] + quad.u[0] * sx + quad.v[0] * sy, quad.o[1] + quad.u[1] * sx + quad.v[1] * sy];
  const corners = [at(cardS[0], cardS[1]), at(cardS[2], cardS[1]), at(cardS[2], cardS[3]), at(cardS[0], cardS[3])];
  const xs = corners.map((c) => c[0]), ys = corners.map((c) => c[1]), hr = screenRect(ps.m, view, cardSrc);
  const pose: LiftPose = { up, rect: [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)], corners, angle: A * up * (1 - L), scale: (1 + (S1 - 1) * grow * (1 - L)) * push, to, home: hr };
  const tg = gest === 'switch' ? toggleOf(ps, part) : null;
  if (tg) {
    // (its rect from the card's top-left, before the turn; it flips 0.2 s after the card is up)
    const sc = k * pose.scale, c0 = cardSrc;
    pose.toggle = { rect: [(tg.box[0] - c0[0]) * sc, (tg.box[1] - c0[1]) * sc, tg.box[2] * sc, tg.box[3] * sc], on: tg.on, t0: o.t0 + dur + 0.2, t, knock: `rgb(${part.bg.join(',')})`, dark: lumaOf(part.bg) < 0.4 };
  }
  if (o.note) {
    // pinned over its corner past its paper edge, turned with it about its top-left
    const [lx, ly] = tagAt([-edge, -edge, cw * pose.scale + 2 * edge, ch * pose.scale + 2 * edge], [tw, TAG.h], plan.corner);
    const a = pose.angle, [cx0, cy0] = corners[0]!;
    pose.tag = { text: o.note, x: cx0 + lx * Math.cos(a) - ly * Math.sin(a), y: cy0 + lx * Math.sin(a) + ly * Math.cos(a), w: tw, h: TAG.h, angle: a };
  }
  // a step set on a bar: how far it has landed on it
  if (o.onto) {
    // (a bar near the accent takes a light hatch, so the difference still shows on it)
    const ac = LIN.signal, li = linOf(part.ink);
    if (L > 0) pose.landed = { k: L, edge, light: Math.hypot(li[0] - ac[0], li[1] - ac[1], li[2] - ac[2]) < 0.3, from: [plan.to[0] * k - to[0], plan.to[1] * k - to[1]] };
  }
  return pose;
}

/** How long a step set on a bar takes to land on it, s. */
const LAND = 0.3;

/**
 * A step (`box`, source px) set on the end of the bar `onto` of its chart: its travel, and the corner of the landed step
 * its tag goes on (inside `bounds`, off `keepOut`, over the least ink).
 */
function stackPlan(bars: Parts, box: Rect, onto: Part, o: { ink: InkMap; tag: P | null; bounds: Rect; keepOut: Rect[]; gap: number }): { to: P; corner: TagCorner; sheet: null } {
  const b = onto.box, y = (bars.axis ?? 'y') === 'y';
  const to: P = y ? [b[0] + b[2] / 2 - (box[0] + box[2] / 2), b[1] - (box[1] + box[3])] : [b[0] + b[2] - box[0], b[1] + b[3] / 2 - (box[1] + box[3] / 2)];
  // (its tag goes on the step at home, where it ends)
  const c: Rect = box;
  let corner: TagCorner = 'top-right', least = Infinity;
  if (o.tag) for (const k of ['top-right', 'top-left', 'bottom-right', 'bottom-left'] as TagCorner[]) {
    const g = tagAt(c, o.tag, k), B = o.bounds;
    if (g[0] < B[0] || g[1] < B[1] || g[0] + g[2] > B[0] + B[2] || g[1] + g[3] > B[1] + B[3] || o.keepOut.some((q) => hits(g, q))) continue;
    // (the ink under it, not the landed step's own; a corner past top-right costs a cell's worth)
    const n = inkIn(o.ink, grown(g, o.gap / 2)) - inkIn(o.ink, both(grown(g, o.gap / 2), c)) + (k === 'top-right' ? 0 : 0.5);
    if (n < least) { least = n; corner = k; }
  }
  return { to, corner, sheet: null };
}

/** The card (screen px) grown by an opening sheet, `k` screen px a source px of the way it has gone. */
const sheetCard = (card: Rect, s: Sheet | null, k: number): Rect => {
  const g = s ? s.grow * k : 0;
  return !s ? card : s.dir > 0 ? [card[0], card[1], card[2], card[3] + g] : [card[0], card[1] - g, card[2], card[3] + g];
};

/**
 * The picture opened along source row `cut` (`up` 0..1 of the way): everything past it on the card drawn `d` on (down,
 * or up), the card growing by as much with its corners, and the gap left the row at the cut stretched over it (a clean
 * row: more of its ground).
 */
function openSheet(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, m: Media, view: View, s: Sheet, up: number) {
  const pl = place(m, view), whole = screenRect(m, view, [0, 0, m.w, m.h]), card = pl.rect, sy = whole[3] / m.h, d = s.d * sy * up;
  if (d < 0.25) return;
  const o = { tex: m.tex, feather: [0.5 / m.w, 0.5 / m.h] as P, opacity: view.opacity ?? 1, grade: view.grade, radius: Math.min(view.radius ?? 0, card[2] / 2, card[3] / 2), round: sheetCard(card, s, sy * up) };
  // (what the card shows of the picture, top to bottom, source px: the sheet ends where the card did)
  const v0 = Math.max(0, pl.center[1] - pl.span[1] / 2), v1 = Math.min(m.h, pl.center[1] + pl.span[1] / 2);
  const span: Span = s.dir > 0 ? [0, s.cut / m.h, 1, v1 / m.h] : [0, v0 / m.h, 1, s.cut / m.h];
  paint(r, out, { o: [whole[0], whole[1] + s.dir * d], u: [whole[2], 0], v: [0, whole[3]] }, { mode: 0, span, ...o });
  // the gap: the cut's own row of pixels (its middle half, never its neighbours) stretched over it
  const c0 = whole[1] + s.cut * sy, top = s.dir > 0 ? c0 : c0 - d, row = s.cut + 0.25, sv = d / (0.5 / m.h);
  paint(r, out, { o: [whole[0], top - sv * (row / m.h)], u: [whole[2], 0], v: [0, sv] }, { mode: 0, span: [0, row / m.h, 1, (row + 0.5) / m.h], ...o });
}

/** A part's slot in its list (source px rows): half way to its neighbours' ink above and below, else 12 screen px (`k` a source px) round its own. */
function slotOf(ps: Parts, part: Part, k: number): [number, number] {
  const [, by, , bh] = part.box;
  let y0 = by - 12 / k, y1 = by + bh + 12 / k;
  for (const q of ps.parts) {
    if (q === part) continue;
    const qb = q.box[1] + q.box[3];
    if (qb <= by && qb > 2 * y0 - by) y0 = (qb + by) / 2;
    if (q.box[1] >= by + bh && q.box[1] < 2 * y1 - by - bh) y1 = (q.box[1] + by + bh) / 2;
  }
  return [y0, y1];
}

/**
 * The picture closing up over a row pulled out of it: everything under source row `cut` drawn `d0` source px up, and
 * the foot of the card it leaves bare the card's own last row stretched over it.
 */
function closeSheet(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, m: Media, view: View, cut: number, d0: number) {
  const pl = place(m, view), whole = screenRect(m, view, [0, 0, m.w, m.h]), card = pl.rect, sy = whole[3] / m.h, d = d0 * sy;
  if (d < 0.25) return;
  const o = { tex: m.tex, feather: [0.5 / m.w, 0.5 / m.h] as P, opacity: view.opacity ?? 1, grade: view.grade, radius: Math.min(view.radius ?? 0, card[2] / 2, card[3] / 2), round: card };
  const v1 = Math.min(m.h, pl.center[1] + pl.span[1] / 2);
  paint(r, out, { o: [whole[0], whole[1] - d], u: [whole[2], 0], v: [0, whole[3]] }, { mode: 0, span: [0, cut / m.h, 1, v1 / m.h], ...o });
  const row = v1 - 1.5, foot = whole[1] + v1 * sy, sv = d / (0.5 / m.h);
  paint(r, out, { o: [whole[0], foot - d - sv * (row / m.h)], u: [whole[2], 0], v: [0, sv] }, { mode: 0, span: [0, row / m.h, 1, (row + 0.5) / m.h], ...o });
}

/**
 * A lifted part's note (lift's `note`) on its tag pinned over a corner of its card, turned with it: in the accent, coming
 * as the part settles up and going before it moves back (a label never rides a move). `on`: the surface round the card ('ink', the film's dark ground, by default).
 */
export function partTag(c: CanvasRenderingContext2D, pose: LiftPose | null, o: { on?: Surface } = {}) {
  if (!pose) return;
  const tg = pose.toggle;
  if (tg) {
    // its switch rebuilt on the card and flipped: the page's own knocked out in the card's colour, turned with it
    const [x0, y0] = pose.corners[0]!;
    c.save();
    c.translate(x0, y0); c.rotate(pose.angle);
    control(c, tg.rect, tg.t, tg.t0, { kind: 'switch', end: tg.on ? 'off' : 'on', knock: tg.knock, on: tg.dark ? 'ink' : 'bone' });
    c.restore();
  }
  if (pose.up < 0.85) return;
  const k = clamp((pose.up - 0.85) / 0.15), g = pose.tag, ld = pose.landed;
  if (ld) {
    // a step set on a bar: ringed in the accent past its paper edge, dashed as the recess it left is
    const [tl, tr, , bl] = pose.corners as [P, P, P, P], e = ld.edge + 2, n = (p: P, q: P): P => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [((q[0] - p[0]) / d) * e, ((q[1] - p[1]) / d) * e]; };
    const u = n(tl, tr), v = n(tl, bl), sg = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const ink = ld.light ? 'rgba(255,255,255,1)' : swatch(o.on ?? 'ink').accent(1), ring = (d: P) => {
      c.beginPath();
      pose.corners.forEach((p, i) => { const [su, sv] = sg[i]!, q: P = [p[0] + d[0] + su * u[0] + sv * v[0], p[1] + d[1] + su * u[1] + sv * v[1]]; if (i) c.lineTo(...q); else c.moveTo(...q); });
      c.closePath();
    };
    c.save();
    // (the level it came from: a dashed guide at the shorter bar's end)
    const [, , br, bl0] = pose.corners as [P, P, P, P], lv = Math.max(br[1], bl0[1]) + e;
    c.globalAlpha *= ld.k * 0.9;
    c.strokeStyle = swatch(o.on ?? 'ink').accent(1); c.lineWidth = 3; c.setLineDash([8, 8]);
    c.beginPath(); c.moveTo(Math.min(bl0[0], bl0[0] + ld.from[0]) - 10, lv); c.lineTo(Math.max(br[0], br[0] + ld.from[0]) + 10, lv); c.stroke();
    c.restore();
    c.save();
    c.globalAlpha *= ld.k;
    c.strokeStyle = ink; c.lineWidth = 3; c.setLineDash([14, 9]);
    ring([0, 0]); c.stroke();
    // (hatched inside: the difference drawn, never a bar's data)
    c.clip(); c.setLineDash([]); c.lineWidth = 5; c.globalAlpha *= ld.light ? 0.7 : 0.55;
    if (ld.light) c.strokeStyle = 'rgba(255,255,255,1)';
    const xs = pose.corners.map((p) => p[0]), ys = pose.corners.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    c.beginPath();
    for (let d = x0 - (y1 - y0); d < x1; d += 16) { c.moveTo(d, y1); c.lineTo(d + (y1 - y0), y0); }
    c.stroke();
    c.restore();
  }
  if (g) drawTag(c, g.text, g.x, g.y, { angle: g.angle, alpha: k, on: o.on });
}

/**
 * A tag in the accent with its words in the ground's colour (the face and size a lifted part's note is set in), a soft
 * shadow under it, its top-left corner at x, y (screen px), turned by `angle` about it, at `alpha`. Returns its box
 * before the turn.
 */
export function drawTag(c: CanvasRenderingContext2D, text: string, x: number, y: number, o: { angle?: number; alpha?: number; on?: Surface } = {}): Rect {
  const sw = swatch(o.on ?? 'ink'), w = tagW(text), h = TAG.h, a = clamp(o.alpha ?? 1);
  if (a <= 0) return [x, y, w, h];
  c.save();
  c.globalAlpha *= a;
  c.translate(x, y);
  c.rotate(o.angle ?? 0);
  const tag = () => { c.beginPath(); c.roundRect(0, 0, w, h, 8); c.fill(); };
  castShadow(c, tag, { height: 0.4 });
  c.fillStyle = sw.accent(1);
  tag();
  c.font = font(TAG.family, TAG.size); c.textBaseline = 'middle'; c.textAlign = 'left'; c.fillStyle = sw.ground(1);
  c.fillText(text, TAG.padX, h / 2 + TAG.size * 0.04);
  if (a >= 1) markCanvas(c, { text, box: [TAG.padX, h / 2 - TAG.size * 0.36, w - TAG.padX, h / 2 + TAG.size * 0.4], color: typeColor(o.on, sw.ground(1)), family: TAG.family, kind: 'label' });
  c.restore();
  return [x, y, w, h];
}

/**
 * A part's lines of type (rows of ink split by blank rows; `y0`..`y1` its band, half way to its neighbours, `top`..`bottom`
 * its ink) and their glyphs (columns of ink split by blank columns, `space` after a word's gap), sprite px.
 */
interface TypeLine { y0: number; y1: number; top: number; bottom: number; glyphs: { x0: number; x1: number; space: boolean }[] }
const linesCache = new WeakMap<Part, TypeLine[]>();
function linesOf(p: Part): TypeLine[] {
  const known = linesCache.get(p);
  if (known) return known;
  const t = textures.get(p)!, { alpha: A, w, h } = t, ink = (x: number, y: number) => A[y * w + x]! > 64;
  const rows: [number, number][] = [];
  for (let y = 0; y < h; y++) {
    let any = false;
    for (let x = 0; x < w && !any; x++) any = ink(x, y);
    const last = rows[rows.length - 1];
    // (a gap of a row or two is an accent or a dot over its line)
    if (any) { if (last && y - last[1] <= 3) last[1] = y; else rows.push([y, y]); }
  }
  const lines = rows.map(([y0, y1], i) => {
    const lh = y1 - y0 + 1, glyphs: { x0: number; x1: number; space: boolean }[] = [];
    let run = -1, gap = 0;
    for (let x = 0; x <= w; x++) {
      let any = false;
      for (let y = y0; y <= y1 && x < w && !any; y++) any = ink(x, y);
      if (any) { if (run < 0) { glyphs.push({ x0: x, x1: x, space: glyphs.length > 0 && gap >= 0.22 * lh }); run = x; } glyphs[glyphs.length - 1]!.x1 = x; gap = 0; }
      else { run = -1; gap++; }
    }
    // the line's band runs half way to its neighbours, so descenders and accents stay with it
    const up = i > 0 ? Math.floor((y0 + rows[i - 1]![1]) / 2) + 1 : 0, down = i < rows.length - 1 ? Math.floor((y1 + rows[i + 1]![0]) / 2) : h - 1;
    return { y0: up, y1: down, top: y0, bottom: y1, glyphs };
  });
  linesCache.set(p, lines);
  return lines;
}

/**
 * A part's real words typing themselves back over [t0, t1], glyph by glyph at a person's uneven pace (typeTimes), with
 * a caret in the part's own ink after the last one: from `clear` (when given) the words go, erased from the end over
 * 0.3 s, and the hole waits for them; without `clear` they are gone from the entry's start (the motion log says so: a
 * line that opens on an empty field). Once typed it is the source again (the caret goes 0.45 s after t1). Returns how
 * many of its glyphs show.
 */
export function writeBack(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, ps: Parts, part: Part, view: View, t: number, [t0, t1]: [number, number], o: { clear?: number; caret?: boolean; seed?: number } = {}): number {
  const clear = o.clear !== undefined && Number.isFinite(o.clear) ? o.clear : undefined;
  logEnter('text', 'type', t0, t1, { via: 'writeBack' });
  logReal(ps, 'writeBack', [[clear ?? -Infinity, t1]]);
  const lines = linesOf(part), all = lines.flatMap((l, li) => l.glyphs.map((g, gi) => ({ ...g, li, space: g.space || (gi === 0 && li > 0) })));
  const n = all.length, tail = 0.45;
  if ((clear !== undefined && t < clear) || t >= t1 + tail || !n) return n;
  // (a person's pace over the glyphs: typeTimes over one character a glyph, a space before each word)
  const chars = all.map((g) => (g.space ? ' x' : 'x')).join(''), times = typeTimes(chars, t0, t1, o.seed).filter((_, i) => chars[i] === 'x');
  const shown = t >= t0 ? times.filter((x) => t >= x).length : clear !== undefined ? Math.max(0, n - Math.floor(n * clamp((t - clear) / 0.3))) : 0;
  const rect = homeRect(ps, part, view), q = quadAt(rect), tx = textures.get(part)!;
  // (all typed: the source itself shows, only the caret is drawn till it goes)
  if (shown < n) holeOf(r, out, ps, part, view);
  // each line up to its last glyph shown (cut half way into the gap after it: the cut never crosses ink)
  for (let li = 0; li < lines.length && shown < n; li++) {
    const gs = all.filter((g) => g.li === li), k = all.slice(0, shown).filter((g) => g.li === li).length;
    if (!k) continue;
    const g = gs[k - 1]!, next = gs[k], x1 = next ? (g.x1 + 1 + next.x0) / 2 : tx.w;
    sprite(r, out, part, q, view, { clip: [0, lines[li]!.y0 / tx.h, x1 / tx.w, (lines[li]!.y1 + 1) / tx.h] });
  }
  // the caret, after the last glyph shown (or where the first goes), steady while typing, blinking while it waits
  if (o.caret ?? true) {
    const last = shown ? all[shown - 1]! : all[0]!, L = lines[last.li]!;
    const lh = L.bottom - L.top + 1, x = shown ? last.x1 + 1 + 0.12 * lh : last.x0 - 0.12 * lh;
    const idle = t < t0 ? t - (clear !== undefined ? clear + 0.3 : t0 - 0.6) : t >= t1 ? t - t1 : 0;
    if (idle < 0.5 || Math.floor(idle / 0.5) % 2 === 1) rectAt(r, out, q, [x / tx.w, (L.top - 0.12 * lh) / tx.h, (x + Math.max(2, 0.08 * lh)) / tx.w, (L.bottom + 0.12 * lh) / tx.h], { colour: linOf(part.ink), graded: true, opacity: view.opacity ?? 1, grade: view.grade });
  }
  return shown;
}

/**
 * A real chart's bars (barsOf) regrowing from their own pixels: each leaves at `leave` (it sinks into its baseline over
 * 0.3 s on EASE.move; omitted: it is down from the entry's start) and grows back from `at` over `dur` (DUR.build) on
 * regrowK's curve, its own top rising out of the baseline. A counter rolled with rollValue(t, at, value, { from: 0, dur })
 * reads its bar's height on every frame and lands with it, on its frame (the treatment's value, never read off the
 * image). `labels` (a partsOf of the plot's words) hides each bar's printed figure while it is down and sets it back as it
 * lands (0.2 s, rising 8 px): every frame is a true chart. Returns each bar's height (0..1) and its top's middle on screen.
 */
export function regrow(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, bars: Parts, view: View, t: number, o: { at: number | (number | undefined)[]; leave?: number | (number | undefined)[]; dur?: number; labels?: Parts }): { k: number[]; top: P[] } {
  const n = bars.parts.length, at = per(o.at, n), leave = per(o.leave, n), dur = o.dur ?? DUR.build, sink = 0.3, axis = bars.axis ?? 'y';
  at.forEach((a, i) => { if (a !== undefined) logEnter('bar', 'build', a, a + dur, { via: 'regrow', i }); });
  logReal(bars, 'regrow', bars.parts.map((_, i) => [leave[i] ?? -Infinity, at[i] !== undefined ? at[i]! + dur : Infinity]));
  // each bar's label: a word above its top (beside its end along x), over its middle
  const label = new Map<number, Part>();
  for (const w of o.labels?.parts ?? []) {
    const b = bars.parts.find((p) => (axis === 'y'
      ? w.home[0] >= p.box[0] && w.home[0] <= p.box[0] + p.box[2] && w.box[1] + w.box[3] <= p.box[1] + 4 && p.box[1] - (w.box[1] + w.box[3]) < 3 * w.box[3]
      : w.home[1] >= p.box[1] && w.home[1] <= p.box[1] + p.box[3] && w.box[0] >= p.box[0] + p.box[2] - 4 && w.box[0] - (p.box[0] + p.box[2]) < 3 * w.box[3]));
    if (b && !label.has(b.id)) label.set(b.id, w);
  }
  if (o.labels) logReal(o.labels, 'regrow', bars.parts.flatMap((p, i) => (label.has(p.id) ? [[leave[i] ?? -Infinity, at[i] !== undefined ? at[i]! + dur + 0.2 : Infinity] as [number, number]] : [])));
  const ks: number[] = [], tops: P[] = [], land = 0.2;
  bars.parts.forEach((p, i) => {
    const a = at[i], l = leave[i];
    const home = (l !== undefined && t < l) || (a !== undefined && t >= a + dur);
    // (called back before it is down, it sinks faster to be down on `at`: the counter rolled with it starts from 0 there)
    const down = l !== undefined && a !== undefined && a >= l ? Math.min(sink, a - l) : sink;
    const k = home ? 1 : a !== undefined && t >= a ? regrowK(t, a, dur) : l !== undefined && t < l + down ? 1 - EASE.move((t - l) / down) : 0;
    const rect = homeRect(bars, p, view), [bx, by, bw, bh] = p.spriteBox;
    ks.push(k);
    const len = axis === 'y' ? (p.box[3] / bh) * rect[3] : (p.box[2] / bw) * rect[2];
    tops.push(axis === 'y' ? [rect[0] + rect[2] / 2, rect[1] + ((p.box[1] - by) / bh) * rect[3] + (1 - k) * len] : [rect[0] + ((p.box[0] + p.box[2] - bx) / bw) * rect[2] - (1 - k) * len, rect[1] + rect[3] / 2]);
    // its printed figure: gone the moment its bar starts down, back as it lands (rising 8 px into place over 0.2 s)
    const w = label.get(p.id);
    if (w && o.labels && !(l !== undefined && t < l) && !(a !== undefined && t >= a + dur + land)) {
      holeOf(r, out, o.labels, w, view);
      if (a !== undefined && t >= a + dur) {
        const e = EASE.enter(clamp((t - a - dur) / land));
        sprite(r, out, w, quadAt(homeRect(o.labels, w, view), [0, 8 * (1 - e)]), view, { opacity: e });
      }
    }
    if (home) return;
    holeOf(r, out, bars, p, view);
    if (k > 0) {
      // its own pixels slide out of the baseline (fixed on screen): the bar's top is its own, the clip is the base
      const shift = (1 - k) * len, base = axis === 'y' ? (p.base! - by) / bh : (p.base! - bx) / bw;
      const q = quadAt(rect, axis === 'y' ? [0, shift] : [-shift, 0]);
      sprite(r, out, p, q, view, { clip: axis === 'y' ? [0, 0, 1, base - shift / rect[3]] : [base + shift / rect[2], 0, 1, 1] });
    }
  });
  return { k: ks, top: tops };
}

// ---------------------------------------------------------------- a photo's subject peeled off its own print (the lift gate's files)

/** The print under a photo's subject: the photo with the lift gate's fill (<photo>.plate.png) where the sticker was cut, by the subject's Parts. */
const plates = new WeakMap<Parts, THREE.Texture>();

/** Each pixel's distance (px, a 3-4 chamfer) to the nearest pixel of `m` that is `v`; far when there is none. */
function distTo(m: Uint8Array, w: number, h: number, v: number): Float32Array {
  const d = new Float32Array(w * h), D = 1.4142;
  for (let i = 0; i < d.length; i++) d[i] = m[i] === v ? 0 : 1e9;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (x > 0) d[i] = Math.min(d[i]!, d[i - 1]! + 1);
    if (y > 0) { d[i] = Math.min(d[i]!, d[i - w]! + 1); if (x > 0) d[i] = Math.min(d[i]!, d[i - w - 1]! + D); if (x < w - 1) d[i] = Math.min(d[i]!, d[i - w + 1]! + D); }
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x;
    if (x < w - 1) d[i] = Math.min(d[i]!, d[i + 1]! + 1);
    if (y < h - 1) { d[i] = Math.min(d[i]!, d[i + w]! + 1); if (x < w - 1) d[i] = Math.min(d[i]!, d[i + w + 1]! + D); if (x > 0) d[i] = Math.min(d[i]!, d[i + w - 1]! + D); }
  }
  return d;
}

/**
 * A matte cleaned into a sticker's (alpha 0..255, w x h): what of it is thinner than 1.2% of the picture opened away (a
 * cord, a spoke, a strand: a hand cuts round the body, those stay printed), bits of it under 0.5% of the subject or a
 * tenth of its largest piece dropped, holes in it under 4% filled (a hand cuts round a wheel, not between its spokes),
 * its edge smoothed (a box blur of 0.3% of the picture twice, re-cut at the half), so its die-cut edge is one clean line
 * of one weight. Deterministic.
 */
function cleanMatte(a: Uint8Array, w: number, h: number): Uint8Array {
  const n = w * h, m = new Uint8Array(n), lab = new Int32Array(n).fill(-1), stack = new Int32Array(n);
  for (let i = 0; i < n; i++) m[i] = a[i]! > 127 ? 1 : 0;
  // (the opening: the core deeper than ro inside it, grown back by ro)
  const ro = Math.max(2, 0.006 * Math.max(w, h)), inner = distTo(m, w, h, 0), core = new Uint8Array(n);
  for (let i = 0; i < n; i++) core[i] = inner[i]! > ro ? 1 : 0;
  const near = distTo(core, w, h, 1);
  for (let i = 0; i < n; i++) m[i] = m[i]! && near[i]! <= ro + 0.5 ? 1 : 0;
  const size: number[] = [], edge: boolean[] = [], val: number[] = [];
  for (let i0 = 0; i0 < n; i0++) {
    if (lab[i0]! >= 0) continue;
    const id = size.length, v = m[i0]!;
    let top = 0, k = 0, b = false;
    stack[top++] = i0; lab[i0] = id;
    while (top) {
      const i = stack[--top]!, x = i % w, y = (i - x) / w;
      k++; if (x === 0 || y === 0 || x === w - 1 || y === h - 1) b = true;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && lab[j]! < 0 && m[j] === v) { lab[j] = id; stack[top++] = j; }
    }
    size.push(k); edge.push(b); val.push(v);
  }
  const S = size.reduce((s, k, i) => s + (val[i] ? k : 0), 0), big = size.reduce((b, k, i) => (val[i] && k > b ? k : b), 0);
  // (a piece under a tenth of the largest is a neighbour's arm or a scrap, not a second subject)
  for (let i = 0; i < n; i++) { const c = lab[i]!; if (val[c] ? size[c]! < Math.max(0.005 * S, 0.1 * big) : !edge[c] && size[c]! < 0.04 * S) m[i] = 1 - m[i]!; }
  // (a box blur along rows then columns, twice: near a gaussian)
  let f = Float32Array.from(m);
  const r = Math.max(2, Math.round(0.003 * Math.max(w, h))), g = new Float32Array(n);
  const pass = (src: Float32Array, dst: Float32Array, step: number, len: number, lines: number, stride: number) => {
    for (let l = 0; l < lines; l++) {
      const o = l * stride;
      let acc = 0;
      for (let i = -r; i <= r; i++) acc += src[o + clamp(i, 0, len - 1) * step]!;
      for (let i = 0; i < len; i++) {
        dst[o + i * step] = acc / (2 * r + 1);
        acc += src[o + clamp(i + r + 1, 0, len - 1) * step]! - src[o + clamp(i - r, 0, len - 1) * step]!;
      }
    }
  };
  for (let k = 0; k < 2; k++) { pass(f, g, 1, w, h, w); pass(g, f, w, h, w, 1); }
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.round(255 * smoothstep(0.35, 0.65, f[i]!));
  return out;
}

/**
 * A photo's subject as one part, from the lift gate's files beside it (section 7.1 of ENGINE.md; each loaded with
 * loadImage(url, { canvas: true })): its matte the cut's (`<photo>.cut.png`) cleaned into a sticker's (cleanMatte), its
 * pixels the photo's own under it, the plate under it the gate's fill (`<photo>.plate.png`), its box the matte's own.
 * Once in init(); peelPhoto() lifts it.
 */
export function subjectOf(photo: Media, cut: Media, plate: Media): Parts {
  const known = cache.get(photo.tex)?.get('subject');
  if (known) return known;
  const px = pixelsOf(cut, [0, 0, cut.w, cut.h]), { width: w, height: h, data: d } = px;
  const raw = new Uint8Array(w * h);
  for (let i = 0; i < raw.length; i++) raw[i] = d[i * 4 + 3]!;
  const matte = cleanMatte(raw, w, h);
  let x0 = w, y0 = h, x1 = -1, y1 = -1, area = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = matte[y * w + x]!;
    if (a > 8) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    area += a / 255;
  }
  if (x1 < 0) throw new Error(`subjectOf ${cut.name}: the cut is empty (run the lift gate on ${photo.name})`);
  const box: Rect = [x0, y0, x1 - x0 + 1, y1 - y0 + 1], sb: Rect = [Math.max(0, x0 - 2), Math.max(0, y0 - 2), 0, 0];
  sb[2] = Math.min(w, x1 + 3) - sb[0]; sb[3] = Math.min(h, y1 + 3) - sb[1];
  // (the photo's own pixels under the filled holes too: the cut has none there)
  const sprite = pixelsOf(photo.w === w && photo.h === h ? photo : cut, sb), hole = pixelsOf(plate, sb), alpha = new Uint8Array(sb[2] * sb[3]);
  for (let i = 0; i < alpha.length; i++) {
    const x = sb[0] + (i % sb[2]), y = sb[1] + Math.floor(i / sb[2]);
    alpha[i] = sprite.data[i * 4 + 3] = matte[y * w + x]!;
  }
  const part: Part = { id: 0, box, area, ink: [0, 0, 0], bg: [0, 0, 0], home: [x0 + box[2] / 2, y0 + box[3] / 2], spriteBox: sb, role: 'subject' };
  textures.set(part, { sprite: texOf(sprite), hole: texOf(hole), alpha, w: sb[2], h: sb[3] });
  // the print: the gate's fill only where the sticker was cut (a strand the cut left stays printed, never a hole in the print)
  const print = pixelsOf(photo.w === w && photo.h === h ? photo : cut, [0, 0, w, h]), fill = pixelsOf(plate, [0, 0, w, h]);
  for (let i = 0; i < w * h; i++) {
    const k = Math.min(1, matte[i]! / 128);
    for (let c = 0; c < 3; c++) print.data[i * 4 + c] = Math.round(print.data[i * 4 + c]! * (1 - k) + fill.data[i * 4 + c]! * k);
    print.data[i * 4 + 3] = 255;
  }
  const printTex = texOf(print);
  const release = () => { const t = textures.get(part); t?.sprite.dispose(); t?.hole.dispose(); printTex.dispose(); };
  const ps: Parts = { m: photo, region: [0, 0, photo.w, photo.h], bg: [0, 0, 0], parts: [part], err: { mean: 0, off: 0 }, read: 2, dispose: release, [GPU_RELEASE]: release };
  plates.set(ps, printTex);
  if (!cache.has(photo.tex)) cache.set(photo.tex, new Map());
  cache.get(photo.tex)!.set('subject', ps);
  return ps;
}

export interface PeelOpts {
  t0: number | undefined;
  /** When it goes back down (omitted: it stays up). */
  t1?: number;
  /** How long it takes to drop home from t1, s (default 0.5): it hangs, then falls (1 - x^2), so a still taken on the way is a beat before rest. */
  back?: number;
  /** Its rise, s (default 0.6). */
  dur?: number;
  /** What the subject is or does, set on a tag in the accent beside it, a hand-drawn arrow to its top. */
  note?: string;
  /** Screen rects the tag keeps clear of besides the caption band (a title over the photo). */
  avoid?: Rect[];
  seed?: number;
}

/** A peeled photo at t: how far up (0..1), its print's corners on screen, the subject's quad, and where its marks go (screen px). */
export interface PeelPose {
  up: number;
  print: P[];
  /** The named point (the top of the subject), its tag, and the arrow from the tag to the point, as at full height. */
  at: P;
  tag?: { text: string; x: number; y: number; w: number; h: number };
  arrow?: [P, P];
  seed: number;
  /** When it was up (its marks draw on from there). */
  t0: number;
}

const peels = new WeakMap<Part, Map<string, Omit<PeelPose, 'up' | 'print' | 't0'>>>();

/**
 * A photo whose subject peels off its own print: at rest the photo itself (draw nothing else
 * under it); from t0 the photo turns into a print (its plate, the gate's fill under the subject, in a white border,
 * shrinking 3% and turning about 2.6 degrees on its shadow, dimmed) while the subject (subjectOf) rises off it toward
 * the camera, 10% larger, its white die-cut edge and its shadow on the print, the two breathing apart in small loops
 * (a bob, a sway) while it is up; from t1 it goes home whole over `back` (it hangs, then falls), landing on the
 * photo. Where the subject
 * meets the frame it stays cut straight there, as the photo cut it. Returns its pose for peelMarks (its tag and arrow).
 */
export function peelPhoto(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, ps: Parts, view: View, t: number, o: PeelOpts): PeelPose | null {
  const plate = plates.get(ps), part = ps.parts[0];
  const at0 = o.t0 !== undefined && Number.isFinite(o.t0) ? o.t0 : undefined;
  const dur = o.dur ?? 0.6, back = o.back ?? 0.5, t1 = at0 !== undefined && o.t1 !== undefined && Number.isFinite(o.t1) ? Math.max(o.t1, at0 + dur) : undefined;
  if (at0 !== undefined) {
    logEnter('part', 'move', at0, at0 + dur, { via: 'peel' });
    if (t1 !== undefined) logEnter('part', 'move', t1, t1 + back, { via: 'peel', back: true });
    logReal(ps, 'peel', [[at0, t1 !== undefined ? t1 + back : Infinity]]);
  }
  // (home whole from t1: it hangs, then falls, landing at t1 + back)
  const up = at0 === undefined || t < at0 ? 0 : t1 !== undefined && t >= t1 ? 1 - clamp((t - t1) / back) ** 2 : EASE.enter(clamp((t - at0) / dur));
  if (!plate || !part || up <= 0) { drawMedia(r, out, ps.m, view); return null; }
  const seed = o.seed ?? Math.round(part.box[0] * 3 + part.box[1] * 7), sign = mulberry32(seed)() < 0.5 ? -1 : 1, op = view.opacity ?? 1;
  const V = place(ps.m, view).rect, F = screenRect(ps.m, view, [0, 0, ps.m.w, ps.m.h]), c: P = [V[0] + V[2] / 2, V[1] + V[3] / 2];
  // (small loops while it is up: the print sways, the subject bobs, on periods that never meet)
  const lt = t - at0!, sway = 0.004 * Math.sin((2 * Math.PI * lt) / 3.1) * up, bob = 3 * Math.sin((2 * Math.PI * lt) / 2.3) * up;
  // the print: the plate in its white border, shrunk and turned about the card's centre, on its shadow, dimmed (a
  // subject that fills most of its photo stands off a print shrunk further, so it reads as out of its place)
  const fills = (part.box[2] * part.box[3]) / (ps.m.w * ps.m.h), sP = 1 - (0.03 + 0.14 * clamp((fills - 0.3) / 0.3)) * up, aP = sign * 0.045 * up + sway, dP: P = [-sign * 6 * up, 4 * up];
  const card = quadAt(V, dP, sP, aP, c), pw = 12 * up, ex = pw / Math.hypot(...card.u), ey = pw / Math.hypot(...card.v);
  rectAt(r, out, { ...card, o: [card.o[0] + 4, card.o[1] + 16 * up] }, [-ex, -ey, 1 + ex, 1 + ey], { colour: [0, 0, 0], opacity: 0.55 * up, radius: 6, soft: 50 });
  rectAt(r, out, card, [-ex, -ey, 1 + ex, 1 + ey], { colour: [0.94, 0.93, 0.9], graded: true, opacity: op, radius: 4, grade: view.grade });
  const span: Span = [(V[0] - F[0]) / F[2], (V[1] - F[1]) / F[3], (V[0] + V[2] - F[0]) / F[2], (V[1] + V[3] - F[1]) / F[3]];
  paint(r, out, quadAt(F, dP, sP, aP, c), { mode: 0, tex: plate, span, feather: [0.5 / ps.m.w, 0.5 / ps.m.h], opacity: op, grade: view.grade });
  rectAt(r, out, card, [0, 0, 1, 1], { colour: [0, 0, 0], opacity: 0.3 * up * op });
  // the subject: risen 10% about its own centre and up away from its shadow, so the side of its hole it bares is the
  // side its shadow falls on. Where the frame cut it, it stays on the print's edge (a sticker peeling from there): it
  // rides the print and grows 10% about that edge, cut straight along it, its shadow falling away from it.
  const rect = homeRect(ps, part, view), hc: P = [rect[0] + rect[2] / 2, rect[1] + rect[3] / 2], sb = screenRect(ps.m, view, part.box);
  const onPrint = (p: P): P => { const x = (p[0] - c[0]) * sP, y = (p[1] - c[1]) * sP, cs = Math.cos(aP), sn = Math.sin(aP); return [c[0] + x * cs - y * sn + dP[0], c[1] + x * sn + y * cs + dP[1]]; };
  const mx = clamp(sb[0] + sb[2] / 2, V[0], V[0] + V[2]), my = clamp(sb[1] + sb[3] / 2, V[1], V[1] + V[3]), edges: P[] = [];
  if (sb[0] <= V[0] + 4) edges.push([V[0], my]);
  if (sb[1] <= V[1] + 4) edges.push([mx, V[1]]);
  if (sb[0] + sb[2] >= V[0] + V[2] - 4) edges.push([V[0] + V[2], my]);
  if (sb[1] + sb[3] >= V[1] + V[3] - 4) edges.push([mx, V[1] + V[3]]);
  const A: P | null = edges.length && edges.length < 4 ? [edges.reduce((a, e) => a + e[0], 0) / edges.length, edges.reduce((a, e) => a + e[1], 0) / edges.length] : null;
  // its pose `u` of the way up: the quad, and its shadow's offset
  // (risen and grown, its top stays under what it keeps clear of above it: the key words)
  const roof = Math.max(-Infinity, ...(o.avoid ?? []).filter((a) => a[1] + a[3] <= rect[1] + 1).map((a) => a[1] + a[3] + 8));
  const sink = Math.max(0, roof - (rect[1] - 0.05 * rect[3] - 63));
  const poseAt = (u: number): { q: Quad; off: P } => {
    // (a subject that fills its photo slides further off its place, so its socket shows beside it)
    if (!A) return { q: quadAt(rect, [-sign * (20 + 0.12 * rect[2] * clamp((fills - 0.3) / 0.3)) * u, (sink - 60) * u + bob], 1 + 0.1 * u, -sign * 0.05 * u, hc), off: [sign * 24 * u, 52 * u] };
    const A1 = onPrint(A), dx = hc[0] - A[0], dy = hc[1] - A[1], n = Math.hypot(dx, dy) || 1;
    return { q: quadAt(rect, [A1[0] - A[0], A1[1] - A[1]], sP * (1 + 0.1 * u), aP - sign * 0.04 * u, A), off: [(dx / n) * 36 * u, (dy / n) * 36 * u + 24 * u] };
  };
  const clip: Span = [(V[0] - rect[0]) / rect[2], (V[1] - rect[1]) / rect[3], (V[0] + V[2] - rect[0]) / rect[2], (V[1] + V[3] - rect[1]) / rect[3]];
  // (the socket it leaves in the print: its own shape, dark, where it stood; then its shadow, its one die-cut edge (a
  // hand's smooth cut, off the matte blurred a little), its pixels)
  const pose = poseAt(up);
  shapeShadow(r, out, part, quadAt(rect, dP, sP, aP, c), 0.42 * up, 3, [0, 0], clip);
  shapeShadow(r, out, part, pose.q, 0.62 * up, 16 + 26 * up, pose.off, clip);
  edgeOf(r, out, part, pose.q, 10 * Math.min(1, up * 3), { colour: [1, 1, 1], opacity: op, clip, grade: view.grade, lod: 1.8 });
  sprite(r, out, part, pose.q, view, { clip });
  const print = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([sx, sy]): P => [card.o[0] + card.u[0] * sx! + card.v[0] * sy!, card.o[1] + card.u[1] * sx! + card.v[1] * sy!]);
  // its marks, placed once (as at full height): the named point, the tag beside it on the print, its arrow
  const key = JSON.stringify([o.note, o.avoid, V.map(Math.round), Math.round((view.zoom ?? 1) * 100), seed]);
  let marks = peels.get(part)?.get(key);
  if (!marks) {
    marks = peelMarksPlan(ps, part, view, V, o, seed);
    if (!peels.has(part)) peels.set(part, new Map());
    peels.get(part)!.set(key, marks);
  }
  return { up, print, t0: at0! + dur, ...marks };
}

/** Where a peeled photo's marks go (screen px): off the subject (its alpha), inside the print, off the caption band and `avoid`. */
function peelMarksPlan(ps: Parts, part: Part, view: View, V: Rect, o: PeelOpts, seed: number): Omit<PeelPose, 'up' | 'print' | 't0'> {
  const tx = textures.get(part)!, rect = homeRect(ps, part, view);
  // (the subject at a screen point, its own alpha 0..255, its rise left out: the marks sit beside where it stands)
  const alphaAt = (x: number, y: number) => {
    const sx = Math.floor(((x - rect[0]) / rect[2]) * tx.w), sy = Math.floor(((y - rect[1]) / rect[3]) * tx.h);
    return sx < 0 || sy < 0 || sx >= tx.w || sy >= tx.h ? 0 : tx.alpha[sy * tx.w + sx]!;
  };
  // (how much of b, padded, lies on the subject: 0..1)
  const onSubject = (b: Rect, pad: number) => {
    let n = 0, on = 0;
    for (let y = b[1] - pad; y <= b[1] + b[3] + pad; y += 8) for (let x = b[0] - pad; x <= b[0] + b[2] + pad; x += 8) { n++; if (alphaAt(x, y) > 24) on++; }
    return n ? on / n : 0;
  };
  const keep = [[0, CAPTIONS.top, W, CAPTIONS.bottom - CAPTIONS.top] as Rect, ...(o.avoid ?? [])];
  const inPrint = (b: Rect, m: number) => b[0] >= V[0] + m && b[1] >= V[1] + m && b[0] + b[2] <= V[0] + V[2] - m && b[1] + b[3] <= V[1] + V[3] - m;
  // the named point: the top of the subject inside the print (the first row of it there, its middle): the note names the
  // subject itself, so its arrow always lands on what it names
  let ty = -1, xs: number[] = [];
  const y0 = clamp(Math.floor(((V[1] + 12 - rect[1]) / rect[3]) * tx.h), 0, tx.h - 1), x0 = clamp(Math.floor(((V[0] - rect[0]) / rect[2]) * tx.w), 0, tx.w - 1), x1 = clamp(Math.ceil(((V[0] + V[2] - rect[0]) / rect[2]) * tx.w), 1, tx.w);
  for (let y = y0; y < tx.h && ty < 0; y++) { xs = []; for (let x = x0; x < x1; x++) if (tx.alpha[y * tx.w + x]! > 128) xs.push(x); if (xs.length) ty = y; }
  const at: P = ty < 0 ? [rect[0] + rect[2] / 2, rect[1] + rect[3] / 2] : [rect[0] + ((xs[0]! + xs[xs.length - 1]!) / 2 / tx.w) * rect[2], rect[1] + (ty / tx.h) * rect[3]];
  let tag: PeelPose['tag'], arrow: PeelPose['arrow'];
  const frame: Rect = [24, 24, W - 48, READ_FOOT - 48], inFrame = (b: Rect) => b[0] >= frame[0] && b[1] >= frame[1] && b[0] + b[2] <= frame[0] + frame[2] && b[1] + b[3] <= frame[1] + frame[3];
  // (words keep left of the rail the app's buttons cover)
  const rail: Rect = [SAFE.right, 0, W - SAFE.right, H];
  const w = o.note ? tagW(o.note) : 0, h = TAG.h;
  // (rings round the point, anywhere in the frame: on the print beside the subject, else past the print on the ground,
  // over the subject only as far as it must (a sticker on it hides what the line names); below the point costs a little)
  const ring = (ds: number[], box: (x: number, y: number) => { b: Rect | null; words?: Rect }) => {
    let best: { x: number; y: number; cost: number } | null = null;
    for (const d of ds) for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2, x = at[0] + Math.cos(a) * d, y = at[1] + Math.sin(a) * d, { b, words } = box(x, y);
      if (!b || !inFrame(b) || (words && (!inFrame(words) || hits(words, rail) || keep.some((k) => hits(words, k)))) || (o.avoid ?? []).some((k) => hits(b, k))) continue;
      const cost = d + (Math.sin(a) > 0.3 ? 60 : 0) + (inPrint(b, 28) ? 0 : 90) + 1500 * onSubject(b, 14);
      if (!best || cost < best.cost) best = { x, y, cost };
    }
    return best;
  };
  if (o.note) {
    const near: Rect = [at[0] - 60, at[1] - 60, 120, 120];
    const pick = ring([150, 200, 260, 330, 420, 520, 640], (x, y) => { const b: Rect = [x - w / 2, y - h / 2, w, h]; return { b: hits(b, near) ? null : b, words: b }; });
    if (pick) {
      tag = { text: o.note, x: pick.x - w / 2, y: pick.y - h / 2, w, h };
      const tc: P = [clamp(at[0], tag.x, tag.x + tag.w), clamp(at[1], tag.y, tag.y + tag.h)], dx = at[0] - tc[0], dy = at[1] - tc[1], L = Math.hypot(dx, dy) || 1;
      if (L > 70) arrow = [[tc[0] + (dx / L) * 14, tc[1] + (dy / L) * 14], [at[0] - (dx / L) * 26, at[1] - (dy / L) * 26]];
    }
  }
  return { at, tag, arrow, seed };
}

/**
 * A peeled photo's marks (Canvas2D, after peelPhoto): the arrow drawn by hand from the tag to the point it
 * names, then the tag, as the subject is up; gone before it goes back down (a label never rides a move).
 */
export function peelMarks(c: CanvasRenderingContext2D, pose: PeelPose | null, t: number, o: { on?: Surface } = {}) {
  if (!pose || pose.up < 0.85) return;
  const k = clamp((pose.up - 0.85) / 0.15), lt = t - pose.t0;
  if (pose.arrow) {
    arrow(c, pose.arrow[0], pose.arrow[1], t, pose.t0 + 0.15, { on: o.on ?? 'ink', dur: 0.35, curve: 0.18, seed: (pose.seed % 997) + 1, alpha: k });
  }
  const g = pose.tag;
  if (g) drawTag(c, g.text, g.x, g.y, { alpha: k * clamp((lt - 0.35) / 0.15), on: o.on });
}

// ---------------------------------------------------------------- the proof on the source: one block floated, its words said

/** A line of type found in a picture's own pixels, and its words: source px. */
export interface InkLine { box: Rect; words: Rect[]; glyphs: [number, number][] }

/** A word the card's highlighter sweeps on its saying: the words as the block prints them, when they are said. */
export interface CardWord { text: string; at: number | undefined; box?: Rect | Rect[] }

export interface SourceCardOpts {
  /** The block that proves the claim: source px, or one of the capture's measured parts (pageBox), whose words it reads. */
  block: Rect | CaptureBox;
  /** When the block floats off the page (a word: the page reads whole before it, 0.8 s or more). */
  t0: number | undefined;
  /** The words swept by the highlighter on their saying (found in the block's own ink, or by `box`, source px). */
  words?: CardWord[];
  /** The block's words, in order (default its measured part's). */
  text?: string;
  /** Where the card lands (screen px; default the full width less 30 px a side in the upper half, at most 1.5x the source). */
  rect?: Rect;
  /** The card's width where it lands (screen px) when `rect` is not given: narrower than the default, never wider; the block's pixels scale with it, its lines do not rewrap. */
  width?: number;
  /** The push in over the hold (0.05-0.1; default 0.07). */
  push?: number;
  /** How much of its contrast the rest of the page keeps (default 0.35). */
  dim?: number;
  /** The float's length (s, default 0.5) and the push's after it (default 3). */
  dur?: number;
  hold?: number;
  /** The page behind (default: the page round the block, covering the frame). */
  page?: View;
  grade?: View['grade'];
}

/** A source card at t: how far it has floated (0..1), the card on screen, the views it was drawn with, and its words' rects. */
export interface SourceCard { k: number; card: Rect; view: View; page: View; marks: { rects: Rect[]; at: number | undefined }[]; mark: RGB }
