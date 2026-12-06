// Seams: the cut out of one scene into the next as a move the eye rides, drawn by the incoming scene. The
// timeline overlaps the two entries by the seam's length (the incoming starts before the outgoing ends); the
// incoming scene sets `handlesTransition = true`, draws itself into seamInto(f, out), then calls one seam,
// which composites f.under (the outgoing scene's picture this frame) with its own over f.tin (0..1 through
// the overlap). Outside the overlap a seam draws nothing and seamInto() is `out` itself, so the same
// render() serves the whole entry. Every seam is a pure function of the frame (f.tin, and for the seams with
// phases of fixed seconds, f.t and f.start): the export's sub-frames blur the moving edge as a shutter would.
// The paper seam (peel, curled or ripped) is drawn crisp instead, at the frame's own time (crispTin): paper moves
// by hand, so each frame shows one edge, never stepped copies of it.
// A frame that draws into seamInto() and calls no seam is shown as a hard cut, with a warning (seamLeftover):
// a scene that cuts hard draws into `out` itself. Every seam logs itself as a `seam` motion event.
//
//   override handlesTransition = true;
//   override render(f: Frame, out: THREE.WebGLRenderTarget) {
//     const r = this.ctx.renderer, to = seamInto(f, out);       // this scene draws into `to`, never `out`
//     drawMedia(r, to, this.photo, view); this.ctx.comp.draw(r, this.layer.texture, to);
//     into(r, f, out, { at: this.pin });                         // the next beat opens out of the marked point
//   }
//   // src/timeline.ts: a 0.33 s iris straddling the cut
//   E('map', 'map', 0, cut('lab') + 0.17), E('lab', 'lab', cut('lab') - 0.17, sceneCut(3)),
//
// The seams come in two lengths: quick joins of 5-14 frames (an iris, a window, a pull back, a dissolve or a
// reskin, a slide, a camera move, an implode) and journeys with something to read during them (a lens holding
// the next scale 1.4-2.3 s, a drain or a held edge trace 1.0-1.4 s, a pull that claims the scale 1.5-3 s); nothing
// slow that has nothing to read. Through the subject: into() opens the next beat through a shape the story owns
// (the iris out of a marked point, a lens that holds the next scale, a window the camera pushes through, a passing
// object's wake), pull() is its way back up, relook() redraws the same registered object in its next medium,
// implode() crushes a turn into its carried mark and opens the next beat out of it. move() hides the cut inside one
// camera move over both pictures (a dolly through, a whip-spin, a swoop); travelCut() is the whip, slide, panels
// and defocus cut between neighbours; peel() turns or rips the page in a paper film; paintWipe() lays the next
// beat over the last in broad brush strokes (one medium painted over the next); dip() is a cel run's colour dip
// (graphics/cel.ts). Hard cuts: strobeAt() times a strobe burst and its hold, flashAt() a 3-frame negative (black and white
// swapped) or a white flash on a big cut. A magic move or a match cut needs no overlap: the incoming
// scene draws the shared element carried from where the outgoing left it (carry), or opens its camera with the shape
// on the same screen spot (matchKey, graphics/cam2d.ts; a Handoff, handoff.ts), and the rest hard-cuts.
import * as THREE from 'three';
import { FSPass, makeRT, W, H, SUBFRAME, Layer2D } from './gl';
import { FPS } from '../format';
import { brushStroke, trim } from './graphics/ink';
import type { Frame, PostOverrides } from './scene';
import type { Handoff } from './handoff';
import { LIN, parseColour, type PaletteKey, type Colour } from './palette';
import { LineBatch } from './lines';
import { stars, Flare, emitInto } from './graphics/light';
import { clamp, lerp, ease, spring, EASE, WHIP_CUT, DUR, hexToLinear, frameIdx } from './util';
import { logEnter, logMotion, motionScene } from './motionlog';
import { drawMedia, type Footage, type View } from './media';

type Rect = [number, number, number, number];
type P = [number, number];
/** A shape a seam opens through or keeps: any texture whose alpha is the region (a Layer2D, a render target, `{ texture: media.tex }`). */
export type SeamShape = { texture: THREE.Texture };

const SEAM_FRAG = /* glsl */ `
uniform sampler2D a, b;  // the outgoing picture (f.under); this scene's own (seamInto's target)
uniform sampler2D msk;   // a shape's texture: alpha its fill, and on a Layer2D green its rim (into, pull, relook's keep)
uniform bool greenRim;   // msk's green is a rim drawn on a Layer2D (any other texture, a picture's own green is not)
uniform bool own;        // b holds this scene's picture: write the whole frame (else draw the outgoing's share over it)
uniform int kind;        // 1 into, 2 move, 4 rip, 5 peel, 6 pull, 7 relook, 8 implode, 9 travelCut, 10 dip (and the hard cut), 11 paint
uniform vec2 screen;
uniform vec4 p0, p1, p2, p3, p4;
uniform float rule;      // the rim (into, pull, implode's iris), px
uniform vec3 c0, c1;     // the rim's colour (relook: the lines'); a fill's or the ground's
vec2 uvOf(vec2 px) { return vec2(px.x / screen.x, 1.0 - px.y / screen.y); }
// a disc blur of radius r px (n taps on a golden-angle spiral, n <= 48: smooth once the sub-frames average)
vec3 disc(sampler2D t, vec2 px, float r, int n) {
  if (r < 0.5) return texture(t, uvOf(px)).rgb;
  vec3 s = vec3(0.0);
  for (int i = 0; i < 48; i++) {
    if (i >= n) break;
    float d = sqrt((float(i) + 0.5) / float(n)) * r, an = float(i) * 2.39996323;
    s += texture(t, uvOf(px + vec2(cos(an), sin(an)) * d)).rgb;
  }
  return s / float(n);
}
// a blur along dir over len px (16 taps: a pan's smear)
vec3 smear(sampler2D t, vec2 px, vec2 dir, float len) {
  if (len < 0.5) return texture(t, uvOf(px)).rgb;
  vec3 s = vec3(0.0);
  for (int i = 0; i < 16; i++) s += texture(t, uvOf(px + dir * ((float(i) + 0.5) / 16.0 - 0.5) * len)).rgb;
  return s / 16.0;
}
// 1 inside the frame [0, screen], anti-aliased over a px
float inFrame(vec2 q) { vec2 d = min(q, screen - q); return clamp(min(d.x, d.y) + 0.5, 0.0, 1.0); }
// a rounded rect's signed distance: half size h, corner radius r
float sdRRect(vec2 q, vec2 h, float r) { return sdBox(q, max(h - r, vec2(0.0))) - r; }
// a rim of rule px centred on a shape's edge, d its signed distance in screen px
float rimOn(float d) { return rule > 0.0 ? clamp(rule * 0.5 + 0.5 - abs(d), 0.0, 1.0) : 0.0; }
// a mask's coverage, sharpened as it is magnified s times: its 0.5 line held to a feather of fe screen px; never softer
// than the mask itself (unmagnified or shrunk, a hard mask's clear stays clear: no veil of either picture over the frame)
float maskCover(float al, float s, float fe) { return clamp((al - 0.5) * max(s / max(2.0 * fe, 1.0), 1.0) + 0.5, 0.0, 1.0); }
// a mask's own rim (its green) fading as it is magnified: drawn a few px wide at rest, never a slab across the frame
float rimFade(float s) { return min(1.0, 2.0 / max(s, 1e-3)); }
// a torn edge: how far the tear wanders from its line at s px along it (rough px), and the width of the paper's
// pale core it bares there (rim px): long slow wanders, a fine ragged bite, both fixed to the paper
// (smooth noise at every scale: paper tears in long curves with a soft fine bite, never a sawtooth)
float tornAt(float s, float seed, float rough) { return rough * (0.78 * fbm(vec2(s * 0.0065, seed), 3) + 0.22 * fbm(vec2(s * 0.045, seed + 3.1), 3)); }
float rimAt(float s, float seed, float rim) { return rim * (0.3 + 0.7 * (0.5 + 0.5 * fbm(vec2(s * 0.03, seed + 7.3), 3))); }
// the paper's core where it tears: whiter than its printed face, a little mottled
vec3 paperCore(vec2 q, float seed) { return C_BONE * (1.06 + 0.05 * snoise(q * 0.31 + seed) + 0.03 * hash12(floor(q * 0.7))); }
// the fibres standing out of a torn edge at s px along it, e px into the paper (e < 0: past the edge): strands
// 2 px apart in clumps along the edge, each leaning its own way, mostly short and a few up to 14 px
float fibreAt(float s, float e, float seed) {
  if (e >= 0.0) return 0.0;
  float h0 = hash12(vec2(floor(s / 2.0), seed)), sl = s + e * 0.5 * (h0 - 0.5);
  float h = hash12(vec2(floor(sl / 2.0), seed)), len = 1.5 + 12.5 * h * h * h, w = 1.0 - abs(fract(sl / 2.0) - 0.5) * 2.0;
  float clump = step(0.5 - 0.3 * snoise(vec2(s * 0.06, seed + 5.1)), h);
  return clump * smoothstep(0.3, 0.75, w) * (1.0 - smoothstep(len * 0.5, len, -e));
}
// a torn half's face bending up off the page toward its edge, e px in from the edge past its core: it turns
// from the light
float liftAt(float e) { return 1.0 - 0.16 * exp(-max(e, 0.0) / 40.0); }
// a point's signed distance to the frame's edge, px (> 0 inside)
float sdFrame(vec2 q) { return min(min(q.x, q.y), min(screen.x - q.x, screen.y - q.y)); }
// the back of the outgoing page: its paper, the print showing through it faintly, lit by l
vec3 pageBack(vec2 q, float l) { return mix(C_BONE * 0.86, texture(a, uvOf(q)).rgb, 0.12) * l; }
// the outgoing's light as the eye reads it (display-encoded luma)
float lumA(vec2 q) { return luma(toSRGB(sat(texture(a, uvOf(q)).rgb))); }
// the outgoing's light round q, averaged over a box 2r px across (r under half a px: one texel)
float lumBox(vec2 q, float r) {
  if (r < 0.5) return lumA(q);
  return 0.25 * (lumA(q + vec2(-r, -r)) + lumA(q + vec2(r, -r)) + lumA(q + vec2(-r, r)) + lumA(q + vec2(r, r)));
}
// the outgoing's light gradient at q, a 3x3 Sobel over h px, each tap a box a third of h (a full step in
// light reads 1 at any h)
vec2 grad(vec2 q, float h) {
  float r = h > 2.0 ? h / 3.0 : 0.0;
  float tl = lumBox(q + vec2(-h, -h), r), tc = lumBox(q + vec2(0.0, -h), r), tr = lumBox(q + vec2(h, -h), r);
  float ml = lumBox(q + vec2(-h, 0.0), r), mr = lumBox(q + vec2(h, 0.0), r);
  float bl = lumBox(q + vec2(-h, h), r), bc = lumBox(q + vec2(0.0, h), r), br = lumBox(q + vec2(h, h), r);
  return vec2((tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl), (bl + 2.0 * bc + br) - (tl + 2.0 * tc + tr)) * 0.25;
}
// the outgoing's edges at q as a line about 2 px wide: the strongest of a fine, a middle and a broad Sobel (a
// soft photograph's edges are broad), over the threshold th, kept only on its ridge across the edge (no weaker
// than its two neighbours 2 px along the gradient; the tolerance falls with the scale, so a broad edge's gentle
// ridge is as thin as a sharp one's)
float edgeLine(vec2 q, float th) {
  vec2 g = grad(q, 1.25), g2 = grad(q, 3.0), g3 = grad(q, 7.0);
  float h = 1.25;
  if (length(g2) > length(g)) { g = g2; h = 3.0; }
  if (length(g3) > length(g)) { g = g3; h = 7.0; }
  float m = length(g);
  if (m < th) return 0.0;
  vec2 n = g / m;
  float side = max(length(grad(q + n * 2.0, h)), length(grad(q - n * 2.0, h))), tol = 0.09 * m * (1.25 / h) * (1.25 / h);
  return smoothstep(th, th * 1.3, m) * smoothstep(-tol, 0.0, m - side);
}
// the outgoing's mean colour (16 taps over the frame): a window's parent look
vec3 meanA() {
  vec3 s = vec3(0.0);
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) s += texture(a, vec2((float(i) + 0.5) / 4.0, (float(j) + 0.5) / 4.0)).rgb;
  return s / 16.0;
}
// a picture moved by the camera: about c, scaled s, rolled r, its plane turned yaw about its upright axis through c
// (a card swinging away in perspective) and slid sl px sideways; ok 0 where the turned plane is behind the eye
vec2 movedPt(vec2 px, vec2 c, float s, float r, float yaw, float sl, out float ok) {
  vec2 d = px - c - vec2(sl, 0.0);
  float cs = cos(r), sn = sin(r);
  d = vec2(cs * d.x + sn * d.y, -sn * d.x + cs * d.y) / s;
  ok = 1.0;
  if (abs(yaw) > 1e-4) {
    float F = screen.y * 1.1, den = F * cos(yaw) - d.x * sin(yaw);
    if (den <= 1.0) { ok = 0.0; return c; }
    float u = d.x * F / den;
    d = vec2(u, d.y * (F + u * sin(yaw)) / F);
  }
  return c + d;
}
// the moved picture smeared along its own move over 16 taps (mk 0: a zoom blur, bl the log-scale spread; 1: along
// the turn, bl radians; 2: along the swing, bl px), and how much of the pixel it covers
vec3 moved(sampler2D t, vec2 px, vec2 c, float s, float r, float yaw, float sl, float bl, int mk, out float cov) {
  vec3 sum = vec3(0.0);
  float k = 0.0;
  for (int i = 0; i < 16; i++) {
    float w = (float(i) + 0.5) / 16.0 - 0.5, ok, sc = s, rr = r, ss = sl;
    if (mk == 0) sc *= exp(w * bl); else if (mk == 1) rr += w * bl; else ss += w * bl;
    vec2 q = movedPt(px, c, sc, rr, yaw, ss, ok);
    float a = ok * inFrame(q);
    sum += texture(t, uvOf(q)).rgb * a; k += a;
  }
  cov = k / 16.0;
  return k > 0.0 ? sum / k : vec3(0.0);
}
void main() {
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * screen;
  // (an iris shows both pictures in place; a camera move, a window and a pull move them)
  vec3 A = vec3(0.0), B = own ? texture(b, vUv).rgb : vec3(0.0);
  float m = 0.0;       // this scene's share of the pixel (1 - the outgoing's)
  float acc = 0.0;     // the rim's coverage (in c0)
  float sh = 0.0;      // the shadow the outgoing casts on this scene
  if (kind == 1) {
    // p0: the shape's centre on screen now (xy), its scale (z), the feather (w); p1: its anchor at scale 1 (xy),
    // the shape (z: 0 circle, 1 rounded rect, 2 mask), the mode (w: 0 in place, 1 lens: this scene shifted by
    // p3.xy, 2 window: this scene in the box p3 and the outgoing grown with the shape); p2: the circle's radius
    // (x) or the rect's half size (xy) and corner (z), and the fill (w: 1 the shape holds c1); p4: the parent
    // grade (x), the rect's centre from its anchor (zw)
    float s = p0.z;
    vec2 q = p1.xy + (px - p0.xy) / s;
    float cov;
    if (p1.z < 0.5) { float d = (length(q - p1.xy) - p2.x) * s; cov = 1.0 - smoothstep(-p0.w, p0.w, d); acc = rimOn(d); }
    else if (p1.z < 1.5) { float d = sdRRect(q - p1.xy - p4.zw, p2.xy, p2.z) * s; cov = 1.0 - smoothstep(-p0.w, p0.w, d); acc = rimOn(d); }
    else { vec4 k = texture(msk, uvOf(q)) * inFrame(q); cov = maskCover(k.a, s, p0.w); acc = greenRim ? k.g * rimFade(s) : 0.0; }
    if (p1.w > 1.5) {
      A = texture(a, uvOf(q)).rgb;
      if (own) B = texture(b, uvOf((px - p3.xy) / (p3.zw - p3.xy) * screen)).rgb;
    } else {
      A = texture(a, vUv).rgb;
      if (own && p1.w > 0.5) B = texture(b, uvOf(px - p3.xy)).rgb;
    }
    if (p2.w > 0.5) B = c1;
    else if (own && p4.x > 0.0) { vec3 mA = meanA(); B = mix(B, mA * (luma(B) / max(luma(mA), 1e-3)), p4.x); }
    m = cov;
  } else if (kind == 2) {
    // move: p0: the point it moves about (xy), the picture's scale (z), the blur (w); p1: the phase (x: 0 the
    // outgoing, 1 this scene), the roll (y), the yaw (z), the slide (w, px); p2.x: the move (0 dolly, 1 spin, 2
    // swoop); p3: the dolly's outgoing at the swap round this scene (x scale, y blur). Round the picture: the
    // outgoing at the swap (a dolly) or the dark it moves through (c1)
    int mk = int(p2.x + 0.5);
    float cov;
    if (p1.x < 0.5) A = mix(c1, moved(a, px, p0.xy, p0.z, p1.y, p1.z, p1.w, p0.w, mk, cov), cov);
    else {
      if (mk == 0) { float ca; A = mix(c1, moved(a, px, p0.xy, p3.x, 0.0, 0.0, 0.0, p3.y, 0, ca), ca); } else A = c1;
      if (own) { B = moved(b, px, p0.xy, p0.z, p1.y, p1.z, p1.w, p0.w, mk, cov); m = cov; } else m = 1.0;
    }
  } else if (kind == 4) {
    // p0: the tear's normal (xy), the line's place along it from p1.xy, its roughness; p1: a point on the line
    // (xy), the torn rim, and the split (0: the outgoing torn away behind the travelling line; > 0: torn in two
    // along the line, each half pulled this far away from it)
    vec2 n = p0.xy, tg = vec2(-n.y, n.x);
    float seed = 3.7 + fract(dot(p1.xy, vec2(0.0131, 0.0071))) * 40.0;
    if (p1.w <= 0.0) {
      float s = dot(px - p1.xy, tg);
      float side = dot(px - p1.xy, n) - p0.z - tornAt(s, seed, p0.w);   // > 0: the outgoing paper, still there
      float paper = smoothstep(-0.75, 0.75, side), rimW = rimAt(s, seed, p1.z);
      vec3 core = paperCore(px, seed);
      A = mix(core, mix(texture(a, vUv).rgb * liftAt(side - rimW), core, 1.0 - smoothstep(rimW - 0.75, rimW + 0.75, side)), paper);
      m = (1.0 - paper) * (1.0 - fibreAt(s, side, seed));
      sh = 0.5 * exp(-max(-side, 0.0) / 28.0);
    } else {
      // (the rim, the gap and the shadow grow in over the split's first px: at 0 the page is whole)
      // (the halves lift toward the lens as they part, 3.5% larger once 200 px apart)
      float open = smoothstep(0.0, 3.0, p1.w), lift = 1.0 + 0.035 * smoothstep(0.0, 200.0, p1.w);
      vec2 ql = screen * 0.5 + (px - screen * 0.5) / lift, qa = ql + n * p1.w, qb = ql - n * p1.w;
      float sa0 = dot(qa - p1.xy, tg), sb0 = dot(qb - p1.xy, tg);
      float sa = dot(qa - p1.xy, n) - tornAt(sa0, seed, p0.w);   // half A lies where sa < 0
      float sb = dot(qb - p1.xy, n) - tornAt(sb0, seed, p0.w);   // half B where sb > 0
      float inA = (1.0 - smoothstep(-0.75, 0.75, sa)) * inFrame(qa), inB = smoothstep(-0.75, 0.75, sb) * inFrame(qb);
      float ra = rimAt(sa0, seed, p1.z) * open, rb = rimAt(sb0, seed, p1.z) * open;
      vec3 ca = mix(texture(a, uvOf(qa)).rgb * mix(1.0, liftAt(-sa - ra), open), paperCore(qa, seed), 1.0 - smoothstep(ra - 0.75, ra + 0.75, -sa));
      vec3 cb = mix(texture(a, uvOf(qb)).rgb * mix(1.0, liftAt(sb - rb), open), paperCore(qb, seed), 1.0 - smoothstep(rb - 0.75, rb + 0.75, sb));
      // (each half's fibres stand out of its edge into the gap, over whatever shows there)
      float fib = max(fibreAt(sa0, -sa, seed) * inFrame(qa), fibreAt(sb0, sb, seed + 1.7) * inFrame(qb)) * open;
      float cov = inA + inB * (1.0 - inA);
      vec3 torn2 = ca * inA + cb * inB * (1.0 - inA);
      fib *= 1.0 - cov;
      torn2 += paperCore(px, seed) * fib; cov += fib;
      torn2 = cov > 0.0 ? torn2 / cov : vec3(0.0);
      A = mix(texture(a, vUv).rgb, torn2, open);
      m = (1.0 - cov) * open;
      sh = open * min(0.8, 0.7 * exp(-max(sa, 0.0) / 40.0) + 0.7 * exp(-max(-sb, 0.0) / 40.0));
    }
  } else if (kind == 5) {
    // p0: the corner the page lifts from (xy) and the way it peels (zw, unit); p1: the fold's place along it, the
    // curl's radius. The lifted page rolls over a cylinder at the fold and lies back over the page, its back up.
    vec2 C = p0.xy, D = p0.zw;
    float R = max(p1.y, 1.0), d = dot(px - C, D) - p1.x;   // d >= 0: the page not yet lifted
    // each layer over the one under it by its coverage, anti-aliased over a px: the flat page (shaded
    // toward the fold as it lifts), the curl's front, the curl's back over it, and the flap lying back
    // over the flat page. Where none covers, this beat shows under the page's shadow.
    float lift = clamp(p1.x / R, 0.0, 1.0);
    float lying = clamp(d + 0.5, 0.0, 1.0), band = clamp(d + R + 0.5, 0.0, 1.0) * (1.0 - lying);
    vec3 col = texture(a, vUv).rgb * (1.0 - 0.16 * lift * exp(-max(d, 0.0) / (0.7 * R))) * lying;
    float cov = lying;
    float th1 = asin(clamp(-d / R, 0.0, 1.0)), th2 = PI - th1;
    vec2 o1 = px - D * (d + R * th1), o2 = px - D * (d + R * th2), o = px - D * (2.0 * max(d, 0.0) + PI * R);
    float k1 = band * inFrame(o1), k2 = band * inFrame(o2), kf = lying * inFrame(o);
    // (the flap lying back casts a shadow on the page round its edges: a dark contact line and a soft falloff)
    float fe = max(-sdFrame(o), 0.0);
    col *= 1.0 - lift * (0.42 * exp(-fe / 5.0) + 0.3 * exp(-fe / 34.0)) * (1.0 - kf);
    // (the curl reads as a cylinder by its light, lit from above the fold: the front darkens as it turns away
    // into the crease, the back carries a bright specular band where it faces the light, then rolls into shade)
    col = texture(a, uvOf(o1)).rgb * (1.0 - 0.55 * pow(sin(th1), 3.0)) * k1 + col * (1.0 - k1); cov = k1 + cov * (1.0 - k1);
    float spec = 0.22 * exp(-pow((th2 - 2.25) / 0.22, 2.0));
    col = (pageBack(o2, 0.62 - 0.36 * cos(th2)) + spec) * k2 + col * (1.0 - k2); cov = k2 + cov * (1.0 - k2);
    // (the flap's back: brightest where it leaves the curl, a touch of shade toward its far edge, its rim lit)
    col = (pageBack(o, 0.84 + 0.14 * exp(-max(d, 0.0) / R)) + 0.08 * exp(-max(sdFrame(o), 0.0) / 3.0)) * kf + col * (1.0 - kf); cov = kf + cov * (1.0 - kf);
    A = cov > 0.0 ? col / cov : vec3(0.0);
    m = 1.0 - cov;
    // (the curl's shadow on the next beat: a tight dark core where the paper nearly touches, and a soft penumbra
    // that leaves the beat readable a few px on)
    float sx = max(-d - R, 0.0);
    sh = 0.5 * exp(-sx / (0.1 * R)) + 0.24 * exp(-sx / (0.6 * R));
  } else if (kind == 6) {
    // p0: the point this scene pulls back about (xy), its scale now (z), the feather (w); p1: the window's centre
    // now (xy), the shape's scale (z), the shape (w: 0 rounded rect, 1 circle, 2 mask); p2: the shape about its
    // centre at scale 1: half size (xy) and corner (z), or radius (x), or the mask's centre in its layer (xy);
    // p3: the outgoing's picture now [x0, y0, x1, y1]; p4.x: how far the window has resolved into this scene's own,
    // p4.y: the world's zoom over the shutter (its log-scale spread), p4.z: the window's lift (its shadow's offset, px)
    float sg = p1.z;
    vec2 q = (px - p1.xy) / sg;
    float cov, dsh = 1e9;
    if (p1.w < 1.5) {
      float d = (p1.w < 0.5 ? sdRRect(q, p2.xy, p2.z) : length(q) - p2.x) * sg;
      cov = 1.0 - smoothstep(-p0.w, p0.w, d);
      acc = rimOn(d);
      vec2 qs = (px - p1.xy - vec2(0.0, p4.z)) / sg;
      dsh = (p1.w < 0.5 ? sdRRect(qs, p2.xy, p2.z) : length(qs) - p2.x) * sg;
    } else { vec4 k = texture(msk, uvOf(p2.xy + q)) * inFrame(p2.xy + q); cov = maskCover(k.a, sg, p0.w); acc = greenRim ? k.g * rimFade(sg) : 0.0; }
    // (the window shows the outgoing only inside its picture: where the shape runs past it, the world shows)
    vec2 e = min(px - p3.xy, p3.zw - px);
    cov *= clamp(min(e.x, e.y) + 0.5, 0.0, 1.0);
    acc *= cov > 0.0 ? 1.0 - p4.x : 0.0;
    A = texture(a, uvOf((px - p3.xy) / (p3.zw - p3.xy) * screen)).rgb;
    // (the world pulled back drawn once at the frame's own time, smeared along its zoom as the shutter sees it)
    if (own) {
      if (p4.y > 1e-4) {
        vec3 zs = vec3(0.0);
        for (int i = 0; i < 16; i++) zs += texture(b, uvOf(p0.xy + (px - p0.xy) / (p0.z * exp(((float(i) + 0.5) / 16.0 - 0.5) * p4.y)))).rgb;
        B = zs / 16.0;
      } else B = texture(b, uvOf(p0.xy + (px - p0.xy) / p0.z)).rgb;
    }
    // (the window, a card lifted off the world, casts a soft shadow down onto it until it lands)
    sh = p4.z > 0.5 ? 0.42 * (1.0 - smoothstep(-0.6 * p4.z, 1.6 * p4.z, dsh)) * (1.0 - p4.x) : 0.0;
    m = 1.0 - cov * (1.0 - p4.x);
  } else if (kind == 7) {
    // p0: the mode (x: 0 dissolve, 1 drain, 2 flood, 3 edges, 4 reskin) and its phases' progress (y, z); p1: the
    // anchor (xy), the farthest corner's distance from it (z), the kept circle's radius (w); p2: the Sobel
    // threshold (x), the drained grey's pull toward c1 (y), the front's width (z), keep from msk (w: 1)
    vec3 ao = texture(a, vUv).rgb;
    // (the hand-off's circle keeps its colour with a soft edge, 12% of its radius: a kept part, not a sticker)
    float soft = max(1.0, p1.w * 0.12);
    float keep = p2.w > 0.5 ? texture(msk, vUv).a : 1.0 - smoothstep(p1.w - soft, p1.w + soft, length(px - p1.xy));
    float r = length(px - p1.xy) / max(p1.z, 1.0), w = p2.z;
    int mode = int(p0.x + 0.5);
    A = ao;
    if (mode == 0) m = p0.y;
    else if (mode == 1) {
      // the outgoing drains to grey from far to near (its anchor kept), then this scene comes up over it
      float front = mix(1.0 + w, -w, p0.y);
      A = mix(ao, mix(vec3(luma(ao)), c1, p2.y), smoothstep(front, front + w, r) * (1.0 - keep));
      m = p0.z;
    } else if (mode == 2) {
      // the outgoing gives way to this scene drained (its anchor in colour), then the colour floods out from the anchor
      float front = mix(-w, 1.0 + w, p0.z);
      if (own) B = mix(mix(vec3(luma(B)), c1, p2.y), B, max(keep, 1.0 - smoothstep(front, front + w, r)));
      m = p0.y;
    } else if (mode == 3) {
      // the outgoing's surfaces drain to the ground, leaving its edges drawn as lines; then this scene's own lines take over
      float line = edgeLine(px, p2.x);
      A = mix(ao, mix(c1, c0, line), p0.y);
      m = p0.z;
    } else m = p0.y * (1.0 - keep);
  } else if (kind == 8) {
    // p0: the point (xy), the outgoing's scale (z) and the turn it is sampled by (w: its roll, negated); p1: the
    // outgoing still there (x: 1 while it crushes), the mark's radius (y), the iris's radius (z: 0 shut), the mark's
    // light (w); p2: the iris edge's feather (x, px: its travel over the shutter), the ground (y: 1 the outgoing's
    // own, else c1). The mark an accent dot in a ring that stands off the ground; this scene opens in the iris round it
    vec2 d = px - p0.xy;
    float cs = cos(p0.w), sn = sin(p0.w);
    vec2 q = p0.xy + vec2(cs * d.x - sn * d.y, sn * d.x + cs * d.y) / p0.z;
    vec2 e = min(q, screen - q) * p0.z;
    float inside = clamp(min(e.x, e.y) + 0.5, 0.0, 1.0) * p1.x, dd = length(d);
    vec3 g = p2.y > 0.5 ? meanA() : c1;
    A = mix(g, texture(a, uvOf(q)).rgb, inside);
    A = mix(A, luma(g) > 0.4 ? g * 0.18 : C_BONE, clamp(1.6 - abs(dd - p1.y * 1.7), 0.0, 1.0) * p1.w);
    // (the iris drawn at the frame's own time, its edge softened by how far it travels in the shutter: one soft
    // edge, never the sub-frames' stepped rings)
    if (p1.z > 0.0) { float ei = dd - p1.z, fe = max(1.5, p2.x); m = 1.0 - smoothstep(-fe, fe, ei); acc = rimOn(ei) * clamp(6.0 / fe, 0.0, 1.0); }
    acc = max(acc, clamp(p1.y + 0.5 - dd, 0.0, 1.0) * p1.w);
  } else if (kind == 11) {
    // p0: the full cover (x: 1 once every stroke is down), the dried paint's shade on the picture (y), the wet paint's
    // share left (z); p1/p2: strokes 0-3's head and dry line as shares of their paths, p3/p4: strokes 4-7's; c0 the
    // paint; msk: the strokes' cover (alpha), the paint's lightness (red: its bristle streaks and wet rim), where along
    // its stroke (green) and which stroke (blue, 32 a stroke). Opaque wet paint over the newer half between a stroke's
    // dry line and its head, thinning to the picture toward the dry line.
    A = texture(a, vUv).rgb;
    vec4 pk = texture(msk, uvOf(px));
    m = max(pk.a, p0.x);
    // (the Layer2D is an sRGB texture: its codes back as they were drawn)
    pk.rgb = toSRGB(pk.rgb);
    int id = int(pk.b * 255.0 / 32.0 + 0.5), j = id & 3;
    float kh = id < 4 ? p1[j] : p3[j], kd = id < 4 ? p2[j] : p4[j];
    float wet = (kh > kd + 1e-4 ? smoothstep(kd, mix(kd, kh, 0.45), pk.g) : 0.0) * p0.z * step(0.004, pk.a);
    B *= 1.0 - p0.y * pk.a * (1.0 - pk.r) * (1.0 - wet);
    // (in linear light: about 18% lightness either way for the streaks, the rim darker still)
    B = mix(B, c0 * mix(0.4, 1.45, pk.r), wet);
  } else if (kind == 10) {
    // p0: this scene's share (x: 0 the outgoing, 1 this scene, swapped under full cover), the fill's cover (y), in c0
    A = texture(a, vUv).rgb;
    m = p0.x;
    acc = p0.y;
  } else {
    // p0: the travel's direction (xy), the outgoing's offset along it (z), this scene's (w); p1: the blur along it
    // (x, px), the mode (y: 0 strip, 1 panels, 2 defocus), the panels' count or the outgoing's blur (z), this
    // scene's blur (w); p2, p3: each panel's offset along the direction (px), or the swap (p2.x: 1 this scene)
    int mode = int(p1.y + 0.5);
    vec2 dir = p0.xy;
    if (mode == 0) {
      vec2 qa = px - dir * p0.z, qb = px - dir * p0.w;
      A = smear(a, qa, dir, p1.x);
      if (own) B = smear(b, qb, dir, p1.x);
      float ib = inFrame(qb);
      m = ib + (1.0 - ib) * (1.0 - inFrame(qa));
    } else if (mode == 1) {
      vec2 nrm = vec2(-dir.y, dir.x);
      float ext = abs(nrm.x) * screen.x + abs(nrm.y) * screen.y, cross = dot(px - screen * 0.5, nrm) + ext * 0.5;
      int n = int(p1.z + 0.5), i = clamp(int(floor(cross / ext * float(n))), 0, n - 1);
      float off = i < 4 ? p2[i] : p3[i - 4];
      vec2 qb = px - dir * off;
      A = texture(a, vUv).rgb;
      if (own) B = texture(b, uvOf(qb)).rgb;
      m = inFrame(qb);
    } else if (p2.x < 0.5) A = disc(a, px, p1.z, 48);
    else { if (own) B = disc(b, px, p1.w, 48); m = 1.0; }
  }
  if (own) {
    vec3 c = mix(A, B * (1.0 - sh), m);
    fragColor = vec4(mix(c, c0, acc), 1.0);
  } else {
    // (this scene is already in the target: only the outgoing's share, its shadow and the rule go over it, premultiplied)
    fragColor = vec4(A * (1.0 - m) * (1.0 - acc) + c0 * acc, 1.0 - m * (1.0 - acc) * (1.0 - sh));
  }
}`;

