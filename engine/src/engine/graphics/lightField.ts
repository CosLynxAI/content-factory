// The lit gradient: a light source and its banded falloff, built in float the way a designer builds one (offset wavy
// shapes stacked dark to light, blurred wide) and never as a Canvas2D sRGB ramp, which bands in the 8-bit encode.
//   source    where the light is: a 'point', an 'edge' (a line it rises from), a 'corner', or a 'bar' (a segment)
//   ramp      3-6 stops from the channel's palette roles, dark to light, mixed in oklch (palette.ts mixes Canvas2D
//             tones in the same space); `hueLead` turns the hue toward the next stop ahead of the lightness, so the
//             light warms (or cools) as it brightens. litRamp(role) is the one-colour ramp: ink -> its shade -> it ->
//             its lights. Black plus one hue, two of one family or a duotone; never unrelated hues
//   bands     2-4 offset wavy iso-curves (snoise, domain-warped by warp2), `softness` their blur as a share of the
//             field's shorter side; brightness rises toward the source
//   spill     the brightest band past 1.0 (the post's bloom takes it, in its own hue), the light outside a `rect`
//             landing on what is under it, and groundLight() for Ground's pool
//   grain     a visible static grain fixed to the sheet; TPDF dither (+-1 LSB, more where the field is smooth) always
//   t         slow motion: the source drifts and the warp turns over `period` s (8 s or more; 0 motion holds it still)
//   second    a second light on its own path (two lights may cross: the brighter band leads); either may be held
// It checks itself the first time it renders (check): along the gradient, rendered in float, quantised to 8 bit with
// and without its dither, a level step wider than 4 px that nothing breaks raises the dither; a motion that changes the
// light by more than 6% over half a period is damped. lumaAt(x, y) is its light for type placement; typeOn(box) the
// type colour from its own ramp and whether the box needs a scrim (mid-tones).
//
//   const field = new LightField({ source: { kind: 'corner', at: [1080, 1920] }, ramp: litRamp('signal'), rect: [150, 450, 780, 780] });
//   render: ground.render(r, out, { t, ...field.groundLight() }); field.render(r, out, { t });
import * as THREE from 'three';
import { FSPass, W, H, GROUND, makeRT, setBlend } from '../gl';
import { LIN, parseColour, oklch, mixLin, shade, light, css, type Colour } from '../palette';
import { clamp } from '../util';
import { logMotion } from '../motionlog';
import type { Cam2D } from './cam2d';

type P = [number, number];
type Rect = [number, number, number, number];
type RGB = [number, number, number];

export interface LightSource {
  /** 'point' (default), 'edge' (a straight line the light rises from), 'corner' (a point at a corner), 'bar' (a segment). */
  kind?: 'point' | 'edge' | 'corner' | 'bar';
  /** The point, the corner, a point on the edge, or the bar's start (screen px). */
  at: P;
  /** The bar's end; for an edge, the direction the light goes into the frame (default up from the foot: [0, -1]). */
  to?: P;
  /** The core's radius (px) for a point, a corner or a bar (default 0). */
  size?: number;
}

export interface LightFieldOpts {
  source: LightSource;
  /** 3-6 colours dark to light (roles or CSS); default litRamp('signal'). */
  ramp?: Colour[];
  /** px from the source to the dark end (default the field's longer side). */
  reach?: number;
  /** Offset wavy iso-curves, 2-4 (default 3). */
  bands?: number;
  /** Their blur as a share of the field's shorter side (default 0.25). */
  softness?: number;
  /** Domain-warp strength 0..1.5 (default 0.5). */
  warp?: number;
  /** 0..1: the hue's lead over the lightness between stops (default 0.5). */
  hueLead?: number;
  /** 0..1: the core's glow and the light outside the rect (default 0.5). */
  spill?: number;
  /** 0..1: visible static grain (default 0.25). */
  grain?: number;
  /** The card it fills (screen px) and its corner radius; omitted, the whole frame. */
  rect?: Rect;
  radius?: number;
  /** Seconds of one slow cycle (default 12; under 8 is held to 8). */
  period?: number;
  /** 0 holds the light still, 1 its full slow drift (default 1). */
  motion?: number;
  seed?: number;
  /**
   * A second light on its own path: both light the one field, the brighter band leading where they cross. `path` is
   * its travel (px) each way from `source.at` over the field's `period` (sin(2 pi t / period));
   * `motion` 0 holds it still (the first light is held by the field's own `motion: 0`). Its reach defaults to the field's.
   */
  second?: { source: LightSource; reach?: number; path?: P; motion?: number };
}

