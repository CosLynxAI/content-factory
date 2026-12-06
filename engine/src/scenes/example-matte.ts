// EXAMPLE (a starting point, not a look): A SUBJECT CUT OUT OF MOVING PICTURES (Matte: the lift gate run on a clip).
// Any subject out of any frames: a person in web footage, a product turning on a table, a figure in another kit's own
// render cut into frames (node <factory>/lib/util/liftguard.js public/media/<frames>/ [--box | --point | --part]). The
// clip plays whole; on its word the ground behind the subject gives way, opening from the subject outward, to
// another (its own room emptied and darkened, a paper sheet, a colour card, a picture or another clip), the key word
// lands huge BEHIND the subject while it keeps moving in front of it, a die-cut white rim makes it a sticker, and a
// hand-drawn ring boils round its outline as it moves. Each part is a choice: the swap with no word, the word with no
// swap, the rim alone, the ring alone; any kit's layer can sit where the word sits (a card, a chart, a map).
// with: the subject in front of any kit: draw the clip, the kit's layer (`targetMedia`; a chart, a map or a whole 3D Stage
//   through `Inner`), then the clip through `{ matte: cut.at(ct) }`; `{ matte, invert: true }` the room without them (the
//   dolly zoom: the plate's zoom grows while the subject's View holds); `cut.frame(ct)`: `outline` (a rim, a boiling ring,
//   a path for `pointAtLength` to send a kit round the body), `box` and `centre` (a label, cards orbiting behind and in
//   front), `offEdge`; a second subject `--as <name>`; the cut clip on a 3D `MediaPlane`; under a `Cam2D` push or any seam
// params: { clip: 'media/<frames dir>' (its matte beside it), matte?: 'media/<clip>.<name>' (a cut made --as <name>;
//   default the clip's own), word?: string (the swap and the word land on it; default 0.6 s in), text?: string (the
//   word set behind the subject, 1-2 words; '' none), ground?: 'plate' (the clip's own room, emptied: <clip>.plate.png)
//   | 'paper' (default) | 'card' | 'media/<picture>' | 'media/<frames dir>' (another clip), rim?: number (the
//   sticker's white rim, px; default 9, 0 none), ring?: boolean (default true), focus?: [x, y] (the clip's source px
//   at the frame's centre), zoom?: number (default 1), fit?: 'cover' | 'contain' (the whole shot: a wide clip's
//   subject kept whole in a tall frame; default cover when the clip and the frame are both tall or both wide),
//   stand?: [x, y, h] (with a picture or clip ground: the subject lifted out of its clip and standing on that picture
//   from the start, its foot at screen [x, y], h px tall; rim 0 and no ring by default), lens?: { focus?: number |
//   'subject' (the depth held sharp, 0..1 near white on the picture's depth map; default 'subject': the depth at the
//   subject's foot), size?: number (px of blur a full depth away; default 28) } (with a picture ground and its
//   <picture>.depth.png from the lift gate: the picture defocused by its depth as a lens would, and the subject as
//   soft as the ground it stands on) }
// On a picture or clip ground the subject is integrated into it (media.ts integrate, View.on): the picture's light
// wrapped into its edge, its contact and cast shadow on the ground the lift gate fitted on the picture
// (<picture>.ground.json), its black and white points, cast, grain and sharpness matched; never a sticker pasted on.
// Laid out from W, H and SAFE: the word sits between SAFE's top and the caption band, whatever the frame.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D, clearRT } from '../engine/gl';
import { Footage, Matte, offEdge, loadImage, loadGround, depthAt, drawMedia, bandViews, toScreen, rgbUnder, type Media, type View, type Grade, type Ground, type Plate } from '../engine/media';
import { TYPE, fitSize } from '../engine/type';
import { HEX, LIN, css, type Colour } from '../engine/palette';
import { clamp, EASE } from '../engine/util';
import { W, H, K, SAFE, READ_FOOT } from '../format';
import { paperGround, paperColour, castShadow, inkPoly, drawInk, smoothPts, type PaperKind } from '../engine/graphics';

const GRADE: Grade = { contrast: 1.06, sat: 1.0 };
type P = [number, number];

/** The outline (or a run of it: `closed` false) pushed out by `d` px along each corner's normal (a ring drawn round a body, never on it). */
function offset(pts: P[], d: number, closed = true): P[] {
  const n = pts.length;
  return pts.map((p, i) => {
    const a = closed ? pts[(i + n - 1) % n]! : pts[Math.max(0, i - 1)]!, b = closed ? pts[(i + 1) % n]! : pts[Math.min(n - 1, i + 1)]!;
    const tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1;
    // (clockwise on screen, y down: the outside is to the left of the way it runs)
    return [p[0] + (ty / l) * d, p[1] - (tx / l) * d];
  });
}

export default class ExampleMatte extends Scene {
  private P = this.ctx.params;
  private clip!: Footage;
  private cut!: Matte;
  private ground: Media | Footage | null = null;
  private floor: Ground | null = null;
  private depth: Media | null = null;
  private back = new Layer2D();
  private front = new Layer2D();
  private t0 = this.said(this.P.word) ?? this.ctx.start + 0.6;

