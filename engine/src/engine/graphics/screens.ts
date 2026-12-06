// The screens a story happens on, drawn in code the way a 2025 product draws them (ENGINE.md section 6, Screens), for
// a line no capture can show (a scam's steps, a payment, an old tool taken apart, a prompt doing the job), and the
// real capture placed in space (tiltedCapture). Its look is the product's (UiOpts.theme):
// - 'light' (the default): a light product UI, white cards on #F5F5F7 with true spacing, hairline borders and one soft shadow;
// - 'dark': a dark product UI, opaque surfaces with hairline borders (never glass: a panel blurs what is under it only
//   when it is real glass over real material, `blur`);
// - the product's own tokens (UiTokens), sampled from its capture where there is one.
// Every move is an object's state on its spoken word, never a slide: the old tool taken apart one part a word
// (toolPanel's parts falling out, strikeList's strike drawn in 3 frames), the prompt typed at 26 characters a second
// and sent (promptBar, its answer streaming in a model's bursts), the jobs ticked (checklist), a named tool landing as
// a chip within 150 ms of its word (toolChip, chipRow), proof in a thin frame whose outline lands 2 frames before it
// (proofFrame). The app painters (statusBar ... tickerTape)
// draw into any rect sized in the UI's points (`pt`: px a point, uiPt), each state a pure function of t on its word,
// and return their parts' rects in the coordinates they were given (for circle(), label(), a tap, a Cam2D dive).
// A neutral UI: no company's name, mark or colours; the film's accent is only what acts. A redrawn screen is never
// passed off as a capture: the real one is the source kit's (graphics/source.ts), set in space here (tiltedCapture).
//
//   backdrop(c, { theme: 'dark' });                                          // the ground
//   eyebrow(c, 'The old way', GRID.left, 300, t, s + 0.15);
//   toolPanel(c, [90, 820, 900, 420], { title: 'Edit · Timeline', at: said('is'), lanes }, tf);   // parts fall out on `gone`
//   strikeList(c, [90, 470], [{ text: 'Timelines', at: said('timelines'), struck: said('keyframes') }], tf);
//   promptBar(c, [90, 860, 900, 120], { text: 'Make it cinematic.', at: said('say'), answer, answerAt: said('cut') }, tf);
//   chipRow(c, 540, 900, [{ icon: 'cpu', label: 'Engine', at: said('engine') }], tf);
//   proofFrame(c, [90, 600, 900, 560], { label: 'The company', at: said('company') }, tf, (r) => drawPhoto(r));
//   tiltedCapture(c, mediaCanvas(page), { at: [540, 760], width: 900, tilt: [14, -18], t0: said('using'), type, click }, tf);
//   lightLeak(c, tf, said('now'));                                           // last, over everything
import { F, font } from '../type';
import { markCanvas, setMarking } from '../legible';
import { rgba } from '../palette';
import { paintRamp } from './lightField';
import { castShadow } from './shadow';
import { clamp, lerp, EASE, DUR, spring, TAU } from '../util';
import { logEnter } from '../motionlog';
import { FPS, W, H } from '../../format';
import { typeColor } from './swatch';
import { type IconName } from './lucide';
import { drawIcon } from './icons';
import { GROUND } from '../gl';

export type { IconName };
type Rect = [number, number, number, number];
type P = [number, number];

/**
 * A product's own UI tokens, from its capture (its page's CSS, the colours under its boxes): any left out are the
 * 'light' theme's, or the 'dark' one's with `dark`. bg the screen's ground; card a surface; bar a top or tab bar;
 * label, second, third the type from strongest to faintest; sep a divider; fill a field or a pressed row; glass a
 * floating sheet or a toast; dim the veil under a dialog; tint and onTint a filled button and its label; border a
 * surface's hairline; meta small print; dark whether the UI is dark (the accent's type and the shadows follow it).
 */
export type UiTokens = Partial<Theme> & { dark: boolean };
/** A UI's look: 'light' (the default: a light product UI), 'dark' (a dark product UI, opaque) or the product's own tokens. */
export type UiTheme = 'light' | 'dark' | UiTokens;
export interface UiOpts {
  theme?: UiTheme;
  /** Screen px per UI point (default uiPt(rect)). */
  pt?: number;
}

export interface Theme { bg: string; card: string; bar: string; label: string; second: string; third: string; sep: string; fill: string; glass: string; dim: string; tint: string; onTint: string; border: string; meta: string; dark: boolean }
// (neutral greys, no maker's tint: the one colour on a screen is the film's accent, on what acts)
const THEME: Record<'light' | 'dark', Theme> = {
  dark: { bg: '#121214', card: '#1E1E21', bar: '#252528', label: '#F2F2F2', second: '#9A9A9E', third: '#58585C', sep: 'rgba(255,255,255,0.08)', fill: 'rgba(255,255,255,0.06)', glass: '#26262A', dim: 'rgba(0,0,0,0.55)', tint: '#F2F2F2', onTint: '#0E0E11', border: 'rgba(255,255,255,0.07)', meta: 'rgba(170,170,176,0.7)', dark: true },
  light: { bg: '#F5F5F7', card: '#FFFFFF', bar: 'rgba(255,255,255,0.86)', label: '#111114', second: '#6E6E73', third: '#C7C7CC', sep: 'rgba(17,17,20,0.08)', fill: '#F0F0F3', glass: 'rgba(255,255,255,0.84)', dim: 'rgba(20,20,24,0.32)', tint: '#111114', onTint: '#FFFFFF', border: 'rgba(17,17,20,0.08)', meta: 'rgba(60,60,67,0.6)', dark: false },
};
const themeOf = (o: UiOpts): Theme => (typeof o.theme === 'object' && o.theme ? { ...THEME[o.theme.dark ? 'dark' : 'light'], ...o.theme } : THEME[o.theme ?? 'light']);
/** The accent as type on this UI: its dark on a light screen (a bright accent on white cannot be read), itself on a dark one. */
const accType = (th: Theme) => rgba(th.dark ? 'signal' : 'blood', 1);

/** Px per UI point for a screen rect: a portrait screen is 390 pt wide (a phone's), a landscape one 480 pt tall. */
export function uiPt([, , w, h]: Rect) {
  return w <= h ? w / 390 : h / 480;
}

// ---- the grid and the panels ----

/**
 * The ground a screen stands on: the theme's bg; with `photo` (an upright canvas or image: mediaCanvas) the photo
 * covering the frame, graded down to `dim` (default 0.36) and blurred `blur` px on a dark UI, washed to 0.12 on a light
 * one. `glow` (a point) lays a soft light there, only where the scene has a light source.
 */
