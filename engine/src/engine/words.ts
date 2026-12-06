// Words set IN the world (P(doom)'s TextPlane): planes in the Stage, lying on a desk, hanging on a wall,
// standing in a valley, so the camera moves through them and the set sits around them.
//
//   WordPlane    one word or line on a plane (key words: a name, a figure): the unsaid part is a dim
//                outline (or a ghost fill), the said part wipes on left to right in the hot colour and
//                cools to its rest colour (set({ prog, done }), driven from its word's time).
//   WorldPhrase  the narration itself, every phrase of it in its window, every word lit exactly as it is
//                said, either on an anchor (a THREE.Group you place on a surface) or `pin`ned: each phrase
//                set into the world in front of the camera as it starts, so the camera's move then passes
//                it. Its size on screen is measured once it lands: too small or outside SAFE is reported in
//                the BROWSER LOG. Not for reels: the factory captions the narration, and a film that
//                spells it out again reads as generated (ENGINE.md, section 2). Key words use WordPlane.
//
//   const name = new WordPlane('Kathmandu', F.grotesk(100, 900), { cap: 0.3 }); stage.scene.add(name.mesh);   // key words
//   render: name.set({ prog: clamp((f.t - said) / DUR.move), done: clamp((f.t - said - DUR.move) / 0.45) });
//
//   const said = new WorldPhrase(this.ctx.lyrics, { family: F.grotesk(96, 850), pin: { shots: cam, y: 330 }, from: start, to: end, emphasis: ['flood'] });
//   // or on a surface: { cap: 0.22, width: 2.4 } and said.anchor.position.set(0, 0.02, 1.2); said.anchor.rotation.x = -Math.PI / 2;
//   stage.scene.add(said.anchor);
//   render: said.update(f.t, stage.cam);   dispose(): said.dispose();
import * as THREE from 'three';
import { font } from './type';
import { LIN } from './palette';
import { SCALE, W, H, PH } from './gl';
import { FPS } from '../format';
import { Lyrics, norm } from './lyrics';
import { phrases, phraseAt, SAFE, MIN_SIZE, type Phrase } from './spoken';
import { clamp, ease } from './util';
import type { Shots } from './shots';
import { markType } from './legible';

type RGB = [number, number, number];

const FRAG = /* glsl */ `
precision highp float;
in vec2 vUv; in float vDepth;
out vec4 fragColor;
uniform sampler2D map;
uniform float prog, feather, u0, u1, aDim, fillDim, done, opacity, flash, shadow;
uniform vec3 cDim, cSung, cDone;
uniform vec3 fogColor; uniform float fogNear, fogFar;
void main() {
  vec4 tx = texture(map, vUv);
  float fill = tx.r, line = tx.g;
  float u = clamp((vUv.x - u0) / max(1e-4, u1 - u0), 0.0, 1.0);
  float e = prog * (1.0 + feather);
  float sung = prog <= 0.0 ? 0.0 : 1.0 - smoothstep(e - feather, e, u);
  vec3 cs = mix(cSung, cDone, done) * (1.0 + flash);
  vec3 rgb = fill * sung * cs + (line * aDim + fill * fillDim) * cDim * (1.0 - sung);
  float a = fill * sung + max(line * aDim, fill * fillDim) * (1.0 - sung);
  // a soft dark shadow under the said type (black: it adds coverage, no colour) keeps it legible on footage
  a += tx.b * shadow * max(sung, fillDim * 2.0) * (1.0 - a);
  if (a * opacity <= 0.002) discard;
  float fog = fogFar > fogNear ? smoothstep(fogNear, fogFar, vDepth) : 0.0;
  fragColor = vec4(mix(rgb, fogColor * a, fog), a) * opacity;
}`;

const VERT = /* glsl */ `
precision highp float;
in vec3 position; in vec2 uv;
uniform mat4 modelViewMatrix, projectionMatrix;
out vec2 vUv; out float vDepth;
void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`;

