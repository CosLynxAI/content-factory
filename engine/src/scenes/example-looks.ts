// EXAMPLE (a starting point, not a look): ONE OF SEVEN LOOKS OVER A REAL PICTURE (drawLook, src/engine/looks.ts). A
// licensed photo, and the lift gate's cut-out of its subject where the look needs one, redrawn by the look's own
// mechanism: datamosh (the subject's blocks dragged out of it in hard squares, the rest of the frame clean), tracker (the
// frame as a machine sees it: darkened, boxes locking on in turn, links, inset crops, data labels), flash (the subject
// burnt past white into its halo), receipt (the picture burnt into a till slip's thermal dots between its lines, the
// paper feeding up), crt (scan lines bent up by the picture's light on black), dither (two colours, an ordered Bayer
// pattern) or phosphor (one overdriven magenta on black through a dot matrix). The look arrives on its word; the frame
// keeps moving (a slow push, the runs growing, the boxes locking on, the paper feeding, the tears drifting). A look
// follows the line's mechanism (a codec breaking, a machine seeing, a flash, a till, a scan beam), never a style picked
// first: lift your own picture (ENGINE.md 7.1) and give it the look its line's mechanism names.
// also: a moving clip as the material: drawLook(r, out, footage.at(ct), { ...o, clip: { ct, matte, flow } }) (every look
//   redraws each frame; matte (`Matte.load`, the lift gate's clip cut) is the subject frame by frame: the flash burns
//   each frame's own subject; flow (`loadFlow`, the lift gate's --flow) carries the tracker's boxes and the datamosh's
//   runs with the picture's own motion from the look's first frame, never held where that frame had them); the look dissolving in
//   over the clean picture or another kit's render under it: view.opacity 0..1 from its word; dither in the channel's
//   own pair: ink, paper; `receiptPaper()` (the slip's x edges: words set on the paper beside the print)
// options: drawLook's `t` (the film time), `at` (its word), `view` (any picture's placement, crop and grade: a
//   clip, a photo, another kit's render through `targetMedia`), `mask` (the subject's cut-out: the look runs round or
//   behind it), `clip` ({ ct, matte, flow } on moving footage: the subject and the motion frame by frame), `seed`; datamosh's `block`, `dir`, `run`, `keyframe` (where its smear resets); tracker's `boxes`; receipt
//   and crt's `pitch`; dither and phosphor's `cell`; receipt's own text and `feed` (how fast the paper rolls up); dither's
//   `ink` and `paper` (its two colours: the brand's). Any look over a kit composes with a seam: `relook` cuts into it.
// params: { look?: 'datamosh' | 'tracker' | 'flash' | 'receipt' | 'crt' | 'dither' | 'phosphor' (default 'datamosh'),
//   image?: string (default 'media/bernina.jpg'), cut?: string | null (the subject's cut-out, the lift gate's
//   <image>.cut.png; datamosh and flash need one, the tracker keeps it brighter; default none), focus?: [x, y] (the
//   picture's px at the frame's centre), zoom?: number (default 1), grade?: Grade (the picture's grade, as drawMedia's), push?: number (the camera's push over the scene,
//   default 1.05; 1 for the tracker and the datamosh, whose own build is the move), word?: string (the look arrives on
//   it; default 0.3 s in), keyframeWord?: string (datamosh: the frame snaps clean on it), seed?: number, and the look's
//   numbers (block, dir, run, boxes, pitch, cell: LookOpts), ink?, paper?: Colour (dither: its two colours, a palette key
//   or hex: the channel's own pair), feed?: number (receipt: px a second the paper rises, default 24), receipt?: { title,
//   head, items, total, foot } (the till's text) and print?: [x, y, w, h] (receipt: where the picture prints on the paper, px; held on the paper, which is a
//   slip 940 px wide at a 1080 px short side, centred), inner?: 'example-<name>' +
//   innerParams?: its params (instead of the image: a kit example's own moving picture as the look's material, through
//   targetMedia: a chart on a scan beam, a map in the tracker's sights), clip?: 'media/<frames dir>' (moving footage
//   instead of the image), matte?: 'media/<clip>[.<name>]' (the clip's cut: the subject frame by frame, in place of
//   `cut`), flow?: 'media/<clip>[.<name>]' (the clip's motion: the boxes and runs ride it) }
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { loadImage, targetMedia, Footage, Matte, loadFlow, type Media, type View, type Flow } from '../engine/media';
import { Inner } from '../engine/inner';
import { drawLook, lookCheck, receiptPaper, LOOKS, type LookName, type LookOpts } from '../engine/looks';
import { parseColour } from '../engine/palette';
import { clamp, EASE } from '../engine/util';
import { H } from '../format';

