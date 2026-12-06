// The light kit: what emits light in a frame, each a pure function of t (seek-safe), drawn additively in HDR (its core
// past 1.0) and into the glow pass (gl.ts PASSES), so the post gives it a white-hot core and a wide halo in its own hue.
//   stars(lb, t, o)   a starfield flying at the viewer; `warp` 0..1 stretches each star into a light-speed streak (LineBatch)
//   Flare             a lens flare from a source: a white core with rays, an anamorphic line, a halo ring, ghosts along
//                     the axis through the frame's centre (after three's Lensflare, MIT, as one 2D/HDR pass)
//   GodRays           shafts from a source: a radial blur of a picture's bright parts toward it (a light layer with its
//                     occluders drawn black: a word, a skyline, bars)
//   Orb               a glowing sphere, its rim lit, with tilted orbit rings passing in front and behind it, a bead on each
//   Sweep             a light sweep: a soft band with a hot line crossing a rect or a layer's drawing (its alpha), once
// Colours are the channel's (roles or CSS): one hue and its white core, never a rainbow.
//
//   stars(this.lb, f.t, { warp: ease.inCubic(k), tint: 'signal' }); this.lb.render(r, out); emitInto(r, (g) => this.lb.render(r, g));
//   this.flare.render(r, out, { at: [540, 700], t: f.t, tint: 'signal' });
//   this.rays.render(r, this.lightLayer.texture, out, { at: [880, 300], tint: 'ember' });
//   this.orb.render(r, out, { at: [540, 860], radius: 150, t: f.t, tint: 'signal' });
//   this.sweep.render(r, out, { t: f.t, t0: hit, rect: [90, 700, 900, 300], mask: this.type.texture });
import * as THREE from 'three';
import { FSPass, W, H, setBlend, passFrame, passTarget } from '../gl';
import type { LineBatch } from '../lines';
import { parseColour, type Colour } from '../palette';
import { clamp, ease, mulberry32 } from '../util';

type P = [number, number];
type Rect = [number, number, number, number];

/** Draws into the glow pass on the sub-frames that write it (gl.ts passFrame): `draw` gets the pass's target. */
export function emitInto(r: THREE.WebGLRenderer, draw: (glow: THREE.WebGLRenderTarget) => void) {
  if (!passFrame()) return;
  const was = r.getRenderTarget();
  draw(passTarget('glow'));
  r.setRenderTarget(was);
}

export interface StarOpts {
  /** Stars (default 900). */
  n?: number;
  seed?: number;
  /** The vanishing point, screen px (default the frame's centre). */
  at?: P;
  /** Depth crossed a second, 0..1 of the field (default 0.12: a cruise; 0.6 and up a jump). */
  speed?: number;
  /** 0..1: the streak's length, a star stretched over the depth it crosses in `warp` s of travel (1: light speed). */
  warp?: number;
  /** The stars' colour (default bone); a near star burns white. */
  tint?: Colour;
  /** A near star's width in px (default 3). */
  size?: number;
}

/** A starfield at t (pure in t): every star at its depth, its streak toward the viewer `warp` long. Render `lb` after. */
export function stars(lb: LineBatch, t: number, o: StarOpts = {}) {
  const n = o.n ?? 900, rnd = mulberry32(o.seed ?? 7), [cx, cy] = o.at ?? [W / 2, H / 2], speed = o.speed ?? 0.12, warp = clamp(o.warp ?? 0);
  const tint = parseColour(o.tint ?? 'bone').lin, size = o.size ?? 3, F = Math.max(W, H) * 0.08;
  // (a star's depth runs 1 -> 0.04 and wraps: it reaches the viewer and is born again far away, its x and y kept)
  const proj = (x: number, y: number, z: number): P => [cx + (x * F) / z, cy + (y * F) / z];
  for (let i = 0; i < n; i++) {
    const x = (rnd() * 2 - 1) * 9, y = (rnd() * 2 - 1) * 16, z0 = rnd();
    const z = 0.04 + 0.96 * (1 - (((z0 + t * speed) % 1) + 1) % 1);
    const head = proj(x, y, z), tail = proj(x, y, Math.min(1, z + warp * 0.35 * (0.2 + speed)));
    const near = 1 - z, k = near * near;
    if (head[0] < -50 || head[0] > W + 50 || head[1] < -50 || head[1] > H + 50) continue;
    const hot = clamp(k * 1.4), rgb: [number, number, number] = [0, 1, 2].map((c) => (tint[c]! + (1 - tint[c]!) * hot) * (0.25 + 2.2 * k)) as [number, number, number];
    lb.seg2(tail[0], tail[1], head[0], head[1], Math.max(0.6, size * (0.25 + near)), rgb, clamp(0.25 + near));
  }
}

