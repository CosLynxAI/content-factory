// A voice heard live: video-shotcraft's voice-waveform-live (demos/interaction/voice-waveform-live/VoiceWaveformLive.tsx
// and its fixtures demos/_fixtures/Look.tsx 'sand' and Polish.tsx EASE; Copyright 2026 Wei Yihao, Apache License 2.0,
// library/licences/Apache-2.0.txt), ported to Canvas2D value for value and set for a 9:16 frame: the afternoon 'sand'
// look (a warm cream stage under a key light, terracotta on ink), the words transcribed heavy as they are said (each
// rising out of a blur, terracotta for its first frames, then ink; the caret lit while the voice talks and blinking in
// a pause), the capsule under them (the mic whose rings breathe with the voice, 64 bars scrolling right to left, the
// speaking time, the send button), the warm light under the capsule following the voice; on the send the transcript
// shrinks up into a terracotta bubble with 'Sent to <app> · 0:03' under it and the capsule goes to rest. Our part: the
// answer that comes back in the source's own terms (replyWords, fitReply): the capsule wakes as the answer's voice and
// the answer is transcribed as the question was, in a model's bursts (code.ts tokenChunks, Remocn's cadence), its key
// facts staying terracotta, fitted to its room. Changes from the source: sizes for each frame, the hint and the bubble
// set in the frame's top half, the answer.
import { F, font } from '../type';
import { markCanvas, cssLinear } from '../legible';
import { clamp, lerp, hash, noise1, TAU } from '../util';
import { mix } from '../palette';
import { paintRamp } from './lightField';
import { logEnter } from '../motionlog';
import { FPS, W, H } from '../../format';
import { SHOT, rampAt } from './source';
import { tokenChunks } from './code';
import { icon } from './screens';
import type { AudioData } from '../audio';
import { GROUND } from '../gl';
import { castShadow } from './shadow';

type Rect = [number, number, number, number];
const FR = 1 / FPS;

/** The source's 'sand' look (Look.tsx LOOKS.sand). */
export const SAND = {
  bg: ['#efe6da', '#e8ddce', '#ddd0bd'], light: '#fff6e8', surface: '#fbf6ef', surface2: '#f1e9de', line: 'rgba(70,45,20,0.12)',
  ink: '#221a12', ink2: '#6d5d4c', ink3: '#a4927d', accent: '#c4552d', accent2: '#3d5a80', onAccent: '#fff8f0', shadow: '#3a2410',
} as const;
/** A colour's channels: '#RRGGBB', or the 'rgba()' a mix gives (so a mix can be mixed again). */
const hex = (h: string) => (h.startsWith('rgb') ? h.slice(h.indexOf('(') + 1).split(',').slice(0, 3).map((v) => parseFloat(v)) : [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))) as [number, number, number];
const alpha = (h: string, a: number) => `rgba(${hex(h).join(',')},${clamp(a)})`;
/** The source's bold system sans at weight 760, set in Anybody's 700. */
const SANS = (wt = 700) => F.grotesk(100, wt);
const rr = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number | number[]) => { c.beginPath(); c.roundRect(x, y, Math.max(0, w), Math.max(0, h), r); };
/** One mark the reader must read, its colour as drawn. */
const mark = (c: CanvasRenderingContext2D, text: string, box: [number, number, number, number], color: string, family: string, size?: number) =>
  markCanvas(c, { text, box, color: cssLinear(color) ?? [0, 0, 0], family, kind: 'label', size });

/** A spoken word: its text and when it is said (film s). */
export interface VoiceWord { w: string; start: number; end: number }

/** The talk envelope at s over word spans: up over 5 frames from a word's start, down over 7 after its end. */
export function talkAt(words: [number, number, number?][], s: number) {
  let e = 0;
  for (const [a, b, wt = 1] of words) e = Math.max(e, wt * Math.min(clamp((s - a) / (5 * FR)), 1 - clamp((s - b) / (7 * FR))));
  return e;
}

