// A picture dissolving into dust (and the dust coming home, into it or into another picture): the picture's own pixels
// leave it as particles, each carrying its pixel's colour, the front crossing the picture downwind first along a seeded
// noisy edge; the bulk sinks into one dark mass low through the picture (a hint of its colours kept) and drifts on the
// wind through a curl flow, a share flung wide, while dust that is not the picture's fills the whole frame in five depths
// of field, each sized and softened by its distance from the focus (fine haze behind, large soft specks before the lens,
// and a few big dark masses right at the lens),
// coming into the air outward from the picture as the front passes. The picture erodes under the same departure field
// the particles leave on (one map, read by the CPU and the GPU). `ground` grades the frame under it all: its light at
// the top falling to a smoky haze low in the frame, `gradeTint` its cast. Built on Particles (every particle a pure function of t).
//   const d = new Dissolve(cutOrPhoto, { rect, at: 1, home: 4, ink: LIN.ink }, otherPicture?);
//   render (every sub-frame): d.render(r, out, f.pt);
import * as THREE from 'three';
import { FSPass, W, H, GROUND, setBlend } from '../gl';
import { mediaCanvas, type Media } from '../media';
import { Particles, type ParticleSpec, type ParticleLeg, type V3 } from '../particles';
import { clamp, lerp, mulberry32 } from '../util';

type RGB = [number, number, number];

export interface DissolveOpts {
  /** The picture's place on the sheet [x, y, w, h] (px); the second picture takes the same rect. */
  rect: [number, number, number, number];
  /** What happens: 'dissolve' (picture to dust), 'reform' (dust to the picture) or 'both' (to dust and home again; default). */
  mode?: 'dissolve' | 'reform' | 'both';
  /** s: the dissolve starts (the front leaves the downwind edge). */
  at?: number;
  /** s: the dust starts coming home ('reform' and 'both'). */
  home?: number;
  /** s the front takes to cross the picture (default 1.4). */
  sweep?: number;
  /** 0.25..3: how many particles (1: 70k; default 1). */
  density?: number;
  /** The particles' diameters at the focus [min, max] px, spread log-uniform (default [2, 8]). */
  size?: [number, number];
  /** deg: the wind's direction (0 runs right, -90 up; default -22). */
  drift?: number;
  /** px/s: the wind's speed (default 120). */
  wind?: number;
  /** 1/s: how fast the cloud swells out from the picture's centre, nearer dust faster (a push through it; 0 none; default 0.45). */
  spread?: number;
  /** 0..1: the curl flow and the spread across the wind (default 0.55). */
  turbulence?: number;
  /** 0..1: the depth of field: how large and soft the near discs and how soft the far haze (0 all sharp; default 0.65). */
  dof?: number;
  /** 0..1: how far the dust darkens from its pixel's colour toward `ink` as it flies (default 0.9). */
  tint?: number;
  /** 0..2: how much dust fills the air beyond the picture, over the whole frame in five depths (0 none; default 1: 40k). */
  air?: number;
  /** The ground's light (linear RGB): set, the frame is graded under the dust; null leaves the frame as it is (default null). */
  ground?: RGB | null;
  /** The ground's dark haze low in the frame (linear RGB; default `ink`). */
  haze?: RGB | null;
  /** The grade's cast (linear RGB): the haze low in the frame in its colour, the light at the top touched by it (a cool grey-blue haze); null none (default). */
  gradeTint?: RGB | null;
  /** 0..1: how far the ground falls off toward the haze low in the frame (default 0.75). */
  grade?: number;
  /** The dust's dark (linear RGB; default near black): a palette role's LIN. */
  ink?: RGB;
  seed?: number;
}

const MAP = 96;

