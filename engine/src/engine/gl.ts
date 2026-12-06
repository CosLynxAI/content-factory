// GL plumbing on top of three.js: HDR render targets, fullscreen shader passes,
// a texture compositor and Canvas2D layers uploaded as textures.
import * as THREE from 'three';
import { GLSL_COMMON } from './glsl/common';
import { SCALE } from './scale';
import { W, H, FPS } from '../format';
import { floorStrokes } from './stroke';

export { SCALE, W, H };
/** Physical (output) size: the logical canvas (src/format.ts, 1080x1920 for a reel) times SCALE (`?scale=2` doubles it). @internal */
export const PW = W * SCALE;
/** @internal */
export const PH = H * SCALE;

/**
 * The motion-blur sub-frame being drawn (its index in the frame's set; -1 for a single-sample frame).
 * A 3D camera jitters its projection by a sub-pixel per sub-frame from it (Stage), so averaged
 * sub-frames anti-alias mesh edges the way they already blur motion. `shutter`: the frame's shutter
 * (a share of a frame: the render's --shutter), over which a shader blurs a layer that is drawn once
 * per frame (the print plate's ink). `t`: the frame's own time, which a seam drawn crisp holds every
 * sub-frame at (a paper seam and a wipe: one edge, never stepped copies of it).
 * @internal
 */
export const SUBFRAME = { k: -1, shutter: 0.5, t: NaN };

/**
 * The entry being drawn asked for no ground (`params.ground: 'none'`: a layer over other pictures, engine.ts):
 * `out` is its target, which clearRT then clears transparent whatever colour is asked, and every ground (Ground,
 * paperGround, blueprintGround, goboGround, chatGround, engraveGround) draws nothing. null otherwise. The engine sets it.
 * @internal
 */
export const GROUND: { none: THREE.WebGLRenderTarget | null } = { none: null };
/** Set by Stage.render: the entry being drawn drew through a Stage (a 3D scene the tone curve is for); the engine reads and clears it per entry. @internal */
export const STAGED = { drew: false };

/**
 * The frame's render passes, side buffers in screen space at the output size, beside the beauty frame:
 *   glow    what emits: a Layer2D's emission, a lit material's emissive, a glowing UI edge (post glows only this)
 *   lit     the share of each pixel a Stage's lit (scene-referred) materials drew: the tone curve's mask
 *   id      a Stage object's id colour (Stage.passes): a product graded apart from its set
 *   normal  a Stage's view-space normal (rgb, 0.5-centred) and linear depth over far (a): relight, fog, defocus
 * Written on the first set of a frame's sub-frames (k < 4: every sampler draws those), summed, `subs` counting them;
 * the engine clears them each frame and post reads them divided by subs. A pass nobody wrote this frame is null.
 */
export type PassName = 'glow' | 'lit' | 'id' | 'normal';
export const PASSES: { subs: number; used: Set<PassName>; rts: Partial<Record<PassName, THREE.WebGLRenderTarget>> } = { subs: 0, used: new Set(), rts: {} };
/** Whether this sub-frame writes the passes (the first set of 4, or a single-sample frame). @internal */
export const passFrame = () => SUBFRAME.k < 4;
/** The pass's target, made on first use and marked used this frame: draw into it additively (setBlend 'add'). @internal */
export function passTarget(name: PassName): THREE.WebGLRenderTarget {
  PASSES.used.add(name);
  return (PASSES.rts[name] ??= makeRT(W, H)); // (with depth: a Stage's passes are depth-tested against the whole set)
}
/** A pass's summed texture this frame, or null when nothing wrote it. */
export const passTex = (name: PassName) => (PASSES.used.has(name) ? PASSES.rts[name]!.texture : null);
/** The engine, at a frame's start: every used pass cleared, the count reset. @internal */
export function clearPasses(renderer: THREE.WebGLRenderer) {
  for (const n of PASSES.used) clearRT(renderer, PASSES.rts[n]!, [0, 0, 0], 0);
  PASSES.used.clear();
  PASSES.subs = 0;
}

/**
 * Sub-pixel offset (px) for sub-frame k: the 4 rotated-grid taps (glsl rgss()), rotated by k/4 so
 * every set of 4 sub-frames covers the same 4 positions. The adaptive sampler compares sets: equal
 * coverage means only motion reads as error, and a still edge converges at the first set.
 */
const RGSS: [number, number][] = [[0.125, -0.375], [0.375, 0.125], [-0.125, 0.375], [-0.375, -0.125]];
/** @internal */
export function subpixel(k: number): [number, number] {
  return k < 0 ? [0, 0] : RGSS[(k + (k >> 2)) % 4]!;
}