/**
 * The stage (Look.tsx Stage, sand, keyLight 0.3/0.0, fill 0.78/0.9, breathe 0.4): the cream gradient top to foot,
 * the warm key light from the top left, a cool fill at the foot, the vignette in the shadow's hue and a fine grain;
 * `glow` [x, y] the warm light pooled under the capsule, as bright as `level` (0..1).
 */
export function voiceStage(c: CanvasRenderingContext2D, t: number, o: { glow?: [number, number]; level?: number; glowIn?: number } = {}) {
  if (GROUND.none) return; // (a layer over other pictures: no ground under it, gl.ts GROUND)
  const [top, mid, foot] = SAND.bg, b = 1 + 0.4 * 0.12 * Math.sin((t * FPS) / 38);
  c.save();
  // (every large gradient here is the light field's Canvas2D form: mixed in oklch in float, dithered before its 8-bit
  // write, so the stage's long cream ramp never bands in the encode; a pool that breathes is drawn at its alpha)
  paintRamp(c, [0, 0, W, H], { stops: [[0, top], [0.52, mid], [1, foot]] });
  // (CSS's 'ellipse 58% 62% at x y': a radial gradient scaled to the frame's aspect)
  const pool = (cx: number, cy: number, rx: number, ry: number, color: string, a: number, stop = 0.7) => {
    c.save(); c.translate(cx, cy); c.scale(1, ry / rx); c.globalAlpha *= clamp(a);
    paintRamp(c, [-rx, -rx, rx * 2, rx * 2], { radial: [0, 0, rx], stops: [[0, alpha(color, 1)], [stop, alpha(color, 0)], [1, alpha(color, 0)]] });
    c.restore();
  };
  pool(0.3 * W, 0, 0.58 * W, 0.62 * H, SAND.light, Math.min(1, 0.9 * b));
  pool(0.78 * W, 0.9 * H, 0.5 * W, 0.46 * H, SAND.accent2, 0.1, 0.72);
  if (o.glow) pool(o.glow[0], o.glow[1], 0.5 * 1640 * 0.6, 0.46 * 420, '#e2885a', (0.08 + 0.22 * (o.level ?? 0)) * (o.glowIn ?? 1));
  // the vignette (strength 0.16, inner 0.42) in the shadow's hue
  paintRamp(c, [0, 0, W, H], { radial: [W / 2, H / 2, Math.hypot(W, H) / 2], stops: [[0.42, alpha(SAND.shadow, 0)], [1, alpha(SAND.shadow, 0.16)]] });
  // the grain (opacity 0.05): a seeded speckle that changes every frame
  const f = Math.floor(t * FPS);
  for (let i = 0; i < 2600; i++) {
    const x = hash(i, f, 1) * W, y = hash(i, f, 2) * H, d = hash(i, f, 3);
    c.fillStyle = d > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(40,24,10,0.05)';
    c.fillRect(x, y, 2, 2);
  }
  c.restore();
}

/**
 * A voice's live waveform in `rect`: `bars` (64; under 40 it reads as an equaliser) one a 1.6-frame sample, the newest
 * at the right, the history scrolling left. A bar is the voice at its own moment (the narration's `vocal` envelope, or
 * the quoted voice's word spans `words` [start, end]: talkAt) x a syllable's value noise x a centre weight sin^0.8 x a
 * seeded jitter keyed to the bar's own moment x `collapse` (the send takes it to 0.06); silence is a row of 6 px dots in
 * ink3. The bars terracotta in a vertical gradient (#e8956a at the ends), older fainter, the oldest fading into the
 * rect's left 14%, the newest glowing. `until` holds it. Wordless.
 */
