// A 3D set for a concept that is a world the camera moves through (ENGINE.md, section 9): a perspective
// camera, fog, P(doom)'s hairline LineBatch, and the planes that bring the real material in, rendered
// straight into the HDR frame after a background pass; and the World that lights the solid objects in it.
//   MediaPlane  a photo, page capture or footage frame on a plane in the set (a screen in the dark, a
//               card, a print on a wall), graded like the rest of the film; `glow` > 1 makes a screen
//               emit (it then blooms like a real screen in a dark room).
//   TextPlane   type set INTO the world (a word on a wall, a figure on a rack), drawn once into a
//               texture: as many as you like, nothing is uploaded per frame.
//   World       lights, environment, soft shadows and materials. `light: 'lowpoly'` is the low-poly set
//               (gold-lowpoly-3d-sitcom): one warm key from upper left through a spot's cone,
//               one cool screen fill, ambient near 0, flat-shaded matte facets (mats.facet), glossy eyes
//               (mats.eye), contact shadows (w.contact) and a dark room, so half the frame or more sits in
//               shadow; render it through a Cutaway (cutaway.ts) for its depth of field.
//
//   const st = new Stage({ fov: 32, fog: [6, 40, LIN.ink] });
//   const w = new World(st, { light: 'lowpoly' }); w.aim([0, 0.5, 0], [-2.4, 3.2, 1.6]); w.screen([0.6, 0.6, 0.9], [0, 0.5, 0], 0.9, 0.55);
//   const screen = new MediaPlane(page, { width: 0.9, glow: 1.3 }); st.scene.add(screen.mesh);
//   const word = new TextPlane('SOLD OUT', F.grotesk(112, 900), { height: 0.8, color: LIN.bone }); st.scene.add(word.mesh);
//   render(f, out) { bg.render(r, out); screen.set(clip.at(f.lt)); st.look([0, 1.6, 9 - 3 * f.p], [0, 1.4, 0]); st.lines.clear(); /* hairlines */ st.render(r, out); }
import * as THREE from 'three';
import { W, H, PW, PH, SCALE, SUBFRAME, STAGED, subpixel, makeRT, FSPass, clearRT, passFrame, passTarget, type PassName } from './gl';
import { GLSL_COMMON } from './glsl/common';
import { LineBatch } from './lines';
import { GRADE_GLSL, markDrawn, type Grade, type Media } from './media';
import { font } from './type';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { envTexture, envSource, type EnvSpec } from './env';
import { WebGLPathTracer } from './vendor/three-gpu-pathtracer/index.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { LIN } from './palette';
import { screenCap, MAX_SIDE } from './words';
import type { Shots } from './shots';
import { shadowDir, shotLightStamp } from './graphics/shadow';
import { mulberry32, hexToLinear, clamp } from './util';

type RGB = [number, number, number];

