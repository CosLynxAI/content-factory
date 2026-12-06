// EXAMPLE (a starting point, not a look): THINGS WITH WEIGHT, BAKED (src/engine/physics.ts). Every simulation runs once
// from 0 in init() and each frame reads its time from the bake, so a frame is the same seeked cold as played through.
// Four pictures by `show`:
//   'pour' (default)  hundreds of real pictures as phone-sized cards pouring from above into a pile on the floor, each
//                     card a lit box (its face a tile of an atlas cut from `images`, its rim and back white), every one
//                     tumbling, settling and sliding under Rapier at 120 Hz; the camera rises as the pile grows.
//   'stack'           the pictures as photo blocks stood on edge along an S, a steel ball rolled into the first on `hitWord`:
//                     each falls on the next down the line.
//   'strings'         a word's letters hung on strings from a bar, dropping in swinging; on `tugWord` the bar tilts and
//                     the swing runs along the word; each string a dotted guide, each letter turned by its string's end.
//   'cloth'           a sheet of cloth pinned over the claim, its pins let go one after the other on `dropWord`: it slumps,
//                     folds and falls away, lit as cloth (a lit mesh, its folds shading), the claim under it.
//   'bubbles'         round crops of `images` rushing in from round the frame and packing into one cluster (d3-force),
//                     each pushed apart from its neighbours, the first the hero in the middle.
// with: `cardAtlas` takes any canvas (a kit's `layer.canvas`, photos, logos) as the bodies' faces; `rope`, `cloth`, `blob`
//   pinned to a bone (`boneAnchor`) or to a point followed through footage (`trackAnchor`); `packBake` circles packed
//   (d3-force); `drawDotted`; a bake handed to mograph clones (`Clones.use`)
// params: { show?: 'pour' | 'stack' | 'strings' | 'cloth' | 'bubbles', images?: string[] (media/<photos>: the cards'
//   faces (the atlas holds the first 96) and the bubbles' crops, default the plates' photos), count?: number (pour: cards 40-600, default 320; stack: blocks 8-80, default 24; bubbles: 12-60,
//   default 36; outside its range it is refused), text?: string (strings: the hung word, at most 24 characters, default 'Trillion'; cloth: the claim under it, default 'Revealed'),
//   hitWord?: string (stack: the ball hits), tugWord?: string (strings: the bar tilts), dropWord?: string (cloth: the pins
//   let go), family?: string (the face, default the display grotesk) }
// Nothing to read sits in y 1366..1496, where the factory captions the narration: the hung word and the claim stand above it.
import * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D, SUBFRAME } from '../engine/gl';
import { Stage, World } from '../engine/stage';
import { Ground, enumOf, numParam } from '../engine/graphics';
import { physicsBake, packBake, verletBake, rope, cloth, cardAtlas, drawDotted, Cards, type Bake, type BodySpec, type V3 } from '../engine/physics';
import { loadImage, mediaCanvas } from '../engine/media';
import { READ_FOOT, SAFE } from '../engine/spoken';
import { clamp, lerp, mulberry32, EASE, hexToLinear } from '../engine/util';
import { F, font, layout } from '../engine/type';
import { HEX, LIN } from '../engine/palette';
import { logEnter } from '../engine/motionlog';
import { W, H, FPS } from '../format';

type Show = 'pour' | 'stack' | 'strings' | 'cloth' | 'bubbles';
/** The longest hung word: a rope per letter, the whole word fitted across the safe width. */
const MAX_WORD = 24;
const PHOTOS = ['media/word-phone.jpg', 'media/word-card.jpg', 'media/word-cash.jpg', 'media/word-floor.jpg', 'media/pet.jpg', 'media/cheetah.jpg', 'media/tower-day.jpg', 'media/word-servers.jpg', 'media/tokyo-1945.jpg', 'media/bernina.jpg', 'media/word-coin.png', 'media/word-vault.jpg', 'media/word-floor2.jpg', 'media/word-phone2.jpg', 'media/word-dollar.jpg'];
/** A phone card in metres (9:19.5, 2 mm thick): the bake runs in real units, so it falls as a card does. */
const CARD: V3 = [0.072, 0.156, 0.004];
/** Screen px a metre of the strings' 2D set: 620 on a 1920 px tall frame, in proportion on any other. */
const PX = (620 * H) / 1920;
/** The cloth's camera distance (m): the sheet is sized from it to the claim it covers. */
const CLOTH_CAM = 3.3;
/** The cloth's width and the claim's room under it (px): the safe width, held to the frame's height on a wide frame. */
const CLOTH_W = Math.min(SAFE.right - SAFE.left + 60, H * 0.82);