/** Where a light on a path stands at t: `at` plus `path` times sin(2 pi t / period) times `motion` (deterministic in t). @internal */
export function lightAt(at: P, path: P, motion: number, t: number, period: number): P {
  const k = Math.sin((2 * Math.PI * t) / Math.max(8, period)) * clamp(motion);
  return [at[0] + path[0] * k, at[1] + path[1] * k];
}

/** The self-check's numbers: along the gradient, undithered and as rendered. */
export interface FieldCheck {
  levelsPer100: number; widestStep: number; ditheredStep: number; noise: number; dither: number; motionChange: number;
  /** The judge's facts, never a verdict: distinct hue families in the ramp (over 2 reads as a rainbow), the hue's travel along it (degrees; near 0 a flat one-hue ramp), the source on the field's exact centre, and the spill (0: no light landing on the ground). */
  hueFamilies: number; hueSpan: number; centred: boolean; spill: number;
}

/** The one-colour ramp, dark to light: ink, the colour's shade, the colour, two of its lights (hue led toward the film's light). */
export const litRamp = (role: Colour = 'signal'): string[] => [css(LIN.ink), shade(role, 0.55), css(parseColour(role).lin), light(role, 0.45), light(role, 0.85)];

const MAX_STOPS = 6;

/** The ramp as oklch stops, lightness rising, hues unwrapped along the shorter arcs (a grey stop takes its neighbour's hue). */
function stopsOf(ramp: Colour[]): number[] {
  if (ramp.length < 2 || ramp.length > MAX_STOPS) throw new Error(`lightField: a ramp has 2-${MAX_STOPS} stops (got ${ramp.length})`);
  const s = ramp.map((c) => oklch(parseColour(c).lin)).sort((a, b) => a[0] - b[0]);
  for (let i = 0; i < s.length; i++) if (s[i]![1] < 0.02) s[i]![2] = (s[i + 1] ?? s[i - 1])![2];
  for (let i = s.length - 2; i >= 0; i--) if (s[i]![1] < 0.02) s[i]![2] = s[i + 1]![2];
  for (let i = 1; i < s.length; i++) { let d = s[i]![2] - s[i - 1]![2]; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; s[i]![2] = s[i - 1]![2] + d; }
  const flat = s.flat();
  while (flat.length < MAX_STOPS * 3) flat.push(0);
  return flat;
}

