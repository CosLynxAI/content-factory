// EXAMPLE (a starting point, not a look): TYPE CRAFT (graphics/typecraft.ts): a beat's hero words set INTO its picture
// and lit by it, one technique an entry, in this film's TYPE roles: the hero in the key face, a small line in the label
// face, a feeling word in the tag face (an italic serif or a script, when the cast has one). The fill is lit (a ramp of
// one tone, its light high in the letters, a soft halo of its tint, a soft dark drop): the tone is read off the picture's
// own light (situationColour) unless `tone` names one, so the type belongs to the shot it stands in. The hero rises
// through its own mask with the shutter's streak, a 6% settle past its mark and back and a flare of its halo as it lands.
// Never on an empty ground: a beat gives it its own photo or footage frame; with none it draws on `ground` ('none': a
// transparent layer over another kit). No decode, no bounce, nothing slanted.
// also: every move draws on a plain canvas, so on any Layer2D: a word on a tracked wall or screen (drawOnPlane at
//   trackAt), riding a followed point (translate to followAt), on a plane in a Stage, under a Cam2D push; a word drawn
//   black with a '#0f0' rim as into({shape})'s mask (the next beat opening through its letters; `wordOpening(path, box)`
//   gives its at and from: the deepest point of the glyphs, cut card word-window); `numberSteps(value)` and
//   `stepTimes(steps, t0)` (numberReveal's steps and their times, for a sound or another kit to land on them); `litOf(tone)`
//   and `typeRamp(tone)` (lit type's fill for any kit's words); `decodeText` only for a word really decoded (a password,
//   a model's output)
// options: maskReveal: `family`, `size`, `color`, `tracking`, `align`, `stagger`, `dur` (each glyph's rise), `travel`
//   (ems it rises), `dir` ('up' or 'down'), `shutter` (s of motion blur, 0 none), `sheen` (off; true or { at (s after
//   the move starts, 1.5), dur, color }: a light sweeping the settled word once, for a word that is lit), `outAt` (it
//   leaves through the same mask), `lit` (a ramp, a halo, a drop, a shade), `settle` (6% past the mark and back);
//   decodeText: `size`, `per` (the starts' spread a glyph), `flicker` (how long each scrambles), `pool` (the scramble's
//   own glyphs), `seed`, `next` (the glyph about to settle lit), `dim` (the module's: no technique calls it).
// params: { technique: 'behind' (the hero standing BEHIND the picture's subject: the lift gate's .cut.png beside the
//   image drawn over the type; set at the size and height where the subject crosses letters but erases none, each
//   keeping 60% of itself clear) | 'reveal' (the hero over the picture)
//   | 'window' (the frame covered in a flat near-black ground, the word as large as the frame allows cut out of it:
//   the picture shows only through the letters, the word set over its richest band, the ground's shadow falling into
//   them, a light italic line under it, then the camera dives through a letter)
//   | 'lockup' (a small line over one key word landing lit, the accent in italic under it in the picture's own light)
//   | 'number' (a plate of the tone covers the figure's slot, the figure steps on twos, a near miss, the landing with
//   its weight) | 'axis' (a word whose variable axis acts it out: line squeezed wide to condensed, key thinned from
//   black to light, set in the picture's calmest band, a soft dark ground behind it when even that is busy; only when
//   the axis is the word's meaning), image?: 'media/<photo>' (the picture the type is
//   set into: every technique; behind also its .cut.png), focus?: [x, y] (the photo's px at the frame's centre),
//   line?: string (the hero; '|' splits it in two lines), key?: string (lockup's key word, axis's second word),
//   kicker?: string (the small line over the hero), accent?: string (behind, reveal, window, lockup: a feeling word
//   under the hero in the tag face), value?: number, prefix?: string, unit?: string (number needs value and kicker, lockup line
//   and key), tone?: palette role or CSS (the light the type is lit in; default the picture's own, else 'signal'),
//   y?: number (where the hero sits, a share of the frame's height; its default by technique; axis's the calmest band, window's the richest), ground?: 'none' | a Ground kind (no image; for an --alpha element give image null and ground 'none'),
//   at?: number (s into the entry the move starts, default 0.3) } Every word sits inside SAFE, above the caption band.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D, W, H } from '../engine/gl';
import { loadImage, drawMedia, mediaCanvas, toScreen, type Media, type View } from '../engine/media';
import { SAFE, READ_FOOT } from '../engine/spoken';
import { isNum } from '../engine/graphics/params';
import { TYPE, measure } from '../engine/type';
import { rgba, mix, shade } from '../engine/palette';
import { clamp, lerp } from '../engine/util';
import { K } from '../format';
import { Ground, maskReveal, axisText, typeWindow, numberReveal, glowLockup, situationColour, litOf, type Lit, type GroundKind } from '../engine/graphics';