export default class ExampleLooks extends Scene {
  private P = this.ctx.params;
  private look: LookName = (Object.keys(LOOKS) as LookName[]).includes(this.P.look) ? this.P.look : 'datamosh';
  private photo!: Media;
  private cut: Media | null = null;
  private at = this.said(this.P.word) ?? this.ctx.start + 0.3;
  private keyframe = this.said(this.P.keyframeWord);
  // (a keyframe word that resolves nowhere leaves the smear running: said once, not every frame)
  private keyframeWarned = (() => { const k = this.P.keyframeWord; if (typeof k === 'string' && k && this.said(k) === undefined) { console.warn(`example-looks: keyframeWord '${k.slice(0, 40)}' is not said: the datamosh never snaps clean`); return true; } return false; })();
  /** inner: the kit example whose picture the look redraws. */
  private inner: Inner | null = null;
  /** clip: moving footage as the material, its matte and its motion. */
  private clip: Footage | null = null;
  private matte: Matte | undefined;
  private flow: Flow | undefined;

  override async init() {
    if (this.P.inner) {
      this.inner = await Inner.load(this.ctx, String(this.P.inner), this.P.innerParams ?? {});
      return;
    }
    if (this.P.clip) {
      // (the tracker reads each frame's pixels)
      [this.clip, this.matte, this.flow] = await Promise.all([Footage.load(String(this.P.clip), { canvas: this.look === 'tracker' }), this.P.matte ? Matte.load(String(this.P.matte)) : undefined, this.P.flow ? loadFlow(String(this.P.flow)) : undefined]);
      this.photo = this.clip.at(0);
    } else this.photo = await loadImage(String(this.P.image ?? 'media/bernina.jpg'), { canvas: true });
    if (this.P.cut) this.cut = await loadImage(String(this.P.cut), { canvas: true });
    lookCheck(this.photo, this.lookAt(this.ctx.start));
  }

  /** The look's options at film time t: its view pushed in over the scene (the receipt: its printed block on the paper), the shot's own opts.drawLook over them. */
  private lookAt(t: number): LookOpts {
    const { start, end } = this.ctx, P = this.P;
    const still = this.look === 'tracker' || this.look === 'datamosh';
    const push = Number(P.push ?? (still ? 1 : 1.05)), k = EASE.move(clamp((t - start) / Math.max(1e-3, end - start)));
    // (a non-positive push has no real fractional power: every in-between frame would be NaN)
    if (!Number.isFinite(push) || push <= 0) throw new Error(`example-looks: push must be a positive number, got ${String(P.push).slice(0, 20)}`);
    // (the print on the paper: `print` held inside its edges, else 50 px in from them, 560 px down on 9:16)
    const [x0, x1] = receiptPaper(), width = x1 - x0 - 100, pr = P.print as [number, number, number, number] | undefined;
    const block: [number, number, number, number] = pr ? [clamp(pr[0], x0 + 20, x1 - 20 - pr[2]), pr[1], pr[2], pr[3]] : [x0 + 50, (H * 560) / 1920, width, Math.min((H * 780) / 1920, (width * this.photo.h) / this.photo.w)];
    const view: View = this.look === 'receipt' ? { rect: block, fit: 'cover', focus: P.focus, grade: P.grade } : { fit: 'cover', focus: P.focus, grade: P.grade, zoom: Number(P.zoom ?? 1) * Math.pow(push, k) };
    const clip = this.clip ? { ct: t - start, matte: this.matte, flow: this.flow } : undefined;
    return this.opts('drawLook', { look: this.look, t, at: this.at, view, mask: this.cut, clip, seed: P.seed, block: P.block, dir: P.dir, run: P.run, keyframe: this.keyframe, boxes: P.boxes, pitch: P.pitch, cell: P.cell, receipt: P.receipt, feed: P.feed, ink: P.ink ? parseColour(P.ink).lin : undefined, paper: P.paper ? parseColour(P.paper).lin : undefined });
  }

  override async prepare(t: number) { await Promise.all([this.inner?.prepare(t), this.clip?.prepare(t - this.ctx.start), this.matte?.prepare(t - this.ctx.start)]); }
  override release() { this.inner?.release(); this.clip?.release(); this.matte?.release(); }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    // (the tracker reads the picture's pixels: the inner render read back once a frame for it)
    if (this.inner) this.photo = targetMedia(this.ctx.renderer, this.inner.render(f), { name: String(this.P.inner), canvas: this.look === 'tracker' });
    if (this.clip) this.photo = this.clip.at(f.lpt);
    // (the look covers the frame: what it needs of the post comes back with it)
    const { post } = drawLook(this.ctx.renderer, out, this.photo, this.lookAt(f.t));
    return { ...post };
  }
  override dispose() { if (this.inner) this.inner.dispose(); else if (!this.clip) this.photo?.tex.dispose(); this.cut?.tex.dispose(); }
}
