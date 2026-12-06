// EXAMPLE (a starting point, not a look): THE CUT AS A MOVE. This beat opens out of the one before it, so the
// eye rides the cut instead of being dropped by it. Through the subject: into a shape the last picture owns (an
// iris out of the point the voice marked, a lens holding this beat before it grows to fill the frame, the camera
// pushing through a window of the picture), the way back up (the last picture shrinking into its place in this
// bigger one), the same object redrawn in its next medium on the same pixels (its edges traced, its colour
// drained), the act turn crushed into its carried mark and opened out of it. Inside one camera move: a dolly
// through a point, a whip-spin, a swoop that swings the frame away. Between neighbours: a whip, a slide, panels,
// a defocus cut. In a paper piece the page peels off or rips in two. A paint wipe lays this beat over the last in
// broad brush strokes, back and forth: the same subject carried from one medium into the next. Hard cuts with a rhythm: a strobe burst of
// photos 2-3 frames each, then the hold; a 2-frame negative flash on a big cut. Hard cuts that carry: the photo
// both beats share carried from its old place into this one (a magic move), or a match cut (this beat's shape
// opens exactly where the last one's was). This beat draws the photo (full-bleed, or as a card on the paper: a real
// capture), its engraving, or any kit example (`inner`): so a seam shows between two real mediums (a lens out of
// the die's lit block into the heat map, a pull from the cutaway back to the board, a drain from a photo to its
// drawing).
// params: { seam: 'into' | 'pull' | 'relook' | 'implode' | 'move' | 'whip' | 'slide' | 'panels' | 'defocus' |
//     'peel' | 'paint' | 'clip' | 'shader' | 'cover' | 'many' | 'pass' | 'burn' | 'morph' | 'scramble' | 'strobe' | 'flash' |
//     'carry' | 'match' (none: a hard cut, drawn into out),
//   image?: string (a photo of the story's, by its path: 'media/tower.jpg'), look?: 'photo' | 'engrave' (the photo
//     as itself, or redrawn as engraved line art on the same pixels; density?: its lines per 100 px, default 10; relief?: the scratchboard engraving, its lines bent that many periods, 0 off), card?: true (the photo as a card with a
//     edge and shadow on the paper: a real page or app capture),
//   inner?: 'example-<name>' (a kit example drawn as this beat's picture instead), innerParams?: its params,
//   innerStart?: number (the film time its clock starts at, default this entry's start),
//   scales?: [Picture, Picture] (the scale iris as a beat of its own, needing no beat before it: the subject drawn
//     flat at its own scale, then the next scale in, inside the part; give it whenever nothing comes before) +
//     mark: string (the outer part's name: its outline dashed and marching, a ring drawn round its middle on
//     markWord, then on openWord a lens growing out of that ring, a 780 px porthole held 2 s or more with the inner
//     picture playing in it and the outer still round it, opening to the whole inner picture in the last 1-1.6 s) +
//     markWord?, openWord?: string. Its key beats for stills: the ring drawn (markWord + 0.5 s) and the held lens
//     (openWord + 1.5 s or later).
//     Picture: { ground?: ['#RRGGBB', ...] (top to foot, saturated or deep, never pale grey), parts: Part[] (back to
//     front, 10-30), specks?: number (dust, cells, molecules drifting), bokeh?: true }
//     Part (px of a 1080 x 1920 frame, x 0..1080, y 330..1840, y down: on another frame the picture is fitted whole into it, centred): one of rect: [x, y, w, h] (+ round?) | circle: [cx, cy, r] |
//     box: [cx, cy, w, d, h] (a true isometric box: footprint centre, width, depth, height) | cylinder: [cx, cy, r, h] |
//     ellipse: [cx, cy, rx, ry] | ring: [cx, cy, r, band] | poly: [[x, y], ...] | path: string (SVG path data) |
//     line: [[x, y], ...] + width | arrow: [[x, y], ...] + width | text + at (the words' centre) + size; and name: string, fill:
//     '#RRGGBB', finish?: 'matte' | 'metal' | 'glass' | 'glow' | 'liquid', thick?: px, pattern?: 'stripes' | 'dots' |
//     'grid' | 'cells' | 'bricks' | 'waves' | 'rings' | 'hatch', repeat?: { n, step: [dx, dy] } | { cols, rows,
//     step } | { n, around: [x, y] }, rotate?: degrees, move?: [dx, dy] (+ moveWord?, moveFor?: s), spin?: degrees
//     a second, pulse?: true, word?: string (it pops up on it).
//     Both scales are the subject's real parts in their true arrangement (a houseplant's leaf, then its underside's
//     stomata, a pair of guard cells opening as air flows in), each filling the frame edge to edge (its hero big at
//     the middle, no empty band or blank panel), the outer's part big enough to ring, the inner caught mid-action: its parts moving, pulsing, popping in on their words. The key words
//     (`line`) sit above y 520 (on 9:16; its share of the frame on another).
//   at?: [x, y] (into, implode, move, match: screen px in the outgoing frame: the marked point, the lens's centre,
//     the carried dot, the point the camera moves about: the outgoing's cam.toScreen, toScreen(media) or a
//     Handoff's `at`),
//   into: shape?: 'circle' | 'rrect' | 'word' (+ text: string, one word set in the film's key face across the safe width,
//     centred on `at`: the next beat shows in place through its glyphs, held, then the word grows through its thickest
//     stroke, wordOpening, to cover; held by default), from?: number (the circle's radius at scale 1; held, default 160), hold?: true |
//     [t0, t1] (the lens: in by t0, held until t1) + focus?: [x, y] (this beat's own point held at its centre),
//     camera?: true (the window: the camera pushes through `box` with `radius`), calm?: true + ring?: number (the
//     slow staged iris out of the mark's ring of that radius), fill?: role (the shape holds a flat colour),
//   box?: [x, y, w, h] + radius?: number (into: the window in the outgoing frame),
//   into?: [x, y, w, h] | { circle: [cx, cy, r] } + travel?: [x, y] (pull: where the last picture lands in this
//     one, and a point its window passes on the way),
//   mode?: 'dissolve' | 'drain' | 'flood' | 'edges' | 'reskin' (relook) + handoff?: Handoff (relook: both sides'
//     record, from handoff.ts: `at` and `size` the anchor kept; a photo with a handoff holds a fixed framing, so
//     the two sides are registered), ground?: 'ink' | 'bone' (relook and the engraving: the drawing's ground, its
//     lines in the other; default 'ink'), threshold?: number (relook edges: the trace's, default 0.15),
//   move?: 'dolly' | 'spin' | 'swoop' (move: the camera move the cut rides) + angle?: number (spin: the turn, swoop:
//     the swing, radians), grow?: number (dolly),
//   angle?: number (whip, slide, panels, peel's rip, paint: radians, the way the pictures, the tear or the strokes travel),
//   strokes?: number (paint: how many, default 3) + seed?: number (paint: its strokes' jitter),
//   clip: clip: 'media/<vault frames dir>' (a real transition clip, the vault's, cut to frames: ink, smoke, a burn, a light
//     burst) + swap?: number (s into the overlap where it covers most: the pictures swap there; default its middle) +
//     blend?: 'normal' | 'screen' | 'add' (one on black: 'screen'); the overlap is the clip's length,
//   shader: shader: one of SHADER_SEAMS (flash-through-white, chromatic-split, sdf-iris, glitch, light-leak, cross-warp-morph,
//     whip-pan, cinematic-zoom, gravitational-lens, ripple-waves, swirl-vortex, thermal-distortion, domain-warp, ridged-burn,
//     noise-dissolve, shader-wipe) + tint?: role | '#RRGGBB' (its light, ring or burn) + at?, angle?,
//   cover: shape: 'blob' | 'pill' | 'logo' | 'cells' | 'diagonal' + colour?: role | '#RRGGBB' | [up to 3, the bands in turn] +
//     from?: [x, y] + angle? + cells?: number (across) + order?: 'distance' | 'random' | 'scan' + logo?: 'media/<mark.png>' (the
//     brand mark, its alpha the shape) + focus?: [u, v] (the solid point of it that grows to cover),
//   many: one becomes many: the outgoing picture shrinks into every cell of a grid (cells?, order?, from?) this beat uncovers,
//   pass: object: 'media/<cut-out.png>' (it crosses the lens and hides the cut) + scale?: number (its height over the frame's,
//     default 1.6) + angle?, roll?: radians + path?: [[x, y], [x, y]],
//   burn: burn: 'bloom' | 'streaks' | 'flare' + colour?: role | '#RRGGBB' + at?: [x, y] (the light's source),
//   morph: from: [x, y, w, h] (the outgoing's element: a toggle, a card) + via?: [x, y, w, h] (the card it becomes) +
//     radius?: [from, via?, full?] + card?: role | '#RRGGBB',
//   scramble: from: string (the outgoing's word, scrambling out on its spot) + to: string (this beat's, decoding in on
//     the same spot) + at?: [x, y] (the words' centre) + size?: px,
//   peel: mode?: 'curl' | 'rip' (default curl), corner?: 'br' | 'bl' | 'tr' | 'tl' + curl?: 'page' (curl), split?:
//     true (rip in two),
//   strobe: images: string[] (2-6 photos of the story's, cut in a burst before this beat's own picture holds),
//     frames?: number[] (frames each, default STROBE), negative?: number[] (which flash negative: negativeHit, black and white swapped),
//   flash?: 'negative' | 'white' (flash: the first 3 frames, `frames`; a negative is the picture cut to black and white at
//     `threshold` (default 0.5) and swapped),
//   from?: [x, y, w, h] (carry: where the outgoing left the shared photo), ring?: number (match: the outgoing
//     shape's radius at `at`),
//   exit?: { to: [x, y], zoom?: number } (this beat's own way out: over its overlap with the next entry it pushes
//     in on `to`, `zoom` x in all (default 1.5), faster and faster on EASE.exit, read from f.tout: the outgoing
//     half of a velocity-matched cut, so the next beat's iris or window opens on a picture already moving in),
//   line?: string (key words, at most 6) + lineWord?: string }
// The timeline overlaps this entry with the one before by the seam's length, straddling the cut: quick joins
// 5-14 frames (an iris 0.33 s, a slide 0.2 s, a window 0.6 s, a pull 0.45 s, a reskin 0.3 s, a dolly or a spin
// 0.3-0.45 s, a whip 0.45 s, a swoop 0.5 s, a defocus 0.6 s), journeys with something to read 1.4-2.3 s (a lens;
// the edge trace 1.0-1.4 s; a drain 1.0 s; an implode and its opening 0.8 s); a carry, a match, a strobe and a
// flash are hard cuts (no overlap). Its default photo and places only exercise the API: the words stay above
// the caption band (on 9:16 the factory captions the narration in y 1366..1496).
import type * as THREE from 'three';
import { Scene, type Frame, type PostOverrides } from '../engine/scene';
import { Inner } from '../engine/inner';
import { Layer2D, W, H, clearRT, makeRT } from '../engine/gl';
import { loadImage, drawMedia, drawShadow, Footage, type Media, type Grade } from '../engine/media';
import { engraveMedia } from '../engine/engrave';
import { seamInto, inSeam, into, move, peel, carry, pull, relook, implode, travelCut, paintWipe, clipCut, strobeAt, flashAt, negativeHit, shader, cover, pass, burn, morph, swapCut, SHADER_SEAMS, type RelookMode, type MoveKind, type ShaderSeam, type CoverShape } from '../engine/seams';
import { decodeText, wordOpening } from '../engine/graphics/typecraft';
import { TYPE, measure, textPath2D } from '../engine/type';
import type { Handoff } from '../engine/handoff';
import { SAFE, READ_FOOT } from '../engine/spoken';
import { Cam2D, Ground, FlatScene, drawStatement, keyWords, fitKeyWords, matchKey, statementBox, type StatementStyle, type FlatPicture, type FlatAnchor } from '../engine/graphics';
import { LIN, rgba, type PaletteKey } from '../engine/palette';
import { clamp, EASE, DUR } from '../engine/util';
import { FIT, REEL } from '../format';
import { logEnter } from '../engine/motionlog';

