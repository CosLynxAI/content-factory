// EXAMPLE (a starting point, not a look): LETTERS THAT FLY INTO THEIR NEW WORD (`from`), or THE WORD IS THE WINDOW.
// The flight (Remocn's kinetic-morph-text, MIT: its pairing, its ease and its stagger, glyphFlight): the
// subject's real change set as solid key type (TYPE.claim, its case kept), as large as the longest of its words allows
// across the safe width, each word flying into the next on its cue word: every letter of the old leaves its place and
// lands in the new (a letter kept stays, one that changes swaps mid-flight and lands in the accent, a leftover folds
// into its neighbour or rises away, a newcomer rises in); a chain of words is the source's phrase timeline, one
// flight a cue. Each letter in flight is out of focus by its speed and sharpens as it lands (the source's focus
// resolve), its changed letters landing in the accent: which letters carried over is the change. Over the word,
// the one it was, small and dim. Over the print of the subject's picture (the whole frame, drained to a dim
// monochrome) or, with none, the off-white page; a handheld drift.
// Write the change the subject itself makes, mid-action: a value turning into the next (a voltage stepped down,
// a reading dropping, a price after its fee), a word becoming what it means (an acronym unpacked, a typo corrected,
// an anagram). Never a bare word; for the stills, one mid-flight (0.35-0.6 s after a cue: the letters in the air,
// soft, some landed) and one 1.2 s and more after another cue (the new word landed under the one it was).
// The window (no `from`): one or two key words set edge to edge in Anybody's narrowest width at weight 900, drawn
// tall (half again their height), cut through a dark print of the picture: inside the letters the same subject
// plays sharp, pushed in, graded into the film's one accent (its darks lifted, so a dark picture still fills them);
// the word lands on its word (1.06 -> 1); `dive` takes the camera through the letters until the picture is the frame.
// params: { clip?: 'media/<frames dir>', image?: 'media/<file>' (one of them; the flight may have none),
//   from?: string (the word the flight starts from: 1-2 words, '\n' between lines),
//   text: string (the flight: the word it lands on, or a chain of them 'a|b' each a flight on its own cue;
//     the window: 1-2 words), word?: string (the cue the flight, or the window's word, happens on; default the
//     cut), words?: string[] (a chain's cues, one a word of `text`), y?: number (the letters' middle; default 900
//     for the flight, 960 (the frame's middle) for the window: on 9:16, the same shares of H on another frame),
//   focus?: [x, y] (source px: the part of the picture the letters show; default its centre. Name the
//     picture's telling part, a screen and not the dark keyboard under it),
//   dive?: string (the window only: the word the camera dives through the letters on: they scale 12^p about `into`
//     over 1.6 s, accelerating, the picture's band opening to the whole frame: dive into a portrait or 4K clip),
//   into?: [x, y] (screen px: a point inside the thickest stroke; default the first letter's stem) }
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D, W, H, clearRT } from '../engine/gl';
import { Footage, loadImage, drawMedia, lumaMap, type Media, type Grade } from '../engine/media';
import { F, TYPE, font, layout } from '../engine/type';
import { Cam2D, fitStatement, glyphFlight, Ground, swatch } from '../engine/graphics';
import { typeColor } from '../engine/graphics/swatch';
import { LIN } from '../engine/palette';
import { markCanvas } from '../engine/legible';
import { SAFE, READ_FOOT } from '../engine/spoken';
import { clamp, lerp, ease, EASE } from '../engine/util';
import { FIT } from '../format';

const FAMILY = F.grotesk(62, 900);
/** The picture inside the letters: a duotone toward the accent. */
const INSIDE: Grade = { sat: 0, contrast: 1.3, exposure: 1.2, tint: LIN.signal, tintAmt: 0.82 };
/** The print the letters are cut through: the same picture, drained and dim. */
const OUTSIDE: Grade = { sat: 0, contrast: 1.1, exposure: 0.2, tint: LIN.ink, tintAmt: 0.3 };
/** The print under a flight: the subject still reads behind solid key type. */
const PRINT: Grade = { sat: 0, contrast: 1.1, exposure: 0.34, tint: LIN.ink, tintAmt: 0.3 };
/** The letters' height over their set size (tall poster type). */
const TALL = 1.5;
/** The flight's middle: y 900 on 9:16, the same share of H on another frame. */
const FLIGHT_Y = (H * 900) / 1920;

