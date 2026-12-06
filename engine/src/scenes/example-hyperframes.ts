// EXAMPLE (a starting point, not a look): ANY HTML, CSS, SVG AND GSAP PAGE, A HYPERFRAMES BEAT, PLAYED IN THE FILM (ENGINE.md, section 13). The beat
// is an HTML and GSAP composition rendered through its gate to a 120 fps frame sequence; this scene plays it like
// footage over the film's ground, under the post chain (grade, grain, bloom), so it is a moment of this film and its
// moves blur on the sub-frames. In a film you write hf/<beat>/index.html, look at `node <hfguard> still <beat> --at
// ...`, render it with `node <hfguard> render <beat>`, and give this entry `beat`.
// params: { beat?: string (the beat's name: its frames are media/hf-<beat>/, as hfguard rendered them),
//   html?: string (in the plates, in place of `beat`: the beat's whole index.html, which the plates
//     render through the same gate and play by its name. THE PAGE is W x H (src/format.ts; 1080x1920 on 9:16): in <head> <link rel="stylesheet"
//     href="vendor/hfkit.css">, <script src="vendor/gsap.min.js"> and <script src="vendor/hfkit.js"> (a GSAP plugin
//     as vendor/<Plugin>.min.js); in <body> a <div id="root" data-composition-id="main" data-start="0"
//     data-duration="<the plate's seconds + 0.2>" data-width="<W>" data-height="<H>"> holding everything; the
//     script makes `const tl = HF.timeline(<that duration>)`, puts every move on it (no clock, no CSS transition or
//     animation, no Math.random: HF.rand(i) is seeded), ends with `HF.done(); window.__timelines["main"] = tl;`
//     written out (the render refuses a page without that line); nothing that reaches off the page (no URL,
//     fetch, location, iframe, video or audio). THE KIT is tools, not a look: its colours are this film's palette
//     (the gate writes src/look.ts PALETTE in), and the look of a beat is this film's cast, never the kit's. Grounds:
//     the class ink, paper or accent on a full-frame <div class="hf-ground"> (flat; add hf-grid or hf-dots only for a
//     technical sheet), or on a <div class="hf-card"> wiped in over the first. Type: .hf-tag (a small label), .hf-figure
//     (a number, condensed, its unit a <span class="unit">), .hf-head (a slam, condensed, 120 px and up), .hf-line (a
//     44 px sentence), .hf-key (a one-line key: <i></i> the swatch, then what it means), .hf-note (small print),
//     all sentence case; set this film's own faces from fonts/ where the cast asks (HF Mono only for code, a
//     terminal or a device's readout). <svg class="hf-svg" width="<W>" height="<H>" viewBox="0 0 <W> <H>"> whose parts
//     take class o (outline, 7 px), p (an inner part, 3.5 px), d (detail: hatching, threads, teeth, 2.2 px; a closed
//     one solid), hot (the accent's stroke) and a fill t1 or t2 (tones of the ground), ta (the accent) or tb (the
//     ground): every part filled, never a bare outline, and each line weight kept at any size. Moves: HF.draw(sel, {at,
//     dur, stagger}) strokes drawn on; HF.labels(svg, [[partSel, 'name', 'hot'?], ...], {at, side: 'right'|'left',
//     into: '#hero'}) each part named with its dot on that part, in a column level with the parts or beside each part
//     in the free ground (HF.done picks); HF.flow(pathSel, {n, r, speed}) what moves through the mechanism riding a
//     path all beat; HF.swarm(shapeSel, {n, r, hot}) particles filling a closed part (what it holds: charge, gas,
//     grains); HF.every(fn) fn(t) redrawn each frame after every tween (a wave reading its phase and amplitude);
//     HF.count(el, to, {at, dur, decimals, sep}) a figure counting with the thing it counts; HF.stipple(el, '6,000+',
//     {at, dur}) a figure assembled from dots; HF.dots(el, {n, lit, at, dur, litAt}) a grid of n dots, one dot a real
//     thing counted (say in the key what one is); HF.ring(el, [{v, color}...], {at, dur, middle}) a ring of shares;
//     HF.bars(el, [{label, v, tag, hot}...], {at}) bars growing with their values; TYPE (ENGINE.md section 13, in the
//     film's colours or one the call is given): HF.reveal(el, {at, dur, stagger, from, out, sheen}) glyphs rising out
//     of their line's mask, blurred by their own speed; HF.decode(el, {at, per, flicker}) a seeded scramble settling;
//     HF.ghost(el, {at, each}) words sharpening in one by one; HF.axis(el, {at, from: {wght, wdth}, to}) glyphs moving
//     on a variable face's axes when that move is the meaning; HF.window(el, {src, fly: {at, glyph}}) a picture seen
//     through huge letters, flown into; HF.counter(el, value, {at, plate, decimals}) a plate, steps on twos, the near
//     miss, the value (returns the ticks' times); HF.callout(img, [{at, rect, r, s, label, note, click}...], {fy}) a
//     real capture marked as its designers would (returns the clicks' times); HF.lockup(line, key, {at, bar}) a small
//     line over a key word landing on a bar of light; HF.push(el, {to, origin}) a slow
//     push; HF.wipe(card, {at, from, out}) the next card wiped in; HF.arc(el, {from, to, at, dur, bend, ease, orient,
//     stretch}) a thing thrown or carried on a curve, stretched by its speed and squashed where it lands at speed
//     (stretch for physical marks, never type or a chart); HF.keys(el, {x: [[t, v], ...], rotation: [[t, v, ease?],
//     ...]}) a chain of poses passing through each at speed (acting; a key naming an ease is that curve, rest to rest),
//     where one eased tween a pose stops dead at every pose; HF.EASE the curves by role (enter, enterSoft, move, snap,
//     exit, anticipate, pop, whip, cam, spring(dur), act(dur, {antic, over, settle})) for any tween: act gives a move
//     weight (a wind-up, an overshoot past its mark, a settle), and its followers on act(dur, {antic: 0, over: 0.12}) 1-2
//     frames behind it trail and overshoot more (follow-through); HF.done() scales and centres <g id="hero"> into its
//     free space and keeps every word inside HF.SAFE (x 90..930, y 250..1340 on 9:16) and off the others. THE BEAT
//     is shaped from its subject and its line, never from a recipe: the subject itself drawn in the svg (its real parts
//     in their true arrangement and proportion, named), what the line says happening to it on its words, and any
//     number set with the thing it measures, where that thing is. Nothing decorative (no unlabelled waves, strips or
//     bands; no emoji, icon or stock shape standing for a part; no logo; no empty band); words 40 px and up (labels
//     and part names aside) inside HF.SAFE, nothing to read in the captions band (y 1366..1496 on 9:16); something
//     moves in every frame. THE STILLS are mid-move, nothing settled in them. In the plates: an ear cup in section,
//     its parts named, the hum read live as three waves, the inverted wave growing and the ear's going flat as -30 dB
//     counts on the ear's own row),
//   footage?: string (the beat played OVER real material: 'media/<clip dir>' or 'media/<picture>'; its page then has no
//     ground, so what it draws floats over the material and is integrated into it (media.ts integrate): its own drop
//     shadow on the picture away from its light, the picture's light wrapped into its edges, its grain and a touch of
//     its grade, so cards and type sit in the shot instead of on a sticker sheet),
//   lift?: number (px the beat's cards float over the footage, its drop shadow's reach; default 22) }
// A beat or footage shorter than the entry holds its last frame for the rest of it: init warns with both lengths.
// The beat's own type is pixels in its frames: the renderer neither marks nor times it, so the stills are the check.
// Deterministic: the frames are rendered once; this scene plays frame k at clip time k/120.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { clearRT } from '../engine/gl';
import { Footage, loadImage, drawMedia, type Media } from '../engine/media';
import { LIN } from '../engine/palette';
import { logEnter } from '../engine/motionlog';

