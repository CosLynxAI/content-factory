// Grounds for 2D plates: the sheet a plate is drawn on, registered to a Cam2D so it moves and zooms with the
// drawing. Never a flat colour: tooth, a light falling off to the edges, the sheet's own marks. The gold reels'
// range, not one house sheet:
//   'paper'   (default) an off-white page, its fibre grain and a soft vignette (villain-numbers' #E1E1E1 page)
//   'lined'   a cream notebook page with blue rules
//   'black'   black with a fine grain and a faint dust: the type card on black, one accent on it
//   'photo'   a real photo filling the frame (`photo` on render), dimmed, moving with the camera
//   'grid'    graph paper, 'dots' a dot matrix, 'plain' tooth only (with `colour`: a blueprint blue, a maroon card)
//   'mesh'    a live mesh gradient (after Paper Shaders' MeshGradient, Apache-2.0: up to 6 `colours` drifting on their own
//             orbits, weighted by inverse distance) mixed in oklab, the light field's mix, so its middles never grey
//   'horizon' a glow floor: a horizon line of light in `glow`, a lit perspective grid running toward it, fogged by distance
//   'texture' a real scanned surface (`texture: {albedo, normal}` on render, a CC0 set the scene loads), lit by the
//             ground's raking light; each `step` px cell takes the set turned, mirrored and shifted at random and blended
//             into its neighbours (no period shows: tests/_period.js measures it); with no set given, a procedural plaster
// `grain` sets the sheet's own tooth (paper fibre, print grain: held on the sheet, so it costs the encode nothing). A ground says what it is for the type on it: `ground.on` is 'bone' (draw in ink) or 'ink' (draw in bone).
//
//   const ground = new Ground();                                   // the off-white page
//   const card = new Ground({ kind: 'grid', colour: '#1E4FA0', step: 32 });   // blueprint blue, a white grid
//   render: ground.render(r, out, { t: f.t, cam, light: [540, 900], reveal: [x, y, radius] });
//   a photo: new Ground({ kind: 'photo', dim: 0.35 }).render(r, out, { t: f.t, cam, photo: this.photo });
//   a brand mesh: new Ground({ kind: 'mesh', colours: ['ink', 'signal', '#A855F7', 'bone'], speed: 0.2 });
//   a scan: new Ground({ kind: 'texture', colour: '#D9D2C3', step: 620 }).render(r, out, { t, cam, light, texture: { albedo, normal } });
import * as THREE from 'three';
import { FSPass, W, H, GROUND, clearRT } from '../gl';
import { hexToLinear } from '../util';
import { LIN, css, oklab, parseColour, BRANDED, type Colour } from '../palette';
import { litRamp } from './lightField';
import { setShotLight } from './shadow';
import { strokeGround } from '../stroke';
import type { Media } from '../media';
import type { Cam2D } from './cam2d';
import type { Surface } from './swatch';

export type GroundKind = 'paper' | 'lined' | 'black' | 'photo' | 'grid' | 'dots' | 'plain' | 'mesh' | 'horizon' | 'texture';

export interface GroundOpts {
  /** The sheet (default 'paper'). */
  kind?: GroundKind;
  /** grid, dots, plain: 'bone' a light sheet with ink lines (default), 'ink' a dark one with bone lines. paper and lined are light, black and photo dark. */
  polarity?: 'ink' | 'bone';
  /** The sheet's own colour ('#RRGGBB'; default the palette's bone for a light sheet, ink for a dark one): its lines take the polarity its lightness gives. */
  colour?: string;
  /** Minor grid step in sheet px (default 60; every fifth line is major); a lined page's rule pitch (default 64); a texture's cell (default 640); the horizon grid's spacing (default 140). */
  step?: number;
  /** mesh: 2-6 colours (roles or CSS; default the signal's lit ramp, litRamp). The channel's: black plus one hue, one family or a duotone. */
  colours?: Colour[];
  /** mesh: how fast its colours drift; horizon: how fast its grid runs toward the viewer (default 0.2; 0 holds it still). */
  speed?: number;
  /** horizon: its light (default the signal). */
  glow?: Colour;
  /** horizon: the horizon's height down the frame (0..1, default 0.6). */
  horizon?: number;
  /** texture: the scan's relief under the raking light (default 1; 0 flat). */
  relief?: number;
  /** Line strength 0..1 (default 1). */
  strength?: number;
  /** photo: how far it is dimmed toward black for the type over it (0..1, default 0.3). */
  dim?: number;
  /** The sheet's own grain (paper fibre, print tooth), held still on the sheet and moving with its camera: 1 the sheet's (default), 0 none, 2-3 a coarse print. The place for a texture; the post's grain is a look choice. */
  grain?: number;
}