export interface WordPlaneOpts {
  /** World height of the cap height. */
  cap: number;
  /** Texture px of the font size (resolution; the world size does not change with it). */
  px?: number;
  tracking?: number;
  /** Outline width in em for the unsaid look (0: none). */
  outline?: number;
  /** Anchor of the ink box: x 0 left .. 1 right; y 0 baseline .. 1 cap top. */
  ax?: number;
  ay?: number;
  /** false (default): always drawn over the set, legible; true: the set can hide it (a word behind a wall). */
  depthTest?: boolean;
  /** A soft shadow under the type, 0..1 (default 0.55): legible over a bright set or footage. */
  shadow?: number;
}

/**
 * The largest texture side the planes are rasterised at (the GPUs the engine runs on hold 8192 at least, with room left).
 * @internal
 */
export const MAX_SIDE = 8192;

/**
 * The largest cap height, physical px, that a plane's cap of `cap` world units at `obj`'s world place shows on `shots`'
 * path over [from, to], read every frame (facing the camera: a plane turned away shows less): what its texture must hold
 * so a push-in never softens it. Call once the plane is placed (its parents' scale counts).
 * @internal
 */
export function screenCap(shots: Shots, obj: THREE.Object3D, cap: number, from: number, to: number): number {
  obj.updateWorldMatrix(true, false);
  const p = new THREE.Vector3().setFromMatrixPosition(obj.matrixWorld), k = obj.getWorldScale(new THREE.Vector3()).y;
  const pos = new THREE.Vector3(), at = new THREE.Vector3();
  let best = 0;
  for (let t = from; t <= to + 1e-6; t += 1 / FPS) {
    const c = shots.at(t);
    pos.set(...c.pos); at.set(...c.at);
    // (the distance along the view axis: what the projection divides by)
    const d = p.clone().sub(pos).dot(at.sub(pos).normalize());
    if (d > 1e-3) best = Math.max(best, (cap * k * PH) / (2 * d * Math.tan((c.fov * Math.PI) / 360)));
  }
  return best;
}

/** A word (or a line) of type on a plane in the set, wiped on as it is said. Make in init(); dispose(). */
export class WordPlane {
  mesh: THREE.Mesh;
  mat: THREE.RawShaderMaterial;
  /** World width of the ink box and the cap height. */
  w: number;
  h: number;
  /** The cap height in texture px: shown much larger on screen, the type goes soft (fit() sizes it for the camera's path). */
  texCap: number;
  private tex: THREE.CanvasTexture;
  private px: number;

  constructor(public text: string, private family: string, private o: WordPlaneOpts) {
    this.px = (o.px ?? 200) * SCALE;
    const r = this.paint(this.px);
    this.tex = r.tex;
    const s = o.cap / r.cap;
    this.texCap = r.cap;
    this.w = (r.inkR - r.inkL) * s;
    this.h = o.cap;
    const geo = new THREE.PlaneGeometry(r.cw * s, r.ch * s);
    const axPx = r.pad + (r.inkR - r.inkL) * (o.ax ?? 0), ayPx = r.by - r.cap * (o.ay ?? 0);
    geo.translate((r.cw / 2 - axPx) * s, -(r.ch / 2 - ayPx) * s, 0);
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG,
      uniforms: {
        map: { value: this.tex }, prog: { value: 0 }, feather: { value: 0.08 }, u0: { value: r.pad / r.cw }, u1: { value: (r.cw - r.pad) / r.cw },
        cDim: { value: new THREE.Vector3(...LIN.bone) }, cSung: { value: new THREE.Vector3(...LIN.bone) }, cDone: { value: new THREE.Vector3(...LIN.bone) },
        aDim: { value: 0.32 }, fillDim: { value: 0 }, done: { value: 1 }, opacity: { value: 1 }, flash: { value: 0 }, shadow: { value: o.shadow ?? 0.55 },
        fogColor: { value: new THREE.Vector3() }, fogNear: { value: 0 }, fogFar: { value: 0 },
      },
      transparent: true, depthTest: o.depthTest ?? false, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
  }

