// uiSpace: the product's real screens (captures, recordings, a HyperFrames beat's frames of its own DOM) as planes
// in a 3D space the camera moves through: at depths on a fan, a stack or a wall, a soft light on each,
// the plane the camera looks at held sharp by DepthOfField, a Shots path flying from plane to plane, the pointer and the
// typing riding the planes in perspective (the pointer follows its point on the plane as the camera moves; the typed text is
// drawn into the plane's own pixels, so it tilts and blurs with it). The plane's pixels are the product's own: this kit
// places and lights them, it never redraws them. `tiltedCapture` (screens.ts) is the one-card, Canvas2D version of the same
// move; this is a space the camera can leave it for.
//
//   const space = await UiSpace.make(stage, r, [{ src: page, width: 1.6, ...uiLayout('fan', 3, { width: 1.6 })[0] }, ...]);
//   const cam = new Shots([space.overview(t0), space.frame(1, t1, { at: [420, 300], span: 700 }), space.frame(2, t2, {})]);
//   render: space.set(r, f.lpt);  cam.apply(stage, f);  dof.render(r, stage, out, { at: space.focus(cam.at(f.t).at) });
//           cursor(layer.ctx, [{ at: space.project(1, 420, 300), t: click, click: true }], f.t);
import * as THREE from 'three';
import { Stage, MediaPlane, type World } from '../stage';
import { Layer2D, W, H, GROUND, clearRT, type Compositor } from '../gl';
import { matchShot, type Shot, type ShotEase } from '../shots';
import { targetMedia, mediaCanvas, canvasMedia, type Media } from '../media';
import { typeInto, ownGround } from './source';
import type { Surface } from './swatch';
import { LIN, type Colour } from '../palette';
import { F } from '../type';
import { Ground } from './grounds';
import { goboGround, goboLight } from './props';
import { paintRamp } from './lightField';

type V3 = [number, number, number];
type P = [number, number];
type Rect = [number, number, number, number];

/**
 * The lit set the planes stand in (one light source, depth) in place of a flat ground: `wallpaper` a soft blurred
 * gradient of large drifting colour blobs (`colours`; default the planes' own grounds, so a page rests on its own paper) lit from the key's corner; `daylight` a warm
 * near-white set, a window key whose gobo shadows (`gobo`: blinds or leaves) drift across the set AND the planes; `studio`
 * a pale cove, its back lightening to a horizon. Each plane takes a highlight rim on
 * the side facing the key and a soft cast shadow falling away from it, set back behind it (parallax as the camera moves).
 */
export type UiSet = 'wallpaper' | 'daylight' | 'studio';
export interface UiSetOpts {
  set?: UiSet;
  /** wallpaper: 2-6 blob colours (roles or '#rrggbb'; default the planes' own grounds: ownGround). */
  colours?: Colour[];
  /** The corner the key light comes from (default 'tr': the shadows fall down to the left). */
  key?: 'tl' | 'tr';
  /** daylight: what the window throws (default 'blinds'). */
  gobo?: 'blinds' | 'leaves';
  /** daylight, studio: the set's colour ('#rrggbb'; default a warm white, a pale grey cove). */
  ground?: string;
  /** Glass planes: a frosted translucent bezel round each and a reflection band across its face. */
  glass?: boolean;
}

/** A picture that plays: footage (a recording, a HyperFrames beat's frames) or a Lottie; its frame at clip time `ct`, its frames loaded first by `prepare` where it has any. */
export interface Playing { at(ct: number): Media; prepare?(ct: number): Promise<void>; release?(): void }
export const plays = (s: Media | Playing): s is Playing => typeof (s as Playing).at === 'function';

/** Where a plane stands: its centre (world units; z toward the camera), turned `yaw` about the vertical, `pitch` about its horizontal, `roll` about its own axis (degrees). */
export interface UiPose { at: V3; yaw: number; pitch?: number; roll?: number }

/** Text typed into a field of a plane's picture (source px): the plane's own pixels carry it. The plane's source must be loaded with `canvas: true`. */
export interface UiType { box: Rect; text: string; t0: number; t1: number; knock?: string; on?: Surface; size?: number; family?: string }

