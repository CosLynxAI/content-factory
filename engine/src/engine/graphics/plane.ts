// Type set into a surface of a real photo or footage frame (gold-in-world-type-push, villain-numbers-on-paper): the
// words drawn flat on a layer of the surface's own shape, then carried into the picture through a 4-corner
// homography, so they skew, shrink and push with the surface; the surface's light and grain come through by the
// blend (multiply into paper, a wall, a box; screen onto an emissive screen), and a cut-out of what stands in front
// (the lift gate's <name>.cut.png, drawn after with the photo's View) covers them: the title behind the head.
//
//   const board = planeLayer(1200, 400);                                   // the surface's own px, in init()
//   render: drawPlane(board, (c) => drawFigure(c, rollValue(...), ...));   // draw it as if seen flat
//           const quad = WALL.map((p) => toScreen(photo, view, p)) as Quad; // its corners in the photo, each frame
//           drawOnPlane(r, out, board.texture, quad, { mode: 'multiply', grain: 0.2, t: f.t });
//           drawMedia(r, out, cut, view);                                  // what stands in front
// In moving footage the corners come from the lift gate's tracker (liftguard.js public/media/<clip>/ --track
// "x,y x,y x,y x,y": a screen, a sign, a page, a wall, a box's side, in any clip or render cut into frames):
//   const track = await loadTrack('media/laptop.screen');                  // in init()
//   const quad = trackAt(track, ct).map((p) => toScreen(clip.at(ct), view, p)) as Quad;
import * as THREE from 'three';
import { FSPass, Layer2D, W, H } from '../gl';
import { clamp } from '../util';
import { setMarking } from '../legible';

/** A point, px. */
export type Pt = [number, number];
/** Four corners: top-left, top-right, bottom-right, bottom-left (the surface's own up, whatever the picture's). */
export type Quad = [Pt, Pt, Pt, Pt];
/** A 3x3 projective map, row-major: [x', y', w'] = H [x, y, 1]. */
export type Mat3 = [number, number, number, number, number, number, number, number, number];

/** The homography carrying the four corners `from` onto `to` (a direct linear solve, partial pivoting); null for a degenerate quad. */
export function homography(from: Quad, to: Quad): Mat3 | null {
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i]!, [u, v] = to[i]!;
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[p]![c]!)) p = r;
    if (Math.abs(A[p]![c]!) < 1e-10) return null;
    [A[c], A[p]] = [A[p]!, A[c]!];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const k = A[r]![c]! / A[c]![c]!;
      for (let q = c; q < 9; q++) A[r]![q]! -= k * A[c]![q]!;
    }
  }
  const h = A.map((row, i) => row[8]! / row[i]!);
  return [h[0]!, h[1]!, h[2]!, h[3]!, h[4]!, h[5]!, h[6]!, h[7]!, 1];
}

/** Where H takes a point. */
export function applyHomography(m: Mat3, [x, y]: Pt): Pt {
  const w = m[6] * x + m[7] * y + m[8];
  return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w];
}

/** The unit square, as a Quad (a plane layer's own corners, in uv). */
const UNIT: Quad = [[0, 0], [1, 0], [1, 1], [0, 1]];

/**
 * A layer for a surface: the words' own sheet, `w` x `h` px as if seen flat (match the surface's proportions: a
 * screen 4:3, a sign its own), mipmapped so it stays clean shrunk in perspective. Draw on `.ctx` in its px, then
 * `.upload()`, and drawOnPlane its `.texture`.
 */
export function planeLayer(w: number, h: number): Layer2D {
  const l = new Layer2D(w, h);
  l.texture.generateMipmaps = true;
  l.texture.minFilter = THREE.LinearMipmapLinearFilter;
  l.texture.anisotropy = 8;
  return l;
}

/**
 * Redraws a plane layer: cleared, `draw` given its context (its own px), uploaded. The type kits' legibility marks
 * are off inside it: their boxes would be the surface's px, not the screen's (the words in a plane are judged on
 * the stills, as a phone's own screen is: screens.ts).
 */
export function drawPlane(l: Layer2D, draw: (c: CanvasRenderingContext2D) => void) {
  l.clear();
  const was = setMarking(false);
  try { draw(l.ctx); } finally { setMarking(was); }
  l.upload();
}

/** How a surface takes the words. */
export interface PlaneOpts {
  /**
   * 'multiply' (default): ink into a lit surface, its light and grain showing through every letter (paper, a wall,
   * a box, a whiteboard); 'screen': light added onto an emissive one (a CRT, a phone, a sign at night), the
   * glass's own reflections kept; 'normal': opaque paint over it.
   */
  mode?: 'multiply' | 'screen' | 'normal';
  /** Opacity of the whole (default 1). */
  opacity?: number;
  /** How much of each letter the surface's grain breaks (default 0.15; 0 clean): ink that took on a rough surface. */
  grain?: number;
  /** The frame's time (the grain's seed: it boils on the frame clock, as the post's grain does). */
  t?: number;
}

