// EXAMPLE (a starting point, not a look): THE SUBJECT, STOPPED DEAD ON ITS WORD AND MARKED BY HAND, THEN LET GO.
// Ported from video-shotcraft's freeze-annotate (demos/rhythm/speed-ramp-freeze/FreezeAnnotateReal.tsx, Copyright
// 2026 Wei Yihao, Apache License 2.0), its look (porcelain: a cool white stage, cobalt marker), its numbers and its
// curves (graphics/source.ts SHOT), laid out for 9:16 (on another frame the rail at the short side's scale, its held
// card centred, running to the frame's foot). A rail of the subject's cards flows across the stage at
// speed, motion-blurred by it: every white review card its title, line and figures over its own picture filling it
// down to the hero's foot, over the caption band. A picture is one of three: the subject drawn (`draw`: a flat picture of its parts),
// a still of the subject (`pic`), or a moment of the subject's own footage (`clip`: its bars and burnt-in words cut
// off). On `word` the rail stops dead with the target card centred: a shutter flash (with `hud`, the frame's four brackets
// spring in, the chip turns PAUSED and the timecode stops), the other cards drain, the target lifts and its picture pushes in
// on the part the marker rings. By hand across the hold: the cobalt marker rings that part (`spot`) in one stroke,
// one short arrow comes off it, and the note is written beside the ring in the marker's own hand where the picture
// has room (over the part, beside it or under it; with none, on the picture itself, never over the card's words),
// then underlined, the picture dimming round the ring as a replay's spotlight. Then the rail is let go: it catches up
// on a smootherstep and lands the next card centred, the marked card sliding on with its ink and a comment pin, the
// ink lifting once it lands.
// Write the cards as the subject's mechanism in order, each picture caught mid-action (the parts moving, the step
// happening, never a title card); the target is the step the word names, the spot the one part that makes the point,
// and the note what the viewer must see in it.
// params: {
//   cards: { title: string (at most 6 words), text?: string (one line on it, at most 10 words), rows?: [string,
//     string][] (1-2 of its own figures: a name and its value, '9 bar'), tags?: string[] (1-2 words), and its
//     picture, one of:
//       draw?: { ground?: ['#RRGGBB', ...] (top to foot), parts: Part[] (back to front, 8-30) } (the subject drawn
//         flat: its real parts in their own shapes, places and colours, as graphics/objects.ts FlatScene draws them;
//         Part in px of a 900 x 1200 drawing, 0,0 top left: rect: [x, y, w, h] (+ round?) | circle: [cx, cy, r] |
//         ellipse: [cx, cy, rx, ry] | ring: [cx, cy, r, band] | poly: [[x, y], ...] | path: string (SVG path data:
//         an organ, a vehicle's side, a coast) | line / arrow: [[x, y], ...] (+ width: a pipe, a wire, a flow) |
//         box: [cx, cy, w, d, h] (an isometric solid: a building, a crate) | cylinder: [cx, cy, r, h] (a tank, a
//         can); with name?: string (what the spot names it by), fill: '#RRGGBB', finish?: 'matte' | 'metal' |
//         'glass' | 'glow' | 'liquid', thick?: px, pattern?: 'stripes' | 'dots' | 'grid' | 'cells' | 'bricks' |
//         'waves' | 'rings' | 'hatch', repeat?: { n, step: [dx, dy] } | { cols, rows, step } | { n, around: [x, y] },
//         rotate?: degrees; no words on it: the card says them),
//       pic?: 'media/<a still of the subject: a photo or a frame of it>',
//       at?: number (s into the clip: the moment of the subject's footage this card shows when it is centred) }[]
//     (3-5, the subject's parts or steps in order; the rail cycles through them; every card's words true to its own
//     picture; a card with no draw or pic shows the clip),
//   clip?: 'media/<frames dir: the subject's own footage, the very thing the story is about>' (only footage that
//     shows the subject itself: a clip of something else is never used, its cards are drawn instead),
//   frame?: 'media/<the video frames' frame1: a still cut from the clip>' (the clip's freeze lands on it),
//   target?: number (the card it stops on, zero-based; default the last; outside the cards it throws), word: string (the spoken word it freezes on),
//   hold?: number (s held, default 2.2: 1.6-2.4), note?: string (the marker's note: the point, 2-5 words: what
//     the viewer must see in the picture, in words its card does not already say),
//   spot?: string | [x, y, w, h] (the one part that makes the point: a drawn target's part by its name, or a box in
//     its picture's px (a still's, or the `frame` still's for the clip): a part, never the whole subject, at most a
//     third of the picture and big enough to read at a glance; none: a drawn target's first named part, else the
//     picture's busiest detail),
//   title?: string (the review it is, at most 5 words: it stands over the rail and gives way on the freeze),
//   speed?: number (the rail's flow before the freeze, px a second; default 936: the source's 26 px a frame),
//   hud?: boolean (the source's replay chrome: a live chip and timecode that turns PAUSED, four brackets on the hold;
//     off by default: the dead stop, the flash and the hand say the pause, and a HUD is only for a story about a replay) }
// Its key beats: the freeze being marked (word + 1.1 s: the ring closed, the arrow down, the note half written in
// the marker's hand) and the picture let go (word + hold + 0.35 s: the rail catching up, the marked card sliding on
// with its ink and its pin); the word 3 s in or later. Every word sits in y 250..1340 (the factory captions under it): the chip, the title, the cards'
// words over their pictures and the note; the pictures and the marker's ring end over the caption band too.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D, SUBFRAME } from '../engine/gl';
import { Footage, drawMedia, loadImage, toScreen, type View, type Media } from '../engine/media';
import { F, font } from '../engine/type';
import { markCanvas, cssLinear } from '../engine/legible';
import { frameIdx, clamp, freezeTime, smootherstep, spring } from '../engine/util';
import { READ_FOOT, SAFE } from '../engine/spoken';
import { FPS, W, H, K } from '../format';
import { SHOT, rampAt, circle, arrow, underline, heldFrame, liveChip, timecode, commentPin, busiestBox } from '../engine/graphics/source';
import { FlatScene, canvasMedia, inkWrite, inkWidth, indexParam, type FlatPicture } from '../engine/graphics';
/** This scene's own floor: its words end 24 px over READ_FOOT (the safe area's foot on 9:16, over the caption band). */
const FLOOR = READ_FOOT - 24;

type Rect = [number, number, number, number];
type P = [number, number];
interface Card { title: string; text?: string; at?: number; pic?: string; draw?: FlatPicture; rows?: [string, string][]; tags?: string[] }
interface Head { title: string[]; size: number; lines: string[]; rows: [string, string][]; tags: string[] }
/** The marker's note laid out beside the ring: its lines, their size, how they align on `x`, its first line's top. */
interface Note { lines: string[]; size: number; align: 'left' | 'center' | 'right'; x: number; top: number }