export interface UiPlaneSpec extends UiPose {
  /** The picture: a capture, or footage (a recording, a HyperFrames beat's frames) or a Lottie played from clip time `from`. */
  src: Media | Playing;
  /** World width; the height follows the picture's (cropped) aspect. */
  width: number;
  /** The part of the picture shown, source px. */
  crop?: Rect;
  /** Corner radius, a share of the shorter side (default 0.025). */
  radius?: number;
  /** How bright it stands (1 as graded; 1.1-1.4 reads as a lit screen). */
  glow?: number;
  from?: number;
  type?: UiType;
}

/** The arrangement of `n` planes `width` across: a `fan` (the planes on an arc, all turned to its middle), a `stack` (a deck, each one behind and beside the last) or a `wall` (a grid at slightly different depths). */
export type UiLayout = 'fan' | 'stack' | 'wall';
export function uiLayout(kind: UiLayout, n: number, o: { width: number; height?: number; gap?: number; axis?: 'x' | 'y' }): UiPose[] {
  // (the arrangement runs along the frame's long side: across a wide frame, down a tall one)
  const w = o.width, h = o.height ?? w * 0.66, gap = o.gap ?? 0.14, down = (o.axis ?? (H > W ? 'y' : 'x')) === 'y', ext = down ? h : w;
  if (kind === 'fan') {
    // (the chord between two neighbours is the plane's extent plus the gap: the arc's radius follows from the angle between them)
    const R = Math.max(1.9, (n * (ext + gap)) / 2.4), step = Math.asin(Math.min(1, (ext + gap) / (2 * R))) * 2;
    return Array.from({ length: n }, (_, k) => {
      const a = (k - (n - 1) / 2) * step, s = R * Math.sin(a), z = R - R * Math.cos(a), deg = (a * 180) / Math.PI;
      return down ? { at: [0, -s, z] as V3, yaw: 0, pitch: -deg } : { at: [s, 0, z] as V3, yaw: -deg };
    });
  }
  if (kind === 'stack') return Array.from({ length: n }, (_, k) => ({ at: (down ? [k * 0.08 * w, -k * 0.3 * h, -k * Math.max(0.5, gap * 2)] : [k * 0.26 * w, -k * 0.05 * w, -k * Math.max(0.5, gap * 2)]) as V3, yaw: -22, pitch: 4 }));
  const cols = down ? (n > 5 ? 2 : 1) : Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
  return Array.from({ length: n }, (_, k) => {
    const cx = k % cols, ry = Math.floor(k / cols), jitter = ((k * 7919) % 5) / 5 - 0.4;
    return { at: [(cx - (cols - 1) / 2) * (w + gap), ((rows - 1) / 2 - ry) * (h + gap), jitter * 0.5] as V3, yaw: 0 };
  });
}

const DEG = Math.PI / 180;

/**
 * The wallpaper the planes' own pictures give: each one's ground (its shown part's border; a picture loaded with its canvas),
 * and a shade of the first where they are all one paper; the brand's ink and bone where no picture can be read (footage, a Lottie).
 */
function ownGrounds(specs: UiPlaneSpec[]): Colour[] {
  const g = [...new Set(specs.flatMap((s) => { try { return [ownGround(plays(s.src) ? s.src.at(s.from ?? 0) : s.src, s.crop)]; } catch { return []; } }))].slice(0, 6);
  if (!g.length) return ['ink', 'bone'];
  return g.length > 1 ? g : [g[0]!, `#${[1, 3, 5].map((i) => Math.round(parseInt(g[0]!.slice(i, i + 2), 16) * 0.86).toString(16).padStart(2, '0')).join('')}`];
}

interface Slot { spec: UiPlaneSpec; plane: MediaPlane; halo: MediaPlane; group: THREE.Group; height: number; layer?: Layer2D; k: number; drawn?: number }

/** A soft rounded rect (white) `inset` px into a 256 px canvas, blurred `blur` px: the edge glow's and the cast shadow's picture. */
function softRect(inset: number, blur: number) {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 256;
  const g = cv.getContext('2d')!;
  g.filter = `blur(${blur}px)`; g.fillStyle = '#fff';
  g.beginPath(); g.roundRect(inset, inset, 256 - 2 * inset, 256 - 2 * inset, 12); g.fill();
  return cv;
}

