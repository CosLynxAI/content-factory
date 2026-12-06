// EXAMPLE (a starting point, not a look): LIGHT AS THE PICTURE (graphics/light.ts, the light kit; graphics/grounds.ts's
// mesh, horizon and texture grounds; graphics/lightField.ts; the glow pass). Every light here emits: it is drawn past
// 1.0 and into the glow pass, so the post gives it a white-hot core, a saturated halo and, asked for, a streak.
//   ground 'horizon'  a glow floor and its lit grid; a starfield cruising toward the horizon jumps to light speed on its
//                     word (stars stretched to streaks, a flare flashing at the vanishing point)
//   ground 'mesh'     the brand's live mesh gradient; an orb with orbit rings, a light sweeping the line under it
//   ground 'lit'      a lit gradient from a light behind the key word (LightField); shafts of its light (GodRays) cut by
//                     the word's letters, a light sweep and a lens streak (cel.ts lensStreak) on the word
//   ground 'texture'  a real scanned plaster wall (a CC0 set: albedo and normal) under a raking light; a neon word on it
//                     flickering on, its light (Layer2D emission) landing on the wall in its own hue
// with: a flare on a real light in footage, riding it: `flare.render(r, out, {at: toScreen(clip.at(ct), view,
//   followAt(tag, ct)), t})`; a shine across the brand's logo or any drawing: `new Sweep().render(r, out, {t, t0, mask:
//   layer.texture})`; rays through a logo, a window or a footage frame: `GodRays.render(r, src, out, {at})`; anything
//   glowing: `emitInto(r, (g) => ...)` or a `Layer2D` made with `{emission: k}` (a screen, a neon word); an orb on a
//   cel stage or a map place (`Orb.render(r, out, {at, radius, t})`); the warp as the cut: `burn` (seams.ts) flies the
//   `stars` through the swap; tints any palette role (the channel's accent).
// options: stars {n (900), seed, at (the vanishing point), speed, warp 0..1, tint, size (a near star's px)}; Flare {at,
//   t, tint, amt, rays, seed, emit}; GodRays {at, tint, amt, density, floor, emit}; Orb {at, radius, t, tint, rings,
//   tilt, spin, amt, emit}; Sweep {t, t0, dur, rect, mask, angle, width, tint, amt, emit}.
// params: { ground: 'horizon' | 'mesh' | 'lit' | 'texture' (required: none is drawn by default), title?: string, line?: string,
//   word?: string (the jump, the sweep or the neon coming on; default 1.6 s in), role?: palette role or CSS (the light's
//   hue, default 'signal'), albedo?: 'media/<file>', normal?: 'media/<file>' (the texture ground's set) }
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D, emissionOf } from '../engine/gl';
import { LineBatch } from '../engine/lines';
import { loadImage, type Media } from '../engine/media';
import { F, font } from '../engine/type';
import { Ground, LightField, litRamp, stars, Flare, GodRays, Orb, Sweep, emitInto, lensStreak, colorScript } from '../engine/graphics';
import { HEX, css, light, parseColour } from '../engine/palette';
import { SAFE } from '../engine/spoken';
import { clamp, ease, hash, frameIdx } from '../engine/util';
import { W, H } from '../format';

type Kind = 'horizon' | 'mesh' | 'lit' | 'texture';

export default class ExampleLight extends Scene {
  private P = this.ctx.params;
  private kind = ((g: unknown) => { if (!['horizon', 'mesh', 'lit', 'texture'].includes(String(g))) throw new Error(`example-light: params.ground must be one of horizon, mesh, lit, texture, got ${JSON.stringify(g)?.slice(0, 40)}: a light ground is chosen for the subject, never a default`); return g as Kind; })(this.P.ground);
  private role = String(this.P.role ?? 'signal');
  private at = this.said(this.P.word) ?? this.ctx.start + 1.6;
  private ground = new Ground(this.kind === 'lit' ? { kind: 'black' } : this.kind === 'texture' ? { kind: 'texture', colour: '#4A433C', step: 560 }
    : this.kind === 'mesh' ? { kind: 'mesh', colours: [HEX.ink, light(this.role, 0.05), this.role, light(this.role, 0.5), HEX.ink2], speed: 0.25 } : { kind: 'horizon', glow: this.role, speed: 0.4 });
  private type = new Layer2D();
  private lightLayer = new Layer2D(W, H, 1);
  private lb = new LineBatch(1000);
  private flare = new Flare();
  private rays = new GodRays();
  private orb = new Orb();
  private sweep = new Sweep();
  private field = this.kind === 'lit' ? new LightField({ source: { kind: 'point', at: [W * 0.5, H * 0.43], size: 30 }, ramp: litRamp(this.role), reach: H * 0.6, spill: 0.6 }) : null;
  private set: { albedo: Media; normal: Media } | null = null;