const RT_SCALE = new WeakMap<THREE.WebGLRenderTarget, number>();
/** Physical px per logical px of a render target made by makeRT (1 for other targets; SCALE for the canvas). @internal */
export function rtScale(rt: THREE.WebGLRenderTarget | null) { return rt ? RT_SCALE.get(rt) ?? 1 : SCALE; }

/**
 * HDR render target. `w`,`h` are LOGICAL px: the target is allocated at w*SCALE x h*SCALE
 * (pass `pxScale: 1` for data-sized targets whose resolution must not follow the output scale).
 */
export function makeRT(w = W, h = H, opts: Partial<THREE.RenderTargetOptions> & { pxScale?: number } = {}) {
  const { pxScale = SCALE, ...o } = opts;
  const rt = new THREE.WebGLRenderTarget(Math.max(1, Math.round(w * pxScale)), Math.max(1, Math.round(h * pxScale)), {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    ...o,
  });
  RT_SCALE.set(rt, pxScale);
  return rt;
}

const FS_VERT = /* glsl */ `
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

let fsGeom: THREE.BufferGeometry | null = null;
function fullscreenGeometry() {
  if (!fsGeom) {
    fsGeom = new THREE.BufferGeometry();
    fsGeom.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  }
  return fsGeom;
}

/**
 * A fullscreen fragment-shader pass. Write `frag` as the body of a GLSL ES 3.0 shader that
 * declares its own uniforms and `void main()` writing `fragColor`. `vUv` (0..1) is provided,
 * and GLSL_COMMON (noise, hashes, sdf, palette, hatch helpers) is prepended.
 */
export class FSPass {
  mat: THREE.RawShaderMaterial;
  mesh: THREE.Mesh;
  scene = new THREE.Scene();
  cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  constructor(frag: string, uniforms: Record<string, THREE.IUniform> = {}, opts: { blending?: THREE.Blending; transparent?: boolean } = {}) {
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\nin vec3 position;\n${FS_VERT}`,
      fragmentShader: `precision highp float;\nprecision highp int;\nin vec2 vUv;\nout vec4 fragColor;\n${GLSL_COMMON}\n${frag}`,
      uniforms,
      depthTest: false,
      depthWrite: false,
      blending: opts.blending ?? THREE.NoBlending,
      transparent: opts.transparent ?? false,
    });
    this.mesh = new THREE.Mesh(fullscreenGeometry(), this.mat);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }
  get u() { return this.mat.uniforms; }
  render(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null, clear = false) {
    renderer.setRenderTarget(target);
    if (clear) renderer.clear();
    renderer.render(this.scene, this.cam);
  }
  /** Frees its material (the full-screen triangle is shared by every pass). */
  dispose() { this.mat.dispose(); }
}

/**
 * How a layer lands on what is there. The first six are the GPU's fixed blend; 'overlay', 'soft-light', 'color-dodge'
 * and 'luminosity' read what is there, so only Compositor.draw does them (a shader over a copy of the target, the W3C
 * Compositing formulas on sRGB-encoded colour, as an editor applies them): grain or texture laid into a picture
 * (overlay, soft-light), light that burns through (color-dodge), a picture's tones over another's colour (luminosity).
 */
export type BlendMode = 'normal' | 'add' | 'screen' | 'multiply' | 'max' | 'replace' | 'overlay' | 'soft-light' | 'color-dodge' | 'luminosity';
const SHADER_BLEND: Partial<Record<BlendMode, number>> = { overlay: 1, 'soft-light': 2, 'color-dodge': 3, luminosity: 4 };

/**
 * A material's blend for a premultiplied source (rgb already times alpha); read on every draw, so it may change between
 * draws. A shader blend ('overlay' and the rest) writes its finished pixel: no fixed blend (replace).
 * @internal
 */
export function setBlend(m: THREE.Material, mode: BlendMode) {
  m.blending = mode === 'replace' || SHADER_BLEND[mode] ? THREE.NoBlending : THREE.CustomBlending;
  m.blendEquation = THREE.AddEquation;
  if (mode === 'normal') { m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor; }
  if (mode === 'add') { m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; }
  if (mode === 'screen') { m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcColorFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; }
  if (mode === 'multiply') { m.blendSrc = THREE.DstColorFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; }
  if (mode === 'max') { m.blendEquation = THREE.MaxEquation; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneFactor; m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneFactor; }
}

/**
 * The canvases Compositor.draw has put on a scene's picture as they are (frame-sized, neither zoomed nor shifted):
 * their px are the screen's. A PrintPlate's ink (printed through its shader), a mask, a texture on a mesh and a work
 * canvas never are, so the strings drawn into them are not type on screen (legible.ts traceText).
 * @internal
 */
export const SHOWN = new WeakSet<object>();