const FRAG = /* glsl */ `
uniform vec3 camA; uniform vec3 camB;
uniform float kind;                 // 0 point, 1 edge, 2 corner, 3 bar
uniform vec2 srcA, srcB; uniform float srcR, reach;
uniform vec3 stops[${MAX_STOPS}]; uniform int nStops;
uniform float hueLead, softness, warpAmt, spill, grainAmt, time, period, motion, ditherGain, seed, bands;
uniform vec4 rect; uniform float radius, hasRect;
uniform vec4 probe; uniform float probeOn, flatOut;   // probe: a 1-px line from probe.xy to probe.zw (the self-check); flatOut: no grain, no dither
uniform float has2, kind2, srcR2, reach2, motion2; uniform vec2 srcA2, srcB2;   // the second light (its place along its path set per frame)
float srcDist(vec2 p, float k, vec2 a, vec2 b, float r) {
  if (k > 0.5 && k < 1.5) return max(0.0, dot(p - a, normalize(b)));
  if (k > 2.5) return max(0.0, sdSegment(p, a, b) - r);
  return max(0.0, length(p - a) - r);
}
vec3 rampAt(float v) {
  float x = sat(v) * float(nStops - 1);
  int i = min(int(floor(x)), nStops - 2);
  float f = x - float(i);
  vec3 a = stops[i], b = stops[i + 1];
  float fh = 1.0 - pow(1.0 - f, 1.0 + 2.0 * hueLead);   // the hue arrives ahead of the lightness
  return oklchToLin(vec3(mix(a.x, b.x, f), mix(a.y, b.y, f), mix(a.z, b.z, fh)));
}
// a light's banded falloff at d (its distance over its reach): offset wavy iso-curves over a continuous falloff
float bandsOf(float d, vec2 q, float sr, float ph, float mot, float sd) {
  float soft = max(softness * sr, 0.02), v = 0.0;
  for (int i = 0; i < 4; i++) {
    if (float(i) >= bands) break;
    float fi = float(i);
    float wave = snoise(q * (0.8 + 0.4 * fi) + vec2(sd * 3.1 + 7.3 * fi, 2.9 * fi) + 0.1 * mot * vec2(sin(ph + fi), cos(ph + fi))) * 0.08 * (0.5 + warpAmt);
    v += 1.0 - smoothstep((fi + 0.5) / bands - soft, (fi + 0.5) / bands + soft, d + wave);
  }
  return mix(v / bands, 1.0 - smoothstep(0.0, 1.0, d), 0.3);   // no flat shelf between the bands
}
void main() {
  vec2 sp = vec2(vUv.x * ${W.toFixed(1)}, (1.0 - vUv.y) * ${H.toFixed(1)});
  vec2 p = probeOn > 0.5 ? mix(probe.xy, probe.zw, vUv.x) : vec2(dot(camA, vec3(sp, 1.0)), dot(camB, vec3(sp, 1.0)));
  float S = hasRect > 0.5 ? min(rect.z, rect.w) : ${Math.min(W, H).toFixed(1)};
  float ph = TAU * time / period;
  vec2 q = p / S;
  // the light drifts a little and the warp turns over slowly: a breath, never a shimmer
  vec2 drift = vec2(sin(ph), cos(ph * 0.73 + 1.3)) * 0.02 * S * motion;
  vec2 w = warp2(q * 0.7 + seed, 0.3 * motion * sin(ph * 0.5)) * warpAmt * 0.18 * S;
  float v = bandsOf(srcDist(p + w - drift, kind, srcA, srcB, srcR) / reach, q, S / reach, ph, motion, seed);
  // a second light, its own bands: where the two cross, the brighter leads (a smooth max: no seam between them)
  if (has2 > 0.5) v = sat(smax(v, bandsOf(srcDist(p + w, kind2, srcA2, srcB2, srcR2) / reach2, q, S / reach2, ph, motion2, seed + 4.7), 0.08));
  vec3 col = rampAt(v) * (1.0 + spill * 0.6 * smoothstep(0.8, 1.0, v));   // the core past 1.0: the bloom takes it in its own hue
  float inside = 1.0;
  if (hasRect > 0.5 && probeOn < 0.5) {
    float sd = sdBox(p - rect.xy - rect.zw * 0.5, rect.zw * 0.5 - radius) - radius;
    inside = aaFill(sd);
    vec3 glow = rampAt(v * 0.55) * spill * 0.25 * exp(-max(sd, 0.0) / (0.14 * S));   // its light landing outside the card, in its deeper hue
    col = col * inside + glow * (1.0 - inside);
  }
  if (flatOut < 0.5) {
    col *= 1.0 + grainAmt * (hash12(floor(p) + seed * 7.0) - 0.5) * 0.9;   // grain held on the sheet
    vec3 s = toSRGB(max(col, 0.0));
    float slope = length(fwidth(s)) * 255.0;   // 8-bit levels per px: the smoother, the more dither it needs
    s += tpdf(gl_FragCoord.xy, seed) * ditherGain * mix(1.5, 0.75, sat(slope)) / 255.0;
    col = toLinear(max(s, 0.0));
  }
  fragColor = vec4(col, inside);
}`;

const toSrgb = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(Math.max(v, 0), 1 / 2.4) - 0.055);
const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** The luma map's size (logical px per cell: 10). */
const MAP_W = Math.ceil(W / 10), MAP_H = Math.ceil(H / 10);
const SMALL = { depthBuffer: false, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, pxScale: 1 } as const;