export function backdrop(c: CanvasRenderingContext2D, o: { theme?: UiTheme; photo?: CanvasImageSource & { width: number; height: number }; dim?: number; blur?: number; glow?: P } = {}) {
  if (GROUND.none) return; // (a layer over other pictures: no ground under it, gl.ts GROUND)
  const th = themeOf(o);
  c.save();
  c.fillStyle = th.bg; c.fillRect(0, 0, W, H);
  if (o.photo && o.photo.width > 0) {
    const s = Math.max(W / o.photo.width, H / o.photo.height), pw = o.photo.width * s, ph = o.photo.height * s;
    c.filter = `${th.dark ? `brightness(${o.dim ?? 0.36}) saturate(0.85)` : 'brightness(1.1) saturate(0.6)'}${o.blur ? ` blur(${o.blur}px)` : ''}`;
    c.globalAlpha = th.dark ? 1 : 0.12;
    c.drawImage(o.photo, (W - pw) / 2, (H - ph) / 2, pw, ph);
    c.filter = 'none'; c.globalAlpha = 1;
  }
  if (o.glow) {
    // (the light field's Canvas2D form: a frame-wide glow dithered before its 8-bit write, so it never bands)
    const [gx, gy] = o.glow;
    paintRamp(c, [0, 0, W, H], { radial: [gx, gy, W * 0.75], stops: [[0, th.dark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.9)'], [1, 'rgba(255,255,255,0)']] });
  }
  c.restore();
}

/**
 * A UI surface in `rect`: an opaque card in the theme's colours (or `fill`) with its hairline border, and on the light
 * theme (or with `shadow`) one soft shadow. With `blur` it is real glass over real material (an agent's window over its
 * own capture): what the layer already holds under it, blurred `blur` px, a translucent fill and a sheen down its top.
 * Draw it after what it sits over (backdrop, a photo, a capture) and before what sits on it.
 */
export function panel(c: CanvasRenderingContext2D, [x, y, w, h]: Rect, o: { theme?: UiTheme; radius?: number; blur?: number; fill?: string; shadow?: boolean } = {}) {
  if (!(w > 0 && h > 0)) return;
  const th = themeOf(o), r = o.radius ?? 24, blur = o.blur ?? 0;
  c.save();
  if (!th.dark || o.shadow) {
    castShadow(c, () => { rr(c, x, y, w, h, r); c.fill(); }, th.dark ? { height: 2 } : { height: 0.6, contact: 0.6 });
    c.save();
    rr(c, x, y, w, h, r); c.fillStyle = th.dark ? 'rgba(0,0,0,0.3)' : 'rgba(255,255,255,1)'; c.fill();
    c.restore();
  }
  rr(c, x, y, w, h, r); c.clip();
  // the backdrop: the layer's own pixels under the panel, blurred (in device px; the clip holds)
  const m = c.getTransform(), k = Math.hypot(m.a, m.b) || 1;
  const xs = [x, x + w].flatMap((px) => [y, y + h].map((py) => m.a * px + m.c * py + m.e)), ys = [x, x + w].flatMap((px) => [y, y + h].map((py) => m.b * px + m.d * py + m.f));
  const cw = c.canvas.width, ch = c.canvas.height, pad = blur * k * 2;
  const bx = Math.max(0, Math.floor(Math.min(...xs) - pad)), by = Math.max(0, Math.floor(Math.min(...ys) - pad));
  const bw = Math.min(cw, Math.ceil(Math.max(...xs) + pad)) - bx, bh = Math.min(ch, Math.ceil(Math.max(...ys) + pad)) - by;
  if (bw > 0 && bh > 0 && blur > 0) {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.filter = `blur(${(blur * k).toFixed(1)}px)`;
    c.drawImage(c.canvas, bx, by, bw, bh, bx, by, bw, bh);
    c.filter = 'none';
    c.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
  }
  c.fillStyle = o.fill ?? (blur > 0 ? th.glass : th.card); c.fillRect(x, y, w, h);
  if (blur > 0) {
    const sheen = c.createLinearGradient(0, y, 0, y + Math.min(h, 260));
    sheen.addColorStop(0, th.dark ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.6)'); sheen.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = sheen; c.fillRect(x, y, w, Math.min(h, 260));
  }
  c.restore();
  c.save();
  rr(c, x + 0.75, y + 0.75, w - 1.5, h - 1.5, Math.max(0, r - 0.75)); c.strokeStyle = th.border; c.lineWidth = 1.5; c.stroke();
  c.restore();
}

/** A card a painter draws on, in the UI's own colours. */
function card(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, th: Theme) {
  panel(c, [x, y, w, h], { theme: th, radius: r });
}

// ---- the old tool, taken apart ----

/** A part on a toolPanel lane: its span across the lane (0..1), what it is and when it falls out (a struck word's time). */
export interface ToolPart { from: number; to: number; tone?: 'accent' | 'plain' | 'muted' | 'wave' | 'keys'; label?: string; gone?: number }
/** A lane of a toolPanel: its mono label (V1, A1, 'Q3') and its parts. */
export interface ToolLane { label: string; parts: ToolPart[]; gone?: number }

/** An item of a strikeList: its word, when it is said, when it is struck. */
export interface StrikeItem { text: string; at: number | undefined; struck?: number }

// ---- the new way: the prompt, the work, the jobs ticked ----

/** A job on a checklist: its label, when its chip lands (its word) and when it is ticked (default 0.3 s later). */
export interface CheckItem { label: string; at: number | undefined; tick?: number }

// ---- the tool chip and the proof frame (any kit's) ----

/** A tool or a feature named on its word: its Lucide icon (or none), a 2-4 word label, the said() time it lands. */
export interface Chip { icon?: IconName; label: string; at: number | undefined }

// ---- drawing helpers ----

const UI = (weight: number) => F.sans(100, weight);
function say(c: CanvasRenderingContext2D, s: string, x: number, y: number, px: number, weight: number, color: string, align: CanvasTextAlign = 'left', base: CanvasTextBaseline = 'alphabetic', family?: string) {
  c.font = font(family ?? UI(weight), px); c.fillStyle = color; c.textAlign = align; c.textBaseline = base;
  c.fillText(s, x, y);
}
function widthOf(c: CanvasRenderingContext2D, s: string, px: number, weight: number, family?: string) {
  c.font = font(family ?? UI(weight), px);
  return c.measureText(s).width;
}
function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath(); c.roundRect(x, y, Math.max(0, w), Math.max(0, h), Math.max(0, Math.min(r, w / 2, h / 2)));
}
/** Marks a string the viewer must read (a key word: its contrast and reading time are measured), by its box here. */
function mark(c: CanvasRenderingContext2D, text: string, box: [number, number, number, number], color: string, family: string) {
  const size = Number(/([\d.]+)px/.exec(c.font)?.[1] ?? 0);
  markCanvas(c, { text, box, color: typeColor(undefined, color), family, kind: 'label', size });
}
/**
 * Draws a screen while something covers it (a prompt's card, a banner over its address bar): its type is not marked
 * as read meanwhile (the legibility check would measure it against the card over it). Returns what `draw` returns.
 */
export function covered<T>(on: boolean, draw: () => T): T {
  if (!on) return draw();
  const was = setMarking(false);
  try { return draw(); } finally { setMarking(was); }
}

/** True for the two frames a control is pressed in (scale it 0.96-0.97 then). */
const pressedNow = (t: number, t0: number | undefined) => t0 !== undefined && t >= t0 && t < t0 + 2 / FPS;

/**
 * An icon centred on (x, y), `size` px, from the first source that has it (graphics/icons.ts): the brand's own glyph for the name, else the
 * film's set (useIcons: Lucide or Phosphor at the weight its type asks), else Lucide stroked at `width` on its 24-unit grid (default 2).
 * A name no source has (a params typo) draws 'circle-question-mark'.
 */
export function icon(c: CanvasRenderingContext2D, name: IconName, x: number, y: number, size: number, o: { color?: string; width?: number } = {}) {
  drawIcon(c, name, x, y, size, o);
}

/** An app's icon: a rounded square of `tint` (a soft fall down it) with its glyph in white. */
function appIcon(c: CanvasRenderingContext2D, x: number, y: number, s: number, name: IconName, tint = '#3A3A40') {
  const g = c.createLinearGradient(x, y, x, y + s);
  g.addColorStop(0, tint); g.addColorStop(1, darker(tint, 0.24));
  rr(c, x, y, s, s, s * 0.235); c.fillStyle = g; c.fill();
  icon(c, name, x + s / 2, y + s / 2, s * 0.56, { color: '#FFFFFF', width: 2.1 });
}

/** A '#RRGGBB' colour `k` of the way to black. */
function darker(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16), f = (v: number) => Math.round(v * (1 - k));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/** The home bar a full screen ends on (134 x 5 pt, 8 pt up from its foot). */
function homeBar(c: CanvasRenderingContext2D, [x, y, w, h]: Rect, k: number, color: string) {
  rr(c, x + w / 2 - 67 * k, y + h - 13 * k, 134 * k, 5 * k, 2.5 * k); c.fillStyle = color; c.fill();
}

interface Word { s: string; x: number; line: number; w: number; code: boolean }
/**
 * Words wrapped to `maxW` at `px` (weight 500; `code`, kept whole wherever it falls, at 700): each word's x and line.
 * Punctuation set against the code stays against it.
 */
export function wrap(c: CanvasRenderingContext2D, text: string, maxW: number, px: number, code?: string, weight = 500): { words: Word[]; lines: number; widths: number[] } {
  const i = code ? text.indexOf(code) : -1;
  const parts: [string, boolean][] = i < 0 ? [[text, false]] : [[text.slice(0, i), false], [code!, true], [text.slice(i + code!.length), false]];
  const toks: { s: string; code: boolean; glue: boolean }[] = [];
  let prev = '';
  for (const [s, isCode] of parts) {
    if (isCode) toks.push({ s, code: true, glue: prev !== '' && !/\s$/.test(prev) });
    else s.split(/\s+/).forEach((p, j) => { if (p) toks.push({ s: p, code: false, glue: j === 0 && toks.length > 0 && !/^\s/.test(s) }); });
    prev = s;
  }
  const space = widthOf(c, ' ', px, weight), words: Word[] = [], widths: number[] = [];
  let x = 0, line = 0;
  for (const tk of toks) {
    const chunks: string[] = [];
    let chunk = '';
    for (const ch of Array.from(tk.s)) { if (chunk && widthOf(c, chunk + ch, px, tk.code ? 700 : weight) > maxW) { chunks.push(chunk); chunk = ''; } chunk += ch; }
    if (chunk) chunks.push(chunk);
    chunks.forEach((s, i) => {
      const w = widthOf(c, s, px, tk.code ? 700 : weight);
      if (i > 0) { widths[line] = x; line++; x = 0; }
      else if (!tk.glue && x > 0) {
        if (x + space + w > maxW) { widths[line] = x; line++; x = 0; }
        else x += space;
      }
      words.push({ s, x, line, w, code: tk.code });
      x += w;
    });
  }
  widths[line] = x;
  return { words, lines: line + 1, widths };
}

// ---- the frame of a screen ----

/**
 * The status bar across a screen's top (54 pt): the time in its left ear (null: none, as a lock screen has), the
 * signal's bars (`bars` of 4 lit), the wireless fan and the battery (`level` 0..1, 0.8 by default; in the accent at 20%
 * and under). Draws no ground. Returns the screen under it.
 */
export function statusBar(c: CanvasRenderingContext2D, rect: Rect, o: UiOpts & { time?: string | null; level?: number; bars?: number } = {}): Rect {
  const [x, y, w, h] = rect, k = o.pt ?? uiPt(rect), th = themeOf(o), ink = th.label, cy = y + 30 * k;
  c.save();
  if (o.time !== null) say(c, o.time ?? '9:41', x + 58 * k, cy + 0.5 * k, 17 * k, 700, ink, 'center', 'middle');
  // the battery, its right edge 24 pt in: a rim, the charge, the nub
  const lv = clamp(o.level ?? 0.8), bx = x + w - 24 * k - 27 * k;
  rr(c, bx, cy - 6.5 * k, 25 * k, 13 * k, 4.2 * k); c.strokeStyle = th.dark ? 'rgba(255,255,255,0.42)' : 'rgba(0,0,0,0.38)'; c.lineWidth = 1.1 * k; c.stroke();
  rr(c, bx + 2.2 * k, cy - 4.3 * k, 20.6 * k * lv, 8.6 * k, 2.4 * k); c.fillStyle = lv <= 0.2 ? rgba('signal', 1) : ink; c.fill();
  rr(c, bx + 26.3 * k, cy - 2.3 * k, 1.7 * k, 4.6 * k, 0.9 * k); c.fillStyle = th.dark ? 'rgba(255,255,255,0.42)' : 'rgba(0,0,0,0.38)'; c.fill();
  // the wireless fan: a filled wedge and two bands round its point
  const wx = bx - 16 * k, wy = cy + 5.6 * k, a0 = -Math.PI * 0.75, a1 = -Math.PI * 0.25;
  c.fillStyle = ink; c.strokeStyle = ink; c.lineCap = 'butt';
  c.beginPath(); c.moveTo(wx, wy); c.arc(wx, wy, 4.3 * k, a0, a1); c.closePath(); c.fill();
  c.lineWidth = 2.5 * k;
  for (const r of [7.6, 11.6]) { c.beginPath(); c.arc(wx, wy, r * k, a0, a1); c.stroke(); }
  // the signal: four bars rising, those beyond `bars` unlit
  const n = o.bars ?? 4, sx = wx - 13 * k - 18 * k;
  [4.6, 7, 9.4, 11.8].forEach((bh, i) => { rr(c, sx + i * 4.9 * k, cy + 5.9 * k - bh * k, 3.3 * k, bh * k, 1 * k); c.fillStyle = i < n ? ink : th.third; c.fill(); });
  c.restore();
  return [x, y + 54 * k, w, h - 54 * k];
}

/**
 * A lock screen: a wallpaper (`wallpaper`, two colours top to bottom, two soft glows over it), the status bar, the
 * date and the big clock, the torch and camera buttons and the home bar. Returns the column under the clock where
 * notifications stack (a smsCode or notification drawn into it lands there).
 */
export function lockScreen(c: CanvasRenderingContext2D, rect: Rect, o: UiOpts & { time?: string; date?: string; wallpaper?: [string, string]; level?: number } = {}): Rect {
  const [x, y, w, h] = rect, k = o.pt ?? uiPt(rect), [w0, w1] = o.wallpaper ?? ['#1B2234', '#4A3640'];
  c.save();
  c.beginPath(); c.rect(x, y, w, h); c.clip();
  const g = c.createLinearGradient(x, y, x + w * 0.35, y + h);
  g.addColorStop(0, w0); g.addColorStop(1, w1);
  c.fillStyle = g; c.fillRect(x, y, w, h);
  // (two soft glows, fixed: a warm one low on the left in the film's accent, a cool one high on the right)
  for (const [gx, gy, gr, col] of [[0.12, 0.8, 1.0, rgba('signal', 0.26)], [0.98, 0.16, 0.85, 'rgba(120,150,220,0.34)']] as const) {
    const rg = c.createRadialGradient(x + w * gx, y + h * gy, 0, x + w * gx, y + h * gy, w * gr);
    rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = rg; c.fillRect(x, y, w, h);
  }
  c.restore();
  c.save();
  statusBar(c, rect, { ...o, theme: 'dark', time: null });
  const white = 'rgba(255,255,255,0.95)';
  say(c, o.date ?? 'Saturday 18 October', x + w / 2, y + 112 * k, 19 * k, 700, 'rgba(255,255,255,0.8)', 'center');
  say(c, o.time ?? '9:41', x + w / 2, y + 206 * k, 100 * k, 700, white, 'center', 'alphabetic', F.sans(87.5, 700));
  for (const [cx, nm] of [[x + 50 * k, 'flashlight'], [x + w - 50 * k, 'camera']] as const) {
    c.fillStyle = 'rgba(255,255,255,0.16)'; c.beginPath(); c.arc(cx, y + h - 88 * k, 25 * k, 0, TAU); c.fill();
    icon(c, nm, cx, y + h - 88 * k, 21 * k, { color: white, width: 1.9 });
  }
  homeBar(c, rect, k, white);
  c.restore();
  return [x, y + 232 * k, w, h - 232 * k - 130 * k];
}

/**
 * An app's screen: its ground (the grouped grey, or `ground: 'plain'` white), the status bar, a navigation bar when it
 * has a `title` or a `back` (a chevron and its label), a large title under it (`large`), the home bar. Returns its
 * body, the rect the app's own content goes in: a transfer, a ledger, a browserBar, or any painter (an agent's run).
 */
export function appScreen(c: CanvasRenderingContext2D, rect: Rect, o: UiOpts & { title?: string; back?: string; large?: string; ground?: 'grouped' | 'plain'; time?: string; level?: number } = {}): Rect {
  const [x, y, w, h] = rect, k = o.pt ?? uiPt(rect), th = themeOf(o);
  c.save();
  c.fillStyle = o.ground === 'plain' ? th.card : th.bg; c.fillRect(x, y, w, h);
  let top = statusBar(c, rect, o)[1];
  if (o.title || o.back) {
    const cy = top + 22 * k;
    if (o.back) { icon(c, 'chevron-left', x + 17 * k, cy, 25 * k, { color: th.label, width: 2.3 }); say(c, o.back, x + 31 * k, cy, 17 * k, 500, th.label, 'left', 'middle'); }
    if (o.title) say(c, o.title, x + w / 2, cy, 17 * k, 700, th.label, 'center', 'middle');
    top += 44 * k;
  }
  if (o.large) { say(c, o.large, x + 18 * k, top + 40 * k, 33 * k, 900, th.label); top += 56 * k; }
  homeBar(c, rect, k, th.label);
  c.restore();
  return [x, top, w, y + h - 34 * k - top];
}

/**
 * An app opening out of the spot it was tapped in (a notification, an icon): `draw(c, rect)` paints the app's whole
 * screen, scaled from `from` (its width) up to `rect` over 0.4 s on EASE.enter from t0, clipped to the rounded rect
 * growing between them. Nothing before t0; returns its progress 0..1.
 */
export function openApp(c: CanvasRenderingContext2D, rect: Rect, t: number, t0: number | undefined, from: Rect, draw: (c: CanvasRenderingContext2D, rect: Rect) => void, o: UiOpts = {}) {
  if (t0 === undefined || t < t0) return 0;
  logEnter('app', 'scale', t0, t0 + 0.4, { via: 'openApp' });
  const [x, y, w, h] = rect, kp = EASE.enter(clamp((t - t0) / 0.4)), pt = o.pt ?? uiPt(rect);
  const r: Rect = [lerp(from[0], x, kp), lerp(from[1], y, kp), lerp(from[2], w, kp), lerp(from[3], h, kp)], s = r[2] / w;
  c.save();
  rr(c, r[0], r[1], r[2], r[3], lerp(22 * pt, 0, kp)); c.clip();
  // (one scale, by width, from the clip's top: the app's own type never squashes on the way)
  c.globalAlpha *= clamp(kp * 3);
  c.translate(r[0], r[1]); c.scale(s, s); c.translate(-x, -y);
  draw(c, rect);
  c.restore();
  return kp;
}

// ---- what arrives ----

/** A notification: the app's `title` (the sender), its `body`, its `icon` and `tint`, 'now' or `when`; it drops at `at`, leaves at `until`. */
export interface Note { title: string; body: string; icon?: IconName; tint?: string; when?: string; at: number | undefined; until?: number }
export interface NoteAnchors { box: Rect }

/** A banner dropping into `rect` (the shared body of notification and smsCode); `code`: a run of its body to light. */
function banner(c: CanvasRenderingContext2D, rect: Rect, n: Note, t: number, o: UiOpts & { y?: number }, code?: { code: string; lit?: number }): (NoteAnchors & { code: Rect | null }) | null {
  if (n.at === undefined || t < n.at) return null;
  logEnter('notification', 'move', n.at, n.at + 0.45, { via: 'notification' });
  const leave = n.until === undefined ? 0 : EASE.exit(clamp((t - n.until) / DUR.exit(0.45)));
  if (leave >= 1) return null;
  const [x, y, w] = rect, k = o.pt ?? uiPt(rect), th = themeOf(o);
  const W = w - 20 * k, pad = 14 * k, ic = 38 * k, tx = pad + ic + 11 * k, tw = W - tx - pad, px = 15 * k, lh = 20 * k;
  const body = wrap(c, n.body, tw, px, code?.code);
  const H = Math.max(ic + 2 * pad, pad + lh + body.lines * lh + pad - 3 * k);
  const y0 = y + (o.y ?? 6) * k, travel = y0 - y + H + 30 * k;
  // (dropped on a spring, 2% past its place and back: position only; it leaves the way it came)
  const by = y0 - (1 - spring(t - n.at, 0.8, 2.4)) * travel - leave * travel, bx = x + 10 * k;
  c.save();
  panel(c, [bx, by, W, H], { theme: o.theme, radius: 22 * k, shadow: true, fill: th.glass });
  appIcon(c, bx + pad, by + pad, ic, n.icon ?? 'message-circle', n.tint);
  const base = by + pad + 15 * k;
  say(c, n.when ?? 'now', bx + W - pad, base, 13 * k, 500, th.second, 'right');
  say(c, n.title, bx + tx, base, px, 700, th.label);
  let codeR: Rect | null = null;
  const lit = code?.lit === undefined ? 0 : EASE.enter(clamp((t - code.lit) / 0.3));
  if (code?.lit !== undefined) logEnter('code', 'draw', code.lit, code.lit + 0.3, { via: 'smsCode' });
  for (const wd of body.words) {
    const wx = bx + tx + wd.x, wy = base + lh * (wd.line + 1);
    if (wd.code) {
      codeR = [wx - 3 * k, wy - 15 * k, wd.w + 6 * k, 20 * k];
      // the code lit on its word: a band of the accent wiping in behind it, the code in the accent's type colour
      if (lit > 0) { rr(c, codeR[0], codeR[1], codeR[2] * lit, codeR[3], 5 * k); c.fillStyle = rgba('signal', th.dark ? 0.3 : 0.18); c.fill(); }
      const col = lit > 0.5 ? accType(th) : th.label;
      say(c, wd.s, wx, wy, px, 700, col);
      if (lit >= 1 && leave === 0) mark(c, wd.s, [wx, wy - px * 0.74, wx + wd.w, wy + px * 0.08], col, UI(700));
    } else say(c, wd.s, wx, wy, px, 500, th.label);
  }
  c.restore();
  return { box: [bx, by, W, H], code: codeR };
}

/**
 * A notification banner dropping into `rect` (the top of a screen, or a lock screen's column) at `n.at`: frosted
 * glass with the app's icon, the sender in bold, 'now', the body wrapped under it; it drops on a spring (settled in
 * about 0.4 s) and leaves upward from `until`. `y`: its top, pt from the rect's top (default 6). Null when not up.
 */
export function notification(c: CanvasRenderingContext2D, rect: Rect, n: Note, t: number, o: UiOpts & { y?: number } = {}): NoteAnchors | null {
  const b = banner(c, rect, n, t, o);
  return b && { box: b.box };
}

/**
 * The SMS one-time code arriving: a Messages banner from `sender` whose `body` holds `code` (kept whole on its line,
 * set bold), dropping at `at`; at `lit` the code is lit (a band of the accent behind it, the code in the accent's type
 * colour, read as a key word). Returns the banner's box and the code's rect (for a ring), or null when not up.
 */
export function smsCode(c: CanvasRenderingContext2D, rect: Rect, s: { sender: string; body: string; code: string; at: number | undefined; lit?: number; until?: number; when?: string; tint?: string }, t: number, o: UiOpts & { y?: number } = {}): (NoteAnchors & { code: Rect | null }) | null {
  return banner(c, rect, { title: s.sender, body: s.body, icon: 'message-circle', tint: s.tint, when: s.when, at: s.at, until: s.until }, t, o, { code: s.code, lit: s.lit });
}

// ---- the browser ----

/** An address in the browser's bar. */
export interface Address {
  /** The address as the story gives it (its scheme and a trailing slash are not shown). */
  url: string;
  /** The registrable domain (who owns the site); default the address's last two labels before its path ("verify-acct.co"). */
  domain?: string;
  /** When the page loads (the address stands from then, a load line running under the bar); default `typed`'s end. */
  at?: number;
  /** Typed into the bar over [t0, t1] at a person's pace (typeTimes), each character hot, then the label colour. */
  typed?: [number, number];
  /** When the domain splits from the rest: everything else dims to 0.3 and the path moves 8 pt off it. */
  split?: number;
  /** false: a warning glyph where the padlock is. */
  secure?: boolean;
}
export interface AddressAnchors {
  /** The bar; the address field's text area. */
  bar: Rect; text: Rect;
  /** The site's name (all its labels), its registrable domain and the path as drawn now (the domain is what to ring). */
  host: Rect; domain: Rect; path: Rect;
  /** The rect of characters [i, j) of `shown` (one character: span(i)): a swapped letter to ring. */
  span: (i: number, j?: number) => Rect;
  /** The address as shown (no scheme), which `span` indexes. */
  shown: string;
  /** The page under the bar. */
  page: Rect;
}

/** A field of a form: its label, the value typed into it over `typed` (a `secret` one as dots). */
export interface Field { label: string; value: string; secret?: boolean; typed?: [number, number] }

/** A prompt's action: 'primary' (the filled one), 'plain' or 'destructive' (its label in the accent's type colour). */
export interface PromptAction { label: string; kind?: 'primary' | 'plain' | 'destructive' }

/**
 * A prompt over the screen asking to approve, allow or confirm (a sign-in from a new device, a permission, a payment):
 * the screen dims behind it; a card with its icon, title, body, the `details` rows (label and value: the device, the
 * place, the amount) and its actions, popping in at `at` (0.3 s, from 1.08x). `chosen` [i, t]: action i pressed at t
 * (two frames at 0.96) and lit in the accent; it fades from `until`. Two actions sit side by side (an alert's
 * Cancel | Confirm, in the order given), more stack. `y`: the card's top, pt from the rect's top
 * (default: centred). Returns its box and the actions' rects, or null when not up.
 */
export function prompt(c: CanvasRenderingContext2D, rect: Rect, p: { title: string; body?: string; icon?: IconName; details?: [string, string][]; actions: PromptAction[]; at: number | undefined; chosen?: [number, number | undefined]; until?: number }, t: number, o: UiOpts & { y?: number } = {}): { box: Rect; actions: Rect[] } | null {
  if (p.at === undefined || t < p.at) return null;
  logEnter('prompt', 'scale', p.at, p.at + 0.3, { via: 'prompt' });
  const gone = p.until === undefined ? 0 : clamp((t - p.until) / 0.22);
  if (gone >= 1) return null;
  const [x, y, w, h] = rect, k = o.pt ?? uiPt(rect), th = themeOf(o), ka = EASE.enter(clamp((t - p.at) / 0.3)), alpha = clamp(ka * 1.6) * (1 - gone);
  const W = Math.min(w - 40 * k, 340 * k), pad = 22 * k, iw = W - 2 * pad;
  const title = wrap(c, p.title, iw, 20 * k, undefined, 700), body = p.body ? wrap(c, p.body, iw, 15 * k) : null;
  const rows = p.details ?? [], pair = p.actions.length === 2, aRows = pair ? 1 : p.actions.length;
  const H = pad + 52 * k + 14 * k + title.lines * 25 * k + (body ? 6 * k + body.lines * 21 * k : 0) + (rows.length ? 16 * k + rows.length * 34 * k + 8 * k : 0) + 20 * k + aRows * 60 * k - 10 * k + pad;
  const bx = x + (w - W) / 2, by = o.y !== undefined ? y + o.y * k : y + (h - H) / 2, s = lerp(1.08, 1, ka);
  c.save();
  c.globalAlpha *= alpha;
  c.fillStyle = th.dim; c.fillRect(x, y, w, h);
  c.translate(bx + W / 2, by + H / 2); c.scale(s, s); c.translate(-bx - W / 2, -by - H / 2);
  panel(c, [bx, by, W, H], { theme: o.theme, radius: 26 * k, shadow: true, fill: th.glass });
  let yy = by + pad;
  c.fillStyle = th.fill; c.beginPath(); c.arc(bx + W / 2, yy + 26 * k, 26 * k, 0, TAU); c.fill();
  icon(c, p.icon ?? 'shield-alert', bx + W / 2, yy + 26 * k, 26 * k, { color: th.label, width: 2 });
  yy += 52 * k + 14 * k;
  const centred = (r: ReturnType<typeof wrap>, px: number, lh: number, weight: number, color: string, read: boolean) => {
    for (let ln = 0; ln < r.lines; ln++) {
      const lw = r.widths[ln] ?? 0, lx = bx + (W - lw) / 2, ly = yy + px * 0.95 + ln * lh, text = r.words.filter((wd) => wd.line === ln).map((wd) => wd.s).join(' ');
      say(c, text, lx, ly, px, weight, color);
      if (read && ka >= 1 && gone === 0) mark(c, text, [lx, ly - px * 0.74, lx + lw, ly + px * 0.1], color, UI(weight));
    }
    yy += r.lines * lh;
  };
  centred(title, 20 * k, 25 * k, 700, th.label, true);
  if (body) { yy += 6 * k; centred(body, 15 * k, 21 * k, 500, th.second, false); }
  if (rows.length) {
    yy += 16 * k;
    rr(c, bx + pad, yy, iw, rows.length * 34 * k + 8 * k, 14 * k); c.fillStyle = th.fill; c.fill();
    rows.forEach(([lab, val], i) => {
      const ry = yy + 4 * k + i * 34 * k + 17 * k;
      say(c, lab, bx + pad + 14 * k, ry, 14 * k, 500, th.second, 'left', 'middle');
      say(c, val, bx + W - pad - 14 * k, ry, 14 * k, 700, th.label, 'right', 'middle');
    });
    yy += rows.length * 34 * k + 8 * k;
  }
  yy += 20 * k;
  const actions: Rect[] = [];
  if (p.chosen?.[1] !== undefined) logEnter('button', 'pop', p.chosen[1], p.chosen[1] + 0.2, { via: 'prompt' });
  p.actions.forEach((a, i) => {
    const aw = pair ? (iw - 10 * k) / 2 : iw, r: Rect = [bx + pad + (pair ? i * (aw + 10 * k) : 0), yy, aw, 50 * k], cx = r[0] + r[2] / 2, cy = r[1] + r[3] / 2;
    const at = p.chosen && p.chosen[0] === i ? p.chosen[1] : undefined, lit = at === undefined ? 0 : EASE.enter(clamp((t - at) / 0.2));
    c.save();
    if (pressedNow(t, at)) { c.translate(cx, cy); c.scale(0.96, 0.96); c.translate(-cx, -cy); }
    const primary = (a.kind ?? 'plain') === 'primary';
    rr(c, ...r, 14 * k); c.fillStyle = primary ? th.tint : th.fill; c.fill();
    // (lit in the accent that holds type on this screen: its dark under white on a light one, itself under ink on a dark one)
    if (lit > 0) { c.save(); c.globalAlpha *= lit; rr(c, ...r, 14 * k); c.fillStyle = accType(th); c.fill(); c.restore(); }
    const col = lit > 0.5 ? (th.dark ? '#0E0E11' : '#FFFFFF') : primary ? th.onTint : a.kind === 'destructive' ? accType(th) : th.label;
    say(c, a.label, cx, cy + 0.5 * k, 17 * k, 700, col, 'center', 'middle');
    c.restore();
    actions.push(r);
    if (!pair) yy += 60 * k;
  });
  c.restore();
  return { box: [bx, by, W, H], actions };
}

// ---- any app's content ----

/** A list's row: its Lucide icon, its text, a detail under it, a value at its right and a note under that. */
export interface Row { icon?: IconName; text: string; detail?: string; value?: string; sub?: string }

/**
 * A list of rows on a card in `rect` (any app's: readings, steps, places, items): each row its icon in a round well,
 * its text bold, its detail under it, its value at the right; rows land from `at` 0.12 s apart (each in 0.3 s, rising
 * 10 pt). Each `hero` row is lit on its `heroAt` word: a band of the accent wipes in behind it and stays, its icon
 * well and value turn the accent. Rows are `rh` pt tall (default 64; give more to fill a screen). Returns the rows' rects.
 */
export function rows(c: CanvasRenderingContext2D, rect: Rect, list: Row[], t: number, o: UiOpts & { at?: number; hero?: number[]; heroAt?: (number | undefined)[]; rh?: number } = {}): Rect[] {
  const [x, y, w] = rect, k = o.pt ?? uiPt(rect), th = themeOf(o), m = 16 * k, RH = (o.rh ?? 64) * k, at = o.at ?? -Infinity, hero = o.hero ?? [];
  if (o.at !== undefined) logEnter('rows', 'type', o.at, o.at + (list.length - 1) * 0.12 + 0.3, { via: 'rows' });
  hero.forEach((_, j) => { const ht = o.heroAt?.[j]; if (ht !== undefined) logEnter('row', 'draw', ht, ht + 0.3, { via: 'rows' }); });
  const s = Math.min(1.35, RH / (64 * k)), out: Rect[] = [];
  c.save();
  const shown = list.filter((_, i) => t >= at + i * 0.12).length;
  if (shown) card(c, x + m, y, w - 2 * m, list.length * RH, 18 * k, th);
  list.forEach((r, i) => {
    const ry = y + i * RH, row: Rect = [x + m, ry, w - 2 * m, RH];
    out.push(row);
    const kr = EASE.enter(clamp((t - at - i * 0.12) / 0.3));
    if (kr <= 0) return;
    const j = hero.indexOf(i), ht = j >= 0 ? o.heroAt?.[j] : undefined, lit = ht === undefined ? 0 : EASE.enter(clamp((t - ht) / 0.3));
    c.save();
    c.globalAlpha *= kr; c.translate(0, (1 - kr) * 10 * k);
    if (lit > 0) {
      c.save(); c.beginPath(); c.rect(row[0], ry, row[2] * lit, RH); c.clip();
      rr(c, row[0] + 3 * k, ry + 3 * k, row[2] - 6 * k, RH - 6 * k, 14 * k); c.fillStyle = rgba('signal', th.dark ? 0.24 : 0.1); c.fill();
      c.restore();
    }
    const cx = row[0] + 34 * k * s, cy = ry + RH / 2, hot = lit > 0.5;
    c.fillStyle = hot ? rgba('signal', th.dark ? 0.9 : 1) : th.fill; c.beginPath(); c.arc(cx, cy, 20 * k * s, 0, TAU); c.fill();
    if (r.icon) icon(c, r.icon, cx, cy, 21 * k * s, { color: hot ? '#FFFFFF' : th.label, width: 2 });
    else say(c, initials(r.text), cx, cy + 0.5 * k, 14 * k * s, 700, hot ? '#FFFFFF' : th.label, 'center', 'middle');
    const tx = row[0] + 68 * k * s, ax = row[0] + row[2] - 16 * k, px = 17 * k * s, vw = r.value ? widthOf(c, r.value, px, 800) : 0;
    // (the text keeps clear of the value: a long one is cut short with an ellipsis, never run under it)
    const room = ax - vw - 14 * k - tx, text = fit(c, r.text, room, px, 700), detail = r.detail ? fit(c, r.detail, room, 13.5 * k * s, 500) : '';
    say(c, text, tx, cy + (detail ? -3 * k * s : 6 * k * s), px, 700, th.label);
    if (detail) say(c, detail, tx, cy + 17 * k * s, 13.5 * k * s, 500, th.second);
    const acol = hot ? accType(th) : th.label;
    if (r.value) say(c, r.value, ax, cy + (r.sub ? -3 * k * s : 6 * k * s), px, 800, acol, 'right');
    if (r.sub) say(c, r.sub, ax, cy + 17 * k * s, 13.5 * k * s, 500, th.second, 'right');
    if (i < list.length - 1) { c.fillStyle = th.sep; c.fillRect(tx, ry + RH - Math.max(1, 0.6 * k), row[0] + row[2] - tx, Math.max(1, 0.6 * k)); }
    if (kr >= 1) mark(c, text, [tx, cy - px * 0.74 + (detail ? -3 * k * s : 6 * k * s), tx + widthOf(c, text, px, 700), cy + (detail ? -3 * k * s : 6 * k * s)], th.label, UI(700));
    if (lit >= 1 && r.value) mark(c, r.value, [ax - vw, cy - px * 0.74 + (r.sub ? -3 * k * s : 6 * k * s), ax, cy + (r.sub ? -3 * k * s : 6 * k * s)], acol, UI(800));
    c.restore();
  });
  c.restore();
  return out;
}

/** `s` cut to `maxW` at `px` and `weight`, an ellipsis where it was cut. */
function fit(c: CanvasRenderingContext2D, s: string, maxW: number, px: number, weight: number) {
  if (widthOf(c, s, px, weight) <= maxW) return s;
  let n = s.length;
  while (n > 1 && widthOf(c, s.slice(0, n) + '…', px, weight) > maxW) n--;
  return s.slice(0, n).trimEnd() + '…';
}

/**
 * A primary button across `rect` (its width, 56 pt tall), its label centred; pressed on `tap` (two frames at 0.97),
 * then lit in the accent with a check before its label. Returns its rect.
 */
export function button(c: CanvasRenderingContext2D, rect: Rect, b: { label: string; at: number | undefined; tap?: number }, t: number, o: UiOpts = {}): Rect | null {
  if (b.at === undefined || t < b.at) return null;
  const [x, y, w] = rect, k = o.pt ?? uiPt(rect), th = themeOf(o), m = 16 * k, r: Rect = [x + m, y, w - 2 * m, 56 * k];
  const ka = EASE.enter(clamp((t - b.at) / 0.3)), lit = b.tap === undefined ? 0 : EASE.enter(clamp((t - b.tap - 0.07) / 0.2));
  if (b.tap !== undefined) logEnter('button', 'pop', b.tap, b.tap + 0.2, { via: 'button' });
  const cx = r[0] + r[2] / 2, cy = r[1] + r[3] / 2;
  c.save();
  c.globalAlpha *= ka;
  if (pressedNow(t, b.tap)) { c.translate(cx, cy); c.scale(0.97, 0.97); c.translate(-cx, -cy); }
  rr(c, ...r, 16 * k); c.fillStyle = lit > 0.5 ? accType(th) : th.tint; c.fill();
  const col = lit > 0.5 ? '#FFFFFF' : th.onTint, lw = widthOf(c, b.label, 18 * k, 700);
  if (lit > 0.5) icon(c, 'check', cx - lw / 2 - 16 * k, cy, 20 * k, { color: col, width: 2.6 });
  say(c, b.label, cx + (lit > 0.5 ? 12 * k : 0), cy + 0.5 * k, 18 * k, 700, col, 'center', 'middle');
  if (ka >= 1) mark(c, b.label, [cx - lw / 2, cy - 7 * k, cx + lw / 2, cy + 7 * k], col, UI(700));
  c.restore();
  return r;
}

// ---- money ----

const initials = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => Array.from(p)[0]!.toUpperCase()).join('');

/** A statement's row: its date, what it was, the amount (a charge negative), the balance after it, a category icon. */
export interface LedgerRow { date: string; desc: string; amount: number; balance?: number; icon?: IconName }

/**
 * A ticker tape across `rect`: each symbol in bold, its price, its change with ▲ or ▼ (the tape is monochrome: rises
 * and falls by their glyph), scrolling left at `speed` px/s (default 120) from `at`, looping without a seam; the `hero`
 * symbol lit in the accent from `heroAt`. Returns the hero's rect where it shows (for a ring), or null.
 */
export function tickerTape(c: CanvasRenderingContext2D, rect: Rect, items: { sym: string; price: number; change: number }[], t: number, o: UiOpts & { speed?: number; at?: number; hero?: string; heroAt?: number } = {}): { hero: Rect | null } {
  const [x, y, w, h] = rect, th = themeOf(o), px = h * 0.4, gap = px * 1.7, mono = F.mono(500);
  if (!items.length) return { hero: null };
  const cells = items.map((it) => {
    const ch = `${it.change >= 0 ? '▲' : '▼'} ${Math.abs(it.change).toFixed(2)}%`, price = it.price.toFixed(2);
    const ws = widthOf(c, it.sym, px, 900), wp = widthOf(c, price, px, 500, mono), wc = widthOf(c, ch, px * 0.86, 500, mono);
    return { it, ch, price, ws, wp, wc, w: ws + px * 0.5 + wp + px * 0.45 + wc };
  });
  const loop = cells.reduce((s, cl) => s + cl.w + gap, 0), off = ((Math.max(0, t - (o.at ?? 0)) * (o.speed ?? 120)) % loop + loop) % loop;
  const lit = o.heroAt === undefined ? 0 : EASE.enter(clamp((t - o.heroAt) / 0.3));
  if (o.heroAt !== undefined) logEnter('ticker', 'draw', o.heroAt, o.heroAt + 0.3, { via: 'tickerTape' });
  c.save();
  c.beginPath(); c.rect(x, y, w, h); c.clip();
  c.fillStyle = th.bar; c.fillRect(x, y, w, h);
  c.fillStyle = th.sep; c.fillRect(x, y, w, Math.max(1, h * 0.02)); c.fillRect(x, y + h - Math.max(1, h * 0.02), w, Math.max(1, h * 0.02));
  let hero: Rect | null = null, cx = x - off;
  const cy = y + h / 2;
  while (cx < x + w) {
    for (const cl of cells) {
      if (cx > x + w) break;
      if (cx + cl.w > x) {
        const isHero = cl.it.sym === o.hero && lit > 0, col = isHero ? accType(th) : th.label, soft = isHero ? accType(th) : th.second;
        say(c, cl.it.sym, cx, cy, px, 900, col, 'left', 'middle');
        say(c, cl.price, cx + cl.ws + px * 0.5, cy, px, 500, col, 'left', 'middle', mono);
        say(c, cl.ch, cx + cl.ws + px * 0.95 + cl.wp, cy, px * 0.86, 500, soft, 'left', 'middle', mono);
        if (isHero && !hero && cx >= x && cx + cl.w <= x + w) hero = [cx - px * 0.3, cy - px * 0.8, cl.w + px * 0.6, px * 1.6];
      }
      cx += cl.w + gap;
      c.fillStyle = th.third; c.beginPath(); c.arc(cx - gap / 2, cy, px * 0.09, 0, TAU); c.fill();
    }
  }
  c.restore();
  return { hero };
}

// ---- the real capture, placed in space ----

/** What tiltedCapture types into the capture: a field of it (source px; `knock` its own colour, painted over its placeholder), the text, when, how fast. */
export interface CaptureType { box: Rect; text: string; at: number | undefined; cps?: number; size?: number; color?: string; knock?: string }
/** A huge outline in the near plane: a Lucide icon (or 24-unit path data), where its centre sits, its size (px). */
export interface NearMark { icon: IconName | string; at: P; size: number; color?: string }

// ---- the scheme: the subject's own mechanism, drawn in the icons' stroke ----

/** A scheme's part, in its units: 100 across (y down), what the parts cover fitted and centred in the card. */
export interface SchemePart {
  shape: 'icon' | 'circle' | 'ring' | 'box' | 'line' | 'blob' | 'cells' | 'text';
  /** Its centre (all but a line and a blob). */
  at?: P;
  /** A line's points, or a blob's outline (closed). */
  points?: P[];
  /** A line drawn as a smooth curve through its points. */
  curve?: boolean;
  /** A circle's or a ring's radius. */
  r?: number;
  /** An icon's or a text's size; a box's or cells' [w, h]. */
  size?: number | P;
  icon?: IconName;
  text?: string;
  /** Its name, on a tag at its `side` (default 'up'). */
  label?: string;
  side?: 'up' | 'down' | 'left' | 'right';
  tone?: 'accent' | 'plain' | 'muted';
  /** When it draws on (s): before, it is a ghost of itself. */
  on?: number;
  /** It slides `by` (units) from `at` over `dur` s (default MOVE_DUR), from its time. */
  move?: { by: P; at: number | undefined; dur?: number };
  /** Cells: [columns, rows], and the cells lit one after another from `at` ([column, row], from 0). */
  grid?: P;
  lit?: { cells: P[]; at: number | undefined };
  /** A line: a pulse runs it end to end from this time on, once every 1.4 s. */
  flow?: number;
  arrow?: boolean;
  dash?: boolean;
  /** A circle, a box or a blob tinted inside. */
  fill?: boolean;
  /** `n` of it, each `step` (units) on from the last (a row of villi, tentacles round a mouth, pins in a lock): one tag. */
  repeat?: { n: number; step: P };
}
