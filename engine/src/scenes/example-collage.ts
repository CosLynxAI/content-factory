// EXAMPLE (a starting point, not a look): CUT PAPER: AN EDITORIAL COLLAGE OF THE STORY'S OWN PHOTOS AND WORDS. The editorial collage of a Vox explainer, built from the
// story's own photos and words with the collage kit (graphics/props.ts), each station filling the frame from its
// headline down to the picture's foot (FLOOR, over the caption band), the table running on under the band. On a table of charcoal card (or cream, or kraft) the headline lands across the top in capitals cut from one
// mustard card, letter by letter (on a light table each on a cut of white paper), broken over two lines rather than
// cropped, as a daub of thick paint is brushed across the table behind the hero: the story's subject cut out of its
// own photo round its outline (placed and sized by the subject itself, never its cut's empty margins), printed in
// black and white, laid down big by hand and taped (one strip still being pressed down), standing at the picture's foot
// on torn bands of coloured card taped on down to the frame's foot; its date is typed on tiles across its top corner. A string is pinned to the
// hero and pulled taut down the table: the camera travels along it (0.9 s) to the second picture, the effect, where
// it is pinned as the picture lands big; a loop of string rings it and its label is typed above it on a swash of
// paint, each capital typed on its own white tile, its last letters still tumbling off the line. Every piece casts the
// shadow of its height, lands on twos as stop motion does and shifts a hair at rest (boil); a picture too small for
// its place prints as a coarse newspaper screen, never its pixels blown up; which side the hero leans to and the
// card's colours are the headline's own (a story's collage is never another's).
// with: any photo, cut-out or clip frame as a print (`print(c, m, shape)`, `cutout(c, printOf(m), rect)`; a clip
//   printed frame by frame with `Footage.load(dir, {canvas: true})`); any kit drawn onto a torn sheet: `piece(c, shape,
//   o, (c) => ...)` (a chart, an object, a map); pieces laid in from off the frame: `lay(t, t0, what, {from, turn})`;
//   an evidence board: `pin` and `strand` between pieces; a piece pinned to a tracked point: `ride(c, {follow, m, view,
//   ct}, () => piece(...))`; the whole board under a `Cam2D` travel (`cam.apply`); the sheet in the channel's colour
//   (`paperGround(c, kind, {tint})`); the cut as paper: `peel(r, f, out, {mode: 'curl' | 'rip', split})`, or `cover`
//   with the brand's logo.
// params: { cutout?: 'media/<file>' (THE HERO: the subject itself caught at work, mid-action (the part moving, the
//   thing in use), cut out round its outline: a transparent PNG cut-out, or a picture on white, 500 px or more on
//   its long side when one is; without one the photo is the hero, a torn print), second?: 'media/<file>' (where the
//   string leads: the effect, the part or the result the mechanism comes to, the one thing the label names, as a
//   cut-out or a photo; another picture than the hero's), photo: 'media/<file>' (the story's photo: with `second`, a
//   torn newspaper print at its foot, a third picture, never the one a cut-out was cut from; without `second`, the
//   second picture itself, printed big and torn), headline?: string (the mechanism's one slam word or two, the verb
//   or the thing, default 'ACCIDENT'), date?: string (a year or a figure typed over the hero, default '1902'),
//   label?: string (exactly what the second picture shows, one to three words, default 'NO IDEA'), look?: 'mono' |
//   'engrave' (how a cut-out is printed: a black and white photograph, the default, or an engraving's lines),
//   ground?: 'slate' | 'cream' | 'kraft' (the table, default slate), words?: string[] (the words the headline, the
//   date, the move down the string and the label land on, in order; without them every 1.2 s), seam?: 'tear' |
//   'rip' | 'peel' (the beat before torn away, ripped in two or peeled off this one over the entries' overlap:
//   0.6-1.2 s straddling the cut; without one, a hard cut) }
// The hero lands 0.3 s in and the first station is whole 0.5 s after the date's word; the string is pinned to the
// hero then and pulled down the table, the camera leaves on the move's word and the second is whole about 1 s
// after the label's. Every word and picture sits above FLOOR at its station: the factory captions the
// narration in y 1366..1496, and only the table and its bands of card run on under them. Stills: one on each station once it is whole (its tape still being pressed, its letters still
// tumbling, its string taut).
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { PALETTE } from '../look';
import { seamInto, peel } from '../engine/seams';
import { loadImage, mediaCanvas, type Media } from '../engine/media';
import { clamp, hash, cadence } from '../engine/util';
import { W, H, REEL, SAFE as FRAME_SAFE, READ_FOOT } from '../format';
import { Board, paperGround, edges, piece, print, printOf, cutout, tape, cutType, tiles, brush, loop, boil, lay, type PaperKind, type PrintStyle } from '../engine/graphics';
import { cutWidth, tilesWidth, strand } from '../engine/graphics/props';
/** This scene's own floor: its words end 24 px over READ_FOOT (the safe area's foot on 9:16, over the caption band). */
const FLOOR = READ_FOOT - 24;

