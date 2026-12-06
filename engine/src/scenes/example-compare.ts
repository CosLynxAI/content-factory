// EXAMPLE (a starting point, not a look): THEN AND NOW, ONE DIVIDER. Two registered real images (the same
// view before and after, at one scale: never a generated "before") under one divider: the 'after' is drawn
// through a half-plane clip (drawMedia's clip.edge) on the side the divider has crossed, a 4 px accent rule
// rides the divider, and each side keeps its label beside it (squeezed as the divider passes, a label
// shrinks, then fades as it shrinks on: it gives way without a pop and never leaves the safe area). On its
// word the divider sweeps; held at 50% the frame shows both. As the hook (the entry that opens the film) it
// holds at 50% from frame 0, and its line, the key words that name what changed, builds word by word over a
// soft shade as the voice says it.
// params: { before: 'media/<file>', after: 'media/<file>' (the same size and view), crop?: [x, y, w, h]
//   (source px, the same for both), labels?: [before, after] (a year, a name: at most 2 words and about 14
//   characters each, what the before's side holds at 40 px with the divider at 50%; init warns of a longer one),
//   word?: string (the sweep's word), hold?: number (0..1: where the divider rests before its word;
//   default 0, the before alone; 0.5 on the hook, both), sweep?: 'reveal' (default: on to the far side) |
//   'compare' (50 -> 35 -> 65 -> 50%, 0.6 s each: both kept in view),
//   line?: string (the key words over both, at most 6: on the hook, the line that names the winner) +
//     lineWord?: string (the spoken word they land on; on the hook each word lands as it is said),
//     emphasis?: string[] (words of `line` larger and in the accent),
//   flip?: boolean (a play instead: the before as a card that turns over to the after on its word, the
//     guess held first: flipCard over mediaCanvas, the pictures loaded with { canvas: true }) }
// The divider is vertical: 0 is the left edge, 1 the right; the 'after' lies left of it.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D, W, H, clearRT } from '../engine/gl';
import { loadImage, drawMedia, mediaCanvas, lumaUnder, type Media, type Grade, type View } from '../engine/media';
import { SAFE } from '../engine/spoken';
import { LIN, rgba } from '../engine/palette';
import { luminance, shadeFor } from '../engine/legible';
import { Ground, label, labelWidth, flipCard, drawStatement, statementBox, keyWords, keyWordsSaid, fitKeyWords, boolParam, type StatementStyle } from '../engine/graphics';
import { clamp, keys, EASE } from '../engine/util';
import { TK } from '../format';
import { TYPE } from '../engine/type';

const GRADE: Grade = { contrast: 1.05 };
/**
 * A divider label's sizes (px): its own; the least it is squeezed to as its side narrows (still read on a
 * phone); and the size at which it is gone, fading as it shrinks from the one to the other.
 */
const LABEL = { size: 40 * TK, min: 28 * TK, gone: 18 * TK };
/** Between the divider and a label's near edge (px). */
const LABEL_GAP = 24;

/**
 * The size (px, at most LABEL.size) at which a label and its plate's far margin (a quarter of its size: see
 * label()) fill `room`, measured from where it is set: widths scale with the size.
 */
function labelFit(text: string, room: number) {
  return Math.min(LABEL.size, Math.max(0, room) / (labelWidth(text, LABEL.size, TYPE.label) / LABEL.size + 0.25));
}

/**
 * Where a label is set beside the divider at d (screen px: the before's left-aligned right of it, the after's
 * right-aligned left of it), its near edge held inside the safe area (with the divider at a frame edge the
 * label waits at the safe area's), and the room it has out to the safe area's far edge.
 */
function labelAt(side: 'before' | 'after', d: number) {
  const pad = LABEL.size * 0.25;
  const x = side === 'before' ? Math.max(d + LABEL_GAP, SAFE.left + pad) : Math.min(d - LABEL_GAP, SAFE.right - pad);
  return { x, room: side === 'before' ? SAFE.right - x : x - SAFE.left };
}

export default class ExampleCompare extends Scene {
  private before!: Media;
  private after!: Media;
  private layer = new Layer2D();
  private ground = new Ground({ kind: 'dots', polarity: 'ink', step: 36, strength: 0.5 });
  // the hook (the entry that opens the film) shows both from frame 0, its line building word by word as the
  // voice says it (its spoken time: keyWordsSaid)
  private hook = this.ctx.start < 0.05;
  private key = !this.ctx.params.line ? null
    : this.hook ? keyWordsSaid(String(this.ctx.params.line), this.ctx.lyrics, this.ctx.start, this.ctx.end)
    : keyWords(String(this.ctx.params.line), this.said(this.ctx.params.lineWord) ?? this.ctx.start + 0.3);
  private style: StatementStyle = {
    size: 120, x: SAFE.left, y: SAFE.top + 20, maxWidth: SAFE.right - SAFE.left, mode: 'slam',
    emphasis: this.ctx.params.emphasis, on: 'ink', shadow: 1, unsaid: 'hidden',
  };
  private box: [number, number, number, number] = [0, 0, 0, 0];
  private flip = boolParam('example-compare', 'flip', this.ctx.params.flip) ?? false;
  /** The shade behind the line over the pictures (0..1: init). */
  private shade = 0.6;