/** A seeded value-noise map, MAP x MAP, rows from the bottom (uv's v up), smooth at a few features across. @internal */
export function noiseMap(seed: number): Float32Array {
  const G = 7, rnd = mulberry32(seed * 977 + 13), lat = Array.from({ length: (G + 1) * (G + 1) }, () => rnd());
  const f = new Float32Array(MAP * MAP), s = (x: number) => x * x * (3 - 2 * x);
  for (let j = 0; j < MAP; j++) for (let i = 0; i < MAP; i++) {
    const x = (i / (MAP - 1)) * G, y = (j / (MAP - 1)) * G, xi = Math.min(G - 1, Math.floor(x)), yi = Math.min(G - 1, Math.floor(y)), fx = s(x - xi), fy = s(y - yi);
    const L = (a: number, b: number) => lat[b * (G + 1) + a]!;
    f[j * MAP + i] = lerp(lerp(L(xi, yi), L(xi + 1, yi), fx), lerp(L(xi, yi + 1), L(xi + 1, yi + 1), fx), fy);
  }
  return f;
}

/** The map at uv, bilinear, as the GPU's linear filter reads it (texel centres at (i + 0.5) / MAP). @internal */
export function mapAt(f: Float32Array, u: number, v: number): number {
  const x = clamp(u * MAP - 0.5, 0, MAP - 1), y = clamp(v * MAP - 0.5, 0, MAP - 1), i = Math.min(MAP - 2, Math.floor(x)), j = Math.min(MAP - 2, Math.floor(y)), fx = x - i, fy = y - j;
  return lerp(lerp(f[j * MAP + i]!, f[j * MAP + i + 1]!, fx), lerp(f[(j + 1) * MAP + i]!, f[(j + 1) * MAP + i + 1]!, fx), fy);
}

/** The departure share 0..1 at uv: downwind first along the wind, its edge broken by the map. @internal */
export function shareAt(f: Float32Array, u: number, v: number, drift: number): number {
  const a = (drift * Math.PI) / 180, dx = Math.cos(a), dy = -Math.sin(a); // (uv's v runs up, the screen's y down)
  const span = Math.abs(dx) + Math.abs(dy), along = ((u - 0.5) * dx + (v - 0.5) * dy) / span + 0.5;
  return clamp((1 - along) * 0.72 + mapAt(f, u, v) * 0.28);
}

const SRGB = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** Where a picture's particles start: seeded jittered points over its opaque pixels, each with its linear colour. */
function homes(m: Media, n: number, rnd: () => number): { uv: [number, number]; col: RGB }[] {
  const cv = mediaCanvas(m), w = cv.width, h = cv.height;
  const d = cv.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data, out: { uv: [number, number]; col: RGB }[] = [];
  for (let tries = 0; out.length < n && tries < n * 40; tries++) {
    const x = rnd() * w, y = rnd() * h, k = (Math.floor(y) * w + Math.floor(x)) * 4;
    if (d[k + 3]! < 128) continue;
    out.push({ uv: [x / w, 1 - y / h], col: [SRGB(d[k]! / 255), SRGB(d[k + 1]! / 255), SRGB(d[k + 2]! / 255)] });
  }
  if (!out.length) throw new Error(`Dissolve: ${m.name} has no opaque pixel to dissolve`);
  return out;
}

const PHOTO = /* glsl */ `
uniform sampler2D tex, map; uniform vec4 rect; uniform vec2 res; uniform float t, at, sweep, fade, dir, drift, fine;
float share(vec2 uv) {
  float a = radians(drift); vec2 d = vec2(cos(a), -sin(a));
  float along = dot(uv - 0.5, d) / (abs(d.x) + abs(d.y)) + 0.5;
  return sat((1.0 - along) * 0.72 + texture(map, uv).r * 0.28);
}
void main() {
  vec2 p = vec2(vUv.x * res.x, (1.0 - vUv.y) * res.y);
  vec2 uv = vec2((p.x - rect.x) / rect.z, 1.0 - (p.y - rect.y) / rect.w);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
  vec4 c = texture(tex, uv);
  // each pixel leaves (dir 1) or arrives (dir -1) at its share of the sweep, a grain of jitter on the edge
  float T = at + sweep * (dir > 0.0 ? share(uv) : 1.0 - share(uv)) + (hash12(floor(p)) - 0.5) * fine;
  float k = dir > 0.0 ? 1.0 - smoothstep(T, T + fade, t) : smoothstep(T - fade, T, t);
  float a = c.a * k;
  if (a <= 0.002) discard;
  fragColor = vec4(toLinear(c.rgb / max(c.a, 1e-4)) * a, a);
}`;