type P = [number, number];
type Rect = [number, number, number, number];

/** The second station's offset down the table, sheet px. */
const DOWN = 1920;
/**
 * The table is laid out on a sheet 1080 px across (a station 1920 tall); the camera fits it to the frame: centred on a
 * wider one, on a short one (16:9) taken back to Z so a station's headline and its picture both stand inside, and off
 * 9:16 the headline's top under the frame's margin. The torn bands of card run out to XL..XR, past whatever the frame shows.
 */
const SHEET = 1080, Z = Math.min(1, H / 1800), CY = REEL ? 960 : 60 + (H / 2 - FRAME_SAFE.top - 10) / Z;
const XL = SHEET / 2 - W / 2 / Z - 80, XR = SHEET / 2 + W / 2 / Z + 80;
/** The picture's foot on the table at each station (the second's camera 2% closer): the bands of card start there. */
const FOOT = CY + (FLOOR - H / 2) / Z, FOOT2 = DOWN + CY + (FLOOR - H / 2) / (1.02 * Z);
/** The hero's box; the second picture's (above a torn print, or alone); the print at its foot. */
const HERO: Rect = [40, 470, 1000, FOOT - 470];
/** A hero wider than tall: across the frame's width (inside it, so its head is never cut off), standing on the bands. */
const HERO_WIDE: Rect = [30, 450, 1020, FOOT - 450];
const ROOM2 = FOOT2 - DOWN - 400;
const SECOND: Rect = [70, DOWN + 400, 940, ROOM2 * 0.78];
const SECOND_ALONE: Rect = [30, DOWN + 400, 1020, ROOM2];
const PRINT: Rect = [330, FOOT2 - ROOM2 * 0.42, 720, ROOM2 * 0.42];
/** The type's width at most: the safe width with room for the letters' tilt. */
const SAFE = 900;
/** The card the hero stands on, and the kraft the second picture does: the colours a headline draws from, all the film's palette. */
const CARDS = [PALETTE.acid, PALETTE.ink2, PALETTE.blood, PALETTE.ember, PALETTE.graphite, PALETTE.signal, PALETTE.ash];
const PAINT = [PALETTE.acid, PALETTE.ember, PALETTE.acid, PALETTE.blood];
/** The headline's card: the accent, as an editorial collage's one slam word is cut. */
const HEAD = PALETTE.signal;
const SPLAT = [PALETTE.acid, PALETTE.acid, PALETTE.blood, PALETTE.acid];
/** The table under it all, each kind's sheet in the film's palette. */
const TABLE: Record<string, string> = { slate: 'ink', cream: 'bone', kraft: 'ash' };
/** A cut-out is a picture with transparency (a PNG cut by the lift gate), or a picture on white. */
const hasAlpha = (m: Media) => {
  const c = mediaCanvas(m).getContext('2d', { willReadFrequently: true })!, w = c.canvas.width, h = c.canvas.height;
  const d = c.getImageData(0, 0, w, h).data;
  for (let i = 3; i < d.length; i += 4 * 97) if (d[i]! < 250) return true;
  return false;
};

/** The box of a cut-out's subject in its own px (its opaque pixels'), so a cut with wide empty margins is placed, sized and pinned by the thing itself. */
function subjectBox(m: Media): Rect {
  const c = mediaCanvas(m).getContext('2d', { willReadFrequently: true })!, w = c.canvas.width, h = c.canvas.height, d = c.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (d[(y * w + x) * 4 + 3]! > 24) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < 0) return [0, 0, w, h];
  const l = Math.max(0, x0 - 4), t = Math.max(0, y0 - 4);
  return [l, t, Math.min(w, x1 + 6) - l, Math.min(h, y1 + 6) - t];
}