const GRADE: Grade = { contrast: 1.06 };
type Rect = [number, number, number, number];
type P = [number, number];
/** The seams that mix this beat with the outgoing picture over an overlap; a carry, a match, a strobe and a flash are hard cuts. */
const MIXED = new Set(['into', 'pull', 'relook', 'implode', 'move', 'whip', 'slide', 'panels', 'defocus', 'peel', 'paint', 'clip', 'shader', 'cover', 'many', 'pass', 'burn', 'morph', 'scramble']);
const HARD = new Set(['carry', 'match', 'strobe', 'flash']);
const TRAVELS = new Set(['whip', 'slide', 'panels', 'defocus']);
const RELOOKS = new Set(['dissolve', 'drain', 'flood', 'edges', 'reskin']);
const MOVES = new Set(['dolly', 'spin', 'swoop']);
/** scales: the lens out of the ring: its radius px, its growth in from a seed and its last opening to cover, s. */
const LENS = { r: 0.36 * Math.min(W, H), in: 0.55, grow: 0.8 };
/** A strobe's framings, one per burst image in turn: wide, a macro, between (zoom, and the focus as a share of the photo). */
const FRAMINGS: [number, number, number][] = [[1, 0.5, 0.5], [2.1, 0.42, 0.36], [1.35, 0.6, 0.62], [1.7, 0.35, 0.7], [1.15, 0.55, 0.4]];