export function voiceWave(c: CanvasRenderingContext2D, [x, y, w, h]: Rect, t: number, au: AudioData | null, o: { bars?: number; gap?: number; step?: number; words?: [number, number, number?][]; quiet?: number; until?: number; seed?: number; collapse?: number } = {}) {
  const n = Math.max(8, o.bars ?? 64), gap = Math.min(o.gap ?? 5, Math.max(0, w) / n / 2), step = o.step ?? 1.6 * FR, quiet = o.quiet ?? 6;
  if (n < 40) console.warn(`voiceWave: ${n} bars reads as an equaliser, not a voice: 64 (40-90)`);
  const seed = o.seed ?? 3, collapse = clamp(o.collapse ?? 1);
  const env = (s: number) => (o.words ? talkAt(o.words, s) : clamp(au?.env('vocal', s) ?? 0)) * (0.55 + 0.45 * (0.5 + 0.5 * noise1(s / (4.5 * FR) + 200, seed)));
  const tt = Math.min(t, o.until ?? Infinity), pitch = (w + gap) / n, bw = pitch - gap;
  const k0 = Math.floor(tt / step), frac = tt / step - k0;
  c.save();
  c.beginPath(); c.rect(x - 2, y - 2, w + 4, h + 4); c.clip();
  for (let i = -1; i < n; i++) {
    const kk = k0 - (n - 1 - i), bx = x + i * pitch - frac * pitch, u = clamp((bx + bw / 2 - x) / w);
    const weight = Math.pow(Math.sin(Math.PI * u), 0.8), e = env(kk * step);
    const jit = 0.35 + 0.65 * hash(kk, seed), bh = Math.max(quiet, h * e * weight * jit * collapse);
    const mask = clamp(u / 0.14), age = u;
    if (bh <= quiet + 1 || collapse < 0.25) {
      c.fillStyle = alpha(SAND.ink3, 0.55 * mask);
      c.beginPath(); c.arc(bx + bw / 2, y + h / 2, quiet / 2, 0, TAU); c.fill();
      continue;
    }
    const g = c.createLinearGradient(0, y + h / 2 - bh / 2, 0, y + h / 2 + bh / 2);
    g.addColorStop(0, alpha('#e8956a', (0.6 + 0.4 * age) * mask)); g.addColorStop(0.5, alpha(SAND.accent, (0.65 + 0.35 * age) * mask)); g.addColorStop(1, alpha('#e8956a', (0.6 + 0.4 * age) * mask));
    c.fillStyle = g;
    if (i === n - 1) { c.shadowColor = alpha(SAND.accent, 0.5 * clamp(bh / h)); c.shadowBlur = 14; }
    c.beginPath(); c.roundRect(bx, y + h / 2 - bh / 2, bw, bh, bw / 2); c.fill();
    c.shadowBlur = 0;
  }
  c.restore();
}