/** The bubbles' radii (px on a 1920 px tall frame, in proportion on any other): the hero, then the rest seeded between 46 and 118. */
const bubbleSizes = (n: number) => { const rnd = mulberry32(9), u = H / 1920; return Array.from({ length: n }, (_, i) => u * (i ? 46 + 72 * Math.pow(rnd(), 1.6) : 175)); };

export default class ExampleCapabilityPhysics extends Scene {
  private P = this.ctx.params;
  private show: Show = enumOf('example-capability-physics', 'show', this.P.show, ['pour', 'stack', 'strings', 'cloth', 'bubbles'] as Show[], 'pour');
  private ground = new Ground({ kind: 'plain', polarity: 'ink' });
  // (the strings' layer is drawn once a frame with its shutter streak inside it: a canvas upload is the slow step of a sub-frame)
  private layer = new Layer2D(W, H, undefined, { still: this.show === 'strings' });
  private st = new Stage({ fov: 28 });
  private w: World | null = null;
  private bake: Bake | null = null;
  private cards: Cards | null = null;
  private ball: THREE.Mesh | null = null;
  private sheet: THREE.Mesh | null = null;
  private pics: HTMLCanvasElement[] = [];
  private letters: { ch: string; w: number; x: number; asc: number }[] = [];
  private part: number[] = [];
  private size = 230;
  private family = String(this.P.family ?? F.grotesk(92, 640));
  private word = String(this.P.text ?? (this.show === 'cloth' ? 'Revealed' : 'Trillion'));
  private s = this.ctx.start;
  private len = this.ctx.end - this.ctx.start;

  override async init() {
    const P = this.P, show = this.show;
    if (show === 'pour' || show === 'stack' || show === 'bubbles') {
      const urls = (Array.isArray(P.images) && P.images.length ? P.images : PHOTOS).map(String);
      this.pics = (await Promise.all(urls.map(async (u) => { try { return mediaCanvas(await loadImage(u, { canvas: true })); } catch (e) { console.warn(`example-capability-physics: ${u} could not be loaded (${(e as Error).message})`); return null; } }))).filter((c): c is HTMLCanvasElement => !!c);
      if (!this.pics.length) throw new Error('example-capability-physics: none of `images` could be loaded');
    }
    if (show === 'pour' || show === 'stack') await this.pile();
    else if (show === 'strings') this.strings();
    else if (show === 'cloth') this.drape();
    else this.bubbles();
  }