export default class ExampleLetters extends Scene {
  private clip: Footage | null = null;
  private photo: Media | null = null;
  /** The letters filled: the window the picture is drawn through. */
  private mask = new Layer2D();
  private from = this.ctx.params.from === undefined ? null : String(this.ctx.params.from);
  private text = this.from === null ? String(this.ctx.params.text ?? '').toUpperCase() : String(this.ctx.params.text ?? '');
  /** With `from`: the words in order (`from`, then each of `text`'s chain) and when each flight to the next begins. */
  private words = this.from === null ? [] : [this.from, ...this.text.split('|').map((w) => w.trim()).filter(Boolean)];
  private flights: number[] = [];
  /** The window's picture lifted by its own light (a dark picture would leave the letters black): the exposure's gain. */
  private gain: number | undefined;
  /** With `from`: the flying letters, on a layer of their own (drawn on the motion-blur sub-frames while they fly), and the paper under them when there is no picture. */
  private type: Layer2D | null = this.from === null ? null : new Layer2D();
  private paper: Ground | null = null;
  /** With `from`: the camera the flight is shot through (its handheld drift; the paper moves with it). */
  private cam = new Cam2D([{ t: this.ctx.start, x: W / 2, y: H / 2, z: 1 }], { creep: 0.012 });
  private size = 300;
  /** With `from`: the most lines either word is set in. */
  private rows = 1;
  private at = this.said(this.ctx.params.word) ?? this.ctx.start + 0.2;
  private diveAt = this.said(this.ctx.params.dive);
  // (a dive word that resolves nowhere leaves the camera standing off: said once, not every frame)
  private diveWarned = (() => { const d = this.ctx.params.dive; if (typeof d === 'string' && d && this.said(d) === undefined) { console.warn(`example-letters: dive '${d.slice(0, 40)}' is not said: the camera never dives`); return true; } return false; })();

  override async init() {
    const P = this.ctx.params;
    if (P.clip) this.clip = await Footage.load(P.clip);
    else if (P.image || this.from === null) this.photo = await loadImage(P.image);
    else this.paper = new Ground();
    // (a flight is set in the claim face, as large as its longer word allows across the safe width)
    // (its lines centred on y, 1.12 apart, the block between the safe top and the caption band: a line's foot is 0.58 of the size under its middle)
    if (this.from !== null) {
      if (this.words.length < 2) throw new Error('example-letters: a flight needs `text`, the word `from` flies into');
      // (each flight on its cue, else the chain spread over the entry from its start)
      const cues: unknown[] = Array.isArray(P.words) ? P.words : [P.word], n = this.words.length - 1, s = this.ctx.start, span = this.ctx.end - s;
      this.flights = Array.from({ length: n }, (_, i) => this.said(cues[i] === undefined ? undefined : String(cues[i])) ?? s + 0.2 + (span * 0.8 * i) / Math.max(1, n));
      // (a cue said before the one ahead of it, or a missing cue spread past a later cue, flies the words out of order)
      this.flights.forEach((t, i) => { if (i && t <= this.flights[i - 1]!) throw new Error(`example-letters: the flight into words[${i + 1}] (${JSON.stringify(this.words[i + 1]!.slice(0, 30))}) begins at ${t.toFixed(2)} s, not after the one into words[${i}] at ${this.flights[i - 1]!.toFixed(2)} s: set the cues words[${i - 1}] and words[${i}] in the order the flights go`); });
      const lines = this.words.map((w) => w.split('\n')), y = P.y ?? FLIGHT_Y;
      this.rows = Math.max(...lines.map((l) => l.length));
      const room = Math.min(READ_FOOT - 24 - y, y - SAFE.top) / ((this.rows - 1) * 0.56 + 0.58);
      this.size = Math.min(340, room, ...lines.flat().map((s) => fitStatement(s, SAFE.right - SAFE.left + 60, TYPE.claim, 340)));
      return;
    }
    // (edge to edge: the frame's width less a 40 px margin each side; a short frame's by its height)
    this.size = fitStatement(this.text, W - 80, FAMILY, 900 * FIT);
  }
  override prepare(t: number) { return this.clip?.prepare(t - this.ctx.start); }
  override release() { this.clip?.release(); }
  override dispose() { this.mask.texture.dispose(); this.type?.texture.dispose(); this.paper?.dispose(); }

