// Real material in the film's own graphic language: a photo, page capture or footage frame redrawn
// as engraved line art (P(doom)'s hatch/engrave, the idiom of its bureau form and banknote), its
// light turned into line weight. The real thing stays recognisable; the frame looks drawn, not
// pasted, so a clip off the web can sit inside a coded plate without breaking it.
//
//   engraveMedia(r, out, clip.at(f.lt), { density: 9, angle: -0.5, reveal: Lyrics.wordProgress(w, f.t) })
//   engraveMedia(r, out, page, { ink: 'dark', accent: [80, 730, 1430, 70], rect: [60, 420, 960, 700], fit: 'contain' })
import * as THREE from 'three';
import { FSPass, W, H, GROUND as GROUND_STATE } from './gl';
import { place, markDrawn, GRADE_GLSL, type Media, type View } from './media';

export interface EngraveOpts extends View {
  /** Lines per 100 logical px (6 = bold, 12 = fine). */
  density?: number;
  /** Line direction in radians. */
  angle?: number;
  /** 'light': bone lines on ink (the dark plates); 'dark': ink lines on bone (paper plates). */
  ink?: 'light' | 'dark';
  /** 0..1 of the engraving drawn, as a wipe across the line direction (draw it on with the voice). */
  reveal?: number;
  /** A source region [x, y, w, h] (px) engraved in the accent (the line that matters, a face). */
  accent?: [number, number, number, number];
  /** How much of the real colour shows under the lines (0 = pure line art, 0.3 = tinted print). */
  color?: number;
  /** Shadows-to-highlights contrast of the tone before it becomes line weight. */
  gamma?: number;
  /**
   * P(doom)'s scratchboard (its shoggoth's engraving; 0 = off, the default): lines whose width is the light (bone on
   * ink; the dark on bone paper), bent by `relief` line periods over the picture's broad light as a banknote's bend
   * over a face, a hand-cut wobble in them, a second family only in the brightest light (the deepest shadow on
   * paper), the picture's edges cut as ink contours, band-limited so they never beat into moire.
   */
  relief?: number;
  /**
   * 0..1: an engraved medallion round the subject: the lines fade out toward the rect's edges and the plate ends
   * in the oval inscribed in the rect (outside it what is under shows: a ground engraved first, as P(doom)'s plates).
   */
  vignette?: number;
  /**
   * With `relief`: the picture's depth map (near white, as the lift gate writes beside a photo: <name>.depth.png),
   * the surface its lines are bent over and lit on; without one, the picture's broad light stands for it.
   */
  depth?: Media;
  /**
   * With `depth`: the subject's mask over the picture (1 on what stands up out of the floor and the sky, linear
   * filtered: a coarse grid is fine), so what lies behind it falls to the plate; without one, what stands out of the
   * depth round it.
   */
  mask?: THREE.Texture;
  /** The picture's mean linear luminance under `mask` (or over the part shown), so the subject is exposed for itself. */
  maskLuma?: number;
  /** A drawing or a printed page: read sharp, its lines kept straight, so its own fine marks survive as the picture. */
  sharp?: boolean;
  /** With `relief`: where the light comes from, radians on the screen (y up; default 2.2, the upper left). */
  light?: number;
}