/** A lit plane's face: a rim brightest on the side facing the key (`sx` 1: the right), the key's falloff, and with `glass` a reflection across it. */
function sheet(aspect: number, radius: number, sx: number, glass: boolean) {
  const w = 1024, h = Math.max(32, Math.round(w / aspect)), cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d')!, rr = radius * Math.min(w, h), lw = Math.max(2, Math.min(w, h) * 0.006);
  const across = () => g.createLinearGradient(sx > 0 ? w : 0, 0, sx > 0 ? 0 : w, h);
  const rim = across();
  rim.addColorStop(0, 'rgba(255,255,255,0.85)'); rim.addColorStop(0.45, 'rgba(255,255,255,0.18)'); rim.addColorStop(1, 'rgba(255,255,255,0.04)');
  g.strokeStyle = rim; g.lineWidth = lw;
  g.beginPath(); g.roundRect(lw / 2, lw / 2, w - lw, h - lw, Math.max(0, rr - lw / 2)); g.stroke();
  const face = across();
  face.addColorStop(0, 'rgba(255,255,255,0.07)'); face.addColorStop(0.6, 'rgba(255,255,255,0)');
  g.fillStyle = face; g.fillRect(0, 0, w, h);
  if (glass) {
    // a reflection: one broad soft band and a thin one beside it, slanting away from the key
    g.save(); g.translate(w / 2, h / 2); g.rotate(sx * 0.5);
    const L = Math.hypot(w, h);
    for (const [at, half, a] of [[-0.22, 0.13, 0.11], [-0.05, 0.025, 0.08]] as const) {
      const b = g.createLinearGradient(L * (at - half), 0, L * (at + half), 0);
      b.addColorStop(0, 'rgba(255,255,255,0)'); b.addColorStop(0.5, `rgba(255,255,255,${a})`); b.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = b; g.fillRect(-L, -L, 2 * L, 2 * L);
    }
    g.restore();
  }
  return cv;
}

/** The frosted glass round a glass plane: a pale translucent sheet, lighter at its top. */
function frost() {
  const cv = document.createElement('canvas');
  cv.width = 64; cv.height = 64;
  const g = cv.getContext('2d')!, lg = g.createLinearGradient(0, 0, 0, 64);
  lg.addColorStop(0, 'rgba(255,255,255,0.75)'); lg.addColorStop(1, 'rgba(236,238,242,0.5)');
  g.fillStyle = lg; g.fillRect(0, 0, 64, 64);
  return cv;
}

export class UiSpace {
  private slots: Slot[] = [];
  private extra: MediaPlane[] = [];
  private ground?: Ground;
  private lit?: Layer2D;
  private constructor(public stage: Stage, private r: THREE.WebGLRenderer, private glowMedia: Media, private look: UiSetOpts = {}) {}

