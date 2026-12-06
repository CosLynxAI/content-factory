// The smear (a slit-scan scale wipe): a picture leaves the frame by stretching its own rows (or columns) into long
// streaks past a moving edge, or arrives the same way, or is hit by it on a word and snaps back. Behind the edge the
// picture is untouched; past it each row is pulled out along the axis by a curve that grows from the edge
// (xs = e + L (1 - exp(-d / L))), so near the edge the picture still reads and further out it runs into a streak of
// its own colour. L and the edge are torn per row band (seeded noise at three scales), so the streaks have ragged
// fronts and many lengths, never a uniform stretch; the streaks dim toward their tails and, leaving, the rows go one
// band at a time. Our own GLSL (nothing ported).
//   direction  'left' | 'right' | 'up' | 'down': the way the streaks run (the picture leaves that way)
//   phase      u 0..1 from smearPhase(mode, x, curve): 0 the picture as it is, 1 gone into streaks
//   look       `stretch` (streak length), `colour` (how much of its colour a streak keeps), `echo` (a lagging ghost)
//
//   const smear = new Smear({ direction: 'right' });
//   render: draw the picture into smear.layer (clearRT first), then smear.render(r, out, u)
import * as THREE from 'three';
import { FSPass, W, H, makeRT } from '../gl';
import { clamp, ease } from '../util';

export type SmearDirection = 'left' | 'right' | 'up' | 'down';
export type SmearMode = 'in' | 'out' | 'hit';
export type SmearCurve = 'hold' | 'whip' | 'glide' | 'snap' | 'linear';

export interface SmearOpts {
  /** The way the streaks run: 'left' | 'right' | 'up' | 'down' (default 'right'). */
  direction?: SmearDirection;
  /** 0.25..4: the streaks' length; higher pulls the picture into longer, flatter streaks sooner (default 1). */
  stretch?: number;
  /** 0..1: how much of the picture's own colour a streak keeps (0 its light only, grey; default 1). */
  colour?: number;
  /** 0..1: a ghost of the picture lagging the streaks, lighter-wins over them (default 0.35). */
  echo?: number;
  /** 0..1: how ragged the edge is, row band by row band (default 0.6). */
  tear?: number;
  /** The row noise's seed (default 1). */
  seed?: number;
}

/**
 * The edge's progress u (0 the picture whole, 1 gone into streaks) at x, 0..1 through the smear: 'out' runs u up the
 * curve, 'in' is 'out' played backwards, 'hit' rips to half and settles back. The curve: 'hold' rips to the frame's middle, holds there
 * half streak, half picture, then tears away (default); 'whip' holds back, then rips; 'glide' eases in and out; 'snap'
 * rips at once and settles; 'linear'.
 * @internal
 */
export function smearPhase(mode: SmearMode, x: number, curve: SmearCurve = 'hold'): number {
  const hold = (k: number) => (k < 0.2 ? 0.4 * ease.outCubic(k / 0.2) : k < 0.7 ? 0.4 + (0.08 * (k - 0.2)) / 0.5 : 0.48 + 0.52 * ease.inCubic((k - 0.7) / 0.3));
  const fn = { hold, whip: ease.inCubic, glide: ease.inOutCubic, snap: ease.outQuad, linear: ease.linear }[curve] ?? hold;
  const k = clamp(x);
  if (mode === 'in') return fn(1 - k);
  if (mode === 'hit') return 0.5 * (k < 0.3 ? ease.outCubic(k / 0.3) : 1 - ease.inOutCubic((k - 0.3) / 0.7));
  return fn(k);
}

const DIRS: Record<SmearDirection, [number, number]> = { right: [1, 0], left: [-1, 0], down: [0, 1], up: [0, -1] };