  override async init() {
    if (this.kind === 'texture' && !!this.P.albedo !== !!this.P.normal) console.warn(`example-light: the wall's ${this.P.albedo ? 'albedo is' : 'normal is'} given without its ${this.P.albedo ? 'normal' : 'albedo'}: a lone map is dropped, the plain wall is drawn`);
    if (this.kind === 'texture' && this.P.albedo && this.P.normal) this.set = { albedo: await loadImage(String(this.P.albedo)), normal: await loadImage(String(this.P.normal)) };
  }

  /** `text` at `size`, shrunk to stand inside the frame's 40 px margins (a long title would run off the edge at a fixed size). */
  private fit(text: string, family: string, size: number, track = 0) {
    const c = this.type.ctx;
    c.font = font(family, size); c.letterSpacing = `${track}px`;
    const w = c.measureText(text).width;
    c.letterSpacing = '0px';
    return w > W - 80 ? (size * (W - 80)) / w : size;
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, t = f.t, k = t - this.at;
    const title = String(this.P.title ?? (this.kind === 'horizon' ? 'Jump' : this.kind === 'mesh' ? 'Always on' : this.kind === 'lit' ? 'LIGHT' : 'OPEN'));
    if (this.kind === 'horizon') {
      // the cruise, then the jump: the stars' speed and their streaks rise together over 0.8 s
      const j = ease.inCubic(clamp(k / 0.8));
      this.ground.render(r, out, { t });
      this.lb.clear();
      stars(this.lb, t + j * 1.6, this.opts('stars', { at: [W / 2, H * 0.6], speed: 0.12 + 1.1 * j, warp: j, tint: light(this.role, 0.6), seed: 3 }));
      this.lb.render(r, out);
      emitInto(r, (g) => this.lb.render(r, g));
      this.flare.render(r, out, { at: [W / 2, H * 0.6], t, tint: this.role, amt: 0.35 + 1.4 * Math.exp(-Math.max(0, k) * 3) * (k > 0 ? 1 : 0) });
      this.words(f, out, title, null, H * 0.27);
      return { streak: 0.7 };
    }
    if (this.kind === 'mesh') {
      this.ground.render(r, out, { t });
      this.orb.render(r, out, { at: [W / 2, H * 0.38], radius: Math.min(W, H) * 0.17, t, tint: light(this.role, 0.2) });
      this.words(f, out, title, String(this.P.line ?? 'The light stays in'), H * 0.7, Math.min(220, H * 0.14));
      this.sweep.render(r, out, { t, t0: this.at, dur: 1.1, mask: this.type.texture, width: 110, tint: light(this.role, 0.5) });
      return;
    }
    if (this.kind === 'lit') {
      const fld = this.field!;
      this.ground.render(r, out, { t, ...fld.groundLight() });
      fld.render(r, out, { t });
      // the light layer: the source's glow, the word standing in it black (the shafts break round its letters)
      const tl = this.lightLayer.at(f), size = this.fit(title, F.grotesk(62, 900), 300, TRACK), y = H * 0.45;
      if (this.lightLayer.stale(tl)) {
        const c = this.lightLayer.ctx;
        this.lightLayer.clear('#000');
        // (the light stands just behind the word: its letters cut the shafts that radiate past them)
        const g = c.createRadialGradient(W * 0.5, H * 0.43, 0, W * 0.5, H * 0.43, H * 0.2);
        g.addColorStop(0, '#fff'); g.addColorStop(0.6, '#bbb'); g.addColorStop(1, '#000');
        c.fillStyle = g; c.fillRect(0, 0, W, H);
        c.font = font(F.grotesk(62, 900), size); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#000'; c.letterSpacing = `${TRACK}px`;
        c.fillText(title, W / 2, y);
        this.lightLayer.upload();
      }
      this.rays.render(r, this.lightLayer.texture, out, { at: [W * 0.5, H * 0.43], tint: light(this.role, 0.4), amt: 1.4, density: 0.9, floor: 0.1 });
      this.words(f, out, title, String(this.P.line ?? 'falls where it is let in'), y, size, fld);
      this.sweep.render(r, out, { t, t0: this.at, dur: 0.9, mask: this.type.texture, width: 90, tint: light(this.role, 0.6) });
      return { streak: 0.4 };
    }
    // texture: the wall lit low from the sign, the sign's light spilling on it in its own hue once it is on
    const on = this.neonOn(t), tint = parseColour(this.role).lin;
    this.ground.render(r, out, { t, light: [W * 0.5, H * 0.42, H * 0.6], lightTint: tint.map((v) => v * 0.2 * on) as [number, number, number], texture: this.set });
    this.neon(f, out, title, on);
    return { streak: 0.12 };
  }

