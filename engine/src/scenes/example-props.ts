// EXAMPLE (a starting point, not a look): WORD PROPS: A MADE OBJECT FOR EACH SPOKEN KEY WORD, CUT ON ITS WORD. A beat per spoken key word (graphics/props.ts), as
// a hand-made reel of word props cuts it: on each word a hard cut
// to the kit's own ground (warm white or pale grey, lit through a window: soft blind bars, a spray of leaf shadow, one
// streak of light), the word set heavy with a tiny modifier tucked on its corner ("no" over "plan", "but with" over
// "strategy"), the word about half the frame wide however short, and a real thing cut out of a photo (the line's
// "cutout:" material) printed in black-and-white halftone springing in against it, big: the hero prop whole under the
// word, as wide as the frame's margins allow (a clock, a chair), or bleeding off the foot or a side from in front or a
// corner (a hand rising through the word), arriving tilted on an overshoot with its shadow, the one accent (the
// palette's, the same in every beat and every film) only in a flat shape behind it (a band down half the frame, a disc,
// a bar behind the word) and on a spot of the thing; or rising in front of the word from the foot, in two opposite
// corners framing it, or above it, the word on its foot. A wide thing (a bus, a train) lands on a steep diagonal,
// its ends run off the sides; a word over a prop that ends short of the foot comes down with it, the two centred on the
// frame. Every word is set to fit the frame's safe width. A connective word gets a tiny beat: the word small on the
// accent, the thing it joins pushed in close under it. No beat stands on bare ground: a beat whose prop is missing or
// does not read (under 160 px, a hairline drawing, a diagram's lines on white) takes its nearest beat's hero, set the
// other way round.
// WHAT TO GIVE IT: for each key word, the photo of the subject's own thing caught doing what the word says, mid-action
// (a hand turning it, a part moving, the thing in use or failing), never a diagram, a chart, a logo or a page; the word
// the action or its result ("jams", "leaks", "spins"), the modifier its object or its count ("one key", "every write").
// Give each beat a picture of its own. The stills that show it: beats with their hero prop landed (0.35 s or more into
// the beat), never a tiny one; one still a beat.
// with: a real thing out of any photo: the lift gate's cut-out through `propPrint(m)` and `prop(c, pr, rect, t, t0)`,
//   its `propPose` throw, drop or slide; a prop riding a tracked point in footage: `ride(c, {follow, m, view, ct}, ()
//   => prop(...))`; the brand's logo or product as the prop (`loadImage`), the plate's colours from the channel's
//   roles; the word plate over a moving clip (each frame a print: `Footage.load(dir, {canvas: true})`); the cut as
//   paper: `peel(r, f, out, {mode: 'curl' | 'rip'})`, or `cover(r, f, out, {shape: 'logo', logo})` on the brand's mark;
//   the gobo's light from the same pool as every shadow (`castShadow` reads the ground's).
// options: torn and piece {seed, edges (which are torn: one or per side), rough (px the tear wanders), rim (the pale
//   core bared)}; piece {paper, tint, lift, angle, alpha, shade (light across it), stitch (sewn round it)}; cutType
//   {size, width, tint, paper, align, tracking, stagger, seed, lift, rim}; tiles {size, per 'letter' | 'word', paper,
//   tint, ink, align, seed, rate (s a character), lift, fit (max line width), tumble (last letters dropping off), ransom
//   (each tile from a different print)}; prop {rim, shadow, contact (contact shadow's strength), what}; goboGround {colour,
//   kind 'blinds' | 'leaves' | ..., angle, strength, corner, drift (px a second), tooth, light, seed, rect} (its goboLight the same).
//   3D props (engine/props.ts, a Stage's World): `Phone`, `Laptop` (a kit's live picture on the screen: `set(media)`;
//   `width`, `glow`, `plane`, the phone's `frame`, `back`, the laptop's `open`, `body`); `brandObject` a `logo` SVG
//   (`logoShapes`) as a solid `form` (coin, badge, slab, key): `finish`, `logoFinish`, `color`, `logoColor`, `size`;
//   `Figure` a toy person: `height`, `hoodie`, `trousers`, `skin`, `hair`, `shoes`, `strings`, `seed`.
// params: { beats: Beat[] (in the order they are said; default a demo of words alone) }
// Beat: { word: string (the key word set heavy; timed on its saying), sayWord?: string (the word to time the beat on,
//   when not `word`), mod?: string (the tiny modifier tucked on it), corner?: 'tr' | 'tl' | 'br' | 'bl' | 'above' |
//   'below' (where the modifier tucks; default 'tr'), light?: 'blinds' | 'leaves' | 'streak' | 'none' (default
//   blinds), tiny?: boolean (a connective beat), shape?: 'band' | 'disc' | 'bar' | 'none' (the accent shape behind the
//   hero prop; default a band and a disc in turn), props?: Prop[] (the first is the hero) }
// Prop: { image: 'media/<file>' (a cut-out: a transparent PNG, the lift gate's or the material's; a photo with the
//   lift's cut beside it is printed from its cut, one without as a card with a white edge), place?: 'under' | 'over' |
//   'above' | 'top-left' | 'top-right' | 'bottom-right' | 'bottom-left' (under the word, down to the hero's foot; in
//   front of it, rising from that foot; above it, the word on its foot; or a corner, two of them framing the word;
//   default 'under'), in?: 'pop' | 'slide' | 'swing' | 'drop' (default by place), from?: 'left' | 'right' | 'top' |
//   'bottom', spot?: [x, y, w, h] (the part of the thing the word is about, in the accent: an ellipse, 0..1 of the
//   prop, a clock's face), rim?: number }
// Every word and prop sits above FLOOR (the band's top less 24): the factory captions the narration in y 1366..1496, and only the
// ground runs on under them.
// WORD PLATES instead (params.plates; gold-collage-per-word-ideas, gold-word-synced-editorial-collage): a real picture
// per stressed word, hard cut on its saying (0.3 s a word at the fastest), the layout switching on every word (full
// bleed, framed on black, a stacked pair, a cut-out on paper, a 2x2 grid: wordPlates), every picture under one grade
// (platePrint) and one anchor held over them all (the topic's pill, or the carried object snapping to a new place).
// plates: { pictures: { image: 'media/<file>', cut?: boolean (a transparent cut-out, for the paper layout) }[] (dealt
//   in order: order them as the words take them), words: string[] (the stressed words, each a plate), pill?: string,
//   anchor?: 'media/<cut-out>', layouts?: ('full' | 'pair' | 'grid4' | 'framed' | 'cutout')[] }
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { loadImage, type Media } from '../engine/media';
import { spring, clamp, hash, EASE } from '../engine/util';
import { F, TYPE, layout } from '../engine/type';
import { READ_FOOT, SAFE } from '../engine/spoken';
import { HEX } from '../engine/palette';
import { W, H } from '../format';
import { propPrint, propReads, prop, goboGround, goboLight, wordPair, wordBeats, beatAt, wordPlates, platePrint, drawWordPlate, plateRects, plateRoomTop, type PropIn, type WordBeat, type WordPlate, type PlateLayout, type GoboOpts } from '../engine/graphics';
/** This scene's own floor: its words end 24 px over READ_FOOT (the safe area's foot on 9:16, over the caption band). */
const FLOOR = READ_FOOT - 24;

