// EXAMPLE (a starting point, not a look): A GIANT WORD IN SOLID LETTERS STANDING IN THE PHOTO, BEHIND ITS SUBJECT
// (ExtrudedType, src/engine/type3d.ts). A real photo of the Bernina line: a red train crossing the pass, the valley
// and a snowy peak behind it. On its word the word rises out of the valley floor letter by letter, each letter
// turning in from edge-on, solid and bevelled, lit by the pass's light, its shadow laid on the ground; the train,
// the lift gate's cut-out, passes in front of it. The word then turns in space as the camera creeps in, and on a
// second word its letters flip over one after another. Three layers, each another kit's: the photo (drawMedia),
// the Stage with the word in it, the subject's cut-out (drawMedia again, the same View): any picture with a .cut.png
// can stand in front of the word, and the word can stand in any Stage instead (a set, a cutaway's room).
// params: { image?: string (default 'media/bernina-pass.jpg'; its .cut.png beside it, from the lift gate),
//   word?: string (default 'ALPS'), family?: string (a face of the library, default 'Anton'),
//   base?: [x0, x1, y] (where the word stands in the photo, source px: its baseline from x0 to x1 at y; default
//   the valley floor behind the train), focus?: [x, y] (the photo's point held in frame, source px),
//   riseWord?: string (it rises on it; default 0.3 s in), turnWord?: string (its letters flip; default 3.2 s in),
//   finish?: 'paint' (default: the pass's white paint, greyer sides) | 'metal' (brushed, the sides darker) | 'satin' (in
//     the accent, clear-coated) | 'glass' (clear, its edges catching the light) | 'paper' (card, its fibres showing),
//   dof?: { letter?: number (the letter held sharp, default the middle one), range?: number (world units either side
//     before the blur is full, default 1.2), blur?: number (px, default 14) }: a lens's depth of field, the word's
//     letters at their own depths, one sharp and the rest soft (DepthOfField, src/engine/stage.ts) }
// The word stands where the photo puts it; nothing to read sits under y 1340, where the factory captions.
import * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Stage, World, DepthOfField } from '../engine/stage';
import { ExtrudedType } from '../engine/type3d';
import { loadImage, loadGround, drawMedia, toScreen, lumaMap, plateLight, type Media, type View, type Grade } from '../engine/media';
import { clamp, lerp, ease, EASE, hexToLinear } from '../engine/util';
import { LIN } from '../engine/palette';
import { logEnter } from '../engine/motionlog';
import { W, H } from '../format';
import { SAFE } from '../engine/spoken';

const GRADE: Grade = { contrast: 1.04, sat: 0.95 };
/** The camera's distance from the word's plane and its field of view: a long lens, so the word is barely forced. */
const DIST = 10, FOV = 30;

export default class ExampleExtrude extends Scene {
  private P = this.ctx.params;
  private photo!: Media;
  private cut!: Media;
  private st = new Stage({ fov: FOV });
  private w!: World;
  private word!: ExtrudedType;
  private ground!: THREE.Mesh;
  private contact!: THREE.Mesh;
  private horizon = 0;
  private floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private rise = this.said(this.P.riseWord) ?? this.ctx.start + 0.3;
  private turn = this.said(this.P.turnWord) ?? this.ctx.start + 3.2;
  private dof = this.P.dof ? new DepthOfField() : null;
  private at = new THREE.Vector3();

  override async init() {
    const img = String(this.P.image ?? 'media/bernina-pass.jpg');
    if (this.P.image && this.P.word === undefined) console.warn("example-extrude: a custom photo keeps the sample word 'ALPS': set word to the new subject's own");
    // (the sample's pixel coordinates frame the sample photo only)
    if (this.P.image && (!this.P.focus || !this.P.base)) console.warn(`example-extrude: a custom photo without ${[!this.P.focus && 'focus', !this.P.base && 'base'].filter(Boolean).join(' and ')} keeps the Bernina pixel defaults: set them to the new photo's own pixels`);
    const [photo, cut, ground] = await Promise.all([loadImage(img), loadImage(img.replace(/\.[^./]+$/, '.cut.png')), loadGround(img)]);
    this.photo = photo; this.cut = cut;
    // (the photo's horizon, fitted from its depth map by the lift gate: the set's ground lies where the photo's does)
    this.horizon = ground?.horizon ?? 0;
    // the letters reflect the photo itself (its picture wrapped as their environment), never a grey room
    this.w = new World(this.st, { light: 'day', shadowArea: 3, env: { plate: this.photo } });
    // the letters' faces in the pass's white paint, their sides a shade greyer, so the depth reads in any light
    const m = this.w.mats;
    const finish: Record<string, [THREE.Material, THREE.Material]> = {
      paint: [m.satin(hexToLinear('#EEEAE2'), 0.5), m.matte(hexToLinear('#B9B4AC'), 0.7)],
      metal: [m.metal(hexToLinear('#C9CCD1'), 0.28), m.metal(hexToLinear('#6E7278'), 0.45)],
      satin: [m.satin(LIN.signal, 0.35), m.satin(LIN.blood, 0.5)],
      glass: [m.glass(), m.glass(hexToLinear('#C8D2DC'))],
      paper: [m.paper(LIN.bone), m.paper(LIN.ash)],
    };
    this.word = new ExtrudedType(String(this.P.word ?? 'ALPS'), String(this.P.family ?? 'Anton'), { height: 1, depth: 0.42, bevel: 0.03, material: finish[String(this.P.finish ?? 'paint')] ?? finish.paint! });
    for (const l of this.word.letters) for (const mat of l.mesh.material as THREE.Material[]) { mat.clippingPlanes = [this.floor]; mat.clipShadows = true; }
    this.w.add(this.word.group);
    // the key from where the photo's light is (its side; behind the word when the source is in the picture), so the
    // letters' shadows fall the way the photo's own do; the fill keeps the faces readable
    const map = lumaMap(this.photo), L = map ? plateLight(map) : { x: 0.6, z: 0.6, hard: 0.5 };
    // the ground it stands on only takes its shadow (the photo is the ground): the World's catcher, as dark as the
    // photo's own shadows are (its light's hardness), and a contact shadow where the letters meet it
    this.ground = this.w.catcher({ size: 40, opacity: 0.7 + 0.25 * L.hard });
    const { base, s } = this.layout(this.view(this.ctx.start));
    this.contact = this.w.contact(base, 0.6 * s * this.word.width, 0.9, { height: 0.3 * s * this.word.capHeight, blur: 0.04 });
    // (a sun at about 35 degrees from its side, never overhead: on a far ground seen near edge-on, only a shadow thrown
    // sideways along it reads; an overhead key hides it under the letters)
    const side = Math.sign(L.x || 1) * Math.max(0.6, Math.abs(L.x));
    this.w.aim([0, 0, 0], [5 * side, 3.5, 1.5 - 3 * L.z]);
    this.st.look([0, 0, DIST], [0, 0, 0]);
    this.ctx.renderer.localClippingEnabled = true;
  }