export default class ExampleTransition extends Scene {
  // this scene composites the outgoing picture itself over its incoming overlap (f.under, f.tin)
  override handlesTransition = true;
  private img: Media | null = null;
  private burst: Media[] = [];
  /** clip: the transition clip played over the cut. */
  private clip: Footage | null = null;
  /** cover's logo mask and pass's object. */
  private logo: Media | null = null;
  private object: Media | null = null;
  /** scramble: the two words over both pictures, on one spot. */
  private words = new Layer2D();
  /** into through a word: its glyphs as the mask (black, rimmed '#0f0'), drawn once, and where the dive goes through them. */
  private wordShape: { layer: Layer2D; at: P; r: number; box: Rect } | null = null;
  private ground = new Ground();
  private layer = new Layer2D();
  private key: ReturnType<typeof keyWords> | null = null;
  private style: StatementStyle = { size: 104, x: SAFE.left, y: SAFE.top, maxWidth: SAFE.right - SAFE.left, mode: 'wipe', on: 'ink', shadow: 1, unsaid: 'hidden' };
  /** carry and card: the photo's place in this scene, under the key words. */
  private rest: Rect = [90, 520, 900, 1100];
  /** match: the lens (the photo in a circle) on this scene's sheet, and the camera that opens on it. */
  private lens: [number, number, number] = [W / 2, (H * 900) / 1920, 300];
  private cam: Cam2D | null = null;
  /** The kit example this beat draws as its picture, and the film time its clock starts at. */
  private inner: Inner | null = null;
  /** exit: this beat's picture, drawn here first so it can push in on its way out. */
  private pic: THREE.WebGLRenderTarget | null = null;
  /** scales: the subject at its own scale and the next scale in (flat pictures), the part ringed, when it is ringed and when the iris opens. */
  /** scales: the pictures are drawn in a 1080 x 1920 frame's px, fitted whole into this one, centred (on 9:16 as they are): scale, left, top. */
  private fit = { s: FIT, x: (W - 1080 * FIT) / 2, y: (H - 1920 * FIT) / 2 };
  private atPic(p: P): P { return [this.fit.x + p[0] * this.fit.s, this.fit.y + p[1] * this.fit.s]; }
  private scales: { outer: FlatScene; inner: FlatScene; quiet: [FlatScene, FlatScene]; mark: FlatAnchor; lens: P; ring: number; open: number; hold: number; layer: Layer2D; rt: THREE.WebGLRenderTarget } | null = null;