  /** The planes in `stage` (a typed plane's source loaded with canvas: true). `glow`: the edge light of each plane (0..1, default 0: none); `shadow`: the soft contact shadow each casts on what is behind it (0..1, default 0, 0.5 on a `set`: on a light ground 0.5-0.8 sets the planes in the air). `light`: a World whose set the planes light (each a rect light the size of its screen: ToyLaptop, Figure and the like standing near them). `set` and its options (UiSetOpts): the lit set they stand in, drawn by backdrop() before the stage and overlay() after it. */
  static async make(stage: Stage, r: THREE.WebGLRenderer, specs: UiPlaneSpec[], o: { glow?: number; shadow?: number; light?: { world: World; power?: number } } & UiSetOpts = {}): Promise<UiSpace> {
    // (the edge glow: one soft rounded rectangle, white, tinted by the plane's own light through its strength)
    const space = new UiSpace(stage, r, await canvasMedia(softRect(44, 7), 'uispace-glow'), o);
    const power = o.glow ?? 0, shadow = o.shadow ?? (o.set ? 0.5 : 0), sx = (o.key ?? 'tr') === 'tr' ? 1 : -1, day = o.set === 'daylight';
    const castMedia = o.set ? await canvasMedia(softRect(64, 20), 'uispace-cast') : null;
    if (o.set === 'wallpaper') space.ground = new Ground({ kind: 'mesh', colours: o.colours ?? ownGrounds(specs), speed: 0.12 });
    if (o.set) space.lit = new Layer2D(W, H, 0.5);
    for (const spec of specs) {
      const m = plays(spec.src) ? spec.src.at(spec.from ?? 0) : spec.src;
      const plane = new MediaPlane(m, { width: spec.width, ...(spec.crop ? { crop: spec.crop } : {}), radius: spec.radius ?? 0.025, glow: spec.glow ?? 1 });
      // the glow plane stands a hair behind, wider by its blur: the screen's light spilling past its edge
      const pad = 256 / 168, halo = new MediaPlane(space.glowMedia, { width: plane.width * pad, height: plane.height * pad, glow: 1, opacity: power * 0.4, radius: 0, grade: { tint: LIN.bone, tintAmt: 0.6 } });
      const group = new THREE.Group();
      group.position.set(...spec.at);
      group.rotation.set((spec.pitch ?? 0) * DEG, spec.yaw * DEG, (spec.roll ?? 0) * DEG, 'YXZ');
      halo.mesh.position.z = -0.004;
      group.add(halo.mesh, plane.mesh);
      if (shadow) {
        const shade = new MediaPlane(space.glowMedia, { width: plane.width * pad * 1.12, height: plane.height * pad * 1.12, glow: 1, opacity: shadow * 0.55, radius: 0, grade: { tint: [0, 0, 0], tintAmt: 1, exposure: 0 } });
        shade.mesh.position.set(0, -plane.height * 0.06, -0.008);
        group.add(shade.mesh);
        space.extra.push(shade);
      }
      if (castMedia) {
        // the key's cast shadow: soft, set back behind the plane and fallen away from the light (longer through a window)
        const cast = new MediaPlane(castMedia, { width: plane.width * 2, height: plane.height * 2, glow: 1, opacity: day ? 0.5 : 0.6, radius: 0, grade: { tint: day ? [0.05, 0.045, 0.04] : [0.01, 0.006, 0.02], tintAmt: 1, exposure: 0 } });
        // (the light's direction: the shadow lands as far aside as it stands behind, more for a low window sun)
        const back = 0.3, reach = back * (day ? 1.8 : 1);
        cast.mesh.position.set(-sx * reach * 0.6, -reach * 0.8, -back);
        const face = new MediaPlane(await canvasMedia(sheet(plane.width / plane.height, spec.radius ?? 0.025, sx, !!o.glass), 'uispace-sheet'), { width: plane.width, height: plane.height, glow: 1, radius: spec.radius ?? 0.025 });
        face.mesh.position.z = 0.002;
        group.add(cast.mesh, face.mesh);
        space.extra.push(cast, face);
        if (o.glass) {
          // the frosted bezel: a translucent pane standing proud round the screen
          const b = Math.min(plane.width, plane.height) * 0.05, pw = plane.width + 2 * b, ph = plane.height + 2 * b;
          const pane = new MediaPlane(await canvasMedia(frost(), 'uispace-frost'), { width: pw, height: ph, glow: 1, opacity: day ? 0.7 : 0.4, radius: ((spec.radius ?? 0.025) * Math.min(plane.width, plane.height) + b) / Math.min(pw, ph) });
          pane.mesh.position.z = -0.002;
          group.add(pane.mesh);
          space.extra.push(pane);
        }
      }
      stage.scene.add(group);
      if (o.light) o.light.world.screen([spec.at[0], spec.at[1], spec.at[2] + 0.02], [spec.at[0], spec.at[1], spec.at[2] + 1], plane.width, plane.height, { power: o.light.power ?? 2 });
      // (a typed plane's own pixels are its shown part only, at most 1400 px across: a field's text is redrawn every sub-frame)
      const part: Rect = spec.crop ?? [0, 0, m.w, m.h], k = Math.min(1, 1400 / part[2]);
      space.slots.push({ spec, plane, halo, group, height: plane.height, k, ...(spec.type ? { layer: new Layer2D(Math.round(part[2] * k), Math.round(part[3] * k), 1) } : {}) });
    }
    return space;
  }

  get count() { return this.slots.length; }