const GROUND_FS = /* glsl */ `
uniform vec3 top, low, tintLow; uniform vec2 res; uniform float grade, seed, t, useCast;
void main() {
  vec2 p = vec2(vUv.x * res.x, (1.0 - vUv.y) * res.y), q = p / res.y;
  float y = 1.0 - vUv.y;
  // a soft fall from the light at the top to the haze low in the frame, and smoky drifts of the haze along the foot
  float fall = grade * (0.15 + 0.45 * smoothstep(0.05, 1.0, y) + 0.4 * smoothstep(0.55, 1.05, y));
  float smoke = smoothstep(0.5, 1.0, y) * (0.5 + 0.5 * fbm(vec2(q.x * 0.7 + seed * 3.7 + t * 0.02, q.y * 1.2 - seed), 3)) * grade * 0.3;
  // (a cast: the haze low in the frame takes its colour, and the light at the top a touch of it)
  vec3 hi = useCast > 0.5 ? mix(top, tintLow, 0.12) : top, lo = useCast > 0.5 ? tintLow : low;
  vec3 c = mix(hi, lo, clamp(fall + smoke, 0.0, 1.0));
  fragColor = vec4(c + (hash12(p + seed) - 0.5) / 255.0, 1.0);
}`;

/** A picture dissolving into dust and back (see the file's head). */
export class Dissolve {
  private layers: Particles[] = [];
  private passA: FSPass;
  private passB: FSPass | null = null;
  private groundPass: FSPass | null = null;
  private mapTex: THREE.DataTexture;
  private readonly o: Required<DissolveOpts>;