  override async init() {
    const P = this.ctx.params;
    if (P.seam !== undefined && !MIXED.has(P.seam) && !HARD.has(P.seam)) console.warn(`example-transition: seam '${P.seam}' is not one of ${[...MIXED, ...HARD].join(', ')}: this beat hard-cuts in`);
    if (P.seam === 'relook' && !RELOOKS.has(P.mode)) console.warn(`example-transition: relook mode '${P.mode}' is not ${[...RELOOKS].join(', ')}: drawn as a dissolve`);
    if (P.seam === 'move' && !MOVES.has(P.move)) console.warn(`example-transition: move '${P.move}' is not ${[...MOVES].join(', ')}: drawn as a dolly`);
    if (P.inner) {
      if (P.inner === 'example-transition' || !String(P.inner).startsWith('example-') || !Inner.has(String(P.inner))) console.warn(`example-transition: inner '${P.inner}' is not a kit example (src/scenes/example-*.ts, not this one): this beat draws the photo`);
      else this.inner = await Inner.load(this.ctx, String(P.inner), P.innerParams ?? {}, { start: P.innerStart });
    }
    if (Array.isArray(P.scales) && P.scales.length >= 2 && P.scales.slice(0, 2).every((x: unknown) => x && typeof x === 'object')) {
      // a beat of its own: the subject flat at its scale, its part traced and ringed on its word, then the iris
      // opens out of the ring into the next scale in (the pictures fill the frame under the key words)
      const s = this.ctx.start, e = this.ctx.end, said = (w?: string) => this.said(w), frame: Rect = [0, 330, 1080, 1840];
      const outer = new FlatScene(P.scales[0] as FlatPicture, { said, start: s, end: e, frame, seed: 5 });
      // (the lens holds 2.2 s at least, so a still placed clear of the open word finds it part-way: the gold's frame)
      const ring = this.said(P.markWord) ?? s + 0.5, open = Math.min(e - 3.2, Math.max(ring + 0.9, this.said(P.openWord) ?? s + (e - s) * 0.4));
      const hold = Math.min(e - 1, Math.max(open + 2.2, e - 1.6));
      const mark = outer.anchorOrLargest(P.mark)?.anchor ?? { at: [540, 1000] as P, r: 80, box: [460, 920, 620, 1080] as Rect };
      const pics = [P.scales[0], P.scales[1]] as FlatPicture[], inner = new FlatScene(pics[1], { said, start: open, end: e, frame, seed: 9 });
      // (on a wide frame the pictures stand at the right, larger than whole: both one's words and the ringed part fill
      // the safe area's height over the captions; the key words, centred down it, take the room to their left)
      const ys = [...outer.wordBoxes, ...inner.wordBoxes, mark.box].flatMap((b) => [b[1], b[3]]), y0 = Math.min(...ys), y1 = Math.max(...ys);
      // (on 3:4 and 4:5 whole as on 9:16, raised as far as keeps their lowest word above the captions)
      if (!REEL && W <= H) this.fit.y = Math.min(this.fit.y, READ_FOOT - 20 - y1 * this.fit.s);
      if (W > H) {
        const k = clamp((READ_FOOT - 20 - SAFE.top) / Math.max(1, y1 - y0), FIT, W / 1080);
        this.fit = { s: k, x: W - 1080 * k, y: (SAFE.top + READ_FOOT - 20) / 2 - ((y0 + y1) / 2) * k };
        this.style.maxWidth = this.fit.x - 40 - SAFE.left;
      }
      // (a word still under the captions' top, as on 9:16 where the pictures stand whole under the key words, is lifted above it)
      const above = (READ_FOOT - 20 - this.fit.y) / this.fit.s;
      outer.liftWords(above); inner.liftWords(above);
      // (the lens's centre is the ring's on screen, moved in so at most 40% of it leaves the frame's sides and foot,
      // its top under the key words; on a wide frame anywhere on the pictures)
      const k = 0.6 * LENS.r, m = this.atPic(mark.at), lens: P = W > H ? [clamp(m[0], this.fit.x + k, W - k), clamp(m[1], k, H - k)] : [clamp(m[0], k, W - k), clamp(m[1], (H * 520) / 1920 + 0.9 * LENS.r, (H * 1840) / 1920 - k)];
      // (the two for the lens: the outer without its words, none left beside it; the inner keeping the words centred
      // well in the lens, the subject's own, none showing a stray end at its rim)
      const quiet: [FlatScene, FlatScene] = [new FlatScene(pics[0], { said, start: s, end: e, frame, seed: 5 }), new FlatScene(pics[1], { said, start: open, end: e, frame, seed: 9 })];
      quiet[1].liftWords(above);
      quiet[0].dropWords();
      quiet[1].dropWords((b) => { const [x, y] = this.atPic([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]); return Math.hypot(x - lens[0], y - lens[1]) < LENS.r * 0.6; });
      this.scales = { outer, quiet, inner, mark, lens, ring, open, hold, layer: new Layer2D(), rt: makeRT() };
      logEnter('ring', 'draw', ring, ring + 0.4, { via: 'example-transition scales' });
    }
    if (!this.inner && !this.scales && P.image) this.img = await loadImage(P.image);
    if (P.seam === 'clip') this.clip = await Footage.load(String(P.clip));
    if (P.seam === 'shader' && !SHADER_SEAMS.includes(P.shader)) console.warn(`example-transition: shader '${P.shader}' is not one of ${SHADER_SEAMS.join(', ')}: drawn as a glitch`);
    if (P.seam === 'cover' && P.logo) this.logo = await loadImage(String(P.logo));
    if (P.seam === 'pass') this.object = P.object ? await loadImage(String(P.object)) : null;
    if (P.seam === 'pass' && !this.object) console.warn('example-transition: pass needs `object` (a cut-out in media/): this beat hard-cuts in');
    if (P.seam === 'strobe') {
      const shots = (Array.isArray(P.images) ? P.images : []) as string[];
      // (a strobe is 2-6 photos cut in a burst: fewer is no burst, more is cut off — said, not silent)
      if (shots.length < 2) throw new Error(`example-transition: strobe needs 2-6 images, got ${shots.length}: supply the burst photos or pick another seam`);
      if (shots.length > 6) console.warn(`example-transition: strobe keeps the first 6 of ${shots.length} images`);
      this.burst = await Promise.all(shots.slice(0, 6).map((p) => loadImage(p)));
    }
    // (on the paper sheet, a carry's, a match's or a card's, the key words are ink; on a photo, light over a shade)
    if (this.onSheet()) this.style.on = 'bone';
    if (P.line) {
      this.key = keyWords(String(P.line), this.said(P.lineWord) ?? this.ctx.start + 0.6);
      this.style.size = fitKeyWords(this.key, this.style, { lines: 2, min: 88, max: 120 });
      if (this.scales && W > H) { const b = statementBox(this.key, this.style); this.style.y += (SAFE.top + READ_FOOT) / 2 - (b[1] + b[3]) / 2; }
    }
    // the card under the key words, the photo's own shape, as wide as the frame allows above the picture's foot
    const top = this.key ? statementBox(this.key, this.style)[3] + 50 : SAFE.top;
    if (this.img) {
      const s = Math.min((W - 180) / this.img.w, (SAFE.bottom - top) / this.img.h);
      this.rest = [(W - this.img.w * s) / 2, top, this.img.w * s, this.img.h * s];
    }
    if (P.seam === 'match') {
      // the first frame shows the lens exactly on the outgoing's mark, at its size; then the camera settles to
      // this beat's own framing (the shape holds still while the world arrives round it)
      const [x, y, rr] = this.lens, at = (P.at as P | undefined) ?? [W / 2, H / 2];
      this.lens = [x, Math.max(y, top + rr + 40), rr];
      const z = clamp((P.ring ?? 60) / rr, 0.1, 4), settle = this.ctx.start + 0.5 + DUR.camera;
      this.cam = new Cam2D([matchKey(this.ctx.start, [this.lens[0], this.lens[1]], at, z), { t: settle, x: W / 2, y: H / 2, z: 1, move: DUR.camera }], { creep: 0.02 });
    }
  }
  override async prepare(t: number) {
    await this.clip?.prepare(t - this.ctx.start);
    await this.inner?.prepare(t);
  }
  override release() {
    this.clip?.release();
    this.inner?.release();
  }
  override dispose() { this.inner?.dispose(); this.ground.dispose(); this.layer.texture.dispose(); this.words.texture.dispose(); this.wordShape?.layer.texture.dispose(); this.pic?.dispose(); this.scales?.layer.texture.dispose(); this.scales?.rt.dispose(); }