  /** The set's ground into `out` at film time `t` (overwriting it), before the stage renders over it; false with no `set` (the scene draws its own ground). */
  backdrop(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, comp: Compositor, t: number): boolean {
    const set = this.look.set, L = this.lit;
    if (!set || !L) return false;
    if (GROUND.none) { clearRT(r, out, [0, 0, 0], 0); return true; }
    const c = L.ctx, sx = (this.look.key ?? 'tr') === 'tr' ? 1 : -1, kx = sx > 0 ? W * 0.92 : W * 0.08;
    L.clear();
    if (set === 'wallpaper') {
      this.ground!.render(r, out, { t });
      // the key: a broad soft light from its corner, the far side falling into shade
      paintRamp(c, [0, 0, W, H], { radial: [kx, H * 0.06, H * 0.95], stops: [[0, 'rgba(255,255,255,0.32)'], [0.55, 'rgba(255,255,255,0.06)'], [1, 'rgba(255,255,255,0)']] });
      L.upload();
      comp.draw(r, L.texture, out, { mode: 'screen' });
      return true;
    }
    if (set === 'daylight') goboGround(c, t, { colour: this.look.ground ?? '#FAF7F0', kind: this.look.gobo ?? 'blinds', angle: sx > 0 ? -0.62 : 0.62, corner: sx > 0 ? 'tr' : 'tl', light: false });
    else {
      // the cove: its back lightening to a horizon, the floor running into it
      const base = this.look.ground ?? '#D9DCE1';
      c.fillStyle = base; c.fillRect(0, 0, W, H);
      paintRamp(c, [0, 0, W, H], { stops: [[0, 'rgba(0,0,0,0.10)'], [0.62, 'rgba(255,255,255,0.45)'], [0.66, 'rgba(255,255,255,0.35)'], [1, 'rgba(0,0,0,0.14)']] });
    }
    L.upload();
    comp.draw(r, L.texture, out);
    return true;
  }

  /** What the set's light does to everything once the stage is drawn: the daylight's gobo shadows falling across the set and the planes alike. Call it after the stage. */
  overlay(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, comp: Compositor, t: number) {
    if (this.look.set !== 'daylight' || !this.lit || GROUND.none) return;
    const L = this.lit, c = L.ctx, sx = (this.look.key ?? 'tr') === 'tr' ? 1 : -1;
    L.clear();
    c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
    goboLight(c, t, { kind: this.look.gobo ?? 'blinds', angle: sx > 0 ? -0.62 : 0.62, corner: sx > 0 ? 'tr' : 'tl' });
    L.upload();
    comp.draw(r, L.texture, out, { mode: 'multiply' });
  }
  private group(i: number) { return this.slots[i]!.group; }

  /** The footage frames the planes show at clip time `ct`, loaded (Scene.prepare calls it with the same time set() gets). */
  async prepare(ct: number) { await Promise.all(this.slots.map(({ spec }) => (plays(spec.src) ? spec.src.prepare?.(ct - (spec.from ?? 0)) : null))); }
  release() { for (const { spec } of this.slots) if (plays(spec.src)) spec.src.release?.(); }

  /** Each plane's picture at clip time `ct`: a footage plane's frame, a typed plane's source with its text typed in at film time `t`. */
  set(ct: number, t = ct) {
    for (const s of this.slots) {
      const { spec } = s;
      let m = plays(spec.src) ? spec.src.at(ct - (spec.from ?? 0)) : spec.src;
      if (spec.type && s.layer) {
        // (the plane's own pixels: its shown part of the source, the field typed into, uploaded as the picture the plane shows; before the
        // typing and after it nothing changes, so the layer is drawn once for each)
        const k = s.k, T = spec.type, c = s.layer.ctx, part: Rect = spec.crop ?? [0, 0, m.w, m.h];
        const tq = t < T.t0 - 0.35 ? -1 : t > T.t1 + 1.2 ? -2 : t;
        if (s.drawn !== tq || plays(spec.src)) {
          s.layer.clear();
          c.drawImage(mediaCanvas(m), part[0], part[1], part[2], part[3], 0, 0, s.layer.w, s.layer.h);
          typeInto(c, [(T.box[0] - part[0]) * k, (T.box[1] - part[1]) * k, T.box[2] * k, T.box[3] * k], T.text, tq === -1 ? T.t0 - 10 : tq === -2 ? T.t1 + 10 : t, [T.t0, T.t1], { knock: T.knock, on: T.on, family: T.family ?? F.sans(100, 500), size: T.size ? T.size * k : undefined });
          s.layer.upload();
          s.drawn = tq;
        }
        m = targetMedia(this.r, s.layer.texture);
        s.plane.update({ crop: [0, 0, m.w, m.h] });
      }
      s.plane.set(m);
    }
  }

  /** Plane `i`'s source point `[sx, sy]` (the picture's px) in the world now. */
  world(i: number, sx: number, sy: number): V3 {
    const s = this.slots[i]!, spec = s.spec, src = plays(spec.src) ? spec.src.at(spec.from ?? 0) : spec.src;
    const c: Rect = spec.crop ?? [0, 0, src.w, src.h], g = this.group(i);
    g.updateMatrixWorld(true);
    const p = new THREE.Vector3(((sx - c[0]) / c[2] - 0.5) * s.plane.width, (0.5 - (sy - c[1]) / c[3]) * s.height, 0).applyMatrix4(g.matrixWorld);
    return [p.x, p.y, p.z];
  }