export default class ExampleHyperFrames extends Scene {
  private clip!: Footage;
  private under: Footage | Media | null = null;

  override async init() {
    this.clip = await Footage.load(`media/hf-${String(this.ctx.params.beat)}`);
    const u = this.ctx.params.footage as string | undefined;
    if (u) this.under = /\.(jpe?g|png|webp)$/i.test(u) ? await loadImage(u) : await Footage.load(u);
    // (a source shorter than its entry holds its last frame for the rest of the beat, as media.ts warns once it happens: said here, with both lengths, before the render)
    const win = this.ctx.end - this.ctx.start;
    for (const [what, src] of [['beat', this.clip], ['footage', this.under]] as const) if (src instanceof Footage && src.seconds < win - 0.1) console.warn(`example-hyperframes: the ${what} is ${src.seconds.toFixed(2)} s but its entry runs ${win.toFixed(2)} s: it holds its last frame for the final ${(win - src.seconds).toFixed(2)} s`);
    // (the beat's own landings are inside its timeline: the motion log is told it plays from the cut)
    logEnter('beat', 'build', this.ctx.start, this.ctx.end, { via: 'hyperframes' });
  }
  // the beat's frames load before each frame renders, at the clip time render asks for, and go once it is over
  override async prepare(t: number) { await Promise.all([this.clip.prepare(t - this.ctx.start), this.under instanceof Footage ? this.under.prepare(t - this.ctx.start) : null]); }
  override release() { this.clip.release(); if (this.under instanceof Footage) this.under.release(); }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, beat = this.clip.at(f.lpt);
    clearRT(r, out, LIN.ink);
    if (!this.under) drawMedia(r, out, beat);
    else {
      const pic = this.under instanceof Footage ? this.under.at(f.lpt) : this.under;
      drawMedia(r, out, pic);
      // (the beat's colours are the film's: a light match, for its grain and sharpness, never its palette)
      drawMedia(r, out, beat, { on: { m: pic, view: {}, foot: null, lift: Number(this.ctx.params.lift ?? 22), match: 0.35, defringe: false } });
    }
    // (the bloom reads a pixel's brightest channel: with a knee, a page's saturated or white type (its blue at 1.0) halos
    // outside its glyphs; a page has no light past display white, so none of it blooms)
    return { bloom: 0.3, bloomKnee: 0 };
  }
}
