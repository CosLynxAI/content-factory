// GPU particles: every particle a pure function of film time, evaluated in the vertex shader, so a frame seeked
// cold equals the same frame after a playthrough and each motion-blur sub-frame is its own exact state.
//
// A particle is born at `birth` at `p0` with `v0` and moves under closed-form forces (gravity, drag, an attractor it
// eases toward, a curl-noise flow, a slow wander); then any number of LEGS carry it into slots (a form: a word's
// blocks, a picture's dots, a sphere, a bar) and out again, each leg eased (EASE.move, the brand's curve), bowed by its
// `curl`, its look (size, alpha, colour, accent light, fade) mixed across the flight. Sprites are instanced quads
// from one atlas: 'dot' (soft or crisp), 'square' (a pixel block), 'tri', 'ring', or real thumbnails (any canvases).
// Over a finite life: size, fade and colour over life. A moving dot leaves a capsule trail back along its last
// `trail.dt` s; textured sprites leave ghost copies. 2D (sheet px through a Cam2D) or 3D (world units, any camera,
// depth-tested against the set, faded by depth).
//
//   const p = new Particles(specs, { sprite: 'square', blend: 'add', forces: { gravity: [0, 900, 0], drag: 1.2 } });
//   render (every sub-frame): p.render(r, out, f.t, { cam });   // 2D through a Cam2D; or { cam: stage.cam } after stage.render
//   p.state(i, t)                                               // the same particle on the CPU: anchor a label to it
//
// Presets built on it: Swarm (graphics/count.ts: counted dots flying form to form), dotScreen (any texture as a
// luminance dot screen whose dots scatter and assemble) and blockText (a word as pixel blocks).
import * as THREE from 'three';
import { W, H, rtScale, passFrame, passTarget } from './gl';
import { clamp, hash, lerp, mulberry32, EASE, stagger, type StaggerOpts } from './util';
import { F, font } from './type';
import type { Cam2D } from './graphics/cam2d';

export type V3 = [number, number, number];
type RGB = [number, number, number];

/** How a particle looks at one end of a leg (or at rest before any leg: its base look). */
export interface ParticleLook {
  /** Diameter: px in 2D, world units in 3D. */
  size: number;
  alpha?: number;
  /** Linear RGB; null: the ink colour, lit toward the accent from `litAt`. */
  color?: RGB | null;
  /** When it turns to the accent (over `light` s): -Infinity always lit, Infinity never (default). Only when `color` is null. */
  litAt?: number;
  /** Blown dust: at this end it is gone (alpha 0, a third of its size): a flight into it fades late, one out of it shows early. */
  fade?: boolean;
}
/** One flight: into `to` (null: back to its free motion), starting at `at`, `dur` s long. */
export interface ParticleLeg extends ParticleLook {
  to: V3 | null;
  at: number;
  dur: number;
  /** How far the path bows to one side, a share of its length (signed). */
  curl?: number;
}
export interface ParticleSpec {
  p0: V3;
  v0?: V3;
  /** When its free motion starts (default Infinity: it rests at p0, wandering). */
  birth?: number;
  /** Seconds it lives after birth (default Infinity); past it, it is gone. */
  life?: number;
  /** Its own phase (shimmer, wander, spin start): default from its index. */
  phase?: number;
  /** Radians a second it turns (squares, triangles, thumbnails). */
  spin?: number;
  /** Its cell in a thumbnail atlas. */
  sprite?: number;
  /** Where it reads a `src` texture (dotScreen): its home's uv. */
  uv?: [number, number];
  look: ParticleLook;
  legs?: ParticleLeg[];
}
export interface ParticleOpts {
  space?: '2d' | '3d';
  /** The sprite: a shape, or real pictures (an atlas cell each, `spec.sprite` picks). */
  sprite?: 'dot' | 'square' | 'tri' | 'ring' | HTMLCanvasElement[];
  /** Thumbnails cut round (avatars, coins, badges) instead of square. */
  round?: boolean;
  /** 'normal' (premultiplied over), or 'add' (light: dots that glow). */
  blend?: 'normal' | 'add';
  /** A dot's edge softness, a share of its radius (0 crisp; 1 a glow falloff). */
  soft?: number;
  forces?: {
    gravity?: V3;
    /** Per second: speed falls by e^-drag a second (a burst that slows to a hang). */
    drag?: number;
    /** [x, y, z, rate]: each particle eases toward the point at `rate` per second. */
    attract?: [number, number, number, number];
    /** A curl-noise flow: px (or units) of swirl, the field's size (features a unit), how fast it turns. */
    curl?: { amp: number; scale: number; speed?: number };
    /** px (units) a resting particle wanders on its own loop (Swarm's dust: 6). */
    wander?: number;
  };
  /** Over a finite life: size at birth and death (multipliers), fade in and out (shares of life), colour at death. */
  life?: { size?: [number, number]; fade?: [number, number]; color?: RGB };
  /** The colour of a particle whose look has no colour, and its accent. */
  ink?: RGB;
  accent?: RGB;
  /** Seconds a dot takes to turn to the accent (default 0.18). */
  light?: number;
  /** At rest: opacity shimmer in a form and in the dust (Swarm: 0.06 and 0.2 on a dark ground, 0 and 0.2 on a light one). */
  shimmer?: [number, number];
  /** The trail: the s it reaches back, its alpha, and the px a frame it needs before it shows (default 1/30, 0.22, 6). */
  trail?: { dt?: number; alpha?: number; min?: number; ghosts?: number } | false;
  /** Writes into the glow pass at this strength too (post blooms only what emits). */
  glow?: number;
  /** A texture each particle reads at its uv: its size from luma^gamma, its colour from `ramp` (dotScreen). */
  src?: { texture: THREE.Texture; gamma?: number; ramp?: RGB[]; ink?: boolean; depth?: THREE.Texture | null; depthAmt?: number; floor?: number; levels?: [number, number]; feather?: number };
  /** 3D: view depth over which particles fade out [near, far]; a particle nearer than the camera's near fades too. */
  depthFade?: [number, number];
  /** 3D: solid sprites (cards, thumbnails) write depth, so a sphere of them hides its far side; their trails are drawn after, unwritten. */
  opaque?: boolean;
}