const FR = 1 / 30;
/** The source's porcelain look: its stage, its type and its cobalt marker. */
const L = { bg: ['#f7f9fc', '#eef2f8', '#e3e9f2'], ink: '#0d1324', ink2: '#4c566e', ink3: '#8d96ab', accent: '#2f5bff', accent2: '#00b39a', shadow: '12,26,58', line: 'rgba(15,30,60,0.10)' };
/**
 * The rail: the source's 600 px card at 1.27x and its 52 px gap (a 9:16 frame's held card fills most of its width), in
 * the card's own px, drawn at K screen px each (the short side's scale); the held card centred on the frame.
 */
const CW = 760, GAP = 52, PITCH = CW + GAP, CX0 = (W - CW * K) / 2, PAD = 30;
/** The card's picture inset. */
const INSET = 20;
/** The chip's row, the review's title under it, and the rail's top and foot (its pictures end over the caption band). */
const CHIP_Y = SAFE.top, TITLE_Y = SAFE.top + 144 * K, TOP = SAFE.top + 188 * K, FOOT = Math.min(FLOOR + 10, H - 40);
/** A drawn card's sheet (px: the picture's own shape) and its canvas px a sheet px (pushed in, it stays sharp). */
const SHEET: P = [900, 1200], SHEET_PX = 1.6;
/** A drawn card's ground when it gives none: the porcelain's own cool light. */
const GROUND = ['#e9eef6', '#d5deeb'];
/** The rail's thaw: one card's travel over 22 frames on a smootherstep (the source's THAW..LAND). */
const THAW = 22 * FR;
/** Words never pass this (the factory's captions are under it). */
const WORDS_FOOT = READ_FOOT - 10;
/** The note in the marker's hand: its sizes, largest first, its leading, and its gap from the ring (the arrow's room). */
const NOTE_SIZES = [84, 76, 68, 60].map((v) => v * K), LEAD = 1.06, NOTE_GAP = 120 * K;
/** The marker's hand: a careful print, one stroke a letter. */
const HAND = 'readable';

/** The film's own cards, 3-5 (the kit's range): no sample cards stand in for an omitted list, which would describe another subject. */
function freezeCards(v: unknown): Card[] {
  if (!Array.isArray(v) || v.length < 3 || v.length > 5) throw new Error(`example-freeze: params.cards needs 3-5 cards, got ${Array.isArray(v) ? v.length : 'none'}`);
  return v as Card[];
}

/** A card's words' baselines in the card (px from its top): the title's lines, its line's, the figures' row, and the picture's top. */
const headLayout = (h: Head) => {
  const titles = h.title.map((_, i) => PAD + h.size * 0.92 + i * h.size * 1.12), last = titles.at(-1)!;
  const lines = h.lines.map((_, i) => last + 54 + i * 48);
  const row = h.rows.length || h.tags.length ? (lines.at(-1) ?? last) + 56 : null;
  return { titles, lines, row, h: (row ?? lines.at(-1) ?? last) + 30 };
};

/** `s` wrapped to `lines` lines of `maxW` at the font set on `c`, a word cut only as a last resort. */
const wrap = (c: CanvasRenderingContext2D, s: string, maxW: number, lines: number) => {
  const out: string[] = [];
  let cur = '';
  for (const w of String(s).split(/\s+/).filter(Boolean)) {
    const next = cur ? `${cur} ${w}` : w;
    if (c.measureText(next).width <= maxW || !cur) cur = next;
    else { out.push(cur); cur = w; }
  }
  if (cur) out.push(cur);
  if (out.length > lines) { out.length = lines; out[lines - 1] = out[lines - 1]!.replace(/\s*\S*$/, '') + '…'; }
  return out;
};

/**
 * `text` in the marker's hand at `size`, wrapped to lines of `maxW` and balanced (as narrow as keeps its line count:
 * never a lone word under a long line); null when it takes more than 3 lines or a word is wider.
 */
const handLines = (text: string, size: number, maxW: number) => {
  const out = greedyHand(text, size, maxW);
  if (!out) return null;
  let best = out;
  for (let w = maxW - 16; w > 0; w -= 16) {
    const ls = greedyHand(text, size, w);
    if (!ls || ls.length !== out.length) break;
    best = ls;
  }
  return best;
};
const greedyHand = (text: string, size: number, maxW: number) => {
  const out: string[] = [];
  let cur = '';
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const next = cur ? `${cur} ${w}` : w;
    if (!cur || inkWidth(next, size, HAND) <= maxW) cur = next;
    else { out.push(cur); cur = w; }
  }
  if (cur) out.push(cur);
  return out.length && out.length <= 3 && out.every((l) => inkWidth(l, size, HAND) <= maxW) ? out : null;
};
/** A note's box [x0, y0, x1, y1] on screen. */
const noteBox = (n: Note): Rect => {
  const w = Math.max(...n.lines.map((l) => inkWidth(l, n.size, HAND))), x0 = n.align === 'left' ? n.x : n.align === 'right' ? n.x - w : n.x - w / 2;
  return [x0, n.top, x0 + w, n.top + n.size * 0.78 + (n.lines.length - 1) * n.size * LEAD];
};

/**
 * The note's place: beside the ring where the held picture has room for it, inside the reading area (x 90..930, y
 * down to the caption band) and the picture (never over a neighbour card's words), at the largest size that sets it in up to three lines: over the ring,
 * at its side with more room, or under it; else written on the picture itself, in its band away from the ring's
 * middle (never over the card's words: an arrow from there would run through them).
 */
