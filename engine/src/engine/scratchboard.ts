// The scratchboard material, after P(doom)'s shoggoth plate (app/src/scenes/shoggoth-glsl.ts, MIT, Copyright (c)
// 2026 Giacomo Magnanini): a form drawn only in bone lines cut into black, the lines running round it so they follow
// its surface (rings along a tube, a knot, a lathe's profile, latitudes on a ball), each line as wide as the light on
// it (lit flanks thick, shade thin to nothing), a second set across the lines where the light is strongest, the edges
// the back light catches turned hot ember, then a signal contour; the lines held about 6 px apart on screen whatever
// the distance (two octaves of line density cross-fade); what is too steep to resolve falls back to a tone; far
// surfaces fade to black. A mesh's own uv carries the lines, so any three.js geometry takes it.
import * as THREE from 'three';
import { GLSL_COMMON } from './glsl/common';

type RGB = [number, number, number];

const VERT = /* glsl */ `
precision highp float;
in vec3 position; in vec3 normal; in vec2 uv;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
out vec3 vWorld; out vec3 vN; out vec2 vUv;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vN = mat3(modelMatrix) * normal;
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */ `
precision highp float;
${GLSL_COMMON}
uniform vec3 cameraPosition, keyDir, rimDir, glowCol;
uniform float along, rings, tone, glow, fogNear, fogFar;
in vec3 vWorld; in vec3 vN; in vec2 vUv;
out vec4 fragColor;
float eline(float u, float w) {
  float d = abs(u - floor(u + 0.5));
  float aa = max(fwidth(u), 1e-4) * 0.7;
  return rampLine(d, w * 0.5, aa) * smoothstep(0.0, 0.05, w);
}
// (nested line densities, like mip levels: new lines fade in between old ones, so the lines keep px apart on screen)
float elineLod(float u, float w, float px) {
  float fu = max(fwidth(u), 1e-5) * PX_SCALE;
  float k = clamp(-log2(fu * px), -1.0, 3.0);
  float kf = floor(k), kr = k - kf;
  return mix(eline(u * exp2(kf), w), eline(u * exp2(kf + 1.0), w), smoothstep(0.0, 1.0, kr));
}
void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vWorld);
  float key = max(dot(N, keyDir), 0.0);
  float ndv = max(dot(N, V), 0.0);
  // (only an edge turned toward the back light catches it: a floor seen low never goes hot)
  float rim = pow(1.0 - ndv, 2.2) * pow(sat(dot(N, rimDir) + 0.15), 1.5);
  float light = sat(key * tone + 0.04);
  float ar = along < 0.5 ? vUv.y : vUv.x, u = (along < 0.5 ? vUv.x : vUv.y) * rings, v = ar * rings * 0.4;
  // (a hand-cut wobble round the form: the rings never read as a machined hose)
  u += 0.3 * sin(ar * TAU * 2.0 + u * 0.013) + 0.1 * sin(ar * TAU * 7.0 + 1.7);
  float wA = pow(light, 1.25) * 0.9;
  float lines = max(elineLod(u, wA, 6.0), elineLod(v, sat(light * 1.6 - 0.95) * 0.7, 7.0));
  // (too dense to resolve, at a grazing angle: a tone)
  float fw = max(fwidth(u), fwidth(v) * 0.5) * PX_SCALE;
  lines = mix(lines, wA * 0.8, smoothstep(0.6, 1.2, fw));
  vec3 c = C_BONE * lines * 0.8;
  float rl = elineLod(u, sat(rim * 1.2) * 0.85, 6.0);
  c = mix(c, C_EMBER * 1.3 * max(rl, lines), smoothstep(0.08, 0.5, rim));
  c += C_SIGNAL * 0.8 * pow(rim, 3.0);
  c += glowCol * glow * (0.55 + 0.45 * ndv);
  c *= 1.0 - smoothstep(fogNear, fogFar, length(cameraPosition - vWorld));
  fragColor = vec4(c, 1.0);
}`;

export interface ScratchOpts {
  /** Toward the key light and toward the back light (world). */
  key: THREE.Vector3; rim: THREE.Vector3;
  /** Which uv runs along the form, so its lines ring it: 'u' for a tube, a torus, a knot; 'v' for a ball, a lathe, a cylinder. */
  along: 'u' | 'v';
  /** Lines along it at the base density (held near 6 px apart on screen from there). */
  rings: number;
  /** How much of the key it takes (1 a pale surface, 0.5 a dark one). */
  tone?: number;
  /** An emissive colour it glows in (an eye, a lamp), and how strongly. */
  glow?: RGB; glowK?: number;
  /** Where it fades into the black, by distance from the camera. */
  fog: [number, number];
}

/** A mesh's scratchboard material (dispose it with the mesh). */
export function scratchMaterial(o: ScratchOpts): THREE.RawShaderMaterial {
  return new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide,
    uniforms: {
      keyDir: { value: o.key.clone().normalize() }, rimDir: { value: o.rim.clone().normalize() },
      along: { value: o.along === 'u' ? 0 : 1 }, rings: { value: o.rings }, tone: { value: o.tone ?? 1 },
      glowCol: { value: new THREE.Vector3(...(o.glow ?? [0, 0, 0])) }, glow: { value: o.glow ? o.glowK ?? 1 : 0 },
      fogNear: { value: o.fog[0] }, fogFar: { value: o.fog[1] },
    },
  });
}

/** Which uv runs along a three.js geometry's form ('u' round a tube, a torus or a knot; 'v' up the rest). */
export function alongOf(g: THREE.BufferGeometry): 'u' | 'v' {
  return /^(Tube|Torus|TorusKnot)Geometry$/.test(g.type) ? 'u' : 'v';
}