/** Draws a texture over a target with a blend mode, opacity, tint and optional UV transform. */
export class Compositor {
  private passes = new Map<BlendMode, FSPass>();
  private frag = /* glsl */ `
    uniform sampler2D tex; uniform float opacity; uniform vec3 tint; uniform vec4 uvXform; uniform bool premult;
    void main() {
      vec2 uv = (vUv - 0.5) * uvXform.xy + 0.5 + uvXform.zw;
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
      vec4 c = texture(tex, uv);
      c.rgb *= tint;
      if (premult) c.rgb *= c.a;
      fragColor = vec4(c.rgb, c.a) * opacity;
    }`;
  // the shader blends: source and backdrop un-premultiplied and sRGB-encoded, B(Cb, Cs) by the W3C formulas, then
  // co = cs (1 - ab) + cb (1 - as) + as ab B, ao = as + ab - as ab (premultiplied, linear again)
  private blendFrag = /* glsl */ `
    uniform sampler2D tex, dst; uniform float opacity; uniform vec3 tint; uniform vec4 uvXform; uniform bool premult; uniform int bmode;
    float lum(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
    vec3 clipColor(vec3 c) {
      float l = lum(c), n = min(c.r, min(c.g, c.b)), x = max(c.r, max(c.g, c.b));
      if (n < 0.0) c = l + (c - l) * l / max(l - n, 1e-5);
      if (x > 1.0) c = l + (c - l) * (1.0 - l) / max(x - l, 1e-5);
      return c;
    }
    vec3 B(vec3 b, vec3 s) {
      if (bmode == 1) return mix(2.0 * b * s, 1.0 - 2.0 * (1.0 - b) * (1.0 - s), step(0.5, b));
      if (bmode == 2) {
        vec3 d = mix(((16.0 * b - 12.0) * b + 4.0) * b, sqrt(b), step(0.25, b));
        return mix(b - (1.0 - 2.0 * s) * b * (1.0 - b), b + (2.0 * s - 1.0) * (d - b), step(0.5, s));
      }
      if (bmode == 3) return mix(min(vec3(1.0), b / max(1.0 - s, 1e-5)), vec3(1.0), step(1.0, s)) * step(1e-5, b);
      return clipColor(b + (lum(s) - lum(b)));
    }
    void main() {
      vec2 uv = (vUv - 0.5) * uvXform.xy + 0.5 + uvXform.zw;
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
      vec4 c = texture(tex, uv);
      c.rgb *= tint;
      if (premult) c.rgb *= c.a;
      c *= opacity;
      vec4 d = texture(dst, vUv);
      vec3 s = clamp(toSRGB(c.rgb / max(c.a, 1e-5)), 0.0, 1.0), b = clamp(toSRGB(d.rgb / max(d.a, 1e-5)), 0.0, 1.0);
      vec3 mixed = toLinear(B(b, s));
      fragColor = vec4(c.rgb * (1.0 - d.a) + d.rgb * (1.0 - c.a) + c.a * d.a * mixed, c.a + d.a - c.a * d.a);
    }`;
  /** The target's copy a shader blend reads (one per size). */
  private copies = new Map<string, THREE.WebGLRenderTarget>();
  private copyPass: FSPass | null = null;
  private get(mode: BlendMode) {
    let p = this.passes.get(mode);
    if (!p) {
      const u = { tex: { value: null }, opacity: { value: 1 }, tint: { value: new THREE.Vector3(1, 1, 1) }, uvXform: { value: new THREE.Vector4(1, 1, 0, 0) }, premult: { value: true }, dst: { value: null }, bmode: { value: SHADER_BLEND[mode] ?? 0 } };
      p = new FSPass(SHADER_BLEND[mode] ? this.blendFrag : this.frag, u, { blending: THREE.CustomBlending, transparent: true });
      setBlend(p.mat, mode);
      this.passes.set(mode, p);
    }
    return p;
  }
  /**
   * Draws `tex` over `target` (mode default 'normal': alpha-over). `scale` > 1 zooms out
   * (the texture appears smaller), `offset` shifts in UV units. For 'multiply' the texture should be a
   * white-background image (premult off, its default there).
   */
  draw(renderer: THREE.WebGLRenderer, tex: THREE.Texture, target: THREE.WebGLRenderTarget | null, o: { mode?: BlendMode; opacity?: number; tint?: [number, number, number]; scale?: [number, number]; offset?: [number, number]; premult?: boolean } = {}) {
    // (a frame-sized canvas drawn here as it is, neither zoomed nor shifted, shows its own px as the screen's: the
    // strings a scene draws into it are checked there, legible.ts)
    const img = tex.image as { width: number; height: number } | null;
    if (!o.scale && !o.offset && img && ((img.width === PW && img.height === PH) || (img.width === W && img.height === H))) SHOWN.add(img);
    const p = this.get(o.mode ?? 'normal');
    p.u.tex!.value = tex;
    p.u.opacity!.value = o.opacity ?? 1;
    (p.u.tint!.value as THREE.Vector3).set(...(o.tint ?? [1, 1, 1]));
    (p.u.uvXform!.value as THREE.Vector4).set(o.scale?.[0] ?? 1, o.scale?.[1] ?? 1, o.offset?.[0] ?? 0, o.offset?.[1] ?? 0);
    p.u.premult!.value = o.premult ?? o.mode !== 'multiply';
    if (SHADER_BLEND[o.mode ?? 'normal']) {
      if (!target) throw new Error(`Compositor.draw: '${o.mode}' reads what is there, so it draws into a render target, never the canvas`);
      const key = `${target.width}x${target.height}`;
      let copy = this.copies.get(key);
      if (!copy) this.copies.set(key, (copy = makeRT(target.width, target.height, { pxScale: 1, depthBuffer: false })));
      this.copyPass ??= new FSPass('uniform sampler2D src; void main() { fragColor = texture(src, vUv); }', { src: { value: null } });
      this.copyPass.u.src!.value = target.texture;
      this.copyPass.render(renderer, copy);
      p.u.dst!.value = copy.texture;
    }
    p.render(renderer, target);
    // a layer that emits writes its light into the glow pass too, where it stands on screen (post glows only that)
    const lay = img ? LAYERS.get(img) : undefined;
    if (!passFrame()) return;
    if (!lay?.emission && PASSES.used.has('glow') && img && SHOWN.has(img) && (o.mode ?? 'normal') === 'normal') {
      // a frame-sized picture drawn over emitters hides their glow where it covers them (its alpha, in black)
      const n = this.get('normal');
      (n.u.tint!.value as THREE.Vector3).set(0, 0, 0);
      n.render(renderer, PASSES.rts.glow!);
      (n.u.tint!.value as THREE.Vector3).set(...(o.tint ?? [1, 1, 1]));
    }
    if (!lay || (!lay.emission && !lay.glowing)) { renderer.setRenderTarget(target); return; }
    const a = this.get('add'), opacity = o.opacity ?? 1;
    for (const k of ['tint', 'uvXform', 'premult'] as const) a.u[k]!.value = p.u[k]!.value;
    const glow = passTarget('glow');
    if (lay.emission) { a.u.tex!.value = tex; a.u.opacity!.value = opacity * lay.emission; a.render(renderer, glow); }
    if (lay.glowing) { a.u.tex!.value = lay.glow.upload(); a.u.opacity!.value = opacity; a.render(renderer, glow); }
    renderer.setRenderTarget(target);
  }
}