  /** The type drawn at `px` into its texture: the fill (r), the unsaid outline (g) and the shadow (b). */
  private paint(px: number) {
    const o = this.o, text = this.text, family = this.family;
    const tr = (o.tracking ?? 0) * px, ol = (o.outline ?? 0.02) * px;
    const c = document.createElement('canvas').getContext('2d')!;
    c.font = font(family, px);
    c.letterSpacing = `${tr}px`;
    const m = c.measureText(text), cap = c.measureText('H').actualBoundingBoxAscent;
    const asc = Math.max(m.actualBoundingBoxAscent, cap), desc = Math.max(0, m.actualBoundingBoxDescent);
    const inkL = -m.actualBoundingBoxLeft, inkR = m.actualBoundingBoxRight;
    const blur = px * 0.09;
    const pad = Math.ceil(ol * 2 + px * 0.04 + blur * 2);
    const cw = Math.max(2, Math.ceil(inkR - inkL + pad * 2)), ch = Math.max(2, Math.ceil(asc + desc + pad * 2));
    const cv = document.createElement('canvas');
    cv.width = cw; cv.height = ch;
    const g = cv.getContext('2d')!;
    g.fillStyle = '#000'; g.fillRect(0, 0, cw, ch);
    g.font = font(family, px);
    g.letterSpacing = `${tr}px`;
    g.textBaseline = 'alphabetic';
    g.globalCompositeOperation = 'lighter';
    const bx = pad - inkL, by = pad + asc;
    g.filter = `blur(${blur.toFixed(1)}px)`;
    g.fillStyle = '#00f'; g.fillText(text, bx, by + px * 0.04);
    g.filter = 'none';
    g.fillStyle = '#f00'; g.fillText(text, bx, by);
    if (ol > 0) { g.strokeStyle = '#0f0'; g.lineWidth = ol; g.lineJoin = 'round'; g.strokeText(text, bx, by); }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.NoColorSpace;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.anisotropy = 8;
    return { tex, cap, inkL, inkR, pad, by, cw, ch };
  }

  /**
   * Sizes the texture for the camera's path: the type drawn again, once, at the largest size the plane shows
   * over [from, to] on `shots` (screenCap, with a sixth more for the mip filter), when that is more than it holds; at
   * most MAX_SIDE px a side (then it is the most the GPU keeps sharp). Call after placing the mesh, in init().
   * Returns the texture's cap height (px).
   */
  fit(shots: Shots, from: number, to: number): number {
    const need = screenCap(shots, this.mesh, this.h, from, to) * 1.15;
    if (need <= this.texCap) return this.texCap;
    const img = this.tex.image as HTMLCanvasElement, side = Math.max(img.width, img.height) / this.texCap;
    this.px *= Math.min(need, MAX_SIDE / side) / this.texCap;
    const r = this.paint(this.px);
    this.tex.dispose();
    this.tex = r.tex; this.texCap = r.cap;
    const u = this.mat.uniforms;
    u.map!.value = r.tex; u.u0!.value = r.pad / r.cw; u.u1!.value = (r.cw - r.pad) / r.cw;
    return this.texCap;
  }

  /**
   * prog 0..1: how much is said (the wipe); done 0..1: cooled from `hot` to `rest`; dim: the unsaid
   * outline's opacity; ghost: the unsaid fill's; flash: a brief boost on the word.
   */
  set(o: { prog?: number; done?: number; opacity?: number; dim?: number; ghost?: number; flash?: number; hot?: RGB; rest?: RGB; unsaid?: RGB }) {
    const u = this.mat.uniforms;
    if (o.prog !== undefined) u.prog!.value = o.prog;
    if (o.done !== undefined) u.done!.value = o.done;
    if (o.opacity !== undefined) u.opacity!.value = o.opacity;
    if (o.dim !== undefined) u.aDim!.value = o.dim;
    if (o.ghost !== undefined) u.fillDim!.value = o.ghost;
    if (o.flash !== undefined) u.flash!.value = o.flash;
    if (o.hot) (u.cSung!.value as THREE.Vector3).set(...o.hot);
    if (o.rest) (u.cDone!.value as THREE.Vector3).set(...o.rest);
    if (o.unsaid) (u.cDim!.value as THREE.Vector3).set(...o.unsaid);
  }

  dispose() { this.tex.dispose(); this.mesh.geometry.dispose(); this.mat.dispose(); }
}