  /** Where plane `i`'s source point lands on screen now (logical px): the pointer's and a callout's place; call it after the camera is placed. */
  project(i: number, sx: number, sy: number): P {
    const v = new THREE.Vector3(...this.world(i, sx, sy)).project(this.stage.cam);
    return [(v.x * 0.5 + 0.5) * W, (0.5 - v.y * 0.5) * H];
  }

  /** The plane's four corners on screen now (top-left first). */
  quad(i: number): [P, P, P, P] {
    const s = this.slots[i]!, spec = s.spec, src = plays(spec.src) ? spec.src.at(spec.from ?? 0) : spec.src, c: Rect = spec.crop ?? [0, 0, src.w, src.h];
    return [this.project(i, c[0], c[1]), this.project(i, c[0] + c[2], c[1]), this.project(i, c[0] + c[2], c[1] + c[3]), this.project(i, c[0], c[1] + c[3])];
  }

  /** The point the lens holds sharp while the camera looks at `at`: the nearest plane's centre to it. */
  focus(at: V3): THREE.Vector3 {
    let best = 0, d = Infinity;
    this.slots.forEach((_, i) => { const g = this.group(i); const k = g.position.distanceTo(new THREE.Vector3(...at)); if (k < d) { d = k; best = i; } });
    return this.group(best).position.clone();
  }

  /**
   * The shot that shows plane `i` at film time `t`: square on to its face (the camera turns while it flies between planes), or
   * `yaw`/`pitch` degrees off its normal, held (a screen resting at a slant reads as made), its whole width over `fill` of the frame's (default 0.86); with `span` (source px across the frame's
   * width) a push into the part of it, `at` (source px) the point on the frame's middle.
   */
  frame(i: number, t: number, o: { at?: P; span?: number; fill?: number; yaw?: number; pitch?: number; roll?: number; move?: number; ease?: ShotEase; fov?: number } = {}): Shot {
    const s = this.slots[i]!, spec = s.spec, src = plays(spec.src) ? spec.src.at(spec.from ?? 0) : spec.src, c: Rect = spec.crop ?? [0, 0, src.w, src.h];
    const g = this.group(i);
    g.updateMatrixWorld(true);
    const q = g.getWorldQuaternion(new THREE.Quaternion()), n = new THREE.Vector3(0, 0, 1).applyQuaternion(q), up = new THREE.Vector3(0, 1, 0).applyQuaternion(q), right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    // (the camera's side of the plane, then turned off its normal)
    n.applyAxisAngle(up, (o.yaw ?? 0) * DEG).applyAxisAngle(right, -(o.pitch ?? 0) * DEG);
    const point = this.world(i, ...(o.at ?? [c[0] + c[2] / 2, c[1] + c[3] / 2]));
    const worldSize = o.span ? (s.plane.width * o.span) / c[2] : s.plane.width, px = o.span ? W : (o.fill ?? 0.86) * W;
    return matchShot(t, point, [W / 2, H / 2], { worldSize, px, dir: [-n.x, -n.y, -n.z], ...(o.fov ? { fov: o.fov } : {}), ...(o.roll !== undefined ? { roll: o.roll } : {}), ...(o.move !== undefined ? { move: o.move } : {}), ...(o.ease ? { ease: o.ease } : {}) });
  }

  /** The establishing shot at `t`: every plane in the frame from the front, `pull` (default 1.1) times as far back as it takes. */
  overview(t: number, o: { pull?: number; move?: number; ease?: ShotEase } = {}): Shot {
    const box = new THREE.Box3();
    for (const { plane } of this.slots) { plane.mesh.updateWorldMatrix(true, false); box.expandByObject(plane.mesh); }
    const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    const worldSize = Math.max(size.x, (size.y * W) / H) * (o.pull ?? 1.1);
    return matchShot(t, [c.x, c.y, c.z], [W / 2, H / 2], { worldSize, px: 0.94 * W, dir: [0, 0, -1], ...(o.move !== undefined ? { move: o.move } : {}), ...(o.ease ? { ease: o.ease } : {}) });
  }

  dispose() { this.ground?.dispose(); this.lit?.texture.dispose(); for (const s of this.extra) s.dispose(); for (const s of this.slots) { s.plane.dispose(); s.halo.dispose(); s.layer?.texture.dispose(); } }
}