/**
 * How a picture prints drawn `k` times its own px: as `look` while its px hold (k up to 1.8; an engraving's lines
 * to 1.4), else as a coarse newspaper screen made at the size it is drawn, its dots about 1.5 of the picture's px
 * (6-14 px on screen): a small photo reads as a newspaper's, never as its pixels blown up into mush.
 */
function styleFor(k: number, look: 'mono' | 'engrave', over = 1): PrintStyle {
  if (k <= (look === 'engrave' ? 1.4 : 1.8)) return { screen: look, cell: look === 'mono' ? 5 : 4, contrast: 1.12 };
  return { screen: 'halftone', cell: Math.round(clamp(1.5 * k, 6, 14) * over), contrast: 1.18, up: true };
}

/** Lines of a phrase: one, or two balanced at a space when one would be set under `min` px at `fit`. */
function lines(text: string, size: (s: string) => number, min: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length < 2 || size(text) >= min) return [text];
  let best = [text], worst = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' '), b = words.slice(i).join(' '), w = Math.max(a.length, b.length);
    if (w < worst) { worst = w; best = [a, b]; }
  }
  return best;
}

/**
 * A point on a print's own ink in the column at fx of its box (or the columns beside it), the first met going up
 * from fy (`down`: going down from it), as 0..1 of the box: a pin or a strip of tape lands on the thing, never beside it.
 */
function onInk(pr: HTMLCanvasElement, fx: number, fy: number, down = false): P {
  const c = pr.getContext('2d', { willReadFrequently: true })!, w = pr.width, h = pr.height, d = c.getImageData(0, 0, w, h).data;
  for (const dx of [0, -0.08, 0.08, -0.16, 0.16, -0.24, 0.24]) {
    const x = Math.round(clamp(fx + dx, 0, 1) * (w - 1));
    for (let y = Math.round(fy * (h - 1)); down ? y < h : y >= 0; y += down ? 3 : -3) if (d[(y * w + x) * 4 + 3]! > 230) return [x / w, y / h];
  }
  return [fx, fy];
}

/** Where this kit's hero stands on screen at rest per view, its room's top and the box its ground covers (tests/heroRoom.test.js). */
export function heroRoom(): Record<string, { hero: [number, number, number, number]; top: number; ground: [number, number, number, number] }> {
  // (each station's box through its camera; its room from under a one-line headline at its largest (or the label's
  // swash), the table and its bands the ground over the whole frame)
  const on = ([x, y, w, h]: Rect, cy: number, z: number): [number, number, number, number] => [(x - SHEET / 2) * z + W / 2, (y - cy) * z + H / 2, (x + w - SHEET / 2) * z + W / 2, (y + h - cy) * z + H / 2];
  return {
    hero: { hero: on(HERO, CY, Z), top: (120 + 250 * 0.74 - CY) * Z + H / 2, ground: [0, 0, W, H] },
    second: { hero: on(SECOND_ALONE, DOWN + CY, 1.02 * Z), top: (250 + 96 * 0.5 - CY) * 1.02 * Z + H / 2, ground: [0, 0, W, H] },
  };
}

export default class ExampleCollage extends Scene {
  // it may open out of the beat before it (f.under) with a paper seam
  override handlesTransition = true;
  private sheet = new Layer2D();
  /** The kraft torn along the frame's edges: fixed to the frame, over the table. */
  private frame = new Layer2D();
  private board!: Board;
  private photo: Media | null = null;
  private second: Media | null = null;
  /** The hero's and the second picture's cut-out prints (null: printed as a torn sheet), their boxes and where the string's pins go. */
  private heroPrint: HTMLCanvasElement | null = null;
  private secPrint: HTMLCanvasElement | null = null;
  private heroBox: Rect = HERO;
  private secBox: Rect = SECOND;
  private pins: [P, P] = [[540, 1400], [540, DOWN + 460]];
  /** Where the hero's two strips of tape go, 0..1 of its box: over its top edge and its foot. */
  private tapes: [P, P] = [[0.14, 0.06], [0.84, 0.94]];
  private times: number[] = [];
  /** The headline's own variant: which side the hero leans to (1 or -1) and its colours. */
  private flip = 1;
  private v = 0;
  /** The three bands of card the hero stands on, their colours the headline's own. */
  private cards: string[] = [];