export interface WorldPhraseOpts {
  family: string;
  /** Cap height in world units (with `pin`: ignored, set in px). */
  cap?: number;
  /** Line width in world units (the phrase wraps inside it; with `pin`: ignored). */
  width?: number;
  /**
   * Each phrase is set into the world where the camera (a Shots) looks as it starts: `depth` units in
   * front of it, its block's top at screen `y` px, cap height `px` on screen (default 70: ~100 px type),
   * lines `width` px wide. It then stays put in the world, so the camera's move after carries it
   * (parallax) instead of it being glued to the glass. `follow` (0..1, default 0.9) is how much it
   * still rides with the camera: 0 = fixed in the world, 1 = glued to the glass. The anchor must stay
   * at the world origin.
   */
  pin?: { shots: Shots; depth?: number; y?: number; px?: number; width?: number; follow?: number };
  align?: 'left' | 'center' | 'right';
  /** Line spacing in cap heights (default 1.55). */
  leading?: number;
  upper?: boolean;
  /** Words (any case, no punctuation needed) lit in the accent. */
  emphasis?: string[];
  /** Colours: a word is said hot, then cools to rest; emphasis words rest in `accent`. */
  rest?: RGB; hot?: RGB; accent?: RGB; unsaid?: RGB;
  /** Unsaid look: outline opacity (default 0) and ghost fill opacity (default 0.2). 0 and 0 hide it. */
  dim?: number; ghost?: number;
  /** Phrase grouping (as spoken.phrases). */
  maxWords?: number; maxChars?: number;
  /** Only phrases on screen in [from, to) (the scene's window). */
  from?: number; to?: number;
  /** Arrival: a phrase rises this many cap heights into place as it comes on (default 0.35). */
  rise?: number;
  depthTest?: boolean;
  /** The soft shadow under the type (WordPlane's; 0 on a light frame). */
  shadow?: number;
  /** Texture resolution (WordPlane's px; pinned: twice its size on screen). Raise it for type the camera goes close to. */
  px?: number;
}

/**
 * The narration on a surface in the set. Place `anchor` (local XY plane, facing +Z; the block's top
 * edge at its origin, x by `align`), call update(t, camera) every frame.
 */
export class WorldPhrase {
  readonly anchor = new THREE.Group();
  private list: Phrase[];
  private built = new Map<Phrase, { group: THREE.Group; cap: number; y: number; base: THREE.Vector3; base0: { pos: THREE.Vector3; q: THREE.Quaternion }; words: { w: Phrase['words'][number]; plane: WordPlane }[] }>();
  private emph: Set<string>;
  private o: Required<Pick<WorldPhraseOpts, 'leading' | 'align' | 'dim' | 'ghost' | 'rise'>> & WorldPhraseOpts;
  private cam = new THREE.PerspectiveCamera(35, W / H, 0.05, 100);
  private warned = new Set<string>();
  private v = new THREE.Vector3();

  constructor(ly: Lyrics, o: WorldPhraseOpts) {
    if (!o.pin && !(o.cap && o.width)) throw new Error('WorldPhrase: give cap and width (world units), or pin');
    this.o = { leading: 1.55, align: o.pin ? 'center' : 'left', dim: 0, ghost: 0.2, rise: 0.35, ...o };
    // every phrase on screen during the window (one cut mid-phrase shows it on both sides of the cut)
    this.list = phrases(ly, o.maxWords ?? 4, o.maxChars ?? 22).filter((p) => p.start < (o.to ?? Infinity) && p.end + 0.5 > (o.from ?? -Infinity));
    this.emph = new Set((o.emphasis ?? []).map(norm));
  }

  /** The phrases this block shows (for timing other things to them). */
  get phrases() { return this.list; }