  /** The cards: poured from above (pour), or stood as a tower a ball knocks down (stack). */
  private async pile() {
    // (a stood card is a photo block 16 mm thick: a 4 mm card on its edge tips over under its own contact jitter)
    const box: V3 = this.show === 'stack' ? [CARD[0], CARD[1], 0.016] : CARD, rnd = mulberry32(17), bodies: BodySpec[] = [], half = box.map((v) => v / 2);
    let n = 0;
    if (this.show === 'pour') {
      n = Math.round(numParam('example-capability-physics', 'count', this.P.count, { min: 40, max: 600 }) ?? 320);
      // released over 2.2 s from a spout above the floor's middle, each tumbling as it is let go
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI * 2, r = 0.5 * Math.sqrt(rnd());
        bodies.push({ shape: 'box', size: half, at: [Math.cos(a) * r * 0.8, 0.45 + rnd() * 0.7, Math.sin(a) * r], rot: [rnd() * 6.3, rnd() * 6.3, rnd() * 6.3], vel: [(rnd() - 0.5) * 0.7, -0.6 - rnd(), (rnd() - 0.5) * 0.7], spin: [(rnd() - 0.5) * 14, (rnd() - 0.5) * 14, (rnd() - 0.5) * 14], drop: 0.15 + (2.2 * i) / n, density: 600, friction: 0.45, bounce: 0.08 });
      }
    } else {
      // the blocks stood on edge along an S down the floor, faces along it; a steel ball rolled into the
      // first on the hit word, and each falls on the next
      n = Math.round(numParam('example-capability-physics', 'count', this.P.count, { min: 8, max: 80 }) ?? 24);
      const path = (u: number): [number, number] => [lerp(-0.85, 0.85, u), 0.22 * Math.sin(u * Math.PI * 1.6)];
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1), [x, z] = path(u), [x2, z2] = path(u + 0.01), yaw = Math.atan2(-(z2 - z), x2 - x) + Math.PI / 2;
        bodies.push({ shape: 'box', size: half, at: [x, half[1]!, z], rot: [0, yaw, 0], density: 600, friction: 0.5, bounce: 0.02 });
      }
      const hit = (this.said(this.P.hitWord) ?? this.s + 1.2) - this.s, [x0, z0] = path(0), [x1, z1] = path(0.02);
      const d = Math.hypot(x1 - x0, z1 - z0), dir = [(x1 - x0) / d, (z1 - z0) / d];
      // (it meets the first block high, near its top, so the block tips instead of sliding)
      bodies.push({ shape: 'ball', size: [0.035], at: [x0 - dir[0]! * 0.1, 0.135, z0 - dir[1]! * 0.1], vel: [dir[0]! * 2.4, 0.3, dir[1]! * 2.4], drop: Math.max(0.05, hit - 0.04), density: 7800, bounce: 0.1 });
    }
    this.bake = await physicsBake({ bodies, seconds: this.len + 0.1 });
    this.w = new World(this.st, { light: 'studio', key: hexToLinear('#F3F5FF'), shadowArea: 0.8, soft: 0.12 });
    this.w.aoRadius = 0.02;
    this.w.catcher({ size: 6, opacity: 0.55 });
    const tiles = Math.min(n, 96);
    if (this.pics.length > tiles) console.warn(`example-capability-physics: ${this.pics.length} images loaded; the atlas holds ${tiles} faces, the rest are unused`);
    this.cards = new Cards(n, box, cardAtlas(this.pics, { n: tiles, tile: 112 }));
    this.w.add(this.cards.mesh);
    if (this.show === 'stack') {
      this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.035, 48, 24), this.w.mats.chrome());
      this.w.add(this.ball);
    }
    logEnter('cards', this.show === 'pour' ? 'build' : 'move', this.s + 0.15, this.s + 2.6);
  }

  /** The hung word: a rope a letter from a bar that drops in from above the frame, then tilts on the tug word. */
  private strings() {
    const chars = [...this.word], rnd = mulberry32(3), gap = 0.2;
    // (one rope a character, the word fitted to the safe width with no floor: past this it is unreadable and the bake grows with it)
    if (chars.length > MAX_WORD) throw new Error(`example-capability-physics: text is ${chars.length} characters; the hung word takes at most ${MAX_WORD}`);
    // the word as large as the safe width takes it with its letters spread a fifth of a size apart (each needs room to swing)
    const at = (size: number) => chars.map((ch) => layout(ch, this.family, size).width);
    const span = (size: number) => at(size).reduce((a, b) => a + b, 0) + gap * size * (chars.length - 1);
    this.size = Math.min(300, (this.size * (SAFE.right - SAFE.left) * 0.94) / span(this.size));
    const ws = at(this.size), tug = (this.said(this.P.tugWord) ?? this.s + 2.6) - this.s;
    let x = -span(this.size) / 2;
    const c = document.createElement('canvas').getContext('2d')!;
    c.font = font(this.family, this.size);
    this.letters = chars.map((ch, i) => { const cx = x + ws[i]! / 2; x += ws[i]! + gap * this.size; return { ch, w: ws[i]!, x: cx / PX, asc: c.measureText(ch).actualBoundingBoxAscent }; });
    const parts = this.letters.map((l, i) => {
      const len = 0.38 + rnd() * 0.34, phase = rnd() * 6.3, x0 = l.x;
      // the bar comes down from above the frame on a long ease, each string's knot bobbing as a hand works it; then it
      // tilts and swings back on the tug
      const anchor = (t: number): V3 => {
        const drop = EASE.enter(clamp(t / 1.3)), k = EASE.move(clamp((t - tug) / 0.4)) - EASE.move(clamp((t - tug - 0.5) / 0.8));
        const tilt = 0.3 * k, bob = 0.03 * drop * Math.sin(t * 2.4 + phase);
        return [x0 * Math.cos(tilt) + 0.14 * k, lerp(1.9, 0.62, drop) + x0 * Math.sin(tilt) + bob, 0];
      };
      return rope(anchor, [x0 + (rnd() - 0.5) * 0.08, 0.62 - len, 0], 10);
    });
    const v = verletBake({ parts, seconds: this.len + 0.1, drag: 0.35, iterations: 16 });
    this.bake = v; this.part = v.offset;
    logEnter('word', 'build', this.s, this.s + 1.3);
    logEnter('word', 'move', this.s + tug, this.s + tug + 1.4);
  }

  /** The cloth over the claim: pinned at four points along its top, let go two at a time from the drop word. */
  private drape() {
    const drop = (this.said(this.P.dropWord) ?? this.s + 1.6) - this.s, nx = 28, ny = 18;
    // the sheet a little wider than the claim (H * 0.4 on screen) and as tall as two lines of it, in the camera's units
    const k = (2 * CLOTH_CAM * Math.tan((28 * Math.PI) / 360)) / H, wM = CLOTH_W * k, hM = 0.62 * wM, cy = (H / 2 - H * 0.4) * k;
    const part = cloth([-wM / 2, cy + hM / 2, 0], [wM, hM], [nx, ny], [0, 9, 18, 27]);
    // (it peels from its left corner and hangs from the right like a flag, then the right lets go and it falls away)
    const at: Record<number, number> = { 0: drop, 9: drop + 0.18, 18: drop + 0.9, 27: drop + 1.05 };
    part.points.forEach((p, i) => { if (p.pin && i < nx) p.release = at[i]; });
    this.bake = verletBake({ parts: [part], seconds: this.len + 0.1, drag: 0.7, iterations: 10, wind: (t) => [0.6 * Math.sin(t * 1.7), 0, t > drop ? 2.2 : 0.25 * Math.sin(t * 2)] });
    this.w = new World(this.st, { light: 'studio', key: hexToLinear('#FFF6EA'), shadowArea: 1.2, soft: 0.2 });
    // (a raking key from the upper left: a fold reads by its sheen and its shadow side)
    this.w.aim([0, cy, 0], [-2.2, 2.4, 1.6]);
    const mat = this.w.mats.satin(LIN.signal, 0.48);
    mat.side = THREE.DoubleSide;
    this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, nx - 1, ny - 1), mat);
    this.w.add(this.sheet);
    logEnter('cloth', 'move', this.s + drop, this.s + drop + 1.6);
  }

  /** The cluster: round crops rushing in from round the frame and packing about the middle, the first the largest. */
  private bubbles() {
    const n = Math.round(numParam('example-capability-physics', 'count', this.P.count, { min: 12, max: 60 }) ?? 36);
    const c: [number, number] = [W / 2, (SAFE.top + READ_FOOT) / 2];
    // the hero held in the middle, the rest rushing in from past the frame's corners and packing round it
    const items = bubbleSizes(n).map((r, i) => (i ? { r } : { r, at: c, pin: true }));
    this.bake = packBake(items, { center: c, seconds: this.len + 0.1, pad: 7, pull: 0.07 });
    logEnter('bubbles', 'build', this.s, this.s + 1.6);
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, t = f.t - this.s, show = this.show;
    this.ground.render(r, out, { t: f.t, light: [W / 2, H * 0.62, 1500], lightTint: LIN.signal.map((v) => v * 0.12) as [number, number, number] });
    if (show === 'pour' || show === 'stack') {
      this.bake!.instances(this.cards!.mesh, t);
      if (this.ball) {
        const last = this.bake!.count - 1;
        this.bake!.pose(t, last, this.ball.matrix);
        this.ball.matrixAutoUpdate = false;
        this.ball.visible = t >= this.bake!.born[last]!;
      }
      // the camera high over the floor, rising and easing back as the pile grows
      const k = EASE.cam(clamp(t / Math.max(2.5, this.len)));
      if (show === 'pour') this.st.look([0.0, lerp(2.5, 2.9, k), lerp(0.7, 0.9, k)], [0, 0.02, -0.02], 0.04);
      else this.st.look([lerp(-1.25, -0.8, k), lerp(0.5, 0.45, k), lerp(0.95, 1.2, k)], [lerp(-0.45, 0.15, k), 0.05, 0]);
      this.st.render(r, out);
    } else if (show === 'cloth') {
      this.claim(r, out, f);
      this.drapeAt(t);
      this.st.look([0, 0, CLOTH_CAM], [0, 0, 0]);
      this.st.render(r, out);
    } else {
      const lt = this.layer.at(f);
      if (this.layer.stale(lt)) {
        this.layer.clear();
        if (show === 'strings') this.smear(this.layer.ctx, lt - this.s);
        else this.drawBubbles(this.layer.ctx, lt - this.s);
        this.layer.upload();
      }
      this.ctx.comp.draw(r, this.layer.texture, out);
    }
    return { bloom: 0.2, bloomThreshold: 1.2 };
  }

  /** World metres of the strings' set to screen px: the bar's rest stands a sixth of the way down the safe room. */
  private px(x: number, y: number): [number, number] { return [W / 2 + x * PX, SAFE.top + 40 + (0.62 - y) * PX]; }

  /** The strings over the shutter, as the sub-frames would blur them: n drawings across it added at 1/n each ('lighter' sums them exactly). */
  private smear(c: CanvasRenderingContext2D, t: number) {
    const w = SUBFRAME.k < 0 ? 0 : SUBFRAME.shutter / FPS, n = w > 0 ? 8 : 1;
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = 1 / n;
    for (let k = 0; k < n; k++) this.drawStrings(c, t + ((k + 0.5) / n - 0.5) * w);
  }

  private drawStrings(c: CanvasRenderingContext2D, t: number) {
    const b = this.bake!, p = new Float32Array(3), bone = HEX.bone, links = 11, knots: [number, number][] = [];
    this.letters.forEach((l, i) => {
      const pts: [number, number][] = [];
      for (let k = 0; k < links; k++) { b.at(t, this.part[i]! + k, p); pts.push(this.px(p[0]!, p[1]!)); }
      knots.push(pts[0]!);
      drawDotted(c, pts, { gap: 9, r: 2.2, color: bone });
      // the letter hangs from the top of its ink by the string's last link, turned the way that link leans
      const [ax, ay] = pts[links - 2]!, [ex, ey] = pts[links - 1]!, rot = Math.atan2(ax - ex, ey - ay);
      c.save(); c.translate(ex, ey); c.rotate(-rot);
      c.font = font(this.family, this.size); c.fillStyle = bone; c.textBaseline = 'alphabetic';
      c.fillText(l.ch, -l.w / 2, l.asc);
      c.restore();
    });
    // the bar the strings are tied to: a hairline through the knots, a ring at each
    c.save(); c.strokeStyle = HEX.bone; c.globalAlpha *= 0.85; c.lineWidth = 2;
    c.beginPath(); knots.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x - 40, y))); c.lineTo(knots[knots.length - 1]![0] + 40, knots[knots.length - 1]![1]); c.stroke();
    for (const [x, y] of knots) { c.beginPath(); c.arc(x, y, 6, 0, Math.PI * 2); c.stroke(); }
    c.restore();
  }

  private drawBubbles(c: CanvasRenderingContext2D, t: number) {
    const b = this.bake!, p = new Float32Array(2), sizes = bubbleSizes(b.count);
    for (let i = b.count - 1; i >= 0; i--) {
      b.at(t, i, p);
      const r = sizes[i]!, pic = this.pics[i % this.pics.length]!, s = Math.min(pic.width, pic.height), k = EASE.enter(clamp((t - 0.02 * i) / 0.4));
      if (k <= 0) continue;
      c.save(); c.globalAlpha = k;
      c.beginPath(); c.arc(p[0]!, p[1]!, r, 0, Math.PI * 2); c.fillStyle = HEX.bone; c.fill();
      c.beginPath(); c.arc(p[0]!, p[1]!, r - Math.max(3, r * 0.06), 0, Math.PI * 2); c.clip();
      // (each crop its own part of its picture: two bubbles of one photo never show the same face)
      const off = ((i * 0.37) % 1) * (Math.max(pic.width, pic.height) - s);
      c.drawImage(pic, pic.width > pic.height ? off : 0, pic.width > pic.height ? 0 : off, s, s, p[0]! - r, p[1]! - r, 2 * r, 2 * r);
      c.restore();
    }
  }

  /** The claim the cloth hangs over, on the layer. */
  private claim(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, f: Frame) {
    if (this.layer.stale(0)) {
      const c = this.layer.ctx, size = Math.min(260, ((CLOTH_W - 120) * 260) / layout(this.word, this.family, 260).width);
      this.layer.clear();
      c.font = font(this.family, size); c.fillStyle = HEX.bone; c.textBaseline = 'middle';
      c.fillText(this.word, (W - layout(this.word, this.family, size).width) / 2, H * 0.4);
      this.layer.upload();
    }
    void f;
    this.ctx.comp.draw(r, this.layer.texture, out);
  }

  /** The sheet's vertices where the bake has its points at t, its normals remade so its folds shade. */
  private drapeAt(t: number) {
    const g = this.sheet!.geometry, pos = g.getAttribute('position') as THREE.BufferAttribute, p = new Float32Array(3);
    for (let i = 0; i < pos.count; i++) { this.bake!.at(t, i, p); pos.setXYZ(i, p[0]!, p[1]!, p[2]!); }
    pos.needsUpdate = true;
    g.computeVertexNormals();
    g.computeBoundingSphere();
  }

  override dispose() { this.ground.dispose(); this.layer.texture.dispose(); this.cards?.dispose(); this.ball?.geometry.dispose(); this.sheet?.geometry.dispose(); this.w?.dispose(); this.st.dispose(); }
}