  override async init() {
    const P = this.ctx.params, s = this.ctx.start, words = (P.words ?? []) as string[];
    if (P.photo) this.photo = await loadImage(P.photo, { canvas: true });
    else console.warn('example-collage: no photo: the torn sheet is laid down bare');
    const cut = P.cutout ? await loadImage(P.cutout, { canvas: true }) : null;
    if (P.second) this.second = await loadImage(P.second, { canvas: true });
    // (custom photos keep the sample headline, date and label unless restated: say so instead of mislabeling them)
    if ((P.photo || P.second) && P.headline === undefined) console.warn("example-collage: a custom photo keeps the sample headline 'ACCIDENT': set headline to what the photo shows");
    if ((P.photo || P.second) && P.date === undefined) console.warn("example-collage: a custom photo keeps the sample date '1902': set date to the photo's own");
    if (P.second && P.label === undefined) console.warn("example-collage: the second picture keeps the sample label 'NO IDEA': set label to what it shows");
    // the headline, the date, the move and the label, each on its word (or 1.2 s apart)
    this.times = [0, 1, 2, 3].map((i) => this.said(words[i]) ?? s + 0.5 + 1.2 * i);
    const id = `${P.headline ?? 'ACCIDENT'}/${P.label ?? 'NO IDEA'}`;
    this.v = Math.floor(hash(...Array.from(id, (ch) => ch.charCodeAt(0))) * 4) % 4;
    this.flip = hash(id.length, this.v, 3) < 0.5 ? 1 : -1;
    const k0 = Math.floor(hash(id.length, this.v, 5) * CARDS.length);
    this.cards = [0, 1, 2].map((i) => CARDS[(k0 + i * (2 + this.v)) % CARDS.length]!);
    const look = (P.look === 'engrave' ? 'engrave' : 'mono') as 'mono' | 'engrave';

    // the prints, made once at the size they are drawn: a cut-out contained in its box, a wide one standing low in it
    // (never past 3.5 times its own px: a small picture is drawn smaller, its screen coarse, rather than blown up)
    const fit = (m: Media, [x, y, w, h]: Rect): { pr: HTMLCanvasElement; box: Rect } => {
      const crop = hasAlpha(m) ? subjectBox(m) : undefined, [mw, mh] = crop ? [crop[2], crop[3]] : [m.w, m.h];
      const k = Math.min(w / mw, h / mh, 3.5), dw = mw * k, dh = mh * k, st = styleFor(k, look);
      const pr = printOf(m, { ...st, key: 'auto', crop, max: Math.round(Math.max(dw, dh)) });
      return { pr, box: [x + (w - dw) / 2, y + (h - dh) / 2, dw, dh] };
    };
    if (cut) {
      const [, , cw, ch] = hasAlpha(cut) ? subjectBox(cut) : [0, 0, cut.w, cut.h];
      const f = fit(cut, this.R(cw > ch * 1.15 ? HERO_WIDE : HERO));
      this.heroPrint = f.pr; this.heroBox = f.box;
    } else this.heroBox = [HERO[0] + 50, HERO[1] + 40, HERO[2] - 100, HERO[3] - 120];
    if (this.second && hasAlpha(this.second)) {
      const f = fit(this.second, this.R(SECOND));
      this.secPrint = f.pr; this.secBox = f.box;
    } else {
      // a torn print takes its picture's shape, cropped by a quarter at most, in its box
      const m = this.second ?? this.photo, [x, y, w, h] = this.second ? [SECOND[0] + 30, SECOND[1] + 20, SECOND[2] - 60, SECOND[3] - 60] : SECOND_ALONE;
      const aa = m ? clamp(w / h, (m.w / m.h) * 0.75, (m.w / m.h) * 1.33) : w / h;
      const bw = aa >= w / h ? w : h * aa, bh = bw / aa;
      this.secBox = [x + (w - bw) / 2, y + (h - bh) / 2, bw, bh];
    }
    // the string runs from the hero's own ink, low on it, to the top of the second picture
    const [hx, hy, hw, hh] = this.heroBox, [sx, sy, sw, sh] = this.secBox;
    const a = this.heroPrint ? onInk(this.heroPrint, this.flip > 0 ? 0.62 : 0.38, 0.86) : [0.6, 0.85];
    const b = this.secPrint ? onInk(this.secPrint, 0.5, 0.2) : [0.5, 0.06];
    this.pins = [[hx + a[0] * hw, hy + a[1] * hh], [sx + b[0] * sw, sy + b[1] * sh]];
    if (this.heroPrint) this.tapes = [onInk(this.heroPrint, this.flip > 0 ? 0.22 : 0.78, 0, true), onInk(this.heroPrint, this.flip > 0 ? 0.8 : 0.2, 1)];

    // the first station, then the second down the table, reached 0.9 s after the move's word
    this.board = new Board([
      { id: 'hero', x: SHEET / 2, y: CY, z: Z, r: -0.008 * this.flip, at: s },
      { id: 'second', x: SHEET / 2, y: DOWN + CY, z: 1.02 * Z, r: 0.01 * this.flip, at: this.times[2]! + 0.9 },
    ], { move: 0.9, creep: 0.012 });
  }