const FRAG = /* glsl */ `
uniform sampler2D tex, depthTex, maskTex;
uniform vec4 rect, accent;
uniform vec2 center, span, srcSize, screen;
uniform float density, angle, reveal, colorMix, opacity, lightInk, hasAccent, gamma, relief, vig, hasDepth, lightA, hasMask, subAvg, sharpen;
uniform float exposure, contrast, lift, saturation, tintAmt;
uniform vec3 tint;
${GRADE_GLSL}
float erfA(float x) { float a = abs(x), t = 1.0 + (0.278393 + (0.230389 + 0.078108 * a * a) * a) * a; t *= t; return sign(x) * (1.0 - 1.0 / (t * t)); }
// lines of half-width hw at integer u through a Gaussian of sd sig (P(doom)'s ilya lineG): no moire at any scale
float lineG(float u, float hw, float sig) {
  float d = fract(u + 0.5) - 0.5, k = 0.7071068 / max(sig, 1e-5);
  float c = erfA((d + hw) * k) - erfA((d - hw) * k) + erfA((d - 1.0 + hw) * k) - erfA((d - 1.0 - hw) * k) + erfA((d + 1.0 + hw) * k) - erfA((d + 1.0 - hw) * k);
  return mix(0.5 * c, 2.0 * hw, smoothstep(0.18, 0.3, sig));
}
float lumAt(vec2 uv, float lod, float avg) { vec4 t = textureLod(tex, uv, lod); return clamp(luma(gradeCol(toLinear(t.rgb / max(t.a, 1e-4)), exposure, contrast, lift, saturation, tint, tintAmt)) * 0.3 / max(avg, 0.01), 0.0, 1.0); }
// the surface the lines are cut over: the depth map (near high) with the picture's broad light as its finer relief
// (shape from shading); without a depth map, the broad light alone
float heightAt(vec2 uv, float lod, float avg) { return hasDepth > 0.5 ? textureLod(depthTex, uv, lod).r * 1.6 + lumAt(uv, lod + 1.5, avg) * 0.5 : lumAt(uv, lod + 1.5, avg); }
void main() {
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * screen;            // logical px, y down
  vec2 q = (px - rect.xy) / rect.zw;
  vec2 s = center + (q - 0.5) * span;
  vec2 uv = vec2(s.x / srcSize.x, 1.0 - s.y / srcSize.y);
  // outside the rect or the source: a mask (no discard before the derivatives hatch() takes)
  float inRect = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
  // (the source's own edge, a few screen px soft: a medallion wider than its picture shows bare plate past it, never a
  // smear of the picture's last pixels)
  vec2 eu = 3.0 * span / rect.zw / srcSize;
  float inSrc = smoothstep(0.0, eu.x, uv.x) * smoothstep(0.0, eu.x, 1.0 - uv.x) * smoothstep(0.0, eu.y, uv.y) * smoothstep(0.0, eu.y, 1.0 - uv.y);
  // (a medallion ends in its oval, its edge one screen px soft, its plate bare where the picture runs out)
  float rr = length((q - 0.5) * 2.0);
  float inside = vig > 0.0 ? inRect * (1.0 - smoothstep(1.0 - 2.0 / min(rect.z, rect.w), 1.0, rr)) : inRect * step(0.5, inSrc);
  uv = clamp(uv, 0.0, 1.0);
  // a slightly soft read of the source keeps the lines from crawling on fine detail; softer still
  // when the source is shown smaller than its pixels (a 4K clip on a 1080 frame)
  float lod = mix(1.2, 0.35, sharpen) + max(0.0, log2(span.x / (rect.z * PX_SCALE)));
  vec4 src = textureLod(tex, uv, lod);
  float sa = src.a;
  vec3 c = gradeCol(toLinear(src.rgb / max(sa, 1e-4)), exposure, contrast, lift, saturation, tint, tintAmt);
  // auto-exposure: the smallest mip is the frame's average (Media from loadImage/Footage is
  // mipmapped); any clip, bright lab or dark aisle, lands around mid-tone so the line weight
  // carries the picture instead of flooding it
  vec4 a4 = textureLod(tex, vec2(0.5), 12.0);
  float avg = luma(gradeCol(toLinear(a4.rgb / max(a4.a, 1e-4)), exposure, contrast, lift, saturation, tint, tintAmt));
  // (a masked subject is exposed for itself, a little brighter than the frame's mean: a black crank on a white
  // studio sweep is drawn in its own lines, never a black hole in the plate)
  if (subAvg > 0.0) avg = subAvg * 0.75;
  float l = pow(clamp(luma(c) * 0.3 / max(avg, 0.01), 0.0, 1.0), gamma);
  // (scratchboard: the local detail lifted, so a soft clip still reads part by part; a flat dark ground stays the plate's black)
  // (with a depth map the form comes from the surface, so the picture's own tone is read a little softer and its
  // detail lifted less: a spotted coat or a carved face stays a tone the lines carry, never noise cut as blobs)
  if (relief > 0.0) {
    if (hasDepth > 0.5) l = mix(l, pow(lumAt(uv, lod + 1.0, avg), gamma), 0.6);
    float lm = lumAt(uv, lod + 3.5, avg); l = clamp(lm + (l - lm) * (hasDepth > 0.5 ? 1.3 : 1.9), 0.0, 1.0);
  }
  float tone = lightInk > 0.5 ? l : 1.0 - l;
  float cov;
  if (relief > 0.0) {
    // the plate fading to its ground toward the rect's edges
    float fade = 1.0 - vig * smoothstep(hasMask > 0.5 ? 0.8 : 0.68, 0.99, rr);
    // (with a subject mask: how much of the subject is here (0 past the picture's edge), and a wider read of it that
    // takes in the band its outline is cut on)
    // (a picture's own edges fade into the ground: a whole picture given as its own mask is never a hard rectangle)
    vec2 ed1 = min(uv, 1.0 - uv);
    float mk = texture(maskTex, uv).r * smoothstep(0.0, 0.07, min(ed1.x, ed1.y)), sub = hasMask > 0.5 ? smoothstep(0.25, 0.75, mk) * inSrc : 1.0, subW = hasMask > 0.5 ? smoothstep(0.03, 0.45, mk) * inSrc : 1.0;
    vec2 r = rot2(angle) * FRAG_PX * (density / 100.0), r2 = rot2(angle + 1.1) * FRAG_PX * (density / 100.0) * 0.875;
    // the surface's normal (P(doom)'s scaleShade: lines bent over the form, lit from one side, a lit lip where it
    // turns toward the light), from the height 4 screen px either way (uv's y runs up the screen)
    float hl = lod + 2.5, hc = heightAt(uv, hl, avg);
    // (never closer than one texel of the coarse read the height comes from: a difference inside one texel of a soft
    // mip is flat and steps at its edge, shading a small clip in square facets)
    // (and the slope read per 4 screen px still, so the light is as strong at any step)
    vec2 eh0 = 4.0 * span / rect.zw, ehT = max(eh0, vec2(exp2(hl + 1.5))), eh = ehT / srcSize;
    vec2 hg = vec2(heightAt(uv + vec2(eh.x, 0.0), hl, avg) - heightAt(uv - vec2(eh.x, 0.0), hl, avg), heightAt(uv + vec2(0.0, eh.y), hl, avg) - heightAt(uv - vec2(0.0, eh.y), hl, avg));
    hg *= eh0 / ehT;
    vec3 nrm = normalize(vec3(-hg * 14.0, 1.0)), L = normalize(vec3(cos(lightA), sin(lightA), 0.55));
    float lam = sat(dot(nrm, L)), shade = smoothstep(0.25, 0.95, lam);
    // the light on the surface lifts the picture's own tone where the surface turns to it and drops it where it turns
    // away (a lit flank bright, its far side dark); a flat page or screen keeps its own tone
    float level = smoothstep(0.25, 0.95, L.z);
    float lt = smoothstep(0.08, 0.92, clamp(l + (hasDepth > 0.5 ? 1.1 : 0.7) * (shade - level), 0.0, 1.0));
    // (with depth: what stands out of the surface round it is drawn full, what lies behind falls toward the plate's
    // own ground, so the subject is the lit thing on the plate as P(doom)'s creature is)
    // (a subject mask, when the caller read one off the depth map, says what stands up out of the floor and the sky;
    // else what stands out of the depth round it)
    float near = hasMask > 0.5 ? mix(0.22, 1.0, smoothstep(0.25, 0.75, texture(maskTex, uv).r)) : hasDepth > 0.5 ? mix(0.3, 1.0, smoothstep(-0.03, 0.05, textureLod(depthTex, uv, hl).r - textureLod(depthTex, uv, hl + 4.0).r)) : 1.0;
    lt = lightInk > 0.5 ? lt * near : mix(1.0, lt, near);
    // (round a masked subject the medallion is the engraver's ground: one even field of fine straight lines, never the
    // picture's own background, so no photo's rectangle shows inside the oval)
    if (hasMask > 0.5) lt = mix(lightInk > 0.5 ? 0.17 : 0.83, lt, sub);
    tone = lightInk > 0.5 ? lt : 1.0 - lt;
    // the lines bent over the surface, many periods across its depth as the shoggoth's contours, with a hand-cut wobble
    // (over a depth map a few periods only, read soft: bent many times over a bumpy surface the lines melt into
    // contour bands; a drawing's lines stay straight, its own marks are the picture)
    float u = r.y + relief * (hasDepth > 0.5 ? 1.7 * heightAt(uv, hl + 1.0, avg) : 3.2 * hc) * sub * (1.0 - sharpen), v = r.x * 0.8;
    u += 0.22 * sin(v * 0.21 + u * 0.013) + 0.08 * sin(v * 0.9 + 1.7);
    float w = pow(tone * fade, 1.25) * 0.74;
    float la = lineG(u, 0.5 * w, 0.5 * max(fwidth(u), 1e-4));
    float lb = lineG(r2.y, 0.5 * sat(tone * fade * 1.6 - 0.95) * 0.7 * (1.0 - 0.8 * hasDepth), 0.5 * max(fwidth(r2.y), 1e-4));
    cov = max(la, lb);
    // the picture's edges (a Sobel of a soft read, 1.5 screen px apart) cut as ink contours
    // (with depth, only the strong ones on the subject: its surface's every speck cut as a contour reads as noise)
    vec2 e = 1.5 * span / rect.zw / srcSize;
    float el = lod + hasDepth * 0.8;
    vec2 g = vec2(lumAt(uv + vec2(e.x, 0.0), el, avg) - lumAt(uv - vec2(e.x, 0.0), el, avg), lumAt(uv + vec2(0.0, e.y), el, avg) - lumAt(uv - vec2(0.0, e.y), el, avg));
    float edge = (hasDepth > 0.5 ? smoothstep(0.2, 0.5, length(g)) * smoothstep(0.4, 0.9, near) : smoothstep(0.1, 0.35, length(g))) * fade * sub;
    cov = lightInk > 0.5 ? cov * (1.0 - 0.9 * edge) : max(cov, 0.85 * edge);
    // the lit lip: a steep turn of the surface that faces the light, cut clean in the light line colour
    float lip = smoothstep(0.06, 0.2, length(hg)) * sat(dot(normalize(-hg + 1e-5), L.xy) * 1.6) * fade;
    lip *= hasDepth > 0.5 ? 0.55 * smoothstep(0.4, 0.9, near) * sub : 0.95;
    cov = lightInk > 0.5 ? max(cov, lip) : cov * (1.0 - 0.9 * lip / 0.95);
    // (with depth: the subject's silhouette, where it stands off what is behind it, cut as one clean line, so the
    // thing reads by its outline before its lines are read)
    if (hasDepth > 0.5) {
      vec2 ed = 2.0 * span / rect.zw / srcSize;
      float dg = length(vec2(textureLod(depthTex, uv + vec2(ed.x, 0.0), lod).r - textureLod(depthTex, uv - vec2(ed.x, 0.0), lod).r, textureLod(depthTex, uv + vec2(0.0, ed.y), lod).r - textureLod(depthTex, uv - vec2(0.0, ed.y), lod).r));
      float sil = smoothstep(0.04, 0.12, dg) * fade * subW;
      cov = lightInk > 0.5 ? max(cov, sil) : max(cov, sil * 0.95);
    }
    // (a drawing's own marks, read sharp, cut in full over its faint hatch: its lines and its lettering are the picture)
    if (sharpen > 0.5) cov = max(cov * 0.45, smoothstep(0.5, 0.2, pow(clamp(luma(c) / max(avg * 3.0, 0.02), 0.0, 1.0), 1.0)) * fade);
  } else cov = engrave(FRAG_PX / 100.0, tone, density, angle);
  // the wipe runs across the lines (along their normal, in screen px), from nothing at reveal 0 to
  // all of it at reveal 1, so the lines are drawn one after another
  vec2 pc = px - rect.xy - 0.5 * rect.zw;
  vec2 n = vec2(sin(angle), cos(angle));
  float ext = 0.5 * (abs(n.x) * rect.z + abs(n.y) * rect.w);
  float along = dot(pc, n) / (2.0 * ext) + 0.5;
  // (scratchboard: the uncut plate already shows its picture faintly, a ghost the burin cuts over)
  cov *= mix(relief > 0.0 ? 0.2 : 0.0, 1.0, 1.0 - smoothstep(reveal * 1.04 - 0.04, reveal * 1.04, along));
  // (scratchboard: the lines at the burin's front white-hot as they are cut)
  float hotF = relief > 0.0 && reveal < 1.0 ? (1.0 - smoothstep(0.0, 0.035, reveal * 1.04 - along)) * smoothstep(-0.05, 0.0, reveal * 1.04 - along) : 0.0;
  // (and the groove the burin is cutting, a hot hairline right at its front, so a still mid-cut shows where it is)
  float groove = relief > 0.0 && reveal > 0.0 && reveal < 1.0 ? exp(-pow((reveal * 1.04 - 0.02 - along) * 2.0 * ext / 2.5, 2.0)) : 0.0;
  // (with a subject mask, only on the subject: a band across the bare ground reads as a stray rule)
  bool inAccent = hasAccent > 0.5 && s.x >= accent.x && s.x <= accent.x + accent.z && s.y >= accent.y && s.y <= accent.y + accent.w && (hasMask < 0.5 || texture(maskTex, uv).r * inSrc > 0.5);
  vec3 paper = lightInk > 0.5 ? C_INK : C_BONE;
  vec3 line = inAccent ? C_SIGNAL * 1.15 : (lightInk > 0.5 ? C_BONE : C_INK);
  line = mix(line, C_EMBER * 1.8, hotF);
  // (past the picture's edge a medallion is bare plate)
  // (a whole picture in a medallion fades into the plate at its own edges, never a hard photo rectangle)
  vec2 ed2 = min(uv, 1.0 - uv);
  cov *= hasMask > 0.5 ? 1.0 : vig > 0.0 ? inSrc * smoothstep(0.0, 0.07, min(ed2.x, ed2.y)) : inSrc;
  vec3 col = mix(paper, line, cov);
  col = mix(col, c, colorMix * (1.0 - cov * 0.6));
  col += C_EMBER * 2.2 * groove * inSrc;
  // the source's own transparency is kept (a cut-out post engraves as itself, not as a slab)
  float a = opacity * mix(1.0, sa, inSrc) * inside;
  fragColor = vec4(col * a, a);
}`;