export function placeNote(text: string, [cx, cy, rx, ry]: Rect, pic: Rect): Note {
  const X0 = Math.max(SAFE.left + 4, pic[0] + 16 * K), X1 = Math.min(SAFE.right - 4, pic[0] + pic[2] - 16 * K), Y0 = Math.max(SAFE.top + 90 * K, pic[1] + 24 * K), Y1 = Math.min(WORDS_FOOT, pic[1] + pic[3] - 12 * K);
  const height = (n: number, size: number) => size * 0.78 + (n - 1) * size * LEAD;
  const right = X1 - (cx + rx + NOTE_GAP), left = cx - rx - NOTE_GAP - X0;
  for (const size of NOTE_SIZES) {
    // over the ring, centred on it
    let ls = handLines(text, size, Math.min(X1 - X0, 720 * K));
    if (ls) {
      const h = height(ls.length, size), top = cy - ry - NOTE_GAP - h, w = Math.max(...ls.map((l) => inkWidth(l, size, HAND)));
      if (top >= Y0 && top + h <= Y1) return { lines: ls, size, align: 'center', x: clamp(cx, X0 + w / 2, X1 - w / 2), top };
    }
    // at its side with more room, level with its upper half
    for (const side of right >= left ? (['right', 'left'] as const) : (['left', 'right'] as const)) {
      const room = side === 'right' ? right : left;
      if (room < 220 * K) continue;
      ls = handLines(text, size, room);
      if (!ls) continue;
      const h = height(ls.length, size), top = clamp(cy - ry * 0.5 - h / 2, Y0, Y1 - h);
      return { lines: ls, size, align: side === 'right' ? 'left' : 'right', x: side === 'right' ? cx + rx + NOTE_GAP : cx - rx - NOTE_GAP, top };
    }
    // under it
    ls = handLines(text, size, Math.min(X1 - X0, 720 * K));
    if (ls) {
      const h = height(ls.length, size), top = cy + ry + NOTE_GAP, w = Math.max(...ls.map((l) => inkWidth(l, size, HAND)));
      if (top + h <= Y1) return { lines: ls, size, align: 'center', x: clamp(cx, X0 + w / 2, X1 - w / 2), top };
    }
  }
  // (no room round the ring: on the picture, at its top when the ring sits low, else at its foot, on the marker's
  // white under-stroke that reads over any picture)
  const inX0 = pic[0] + 30 * K, inX1 = pic[0] + pic[2] - 30 * K, low = cy >= pic[1] + pic[3] / 2;
  for (const size of NOTE_SIZES) {
    const ls = handLines(text, size, Math.min(inX1 - inX0, 720 * K));
    if (!ls) continue;
    const h = height(ls.length, size), w = Math.max(...ls.map((l) => inkWidth(l, size, HAND)));
    const top = low ? pic[1] + 30 * K : Math.min(pic[1] + pic[3] - 30 * K, Y1) - h;
    if (top >= pic[1] && top + h <= Y1) return { lines: ls, size, align: 'center', x: clamp(cx, inX0 + w / 2, inX1 - w / 2), top };
  }
  const size = NOTE_SIZES.at(-1)!, ls = handLines(text, size, inX1 - inX0) ?? [text];
  return { lines: ls.slice(0, 1), size, align: 'left', x: inX0, top: pic[1] + 30 * K };
}

export default class ExampleFreeze extends Scene {
  private P = this.ctx.params;
  private clip: Footage | null = null;
  private under = new Layer2D();
  private over = new Layer2D();
  private cards: Card[] = freezeCards(this.P.cards);
  private target = indexParam('example-freeze', 'target', this.P.target ?? undefined, this.cards.length) ?? this.cards.length - 1;
  private at!: number;
  private hold = Math.min(2.4, Math.max(1.6, Number(this.P.hold) || 2.2));
  private speed = Math.min(2400, Math.max(400, Number(this.P.speed) || 936));
  /** The part the marker rings, in the target picture's px, when one is given (or a drawn target's named part). */
  private spot: Rect | null = null;
  /** With no spot: the held picture's busiest part (shares of the picture), where a hand rings what it sees. */
  private busy: Rect | null = null;
  /** Each picture's letterbox cut off (shares of it [x, y, w, h]), by its media's name (a still's url, the clip's dir). */
  private boxes = new Map<string, Rect>();
  /** A card whose picture another card shows too: pushed in on its own part (zoom, focus as shares). */
  private looks = new Map<number, { zoom: number; focus: [number, number] }>();
  private ink = L.accent;
  /** The marker's hand: seeded by the note, so each subject's ring, arrow and timecode are its own. */
  private seed = [...String(this.P.note ?? this.P.word ?? '')].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
  /** The cards' own pictures (by card): a still, or the subject drawn; a card without one shows the clip. */
  private pics = new Map<number, Media>();
  /** The cards drawn flat (by card): their parts' places, for a spot named by a part. */
  private flats = new Map<number, FlatScene>();
  private frozenAt: number | undefined;
  /** Each card's words, fitted once: its title's size and lines, its line, its figures and tags. */
  private heads: Head[] = [];
  /** The cards' header (the tallest card's words) and their whole height. */
  private headH = 0;
  private ch = FOOT - TOP;
  /** The note's place beside the ring, laid out on the first frame that has the ring. */
  private note: Note | null = null;

  override async init() {
    this.clip = this.P.clip ? await Footage.load(String(this.P.clip)) : null;
    if (!this.P.word) console.warn('example-freeze: no word: it freezes 3 s in');
    // (a supplied word that resolves nowhere is a stale or misspelled anchor, not a 3 s freeze)
    else if (this.said(this.P.word) === undefined) console.warn(`example-freeze: word '${String(this.P.word).slice(0, 40)}' is not said: it freezes 3 s in instead`);
    this.at = this.said(this.P.word) ?? this.ctx.start + 3;
    for (const [k, q] of this.cards.entries()) {
      if (q.draw && typeof q.draw === 'object') this.pics.set(k, await this.drawn(q.draw, k));
      else if (q.pic) this.pics.set(k, await loadImage(String(q.pic)));
      else if (!this.clip) throw new Error(`example-freeze: card ${k + 1} has no picture: give it a draw or a pic (there is no clip)`);
    }
    // the clip's frame it freezes on, found in the clip by its pixels (a target with its own picture holds on that)
    if (this.clip && this.P.frame && !this.pics.has(this.target)) {
      const found = await this.find(String(this.P.frame));
      if (found === undefined) console.warn(`example-freeze: ${this.P.frame} not read: the target shows its own moment`);
      else this.frozenAt = found;
    }
    this.readSpot();
    await this.clipSpot();
    await this.readPictures();
    this.fitHeads();
  }

  /** A card's flat picture (its parts in a SHEET drawing) drawn once into a canvas, as media. */
  private async drawn(pic: FlatPicture, k: number) {
    const cv = document.createElement('canvas');
    cv.width = Math.round(SHEET[0] * SHEET_PX); cv.height = Math.round(SHEET[1] * SHEET_PX);
    const c = cv.getContext('2d')!;
    c.scale(SHEET_PX, SHEET_PX);
    const flat = new FlatScene({ ground: GROUND, ...pic }, { frame: [0, 0, SHEET[0], SHEET[1]], seed: 3 + k * 5 });
    flat.draw(c, 0);
    this.flats.set(k, flat);
    return canvasMedia(cv, `card ${k + 1}, drawn`);
  }

  /** The spot in the target picture's px: a drawn part by its name (a drawn target's first named part when none is given), or the box given. */
  private readSpot() {
    const s = this.P.spot, flat = this.flats.get(this.target);
    if (flat) {
      const names = ((this.cards[this.target]!.draw?.parts ?? []) as { name?: string }[]).map((p) => p?.name).filter((n): n is string => typeof n === 'string' && !!n);
      const a = flat.anchor(typeof s === 'string' ? s : names[0]);
      if (typeof s === 'string' && !a) console.warn(`example-freeze: the target's drawing has no part named "${s}" (it has ${names.join(', ') || 'none'})`);
      if (a) { const [x0, y0, x1, y1] = a.box; this.spot = [x0 * SHEET_PX, y0 * SHEET_PX, (x1 - x0) * SHEET_PX, (y1 - y0) * SHEET_PX]; return; }
    }
    if (Array.isArray(s) && s.length === 4 && s.every(Number.isFinite) && s[2] > 0 && s[3] > 0) {
      const k = flat ? SHEET_PX : 1;
      this.spot = [s[0] * k, s[1] * k, s[2] * k, s[3] * k];
    }
  }