/** An additive full-frame pass (into `out`, and at `emit` of its strength into the glow pass). */
class Additive {
  pass: FSPass;
  constructor(frag: string, u: Record<string, THREE.IUniform>) {
    this.pass = new FSPass(frag, { amt: { value: 1 }, ...u }, { blending: THREE.CustomBlending, transparent: true });
    setBlend(this.pass.mat, 'add');
  }
  protected draw(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, amt: number, emit: number) {
    this.pass.u.amt!.value = amt;
    this.pass.render(r, out);
    if (emit > 0) emitInto(r, (g) => { this.pass.u.amt!.value = amt * emit; this.pass.render(r, g); });
  }
  dispose() { this.pass.dispose(); }
}

const PX = /* glsl */ `vec2 px() { return vec2(vUv.x * ${W.toFixed(1)}, (1.0 - vUv.y) * ${H.toFixed(1)}); }`;

/** A lens flare from `at` (screen px): render each frame it shows; `amt` its strength (fade it in and out). */
export class Flare extends Additive {
  constructor() {
    super(/* glsl */ `
      uniform vec2 src; uniform vec3 tint; uniform float amt, time, rays, seed;
      ${PX}
      void main() {
        vec2 p = px(), c = vec2(${(W / 2).toFixed(1)}, ${(H / 2).toFixed(1)}), axis = c - src;
        float d = length(p - src), a = atan(p.y - src.y, p.x - src.x);
        // the core: a white-hot point inside a glare in the light's hue
        vec3 col = vec3(1.0) * 5.0 * exp(-d / ${(H * 0.004).toFixed(2)}) + tint * (2.5 * exp(-d / ${(H * 0.012).toFixed(2)}) + 0.5 * exp(-d / ${(H * 0.07).toFixed(2)}));
        // rays: a few long spokes and many fine ones, turning slowly
        float spokes = pow(0.5 + 0.5 * cos(a * rays + time * 0.15 + seed), 30.0) + 0.5 * pow(0.5 + 0.5 * snoise(vec2(a * 9.0, seed + time * 0.05)), 8.0);
        col += mix(tint, vec3(1.0), 0.6) * spokes * exp(-d / ${(H * 0.1).toFixed(2)}) * 1.4;
        // the anamorphic line through it
        col += mix(tint, vec3(1.0), 0.3) * exp(-abs(p.y - src.y) / 2.2) * exp(-abs(p.x - src.x) / ${(W * 0.4).toFixed(1)}) * 1.6;
        // a halo ring round it
        col += tint * 0.14 * exp(-abs(d - ${(H * 0.2).toFixed(1)}) / ${(H * 0.008).toFixed(2)});
        // ghosts on the axis through the centre: discs brighter at their rims, the far ones larger and fainter
        for (int i = 0; i < 6; i++) {
          float fi = float(i), k = -0.35 + fi * 0.42 + 0.1 * sin(fi * 3.1 + seed), sz = ${(H * 0.02).toFixed(1)} * (1.0 + fi * fi * 0.35);
          float gd = length(p - (src + axis * k)) / sz;
          float disc = (1.0 - smoothstep(0.9, 1.0, gd)) * (0.35 + 0.65 * smoothstep(0.4, 1.0, gd));
          col += mix(tint, vec3(1.0), 0.15 * fi) * disc * 0.09 / (1.0 + fi * 0.4);
        }
        fragColor = vec4(col * amt, 0.0);
      }`, { src: { value: [0, 0] }, tint: { value: [1, 1, 1] }, time: { value: 0 }, rays: { value: 6 }, seed: { value: 1 } });
  }
  /** `amt` 0..1+ (default 1), `rays` the long spokes (default 6), `emit` its share in the glow pass (default 0.35). */
  render(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, o: { at: P; t: number; tint?: Colour; amt?: number; rays?: number; seed?: number; emit?: number }) {
    const u = this.pass.u;
    u.src!.value = o.at; u.tint!.value = parseColour(o.tint ?? 'signal').lin; u.time!.value = o.t; u.rays!.value = o.rays ?? 6; u.seed!.value = o.seed ?? 1;
    this.draw(r, out, o.amt ?? 1, o.emit ?? 0.35);
  }
}