let pass: FSPass | null = null;

/** Draws `m` as engraved line art into `out` (over what is there, inside the view's rect). Returns its placement. */
export function engraveMedia(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, m: Media, o: EngraveOpts = {}) {
  const p = place(m, o);
  markDrawn(m);
  if (!pass) {
    pass = new FSPass(FRAG, {
      tex: { value: null }, depthTex: { value: null }, maskTex: { value: null }, hasMask: { value: 0 }, subAvg: { value: 0 }, sharpen: { value: 0 }, hasDepth: { value: 0 }, lightA: { value: 2.2 }, rect: { value: new THREE.Vector4() }, accent: { value: new THREE.Vector4() }, center: { value: new THREE.Vector2() }, span: { value: new THREE.Vector2() },
      srcSize: { value: new THREE.Vector2() }, screen: { value: new THREE.Vector2(W, H) }, density: { value: 9 }, angle: { value: 0 }, reveal: { value: 1 }, colorMix: { value: 0 },
      opacity: { value: 1 }, lightInk: { value: 1 }, hasAccent: { value: 0 }, gamma: { value: 1 }, relief: { value: 0 }, vig: { value: 0 },
      exposure: { value: 1 }, contrast: { value: 1 }, lift: { value: 0 }, saturation: { value: 1 }, tint: { value: new THREE.Vector3(1, 1, 1) }, tintAmt: { value: 0 },
    }, { blending: THREE.CustomBlending, transparent: true });
    const mt = pass.mat;
    mt.blendEquation = THREE.AddEquation;
    mt.blendSrc = THREE.OneFactor; mt.blendDst = THREE.OneMinusSrcAlphaFactor;
    mt.blendSrcAlpha = THREE.OneFactor; mt.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  }
  const u = pass.u, g = o.grade ?? {};
  u.tex!.value = m.tex;
  (u.rect!.value as THREE.Vector4).set(...p.rect);
  (u.center!.value as THREE.Vector2).set(...p.center);
  (u.span!.value as THREE.Vector2).set(...p.span);
  (u.srcSize!.value as THREE.Vector2).set(m.w, m.h);
  u.density!.value = o.density ?? 9;
  u.angle!.value = o.angle ?? -0.45;
  u.reveal!.value = o.reveal ?? 1;
  u.colorMix!.value = o.color ?? 0;
  u.opacity!.value = o.opacity ?? 1;
  u.lightInk!.value = (o.ink ?? 'light') === 'light' ? 1 : 0;
  u.gamma!.value = o.gamma ?? 1;
  u.relief!.value = o.relief ?? 0;
  u.vig!.value = o.vignette ?? 0;
  u.depthTex!.value = o.depth?.tex ?? m.tex;
  u.hasDepth!.value = o.depth ? 1 : 0;
  u.maskTex!.value = o.mask ?? m.tex;
  u.hasMask!.value = o.mask ? 1 : 0;
  u.subAvg!.value = o.maskLuma ?? 0;
  u.sharpen!.value = o.sharp ? 1 : 0;
  u.lightA!.value = o.light ?? 2.2;
  u.hasAccent!.value = o.accent ? 1 : 0;
  if (o.accent) (u.accent!.value as THREE.Vector4).set(...o.accent);
  u.exposure!.value = g.exposure ?? 1; u.contrast!.value = g.contrast ?? 1; u.lift!.value = g.lift ?? 0; u.saturation!.value = g.sat ?? 1;
  (u.tint!.value as THREE.Vector3).set(...(g.tint ?? [1, 1, 1])); u.tintAmt!.value = g.tintAmt ?? 0;
  pass.render(renderer, out);
  return p;
}