  /** The spot given on the `frame` still, read in the clip's px (the still may be larger than the clip's frames). */
  private async clipSpot() {
    if (!this.spot || !this.clip || this.pics.has(this.target) || !this.P.frame) return;
    const still = await loadImage(String(this.P.frame)).catch(() => null);
    // (the spot is in the still's px: without the still there is no scale to the clip's frames, and a 1:1 ring would sit on the wrong place)
    if (!still) { console.warn(`example-freeze: the frame still "${this.P.frame}" cannot be loaded, so the spot cannot be placed on the clip: no ring is drawn`); this.spot = null; return; }
    const kx = still?.w && this.clip.w ? this.clip.w / still.w : 1, ky = still?.h && this.clip.h ? this.clip.h / still.h : 1;
    this.spot = [this.spot[0] * kx, this.spot[1] * ky, this.spot[2] * kx, this.spot[3] * ky];
    still?.tex.dispose();
  }

  /** Every card's words fitted to the card (no word clipped, none past WORDS_FOOT), and the rail's header from the tallest. */
  private fitHeads() {
    const c = this.over.ctx, room = CW - 2 * PAD;
    for (const q of this.cards) {
      // (the title as large as sets it in two lines clear of the place in the set; a word cut only at 38 px)
      let size = 52;
      const fits = () => { c.font = font(F.grotesk(100, 700), size); const ls = wrap(c, q.title, room - 110, 9); return ls.length <= 2 && ls.every((l) => c.measureText(l).width <= room - 110); };
      while (size > 38 && !fits()) size -= 2;
      c.font = font(F.grotesk(100, 700), size);
      const title = wrap(c, q.title, room - 110, 2);
      c.font = font(F.grotesk(100, 500), 38);
      const lines = q.text ? wrap(c, q.text, room, 2) : [];
      this.heads.push({ title, size, lines, rows: (q.rows ?? []).slice(0, 2).map(([a, b]) => [String(a), String(b)]), tags: (q.tags ?? []).slice(0, 2).map(String) });
    }
    this.headH = Math.min((WORDS_FOOT - TOP) / K, Math.max(...this.heads.map((h) => headLayout(h).h)));
  }

  override dispose() { this.under.texture.dispose(); this.over.texture.dispose(); for (const m of this.pics.values()) m.tex.dispose(); }

  /** The clip's time (s) whose frame is most like the still at `url` (a 32 x 18 grey grid apart), or undefined when it is not read. */
  private async find(url: string) {
    const clip = this.clip!, g = document.createElement('canvas'); g.width = 32; g.height = 18;
    const gc = g.getContext('2d', { willReadFrequently: true })!;
    const grid = async (u: string) => {
      // (never response.blob(): Chrome keeps those for the page's life, and a clip's frames fill its 2 GB blob storage)
      const b = await createImageBitmap(new Blob([await (await fetch(u)).arrayBuffer()]), { resizeWidth: 32, resizeHeight: 18, resizeQuality: 'medium' });
      gc.drawImage(b, 0, 0); b.close();
      const d = gc.getImageData(0, 0, 32, 18).data, l = new Float32Array(32 * 18);
      for (let i = 0; i < l.length; i++) l[i] = 0.2126 * d[i * 4]! + 0.7152 * d[i * 4 + 1]! + 0.0722 * d[i * 4 + 2]!;
      return l;
    };
    try {
      const ref = await grid(url);
      let best = Infinity, at: number | undefined;
      for (let i = 0; i < clip.frames; i++) {
        const l = await grid(clip.url(i / clip.fps)), e = l.reduce((sum, v, j) => sum + (v - ref[j]!) ** 2, 0);
        if (e < best) { best = e; at = i / clip.fps; }
      }
      return at;
    } catch { return undefined; }
  }