/** A lit gradient: render() it after the ground (it fills the frame, or composites its rect over what is there). */
export class LightField {
  private pass: FSPass;
  private o: Required<Omit<LightFieldOpts, 'rect' | 'ramp' | 'source' | 'second'>> & { rect: Rect | null };
  private src: Required<LightSource>;
  private two: { src: Required<LightSource>; path: P; motion: number } | null;
  private ramp: Colour[];
  private r: THREE.WebGLRenderer | null = null;
  private map: { t: number; luma: Float32Array } | null = null;
  private mapRT: THREE.WebGLRenderTarget | null = null;
  /** The self-check's numbers, after the first render. */
  check: FieldCheck | null = null;

  constructor(o: LightFieldOpts) {
    const rect = o.rect ?? null;
    this.ramp = o.ramp ?? litRamp('signal');
    const s = o.source, kind = s.kind ?? 'point';
    this.src = { kind, at: s.at, to: s.to ?? (kind === 'edge' ? [0, -1] : s.at), size: s.size ?? 0 };
    const s2 = o.second?.source, k2 = s2?.kind ?? 'point';
    this.two = s2 ? { src: { kind: k2, at: s2.at, to: s2.to ?? (k2 === 'edge' ? [0, -1] : s2.at), size: s2.size ?? 0 }, path: o.second!.path ?? [0, 0], motion: clamp(o.second!.motion ?? 1) } : null;
    const span = rect ? Math.max(rect[2], rect[3]) : Math.max(W, H);
    this.o = {
      reach: o.reach ?? span, bands: clamp(Math.round(o.bands ?? 3), 2, 4), softness: clamp(o.softness ?? 0.25, 0.02, 0.6), warp: clamp(o.warp ?? 0.5, 0, 1.5),
      hueLead: clamp(o.hueLead ?? 0.5), spill: clamp(o.spill ?? 0.5), grain: clamp(o.grain ?? 0.25), rect, radius: o.radius ?? 0,
      period: Math.max(8, o.period ?? 12), motion: clamp(o.motion ?? 1), seed: o.seed ?? 1,
    };
    const st = stopsOf(this.ramp);
    this.pass = new FSPass(FRAG, {
      camA: { value: [1, 0, 0] }, camB: { value: [0, 1, 0] },
      kind: { value: ['point', 'edge', 'corner', 'bar'].indexOf(kind) }, srcA: { value: this.src.at }, srcB: { value: this.src.to }, srcR: { value: this.src.size }, reach: { value: this.o.reach },
      stops: { value: st }, nStops: { value: this.ramp.length },
      hueLead: { value: this.o.hueLead }, softness: { value: this.o.softness }, warpAmt: { value: this.o.warp }, spill: { value: this.o.spill }, grainAmt: { value: this.o.grain },
      time: { value: 0 }, period: { value: this.o.period }, motion: { value: this.o.motion }, ditherGain: { value: 1 }, seed: { value: this.o.seed }, bands: { value: this.o.bands },
      rect: { value: rect ?? [0, 0, W, H] }, radius: { value: this.o.radius }, hasRect: { value: rect ? 1 : 0 },
      probe: { value: [0, 0, 1, 0] }, probeOn: { value: 0 }, flatOut: { value: 0 },
      has2: { value: this.two ? 1 : 0 }, kind2: { value: ['point', 'edge', 'corner', 'bar'].indexOf(k2) }, srcA2: { value: this.two?.src.at ?? [0, 0] }, srcB2: { value: this.two?.src.to ?? [0, 0] },
      srcR2: { value: this.two?.src.size ?? 0 }, reach2: { value: o.second?.reach ?? o.reach ?? span }, motion2: { value: this.two?.motion ?? 0 },
    });
    // (a card composites over what is under it, its spill added; the whole frame overwrites like a ground)
    if (rect) setBlend(this.pass.mat, 'normal');
  }