  /** How far the dive has gone at t: 1 (no dive) .. 24 (through), scaling 12^p on an accelerating in-quad. */
  private dive(t: number) {
    return this.diveAt === undefined ? 1 : Math.pow(12, 1.28 * ease.inQuad(clamp((t - this.diveAt) / 1.6)));
  }

  /** The letters at t, filled: landing on their word (scale and opacity), set centred on y, diving about `into`. */
  private letters(c: CanvasRenderingContext2D, t: number) {
    const k = EASE.enter(clamp((t - this.at) / 0.25));
    if (k <= 0) return;
    const y = this.ctx.params.y ?? H / 2, w = layout(this.text, FAMILY, this.size, -0.03 * this.size).width, s = lerp(1.06, 1, k);
    const [ix, iy] = (this.ctx.params.into as [number, number] | undefined) ?? [W / 2 - w / 2 + this.size * 0.09, y], d = this.dive(t);
    c.save();
    c.translate(ix, iy); c.scale(d, d); c.translate(-ix, -iy);
    c.translate(W / 2, y); c.scale(s, s * TALL);
    c.font = font(FAMILY, this.size); c.letterSpacing = `${-0.03 * this.size}px`; c.textBaseline = 'alphabetic';
    c.globalAlpha = k;
    c.fillStyle = '#fff'; c.fillText(this.text, -w / 2, this.size * 0.36);
    // (the word is key type once it has landed, until a dive begins: then the letters are the window, not a
    // word; the colour looked for is the accent the picture is graded to inside them)
    if (k >= 1 && d === 1) markCanvas(c, { text: this.text, box: [-w / 2, -0.42 * this.size, w / 2, 0.48 * this.size], color: LIN.signal, family: FAMILY, kind: 'label' });
    c.restore();
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, tf = this.mask.at(f);
    if (this.type) return this.flight(f, out);
    clearRT(r, out, LIN.ink);
    if (this.mask.stale(tf)) { this.mask.clear(); this.letters(this.mask.ctx, tf); this.mask.upload(); }
    const m = this.clip ? this.clip.at(f.lpt) : this.photo!, d = this.dive(f.t), through = d >= 24;
    const [fx, fy] = (this.ctx.params.focus as [number, number] | undefined) ?? [m.w / 2, m.h / 2];
    const focus: [number, number] = [fx + m.w * (0.16 * f.p - 0.08), fy];
    // the print the letters are cut through: the whole frame, drained, dim and soft (a backdrop never enlarges
    // a clip's grain into view)
    if (!through) drawMedia(r, out, m, { fit: 'cover', zoom: 1.15 + 0.1 * f.p, focus, blur: 3, grade: OUTSIDE });
    // the picture inside the letters, covering their band (it grows with them through a dive until it is the
    // frame), drifting across 1.3 -> 1.45 of it about `focus`
    const y = this.ctx.params.y ?? H / 2, iy = (this.ctx.params.into as [number, number] | undefined)?.[1] ?? y;
    const top = clamp(iy + (y - 0.6 * TALL * this.size - iy) * d, 0, H), bottom = clamp(iy + (y + 0.6 * TALL * this.size - iy) * d, 0, H);
    // (once the dive is through the letters, the picture is the frame)
    // (lifted by the picture's own mean light, once: a night sky or a dark machine still fills the letters with the accent)
    if (this.gain === undefined) { const L = lumaMap(m); this.gain = L ? clamp(0.12 / Math.max(1e-3, L.l.reduce((a, v) => a + v, 0) / L.l.length), 1, 6) : 1; }
    drawMedia(r, out, m, { rect: [0, top, W, Math.max(1, bottom - top)], fit: 'cover', zoom: 1.8 + 0.15 * f.p, focus, grade: { ...INSIDE, exposure: INSIDE.exposure! * this.gain, lift: 0.02 + 0.1 * clamp((this.gain - 1) / 5) }, clip: through ? undefined : { mask: this.mask.texture } });
    // (no bloom: the letters' edge is the cut, not a glow)
    return { bloom: 0.1, bloomThreshold: 1.6 };
  }