type Rect = [number, number, number, number];
type Edge = 'left' | 'right' | 'top' | 'bottom';
type Place = 'under' | 'over' | 'above' | 'top-left' | 'top-right' | 'bottom-right' | 'bottom-left';
type Shape = 'band' | 'disc' | 'bar' | 'none';
interface PropDef { image: string; place?: Place; in?: PropIn; from?: Edge; spot?: Rect; rim?: number }
interface BeatDef { word: string; sayWord?: string; mod?: string; corner?: 'tr' | 'tl' | 'br' | 'bl' | 'above' | 'below'; light?: 'blinds' | 'leaves' | 'streak' | 'none'; tiny?: boolean; shape?: Shape; props?: PropDef[] }

/** A wide frame sets the word and its thing side by side (the word left, the thing right), a tall one stacks them. */
const WIDE = W > H;
/** The middle of a tall frame's column (540 on 9:16: a wider tall frame centres the column and runs the corners to its edges). */
const MID = W / 2;
/**
 * Each place's room (screen px: the prop is fitted inside it, keeping its shape, and pinned to its `pin` side; every
 * room ends at FLOOR, over the caption band), the entrance it takes by default and the pivot
 * a swing turns on.
 */
const PLACES: Record<Place, { rect: Rect; pin: 'top' | 'bottom' | 'middle'; in: PropIn; from?: Edge; pivot?: [number, number]; turn?: number }> = WIDE ? {
  under: { rect: [W * 0.47, 120, W * 0.5, FLOOR - 120], pin: 'top', in: 'slide', from: 'bottom' },
  over: { rect: [W * 0.47, 240, W * 0.48, FLOOR - 240], pin: 'bottom', in: 'slide', from: 'bottom' },
  above: { rect: [W * 0.47, 40, W * 0.48, FLOOR - 40], pin: 'bottom', in: 'pop' },
  'top-left': { rect: [-90, -40, 600, 500], pin: 'top', in: 'swing', pivot: [0, 0], turn: -0.9 },
  'top-right': { rect: [W - 510, -40, 600, 500], pin: 'top', in: 'swing', pivot: [1, 0], turn: 0.9 },
  'bottom-right': { rect: [W - 530, FLOOR - 480, 620, 480], pin: 'bottom', in: 'slide', from: 'bottom' },
  'bottom-left': { rect: [-90, FLOOR - 480, 620, 480], pin: 'bottom', in: 'slide', from: 'bottom' },
} : {
  under: { rect: [MID - 520, 470, 1040, FLOOR - 470], pin: 'top', in: 'slide', from: 'bottom' },
  over: { rect: [MID - 480, 560, 960, FLOOR - 560], pin: 'bottom', in: 'slide', from: 'bottom' },
  above: { rect: [MID - 500, 250, 1000, 780], pin: 'bottom', in: 'pop' },
  'top-left': { rect: [-90, -40, 680, 700], pin: 'top', in: 'swing', pivot: [0, 0], turn: -0.9 },
  'top-right': { rect: [W - 590, -40, 680, 700], pin: 'top', in: 'swing', pivot: [1, 0], turn: 0.9 },
  'bottom-right': { rect: [W - 610, FLOOR - 560, 700, 560], pin: 'bottom', in: 'slide', from: 'bottom' },
  'bottom-left': { rect: [-90, FLOOR - 560, 700, 560], pin: 'bottom', in: 'slide', from: 'bottom' },
};
/** The word's baseline: high over a prop under it, low on the foot of one above it, else the middle (side by side on a wide frame: the middle). */
const WORD_Y = WIDE ? { high: H * 0.56, mid: H * 0.56, low: H * 0.56 } : { high: 360, mid: 800, low: 1100 };
/** A connective beat's room for its thing, under its small word, and the word's baseline. */
const TINY: { rect: Rect; y: number } = WIDE ? { rect: [MID - 450, 520, 900, FLOOR - 520], y: 440 } : { rect: [MID - 420, 760, 1240, FLOOR - 760], y: 640 };
const GROUNDS = ['#F3F2EF', '#D9D9D7'];
const DEMO: BeatDef[] = [{ word: 'Posting', tiny: true }, { word: 'plan', mod: 'no' }, { word: 'strategy', mod: 'but with' }, { word: 'consistent', tiny: true, light: 'leaves' }];