const KIND: Record<GroundKind, number> = { grid: 0, dots: 1, plain: 2, paper: 3, lined: 4, black: 5, photo: 6, mesh: 7, horizon: 8, texture: 9 };
const MESH_MAX = 6;

const FRAG = /* glsl */ `
uniform vec3 camA; uniform vec3 camB;   // screen px (y down) -> sheet px
uniform float kind, dark, stepPx, strength, zoom, time, dim, hasPhoto, tooth;
uniform vec3 base;                      // the sheet's colour (linear)
uniform vec2 light; uniform float lightR;   // light pool centre (screen px) and radius
uniform vec3 lightTint;                      // a light's own colour spilling into the pool (linear, added; lightField's spill)
uniform vec3 reveal;                         // reveal centre (sheet px) and radius (< 0: all revealed)
uniform sampler2D photo; uniform vec4 photoFit;   // the photo, and its cover fit: [scale, centre x, centre y, aspect]
uniform vec3 meshLab[${MESH_MAX}]; uniform float meshN, speed;   // mesh: its colours in oklab
uniform vec3 glowCol; uniform float horizonY;                    // horizon
uniform sampler2D albedo, normalMap; uniform float hasSet, tinted, relief;   // texture: the scanned set
// mesh: a colour's place at t (Paper Shaders' MeshGradient orbits, Apache-2.0)
vec2 meshPos(int i, float t) {
  float a = float(i) * 0.37, b = 0.6 + fract(float(i) / 3.0) * 0.9, c = 0.8 + fract(float(i + 1) / 4.0);
  return 0.5 + 0.5 * vec2(sin(t * b + a), cos(t * c + a * 1.5));
}
// texture: one cell's take of the set (turned by a quarter, mirrored, shifted), its normal turned back into the sheet's
mat2 cellM(vec2 c) {
  float h = floor(hash12(c * 1.7 + 3.1) * 4.0), fl = hash12(c + 9.2) > 0.5 ? -1.0 : 1.0;
  mat2 r = h < 0.5 ? mat2(1.0, 0.0, 0.0, 1.0) : h < 1.5 ? mat2(0.0, 1.0, -1.0, 0.0) : h < 2.5 ? mat2(-1.0, 0.0, 0.0, -1.0) : mat2(0.0, -1.0, 1.0, 0.0);
  return r * mat2(fl, 0.0, 0.0, 1.0);
}
void cellTake(vec2 uv, vec2 cell, vec2 dx, vec2 dy, out vec3 a, out vec3 n) {
  mat2 m = cellM(cell);
  vec2 q = fract(m * uv + hash22(cell * 3.7 + 1.3)), gx = m * dx, gy = m * dy;
  a = toLinear(textureGrad(albedo, q, gx, gy).rgb);
  vec3 t = textureGrad(normalMap, q, gx, gy).rgb * 2.0 - 1.0;
  n = vec3(transpose(m) * t.xy, t.z);
}
void main() {
  vec2 sp = vec2(vUv.x * ${W.toFixed(1)}, (1.0 - vUv.y) * ${H.toFixed(1)});
  vec2 p = vec2(dot(camA, vec3(sp, 1.0)), dot(camB, vec3(sp, 1.0)));
  bool isDark = dark > 0.5;
  // tooth: a slow cloud and a fine grain, both fixed to the sheet (held: the grain of a texture is the ground's, never the post's)
  float cloud = fbm(p * 0.0018, 4);
  float grain = (hash12(floor(p * 1.5)) - 0.5) * tooth;
  vec3 col = base * (1.0 + 0.05 * cloud + (isDark ? 0.03 : 0.012) * grain);
  float d = length(sp - light) / max(1.0, lightR);
  if (kind > 8.5) {
    // texture: 4 neighbouring cells' takes blended over each cell's middle half (Inigo Quilez's texture repetition,
    // MIT, library/licences/MIT-iq.txt), the blend keeping the scan's own contrast (variance-preserving), then lit
    vec3 a, n;
    if (hasSet > 0.5) {
      vec2 uv = vec2(p.x, -p.y) / stepPx, dx = dFdx(uv), dy = dFdy(uv), iuv = floor(uv), b = smoothstep(0.25, 0.75, fract(uv));
      vec3 a0, a1, a2, a3, n0, n1, n2, n3;
      cellTake(uv, iuv, dx, dy, a0, n0); cellTake(uv, iuv + vec2(1.0, 0.0), dx, dy, a1, n1);
      cellTake(uv, iuv + vec2(0.0, 1.0), dx, dy, a2, n2); cellTake(uv, iuv + vec2(1.0, 1.0), dx, dy, a3, n3);
      vec4 w = vec4((1.0 - b.x) * (1.0 - b.y), b.x * (1.0 - b.y), (1.0 - b.x) * b.y, b.x * b.y);
      vec3 mean = toLinear(textureLod(albedo, vec2(0.5), 12.0).rgb);
      a = mean + (a0 * w.x + a1 * w.y + a2 * w.z + a3 * w.w - mean) / max(length(w), 1e-3);
      n = normalize(n0 * w.x + n1 * w.y + n2 * w.z + n3 * w.w);
      if (tinted > 0.5) a = base * max(a, 0.0) / max(mean, vec3(1e-3));
    } else {
      // no set given: a procedural plaster (trowel marks and pits), never a period
      vec2 e = vec2(1.5, 0.0);
      float h0 = fbm(p * 0.006, 5) + 0.35 * fbm(p * 0.03, 3);
      float hx = fbm((p + e.xy) * 0.006, 5) + 0.35 * fbm((p + e.xy) * 0.03, 3), hy = fbm((p - e.yx) * 0.006, 5) + 0.35 * fbm((p - e.yx) * 0.03, 3);
      n = normalize(vec3((h0 - hx) * 6.0, (h0 - hy) * 6.0, 1.0));
      a = base * (1.0 + 0.06 * h0);
    }
    n = normalize(vec3(n.xy * relief, n.z));
    // the raking light: low over the sheet from the light pool's side (a flat sheet lit as drawn)
    vec2 ld = light - sp; ld = vec2(ld.x, -ld.y) / max(length(ld), 1.0);
    vec3 L = normalize(vec3(ld, 0.32));
    col = max(a, 0.0) * mix(1.0, max(dot(n, L), 0.0) / L.z, 0.8) * (0.72 + 0.32 * exp(-d * d * 0.9));
  } else if (kind > 7.5) {
    // horizon: a line of light, the sky over it and the floor under it lit by it, a perspective grid on the floor running
    // toward it (faded where its cells shrink under a pixel: never a shimmer), the line and the near grid past 1.0 (bloom)
    float y = p.y - horizonY, above = max(-y, 0.0), below = max(y, 0.0);
    col = base + glowCol * (0.55 * exp(-above / ${(H * 0.14).toFixed(1)}) + 2.4 * exp(-abs(y) / ${(H * 0.006).toFixed(1)}));
    if (y > 0.0) {
      col = base * 0.7 + glowCol * (0.5 * exp(-below / ${(H * 0.08).toFixed(1)}) + 2.4 * exp(-below / ${(H * 0.006).toFixed(1)}));
      float z = ${(H * 0.2).toFixed(1)} / max(below, 0.5);
      vec2 g = vec2((p.x - ${(W / 2).toFixed(1)}) * z / stepPx, z * ${(H * 0.2).toFixed(1)} / stepPx + time * speed * 2.0);
      vec2 fw = fwidth(g), m = abs(fract(g + 0.5) - 0.5) / max(fw, 1e-4);
      float line = (1.0 - smoothstep(0.6, 1.6, m.x)) * (1.0 - smoothstep(0.15, 0.6, fw.x)) + (1.0 - smoothstep(0.6, 1.6, m.y)) * (1.0 - smoothstep(0.15, 0.6, fw.y));
      col += glowCol * min(line, 1.0) * strength * (0.35 + 1.6 * exp(-below / ${(H * 0.12).toFixed(1)})) * smoothstep(0.0, 6.0, below);
    }
    col *= 1.0 + 0.02 * grain;
  } else if (kind > 6.5) {
    // mesh: the colours' inverse-distance weights (Paper Shaders' MeshGradient: distorted, swirled), mixed in oklab
    vec2 uv = (p - vec2(${(W / 2).toFixed(1)}, ${(H / 2).toFixed(1)})) / ${Math.max(W, H).toFixed(1)} + 0.5;
    float tt = 0.5 * (time * speed + 41.5), rad = smoothstep(0.0, 1.0, length(uv - 0.5)), ctr = 1.0 - rad;
    for (float i = 1.0; i <= 2.0; i++) {
      uv.x += 0.85 * ctr / i * sin(tt + i * 0.4 * smoothstep(0.0, 1.0, uv.y)) * cos(0.2 * tt + i * 2.4 * smoothstep(0.0, 1.0, uv.y));
      uv.y += 0.85 * ctr / i * cos(tt + i * 2.0 * smoothstep(0.0, 1.0, uv.x));
    }
    uv = rot2(1.65 * rad) * (uv - 0.5) + 0.5;
    vec3 lab = vec3(0.0); float tw = 0.0;
    for (int i = 0; i < ${MESH_MAX}; i++) {
      if (float(i) >= meshN) break;
      float w = 1.0 / (pow(length(uv - meshPos(i, tt)), 3.5) + 1e-3);
      lab += meshLab[i] * w; tw += w;
    }
    col = sat(oklabInv(lab / tw)) * (1.0 + 0.025 * grain);
  } else if (kind > 5.5) {
    // a real photo, covering the frame on the sheet (it moves and zooms with the camera), dimmed for the type
    if (hasPhoto > 0.5) {
      vec2 ip = (p - vec2(${(W / 2).toFixed(1)}, ${(H / 2).toFixed(1)})) / photoFit.x + photoFit.yz;
      vec4 c = texture(photo, vec2(ip.x, 1.0 - ip.y / photoFit.w));
      col = toLinear(c.rgb / max(c.a, 1e-4));
    } else col = base;
    col *= (1.0 - dim) * (0.82 + 0.22 * exp(-d * d * 1.2));
    col *= 1.0 + 0.04 * grain;
  } else if (kind > 4.5) {
    // black: a near-black with a coarse grain and a faint dust, a soft pool where the type stands
    float dust = step(0.9985, hash12(floor(p * 0.5))) * 0.06;
    col = base * (0.8 + 0.5 * exp(-d * d * 1.4)) + vec3(0.012 * grain + dust);
  } else if (kind > 2.5) {
    // paper and lined: an off-white page, its fibres, darkening to the corners (#E1E1E1 to #AAAAAA)
    float fib = fbm(vec2(p.x * 0.004, p.y * 0.04), 3);
    col *= 1.0 + 0.02 * fib;
    col *= 0.7 + 0.33 * exp(-d * d * 0.9);
    if (kind > 3.5) {
      float lw = 1.4 / max(zoom, 0.2);
      float m = abs(fract(p.y / stepPx + 0.5) - 0.5) * stepPx;
      float rule = 1.0 - smoothstep(lw * 0.5, lw * 1.5, m);
      col = mix(col, vec3(0.16, 0.24, 0.55), rule * 0.42 * strength);
    }
  } else {
    // the light pool: the sheet is lit where the action is, falling off to the edges
    col *= isDark ? (0.55 + 0.75 * exp(-d * d * 1.6)) : (0.86 + 0.16 * exp(-d * d * 1.2));
    // grid or dots, anti-aliased in sheet px, revealed around the pen
    float lineW = 1.15 / max(zoom, 0.2);
    float g = 0.0;
    if (kind < 0.5) {
      vec2 m = abs(fract(p / stepPx + 0.5) - 0.5) * stepPx;
      vec2 M = abs(fract(p / (stepPx * 5.0) + 0.5) - 0.5) * stepPx * 5.0;
      float minor = 1.0 - smoothstep(lineW * 0.5, lineW * 1.5, min(m.x, m.y));
      float major = 1.0 - smoothstep(lineW, lineW * 2.4, min(M.x, M.y));
      g = max(minor * 0.45, major);
    } else if (kind < 1.5) {
      vec2 m = (fract(p / stepPx + 0.5) - 0.5) * stepPx;
      g = 1.0 - smoothstep(lineW * 1.2, lineW * 2.4, length(m));
    }
    float rev = reveal.z < 0.0 ? 1.0 : 1.0 - smoothstep(reveal.z * 0.85, reveal.z, length(p - reveal.xy));
    float hot = reveal.z < 0.0 ? 0.0 : exp(-abs(length(p - reveal.xy) - reveal.z * 0.92) / 18.0);
    vec3 line = isDark ? C_BONE * 0.16 : C_INK * 0.9;
    col = isDark ? col + line * g * strength * rev : mix(col, line, g * strength * 0.16 * rev);
    col += C_SIGNAL * hot * 0.25 * strength * (isDark ? 1.0 : 0.4);
  }
  // a light in the frame (a lightField's core) spills its own hue into the pool: the glow lands on the ground, not as a rectangle
  col += lightTint * exp(-d * d * 1.4);
  fragColor = vec4(col, 1.0);
}`;