const VERT = /* glsl */ `
precision highp float;
in vec3 position; in vec2 uv;
uniform mat4 modelViewMatrix, projectionMatrix;
out vec2 vUv; out float vDepth;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

// Fog the shaders apply themselves (a RawShaderMaterial gets none from three): toward the stage's fog
// colour between near and far, so planes sink into the same depth as the hairlines.
const FOG_GLSL = /* glsl */ `
uniform vec3 fogColor; uniform float fogNear, fogFar;
vec3 fogged(vec3 c, float depth) { return fogFar > fogNear ? mix(c, fogColor, smoothstep(fogNear, fogFar, depth)) : c; }`;

const fogUniforms = () => ({ fogColor: { value: new THREE.Vector3() }, fogNear: { value: 0 }, fogFar: { value: 0 } });

/** A 3D set: camera, fog, meshes, and a hairline batch for wireframes and diagrams in space. */
export class Stage {
  scene = new THREE.Scene();
  cam: THREE.PerspectiveCamera;
  /** P(doom)'s GPU hairlines in world space, depth-tested, additive (values > 1 glow). */
  lines: LineBatch;
  fog: { color: RGB; near: number; far: number } | null;
  /** The lit world in this set (World, below), if one was made: it sets the renderer up before each draw. */
  world: World | null = null;
  /** Screen px the camera's aim stands above the frame's middle (aimAt). */
  private lift = 0;
  /** Screen px the optical axis stands off the frame's middle, [x, y] (axisAt: footage framed off-centre). */
  private axis: [number, number] = [0, 0];

  constructor(o: { fov?: number; fog?: [number, number, RGB?]; lines?: number } = {}) {
    this.cam = new THREE.PerspectiveCamera(o.fov ?? 35, W / H, 0.05, 2000);
    this.fog = o.fog ? { near: o.fog[0], far: o.fog[1], color: o.fog[2] ?? [0, 0, 0] } : null;
    this.lines = new LineBatch(o.lines ?? 20000, { screen2D: false, blend: 'add', depthTest: true });
  }

  /** Frees the hairline batch (the scene's own meshes are freed by their owners: a World, the props, the planes). */
  dispose() { this.lines.dispose(); }

  /**
   * Puts what the camera looks at on screen row `y` instead of the frame's middle (a hero framed in its room over the
   * caption band): the view window shifted, so the lens stays square-on and every projection agrees.
   */
  aimAt(y: number) {
    this.lift = H / 2 - y;
    this.offset(0, 0);
  }

  /**
   * Puts the camera's optical axis on screen px (x, y) instead of the frame's middle: footage a View crops off-centre keeps
   * its principal point where the picture's own is (solvedCamera), so a set standing in it stays on its ground.
   */
  axisAt(x: number, y: number) {
    this.axis = [x - W / 2, y - H / 2];
    this.offset(0, 0);
  }

  private offset(jx: number, jy: number) {
    const ox = jx - (this.axis[0] * PW) / W, oy = jy + (this.lift * PH) / H - (this.axis[1] * PH) / H;
    if (ox || oy) this.cam.setViewOffset(PW, PH, ox, oy, PW, PH);
    else this.cam.clearViewOffset();
  }

  /** Puts the camera at `pos` looking at `target` (world units), rolled by `roll` radians. */
  look(pos: RGB, target: RGB, roll = 0) {
    this.cam.position.set(...pos);
    this.cam.up.set(Math.sin(roll), Math.cos(roll), 0);
    this.cam.lookAt(...target);
    this.cam.updateMatrixWorld();
  }

  /** Draws the set over what `out` holds (draw a background first): planes, then hairlines; `trace` path-traces it (Tracer, the hero tier). */
  render(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, o: { trace?: Tracer } = {}) {
    STAGED.drew = true;
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.RawShaderMaterial | undefined;
      if (m?.uniforms?.fogColor) {
        (m.uniforms.fogColor.value as THREE.Vector3).set(...(this.fog?.color ?? [0, 0, 0]));
        m.uniforms.fogNear!.value = this.fog?.near ?? 0;
        m.uniforms.fogFar!.value = this.fog?.far ?? 0;
      }
    });
    // the hairlines sink into the same fog (additive lines fade out toward the fog's depth)
    this.lines.fog = this.fog ? [this.fog.near, this.fog.far] : null;
    // three's linear fog, for lit objects (a device, a desk) and any material that takes scene fog: one
    // object, updated (a new one each render recompiles every lit material's program)
    if (this.fog) {
      const fog = (this.scene.fog as THREE.Fog | null) ?? (this.scene.fog = new THREE.Fog(0x000000));
      fog.color.setRGB(...this.fog.color, THREE.LinearSRGBColorSpace);
      fog.near = this.fog.near;
      fog.far = this.fog.far;
    } else this.scene.fog = null;
    this.world?.prepare(renderer);
    renderer.setRenderTarget(out);
    renderer.clearDepth();
    this.cam.updateMatrixWorld();
    // each sub-frame sees the set a sub-pixel apart: their average anti-aliases every mesh edge
    const [jx, jy] = subpixel(SUBFRAME.k);
    if (jx || jy) this.offset(jx, jy);
    const sorted = sortSet(this.scene);
    if (o.trace) o.trace.render(renderer, out, this.cam);
    else if (this.world?.ao && sorted.litOpaque.length) {
      // the opaque lit surfaces first, their occlusion multiplied in, then the rest over them (a screen, type or glass
      // in front of a wall is never darkened by the wall's AO)
      const opaque = new Set(sorted.litOpaque);
      for (const m of sorted.all) m.visible = opaque.has(m);
      renderer.render(this.scene, this.cam);
      // (the shadow map drawn with the casters stays for the rest: a redraw with them hidden would empty it)
      const sm = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      this.world.occlude(renderer, out);
      for (const m of sorted.all) m.visible = !opaque.has(m);
      renderer.setRenderTarget(out);
      renderer.render(this.scene, this.cam);
      renderer.shadowMap.autoUpdate = sm;
      for (const m of sorted.all) m.visible = true;
    } else renderer.render(this.scene, this.cam);
    if (!o.trace) this.world?.shadeFeet(renderer, out, sorted);
    if (this.lines.count) this.lines.render(renderer, out, this.cam);
    if (passFrame()) this.writePasses(renderer, sorted);
    if (jx || jy) this.offset(0, 0);
    this.world?.settle();
  }

  /** Passes beyond lit and glow a scene asks for: 'id' (a product graded apart), 'normal' (normal + depth). */
  passes: PassName[] = [];

  /**
   * The frame's passes from this set (gl.ts PASSES): `lit` where its lit surfaces show (the tone curve's mask), `glow`
   * its emissive light, and the passes in `passes`. Each is the set drawn again with one material standing in for all,
   * depth-tested against the whole set (a screen in front of a lit wall hides the wall there), added in.
   */
  private writePasses(renderer: THREE.WebGLRenderer, set: SetSort) {
    const lit = [...set.litOpaque, ...set.litClear];
    if (!lit.length && !this.passes.length) return;
    const sm = renderer.shadowMap.autoUpdate, bg = this.scene.background, fog = this.scene.fog;
    renderer.shadowMap.autoUpdate = false;
    this.scene.background = null; this.scene.fog = null;
    const draw = (name: PassName, mat: THREE.Material, who: THREE.Mesh[]) => {
      const rt = passTarget(name), on = new Set(who);
      renderer.setRenderTarget(rt);
      renderer.clearDepth();
      // (the whole set writes depth only, then `who` draws its pass colour over it, added to the sub-frames before)
      this.scene.overrideMaterial = DEPTH_ONLY;
      renderer.render(this.scene, this.cam);
      for (const m of set.all) m.visible = on.has(m);
      this.scene.overrideMaterial = mat;
      renderer.render(this.scene, this.cam);
      for (const m of set.all) m.visible = true;
      this.scene.overrideMaterial = null;
    };
    if (lit.length) draw('lit', PASS_LIT, lit);
    const glowing = lit.filter((m) => emissiveOf(m) > 0);
    if (glowing.length) draw('glow', PASS_GLOW, glowing);
    if (this.passes.includes('id')) draw('id', PASS_ID, set.all);
    if (this.passes.includes('normal')) { PASS_NORMAL.uniforms.far!.value = this.cam.far; draw('normal', PASS_NORMAL, set.all); }
    renderer.shadowMap.autoUpdate = sm;
    this.scene.background = bg; this.scene.fog = fog;
  }
}

type SetSort = { all: THREE.Mesh[]; litOpaque: THREE.Mesh[]; litClear: THREE.Mesh[] };
/** A lit (scene-referred) material: what the tone curve and AO are for (a raw plane's photo or type is display-referred). */
const isLit = (m: THREE.Material | undefined): m is THREE.MeshStandardMaterial =>
  !!m && !!((m as THREE.MeshStandardMaterial).isMeshStandardMaterial || (m as THREE.MeshLambertMaterial).isMeshLambertMaterial || (m as THREE.MeshPhongMaterial).isMeshPhongMaterial || (m as THREE.MeshToonMaterial).isMeshToonMaterial);
const firstMat = (m: THREE.Mesh) => (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material | undefined;
function sortSet(scene: THREE.Scene): SetSort {
  const all: THREE.Mesh[] = [], litOpaque: THREE.Mesh[] = [], litClear: THREE.Mesh[] = [];
  scene.traverseVisible((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    all.push(m);
    const mat = firstMat(m);
    if (isLit(mat)) (mat.transparent ? litClear : litOpaque).push(m);
  });
  return { all, litOpaque, litClear };
}
const emissiveOf = (m: THREE.Mesh) => { const mat = firstMat(m) as THREE.MeshStandardMaterial; return mat.emissive ? Math.max(mat.emissive.r, mat.emissive.g, mat.emissive.b) * (mat.emissiveIntensity ?? 1) : 0; };

const PASS_VERT = `varying vec3 vN; varying float vZ;
void main() {
  vec4 p = vec4(position, 1.0); vec3 n = normal;
#ifdef USE_INSTANCING
  p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
#endif
  vec4 mv = modelViewMatrix * p; vN = normalize(normalMatrix * n); vZ = -mv.z; gl_Position = projectionMatrix * mv;
}`;
const passMat = (frag: string, uniforms: Record<string, THREE.IUniform> = {}) => {
  const m = new THREE.ShaderMaterial({ uniforms, vertexShader: PASS_VERT, fragmentShader: frag, side: THREE.DoubleSide, blending: THREE.CustomBlending, depthFunc: THREE.LessEqualDepth, depthWrite: false });
  m.blendEquation = THREE.AddEquation; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneFactor; m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneFactor;
  return m;
};
const DEPTH_ONLY = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
const PASS_LIT = passMat('void main() { gl_FragColor = vec4(1.0); }');
/** The emissive light of whatever is drawn (its colour times intensity, set per object before it draws). */
const PASS_GLOW = passMat('uniform vec3 e; void main() { gl_FragColor = vec4(e, 1.0); }', { e: { value: new THREE.Vector3() } });
const PASS_ID = passMat('uniform vec3 id; void main() { gl_FragColor = vec4(id, 1.0); }', { id: { value: new THREE.Vector3() } });
const PASS_NORMAL = passMat('uniform float far; varying vec3 vN; varying float vZ; void main() { gl_FragColor = vec4(normalize(vN) * 0.5 + 0.5, vZ / far); }', { far: { value: 2000 } });
// (one material stands in for every object: its colour is set per object as three draws it)
PASS_GLOW.onBeforeRender = (_r, _s, _c, _g, o) => {
  const src = firstMat(o as THREE.Mesh) as THREE.MeshStandardMaterial, k = src.emissiveIntensity ?? 1;
  (PASS_GLOW.uniforms.e!.value as THREE.Vector3).set(src.emissive.r * k, src.emissive.g * k, src.emissive.b * k);
  PASS_GLOW.uniformsNeedUpdate = true;
};
PASS_ID.onBeforeRender = (_r, _s, _c, _g, o) => {
  (PASS_ID.uniforms.id!.value as THREE.Vector3).set(...idColour(o.id));
  PASS_ID.uniformsNeedUpdate = true;
};
/** An object's id colour in the id pass (one sub-frame's worth: divide the pass by PASSES.subs): three bytes of its id (r + 256 g + 65536 b). */
export const idColour = (id: number): RGB => [(id & 255) / 255, ((id >> 8) & 255) / 255, ((id >> 16) & 255) / 255];

const PLANE_FRAG = /* glsl */ `
precision highp float;
${GLSL_COMMON}
${GRADE_GLSL}
${FOG_GLSL}
uniform sampler2D tex;
uniform vec4 crop;            // source region in uv (x0, y0, x1, y1), y up
uniform float exposure, contrast, lift, saturation, tintAmt, glow, opacity, radius, aspect;
uniform vec3 tint;
in vec2 vUv; in float vDepth;
out vec4 fragColor;
void main() {
  vec2 uv = mix(crop.xy, crop.zw, vUv);
  vec4 c = texture(tex, uv);
  c.rgb = toLinear(c.rgb / max(c.a, 1e-4)); // premultiplied sRGB bytes (media.ts)
  vec3 col = gradeCol(c.rgb, exposure, contrast, lift, saturation, tint, tintAmt) * glow;
  // rounded corners in plane units (radius as a fraction of the shorter side)
  vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
  vec2 h = vec2(aspect, 1.0) * 0.5;
  float r = radius * min(aspect, 1.0);
  vec2 d = abs(p) - (h - r);
  float sd = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;
  float a = c.a * opacity * (1.0 - smoothstep(-max(fwidth(sd), 1e-5), max(fwidth(sd), 1e-5), sd));
  if (a <= 0.001) discard;
  fragColor = vec4(fogged(col, vDepth) * a, a);
}`;

function premultMaterial(frag: string, uniforms: Record<string, THREE.IUniform>, doubleSided = true) {
  const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: frag, uniforms, transparent: true, depthWrite: true, depthTest: true, side: doubleSided ? THREE.DoubleSide : THREE.FrontSide, blending: THREE.CustomBlending });
  m.blendEquation = THREE.AddEquation;
  m.blendSrc = THREE.OneFactor;
  m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.blendSrcAlpha = THREE.OneFactor;
  m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  return m;
}

export interface PlaneOpts {
  /** World width; the height follows the (cropped) source's aspect unless given. */
  width?: number;
  height?: number;
  /** Source region in source px [x, y, w, h] (top-left origin): put exactly the line or face that matters on the plane. */
  crop?: [number, number, number, number];
  grade?: Grade;
  /** Light the plane gives off (1 = as graded; 1.2-2 = a lit screen that blooms in the dark). */
  glow?: number;
  opacity?: number;
  /** Rounded corners, as a fraction of the shorter side. */
  radius?: number;
}

/** Real material on a plane in the set: a screen, a card, a print. Call set() with each footage frame. */
export class MediaPlane {
  mesh: THREE.Mesh;
  mat: THREE.RawShaderMaterial;
  width: number;
  height: number;
  private m: Media;
  private crop?: [number, number, number, number];

  constructor(m: Media, o: PlaneOpts = {}) {
    this.m = m;
    this.crop = o.crop;
    const cw = o.crop?.[2] ?? m.w, ch = o.crop?.[3] ?? m.h;
    this.width = o.width ?? 1;
    this.height = o.height ?? (this.width * ch) / cw;
    this.mat = premultMaterial(PLANE_FRAG, {
      tex: { value: m.tex }, crop: { value: new THREE.Vector4() }, exposure: { value: 1 }, contrast: { value: 1 }, lift: { value: 0 }, saturation: { value: 1 },
      tint: { value: new THREE.Vector3(1, 1, 1) }, tintAmt: { value: 0 }, glow: { value: 1 }, opacity: { value: 1 }, radius: { value: 0 }, aspect: { value: this.width / this.height },
      ...fogUniforms(),
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(this.width, this.height), this.mat);
    this.mesh.frustumCulled = false;
    this.setCrop();
    this.update(o);
  }

  private setCrop() {
    const [x, y, w, h] = this.fitCrop(this.crop ?? [0, 0, this.m.w, this.m.h]);
    // the bitmap is decoded flipped (media.ts): v runs up from the source's bottom edge
    (this.mat.uniforms.crop!.value as THREE.Vector4).set(x / this.m.w, 1 - (y + h) / this.m.h, (x + w) / this.m.w, 1 - y / this.m.h);
  }

  /**
   * A crop of another aspect than the plane would stretch: it grows around its centre to the plane's
   * aspect (covering, like a camera framing the region), clamped to the source.
   */
  private fitCrop([x, y, w, h]: [number, number, number, number]): [number, number, number, number] {
    const aspect = this.width / this.height;
    let cw = w, ch = h;
    if (cw / ch < aspect) cw = ch * aspect; else ch = cw / aspect;
    cw = Math.min(cw, this.m.w); ch = Math.min(ch, this.m.h);
    const cx = Math.min(Math.max(x + w / 2, cw / 2), this.m.w - cw / 2);
    const cy = Math.min(Math.max(y + h / 2, ch / 2), this.m.h - ch / 2);
    return [cx - cw / 2, cy - ch / 2, cw, ch];
  }

  /** A new frame of the same source (footage), or another source of the same aspect. */
  set(m: Media) {
    this.m = m;
    this.mat.uniforms.tex!.value = m.tex;
    this.setCrop();
  }

  /** Changes grade, glow, opacity, corners or the crop (a push into a region of a page). */
  update(o: PlaneOpts = {}) {
    markDrawn(this.m);
    const u = this.mat.uniforms, g = o.grade;
    if (o.crop) { this.crop = o.crop; this.setCrop(); }
    if (g) {
      u.exposure!.value = g.exposure ?? 1; u.contrast!.value = g.contrast ?? 1; u.lift!.value = g.lift ?? 0; u.saturation!.value = g.sat ?? 1;
      (u.tint!.value as THREE.Vector3).set(...(g.tint ?? [1, 1, 1])); u.tintAmt!.value = g.tintAmt ?? 0;
    }
    if (o.glow !== undefined) u.glow!.value = o.glow;
    if (o.opacity !== undefined) {
      u.opacity!.value = o.opacity;
      // a plane fading out must not hide what is behind it in the depth buffer
      this.mat.depthWrite = o.opacity >= 0.999;
    }
    if (o.radius !== undefined) u.radius!.value = o.radius;
  }

  /** Frees the plane's geometry and material (not the media: its owner frees that). */
  dispose() { this.mesh.geometry.dispose(); this.mat.dispose(); }
}

const TEXT_FRAG = /* glsl */ `
precision highp float;
${GLSL_COMMON}
${FOG_GLSL}
uniform sampler2D tex; uniform vec3 color; uniform float opacity;
in vec2 vUv; in float vDepth;
out vec4 fragColor;
void main() {
  float a = texture(tex, vUv).r * opacity;
  if (a <= 0.002) discard;
  fragColor = vec4(fogged(color, vDepth) * a, a);
}`;

/**
 * Type set in the world: the text drawn once into a texture (white on black, used as coverage) on a
 * plane `height` world units tall (the cap height), coloured by `color` (linear; > 1 glows).
 */
export class TextPlane {
  mesh: THREE.Mesh;
  mat: THREE.RawShaderMaterial;
  /** World size of the plane. */
  w: number;
  h: number;
  /** The cap height in texture px (fit() sizes it for the camera's path). */
  texCap: number;
  private px: number;

  constructor(public text: string, private family: string, private o: { height?: number; color?: RGB; opacity?: number; px?: number; tracking?: number; align?: 'left' | 'center' | 'right' } = {}) {
    this.px = (o.px ?? 200) * SCALE;
    const r = this.paint(this.px);
    this.texCap = r.cap;
    const k = (o.height ?? 1) / r.cap; // world units per texture px: the cap height is `height`
    this.w = r.cw * k;
    this.h = r.ch * k;
    this.mat = premultMaterial(TEXT_FRAG, { tex: { value: r.tex }, color: { value: new THREE.Vector3(...(o.color ?? [1, 1, 1])) }, opacity: { value: o.opacity ?? 1 }, ...fogUniforms() });
    this.mat.depthWrite = false;
    const geo = new THREE.PlaneGeometry(this.w, this.h);
    // the plane's origin is the text's baseline at its left / centre / right (the canvas top maps to
    // the plane's top, so the baseline sits pad + ascent below it)
    const ax = o.align === 'center' ? 0 : o.align === 'right' ? -this.w / 2 : this.w / 2;
    geo.translate(ax, (r.pad + r.asc) * k - this.h / 2, 0);
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
  }

  /** The text drawn white on black at `px` into a mipmapped texture. */
  private paint(px: number) {
    const o = this.o, cv = document.createElement('canvas');
    const c = cv.getContext('2d')!;
    c.font = font(this.family, px);
    c.letterSpacing = `${(o.tracking ?? 0) * px}px`;
    const m = c.measureText(this.text);
    const cap = c.measureText('H').actualBoundingBoxAscent;
    const asc = Math.max(m.actualBoundingBoxAscent, cap), desc = Math.max(0, m.actualBoundingBoxDescent);
    const pad = Math.ceil(px * 0.06);
    const left = -m.actualBoundingBoxLeft;
    cv.width = Math.max(2, Math.ceil(m.actualBoundingBoxRight - left + pad * 2));
    cv.height = Math.max(2, Math.ceil(asc + desc + pad * 2));
    const c2 = cv.getContext('2d')!;
    c2.fillStyle = '#000';
    c2.fillRect(0, 0, cv.width, cv.height);
    c2.font = font(this.family, px);
    c2.letterSpacing = `${(o.tracking ?? 0) * px}px`;
    c2.fillStyle = '#fff';
    c2.textBaseline = 'alphabetic';
    c2.fillText(this.text, pad - left, pad + asc);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.NoColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.anisotropy = 8;
    return { tex, cap, pad, asc, cw: cv.width, ch: cv.height };
  }

  /**
   * Sizes the texture for the camera's path (as WordPlane.fit): drawn again at the largest size the plane shows
   * over [from, to] on `shots` (a sixth more for the mip filter) when that is more than it holds, at most MAX_SIDE px a side.
   * Call after placing the mesh. Returns the texture's cap height (px).
   */
  fit(shots: Shots, from: number, to: number): number {
    const need = screenCap(shots, this.mesh, this.o.height ?? 1, from, to) * 1.15;
    if (need <= this.texCap) return this.texCap;
    const u = this.mat.uniforms.tex!, img = (u.value as THREE.CanvasTexture).image as HTMLCanvasElement;
    this.px *= Math.min(need, MAX_SIDE / (Math.max(img.width, img.height) / this.texCap)) / this.texCap;
    const r = this.paint(this.px);
    (u.value as THREE.Texture).dispose();
    u.value = r.tex; this.texCap = r.cap;
    return this.texCap;
  }

  set color(c: RGB) { (this.mat.uniforms.color!.value as THREE.Vector3).set(...c); }
  set opacity(a: number) { this.mat.uniforms.opacity!.value = a; }

  /** Frees its texture, geometry and material: make TextPlanes in init(), or dispose the ones you replace. */
  dispose() {
    (this.mat.uniforms.tex!.value as THREE.Texture).dispose();
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}

// ---------------------------------------------------------------- the lit world
// Light for the solid objects a Stage holds: a screen's device, a character, a machine opened up. Lights,
// environment and soft shadows for real materials; a set of grey primitives under studio light is banned.
//
//   const w = new World(st, { light: 'lowpoly' });        // warm key, cool screen fill, soft shadows
//   const phone = new Phone(w, page);                     // a photoreal device with the real material (props.ts)
//   dispose(): w.dispose();                               // its lights, textures, floor, walls, materials
//
// Materials (w.mats.*) take linear palette colours (LIN.<role>) and are cached per World for disposal.
// Light is calibrated for the engine's HDR frame: a lit bone surface peaks near 0.8 (crisp, under the
// bloom threshold); only emissive accents (mats.glow) and screens pass it and bloom.

/**
 * Light rigs. lowpoly: the low-poly set (one warm spot key from upper left, a cool screen fill, ambient
 * near 0: half the frame in shadow); night: one warm key in the dark; studio: even and soft; day: bright
 * and cool; paper: a light frame.
 */
export type LightRig = 'lowpoly' | 'night' | 'studio' | 'day' | 'paper';

const RIGS: Record<LightRig, { key: number; fill: number; rim: number; env: number; amb: number; keyPos: RGB }> = {
  lowpoly: { key: 3.2, fill: 0, rim: 0.35, env: 0.02, amb: 0.05, keyPos: [-2.6, 3.6, 1.8] },
  night: { key: 2.2, fill: 0.3, rim: 1.6, env: 0.12, amb: 0.03, keyPos: [2.5, 5, 3.5] },
  studio: { key: 1.8, fill: 0.6, rim: 1.1, env: 0.3, amb: 0.06, keyPos: [3, 5, 4] },
  day: { key: 2.0, fill: 0.7, rim: 0.6, env: 0.5, amb: 0.1, keyPos: [-3, 6, 4] },
  paper: { key: 1.4, fill: 0.8, rim: 0.3, env: 0.6, amb: 0.15, keyPos: [2, 6, 5] },
};

/** The low-poly set's colours (gold-lowpoly-3d-sitcom): a warm amber key, a cool screen glow, navy shadows. */
export const LOWPOLY = { key: hexToLinear('#FFB070'), fill: hexToLinear('#6070FF'), shadow: hexToLinear('#151826'), rough: 0.85 } as const;

/** Multiplies the denoised AO into the frame (only where the set drew: elsewhere GTAO reads 1). */
const AO_MUL = new FSPass(/* glsl */ `
uniform sampler2D tAo; uniform float k;
void main() { fragColor = vec4(mix(vec3(1.0), vec3(texture(tAo, vUv).r), k), 1.0); }`, { tAo: { value: null }, k: { value: 1 } }, { blending: THREE.CustomBlending, transparent: true });
AO_MUL.mat.blendSrc = THREE.DstColorFactor; AO_MUL.mat.blendDst = THREE.ZeroFactor;
AO_MUL.mat.blendSrcAlpha = THREE.ZeroFactor; AO_MUL.mat.blendDstAlpha = THREE.OneFactor;

const CONTACT_PX = 256;
/** Height to dark for the contact shadow, seen from below: the lower a surface, the darker (instanced meshes too; the floor itself, within 1% of the height, is no caster). */
/** How far under the floor (a share of the contact's height) a thing's base still touches it. */
const CONTACT_SINK = 0.25;
/** The sine of the view's angle to the floor under which a contact shadow is stretched toward the camera (about 15 degrees), and the most it stretches. */
const CONTACT_GRAZE = 0.26, CONTACT_STRETCH = 16;
/** How dark the ground's occlusion makes a thing's foot, as a share of its contact shadow's strength, and how high it reaches (a share of the contact's radius, at most its height): a band at the foot, never the thing's lower half. */
const FOOT_K = 0.7, FOOT_H = 0.25;
const CONTACT_DEPTH = () => new THREE.ShaderMaterial({
  uniforms: { floorY: { value: 0 }, height: { value: 1 } },
  vertexShader: `varying float vH; void main() { vec4 p = vec4(position, 1.0);
#ifdef USE_INSTANCING
  p = instanceMatrix * p;
#endif
  vec4 wp = modelMatrix * p; vH = wp.y; gl_Position = projectionMatrix * viewMatrix * wp; }`,
  // (a base a hair under the floor, a bevel or a letter rising through it, touches it; anything deeper is not there.
  // Front faces only: a thing's own base, facing down at the camera below, counts; a floor plane, facing up, is culled)
  fragmentShader: 'uniform float floorY, height; varying float vH; void main() { if (vH < floorY - height * CONTACT_SINK) discard; float a = clamp(1.0 - (vH - floorY) / height, 0.0, 1.0); gl_FragColor = vec4(a * a, 0.0, 0.0, 1.0); }',
  defines: { CONTACT_SINK: CONTACT_SINK.toFixed(2) },
  side: THREE.FrontSide,
});
/** The ground's occlusion on what stands on it (Contact.shade): each lit surface over the contact darkened by its height above the floor, multiplied into the frame where it shows. */
const FOOT = () => {
  const m = new THREE.ShaderMaterial({
    uniforms: { floorY: { value: 0 }, height: { value: 1 }, k: { value: 0.5 }, centre: { value: new THREE.Vector2() }, r: { value: 1 } },
    vertexShader: `varying vec3 vW; void main() { vec4 p = vec4(position, 1.0);
#ifdef USE_INSTANCING
  p = instanceMatrix * p;
#endif
  vW = (modelMatrix * p).xyz; gl_Position = projectionMatrix * (modelViewMatrix * p); }`,
    // (a part under the floor, clipped or sunk, takes none: the frame shows the picture's ground there)
    fragmentShader: 'uniform float floorY, height, k, r; uniform vec2 centre; varying vec3 vW; void main() { vec2 o = abs(vW.xz - centre); if (vW.y < floorY - 0.01 * height || max(o.x, o.y) > r) discard; float a = clamp(1.0 - (vW.y - floorY) / height, 0.0, 1.0); gl_FragColor = vec4(vec3(1.0 - k * a * a), 1.0); }',
    blending: THREE.CustomBlending, depthFunc: THREE.LessEqualDepth, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  m.blendSrc = THREE.DstColorFactor; m.blendDst = THREE.ZeroFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor;
  return m;
};
const BLUR = new FSPass(/* glsl */ `
uniform sampler2D src; uniform vec2 dir;
void main() { vec4 c = vec4(0.0); float ws = 0.0; for (int i = -8; i <= 8; i++) { float w = exp(-float(i * i) / 18.0); c += texture(src, vUv + dir * float(i)) * w; ws += w; } fragColor = c / ws; }`, { src: { value: null }, dir: { value: new THREE.Vector2() } });

/** A contact shadow measured from below the floor each frame (World.contact). */
class Contact {
  mesh: THREE.Mesh;
  private cam: THREE.OrthographicCamera;
  private a = makeRT(CONTACT_PX, CONTACT_PX, { pxScale: 1 });
  private b = makeRT(CONTACT_PX, CONTACT_PX, { pxScale: 1, depthBuffer: false });
  private depth = CONTACT_DEPTH();
  private foot = FOOT();
  private mat: THREE.ShaderMaterial;
  constructor(at: RGB, private r: number, private k: number, private height: number, private blur: number) {
    this.cam = new THREE.OrthographicCamera(-r, r, r, -r, 0, height * (1 + CONTACT_SINK));
    this.cam.position.set(at[0], at[1] - height * CONTACT_SINK, at[2]);
    this.cam.up.set(0, 0, -1);
    this.cam.lookAt(at[0], at[1] + 1, at[2]);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: this.a.texture }, k: { value: k }, centre: { value: new THREE.Vector2() }, r: { value: r }, view: { value: new THREE.Vector2(0, -1) }, stretch: { value: 1 } },
      vertexShader: 'varying vec2 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }',
      // (in world space, so a turned parent never turns the map; stretched along the view on the ground, so a floor seen
      // near edge-on still shows a contact line under the thing's foot; seen from below the map is mirrored left to right;
      // the edge fades so no square shows)
      fragmentShader: 'uniform sampler2D map; uniform float k, r, stretch; uniform vec2 centre, view; varying vec2 vW; void main() { vec2 o = vW - centre; o -= view * dot(o, view) * (1.0 - 1.0 / stretch); vec2 uv = vec2(o.x, -o.y) / (2.0 * r) + 0.5; vec2 e = min(uv, 1.0 - uv); if (min(e.x, e.y) <= 0.0) discard; float a = texture2D(map, vec2(1.0 - uv.x, uv.y)).r * k * smoothstep(0.0, 0.08, min(e.x, e.y)); gl_FragColor = vec4(0.0, 0.0, 0.0, a); }',
      transparent: true, depthWrite: false,
    });
    // (as wide as the most it stretches: the map is drawn in the frame's world, never this plane's own)
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(r * 2 * CONTACT_STRETCH, r * 2 * CONTACT_STRETCH).rotateX(-Math.PI / 2), this.mat);
    this.mesh.position.set(at[0], at[1] + 0.002, at[2]);
    this.mesh.userData.noShadow = true;
    this.mesh.renderOrder = 1;
  }
  update(renderer: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera) {
    // (once a frame, not per sub-frame: the shape under a thing moves far less than a sub-frame's blur shows)
    if (SUBFRAME.k > 0) return;
    const p = this.mesh.getWorldPosition(new THREE.Vector3()), u = this.mat.uniforms;
    // a ground seen at a grazing angle foreshortens the shadow to a sliver: stretched toward the camera by 1/sin of the
    // angle (up to CONTACT_STRETCH), it keeps the dark line under the foot that a photo of a thing on the ground shows
    const d = p.clone().sub(cam.getWorldPosition(new THREE.Vector3())), len = d.length();
    (u.centre!.value as THREE.Vector2).set(p.x, p.z);
    if (Math.hypot(d.x, d.z) > 1e-6) (u.view!.value as THREE.Vector2).set(d.x, d.z).normalize();
    u.stretch!.value = clamp(CONTACT_GRAZE / Math.max(1e-6, Math.abs(d.y) / Math.max(1e-6, len)), 1, CONTACT_STRETCH);
    this.cam.position.set(p.x, p.y - this.height * CONTACT_SINK, p.z);
    this.cam.lookAt(p.x, p.y + 1, p.z);
    this.cam.updateMatrixWorld();
    this.depth.uniforms.floorY!.value = p.y;
    this.depth.uniforms.height!.value = this.height;
    const prev = scene.overrideMaterial, bg = scene.background, vis = this.mesh.visible;
    scene.overrideMaterial = this.depth; scene.background = null; this.mesh.visible = false;
    clearRT(renderer, this.a, [0, 0, 0], 1);
    const sm = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.a);
    renderer.render(scene, this.cam);
    renderer.shadowMap.autoUpdate = sm;
    scene.overrideMaterial = prev; scene.background = bg; this.mesh.visible = vis;
    const px = this.blur / 16; // (the map spans 2r; 8 taps a side)
    BLUR.u.src!.value = this.a.texture; (BLUR.u.dir!.value as THREE.Vector2).set(px, 0); BLUR.render(renderer, this.b);
    BLUR.u.src!.value = this.b.texture; (BLUR.u.dir!.value as THREE.Vector2).set(0, px); BLUR.render(renderer, this.a);
  }
  /**
   * Darkens the lit surfaces just drawn into `out` near the floor (`meshes` alone visible): the sky the ground hides from a
   * thing's foot. On a ground seen near edge-on the contact under it is a sliver, but the foot faces the camera, so this
   * is what grounds it there.
   */
  shade(renderer: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera, out: THREE.WebGLRenderTarget) {
    const p = this.mesh.getWorldPosition(new THREE.Vector3()), u = this.foot.uniforms;
    u.floorY!.value = p.y; u.height!.value = Math.min(this.height, FOOT_H * this.r); u.r!.value = this.r; u.k!.value = this.k * FOOT_K;
    (u.centre!.value as THREE.Vector2).set(p.x, p.z);
    const prev = scene.overrideMaterial, bg = scene.background;
    scene.overrideMaterial = this.foot; scene.background = null;
    renderer.setRenderTarget(out);
    renderer.render(scene, cam);
    scene.overrideMaterial = prev; scene.background = bg;
  }
  dispose() { this.a.dispose(); this.b.dispose(); this.depth.dispose(); this.foot.dispose(); this.mat.dispose(); this.mesh.geometry.dispose(); }
}

export interface WorldOpts {
  /** The light rig, chosen per piece and per beat. */
  light: LightRig;
  /** Key, fill and rim colours (linear). Default: bone key, ash fill, signal rim. */
  key?: RGB; fill?: RGB; rim?: RGB;
  /** Overall light (1 = calibrated). */
  intensity?: number;
  /** Soft shadows from the key (default true). */
  shadows?: boolean;
  /** Half-size of the area the key's shadow covers, world units (default 4: a desk set; 10+ for a valley). */
  shadowArea?: number;
  /** What the surfaces reflect (env.ts): 'studio' (default, a softbox studio with the brand's dark floor), { hdri } a real place, { plate } the shot's own picture. A scene that sets scene.environment itself keeps it. */
  env?: EnvSpec;
  /** Ambient occlusion strength (GTAO at half resolution; 0 off). Default 1; the low-poly room 0.8. */
  ao?: number;
  /** The key's size (world units across): its shadow softens with distance from the caster as an area light's does (default shadowArea x 0.12; 0 a point key). */
  soft?: number;
}

/** AO resolution as a share of the frame (render.ts --ao-scale: 0.5 default; the render's degrade order lowers it to 0.25). @internal */
export const AO_SCALE = (() => { try { const v = Number(new URLSearchParams(location.search).get('ao') ?? '0.5'); return v > 0 && v <= 1 ? v : 0.5; } catch { return 0.5; } })();

/** Lights, environment, soft shadows and materials for the lit objects inside a Stage. */
export class World {
  /** The key: a directional light, or for `lowpoly` a spot whose cone falls off into the dark (its `angle` and `penumbra` are yours to set). */
  readonly key: THREE.DirectionalLight | THREE.SpotLight;
  readonly fill: THREE.DirectionalLight;
  readonly rim: THREE.DirectionalLight;
  readonly group = new THREE.Group();
  private owned: { dispose(): void }[] = [];
  private envIntensity: number;
  private shadows: boolean;
  private env: EnvSpec;
  /** The environment this World set on the scene (one the scene set itself is never overwritten). */
  private envSet: THREE.Texture | null = null;
  /** AO strength (0 off) and its pass, made on the first lit render. */
  readonly ao: number;
  private aoPass: GTAOPass | null = null;
  private soft: number;
  /** The key's position before this sub-frame's jitter across its area. */
  private keyAt = new THREE.Vector3();
  private contacts: Contact[] = [];
  /** Materials already looked at for a mirror's own environment. */
  private mirrors = new WeakSet<THREE.Material>();

  constructor(readonly stage: Stage, o: WorldOpts) {
    const rig = RIGS[o.light];
    if (!rig) throw new Error(`World: light "${String(o?.light)}" is not one of ${Object.keys(RIGS).join(' | ')}`);
    const k = o.intensity ?? 1, low = o.light === 'lowpoly';
    this.shadows = o.shadows ?? true;
    this.envIntensity = rig.env * k;
    this.env = o.env ?? 'studio';
    this.ao = Math.max(0, o.ao ?? (low ? 0.8 : 1));
    this.soft = Math.max(0, o.soft ?? (o.shadowArea ?? 4) * 0.12);
    const keyCol = new THREE.Color(...(o.key ?? (low ? LOWPOLY.key : LIN.bone)));
    // (a spot without decay: its cone, not its distance, decides what is lit)
    this.key = low ? new THREE.SpotLight(keyCol, rig.key * k, 0, 0.42, 0.75, 0) : new THREE.DirectionalLight(keyCol, rig.key * k);
    this.key.position.set(...rig.keyPos);
    this.fill = new THREE.DirectionalLight(new THREE.Color(...(o.fill ?? LIN.ash)), rig.fill * k);
    this.fill.position.set(-4, 2, 3);
    this.rim = new THREE.DirectionalLight(new THREE.Color(...(o.rim ?? (low ? LOWPOLY.key : LIN.signal))), rig.rim * k);
    this.rim.position.set(-1, 3, -5);
    const amb = new THREE.AmbientLight(new THREE.Color(...(o.fill ?? (low ? LOWPOLY.shadow.map((c) => c * 6) as RGB : LIN.ash))), rig.amb * k);
    if (this.shadows) {
      const s = this.key.shadow, a = o.shadowArea ?? 4;
      this.key.castShadow = true;
      s.mapSize.set(2048, 2048);
      if (low) Object.assign(s.camera, { near: 0.1, far: 40 });
      else Object.assign(s.camera, { left: -a, right: a, top: a, bottom: -a, near: 0.1, far: 40 });
      s.camera.updateProjectionMatrix();
      s.bias = -0.0008;
      s.normalBias = 0.04 * (a / 4);
      // (a small filter: the softness comes from the key moving across its area between sub-frames, which widens the penumbra with distance as a real softbox does)
      s.radius = this.soft > 0 ? 2 : 4;
    }
    this.keyAt.copy(this.key.position);
    this.group.add(this.key, this.key.target, this.fill, this.rim, amb);
    stage.scene.add(this.group);
    stage.world = this;
  }

  /**
   * A screen's cool glow on the set (the low-poly fill: about LOWPOLY.fill at low power): an area light
   * `width` x `height` at `at` facing `look`, as wide as the screen it stands for. It casts no shadow.
   */
  screen(at: RGB, look: RGB, width: number, height: number, o: { color?: RGB; power?: number } = {}) {
    RectAreaLightUniformsLib.init();
    const l = new THREE.RectAreaLight(new THREE.Color(...(o.color ?? LOWPOLY.fill)), o.power ?? 6, width, height);
    l.position.set(...at);
    l.lookAt(...look);
    this.group.add(l);
    return l;
  }

  /**
   * A contact shadow under a thing: the set seen from below the floor at `at` (a square 2r across), each surface
   * darker the closer it comes to the floor (within `height`, default r), blurred by `blur` (share of r, default 0.08),
   * re-measured every frame so it follows what moves. It gives the dark the key's shadow map cannot where two surfaces
   * meet, shaped like what stands there, not a disc. Returns the mesh (move it with what it is under).
   */
  contact(at: RGB, r: number, strength = 0.75, o: { height?: number; blur?: number } = {}) {
    const c = new Contact(at, r, strength, o.height ?? r, o.blur ?? 0.08);
    this.own(c);
    this.contacts.push(c);
    this.stage.scene.add(c.mesh);
    return c.mesh;
  }

  /**
   * A shadow catcher: an invisible floor at `y` that shows only the shadows falling on it (opacity: their darkness),
   * for 3D standing over a photo or footage: the letters' and the product's shadows land on the picture's ground.
   */
  catcher(o: { y?: number; size?: number; opacity?: number } = {}) {
    const m = new THREE.Mesh(this.own(new THREE.PlaneGeometry(o.size ?? 60, o.size ?? 60).rotateX(-Math.PI / 2)), this.own(new THREE.ShadowMaterial({ opacity: o.opacity ?? 0.5, depthWrite: false })));
    m.position.y = o.y ?? 0;
    m.receiveShadow = true;
    m.userData.noShadow = true;
    this.stage.scene.add(m);
    return m;
  }

  /** Points the key (and its shadow) at a spot, from `from` relative to it. */
  aim(at: RGB, from?: RGB) {
    this.key.target.position.set(...at);
    if (from) { this.key.position.set(at[0] + from[0], at[1] + from[1], at[2] + from[2]); this.aimed = true; }
    this.keyAt.copy(this.key.position);
  }

  /** Whether the scene placed the key itself (aim with `from`): else it follows the shot's 2D light. */
  private aimed = false;
  private shotSeen = shotLightStamp();
  /**
   * A set drawn over a 2D ground stands in the shot's one light (graphics/shadow.ts SHOT_LIGHT, which every 2D kit's
   * shadow reads): while a ground keeps setting it, an unaimed key swings round the target so its shadows fall the way
   * the 2D shadows do on screen, at the same height and distance.
   */
  private followShot() {
    const stamp = shotLightStamp();
    if (stamp === this.shotSeen || this.aimed) return;
    this.shotSeen = stamp;
    const [dx, dy] = shadowDir(), cam = this.stage.cam, tg = this.key.target.position;
    const d = this.keyAt.distanceTo(tg), up = (this.keyAt.y - tg.y) / Math.max(1e-6, d);
    // (the key stands opposite the shadow's screen direction, toward the camera's side of the set, at its own elevation)
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), back = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 2);
    right.y = 0; back.y = 0; right.normalize(); back.normalize();
    const flat = right.multiplyScalar(-dx).addScaledVector(back, Math.max(0.2, dy)).normalize().multiplyScalar(Math.sqrt(Math.max(0, 1 - up * up)));
    this.keyAt.copy(tg).addScaledVector(flat.setY(up), d);
    this.key.position.copy(this.keyAt);
  }

  /** Called by Stage.render before drawing: environment, the key's place on its area this sub-frame, contact shadows. */
  prepare(renderer: THREE.WebGLRenderer) {
    const s = this.stage.scene;
    if (!s.environment || s.environment === this.envSet) {
      s.environment = this.envSet = envTexture(renderer, this.env);
      s.environmentIntensity = this.envIntensity;
      s.environmentRotation.set(0, 0, 0);
      // (the rig's env level is a diffuse fill; a mirror-like surface reflects the whole environment at its own
      // envMapIntensity, which three reads only from a material's own envMap: chrome under a dim fill would read black)
      s.traverse((o) => {
        for (const m of [(o as THREE.Mesh).material].flat() as THREE.MeshPhysicalMaterial[]) {
          if (!m?.isMeshStandardMaterial || this.mirrors.has(m) || (m.envMap && m.envMap !== this.envSet)) continue;
          this.mirrors.add(m);
          if (m.metalness > 0.5 || (m.transmission ?? 0) > 0 || (m.clearcoat ?? 0) > 0.5 || (m.iridescence ?? 0) > 0) { m.envMap = this.envSet; m.needsUpdate = true; }
        }
      });
    }
    if (this.shadows && !renderer.shadowMap.enabled) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
    }
    // an area key: each sub-frame the key stands at another point of a disc across its direction (a golden-angle
    // spiral, the same points every frame), so the shadows the sub-frames average have a true penumbra
    // (Stage.render puts the key back after each draw: any other place it stands at is the scene's own move)
    if (!this.key.position.equals(this.keyAt)) { this.keyAt.copy(this.key.position); this.aimed = true; }
    this.followShot();
    if (this.soft > 0 && this.shadows && SUBFRAME.k >= 0) {
      const d = this.keyAt.clone().sub(this.key.target.position).normalize();
      const u = new THREE.Vector3(0, 1, 0).cross(d);
      if (u.lengthSq() < 1e-6) u.set(1, 0, 0);
      u.normalize();
      const v = d.clone().cross(u);
      const k = SUBFRAME.k % 36, rr = (this.soft / 2) * Math.sqrt((k + 0.5) / 36), a = k * 2.39996323;
      this.key.position.addScaledVector(u, Math.cos(a) * rr).addScaledVector(v, Math.sin(a) * rr);
    }
    for (const c of this.contacts) c.update(renderer, s, this.stage.cam);
  }

  /** Called by Stage.render after drawing: each contact's occlusion on the lit opaque surfaces standing over it (Contact.shade). */
  shadeFeet(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, set: SetSort) {
    if (!this.contacts.length || !set.litOpaque.length) return;
    const on = new Set(set.litOpaque), sm = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    for (const m of set.all) m.visible = on.has(m);
    for (const c of this.contacts) c.shade(renderer, this.stage.scene, this.stage.cam, out);
    for (const m of set.all) m.visible = true;
    renderer.shadowMap.autoUpdate = sm;
  }

  /** What its surfaces reflect (WorldOpts.env). */
  get envSpec() { return this.env; }

  /** Called by Stage.render after drawing: the key back at its own place. */
  settle() { this.key.position.copy(this.keyAt); }

  /** Ambient occlusion over the lit surfaces just drawn into `out` (Stage.render calls it between its two draws). */
  occlude(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget) {
    if (!this.ao) return;
    const w = Math.max(64, Math.round(PW * AO_SCALE)), h = Math.max(64, Math.round(PH * AO_SCALE));
    if (!this.aoPass) {
      this.aoPass = this.own(new GTAOPass(this.stage.scene, this.stage.cam, w, h));
      this.aoPass.output = GTAOPass.OUTPUT.Off;
      this.aoPass.setSize(w, h);
      // (three makes the denoise's noise from Math.random: made again from a seed, so a frame's AO is the same on every
      // render and seek; unseeded, thin stacked surfaces came out up to 38 levels apart between two renders)
      const pd = this.aoPass as unknown as { pdNoiseTexture: THREE.DataTexture; pdMaterial: THREE.ShaderMaterial; _generateNoise(): THREE.DataTexture };
      const random = Math.random;
      Math.random = mulberry32(5);
      try { pd.pdNoiseTexture.dispose(); pd.pdNoiseTexture = pd._generateNoise(); } finally { Math.random = random; }
      pd.pdMaterial.uniforms.tNoise!.value = pd.pdNoiseTexture;
    }
    const p = this.aoPass;
    p.updateGtaoMaterial({ radius: this.aoRadius, distanceExponent: 1, thickness: 1, scale: 1, samples: 16 });
    p.render(renderer, out, out, 0, false);
    const am = AO_MUL.u;
    am.tAo!.value = (p as unknown as { pdRenderTarget: THREE.WebGLRenderTarget }).pdRenderTarget.texture;
    am.k!.value = this.ao;
    AO_MUL.render(renderer, out);
  }

  /** The AO's reach in world units (default 0.3; a desk set's crease to a room's corner: set it to the set's scale). */
  aoRadius = 0.3;

  /** Adds objects that cast and receive the key's shadow. */
  add(...objs: THREE.Object3D[]) {
    for (const o of objs) {
      o.traverse((c) => {
        const m = c as THREE.Mesh;
        if (!m.isMesh) return;
        // overlays (type, a contact shadow, a fading plane) neither cast nor take the key's shadow
        const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material | undefined;
        const overlay = c.userData.noShadow || (mat?.transparent && (!mat.depthWrite || mat.opacity < 1));
        c.castShadow = this.shadows && !overlay;
        c.receiveShadow = this.shadows && !overlay;
      });
      this.stage.scene.add(o);
    }
    return objs[0];
  }

  /** A floor at y (default 0), `size` units square, that takes shadows. */
  floor(o: { y?: number; size?: number; material?: THREE.Material } = {}) {
    const g = this.own(new THREE.PlaneGeometry(o.size ?? 60, o.size ?? 60));
    const m = new THREE.Mesh(g, o.material ?? this.mats.matte(LIN.ink2.map((c) => c * 1.6) as RGB));
    m.rotation.x = -Math.PI / 2;
    m.position.y = o.y ?? 0;
    m.receiveShadow = this.shadows;
    this.stage.scene.add(m);
    return m;
  }

  /** A back wall facing the camera at depth z (default -4). */
  wall(o: { z?: number; width?: number; height?: number; material?: THREE.Material } = {}) {
    const w = o.width ?? 30, h = o.height ?? 12;
    const m = new THREE.Mesh(this.own(new THREE.PlaneGeometry(w, h)), o.material ?? this.mats.matte(LIN.ink2.map((c) => c * 1.3) as RGB));
    m.position.set(0, h / 2, o.z ?? -4);
    m.receiveShadow = this.shadows;
    this.stage.scene.add(m);
    return m;
  }

  /** A light in the set (a lamp's pool), in linear colour; `power` ~ 0.5-3 (a lit surface should stay under ~0.85: only accents bloom). */
  lamp(at: RGB, color: RGB, power = 1.2, reach = 6) {
    const l = new THREE.PointLight(new THREE.Color(...color), power, reach, 1.6);
    l.position.set(...at);
    this.group.add(l);
    return l;
  }

  /** Materials made through `mats` are freed with the World. */
  readonly mats = materials((x) => this.own(x));

  /** Registers anything with dispose() to be freed with the World. */
  own<T extends { dispose(): void }>(x: T): T { this.owned.push(x); return x; }

  dispose() {
    this.stage.scene.remove(this.group);
    for (const c of this.contacts) this.stage.scene.remove(c.mesh);
    this.contacts = [];
    this.key.shadow.dispose(); // its shadow map (a 2048x2048 depth target)
    for (const x of this.owned) x.dispose();
    this.owned = [];
    if (this.stage.world === this) this.stage.world = null;
  }
}

/**
 * The 2026 product finishes as MeshPhysicalMaterial fields, shared by World.mats and model.ts FINISH (a cutaway
 * part takes the same surface): chrome a mirror; iridescent a thin film over metal (a holographic coin);
 * brushed metal by anisotropy (its highlight stretched across the grain); velvet by sheen; carpaint a metallic base
 * under a clear coat (its flakes a normal map, added by the mats); glass and crystal real transmission (they bend
 * and tint what stands behind them in the set; crystal splits it by dispersion).
 * @internal
 */
export const FINISHES = {
  chrome: { metalness: 1, roughness: 0.04 },
  iridescent: { metalness: 1, roughness: 0.12, iridescence: 1, iridescenceIOR: 1.35, iridescenceThicknessRange: [180, 560] as [number, number] },
  brushed: { metalness: 1, roughness: 0.32, anisotropy: 0.85 },
  velvet: { metalness: 0, roughness: 0.85, sheen: 1, sheenRoughness: 0.35 },
  carpaint: { metalness: 0.55, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.03 },
  glass: { metalness: 0, roughness: 0.02, transmission: 1, thickness: 0.4, ior: 1.5, specularIntensity: 1 },
  crystal: { metalness: 0, roughness: 0, transmission: 1, thickness: 1.2, ior: 2.0, dispersion: 5, specularIntensity: 1 },
} satisfies Record<string, THREE.MeshPhysicalMaterialParameters>;

/** A CC0 texture set (Poly Haven, ambientCG) as workspace paths ('media/<file>'): `arm` packs AO, roughness, metalness in R, G, B. */
export interface PbrSet { albedo?: string; roughness?: string; normal?: string; arm?: string; ao?: string }

/**
 * The material set, in linear palette colours. `own` registers each for disposal (World.mats does
 * it for you). Every surface has a little texture: perfectly flat CG surfaces are what make a set
 * read as generated. Transmission (glass, crystal) refracts only what the set itself holds: over a
 * 2D picture drawn first, stand a backdrop or the picture on a MediaPlane behind the glass.
 */
export function materials(own: <T extends { dispose(): void }>(x: T) => T) {
  const col = (c: RGB) => new THREE.Color(...c);
  // (colour maps in sRGB; roughness and normal maps hold data, read linear)
  const tex = (draw: (c: CanvasRenderingContext2D, s: number, rnd: () => number) => void, size = 512, repeat = 1, seed = 7, data = false) => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const c = cv.getContext('2d')!;
    draw(c, size, mulberry32(seed));
    const t = own(new THREE.CanvasTexture(cv));
    t.colorSpace = data ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    t.anisotropy = 8;
    return t;
  };
  // fine value noise (a surface's tooth) for a roughnessMap: 1 down to 1 - amount (it multiplies roughness)
  const grain = (amount: number, seed = 3, size = 256) => tex((c, s, rnd) => {
    const img = c.createImageData(s, s);
    for (let i = 0; i < s * s; i++) { const v = 255 * (1 - amount * rnd()); img.data.set([v, v, v, 255], i * 4); }
    c.putImageData(img, 0, 0);
  }, size, 6, seed, true);
  // a brushed metal's grain: fine streaks along u (the anisotropy's direction), so the stretched highlight breaks up
  const streaks = () => tex((c, s, rnd) => {
    c.fillStyle = '#fff'; c.fillRect(0, 0, s, s);
    for (let i = 0; i < 900; i++) { const v = Math.round(255 * (0.6 + rnd() * 0.4)); c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(rnd() * s - s * 0.5, rnd() * s, s * (0.3 + rnd()), 1); }
  }, 512, 2, 19, true);
  // car paint's metallic flakes: each 2 px cell a normal tipped a little at random, so the base sparkles under the coat
  const flakes = () => tex((c, s, rnd) => {
    const img = c.createImageData(s, s);
    for (let y = 0; y < s; y += 2) for (let x = 0; x < s; x += 2) {
      const nx = (rnd() - 0.5) * 0.9, ny = (rnd() - 0.5) * 0.9, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const px = [128 + nx * 127, 128 + ny * 127, 128 + nz * 127, 255];
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) img.data.set(px, ((y + dy!) * s + x + dx!) * 4);
    }
    c.putImageData(img, 0, 0);
  }, 256, 12, 23, true);
  // a thin film's thickness across the surface (its G channel, 0..1 of the range): soft drifting blobs, so the
  // colours swirl as a holographic foil's do (one even thickness reads as a single tint)
  const film = () => tex((c, s, rnd) => {
    c.fillStyle = '#808080'; c.fillRect(0, 0, s, s);
    c.filter = `blur(${s / 16}px)`;
    for (let i = 0; i < 40; i++) { const v = Math.round(255 * rnd()); c.fillStyle = `rgb(${v},${v},${v})`; c.beginPath(); c.arc(rnd() * s, rnd() * s, s * (0.06 + rnd() * 0.16), 0, 7); c.fill(); }
  }, 256, 1, 29, true);
  const physical = (c: RGB, f: THREE.MeshPhysicalMaterialParameters, more: THREE.MeshPhysicalMaterialParameters = {}) => own(new THREE.MeshPhysicalMaterial({ color: col(c), ...f, ...more }));
  return {
    /** Painted, sanded: walls, props. tooth: a fine roughness grain for a small prop (it blotches on big surfaces). */
    matte: (c: RGB, rough = 0.85, tooth = false) => own(new THREE.MeshStandardMaterial({ color: col(c), roughness: rough, metalness: 0, ...(tooth ? { roughnessMap: grain(0.25) } : {}) })),
    /** The low-poly facet: flat-shaded, matte (roughness about 0.85), no metal; the triangles left to show (a face, a hoodie, a toy part). */
    facet: (c: RGB, rough: number = LOWPOLY.rough) => own(new THREE.MeshStandardMaterial({ color: col(c), roughness: rough, metalness: 0, flatShading: true, envMapIntensity: 0.4 })),
    /** A glossy eye: near-black, roughness 0.08, so each light leaves a sharp white dot in it (the one glossy thing in a low-poly set). */
    eye: (c: RGB = [0.004, 0.004, 0.006]) => own(new THREE.MeshPhysicalMaterial({ color: col(c), roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.5 })),
    /** Satin plastic with a clear coat: a device's body. */
    satin: (c: RGB, rough = 0.42) => own(new THREE.MeshPhysicalMaterial({ color: col(c), roughness: rough, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.3, envMapIntensity: 1.1 })),
    /** Bead-blasted metal (a laptop's aluminium, frames, stands, rails): soft, even, with a fine tooth. */
    metal: (c: RGB = [0.55, 0.55, 0.56], rough = 0.35) => own(new THREE.MeshStandardMaterial({ color: col(c), roughness: rough, metalness: 1, roughnessMap: grain(0.3, 5), envMapIntensity: 1.2 })),
    /** Chrome: a mirror (a coin, a logo object, a tap); it shows the environment, so give it a studio or an HDRI with contrast. */
    chrome: (c: RGB = [0.96, 0.96, 0.97], rough: number = FINISHES.chrome.roughness) => physical(c, FINISHES.chrome, { roughness: rough }),
    /** A thin film over metal: the colour runs with the viewing angle (a holographic coin, a foil card); a mid-grey base, since a film over a white mirror shows no colour. `film` the film's thickness range, nm. */
    iridescent: (c: RGB = [0.45, 0.45, 0.47], o: { rough?: number; film?: [number, number] } = {}) => physical(c, FINISHES.iridescent, { roughness: o.rough ?? FINISHES.iridescent.roughness, iridescenceThicknessRange: o.film ?? FINISHES.iridescent.iridescenceThicknessRange, iridescenceThicknessMap: film() }),
    /** Brushed metal by anisotropy: the highlight stretched across the grain, which runs along the mesh's u (turn it by `angle`, radians). */
    brushed: (c: RGB = [0.62, 0.63, 0.65], o: { rough?: number; angle?: number } = {}) => physical(c, FINISHES.brushed, { roughness: o.rough ?? FINISHES.brushed.roughness, anisotropyRotation: o.angle ?? 0, roughnessMap: streaks() }),
    /** Velvet, felt, a cloth's nap: a sheen at the grazing edges in a lighter tone of its colour. */
    velvet: (c: RGB, sheen: RGB = c.map((x) => Math.min(1, x * 1.8 + 0.12)) as RGB) => physical(c, FINISHES.velvet, { sheenColor: col(sheen) }),
    /** Car paint: a metallic base with flakes under a mirror clear coat (a product shell, a toy car, a sneaker's TPU). */
    carpaint: (c: RGB, flake = 0.35) => physical(c, FINISHES.carpaint, { normalMap: flakes(), normalScale: new THREE.Vector2(flake, flake) }),
    /**
     * Real glass (transmission): clear by default, frosted by `frost` (its roughness, 0.25-0.6), `thickness` world units
     * of glass a ray crosses, `ior`, and a body tint (`tint`, linear) reached after `depth` world units (a bottle's green).
     */
    glass: (c: RGB = [1, 1, 1], o: { frost?: number; thickness?: number; ior?: number; tint?: RGB; depth?: number } = {}) => physical(c, FINISHES.glass, { roughness: o.frost ?? FINISHES.glass.roughness, thickness: o.thickness ?? FINISHES.glass.thickness, ior: o.ior ?? FINISHES.glass.ior, ...(o.tint ? { attenuationColor: col(o.tint), attenuationDistance: o.depth ?? 0.5 } : {}) }),
    /** Crystal: transmission at a diamond-like ior with dispersion (the edges split into colour). */
    crystal: (c: RGB = [1, 1, 1], o: { dispersion?: number; thickness?: number } = {}) => physical(c, FINISHES.crystal, { dispersion: o.dispersion ?? FINISHES.crystal.dispersion, thickness: o.thickness ?? FINISHES.crystal.thickness }),
    /**
     * A CC0 texture set as a material (`set` paths in the workspace, `repeat` tiles across the uvs): albedo in sRGB; an
     * `arm` map gives AO, roughness and metalness at once, or `roughness` and `ao` alone; `normal` in OpenGL's
     * convention (Poly Haven's nor_gl). Async: await it in init().
     */
    pbr: async (set: PbrSet, o: { repeat?: number; color?: RGB; normal?: number } = {}) => {
      const loader = new THREE.TextureLoader();
      const load = async (url: string | undefined, srgb = false) => {
        if (!url) return null;
        const t = own(await loader.loadAsync(url));
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(o.repeat ?? 1, o.repeat ?? 1);
        t.anisotropy = 8;
        return t;
      };
      const [map, arm, roughnessMap, normalMap, aoMap] = await Promise.all([load(set.albedo, true), load(set.arm), load(set.roughness), load(set.normal), load(set.ao)]);
      return own(new THREE.MeshStandardMaterial({
        color: col(o.color ?? [1, 1, 1]), map, roughness: 1, metalness: arm ? 1 : 0,
        roughnessMap: arm ?? roughnessMap, metalnessMap: arm, aoMap: arm ?? aoMap,
        ...(normalMap ? { normalMap, normalScale: new THREE.Vector2(o.normal ?? 1, o.normal ?? 1) } : {}),
      }));
    },
    /** Emissive: an LED, a lit sign, the accent that blooms (k ~1.5-4). */
    glow: (c: RGB, k = 2.5) => own(new THREE.MeshStandardMaterial({ color: col([0, 0, 0]), emissive: col(c), emissiveIntensity: k, roughness: 0.5 })),
    /** Paper: a sheet, a card, a form (off-white with fibres). */
    paper: (c: RGB = LIN.bone) => own(new THREE.MeshStandardMaterial({
      color: col(c.map((x) => x * 0.8) as RGB), roughness: 0.95,
      map: tex((g, s, rnd) => { g.fillStyle = '#fff'; g.fillRect(0, 0, s, s); for (let i = 0; i < 2600; i++) { g.strokeStyle = `rgba(120,110,95,${0.03 + rnd() * 0.05})`; g.lineWidth = 0.6; const x = rnd() * s, y = rnd() * s, a = rnd() * 6.3, l = 3 + rnd() * 10; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); } }, 512, 2, 11),
    })),
    /** Wood planks: a desk, a floor. `repeat`: texture repeats across the surface (6 planks each). */
    wood: (c: RGB = [0.32, 0.17, 0.08], repeat = 3) => own(new THREE.MeshStandardMaterial({
      color: col(c.map((x) => x * 1.5) as RGB), roughness: 0.6,
      map: tex((g, s, rnd) => {
        const planks = 6, ph = s / planks;
        for (let p = 0; p < planks; p++) {
          const v = 0.78 + rnd() * 0.22;
          g.fillStyle = `rgb(${Math.round(255 * v)},${Math.round(232 * v)},${Math.round(210 * v)})`;
          g.fillRect(0, p * ph, s, ph);
          for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(70,40,20,${0.05 + rnd() * 0.1})`; g.lineWidth = 0.5 + rnd() * 1.5; const y = p * ph + rnd() * ph; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(s * 0.3, y + (rnd() - 0.5) * 6, s * 0.7, y + (rnd() - 0.5) * 6, s, y + (rnd() - 0.5) * 4); g.stroke(); }
          g.fillStyle = 'rgba(30,15,5,0.55)';
          g.fillRect(0, p * ph, s, 2);
        }
      }, 512, repeat, 13),
    })),
    /** Concrete / plaster: walls and plinths with tooth. */
    stone: (c: RGB = [0.18, 0.18, 0.18]) => own(new THREE.MeshStandardMaterial({
      color: col(c), roughness: 0.92,
      map: tex((g, s, rnd) => { g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, s, s); for (let i = 0; i < 900; i++) { const r = 2 + rnd() * 30; g.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},${0.015 + rnd() * 0.03})`; g.beginPath(); g.arc(rnd() * s, rnd() * s, r, 0, 7); g.fill(); } }, 512, 3, 17),
    })),
  };
}

export type Materials = ReturnType<typeof materials>;

/** Path samples per sub-frame for a traced shot (render.ts --trace-samples: 16 default; the render's degrade order lowers it). */
const TRACE_SAMPLES = (() => { try { const v = Math.round(Number(new URLSearchParams(location.search).get('trace') ?? '16')); return v >= 1 && v <= 256 ? v : 16; } catch { return 16; } })();

const SYNC = new Float32Array(4);
const TRACE_OVER = new FSPass(/* glsl */ `
uniform sampler2D t;
void main() { vec4 c = texture(t, vUv); fragColor = vec4(c.rgb * c.a, c.a); }`, { t: { value: null } }, { blending: THREE.CustomBlending, transparent: true });
TRACE_OVER.mat.blendSrc = THREE.OneFactor; TRACE_OVER.mat.blendDst = THREE.OneMinusSrcAlphaFactor;
TRACE_OVER.mat.blendSrcAlpha = THREE.OneFactor; TRACE_OVER.mat.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;

/**
 * The hero tier: the same set path-traced (three-gpu-pathtracer, vendored): global illumination, real glass
 * and caustic-free transmission, soft light from the environment and every light, for a short hero shot (a reveal, a
 * logo object, a product turn). Each engine sub-frame traces `samples` new paths through a camera jittered as the
 * raster's is and with a new seed, so the film's own sub-frame average both denoises it and keeps its motion blur true;
 * a set that moves rigidly is refitted, not rebuilt. It costs seconds a frame: keep it to the shot that is the film's
 * signature, under the machine's traced budget (state/machine.json's `trace` class).
 *   init:   this.trace = await Tracer.make(ctx.renderer, st);       // after the set is built (it compiles once)
 *   render: st.render(r, out, { trace: this.trace });               // that shot's frames; the rest raster
 */
export class Tracer {
  private pt: WebGLPathTracer;
  private constructor(renderer: THREE.WebGLRenderer, private samples: number, o: { bounces?: number }) {
    this.pt = new WebGLPathTracer(renderer);
    this.pt.renderToCanvas = false;
    this.pt.synchronizeRenderSize = false;
    this.pt.bounces = o.bounces ?? 6;
    this.pt.transmissiveBounces = 8;
    this.pt.filterGlossyFactor = 0.5;
    this.pt.tiles.set(1, 1);
    this.pt._pathTracer.setSize(PW, PH);
  }

  /** A tracer for `stage`'s set as it stands (its World's environment unfiltered), compiled before the first frame. */
  static async make(renderer: THREE.WebGLRenderer, stage: Stage, o: { samples?: number; bounces?: number } = {}) {
    const t = new Tracer(renderer, o.samples ?? TRACE_SAMPLES, o);
    const s = stage.scene, env = s.environment;
    stage.world?.prepare(renderer);
    s.environment = stage.world ? envSource(renderer, stage.world.envSpec) : env;
    t.pt.setScene(s, stage.cam);
    s.environment = env;
    stage.world?.settle();
    // (its shader compiles asynchronously on the first sample asked of it: a frame traced before it is ready would come out empty)
    t.pt._pathTracer.update();
    for (let i = 0; i < 1200 && t.pt._pathTracer.isCompiling; i++) await new Promise((r) => setTimeout(r, 25));
    if (t.pt._pathTracer.isCompiling) throw new Error('Tracer: the path tracer did not compile in 30 s');
    return t;
  }

  /** Traces this sub-frame's samples of the set into `out` (over what it holds); the camera as Stage.render jittered it. */
  render(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, cam: THREE.Camera) {
    const g = this.pt._generator.generate(), m = this.pt._pathTracer.material;
    if (g.bvhChanged) {
      m.bvh.updateFrom(g.bvh);
      const a = g.geometry.attributes;
      m.attributesArray.updateFrom(a.normal, a.tangent, a.uv, a.color);
    }
    const p = this.pt._pathTracer;
    p.setCamera(cam);
    p.reset();
    for (let i = 0; i < this.samples; i++) {
      p.update();
      // (a pixel read back every 4 paths waits for them: the GPU's work is cut into short pieces, so the browser's GPU
      // watchdog never sees one long stall and drops the context mid-film)
      if (i % 4 === 3) renderer.readRenderTargetPixels(p.target, 0, 0, 1, 1, SYNC);
    }
    TRACE_OVER.u.t!.value = p.target.texture;
    TRACE_OVER.render(renderer, out);
  }

  dispose() { this.pt.dispose(); }
}

/**
 * Depth of field for a Stage: the set rendered into a target of its own with its depth, then laid over `out`
 * through a lens. Each pixel's circle of confusion is signed (near < 0 < far) from its distance to the focus; one
 * gather of 64 taps per pixel splits what reaches it into two fields, scatter-as-gather (Jimenez 2014, the logic of
 * three's DepthOfFieldNode): the far field takes a tap only as far as both its own blur and the pixel's reach, so a
 * sharp edge never bleeds into the blur behind it; the near field takes a tap as far as the tap's own blur reaches,
 * so a near card spreads soft over a sharp face behind it, as a lens does. Taps are weighted by their light past
 * display white (`highlights`), so a bright point opens into a disc of the aperture's shape, not a smear: `blades`
 * 0 a round iris, 5-9 a polygon. `at` is the point held sharp (world units: the lens focuses on whatever the set drew
 * at it) or `focus` a depth along the camera's axis, `range` how far either side the blur grows to `maxBlur` (logical
 * px). A word whose letters stand at different depths reads as photographed: one letter sharp, the rest soft.
 * Costs a full-frame target and one pass.
 *   const dof = new DepthOfField();
 *   dof.render(r, stage, out, { at: letter.getWorldPosition(v), range: 2, maxBlur: 14, blades: 6 });
 */
export class DepthOfField {
  private rt = makeRT(W, H, { depthTexture: new THREE.DepthTexture(PW, PH, THREE.UnsignedIntType) });
  private pass = new FSPass(/* glsl */ `
uniform sampler2D tColor; uniform highp sampler2D tDepth;
uniform float focus, range, maxBlur, near, far, blades, rot, highlights;
uniform vec2 px, focusUv;
float lin(float d) { float z = d * 2.0 - 1.0; return 2.0 * near * far / (far + near - z * (far - near)); }
float focusAt() { if (focusUv.x < 0.0) return focus; float d = texture(tDepth, focusUv).r; return d >= 1.0 ? focus : lin(d); }
// signed blur radius in px: < 0 in front of the focus, > 0 behind; 0 where the set drew nothing
float coc(vec2 uv, float f) { float d = texture(tDepth, uv).r; return d >= 1.0 ? 0.0 : maxBlur * clamp((lin(d) - f) / range, -1.0, 1.0); }
// the iris: radius scale at angle a for a polygon of n blades (1 for a round one)
float iris(float a) { if (blades < 3.0) return 1.0; float s = 6.2831853 / blades; float x = mod(a + rot, s) - s * 0.5; return cos(s * 0.5) / cos(x); }
float cover(float r, float c) { return smoothstep(r - 1.0, r + 0.5, c); }
float weight(vec4 c) { float l = max(c.r, max(c.g, c.b)) / max(c.a, 1e-4); return 1.0 + highlights * max(0.0, l - 1.0) * max(0.0, l - 1.0); }
void main() {
  float f = focusAt();
  vec4 c0 = texture(tColor, vUv);
  float cc = coc(vUv, f);
  float w0 = weight(c0);
  vec4 farSum = c0 * w0; float farW = w0;
  vec4 nearSum = vec4(0.0); float nearW = 0.0, nearN = 0.0;
  const int N = 64;
  for (int i = 1; i < N; i++) {
    float a = float(i) * 2.39996323, r = maxBlur * sqrt(float(i) / float(N - 1)) * iris(a);
    vec2 uv = vUv + vec2(cos(a), sin(a)) * r * px;
    vec4 c = texture(tColor, uv);
    float sc = coc(uv, f), w = weight(c);
    // far: the tap reaches us only as far as both its blur and ours (a sharp pixel takes nothing from behind it)
    float wf = cover(r, min(max(sc, 0.0), max(cc, 0.0) + 1.0)) * w;
    farSum += c * wf; farW += wf;
    // near: a tap in front spreads as far as its own blur, over whatever is behind it
    float cn = cover(r, -sc);
    nearSum += c * cn * w; nearW += cn * w; nearN += cn;
  }
  vec4 back = farSum / farW;
  // (the near field's opacity: how much of the disc its taps cover, so a near edge fades out over the sharp field)
  float na = clamp(nearN * 2.0 / float(N), 0.0, 1.0);
  vec4 front = nearW > 0.0 ? nearSum / nearW : vec4(0.0);
  fragColor = mix(back, front, cc < 0.0 ? max(na, smoothstep(0.0, 2.0, -cc)) : na);
}`, { tColor: { value: null }, tDepth: { value: null }, focus: { value: 10 }, range: { value: 2 }, maxBlur: { value: 12 }, near: { value: 0.05 }, far: { value: 2000 }, blades: { value: 0 }, rot: { value: 0.3 }, highlights: { value: 0.6 }, px: { value: [1 / W, 1 / H] }, focusUv: { value: [-1, -1] } }, { blending: THREE.CustomBlending, transparent: true });

  constructor() {
    // premultiplied over: the set's empty pixels are clear, so its blurred edges fade into what `out` holds
    this.pass.mat.blendSrc = THREE.OneFactor; this.pass.mat.blendDst = THREE.OneMinusSrcAlphaFactor;
    this.pass.mat.blendSrcAlpha = THREE.OneFactor; this.pass.mat.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  }

  /** `blades`: 0 a round iris (default), 5-9 a polygon (`rot` its turn, radians); `highlights`: how strongly light past white opens into discs (default 0.6). */
  render(renderer: THREE.WebGLRenderer, stage: Stage, out: THREE.WebGLRenderTarget, o: { focus?: number; at?: THREE.Vector3; range?: number; maxBlur?: number; blades?: number; rot?: number; highlights?: number }) {
    clearRT(renderer, this.rt, [0, 0, 0], 0);
    stage.render(renderer, this.rt);
    const u = this.pass.u;
    u.tColor!.value = this.rt.texture; u.tDepth!.value = this.rt.depthTexture;
    // (a point held sharp is read off the depth the set really drew there: the lens focuses on what is at it)
    const p = o.at?.clone().project(stage.cam);
    u.focusUv!.value = p && Math.abs(p.x) < 1 && Math.abs(p.y) < 1 ? [p.x * 0.5 + 0.5, p.y * 0.5 + 0.5] : [-1, -1];
    u.focus!.value = o.focus ?? (o.at ? -o.at.clone().applyMatrix4(stage.cam.matrixWorldInverse).z : 10); u.range!.value = o.range ?? 2; u.maxBlur!.value = o.maxBlur ?? 12;
    u.blades!.value = o.blades ?? 0; u.rot!.value = o.rot ?? 0.3; u.highlights!.value = o.highlights ?? 0.6;
    u.near!.value = stage.cam.near; u.far!.value = stage.cam.far;
    this.pass.render(renderer, out);
  }

  dispose() { this.rt.depthTexture?.dispose(); this.rt.dispose(); this.pass.mat.dispose(); }
}
