// The light veil: a sheet of light on dark, seen edge-on as one sharp, white-hot line with a soft falloff, the sheet
// rising off it and dissolving into fine stipple grain (sparkle dust), a fainter fold behind it out of focus for depth,
// its edges fringed in the ramp's own hues where the light is offset per tap (a lens's chromatic fringe, in the palette).
//   placement  `at` the sheet's centre, `angle` its direction (deg, screen: 0 runs right, -90 up; the sheet rises on its
//              left-hand side), `curve` its bend, `length` where it fades off along itself: on 9:16 a composed diagonal or
//              a vertical sheet, never a 16:9 picture's centre crop (defaultVeil gives each frame its own)
//   light      `thickness` the core (px), `spread` how far the sheet rises off it (px), `glow` the core's soft halo,
//              `grain` 0..1 how much of the sheet is dust (0 smooth, 1 all stipple), `fringe` 0..1 the per-tap offset
//   colour     `ramp` 3-6 stops dark to light from the channel's palette roles (default litRamp('signal')), mixed in oklab;
//              the core takes its light end past 1.0 (the post's bloom), the sheet its middle, the fringes and some dust
//              its most saturated stop and its second lightest: one family or a duotone, never a rainbow
//   t          slow organic motion from the frame clock only (`speed`; 0 holds it still), its noise seeded (`seed`)
// lumaAt(x, y) is its light without the grain at the last rendered t, for placing type in its dark (as LightField's).
//
//   const veil = new Veil({ ...defaultVeil(), ramp: litRamp('signal') });
//   render: veil.render(r, out, { t: f.pt });   then any layer over it (type, a HyperFrames beat's frames)
import * as THREE from 'three';
import { FSPass, W, H, GROUND, makeRT } from '../gl';
import { oklab, oklch, parseColour, type Colour } from '../palette';
import { clamp } from '../util';
import { litRamp } from './lightField';
import type { Cam2D } from './cam2d';

type P = [number, number];
type RGB = [number, number, number];

export interface VeilOpts {
  /** The sheet's centre (screen px; default defaultVeil's for this frame). */
  at?: P;
  /** Its direction in degrees (0 runs right, -90 up); the sheet rises on the line's left-hand side. */
  angle?: number;
  /** Its bend as a share of the frame's shorter side (0 straight; default 0.08). */
  curve?: number;
  /** The core's thickness (px). */
  thickness?: number;
  /** How far the sheet rises off the core (px). */
  spread?: number;
  /** Where it fades out along itself, each way from `at` (px). */
  length?: number;
  /** 0..1: the core's soft halo (default 0.5). */
  glow?: number;
  /** 0..1: how much of the sheet dissolves into stipple dust (default 0.85). */
  grain?: number;
  /** 0..1: the chromatic offset of the fringe taps (default 0.5). */
  fringe?: number;
  /** Motion rate (default 0.35; 0 holds it still). */
  speed?: number;
  seed?: number;
  /** 3-6 stops dark to light (palette roles or CSS); default litRamp('signal'). */
  ramp?: Colour[];
}

/** The placement that composes the sheet in this frame: a rising diagonal on a tall frame, a low wide sweep on a wide one. */
export function defaultVeil(w = W, h = H): Required<Pick<VeilOpts, 'at' | 'angle' | 'curve' | 'thickness' | 'spread' | 'length'>> {
  const s = Math.min(w, h);
  return h > w
    ? { at: [w * 0.5, h * 0.6], angle: -58, curve: 0.1, thickness: s * 0.015, spread: h * 0.16, length: h * 0.55 }
    : { at: [w * 0.5, h * 0.66], angle: -6, curve: 0.1, thickness: s * 0.012, spread: h * 0.24, length: w * 0.5 };
}

const MAX_STOPS = 6;

/**
 * The ramp as the shader takes it: its stops in oklab, lightness rising, and the two fringe tints (linear, scaled to one
 * luma): its most saturated stop and its second lightest, each a stop of the ramp. @internal (the palette test reads it)
 */