  /** An anagram's letters, the same set in another order (its movers land in the accent). */
  private anagram = (a: string, b: string) => [...a.toLowerCase().replace(/\W/g, '')].sort().join('') === [...b.toLowerCase().replace(/\W/g, '')].sort().join('');

  /** The flight on at t: the last whose cue has come (the first before any), its words and its start. */
  private flightAt(t: number) {
    const i = Math.max(0, this.flights.findLastIndex((at) => t >= at));
    return { from: this.words[i]!, to: this.words[i + 1]!, at: this.flights[i]! };
  }

  /** Once the flight has begun (one line only): the word it was, small and dim over the new one, a rule under it. */
  private map(c: CanvasRenderingContext2D, t: number, base: number, fromWord: string, at: number) {
    const k = EASE.enter(clamp((t - at) / 0.4));
    if (k <= 0) return;
    const on = this.paper ? this.paper.on : 'ink', sw = swatch(on), fam = TYPE.claim, small = 76;
    const A = layout(fromWord, fam, small, 0.18 * small), ax = W / 2 - A.width / 2, ay = base - this.size * 0.76 - 110 + 20 * (1 - k);
    c.save(); c.globalAlpha = k; c.textBaseline = 'alphabetic';
    c.font = font(fam, small); c.letterSpacing = `${0.18 * small}px`; c.fillStyle = sw.type(0.55); c.fillText(fromWord, ax, ay); c.letterSpacing = '0px';
    c.fillStyle = sw.rule(0.5); c.fillRect(ax, ay + 22, A.width - 0.18 * small, 2);
    c.restore();
    if (k >= 1) markCanvas(c, { text: fromWord, box: [ax, ay - small * 0.76, ax + A.width, ay + small * 0.22], color: typeColor(on, sw.type(0.55)), family: fam, kind: 'label', size: small });
  }

  /** `from` flying into `text` on its word over the print (or the paper), the letters drawn on the sub-frames while they fly. */
  private flight(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, layer = this.type!, m = this.clip ? this.clip.at(f.lpt) : this.photo;
    if (this.paper) this.paper.render(r, out, { t: f.t, cam: this.cam, light: [W / 2, 900, 1100] });
    else {
      clearRT(r, out, LIN.ink);
      const [fx, fy] = (this.ctx.params.focus as [number, number] | undefined) ?? [m!.w / 2, m!.h / 2];
      drawMedia(r, out, m!, { fit: 'cover', zoom: 1.15 + 0.1 * f.p, focus: [fx + m!.w * (0.16 * f.p - 0.08), fy], blur: 2, grade: PRINT });
    }
    const tb = layer.at(f);
    if (layer.stale(tb)) {
      layer.clear();
      layer.ctx.save();
      this.cam.apply(layer.ctx, tb);
      const y0 = (this.ctx.params.y ?? FLIGHT_Y) + this.size * (0.36 - (this.rows - 1) * 0.56);
      const { from, to, at } = this.flightAt(tb);
      glyphFlight(layer.ctx, from, to, tb, at, { x: W / 2, y: y0, size: this.size, on: this.paper ? this.paper.on : 'ink', moved: this.anagram(from, to) });
      if (this.rows === 1) this.map(layer.ctx, tb, y0, from, at);
      layer.ctx.restore();
      layer.upload();
    }
    // (drawn at tb: carried to the sub-frame's drift, so the letters and the paper move as one)
    this.ctx.comp.draw(r, layer.texture, out, this.cam.smear(f.t, tb));
    return { bloom: 0.1, bloomThreshold: 1.6 };
  }
}