  constructor(a: Media, opts: DissolveOpts, b?: Media | null) {
    const o = (this.o = { mode: 'both', at: 1, home: 4, sweep: 1.4, density: 1, size: [2, 8], drift: -22, wind: 120, turbulence: 0.55, spread: 0.45, dof: 0.65, tint: 0.9, air: 1, ground: null, haze: null, gradeTint: null, grade: 0.75, ink: [0.004, 0.004, 0.005], seed: 1, ...Object.fromEntries(Object.entries(opts).filter(([, v]) => v !== undefined)) } as Required<DissolveOpts>);
    const [rx, ry, rw, rh] = o.rect, rnd = mulberry32(o.seed * 7919 + 1), map = noiseMap(o.seed);
    this.mapTex = new THREE.DataTexture(map, MAP, MAP, THREE.RedFormat, THREE.FloatType);
    this.mapTex.minFilter = this.mapTex.magFilter = THREE.LinearFilter; this.mapTex.needsUpdate = true;
    const n = Math.round(70000 * clamp(o.density, 0.25, 3)), A = homes(a, n, rnd), into = b ? homes(b, A.length, rnd) : null;
    const ang = (o.drift * Math.PI) / 180, dir = [Math.cos(ang), Math.sin(ang)], perp = [-dir[1]!, dir[0]!];
    // (paired picture to picture in lanes across the wind, so the paths home never tangle)
    const lane = (p: { uv: [number, number] }) => p.uv[0] * perp[0]! - p.uv[1] * perp[1]!;
    if (into) { A.sort((x, y) => lane(x) - lane(y)); into.sort((x, y) => lane(x) - lane(y)); }
    const cx = rx + rw / 2, cy = ry + rh / 2, B = into ?? A, fine = 0.12, out = o.mode !== 'reform', back = o.mode !== 'dissolve';
    const screen = (uv: [number, number]): V3 => [rx + uv[0] * rw, ry + (1 - uv[1]) * rh, 0];
    const dark = (c: RGB, k: number): RGB => c.map((v, i) => lerp(v * 0.8, o.ink[i]!, k)) as RGB;
    // the picture's dust in three depths, a share of it flung wide; the bulk (and the haze behind it) sinks into one dark mass: its fall toward a
    // band low through the picture squeezes the shape flat, and its drag settles it there as it drifts on the wind
    const bandY = ry + rh * 0.62, drag = { bulk: 4, loose: 0.25 };
    type Bucket = { specs: ParticleSpec[]; soft: number; par: number; drag: number };
    const buckets: Record<'far' | 'bulk' | 'flung' | 'near', Bucket> = {
      far: { specs: [], soft: 0.2 + 0.8 * o.dof, par: 0.62, drag: drag.bulk }, bulk: { specs: [], soft: 0, par: 1, drag: drag.bulk },
      flung: { specs: [], soft: 0, par: 1, drag: drag.loose }, near: { specs: [], soft: 0.3 + 0.3 * o.dof, par: 1.7, drag: drag.loose },
    };
    A.forEach((pa, i) => {
      const r0 = rnd(), layer = r0 < 0.28 ? 'far' : r0 < 0.29 ? 'near' : rnd() < 0.22 ? 'flung' : 'bulk', L = buckets[layer], par = L.par;
      const sz = layer === 'far' ? 0.6 + 2.6 * o.dof : layer === 'near' ? 1.5 + 5 * o.dof : 1;
      const alpha = layer === 'far' ? 0.75 - 0.5 * o.dof : layer === 'near' ? 0.75 - 0.35 * o.dof : 1;
      const pb = B[i % B.length]!, home = screen(pa.uv), homeB = screen(pb.uv);
      const leave = o.at + o.sweep * shareAt(map, pa.uv[0], pa.uv[1], o.drift) + (rnd() - 0.5) * fine;
      const arrive = o.home + o.sweep * (1 - shareAt(map, pb.uv[0], pb.uv[1], o.drift)) + (rnd() - 0.5) * fine;
      let v0: V3;
      if (layer === 'bulk' || layer === 'far') {
        // (the speed a drag-settled particle needs to end at its place in the mass: its height squeezed toward the band, its
        // width stretched a little, each scattered so the outline smears into the mass)
        const k = (0.15 + 0.5 * rnd()) * o.wind, fan = (rnd() - 0.5) * Math.PI * o.turbulence * 0.5, c = Math.cos(fan), sn = Math.sin(fan);
        // (most pack a tight dark core; a third feather wide into the haze, so the band runs on across the frame)
        const wide = rnd() < 0.35, gy = (rnd() + rnd() + rnd() - 1.5) * rh * (wide ? 0.32 : 0.07), gx = (rnd() + rnd() - 1) * (wide ? W * 0.45 : rw * 0.12);
        const dy = (bandY + (home[1] - bandY) * 0.1 + gy - home[1]) * drag.bulk, dx = ((home[0] - cx) * 0.2 + gx) * drag.bulk + (home[0] - cx) * o.spread * 0.4;
        v0 = [(dir[0]! * c - dir[1]! * sn) * k + dx, (dir[0]! * sn + dir[1]! * c) * k + dy, 0];
      } else {
        // (the rest drift free; the flung ones fast and fanned off the wind, filling the air with sparse dust)
        const k = (layer === 'flung' ? 0.7 + 2.4 * rnd() ** 1.5 : 0.05 + 0.6 * rnd() ** 2) * par * o.wind;
        const fan = (rnd() - 0.5) * Math.PI * o.turbulence * (layer === 'flung' ? 1.1 : 0.35), c = Math.cos(fan), sn = Math.sin(fan);
        v0 = [(dir[0]! * c - dir[1]! * sn) * k + (home[0] - cx) * o.spread * par, (dir[0]! * sn + dir[1]! * c) * k + (home[1] - cy) * o.spread * par, 0];
      }
      const x = (rnd() - 0.5) * 60 * o.turbulence, size = o.size[0] * (o.size[1] / o.size[0]) ** rnd() * sz;
      // (out of focus: each its own alpha, darkened fully; in focus, a hint of its pixel's colour kept)
      const al = sz > 1 ? alpha * (0.6 + 0.6 * rnd()) : alpha, dust = { size, alpha: al, color: dark(pa.col, sz > 1 ? 1 : o.tint * (0.75 + 0.25 * rnd())) };
      const legs: ParticleLeg[] = [];
      if (out) legs.push({ to: null, at: leave, dur: 0.22, ...dust });
      if (back) {
        // (home on a bowed path, its colour back to its pixel's, then gone into the picture as it lands)
        const dur = 1.3 + 0.5 * rnd();
        legs.push({ to: homeB, at: arrive - dur, dur, curl: (rnd() - 0.5) * 0.5, size, alpha: al, color: pb.col });
        legs.push({ to: homeB, at: arrive, dur: 0.25, size, alpha: 0, color: pb.col });
      }
      // (reform alone starts as dust already blown off its home, drifting)
      const p0: V3 = out ? home : [homeB[0] + v0[0] * 1.6 + perp[0]! * x, homeB[1] + v0[1] * 1.6 + perp[1]! * x, 0];
      L.specs.push({ p0, v0: out ? v0 : [v0[0] * 0.15, v0[1] * 0.15, 0], birth: out ? leave : -1e3, look: out ? { size, alpha: 0, color: pa.col } : dust, legs });
    });
    // (the wind pushes a high-drag particle as hard as a free one: its terminal drift the same)
    const forces = (par: number, d: number) => { const g = o.wind * 0.45 * par * Math.sqrt(d / drag.loose); return { drag: d, gravity: [dir[0]! * g, dir[1]! * g, 0] as V3, curl: { amp: 110 * o.turbulence * par, scale: 0.0055, speed: 0.22 } }; };
    // the air: dust that is not the picture's, over the whole frame in five depths, each sized and softened by its distance
    // from the focus; it comes into the air outward from the picture as the front passes, and clears as the dust goes home
    const depthsAir: [number, number, number][] = [[-1, 0.3, 0.4], [-0.5, 0.31, 0.7], [0, 0.25, 1], [0.5, 0.105, 1.45], [1, 0.035, 2.1]];
    const nAir = Math.round(o.air * 40000 * clamp(o.density, 0.25, 3)), reach = Math.hypot(W, H);
    const air = depthsAir.map(([z, share, par]): Bucket => {
      const coc = Math.abs(z) * o.dof, specs: ParticleSpec[] = [];
      for (let i = 0; i < Math.round(nAir * share); i++) {
        // (denser low through the picture's band, thinning up into the frame: the dust settles as a layer)
        const px = -0.1 * W + rnd() * 1.2 * W, g = (rnd() + rnd() + rnd() - 1.5) / 1.5, py = rnd() < 0.55 ? bandY + g * H * 0.28 : -0.1 * H + rnd() * 1.2 * H;
        const appear = o.at + o.sweep * (0.15 + 0.9 * clamp(Math.hypot(px - cx, py - cy) / (reach * 0.55))) + rnd() * 0.4;
        const size = o.size[0] * (o.size[1] / o.size[0]) ** rnd() * (z > 0 ? 1 + 4.5 * coc : 1 - 0.45 * coc), alpha = (z > 0 ? 1 - 0.55 * coc : 1 - 0.4 * coc) * (0.55 + 0.45 * rnd());
        const k = (0.1 + 0.5 * rnd()) * o.wind * par;
        const legs: ParticleLeg[] = out ? [{ to: null, at: appear, dur: 0.6, size, alpha, color: o.ink }] : [];
        if (back) legs.push({ to: null, at: o.home + rnd() * o.sweep * 0.45, dur: 0.5, size, alpha: 0, color: o.ink });
        specs.push({ p0: [px, py, 0], v0: [dir[0]! * k, dir[1]! * k, 0], birth: out ? o.at : -1e3, look: { size, alpha: out ? 0 : alpha, color: o.ink }, legs });
      }
      return { specs, soft: Math.min(1, 0.15 + 0.85 * coc), par, drag: drag.loose };
    });
    // the nearest: a few big, very soft, dark masses of dust right at the lens, low in the frame, that give it its depth
    const front: Bucket = { specs: [], soft: 1, par: 2.6, drag: drag.loose }, K = Math.min(W, H) / 1080;
    for (let i = 0; i < Math.round(60 * o.air * o.dof); i++) {
      const px = -0.15 * W + rnd() * 1.3 * W, py = H * (0.55 + 0.55 * rnd() ** 0.7), size = (90 + 380 * rnd() ** 2) * K;
      const appear = o.at + o.sweep * (0.3 + 0.7 * rnd()), alpha = 0.6 + 0.35 * rnd(), k = (0.1 + 0.4 * rnd()) * o.wind * front.par;
      const legs: ParticleLeg[] = out ? [{ to: null, at: appear, dur: 0.8, size, alpha, color: o.ink }] : [];
      if (back) legs.push({ to: null, at: o.home + rnd() * o.sweep * 0.45, dur: 0.5, size, alpha: 0, color: o.ink });
      front.specs.push({ p0: [px, py, 0], v0: [dir[0]! * k, dir[1]! * k, 0], birth: out ? o.at : -1e3, look: { size, alpha: out ? 0 : alpha, color: o.ink }, legs });
    }
    // drawn back to front: far air, far dust, the air at the focus, the mass and the flung dust, the near air and discs
    for (const L of [air[0]!, air[1]!, buckets.far, air[2]!, buckets.bulk, buckets.flung, air[3]!, buckets.near, air[4]!, front]) {
      if (L.specs.length) this.layers.push(new Particles(L.specs, { sprite: 'dot', soft: L.soft, trail: false, blend: 'normal', forces: forces(L.par, L.drag) }));
    }
    const pass = (m: Media, d: 1 | -1) => {
      const p = new FSPass(PHOTO, {
        tex: { value: m.tex }, map: { value: this.mapTex }, rect: { value: new THREE.Vector4(rx, ry, rw, rh) }, res: { value: new THREE.Vector2() },
        t: { value: 0 }, at: { value: d > 0 ? o.at : o.home }, sweep: { value: o.sweep }, fade: { value: d > 0 ? 0.18 : 0.3 }, dir: { value: d }, drift: { value: o.drift }, fine: { value: fine },
      }, { transparent: true });
      setBlend(p.mat, 'normal');
      return p;
    };
    if (o.ground) this.groundPass = new FSPass(GROUND_FS, { top: { value: new THREE.Vector3(...o.ground) }, low: { value: new THREE.Vector3(...(o.haze ?? o.ink)) }, res: { value: new THREE.Vector2(W, H) }, grade: { value: o.grade }, tintLow: { value: new THREE.Vector3(...(o.gradeTint ?? [1, 1, 1])) }, useCast: { value: o.gradeTint ? 1 : 0 }, seed: { value: o.seed }, t: { value: 0 } });
    // (the first picture shows until it leaves, unless it only arrives; the second arrives)
    this.passA = out ? pass(a, 1) : pass(b ?? a, -1);
    if (out && back) this.passB = pass(b ?? a, -1);
  }

  /** Draws the picture(s) and the dust at t into `out` (call it on every sub-frame: the export's average is the motion blur). */
  render(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget | null, t: number) {
    // (a ground only on an opaque frame: an overlay rendered with alpha has none)
    if (this.groundPass && !(out && out === GROUND.none)) { this.groundPass.u.t!.value = t; this.groundPass.render(r, out); }
    for (const p of [this.passA, this.passB]) {
      if (!p) continue;
      p.u.t!.value = t; (p.u.res!.value as THREE.Vector2).set(W, H);
      p.render(r, out);
    }
    for (const l of this.layers) l.render(r, out, t);
  }

  dispose() { for (const l of this.layers) l.dispose(); this.passA.dispose(); this.passB?.dispose(); this.groundPass?.dispose(); this.mapTex.dispose(); }
}