// ---------------------------------------------------------------- the engraved ground
//
// P(doom)'s scratchboard ground, ported from pdoom-video's app/src/scenes/ascent-eye.ts (its basilisk plate's head
// scales: `voro` and `scaleShade`; MIT, Copyright (c) 2026 Giacomo Magnanini, github.com/mexicat/pdoom-video): a field
// of irregular plates, each a low dome cut in cross-contour lines bent by its dome, lit from one side, a sharp lit lip on
// the edge facing the light, the seams between them left black. The kit's own ground behind a plate: under a picture
// it takes the picture's broad light (each plate as bright as the picture where it lies), so it belongs to that plate
// and is never a pasted photo where the kit's ground should be.

export interface GroundOpts extends View {
  /** 'light': bone lines on ink (default); 'dark': ink lines on bone. */
  ink?: 'light' | 'dark';
  /** A plate's size in px (default 150). */
  cell?: number;
  /** Lines per 100 px (default 12). */
  density?: number;
  /** The light's direction in radians, screen y up (default 2.2: from the upper left). */
  light?: number;
  /** 0..1: how much the picture's broad light sets each plate's brightness (default 0.6; 0 without a picture). */
  follow?: number;
  /** 0..1 of it cut, as engraveMedia's reveal. */
  reveal?: number;
  /** A drift of the field (px), so it moves under a held plate. */
  drift?: [number, number];
}