/** Relative luminance of a linear colour. */
const lum = (c: number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;

/** A sheet to draw a 2D plate on: render() it first each frame (it fills `out`), then draw the plate over it. */
export class Ground {
  private pass: FSPass;
  /** What the type on it is drawn for: 'bone' on a light sheet (ink type), 'ink' on a dark one or a photo (bone type). */
  readonly on: Surface;

  constructor(o: GroundOpts = {}) {
    const kind = o.kind ?? 'paper';
    const mesh = (o.colours ?? litRamp('signal')).slice(0, MESH_MAX).map((c) => oklab(parseColour(c).lin));
    if (kind === 'mesh' && mesh.length < 2) throw new Error('Ground mesh: 2-6 colours');
    const fixed = kind === 'paper' || kind === 'lined' ? 'bone' : kind === 'black' || kind === 'photo' || kind === 'horizon' ? 'ink' : kind === 'mesh' ? (mesh.reduce((a, c) => a + c[0], 0) / mesh.length < 0.6 ? 'ink' : 'bone') : null;
    // (a sheet's colour: given, or the palette's paper or near-black, a brand's own dark; a given colour's own lightness sets its lines)
    const col = o.colour ? hexToLinear(o.colour) : kind === 'black' || kind === 'horizon' ? (BRANDED ? [...LIN.ink] as [number, number, number] : [0.004, 0.004, 0.006] as [number, number, number]) : null;
    const dark = col ? lum(col) < 0.18 : (fixed ?? o.polarity ?? 'bone') === 'ink';
    this.on = fixed ?? (dark ? 'ink' : 'bone');
    this.pass = new FSPass(FRAG, {
      camA: { value: [1, 0, 0] }, camB: { value: [0, 1, 0] },
      kind: { value: KIND[kind] }, dark: { value: dark ? 1 : 0 },
      stepPx: { value: o.step ?? (kind === 'lined' ? 64 : kind === 'texture' ? 640 : kind === 'horizon' ? 140 : 60) }, strength: { value: o.strength ?? 1 }, zoom: { value: 1 }, time: { value: 0 },
      dim: { value: o.dim ?? 0.3 }, tooth: { value: o.grain ?? 1 }, hasPhoto: { value: 0 }, photo: { value: null }, photoFit: { value: [1, 0, 0, 1] },
      base: { value: col ?? baseOf(dark) },
      light: { value: [W / 2, H * 0.47] }, lightR: { value: H * 0.55 }, lightTint: { value: [0, 0, 0] }, reveal: { value: [0, 0, -1] },
      meshLab: { value: [...mesh, ...Array.from({ length: MESH_MAX - mesh.length }, () => [0, 0, 0])].flat() }, meshN: { value: mesh.length }, speed: { value: o.speed ?? 0.2 },
      glowCol: { value: parseColour(o.glow ?? 'signal').lin }, horizonY: { value: H * (o.horizon ?? 0.6) },
      albedo: { value: null }, normalMap: { value: null }, hasSet: { value: 0 }, tinted: { value: o.colour ? 1 : 0 }, relief: { value: o.relief ?? 1 },
    });
  }

  /**
   * Draws the sheet into `out` (overwriting it). cam: the plate's camera (the sheet moves with it);
   * light: the light pool's centre on screen (px) and its radius (omitted: just above the centre, radius
   * 0.55 of the frame's height, whatever an earlier call gave: every frame is a function of its own
   * call); reveal: [x, y, r] in sheet px (the grid shows within r of x, y, with a hot front), omitted = all of it;
   * depth: the sheet's depth under the camera (default 1: it moves with the drawing; 0.5-0.8 a far ground the
   * drawing floats over, moving and zooming less: Cam2D's parallax); photo: the picture of a 'photo' ground
   * (until it is given, the sheet's colour); lightTint: a light's own colour (linear) added into the pool, as a
   * lightField's spill gives it (`field.groundLight()`: its light and lightTint together); texture: the scanned set (albedo
   * and an OpenGL normal map, loaded with loadImage; the texture kind's raking light comes from `light`).
   */
  render(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, o: { t: number; cam?: Cam2D; light?: [number, number, number?]; lightTint?: [number, number, number]; reveal?: [number, number, number]; depth?: number; photo?: Media | null; texture?: { albedo: Media; normal: Media } | null }) {
    // (an entry with `ground: 'none'` is a layer over other pictures: no sheet under it)
    if (GROUND.none) { clearRT(r, out, [0, 0, 0], 0); return; }
    const u = this.pass.u;
    strokeGround(lum(u.base!.value as number[]));
    const inv = o.cam ? o.cam.inverse(o.t, o.depth) : ([[1, 0, 0], [0, 1, 0]] as const);
    (u.camA!.value as number[]).splice(0, 3, ...inv[0]);
    (u.camB!.value as number[]).splice(0, 3, ...inv[1]);
    u.zoom!.value = o.cam ? o.cam.view(o.t, o.depth).z : 1;
    u.time!.value = o.t;
    u.light!.value = o.light ? [o.light[0], o.light[1]] : [W / 2, H * 0.47];
    u.lightR!.value = o.light?.[2] ?? H * 0.55;
    // (the shot's light: every 2D kit's shadow drawn over this sheet falls from it, in the sheet's own shade)
    setShotLight(u.light!.value as [number, number], u.lightR!.value as number, css(u.base!.value as [number, number, number]));
    u.lightTint!.value = o.lightTint ?? [0, 0, 0];
    u.reveal!.value = o.reveal ?? [0, 0, -1];
    const set = o.texture;
    u.hasSet!.value = set ? 1 : 0;
    if (set) {
      // (repeat, set before the set's first upload; the shader wraps its own coordinates too)
      for (const m of [set.albedo, set.normal]) m.tex.wrapS = m.tex.wrapT = THREE.RepeatWrapping;
      u.albedo!.value = set.albedo.tex; u.normalMap!.value = set.normal.tex;
    }
    const m = o.photo;
    u.hasPhoto!.value = m ? 1 : 0;
    if (m) {
      // (cover: the frame filled, the photo's middle at the frame's; fit = [screen px a photo px, centre in photo px, h / w])
      const s = Math.max(W / m.w, H / m.h);
      u.photo!.value = m.tex;
      u.photoFit!.value = [s * m.w, 0.5, 0.5 * (m.h / m.w), m.h / m.w];
    }
    this.pass.render(r, out);
  }

  dispose() { this.pass.dispose(); }
}

/** The palette's sheet (linear): paper is bone a shade down, a dark sheet between ink and ink2. */
function baseOf(dark: boolean) {
  if (!dark) return LIN.bone.map((v) => v * 0.93);
  return LIN.ink.map((v, i) => v + (LIN.ink2[i]! - v) * 0.55);
}