/**
 * Make a 2D context draw in logical px on a backing store `s` times larger: a base transform of
 * `s`, and setTransform/resetTransform/getTransform, shadowBlur/shadowOffsetX/Y and `filter` px
 * lengths (which ignore the CTM) patched to work in logical px. Text, lineWidth, letterSpacing and
 * dashes follow the CTM by themselves. getImageData/putImageData still work in backing-store px.
 * @internal
 */
export function scaleContext2D(c: CanvasRenderingContext2D, s: number) {
  if (s === 1) return c;
  const proto = CanvasRenderingContext2D.prototype;
  const setT = proto.setTransform as (this: CanvasRenderingContext2D, a: number, b: number, c: number, d: number, e: number, f: number) => void;
  const getT = proto.getTransform;
  c.setTransform = function (this: CanvasRenderingContext2D, a?: number | DOMMatrix2DInit, b?: number, cc?: number, d?: number, e?: number, f?: number) {
    if (typeof a === 'number') return setT.call(this, a * s, b! * s, cc! * s, d! * s, e! * s, f! * s);
    const m = new DOMMatrix([(a?.a ?? a?.m11 ?? 1), (a?.b ?? a?.m12 ?? 0), (a?.c ?? a?.m21 ?? 0), (a?.d ?? a?.m22 ?? 1), (a?.e ?? a?.m41 ?? 0), (a?.f ?? a?.m42 ?? 0)]);
    return setT.call(this, m.a * s, m.b * s, m.c * s, m.d * s, m.e * s, m.f * s);
  } as CanvasRenderingContext2D['setTransform'];
  c.resetTransform = function (this: CanvasRenderingContext2D) { setT.call(this, s, 0, 0, s, 0, 0); };
  c.getTransform = function (this: CanvasRenderingContext2D) {
    const m = getT.call(this);
    return new DOMMatrix([m.a / s, m.b / s, m.c / s, m.d / s, m.e / s, m.f / s]);
  };
  for (const k of ['shadowBlur', 'shadowOffsetX', 'shadowOffsetY'] as const) {
    const d = Object.getOwnPropertyDescriptor(proto, k)!;
    Object.defineProperty(c, k, { configurable: true, get() { return d.get!.call(this) / s; }, set(v: number) { d.set!.call(this, v * s); } });
  }
  const fd = Object.getOwnPropertyDescriptor(proto, 'filter')!;
  const px = (v: string, k: number) => v.replace(/(-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)px/gi, (_, n: string) => `${+n * k}px`);
  Object.defineProperty(c, 'filter', { configurable: true, get() { return px(fd.get!.call(this), 1 / s); }, set(v: string) { fd.set!.call(this, px(String(v), s)); } });
  setT.call(c, s, 0, 0, s, 0, 0);
  return c;
}