export function veilTones(ramp: Colour[]): { stops: RGB[]; fringe: [RGB, RGB] } {
  if (ramp.length < 3 || ramp.length > MAX_STOPS) throw new Error(`veil: a ramp has 3-${MAX_STOPS} stops (got ${ramp.length})`);
  const lin = ramp.map((c) => parseColour(c).lin).sort((a, b) => oklab(a)[0] - oklab(b)[0]);
  const sat = lin.slice(1).reduce((a, b) => (oklch(b)[1] > oklch(a)[1] ? b : a));
  const unit = (c: RGB): RGB => { const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; return c.map((v) => v / Math.max(y, 1e-4)) as RGB; };
  return { stops: lin.map(oklab), fringe: [unit(sat), unit(lin[lin.length - 2]!)] };
}

const FRAG = /* glsl */ `
uniform vec3 camA; uniform vec3 camB;
uniform vec2 at, dir; uniform float curve, thick, spread, len, glow, grain, fringe, speed, time, seed, flatOut;
uniform vec3 stops[${MAX_STOPS}]; uniform int nStops; uniform vec3 tintA, tintB;
const float S = ${Math.min(W, H).toFixed(1)};
vec3 rampAt(float x) {
  float f = sat(x) * float(nStops - 1);
  int i = min(int(floor(f)), nStops - 2);
  return max(oklabInv(mix(stops[i], stops[i + 1], f - float(i))), 0.0);
}
// the spine's offset across the sheet (in S) at u along it: a slow wave and a seeded noise, turning with the clock
float spine(float u, float ph) {
  return curve * (0.7 * sin(u * 2.3 + ph * 0.8 + seed * 1.7) + 0.3 * snoise(vec2(u * 0.9 + seed * 3.1, ph * 0.3)));
}
// the core and its halo at signed distance x (px) from the spine: a sharp gaussian line, its halo soft on the sheet's
// side and cut short on the far side (the sheet's lit edge seen from its dark side: the terminator that makes a surface)
float lineOf(float x, float th) {
  float back = x < 0.0 ? 3.0 : 1.0;
  return 1.3 * exp(-x * x / (th * th)) + 0.8 * exp(-x * x / (th * th * 5.0)) + glow * 0.6 * exp(-abs(x) * back / (th * 2.5)) + glow * 0.1 * exp(-abs(x) * back * back / (th * 10.0));
}
void main() {
  vec2 sp = vec2(vUv.x * ${W.toFixed(1)}, (1.0 - vUv.y) * ${H.toFixed(1)});
  vec2 p = vec2(dot(camA, vec3(sp, 1.0)), dot(camB, vec3(sp, 1.0)));
  vec2 nrm = vec2(dir.y, -dir.x);   // the line's left-hand side: the side the sheet rises on
  float u = dot(p - at, dir) / S, v = dot(p - at, nrm) / S, ph = time * speed;
  float y = spine(u, ph), dy = (spine(u + 0.004, ph) - spine(u - 0.004, ph)) / 0.008;
  float x = (v - y) * S * inversesqrt(1.0 + dy * dy);   // px off the spine, + on the sheet's side
  // along the sheet: it fades off its ends, and swells where it turns toward us (thicker, brighter: depth)
  float env = smoothstep(1.0, 0.25, abs(u * S / len));
  float near = 0.62 + 0.38 * sin(u * 1.7 - ph * 0.45 + seed * 2.3);
  float th = thick * (0.7 + 0.5 * near), lit0 = env * (0.55 + 0.45 * near);
  float core = lineOf(x, th) * lit0;
  // the sheet: densest just off the core and thinning up, folded by a slow warp, combed into faint rays along it
  float fold = fbm(vec2(u * 2.6 + seed * 5.3, x / spread * 1.4 - ph * 0.22), 3);
  float hx = max(x + fold * spread * 0.2, 0.0);
  float rays = 0.5 + 0.5 * snoise(vec2(u * 3.2 + fold * 0.5, ph * 0.15 + seed * 7.1));
  float sheet = smoothstep(-th, th * 2.0, x) * (1.3 * exp(-hx / (spread * 0.22)) + 0.15 * exp(-hx / (spread * 0.7))) * (0.45 + 0.55 * rays) * 0.38;
  sheet = (sheet + 0.05 * exp(min(x, 0.0) / (th * 3.0))) * env;   // and a few motes just under the line
  // the fold behind: a second sheet further up the same side, out of focus: smoky, with few motes
  float gx = x - spread * (0.95 + 0.2 * sin(u * 1.9 + ph * 0.5 + seed * 4.1));
  float ghost = 0.26 * exp(-gx * gx / (spread * spread * 0.06)) * (0.65 + 0.35 * rays) * env;
  // the chromatic taps: the core seen offset to each side, the excess on each side in its fringe tint
  float d = fringe * th * 1.6;
  float cA = lineOf(x - d, th) * lit0, cB = lineOf(x + d, th) * lit0;
  // the dust: the sheet's light as sparse dots on the pixel grid, each lit with the chance its light gives it, its
  // brightness spread so a few sparkle past white (about unbiased: the mean stays the smooth sheet's); dots drift
  // slowly along the sheet
  float g = flatOut > 0.5 ? 0.0 : grain, gc = g * smoothstep(th * 0.5, th * 2.0, abs(x));
  vec2 cell = floor(sp - dir * time * 5.0 * speed);
  float h1 = hash12(cell + seed * 17.0), h2 = hash12(cell * 1.31 + seed * 3.0 + 9.7), h3 = hash12(cell * 0.71 + seed + 4.3);
  float dens = sheet + 0.4 * ghost + 0.15 * core * gc / max(g, 1e-3);
  float lit = step(h1, dens) * (0.35 + 1.6 * h2 * h2);
  float smooth_ = core * (1.0 - 0.3 * gc) + sheet * (1.0 - g) + ghost * (1.0 - 0.4 * g);
  // its colour: the ramp by the light's strength from its middle up (dim light deep, the core its light end), the
  // smoke of the fold paler, the dust near the light end with a fringe tint one dot in three; the ground the ramp's foot
  vec3 tone = rampAt(0.3 + 0.7 * (1.0 - exp(-smooth_ * 0.9)));
  vec3 hue = tone / max(luma(tone), 1e-3), smoke = rampAt(0.7), dust = rampAt(0.92);
  smoke /= max(luma(smoke), 1e-3); dust /= max(luma(dust), 1e-3);
  vec3 dotHue = h3 < 0.17 ? tintA : h3 < 0.34 ? tintB : dust;
  vec3 col = rampAt(0.0) + hue * (smooth_ - ghost * (1.0 - 0.4 * g)) + smoke * ghost * (1.0 - 0.4 * g) + dotHue * g * lit
    + fringe * 0.6 * (tintA * max(cA - core, 0.0) + tintB * max(cB - core, 0.0));
  if (flatOut < 0.5) {
    vec3 s = toSRGB(max(col, 0.0));
    s += tpdf(gl_FragCoord.xy, seed) / 255.0;   // the dark falloff never bands in the 8-bit encode
    col = toLinear(max(s, 0.0));
  }
  fragColor = vec4(col, 1.0);
}`;