  /** A picture's 48 x 27 luma grid (null when it is not read). */
  private async grid(url: string, gw = 48, gh = 27) {
    const g = document.createElement('canvas'); g.width = gw; g.height = gh;
    const gc = g.getContext('2d', { willReadFrequently: true })!;
    try {
      const b = await createImageBitmap(new Blob([await (await fetch(url)).arrayBuffer()]), { resizeWidth: gw, resizeHeight: gh, resizeQuality: 'medium' });
      gc.drawImage(b, 0, 0); b.close();
      const d = gc.getImageData(0, 0, gw, gh).data, l = new Float32Array(gw * gh);
      for (let i = 0; i < l.length; i++) l[i] = 0.2126 * d[i * 4]! + 0.7152 * d[i * 4 + 1]! + 0.0722 * d[i * 4 + 2]!;
      return l;
    } catch { return null; }
  }
  /**
   * The shares of a video frame's top and bottom that carry burnt-in words (a title, a subtitle, a channel's banner),
   * read from its 96 x 54 luma: a band of rows within the top 30% or the bottom 35% whose sideways contrast runs past
   * twice the frame's median row (lettering is all edges) with plain picture just inside it.
   */
  private static burnt(l: Float32Array): [number, number] {
    const W = 96, H = 54, e = Array.from({ length: H }, (_, y) => { let s = 0; for (let x = 1; x < W; x++) s += Math.abs(l[y * W + x]! - l[y * W + x - 1]!); return s / (W - 1); });
    const med = [...e].sort((a, b) => a - b)[H >> 1]!, loud = (y: number) => e[y]! > Math.max(2 * med, 6), calm = (y: number) => e[y]! < 1.4 * med + 2;
    let top = 0, bottom = 0;
    for (let y = Math.floor(H * 0.3); y >= 0; y--) if (loud(y)) { if (calm(Math.min(H - 1, y + 1)) || calm(Math.min(H - 1, y + 2))) top = (y + 1.5) / H; break; }
    for (let y = Math.ceil(H * 0.65); y < H; y++) if (loud(y)) { if (calm(Math.max(0, y - 1)) || calm(Math.max(0, y - 2))) bottom = (H - y + 1.5) / H; break; }
    return [Math.min(0.32, top), Math.min(0.38, bottom)];
  }
  /**
   * The same shares found by the lettering itself, read from a 320 x 180 luma: rows where many pixels are type's
   * extremes (near white beside near black, or near black beside near white, a subtitle's outlined letters, a title
   * on its plate) in a band at least 3 rows tall whose outer edge is in the top 30% or the bottom 40%. A subtitle over
   * a busy picture has no plain row beside it, so this finds what `burnt` cannot.
   */
  static lettering(l: Float32Array): [number, number] {
    const W = 320, H = 180, hot: boolean[] = [];
    for (let y = 0; y < H; y++) {
      let n = 0;
      for (let x = 2; x < W - 2; x++) {
        const i = y * W + x, v = l[i]!, a = l[i - 2]!, b = l[i - 1]!, c = l[i + 1]!, d = l[i + 2]!;
        if ((v > 215 && Math.min(a, b, c, d) < 80) || (v < 50 && Math.max(a, b, c, d) > 200)) n++;
      }
      hot.push(n / W > 0.035);
    }
    let top = 0, bottom = 0;
    for (let y = 0; y < H; y++) {
      if (!hot[y]) continue;
      let e = y;
      while (e + 1 < H && (hot[e + 1] || (e + 2 < H && hot[e + 2]))) e += hot[e + 1] ? 1 : 2;
      if (e - y >= 2) { if (e < H * 0.3) top = Math.max(top, (e + 3) / H); if (y > H * 0.6) bottom = Math.max(bottom, (H - y + 3) / H); }
      y = e;
    }
    return [Math.min(0.32, top), Math.min(0.4, bottom)];
  }
  /** The picture's letterbox: the rows and columns at its edges that are near black (a video's bars), cut off. */
  private static bars(l: Float32Array): Rect {
    const W = 48, H = 27, row = (y: number) => { let m = 0; for (let x = 0; x < W; x++) m = Math.max(m, l[y * W + x]!); return m; }, col = (x: number) => { let m = 0; for (let y = 0; y < H; y++) m = Math.max(m, l[y * W + x]!); return m; };
    let y0 = 0, y1 = H - 1, x0 = 0, x1 = W - 1;
    while (y0 < H / 3 && row(y0) < 24) y0++;
    while (y1 > (2 * H) / 3 && row(y1) < 24) y1--;
    while (x0 < W / 3 && col(x0) < 24) x0++;
    while (x1 > (2 * W) / 3 && col(x1) < 24) x1--;
    return [x0 / W, y0 / H, (x1 + 1 - x0) / W, (y1 + 1 - y0) / H];
  }
  /**
   * Every photographed picture's bars (the clip's: the least cut over the frames its cards show), the held picture's
   * busiest part, and its own part for every card that would show a picture another card shows (the clip's cards
   * other than the target, a still given twice): pushed in on its busiest part. A drawn picture has none of these.
   */
  private async readPictures() {
    const clip = this.clip, n = this.cards.length, base = (k: number) => (k === this.target && this.frozenAt !== undefined ? this.frozenAt : Number.isFinite(this.cards[k]!.at) ? Number(this.cards[k]!.at) : clip ? (k / n) * clip.seconds : 0);
    const own = (k: number) => this.pics.has(k);
    const seen = new Map<string, number>();
    // (the clip's burnt-in words: a band found in at least half of 8 frames across it, so one busy frame cuts nothing)
    const votes = clip ? await Promise.all(Array.from({ length: 8 }, async (_, i) => {
      const u = clip.url(((i + 0.5) / 8) * clip.seconds, true), f = await this.grid(u, 96, 54), g = await this.grid(u, 320, 180);
      const a = f ? ExampleFreeze.burnt(f) : [0, 0], b = g ? ExampleFreeze.lettering(g) : [0, 0];
      return [Math.max(a[0]!, b[0]!), Math.max(a[1]!, b[1]!)];
    })) : [];
    const cut = [0, 1].map((j) => votes.map((v) => v[j]!).sort((a, b) => b - a)[3] ?? 0);
    for (let k = 0; k < n; k++) {
      if (this.flats.has(k)) continue;
      const url = own(k) ? String(this.cards[k]!.pic) : clip!.url(base(k), true), key = own(k) ? url : clip!.dir, l = await this.grid(url);
      if (l) {
        const b = ExampleFreeze.bars(l), was = this.boxes.get(key);
        // (a found video's burnt-in words cut off with its bars)
        if (!own(k)) { const y0 = Math.max(b[1], cut[0]!), y1 = Math.min(b[1] + b[3], 1 - cut[1]!); if (y1 - y0 > 0.4) { b[1] = y0; b[3] = y1 - y0; } }
        const x0 = Math.min(b[0], was?.[0] ?? 1), y0 = Math.min(b[1], was?.[1] ?? 1), x1 = Math.max(b[0] + b[2], was ? was[0] + was[2] : 0), y1 = Math.max(b[1] + b[3], was ? was[1] + was[3] : 0);
        this.boxes.set(key, [x0, y0, x1 - x0, y1 - y0]);
        if (k === this.target && !this.spot) {
          // (the busiest part inside the bars, toward the middle: a hand rings what it sees there)
          const [bx, by, bw, bh] = busiestBox(l, 48, 27, 0.4, 0.44, 0.5), ix = Math.max(b[0], bx), iy = Math.max(b[1], by);
          this.busy = [ix, iy, Math.min(bx + bw, b[0] + b[2]) - ix, Math.min(by + bh, b[1] + b[3]) - iy];
        }
      }
      const times = seen.get(key) ?? 0;
      seen.set(key, times + 1);
      // (pushed in on its own busiest part: the subject, never an empty corner)
      const [fx, fy, fw, fh] = l ? busiestBox(l, 48, 27, 0.4, 0.44, 0.35) : [0.3, 0.3, 0.4, 0.4];
      if (k !== this.target && (times || !own(k))) this.looks.set(k, { zoom: 1.3, focus: [fx + fw / 2, fy + fh / 2] });
    }
  }

  /** The rail's offset (px) at film time t: flowing in at speed, stopped dead on the word, one card's catch-up after the hold, then at rest. */
  private rail(t: number) {
    const end = this.at + this.hold;
    if (t < this.at) return -(t - this.at) * this.speed * K;
    if (t < end) return 0;
    return -PITCH * K * smootherstep(0, 1, (t - end) / THAW);
  }
  private moving(t: number) { return t < this.at || (t >= this.at + this.hold && t < this.at + this.hold + THAW); }

  /** The picture's time under the freeze (it stops dead with the rail and catches up after it). */
  private pictureT(t: number) { return freezeTime(t, this.at, this.hold); }
  /**
   * Rail card j's (card k's) clip time at picture time tp: the card's own moment when it is centred (the target's on
   * the freeze, its frozen frame; one before it as it passes the middle; the next as it lands after the thaw), played
   * on either side of it, looped.
   */
  private clipTime(j: number, k: number, tp: number) {
    const own = this.cards[k]!.at, n = this.cards.length;
    const base = k === this.target && this.frozenAt !== undefined ? this.frozenAt : Number.isFinite(own) ? Number(own) : (k / n) * this.clip!.seconds;
    const centred = j <= this.target ? this.at - ((this.target - j) * PITCH) / this.speed : this.at + this.hold + THAW + (j - this.target - 1) * 2;
    return base + (tp - centred);
  }
  /** The rail's cards on screen at t: { j (its place on the rail), k (its card), x (its left) }. */
  private visible(t: number, margin = 0) {
    const off = this.rail(t), out: { j: number; k: number; x: number }[] = [], n = this.cards.length;
    const j0 = Math.floor((-CW * K - margin - CX0 - off) / (PITCH * K)) + this.target, j1 = Math.ceil((W + margin - CX0 - off) / (PITCH * K)) + this.target;
    for (let j = j0; j <= j1; j++) {
      const x = CX0 + (j - this.target) * PITCH * K + off;
      if (x < W + margin && x + CW * K > -margin) out.push({ j, k: ((j % n) + n) % n, x });
    }
    return out;
  }