  override async init() {
    const clip = String(this.P.clip);
    const [footage, cut] = await Promise.all([Footage.load(clip), Matte.load(String(this.P.matte ?? clip))]);
    this.clip = footage; this.cut = cut;
    const g = String(this.P.ground ?? 'paper');
    if (g === 'plate') this.ground = await loadImage(`${String(this.P.matte ?? clip)}.plate.png`);
    else if (/\.(jpe?g|png|webp)$/i.test(g)) this.ground = await loadImage(g);
    else if (g.startsWith('media/')) this.ground = await Footage.load(g);
    // a new picture under the subject: the ground the lift gate fitted on it, for the subject's shadow
    if (this.ground && g !== 'plate') this.floor = await loadGround(g);
    // its depth map, for the lens
    if (this.P.lens && /\.(jpe?g|png|webp)$/i.test(g)) this.depth = await loadImage(g.replace(/\.[^./]+$/, '.depth.png'));
  }

  /** The subject's View standing on the new picture (params.stand): its first frame's foot at [x, y], its height h, whatever it does after. */
  private standView(m: Media): View {
    const [x, y, h] = this.P.stand as [number, number, number], box = this.cut.frame(0).box ?? [0, 0, m.w, m.h];
    const s = h / box[3];
    return { rect: [x - (box[0] + box[2] / 2) * s, y - (box[1] + box[3]) * s, m.w * s, m.h * s], fit: 'contain', grade: GRADE };
  }

  override async prepare(t: number) {
    const ct = t - this.ctx.start;
    await Promise.all([this.clip.prepare(ct), this.cut.prepare(ct), ...(this.ground instanceof Footage ? [this.ground.prepare(ct, true)] : [])]);
  }
  override release() { this.clip.release(); this.cut.release(); if (this.ground instanceof Footage) this.ground.release(); }