/** A word's size: `size` px, or as large as the safe width (SAFE, 840 px) takes it in `family` (the hero's face). */
const fitWord = (word: string, size: number, family = TYPE.claim) => Math.min(size, Math.floor((size * (SAFE.right - SAFE.left)) / Math.max(1, layout(word, family, size).width)));
/** A hero word's size: set about half the frame wide, as the source film sets "plan" and "strategy" alike (a short
 *  word is never left small beside its prop), between 130 and 250 px and inside the safe width. */
const heroSize = (word: string) => fitWord(word, clamp(Math.floor((150 * 560) / Math.max(1, layout(word, TYPE.claim, 150).width)), 130, 250));

/** How far a word over its prop (`y` its baseline, `foot` the prop's) comes down with it, the two centred in the room: never past FLOOR. */
const lowered = (y: number, foot: number) => clamp((SAFE.top + FLOOR - (y - 160) - foot) / 2, 0, Math.max(0, Math.min(WORD_Y.low - y, FLOOR - foot)));

/** Where this kit's hero stands on screen at rest per view, its room's top and the box its ground covers (tests/heroRoom.test.js). */
export function heroRoom(): Record<string, { hero: [number, number, number, number]; top: number; ground: [number, number, number, number] }> {
  // (a square print in each place, the plates' cut-out and framed picture; the gobo ground, the paper and the plate's black fill the frame)
  const box = ([x, y, w, h]: Rect, s = 0): [number, number, number, number] => [x, y + s, x + w, y + h + s], ground: [number, number, number, number] = [0, 0, W, H];
  const under = fitIn(PLACES.under.rect, 'top', 1, 1), s = WIDE ? 0 : lowered(WORD_Y.high, under[1] + under[3]), [cut] = plateRects('cutout', undefined), [framed] = plateRects('framed', undefined);
  return {
    under: { hero: box(under, s), top: PLACES.under.rect[1] + s, ground },
    over: { hero: box(fitIn(PLACES.over.rect, 'bottom', 1, 1)), top: PLACES.over.rect[1], ground },
    'plate cut-out': { hero: box(cut!), top: cut![1], ground },
    'plate framed': { hero: box(framed!), top: plateRoomTop('framed'), ground },
  };
}