  override prepare(t: number) {
    if (!this.clip) return;
    const tp = this.pictureT(t);
    return this.clip.prepare(this.visible(t, 240).filter(({ k }) => !this.pics.has(k)).map(({ j, k }) => this.clipTime(j, k, tp)), true);
  }
  override release() { this.clip?.release(); }

  /**
   * The marks' times from the freeze (s): the source's order (the ring, the arrow, the note, its underline) spread by
   * a hand over the hold, all in by 0.45 s before the ink lifts; focus in and out, the ink's fade.
   */
  private beats(t: number) {
    const at = this.at, end = at + this.hold, k = clamp((this.hold - 0.8) / 1.4, 0.55, 1);
    const focus = rampAt(t, at, 10 * FR, SHOT.snappy) * (1 - rampAt(t, end - 8 * FR, 12 * FR, SHOT.swift));
    const fade = 1 - rampAt(t, end - 8 * FR, 8 * FR, SHOT.out);
    // (the marks stay on the card as the rail lets it go, a review's ink riding its card, and lift once it has landed)
    const ink = 1 - rampAt(t, end + THAW, 12 * FR, SHOT.out);
    const ringAt = at + 9 * FR, ringDur = 0.5 * k, arrowAt = ringAt + ringDur - 0.06, noteAt = arrowAt + 0.12;
    return { at, end, focus: t >= at ? focus : 0, fade, ink, frozen: t >= at && t < end, ringAt, ringDur, arrowAt, noteAt, noteDur: 0.6 * k, lineAt: noteAt + 0.62 * k };
  }

  /** Card j's rect at t, the target lifted 16 px and 3% on the focus. */
  private cardRect(x: number, isT: boolean, focus: number): Rect {
    const lift = isT ? focus : 0, s = 1 + 0.03 * lift, w = CW * K * s, h = this.ch * s;
    return [x + (CW * K) / 2 - w / 2, TOP + this.ch / 2 - h / 2 - 16 * K * lift, w, h];
  }
  private picRect([x, y, w, h]: Rect): Rect {
    const s = w / CW;
    return [x + INSET * s, y + this.headH * s, w - 2 * INSET * s, h - (this.headH + INSET) * s];
  }
  private view(rect: Rect, focus: number, isT: boolean, m: Media, k: number): View {
    const drain = isT ? 0 : focus, b = this.boxes.get(m.name ?? ''), look = this.looks.get(k);
    const crop: Rect | undefined = b ? [b[0] * m.w, b[1] * m.h, b[2] * m.w, b[3] * m.h] : undefined;
    // (every picture fills its card, its video's bars and burnt-in words cut off; a second card on the same picture
    // pushes in on its own busiest part; the held picture pushes in up to 1.3x on the part it rings while it is held)
    const part = this.spot ? [this.spot[0] + this.spot[2] / 2, this.spot[1] + this.spot[3] / 2] : this.busy ? [(this.busy[0] + this.busy[2] / 2) * m.w, (this.busy[1] + this.busy[3] / 2) * m.h] : null;
    // (never past 2.4 screen px a source px: a small clip pushed further is mush, and the ringed part must read)
    const cover = Math.max(rect[2] / (crop?.[2] ?? m.w), rect[3] / (crop?.[3] ?? m.h)), push = Math.max(0, Math.min(0.3, 2.4 / cover - 1));
    const zoomed: { zoom?: number; focus?: [number, number] } = isT && part && focus > 0 ? { zoom: 1 + push * focus, focus: part as [number, number] } : look ? { zoom: look.zoom, focus: [look.focus[0] * m.w, look.focus[1] * m.h] } : {};
    if (crop && zoomed.focus) {
      // (a push-in stays inside the cut: the engine only keeps a window inside the whole picture, words and bars included)
      const s = Math.max(rect[2] / crop[2], rect[3] / crop[3]) * zoomed.zoom!, hw = rect[2] / s / 2, hh = rect[3] / s / 2;
      zoomed.focus = [clamp(zoomed.focus[0], crop[0] + hw, crop[0] + crop[2] - hw), clamp(zoomed.focus[1], crop[1] + hh, crop[1] + crop[3] - hh)];
    }
    return { rect, fit: 'cover', radius: 14 * K, crop, ...zoomed, grade: { contrast: 1.04, sat: 1 - 0.9 * drain }, opacity: 1 - 0.5 * drain };
  }
  /**
   * The ring round the part on the held picture, [cx, cy, rx, ry] on screen: the spot, else the picture's busiest
   * part, ringed a little wide, kept on its picture (a part filling the pushed-in picture is ringed at its edge, not
   * over the card's words); with neither, the picture itself.
   */
  private ringBox(m: Media, v: View): Rect {
    const pr = v.rect!, spot: Rect | null = this.spot ?? (this.busy && [this.busy[0] * m.w, this.busy[1] * m.h, this.busy[2] * m.w, this.busy[3] * m.h]);
    if (!spot) return [pr[0] + pr[2] / 2, pr[1] + pr[3] / 2, pr[2] * 0.46, pr[3] * 0.46];
    const [sx, sy, sw, sh] = spot, a = toScreen(m, v, [sx, sy]), b = toScreen(m, v, [sx + sw, sy + sh]);
    const x0 = Math.max(pr[0] + 30 * K, a[0]), y0 = Math.max(pr[1] + 30 * K, a[1]), x1 = Math.min(pr[0] + pr[2] - 30 * K, b[0]), y1 = Math.min(pr[1] + pr[3] - 30 * K, b[1]);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    return [cx, cy, Math.min(Math.max(90 * K, ((x1 - x0) / 2) * 1.26), cx - pr[0] + 8 * K, pr[0] + pr[2] + 8 * K - cx), Math.min(Math.max(80 * K, ((y1 - y0) / 2) * 1.26), cy - pr[1] + 8 * K, pr[1] + pr[3] + 8 * K - cy)];
  }