/** Shafts of light from `at` through a picture's bright parts (a light layer, its occluders black): added over `out`. */
export class GodRays extends Additive {
  constructor() {
    super(/* glsl */ `
      uniform sampler2D src; uniform vec2 at; uniform vec3 tint; uniform float amt, density, decay, floor0;
      void main() {
        vec2 s = vec2(at.x / ${W.toFixed(1)}, 1.0 - at.y / ${H.toFixed(1)}), dt = (vUv - s) * density / 72.0;
        // (each pixel's march starts a hashed fraction of a step in: the steps never show as rings)
        vec2 uv = vUv - dt * hash12(gl_FragCoord.xy);
        vec3 sum = vec3(0.0); float k = 1.0;
        for (int i = 0; i < 72; i++) { sum += max(texture(src, uv).rgb - floor0, 0.0) * k; k *= decay; uv -= dt; }
        fragColor = vec4(sum / 24.0 * tint * amt, 0.0);
      }`, { src: { value: null }, at: { value: [0, 0] }, tint: { value: [1, 1, 1] }, density: { value: 0.9 }, decay: { value: 0.965 }, floor0: { value: 0.2 } });
  }
  /**
   * `src` the light picture (a Layer2D's texture), `density` how far the shafts reach (0..1, default 0.9), `floor` the light
   * under which nothing casts (default 0.2). `emit` defaults to 0: the shafts are already the light's halo, and the glow
   * pass is added over everything drawn after them (the word that casts them).
   */
  render(r: THREE.WebGLRenderer, src: THREE.Texture, out: THREE.WebGLRenderTarget, o: { at: P; tint?: Colour; amt?: number; density?: number; floor?: number; emit?: number }) {
    const u = this.pass.u;
    u.src!.value = src; u.at!.value = o.at; u.tint!.value = parseColour(o.tint ?? 'bone').lin; u.density!.value = clamp(o.density ?? 0.9); u.floor0!.value = o.floor ?? 0.2;
    this.draw(r, out, o.amt ?? 1, o.emit ?? 0);
  }
}