  override async init() {
    const P = this.ctx.params;
    if (!this.flip) for (const n of this.labelNotes()) console.warn(n);
    // (a flip draws the pictures on Canvas2D: they keep an upright copy)
    [this.before, this.after] = await Promise.all([loadImage(P.before, { canvas: this.flip }), loadImage(P.after, { canvas: this.flip })]);
    // (a different aspect would stretch one picture over the other's frame: a size change that reads as a change in the product)
    if (Math.abs(this.before.w / this.before.h / (this.after.w / this.after.h) - 1) > 0.01) throw new Error(`example-compare: ${P.before} (${this.before.w}x${this.before.h}) and ${P.after} (${this.after.w}x${this.after.h}) differ in aspect: register them to one view first`);
    if (this.before.w !== this.after.w || this.before.h !== this.after.h) console.warn(`example-compare: ${P.before} and ${P.after} differ in size: register them to one view first`);
    // (one picture as both sides is a rigged comparison, never a terse brief: refuse, naming the file)
    if (String(P.before) === String(P.after)) throw new Error(`example-compare: before and after are the same picture ('${String(P.before).slice(0, 80)}'): a comparison needs two pictures`);
    if (this.key) {
      // as big as two lines allow (96-140 px), in the upper third
      this.style.size = fitKeyWords(this.key, this.style, { lines: 2, min: 96, max: 140 });
      this.box = statementBox(this.key, this.style);
      // the shade: the least that holds the line (bone, and the accent of an emphasis word) at the engine's 3:1
      // over either picture as render draws them (the divider moves: both pass under the line)
      const types = [luminance(LIN.bone), ...((P.emphasis ?? []).length ? [luminance(LIN.signal)] : [])];
      const bg = [this.before, this.after].map((m) => lumaUnder(m, { crop: P.crop, grade: GRADE }, this.box)).filter((x): x is number => x !== null);
      if (bg.length) this.shade = Math.max(...bg.map((b) => shadeFor(b, types)));
    }
  }
  override dispose() { this.layer.texture.dispose(); this.ground.dispose(); }

  /** Where the divider is at t (0 left edge .. 1 right edge): held, then swept on its word. */
  private divider(t: number) {
    const P = this.ctx.params, hold = P.hold ?? (this.hook ? 0.5 : 0), w = this.said(P.word) ?? this.ctx.start + 0.8;
    if (P.sweep === 'compare') return keys(t, [[w, 0.5], [w + 0.6, 0.35, EASE.move], [w + 1.2, 0.65, EASE.move], [w + 1.8, 0.5, EASE.move]]);
    return keys(t, [[w, hold], [w + 0.8, 1, EASE.move]]);
  }

  /**
   * The labels beside the divider at d (screen px): the after's right-aligned left of it, the before's
   * left-aligned right of it, each with its whole plate inside the safe area (past it the divider would push
   * it off the frame, or under the app's buttons). As its side narrows a label shrinks, to LABEL.min, then
   * fades as it shrinks on: it gives way without a pop, and comes back the same way.
   */
  private labelsAt(d: number) {
    const [bef, aft] = (this.ctx.params.labels as [string, string] | undefined) ?? [];
    const out: { text: string; x: number; align: 'left' | 'right'; size: number; alpha: number }[] = [];
    for (const [side, text] of [['after', aft], ['before', bef]] as const) {
      if (!text) continue;
      const { x, room } = labelAt(side, d), size = labelFit(text, room);
      const alpha = clamp((size - LABEL.gone) / (LABEL.min - LABEL.gone));
      if (alpha > 0) out.push({ text, x, align: side === 'before' ? 'left' : 'right', size, alpha });
    }
    return out;
  }