const GROUND = /* glsl */ `
uniform sampler2D tex;
uniform vec4 rect;
uniform vec2 center, span, srcSize, screen, drift;
uniform float cell, density, lightA, follow, reveal, opacity, lightInk, hasTex;
vec3 LDIR() { return normalize(vec3(cos(lightA), sin(lightA), 0.38)); }
vec4 voro(vec2 x) {
  vec2 n = floor(x), f = fract(x);
  vec2 mg = vec2(0.0), mr = vec2(0.0); float md = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 o = 0.15 + 0.7 * hash22(n + g);
    vec2 r = g + o - f; float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  }
  md = 8.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 g = mg + vec2(float(i), float(j));
    vec2 o = 0.15 + 0.7 * hash22(n + g);
    vec2 r = g + o - f;
    if (dot(mr - r, mr - r) > 1e-5) md = min(md, dot(0.5 * (mr + r), normalize(r - mr)));
  }
  return vec4(-mr, md, hash12(n + mg));
}
float scaleShade(vec4 cell, float lines, float roundness, vec2 wq, float bright) {
  vec2 h = cell.xy; float ed = cell.z; float rnd = cell.w;
  float rr = length(h) / 0.62;
  float dome = min(smoothstep(0.0, roundness, ed), sqrt(sat(1.0 - rr * rr)) * 0.6 + 0.4);
  vec2 dirOut = normalize(h + 1e-4);
  float slope = (1.0 - smoothstep(0.0, roundness, ed)) * 1.8 + rr * 0.9 + 0.1;
  vec3 n = normalize(vec3(dirOut * slope, 1.0));
  float lam = sat(dot(n, LDIR()));
  float light = smoothstep(0.3, 0.95, lam) * (0.6 + 0.6 * rnd) * bright;
  float u = dot(wq, vec2(0.62, 0.78)) * lines + dome * 0.9 + rnd * 0.3;
  float c = hatch(u, sat(light * 0.9));
  float lip = smoothstep(0.035, 0.012, ed) * smoothstep(0.0, 0.01, ed) * sat(dot(dirOut, LDIR().xy) * 1.5);
  c = max(c, lip * light * 1.4);
  return c * smoothstep(0.0, 0.012, ed);
}
void main() {
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * screen;
  vec2 g = (vec2(px.x, screen.y - px.y) + drift) / cell;
  vec4 cl = voro(g);
  // the plate's brightness: the picture's broad light at the plate's centre (screen px, y down)
  float bright = 1.0;
  if (hasTex > 0.5) {
    vec2 cpx = (g - cl.xy) * cell - drift;
    cpx = vec2(cpx.x, screen.y - cpx.y);
    vec2 q = (cpx - rect.xy) / rect.zw, s = center + (q - 0.5) * span, uv = clamp(vec2(s.x / srcSize.x, 1.0 - s.y / srcSize.y), 0.0, 1.0);
    vec4 t = textureLod(tex, uv, 5.0), a4 = textureLod(tex, vec2(0.5), 12.0);
    float l = luma(toLinear(t.rgb / max(t.a, 1e-4))), avg = max(luma(toLinear(a4.rgb / max(a4.a, 1e-4))), 0.01);
    bright = mix(1.0, clamp(l * 0.55 / avg, 0.15, 1.6), follow);
  }
  float cov = scaleShade(cl, density * cell / 100.0, 0.45, g, bright);
  // the wipe across the frame, as the plate's
  float along = dot(px / screen - 0.5, normalize(vec2(1.0, 0.6))) * 0.85 + 0.5;
  cov *= mix(0.25, 1.0, 1.0 - smoothstep(reveal * 1.04 - 0.04, reveal * 1.04, along));
  vec3 paper = lightInk > 0.5 ? C_INK : C_BONE, line = lightInk > 0.5 ? C_BONE * 0.8 : C_INK;
  fragColor = vec4(mix(paper, line, cov * opacity), 1.0);
}`;