const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** The luma map's size (logical px per cell: 10). */
const MAP_W = Math.ceil(W / 10), MAP_H = Math.ceil(H / 10);

/** A light veil: render() it as the ground (it fills the frame), then what goes over it. */
export class Veil {
  private pass: FSPass;
  private r: THREE.WebGLRenderer | null = null;
  private map: { t: number; luma: Float32Array } | null = null;
  private mapRT: THREE.WebGLRenderTarget | null = null;

  constructor(o: VeilOpts = {}) {
    const d = defaultVeil(), a = ((o.angle ?? d.angle) * Math.PI) / 180, tones = veilTones(o.ramp ?? litRamp('signal'));
    const stops = tones.stops.flat();
    while (stops.length < MAX_STOPS * 3) stops.push(0);
    this.pass = new FSPass(FRAG, {
      camA: { value: [1, 0, 0] }, camB: { value: [0, 1, 0] },
      at: { value: o.at ?? d.at }, dir: { value: [Math.cos(a), Math.sin(a)] }, curve: { value: o.curve ?? d.curve },
      thick: { value: Math.max(1, o.thickness ?? d.thickness) }, spread: { value: Math.max(8, o.spread ?? d.spread) }, len: { value: Math.max(50, o.length ?? d.length) },
      glow: { value: clamp(o.glow ?? 0.5) }, grain: { value: clamp(o.grain ?? 0.85) }, fringe: { value: clamp(o.fringe ?? 0.5) },
      speed: { value: Math.max(0, o.speed ?? 0.35) }, time: { value: 0 }, seed: { value: o.seed ?? 1 }, flatOut: { value: 0 },
      stops: { value: stops }, nStops: { value: tones.stops.length }, tintA: { value: tones.fringe[0] }, tintB: { value: tones.fringe[1] },
    });
  }