/** A prop's print, by its picture and its spot. */
const keyOf = (p: PropDef) => `${p.image}|${JSON.stringify(p.spot ?? 0)}`;
/** The turn a wide prop lands at, radians. */
const STEEP = 0.36;

/**
 * A wide print's rect in a place's room, turned STEEP about its centre: its turned box as wide as the frame and a
 * third more (its ends run off the sides) or as tall as the room, pinned to the room's side.
 */
function diagonalIn(room: Rect, pin: 'top' | 'bottom' | 'middle', w: number, h: number): Rect {
  const [x, y, rw, rh] = room, cs = Math.cos(STEEP), sn = Math.sin(STEEP);
  const k = Math.min((WIDE ? rw * 1.3 : W * 1.35) / (w * cs + h * sn), Math.min(rh, 1300) / (w * sn + h * cs)), bh = k * (w * sn + h * cs), dw = w * k, dh = h * k;
  const cy = pin === 'top' ? y + bh / 2 : pin === 'bottom' ? y + rh - bh / 2 : y + rh / 2;
  return [x + rw / 2 - dw / 2, cy - dh / 2, dw, dh];
}

/** A print's rect in a place's room: as large as the room allows at its own shape, pinned to the room's side. */
function fitIn(room: Rect, pin: 'top' | 'bottom' | 'middle', w: number, h: number): Rect {
  const [x, y, rw, rh] = room, k = Math.min(rw / w, rh / h), dw = w * k, dh = h * k;
  return [x + (rw - dw) / 2, pin === 'top' ? y : pin === 'bottom' ? y + rh - dh : y + (rh - dh) / 2, dw, dh];
}

export default class ExampleProps extends Scene {
  private layer = new Layer2D();
  private defs: BeatDef[] = [];
  private beats: WordBeat[] = [];
  private prints = new Map<string, HTMLCanvasElement>();
  /** Word plates: a plate per stressed word, the pictures printed under one grade, the anchor's print. */
  private plates: WordPlate[] = [];
  private platePrints: HTMLCanvasElement[] = [];
  private anchor: HTMLCanvasElement | undefined;