/** m:ss of `secs`, the source's way (0:0n, a beat late: the speaking time less 0.4 s). */
const mss = (secs: number) => { const s = Math.floor(Math.max(0, secs - 0.4)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/**
 * The capsule in `rect` (the source's 196 px tall; at least 760 px wide): the warm white pill (#fffcf7 to #f8f1e7, an
 * inset highlight, a hairline and two warm shadows), the terracotta mic (#d8673a to #b8481f) whose two rings breathe
 * out with the voice, the wave, the speaking time from `from`, the ink send button. It comes in over 14 frames
 * (1.04 -> 1, out of a 6 px blur). On `send` the button presses 1 -> 0.82 -> 1 over 9 frames, the wave collapses to
 * 0.06 over 12 (exit), the arrow flies off over 6 and a tick drops in over 8 (overshoot); 14 frames on, the capsule goes
 * to rest over 14 (swift: the mic to #d9cfc2, 24 px lower, 0.94). With a `reply` the capsule wakes again on its `at` over
 * 12 frames as the answer's voice: the disc terracotta with a speaker in it, the wave the reply's spans, its own time
 * running, the tick giving way to a stop square. Returns the voice's level now (0..1).
 */
export function voicePill(c: CanvasRenderingContext2D, [x, y, w, h]: Rect, t: number, o: { words: [number, number][]; from: number; send?: number; au?: AudioData | null; seed?: number; reply?: { at: number; words: [number, number, number?][] } }) {
  const send = o.send ?? Infinity, s = h / 196, inT = rampAt(t, o.from, 14 * FR, SHOT.snappy);
  if (!(inT > 0)) return 0;
  const wake = o.reply ? rampAt(t, o.reply.at, 12 * FR, SHOT.out) : 0;
  const idle = rampAt(t, send + 14 * FR, 14 * FR, SHOT.swift) * (1 - wake), collapse = wake > 0 ? lerp(0.06, 1, wake) : lerp(1, 0.06, rampAt(t, send, 12 * FR, SHOT.exit));
  const voice = wake > 0 ? o.reply!.words : o.words, now = wake > 0 ? talkAt(voice, t) : t >= send ? 0 : talkAt(o.words, t);
  logEnter('voice', 'build', o.from, o.from + 14 * FR, { via: 'voicePill' });
  c.save();
  const sc = lerp(1.04, 1, inT) * lerp(1, 0.94, idle);
  c.globalAlpha = inT;
  if (inT < 1) c.filter = `blur(${((1 - inT) * 6).toFixed(2)}px)`;
  c.translate(x + w / 2, y + h / 2 + 24 * s * idle); c.scale(sc, sc); c.translate(-w / 2, -h / 2);
  castShadow(c, () => { rr(c, 0, 0, w, h, h / 2); c.fill(); }, { height: 2.2 * s });
  const fill = c.createLinearGradient(0, 0, 0, h);
  fill.addColorStop(0, '#fffcf7'); fill.addColorStop(1, '#f8f1e7');
  rr(c, 0, 0, w, h, h / 2); c.fillStyle = fill; c.fill();
  c.strokeStyle = 'rgba(70,45,20,0.07)'; c.lineWidth = 1; c.stroke();
  c.save(); rr(c, 0, 0, w, h, h / 2); c.clip(); c.strokeStyle = '#ffffff'; c.lineWidth = 3 * s; rr(c, 0, 1.5 * s, w, h + 4, h / 2); c.stroke(); c.restore();
  // the mic: rings of the accent breathing out with the voice, the terracotta disc; grey at rest
  const pad = 38 * s, b = 120 * s, mx = pad + b / 2, my = h / 2;
  for (const k of [0, 1]) {
    c.fillStyle = alpha(SAND.accent, (0.14 - k * 0.06) * Math.min(1, now * 1.6));
    c.beginPath(); c.arc(mx, my, b / 2 + (8 + (14 + k * 14) * now) * s, 0, TAU); c.fill();
  }
  if (idle > 0) c.fillStyle = mix('#cc5a30', '#d9cfc2', idle);
  else { const mg = c.createLinearGradient(mx - b / 3, my - b / 2, mx + b / 3, my + b / 2); mg.addColorStop(0, '#d8673a'); mg.addColorStop(1, '#b8481f'); c.fillStyle = mg; }
  c.save(); c.shadowColor = alpha('#b8481f', 0.6 * (1 - idle)); c.shadowBlur = 20 * s; c.shadowOffsetY = 8 * s;
  c.beginPath(); c.arc(mx, my, b / 2, 0, TAU); c.fill(); c.restore();
  icon(c, wake > 0.5 ? 'volume-2' : 'mic', mx, my, 56 * s, { color: SAND.onAccent, width: 1.9 });
  // the send button: the ink disc, its arrow flying up on the send and a tick dropping in
  const press = t < send ? 1 : t < send + 3 * FR ? lerp(1, 0.82, (t - send) / (3 * FR)) : lerp(0.82, 1, clamp((t - send - 3 * FR) / (6 * FR)));
  const sx = w - pad - b / 2;
  c.save();
  c.translate(sx, my); c.scale(press, press);
  castShadow(c, () => { c.beginPath(); c.arc(0, 0, b / 2, 0, TAU); c.fill(); }, { height: 0.8 * s });
  c.save();
  const bg = c.createLinearGradient(0, -b / 2, 0, b / 2); bg.addColorStop(0, '#2c241b'); bg.addColorStop(1, '#191410');
  c.fillStyle = bg; c.beginPath(); c.arc(0, 0, b / 2, 0, TAU); c.fill(); c.restore();
  c.beginPath(); c.arc(0, 0, b / 2, 0, TAU); c.clip();
  const out = rampAt(t, send + FR, 6 * FR, SHOT.exit), tick = rampAt(t, send + 4 * FR, 8 * FR, SHOT.overshoot), k = (52 * s) / 24;
  c.strokeStyle = SAND.onAccent; c.lineWidth = 2.6 * k; c.lineCap = 'round'; c.lineJoin = 'round';
  if (out < 1) {
    c.save(); c.globalAlpha *= 1 - out; c.translate(0, -30 * s * out);
    c.beginPath(); c.moveTo(0, 8 * k); c.lineTo(0, -7 * k); c.moveTo(-6.5 * k, -0.5 * k); c.lineTo(0, -7 * k); c.lineTo(6.5 * k, -0.5 * k); c.stroke();
    c.restore();
  }
  if (tick > 0.001 && wake < 1) {
    c.save(); c.globalAlpha *= Math.min(1, tick * 1.4) * (1 - wake); c.translate(0, 16 * s * (1 - tick)); c.scale(0.7 + 0.3 * tick, 0.7 + 0.3 * tick);
    c.beginPath(); c.moveTo(-6.5 * k, 0.5 * k); c.lineTo(-2.3 * k, 4.7 * k); c.lineTo(6.5 * k, -4.2 * k); c.stroke();
    c.restore();
  }
  // (the answer speaking: a stop square, as a voice app's button is while it talks)
  if (wake > 0) { c.save(); c.globalAlpha *= wake; c.fillStyle = SAND.onAccent; rr(c, -7.5 * k * wake, -7.5 * k * wake, 15 * k * wake, 15 * k * wake, 2.5 * k); c.fill(); c.restore(); }
  c.restore();
  // the speaking time (32 px, 600, tabular), stopped on the send; the answer's own from its start
  const tx = sx - b / 2 - 30 * s;
  c.font = font(SANS(700), Math.round(32 * s)); c.textAlign = 'right'; c.textBaseline = 'middle'; c.fillStyle = SAND.ink2;
  c.fillText(wake > 0 ? mss(t - o.reply!.at + 0.4) : mss(Math.min(t, send) - o.from), tx, my + 1);
  // the wave between the mic and the time
  const wx = mx + b / 2 + 30 * s, wx1 = tx - 70 * s - 30 * s;
  voiceWave(c, [wx, my - 80 * s, Math.max(40, wx1 - wx), 160 * s], t, wake > 0 ? null : o.au ?? null, { words: voice, seed: o.seed, collapse, bars: 64, gap: Math.max(2, 4 * s) });
  c.restore();
  return now;
}

/** The capsule's label over it: the accent dot (its halo growing with the voice) and `text` (32 px, 600, ink2), in 6 frames after `from`, gone on the rest. */
export function listening(c: CanvasRenderingContext2D, x: number, y: number, t: number, text: string, o: { level: number; send?: number; size?: number; from: number }) {
  const a = rampAt(t, o.from + 6 * FR, 12 * FR, SHOT.out) * (1 - rampAt(t, (o.send ?? Infinity) + 14 * FR, 14 * FR, SHOT.swift));
  if (!(a > 0.001)) return;
  const size = o.size ?? 40, fam = SANS(700);
  c.save();
  c.globalAlpha = a; c.translate(0, (1 - a) * 10);
  c.fillStyle = alpha(SAND.accent, 0.18); c.beginPath(); c.arc(x + 8, y, 8 + 4 + 6 * o.level, 0, TAU); c.fill();
  c.fillStyle = SAND.accent; c.beginPath(); c.arc(x + 8, y, 8, 0, TAU); c.fill();
  c.font = font(fam, size); c.fillStyle = SAND.ink2; c.textAlign = 'left'; c.textBaseline = 'middle'; c.letterSpacing = `${(-0.01 * size).toFixed(1)}px`;
  c.fillText(text, x + 30, y + 1);
  if (a >= 1) mark(c, text, [x + 30, y - size * 0.4, x + 30 + c.measureText(text).width, y + size * 0.4], SAND.ink2, fam, size);
  c.letterSpacing = '0px';
  c.restore();
}

/** The transcript's face: the source's 92 px at 760, tracking -0.035 em, leading 1.08. */
const SPOKEN = () => SANS(700);

/** Where a transcript's words sit: lines of [word, x, y] from 0, 0 at `size`, wrapped at `maxW`. */
export function transcriptLayout(c: CanvasRenderingContext2D, words: string[], size: number, maxW: number, lead = 1.08) {
  c.font = font(SPOKEN(), size);
  c.letterSpacing = `${(-0.035 * size).toFixed(1)}px`;
  const space = size * 0.24, out: { w: string; x: number; y: number; width: number }[] = [];
  let x = 0, y = 0, widest = 0;
  for (const w of words) {
    const ww = c.measureText(w).width;
    if (x > 0 && x + ww > maxW) { x = 0; y += size * lead; }
    out.push({ w, x, y, width: ww });
    widest = Math.max(widest, x + ww);
    x += ww + space;
  }
  c.letterSpacing = '0px';
  return { words: out, w: widest, h: y + size * lead, lines: Math.round(y / (size * lead)) + 1 };
}

/** The largest size from `max` down to `min` that sets `words` in `lines` lines of `maxW`, no word wider than `maxW`. */
export function fitTranscript(c: CanvasRenderingContext2D, words: string[], maxW: number, lines: number, max = 110, min = 64) {
  let s = max, L = transcriptLayout(c, words, s, maxW);
  while (s > min && (L.lines > lines || L.w > maxW)) L = transcriptLayout(c, words, (s -= 2), maxW);
  // (one word wider than the column still runs past it at the smallest size: named, not hidden)
  if (L.w > maxW) console.warn(`voice: the word '${L.words.reduce((a, b) => (b.width > a.width ? b : a)).w}' is wider than the ${Math.round(maxW)} px column even at ${s} px: it runs past the column`);
  return s;
}

/**
 * The words as they are transcribed, their block centred on `cx` with its middle at `cy` (`size` px, wrapped at
 * `maxW`): each rising out of a 10 px blur and 0.22 em over 8 frames (snappy), terracotta for 3 frames then sinking to
 * ink over 6; the caret (6 px, 0.8 em, the accent) after the newest, lit while the voice talks and blinking every 8
 * frames in a pause, gone on the send; before the first word the `hint` in ink3 at 55%, gone over 4 frames from it. From
 * `send` the block moves over 22 frames (swift) to its middle at `bubble` [cx, cy] and shrinks to `shrink` (the source's
 * 0.72; less for a long question, so the answer keeps its room) inside the
 * terracotta bubble (radius 64 -> its tail corner 18, padded 64 x 44), which fills over 10 frames from send + 6 frames
 * as the ink turns to #fff8f0. `accent` marks the words that stay terracotta (an answer's key facts); `caret` when the
 * caret goes (default the send). Returns the box it covers now.
 */
export function transcript(c: CanvasRenderingContext2D, words: VoiceWord[], [cx, cy, maxW]: [number, number, number], t: number, o: { size: number; send?: number; bubble?: [number, number]; shrink?: number; hint?: string; accent?: boolean[]; caret?: number }): Rect {
  const send = o.send ?? Infinity, L = transcriptLayout(c, words.map((w) => w.w), o.size, maxW), fam = SPOKEN();
  const toB = rampAt(t, send + 2 * FR, 22 * FR, SHOT.swift), fill = rampAt(t, send + 6 * FR, 10 * FR, SHOT.out), sc = lerp(1, o.shrink ?? 0.72, toB);
  const [bx, by] = o.bubble ?? [cx, cy], mx = lerp(cx, bx, toB), my = lerp(cy, by, toB);
  const first = words[0]?.start ?? Infinity;
  c.save();
  c.letterSpacing = `${(-0.035 * o.size).toFixed(1)}px`;
  if (o.hint && t < first + 4 * FR) {
    const a = rampAt(t, first - 0.6, 10 * FR, SHOT.out) * (1 - clamp((t - first) / (4 * FR)));
    c.save(); c.globalAlpha = 0.55 * a; c.font = font(fam, o.size); c.fillStyle = SAND.ink3; c.textAlign = 'center'; c.textBaseline = 'middle';
    if (a < 1) c.filter = `blur(${((1 - a) * 6).toFixed(2)}px)`;
    c.fillText(o.hint, cx, cy); c.restore();
  }
  c.translate(mx, my); c.scale(sc, sc); c.translate(-L.w / 2, -L.h / 2);
  if (fill > 0) {
    c.save();
    c.globalAlpha *= fill;
    castShadow(c, () => { rr(c, -64, -44, L.w + 128, L.h + 88, [64, 64, lerp(64, 18, fill), 64]); c.fill(); }, { height: 2.6 });
    c.globalAlpha /= fill;
    rr(c, -64, -44, L.w + 128, L.h + 88, [64, 64, lerp(64, 18, fill), 64]);
    c.fillStyle = alpha(SAND.accent, fill); c.fill();
    c.restore();
  }
  c.font = font(fam, o.size); c.textBaseline = 'top'; c.textAlign = 'left';
  let last: { x: number; y: number; width: number; at: number } | null = null;
  L.words.forEach((p, i) => {
    const at = words[i]!.start, k = rampAt(t, at, 8 * FR, SHOT.snappy);
    if (!(k > 0)) return;
    const fresh = o.accent?.[i] ? 1 : 1 - rampAt(t, at + 3 * FR, 6 * FR, (u) => u), color = fill > 0 ? mix(SAND.ink, SAND.onAccent, fill) : mix(SAND.ink, SAND.accent, fresh);
    c.save();
    c.globalAlpha = k;
    if (k < 1) c.filter = `blur(${((1 - k) * 10).toFixed(2)}px)`;
    c.fillStyle = color;
    c.fillText(p.w, p.x, p.y + (1 - k) * 0.22 * o.size);
    c.restore();
    if (k >= 1 && (fresh <= 0 || o.accent?.[i]) && toB <= 0) mark(c, p.w, [p.x, p.y + o.size * 0.18, p.x + p.width, p.y + o.size * 0.95], color, fam, o.size);
    last = { x: p.x, y: p.y, width: p.width, at };
  });
  const lw = last as { x: number; y: number; width: number; at: number } | null;
  if (lw && t < (o.caret ?? send)) {
    const talking = talkAt(words.map((w) => [w.start, w.end]), t) > 0.05;
    if (talking || Math.floor((t - lw.at) / (8 * FR)) % 2 === 0) { c.fillStyle = SAND.accent; rr(c, lw.x + lw.width + o.size * 0.06, lw.y + o.size * 0.14, 6, o.size * 0.8, 3); c.fill(); }
  }
  c.restore();
  const pw = fill > 0 ? 64 : 0, ph = fill > 0 ? 44 : 0;
  return [mx - (L.w / 2 + pw) * sc, my - (L.h / 2 + ph) * sc, (L.w + 2 * pw) * sc, (L.h + 2 * ph) * sc];
}

/** The line under the sent bubble: the accent's tick and 'Sent to <app> · 0:03' (40 px, 550, ink2), rising 16 px over 12 frames from send + 14 frames. */
export function sentLine(c: CanvasRenderingContext2D, cx: number, y: number, t: number, o: { send: number; app: string; secs: number; size?: number }) {
  const a = rampAt(t, o.send + 14 * FR, 12 * FR, SHOT.out);
  if (!(a > 0)) return;
  const size = o.size ?? 40, fam = SANS(500), text = `Sent to ${o.app} · ${mss(o.secs)}`;
  c.save();
  c.globalAlpha = a; c.font = font(fam, size); c.textBaseline = 'middle'; c.textAlign = 'left';
  const tw = c.measureText(text).width, tick = size * 0.9, x0 = cx - (tw + tick + 12) / 2, yy = y + (1 - a) * 16;
  c.strokeStyle = SAND.accent; c.lineWidth = 3.4; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(x0 + tick * 0.12, yy); c.lineTo(x0 + tick * 0.42, yy + tick * 0.28); c.lineTo(x0 + tick * 0.9, yy - tick * 0.3); c.stroke();
  c.fillStyle = SAND.ink2; c.fillText(text, x0 + tick + 12, yy + 1);
  if (a >= 1) mark(c, text, [x0 + tick + 12, yy - size * 0.4, x0 + tick + 12 + tw, yy + size * 0.4], SAND.ink2, fam, size);
  c.restore();
}

/** An answer's sentences: whole ones, their `**...**` marks kept with them. */
const sentencesOf = (src: string) => src.match(/[^.!?]+[.!?]+["”’)*]*\s*|[^.!?]+$/g) ?? [src];

/**
 * The answer set as the question is, as large as fits `maxW` x `room` (`max` down to `min` px): the most of its whole
 * sentences, from the first, that fit at `min` or over, never a cut line. Returns the kept answer (its marks kept) and its size.
 */
export function fitReply(c: CanvasRenderingContext2D, answer: string, maxW: number, room: number, max: number, min: number) {
  const all = sentencesOf(answer.trim());
  for (let n = all.length; n >= 1; n--) {
    const text = all.slice(0, n).join('').trim(), list = richText(text).text.split(/\s+/).filter(Boolean);
    for (let size = max; size >= min; size -= 2) if (transcriptLayout(c, list, size, maxW).h <= room) return { text, size };
  }
  return { text: all[0]!.trim(), size: min };
}

/** Text with its key facts marked: the plain text and, a character each, 1 where it is bold. */
interface Rich { text: string; bold: Uint8Array }
/** `src` with its `**...**` marks taken out, the characters between them bold. */
function richText(src: string): Rich {
  let text = '', on = false;
  const b: number[] = [];
  for (let i = 0; i < src.length; i++) {
    if (src[i] === '*' && src[i + 1] === '*') { on = !on; i++; continue; }
    text += src[i]; b.push(on ? 1 : 0);
  }
  return { text, bold: Uint8Array.from(b) };
}
/** `chunks` slowed to land their last at `until` when they would land sooner (the gaps kept in proportion); else as they are. */
function stretchChunks(chunks: { at: number; end: number }[], until: number | undefined) {
  const t0 = chunks[0]?.at, t1 = chunks[chunks.length - 1]?.at;
  if (until !== undefined && t1 !== undefined && t1 > until + 0.05) console.warn(`voice: the last answer is still streaming at ${t1.toFixed(2)} s, ${(t1 - until).toFixed(2)} s after the ${until.toFixed(2)} s it should end by: its word anchor or the messages before it leave it too little time`);
  if (until === undefined || t0 === undefined || t1 === undefined || t1 >= until || t1 <= t0) return chunks;
  const k = (until - t0) / (t1 - t0);
  return chunks.map((q) => ({ at: t0 + (q.at - t0) * k, end: q.end }));
}

/**
 * The answer spoken back: its words as they land in a model's bursts from `at` (tokenChunks, Remocn's cadence; slowed to
 * land its last on `until`, so it is still arriving when the shot is seen, or sped up to it), whether each is a key fact
 * (`**...**`: it stays terracotta), and its bursts as spans for its voice's wave, a key fact's louder.
 */
export function replyWords(answer: string, at: number, o: { until?: number; seed?: number } = {}) {
  const r = richText(answer);
  let chunks = stretchChunks(tokenChunks(r.text, at, { seed: o.seed ?? 5 }), o.until);
  const c0 = chunks[0]?.at, c1 = chunks[chunks.length - 1]?.at;
  if (o.until !== undefined && c0 !== undefined && c1 !== undefined && c1 > o.until && o.until > c0) chunks = chunks.map((q) => ({ at: c0 + ((q.at - c0) * (o.until! - c0)) / (c1 - c0), end: q.end }));
  const words: VoiceWord[] = [], accent: boolean[] = [];
  for (const m of r.text.matchAll(/\S+/g)) {
    const e = m.index! + m[0].length, q = chunks.find((x) => x.end >= e) ?? chunks[chunks.length - 1]!;
    words.push({ w: m[0], start: q.at, end: q.at + 6 * FR });
    accent.push(r.bold.subarray(m.index!, e).includes(1));
  }
  const spans = chunks.map((q, i): [number, number, number] => [q.at, Math.max(q.at + 7 * FR, (chunks[i + 1]?.at ?? q.at) - 2 * FR), r.bold.subarray(i ? chunks[i - 1]!.end : 0, q.end).includes(1) ? 1 : 0.62]);
  return { words, accent, spans };
}