  /**
   * A note for each label the divider squeezes where the scene means it to be read: under its own size where
   * the divider rests, or faded out at the far points of the 'compare' sweep (both kept in view there).
   * init() warns of them: a shorter label is the fix.
   */
  private labelNotes() {
    const P = this.ctx.params, [bef, aft] = (P.labels as [string, string] | undefined) ?? [];
    // where the divider is read, and the size a label must keep there
    const at: [number, number][] = P.sweep === 'compare' ? [[0.5, LABEL.size], [0.35, LABEL.min], [0.65, LABEL.min]]
      : [[P.hold ?? (this.hook ? 0.5 : 0), LABEL.size], [1, LABEL.size]];
    const notes: string[] = [];
    for (const [side, text] of [['before', bef], ['after', aft]] as const) {
      if (!text) continue;
      for (const [r, need] of at) {
        // (a side is read while it is open: the before's short of the right edge, the after's past the left)
        if (side === 'before' ? r >= 1 : r <= 0) continue;
        const { room } = labelAt(side, r * W), s = labelFit(text, room);
        if (s >= need) continue;
        const fits = Math.max(0, Math.floor((room - need * 0.25) / labelWidth('0', need, TYPE.label)));
        const shown = s <= LABEL.gone ? 'is hidden' : s < LABEL.min ? `fades out (${Math.floor(s)} px)` : `is set at ${Math.floor(s)} px, not ${LABEL.size},`;
        notes.push(`example-compare: the ${side} label "${text}" ${shown} with the divider at ${Math.round(r * 100)}%: ${fits} characters fit there at ${need} px; keep each label to 2 short words (a year, a name)`);
        break;
      }
    }
    return notes;
  }

  /** Whether the line is up at tf (its shade easing in just before its first word). */
  private lineUp(tf: number) { return !!this.key && tf >= this.key.start - 0.3; }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, P = this.ctx.params;
    if (this.flip) {
      // the card on the sheet, under the line if there is one, turning over on its word (the pictures in their
      // own shape, as wide as the frame allows)
      this.ground.render(r, out, { t: f.t, light: [W / 2, (H * 900) / 1920, 1000] });
      if (this.layer.stale(this.layer.at(f))) {
        const tf = this.layer.at(f), c = this.layer.ctx, m = this.before;
        const top = this.key ? Math.max(SAFE.top + 80, this.box[3] + 50) : SAFE.top + 80, s = Math.min((W - 280) / m.w, Math.min((H * 1150) / 1920, SAFE.bottom - top) / m.h);
        this.layer.clear();
        const face = (pic: Media) => (cc: CanvasRenderingContext2D, w: number, h: number) => cc.drawImage(mediaCanvas(pic), 0, 0, w, h);
        flipCard(c, [(W - m.w * s) / 2, top, m.w * s, m.h * s], tf, this.said(P.word) ?? this.ctx.start + 1.2, face(this.before), face(this.after));
        if (this.lineUp(tf)) drawStatement(c, this.key, tf, this.style);
        this.layer.upload();
      }
      this.ctx.comp.draw(r, this.layer.texture, out);
      return {};
    }
    const view: View = { crop: P.crop, zoom: 1 + 0.02 * f.p, grade: GRADE };
    // the two pictures in one view: the after through a half-plane, on the side the divider has crossed
    const x = this.divider(f.t) * W;
    clearRT(r, out, LIN.ink);
    drawMedia(r, out, this.before, view);
    drawMedia(r, out, this.after, { ...view, clip: { edge: [x, 0, Math.PI] } });
    if (this.layer.stale(this.layer.at(f))) {
      const tf = this.layer.at(f), c = this.layer.ctx, d = this.divider(tf) * W;
      this.layer.clear();
      // the rule on the divider
      c.fillStyle = rgba('signal', 1);
      c.fillRect(d - 2, 0, 4, H);
      if (this.lineUp(tf)) {
        // a soft band of shade behind the line only (each picture keeps its own light below it), over the rule,
        // easing in just before the line lands; then the words
        const a = this.shade * Math.min(1, (tf - (this.key!.start - 0.3)) / 0.3);
        const top = this.box[1] - 120, bottom = this.box[3] + 120, at = (y: number) => (y - top) / (bottom - top);
        const g = c.createLinearGradient(0, top, 0, bottom);
        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(at(this.box[1]), `rgba(0,0,0,${a})`);
        g.addColorStop(at(this.box[3]), `rgba(0,0,0,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g; c.fillRect(0, Math.max(0, top), W, bottom - Math.max(0, top));
        drawStatement(c, this.key, tf, this.style);
      }
      // each side's label beside the divider, giving way as its side narrows (under the line, if there is one)
      const y = this.key ? this.box[3] + 60 : SAFE.top + 40;
      for (const l of this.labelsAt(d)) label(c, l.text, l.x, y, tf, this.ctx.start, { align: l.align, size: l.size, alpha: l.alpha });
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, out);
    return {};
  }
}