/**
 * GPU memory a scene holds in its fields and can let go of while the film is elsewhere (a Layer2D's
 * canvas and texture, a PrintPlate's ink layer): the engine calls it after Scene.release() (releaseHeld).
 * @internal
 */
export const GPU_RELEASE: unique symbol = Symbol('gpu-release');
interface GPUHolder { [GPU_RELEASE](): void }
const holds = (x: unknown): x is GPUHolder => !!x && typeof x === 'object' && typeof (x as Partial<GPUHolder>)[GPU_RELEASE] === 'function';

/** Releases every Layer2D / PrintPlate held in `owner`'s fields (or in an array field). @internal */
export function releaseHeld(owner: object) {
  for (const v of Object.values(owner)) for (const x of Array.isArray(v) ? v : [v]) if (holds(x)) x[GPU_RELEASE]();
}

// ---- a drawing's print: every call and setting a Layer2D's context takes since its clear(), hashed ----
// Two drawings with one print are the same pixels (a context draws the same calls the same), so a layer drawn again at
// a sub-frame the same as the drawing already on its texture is not uploaded again: the upload (the canvas rasterised
// and copied to the GPU, ~10 ms at 1080x1920) is a frame's dearest step, and most layers change only once a frame.
// A source whose pixels may change under one identity (a canvas or video that is not another layer, ImageData) makes the
// drawing's print unknown, and it is uploaded.
const objIds = new WeakMap<object, number>();
let nextObj = 1;
// (a pattern's transform changes under one identity: each change is counted; a path and a gradient are known by what they
// were made from and every segment or stop added after, below)
const edits = new WeakMap<object, number>();
const bump = (o: object) => edits.set(o, (edits.get(o) ?? 0) + 1);
if (typeof window !== 'undefined') {
  for (const [proto, names] of [
    [CanvasPattern.prototype, ['setTransform']],
    [CanvasGradient.prototype, ['addColorStop']],
    [CanvasRenderingContext2D.prototype, ['createLinearGradient', 'createRadialGradient', 'createConicGradient']],
    [Path2D.prototype, ['addPath', 'closePath', 'moveTo', 'lineTo', 'bezierCurveTo', 'quadraticCurveTo', 'arc', 'arcTo', 'ellipse', 'rect', 'roundRect']],
  ] as unknown as [Record<string, unknown>, string[]][]) {
    for (const n of names) {
      const f = proto[n] as ((...a: unknown[]) => unknown) | undefined;
      if (typeof f !== 'function') continue;
      proto[n] = n.startsWith('create')
        ? function (this: object, ...a: unknown[]) { const g = f.apply(this, a) as object, p = new Print(); p.call(n, a); paths.set(g, p); return g; }
        : function (this: object, ...a: unknown[]) { const p = paths.get(this); if (p) p.call(n, a); else bump(this); return f.apply(this, a); };
    }
  }
}
/** Canvases whose pixels never change once made (a loaded picture's copy): drawn into a layer, known by identity. */
export const FROZEN_CANVASES = new WeakSet<object>();
const LAYERS = new WeakMap<object, Layer2D>();
// each path's and gradient's own print, of what it was made from and every segment or stop added after: a path or gradient
// made again the same each sub-frame (a stroke's outline, a row's shade) is the same one
const paths = new WeakMap<object, Print>();
const keyIds = new Map<PropertyKey, number>();
const f64 = new Float64Array(1), u32 = new Uint32Array(f64.buffer);