/** A pixel's brightness, 0..1. */
const luma = (d: Uint8ClampedArray, i: number) => (0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!) / 255;

const TECHNIQUES = ['behind', 'reveal', 'window', 'lockup', 'number', 'axis'];
/** Where each technique's hero sits by default, a share of the height: behind high, where a subject's narrow top crosses it. */
const Y: Record<string, number> = { behind: 0.14, reveal: 0.36, window: 0.42, lockup: 0.36, number: 0.36, axis: 0.4 };

export default class ExampleTypecraft extends Scene {
  private P = this.ctx.params;
  private tech = String(this.P.technique ?? 'behind');
  private photo: Media | null = null;
  private cut: Media | null = null;
  private ground = new Ground({ kind: (this.P.ground as GroundKind) ?? 'plain', colour: this.P.colour });
  private layer = new Layer2D();
  private at = this.ctx.start + Number(this.P.at ?? 0.3);
  private tone = String(this.P.tone ?? 'signal');
  private lit: Lit = litOf(this.tone);
  /** The small line's own lit: one flat near-white and the drop, so it reads on any picture. */
  private small: Lit = { ramp: ['#F5F5F2', '#F5F5F2'], drop: rgba('ink', 0.7) };

  override async init() {
    if (!TECHNIQUES.includes(this.tech)) throw new Error(`example-typecraft: technique ${this.tech} is not one of ${TECHNIQUES.join(', ')}`);
    if (this.tech === 'number' && (!isNum(this.P.value) || !this.P.kicker)) throw new Error('example-typecraft: technique number needs value (the figure) and kicker (what it counts): an omitted one is not a placeholder');
    if (this.tech === 'lockup' && (!this.P.line || !this.P.key)) throw new Error('example-typecraft: technique lockup needs line and key: an omitted one is not a placeholder');
    const img = this.P.image ? String(this.P.image) : null;
    if (this.tech === 'behind' && !img) throw new Error('example-typecraft: technique behind needs image (the photo whose subject stands in front of the type, its .cut.png beside it)');
    if (!img) return;
    this.photo = await loadImage(img, { canvas: true });
    if (this.tech === 'behind') this.cut = await loadImage(img.replace(/\.[^./]+$/, '.cut.png'), { canvas: true });
    // the type's light, read off the picture: its own light (a tone the call names wins), and over a
    // bright region the halo turns to a shade so the fill holds
    const cv = mediaCanvas(this.photo);
    const own = situationColour(cv, this.src(this.photo, [0, 0, W, H])), region = situationColour(cv, this.src(this.photo, [SAFE.left, H * 0.18, SAFE.right, H * 0.62]));
    // (lifted a third toward white, its hue kept: a raw lamp's hue at full chroma reads as neon, lifted it reads as metal)
    if (!this.P.tone && own.light) this.tone = mix(own.light, '#FFFFFF', 0.3);
    // (over a picture a wide soft shade under the letters holds them on it; over a bright region the halo is that shade too)
    this.lit = { ...litOf(this.tone), shade: rgba('ink', 0.42) };
    if (region.type !== '#F5F5F2') this.lit.glow = rgba('ink', 0.5);
    this.small.shade = rgba('ink', 0.5);
  }

  /** The photo full frame, creeping in 4% over the entry. */
  private view(t: number): View {
    const p = clamp((t - this.ctx.start) / Math.max(1, this.ctx.end - this.ctx.start));
    return { zoom: lerp(1, 1.04, p), focus: this.P.focus as [number, number] | undefined, grade: { contrast: 1.04 } };
  }