  /** Draws the field into `out` at t (cam: the sheet's camera, as Ground's). */
  render(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, o: { t: number; cam?: Cam2D; depth?: number }) {
    if (GROUND.none && !this.o.rect) return; // (a whole-frame field is a ground: a layer over other pictures has none)
    this.r = r;
    const u = this.pass.u, inv = o.cam ? o.cam.inverse(o.t, o.depth) : ([[1, 0, 0], [0, 1, 0]] as const);
    (u.camA!.value as number[]).splice(0, 3, ...inv[0]);
    (u.camB!.value as number[]).splice(0, 3, ...inv[1]);
    if (!this.check) {
      this.selfCheck(r);
      // (its facts reach the film's sidecar, so the review states them to the judges: filmCheck.fieldNotes)
      const c = this.check!;
      logMotion({ k: 'field', t: o.t, hueFamilies: c.hueFamilies, hueSpan: c.hueSpan, centred: c.centred, spill: c.spill, ditheredStep: c.ditheredStep });
    }
    u.time!.value = o.t;
    this.placeSecond(o.t);
    this.pass.render(r, out);
  }

  /** The second light's place at t (a bar or an edge moves whole). */
  private placeSecond(t: number) {
    const two = this.two;
    if (!two) return;
    const a = lightAt(two.src.at, two.path, two.motion, t, this.o.period), u = this.pass.u;
    u.srcA2!.value = a;
    if (two.src.kind === 'bar') u.srcB2!.value = [two.src.to[0] + a[0] - two.src.at[0], two.src.to[1] + a[1] - two.src.at[1]];
  }

  /** Ground.render's light and lightTint: the pool where the light is, in the field's most saturated stop (its own hue) at the spill's strength. */
  groundLight(): { light: [number, number, number]; lightTint: RGB } {
    const s = this.src, at: P = s.kind === 'bar' ? [(s.at[0] + s.to[0]) / 2, (s.at[1] + s.to[1]) / 2] : s.at;
    const hue = parseColour(this.ramp.reduce((a, b) => (oklch(parseColour(b).lin)[1] > oklch(parseColour(a).lin)[1] ? b : a))).lin;
    return { light: [at[0], at[1], this.o.reach * 0.6], lightTint: hue.map((v) => v * this.o.spill * 0.06) as RGB };
  }

  /** The field's light (linear luma) at screen px (x, y) at the last rendered t; outside its rect, its spill only. 0 before a render. */
  lumaAt(x: number, y: number): number {
    const m = this.lumaMap();
    if (!m) return 0;
    const fx = clamp(x / 10 - 0.5, 0, MAP_W - 1), fy = clamp(y / 10 - 0.5, 0, MAP_H - 1), x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(MAP_W - 1, x0 + 1), y1 = Math.min(MAP_H - 1, y0 + 1);
    // (the target's rows run up from the bottom)
    const at = (i: number, j: number) => m[(MAP_H - 1 - j) * MAP_W + i]!;
    const a = fx - x0, b = fy - y0;
    return (at(x0, y0) * (1 - a) + at(x1, y0) * a) * (1 - b) + (at(x0, y1) * (1 - a) + at(x1, y1) * a) * b;
  }

  /**
   * Type over the field in `box` (screen px): its colour from the field's own ramp (the darkest stop over a bright core,
   * the lightest over the dark end), linear for markType, and whether the box crosses the mid-tones (display luma
   * 0.35-0.65 somewhere in it), where it wants a scrim or a frosted pane.
   */
  typeOn(box: [number, number, number, number]): { color: string; lin: RGB; scrim: boolean } {
    const xs = [box[0], (box[0] + box[2]) / 2, box[2]], ys = [box[1], (box[1] + box[3]) / 2, box[3]];
    const l = xs.flatMap((x) => ys.map((y) => toSrgb(this.lumaAt(x, y))));
    const mean = l.reduce((a, b) => a + b, 0) / l.length;
    const sorted = [...this.ramp].sort((a, b) => oklch(parseColour(a).lin)[0] - oklch(parseColour(b).lin)[0]);
    const pick = mean > 0.5 ? sorted[0]! : sorted[sorted.length - 1]!, lin = parseColour(pick).lin;
    return { color: css(lin), lin, scrim: l.some((v) => v >= 0.35 && v <= 0.65) };
  }