class Print {
  a = 0x811c9dc5; b = 0x2545f491; blind = false;
  reset() { this.a = 0x811c9dc5; this.b = 0x2545f491; this.blind = false; }
  word(x: number) { this.a = Math.imul(this.a ^ x, 0x01000193); this.b = Math.imul(this.b ^ x, 0x5bd1e995) ^ (this.b >>> 15); }
  value(v: unknown, depth = 0): void {
    switch (typeof v) {
      case 'number': f64[0] = v; this.word(u32[0]!); this.word(u32[1]!); return;
      case 'string': this.word(v.length + 7); for (let i = 0; i < v.length; i++) this.word(v.charCodeAt(i)); return;
      case 'boolean': this.word(v ? 3 : 2); return;
      case 'undefined': this.word(5); return;
      case 'object': {
        if (v === null) { this.word(6); return; }
        if (Array.isArray(v)) { this.word(v.length + 11); if (depth < 3) for (const x of v) this.value(x, depth + 1); else this.blind = true; return; }
        const path = paths.get(v);
        if (path) { this.blind ||= path.blind; this.word(path.a); this.word(path.b); return; }
        const layer = LAYERS.get(v);
        if (layer) { this.blind ||= layer.print.blind; this.word(layer.print.a); this.word(layer.print.b); return; }
        const stable = v instanceof Path2D || v instanceof CanvasGradient || v instanceof CanvasPattern || v instanceof HTMLImageElement || v instanceof ImageBitmap || FROZEN_CANVASES.has(v)
          || (typeof SVGImageElement !== 'undefined' && v instanceof SVGImageElement);
        if (stable) {
          let id = objIds.get(v);
          if (id === undefined) { id = nextObj++; objIds.set(v, id); }
          this.word(id); this.word(edits.get(v) ?? 0); return;
        }
        // (a plain object, a DOMMatrix or radii: its own numbers; anything else may change under its identity)
        if (Object.getPrototypeOf(v) === Object.prototype || v instanceof DOMMatrixReadOnly || v instanceof DOMPointReadOnly) {
          if (depth >= 3) { this.blind = true; return; }
          for (const k in v) { const x = (v as Record<string, unknown>)[k]; if (typeof x !== 'function') { this.value(k); this.value(x, depth + 1); } }
          return;
        }
        this.blind = true; return;
      }
      default: this.blind = true;
    }
  }
  call(k: PropertyKey, args: ArrayLike<unknown>) {
    let id = keyIds.get(k);
    if (id === undefined) { id = keyIds.size + 1; keyIds.set(k, id); }
    this.word(id); this.word(args.length);
    for (let i = 0; i < args.length; i++) this.value(args[i]);
  }
}

if (typeof window !== 'undefined') {
  const Native = Path2D;
  (globalThis as { Path2D: typeof Path2D }).Path2D = class extends Native {
    constructor(d?: Path2D | string) {
      super(d as string);
      const p = new Print();
      if (d !== undefined) p.value(d);
      paths.set(this, p);
    }
  };
}

// (the calls a glow canvas never mirrors: readers, makers, and putImageData, which would paste the picture over the glow)
const NO_MIRROR = new Set<PropertyKey>(['getImageData', 'putImageData', 'measureText', 'isPointInPath', 'isPointInStroke', 'getTransform', 'getLineDash', 'getContextAttributes', 'createLinearGradient', 'createRadialGradient', 'createConicGradient', 'createPattern', 'createImageData']);
const NO_MIRROR_SET = new Set<PropertyKey>(['globalCompositeOperation', 'filter', 'shadowBlur', 'shadowColor', 'shadowOffsetX', 'shadowOffsetY']);

/**
 * `c` with every call and setting it takes added to `print`. (A native method is called on the context itself.) While
 * `mirror()` gives a context (the layer's glow canvas once something emitted), every drawing call is replayed on it
 * erasing (destination-out): what is painted later over an emitter hides its glow, as it hides the emitter.
 */
function printed(c: CanvasRenderingContext2D, print: Print, mirror: () => CanvasRenderingContext2D | null = () => null): CanvasRenderingContext2D {
  const fns = new Map<PropertyKey, (...a: unknown[]) => unknown>();
  return new Proxy(c, {
    get(t, k) {
      const v = Reflect.get(t, k, t) as unknown;
      if (typeof v !== 'function') return v;
      let w = fns.get(k);
      if (!w || (w as { of?: unknown }).of !== v) {
        const f = v as (...a: unknown[]) => unknown;
        w = Object.assign(function (...a: unknown[]) {
          print.call(k, a);
          const m = NO_MIRROR.has(k) ? null : mirror();
          if (m) { m.globalCompositeOperation = 'destination-out'; (m[k as keyof CanvasRenderingContext2D] as (...x: unknown[]) => unknown).apply(m, a); }
          return f.apply(t, a);
        }, { of: v });
        fns.set(k, w);
      }
      return w;
    },
    set(t, k, v) {
      print.call(k, [v]);
      const m = NO_MIRROR_SET.has(k) ? null : mirror();
      if (m) Reflect.set(m, k, v);
      return Reflect.set(t, k, v, t);
    },
  });
}