  /** A screen box [x0, y0, x1, y1] as the picture's own px [x, y, w, h] (the entry's first framing), clamped to it. */
  private src(m: Media, [sx0, sy0, sx1, sy1]: number[]): [number, number, number, number] {
    const v = this.view(this.ctx.start), a = toScreen(m, v, [0, 0]), b = toScreen(m, v, [m.w, m.h]);
    const px = (x: number, y: number) => [clamp(((x - a[0]) / (b[0] - a[0])) * m.w, 0, m.w - 1), clamp(((y - a[1]) / (b[1] - a[1])) * m.h, 0, m.h - 1)];
    const [x0, y0] = px(sx0!, sy0!), [x1, y1] = px(sx1!, sy1!);
    return [Math.floor(x0!), Math.floor(y0!), Math.max(1, Math.ceil(x1! - x0!)), Math.max(1, Math.ceil(y1! - y0!))];
  }

  /** The picture's pixels under a screen box, a channel read per pixel by `read` (0..1), as their mean and spread. */
  private stats(m: Media, box: number[], read: (d: Uint8ClampedArray, i: number) => number) {
    const [x, y, w, h] = this.src(m, box), d = mediaCanvas(m).getContext('2d')!.getImageData(x, y, w, h).data;
    let n = 0, s = 0, s2 = 0;
    const cols = [0, 0, 0, 0, 0], cn = [0, 0, 0, 0, 0];
    for (let i = 0; i < d.length; i += 4 * 3) { const v = read(d, i), k = Math.min(4, Math.floor((((i / 4) % w) / w) * 5)); n++; s += v; s2 += v * v; cols[k]! += v; cn[k]!++; }
    const mean = s / Math.max(1, n);
    // (`least`: the dimmest fifth of the box across, so a band lit only in its middle loses to one lit across)
    return { mean, spread: Math.sqrt(Math.max(0, s2 / Math.max(1, n) - mean * mean)), least: Math.min(...cols.map((v, k) => v / Math.max(1, cn[k]!))) };
  }

  /**
   * Behind: the hero's size and lift where the subject (its .cut.png) erases no letter. Each letter's box keeps more
   * than 60% of itself clear of the subject (a head may cross an S, as the gold's does; a tower never swallows an N):
   * the first of a few sizes and lifts that does, else the one that clears the most. Read once, off the first framing.
   */
  private placed?: { share: number; dy: number };
  private place(lines: string[]) {
    if (this.placed) return this.placed;
    const cut = this.cut;
    const tries = [0.96, 0.86, 0.76].flatMap((share) => [0, -0.04, 0.04, -0.08, 0.08, 0.12].map((dy) => ({ share, dy })));
    let best = tries[0]!, bestCover = Infinity;
    for (const tr of cut ? tries : []) {
      const { size, y } = this.block(lines, tr), cover = Math.max(...lines.flatMap((l, j) => {
        const base = y + j * size * 0.9;
        return Array.from(l).map((ch, k) => {
          const x0 = SAFE.left + measure(l.slice(0, k), TYPE.key, size), x1 = x0 + measure(ch, TYPE.key, size);
          return ch.trim() ? this.stats(cut!, [x0, base - size * 0.72, x1, base], (d, i) => d[i + 3]! / 255).mean : 0;
        });
      }));
      if (cover < bestCover) { best = tr; bestCover = cover; }
      if (cover <= 0.4) break;
    }
    return (this.placed = best);
  }

  /** Behind and reveal: the hero's size and first baseline, its foot (the accent's included) above the caption band. */
  private block(lines: string[], { share, dy }: { share: number; dy: number }) {
    const P = this.P, size = this.fit(lines, TYPE.key, share, 520 * K);
    const foot = (lines.length - 1) * size * 0.9 + (P.accent ? size * 0.5 + Math.max(64 * K, size * 0.36) * 0.35 : size * 0.12);
    return { size, y: Math.min(H * (Number(P.y ?? Y[this.tech]) + dy) + size * 0.7, READ_FOOT - foot) };
  }

  /** The small line's lit over the picture under `box`: near-white with a dark drop, or over a bright sky ink with a light one. */
  private smallOn(box: number[]): Lit {
    if (!this.photo || this.stats(this.photo, box, luma).mean < 0.55) return this.small;
    return { ramp: [rgba('ink', 1), rgba('ink', 1)], drop: rgba('bone', 0.35), shade: rgba('bone', 0.3) };
  }