  private view(ct: number, m: Media): View {
    // a slow push over the shot: the cut rides it, as it rides any View
    const z = Number(this.P.zoom ?? 1) * (1 + 0.04 * EASE.move(clamp(ct / Math.max(0.1, this.ctx.end - this.ctx.start))));
    return { zoom: z, fit: (this.P.fit ?? (m.w > m.h === W > H ? 'cover' : 'contain')) as 'cover' | 'contain', ...(this.P.focus ? { focus: this.P.focus as P } : {}), grade: GRADE };
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, ct = f.lpt, tf = this.back.at(f);
    // standing on a new picture (stand), the subject has its own View there; else it rides the clip's
    const m = this.clip.at(ct), stand = Boolean(this.P.stand && this.ground), v = stand ? this.standView(m) : this.view(ct, m), info = this.cut.frame(ct);
    const scr = (p: P) => toScreen(m, v, p);
    const outline = info.outline.map(scr);
    // (the outline's runs that are the subject's own edge: where the frame cuts it, no rim or ring follows the cut)
    const closed = !info.touches.length, runs = offEdge(info.outline, info.touches, m.w, m.h).map((run) => run.map(scr));
    const centre: P = info.centre ? scr(info.centre) : [W / 2, H / 2];
    // the swap opens from the subject outward over 0.45 s (standing on its new picture, that picture is there from the start)
    const k = stand ? 1 : EASE.enter(clamp((tf - this.t0) / 0.45)), reach = Math.hypot(W, H) * k;
    clearRT(r, out, LIN.ink);
    const g = String(this.P.ground ?? 'paper');
    if (!stand) {
      // a whole wide shot in a tall frame: the same shot, soft and dark, fills round it until the ground opens (band()'s backdrop)
      if (v.fit === 'contain') drawMedia(r, out, m, bandViews(m, { grade: GRADE })[0]);
      drawMedia(r, out, m, v);
    }
    // the new picture under the subject, and the subject integrated into it once it has opened (its light wrapped into
    // the subject's edge, its shadow on the picture's ground, its levels, grain and sharpness matched)
    let plate: Plate | undefined;
    // what the subject's rim lands on (its shadow is a shade of it): the shot, the new picture, or the paper
    const box: [number, number, number, number] = outline.length > 2 ? [Math.min(...outline.map((p) => p[0])), Math.min(...outline.map((p) => p[1])), Math.max(...outline.map((p) => p[0])), Math.max(...outline.map((p) => p[1]))] : [0, 0, W, H];
    const pick = (lin: [number, number, number] | null) => (lin ? css(lin) : undefined);
    const paperKind = (['kraft', 'cream', 'newsprint', 'white', 'slate', 'card'].includes(g) ? g : 'cream') as PaperKind;
    let under: Colour | undefined = k > 0 && !this.ground ? (g === 'card' ? HEX.signal : paperColour(paperKind)) : pick(rgbUnder(m, v, box));
    if (k > 0 && this.ground) {
      const pic = this.ground instanceof Footage ? this.ground.at(ct, true) : this.ground;
      const pv: View = g === 'plate' ? { ...v, grade: { ...GRADE, exposure: 0.38, sat: 0.6 } } : { grade: GRADE };
      const foot = info.box && !info.touches.includes('bottom') ? scr([info.box[0] + info.box[2] / 2, info.box[1] + info.box[3]]) : null;
      if (this.depth) {
        // the lens: held on the subject's foot (or the depth asked for), the rest of the picture soft by its depth
        const L = this.P.lens as { focus?: number | 'subject'; size?: number }, at = foot ? depthAt(this.depth, pic, pv, [foot[0], foot[1] - 2]) : null;
        pv.lens = { depth: this.depth, focus: typeof L.focus === 'number' ? L.focus : at ?? 0.5, size: L.size ?? 28 };
      }
      drawMedia(r, out, pic, { ...pv, ...(k < 1 ? { clip: { circle: [centre[0], centre[1], reach], feather: 40 } } : {}) });
      under = pick(rgbUnder(pic, pv, box)) ?? under;
      const top = info.box ? scr([info.box[0] + info.box[2] / 2, info.box[1]])[1] : 0;
      if (g !== 'plate' && k > 0.5) plate = { m: pic, view: pv, ground: this.floor, foot, ...(foot ? { height: foot[1] - top } : {}) };
    }

    if (this.back.stale(this.back.at(f))) {
      this.back.clear();
      const c = this.back.ctx;
      if (k > 0 && !this.ground) {
        c.save(); c.beginPath(); c.arc(centre[0], centre[1], reach, 0, Math.PI * 2); c.clip();
        if (g === 'card') { c.fillStyle = HEX.signal; c.fillRect(0, 0, W, H); } else paperGround(c, paperKind);
        c.restore();
      }
      // the word behind the subject, between SAFE's top and the caption band, landing on its word
      const text = String(this.P.text ?? '');
      const w = EASE.enter(clamp((tf - this.t0 - 0.12) / 0.35));
      if (text && w > 0) {
        const size = Math.min(fitSize(text.toUpperCase(), TYPE.claim, SAFE.right - SAFE.left - 2 * 24 * K, 520 * K), (READ_FOOT - SAFE.top) * 0.5);
        c.save();
        c.font = `${size}px "${TYPE.claim}"`; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillStyle = g === 'plate' || g.startsWith('media/') ? HEX.bone : HEX.ink;
        c.globalAlpha = w;
        c.translate(W / 2, SAFE.top + (READ_FOOT - SAFE.top) * 0.36 + (1 - w) * 60 * K);
        c.scale(1 + 0.12 * (1 - w), 1 + 0.12 * (1 - w));
        c.fillText(text.toUpperCase(), 0, 0);
        c.restore();
      }
      // the sticker's rim: the outline stroked wide in white under the subject, a soft shadow under it
      const rim = Number(this.P.rim ?? (stand ? 0 : 9)) * K;
      if (rim > 0 && k > 0 && outline.length > 2) {
        c.save();
        c.globalAlpha = clamp(k * 1.5);
        c.lineJoin = 'round'; c.lineCap = 'butt'; c.lineWidth = 2 * rim;
        const body = () => { c.beginPath(); outline.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); };
        const edge = () => { c.beginPath(); for (const run of runs) run.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); if (closed) c.closePath(); c.stroke(); };
        // (a sheet lifted off what it lands on: its shadow that ground's shade along the shot's light, PIC-S2)
        castShadow(c, () => { body(); edge(); }, { height: 0.5, on: under });
        c.strokeStyle = '#FBFAF6'; c.fillStyle = '#FBFAF6';
        body(); edge();
        c.restore();
      }
      this.back.upload();
    }
    this.ctx.comp.draw(r, this.back.texture, out);
    // the subject over all of it, cut by its own matte on the clip's own View
    drawMedia(r, out, m, { ...v, clip: { matte: this.cut.at(ct) }, ...(plate ? { on: plate } : {}) });

    // a hand-drawn ring round the body, a new drawing of it on twos as the body moves
    if (this.front.stale(this.front.at(f))) {
      this.front.clear();
      if ((this.P.ring ?? !stand) !== false && outline.length > 2 && tf >= this.t0 + 0.25) {
        const tw = Math.floor(tf * 15) / 15;
        runs.filter((run) => run.length > 2).forEach((run, n) => {
          const pts = smoothPts(offset(run, Number(this.P.rim ?? (stand ? 0 : 9)) * K + 16 * K, closed), closed, 3);
          const shape = inkPoly(pts, { seed: 3 + n + (Math.floor(tw * 15) % 3), pen: 'marker', ink: HEX.acid, hand: 1.2, closed, width: 7 * K });
          drawInk(this.front.ctx, shape, tf, this.t0 + 0.25, { dur: 0.7, on: 'ink' });
        });
      }
      this.front.upload();
    }
    this.ctx.comp.draw(r, this.front.texture, out);
  }
  override dispose() { this.back.texture.dispose(); this.front.texture.dispose(); }
}