  private lumaMap(): Float32Array | null {
    const r = this.r, t = this.pass.u.time!.value as number;
    if (!r) return null;
    if (this.map && this.map.t === t) return this.map.luma;
    this.map = { t, luma: this.renderMap(r, t) };
    return this.map.luma;
  }
  private renderMap(r: THREE.WebGLRenderer, t: number) {
    const u = this.pass.u, was = r.getRenderTarget(), keep = u.time!.value;
    this.mapRT ??= makeRT(MAP_W, MAP_H, SMALL);
    u.flatOut!.value = 1; u.time!.value = t; this.placeSecond(t);
    const blend = this.pass.mat.blending;
    this.pass.mat.blending = THREE.NoBlending;
    this.pass.render(r, this.mapRT, true);
    this.pass.mat.blending = blend;
    u.flatOut!.value = 0; u.time!.value = keep; this.placeSecond(keep as number);
    const buf = new Float32Array(MAP_W * MAP_H * 4), luma = new Float32Array(MAP_W * MAP_H);
    r.readRenderTargetPixels(this.mapRT, 0, 0, MAP_W, MAP_H, buf);
    r.setRenderTarget(was);
    for (let i = 0; i < luma.length; i++) luma[i] = lum(buf[i * 4]!, buf[i * 4 + 1]!, buf[i * 4 + 2]!);
    return luma;
  }

  /** The field along its gradient, one sample a px (float RGB), from the source out past its reach: dithered or not. */
  private probe(r: THREE.WebGLRenderer, dithered: boolean): Float32Array {
    const s = this.src, u = this.pass.u, rect = this.o.rect;
    const a: P = s.kind === 'bar' ? [(s.at[0] + s.to[0]) / 2, (s.at[1] + s.to[1]) / 2] : s.at;
    const c: P = rect ? [rect[0] + rect[2] / 2, rect[1] + rect[3] / 2] : [W / 2, H / 2];
    let d: P = s.kind === 'edge' ? s.to : [c[0] - a[0], c[1] - a[1]];
    const n = Math.hypot(d[0], d[1]);
    d = n > 1e-6 ? [d[0] / n, d[1] / n] : [0, 1];
    const len = Math.min(4096, Math.max(64, Math.round(this.o.reach * 1.05)));
    const rt = makeRT(len, 1, SMALL), buf = new Float32Array(len * 4), out = new Float32Array(len * 3);
    u.probe!.value = [a[0], a[1], a[0] + d[0] * len, a[1] + d[1] * len]; u.probeOn!.value = 1; u.flatOut!.value = dithered ? 0 : 1;
    const blend = this.pass.mat.blending;
    this.pass.mat.blending = THREE.NoBlending;
    this.pass.render(r, rt, true);
    this.pass.mat.blending = blend;
    u.probeOn!.value = 0; u.flatOut!.value = 0;
    r.readRenderTargetPixels(rt, 0, 0, len, 1, buf);
    rt.dispose();
    for (let i = 0; i < len; i++) for (let k = 0; k < 3; k++) out[i * 3 + k] = buf[i * 4 + k]!;
    return out;
  }