  override async init() {
    const P = this.ctx.params, s = this.ctx.start;
    if (P.plates) return this.initPlates(P.plates);
    this.defs = (Array.isArray(P.beats) && P.beats.length ? (P.beats as BeatDef[]) : DEMO).map((b) => ({ ...b }));
    // each prop printed once, with its spot when it takes the accent; a photo is printed from the lift's cut beside it
    const reads = new Set<string>();
    for (const b of this.defs) for (const p of b.props ?? []) {
      const key = keyOf(p);
      if (this.prints.has(key)) continue;
      let m: Media | null = null;
      const cut = /\.cut\.png$/i.test(p.image) ? null : String(p.image).replace(/\.(jpe?g|png|webp)$/i, '.cut.png');
      if (cut && cut !== p.image) try { m = await loadImage(cut, { canvas: true }); } catch { m = null; }
      try { m ??= await loadImage(p.image, { canvas: true }); } catch (e) { console.warn(`example-props: ${p.image} could not be loaded (${(e as Error).message}): its beat has no prop`); continue; }
      // (the kit's own print, whatever the line asks: black-and-white halftone, the accent only on its spot)
      this.prints.set(key, propPrint(m, { cell: 4, max: 1400, up: true, spot: Array.isArray(p.spot) ? 'signal' : undefined, spotAt: Array.isArray(p.spot) ? p.spot : undefined }));
      if (propReads(m)) reads.add(key);
    }
    // a prop that does not read is dropped (unless none does: then the best there is stays)
    if (reads.size) for (const b of this.defs) b.props = (b.props ?? []).filter((p) => reads.has(keyOf(p)) || !this.prints.has(keyOf(p)));
    // no beat stands on bare ground: a beat whose own prop is missing takes its nearest beat's hero, set the other way
    // round (above the word where that one stood under it), so the frame still pairs the word with the thing
    const has = (b: BeatDef) => (b.props ?? []).some((p) => this.prints.has(keyOf(p)));
    const own = this.defs.map(has);
    this.defs.forEach((b, i) => {
      if (own[i]) return;
      const j = [...this.defs.keys()].filter((k) => own[k]).sort((x, y) => Math.abs(x - i) - Math.abs(y - i) || x - y)[0];
      if (j === undefined) { if (i === 0) console.warn('example-props: no beat has a prop that could be loaded and read: every beat stands on bare ground, nothing but the words is drawn'); return; }
      const hero = this.defs[j]!.props!.find((p) => this.prints.has(keyOf(p)))!, was = hero.place ?? 'under';
      b.props = [{ image: hero.image, spot: hero.spot, place: was === 'under' || was === 'over' ? 'above' : 'under' }];
    });
    // a beat per said word (a word not said gets none); with none said, one every 0.9 s
    this.beats = wordBeats(this.defs.map((b) => this.said(b.sayWord ?? b.word)), this.ctx.end, { start: s + 0.3, gap: 0.9, min: 0.25 });
    for (const b of this.beats) if (b.words.length > 1) console.warn(`example-props: "${b.words.map((i) => this.defs[i]!.word).join('", "')}" are said within 0.25 s: one beat shows the first`);
  }

  /** Word plates: each picture loaded and printed once, a plate per said word (with none said, one every 0.35 s). */
  private async initPlates(Q: { pictures: { image: string; cut?: boolean }[]; words: string[]; anchor?: string; layouts?: PlateLayout[] }) {
    const pics: { cut?: boolean }[] = [];
    // (the pictures are ordered as the words take them: a missing one is an input error, never a silent reshuffle)
    for (const [i, p] of (Q.pictures ?? []).entries()) {
      try { this.platePrints.push(platePrint(await loadImage(p.image, { canvas: true }), { cut: p.cut })); pics.push({ cut: p.cut }); }
      catch (e) { throw new Error(`example-props: plates.pictures[${i}] ('${String(p.image).slice(0, 80)}') could not be loaded (${(e as Error).message}): supply a readable picture`); }
    }
    if (Q.anchor) try { this.anchor = platePrint(await loadImage(Q.anchor, { canvas: true }), { cut: true, max: 900 }); } catch (e) { console.warn(`example-props: plates.anchor ('${String(Q.anchor).slice(0, 80)}') could not be loaded (${(e as Error).message}): the carried object is left out`); this.anchor = undefined; }
    const beats = wordBeats((Q.words ?? []).map((w) => this.said(w)), this.ctx.end, { start: this.ctx.start + 0.3, gap: 0.35, min: 0.28 });
    this.plates = wordPlates(beats, pics, { layouts: Q.layouts });
  }