  override dispose() { this.sheet.texture.dispose(); this.frame.texture.dispose(); }

  /** x mirrored about the frame's centre when the hero leans the other way. */
  private X(x: number) { return this.flip > 0 ? x : SHEET - x; }
  private R([x, y, w, h]: Rect): Rect { return this.flip > 0 ? [x, y, w, h] : [SHEET - x - w, y, w, h]; }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, P = this.ctx.params, cam = this.board.cam, tf = this.sheet.at(f), s = this.ctx.start;
    const [tHead, tDate, tMove, tLabel] = this.times as [number, number, number, number];
    const v = this.v, X = (x: number) => this.X(x), R = (q: Rect) => this.R(q), fl = this.flip;
    const ground = (['slate', 'cream', 'kraft'].includes(P.ground) ? P.ground : 'slate') as PaperKind;
    const tSecond = this.board.station('second').at, string = 'blood';

    if (this.sheet.stale(tf)) {
      const c = this.sheet.ctx;
      this.sheet.clear();
      cam.apply(c, tf);
      paperGround(c, ground, { tint: TABLE[ground] });

      // ---- the first station ----
      // the torn bands of card the hero stands on, layered down to the frame's foot
      const tops: P[][] = [];
      for (let i = 0; i < 3; i++) {
        const y = FOOT - 6 + i * 150, lean = 70 * fl, top: P[] = [[XL, y + lean], [300, y - 30 + i * 20], [700, y + 40 - lean * 0.5], [XR, y - lean]];
        piece(c, [...top, [XR, 2000], [XL, 2000]], { paper: 'card', tint: this.cards[i], seed: 11 + i, lift: 0.12 + 0.04 * i, rough: 12 });
        tops.push(top);
      }
      // behind the hero, on the headline's word: a daub of paint across the table (its colour the headline's own pick)
      const [hcx, hcy] = [this.heroBox[0] + this.heroBox[2] / 2, this.heroBox[1] + this.heroBox[3] * 0.45];
      brush(c, [X(-40), hcy - 260], [X(1060), hcy + 120], 470, tf, tHead - 0.04, { tint: PAINT[v], seed: 21 + v, blend: 'normal', dur: 0.4 });
      if (cadence(tf, 2) >= cadence(tHead - 0.04, 2)) {
        // drops of ink flicked across the table past the daub, each with a satellite or two
        c.fillStyle = SPLAT[v]!;
        for (let i = 0; i < 9; i++) {
          const a = (fl > 0 ? -0.9 : Math.PI + 0.9) + (hash(i, v, 31) - 0.5) * 1.6, rr = 430 + 150 * hash(i, v, 32), x = hcx + Math.cos(a) * rr, y = hcy + Math.sin(a) * rr, d = 5 + 13 * hash(i, v, 33) ** 2;
          for (let j = 0; j < 3; j++) { const o = j ? d * (2 + 2 * hash(i, j, 34)) : 0; c.beginPath(); c.arc(x + Math.cos(a) * o, y + Math.sin(a) * o, j ? d * 0.35 : d, 0, Math.PI * 2); c.fill(); }
        }
      }
      // the bands taped down across their tears, slapped on as the hero lands
      for (let i = 0; i < 3; i++) {
        // (on the band's own torn top, read off its outline)
        const x = X([150, 560, 930][i]!), e = tops[i]!.findIndex((q, k) => k > 0 && q[0] >= x), [p0, p1] = [tops[i]![e - 1]!, tops[i]![e]!], y = p0[1] + ((p1[1] - p0[1]) * (x - p0[0])) / (p1[0] - p0[0]);
        tape(c, x, y, 150 + 30 * hash(i, v, 41), (hash(i, v, 42) - 0.5) * 0.9, tf, s + 0.2 + 0.08 * i, { seed: 50 + i });
      }
      // the hero: the subject cut out of its photo (or the photo itself, torn), laid down from above by hand and taped
      const q = lay(tf, s + 0.3, 'hero', { from: [-40 * fl, -90], turn: -0.06 * fl, lift: 0.3 });
      const [bx, by, bw, bh] = this.heroBox;
      if (q) {
        const [jx, jy, ja] = boil(tf, 23, 0.7);
        c.save();
        c.translate(bx + bw / 2 + q.x + jx, by + bh / 2 + q.y + jy); c.rotate(0.025 * fl + q.a + ja); c.scale(q.s, q.s); c.translate(-bx - bw / 2, -by - bh / 2);
        if (this.heroPrint) cutout(c, this.heroPrint, this.heroBox, { lift: q.lift, rim: 10 });
        else if (this.photo) print(c, this.photo, this.heroBox, { paper: 'newsprint', lift: q.lift, seed: 3, style: styleFor(Math.max(bw / this.photo.w, bh / this.photo.h), 'mono', 1.25) });
        const [t1, t2] = this.tapes;
        tape(c, bx + bw * t1[0], by + bh * t1[1] + 10, 170, -0.7 * fl, tf, s + 0.42, { seed: 4 });
        tape(c, bx + bw * t2[0], by + bh * t2[1] - 10, 190, -0.62 * fl, tf, s + 0.5, { seed: 5, peel: 0.42 });
        c.restore();
      }
      const head = String(P.headline ?? 'ACCIDENT').toUpperCase(), fitHead = (t: string) => Math.min(250, (100 * SAFE) / Math.max(1, cutWidth(t, 100)));
      const hl = lines(head, fitHead, 160), hs = Math.min(...hl.map(fitHead));
      // the date typed on tiles across the hero's top corner, clear of the headline's foot
      tiles(c, String(P.date ?? '1902').toUpperCase(), fl > 0 ? Math.max(80, bx) : Math.min(1000, bx + bw), Math.max(500, by - 10, 120 + hs * 0.74 + (hl.length - 1) * hs * 0.98 + 90), tf, tDate, { size: 76, align: fl > 0 ? 'left' : 'right' });

      // ---- the second station, down the table ----
      for (let i = 0; i < 2; i++) {
        const y = FOOT2 - 20 + i * 170, lean = -60 * fl;
        piece(c, [[XL, y + lean], [380, y + 30 - i * 20], [760, y - 30 - lean * 0.5], [XR, y - lean], [XR, DOWN + 2000], [XL, DOWN + 2000]], { paper: 'card', tint: this.cards[(i + 1) % 3], seed: 61 + i, lift: 0.12 + 0.04 * i, rough: 12 });
        tape(c, X(i ? 860 : 180), y + (i ? 30 * fl : -50 * fl), 160, (hash(i, v, 43) - 0.5) * 0.8, tf, tSecond + 0.1 + 0.1 * i, { seed: 60 + i });
      }
      // with a second picture, the story's photo as a torn newspaper print at its foot, bleeding off the frame's side, its own foot at the picture's
      const pr = R(PRINT), p = lay(tf, tSecond + 0.35, 'print', { from: [60 * fl, -60], turn: 0.08 * fl });
      if (p && this.photo && this.second) {
        const [px, py, pw, ph] = pr, [jx, jy, ja] = boil(tf, 11, 0.7);
        c.save();
        c.translate(px + pw / 2 + p.x + jx, py + ph / 2 + p.y + jy); c.rotate(0.05 * fl + p.a + ja); c.scale(p.s, p.s); c.translate(-px - pw / 2, -py - ph / 2);
        print(c, this.photo, pr, { paper: 'newsprint', lift: p.lift, seed: 3, style: styleFor(Math.max(pw / this.photo.w, ph / this.photo.h), 'mono', 1.25) });
        tape(c, px + 40, py + 8, 150, -0.12, tf, tSecond + 0.45, { seed: 1 });
        c.restore();
      }
      // the second picture, landing as the camera arrives: cut out round its outline, or a torn print taped
      const sec = this.second ?? this.photo, w = lay(tf, tSecond - 0.1, 'second', { from: [50 * fl, -80], turn: 0.07 * fl, lift: 0.28 });
      const [sx, sy, sw, sh] = this.secBox;
      if (w && sec) {
        const [jx, jy, ja] = boil(tf, 31, 0.7);
        c.save();
        c.translate(sx + sw / 2 + w.x + jx, sy + sh / 2 + w.y + jy); c.rotate(-0.03 * fl + w.a + ja); c.scale(w.s, w.s); c.translate(-sx - sw / 2, -sy - sh / 2);
        if (this.secPrint) cutout(c, this.secPrint, this.secBox, { lift: w.lift, rim: 10 });
        else {
          print(c, sec, this.secBox, { paper: 'newsprint', lift: w.lift, seed: 7, style: styleFor(Math.max(sw / sec.w, sh / sec.h), 'mono', 1.25) });
          tape(c, sx + 60, sy + 10, 170, -0.5, tf, tSecond, { seed: 6 });
        }
        tape(c, sx + sw - 70, sy + sh - 14, 190, -0.55, tf, tSecond + 0.06, { seed: 7, peel: 0.4 });
        c.restore();
      }
      // a cut-out is the thing itself: a loop of string rings it
      if (this.secPrint) loop(c, sx + sw / 2, sy + sh / 2, Math.min(520, sw * 0.56 + 40), Math.min(sh * 0.56 + 40, 760), tf, tLabel - 0.5, { seed: 2 + v, tint: string });
      // the string from cause to effect: pinned to the hero as its station is whole, pulled down the table to the second picture
      strand(c, this.pins[0], this.pins[1], tf, Math.min(tDate + 0.3, tMove - 0.6), { tint: string, pinTint: PALETTE.acid, width: 5, dur: 0.6, sag: 60, seed: 3 + v });
      // the label typed on a swash of paint above it, each letter on its own paper, its last letters still falling
      const label = String(P.label ?? 'NO IDEA').toUpperCase(), ls = lines(label, (t) => (96 * SAFE) / Math.max(1, tilesWidth(t, 96)), 70);
      const size = Math.min(96, ...ls.map((t) => (96 * SAFE) / Math.max(1, tilesWidth(t, 96)))), top = DOWN + (ls.length > 1 ? 200 : 250);
      brush(c, [X(130), top + 6], [X(950), top - 10 + (ls.length - 1) * size * 1.3], size * 1.9 * (ls.length > 1 ? 1.5 : 1), tf, tLabel - 0.35, { tint: PAINT[v], seed: 4, blend: 'normal' });
      ls.forEach((t, i) => tiles(c, t, 540, top + i * size * 1.3, tf, tLabel + i * 0.3, { size, align: 'center', fit: SAFE, seed: 9 + i, tumble: i === ls.length - 1 && t.length >= 5 ? 2 : 0 }));

      // the headline last, over everything: its letters cut from one card, landing one after another on its word
      // (on a light table each is stuck on a cut of white paper, so it holds off the page)
      hl.forEach((t, i) => cutType(c, t, 540, 120 + hs * 0.74 + i * hs * 0.98, tf, tHead + i * 0.25, { size: hs, align: 'center', tint: HEAD, seed: 3 + v + i, rim: ground === 'slate' ? 0 : 7, lift: 0.18 }));
      this.sheet.upload();
    }

    if (this.frame.stale(tf)) {
      const c = this.frame.ctx;
      this.frame.clear();
      edges(c, [0, 0, W, H], { sides: ['top', 'bottom'], depth: 44, seed: 8 });
      this.frame.upload();
    }

    // the sheet covers the whole frame: into the seam's target while one opens this beat, else straight out
    const seam = P.seam as string | undefined, to = seam ? seamInto(f, out) : out, comp = this.ctx.comp;
    comp.draw(r, this.sheet.texture, to, cam.smear(f.t, tf));
    comp.draw(r, this.frame.texture, to);
    if (seam === 'tear' || seam === 'rip') peel(r, f, out, { mode: 'rip', split: seam === 'rip' });
    else if (seam === 'peel') peel(r, f, out, { from: 'br' });
    return { bloom: 0.12, bloomThreshold: 1.6 };
  }
}