const FRAG = /* glsl */ `
uniform sampler2D src;
uniform vec2 frame, dir;
uniform float u, stretch, keep, echo, tear, seed;
float rowNoise(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash11(i + seed * 17.0), hash11(i + 1.0 + seed * 17.0), f); }
// a premultiplied picture's pixel at logical px p (y down)
vec4 at(vec2 p) { p = clamp(p, vec2(0.5), frame - 0.5); return texture(src, vec2(p.x / frame.x, 1.0 - p.y / frame.y)); }
vec4 smearAt(vec2 p, float k) {
  if (k <= 0.0) return at(p);
  float len = abs(dot(frame, dir));
  // along the axis from the side the streaks leave from (0) to the side they run to (len); across it, the row
  float s = dot(p, dir) + (dir.x + dir.y < 0.0 ? len : 0.0), r = dot(p, vec2(-dir.y, dir.x));
  // the row's bands at three scales (logical px: the same at any export scale or sub-frame)
  float coarse = rowNoise(r / 53.0), mid = rowNoise(r / 13.0 + 40.0), fine = hash11(floor(r / 2.0) + seed * 71.0);
  float band = 0.6 * coarse + 0.3 * mid + 0.1 * fine;
  // the edge: off the far side at 0, past the near side at 1, torn per band most while it travels
  float e = mix(len * (1.02 + 0.17 * tear), -len * 0.4, k) + len * 0.34 * tear * (band - 0.5) * sin(3.14159 * clamp(k * 1.3, 0.0, 1.0));
  float d = s - e;
  if (d <= 0.0) return at(p);
  // how far a row runs before it is all streak: long and soft early, short and hard late, each band its own
  float L = len * (0.015 + 0.45 * (1.0 - k) * (1.0 - k)) / stretch * mix(0.3, 1.7, rowNoise(r / 7.0 + 90.0));
  float w = 1.0 - exp(-d / L);
  // the source point: the curve from the edge; the streak is that column low-passed across the rows (a few px, as far
  // as the row is streak), so each streak is one soft tube of the picture's colour, never a scratch
  vec2 q = p - dir * (s - (e + L * w)), n = vec2(-dir.y, dir.x) * (1.6 * w);
  vec4 c = 0.24 * at(q) + 0.19 * (at(q + n) + at(q - n)) + 0.12 * (at(q + 2.0 * n) + at(q - 2.0 * n)) + 0.07 * (at(q + 3.0 * n) + at(q - 3.0 * n));
  c = mix(at(q), c, smoothstep(0.0, 0.3, w));
  // the streak's colour: its own (keep), else its light
  c.rgb = mix(c.rgb, mix(vec3(luma(c.rgb)), c.rgb, keep), w);
  // the streak dims toward its tail
  c *= mix(1.0, 0.5 + 0.5 * exp(-d / len), w * k);
  // leaving: the streaks thin out line by line (each 3 px line its own moment, ragged by band) and their roots slide
  // off the far side, so the last frames are a few fine lines going, never a block
  float leave = smoothstep(0.5, 0.95, k), line = 0.7 * hash11(floor(r / 3.0) + seed * 29.0) + 0.3 * band;
  c *= 1.0 - smoothstep(line - 0.12, line + 0.02, leave * 1.15 - 0.15);
  c *= mix(1.0, smoothstep(0.0, len * 0.12, s - leave * leave * len * 1.1), leave);
  return c;
}
void main() {
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * frame;
  vec4 c = smearAt(p, u);
  if (echo > 0.0 && u > 0.0) c = max(c, smearAt(p, max(0.0, u - 0.16)) * echo * 0.7);
  fragColor = c;
}`;

/** A smear: draw the picture into `layer` (premultiplied, as drawMedia and Compositor draw), then render it smeared into a target. */
export class Smear {
  /** The picture to smear, frame-sized (clear it each frame: clearRT(r, smear.layer, [0, 0, 0], 0)). */
  readonly layer: THREE.WebGLRenderTarget;
  private pass: FSPass;
  constructor(o: SmearOpts = {}) {
    this.layer = makeRT(W, H, { depthBuffer: false });
    this.pass = new FSPass(FRAG, {
      src: { value: this.layer.texture }, frame: { value: [W, H] }, dir: { value: DIRS[o.direction ?? 'right'] ?? DIRS.right },
      u: { value: 0 }, stretch: { value: clamp(o.stretch ?? 1, 0.25, 4) }, keep: { value: clamp(o.colour ?? 1) },
      echo: { value: clamp(o.echo ?? 0.35) }, tear: { value: clamp(o.tear ?? 0.6) }, seed: { value: o.seed ?? 1 },
    }, { blending: THREE.CustomBlending, transparent: true });
    // premultiplied over what is there
    Object.assign(this.pass.mat, { blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
  }
  /** Draws the layer smeared by u (smearPhase) over `out`; `src` another picture's texture in place of the layer (the beat cut out of). */
  render(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, u: number, src?: THREE.Texture) {
    this.pass.u.src!.value = src ?? this.layer.texture;
    this.pass.u.u!.value = clamp(u);
    this.pass.render(r, out);
  }
  dispose() { this.pass.dispose(); this.layer.dispose(); }
}