  override dispose() { this.layer.texture.dispose(); }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, ft = this.layer.at(f);
    if (this.ctx.params.plates) {
      // a hard cut on each word: the first plate holds from the entry's start until the next word
      if (this.layer.stale(ft)) {
        this.layer.clear();
        const first = this.plates[0], plate = beatAt(this.plates, ft) ?? (first && ft < first.t0 ? { ...first, t0: this.ctx.start } : this.plates[this.plates.length - 1] ?? null);
        drawWordPlate(this.layer.ctx, plate as WordPlate | null, this.platePrints, ft, { anchor: { pill: this.ctx.params.plates.pill, print: this.anchor }, word: plate ? this.ctx.params.plates.words?.[plate.words[0]!] : undefined });
        this.layer.upload();
      }
      this.ctx.comp.draw(r, this.layer.texture, out);
      return { bloom: 0 };
    }
    const tf = ft;
    if (this.layer.stale(tf)) {
      const c = this.layer.ctx;
      this.layer.clear();
      const beat = beatAt(this.beats, tf) ?? (tf >= (this.beats[this.beats.length - 1]?.t1 ?? Infinity) ? null : this.beats[0] ?? null);
      if (beat && tf >= beat.t0) this.drawBeat(c, tf, beat, this.defs[beat.words[0]!]!);
      else goboGround(c, tf, this.opts('goboGround', { colour: GROUNDS[0], kind: 'blinds' }));
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, out);
    return { bloom: 0 };
  }

  private drawBeat(c: CanvasRenderingContext2D, t: number, beat: WordBeat, b: BeatDef) {
    const t0 = beat.t0, accent = HEX.signal;
    // the ground, then everything that stands on it, then the window's light over them all: the bars and leaves fall
    // across the props and the word as across the ground, so each cut-out stands in the room's light
    const gobo: GoboOpts = this.opts('goboGround', { colour: b.tiny ? accent : GROUNDS[beat.i % 2]!, kind: b.light ?? (b.tiny ? 'leaves' : 'blinds'), seed: beat.i + 1, corner: beat.i % 2 ? 'bl' : 'tl' });
    goboGround(c, t - t0, { ...gobo, light: false });
    this.standing(c, t, beat, b);
    goboLight(c, t - t0, gobo);
  }

  private standing(c: CanvasRenderingContext2D, t: number, beat: WordBeat, b: BeatDef) {
    const t0 = beat.t0, accent = HEX.signal;
    if (b.tiny) {
      // a connective word: small on the accent, the thing it joins pushed in close under it, down to the hero's foot
      const hero = (b.props ?? []).find((p) => this.prints.has(keyOf(p))), pr = hero && this.prints.get(keyOf(hero));
      if (hero && pr) prop(c, pr, fitIn(TINY.rect, 'top', pr.width, pr.height), t, t0, this.opts('prop', { in: 'none', tilt: (hash(beat.i, 11) < 0.5 ? -1 : 1) * 0.06, outAt: beat.t1, seed: beat.i * 7, what: `prop ${hero.image}` }));
      wordPair(c, b.word, null, MID, TINY.y, t, t0, { size: fitWord(b.word, 72, F.grotesk(87.5, 700)), family: F.grotesk(87.5, 700), in: 'none', shadow: false });
      return;
    }
    const props = (b.props ?? []).map((p) => {
      const at = PLACES[p.place ?? 'under'] ?? PLACES.under, pr = this.prints.get(keyOf(p));
      // a wide thing under, over or above the word lands on a steep diagonal, as large as its turned box allows: a
      // bus or a train set level would leave a band of picture and a field of ground
      const steep = !!pr && pr.width > pr.height * 1.3 && ['under', 'over', 'above'].includes(p.place ?? 'under');
      return { p, at, pr, steep, rect: !pr ? at.rect : steep ? diagonalIn(at.rect, at.pin, pr.width, pr.height) : fitIn(at.rect, at.pin, pr.width, pr.height) };
    });
    const places = new Set(props.map((x) => x.p.place ?? 'under'));
    let y = places.has('under') ? WORD_Y.high : places.has('above') ? WORD_Y.low : WORD_Y.mid;
    // a word over a prop that ends short of the hero's foot comes down with it, the two centred in the room together:
    // never a word at the top, its thing under it and a field of ground below them both
    const under = props.filter((x) => x.pr && (x.p.place ?? 'under') === 'under');
    if (under.length && !WIDE) {
      const foot = Math.max(...under.map(({ rect: [, ry, rw, rh], steep }) => (steep ? ry + rh / 2 + (rw * Math.sin(STEEP) + rh * Math.cos(STEEP)) / 2 : ry + rh)));
      const shift = lowered(y, foot);
      y += shift;
      for (const x of under) x.rect = [x.rect[0], x.rect[1] + shift, x.rect[2], x.rect[3]];
    }
    // the one accent shape behind the hero, landing with it: a band down half the frame, a disc, or a bar behind the word
    const hero = props.find((x) => x.pr);
    const shape: Shape = b.shape ?? (hero ? (beat.i % 2 ? 'disc' : 'band') : 'none');
    if (shape !== 'none' && (hero || shape === 'bar')) {
      const k = Math.max(0, spring(t - t0, 0.5, 2.4)), side = hash(beat.i, 5) < 0.5 ? 0 : 1;
      c.save(); c.fillStyle = accent; c.globalAlpha = clamp((t - t0) / 0.06);
      if (shape === 'band') { const w = W * 0.47 * EASE.enter(clamp((t - t0) / 0.3)); c.fillRect(side ? W - w : 0, 0, w, H); }
      else if (shape === 'disc' && hero) { const [x0, y0, w, h] = hero.rect, cy = clamp(y0 + h * 0.42, (H * 500) / 1920, (H * 1500) / 1920); c.beginPath(); c.arc(x0 + w / 2, cy, Math.min((H * 500) / 1920, Math.max(w, h) * 0.4) * k, 0, Math.PI * 2); c.fill(); }
      else if (shape === 'bar') c.fillRect(0, y - 190, W * EASE.enter(clamp((t - t0) / 0.3)), 260);
      c.restore();
    }
    const draw = (front: boolean) => props.forEach(({ p, at, pr, rect, steep }, k) => {
      if (!pr || ((p.place ?? 'under') === 'over') !== front) return;
      // each lands a little tilted (its own way, seeded), on its spring's overshoot; a wide one on its diagonal
      const tilt = (hash(beat.i * 7 + k, 11) < 0.5 ? -1 : 1) * (steep ? STEEP : 0.035 + 0.05 * hash(beat.i * 7 + k, 12));
      prop(c, pr, rect, t, t0 + 0.12 * k, this.opts('prop', { in: p.in ?? at.in, from: p.from ?? at.from, pivot: at.pivot, turn: at.turn, tilt, outAt: beat.t1, rim: p.rim, seed: beat.i * 7 + k, what: `prop ${p.image}` }));
    });
    draw(false);
    // the word slides in on its saying, its modifier tucked on just after it (under it when the thing stands on its head)
    const asked = b.corner ?? 'tr', corner = !places.has('above') ? asked : asked === 'above' ? 'below' : asked === 'tr' ? 'br' : asked === 'tl' ? 'bl' : asked;
    wordPair(c, b.word, b.mod, WIDE && (places.has('under') || places.has('over') || places.has('above')) ? W * 0.26 : MID, y, t, t0 + (places.has('over') ? 0 : 0.04), { size: heroSize(b.word), corner, from: beat.i % 2 ? 'left' : 'right', outAt: beat.t1 });
    draw(true);
  }
}