let target: THREE.WebGLRenderTarget | null = null;
let heldFor: Frame | null = null;
const passes: { full?: FSPass; over?: FSPass } = {};
const warned = new Set<string>();

function seamPass(mine: boolean) {
  const key = mine ? 'full' : 'over';
  let p = passes[key];
  if (p) return p;
  const u = {
    a: { value: null }, b: { value: null }, msk: { value: null }, greenRim: { value: true }, own: { value: mine }, kind: { value: 0 }, screen: { value: new THREE.Vector2(W, H) },
    p0: { value: new THREE.Vector4() }, p1: { value: new THREE.Vector4() }, p2: { value: new THREE.Vector4() }, p3: { value: new THREE.Vector4() }, p4: { value: new THREE.Vector4() },
    rule: { value: 0 }, c0: { value: new THREE.Vector3(...LIN.signal) }, c1: { value: new THREE.Vector3(...LIN.ink) },
  };
  if (mine) p = new FSPass(SEAM_FRAG, u);
  else {
    p = new FSPass(SEAM_FRAG, u, { blending: THREE.CustomBlending, transparent: true });
    const mt = p.mat;
    mt.blendEquation = THREE.AddEquation;
    mt.blendSrc = THREE.OneFactor; mt.blendDst = THREE.OneMinusSrcAlphaFactor;
    mt.blendSrcAlpha = THREE.OneFactor; mt.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  }
  passes[key] = p;
  return p;
}

const v4 = (u: Record<string, THREE.IUniform>, k: string) => u[k]!.value as THREE.Vector4;
const v3 = (u: Record<string, THREE.IUniform>, k: string) => u[k]!.value as THREE.Vector3;

/** Warns once per key (a seam called with what it cannot draw). */
function warnOnce(key: string, msg: string) {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(msg);
}

/** True while f is inside its entry's incoming overlap: the outgoing picture is there to cut from. */
export const inSeam = (f: Frame) => !!f.under && f.tin < 1;

/**
 * Where this scene draws this frame: inside its incoming overlap a target of the seams' own (so a seam can
 * move this scene's picture too: a push grows it out of the window), otherwise `out`. Draw everything the
 * scene draws into it, then call the seam with `out`. One target serves every scene: a seam composites it
 * before the next scene renders.
 */
export function seamInto(f: Frame, out: THREE.WebGLRenderTarget): THREE.WebGLRenderTarget {
  if (!inSeam(f)) return out;
  target ??= makeRT();
  heldFor = f;
  return target;
}

/** The seams the motion log has: once per seam and scene. */
const seamsLogged = new Set<string>();

/**
 * The motion log's `seam`: the overlap's film span, from the entry's start to the outgoing's end (what tin
 * runs over), and its moment `t` at share `at` of it (the cut a sound lands on: the middle by default, where
 * the seam is fastest for the others); a frame that does not carry the span gives the time it is drawn at
 * that share.
 */
function logSeam(f: Frame, kind: string, extra: Record<string, unknown> = {}, at = 0.5) {
  const key = `${motionScene()}|${kind}|${f.start}`;
  if (seamsLogged.has(key)) return;
  const t0 = f.start, t1 = t0 + overlapOf(f);
  if (Number.isFinite(t0) && Number.isFinite(t1)) logMotion({ k: 'seam', kind, t: t0 + (t1 - t0) * at, t0, t1, swap: t0 + (t1 - t0) * at, ...extra });
  else if (Math.abs(f.tin - at) <= 0.05) logMotion({ k: 'seam', kind, t: f.t, swap: f.t, ...extra });
  else return;
  seamsLogged.add(key);
}

/** The overlap's length in seconds (what tin runs over), read off the frame: NaN on its first frame. */
function overlapOf(f: Frame) { return f.tin > 0 && f.tin < 1 ? (f.t - f.start) / f.tin : NaN; }

/**
 * Seconds into the overlap and its length, for a seam whose phases are fixed in seconds (a lens's hold, the edge
 * trace, a defocus): from the frame, or, on a frame that cannot give them (its first, or one without a start),
 * from tin over the seam's own default length.
 */
function clock(f: Frame, fallback: number): { tau: number; L: number } {
  const L = overlapOf(f);
  if (Number.isFinite(L) && Number.isFinite(f.start)) return { tau: f.t - f.start, L };
  return { tau: clamp(f.tin) * fallback, L: fallback };
}

/**
 * tin at the frame's own time (SUBFRAME.t), not the sub-frame's: every sub-frame of the frame draws the seam's
 * edge in one place, so it is crisp (a fast edge averaged over 8 sub-frames is 8 stepped copies). f.tin on a
 * frame that cannot give it (the overlap's first, or one drawn outside Engine.render).
 */
function crispTin(f: Frame) {
  const L = overlapOf(f);
  return Number.isFinite(L) && Number.isFinite(SUBFRAME.t) && Number.isFinite(f.start) ? clamp((SUBFRAME.t - f.start) / L) : clamp(f.tin);
}

/** Runs one seam pass into `out` (nothing outside the overlap); `at` is the share of the overlap its moment sits at. */
function composite(r: THREE.WebGLRenderer, f: Frame, out: THREE.WebGLRenderTarget, name: string, set: (u: Record<string, THREE.IUniform>) => void, extra: Record<string, unknown> = {}, at = 0.5) {
  // (outside the overlap seamInto gave the scene `out` itself: nothing to composite)
  if (!inSeam(f)) return;
  logSeam(f, name, extra, at);
  const mine = heldFor === f && !!target;
  if (!mine) warnOnce(name, `seam ${name}: the scene drew into out, not seamInto(f, out): the outgoing picture is drawn over it, but this scene's own picture cannot move with the seam`);
  const p = seamPass(mine), u = p.u;
  u.a!.value = f.under;
  u.b!.value = mine ? target!.texture : null;
  u.msk!.value = null;
  u.greenRim!.value = true;
  u.rule!.value = 0;
  v3(u, 'c0').set(...LIN.signal);
  set(u);
  p.render(r, out);
  if (mine) heldFor = null;
}

/** This scene's picture copied into `out` whole: a hard cut on the overlap's first frame (no rule, no outgoing). */
function hardCut(r: THREE.WebGLRenderer, f: Frame, out: THREE.WebGLRenderTarget) {
  // (the full pass as a dip already swapped, with no cover: this scene's share is 1 everywhere, and no rim)
  const p = seamPass(true), u = p.u;
  u.a!.value = f.under;
  u.b!.value = target!.texture;
  u.msk!.value = null;
  u.kind!.value = 10;
  u.rule!.value = 0;
  v4(u, 'p0').set(1, 0, 0, 0);
  p.render(r, out);
}

/**
 * Called by the engine after a handlesTransition scene renders: a scene that drew into seamInto's target and
 * called no seam this frame (a branch without one, a seam it does not know) would leave `out` holding an older
 * frame. Its picture is copied into `out` whole (a hard cut from the overlap's first frame), and the scene is
 * named once. True when it had to.
 * @internal
 */
export function seamLeftover(r: THREE.WebGLRenderer, f: Frame, out: THREE.WebGLRenderTarget, scene: string) {
  if (heldFor !== f || !target || !f.under) return false;
  heldFor = null;
  warnOnce(`left ${scene}`, `seams: [${scene}] drew into seamInto(f, out) but called no seam (into, move, pull, relook, implode, travelCut, peel, paintWipe, dip, clipCut) at t=${f.t.toFixed(2)}: shown as a hard cut. A scene that cuts hard (a carry, a match cut) draws into out itself`);
  hardCut(r, f, out);
  return true;
}

/**
 * The cut into a timeline entry whose scene draws no seam of its own (TimelineEntry.cut): a travelCut's options
 * ({ mode: 'whip', angle }, { mode: 'slide' }, { mode: 'panels' }, { mode: 'defocus' }), or any seam called on the
 * frame, `(r, f, out) => peel(r, f, out, { mode: 'rip' })`, paintWipe, dip, move, implode, into with a shape...
 */
export type EntryCut = TravelCutOpts | ((r: THREE.WebGLRenderer, f: Frame, out: THREE.WebGLRenderTarget) => void);