  /**
   * scales: the outer picture with its part traced (a marching dashed line) and ringed on its word, then on the
   * open word a lens out of that ring (its bone rim) with the inner picture playing in it, held, then opening to it whole.
   */
  private drawScales(f: Frame, out: THREE.WebGLRenderTarget) {
    // (the pictures' own px: the whole frame and a margin, through the fit)
    const r = this.ctx.renderer, S = this.scales!, tf = this.layer.at(f), c = S.layer.ctx, { s: ks, x: fx, y: fy } = this.fit, view: Rect = [(-40 - fx) / ks, (-60 - fy) / ks, (W + 40 - fx) / ks, (H + 60 - fy) / ks];
    const ringR = Math.max(44, Math.min(120, S.mark.r * 0.55));
    const end = S.hold + LENS.grow;
    if (tf < end) {
      S.layer.clear();
      c.save();
      c.translate(fx, fy); c.scale(ks, ks);
      (tf < S.open ? S.outer : S.quiet[0]).draw(c, tf, view);
      const k = clamp((tf - S.ring) / 0.4);
      if (k > 0) {
        // the part's outline, dashed and marching; the ring drawn on round its middle, where the iris will open
        c.save();
        c.strokeStyle = '#D7F55A'; c.lineWidth = 7; c.setLineDash([18, 12]); c.lineDashOffset = -tf * 60; c.globalAlpha = k;
        S.outer.trace(c, this.markName(), tf);
        c.restore();
        c.save();
        c.strokeStyle = '#FFE14D'; c.lineWidth = 9; c.lineCap = 'round';
        c.beginPath(); c.arc(S.mark.at[0], S.mark.at[1], ringR, -Math.PI / 2, -Math.PI / 2 + EASE.enter(k) * Math.PI * 2); c.stroke();
        c.restore();
      }
      c.restore();
      S.layer.upload();
      clearRT(r, S.rt, [0, 0, 0]);
      this.ctx.comp.draw(r, S.layer.texture, S.rt);
    }
    if (tf < S.open) { this.ctx.comp.draw(r, S.rt.texture, out, { mode: 'replace' }); return; }
    S.layer.clear();
    S.layer.ctx.save();
    S.layer.ctx.translate(fx, fy); S.layer.ctx.scale(ks, ks);
    (tf < end ? S.quiet[1] : S.inner).draw(S.layer.ctx, tf, view);
    S.layer.ctx.restore();
    S.layer.upload();
    // (the iris is a seam between two pictures this beat draws: the outer one stands as the outgoing)
    const g: Frame = { ...f, start: S.open, under: S.rt.texture, tin: clamp((f.t - S.open) / (end - S.open)) };
    const to = seamInto(g, out);
    clearRT(r, to, [0, 0, 0]);
    this.ctx.comp.draw(r, S.layer.texture, to);
    into(r, g, out, { at: S.lens, from: LENS.r, hold: [S.open + LENS.in, S.hold], rim: { px: 6, role: 'bone' } });
  }