/**
 * A W x H (logical, src/format.ts) Canvas2D surface uploaded as an sRGB texture (decoded to linear when sampled).
 * Draw in CSS pixels with origin top-left. Call `upload()` after drawing each frame.
 * The backing canvas is SCALE times larger (`canvas.width` = w*SCALE); the context is pre-scaled
 * (see scaleContext2D), so drawing code works in logical px at every output scale.
 */
export class Layer2D {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  /**
   * `scale`: backing px per drawing px (default SCALE; pass 1 for a deliberately low-res layer, e.g. a soft glow). `still`: the
   * layer never moves (a held plate, a ground): it is drawn once a frame, where every other layer is drawn at each sub-frame (at()).
   * `emission`: the whole layer emits at that strength (a neon sign, a lit screen): Compositor.draw writes it into the glow
   * pass as well as the frame. For a part of a layer that emits, draw it into `emissionOf(ctx)` (its glow canvas).
   */
  constructor(public w = W, public h = H, private scale = SCALE, private o: { still?: boolean; emission?: number } = {}) {
    this.emission = o.emission ?? 0;
    this.canvas = document.createElement('canvas');
    this.canvas.width = Math.round(w * scale);
    this.canvas.height = Math.round(h * scale);
    // A layer redrawn every frame is rasterised on the CPU (willReadFrequently): on Chrome's GPU canvas
    // (ANGLE on Vulkan) large glyphs drawn frame after frame next to hundreds of paths (an iso machine)
    // can come out as solid black boxes in the video, never in a still. The upload to the texture is the
    // same; a frame costs ~10% more.
    this.ctx = printed(floorStrokes(scaleContext2D(this.canvas.getContext('2d', { willReadFrequently: true })!, scale)), this.print, () => (this.glowing ? this.glowLayer!.ctx : null));
    LAYERS.set(this.canvas, this);
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;
    this.texture.flipY = true;
  }
  /**
   * Clears the layer (to `color`, or transparent) and resets all the context's state a previous frame
   * may have left (transform, clip, save stack, styles, line, text, shadow, filter, compositing): every
   * frame draws from the same blank state, whatever the frame before it did.
   */
  clear(color?: string) {
    this.ensure();
    const c = this.ctx;
    if (typeof c.reset === 'function') c.reset();
    else {
      c.globalAlpha = 1;
      c.globalCompositeOperation = 'source-over';
      c.filter = 'none';
      c.shadowBlur = 0;
      c.shadowColor = 'rgba(0,0,0,0)';
      c.shadowOffsetX = 0;
      c.shadowOffsetY = 0;
      c.textAlign = 'left';
      c.textBaseline = 'alphabetic';
      c.direction = 'ltr';
      c.letterSpacing = '0px';
      c.fillStyle = '#000';
      c.strokeStyle = '#000';
      c.lineWidth = 1;
      c.lineCap = 'butt';
      c.lineJoin = 'miter';
      c.setLineDash([]);
      c.lineDashOffset = 0;
    }
    // (reset() leaves the identity: the patched setTransform puts the backing scale back)
    c.setTransform(1, 0, 0, 1, 0, 0);
    // (the print starts at the cleared canvas: a fill with `color` is its first call)
    this.print.reset();
    if (this.glowing) { this.glowLayer!.clear(); this.glowing = false; }
    if (color) { c.fillStyle = color; c.fillRect(0, 0, this.w, this.h); }
    else c.clearRect(0, 0, this.w, this.h);
  }
  /** What this drawing is: every call and setting its context took since its clear(). */
  readonly print = new Print();
  /** The whole layer's emission strength (0: none); see the constructor. */
  emission: number;
  private glowLayer: Layer2D | null = null;
  /** Whether the glow canvas holds a drawing since the last clear(). */
  glowing = false;
  /** The layer's glow canvas, the same size: what is drawn into it lights the glow pass only (emissionOf marks it drawn). */
  get glow(): Layer2D { return (this.glowLayer ??= new Layer2D(this.w, this.h, this.scale)); }
  // (the print of the drawing on the texture: NaN when none, or the drawing's print was unknown)
  private sent: [number, number] = [NaN, NaN];
  /** Puts the drawing on the texture, unless the texture holds this same drawing already (one print). */
  upload() {
    this.ensure();
    const p = this.print;
    if (!p.blind && p.a === this.sent[0] && p.b === this.sent[1]) return this.texture;
    this.sent = p.blind ? [NaN, NaN] : [p.a, p.b];
    this.texture.needsUpdate = true;
    return this.texture;
  }
  private drawnFor: unknown = undefined;
  /**
   * The time to draw this layer at on this motion-blur sub-frame, f.t held to the nearest of 12 even points of the frame's
   * shutter (the adaptive sampler's second set exactly: 36 sub-frames share them three each): the layer is drawn and uploaded
   * up to 12 times a frame, and the export averages the drawings into a streak, as it blurs GL, so a mover drawn on a layer
   * never strobes. Draw everything at it, and key stale() with it. A frame drawn at one sample (the preview, a draft) draws
   * at f.t. A layer made `{ still: true }` is drawn once a frame, at the frame's own time.
   *   const tb = this.layer.at(f);
   *   if (this.layer.stale(tb)) { this.layer.clear(); ...draw at tb...; this.layer.upload(); }
   *   comp.draw(renderer, this.layer.texture, out);
   * Each draw and upload costs about 9 ms at 1080x1920: a layer that never moves is `still`.
   */
  at(f: { t: number }) {
    return this.o.still ? Math.round(f.t * FPS) / FPS : this.subframe(f.t);
  }
  /**
   * True when the layer must be drawn again for `key` (at()'s time). The sub-frames that share a time then share one drawing
   * and one upload, the slowest step of a frame (a 1080x1920 upload costs several ms). Type stays crisp.
   */
  stale(key: unknown) {
    if (key === this.drawnFor) return false;
    this.ensure();
    this.drawnFor = key;
    return true;
  }
  /**
   * The frame's own time on a motion-blurred export (f.t elsewhere): the time to put a camera the whole layer is drawn
   * through at (cam.apply), the compositor carrying it on through the sub-frames (cam.smear(f.t, held)). The drawing then
   * changes only where something on it moves, and a drawing the same at two sub-frames is uploaded once (upload()).
   */
  held(f: { t: number }) {
    return SUBFRAME.k < 0 || !Number.isFinite(SUBFRAME.t) ? f.t : SUBFRAME.t;
  }
  /** f.t held to the nearest of at()'s 12 points of the shutter; t itself outside a motion-blurred export. */
  subframe(t: number) {
    const w = SUBFRAME.shutter / FPS;
    if (SUBFRAME.k < 0 || !Number.isFinite(SUBFRAME.t) || !(w > 0)) return t;
    const i = Math.min(11, Math.max(0, Math.floor(((t - SUBFRAME.t) / w + 0.5) * 12)));
    return SUBFRAME.t + ((i + 0.5) / 12 - 0.5) * w;
  }
  /**
   * Lets go of the layer's GPU texture (uploaded again from the canvas when it is next drawn with) and,
   * for a layer redrawn through stale(), of its canvas too (resized to 0, back at the next stale() or
   * clear(), which then reports it stale). A layer drawn once, outside stale(), keeps its canvas.
   */
  release() {
    this.texture.dispose();
    this.glowLayer?.release();
    if (this.drawnFor === undefined) return;
    this.canvas.width = 0;
    this.canvas.height = 0;
    this.drawnFor = undefined;
  }
  [GPU_RELEASE]() { this.release(); }
  /** The canvas at its size again after release() (a resize resets the context: the backing scale goes back on). */
  private ensure() {
    const w = Math.round(this.w * this.scale), h = Math.round(this.h * this.scale);
    if (this.canvas.width === w && this.canvas.height === h) return;
    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    // (a resized canvas is blank: whatever was drawn and sent before is gone)
    this.print.reset();
    this.sent = [NaN, NaN];
  }
}