/**
 * Called by the engine over the overlap into a scene that does not handle its transition: the scene drew its whole
 * picture into `own`, and `cut` joins the outgoing f.under to it into `out` as a seam joins a seam-drawing scene's
 * (its picture moves with the seam). The default is a defocus cut, the join between two beats with nothing in common;
 * a cut that calls no seam leaves a hard cut.
 * @internal
 */
export function entryCut(r: THREE.WebGLRenderer, f: Frame, own: THREE.WebGLRenderTarget, out: THREE.WebGLRenderTarget, cut: EntryCut = { mode: 'defocus' }) {
  const keep = target;
  target = own; heldFor = f;
  try {
    if (typeof cut === 'function') cut(r, f, out);
    else travelCut(r, f, out, cut);
    if (heldFor === f) hardCut(r, f, out);
  } finally { target = keep; heldFor = null; }
}

/** The ease a seam runs its overlap on, where it takes one. */
export interface SeamEase {
  /** The curve over the overlap (each seam names its own default). */
  ease?: (k: number) => number;
}

/** A rim on a seam's shape: its width in px (or `{px, role}`: 'bone' a lens's light rim, 'signal' the accent ring of a marked point). */
export type SeamRim = number | { px: number; role?: 'bone' | 'signal' };

/** A rim's width and colour, from what the caller gave or the seam's default. */
function rimOf(rim: SeamRim | undefined, px: number, role: 'bone' | 'signal') {
  const o = typeof rim === 'number' ? { px: rim, role } : { px: rim?.px ?? px, role: rim?.role ?? role };
  return { px: Number.isFinite(o.px) ? Math.max(0, o.px) : 0, col: LIN[o.role] };
}

/** dip()'s phases in seconds (html-anime's films/roof, measured): the fill covers the outgoing, holds, uncovers the incoming. */
const DIP = { cover: 0.25, hold: 0.05, uncover: 0.35 } as const;

/**
 * html-anime's colour dip, inside a cel run only: a full-frame fill (`fill`, a palette role or a '#rrggbb': the
 * incoming's ground or the accent keying it, never white, which is a flash) covers the outgoing by the cut over
 * `cover` s (in-quad), holds `hold` s while the two pictures swap under it, and uncovers this scene, already in its
 * hero frame, over `uncover` s (out-quad). The overlap is their sum (0.65 s) straddling the cut,
 * E('a', ..., cut + 0.4) then E('b', ..., cut - 0.25); another overlap scales the three alike. Logs `seam` kind 'dip'
 * at the cut, where its sound lands.
 */