  private build(p: Phrase) {
    const o = this.o;
    const group = new THREE.Group();
    let cap = o.cap ?? 0.1, width = o.width ?? 1;
    if (o.pin) {
      // the camera as it will be when the phrase starts (Shots is a pure function of t)
      const pose = this.pinPose(p.start);
      cap = (o.pin.px ?? 70) * pose.unit;
      width = (o.pin.width ?? SAFE.right - SAFE.left - 40) * pose.unit;
      group.position.copy(pose.pos);
      group.quaternion.copy(pose.q);
    }
    const words = p.words.map((w) => ({ w, plane: new WordPlane(o.upper ? w.w.toUpperCase() : w.w, o.family, { cap, depthTest: o.depthTest, shadow: o.shadow, px: o.px ?? (o.pin ? Math.max(200, ((o.pin.px ?? 70) / 0.7) * 2) : undefined) }) }));
    const space = cap * 0.42, lead = cap * o.leading;
    const lines: (typeof words)[] = [[]];
    let x = 0;
    for (const it of words) {
      if (x > 0 && x + it.plane.w > width) { lines.push([]); x = 0; }
      lines[lines.length - 1]!.push(it);
      x += it.plane.w + space;
    }
    lines.forEach((ln, i) => {
      const lw = ln.reduce((a, it) => a + it.plane.w, 0) + space * (ln.length - 1);
      let lx = o.align === 'center' ? -lw / 2 : o.align === 'right' ? -lw : 0;
      for (const it of ln) {
        it.plane.mesh.position.set(lx, -cap - i * lead, 0);
        group.add(it.plane.mesh);
        lx += it.plane.w + space;
      }
    });
    const e = { group, words, cap, y: 0, base: group.position.clone(), base0: { pos: group.position.clone(), q: group.quaternion.clone() } };
    this.built.set(p, e);
    return e;
  }

  /** Where a pinned block's top-centre sits in front of the camera at time t, and its world units per screen px. */
  private pinPose(t: number) {
    const pin = this.o.pin!, c = pin.shots.at(t), cam = this.cam, D = pin.depth ?? 3;
    cam.fov = c.fov; cam.updateProjectionMatrix();
    cam.position.set(...c.pos); cam.up.set(Math.sin(c.roll), Math.cos(c.roll), 0); cam.lookAt(...c.at); cam.updateMatrixWorld();
    const unit = (2 * D * Math.tan((c.fov * Math.PI) / 360)) / H;
    const cx = ((SAFE.left + SAFE.right) / 2 - W / 2) * unit, cy = (H / 2 - (pin.y ?? SAFE.top + 60)) * unit;
    return { pos: new THREE.Vector3(cx, cy, -D).applyMatrix4(cam.matrixWorld), q: cam.quaternion.clone(), unit };
  }

  /** Lights the phrase on screen at t; `camera` measures its size on screen (warnings only). */
  update(t: number, camera?: THREE.Camera) {
    const o = this.o;
    const p = phraseAt(this.list, t);
    for (const [q, e] of this.built) {
      // keep the phrase on screen and its neighbours; free the rest
      if (q === p) continue;
      this.anchor.remove(e.group);
      if (Math.abs(q.start - t) > 6) { for (const it of e.words) it.plane.dispose(); this.built.delete(q); }
    }
    if (!p) return null;
    const e = this.built.get(p) ?? this.build(p);
    if (e.group.parent !== this.anchor) this.anchor.add(e.group);
    const k = ease.outExpo(clamp((t - (p.start - 0.12)) / 0.35));
    // the rise, along the block's own up
    e.group.position.set(0, -(1 - k) * o.rise * e.cap, 0).applyQuaternion(e.group.quaternion);
    if (o.pin && (o.pin.follow ?? 0.9) > 0) {
      // part of the way toward where it would sit in front of the camera now
      const now = this.pinPose(t), f = o.pin.follow ?? 0.9;
      const q = e.base0.q.clone().slerp(now.q, f);
      e.group.quaternion.copy(q);
      e.group.position.set(0, -(1 - k) * o.rise * e.cap, 0).applyQuaternion(q);
      e.base.copy(e.base0.pos).lerp(now.pos, f);
    }
    e.group.position.add(e.base);
    const rest = o.rest ?? LIN.bone, hot = o.hot ?? [LIN.ember[0] * 1.6, LIN.ember[1] * 1.6, LIN.ember[2] * 1.6], accent = o.accent ?? [LIN.signal[0] * 1.8, LIN.signal[1] * 1.8, LIN.signal[2] * 1.8];
    for (const { w, plane } of e.words) {
      const em = this.emph.has(norm(w.w));
      const prog = Lyrics.wordProgress(w, t), done = clamp((t - w.end) / 0.45);
      plane.set({ prog, done, opacity: k, hot: em ? accent : hot, rest: em ? accent : rest, unsaid: o.unsaid ?? LIN.bone, dim: o.dim, ghost: o.ghost });
      // a said, landed word is checked against what ends up behind it on screen (legible.ts)
      if (camera && prog >= 0.999 && k > 0.999) {
        const c0 = em ? accent : hot, c1 = em ? accent : rest;
        markType({ text: plane.text, box: this.screenBox(plane, e.cap, camera), color: [c0[0] + (c1[0] - c0[0]) * done, c0[1] + (c1[1] - c0[1]) * done, c0[2] + (c1[2] - c0[2]) * done], family: o.family });
      }
    }
    // (measured once it has landed: the rise and a camera move into it are not its placement)
    if (camera && k > 0.999) this.check(p, e.words, camera, e.cap, t);
    return p;
  }