  /** Draws the veil into `out` at t (the frame clock; cam: the sheet's camera, as Ground's). */
  render(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, o: { t: number; cam?: Cam2D; depth?: number }) {
    if (GROUND.none) return; // (a ground: an overlay rendered with alpha has none)
    this.r = r;
    const u = this.pass.u, inv = o.cam ? o.cam.inverse(o.t, o.depth) : ([[1, 0, 0], [0, 1, 0]] as const);
    (u.camA!.value as number[]).splice(0, 3, ...inv[0]);
    (u.camB!.value as number[]).splice(0, 3, ...inv[1]);
    u.time!.value = o.t;
    this.pass.render(r, out);
  }

  /** The veil's light (linear luma, the grain left out) at screen px (x, y) at the last rendered t; 0 before a render. */
  lumaAt(x: number, y: number): number {
    const r = this.r, t = this.pass.u.time!.value as number;
    if (!r) return 0;
    if (this.map?.t !== t) this.map = { t, luma: this.renderMap(r) };
    const m = this.map.luma;
    const fx = clamp(x / 10 - 0.5, 0, MAP_W - 1), fy = clamp(y / 10 - 0.5, 0, MAP_H - 1), x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(MAP_W - 1, x0 + 1), y1 = Math.min(MAP_H - 1, y0 + 1);
    const at = (i: number, j: number) => m[(MAP_H - 1 - j) * MAP_W + i]!; // (the target's rows run up from the bottom)
    const a = fx - x0, b = fy - y0;
    return (at(x0, y0) * (1 - a) + at(x1, y0) * a) * (1 - b) + (at(x0, y1) * (1 - a) + at(x1, y1) * a) * b;
  }

  private renderMap(r: THREE.WebGLRenderer) {
    const was = r.getRenderTarget(), u = this.pass.u;
    this.mapRT ??= makeRT(MAP_W, MAP_H, { depthBuffer: false, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, pxScale: 1 });
    u.flatOut!.value = 1;
    this.pass.render(r, this.mapRT, true);
    u.flatOut!.value = 0;
    const buf = new Float32Array(MAP_W * MAP_H * 4), luma = new Float32Array(MAP_W * MAP_H);
    r.readRenderTargetPixels(this.mapRT, 0, 0, MAP_W, MAP_H, buf);
    r.setRenderTarget(was);
    for (let i = 0; i < luma.length; i++) luma[i] = lum(buf[i * 4]!, buf[i * 4 + 1]!, buf[i * 4 + 2]!);
    return luma;
  }

  dispose() { this.pass.dispose(); this.mapRT?.dispose(); }
}