const TEX_W = 4096;
const BASE = 5;
const LEG = 4;
const MAX_LEGS = 12;
const BIG = 1e9;
const EASE_N = 128;

const VERT = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
in vec3 position;
in float iIndex;
uniform mat4 projectionMatrix; uniform mat4 modelViewMatrix;
uniform sampler2D data; uniform int stride; uniform int legs;
uniform float t; uniform float tOff;
uniform bool screen2D; uniform vec4 cam; uniform vec2 shake; uniform vec2 res; uniform float pxScale; uniform float sizeScale; uniform float nearZ;
uniform vec3 gravity; uniform float drag; uniform vec4 attract; uniform vec3 curlF; uniform float wander;
uniform vec2 sizeLife; uniform vec2 fadeLife; uniform vec4 colorLife;
uniform vec3 ink; uniform vec3 accent; uniform float light; uniform vec2 shimmer; uniform float solid[${MAX_LEGS}];
uniform vec3 trail; uniform float ghost;
uniform float easeT[${EASE_N + 1}];
uniform bool useSrc; uniform sampler2D src; uniform float gamma; uniform bool srcInk; uniform vec3 ramp[4]; uniform int rampN;
uniform bool useDepth; uniform sampler2D depthTex; uniform float depthAmt; uniform float srcFloor; uniform vec2 levels; uniform float feather;
uniform vec2 depthFade;
out vec2 vLocal; out float vLen; out float vR; out vec4 vColor; out float vTrailA; out float vAng; out float vSprite; out float vTrailW;