  /** The build-time check (see the header): banding along the gradient, then the motion's light change. */
  private selfCheck(r: THREE.WebGLRenderer) {
    const was = r.getRenderTarget(), u = this.pass.u;
    const q8 = (v: number) => Math.round(clamp(toSrgb(v)) * 255);
    const flat = this.probe(r, false), n = flat.length / 3;
    const key = (b: Float32Array, i: number) => q8(b[i * 3]!) * 65536 + q8(b[i * 3 + 1]!) * 256 + q8(b[i * 3 + 2]!);
    // runs of one 8-bit colour where the float colour under it keeps changing: the steps an encode shows as contours
    const steps = (b: Float32Array) => {
      const runs: number[] = [];
      let start = 0;
      for (let i = 1; i <= n; i++) {
        if (i < n && key(b, i) === key(b, start)) continue;
        const moved = Math.abs(lum(flat[start * 3]!, flat[start * 3 + 1]!, flat[start * 3 + 2]!) - lum(flat[(i - 1) * 3]!, flat[(i - 1) * 3 + 1]!, flat[(i - 1) * 3 + 2]!)) > 1e-5;
        if (moved || i - start === 1) for (let k = start; k < i; k++) runs.push(i - start);
        start = i;
      }
      runs.sort((x, y) => x - y);
      return runs.length ? runs[Math.floor(runs.length * 0.99)]! : 0;
    };
    let changes = 0, ramped = 0;
    for (let i = 1; i < n; i++) {
      const df = Math.abs(lum(flat[i * 3]!, flat[i * 3 + 1]!, flat[i * 3 + 2]!) - lum(flat[(i - 1) * 3]!, flat[(i - 1) * 3 + 1]!, flat[(i - 1) * 3 + 2]!));
      if (df > 1e-6) { ramped++; if (key(flat, i) !== key(flat, i - 1)) changes++; }
    }
    const widest = steps(flat);
    let gain = 1, dith = this.probe(r, true), dStep = steps(dith);
    // (a step wider than 4 px nothing breaks: more dither, up to 3 LSB)
    while (dStep > 4 && gain < 3) { gain = Math.min(3, gain * 1.5); u.ditherGain!.value = gain; dith = this.probe(r, true); dStep = steps(dith); }
    let se = 0;
    for (let i = 0; i < flat.length; i++) { const e = q8(dith[i]!) - clamp(toSrgb(flat[i]!)) * 255; se += e * e; }
    // the motion: the light at t = 0 against half a period on, as a share of its mean (over 6%: damped to 6%)
    let change = 0;
    if (this.o.motion > 0) {
      const a = this.renderMap(r, 0), b = this.renderMap(r, this.o.period / 2);
      let diff = 0, sum = 0;
      for (let i = 0; i < a.length; i++) { diff += Math.abs(toSrgb(a[i]!) - toSrgb(b[i]!)); sum += toSrgb(a[i]!); }
      change = sum > 0 ? diff / sum : 0;
      if (change > 0.06) { this.o.motion *= 0.06 / change; u.motion!.value = this.o.motion; }
    }
    r.setRenderTarget(was);
    // (hue families: the chromatic stops' hues, split where neighbours are more than 40 degrees apart)
    const hues = this.ramp.map((c) => oklch(parseColour(c).lin)).filter((c) => c[1] > 0.03).map((c) => ((c[2] * 180) / Math.PI + 360) % 360).sort((a, b) => a - b);
    const gaps = hues.map((h, i) => (i ? h - hues[i - 1]! : h + 360 - hues[hues.length - 1]!));
    const families = hues.length < 2 ? hues.length : Math.max(1, gaps.filter((g) => g > 40).length);
    const span = hues.length < 2 ? 0 : 360 - Math.max(...gaps);
    const s = this.src, rc = this.o.rect, mid: P = rc ? [rc[0] + rc[2] / 2, rc[1] + rc[3] / 2] : [W / 2, H / 2];
    const centred = s.kind !== 'edge' && Math.hypot(s.at[0] - mid[0], s.at[1] - mid[1]) < 0.03 * Math.min(W, H);
    this.check = { hueFamilies: families, hueSpan: Math.round(span), centred, spill: this.o.spill, levelsPer100: ramped ? Math.round((changes / ramped) * 1000) / 10 : 0, widestStep: widest, ditheredStep: dStep, noise: Math.round(Math.sqrt(se / flat.length) * 100) / 100, dither: Math.round(gain * 100) / 100, motionChange: Math.round(change * 1000) / 1000 };
    const c = this.check;
    // (said in the render's log when it had to change something: the film agent sees what its params asked)
    (gain > 1 || change > 0.06 ? console.warn : console.log)(`lightField: ${c.levelsPer100} levels/100 px, widest 8-bit step ${c.widestStep} px undithered, ${c.ditheredStep} px as drawn (dither ${c.dither} LSB, noise ${c.noise} levels), motion ${(c.motionChange * 100).toFixed(1)}% light change; ${c.hueFamilies} hue families, hue travels ${c.hueSpan} deg, source ${c.centred ? 'on the exact centre' : 'off centre'}, spill ${c.spill}`);
  }

  dispose() { this.pass.dispose(); this.mapRT?.dispose(); }
}