  /** The porcelain stage (the source's Stage: its gradient, key light from the top, the teal fill from below, the horizon's glow) and the rail's contact shadow. */
  private stage(c: CanvasRenderingContext2D) {
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, L.bg[0]!); g.addColorStop(0.52, L.bg[1]!); g.addColorStop(1, L.bg[2]!);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    const glow = (x: number, y: number, rx: number, ry: number, col: string) => {
      c.save(); c.translate(x, y); c.scale(1, ry / rx);
      const r = c.createRadialGradient(0, 0, 0, 0, 0, rx);
      r.addColorStop(0, col); r.addColorStop(0.7, col.replace(/[\d.]+\)$/, '0)')); r.addColorStop(1, col.replace(/[\d.]+\)$/, '0)'));
      c.fillStyle = r; c.fillRect(-rx, -rx, 2 * rx, 2 * rx); c.restore();
    };
    glow(W / 2, (H * 192) / 1920, 0.58 * W, 0.62 * H, 'rgba(255,255,255,0.9)');
    glow(W / 2, H, 0.5 * W, 0.46 * H, 'rgba(0,179,154,0.1)');
    glow(W / 2, 0.86 * H, 0.6 * W, 0.09 * H, 'rgba(255,255,255,0.5)');
    // (a faint cool contact band under the rail: the cards stand on the stage)
    glow(W / 2, TOP + this.ch + 26 * K, 0.6 * W, 60 * K, `rgba(${L.shadow},0.08)`);
  }

  /** A card's body: the source's two soft shadows (contact and ambient, deeper when lifted) and its white face. */
  private drawBody(c: CanvasRenderingContext2D, [x, y, w, h]: Rect, lift: number, alpha: number) {
    c.save();
    c.globalAlpha = alpha;
    c.shadowColor = `rgba(${L.shadow},${0.22 + 0.14 * lift})`; c.shadowBlur = 60 + 40 * lift; c.shadowOffsetY = 24 + 26 * lift;
    c.fillStyle = '#ffffff';
    c.beginPath(); c.roundRect(x, y, w, h, 18 * K); c.fill();
    c.shadowColor = `rgba(${L.shadow},0.08)`; c.shadowBlur = 4; c.shadowOffsetY = 2;
    c.fill();
    c.shadowColor = 'transparent';
    c.strokeStyle = L.line; c.lineWidth = 1.5;
    c.beginPath(); c.roundRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5, 18 * K); c.stroke();
    c.restore();
  }
  /** A card's words over its picture: its place in the set, its title, its line, its figures and tags. */
  private drawWords(c: CanvasRenderingContext2D, k: number, [x, y, w]: Rect, alpha: number, mark: boolean) {
    const s = w / CW, h = this.heads[k]!;
    c.save();
    c.globalAlpha = alpha;
    c.translate(x, y); c.scale(s, s);
    c.textBaseline = 'alphabetic';
    const put = (text: string, tx: number, ty: number, size: number, fam: string, color: string, align: CanvasTextAlign = 'left') => {
      c.font = font(fam, size); c.fillStyle = color; c.textAlign = align; c.fillText(text, tx, ty);
      if (!mark) return;
      const tw = c.measureText(text).width, x0 = align === 'right' ? tx - tw : tx;
      markCanvas(c, { text, box: [x0, ty - size * 0.74, x0 + tw, ty + size * 0.2], color: cssLinear(color) ?? [0, 0, 0], family: fam, kind: 'label' });
    };
    put(`${k + 1} / ${this.cards.length}`, CW - PAD, PAD + 30, 30, F.mono(500), L.ink3, 'right');
    const at = headLayout(h);
    h.title.forEach((ln, i) => put(ln, PAD, at.titles[i]!, h.size, F.grotesk(100, 700), L.ink));
    h.lines.forEach((ln, i) => put(ln, PAD, at.lines[i]!, 38, F.grotesk(100, 500), L.ink2));
    // the figures (a name and its value) and the tags, one row
    let tx = PAD;
    const ty = at.row ?? 0;
    for (const [key, value] of h.rows) {
      c.font = font(F.grotesk(100, 500), 34);
      const kw = c.measureText(key).width;
      c.font = font(F.grotesk(100, 700), 38);
      if (tx + kw + 12 + c.measureText(value).width > CW - PAD) break;
      put(key, tx, ty, 34, F.grotesk(100, 500), L.ink3);
      put(value, tx + kw + 12, ty, 38, F.grotesk(100, 700), L.ink);
      tx += kw + 12 + c.measureText(value).width + 34;
    }
    for (const tag of h.tags) {
      c.font = font(F.grotesk(100, 500), 32);
      const tw = c.measureText(tag).width;
      if (tx + tw + 32 > CW - PAD) break;
      c.fillStyle = 'rgba(47,91,255,0.08)';
      c.beginPath(); c.roundRect(tx, ty - 34, tw + 32, 48, 24); c.fill();
      put(tag, tx + 16, ty, 32, F.grotesk(100, 500), L.accent);
      tx += tw + 44;
    }
    c.restore();
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, P = this.P;
    // (its layers are drawn on each motion-blur sub-frame: the rail at speed and its catch-up blur as GL does)
    const moving = this.moving(f.t), tb = this.under.at(f);
    const B = this.beats(tb), cards = this.visible(tb);
    if (this.under.stale(tb)) {
      const c = this.under.ctx;
      this.under.clear();
      this.stage(c);
      // (the target last: lifted over its neighbours)
      for (const { j, x } of [...cards].sort((a, b) => Number(a.j === this.target) - Number(b.j === this.target))) {
        const isT = j === this.target;
        this.drawBody(c, this.cardRect(x, isT, B.focus), isT ? B.focus : 0, isT ? 1 : 1 - 0.5 * B.focus);
      }
      this.under.upload();
    }
    this.ctx.comp.draw(r, this.under.texture, out);

    // the pictures: each card's own (the clip at its own moment), filling it, stopped with the rail; the others drained on the freeze
    const tp = this.pictureT(f.t);
    let held: { m: Media; k: number } | null = null;
    for (const { j, k, x } of this.visible(f.t)) {
      const isT = j === this.target, rect = this.picRect(this.cardRect(x, isT, B.focus)), own = this.pics.get(k);
      const m = own ?? this.clip!.at(this.clipTime(j, k, tp), true), v = this.view(rect, B.focus, isT, m, k);
      // the held picture dims round the ringed part as the ring goes on (a replay's spotlight): drawn darker and
      // drained, the part drawn again at full through a soft-edged stadium in the ring's place
      const dim = isT ? rampAt(tb, B.ringAt, 0.5, SHOT.out) * B.fade : 0;
      if (dim > 0.001) {
        const g = v.grade ?? {}, [cx, cy, rx, ry] = this.ringBox(m, v);
        drawMedia(r, out, m, { ...v, grade: { ...g, exposure: 1 - 0.7 * dim, sat: (g.sat ?? 1) * (1 - 0.55 * dim) } });
        drawMedia(r, out, m, { ...v, clip: { box: [cx - rx * 0.96, cy - ry * 0.96, rx * 1.92, ry * 1.92], radius: Math.min(rx, ry) * 0.96, feather: 36 } });
      } else drawMedia(r, out, m, v);
      if (isT) held = { m, k };
    }

    if (this.over.stale(tb)) {
      const c = this.over.ctx;
      this.over.clear();
      for (const { j, k, x } of cards) {
        const isT = j === this.target;
        this.drawWords(c, k, this.cardRect(x, isT, B.focus), isT ? 1 : 1 - 0.5 * B.focus, !moving);
      }
      // the chip and its timecode (stopped on the freeze), a moment of its own film's
      const base = 40 + (this.seed % 2700);
      if (P.hud) liveChip(c, SAFE.left, CHIP_Y, B.frozen, timecode(this.pictureT(frameIdx(SUBFRAME.k >= 0 && Number.isFinite(SUBFRAME.t) ? SUBFRAME.t : f.t) / FPS) - this.ctx.start, base), { color: this.ink, ink: L.ink2, plate: 'rgba(13,19,36,0.06)', size: 30 * K });
      // the review's name over the rail, giving way on the freeze
      if (P.title && B.focus < 1) {
        c.save();
        c.globalAlpha = 1 - B.focus;
        let ts = 46 * K, title = String(P.title);
        c.font = font(F.grotesk(100, 700), ts);
        while (ts > 36 * K && c.measureText(title).width > SAFE.right - SAFE.left) { ts -= 2; c.font = font(F.grotesk(100, 700), ts); }
        title = wrap(c, title, SAFE.right - SAFE.left, 1)[0] ?? '';
        c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = L.ink;
        c.fillText(title, SAFE.left, TITLE_Y);
        if (B.focus === 0) markCanvas(c, { text: title, box: [SAFE.left, TITLE_Y - ts * 0.74, SAFE.left + c.measureText(title).width, TITLE_Y + ts * 0.2], color: cssLinear(L.ink) ?? [0, 0, 0], family: F.grotesk(100, 700), kind: 'label', size: ts });
        c.restore();
      }
      const target = cards.find((q) => q.j === this.target);
      if (tb >= B.at && target) {
        const card = this.cardRect(target.x, true, B.focus);
        // the marks, by a hand across the hold, in the source's order: the ring, the arrow off it, the note written
        // beside it, its underline; caught anywhere in the hold, a mark is being made
        if (tb >= B.ringAt && B.ink > 0.001 && held) {
          const box = this.ringBox(held.m, this.view(this.picRect(card), B.focus, true, held.m, held.k));
          const hand = (k: number) => k * k * (3 - 2 * k);
          c.save();
          c.globalAlpha = B.ink;
          // (a light under-stroke first, as a marker on a screenshot is drawn: the cobalt reads over any picture)
          circle(c, box[0], box[1], box[2], box[3], tb, B.ringAt, { color: 'rgba(255,255,255,0.85)', width: 19 * K, seed: this.seed, dur: B.ringDur, ease: hand });
          circle(c, box[0], box[1], box[2], box[3], tb, B.ringAt, { color: this.ink, width: 11 * K, seed: this.seed, dur: B.ringDur, ease: hand });
          if (P.note) this.drawNote(c, String(P.note), box, tb, B, target.x - CX0);
          c.restore();
        }
        // the comment pin the marks leave on the card's corner, kept as the rail lets go
        if (tb >= B.end - 8 * FR) commentPin(c, card[0] + card[2] - 4, card[1] + 4, spring(tb - (B.end - 8 * FR), 0.6, 2.4), '1', { color: this.ink, r: 28 * K });
        // the pause, said by the frame: the brackets (the chip says PAUSED); the shutter's flash over its first 4 frames
        if (P.hud) heldFrame(c, tb, B.at, B.end - 8 * FR, { color: this.ink, label: null });
        const flash = 1 - rampAt(tb, B.at, 4 * FR, SHOT.out);
        if (flash > 0.001) { c.fillStyle = `rgba(255,255,255,${0.7 * flash})`; c.fillRect(0, 0, W, H); }
      }
      this.over.upload();
    }
    this.ctx.comp.draw(r, this.over.texture, out);
    return { bloom: 0.06, bloomThreshold: 1.8, ca: 0 };
  }

  /**
   * The marker's note beside the ring (its place found once, for the picture fully pushed in): one short arrow off
   * the note's edge nearest the ring into the ring's side facing it, bowed by the hand; the note written line by line
   * in the marker's own hand on a white under-stroke (it reads over any picture), then underlined.
   */
  private drawNote(c: CanvasRenderingContext2D, text: string, ring: Rect, t: number, B: ReturnType<ExampleFreeze['beats']>, dx = 0) {
    if (!this.note) {
      const k = this.target, held = this.pics.get(k) ?? this.clip!.at(this.clipTime(k, k, this.pictureT(this.at)), true);
      const pic = this.picRect(this.cardRect(CX0, true, 1));
      this.note = placeNote(text, this.ringBox(held, this.view(pic, 1, true, held, k)), pic);
    }
    // (laid out for the held card; `dx` its slide since, the note riding it)
    const n = { ...this.note, x: this.note.x + dx }, nb = noteBox(n), [cx, cy, rx, ry] = ring;
    const from: P = [clamp(cx, nb[0] + 18, nb[2] - 18), clamp(cy, nb[1] + 6, nb[3] + 34)];
    const d = Math.hypot(cx - from[0], cy - from[1]) || 1, tail: P = [from[0] + ((cx - from[0]) / d) * 10, from[1] + ((cy - from[1]) / d) * 10];
    const ang = Math.atan2((tail[1] - cy) / ry, (tail[0] - cx) / rx), tip: P = [cx + Math.cos(ang) * rx * 1.05, cy + Math.sin(ang) * ry * 1.05];
    const len = Math.hypot(tip[0] - tail[0], tip[1] - tail[1]), side = this.seed & 1 ? 1 : -1;
    // (a note written inside its ring needs no arrow)
    const inside = (((nb[0] + nb[2]) / 2 - cx) / rx) ** 2 + (((nb[1] + nb[3]) / 2 - cy) / ry) ** 2 < 1;
    if (len > 26 && !inside) {
      const bend: P = [(tail[0] + tip[0]) / 2 - ((tip[1] - tail[1]) / len) * len * 0.28 * side, (tail[1] + tip[1]) / 2 + ((tip[0] - tail[0]) / len) * len * 0.28 * side];
      for (const [color, width] of [['rgba(255,255,255,0.85)', 16], [this.ink, 8]] as const) arrow(c, tail, tip, t, B.arrowAt, { color, width, bend, dur: 9 * FR, ease: SHOT.out, seed: this.seed });
    }
    const chars = n.lines.join('').length;
    let t0 = B.noteAt;
    n.lines.forEach((ln, i) => {
      const dur = (B.noteDur * ln.length) / chars, y = n.top + n.size * 0.78 + i * n.size * LEAD;
      for (const [color, extra, texture] of [['#ffffff', 13, true], [this.ink, 0, false]] as const) inkWrite(c, ln, n.x, y, t, t0, { size: n.size, color, width: n.size * 0.11 + extra, dur, align: n.align, texture, font: HAND });
      t0 += dur;
    });
    // (the underline under its last line, as wide as that line)
    const last = n.lines.at(-1)!, w = inkWidth(last, n.size, HAND), x0 = n.align === 'left' ? n.x : n.align === 'right' ? n.x - w : n.x - w / 2, y = n.top + n.size * 0.78 + (n.lines.length - 1) * n.size * LEAD + 20;
    underline(c, x0 - 4, x0 + w + 8, y, t, B.lineAt, { color: 'rgba(255,255,255,0.85)', width: 16, dur: 10 * FR, ease: SHOT.swift });
    underline(c, x0 - 4, x0 + w + 8, y, t, B.lineAt, { color: this.ink, width: 8, dur: 10 * FR, ease: SHOT.swift });
  }
}