  /** The neon's state at t: off before its word, then a flicker over 0.5 s (hashed by frame: seek-safe), then on. */
  private neonOn(t: number) {
    const k = t - this.at;
    if (k < 0) return 0.04;
    if (k > 0.5) return 1;
    return hash(frameIdx(t), 5) < 0.35 ? 0.15 : 1;
  }

  /** The neon word: a pale tube in the frame and its saturated light in the glow pass (the layer's glow canvas). */
  private neon(f: Frame, out: THREE.WebGLRenderTarget, word: string, on: number) {
    const L = this.type, tl = L.at(f);
    if (L.stale([tl, on])) {
      const c = L.ctx, size = this.fit(word, F.script(), 260);
      L.clear();
      c.font = font(F.script(), size); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineCap = 'round';
      // the tube (the script's own stroke, one line a letter): its glass pale when off, near white when lit
      c.fillStyle = css(parseColour(light(this.role, 0.35 + 0.5 * on)).lin, 0.35 + 0.65 * on); c.fillText(word, W / 2, H * 0.42);
      // its light: the same stroke a little wider in the saturated hue, into the glow pass only
      const g = emissionOf(c);
      if (g && on > 0.1) {
        const hue = css(parseColour(this.role).lin);
        g.globalAlpha = on; g.font = c.font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
        g.fillStyle = hue; g.strokeStyle = hue; g.lineWidth = 5; g.fillText(word, W / 2, H * 0.42); g.strokeText(word, W / 2, H * 0.42);
      }
      L.upload();
    }
    this.ctx.comp.draw(this.ctx.renderer, L.texture, out);
  }

  /** The key word and its line, on the type layer (its alpha is the sweep's mask); on a lit field, its own ramp's tone. */
  private words(f: Frame, out: THREE.WebGLRenderTarget, title: string, line: string | null, y: number, size = 220, fld: LightField | null = null) {
    const L = this.type, tl = L.at(f);
    // (the word's own box on the field: its tone from what is behind the letters, not the safe area's corners)
    const lineSize = line ? this.fit(line, F.sans(100, 600), 64) : 64;
    size = this.fit(title, F.grotesk(62, 900), size, this.kind === 'lit' ? TRACK : 0);
    L.ctx.font = font(F.grotesk(62, 900), size); L.ctx.letterSpacing = `${this.kind === 'lit' ? TRACK : 0}px`;
    const half = Math.min(L.ctx.measureText(title).width / 2, (SAFE.right - SAFE.left) / 2);
    const tone = fld?.check ? fld.typeOn([W / 2 - half, y - size * 0.35, W / 2 + half, y + size * 0.35]).color : HEX.bone;
    if (L.stale([tl, tone])) {
      const c = L.ctx;
      L.clear();
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = font(F.grotesk(62, 900), size); c.fillStyle = tone; c.letterSpacing = `${this.kind === 'lit' ? TRACK : 0}px`; c.fillText(title, W / 2, y); c.letterSpacing = '0px';
      if (line) { c.font = font(F.sans(100, 600), lineSize); c.fillText(line, W / 2, y + size * 0.5 + 56); }
      if (this.kind === 'lit') lensStreak(c, SCRIPT, [W / 2, y - size * 0.18], tl, this.at, { len: 980, role: 'accent', width: 5, life: 0.7 });
      L.upload();
    }
    this.ctx.comp.draw(this.ctx.renderer, L.texture, out);
  }

  override dispose() { this.type.release(); this.lightLayer.release(); this.lb.dispose(); this.flare.dispose(); this.rays.dispose(); this.orb.dispose(); this.sweep.dispose(); this.ground.dispose(); this.field?.dispose(); }
}

/** The lit word's tracking (px): the gaps its letters leave are where the shafts come through. */
const TRACK = 34;

/** The channel's palette as a cel colour script (lensStreak draws in its roles). */
const SCRIPT = colorScript('channel', { sky: HEX.ink2, ink: HEX.ink, moon: HEX.bone, accent: HEX.signal, practical: light('signal', 0.8), line: HEX.bone });