  /**
   * The band of the picture a technique's words read best in, read once off the first framing: the height `y` names
   * (a share of the frame's), else the best of a few by `score` (higher wins) over the band [y - up, y + down].
   */
  private bands: Record<string, { y: number; st: { mean: number; spread: number; least: number } }> = {};
  private band(key: string, y0: number, up: number, down: number, score: (st: { mean: number; spread: number; least: number }) => number) {
    const m = this.photo!, at = (y: number) => ({ y, st: this.stats(m, [SAFE.left, y - up, SAFE.right, y + down], luma) });
    const ys = this.P.y !== undefined ? [y0] : [0.16, 0.24, 0.32, 0.4, 0.48, 0.56, 0.64].map((f) => H * f).filter((y) => y + down < READ_FOOT);
    return (this.bands[key] ??= ys.map(at).reduce((b, c) => (score(c.st) > score(b.st) ? c : b), at(ys[0] ?? y0)));
  }

  /** The size each of `lines` fills `share` of the safe width at in `family`, no larger than `most` nor than the lines' stack fits 55% of the height at. */
  private fit(lines: string[], family: string, share: number, most: number) {
    const wide = SAFE.right - SAFE.left;
    return Math.min(most, (H * 0.55) / (lines.length * 0.9), ...lines.map((l) => (wide * share * 100) / Math.max(1, measure(l, family, 100))));
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, P = this.P, t = this.layer.at(f), at = this.at, v = this.view(f.t), lit = this.lit, small = this.small;
    if (this.photo) drawMedia(r, out, this.photo, v);
    else this.ground.render(r, out, { t: f.t });
    const left = SAFE.left, outAt = this.ctx.end - 0.5, y0 = H * Number(P.y ?? Y[this.tech]);
    if (this.layer.stale(t)) {
      const c = this.layer.ctx;
      this.layer.clear();
      if (this.tech === 'behind' || this.tech === 'reveal') {
        // one or two lines (split on '|'), each to the safe width at one size, the second starting as the first lands
        const lines = String(P.line ?? 'STILL|STANDING').split('|'), { size, y } = this.block(lines, this.tech === 'behind' ? this.place(lines) : { share: 0.96, dy: 0 });
        const ky = y - size * 0.86, kl = String(P.kicker ?? '');
        if (kl) maskReveal(c, kl, left, ky, t, at - 0.15, this.opts('maskReveal', { family: TYPE.label, size: 46 * K, lit: this.smallOn([left, ky - 46 * K, left + measure(kl, TYPE.label, 46 * K), ky + 10 * K]), outAt }));
        // (a sheen a shot sets is timed from the move: true, or its own at after the line starts)
        type Sheen = { at?: number; dur?: number; color?: string };
        const sh = this.opts<{ sheen?: true | Sheen }>('maskReveal', {}).sheen, so: Sheen | undefined = sh === true ? {} : sh;
        lines.forEach((l, j) => maskReveal(c, l, left, y + j * size * 0.9, t, at + j * 0.2, { ...this.opts('maskReveal', { family: TYPE.key, size, lit, settle: true, stagger: 0.035, dur: 0.8, outAt }), sheen: so && { ...so, at: at + (so.at ?? 1.5) + j * 0.12 } }));
        if (P.accent) maskReveal(c, String(P.accent), left + size * 0.04, y + (lines.length - 1) * size * 0.9 + size * 0.5, t, at + 0.55 + lines.length * 0.2, this.opts('maskReveal', { family: TYPE.tag, size: Math.max(64 * K, size * 0.36), lit, dur: 0.7, outAt }));
      } else if (this.tech === 'window') {
        // (the letters hold the picture's richest band, its lit detail: never a flat sky)
        const word = String(P.line ?? 'TOKYO'), size = this.fit([word], TYPE.key, 1.04, 720 * K);
        const y = (this.photo ? this.band('window', y0, size * 0.36, size * 0.36, (st) => st.least + st.spread).y : y0) + size * 0.36;
        // (the ground round the letters stays quiet: the same picture dimmed there leaves no letter shapes)
        typeWindow(c, word, W / 2, y, t, at, { family: TYPE.key, size, align: 'center', fly: { at: at + 1.9, dur: 1.3 } });
        if (P.kicker) maskReveal(c, String(P.kicker), W / 2, y - size * 0.78, t, at + 0.25, this.opts('maskReveal', { family: TYPE.label, size: 46 * K, align: 'center', lit: small, outAt: at + 1.8 }));
        if (P.accent) maskReveal(c, String(P.accent), W / 2, y + size * 0.3, t, at + 0.45, this.opts('maskReveal', { family: TYPE.tag, size: Math.max(56 * K, size * 0.22), align: 'center', lit: { ramp: [mix(this.tone, '#FFFFFF', 0.85), mix(this.tone, '#FFFFFF', 0.6)], drop: rgba('ink', 0.6) }, outAt: at + 1.8 }));
      } else if (this.tech === 'number') {
        const fig = `${P.prefix ?? ''}${Number(P.value)}${P.unit ?? ''}`, size = this.fit([fig], TYPE.key, 0.8, 520 * K), y = y0;
        maskReveal(c, String(P.kicker), left, y, t, at - 0.3, this.opts('maskReveal', { family: TYPE.label, size: 46 * K, lit: small }));
        numberReveal(c, Number(P.value), left, y + size * 0.95, t, at, { size, family: TYPE.key, prefix: P.prefix ? String(P.prefix) : undefined, unit: P.unit ? String(P.unit) : undefined, plate: lit.ramp[2], lit });
      } else if (this.tech === 'lockup') {
        // (the block in the picture's calmest band: the italic line under the key word reads only there)
        const ly = this.photo ? this.band('lockup', y0, 60 * K, 560 * K, (st) => -st.spread).y : y0;
        const box = glowLockup(c, String(P.line), String(P.key), left, ly, t, at, { lineFamily: TYPE.label, keyFamily: TYPE.key, lineSize: 44 * K, keySize: 400 * K, color: '#F5F5F2', lit });
        // (the feeling line in the tag face under the key word, in the picture's own light, as the gold's italic under its caps)
        // (over a light part of the picture, its own colour deepened: a pale tint on skin or wood does not read)
        const ac = String(P.accent ?? ''), ay = box ? box[3] + 84 * K : 0;
        const light = !!box && !!ac && !!this.photo && this.stats(this.photo, [left, ay - 70 * K, left + measure(ac, TYPE.tag, 84 * K), ay + 12 * K], luma).mean > 0.45;
        if (box && ac) maskReveal(c, ac, left + 6 * K, ay, t, at + 0.6, this.opts('maskReveal', { family: TYPE.tag, size: 84 * K, lit: light ? { ramp: [shade(this.tone, 0.45), shade(this.tone, 0.62)], glow: rgba('bone', 0.3) } : { ...lit, shade: rgba('ink', 0.6) }, dur: 0.7, outAt }));
      } else if (this.tech === 'axis') {
        // (a thin weight disappears on a busy picture: the calmest band, and a soft dark ground behind the pair when even that is busy)
        const a = String(P.line ?? 'Squeezed'), b = String(P.key ?? 'thinner'), cb = this.photo ? this.band('axis', y0, 200 * K, 300 * K, (st) => -st.spread) : null, y = cb?.y ?? y0, busy = !!cb && cb.st.spread > 0.1;
        if (busy) { c.save(); c.globalAlpha = clamp((t - at + 0.2) / 0.4); c.filter = `blur(${40 * K}px)`; c.fillStyle = rgba('ink', 0.8); c.fillRect(left - 60 * K, y - 200 * K, (SAFE.right - SAFE.left) * 0.8, 520 * K); c.restore(); }
        axisText(c, a, left, y, t, at, { from: { wdth: 125, wght: 800 }, to: { wdth: 75, wght: 800 }, size: 200 * K, dur: 0.9, lit });
        axisText(c, b, left, y + 240 * K, t, at + 1.2, { from: { wdth: 100, wght: 900 }, to: { wdth: 100, wght: 300 }, size: 200 * K, dur: 0.9, lit });
      }
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, out);
    // the subject stands in front of the type
    if (this.cut) drawMedia(r, out, this.cut, v);
    return { bloom: 0.2, bloomThreshold: 1.3 };
  }

  override dispose() { this.ground.dispose(); this.layer.texture.dispose(); }
}