/** A glowing orb with orbit rings at `at`, `radius` px: the rings turn with t, a bead travelling on each. */
export class Orb extends Additive {
  constructor() {
    super(/* glsl */ `
      uniform vec2 c; uniform float R, time, rings, tilt, spin; uniform vec3 tint; uniform float amt;
      ${PX}
      void main() {
        vec2 q = (px() - c) / R;
        float d = length(q);
        vec3 col = vec3(0.0);
        bool inside = d < 1.0;
        if (inside) {
          // the sphere: dark in its middle, its rim burning toward white (a light seen through glass), a soft core
          float z = sqrt(1.0 - d * d), rim = pow(1.0 - z, 2.5);
          col = tint * (0.06 + 1.8 * rim) + vec3(1.0) * pow(rim, 4.0) * 1.5 + tint * 0.35 * exp(-d * 3.0);
        }
        col += tint * 0.45 * exp(-max(d - 1.0, 0.0) * 5.0) * (inside ? 0.0 : 1.0);
        // the rings: ellipses tilted toward the viewer, each turned on its own; their far half hidden by the sphere
        for (int j = 0; j < 4; j++) {
          if (float(j) >= rings) break;
          float fj = float(j), rr = 1.45 + 0.42 * fj, ang = 0.35 * fj - 0.25 + 0.04 * sin(time * 0.3 + fj);
          vec2 e = rot2(ang) * q;
          float k = tilt * (1.0 - 0.18 * fj);
          float ed = abs(length(vec2(e.x, e.y / k)) - rr) * k * R;
          bool far = e.y < 0.0;
          if (far && inside) continue;
          float line = exp(-ed / 1.4) * 1.3 + exp(-ed / 9.0) * 0.18;
          // a bead on the ring, travelling with t
          float th = time * spin * (1.0 + 0.35 * fj) + fj * 2.1;
          vec2 b = vec2(rr * cos(th), rr * sin(th) * k);
          if (b.y < 0.0 && length(b) < 1.0) { col += tint * line * 0.8; continue; }
          float bd = length(e - b) * R;
          col += mix(tint, vec3(1.0), 0.35) * line * 0.8 + (vec3(1.0) * 3.0 * exp(-bd / 3.0) + tint * exp(-bd / 14.0));
        }
        fragColor = vec4(col * amt, 0.0);
      }`, { c: { value: [0, 0] }, R: { value: 100 }, time: { value: 0 }, rings: { value: 3 }, tilt: { value: 0.28 }, spin: { value: 0.6 }, tint: { value: [1, 1, 1] } });
  }
  /** `rings` 0-4 (default 3), `tilt` how open the rings are (0.1 edge on, 1 face on; default 0.28), `spin` the beads' speed (default 0.6). */
  render(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, o: { at: P; radius: number; t: number; tint?: Colour; rings?: number; tilt?: number; spin?: number; amt?: number; emit?: number }) {
    const u = this.pass.u;
    u.c!.value = o.at; u.R!.value = o.radius; u.time!.value = o.t; u.rings!.value = o.rings ?? 3; u.tilt!.value = clamp(o.tilt ?? 0.28, 0.05, 1); u.spin!.value = o.spin ?? 0.6;
    u.tint!.value = parseColour(o.tint ?? 'signal').lin;
    this.draw(r, out, o.amt ?? 1, o.emit ?? 0.5);
  }
}

/** A light sweep across `rect` (or, with `mask`, across a layer's drawing where its alpha is), once from t0 over `dur` s. */
export class Sweep extends Additive {
  constructor() {
    super(/* glsl */ `
      uniform sampler2D mask; uniform float hasMask, u, angle, width, amt; uniform vec4 rect; uniform vec3 tint;
      ${PX}
      void main() {
        vec2 p = px(), ctr = rect.xy + rect.zw * 0.5, dir = vec2(cos(angle), sin(angle));
        float inside = hasMask > 0.5 ? texture(mask, vUv).a : aaFill(sdBox(p - ctr, rect.zw * 0.5));
        float ext = dot(abs(dir), rect.zw * 0.5) + width * 2.0, s = dot(p - ctr, dir) - mix(-ext, ext, u);
        float band = exp(-s * s / (width * width)), core = exp(-s * s / (0.02 * width * width));
        fragColor = vec4((tint * band * 0.55 + vec3(1.0) * core * 1.4) * inside * amt, 0.0);
      }`, { mask: { value: null }, hasMask: { value: 0 }, u: { value: 0 }, angle: { value: 0 }, width: { value: 80 }, rect: { value: [0, 0, W, H] }, tint: { value: [1, 1, 1] } });
  }
  /** `angle` the band's travel (radians, default 0.35: left to right, a little down), `width` px (default 90). Nothing before t0 or after t0 + dur. */
  render(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, o: { t: number; t0: number; dur?: number; rect?: Rect; mask?: THREE.Texture | null; angle?: number; width?: number; tint?: Colour; amt?: number; emit?: number }) {
    const dur = o.dur ?? 0.9, k = (o.t - o.t0) / dur;
    if (!(k > 0 && k < 1)) return;
    const u = this.pass.u;
    u.u!.value = ease.inOutCubic(k); u.angle!.value = o.angle ?? 0.35; u.width!.value = o.width ?? 90; u.rect!.value = o.rect ?? [0, 0, W, H];
    u.mask!.value = o.mask ?? null; u.hasMask!.value = o.mask ? 1 : 0; u.tint!.value = parseColour(o.tint ?? 'bone').lin;
    this.draw(r, out, o.amt ?? 1, o.emit ?? 0.5);
  }
}
