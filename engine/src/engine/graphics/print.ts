// The inks of the printed look and the rubber stamp's motion (P(doom)'s bureau form), and the hand-made screen print
// over a whole picture (ScreenPrint).
//
//   the stamp's own motion: const p = stampPose(tf, stampTime); if (p) { c.translate(x, y); c.scale(p.sx, p.sy); ... }
import type * as THREE from 'three';
import { FSPass, W, H, makeRT } from '../gl';
import { frameIdx, spring } from '../util';
import { logEnter } from '../motionlog';
import { FPS } from '../../format';

/** The inks, as Canvas2D colours: draw with these, at alpha for a lighter impression. */
/** @internal */
export const INK = {
  /** Body type and figures (near-black on paper, bone on slate). */
  type: (a = 1) => `rgba(255,0,0,${a})`,
  /** Printed rules, boxes, grids and secondary type (graphite on paper, ash on slate). */
  print: (a = 1) => `rgba(0,255,0,${a})`,
  /** The accent: the stamp, the mark, the number that matters (printed toward the accent's dark on paper). */
  accent: (a = 1) => `rgba(0,0,255,${a})`,
};

// The stamp's spacing chart (scale per frame, from the frame it strikes): it lifts for 3 frames (the
// anticipation), slams down in 2, accelerating, squashes for the 1 frame it strikes and springs back to rest
// (most of the way in 3 frames, settled by frame 8 after it). A phone-sized exaggeration (~25%) of a lift to 1.04 and a 1.06 x 0.94 squash.
const LIFT = [1.03, 1.045, 1.05];
const SLAM = [1.036, 1.014];
const SQUASH = [1.075, 0.925] as const;

/**
 * A rubber stamp's scale [sx, sy] on the frame at t when it strikes the sheet at t0 (in its own axes: scale
 * after rotating), or null before it shows (5 frames before t0): lift, slam, a one-frame squash, a spring
 * settle (damping 0.7). Strike it on a frame (frameIdx(t0) / FPS) and shake the camera there. Never for type set on its own: only the stamp bounces.
 */
export function stampPose(t: number, t0: number): { sx: number; sy: number } | null {
  // (the motion log: shown from 5 frames before the strike, settled by frame 8 after it)
  const strike = frameIdx(t0) / FPS;
  logEnter('stamp', 'pop', strike - 5 / FPS, strike + 8 / FPS, { strike, t: strike });
  const n = frameIdx(t) - frameIdx(t0);
  if (n < -5) return null;
  if (n < 0) { const s = n < -2 ? LIFT[n + 5]! : SLAM[n + 2]!; return { sx: s, sy: s }; }
  if (n === 0) return { sx: SQUASH[0], sy: SQUASH[1] };
  if (n > 8) return { sx: 1, sy: 1 };
  const k = 1 - spring(n / FPS, 0.7, 6);
  return { sx: 1 + (SQUASH[0] - 1) * k, sy: 1 + (SQUASH[1] - 1) * k };
}

/** A px offset on the screen (y down) as a texture offset (y up). */
const uvOf = (d?: [number, number]): [number, number] => (d ? [d[0] / W, -d[1] / H] : [0, 0]);

const SCREEN = /* glsl */ `
uniform sampler2D src;
uniform float pitch, amount;
uniform vec2 regM; uniform vec2 regY;
vec3 toP(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }
void main() {
  vec2 sp = vec2(vUv.x * ${W.toFixed(1)}, (1.0 - vUv.y) * ${H.toFixed(1)});
  // the three inks, the magenta and yellow plates each laid a little out of register
  vec3 c0 = texture(src, vUv).rgb;
  float cy = toP(c0).r, mg = toP(texture(src, vUv + regM).rgb).g, yl = toP(texture(src, vUv + regY).rgb).b;
  vec3 ink = 1.0 - vec3(cy, mg, yl);
  // one round-dot screen at 45 degrees, fixed on the screen: the picture moves under it
  vec2 q = mat2(0.70710678, -0.70710678, 0.70710678, 0.70710678) * sp / pitch;
  float d = length(fract(q) - 0.5) * 2.0, aa = 2.0 / pitch;
  vec3 cov = vec3(smoothstep(sqrt(ink.r) * 1.05 + aa, sqrt(ink.r) * 1.05 - aa, d), smoothstep(sqrt(ink.g) * 1.05 + aa, sqrt(ink.g) * 1.05 - aa, d), smoothstep(sqrt(ink.b) * 1.05 + aa, sqrt(ink.b) * 1.05 - aa, d));
  // a flat field under the dots: half of each ink printed flat, half as the screen
  vec3 printed = 1.0 - mix(ink, cov, amount);
  fragColor = vec4(pow(printed, vec3(2.2)) * max(1.0, max(c0.r, max(c0.g, c0.b))), 1.0);
}`;

/**
 * The hand-made print over a whole picture: one round-dot halftone screen at 45 degrees, `pitch` px (default 6.5),
 * fixed on the screen while the picture moves under it, half of each ink laid flat under the dots (`amount`
 * 0.5), its magenta and yellow plates out of register by `register` px (default [2, -1] and [-1, 2.5]). Draw the
 * scene into `target`, then print it into the output.
 *
 *   const press = new ScreenPrint();
 *   render: ground.render(r, press.target, ...); comp.draw(r, sheet.texture, press.target); press.render(r, out);
 */
export class ScreenPrint {
  readonly target = makeRT(W, H, { depthBuffer: false });
  /** The narrowest stroke the screen holds as one dark line (px): the plates' register either way and a dot's edge; a thinner one prints pale and fringed (a label's contrast on the finished frame). */
  readonly stroke: number;
  private pass: FSPass;
  constructor(o: { pitch?: number; amount?: number; register?: [[number, number], [number, number]] } = {}) {
    const [m, y] = o.register ?? [[2, -1], [-1, 2.5]];
    this.stroke = Math.ceil(Math.max(...[...m, ...y].map(Math.abs))) * 2 + 3;
    this.pass = new FSPass(SCREEN, { src: { value: this.target.texture }, pitch: { value: o.pitch ?? 6.5 }, amount: { value: o.amount ?? 0.5 }, regM: { value: uvOf(m) }, regY: { value: uvOf(y) } });
  }
  render(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget) { this.pass.render(r, out); }
  dispose() { this.pass.dispose(); this.target.dispose(); }
}