vec4 tx(int i, int j) { int k = i * stride + j; return texelFetch(data, ivec2(k % ${TEX_W}, k / ${TEX_W}), 0); }
float easeMove(float x) { x = clamp(x, 0.0, 1.0) * float(${EASE_N}); int a = int(floor(x)); int b = min(a + 1, ${EASE_N}); return mix(easeT[a], easeT[b], x - float(a)); }
// value noise in 3D (hashed lattice, quintic fade) and its curl, for the flow
float h3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), u.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), u.x), u.y),
             mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), u.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), u.x), u.y), u.z) * 2.0 - 1.0;
}
vec3 curlAt(vec3 p) {
  const float e = 0.1;
  vec3 dx = vec3(e, 0, 0), dy = vec3(0, e, 0), dz = vec3(0, 0, e);
  float a = vnoise(p + dy) - vnoise(p - dy), b = vnoise(p + dz + 17.1) - vnoise(p - dz + 17.1);
  float c = vnoise(p + dz + 31.7) - vnoise(p - dz + 31.7), d = vnoise(p + dx) - vnoise(p - dx);
  float g = vnoise(p + dx + 17.1) - vnoise(p - dx + 17.1), h = vnoise(p + dy + 31.7) - vnoise(p - dy + 31.7);
  return vec3(h - b, a - g, g - d) / (2.0 * e);
}
vec3 freeAt(int i, float tt) {
  vec4 a = tx(i, 0), b = tx(i, 1), c = tx(i, 3);
  float tau = max(0.0, tt - a.w), k = drag, e = k > 1e-4 ? (1.0 - exp(-k * tau)) / k : tau;
  vec3 p = a.xyz + b.xyz * e + gravity * (k > 1e-4 ? (tau - e) / k : 0.5 * tau * tau);
  if (attract.w > 0.0) p = mix(p, attract.xyz, 1.0 - exp(-attract.w * tau));
  if (curlF.x > 0.0 && tau > 0.0) p += curlAt(a.xyz * curlF.y + vec3(0.0, 0.0, tt * curlF.z)) * curlF.x * min(1.0, tau * 2.0);
  float ph = c.x;
  p.xy += vec2(sin(tt * 0.55 + ph), cos(tt * 0.43 + ph * 1.7) * 0.7) * wander;
  return p;
}
// the state at tt: where, its leg's progress, the leg (-1 at rest before any) and the looks at both ends mixed
struct S { vec3 p; float e; int k; float size; float alpha; vec3 col; bool rest; bool dust; bool fading; };
void lookOf(int i, int k, out float sz, out float al, out vec3 cl, out float lit, out bool fade, out bool free_) {
  if (k < 0) { vec4 c = tx(i, 2), d = tx(i, 3), f = tx(i, 4); sz = c.w; al = d.y; cl = c.rgb; lit = d.z; fade = f.w > 0.5; free_ = true; return; }
  vec4 l1 = tx(i, ${BASE} + k * ${LEG} + 1), l2 = tx(i, ${BASE} + k * ${LEG} + 2), l3 = tx(i, ${BASE} + k * ${LEG} + 3);
  sz = l1.z; al = l1.w * (l3.x > 0.5 ? 1.0 : 1.0 - solid[k]); cl = l2.rgb; lit = l2.w; fade = l3.y > 0.5; free_ = l3.x > 0.5;
}
S stateAt(int i, float tt) {
  S s;
  int k = -1;
  for (int j = 0; j < ${MAX_LEGS}; j++) { if (j >= legs) break; if (tt >= tx(i, ${BASE} + j * ${LEG}).w) k = j; }
  s.k = k; s.e = 1.0;
  if (k < 0) s.p = freeAt(i, tt);
  else {
    vec4 l0 = tx(i, ${BASE} + k * ${LEG}), l1 = tx(i, ${BASE} + k * ${LEG} + 1), l3 = tx(i, ${BASE} + k * ${LEG} + 3);
    vec3 to = l3.x > 0.5 ? freeAt(i, tt) : l0.xyz;
    s.e = l1.x > 0.0 ? easeMove((tt - l0.w) / l1.x) : 1.0;
    if (s.e >= 1.0) s.p = to;
    else {
      vec3 from;
      if (k == 0 || tx(i, ${BASE} + (k - 1) * ${LEG} + 3).x > 0.5) from = freeAt(i, l0.w); else from = tx(i, ${BASE} + (k - 1) * ${LEG}).xyz;
      vec3 d = to - from; float bow = sin(3.14159265 * s.e) * l1.y;
      s.p = from + d * s.e + vec3(-d.y, d.x, 0.0) * bow;
    }
  }
  float sa, aa, la, sb, ab, lb; vec3 ca, cb; bool fa, fb, ra, rb;
  lookOf(i, k - 1, sa, aa, ca, la, fa, ra);
  lookOf(i, k, sb, ab, cb, lb, fb, rb);
  if (k < 0) { sa = sb; aa = ab; ca = cb; la = lb; fa = fb; }
  float e = s.e, w = fb ? e * e : fa ? 1.0 - (1.0 - e) * (1.0 - e) : e;
  if (fa) { sa *= 0.3; aa = 0.0; } if (fb) { sb *= 0.3; ab = 0.0; }
  s.size = mix(sa, sb, w); s.alpha = mix(aa, ab, w);
  float lt = mix(clamp((tt - la) / light, 0.0, 1.0), clamp((tt - lb) / light, 0.0, 1.0), e);
  bool hasA = ca.r >= 0.0, hasB = cb.r >= 0.0;
  if (hasA || hasB) s.col = mix(hasA ? ca : cb, hasB ? cb : ca, e); else s.col = mix(ink, accent, lt);
  s.rest = e >= 1.0; s.dust = s.rest && (k < 0 || rb); s.fading = fa || fb;
  return s;
}
vec4 project(vec3 p, out float viewZ) {
  viewZ = 0.0;
  if (screen2D) {
    vec2 q = (p.xy - cam.xy) * cam.z; float cs = cos(cam.w), sn = sin(cam.w);
    vec2 sp = vec2(${W / 2}.0, ${H / 2}.0) + shake + vec2(q.x * cs - q.y * sn, q.x * sn + q.y * cs);
    return vec4(sp.x / res.x * 2.0 - 1.0, 1.0 - sp.y / res.y * 2.0, 0.0, 1.0);
  }
  vec4 v = modelViewMatrix * vec4(p, 1.0); viewZ = -v.z;
  return projectionMatrix * v;
}
void main() {
  int i = int(iIndex);
  float tt = t - tOff;
  vec4 a = tx(i, 0), b = tx(i, 1), c = tx(i, 3), f = tx(i, 4);
  S s = stateAt(i, tt);
  float tau = tt - a.w;
  if (b.w < ${BIG}.0 && tau > b.w) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float alpha = s.alpha, size = s.size; vec3 col = s.col;
  if (b.w < ${BIG}.0 && tau >= 0.0) {
    float lk = clamp(tau / b.w, 0.0, 1.0);
    size *= mix(sizeLife.x, sizeLife.y, lk);
    alpha *= smoothstep(0.0, max(fadeLife.x, 1e-4), lk) * (1.0 - smoothstep(1.0 - max(fadeLife.y, 1e-4), 1.0, lk));
    col = mix(col, colorLife.rgb, lk * colorLife.w);
  }
  if (s.rest) alpha *= 1.0 + (s.dust ? shimmer.y : shimmer.x) * sin(tt * (s.dust ? 2.1 : 1.3) + c.x * 3.0);
  if (useSrc) {
    vec4 px = textureLod(src, f.xy, 0.0);
    float l = clamp(dot(px.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
    if (srcInk) l = 1.0 - l;
    l = clamp((l - levels.x) / max(levels.y - levels.x, 1e-4), 0.0, 1.0);
    float dep = useDepth ? textureLod(depthTex, f.xy, 0.0).r : 1.0;
    float edge = feather > 0.0 ? smoothstep(0.0, feather, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y))) : 1.0;
    float cover = pow(l, gamma) * px.a * edge * mix(1.0 - depthAmt, 1.0, dep);
    if (cover < srcFloor) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    size *= cover;
    float rk = l * float(rampN - 1); int r0 = int(floor(rk)); int r1 = min(r0 + 1, rampN - 1);
    col = mix(ramp[r0], ramp[r1], rk - float(r0)) * mix(1.0 - depthAmt * 0.6, 1.0, dep);
  }
  alpha *= 1.0 - ghost;
  float vz;
  vec4 ch = project(s.p, vz);
  if (!screen2D && vz < nearZ) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  if (!screen2D && depthFade.y > depthFade.x) alpha *= 1.0 - smoothstep(depthFade.x, depthFade.y, vz);
  // px a world unit is here (3D sizes are world units)
  float k = screen2D ? cam.z : projectionMatrix[1][1] * 0.5 * res.y / ch.w;
  float d = size * sizeScale * k * pxScale;
  vec2 head = ch.xy / ch.w * 0.5 * res * pxScale, tail = head;
  vTrailA = 0.0;
  if (trail.x > 0.0 && !s.rest && !s.fading) {
    S q = stateAt(i, tt - trail.x); float qz; vec4 cq = project(q.p, qz);
    vec2 tp = cq.xy / cq.w * 0.5 * res * pxScale;
    if (length(tp - head) > trail.z * k * pxScale) { tail = tp; vTrailA = trail.y; }
  }
  float r = max(d * 0.5, 0.35 * pxScale), hw = r + pxScale;
  vec2 dv = head - tail; float len = length(dv);
  vec2 dir = len > 1e-4 ? dv / len : vec2(1.0, 0.0), nrm = vec2(-dir.y, dir.x);
  float along = mix(-hw, len + hw, position.x);
  vec2 p = tail + dir * along + nrm * position.y * hw;
  gl_Position = vec4(p / (0.5 * res * pxScale), ch.z / ch.w, 1.0);
  vLocal = vec2(along - len, position.y * hw); vLen = len; vR = r; vTrailW = r * 0.7;
  // (a sprite with no spin stands square to the frame: a word's blocks, a picture; a spinning one starts at its own phase)
  vAng = (f.z != 0.0 ? c.x : 0.0) + f.z * tt; vSprite = c.w;
  vColor = vec4(col, clamp(alpha, 0.0, 1.0) * min(1.0, d / (0.7 * pxScale)));
}`;

const FRAG = /* glsl */ `
precision highp float;
in vec2 vLocal; in float vLen; in float vR; in vec4 vColor; in float vTrailA; in float vAng; in float vSprite; in float vTrailW;
out vec4 fragColor;
uniform int shape; uniform float soft; uniform float pxScale; uniform sampler2D atlas; uniform vec2 atlasGrid; uniform float emit; uniform float opacity;
void main() {
  // the head: the sprite centred at the leg's end; the trail: a thin capsule back along the last frame
  vec2 q = vLocal;
  float a = 0.0;
  float aa = pxScale;
  vec4 tex = vec4(1.0);
  vec2 rq = mat2(cos(vAng), sin(vAng), -sin(vAng), cos(vAng)) * q;
  if (shape == 0) { float d = length(q) - vR; a = soft > 0.0 ? 1.0 - smoothstep(-vR * soft, aa * 0.5, d) : clamp(0.5 - d / aa, 0.0, 1.0); }
  else if (shape == 1) { vec2 b = abs(rq) - vec2(vR * 0.92); float d = length(max(b, 0.0)) + min(max(b.x, b.y), 0.0); a = clamp(0.5 - d / aa, 0.0, 1.0); }
  else if (shape == 2) { vec2 p = rq / vR; float d = max(abs(p.x) * 0.866 + p.y * 0.5, -p.y) - 0.5; a = clamp(0.5 - d * vR / aa, 0.0, 1.0); }
  else if (shape == 3) { float d = abs(length(q) - vR * 0.8) - vR * 0.16; a = clamp(0.5 - d / aa, 0.0, 1.0); }
  else {
    vec2 uv = rq / (2.0 * vR) + 0.5;
    if (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0) {
      float cols = atlasGrid.x, cell = floor(vSprite + 0.5);
      vec2 o = vec2(mod(cell, cols), floor(cell / cols));
      tex = texture(atlas, vec2((o.x + uv.x) / atlasGrid.x, 1.0 - (o.y + 1.0 - uv.y) / atlasGrid.y));
      vec2 e = min(uv, 1.0 - uv) * 2.0 * vR / aa; a = clamp(min(e.x, e.y), 0.0, 1.0) * tex.a;
    }
  }
  if (vTrailA > 0.0 && a < vTrailA) {
    float x = clamp(q.x, -vLen, 0.0);
    float d = length(vec2(q.x - x, q.y)) - vTrailW;
    // (the trail thins and fades toward its tail)
    float fall = 1.0 + x / max(vLen, 1e-4);
    a = max(a, clamp(0.5 - d / aa, 0.0, 1.0) * vTrailA * fall);
  }
  a *= vColor.a * opacity;
  if (a <= 0.002) discard;
  vec3 rgb = vColor.rgb * tex.rgb * emit;
  fragColor = vec4(rgb * a, a);
}`;

/** Every particle's data, packed for the shader and read by the CPU mirror. */
class Pack {
  readonly stride: number;
  readonly f: Float32Array;
  constructor(readonly n: number, readonly legs: number) {
    this.stride = BASE + LEG * legs;
    this.f = new Float32Array(Math.max(1, Math.ceil((n * this.stride) / TEX_W)) * TEX_W * 4);
  }
  get(i: number, j: number) { const o = (i * this.stride + j) * 4; return this.f.subarray(o, o + 4); }
}

const fin = (v: number, d: number) => (v === Infinity ? BIG : v === -Infinity ? -BIG : Number.isFinite(v) ? v : d);

/** Instanced GPU particles: built once from their specs, then a pure function of t (see the file's head). */
export class Particles {
  readonly n: number;
  private pack: Pack;
  private tex: THREE.DataTexture;
  private atlasTex: THREE.Texture | null = null;
  private geo = new THREE.InstancedBufferGeometry();
  readonly mat: THREE.RawShaderMaterial;
  private mesh: THREE.Mesh;
  private scene = new THREE.Scene();
  private cam2D = new THREE.OrthographicCamera(0, W, 0, H, -1, 1);
  private easeTable: number[];
  private shape: number;
  /** Per leg index: how solid the form it lands in stands (Swarm.solid): its resting particles give way to it. */
  readonly solid = new Float32Array(MAX_LEGS);

  constructor(specs: ParticleSpec[], readonly o: ParticleOpts = {}) {
    const n = (this.n = specs.length), legs = Math.min(MAX_LEGS, specs.reduce((m, s) => Math.max(m, s.legs?.length ?? 0), 0));
    if (specs.some((s) => (s.legs?.length ?? 0) > MAX_LEGS)) throw new Error(`Particles: at most ${MAX_LEGS} legs a particle`);
    const P = (this.pack = new Pack(n, legs));
    specs.forEach((s, i) => {
      const L = s.look, ph = s.phase ?? hash(i, 91) * Math.PI * 2;
      P.get(i, 0).set([...s.p0, fin(s.birth ?? Infinity, BIG)]);
      P.get(i, 1).set([...(s.v0 ?? [0, 0, 0]), fin(s.life ?? Infinity, BIG)]);
      P.get(i, 2).set([...(L.color ?? [-1, -1, -1]), L.size]);
      P.get(i, 3).set([ph, L.alpha ?? 1, fin(L.litAt ?? Infinity, BIG), s.sprite ?? 0]);
      P.get(i, 4).set([s.uv?.[0] ?? 0, s.uv?.[1] ?? 0, s.spin ?? 0, L.fade ? 1 : 0]);
      for (let k = 0; k < legs; k++) {
        // (a particle with fewer legs holds its last one: a leg that never starts)
        const g = s.legs?.[k], b = BASE + k * LEG;
        if (!g) { P.get(i, b).set([0, 0, 0, BIG]); P.get(i, b + 3).set([1, 0, k, 0]); continue; }
        P.get(i, b).set([...(g.to ?? [0, 0, 0]), fin(g.at, -BIG)]);
        P.get(i, b + 1).set([Math.max(0, g.dur), g.curl ?? 0, g.size, g.alpha ?? 1]);
        P.get(i, b + 2).set([...(g.color ?? [-1, -1, -1]), fin(g.litAt ?? Infinity, BIG)]);
        P.get(i, b + 3).set([g.to ? 0 : 1, g.fade ? 1 : 0, k, 0]);
      }
    });
    this.tex = new THREE.DataTexture(P.f, TEX_W, P.f.length / 4 / TEX_W, THREE.RGBAFormat, THREE.FloatType);
    this.tex.needsUpdate = true;
    this.easeTable = Array.from({ length: EASE_N + 1 }, (_, k) => EASE.move(k / EASE_N));
    const sp = o.sprite ?? 'dot';
    this.shape = Array.isArray(sp) ? 4 : ['dot', 'square', 'tri', 'ring'].indexOf(sp);
    let grid = new THREE.Vector2(1, 1);
    if (Array.isArray(sp)) {
      const cols = Math.ceil(Math.sqrt(sp.length)), rows = Math.ceil(sp.length / cols), cell = 256;
      const cv = document.createElement('canvas');
      cv.width = cols * cell; cv.height = rows * cell;
      const c = cv.getContext('2d')!;
      // (each picture cropped square from its middle: a thumbnail is a face, an icon, a product)
      sp.forEach((img, k) => {
        const s = Math.min(img.width, img.height), x = (k % cols) * cell, y = Math.floor(k / cols) * cell;
        c.save();
        if (o.round) { c.beginPath(); c.arc(x + cell / 2, y + cell / 2, cell / 2 - 2, 0, Math.PI * 2); c.clip(); }
        c.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, x, y, cell, cell);
        c.restore();
      });
      this.atlasTex = new THREE.CanvasTexture(cv);
      this.atlasTex.colorSpace = THREE.LinearSRGBColorSpace;
      this.atlasTex.generateMipmaps = true; this.atlasTex.minFilter = THREE.LinearMipmapLinearFilter;
      grid = new THREE.Vector2(cols, rows);
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.geo.setAttribute('iIndex', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n }, (_, i) => i), 1));
    this.geo.instanceCount = n;
    const fo = o.forces ?? {}, life = o.life ?? {}, tr = o.trail === false ? null : o.trail ?? {}, src = o.src;
    const ramp = (src?.ramp?.length ? src.ramp : [[0, 0, 0], [1, 1, 1]] as RGB[]).slice(0, 4);
    const black = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    black.needsUpdate = true;
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG,
      uniforms: {
        data: { value: this.tex }, stride: { value: P.stride }, legs: { value: legs }, t: { value: 0 }, tOff: { value: 0 }, ghost: { value: 0 },
        screen2D: { value: (o.space ?? '2d') === '2d' }, cam: { value: new THREE.Vector4(W / 2, H / 2, 1, 0) }, shake: { value: new THREE.Vector2() },
        res: { value: new THREE.Vector2(W, H) }, pxScale: { value: 1 }, sizeScale: { value: 1 }, nearZ: { value: 0.05 },
        gravity: { value: new THREE.Vector3(...(fo.gravity ?? [0, 0, 0])) }, drag: { value: fo.drag ?? 0 },
        attract: { value: new THREE.Vector4(...(fo.attract ?? [0, 0, 0, 0])) },
        curlF: { value: new THREE.Vector3(fo.curl?.amp ?? 0, fo.curl?.scale ?? 0.01, fo.curl?.speed ?? 0.3) }, wander: { value: fo.wander ?? 0 },
        sizeLife: { value: new THREE.Vector2(...(life.size ?? [1, 1])) }, fadeLife: { value: new THREE.Vector2(...(life.fade ?? [0, 0])) },
        colorLife: { value: new THREE.Vector4(...(life.color ?? [1, 1, 1]), life.color ? 1 : 0) },
        ink: { value: new THREE.Vector3(...(o.ink ?? [1, 1, 1])) }, accent: { value: new THREE.Vector3(...(o.accent ?? [1, 0.3, 0.2])) },
        light: { value: o.light ?? 0.18 }, shimmer: { value: new THREE.Vector2(...(o.shimmer ?? [0, 0])) }, solid: { value: this.solid },
        trail: { value: new THREE.Vector3(tr ? tr.dt ?? 1 / 30 : 0, tr?.alpha ?? 0.22, tr?.min ?? 6) },
        easeT: { value: this.easeTable },
        useSrc: { value: !!src }, src: { value: src?.texture ?? black }, gamma: { value: src?.gamma ?? 0.5 }, srcInk: { value: !!src?.ink },
        ramp: { value: [0, 1, 2, 3].map((k) => new THREE.Vector3(...(ramp[Math.min(k, ramp.length - 1)]!))) }, rampN: { value: ramp.length },
        useDepth: { value: !!src?.depth }, depthTex: { value: src?.depth ?? black }, depthAmt: { value: src?.depthAmt ?? 0.6 }, srcFloor: { value: src?.floor ?? 0.04 }, levels: { value: new THREE.Vector2(...(src?.levels ?? [0, 1])) }, feather: { value: src?.feather ?? 0 },
        depthFade: { value: new THREE.Vector2(...(o.depthFade ?? [0, 0])) },
        shape: { value: this.shape }, soft: { value: o.soft ?? 0 }, atlas: { value: this.atlasTex ?? black }, atlasGrid: { value: grid }, emit: { value: 1 }, opacity: { value: 1 },
      },
      transparent: true, depthWrite: false, depthTest: o.space === '3d', blending: THREE.CustomBlending,
    });
    const m = this.mat;
    m.blendEquation = THREE.AddEquation; m.blendSrc = THREE.OneFactor;
    m.blendDst = (o.blend ?? 'normal') === 'add' ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor;
    this.mesh = new THREE.Mesh(this.geo, m);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  dispose() { this.geo.dispose(); this.mat.dispose(); this.tex.dispose(); this.atlasTex?.dispose(); }

  /**
   * Draws every particle at t into `out` (call it on every sub-frame: the export's average is the motion blur): 2D
   * through `cam` (a Cam2D, or none: sheet px are screen px), 3D through a camera (after the Stage drew the set, so
   * the set hides what is behind it). `opacity` and `scale` (sizes) over all; with `glow`, into the glow pass too.
   */
  render(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget | null, t: number, o: { cam?: Cam2D | THREE.Camera; opacity?: number; scale?: number } = {}) {
    const u = this.mat.uniforms, three = o.cam instanceof THREE.Camera ? o.cam : null;
    u.t!.value = t; u.sizeScale!.value = o.scale ?? 1;
    if (!three) {
      const c2 = o.cam as Cam2D | undefined, v = c2 ? c2.view(t) : { x: W / 2, y: H / 2, z: 1, r: 0 }, [sx, sy] = c2 ? c2.shakeAt(t) : [0, 0];
      (u.cam!.value as THREE.Vector4).set(v.x, v.y, v.z, v.r); (u.shake!.value as THREE.Vector2).set(sx, sy);
    } else u.nearZ!.value = (three as THREE.PerspectiveCamera).near ?? 0.05;
    const s = rtScale(out);
    (u.res!.value as THREE.Vector2).set(out ? out.width / s : W, out ? out.height / s : H);
    u.pxScale!.value = s;
    const camera = three ?? this.cam2D, m = this.mat, add = m.blendDst === THREE.OneFactor;
    u.opacity!.value = o.opacity ?? 1;
    const draw = (target: THREE.WebGLRenderTarget | null, emit: number) => {
      u.emit!.value = emit;
      renderer.setRenderTarget(target);
      // (textured sprites trail as ghost copies a share of the trail apart, fainter each)
      const trail = this.o.trail || null, ghosts = this.shape === 4 && trail?.ghosts ? trail.ghosts : 0;
      const tr = u.trail!.value as THREE.Vector3, keep = tr.x;
      if (this.shape === 4) tr.x = 0;
      // (solid sprites first, writing depth; their ghosts after, behind them where they overlap)
      m.depthWrite = !!this.o.opaque;
      renderer.render(this.scene, camera);
      m.depthWrite = false;
      if (ghosts) {
        for (let g = 1; g <= ghosts; g++) { u.tOff!.value = (keep * g) / ghosts; u.ghost!.value = 1 - (trail!.alpha ?? 0.22) * (1 - g / (ghosts + 1)); renderer.render(this.scene, camera); }
        u.tOff!.value = 0; u.ghost!.value = 0;
      }
      tr.x = keep;
    };
    draw(out, 1);
    if (this.o.glow && passFrame()) {
      // (the glow pass sums light: drawn added whatever the beauty's blend)
      m.blendDst = THREE.OneFactor;
      draw(passTarget('glow'), this.o.glow);
      if (!add) m.blendDst = THREE.OneMinusSrcAlphaFactor;
      renderer.setRenderTarget(out);
    }
  }

  /**
   * Particle i at t on the CPU, the shader's own sums (its look's colour before the texture and life): to anchor a
   * label, a carry or a cut on a particle, and for tests. 2D: sheet px; 3D: world units.
   */
  state(i: number, t: number): { p: V3; e: number; k: number; size: number; alpha: number; color: RGB } {
    const P = this.pack, fo = this.o.forces ?? {}, legs = P.legs;
    const free = (tt: number): V3 => {
      const [x, y, z, birth] = P.get(i, 0), [vx, vy, vz] = P.get(i, 1), ph = P.get(i, 3)[0]!, g = fo.gravity ?? [0, 0, 0], k = fo.drag ?? 0;
      const tau = Math.max(0, tt - birth!), e = k > 1e-4 ? (1 - Math.exp(-k * tau)) / k : tau, q = k > 1e-4 ? (tau - e) / k : 0.5 * tau * tau;
      let p: V3 = [x! + vx! * e + g[0] * q, y! + vy! * e + g[1] * q, z! + vz! * e + g[2] * q];
      const at = fo.attract;
      if (at && at[3] > 0) { const m = 1 - Math.exp(-at[3] * tau); p = [lerp(p[0], at[0], m), lerp(p[1], at[1], m), lerp(p[2], at[2], m)]; }
      // (the curl flow is the shader's alone: the mirror leaves it out)
      const wa = fo.wander ?? 0;
      return [p[0] + Math.sin(tt * 0.55 + ph) * wa, p[1] + Math.cos(tt * 0.43 + ph * 1.7) * 0.7 * wa, p[2]];
    };
    let k = -1;
    for (let j = 0; j < legs; j++) if (t >= P.get(i, BASE + j * LEG)[3]!) k = j;
    const leg = (j: number) => ({ l0: P.get(i, BASE + j * LEG), l1: P.get(i, BASE + j * LEG + 1), l2: P.get(i, BASE + j * LEG + 2), l3: P.get(i, BASE + j * LEG + 3) });
    let p: V3, e = 1;
    if (k < 0) p = free(t);
    else {
      const L = leg(k), to: V3 = L.l3[0]! > 0.5 ? free(t) : [L.l0[0]!, L.l0[1]!, L.l0[2]!];
      e = L.l1[0]! > 0 ? EASE.move(clamp((t - L.l0[3]!) / L.l1[0]!)) : 1;
      if (e >= 1) p = to;
      else {
        const prev = k > 0 ? leg(k - 1) : null, from: V3 = !prev || prev.l3[0]! > 0.5 ? free(L.l0[3]!) : [prev.l0[0]!, prev.l0[1]!, prev.l0[2]!];
        const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]], bow = Math.sin(Math.PI * e) * L.l1[1]!;
        p = [from[0] + d[0]! * e - d[1]! * bow, from[1] + d[1]! * e + d[0]! * bow, from[2] + d[2]! * e];
      }
    }
    const look = (j: number) => {
      if (j < 0) { const c = P.get(i, 2), d = P.get(i, 3), f = P.get(i, 4); return { size: c[3]!, alpha: d[1]!, col: c[0]! >= 0 ? [c[0]!, c[1]!, c[2]!] as RGB : null, lit: d[2]!, fade: f[3]! > 0.5, free: true }; }
      const L = leg(j), free_ = L.l3[0]! > 0.5;
      return { size: L.l1[2]!, alpha: L.l1[3]! * (free_ ? 1 : 1 - this.solid[j]!), col: L.l2[0]! >= 0 ? [L.l2[0]!, L.l2[1]!, L.l2[2]!] as RGB : null, lit: L.l2[3]!, fade: L.l3[1]! > 0.5, free: free_ };
    };
    const b = look(k), a = k < 0 ? b : look(k - 1);
    const w = b.fade ? e * e : a.fade ? 1 - (1 - e) ** 2 : e;
    const sa = a.fade ? a.size * 0.3 : a.size, sb = b.fade ? b.size * 0.3 : b.size, aa = a.fade ? 0 : a.alpha, ab = b.fade ? 0 : b.alpha;
    const light = this.o.light ?? 0.18, lt = lerp(clamp((t - a.lit) / light), clamp((t - b.lit) / light), e);
    const ink = this.o.ink ?? [1, 1, 1], acc = this.o.accent ?? [1, 0.3, 0.2], ca = a.col ?? b.col, cb = b.col ?? a.col;
    const color = (ca && cb ? ca.map((v, c) => lerp(v, cb[c]!, e)) : ink.map((v, c) => lerp(v, acc[c]!, lt))) as RGB;
    let alpha = lerp(aa, ab, w);
    if (e >= 1) { const dust = k < 0 || b.free, [r, du] = this.o.shimmer ?? [0, 0]; alpha *= 1 + (dust ? du : r) * Math.sin(t * (dust ? 2.1 : 1.3) + P.get(i, 3)[0]! * 3); }
    return { p, e, k, size: lerp(sa, sb, w), alpha, color };
  }
}

// ---------------------------------------------------------------- emitters

export interface EmitOpts {
  n: number;
  seed?: number;
  /** Where they are born: a point, a box [x, y, z, w, h, d], or points (one each, in turn). */
  from: V3 | [number, number, number, number, number, number] | V3[];
  /** When the first is born, and over how many s the rest follow (0: one burst). */
  at: number;
  over?: number;
  /** The direction they leave in (unit), the cone round it (radians; PI: every way) and their speed [min, max]. */
  dir?: V3;
  cone?: number;
  speed?: [number, number];
  life?: [number, number];
  size?: [number, number];
  /** One colour, or one picked per particle. */
  color?: RGB | RGB[];
  spin?: [number, number];
  /** Thumbnail cells to pick from (an atlas of n pictures: 0..n-1). */
  sprites?: number;
}

/** Specs for an emitter: seeded births along [at, at + over], each fired into the cone at its own speed, living its own life. */
export function emit(o: EmitOpts): ParticleSpec[] {
  const rnd = mulberry32((o.seed ?? 1) * 7919 + 3), dir = o.dir ?? [0, -1, 0], cone = o.cone ?? Math.PI, [s0, s1] = o.speed ?? [200, 600];
  // an orthonormal frame round the direction, for the cone
  const up: V3 = Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const cr = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const nz = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const u = nz(cr(dir, up)), v = cr(nz(dir), u), d = nz(dir);
  const pts = Array.isArray(o.from[0]) ? (o.from as V3[]) : null;
  return Array.from({ length: o.n }, (_, i): ParticleSpec => {
    let p0: V3;
    if (pts) p0 = pts[i % pts.length]!;
    else if (o.from.length === 6) { const b = o.from as number[]; p0 = [b[0]! + rnd() * b[3]!, b[1]! + rnd() * b[4]!, b[2]! + rnd() * b[5]!]; }
    else p0 = o.from as V3;
    // (a direction uniform over the cone's cap)
    const ct = 1 - rnd() * (1 - Math.cos(cone)), st = Math.sqrt(1 - ct * ct), ph = rnd() * Math.PI * 2, sp = lerp(s0, s1, rnd());
    const w: V3 = [0, 1, 2].map((k) => (d[k]! * ct + (u[k]! * Math.cos(ph) + v[k]! * Math.sin(ph)) * st) * sp) as V3;
    const col = Array.isArray(o.color?.[0]) ? (o.color as RGB[])[Math.floor(rnd() * (o.color as RGB[]).length)]! : (o.color as RGB | undefined) ?? null;
    const [l0, l1] = o.life ?? [1.2, 2.4], [z0, z1] = o.size ?? [3, 8], [p_, q_] = o.spin ?? [-3, 3];
    return { p0, v0: w, birth: o.at + (o.over ?? 0) * (i / Math.max(1, o.n - 1)) + (o.over ? rnd() * (o.over / o.n) : 0), life: lerp(l0, l1, rnd()), spin: lerp(p_, q_, rnd()), sprite: o.sprites ? Math.floor(rnd() * o.sprites) : 0, look: { size: lerp(z0, z1, rnd()), color: col } };
  });
}

// ---------------------------------------------------------------- forms

/**
 * Points spread over a mesh's surface by area (many on a big face, few on a sliver), and its corners: `n` samples
 * (default 1500) and a corner every few hundred vertices, x y z in a row each, seeded, so every run samples alike.
 */
export function surfaceSamples(g: THREE.BufferGeometry, n = 1500): Float32Array {
  const pos = g.getAttribute('position'), idx = g.index, tris = Math.floor((idx ? idx.count : pos.count) / 3);
  const at = (i: number, v: THREE.Vector3) => v.fromBufferAttribute(pos, idx ? idx.getX(i) : i);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), cum = new Float64Array(tris);
  let total = 0;
  for (let t = 0; t < tris; t++) { at(t * 3, a); at(t * 3 + 1, b); at(t * 3 + 2, c); total += b.sub(a).cross(c.sub(a)).length() / 2; cum[t] = total; }
  const step = Math.max(1, Math.floor(pos.count / 500)), corners = Math.ceil(pos.count / step), m = total > 0 ? n : 0;
  const out = new Float32Array((corners + m) * 3);
  for (let i = 0, j = 0; i < pos.count; i += step, j += 3) { out[j] = pos.getX(i); out[j + 1] = pos.getY(i); out[j + 2] = pos.getZ(i); }
  let seed = 9;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < m; i++) {
    const u = ((i + rnd()) / m) * total;
    let lo = 0, hi = tris - 1;
    while (lo < hi) { const md = (lo + hi) >> 1; if (cum[md]! < u) lo = md + 1; else hi = md; }
    let r1 = rnd(), r2 = rnd();
    if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2; }
    at(lo * 3, a); at(lo * 3 + 1, b); at(lo * 3 + 2, c);
    b.sub(a); c.sub(a);
    const o = (corners + i) * 3;
    out[o] = a.x + b.x * r1 + c.x * r2; out[o + 1] = a.y + b.y * r1 + c.y * r2; out[o + 2] = a.z + b.z * r1 + c.z * r2;
  }
  return out;
}

/**
 * A word as pixel blocks (the block-glyph assembly): the text set in `family` at `size` px, sampled every
 * `pitch` px where its ink is (a block a sample, at `at` = the text's top-left on the sheet). Blocks: draw with
 * sprite 'square' at `size: pitch` so neighbours touch. Other forms: pixelSlots (count.ts) on any canvas (a picture,
 * an SVG drawn into one: by 'light' for its luma), surfaceSamples (below) on a mesh, swarmAt and swarmBars.
 */
export function blockText(text: string, o: { family?: string; size: number; pitch: number; at: [number, number] }): [number, number][] {
  const family = o.family ?? F.grotesk(100, 800), cv = document.createElement('canvas'), c0 = cv.getContext('2d')!;
  c0.font = font(family, o.size);
  const w = Math.ceil(c0.measureText(text).width) + o.pitch * 2, h = Math.ceil(o.size * 1.3);
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d', { willReadFrequently: true })!;
  c.font = font(family, o.size); c.fillStyle = '#fff'; c.textBaseline = 'alphabetic';
  c.fillText(text, o.pitch, o.size);
  const d = c.getImageData(0, 0, w, h).data, out: [number, number][] = [];
  // (a block where the glyph covers at least 40% of its cell: the word's shape at block pitch, no stray corners)
  for (let y = 0; y + o.pitch <= h; y += o.pitch) for (let x = 0; x + o.pitch <= w; x += o.pitch) {
    let on = 0, all = 0;
    for (let j = 0; j < o.pitch; j += 2) for (let i = 0; i < o.pitch; i += 2) { all++; if (d[((y + j) * w + x + i) * 4 + 3]! > 127) on++; }
    if (on / all >= 0.4) out.push([o.at[0] + x - o.pitch + o.pitch / 2, o.at[1] + y + o.pitch / 2]);
  }
  return out;
}

// ---------------------------------------------------------------- the dot screen

export interface DotScreenOpts {
  /** The picture's place on the sheet [x, y, w, h] (px): its texture fills it. */
  rect: [number, number, number, number];
  /** Grid pitch, px (default 9), and the screen's angle (default 45 degrees, print's black). */
  pitch?: number;
  angle?: number;
  /** Dot diameter at full light, a share of the pitch (default 1.05: the brightest dots just touch). */
  max?: number;
  gamma?: number;
  /** The luma read as black and as full light (default [0, 1]): a flat-lit photo's mids stretched apart, so dark parts go empty. */
  levels?: [number, number];
  /** A share of the rect over which dots fade toward its edges (default 0.06): a picture the frame cropped never ends on a hard line. */
  feather?: number;
  /** The brand's ramp, dark to light (linear RGB, 2-4 stops). */
  ramp: RGB[];
  /** Dots for dark ink on a light ground (bigger where darker) instead of light on dark. */
  ink?: boolean;
  depth?: THREE.Texture | null;
  depthAmt?: number;
  /** The dots arriving: from these points (another form's slots, in turn) or from scattered dust, landing by `at`. */
  assemble?: { at: number; from?: [number, number][]; spread?: StaggerOpts; dur?: number; curl?: number };
  /** The dots leaving: blown on `wind` (px) through the curl flow from `at`, the stagger spreading from `from`. */
  scatter?: { at: number; wind?: V3; spread?: StaggerOpts; jitter?: number };
  seed?: number;
}

/**
 * Any texture as a luminance dot screen (three's HalftonePass and paper-shaders' halftone-dots, the idea, on
 * the particle core): a dot every `pitch` px on a rotated grid over `rect`, its diameter luma^gamma (alpha and depth
 * falloff with it), its colour the brand's ramp at its luma, read from the texture every frame (a clip, a 3D render's
 * target, a capture, a photo). Its dots are particles: `assemble` flies them in from another form, `scatter` blows
 * them out through the flow, each by where it is (motion.ts stagger). Add `glow` and blend 'add' for dots as light.
 */
export function dotScreen(texture: THREE.Texture, o: DotScreenOpts, po: Omit<ParticleOpts, 'src'> = {}): Particles {
  const [rx, ry, rw, rh] = o.rect, pitch = o.pitch ?? 9, ang = ((o.angle ?? 45) * Math.PI) / 180, cs = Math.cos(ang), sn = Math.sin(ang);
  const cx = rx + rw / 2, cy = ry + rh / 2, R = Math.hypot(rw, rh) / 2, homes: [number, number][] = [];
  for (let v = -R; v <= R; v += pitch) for (let u = -R; u <= R; u += pitch) {
    const x = cx + u * cs - v * sn, y = cy + u * sn + v * cs;
    if (x >= rx && x <= rx + rw && y >= ry && y <= ry + rh) homes.push([x, y]);
  }
  const rnd = mulberry32((o.seed ?? 3) * 131 + 7);
  const inT = o.assemble ? stagger(homes, { from: 'center', span: 0.9, ...o.assemble.spread }) : [];
  const outT = o.scatter ? stagger(homes, { from: 'start', span: 0.8, ...o.scatter.spread }) : [];
  const wind = o.scatter?.wind ?? [0, -260, 0], jit = o.scatter?.jitter ?? 0.6, size = pitch * (o.max ?? 1.05);
  const specs = homes.map(([x, y], i): ParticleSpec => {
    const uv: [number, number] = [(x - rx) / rw, 1 - (y - ry) / rh];
    const home: V3 = [x, y, 0], look = { size, color: null };
    const from = o.assemble?.from?.length ? o.assemble.from[i % o.assemble.from.length]! : null;
    const p0: V3 = o.assemble ? (from ? [from[0], from[1], 0] : [x + (rnd() - 0.5) * rw * 1.6, y + (rnd() - 0.5) * rh * 1.6, 0]) : home;
    const legs: ParticleLeg[] = [];
    if (o.assemble) legs.push({ to: home, at: o.assemble.at - (o.assemble.dur ?? 0.9) - 0.9 + inT[i]!, dur: o.assemble.dur ?? 0.9, curl: (rnd() - 0.5) * 2 * (o.assemble.curl ?? 0.2), ...look });
    if (o.scatter) {
      // (blown: the dot leaves its home on the flow and fades as dust)
      const at = o.scatter.at + outT[i]!, k = 0.6 + rnd() * 0.8;
      legs.push({ to: [x + wind[0] * k + (rnd() - 0.5) * jit * Math.abs(wind[1] || wind[0]), y + wind[1] * k + (rnd() - 0.5) * jit * Math.abs(wind[0] || wind[1]), 0], at, dur: 1.1 + rnd() * 0.5, curl: (rnd() - 0.5) * 0.5, size, fade: true, color: null });
    }
    return { p0, uv, look, legs };
  });
  return new Particles(specs, { ...po, sprite: po.sprite ?? 'dot', src: { texture, gamma: o.gamma ?? 0.6, ramp: o.ramp, ink: o.ink, depth: o.depth ?? null, depthAmt: o.depthAmt ?? 0.55, levels: o.levels, feather: o.feather ?? 0.06 } });
}