export function dip(r: THREE.WebGLRenderer, f: Frame, out: THREE.WebGLRenderTarget, o: { fill: PaletteKey | string; cover?: number; hold?: number; uncover?: number }) {
  const cover = o.cover ?? DIP.cover, hold = o.hold ?? DIP.hold, sum = cover + hold + (o.uncover ?? DIP.uncover);
  const fill = (LIN as Record<string, [number, number, number]>)[o.fill] ?? (/^#[0-9a-f]{6}$/i.test(o.fill) ? hexToLinear(o.fill) : null);
  if (!fill) throw new Error(`dip: fill "${o.fill}" is not a palette role or a #RRGGBB colour`);
  composite(r, f, out, 'dip', (u) => {
    const { tau, L } = clock(f, sum), k = L / sum, a = cover * k, b = (cover + hold) * k;
    const cov = tau < a ? ease.inQuad(tau / a) : tau < b ? 1 : 1 - ease.outQuad(clamp((tau - b) / Math.max(1e-6, L - b)));
    u.kind!.value = 10;
    // (the pictures swap in the middle of the hold, under the full cover)
    v4(u, 'p0').set(tau < (a + b) / 2 ? 0 : 1, cov, 0, 0);
    v3(u, 'c0').set(...fill);
  }, {}, cover / sum);
}

/**
 * A cut under a real transition clip (the vault's: ink, smoke, a light burst, a film burn, a glitch hit; on alpha,
 * or on black drawn with `view.blend: 'screen'`): the clip plays over both pictures from the overlap's start (its
 * frame k at k / fps s), and the pictures swap at `swap` s into it, its peak, where it covers most (default the vault's
 * measured peak, the clip's cover.json, else the overlap's middle). The overlap is the clip's length: E('a', ..., cut + clip.seconds - swap) then E('b', ..., cut - swap).
 * Prepare it as any footage, `clip.prepare(t - this.ctx.start)`. Logs `seam` kind 'clip' at the swap.
 */
export function clipCut(r: THREE.WebGLRenderer, f: Frame, out: THREE.WebGLRenderTarget, clip: Footage, o: { swap?: number; view?: View } = {}) {
  const { tau, L } = clock(f, clip.seconds), swap = o.swap ?? (clip.peak >= 0 && clip.peak <= L ? clip.peak : L / 2);
  composite(r, f, out, 'clip', (u) => {
    u.kind!.value = 10;
    v4(u, 'p0').set(tau < swap ? 0 : 1, 0, 0, 0);
  }, {}, clamp(swap / L));
  if (inSeam(f)) drawMedia(r, out, clip.at(tau), o.view);
}

// ---------------------------------------------------------------- into: a seam through a shape the story owns

/** into()'s options: the shape, its anchor and size, and how it opens (a plain iris, a held lens, a camera push, a wake). */
export interface IntoOpts extends SeamEase {
  /**
   * The shape: 'circle' (default), 'rrect' (a rounded rect: `box`, `radius`), or a texture in the OUTGOING frame's
   * screen px at scale 1 whose alpha is the region: a Layer2D the incoming draws, its fill opaque in black and its
   * rim stroked in '#0f0' (green the rim: a lens, a drop, a letter, a pupil, a passing silhouette), or any picture's
   * (`{ texture }`: a render target, a HyperFrames frame's Media.tex, another kit's cut-out: its alpha only).
   */
  shape?: SeamShape | 'circle' | 'rrect';
  /** The anchor: the marked point, the lens's centre (screen px in the outgoing frame). A rect's centre without one. */
  at?: P;
  /**
   * The shape's size at scale 1, px: a circle's radius (default a 14 px seed; held, 160, about 30% of the frame's
   * width); a mask's reach round `at` in every direction (its inner radius there: it covers the frame once that
   * circle does); a rect's half side when no `box` is given.
   */
  from?: number;
  /** 'rrect' and a camera push: the rect [x, y, w, h] at scale 1 (a screen, a thumbnail, a cell); a mask's bounds. */
  box?: Rect;
  /** 'rrect': the corner radius, px (default 0). */
  radius?: number;
  /** The scale at which the shape covers the frame (computed for 'circle' and 'rrect'; a mask's from its `from`). */
  cover?: number;
  /**
   * The lens: the shape grows in from a seed, holds at `from` with the next beat playing in it, then grows to cover.
   * true: in by 0.4 s, growing over the last 0.5 s; [t0, t1] film times: in by t0, held until t1.
   */
  hold?: boolean | [number, number];
  /**
   * The window: the camera pushes through the shape, the outgoing growing with it as it travels to the frame's
   * centre, the next beat filling the shape's 9:16 box (its outline opening to that rect), 4% past full, settling.
   */
  camera?: boolean;
  /** The wake of a passing object: the mask is used as the scene draws it each frame, no growth, no drift. */
  wake?: boolean;
  /** The centre eases to the frame's centre as the shape grows (default on, off with a fill). */
  drift?: boolean;
  /** hold: the incoming's own point the lens holds at its centre (default the frame's centre: put the next scale's subject there). */
  focus?: P;
  /** A rim on the shape's edge (default 2 px in the accent; held, 3 px bone; none with a camera push, a fill or a wake). */
  rim?: SeamRim;
  /** The shape holds this flat colour, which is the next scene's first frame (its own ground): it ends a shot, on EASE.exit. */
  fill?: PaletteKey;
  /** camera: the inner picture is graded toward the outgoing's look until it covers 70% of the frame. */
  parentGrade?: boolean;
  /** camera: how far past full the push carries before the incoming settles back to 1 (default 0.04). */
  settle?: number;
  /** The edge's softness, px (default 1.5). */
  feather?: number;
}

/** Where into()'s shape is now (intoAt): what a scene draws round it rides these. */
export interface IntoState {
  /** The shape's anchor on screen now, px. */
  at: P;
  /** Its scale now (1: as drawn, or at `from`). */
  scale: number;
  /** The scale at which it covers the frame. */
  cover: number;
  /** lens: how far the incoming is shifted now (it shows its `focus` at the lens's centre), px. */
  shift: P;
  /** window: the incoming's whole frame now, [x0, y0, x1, y1] px (the outgoing grows by `scale` about `at`). */
  picture: [number, number, number, number] | null;
  /** window: how far the inner picture is graded toward the outgoing's look (0..1). */
  grade: number;
}

/** A shape at scale 1: a circle (r), a rounded rect (half size, corner, centre) or a mask (reach r), about its anchor. */
interface Shape { kind: 0 | 1 | 2; anchor: P; r: number; half: P; corner: number; centre: P; bounds: Rect }

const C: P = [W / 2, H / 2];
const fin = (...xs: unknown[]) => xs.every((x) => typeof x === 'number' && Number.isFinite(x));
const ptOr = (p: unknown, d: P): P => (Array.isArray(p) && fin(p[0], p[1]) ? [p[0] as number, p[1] as number] : d);
const rectOr = (b: unknown): Rect | null => (Array.isArray(b) && b.length === 4 && fin(...b) && b[2] > 0 && b[3] > 0 ? (b as Rect) : null);

/** The shape a seam opens through, read from its options. */
function shapeOf(mask: SeamShape | 'circle' | 'rrect' | undefined, at: P | undefined, from: number, box: Rect | undefined, radius: number | undefined): Shape {
  const b = rectOr(box), r = Math.max(0.5, fin(from) ? from : 14);
  if (mask === 'rrect') {
    const a0 = ptOr(at, b ? [b[0] + b[2] / 2, b[1] + b[3] / 2] : C), bb = b ?? [a0[0] - r, a0[1] - r, 2 * r, 2 * r];
    const half: P = [bb[2] / 2, bb[3] / 2];
    return { kind: 1, anchor: ptOr(at, [bb[0] + half[0], bb[1] + half[1]]), r: Math.min(half[0], half[1]), half, corner: clamp(radius ?? 0, 0, Math.min(half[0], half[1])), centre: [bb[0] + half[0], bb[1] + half[1]], bounds: bb };
  }
  const a = ptOr(at, b ? [b[0] + b[2] / 2, b[1] + b[3] / 2] : C);
  const bounds: Rect = mask && mask !== 'circle' && b ? b : [a[0] - r, a[1] - r, 2 * r, 2 * r];
  return { kind: mask && mask !== 'circle' ? 2 : 0, anchor: a, r, half: [r, r], corner: r, centre: a, bounds };
}

/** A rounded rect's signed distance (the shader's sdRRect). */
function sdRRect(x: number, y: number, hx: number, hy: number, c: number) {
  const qx = Math.abs(x) - Math.max(hx - c, 0), qy = Math.abs(y) - Math.max(hy - c, 0);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - c;
}

const CORNERS: P[] = [[0, 0], [W, 0], [0, H], [W, H]];

/**
 * The scale at which `sh`, grown about its anchor once the anchor stands at `centre`, covers the frame with
 * `spare` px to spare (a rim, a feather): a circle's and a mask's from the farthest corner, a rect's found by
 * halving in log space (a convex shape grown about a point inside it covers the frame once it covers its corners).
 */
function coverOf(sh: Shape, centre: P, spare: number): number {
  const far = Math.max(...CORNERS.map((k) => Math.hypot(k[0] - centre[0], k[1] - centre[1])));
  if (sh.kind !== 1) return Math.max(1, (far + spare) / sh.r);
  const ox = sh.centre[0] - sh.anchor[0], oy = sh.centre[1] - sh.anchor[1];
  const covers = (s: number) => CORNERS.every((k) => sdRRect((k[0] - centre[0]) / s - ox, (k[1] - centre[1]) / s - oy, sh.half[0], sh.half[1], sh.corner) * s <= -spare);
  // (an anchor outside its own rect never covers: the largest scale stands)
  let lo = 0, hi = Math.log(1e5);
  if (!covers(Math.exp(hi))) return Math.exp(hi);
  for (let i = 0; i < 48; i++) { const mid = (lo + hi) / 2; if (covers(Math.exp(mid))) hi = mid; else lo = mid; }
  return Math.max(1, Math.exp(hi));
}

/** The 9:16 box that covers a rect, about its centre: the frame a window's or a pull's picture is mapped into. */
function frameBox(b: Rect): { w: number; h: number; c: P } {
  const w = Math.max(b[2], (b[3] * W) / H);
  return { w, h: (w * H) / W, c: [b[0] + b[2] / 2, b[1] + b[3] / 2] };
}

/** How into() opens, from its options: a wake, a camera push, a held lens, a fill or a plain iris. */
type IntoHow = 'wake' | 'camera' | 'hold' | 'fill' | 'iris';
const howOf = (o: IntoOpts): IntoHow => (o.wake ? 'wake' : o.camera ? 'camera' : o.hold ? 'hold' : o.fill ? 'fill' : 'iris');

/** into()'s geometry at f: the shape, where it is now and what the shader needs. */
function intoGeom(f: Frame, o: IntoOpts) {
  const how = howOf(o), feather = o.feather ?? 1.5;
  const rim = rimOf(o.rim, how === 'iris' ? 2 : how === 'hold' ? 3 : 0, how === 'iris' ? 'signal' : 'bone');
  const from = o.from ?? (how === 'hold' ? 160 : 14);
  const sh = shapeOf(how === 'camera' && o.shape === undefined && rectOr(o.box) ? 'rrect' : o.shape, o.at, from, o.box, o.radius);
  const spare = rim.px + feather * 2, k = clamp(f.tin);
  const st: IntoState = { at: sh.anchor, scale: 1, cover: 1, shift: [0, 0], picture: null, grade: 0 };
  const drift = o.drift ?? how !== 'fill';
  const coverAt = (c: P) => (fin(o.cover) && o.cover! > 0 ? o.cover! : coverOf(sh, c, spare));
  let geomMode: 0 | 1 | 2 = 0;
  // (the shape as drawn now: a window's outline opens to the frame's own rect as it grows)
  const eff = { kind: sh.kind, r: sh.r, half: sh.half, corner: sh.corner, offset: [sh.centre[0] - sh.anchor[0], sh.centre[1] - sh.anchor[1]] as P };
  if (how === 'wake') {
    // (the mask as the scene draws it this frame: no growth, no drift)
    st.at = sh.anchor;
  } else if (how === 'camera') {
    // the outgoing, the window and the next beat in it grow as one about the window's anchor, which travels to
    // the frame's centre as fast as they grow (a camera pushing in on it): the next beat fills the window's 9:16
    // box and reaches the whole frame a little past full, then settles back to 1. A circle's or a rect's outline
    // opens to the box's own as it grows (the container morph), so it fills the frame exactly; a mask holds its
    // outline, and the rest of the frame swaps to the next beat hard at full
    geomMode = 2;
    const fb = frameBox(sh.bounds), Sf = Math.max(1 + 1e-4, W / fb.w), over = Math.max(1, 1 + (o.settle ?? 0.04)), full = Sf * over;
    const { tau, L } = clock(f, 0.6), settle = Math.min(0.33, L * 0.45), grow = Math.max(1e-3, L - settle);
    st.cover = full;
    if (tau < grow) {
      const g = (o.ease ?? ease.inQuad)(clamp(tau / grow)), sp = Math.pow(full, g);
      const h = (sp - 1) / (full - 1), c: P = [lerp(sh.anchor[0], C[0], h), lerp(sh.anchor[1], C[1], h)];
      // (the box's centre rides the anchor: its offset from it grows with the window)
      const bc: P = [c[0] + (fb.c[0] - sh.anchor[0]) * sp, c[1] + (fb.c[1] - sh.anchor[1]) * sp];
      st.at = c; st.scale = sp;
      st.picture = [bc[0] - (fb.w / 2) * sp, bc[1] - (fb.h / 2) * sp, bc[0] + (fb.w / 2) * sp, bc[1] + (fb.h / 2) * sp];
      st.grade = o.parentGrade ? 1 - smooth(0, 0.7, Math.min(1, (sp / Sf) ** 2)) : 0;
      if (sh.kind !== 2) {
        const mp = ease.inOutCubic(clamp(tau / grow));
        eff.kind = 1;
        eff.half = [lerp(sh.half[0], fb.w / 2, mp), lerp(sh.half[1], fb.h / 2, mp)];
        eff.corner = lerp(sh.kind === 0 ? sh.r : sh.corner, 0, mp);
        eff.offset = [fb.c[0] - sh.anchor[0], fb.c[1] - sh.anchor[1]];
      }
    } else {
      const z = lerp(over, 1, EASE.enter(clamp((tau - grow) / settle)));
      // (past full the window is everywhere: a scale no shape needs more than)
      st.at = C; st.scale = 1e4;
      st.picture = [C[0] - (W / 2) * z, C[1] - (H / 2) * z, C[0] + (W / 2) * z, C[1] + (H / 2) * z];
    }
  } else if (how === 'hold') {
    // in from a seed on EASE.enter, a hold with the next beat playing inside, then growth to cover
    geomMode = 1;
    const focus = ptOr(o.focus, C), cover = coverAt(drift ? C : sh.anchor);
    const { tau, L } = clock(f, 1.8), hd = o.hold;
    const t0 = f.start, pv = Array.isArray(hd) && fin(hd[0], hd[1], t0) ? [hd[0] - t0, hd[1] - t0] : [Math.min(0.4, L * 0.25), L - Math.min(0.5, L * 0.35)];
    const inT = clamp(pv[0]!, 0, L), growT = clamp(pv[1]!, inT, L);
    st.cover = cover;
    if (tau < inT) {
      st.scale = Math.pow(Math.min(1, 14 / sh.r), 1 - EASE.enter(clamp(tau / Math.max(1e-3, inT))));
      st.shift = [sh.anchor[0] - focus[0], sh.anchor[1] - focus[1]];
    } else if (tau < growT) st.shift = [sh.anchor[0] - focus[0], sh.anchor[1] - focus[1]];
    else {
      const u = clamp((tau - growT) / Math.max(1e-3, L - growT)), g = (o.ease ?? EASE.move)(u), mv = EASE.move(u);
      st.scale = Math.pow(cover, g);
      st.at = drift ? [lerp(sh.anchor[0], C[0], mv), lerp(sh.anchor[1], C[1], mv)] : sh.anchor;
      st.shift = [(sh.anchor[0] - focus[0]) * (1 - mv), (sh.anchor[1] - focus[1]) * (1 - mv)];
    }
  } else {
    // an iris or a fill: one growth at a constant ratio (the curve is in log space: never a px lerp)
    const cover = coverAt(drift ? C : sh.anchor);
    const g = (o.ease ?? (how === 'fill' ? EASE.exit : ease.linear))(k), mv = EASE.move(k);
    st.cover = cover;
    st.scale = Math.pow(cover, g);
    st.at = drift ? [lerp(sh.anchor[0], C[0], mv), lerp(sh.anchor[1], C[1], mv)] : sh.anchor;
  }
  return { st, sh, eff, rim, feather, geomMode, how };
}

/** smoothstep over [a, b]. */
function smooth(a: number, b: number, x: number) { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }

/**
 * Where into()'s shape is at frame f, for what the scene draws round it (a label riding a lens's rim, a ring
 * that leaves with it): its anchor on screen, its scale and its cover, the lens's shift, the window's picture.
 */
export function intoAt(f: Frame, o: IntoOpts): IntoState {
  return intoGeom(f, o).st;
}

/**
 * Into the next beat through a shape the story owns: it opens inside a circle, a rounded rect or the region's own
 * outline (a Layer2D the incoming draws in the outgoing frame's screen px, `shape`), anchored on `at` (the marked
 * point: the outgoing's cam.toScreen, toScreen(media) or a Handoff's `at` at the cut). The shape grows at a constant
 * ratio, in log space, never a px lerp (a px lerp crawls, then snaps), from its size at scale 1 (`from`) until it
 * covers the frame:
 * - by default an iris: from a 14 px seed out of the marked point, about x1.55 a frame over 10-11 frames (0.33-0.35
 *   s), the centre drifting to the frame's centre on EASE.move, a 2 px accent rim. The calm one, for the rare slow
 *   turn: `from` the marked ring's own radius, `ease: EASE.move`, `drift: false`, over 0.5-1.35 s.
 * - `hold`: the lens. It (default 160 px, about 30% of the frame's width) grows in from a seed on EASE.enter (0.4 s),
 *   holds with the next scale playing in it (its `focus` at the lens's centre), then grows to cover over the last
 *   0.5 s on EASE.move, drifting to the centre; a 3 px bone rim. `hold: [t0, t1]` sets the hold in film times.
 *   The overlap is 1.4-2.3 s: start the incoming's own action that early.
 * - `camera`: the window (a screen, a drop, a thumbnail: `box` and `radius`, or a mask with its `box`): the camera
 *   pushes through it, the outgoing growing with the window as it travels to the frame's centre; the next beat
 *   fills the window's 9:16 box and grows with it to the whole frame on an accelerating curve (7-11 frames), 4% past
 *   it, then settles to 1 over its last 0.27-0.33 s; `parentGrade` grades it toward the outgoing's look until it
 *   covers 70%. Overlap 0.5-0.7 s.
 * - `fill`: the shape grows from the pressed point (no drift) on EASE.exit to the farthest corner holding that flat
 *   colour, 0.32-0.44 s: it ends a shot, and the next scene's first frame is its own ground in that colour.
 * - `wake`: the mask is used as the scene draws it each frame (a passing object's wake, ~70 px a frame, the object
 *   covering 60% of the frame for 2-4 frames at its peak); draw the object itself over `out` after the seam, dark
 *   and defocused, so it passes over both pictures.
 * `drift`, `rim`, `feather`, `cover` and `ease` (the growth's curve in log space) override the defaults.
 */
export function into(r: THREE.WebGLRenderer, f: Frame, out: THREE.WebGLRenderTarget, o: IntoOpts = {}) {
  const g = intoGeom(f, o), st = g.st, sh = g.sh;
  const at = g.how === 'hold' ? 0.85 : g.how === 'camera' ? 0.4 : 0.5;
  composite(r, f, out, 'into', (u) => {
    u.kind!.value = 1;
    v4(u, 'p0').set(st.at[0], st.at[1], st.scale, g.feather);
    v4(u, 'p1').set(sh.anchor[0], sh.anchor[1], g.eff.kind, g.geomMode);
    const fill = g.how === 'fill';
    if (g.eff.kind === 1) v4(u, 'p2').set(g.eff.half[0], g.eff.half[1], g.eff.corner, fill ? 1 : 0);
    else v4(u, 'p2').set(g.eff.r, 0, 0, fill ? 1 : 0);
    if (g.geomMode === 2 && st.picture) v4(u, 'p3').set(...st.picture);
    else v4(u, 'p3').set(st.shift[0], st.shift[1], 0, 0);
    v4(u, 'p4').set(st.grade, 0, g.eff.offset[0], g.eff.offset[1]);
    if (sh.kind === 2 && o.shape && typeof o.shape === 'object') { u.msk!.value = o.shape.texture; u.greenRim!.value = o.shape instanceof Layer2D; }
    u.rule!.value = sh.kind === 2 ? 0 : g.rim.px;
    v3(u, 'c0').set(...g.rim.col);
    v3(u, 'c1').set(...LIN[o.fill ?? 'ink']);
  }, { how: g.how, shape: ['circle', 'rrect', 'mask'][sh.kind] }, at);
}

// ---------------------------------------------------------------- move: the cut hidden inside a camera move

/** The camera move a cut rides: a dolly through a point, a whip-spin about it, a swoop that swings the frame away. */
export type MoveKind = 'dolly' | 'spin' | 'swoop';

export interface MoveOpts extends SeamEase {
  kind: MoveKind;
  /** The point the camera moves about: the dolly's target (the pupil, the doorway), the spin's centre (default the frame's centre). */
  at?: P;
  /** spin: the turn on each side of the cut, radians (default PI / 2); swoop: the frame's swing away (default 1.15, about 66 degrees). Its sign the way it goes. */
  angle?: number;
  /** dolly: how far the outgoing grows by the swap (default 1.7). */
  grow?: number;
  /** dolly: the incoming's scale at the swap (default 0.6, growing to 1). */
  from?: number;
  /** The smear at the swap (dolly: the zoom blur's spread in log scale, default 0.35; spin: radians, default 0.5; swoop: px, default 140). */
  blur?: number;
  /** The swap's share of the overlap, where the move is fastest and blurred most (default 0.5). */
  swap?: number;
  /** The void the frames swing or roll off (default ink; the sheet's bone for pictures on paper). */
  fill?: PaletteKey;
}

/** Where move() has the picture at f: which one shows (0 the outgoing, 1 this scene), its scale, roll, yaw, slide and smear. */
export interface MoveState { phase: 0 | 1; at: P; scale: number; roll: number; yaw: number; slide: number; blur: number }

/** The scale that keeps a frame rolled by `r` covering the whole frame. */
const coverRoll = (r: number) => Math.max(1, (W * Math.abs(Math.cos(r)) + H * Math.abs(Math.sin(r))) / W, (W * Math.abs(Math.sin(r)) + H * Math.abs(Math.cos(r))) / H);

/** move()'s geometry at f: accelerating into the swap (in-cubic), decelerating out of it (EASE.enter by default). */
export function moveAt(f: Frame, o: MoveOpts): MoveState {
  const k = clamp(f.tin), sw = clamp(o.swap ?? 0.5, 0.1, 0.9), at = ptOr(o.at, C);
  const phase: 0 | 1 = k < sw ? 0 : 1;
  // u: how far into its side of the move the shown picture is, 1 at the swap (the outgoing leaving, this scene arriving)
  const u = phase === 0 ? ease.inCubic(k / sw) : 1 - (o.ease ?? EASE.enter)((k - sw) / (1 - sw));
  const st: MoveState = { phase, at, scale: 1, roll: 0, yaw: 0, slide: 0, blur: 0 };
  if (o.kind === 'dolly') {
    const grow = Math.max(1.01, o.grow ?? 1.7), from = clamp(o.from ?? 0.6, 0.1, 0.99);
    st.scale = phase === 0 ? Math.pow(grow, u) : Math.pow(from, u);
    st.blur = (o.blur ?? 0.35) * u;
  } else if (o.kind === 'spin') {
    const an = fin(o.angle) ? o.angle! : Math.PI / 2;
    st.roll = phase === 0 ? an * u : -an * u;
    st.scale = coverRoll(st.roll);
    st.blur = (o.blur ?? 0.5) * u;
  } else {
    // the frame swings away about its upright axis as it slides off the way it turns; this scene swings in from the other side
    const an = clamp(fin(o.angle) ? o.angle! : 1.15, -1.4, 1.4), s = Math.sign(an) || 1;
    st.yaw = phase === 0 ? an * u : -an * u;
    st.slide = (phase === 0 ? -1 : 1) * s * W * 0.45 * u;
    st.scale = 1 - 0.12 * u;
    st.blur = (o.blur ?? 140) * u;
  }
  return st;
}

/**
 * The cut hidden inside one camera move over both pictures (gold-camera-never-stops: every scene change rides a
 * dolly, a swoop or a whip-spin, never a static cut): the outgoing accelerates into the move (in-cubic), the
 * pictures swap at its fastest and most blurred (`swap`, the middle by default) and this scene comes out of it
 * still moving the same way, braking (EASE.enter). By `kind`:
 * - 'dolly': a push through `at` (the pupil, the doorway, the part the voice names): the outgoing grows 1 -> `grow`
 *   with a zoom blur streaking from `at`, this scene grows `from` -> 1 out of it, the outgoing at the swap round it.
 *   0.3-0.45 s; the whoosh peaks on the swap.
 * - 'spin': a whip-spin about `at`, `angle` (90 degrees) out and the same back in, smeared along the turn, scaled
 *   to keep the frame covered: 4-5 frames each side (0.3 s); a boom on the swap after a 250 ms dropout in the bed.
 * - 'swoop': the camera swings round: the frame turns away in perspective about its upright axis (`angle`, 66
 *   degrees) as it slides off, and this scene swings in from the other side out of the dark (the ink), smeared
 *   along the swing: a tilted real capture swung into the next. 0.4-0.6 s, a whoosh on the swing.
 * Prefer a carry or a match cut where the two pictures share something that could cross.
 */
export function move(r: THREE.WebGLRenderer, f: Frame, out: THREE.WebGLRenderTarget, o: MoveOpts) {
  const s = moveAt(f, o), mk = o.kind === 'dolly' ? 0 : o.kind === 'spin' ? 1 : 2;
  composite(r, f, out, o.kind, (u) => {
    u.kind!.value = 2;
    v4(u, 'p0').set(s.at[0], s.at[1], s.scale, s.blur);
    v4(u, 'p1').set(s.phase, s.roll, s.yaw, s.slide);
    v4(u, 'p2').set(mk, 0, 0, 0);
    // (the dolly's outgoing round this scene: as it was at the swap)
    v4(u, 'p3').set(Math.max(1.01, o.grow ?? 1.7), o.blur ?? 0.35, 0, 0);
    v3(u, 'c1').set(...LIN[o.fill ?? 'ink']);
  }, { via: 'move' }, clamp(o.swap ?? 0.5, 0.1, 0.9));
}

// ---------------------------------------------------------------- pull: the way back up

/** pull()'s options: where the outgoing lands in this scene, and how it gets there. */
export interface PullOpts extends SeamEase {
  /**
   * Where the outgoing picture lands in this scene's frame (screen px at the end of the overlap): a rect [x, y, w,
   * h] (a screen on a desk, a cell in a quilt; `radius` rounds it), `{circle: [cx, cy, r]}` (a lens on the lungs),
   * or `{mask, box}`: a texture in this scene's own px whose alpha is the shape (a Layer2D it draws, green its rim; or any
   * render target or full-frame picture's `{ texture }`, its alpha only), `box` its bounds
   * (the shape is taken to fill the circle inscribed in it; `cover` otherwise).
   */
  into: Rect | { circle: [number, number, number] } | { mask: SeamShape; box: Rect; cover?: number };
  /** rect: the corner radius, px (default 0). */
  radius?: number;
  /** Where the window passes on its way as it shrinks (screen px): the lens travelling to the lungs. None: it shrinks straight onto `into`. */
  travel?: P;
  /** A rim riding the window's edge (default 3 px of bone, a print's white border, gone as it lands; 'bone' when only px are given; 0 none). */
  rim?: SeamRim;
  /** The share of the overlap at its end over which the window resolves into this scene's own picture of it (default 0.2). */
  land?: number;
  /** The edge's softness, px (default 1.5). */
  feather?: number;
}

/** Where a pull's window is now (pullAt). */
export interface PullState {
  /** The window's centre on screen now, px. */
  at: P;
  /** The incoming world's scale now (S at the start, 1 at the end). */
  scale: number;
  /** The window's shape's scale now (its cover at the start, 1 at the end). */
  shapeScale: number;
  /** The outgoing's whole picture now, [x0, y0, x1, y1] px. */
  picture: [number, number, number, number];
  /** The point the incoming world pulls back about, px. */
  fixed: P;
  /** How far the window has resolved into this scene's own picture (0..1). */
  land: number;
}

/** The pull's geometry at f, k through the overlap (default the frame's own time: drawn once a frame, its blur the shader's). */
function pullGeom(f: Frame, o: PullOpts, k = crispTin(f)) {
  const into = o.into, feather = o.feather ?? 1.5, rim = rimOf(o.rim, 3, 'bone');
  let kind: 0 | 1 | 2 = 0, bounds: Rect = [W / 2 - 1, H / 2 - 1, 2, 2], r = 1, coverGiven: number | undefined, mask: SeamShape | null = null;
  if (Array.isArray(into)) bounds = rectOr(into) ?? bounds;
  else if (into && 'circle' in into && Array.isArray(into.circle)) {
    const [cx, cy, rr] = into.circle;
    r = Math.max(0.5, fin(rr) ? rr : 1);
    kind = 1; bounds = [cx - r, cy - r, 2 * r, 2 * r];
  } else if (into && 'mask' in into) {
    kind = 2; bounds = rectOr(into.box) ?? bounds; r = Math.min(bounds[2], bounds[3]) / 2; coverGiven = into.cover; mask = into.mask;
  }
  const fb = frameBox(bounds), S = Math.max(1 + 1e-4, W / fb.w);
  const P0: P = [((fb.c[0] - fb.w / 2) * S) / (S - 1), ((fb.c[1] - fb.h / 2) * S) / (S - 1)];
  const half: P = [bounds[2] / 2, bounds[3] / 2], corner = clamp(o.radius ?? 0, 0, Math.min(half[0], half[1]));
  const sh: Shape = kind === 0 ? { kind: 1, anchor: fb.c, r: Math.min(...half), half, corner, centre: fb.c, bounds } : { kind: kind === 1 ? 0 : 2, anchor: fb.c, r, half: [r, r], corner: r, centre: fb.c, bounds };
  const Sg = Math.max(S, fin(coverGiven) && coverGiven! > 0 ? coverGiven! : coverOf(sh, C, rim.px + feather * 2));
  k = clamp(k);
  const e = (o.ease ?? EASE.enterSoft)(k), s = Math.pow(S, 1 - e), sg = Math.pow(Sg, 1 - e);
  const u = (S - s) / (S - 1);
  let at: P = [P0[0] + (fb.c[0] - P0[0]) * s, P0[1] + (fb.c[1] - P0[1]) * s];
  if (Array.isArray(o.travel) && fin(o.travel[0], o.travel[1])) {
    const [tx, ty] = o.travel;
    at = [(1 - u) ** 2 * C[0] + 2 * (1 - u) * u * tx + u * u * fb.c[0], (1 - u) ** 2 * C[1] + 2 * (1 - u) * u * ty + u * u * fb.c[1]];
  }
  const land = clamp(o.land ?? 0.2, 0, 1), lk = land > 0 ? ease.inOutCubic(clamp((k - (1 - land)) / land)) : 0;
  const st: PullState = { at, scale: s, shapeScale: sg, picture: [at[0] - (fb.w / 2) * s, at[1] - (fb.h / 2) * s, at[0] + (fb.w / 2) * s, at[1] + (fb.h / 2) * s], fixed: P0, land: lk };
  return { st, kind, half, corner, r, rim, feather, mask, centre: fb.c };
}

/** Where pull()'s window is at frame f: its centre, the world's scale and the shape's, the outgoing's picture. */
export function pullAt(f: Frame, o: PullOpts): PullState {
  return pullGeom(f, o).st;
}

/**
 * The way back up (the portal run backwards): the outgoing picture shrinks into a window of this scene's world,
 * `into` (a lens on the lungs, a screen on a desk, a cell in a quilt), while the bigger world arrives round it,
 * pulled back about the point that lands the frame on that window (from S = the frame over the window's 9:16 box,
 * down to 1). The window's shape closes in from past the frame's corners; `travel` bends its path; a rim rides its
 * edge, and the window casts a soft shadow on the world, a card lifted off it, until it lands. It is drawn at the
 * frame's own time, the world smeared along its zoom over the shutter. Over the last `land` share the window resolves into this scene's own picture of it, so after the overlap
 * this scene draws its own content there (the same media, its print, its drawing) and nothing pops. Quick return
 * 13-14 frames (0.45 s) on EASE.enterSoft (the default); a reverse loupe 0.9 s; a claim of scale 1.5-3 s on
 * EASE.cam. Mirror the way in (an iris, a lens, a window, a dive): every way in has a way out, and the field of
 * view is as wide or wider after it.
 */
export function pull(r: THREE.WebGLRenderer, f: Frame, out: THREE.WebGLRenderTarget, o: PullOpts) {
  const g = pullGeom(f, o), st = g.st, L = overlapOf(f), k = crispTin(f);
  // (the world's zoom over the shutter, as a log-scale spread: the shader smears it once instead of 8 stepped copies)
  const dk = Number.isFinite(L) ? SUBFRAME.shutter / FPS / 2 / L : 0;
  const zoom = dk > 0 ? Math.abs(Math.log(pullGeom(f, o, k + dk).st.scale / pullGeom(f, o, k - dk).st.scale)) : 0;
  composite(r, f, out, 'pull', (u) => {
    u.kind!.value = 6;
    v4(u, 'p0').set(st.fixed[0], st.fixed[1], st.scale, g.feather);
    v4(u, 'p1').set(st.at[0], st.at[1], st.shapeScale, g.kind);
    if (g.kind === 0) v4(u, 'p2').set(g.half[0], g.half[1], g.corner, 0);
    else if (g.kind === 1) v4(u, 'p2').set(g.r, 0, 0, 0);
    else v4(u, 'p2').set(g.centre[0], g.centre[1], 0, 0);
    v4(u, 'p3').set(...st.picture);
    // (the window lifts off the world as a card does, its shadow 16 px down, gone as it lands)
    v4(u, 'p4').set(st.land, zoom, g.kind === 2 ? 0 : 16, 0);
    if (g.mask) { u.msk!.value = g.mask.texture; u.greenRim!.value = g.mask instanceof Layer2D; }
    u.rule!.value = g.kind === 2 ? 0 : g.rim.px;
    v3(u, 'c0').set(...g.rim.col);
  }, {}, 0.25);
}

// ---------------------------------------------------------------- relook: the same object, its next medium

/** How relook() turns one registered picture into the next. */
export type RelookMode = 'dissolve' | 'drain' | 'flood' | 'edges' | 'reskin';

/** relook()'s options: the mode, the hand-off that registers the two pictures, and the drawing's ground. */
export interface RelookOpts {
  /** How it changes (see relook). */
  mode: RelookMode;
  /** The hand-off both sides were drawn to (handoff.ts): its `at` and `size` are the anchor. Without one the seam refuses: a hard cut. */
  handoff: Handoff | null | undefined;
  /** The anchor's own mask (a texture in screen px, alpha the part kept: a Layer2D, a render target, a cut-out's): what keeps its colour or pixels. Default the hand-off's circle. */
  keep?: SeamShape;
  /** The ground the drawing sits on: 'ink' (default: bone lines, a dark grey) or 'bone' (ink lines, a light grey). */
  ground?: 'ink' | 'bone';
  /** edges: the Sobel threshold, 0..1 of a full step in light (default 0.15, never under 0.08). */
  threshold?: number;
}

/** The relook's phases at f: [mode index, first phase's progress, second's], as the shader reads them. */
function relookPhases(f: Frame, mode: RelookMode): [number, number, number] {
  const k = clamp(f.tin);
  if (mode === 'dissolve') return [0, k, 0];
  if (mode === 'reskin') return [4, ease.inOutCubic(k), 0];
  if (mode === 'drain') return [1, clamp(k / 0.6), ease.inOutCubic(clamp((k - 0.6) / 0.4))];
  if (mode === 'flood') return [2, ease.inOutCubic(clamp(k / 0.4)), clamp((k - 0.4) / 0.6)];
  // edges: the trace (0.4 s on in-out-cubic), the line state held, then the incoming's own lines take over (0.3 s)
  const { tau, L } = clock(f, 1.3), trace = Math.min(0.4, L * 0.35), take = Math.min(0.3, L * 0.25);
  return [3, ease.inOutCubic(clamp(tau / trace)), ease.inOutCubic(clamp((tau - (L - take)) / take))];
}

/** A hand-off with the anchor relook() needs (a finite `at` and a size), or null. */
function anchorOf(h: Handoff | null | undefined) {
  return h && Array.isArray(h.at) && fin(h.at[0], h.at[1], h.size) && h.size > 0 ? h : null;
}

/**
 * The same registered object in its next medium: both pictures show it on the same pixels (the outgoing's photo
 * and this scene's drawing of it, the world and its diagram, the product and its x-ray), so the change is a
 * re-representation, not a cut. The hand-off proves the registration: without one (or one with no `at` and
 * `size`) the seam refuses, says so once and draws a hard cut; with one it is logged as a `relook`, which the
 * factory does not count as a crossfade. By `mode`:
 * - 'dissolve': a linear mix, 12-14 frames (0.4-0.45 s); 3 frames when hidden inside a camera move.
 * - 'drain': the outgoing drains to its own grey (pulled toward the ground) from the far corners in to the anchor
 *   over the first 60%, the anchor keeping its colour; this scene comes up over the last 40%. About 1.0 s.
 * - 'flood': its mirror, the way back to the world: the outgoing gives way to this scene drained (the anchor in
 *   colour) over the first 40%, then the colour floods out from the anchor. 0.6 s; labels leave in the 0.6 s before.
 * - 'edges': the outgoing's surfaces drain to the ground and its edges (a Sobel of its light, `threshold`) stay as
 *   2 px lines in bone on ink (ink on bone with `ground: 'bone'`) over 0.4 s on in-out-cubic; the line state
 *   holds; this scene's own lines, drawn on the same pixels, take over in the last 0.3 s. 1.0-1.4 s in all (hold
 *   the line state at least 0.6 s when the overlap allows).
 * - 'reskin': everything but the anchor changes look while the anchor holds to the pixel, 0.25-0.4 s (faster
 *   reads as a hard cut, slower as a mushy dissolve).
 * `keep` is the anchor's own mask; without it the hand-off's circle (its `size` across `at`) is kept.
 */
export function relook(r: THREE.WebGLRenderer, f: Frame, out: THREE.WebGLRenderTarget, o: RelookOpts) {
  if (!inSeam(f)) return;
  const h = anchorOf(o.handoff);
  if (!h) {
    warnOnce(`relook ${motionScene()}`, `relook ${o.mode}: no hand-off (a Handoff with at and size, passed in params): two pictures that are not registered on the same pixels are a crossfade, not a relook. Drawn as a hard cut`);
    if (heldFor === f && target) { hardCut(r, f, out); heldFor = null; }
    return;
  }
  const L = overlapOf(f);
  if (fin(h.t, L, f.start) && (h.t < f.start - 0.05 || h.t > f.start + L + 0.05)) {
    warnOnce(`relook t ${h.id}`, `relook ${o.mode}: hand-off ${h.id} is at ${h.t.toFixed(2)} s, outside this seam's overlap (${f.start.toFixed(2)}-${(f.start + L).toFixed(2)} s): the two sides are registered at another moment`);
  }
  const [mode, a, b] = relookPhases(f, o.mode), ground = o.ground ?? 'ink';
  const far = Math.max(...CORNERS.map((c) => Math.hypot(c[0] - h.at[0], c[1] - h.at[1])));
  composite(r, f, out, 'relook', (u) => {
    u.kind!.value = 7;
    v4(u, 'p0').set(mode, a, b, 0);
    v4(u, 'p1').set(h.at[0], h.at[1], far, h.size / 2);
    v4(u, 'p2').set(Math.max(0.08, o.threshold ?? 0.15), 0.35, 0.25, o.keep ? 1 : 0);
    if (o.keep) u.msk!.value = o.keep.texture;
    v3(u, 'c0').set(...LIN[ground === 'ink' ? 'bone' : 'ink']);
    v3(u, 'c1').set(...LIN[ground]);
  }, { mode: o.mode, handoff: h.id }, o.mode === 'drain' ? 0.6 : o.mode === 'flood' ? 0.4 : 0.5);
}

// ---------------------------------------------------------------- implode: the turn crushed into its mark

/** implode()'s phases in seconds: the crush, the mark held alone (at most 0.15 s: never dead frames), and the iris out of it. */
const IMPLODE = { crush: 0.3, hold: 0.12, open: 0.36 } as const;
/** The carried mark's radius, px (an accent dot; its bone ring 1.7 times out). */
const MARK = 18;

/** Where implode() is at frame f: the outgoing's scale about `at` and its roll, whether it still shows, the mark's light and the iris's radius (0 shut). */
export function implodeAt(f: Frame, o: { at?: P; roll?: number; to?: number; ease?: (k: number) => number }): { scale: number; roll: number; shown: boolean; mark: number; iris: number } {
  const { tau, L } = clock(f, IMPLODE.crush + IMPLODE.hold + IMPLODE.open);
  const crush = Math.min(IMPLODE.crush, L * 0.4), hold = Math.min(IMPLODE.hold, L * 0.15), open = Math.max(1e-3, L - crush - hold);
  const kc = clamp(tau / Math.max(1e-3, crush)), e = (o.ease ?? EASE.exit)(kc), to = clamp(o.to ?? 0.03, 1e-4, 1);
  const ko = clamp((tau - crush - hold) / open), at = ptOr(o.at, C), ring = MARK * 1.7;
  const far = Math.max(...CORNERS.map((c) => Math.hypot(c[0] - at[0], c[1] - at[1])));
  return {
    scale: Math.exp(Math.log(to) * e), roll: (fin(o.roll) ? o.roll! : -0.24) * e, shown: kc < 1,
    // (the mark comes up as the picture lands in it, and goes as the iris opens round it)
    mark: smooth(0.55, 0.95, kc) * (1 - clamp((tau - crush - hold) / Math.min(0.12, open * 0.4))),
    iris: tau > crush + hold ? ring * Math.pow((far + 6) / ring, ko) : 0,
  };
}

/**
 * The act turn crushed into the carried mark, and the next beat opened out of it: the outgoing shrinks toward `at`
 * (screen px: the dot, the cursor, the mark the eye follows) to `to` of its size (default 0.03) on EASE.exit over
 * the first 0.3 s, rolling by `roll` (radians, clockwise on screen; default -0.24, 14 degrees the other way), on
 * `fill` (a palette role: the turn's flat ground; default the outgoing's own ground, as tessel-launch's dot holds
 * on its white page before the black floods out of it); it lands in the carried mark (an accent dot in a
 * ring that stands off the ground), which holds alone 0.12 s (never more than 0.15 s: no dead frames), then this
 * scene irises out of the mark at a constant ratio to the frame's farthest corner, an accent rim on its edge (drawn at
 * the frame's own time, feathered by its travel over the shutter). 0.75-0.8 s in all (the phases
 * scale down with a shorter overlap); its moment, where the drop lands, is the crush's end. Once a reel, at a turn.
 */
export function implode(r: THREE.WebGLRenderer, f: Frame, out: THREE.WebGLRenderTarget, o: SeamEase & { at: P; roll?: number; to?: number; fill?: PaletteKey }) {
  const s = implodeAt(f, o), at = ptOr(o.at, C), L = overlapOf(f), total = IMPLODE.crush + IMPLODE.hold + IMPLODE.open;
  // (the iris at the frame's own time, feathered by its travel over the shutter: its sub-frames would draw stepped rings)
  const ft = Number.isFinite(SUBFRAME.t) && Number.isFinite(L) ? SUBFRAME.t : f.t, half = SUBFRAME.shutter / FPS / 2;
  const irisAt = (t: number) => implodeAt({ ...f, t, tin: Number.isFinite(L) ? clamp((t - f.start) / L) : f.tin }, o).iris;
  const iris = irisAt(ft), feather = Math.abs(irisAt(ft + half) - irisAt(Math.max(f.start, ft - half))) / 2;
  composite(r, f, out, 'implode', (u) => {
    u.kind!.value = 8;
    // (the shader turns where it samples: the picture's roll, the other way)
    v4(u, 'p0').set(at[0], at[1], s.scale, -s.roll);
    v4(u, 'p1').set(s.shown ? 1 : 0, MARK, iris, s.mark);
    v4(u, 'p2').set(feather, o.fill ? 0 : 1, 0, 0);
    u.rule!.value = iris > 0 ? 2 : 0;
    if (o.fill) v3(u, 'c1').set(...LIN[o.fill]);
  }, {}, Math.min(IMPLODE.crush, (Number.isFinite(L) ? L : total) * 0.4) / (Number.isFinite(L) ? L : total));
}

// ---------------------------------------------------------------- travelCut: whip, slide, panels, defocus

/** How travelCut() moves between neighbours. */
export type TravelCutMode = 'whip' | 'slide' | 'panels' | 'defocus';

/** travelCut()'s options: the mode, its direction, distance, smear and panels. */
export interface TravelCutOpts extends SeamEase {
  /** whip, slide or panels by a direction; defocus by blur alone. */
  mode: TravelCutMode;
  /** The way the pictures travel, radians: 0 the camera pans right (the pictures move left), PI / 2 down. Default 0. */
  angle?: number;
  /** How far the strip travels, px (default 'frame': the frame's extent along `angle`). */
  dist?: 'frame' | number;
  /** The smear along the travel at its fastest, px (default 'auto': 24 for a whip, 12 for a slide; 0 none). */
  blur?: 'auto' | number;
  /** panels: how many (default 3, at most 8). */
  panels?: number;
}

/** Where travelCut() has both pictures at frame f: offsets along its direction (px), the smear, and the blurs and swap of a defocus. */
export function travelCutAt(f: Frame, o: TravelCutOpts): { dir: P; out: number; in: number; blur: number; panels: number[]; outBlur: number; inBlur: number; swapped: boolean } {
  const an = fin(o.angle) ? o.angle! : 0, dir: P = [Math.cos(an), Math.sin(an)], k = clamp(f.tin);
  const D = typeof o.dist === 'number' && fin(o.dist) ? o.dist : W * Math.abs(dir[0]) + H * Math.abs(dir[1]);
  const res = { dir, out: 0, in: 0, blur: 0, panels: [] as number[], outBlur: 0, inBlur: 0, swapped: false };
  if (o.mode === 'whip' || o.mode === 'slide') {
    const fn = o.ease ?? (o.mode === 'whip' ? EASE.whip : EASE.dolly), e = fn(k);
    res.out = -D * e; res.in = D * (1 - e);
    // (the smear follows the strip's speed: the curve's slope over its steepest)
    const slope = (x: number) => (fn(Math.min(1, x + 1e-3)) - fn(Math.max(0, x - 1e-3))) / (Math.min(1, x + 1e-3) - Math.max(0, x - 1e-3));
    let peak = 0;
    for (let i = 0; i <= 64; i++) peak = Math.max(peak, slope(i / 64));
    peak = Math.max(peak, slope(k)); // (a steepest point between the samples, as a whip's cut, never smears past `most`)
    const most = o.blur === undefined || o.blur === 'auto' ? (o.mode === 'whip' ? 24 : 12) : Math.max(0, o.blur);
    res.blur = peak > 0 ? (most * slope(k)) / peak : 0;
  } else if (o.mode === 'panels') {
    const n = clamp(Math.round(o.panels ?? 3), 1, 8), { tau, L } = clock(f, 1.4);
    const slide = Math.min(0.43, L * 0.6), stagger = n > 1 ? (L - slide) / (n - 1) : 0;
    for (let i = 0; i < n; i++) {
      // (each from the edge opposite the last: the first from the side the travel comes from)
      const side = i % 2 === 0 ? 1 : -1, u = clamp((tau - i * stagger) / slide);
      res.panels.push(side * D * (1 - EASE.enterSoft(u)));
    }
  } else {
    // the outgoing blurs over 3 frames, swap; this scene holds soft 3-6 frames, snaps sharp and settles
    const { tau, L } = clock(f, 0.6), t1 = Math.min(0.1, L * 0.2), hold = Math.min(0.15, L * 0.2);
    res.swapped = tau >= t1;
    res.outBlur = 16 * ease.inQuad(clamp(tau / t1));
    res.inBlur = 24 * (1 - EASE.enter(clamp((tau - t1 - hold) / Math.max(1e-3, L - t1 - hold))));
  }
  return res;
}

/**
 * Between neighbours at one level, when nothing physical crosses:
 * - 'whip': both pictures on one strip travelling along `angle` on EASE.whip (the swap at its fastest, WHIP_CUT), a directional
 *   smear that follows the strip's speed (24 px at its fastest). The measured whip: 23 frames (0.77 s), 15 to the swap and
 *   8 after (lib/edit.js gives a whip join that span). At most once a reel.
 * - 'slide': the same strip on a near-linear EASE.dolly, a 12 px smear: 6 frames (0.2 s).
 * - 'panels': this scene arrives as `panels` bands across the travel, each sliding in from the edge opposite the
 *   last on EASE.enterSoft over 12-14 frames, staggered evenly over the overlap (0.4-0.8 s apart).
 * - 'defocus': no travel: the outgoing blurs to 16 px over 3 frames, swap; this scene holds at 24 px for 3-6
 *   frames, then snaps sharp and settles. 0.5-0.75 s. Two beats with nothing in common.
 * Prefer one sheet the camera pans (Board) for neighbours on one sheet: a full-frame slide is the
 * presentation-software look.
 */
export function travelCut(r: THREE.WebGLRenderer, f: Frame, out: THREE.WebGLRenderTarget, o: TravelCutOpts) {
  const s = travelCutAt(f, o);
  composite(r, f, out, o.mode, (u) => {
    u.kind!.value = 9;
    v4(u, 'p0').set(s.dir[0], s.dir[1], s.out, s.in);
    if (o.mode === 'panels') {
      const p = [...s.panels, 0, 0, 0, 0, 0, 0, 0, 0];
      v4(u, 'p1').set(0, 1, s.panels.length, 0);
      v4(u, 'p2').set(p[0]!, p[1]!, p[2]!, p[3]!);
      v4(u, 'p3').set(p[4]!, p[5]!, p[6]!, p[7]!);
    } else if (o.mode === 'defocus') {
      v4(u, 'p1').set(0, 2, s.outBlur, s.inBlur);
      v4(u, 'p2').set(s.swapped ? 1 : 0, 0, 0, 0);
    } else v4(u, 'p1').set(s.blur, 0, 0, 0);
  }, { via: 'travelCut' }, o.mode === 'whip' ? WHIP_CUT : o.mode === 'defocus' ? 0.17 : 0.5);
}

// ---------------------------------------------------------------- paper

/** peel()'s options: a page curled off its corner, or ripped. */
export interface PeelOpts extends SeamEase {
  /** 'curl' (default): the page lifts from a corner and rolls back over itself; 'rip': torn on a ragged line. */
  mode?: 'curl' | 'rip';
  /** curl: the corner it lifts from (default 'br'). */
  from?: 'br' | 'bl' | 'tr' | 'tl';
  /** curl: the curl's radius, px (default 110: a print peeling off its sheet), or 'page' (a turned page's, 16% of the frame's width). */
  radius?: number | 'page';
  /** rip: the way the tear crosses the frame, radians (0 left to right, default -PI / 2 bottom to top); split: the line's normal. */
  angle?: number;
  /** rip: torn in two along a line through `at` (default the frame's centre), the halves pulled apart. */
  split?: boolean;
  at?: P;
  /** rip: how far the tear wanders, px (default 22), and the paper's white core it bares (default 8). */
  rough?: number;
  rim?: number;
}

/**
 * The paper seam (the cut-paper look's own, graphics/props.ts), drawn crisp (crispTin): paper moves at the speed
 * of a hand, one edge a frame.
 * - 'curl': the outgoing frame lifts from a corner (`from`) and rolls back over itself, its back up, baring the
 *   next beat under it, as a page is turned or a print peeled off the sheet; the curl shades the page, and its
 *   shadow falls on the next beat. 0.8-1.2 s (a page turn 0.9 s) on EASE.move.
 * - 'rip': the outgoing torn away behind a ragged line crossing the frame the way `angle` points, its torn edge
 *   baring the paper's white core and its fibres and lifting a soft shadow off the next beat, 0.6-0.9 s on
 *   EASE.move; `split: true` rips it in two along a line through `at` square to `angle`, the halves pulled apart,
 *   0.7-1 s on EASE.cam (well apart by a third of the way, then they glide off).
 */
export function peel(r: THREE.WebGLRenderer, f: Frame, out: THREE.WebGLRenderTarget, o: PeelOpts = {}) {
  const mode = o.mode ?? 'curl';
  composite(r, f, out, 'peel', (u) => {
    if (mode === 'rip') {
      const an = o.angle ?? (o.split ? 0 : -Math.PI / 2), nx = Math.cos(an), ny = Math.sin(an), rough = o.rough ?? 22, rim = o.rim ?? 8;
      // (the line travels until its torn edge and the shadow it lifts, about 4 x 18 px, are past the frame)
      const k = (o.ease ?? (o.split ? EASE.cam : EASE.move))(crispTin(f)), reach = 0.5 * (W * Math.abs(nx) + H * Math.abs(ny)) + rough + rim + 72;
      u.kind!.value = 4;
      if (o.split) {
        const [ax, ay] = ptOr(o.at, C);
        const far = reach + Math.abs((ax - W / 2) * nx + (ay - H / 2) * ny);
        v4(u, 'p0').set(nx, ny, 0, rough);
        v4(u, 'p1').set(ax, ay, rim, Math.max(1e-3, far * k));
      } else {
        v4(u, 'p0').set(nx, ny, lerp(-reach, reach, k), rough);
        v4(u, 'p1').set(W / 2, H / 2, rim, 0);
      }
      return;
    }
    const from = o.from ?? 'br', R = o.radius === 'page' ? W * 0.16 : o.radius ?? 110;
    const cx = from.includes('r') ? W : 0, cy = from.includes('b') ? H : 0;
    const dx = W - 2 * cx, dy = H - 2 * cy, L = Math.hypot(dx, dy);
    // (the fold travels from the corner until the page, its curl, its flap and the shadow it casts, which
    // fades over 0.6 R past the curl, are all past the far corner)
    const k = (o.ease ?? EASE.move)(crispTin(f)), end = L + R * 4 + 4;
    u.kind!.value = 5;
    v4(u, 'p0').set(cx, cy, dx / L, dy / L);
    v4(u, 'p1').set(lerp(-2, end, k), R, 0, 0);
  }, { mode: o.split ? 'rip split' : mode });
}

// ---------------------------------------------------------------- the paint wipe

/** One stroke of a paint wipe: its path across the frame (screen px, from where the brush lands), its width, how far along it the paint is laid (0..1) and its seed. */
export interface PaintStroke { pts: P[]; w: number; k: number; seed: number }

/**
 * The strokes of a paint wipe at k (0..1 through the seam): `n` (default 3) broad strokes across the frame the way
 * `angle` points (radians, default -0.12: a hand's slight climb), each a band 1.3 times its share of the frame so
 * neighbours overlap (a third of a 9:16 frame tall and more), laid back and forth as a decorator's brush goes (every
 * other one the other way), from past the edge it lands on to the far edge, where it runs dry; each from its own
 * landing 0.35 / (n - 1) of the seam after the last and running 0.4 of it on EASE.move (all down by 0.75, so the
 * last dries in the seam), bowed a little and jittered by
 * `seed` (default 3), the same on every frame. By k = 1 every stroke is down.
 */
export function paintStrokes(k: number, o: { n?: number; angle?: number; seed?: number } = {}): PaintStroke[] {
  const n = clamp(Math.round(o.n ?? 3), 1, 8), an = o.angle ?? -0.12, d: P = [Math.cos(an), Math.sin(an)], nr: P = [-d[1], d[0]];
  const ext = Math.abs(nr[0]) * W + Math.abs(nr[1]) * H, len = Math.abs(d[0]) * W + Math.abs(d[1]) * H, w = (ext / n) * 1.3, dur = n > 1 ? 0.4 : 0.75;
  const out: PaintStroke[] = [];
  for (let i = 0; i < n; i++) {
    const seed = (o.seed ?? 3) * 97 + i * 13, rnd = (j: number) => { const x = Math.sin(seed * 12.9898 + j * 78.233) * 43758.5453; return x - Math.floor(x); };
    const c = -ext / 2 + ((i + 0.5) * ext) / n, bow = (rnd(1) - 0.5) * 0.2 * w, tilt = (rnd(2) - 0.5) * 0.12 * w, dir = i % 2 ? -1 : 1, pts: P[] = [];
    for (let j = 0; j <= 16; j++) {
      // (from past the edge it lands on to just past the far one: the brush lands off the frame and lifts as it leaves)
      const u = j / 16, s = dir * (-len / 2 - w * 0.6 + u * (len + w * 0.75)), off = c + bow * Math.sin(Math.PI * u) + tilt * (u - 0.5) + 0.05 * w * Math.sin(2.2 * Math.PI * u + rnd(3) * 6.28);
      pts.push([W / 2 + d[0] * s + nr[0] * off, H / 2 + d[1] * s + nr[1] * off]);
    }
    const t0 = n > 1 ? (i * (0.75 - dur)) / (n - 1) : 0;
    out.push({ pts, w, k: EASE.move(clamp((k - t0) / dur)), seed });
  }
  return out;
}

/** A polyline's cumulative lengths. */
function arcLengths(pts: P[]) {
  const L = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  return L;
}
/** A polyline moved `off` px along its left normal. */
function offsetLine(pts: P[], off: number): P[] {
  return pts.map((q, i) => {
    const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(pts.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [q[0] - ((b[1] - a[1]) / l) * off, q[1] + ((b[0] - a[0]) / l) * off] as P;
  });
}
/** The paint's canvases: half the frame's resolution (paint has no hard edge to lose; a quarter of the pixels to lay each frame), drawn in screen px. */
const PAINT_RES = 0.5;
const canvas2d = () => { const cv = document.createElement('canvas'); cv.width = W * PAINT_RES; cv.height = H * PAINT_RES; const c = cv.getContext('2d', { willReadFrequently: true })!; c.scale(PAINT_RES, PAINT_RES); return { cv, c }; };

/**
 * One stroke's paint, whole, drawn once a seam (alpha its cover, red its shade, 1 bare; green where along it, blue its index `id`): the body, its rim a shade
 * darker (the wet edge, where the paint banks up), 40 bristle streaks along it in lighter and darker greys, and its
 * last third breaking up dry (streaks of no paint, more toward the lift).
 */
function strokePaint(s: PaintStroke, id: number) {
  const { cv, c } = canvas2d(), L = arcLengths(s.pts), tot = L[L.length - 1]!, h = (q: number) => { const x = Math.sin((s.seed * 31 + q) * 12.9898) * 43758.5453; return x - Math.floor(x); };
  brushStroke(c, s.pts, s.w, s.w, 'rgb(70,70,70)', { taper: [0.03, 0.04], wobble: 0.08, seed: s.seed });
  brushStroke(c, s.pts, s.w * 0.84, s.w * 0.86, '#ffffff', { taper: [0.03, 0.05], wobble: 0.1, seed: s.seed + 1 });
  for (let j = 0; j < 40; j++) {
    const v = Math.round(255 * (0.3 + 0.8 * h(j * 3))), off = (h(j * 3 + 1) - 0.5) * 0.84 * s.w, line = offsetLine(s.pts, off), ll = arcLengths(line);
    brushStroke(c, trim(line, ll[ll.length - 1]! * 0.04 * h(j * 3 + 2), ll[ll.length - 1]!, ll), 6 + 18 * h(j * 3 + 2), 6 + 24 * h(j * 3), `rgb(${Math.min(255, v)},${Math.min(255, v)},${Math.min(255, v)})`, { taper: [0.1, 0.2], wobble: 0.6, seed: s.seed + j });
  }
  // the dry brush: streaks of no paint along the stroke over its last third, thicker and more of them toward the lift
  c.globalCompositeOperation = 'destination-out';
  for (let j = 0; j < 22; j++) {
    const at = 0.7 + 0.24 * h(200 + j), off = (h(300 + j) - 0.5) * 0.98 * s.w, line = offsetLine(s.pts, off), ll = arcLengths(line), lt = ll[ll.length - 1]!;
    brushStroke(c, trim(line, lt * at, lt, ll), 3 + 12 * h(400 + j) * at, 6 + 22 * h(500 + j) * at, '#000', { taper: [0.5, 0.05], wobble: 0.5, seed: s.seed + 50 + j });
  }
  c.globalCompositeOperation = 'source-over';
  // (green: where along the stroke, its chord from landing to lift, 0..255; blue: which stroke; read by the seam's shader)
  const im = c.getImageData(0, 0, cv.width, cv.height), d = im.data, a = s.pts[0]!, b = s.pts[s.pts.length - 1]!, ex = b[0] - a[0], ey = b[1] - a[1], e2 = ex * ex + ey * ey;
  for (let y = 0, i = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++, i += 4) {
    if (!d[i + 3]) continue;
    d[i + 1] = Math.round(255 * clamp(((x / PAINT_RES - a[0]) * ex + (y / PAINT_RES - a[1]) * ey) / e2));
    d[i + 2] = id * 32;
  }
  c.putImageData(im, 0, 0);
  return { cv, L, tot };
}

let paint: { key: string; strokes: ReturnType<typeof strokePaint>[]; mask: Layer2D; tmp: ReturnType<typeof canvas2d>; drawn: string } | null = null;

/**
 * A paint wipe: one medium painted over the next in broad brush strokes laid back and forth across the frame
 * (paintStrokes, graphics/ink.ts brushStroke), this beat's picture inside the paint, the outgoing's outside it. Each
 * stroke's paint is drawn whole once a seam (strokePaint: its wet rim, its bristle streaks, its dry tail) and laid
 * along it as the brush travels, its head ragged where the bristles reach unevenly: opaque wet paint in `colour` (a
 * palette role, default the accent; the streaks lighter and darker, the rim darker) that thins to this beat's picture
 * `wet` s (default 0.28) behind the head; the streaks still shade the dried picture by `shade` (default 0.35), and
 * all of it dries off over the seam's last 15% as the strokes' last gaps close.
 * Drawn crisp (crispTin: a hand's stroke, one edge a frame); 0.8-1.2 s.
 */
export function paintWipe(r: THREE.WebGLRenderer, f: Frame, out: THREE.WebGLRenderTarget, o: { n?: number; angle?: number; seed?: number; shade?: number; wet?: number; colour?: PaletteKey } = {}) {
  if (!inSeam(f)) return;
  const k = crispTin(f), key = `${f.start}|${o.n}|${o.angle}|${o.seed}`;
  if (!paint || paint.key !== key) {
    paint ??= { key, strokes: [], mask: new Layer2D(W, H, PAINT_RES), tmp: canvas2d(), drawn: '' };
    paint.key = key; paint.drawn = '';
    paint.strokes = paintStrokes(1, o).map((st, i) => strokePaint(st, i));
  }
  const P0 = paint;
  if (P0.drawn !== `${k}`) {
    P0.drawn = `${k}`;
    P0.mask.clear();
    const c = P0.mask.ctx, t = P0.tmp.c;
    paintStrokes(k, o).forEach((s, i) => {
      const sp = P0.strokes[i]!;
      if (s.k <= 0) return;
      if (s.k >= 1) { c.drawImage(sp.cv, 0, 0, W, H); return; }
      // the laid part: the stroke as far as the brush has come, its head a comb of bristles reaching unevenly
      t.globalCompositeOperation = 'source-over';
      t.clearRect(0, 0, W, H);
      // (a flat-ended ribbon to where the brush's heel is, then its bristles: each its own reach past it, tapering)
      const at = sp.tot * s.k, heel = Math.max(1, at - s.w * 0.12), laid = trim(s.pts, 0, heel, sp.L);
      const left = offsetLine(laid, s.w * 0.51), right = offsetLine(laid, -s.w * 0.51).reverse(), body = new Path2D();
      [...left, ...right].forEach((q, i) => (i ? body.lineTo(q[0], q[1]) : body.moveTo(q[0], q[1])));
      body.closePath(); t.fillStyle = '#fff'; t.fill(body);
      // (a loaded brush's front is a near-straight edge frayed by many fine bristles a little ahead of it, the
      // stragglers few: long spikes read as flames, not paint)
      for (let j = 0; j < 56; j++) {
        const x = Math.sin((s.seed * 7 + j) * 91.7) * 43758.5453, hj = x - Math.floor(x), line = offsetLine(s.pts, ((j + 0.5) / 56 - 0.5) * s.w);
        brushStroke(t, trim(line, heel - s.w * 0.04, heel + s.w * (0.012 + 0.09 * hj * hj * hj), sp.L), s.w * 0.03, s.w * 0.012, '#fff', { taper: [0, 0.5], wobble: 0.25, seed: s.seed + j });
      }
      t.globalCompositeOperation = 'source-in';
      t.drawImage(sp.cv, 0, 0, W, H);
      c.drawImage(P0.tmp.cv, 0, 0, W, H);
    });
    P0.mask.upload();
  }
  composite(r, f, out, 'paint', (u) => {
    u.kind!.value = 11;
    u.msk!.value = P0.mask.texture;
    // (the last gaps close over the seam's final tenth, the paint dries off its picture over the last 15%; each point
    // of a stroke is wet paint from when the head passes it until WET s later, then thins to the picture)
    v4(u, 'p0').set(smooth(0.9, 1, k), (o.shade ?? 0.35) * (1 - smooth(0.85, 1, k)), 1 - smooth(0.9, 1, k), 0);
    const hd = paintStrokes(k, o), dr = paintStrokes(Math.max(0, k - (o.wet ?? 0.28) / (overlapOf(f) || 1)), o);
    (['p1', 'p2', 'p3', 'p4'] as const).forEach((q, i) => { const g = i % 2 ? dr : hd, b = (i >> 1) * 4; v4(u, q).set(g[b]?.k ?? 1, g[b + 1]?.k ?? 1, g[b + 2]?.k ?? 1, g[b + 3]?.k ?? 1); });
    if (o.colour) v3(u, 'c0').set(...LIN[o.colour]);
  }, { n: o.n ?? 3 });
}

// ---------------------------------------------------------------- hard cuts that carry

/**
 * A magic move: the rect [x, y, w, h] the element both beats share fills at t, carried from `a` (where the
 * outgoing scene left it, screen px) to `b` (its place here) on a spring released at t0 (stiffness 150,
 * damping 20: 2% over, settled in about 0.6 s). Draw the element at it in this scene's style, while the rest
 * of the frame hard-cuts; a second element released 0.25 s later starts at 61% of the first's travel. `a`
 * before t0 (or `b` when t0 is unknown).
 */
export function carry(t: number, t0: number | undefined, a: Rect, b: Rect, o: { zeta?: number; freq?: number } = {}): Rect {
  if (t0 === undefined) return [...b];
  // (the motion log: settled in about 0.6 s at the default spring)
  logEnter('carried', 'move', t0, t0 + 0.6, { via: 'carry' });
  const u = spring(t - t0, o.zeta ?? 0.8165, o.freq ?? 1.949);
  return [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u), lerp(a[3], b[3], u)];
}

/**
 * A relay mark's leap: the point at t on an arc from `a` to `b` (screen px), leaving at t0 over `dur` s
 * (default DUR.move) on EASE.move, bowed to its left by `bow` of its length (default 0.18; negative bows
 * right). The one accent mark the eye follows through the reel holds its screen spot across a cut (the
 * outgoing's cam.toScreen at the cut time, within ~30 px) and leaps to its next place on a downbeat.
 */
export function leap(t: number, t0: number | undefined, a: P, b: P, o: { dur?: number; bow?: number; ease?: (k: number) => number } = {}): P {
  logEnter('mark', 'move', t0, (t0 ?? 0) + Math.max(1e-3, o.dur ?? DUR.move), { via: 'leap' });
  if (t0 === undefined || t <= t0) return [...a];
  const k = (o.ease ?? EASE.move)(clamp((t - t0) / Math.max(1e-3, o.dur ?? DUR.move))), bow = o.bow ?? 0.18;
  const mx = (a[0] + b[0]) / 2 + (b[1] - a[1]) * bow, my = (a[1] + b[1]) / 2 - (b[0] - a[0]) * bow;
  return [(1 - k) ** 2 * a[0] + 2 * (1 - k) * k * mx + k * k * b[0], (1 - k) ** 2 * a[1] + 2 * (1 - k) * k * my + k * k * b[1]];
}

// ---------------------------------------------------------------- hard cuts with a rhythm: the strobe and the flash

/** A strobe burst's frames per image at 30 fps (2-4 frames an image at 60, gold-strobe-and-hold-cut-rhythm): 0.67 s, 9 images. */
export const STROBE = [2, 2, 3, 2, 2, 3, 2, 2, 2] as const;

/**
 * A strobe burst and its hold: images hard-swapped on whole frames, `frames[i]` frames each (default STROBE), from
 * t0, then the last held. Returns `i` the image shown at t (frames.length once the burst is over: the hold, the big
 * image, 0.6-1.2 s), `held`, and `negative` when image i is one `negative` lists (it flashes inverted: the post's
 * `invert`). Bursts sit on the human, many images (hands, faces, the examples); holds on the one big image the line
 * is about; each swap gets its tick and the hold its boom. 0.5-0.8 s a burst, at most two a reel.
 */
export function strobeAt(t: number, t0: number, o: { frames?: readonly number[]; negative?: readonly number[] } = {}): { i: number; held: boolean; negative: boolean } {
  const frames = o.frames?.length ? o.frames : STROBE, n = frameIdx(t) - frameIdx(t0);
  let i = 0, acc = 0;
  while (i < frames.length && n >= acc + Math.max(1, Math.round(frames[i]!))) acc += Math.max(1, Math.round(frames[i++]!));
  if (n < 0) i = 0;
  return { i, held: i >= frames.length, negative: i < frames.length && n >= 0 && !!o.negative?.includes(i) };
}

/**
 * A negative hit as post overrides: the frame cut on its display light at `at` (default 0.5) to the two flat tones
 * and swapped, its light to ink and its dark to bone, with no glow, halation or vignette to grey them. True black and
 * white whatever the picture's own range (the post's tonal `invert` leaves a light, low-contrast picture grey).
 */
export const negativeHit = (at = 0.5): PostOverrides => ({ twoTone: -1, twoToneAt: clamp(at, 0.01, 0.99), bloom: 0, halation: 0, vignette: 0, ca: 0 });

/**
 * A flash on a big cut, as the incoming's post overrides for its first `frames` frames (default 3: 0.1 s, as
 * gold-strobe-and-hold-cut-rhythm holds its negatives 0.08-0.11 s) from `cut`: a 'negative' (negativeHit: the
 * same image in black and white swapped, then positive on the next frame) or a 'white' bloom flash fading out
 * (gold-camera-never-stops' cut into the timeline). Return it merged into the scene's overrides; {} outside those
 * frames. A sound on the cut (a boom 20 ms ahead of it, a falling sweep). At most three a reel.
 */
export function flashAt(t: number, cut: number, o: { kind?: 'negative' | 'white'; frames?: number; at?: number } = {}): PostOverrides {
  const n = frameIdx(t) - frameIdx(cut), frames = clamp(Math.round(o.frames ?? 3), 1, 4);
  if (n < 0 || n >= frames) return {};
  return o.kind === 'white' ? { flash: 0.9 * (1 - n / frames) } : negativeHit(o.at);
}

// ---------------------------------------------------------------- kernels: shader seams, cover, pass, burn, morph, swap

// The pixel seams of HyperFrames' CLI (engine/src/utils/shaderTransitions.ts, Apache-2.0, HeyGen) and awesome-ai-motion's
// noise-dissolve and shader-wipe (MIT, gongnyang), ported to GLSL over the two pictures (THIRD_PARTY.md), with their
// hard-coded orange made the film's own accent (`tint`), their noise thresholds equalised (the share of the frame
// changed is the share of the overlap gone, so the swap sits at its middle) and the light they add left in HDR for the
// post's bloom; then the cover wipe, the object pass, the burn and the container morph, all in one pass.
const KERNEL_FRAG = /* glsl */ `
uniform sampler2D a, b, lay;  // the outgoing picture, this scene's, and a layer (pass's object, cover's logo)
uniform int kind, name;       // kind: 1 shader (name 1-16), 2 cover, 3 pass, 4 burn, 5 morph
uniform float p, aspect, seed;
uniform vec2 screen, at, dir; // screen px; at: a point in uv (y down); dir: a unit travel (y down)
uniform vec3 tint, tint2, tint3;
uniform vec4 q0, q1, q2, q3;
// (uv with y down, as the ports were written; the pictures are sampled clamped to the frame)
vec3 A(vec2 q) { return texture(a, vec2(clamp(q.x, 0.0, 1.0), 1.0 - clamp(q.y, 0.0, 1.0))).rgb; }
vec3 B(vec2 q) { return texture(b, vec2(clamp(q.x, 0.0, 1.0), 1.0 - clamp(q.y, 0.0, 1.0))).rgb; }
float ss(float e0, float e1, float x) { return smoothstep(e0, e1, x); }
// HyperFrames' value noise, fbm and ridged fbm (5 octaves, its rotation and lacunarity), on the shared hash
float hvn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y); }
float hfbm(vec2 p) { float v = 0.0, w = 0.5; for (int i = 0; i < 5; i++) { v += w * hvn(p); p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.02; w *= 0.5; } return v; }
float hridged(vec2 p) { float v = 0.0, w = 0.5; for (int i = 0; i < 5; i++) { v += w * abs(hvn(p) * 2.0 - 1.0); p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.02; w *= 0.5; } return v; }
float grand(float x, float y) { return fract(sin(x * 12.9898 + y * 78.233) * 43758.5453); }
// the noises' quantiles at 0, 0.02, 0.1, 0.2 ... 0.9, 0.98, 1 (measured on 20,736 px): a threshold at quant(p) changes p of the frame
const float QW[13] = float[13](0.136, 0.202, 0.311, 0.373, 0.431, 0.476, 0.519, 0.545, 0.570, 0.601, 0.649, 0.723, 0.777);
const float QR[13] = float[13](0.044, 0.119, 0.190, 0.249, 0.290, 0.322, 0.354, 0.389, 0.427, 0.469, 0.524, 0.622, 0.969);
const float QV[13] = float[13](0.071, 0.210, 0.300, 0.353, 0.397, 0.444, 0.491, 0.539, 0.587, 0.635, 0.686, 0.758, 0.850);
const float QP[13] = float[13](0.0, 0.02, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.98, 1.0);
float quant(float p, int t) {
  float x = clamp(p, 0.0, 1.0); int i = 0;
  for (int k = 1; k < 12; k++) if (x >= QP[k]) i = k;
  float f = (x - QP[i]) / (QP[i + 1] - QP[i]);
  return t == 0 ? mix(QW[i], QW[i + 1], f) : t == 1 ? mix(QR[i], QR[i + 1], f) : mix(QV[i], QV[i + 1], f);
}
// the share of the frame under value n (the inverse of quant on QV): awesome-ai-motion's histogram equalisation
float cdfV(float n) {
  int i = 0;
  for (int k = 1; k < 12; k++) if (n >= QV[k]) i = k;
  return mix(QP[i], QP[i + 1], clamp((n - QV[i]) / (QV[i + 1] - QV[i]), 0.0, 1.0));
}
// awesome-ai-motion's value noise: 4 octaves on lattices of 190, 95, 48 and 16 px (amplitudes 0.6, 0.26, 0.1, 0.04)
float vlat(vec2 px, float g, float s) { vec2 x = px / g, i = floor(x), f = x - i; f = f * f * (3.0 - 2.0 * f); return mix(mix(hash12(i + s), hash12(i + vec2(1, 0) + s), f.x), mix(hash12(i + vec2(0, 1) + s), hash12(i + vec2(1, 1) + s), f.x), f.y); }
float vnoise4(vec2 px) { return 0.6 * vlat(px, 190.0, seed) + 0.26 * vlat(px, 95.0, seed + 17.0) + 0.1 * vlat(px, 48.0, seed + 31.0) + 0.04 * vlat(px, 16.0, seed + 47.0); }
vec3 bright() { return mix(tint, vec3(1.0), 0.55); }
vec3 dark() { return tint * 0.35; }
// the aspect-true offset of q from c (x in frame heights), for the round shapes
vec2 round2(vec2 q, vec2 c) { return (q - c) * vec2(aspect, 1.0); }
float rmax(vec2 c) { return max(max(length(round2(vec2(0, 0), c)), length(round2(vec2(1, 0), c))), max(length(round2(vec2(0, 1), c)), length(round2(vec2(1, 1), c)))); }

vec3 shaderSeam(vec2 Q) {
  if (name == 1) { // flash-through-white (q0.rgb: the flash's colour)
    vec3 fa = mix(A(Q), q0.rgb, ss(0.0, 0.45, p)), fb = mix(B(Q), q0.rgb, 1.0 - ss(0.5, 1.0, p));
    return mix(fa, fb, ss(0.35, 0.65, p));
  }
  if (name == 2) { // chromatic-split
    vec2 c = Q - at; float fs = p * 0.06, ts = (1.0 - p) * 0.06;
    vec3 f = vec3(A(Q + c * fs).r, A(Q).g, A(Q - c * fs).b), t = vec3(B(Q - c * ts).r, B(Q).g, B(Q + c * ts).b);
    return mix(f, t, ss(0.3, 0.7, p));
  }
  if (name == 3) { // sdf-iris: a ring of light out of at
    float d = length(round2(Q, at)), R = p * (rmax(at) + 0.04), fw = 0.003;
    float edge = ss(R + fw, R - fw, d);
    float glow = (exp(-abs(d - R) * 25.0) + 0.5 * exp(-abs(d - R + 0.04) * 20.0) + 0.25 * exp(-abs(d - R + 0.08) * 15.0)) * p * (1.0 - p) * 4.0;
    return mix(A(Q), B(Q), edge) + bright() * glow * 0.6;
  }
  if (name == 4) { // glitch: both pictures torn by lines and blocks, the blocks swapping first
    float it = p * (1.0 - p) * 4.0, ly = floor(Q.y * 60.0) / 60.0;
    float ld = (grand(ly, floor(p * 17.0)) - 0.5) * 0.18 * it;
    float bx = floor(Q.x * 12.0), by = floor(Q.y * 12.0 / aspect), ps = floor(p * 11.0);
    float ba = step(0.83, grand(bx + ps, by + ps)) * it;
    vec2 uv = clamp(Q + vec2(ld + (grand(bx * 2.1, by * 2.1) - 0.5) * 0.35 * ba, (grand(bx * 3.7, by * 3.7) - 0.5) * 0.35 * ba), 0.0, 1.0);
    float sh = it * 0.035;
    // (a block of the frame shows the next picture early, as a datamosh would; past the middle every block has)
    float use = step(mix(0.25, 0.75, grand(bx + 5.0, by + 9.0)), p);
    vec3 c = use > 0.5 ? vec3(B(uv + vec2(sh, 0)).r, B(uv).g, B(uv - vec2(sh, 0)).b) : vec3(A(uv + vec2(sh, 0)).r, A(uv).g, A(uv - vec2(sh, 0)).b);
    c -= fract(Q.y * screen.y * 0.5) >= 0.5 ? 0.05 * it : 0.0;
    c *= 1.0 + (grand(floor(p * 23.0), 0.0) - 0.5) * 0.3 * it;
    float lv = 256.0 - 248.0 * it * 0.5;
    return floor(max(c, 0.0) * lv) / lv;
  }
  if (name == 5) { // light-leak from at (default above the top right corner), the light past white left for the bloom
    float d = length(Q - at), leak = clamp(exp(-d * 1.5) * p * 6.0, 0.0, 1.0);
    vec3 warm = clamp(mix(tint, bright(), d * 0.7), 0.0, 1.0);
    float fl = exp(-abs(Q.y - (at.y + Q.x * 0.3)) * 15.0) * leak * 0.3;
    return mix(A(Q) + warm * leak * 3.0 + bright() * fl, B(Q) + warm * leak * (1.0 - p) * 2.0, ss(0.3, 0.9, p));
  }
  if (name == 6) { // cross-warp-morph
    vec2 dp = vec2(hfbm(Q * 3.0), hfbm(Q * 3.0 + vec2(7.3, 3.7))) - 0.5;
    float n = hfbm(Q * 4.0 + vec2(3.1, 1.7));
    return mix(A(Q + dp * p * 0.5), B(Q - dp * (1.0 - p) * 0.5), ss(0.4, 0.6, n + p * 1.2 - 0.6));
  }
  if (name == 7) { // whip-pan along dir, 10 taps a side
    vec3 f = vec3(0), t = vec3(0); vec2 d = dir / vec2(aspect, 1.0) * min(aspect, 1.0);
    for (int s = 0; s < 10; s++) { float k = float(s) / 10.0; f += A(Q - d * (p * 1.5 + p * 0.08 * k)); t += B(Q + d * ((1.0 - p) * 1.5 + (1.0 - p) * 0.08 * k)); }
    return mix(f / 10.0, t / 10.0, ss(0.42, 0.58, p));
  }
  if (name == 8) { // cinematic-zoom: a push through at, a radial blur split in colour; the next picture still arriving
    vec2 dA = Q - at; float sa = 1.0 + 0.5 * p * p, sb = 1.0, fs = p * 0.08, ts = (1.0 - p) * 0.06;
    vec3 f = vec3(0), t = vec3(0);
    for (int s = 0; s < 12; s++) {
      float k = float(s) / 12.0; vec2 qa = at + dA / sa, qb = at + dA / sb;
      f += vec3(A(qa - dA * fs * 1.06 * k).r, A(qa - dA * fs * k).g, A(qa - dA * fs * 0.94 * k).b);
      t += vec3(B(qb + dA * ts * 1.06 * k).r, B(qb + dA * ts * k).g, B(qb + dA * ts * 0.94 * k).b);
    }
    return mix(f / 12.0, t / 12.0, ss(0.35, 0.65, p));
  }
  if (name == 9) { // gravitational-lens: the outgoing pulled into a horizon at at
    vec2 u = round2(Q, at) / vec2(aspect, 1.0); float d = length(round2(Q, at)), pull = p * 2.0;
    float w = pull * 0.3 / (d + 0.1), sh = pull * 0.02 / (d + 0.2);
    float hz = ss(0.0, 0.3, d / (1.0 - p * 0.85 + 0.001));
    vec3 l = vec3(A(Q - u * (w + sh)).r, A(Q - u * w).g, A(Q - u * (w - sh)).b) * hz;
    return mix(l, B(Q), ss(0.3, 0.9, p));
  }
  if (name == 10) { // ripple-waves out of at
    vec2 u = round2(Q, at); float d = length(u); vec2 dv = normalize(u + 0.001) / vec2(aspect, 1.0);
    float f1 = exp(sin(d * 25.0 - p * 12.0) - 1.0), f2 = exp(sin(d * 50.0 - p * 18.0) - 1.0) * 0.5;
    float t1 = exp(sin(d * 25.0 + p * 12.0) - 1.0), t2 = exp(sin(d * 50.0 + p * 18.0) - 1.0) * 0.5;
    vec3 f = A(Q + dv * (f1 + f2) * p * 0.06) + bright() * f1 * p * 0.15;
    return mix(f, B(Q - dv * (t1 + t2) * (1.0 - p) * 0.06), ss(0.25, 0.75, p));
  }
  if (name == 11) { // swirl-vortex about at, round on any frame
    vec2 u = round2(Q, at); float d = length(u), wp = hfbm(Q * 4.0) * 0.5;
    float fa = p * (1.0 - min(d, 1.0)) * 10.0 + wp * p * 3.0, ta = -(1.0 - p) * (1.0 - min(d, 1.0)) * 10.0 - wp * (1.0 - p) * 3.0;
    vec2 fu = mat2(cos(fa), sin(fa), -sin(fa), cos(fa)) * u, tu = mat2(cos(ta), sin(ta), -sin(ta), cos(ta)) * u;
    return mix(A(at + fu / vec2(aspect, 1.0)), B(at + tu / vec2(aspect, 1.0)), ss(0.3, 0.7, p));
  }
  if (name == 12) { // thermal-distortion: heat rising from the foot
    float yf = ss(1.0, 0.0, Q.y), heat = p * 1.5;
    float s1 = sin(Q.y * 40.0 + hfbm(Q * 6.0) * 8.0) * hfbm(Q * 3.0 + vec2(0.0, p * 2.0));
    float s2 = sin(Q.y * 40.0 + hfbm(Q * 6.0 + 3.0) * 8.0) * hfbm(Q * 3.0 + vec2(3.0, 3.0 + p * 2.0));
    vec3 c = mix(A(Q + vec2(s1 * heat * 0.06 * yf, 0)), B(Q + vec2(s2 * (1.0 - p) * 0.09 * yf, 0)), ss(0.35, 0.65, p));
    return c + bright() * heat * yf * 0.15 * (1.0 - p);
  }
  if (name == 13) { // domain-warp: the outgoing burns away along a warped edge of light
    vec2 q = vec2(hfbm(Q * 3.0), hfbm(Q * 3.0 + vec2(5.2, 1.3)));
    vec2 rr = vec2(hfbm(Q * 3.0 + q * 4.0 + vec2(1.7, 9.2)), hfbm(Q * 3.0 + q * 4.0 + vec2(8.3, 2.8)));
    float n = hfbm(Q * 3.0 + rr * 2.0), th = quant(p, 0);
    vec2 wd = (q - 0.5) * 0.4;
    float e = ss(th - 0.02, th + 0.02, n), ed = abs(n - th), em = ss(0.035, 0.0, ed) * step(p, 0.999);
    return mix(B(Q - wd * (1.0 - p)), A(Q + wd * p), e) + mix(bright(), dark(), ss(0.0, 0.035, ed)) * em * 1.6;
  }
  if (name == 14) { // ridged-burn: the outgoing burns away along ridges, a hot rim and sparks
    float n = hridged(Q * 4.0), th = quant(p, 1);
    float e = ss(th - 0.012, th + 0.012, n), heat = ss(0.035, 0.0, abs(n - th)) * step(p, 0.999);
    vec3 burn = mix(dark(), tint, ss(0.0, 0.25, heat));
    burn = mix(burn, bright(), ss(0.25, 0.5, heat));
    burn = mix(burn, vec3(1.0), ss(0.5, 1.0, heat));
    float sparks = step(0.92, hvn(Q * 80.0)) * heat * 3.0;
    return mix(B(Q), A(Q), e) + min(burn * heat * 3.5 + bright() * sparks, vec3(4.0));
  }
  if (name == 15) { // noise-dissolve (awesome-ai-motion): the outgoing erased where the noise falls under the threshold, a rim in the accent
    float RIM = 0.022, u = cdfV(vnoise4(vUv * screen)), th = -RIM - 0.01 + p * (1.0 + RIM + 0.02), e = u - th;
    float aa = 1.5 / screen.y;
    vec3 rim = mix(tint, A(Q), clamp((e - RIM * 0.6) / (RIM * 0.4), 0.0, 1.0));
    return mix(B(Q), mix(rim, A(Q), ss(RIM - aa, RIM + aa, e)), ss(-aa, aa, e));
  }
  // 16 shader-wipe (awesome-ai-motion): a soft bent edge sweeping along dir, both pictures smeared along it near the edge
  vec2 D = dir, q = vec2(Q.x * aspect, Q.y);
  float c0 = dot(vec2(0, 0), D), c1 = dot(vec2(aspect, 0), D), c2 = dot(vec2(0, 1), D), c3 = dot(vec2(aspect, 1), D);
  float lo = min(min(c0, c1), min(c2, c3)), hi = max(max(c0, c1), max(c2, c3)), s = (dot(q, D) - lo) / (hi - lo);
  float t = dot(q, vec2(-D.y, D.x)), bend = 0.08 * sin(t * 2.2 + 1.3) + 0.03 * sin(t * 6.1 + p * 4.0);
  float x = s - (mix(-0.16, 1.16, p) + bend), m = ss(-0.035, 0.035, x), k = exp(-x * x / 0.012);
  vec2 du = vec2(D.x / aspect, D.y);
  vec3 sa = vec3(0), sb = vec3(0);
  for (int i = 0; i < 28; i++) { float f = float(i) / 27.0; sa += A(Q - du * k * 0.1 + du * k * 0.1 * f); sb += B(Q + du * k * 0.1 - du * k * 0.1 * f); }
  return mix(sb / 28.0, sa / 28.0, m) * (1.0 - 0.18 * k * (1.0 - abs(m * 2.0 - 1.0)));
}

// a cell of the cover's grid at px for a front grown to s: [its growth 0..1 (eased), its centre px, its side px]; its turn by
// distance from at, at random or scanned along dir (q1.z)
vec4 cellOf(vec2 px, float s, float i) {
  float cw = screen.x / max(1.0, q1.y);
  vec2 ci = floor(px / cw), cc = (ci + 0.5) * cw, o = at * screen;
  float span = abs(dir.x) * screen.x + abs(dir.y) * screen.y;
  float delay = q1.z < 0.5 ? length(cc - o) / length(screen) : q1.z < 1.5 ? hash12(ci + seed + i * 13.0) : (dot(cc, dir) - min(min(0.0, dot(vec2(screen.x, 0), dir)), min(dot(vec2(0, screen.y), dir), dot(screen, dir)))) / span;
  float k = clamp((s - clamp(delay, 0.0, 1.0) * 0.6) / 0.4, 0.0, 1.0);
  return vec4(k * k * (3.0 - 2.0 * k), cc, cw);
}

// cover: how much of the pixel a shape grown to s (0 none, 1 the whole frame) covers, antialiased over 1.5 px
// q0: the fronts' growth (up to 4); q1: shape (0 blob, 1 pill, 2 logo, 3 cells, 4 diagonal), cells across, order (0 distance, 1 random, 2 scan), fill (0 colour, 1 tiles)
// q2: the logo's [focus u, focus v, size px, aspect w/h]; at: the origin; dir: the travel
float coverAt(vec2 px, float s, float i) {
  int shape = int(q1.x);
  vec2 o = at * screen;
  float aa = 1.5;
  if (s <= 0.0) return 0.0;
  if (s >= 1.0) return 1.0;
  if (shape == 0) { // a blob: a metaball of the main ball and three satellites, its edge alive with noise
    float far = 0.0;
    for (int k = 0; k < 4; k++) far = max(far, length(vec2(k == 1 || k == 3 ? screen.x : 0.0, k >= 2 ? screen.y : 0.0) - o));
    float R = s * (far * 1.12 + 60.0), d = length(px - o) - R;
    for (int j = 0; j < 3; j++) {
      float an = TAU * hash11(seed + float(j) * 7.13 + i * 3.1), off = R * (0.55 + 0.35 * hash11(seed + float(j) * 3.7));
      d = smin(d, length(px - o - off * vec2(cos(an), sin(an))) - R * 0.5, R * 0.25 + 1.0);
    }
    float an = atan(px.y - o.y, px.x - o.x);
    d += R * 0.06 * hfbm(vec2(cos(an), sin(an)) * 1.6 + seed + i * 5.0 + s * 0.8);
    return ss(aa, -aa, d);
  }
  if (shape == 1 || shape == 4) { // a pill (a capsule as wide as the frame, its round head leading) or a straight diagonal edge, along dir
    vec2 n = vec2(-dir.y, dir.x);
    float a0 = min(min(dot(vec2(0), dir), dot(vec2(screen.x, 0), dir)), min(dot(vec2(0, screen.y), dir), dot(screen, dir)));
    float a1 = max(max(dot(vec2(0), dir), dot(vec2(screen.x, 0), dir)), max(dot(vec2(0, screen.y), dir), dot(screen, dir)));
    float b0 = min(min(dot(vec2(0), n), dot(vec2(screen.x, 0), n)), min(dot(vec2(0, screen.y), n), dot(screen, n)));
    float b1 = max(max(dot(vec2(0), n), dot(vec2(screen.x, 0), n)), max(dot(vec2(0, screen.y), n), dot(screen, n)));
    float along = dot(px, dir), across = dot(px, n);
    if (shape == 4) return ss(aa, -aa, along - mix(a0 - 2.0, a1 + 2.0, s));
    float r = (b1 - b0) * 0.5 + 2.0, mid = (b0 + b1) * 0.5, head = mix(a0 - r, a1 + r, s);
    // (the capsule's body behind its head, its round end leading)
    float d = along < head - r ? abs(across - mid) - r : length(vec2(along - (head - r), across - mid)) - r;
    return ss(aa, -aa, d);
  }
  if (shape == 2) { // the logo, grown about its focus from 15% of its size until its solid part covers the frame
    float sc = exp(mix(log(0.15), log(60.0), s * s));
    vec2 sz = vec2(q2.z * q2.w, q2.z) * sc, uv = (px - o) / sz + q2.xy;
    float al = (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) ? 0.0 : texture(lay, vec2(uv.x, 1.0 - uv.y)).a;
    return max(ss(0.35, 0.65, al), ss(0.96, 1.0, s));
  }
  // cells: a grid of square cells, each growing from its centre in its own turn
  vec4 cl = cellOf(px, s, i);
  vec2 dd = abs(px - cl.yz) - cl.w * 0.5 * cl.x * 1.02;
  return cl.x <= 0.0 ? 0.0 : ss(aa, -aa, max(dd.x, dd.y));
}

vec3 coverSeam(vec2 Q) {
  vec2 px = Q * screen;
  vec3 col = A(Q);
  int n = int(q3.x);
  for (int i = 0; i < 4; i++) {
    if (i > n) break;
    float c = coverAt(px, q0[i], float(i));
    if (c <= 0.0) continue;
    vec3 band = i == n ? B(Q) : i == 0 ? tint : i == 1 ? tint2 : tint3;
    // tiles: the first front's cells each hold the outgoing picture whole, shrunk into the cell: one becomes many
    if (i == 0 && i < n && q1.w > 0.5 && int(q1.x) == 3) {
      // (the cell's square shows the picture's middle square, growing with it)
      vec4 cl = cellOf(px, q0[0], 0.0);
      vec2 uv = (px - cl.yz) / max(cl.w * cl.x * 1.02, 1.0) + 0.5, sq = screen.x < screen.y ? vec2(1.0, screen.x / screen.y) : vec2(screen.y / screen.x, 1.0);
      band = A((uv - 0.5) * sq + 0.5);
    }
    col = mix(col, band, c);
  }
  return col;
}

void main() {
  vec2 Q = vec2(vUv.x, 1.0 - vUv.y);
  vec3 col;
  if (kind == 1) col = shaderSeam(Q);
  else if (kind == 2) col = coverSeam(Q);
  else if (kind == 3) {
    // pass: the object over the picture shown (the outgoing before the swap, this scene after), its soft shadow under it.
    // q0: the object's centre (px), q1.xy its half size (px), q1.z its roll; q0.z 1 after the swap
    vec2 px = Q * screen, c = q0.xy, h = q1.xy;
    vec2 d = mat2(cos(q1.z), -sin(q1.z), sin(q1.z), cos(q1.z)) * (px - c);
    vec2 uv = d / (2.0 * h) + 0.5;
    vec4 L = (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) ? vec4(0) : texture(lay, vec2(uv.x, 1.0 - uv.y));
    float sh = 0.0;
    for (int k = 0; k < 5; k++) { vec2 su = (d - vec2(0.0, h.y * 0.06) + vec2(float(k - 2) * h.x * 0.03, 0.0)) / (2.0 * h) + 0.5; sh += (su.x < 0.0 || su.y < 0.0 || su.x > 1.0 || su.y > 1.0) ? 0.0 : texture(lay, vec2(su.x, 1.0 - su.y)).a; }
    vec3 bg = q0.z > 0.5 ? B(Q) : A(Q);
    bg *= 1.0 - 0.35 * sh / 5.0;
    col = q0.w > 0.5 ? bg * (1.0 - L.a) + L.rgb : mix(bg, L.rgb, L.a);
  } else if (kind == 4) {
    // burn: the picture shown overexposed by e (q0.x), its highlights haloed in the colour, to a white-out in it past q0.y;
    // q0.z the push (scale about at), q0.w 1 after the swap
    float e = q0.x, sc = 1.0 + q0.z;
    vec2 qq = at + (Q - at) / sc;
    vec3 pic = q0.w > 0.5 ? B(qq) : A(qq);
    vec3 halo = vec3(0);
    for (int k = 0; k < 8; k++) { float an = float(k) * TAU / 8.0 + seed; vec2 o = vec2(cos(an), sin(an)) * (6.0 + 30.0 * e) / screen; vec3 s = q0.w > 0.5 ? B(qq + o) : A(qq + o); halo += max(s - 0.6, 0.0); }
    vec3 lit = pic * (1.0 + 7.0 * e * e) + tint * luma(halo / 8.0) * 6.0 * e;
    // the bloom's light source (q1.x its strength, q1.y its radius in heights): a soft blob from at, white at its core and
    // the colour (tint2) at its fringe, so even the white-out keeps a coloured edge (camera-never-stops at 13.4 s)
    float g = q1.x * exp(-3.0 * dot((Q - at) * vec2(aspect, 1.0), (Q - at) * vec2(aspect, 1.0)) / max(q1.y * q1.y, 1e-4));
    vec3 light = mix(tint2, vec3(1.0), ss(0.35, 0.9, g));
    lit = mix(lit, light * 1.4, ss(0.0, 0.8, g)) + light * g;
    col = mix(lit, mix(q1.x > 0.0 ? tint2 : tint, tint, ss(0.0, 0.45, g)) * 1.6, ss(q0.y, 1.0, e));
  } else {
    // morph: one container from rect q0 (x, y, w, h px) to q1, its corner q2.x; A's own pixels inside it fade to the card (tint) by q2.y,
    // this scene mapped into it from q2.z; outside it the outgoing dims by q2.w; its soft shadow under it
    vec2 px = Q * screen, c = q0.xy + q0.zw * 0.5, h = q0.zw * 0.5;
    vec2 dd = abs(px - c) - h + q2.x;
    float sd = length(max(dd, 0.0)) + min(max(dd.x, dd.y), 0.0) - q2.x;
    float inside = ss(1.0, -1.0, sd), shadow = (1.0 - ss(-10.0, 50.0, sd - 18.0)) * 0.4;
    vec3 back = A(Q) * (1.0 - q2.w) * (1.0 - shadow * (1.0 - inside));
    vec3 card = mix(A(Q), tint, q2.y);
    vec3 next = B((px - q0.xy) / max(q0.zw, vec2(1.0)));
    col = mix(back, mix(card, next, q2.z), inside);
  }
  fragColor = vec4(col, 1.0);
}`;

let kernelPass: FSPass | null = null;
let copyPass: FSPass | null = null;
let ownCopy: THREE.WebGLRenderTarget | null = null;
const SHADER_NAMES = ['flash-through-white', 'chromatic-split', 'sdf-iris', 'glitch', 'light-leak', 'cross-warp-morph', 'whip-pan', 'cinematic-zoom', 'gravitational-lens', 'ripple-waves', 'swirl-vortex', 'thermal-distortion', 'domain-warp', 'ridged-burn', 'noise-dissolve', 'shader-wipe'] as const;
/** The pixel seams shader() draws: HyperFrames' 14 and awesome-ai-motion's noise-dissolve and shader-wipe. */
export type ShaderSeam = (typeof SHADER_NAMES)[number];
export const SHADER_SEAMS: readonly ShaderSeam[] = SHADER_NAMES;
/** Where in the overlap each shader seam's swap sits (half the frame changed): an iris covers half its frame by 0.3. */
// (the whip-pan swaps where EASE.whip passes half its travel)
const SHADER_SWAP: Partial<Record<ShaderSeam, number>> = { 'sdf-iris': 0.3, 'gravitational-lens': 0.6, 'whip-pan': WHIP_CUT * Math.cbrt(0.5 / EASE.whip(WHIP_CUT)) };
/** Each shader seam's travel as the motion log says it: radial out of `at`, into it, or none (a dissolve's). */
const SHADER_DIR: Partial<Record<ShaderSeam, string>> = { 'sdf-iris': 'out', 'ripple-waves': 'out', 'chromatic-split': 'out', 'cinematic-zoom': 'in', 'gravitational-lens': 'in', 'swirl-vortex': 'spin', 'thermal-distortion': 'up' };

/** A colour (a palette role, '#RRGGBB' or rgb()) in linear RGB, or the fallback role's when unset. */
const colourOf = (c: string | undefined, d: PaletteKey) => parseColour(c ?? d).lin;
/** Screen px [x, y] (y down) as the kernel's uv. */
const uvOf = (p: P): P => [p[0] / W, p[1] / H];
/** A travel angle (radians, y down) as a unit vector. */
const unit = (an: number): P => [Math.cos(an), Math.sin(an)];

/**
 * Runs the kernel pass over the overlap into `out`, as composite runs the seam pass: this scene's own picture is seamInto's
 * target, or (drawn into `out` itself) a copy of it; logs `seam` with its swap and its travel.
 */
function kernel(r: THREE.WebGLRenderer, f: Frame, out: THREE.WebGLRenderTarget, kind: string, swap: number, dir: P | string, set: (u: Record<string, THREE.IUniform>) => void, extra: Record<string, unknown> = {}) {
  if (!inSeam(f)) return;
  // (the travel in degrees, y down, as the vault's clips measure theirs; the motion log keeps numbers and words only)
  logSeam(f, kind, { dir: typeof dir === 'string' ? dir : Math.round((Math.atan2(dir[1], dir[0]) * 180) / Math.PI), ...extra }, swap);
  let own: THREE.Texture;
  if (heldFor === f && target) { own = target.texture; heldFor = null; }
  else {
    // (this scene drew into out: its picture is copied out first, so the kernel reads it whole)
    copyPass ??= new FSPass('uniform sampler2D src; void main() { fragColor = texture(src, vUv); }', { src: { value: null } });
    ownCopy ??= makeRT();
    copyPass.u.src!.value = out.texture;
    copyPass.render(r, ownCopy);
    own = ownCopy.texture;
  }
  kernelPass ??= new FSPass(KERNEL_FRAG, {
    a: { value: null }, b: { value: null }, lay: { value: null }, kind: { value: 0 }, name: { value: 0 }, p: { value: 0 }, aspect: { value: W / H }, seed: { value: 0 },
    screen: { value: new THREE.Vector2(W, H) }, at: { value: new THREE.Vector2(0.5, 0.5) }, dir: { value: new THREE.Vector2(1, 0) },
    tint: { value: new THREE.Vector3() }, tint2: { value: new THREE.Vector3() }, tint3: { value: new THREE.Vector3() },
    q0: { value: new THREE.Vector4() }, q1: { value: new THREE.Vector4() }, q2: { value: new THREE.Vector4() }, q3: { value: new THREE.Vector4() },
  });
  const u = kernelPass.u;
  u.a!.value = f.under; u.b!.value = own; u.lay!.value = null; u.seed!.value = 0;
  for (const k of ['q0', 'q1', 'q2', 'q3']) v4(u, k).set(0, 0, 0, 0);
  set(u);
  kernelPass.render(r, out);
}

/** shader()'s options: the seam, its ease over the overlap, its accent, its point and its travel. */
export interface ShaderOpts extends SeamEase {
  name: ShaderSeam;
  /** The accent its light, ring, rim or burn is drawn in (default the palette's signal; the flash's colour, default white). */
  tint?: Colour;
  /** The point it opens out of, pulls into or swirls about, screen px (default the frame's centre; light-leak: above the top right corner). */
  at?: P;
  /** whip-pan and shader-wipe: the way the pictures (or the edge) travel, radians, y down (default 0: to the right; shader-wipe -pi/4). */
  angle?: number;
  seed?: number;
}

/**
 * A pixel seam: `name` one of SHADER_SEAMS, a pure function of the frame over the overlap. Lengths: flash, glitch,
 * chromatic-split and whip-pan 0.3-0.5 s; an iris, a zoom, a lens or a swirl 0.5-0.8 s; the warps, burns and dissolves 0.8-1.4 s.
 * A dissolve family (cross-warp-morph, domain-warp, noise-dissolve) is for one subject changing, never two strangers. Logs `seam`
 * kind `shader-<name>` with its swap and travel.
 */
export function shader(r: THREE.WebGLRenderer, f: Frame, out: THREE.WebGLRenderTarget, o: ShaderOpts) {
  const i = SHADER_NAMES.indexOf(o.name);
  if (i < 0) throw new Error(`shader: "${o.name}" is not one of ${SHADER_NAMES.join(', ')}`);
  const whip = o.name === 'whip-pan', wipe = o.name === 'shader-wipe';
  const an = fin(o.angle) ? o.angle! : wipe ? -Math.PI / 4 : 0, d = unit(an);
  const at = o.at ?? (o.name === 'light-leak' ? [1.3 * W, -0.2 * H] : [W / 2, H / 2]);
  const p = (o.ease ?? (whip ? EASE.whip : o.name === 'flash-through-white' || o.name === 'glitch' ? (k: number) => k : EASE.move))(clamp(f.tin));
  kernel(r, f, out, `shader-${o.name}`, SHADER_SWAP[o.name] ?? 0.5, whip || wipe ? d : SHADER_DIR[o.name] ?? 'none', (u) => {
    u.kind!.value = 1; u.name!.value = i + 1; u.p!.value = p; u.seed!.value = o.seed ?? 0;
    (u.at!.value as THREE.Vector2).set(...uvOf(at));
    (u.dir!.value as THREE.Vector2).set(...d);
    v3(u, 'tint').set(...colourOf(o.name === 'flash-through-white' ? undefined : o.tint, o.name === 'light-leak' ? 'ember' : 'signal'));
    if (o.name === 'flash-through-white') v4(u, 'q0').set(...(o.tint ? parseColour(o.tint).lin : [1, 1, 1] as [number, number, number]), 0);
  }, { via: 'shader' });
}

/** cover()'s shapes: a blob, a pill, the brand's logo as a mask, cells, a straight diagonal edge. */
export type CoverShape = 'blob' | 'pill' | 'logo' | 'cells' | 'diagonal';
export interface CoverOpts {
  shape: CoverShape;
  /** The bands that cover, in turn, before this scene uncovers (1-3: a palette role, '#RRGGBB' or rgb(); default the signal). */
  colour?: Colour | Colour[];
  /** Where it grows from, screen px (default: blob, logo and cells the frame's centre; pill and diagonal the edge `angle` leaves). */
  from?: P;
  /** pill, diagonal and a scanned cell grid: the way it travels, radians, y down (default 0: left to right). */
  angle?: number;
  /** cells: across the frame (default 6), in turn by `order`: 'distance' from `from`, 'random', 'scan' along `angle`. */
  cells?: number;
  order?: 'distance' | 'random' | 'scan';
  /** cells: 'tiles' fills the first band's cells with the outgoing picture whole, shrunk into each: one becomes many. */
  fill?: 'colour' | 'tiles';
  /** logo: the brand mark (its alpha the shape: Media, a Layer2D's texture) and the point of it (uv 0..1) that grows to cover: a solid part, never a hole. */
  logo?: { tex: THREE.Texture; w: number; h: number };
  focus?: P;
  seed?: number;
}

/**
 * The cover wipe: the shape grows in its colour until it covers the frame, the pictures swap under it, then
 * it uncovers into this scene the same way, each band a front following the last (Figma's lime then green blob,
 * HyperFrames' staggered blocks). The first front speeds into the swap (in-quad), the last leaves it at speed (out-quad): no dead frame
 * on the cut. 0.5-0.9 s; logs `seam` kind `cover-<shape>` at the swap.
 */
export function cover(r: THREE.WebGLRenderer, f: Frame, out: THREE.WebGLRenderTarget, o: CoverOpts) {
  const shapes: CoverShape[] = ['blob', 'pill', 'logo', 'cells', 'diagonal'];
  const sh = shapes.indexOf(o.shape);
  if (sh < 0) throw new Error(`cover: shape "${o.shape}" is not one of ${shapes.join(', ')}`);
  if (o.shape === 'logo' && !o.logo) { warnOnce('cover logo', 'cover: shape "logo" needs `logo` (the brand mark as a texture): drawn as a blob'); return cover(r, f, out, { ...o, shape: 'blob' }); }
  const bands = (Array.isArray(o.colour) ? o.colour : [o.colour ?? 'signal']).slice(0, 3), n = bands.length;
  const an = fin(o.angle) ? o.angle! : 0, d = unit(an);
  // (pill and diagonal start at the edge they leave: the frame's centre less its reach along the travel)
  const from = o.from ?? (o.shape === 'pill' || o.shape === 'diagonal' ? [W / 2 - (d[0] * W) / 2, H / 2 - (d[1] * H) / 2] as P : [W / 2, H / 2] as P);
  // each front grows over half the overlap, front i from i / 2n: the first covers by the middle, this scene's starts there
  const k = clamp(f.tin), fronts = Array.from({ length: n + 1 }, (_, i) => {
    const x = clamp((k - i / (2 * n)) * 2);
    return i === 0 ? ease.inQuad(x) : i === n ? ease.outQuad(x) : x;
  });
  const order = { distance: 0, random: 1, scan: 2 }[o.order ?? 'distance'] ?? 0;
  kernel(r, f, out, `cover-${o.shape}`, 0.5, o.shape === 'pill' || o.shape === 'diagonal' || order === 2 ? d : order === 1 ? 'none' : 'out', (u) => {
    u.kind!.value = 2; u.seed!.value = o.seed ?? 3;
    v4(u, 'q0').set(fronts[0] ?? 0, fronts[1] ?? 0, fronts[2] ?? 0, fronts[3] ?? 0);
    v4(u, 'q1').set(sh, Math.max(1, Math.round(o.cells ?? 6)), order, o.fill === 'tiles' ? 1 : 0);
    v4(u, 'q3').set(n, 0, 0, 0);
    (u.at!.value as THREE.Vector2).set(...uvOf(from));
    (u.dir!.value as THREE.Vector2).set(...d);
    v3(u, 'tint').set(...parseColour(bands[0]!).lin);
    v3(u, 'tint2').set(...parseColour(bands[1] ?? bands[0]!).lin);
    v3(u, 'tint3').set(...parseColour(bands[2] ?? bands[1] ?? bands[0]!).lin);
    if (o.logo) {
      u.lay!.value = o.logo.tex;
      const [fu, fv] = o.focus ?? [0.5, 0.5];
      v4(u, 'q2').set(fu, fv, 0.3 * Math.min(W, H), o.logo.w / Math.max(1, o.logo.h));
    }
  }, { via: 'cover', bands: n });
}

/** The share of the frame an object covers when its centre is at c: half size h px, rolled `roll`, its alpha `al` (n x n, or null: solid). */
function coveredBy(c: P, h: P, roll: number, al: Uint8Array | null, n: number) {
  let hit = 0, all = 0;
  const cs = Math.cos(roll), sn = Math.sin(roll);
  for (let y = H / 64; y < H; y += H / 32) for (let x = W / 36; x < W; x += W / 18) {
    all++;
    const dx = x - c[0], dy = y - c[1], u = (cs * dx + sn * dy) / (2 * h[0]) + 0.5, v = (-sn * dx + cs * dy) / (2 * h[1]) + 0.5;
    if (u < 0 || v < 0 || u >= 1 || v >= 1) continue;
    if (!al || al[Math.floor(v * n) * n + Math.floor(u * n)]! > 127) hit++;
  }
  return hit / all;
}
/** An object's alpha as n x n bytes, read off its picture (null when its texture holds no readable image: taken as solid). */
const alphas = new WeakMap<THREE.Texture, Uint8Array | null>();
function alphaOf(tex: THREE.Texture, n = 64): Uint8Array | null {
  if (alphas.has(tex)) return alphas.get(tex)!;
  let al: Uint8Array | null = null;
  const img = tex.image as CanvasImageSource | undefined;
  try {
    if (img && typeof document !== 'undefined') {
      const c = document.createElement('canvas'); c.width = n; c.height = n;
      const x = c.getContext('2d')!; x.drawImage(img, 0, 0, n, n);
      const d = x.getImageData(0, 0, n, n).data;
      al = new Uint8Array(n * n).map((_, i) => d[i * 4 + 3]!);
    }
  } catch { al = null; }
  alphas.set(tex, al);
  return al;
}

/** pass()'s options: the object, its path and size. */
export interface PassOpts extends SeamEase {
  /** The object that crosses the lens: a cut-out (Media), a card, a ribbon render ({tex, w, h}; its alpha its shape, straight unless `premult`). */
  layer: { tex: THREE.Texture; w: number; h: number };
  premult?: boolean;
  /** Its centre's path, screen px [from, to] (default across the frame along `angle`, from beyond one edge to beyond the other). */
  path?: [P, P];
  /** Its height over the frame's (default 1.6: big enough to cover it as it passes the lens). */
  scale?: number;
  /** The way it travels, radians, y down (default 0: left to right), and its roll (radians). */
  angle?: number;
  roll?: number;
}

/**
 * The object pass: any texture sweeps across the lens on EASE.burst and hides the cut, the pictures swapping
 * where it covers the frame most (100% when it can: measured from its alpha along its path, once). Pluto's ribbon, the
 * silent film's walker, a card thrown past the camera. 0.35-0.6 s; logs `seam` kind 'pass' at the swap.
 */
export function pass(r: THREE.WebGLRenderer, f: Frame, out: THREE.WebGLRenderTarget, o: PassOpts) {
  const s = o.scale ?? 1.6, hh = (H * s) / 2, h: P = [(hh * o.layer.w) / Math.max(1, o.layer.h), hh];
  const d = unit(fin(o.angle) ? o.angle! : 0), roll = o.roll ?? 0;
  const reach = Math.abs(d[0]) * (W / 2 + h[0]) + Math.abs(d[1]) * (H / 2 + h[1]);
  const path = o.path ?? [[W / 2 - d[0] * reach, H / 2 - d[1] * reach], [W / 2 + d[0] * reach, H / 2 + d[1] * reach]] as [P, P];
  const ez = o.ease ?? EASE.burst, at = (k: number): P => { const e = ez(clamp(k)); return [lerp(path[0][0], path[1][0], e), lerp(path[0][1], path[1][1], e)]; };
  // the swap: the first moment of the most cover along the path (64 steps of the overlap)
  const al = alphaOf(o.layer.tex);
  let best = 0, swap = 0.5;
  for (let i = 0; i <= 64; i++) { const c = coveredBy(at(i / 64), h, roll, al, 64); if (c > best + 1e-6) { best = c; swap = i / 64; } }
  if (best < 0.98) warnOnce(`pass ${o.layer.w}x${o.layer.h}`, `pass: the object covers at most ${Math.round(best * 100)}% of the frame on its path: the swap at ${swap.toFixed(2)} of the overlap shows (scale it up or bring its path through the middle)`);
  const c = at(clamp(f.tin));
  kernel(r, f, out, 'pass', swap, d, (u) => {
    u.kind!.value = 3; u.lay!.value = o.layer.tex;
    v4(u, 'q0').set(c[0], c[1], f.tin >= swap ? 1 : 0, o.premult ? 1 : 0);
    v4(u, 'q1').set(h[0], h[1], roll, 0);
  }, { via: 'pass', cover: Math.round(best * 100) / 100 });
}

let burnLines: LineBatch | null = null;
let burnFlare: Flare | null = null;
export interface BurnOpts {
  /** 'bloom' the frame overexposes to a white-out and decays on this scene; 'streaks' a light-speed burst out of `at`; 'flare' a lens flare rising to the white-out. */
  kind: 'bloom' | 'streaks' | 'flare';
  /** The light's colour: a bloom's fringe round its white core (default the signal), the streaks' and a flare's (default the signal); the brand's colour for its own burn. */
  colour?: Colour;
  /** The light's source, screen px (default the frame's centre). */
  at?: P;
  seed?: number;
}

/**
 * The burn: exposure and halation ramp over the outgoing's last frames to a white-out in the light's colour,
 * the pictures swap inside it, and it decays on this scene; 'streaks' fly radial light-speed streaks out of `at` (the
 * light kit's stars at warp, onto the glow pass so the post streaks and glows them) under a flare core, the outgoing
 * pushing in; 'flare' a lens flare swelling to the white-out. Its light runs past display white for the post's bloom.
 * camera-never-stops' bloom is 0.5 s; Pulse It's burst 0.45 s. Logs `seam` kind `burn-<kind>` at the swap.
 */
export function burn(r: THREE.WebGLRenderer, f: Frame, out: THREE.WebGLRenderTarget, o: BurnOpts) {
  const k = clamp(f.tin), after = k >= 0.5;
  // the light: in on in-cubic to its peak at the swap, decaying out-quad on this scene (faster than it came)
  const e = after ? 1 - ease.outQuad((k - 0.5) / 0.5) : ease.inCubic(k / 0.5);
  const at = o.at ?? [W / 2, H / 2], col = o.kind === 'bloom' ? colourOf(undefined, 'bone') : colourOf(o.colour, 'signal');
  const white = o.kind === 'bloom' ? 0.55 : o.kind === 'flare' ? 0.7 : 0.75;
  // (the outgoing pushes in on the source as the streaks fly; this scene settles out of a small push)
  const push = o.kind === 'streaks' ? (after ? 0.06 * e : 0.22 * ease.inCubic(k / 0.5)) : o.kind === 'flare' ? 0.04 * e : 0;
  kernel(r, f, out, `burn-${o.kind}`, 0.5, o.kind === 'streaks' ? 'out' : 'none', (u) => {
    u.kind!.value = 4; u.seed!.value = o.seed ?? 0.4;
    v4(u, 'q0').set(e, white, push, after ? 1 : 0);
    // (the bloom's source grows from a spot to past the frame by the swap, and recedes into it as it decays)
    const rise = after ? e : ease.inQuad(k / 0.5);
    v4(u, 'q1').set(o.kind === 'bloom' ? (after ? e : ease.inQuad(k / 0.5)) : 0, 0.15 + 1.2 * rise, 0, 0);
    (u.at!.value as THREE.Vector2).set(...uvOf(at));
    v3(u, 'tint').set(...col);
    v3(u, 'tint2').set(...colourOf(o.kind === 'bloom' ? o.colour : undefined, 'signal'));
  }, { via: 'burn' });
  if (!inSeam(f) || o.kind === 'bloom') return;
  const tint = (o.colour ?? 'signal') as Colour;
  if (o.kind === 'streaks') {
    burnLines ??= new LineBatch(1400);
    burnLines.clear();
    stars(burnLines, f.t, { at, n: 1300, speed: 0.15 + 1.6 * e, warp: e, tint, seed: o.seed ?? 5 });
    burnLines.render(r, out);
    emitInto(r, (g) => burnLines!.render(r, g));
  }
  burnFlare ??= new Flare();
  burnFlare.render(r, out, { at, t: f.t, tint, amt: (o.kind === 'flare' ? 3 : 1.6) * e, emit: 0.5 });
}

/** morph()'s options: the element in the outgoing that becomes this scene's frame. */
export interface MorphOpts extends SeamEase {
  /** The element's rect in the outgoing picture, screen px (a toggle, a card, a button). */
  from: Rect;
  /** A rect it passes through on the way (the card it becomes), screen px; none: straight to the full frame. */
  via?: Rect;
  /** The corner radius at each of from, via and the full frame, px (default a pill's, 36, 0). */
  radius?: [number, number?, number?];
  /** The card's colour while it holds neither picture (default the bone). */
  card?: Colour;
}

/**
 * The container morph (cinetic 4.2 and ui-container-morph, MIT): one element of the outgoing (a toggle, a card)
 * changes shape into what it becomes, through `via` to the whole frame, on EASE.burst; its own pixels fade to the card,
 * this scene arrives inside it as it lands on `via` (else as it opens), mapped into the container (a FLIP of this
 * scene's picture), the outgoing dimming round it under its shadow. 0.8-1.3 s with `via`, 0.6-0.9 without. Logs `seam` kind 'morph'.
 */
export function morph(r: THREE.WebGLRenderer, f: Frame, out: THREE.WebGLRenderTarget, o: MorphOpts) {
  const k = clamp(f.tin), ez = o.ease ?? EASE.burst, full: Rect = [0, 0, W, H];
  const legs: Rect[] = o.via ? [o.from, o.via, full] : [o.from, full];
  const rs = [o.radius?.[0] ?? Math.min(o.from[2], o.from[3]) / 2, ...(o.via ? [o.radius?.[1] ?? 36] : []), o.radius?.[o.via ? 2 : 1] ?? 0];
  const n = legs.length - 1, i = Math.min(n - 1, Math.floor(k * n)), x = ez(clamp(k * n - i));
  const a = legs[i]!, b = legs[i + 1]!, rect: Rect = [lerp(a[0], b[0], x), lerp(a[1], b[1], x), lerp(a[2], b[2], x), lerp(a[3], b[3], x)];
  const rad = Math.min(lerp(rs[i]!, rs[i + 1]!, x), rect[2] / 2, rect[3] / 2);
  kernel(r, f, out, 'morph', n > 1 ? 0.38 : 0.33, 'out', (u) => {
    u.kind!.value = 5;
    v4(u, 'q0').set(...rect);
    // (A's own pixels go to the card in the first fifth; this scene fills the card as it lands, before it opens to the frame)
    v4(u, 'q2').set(rad, smooth(0, 0.2, k), smooth(n > 1 ? 0.3 : 0.25, n > 1 ? 0.45 : 0.42, k), 0.55 * k);
    v3(u, 'tint').set(...colourOf(o.card as string | undefined, 'bone'));
  }, { via: 'morph' });
}

/**
 * A hard swap inside the overlap at share `at` (default the middle), logged as a seam of `kind`: the join a scene carries
 * with its own drawing over both pictures (a word scrambling out and in on one spot, a mark held), the pictures cutting under it.
 */
export function swapCut(r: THREE.WebGLRenderer, f: Frame, out: THREE.WebGLRenderTarget, o: { at?: number; kind: string; dir?: number | string }) {
  const at = clamp(o.at ?? 0.5);
  // (on whole film frames: every shutter sub-frame of one frame shows the same side, so the swap stays a cut, not a
  // one-frame dissolve)
  const swapT = f.tin > 0 ? f.t + (at - f.tin) * (f.lt / f.tin) : Infinity;
  composite(r, f, out, o.kind, (u) => {
    u.kind!.value = 10;
    v4(u, 'p0').set(frameIdx(f.t) < frameIdx(swapT) ? 0 : 1, 0, 0, 0);
  }, { dir: o.dir ?? 'none' }, at);
}