let ground: FSPass | null = null;

/** Draws the engraved ground over the whole frame (opaque), lit by `media`'s broad light when given (placed by the view). */
export function engraveGround(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, media: Media | null, o: GroundOpts = {}) {
  if (GROUND_STATE.none) return; // (a layer over other pictures: no sheet under it, gl.ts GROUND)
  ground ??= new FSPass(GROUND, {
    tex: { value: null }, rect: { value: new THREE.Vector4() }, center: { value: new THREE.Vector2() }, span: { value: new THREE.Vector2() }, srcSize: { value: new THREE.Vector2(1, 1) },
    screen: { value: new THREE.Vector2(W, H) }, drift: { value: new THREE.Vector2() }, cell: { value: 150 }, density: { value: 12 }, lightA: { value: 2.2 }, follow: { value: 0.6 },
    reveal: { value: 1 }, opacity: { value: 1 }, lightInk: { value: 1 }, hasTex: { value: 0 },
  });
  const u = ground.u;
  if (media) {
    const p = place(media, o);
    u.tex!.value = media.tex;
    (u.rect!.value as THREE.Vector4).set(...p.rect);
    (u.center!.value as THREE.Vector2).set(...p.center);
    (u.span!.value as THREE.Vector2).set(...p.span);
    (u.srcSize!.value as THREE.Vector2).set(media.w, media.h);
  }
  u.hasTex!.value = media ? 1 : 0;
  u.cell!.value = o.cell ?? 150;
  u.density!.value = o.density ?? 12;
  u.lightA!.value = o.light ?? 2.2;
  u.follow!.value = media ? (o.follow ?? 0.6) : 0;
  u.reveal!.value = o.reveal ?? 1;
  u.opacity!.value = o.opacity ?? 1;
  u.lightInk!.value = (o.ink ?? 'light') === 'light' ? 1 : 0;
  (u.drift!.value as THREE.Vector2).set(...(o.drift ?? [0, 0]));
  ground.render(renderer, out);
}