  /** A word's ink box on screen (logical px). */
  private screenBox(plane: WordPlane, cap: number, cam: THREE.Camera): [number, number, number, number] {
    const m = plane.mesh;
    m.updateWorldMatrix(true, false);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of [[0, -cap * 0.22], [plane.w, -cap * 0.22], [0, cap], [plane.w, cap]] as const) {
      this.v.set(x, y, 0).applyMatrix4(m.matrixWorld).project(cam);
      const sx = (this.v.x * 0.5 + 0.5) * W, sy = (0.5 - this.v.y * 0.5) * H;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    return [x0, y0, x1, y1];
  }

  /** Reports a phrase set under MIN_SIZE px cap-equivalent or outside SAFE (once per phrase). */
  private check(p: Phrase, words: { plane: WordPlane }[], cam: THREE.Camera, cap: number, t: number) {
    if (this.warned.has(p.text)) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, capPx = Infinity, soft = 0;
    const px = (x: number, y: number, m: THREE.Object3D) => {
      this.v.set(x, y, 0).applyMatrix4(m.matrixWorld).project(cam);
      return [(this.v.x * 0.5 + 0.5) * W, (0.5 - this.v.y * 0.5) * H] as const;
    };
    for (const { plane } of words) {
      const m = plane.mesh;
      m.updateWorldMatrix(true, false);
      // the ink box (baseline to cap height; descenders are allowed past it)
      for (const [x, y] of [px(0, 0, m), px(plane.w, 0, m), px(0, cap, m), px(plane.w, cap, m)]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      const [ax, ay] = px(0, 0, m), [bx, by] = px(0, cap, m);
      const onScreen = Math.hypot(bx - ax, by - ay);
      capPx = Math.min(capPx, onScreen);
      soft = Math.max(soft, (onScreen * SCALE) / plane.texCap);
    }
    const issues: string[] = [];
    // (a font's cap height is ~0.7 of its size: MIN_SIZE px type has a ~45 px cap)
    if (capPx < MIN_SIZE * 0.7) issues.push(`cap ${capPx.toFixed(0)} px on screen (under ${(MIN_SIZE * 0.7).toFixed(0)}: bring it closer or make it bigger)`);
    if (soft > 1.3) issues.push(`enlarged ${soft.toFixed(1)}x past its texture (soft): make it with a bigger px, or keep the camera further`);
    if (x0 < SAFE.left - 1 || x1 > SAFE.right + 1 || y0 < SAFE.top - 1 || y1 > SAFE.bottom + 1) issues.push(`box x ${x0.toFixed(0)}..${x1.toFixed(0)} y ${y0.toFixed(0)}..${y1.toFixed(0)} leaves SAFE x ${SAFE.left}..${SAFE.right} y ${SAFE.top}..${SAFE.bottom}`);
    if (issues.length) console.warn(`world type "${p.text}" at t=${t.toFixed(2)}: ${issues.join('; ')}`);
    this.warned.add(p.text);
  }

  dispose() {
    for (const e of this.built.values()) for (const it of e.words) it.plane.dispose();
    this.built.clear();
  }
}