/**
 * The glow canvas of the layer `c` draws into, set to `c`'s transform and alpha: draw what emits there (a neon line, a
 * lamp, a lit edge) right after its drawing in `c`. Whatever `c` paints afterwards erases the glow under it (an emitter
 * behind a figure glows only where it shows). null when `c` is not a Layer2D's (a work canvas cannot emit).
 */
export function emissionOf(c: CanvasRenderingContext2D): CanvasRenderingContext2D | null {
  const lay = LAYERS.get(c.canvas);
  if (!lay) return null;
  const g = lay.glow;
  if (!lay.glowing) { g.clear(); lay.glowing = true; }
  g.ctx.setTransform(c.getTransform());
  g.ctx.globalAlpha = c.globalAlpha;
  // (the mirror leaves it erasing: an emitter draws over; draw it after its picture in `c`, which would erase it)
  g.ctx.globalCompositeOperation = 'source-over';
  return g.ctx;
}

export function clearRT(renderer: THREE.WebGLRenderer, rt: THREE.WebGLRenderTarget | null, rgb: [number, number, number] = [0, 0, 0], a = 1) {
  if (rt && rt === GROUND.none) { rgb = [0, 0, 0]; a = 0; }
  const prev = renderer.getClearColor(new THREE.Color()).clone();
  const prevA = renderer.getClearAlpha();
  renderer.setRenderTarget(rt);
  renderer.setClearColor(new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2], THREE.LinearSRGBColorSpace), a);
  renderer.clear(true, true, true);
  renderer.setClearColor(prev, prevA);
}