  /** The photo held on the subject, creeping in 6% over the entry. */
  private view(t: number): View {
    const p = clamp((t - this.ctx.start) / Math.max(1, this.ctx.end - this.ctx.start));
    return { zoom: lerp(1, 1.06, ease.inOutQuad(p)), focus: (this.P.focus as [number, number]) ?? [700, 1080], grade: GRADE };
  }

  /** The word's baseline on screen under view v, from its place in the photo (so it creeps with the picture): its centre in the set and its scale. */
  private layout(v: View): { base: [number, number, number]; s: number } {
    const [bx0, bx1, by] = (this.P.base as [number, number, number]) ?? [150, 1090, 1135];
    let a = toScreen(this.photo, v, [bx0, by]), b = toScreen(this.photo, v, [bx1, by]);
    // (a frame that crops the photo hard, 16:9, would push the word's top out of it: it shrinks about its middle to stand inside SAFE)
    const fit = Math.min(1, (0.85 * (a[1] - SAFE.top)) / Math.max(1, ((b[0] - a[0]) * this.word.capHeight) / this.word.width)), mid = (a[0] + b[0]) / 2;
    a = [mid + (a[0] - mid) * fit, a[1]]; b = [mid + (b[0] - mid) * fit, b[1]];
    // the lens shifted so its horizon is the photo's (square-on: the letters stay upright); without a fitted ground, the frame's middle
    const yh = this.horizon ? toScreen(this.photo, v, [0, this.horizon])[1] : H / 2;
    this.st.aimAt(yh);
    const px = (2 * DIST * Math.tan((FOV * Math.PI) / 360)) / H, word = this.word;
    return { s: ((b[0] - a[0]) * px) / word.width, base: [((a[0] + b[0]) / 2 - W / 2) * px, (yh - (a[1] + b[1]) / 2) * px, 0] };
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, v = this.view(f.t), t = f.t, word = this.word;
    drawMedia(r, out, this.photo, v);
    const g = word.group, { base, s } = this.layout(v);
    g.position.set(...base);
    this.contact.position.set(base[0], base[1] + 0.002, base[2]);
    g.scale.setScalar(s);
    this.ground.position.y = base[1];
    this.floor.constant = -base[1];

    // the word turns in space: a third of a turn's swing, settling as it lands, then drifting the other way
    const settle = EASE.enter(clamp((t - this.rise) / 1.6));
    g.rotation.y = lerp(-0.55, 0.12, settle) + 0.05 * Math.sin((t - this.rise) * 0.7);
    logEnter('word', 'build', this.rise, this.rise + 0.09 * word.letters.length + 0.7);
    // each letter rises out of the ground edge-on and swings round to face the camera, then on the turn word a full
    // spin each, one after another: the text animator's moves on the solid letters
    const n = word.letters.length;
    word.pose(t, [
      { at: this.rise, dur: 0.7, stagger: { span: 0.09 * (n - 1) }, props: { y: 1.15 * word.capEm, spin: -Math.PI / 2 } },
      { at: this.turn, dur: 0.6, ease: EASE.move, out: true, stagger: { span: 0.08 * (n - 1) }, props: { spin: Math.PI * 2 } },
    ]);
    if (this.dof) {
      // the lens held on one letter: the others soft by how far they stand from it
      const d = this.P.dof as { letter?: number; range?: number; blur?: number }, held = word.letters[Math.min(word.letters.length - 1, d.letter ?? Math.floor(word.letters.length / 2))]!;
      g.updateMatrixWorld(true);
      this.dof.render(r, this.st, out, { at: new THREE.Box3().setFromObject(held.mesh).getCenter(this.at), range: (d.range ?? 1.2) * g.scale.x, maxBlur: d.blur ?? 14 });
    } else this.st.render(r, out);

    // the subject stands in front of the word
    drawMedia(r, out, this.cut, v);
    return { bloom: 0.15, bloomThreshold: 1.4 };
  }

  override dispose() { this.word.dispose(); this.w.dispose(); this.st.dispose(); this.dof?.dispose(); }
}