const FRAG = /* glsl */ `
  uniform sampler2D tex; uniform mat3 inv; uniform vec2 screen; uniform float opacity, grain, seed; uniform int mode;
  float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  void main() {
    vec2 px = vec2(vUv.x * screen.x, (1.0 - vUv.y) * screen.y);
    vec3 q = inv * vec3(px, 1.0);
    if (q.z <= 0.0) discard;
    vec2 uv = q.xy / q.z;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
    vec4 c = texture(tex, vec2(uv.x, 1.0 - uv.y));
    float a = c.a * opacity * (1.0 - grain * hash21(floor(px) + seed));
    if (mode == 1) fragColor = vec4(mix(vec3(1.0), c.rgb, a), 1.0);
    else if (mode == 2) fragColor = vec4(c.rgb * a, 1.0);
    else fragColor = vec4(c.rgb * a, a);
  }`;

const passes = new Map<string, FSPass>();
function passFor(mode: 'multiply' | 'screen' | 'normal') {
  let p = passes.get(mode);
  if (p) return p;
  p = new FSPass(FRAG, {
    tex: { value: null }, inv: { value: new THREE.Matrix3() }, screen: { value: new THREE.Vector2(W, H) },
    opacity: { value: 1 }, grain: { value: 0 }, seed: { value: 0 }, mode: { value: 0 },
  }, { blending: THREE.CustomBlending, transparent: true });
  const m = p.mat;
  m.blendEquation = THREE.AddEquation;
  // multiply: dst * mix(1, ink, a); screen: dst * (1 - light) + light; normal: premultiplied over
  if (mode === 'multiply') { m.blendSrc = THREE.DstColorFactor; m.blendDst = THREE.ZeroFactor; }
  else if (mode === 'screen') { m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcColorFactor; }
  else { m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; }
  m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor;
  passes.set(mode, p);
  return p;
}

/**
 * Draws a plane layer's texture (planeLayer) into `out` on the screen quad `quad` (logical px, corners in the
 * surface's own order: its top-left first), through the homography, blended by `mode` with what is there: draw
 * the photo first and what stands in front after. A pure function of its arguments: give it the quad for this
 * frame (the surface's corners in the photo through its View: toScreen), and the words push with the picture.
 */
export function drawOnPlane(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, tex: THREE.Texture, quad: Quad, o: PlaneOpts = {}) {
  const toUnit = homography(quad, UNIT);
  if (!toUnit) return;
  const mode = o.mode ?? 'multiply', p = passFor(mode), u = p.u;
  u.tex!.value = tex;
  // (Matrix3.set takes rows, as the Mat3 is)
  (u.inv!.value as THREE.Matrix3).set(...toUnit);
  u.opacity!.value = clamp(o.opacity ?? 1);
  u.grain!.value = clamp(o.grain ?? 0.15);
  u.seed!.value = Math.round((o.t ?? 0) * 30) % 997;
  u.mode!.value = mode === 'multiply' ? 1 : mode === 'screen' ? 2 : 0;
  p.render(r, out);
}

/** A surface tracked through a clip by the lift gate: its four corners per frame of the clip (source px). */
export interface Track {
  fps: number;
  width: number;
  height: number;
  /** Per frame: the corners, and `held` where no confident pose was found (the last good one kept). */
  frames: { quad: Quad; held: boolean }[];
}

/** The track `<base>.track.json` the lift gate wrote beside the clip ('media/laptop' or 'media/laptop.screen'). */
export async function loadTrack(base: string): Promise<Track> {
  const r = await fetch(`${base.replace(/\/$/, '')}.track.json`);
  if (!r.ok || /text\/html/i.test(r.headers.get('content-type') || '')) throw new Error(`no track for public/${base}: track it with the lift gate first (liftguard.js public/<clip>/ --track "x,y x,y x,y x,y")`);
  return (await r.json()) as Track;
}

/**
 * The surface's corners at clip time ct (source px), eased between the frames either side so a motion-blur sub-frame
 * lands between them; held on the last frame past the clip's end (or looped).
 */
export function trackAt(tr: Track, ct: number, loop = false): Quad {
  const n = tr.frames.length, f = ct * tr.fps;
  const i = loop ? ((Math.floor(f) % n) + n) % n : clamp(Math.floor(f), 0, n - 1), j = loop ? (i + 1) % n : Math.min(n - 1, i + 1);
  const u = loop || (f >= 0 && f < n - 1) ? f - Math.floor(f) : 0, a = tr.frames[i]!.quad, b = tr.frames[j]!.quad;
  return a.map((p, k) => [p[0] + u * (b[k]![0] - p[0]), p[1] + u * (b[k]![1] - p[1])]) as Quad;
}