// ---- the field on a Canvas2D sheet ----
// The same oklch ramp and TPDF dither for a gradient a 2D kit paints (a cel sky, a stage's light pool): computed in float
// and dithered before its 8-bit write, so no 8-bit step is baked into the layer. Cached by its size and stops: a pool
// that breathes is drawn with globalAlpha over the one cached picture.

export interface RampOpts {
  /** [offset 0..1, colour (roles or CSS, alpha allowed)] in order. */
  stops: [number, Colour][];
  /** Linear: from -> to (default the rect's top to its foot). */
  from?: P;
  to?: P;
  /** Radial: centre and radius (overrides from/to); an offset is the share of the radius. */
  radial?: [number, number, number];
}

const RAMPS = new Map<string, HTMLCanvasElement>();
const RAMP_CACHE = 10;
/** A pixel's TPDF dither in (-1, 1): two integer-hashed taps. */
function tpdf(i: number, k: number) {
  const h = (x: number) => { x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
  return h(i * 3 + k) + h(i * 3 + k + 0x9e3779b) - 1;
}

/** Paints a ramp over `rect` (canvas coordinates of `c`), mixed in oklch and dithered at the context's own pixel scale. */
export function paintRamp(c: CanvasRenderingContext2D, rect: Rect, o: RampOpts) {
  const [x, y, w, h] = rect, tf = c.getTransform(), sx = Math.hypot(tf.a, tf.b) || 1, sy = Math.hypot(tf.c, tf.d) || 1;
  const pw = Math.max(1, Math.min(4096, Math.round(w * sx))), ph = Math.max(1, Math.min(4096, Math.round(h * sy)));
  const from = o.from ?? [x, y], to = o.to ?? [x, y + h];
  const key = JSON.stringify([pw, ph, w, h, o.stops, o.radial ? [o.radial[0] - x, o.radial[1] - y, o.radial[2]] : [from[0] - x, from[1] - y, to[0] - x, to[1] - y]]);
  let cv = RAMPS.get(key);
  if (!cv) {
    // the ramp's 1024-entry table in float: colour in oklch between the stops, alpha linear, in display values
    const st = [...o.stops].sort((a, b) => a[0] - b[0]).map(([at, col]) => ({ at, ...parseColour(col) }));
    const N = 1024, lut = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1);
      let j = 0;
      while (j < st.length - 2 && st[j + 1]!.at < u) j++;
      const a = st[j]!, b = st[Math.min(j + 1, st.length - 1)]!, k = b.at > a.at ? clamp((u - a.at) / (b.at - a.at)) : u >= b.at ? 1 : 0;
      const col = mixLin(a.lin, b.lin, k);
      for (let ch = 0; ch < 3; ch++) lut[i * 4 + ch] = clamp(toSrgb(col[ch]!)) * 255;
      lut[i * 4 + 3] = (a.a + (b.a - a.a) * k) * 255;
    }
    cv = document.createElement('canvas');
    cv.width = pw; cv.height = ph;
    const g = cv.getContext('2d')!, img = g.createImageData(pw, ph), d = img.data;
    const [fx, fy] = from, dx = to[0] - fx, dy = to[1] - fy, dd = dx * dx + dy * dy || 1;
    for (let py = 0; py < ph; py++) {
      const Y = y + ((py + 0.5) / ph) * h;
      for (let px = 0; px < pw; px++) {
        const X = x + ((px + 0.5) / pw) * w;
        const u = o.radial ? Math.hypot(X - o.radial[0], Y - o.radial[1]) / Math.max(1e-6, o.radial[2]) : ((X - fx) * dx + (Y - fy) * dy) / dd;
        const f = clamp(u) * (N - 1), i0 = Math.floor(f), i1 = Math.min(N - 1, i0 + 1), t = f - i0, p = py * pw + px;
        for (let ch = 0; ch < 4; ch++) d[p * 4 + ch] = Math.round(lut[i0 * 4 + ch]! + (lut[i1 * 4 + ch]! - lut[i0 * 4 + ch]!) * t + tpdf(p, ch));
      }
    }
    g.putImageData(img, 0, 0);
    RAMPS.set(key, cv);
    if (RAMPS.size > RAMP_CACHE) RAMPS.delete(RAMPS.keys().next().value!);
  }
  c.drawImage(cv, x, y, w, h);
}