  /** The outer picture's ringed part's name: the one given, else the part anchorOrLargest chose. */
  private markName() { return String(this.scales?.outer.anchorOrLargest(this.ctx.params.mark)?.name ?? ''); }

  /** exit: how far this beat has pushed in on its way out (1 until its overlap with the next entry). */
  private exitZoom(f: Frame) {
    const x = this.ctx.params.exit;
    if (!x || !(f.tout > 0)) return 1;
    return Math.exp(Math.log(Math.max(1, x.zoom ?? 1.5)) * EASE.exit(clamp(f.tout)));
  }

  /** This beat sits on the paper sheet (a carry, a match or a card), not on a full-frame photo. */
  private onSheet() { const P = this.ctx.params; return P.seam === 'carry' || P.seam === 'match' || (!!P.card && !P.inner); }

  /** card: the capture's card at lt s into the entry, floating 12 px. */
  private cardRect(lt: number): Rect {
    const [x, y, w, h] = this.rest;
    return [x, y + 12 * Math.sin(lt * 0.9), w, h];
  }

  /** This beat's own picture into `to`: a strobe's burst image, the kit example, the photo (or its card) or its engraving. */
  private picture(f: Frame, to: THREE.WebGLRenderTarget): PostOverrides | void {
    const r = this.ctx.renderer, P = this.ctx.params;
    if (this.burst.length) {
      // the burst: each image whole frames at its own framing (a wide, a macro, between), its negatives inverted
      const s = strobeAt(f.t, this.ctx.start, { frames: P.frames, negative: P.negative ?? [2, 6] });
      if (!s.held) {
        const m = this.burst[s.i % this.burst.length]!, [z, fx, fy] = FRAMINGS[s.i % FRAMINGS.length]!;
        clearRT(r, to, LIN.ink);
        drawMedia(r, to, m, { zoom: z, focus: [m.w * fx, m.h * fy], grade: { contrast: 1.12, sat: 0.9 } });
        return s.negative ? negativeHit() : undefined;
      }
    }
    // (the example draws itself whole, on its own clock: no overlap of its own)
    if (this.inner) return this.inner.draw(f, to);
    if (!this.img) {
      this.ground.render(r, to, { t: f.t, light: [W / 2, (H * 1000) / 1920, 1100] });
      return;
    }
    if (P.card) {
      // a real capture as a card on the paper: its shadow, a slow drift (its border on the layer)
      this.ground.render(r, to, { t: f.t, light: [W / 2, (H * 1000) / 1920, 1100] });
      const rect = this.cardRect(f.lt);
      drawShadow(r, to, rect, { radius: 20, soft: 70, opacity: 0.45, offset: [0, 30] });
      drawMedia(r, to, this.img, { rect, grade: GRADE, radius: 20 });
      return;
    }
    clearRT(r, to, LIN.ink);
    // (two registered sides hold one framing; else the picture settles in as the seam opens on it, then creeps on)
    const zoom = P.handoff ? 1.03 : 1.04 - 0.04 * EASE.enterSoft(clamp(f.lt / 1.2)) + 0.02 * f.p;
    if (P.look === 'engrave') engraveMedia(r, to, this.img!, { zoom, grade: GRADE, density: Number(P.density) > 0 ? Number(P.density) : 10, angle: -0.6, ink: P.ground === 'bone' ? 'dark' : 'light', relief: Number(P.relief) || 0 });
    else drawMedia(r, to, this.img!, { zoom, grade: GRADE });
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, P = this.ctx.params;
    // everything this scene draws goes into `to`: inside the overlap of a seam that mixes the two pictures, the
    // seam's own target, else `out` (a hard cut or an unknown seam draws into `out` itself, covering the beat
    // before from this entry's first frame, were the timeline to overlap them)
    const to = this.scales ? out : MIXED.has(P.seam) ? seamInto(f, out) : out;
    let ov: PostOverrides | void = undefined;
    if (this.scales) this.drawScales(f, out);
    else if (P.seam === 'match' && this.cam && this.img) {
      // the lens: the photo in a circle on the sheet, placed through the camera (drawMedia draws in screen px)
      this.ground.render(r, to, { t: f.t, cam: this.cam, light: [W / 2, (H * 1000) / 1920, 1100] });
      const [cx, cy] = this.cam.toScreen(f.t, [this.lens[0], this.lens[1]]), R = this.lens[2] * this.cam.at(f.t).z;
      drawMedia(r, to, this.img, { rect: [cx - R, cy - R, 2 * R, 2 * R], grade: GRADE, radius: R });
    } else if (P.seam === 'carry' && this.img) {
      // the shared photo travels from where the outgoing left it to its card on this sheet; the rest hard-cuts
      this.ground.render(r, to, { t: f.t, light: [W / 2, (H * 1000) / 1920, 1100] });
      const rect = carry(f.t, this.ctx.start, (P.from as Rect | undefined) ?? [0, 0, W, H], this.rest);
      drawShadow(r, to, rect, { radius: 10, soft: 60, opacity: 0.7 * clamp((f.t - this.ctx.start) / 0.3) });
      drawMedia(r, to, this.img, { rect, grade: GRADE, radius: 10 });
    } else {
      // on its way out (exit), the picture is drawn whole first, then pushed in on its point
      const z = this.exitZoom(f);
      if (z > 1) {
        this.pic ??= makeRT();
        ov = this.picture(f, this.pic);
        const [x, y] = (P.exit.to as P | undefined) ?? [W / 2, H / 2];
        this.ctx.comp.draw(r, this.pic.texture, to, { mode: 'replace', scale: [1 / z, 1 / z], offset: [(x / W - 0.5) * (1 - 1 / z), (0.5 - y / H) * (1 - 1 / z)] });
      } else ov = this.picture(f, to);
    }
    const bursting = this.burst.length > 0 && !strobeAt(f.t, this.ctx.start, { frames: P.frames }).held;
    if (this.layer.stale(this.layer.at(f))) {
      const tf = this.layer.at(f), c = this.layer.ctx;
      this.layer.clear();
      if (this.key && tf >= this.key.start - 0.3 && !bursting) {
        // a soft shade behind the key words on the photo (a carry and a match set them on their sheet)
        if (!this.onSheet()) {
          // (over a scales picture off 9:16, beside it or raised under it, a little deeper)
          const b = statementBox(this.key, this.style), g = c.createLinearGradient(0, b[1] - 120, 0, b[3] + 120), a = this.scales && !REEL ? 0.7 : 0.6;
          g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.3, `rgba(0,0,0,${a})`); g.addColorStop(0.7, `rgba(0,0,0,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)');
          c.fillStyle = g; c.fillRect(0, b[1] - 120, this.scales && W > H ? this.fit.x : W, b[3] - b[1] + 240);
        }
        drawStatement(c, this.key, tf, this.style);
      }
      if (this.ctx.params.card && this.img && !this.inner && !bursting) {
        // the card's hairline edge on the paper
        const [x, y, w, h] = this.cardRect(tf - this.ctx.start);
        c.strokeStyle = 'rgba(20,18,16,0.22)'; c.lineWidth = 2;
        c.beginPath(); c.roundRect(x - 1, y - 1, w + 2, h + 2, 21); c.stroke();
      }
      if (this.cam) {
        // the lens's accent rim: the shape the eye carried across the cut
        const [cx, cy] = this.cam.toScreen(tf, [this.lens[0], this.lens[1]]), R = this.lens[2] * this.cam.at(tf).z;
        c.strokeStyle = rgba('signal', 1); c.lineWidth = 5;
        c.beginPath(); c.arc(cx, cy, R + 2, 0, Math.PI * 2); c.stroke();
      }
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, to);
    if (!this.scales) this.seam(f, out);
    if (P.seam === 'scramble') this.scramble(f, out);
    const flash = P.seam === 'flash' ? flashAt(f.t, this.ctx.start, { kind: P.flash === 'white' ? 'white' : 'negative', frames: P.frames, at: P.threshold }) : {};
    return { ...(ov ?? {}), ...flash, ...(P.seam === 'peel' && inSeam(f) ? { ca: 0 } : {}) };
  }

  /**
   * scramble: the outgoing's word scrambling out on its spot (decodeText run backwards to the swap), this beat's decoding
   * in on the same spot from it, over both pictures as they cut under it: the word carries the join.
   */
  private scramble(f: Frame, out: THREE.WebGLRenderTarget) {
    const P = this.ctx.params, r = this.ctx.renderer, at = (P.at as P | undefined) ?? [W / 2, (H * 760) / 1920];
    const t = this.words.at(f);
    if (this.words.stale(t)) {
      const c = this.words.ctx, size = Number(P.size) > 0 ? Number(P.size) : 150;
      // (the swap: the overlap's middle, as swapCut's)
      const L = f.tin > 0 && f.tin < 1 ? (f.t - this.ctx.start) / f.tin : 0.5, swap = this.ctx.start + L / 2;
      this.words.clear();
      const o = { size, align: 'center' as const, on: 'ink' as const, per: 0.035, flicker: 0.16 };
      if (t < swap && P.from) decodeText(c, String(P.from), at[0], at[1], 2 * swap - t, swap, o);
      else if (P.to) decodeText(c, String(P.to), at[0], at[1], t, swap, o);
      this.words.upload();
    }
    this.ctx.comp.draw(r, this.words.texture, out);
  }

  /** into's word: set once across the safe width round `at`, its fill the mask and its outline the rim. */
  private wordMask() {
    if (this.wordShape) return this.wordShape;
    const P = this.ctx.params, word = String(P.text ?? 'OPEN'), [cx, cy] = (P.at as P | undefined) ?? [W / 2, H * 0.42];
    const size = Math.min(560 * FIT, ((SAFE.right - SAFE.left) * 100) / Math.max(1, measure(word, TYPE.key, 100))), w = (measure(word, TYPE.key, 100) * size) / 100;
    const x0 = cx - w / 2, y = cy + size * 0.36, path = textPath2D(word, TYPE.key, size, x0, y);
    const layer = new Layer2D(), c = layer.ctx, box: Rect = [x0 - size * 0.1, y - size, w + size * 0.2, size * 1.3];
    c.fillStyle = '#000'; c.fill(path);
    c.strokeStyle = '#0f0'; c.lineWidth = 2; c.stroke(path);
    layer.upload();
    const o = wordOpening(path, [box[0], box[1], box[0] + box[2], box[1] + box[3]]);
    return (this.wordShape = { layer, at: o.at, r: o.r, box });
  }

  /** The cut out of the scene before, by `seam`: each centred exactly on the outgoing's own spot. */
  private seam(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, P = this.ctx.params, at = (P.at as P | undefined) ?? [W / 2, H / 2], fill = P.fill as PaletteKey | undefined;
    if (P.seam === 'into') {
      if (P.shape === 'word') { const w = this.wordMask(); into(r, f, out, { at: w.at, shape: w.layer, box: w.box, from: w.r, hold: P.hold ?? true, focus: P.focus ?? w.at, fill }); }
      else if (P.calm) into(r, f, out, { at, from: P.ring ?? 60, ease: EASE.move, drift: false, rim: 4 });
      else if (P.camera) into(r, f, out, { camera: true, shape: P.shape === 'circle' ? 'circle' : 'rrect', box: P.box, radius: P.radius, at: P.at, parentGrade: true });
      else into(r, f, out, { at, shape: P.shape === 'rrect' ? 'rrect' : 'circle', box: P.box, radius: P.radius, from: P.from, hold: P.hold, focus: P.focus, fill });
    } else if (P.seam === 'pull') pull(r, f, out, { into: P.into ?? [W / 2 - 160, (H * 800) / 1920, 320, (320 * H) / W], radius: P.radius, travel: P.travel, rim: P.rim });
    else if (P.seam === 'relook') relook(r, f, out, { mode: (RELOOKS.has(P.mode) ? P.mode : 'dissolve') as RelookMode, handoff: P.handoff as Handoff | undefined, ground: P.ground === 'bone' ? 'bone' : 'ink', threshold: P.threshold });
    else if (P.seam === 'implode') implode(r, f, out, { at, fill });
    else if (P.seam === 'move') move(r, f, out, { kind: (MOVES.has(P.move) ? P.move : 'dolly') as MoveKind, at: P.at, angle: P.angle, grow: P.grow, fill: this.onSheet() ? 'bone' : 'ink' });
    else if (TRAVELS.has(P.seam)) travelCut(r, f, out, { mode: P.seam, angle: P.angle ?? 0 });
    else if (P.seam === 'paint') paintWipe(r, f, out, { n: P.strokes, angle: P.angle, seed: P.seed });
    else if (P.seam === 'clip' && this.clip) clipCut(r, f, out, this.clip, { swap: P.swap, view: { blend: P.blend ?? 'normal' } });
    else if (P.seam === 'shader') shader(r, f, out, { name: (SHADER_SEAMS.includes(P.shader) ? P.shader : 'glitch') as ShaderSeam, tint: P.tint, at: P.at, angle: P.angle });
    else if (P.seam === 'cover' || P.seam === 'many') {
      const many = P.seam === 'many';
      cover(r, f, out, { shape: many ? 'cells' : (P.shape ?? 'blob') as CoverShape, fill: many ? 'tiles' : 'colour', colour: P.colour, from: P.from ?? P.at, angle: P.angle, cells: P.cells ?? (many ? 5 : undefined), order: P.order, logo: this.logo ?? undefined, focus: P.focus });
    } else if (P.seam === 'pass' && this.object) pass(r, f, out, { layer: this.object, scale: P.scale, angle: P.angle, roll: P.roll, path: P.path });
    else if (P.seam === 'burn') burn(r, f, out, { kind: P.burn === 'streaks' || P.burn === 'flare' ? P.burn : 'bloom', colour: P.colour, at: P.at });
    else if (P.seam === 'morph') morph(r, f, out, { from: P.from ?? [W / 2 - 160, H / 2 - 50, 320, 100], via: P.via, radius: P.radius, card: P.card });
    else if (P.seam === 'scramble') swapCut(r, f, out, { kind: 'scramble' });
    else if (P.seam === 'peel') peel(r, f, out, P.mode === 'rip' ? { mode: 'rip', angle: P.angle, split: !!P.split, at: P.at } : { from: P.corner ?? 'br', radius: P.curl === 'page' ? 'page' : undefined });
  }
}
