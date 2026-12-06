// EXAMPLE (a starting point, not a look): THE TYPE ROLES ON ANY GROUND: A SHEET, OR A REAL PHOTO OR CAPTURE THE WORDS STAND IN. One title built live on its ground, every word in the
// piece's type roles (src/look.ts TYPE) and moving with the voice (drawStatement's JIZURA entrances, on each word's
// spoken time): the line in the claim face, its one stressed word (if any) in the key face at TYPE.keyScale times the
// line (the gold's 1:3 seeded: one huge word over a small line) and in the accent; the figure that matters rolling
// in under it. Each device is a first-class choice, picked per beat for what it says:
//   poster    the stressed word across TYPE.keyWidth of the frame: the word IS the picture on its own ground
//   monument  the stressed word or figure cropped past both edges: the reel's one verdict
//   kicker    a small line as written snapping shut over a hairline rule, with a note: a document's or a map's voice
//   tag       a script or handwritten tag under the hero: a note in a person's hand (gold-type-roles-and-stickers)
//   sticker   a die-cut pill on the hero's corner: a verdict, a price or a stamp of approval slapped on
//   keyMode   the stressed word's own entrance ('stroke', 'slam'...) when it should arrive apart from the line
// A film's TYPE.keyScale of 1.3-1.6 sets a calm lockup instead, one option where the beat is quiet on purpose. A
// Didone or serif key word is the film's TYPE.key, a glow bar or a decode a technique of its own: choose from this
// beat's footage, ground and the channel's colour; the only limits are craft and never the same device beat after
// beat. The camera creeps in through the hold.
// In-world type: the stressed word and the figure stand BEHIND the picture's subject when the photo has the lift
// gate's files beside it (<photo>.cut.png and .lift.json: ground, then the word, then the cut-out, as
// gold-in-world-type-push sets its words), in the band where the subject crosses them least; without them the word
// takes the photo's emptiest band. On a sheet the photo's lifted subject stands on the page as a die-cut sticker
// standing up from the frame's foot, the figure behind it.
// also: `wipeEdge(phrase, style, t)` (where the arriving word's wipe edge is, for sparks thrown from it);
//   `matchGlyphs(from, to)` (how the letters of one text pair with another's: identical letters first, then the rest, for a
//   glyph flight); `statementBox(phrase, style)` (the block the line takes when all up: lay a figure, a ring or a
//   cut-out round it before it is said); `treated(c, size, t, {surface, glitchAt}, draw)` (any drawing, a logo or a
//   figure, given the letters' halftone, outline, hard shadow, burn or slice glitch); drawStatement's tracking,
//   leading, upper, `shadow` (over footage); the line on a moving picture: behind a clip's Matte subject, riding a
//   followed point (`ride(c, {follow, m, view, ct}, () => drawStatement(...))`), or set into a tracked surface (its
//   Layer2D into drawOnPlane on trackAt's quad); through a Cam2D or a Board station.
// layouts: a still grid of the sentence over a moving picture (the picture moves, so the words can hold); one initial
//   cropped huge past the frame (a name or a chapter); the signal phrase in ink inside grey filler (what to remember);
//   place as meaning (before left, after right; the rival small and low); one word in an italic serif (a feeling, a
//   second voice, a rare word worth a face, a framework's name); a word or counter pinned while pictures cut under it
//   (one thread through many shots).
// params: { ground?: 'paper' | 'lined' | 'black' | 'grid' | 'dots' | 'plain' | 'photo' (default 'paper'),
//   colour?: '#RRGGBB' (the sheet's own colour: a blueprint blue, a maroon card), image?: 'media/<file>' (a 'photo'
//   ground's picture; on a sheet, its lift gate cut-out stands on the page), subjectWord?: string (the cut-out lands on it),
//   kicker?: string (2-5 words, set small as written), kickerWord?: string, note?: string (1-4 words set right on the
//   kicker's line: a place, a date, a coordinate),
//   line: string (the key words, at most 6), emphasis?: string[] (its one stressed word), poster?: boolean,
//   mode?: Entrance (the line's words: default 'glyphs'), keyMode?: Entrance (its stressed word: default the line's mode),
//   exit?: { how: 'scatter' | 'slice' | 'ghost', word: string } (the line leaves on the word, as its figure arrives),
//   figure?: { value: number, start?: number (what it stood at: it rolls from there on its word), unit?: string
//     ('%', 'm', 'h'), decimals?: number, drums?: boolean (each digit a drum), word?: string },
//   tag?: { text: string (1-3 words), style?: 'script' | 'hand' (written on by a marker), word?: string },
//   sticker?: { text: string (1-2 words), word?: string },
//   surface?: GlyphSurface (the stressed word's and the figure's: halftone, outline, shadow, burn: burn on a sheet only, never over a photo), glitch?: boolean (a
//   slice-glitch hold as the stressed word lands), monument?: boolean (the figure, or the stressed word, at TYPE.monument
//   times the safe width, centred and cropped by the frame), compare?: { ratio: number } (on a sheet with a die-cut: its
//   drafted comparison under the captions, the rival's outline at `ratio` of the subject's height) }
// Every word sits above the caption band (y 1340); the cut-out and the marks run down to FLOOR.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D, W, H } from '../engine/gl';
import { loadImage, mediaCanvas, type Media } from '../engine/media';
import { TYPE, layout, smart } from '../engine/type';
import { norm } from '../engine/lyrics';
import { SAFE as FRAME_SAFE, READ_FOOT } from '../engine/spoken';
import { clamp, ease } from '../engine/util';

import { REEL } from '../format';
import { Cam2D, Ground, shadowStyle, drawStatement, statementBox, keyWords, keyWordsSaid, fitKeyWords, drawFigure, rollValue, typeTag, swatch, boolParam, type StatementStyle, type GroundKind, type TagStyle, type Entrance, type Exit, type GlyphSurface } from '../engine/graphics';
/** This scene's own floor: its words end 24 px over READ_FOOT (the safe area's foot on 9:16, over the caption band). */
const FLOOR = READ_FOOT - 24;

type Fig = { value: number; start?: number; unit?: string; decimals?: number; drums?: boolean; word?: string };
type Phr = ReturnType<typeof keyWords>;
type Box = [number, number, number, number];

/**
 * Where the words sit: the frame's safe area, drawn in by 6% of its distance to the centre on any frame but the reel's
 * (the camera's creep pushes a word out by its zoom times that distance: a reel's overlay bands leave room for it, a
 * plain margin does not).
 */
const SAFE = !REEL ? { left: FRAME_SAFE.left + 0.06 * (W / 2 - FRAME_SAFE.left), right: FRAME_SAFE.right - 0.06 * (FRAME_SAFE.right - W / 2), top: FRAME_SAFE.top + 0.06 * (H / 2 - FRAME_SAFE.top), bottom: FRAME_SAFE.bottom } : FRAME_SAFE;
/** The screen grid the photo is read on to place the key word: 20 px cells. */
const CELL = 20, GX = W / CELL, GY = H / CELL;
/** The share of the key word's band a subject standing in front of it should cover: enough to be in front, never enough to hide it. */
const IN_FRONT = 0.14;

export default class ExampleType extends Scene {
  private P = this.ctx.params;
  private sheet = this.P.ground ?? 'paper';
  private ground = new Ground({ kind: this.sheet as GroundKind, colour: this.P.colour, dim: 0.4 });
  private photo: Media | null = null;
  /** The subject's cut-out: on a photo the cut over its own pixels; on a sheet the die-cut sticker with its paper rim. */
  private cut: HTMLCanvasElement | null = null;
  private cutBox: Box = [0, 0, 0, 0];
  /** The drafted comparison under a die-cut: the subject's silhouette and its rival's, as outlines (P.compare). */
  private inset: { subj: HTMLCanvasElement; rival: HTMLCanvasElement; ratio: number } | null = null;
  private layer = new Layer2D();
  /** The width the words are set in (the safe width, at most 840 px of a 1920 px long side). */
  private col = SAFE.right - SAFE.left;
  private cam = new Cam2D([{ t: this.ctx.start, x: W / 2, y: H / 2, z: 1 }], { creep: 0.012 });
  private on = this.ground.on;
  private L = {
    kicker: null as Phr | null, kStyle: null as StatementStyle | null, ruleY: 0,
    claim: null as Phr | null, cStyle: null as StatementStyle | null,
    key: null as Phr | null, keyStyle: null as StatementStyle | null,
    fig: null as Fig | null, figAt: 0, figSize: 0, figY: 0,
    tagAt: 0, stickerAt: 0, subjectAt: 0,
  };

  /** The stressed word's and the figure's surface; over a photo it never burns (drawn flames over a real picture read as clip-art). */
  private surface(): GlyphSurface | undefined {
    const sf = this.P.surface as GlyphSurface | undefined;
    return sf && this.sheet === 'photo' ? { ...sf, burn: 0 } : sf;
  }

  override async init() {
    const P = this.P, L = this.L, s = this.ctx.start, onPhoto = this.sheet === 'photo';
    // (the words take a column no wider than a reel's safe width at a 1920 px long side: on a wider frame the
    // picture, the die-cut and the comparison keep the rest beside them)
    const shadow = onPhoto ? 0.7 : 0, full = SAFE.right - SAFE.left, wide = Math.min(full, (840 * Math.max(W, H)) / 1920);
    this.col = wide;
    // the photo, and its subject's cut-out when the lift gate has been run on it
    let rows: Float32Array | null = null, behind = false;
    if (P.image) {
      const img = String(P.image), base = img.replace(/\.[^./]+$/, '');
      const lift = await fetch(`${base}.lift.json`).then((r) => (r.ok ? r.json() : null), () => null);
      const [photo, cut] = await Promise.all([loadImage(img, { canvas: true }), lift ? loadImage(`${base}.cut.png`, { canvas: true }) : null]);
      this.photo = photo;
      if (cut && onPhoto) { this.cut = mediaCanvas(cut); behind = true; rows = coverRows(this.cut, true); }
      else if (cut) {
        this.cut = dieCut(mediaCanvas(cut), lift.cut.box as Box);
        if (P.compare) this.inset = { subj: outlineOf(mediaCanvas(cut), lift.cut.box as Box, INSET_H, swatch(this.on).accent(1)), rival: outlineOf(mediaCanvas(cut), lift.cut.box as Box, INSET_H * Number(P.compare.ratio), 'rgba(243,235,216,0.9)'), ratio: Number(P.compare.ratio) };
      }
      else if (onPhoto) rows = coverRows(mediaCanvas(photo), false);
    }
    if (!onPhoto) this.photo = null;

    // the roles: the line in the claim face, its stressed word in the key face at keyScale times it (poster or monument: across the frame)
    const said = (text: string) => keyWordsSaid(text, this.ctx.lyrics, s, this.ctx.end);
    const words = smart(String(P.line ?? '')).split(/\s+/).filter(Boolean), emph = new Set((P.emphasis ?? []).map(norm));
    const keyW = words.filter((w) => emph.has(norm(w))), claimW = words.filter((w) => !emph.has(norm(w)));
    const keyFirst = keyW.length > 0 && words.findIndex((w) => emph.has(norm(w))) < words.findIndex((w) => !emph.has(norm(w)));
    const out = P.exit ? { exit: P.exit.how as Exit, outAt: this.said(P.exit.word) } : {};
    // (an exit.word that resolves nowhere leaves the headline standing over its figure)
    if (P.exit && typeof P.exit.word === 'string' && P.exit.word && out.outAt === undefined) console.warn(`example-type: exit.word '${P.exit.word.slice(0, 40)}' is not said: the line never leaves`);
    const k = TYPE.keyScale, factor = Math.min(1, 1.8 / k) * k;
    const keyText = keyW.join(' '), across = keyW.length ? (100 * TYPE.keyWidth * wide) / Math.max(1, layout(keyText, TYPE.key, 100).width) : 0;
    // (a monument key word: TYPE.monument times the safe width, centred, cropped by the frame's edges; a poster key
    // word: across TYPE.keyWidth of it; either stands at least 3x its line. Otherwise: the line's own size times keyScale)
    const mono = keyW.length > 0 && (boolParam('example-type', 'monument', P.monument) ?? false) && !P.figure, poster = mono || (keyW.length > 0 && (boolParam('example-type', 'poster', P.poster) ?? false));
    let keyPx = mono ? (100 * TYPE.monument * wide) / Math.max(1, layout(keyText, TYPE.key, 100).width) : poster ? Math.min(460, across) : 0;
    if (claimW.length) {
      L.claim = said(claimW.join(' '));
      L.cStyle = { size: 120, x: SAFE.left, y: 0, maxWidth: wide, on: this.on, shadow, unsaid: 'hidden', leading: 0.92, mode: (P.mode ?? 'glyphs') as Entrance, ...out };
      // (on a sheet with a figure under it, one line: the room goes to the figure)
      const one = !onPhoto && !!P.figure && !P.exit;
      L.cStyle.size = fitKeyWords(L.claim, L.cStyle, { lines: one ? 1 : 2, min: 64, max: keyPx ? Math.max(72, keyPx / Math.max(k, 3)) : 150 });
    }
    if (keyW.length) {
      if (!poster) keyPx = Math.min(460, across, (L.cStyle?.size ?? 120) * k);
      L.key = said(keyText);
      L.keyStyle = { size: keyPx / factor, x: mono ? W / 2 : SAFE.left, align: mono ? 'center' : 'left', y: 0, maxWidth: mono ? W * 3 : wide + 60, surface: this.surface(), glitch: boolParam('example-type', 'glitch', P.glitch) ?? false, emphasis: keyW, on: this.on, shadow, unsaid: 'hidden', leading: 0.9, mode: (P.keyMode ?? P.mode ?? 'glyphs') as Entrance, ...out };
    }
    if (P.kicker) {
      L.kicker = keyWords(String(P.kicker), this.said(P.kickerWord) ?? s + 0.15);
      L.kStyle = { family: TYPE.label, size: 40, x: SAFE.left, y: SAFE.top, maxWidth: full, on: this.on, shadow, unsaid: 'hidden', mode: 'snap' };
    }
    if (P.figure) {
      const f = P.figure as Fig;
      L.fig = f;
      L.figAt = this.said(f.word) ?? Math.max(L.key?.end ?? s, L.claim?.end ?? s) + 0.3;
      // (as wide as the key word: the figure is the frame's other dominant element, never a footnote)
      // (a monument figure: TYPE.monument times the safe width, centred, its ends cropped by the frame)
      // (never wider than the frame less 40 px a side: a cropped unit or end digit misreads the figure)
      L.figSize = Math.min((100 * (W - 80)) / figWidth(f, 100), P.monument ? (100 * TYPE.monument * wide) / figWidth(f, 100) : Math.min(560, (100 * TYPE.keyWidth * wide) / figWidth(f, 100)));
    }

    // the stack, top to bottom: kicker, the line (its stressed word first or last, as said), the figure, the tag
    const hOf = (p: Phr | null, st: StatementStyle | null) => (p && st ? statementBox(p, { ...st, y: 0 })[3] : 0);
    const keyH = hOf(L.key, L.keyStyle), claimH = hOf(L.claim, L.cStyle), kickH = L.kicker ? 40 + 34 : 0;
    const tagH = P.tag ? (rows ? 130 : 60) : 0, top = SAFE.top + kickH, bottom = READ_FOOT - 24;
    // the figure takes the line's band when the line leaves for it; otherwise it stacks under the line
    const shared = !!(P.exit && L.fig);
    const lineH = keyH + claimH + (keyH && claimH ? 18 : 0);
    // (on a sheet the figure stacks under the line: no taller than the room left over the captions)
    if (L.fig && !rows && !shared) L.figSize = Math.min(L.figSize, (bottom - top - lineH - tagH - 2 * 24) / (L.fig.drums ? 1.12 : 0.92));
    // (and never taller than the room over the captions: a short frame holds a wide figure by its height)
    if (L.fig) L.figSize = Math.min(L.figSize, (bottom - top - tagH - 2 * 24) / (L.fig.drums ? 1.12 : 0.92));
    const figH = L.fig ? L.figSize * (L.fig.drums ? 1.12 : 0.92) : 0;
    // with a subject in front, the band where it crosses the behind block (the key word, or the figure) least, but
    // crosses it; with no matte, the photo's emptiest band; on a sheet, the stack spread over the frame
    const behindH = shared ? Math.max(keyH, figH) : L.fig ? figH : keyH;
    let y0 = top + 30;
    if (rows) {
      // (what must fit above the band: the whole line over a figure, or the claim over a key word said last; below it the claim after a key word said first)
      const above = L.fig && !shared ? lineH + 24 : !keyFirst && claimH ? claimH + 18 : 0, below = (!L.fig || shared) && keyFirst && claimH ? claimH + 18 : 0;
      const lo = top + 20 + above;
      y0 = bestBand(rows, lo, Math.max(lo, bottom - tagH - behindH - below), behindH, behind);
    }
    const gapN = 1 + (lineH ? 1 : 0) + (L.fig && !shared ? 1 : 0) + (tagH ? 1 : 0);
    const used = kickH + (shared ? Math.max(lineH, figH) : lineH + figH) + tagH;
    const gap = clamp((bottom - SAFE.top - used) / gapN, 24, 150);
    let y = rows ? 0 : top + gap * 0.6;
    const place = (st: StatementStyle | null, at: number) => { if (st) st.y = at; };
    if (rows) {
      // the behind block in its band; the claim beside it
      if (L.fig && !shared) {
        L.figY = y0 + L.figSize * 0.76;
        const lineTop = y0 - 24 - lineH;
        place(keyFirst ? L.keyStyle : L.cStyle, lineTop);
        place(keyFirst ? L.cStyle : L.keyStyle, lineTop + (keyFirst ? keyH : claimH) + 18);
      } else {
        place(L.keyStyle, y0);
        if (keyFirst) place(L.cStyle, y0 + keyH + 18); else place(L.cStyle, Math.max(top + 10, y0 - claimH - 18));
        if (L.fig) L.figY = y0 + Math.max(0, (keyH - figH) / 2) + L.figSize * 0.76;
      }
    } else {
      const first = keyFirst ? [L.keyStyle, keyH] as const : [L.cStyle, claimH] as const, second = keyFirst ? [L.cStyle, claimH] as const : [L.keyStyle, keyH] as const;
      place(first[0], y); y += first[1] + (first[1] ? 18 : 0);
      place(second[0], y); y += second[1];
      if (L.fig) {
        const fy = shared ? (L.keyStyle?.y ?? y) : y + gap;
        L.figY = fy + L.figSize * 0.76;
        if (!shared) y = fy + figH;
      }
    }
    L.ruleY = SAFE.top + 40 + 22;
    const after = L.fig ? L.figAt + 0.8 : Math.max(L.key?.end ?? s, L.claim?.end ?? s) + 0.4;
    L.tagAt = this.said(P.tag?.word) ?? after;
    L.stickerAt = this.said(P.sticker?.word) ?? L.tagAt + 0.5;
    L.subjectAt = this.said(P.subjectWord) ?? s + 0.1;
    // the die-cut stands the frame's right edge, its foot on FLOOR, its tip under the line's foot (the line stays clear, the figure stands behind it)
    // (on a landscape frame it stands beside the words' column, its tip under the kicker's rule)
    if (this.cut && !behind) {
      const lineFoot = W > H ? L.ruleY + 30 : Math.max(L.keyStyle ? L.keyStyle.y + keyH : 0, L.cStyle ? L.cStyle.y + claimH : 0, SAFE.top + 200);
      const tall = FLOOR - lineFoot - 12, wd = tall * (this.cut.width / this.cut.height);
      this.cutBox = [W - 30 - wd, FLOOR - tall, wd, tall];
    }
  }

  override dispose() { this.ground.dispose(); this.layer.texture.dispose(); }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, P = this.P, L = this.L, tf = this.layer.at(f), on = this.on, sw = swatch(on);
    this.ground.render(r, out, { t: f.t, cam: this.cam, photo: this.photo, light: [W / 2, 760, 1200] });
    if (this.layer.stale(tf)) {
      const c = this.layer.ctx, photoCut = this.sheet === 'photo' && this.cut, behindCut = !!photoCut;
      this.layer.clear();
      c.save();
      this.cam.apply(c, tf);
      // behind the subject: the stressed word and the figure
      const keyBox = L.key && L.keyStyle ? drawStatement(c, L.key, tf, L.keyStyle) : null;
      let figBox: Box | null = null;
      if (L.fig) {
        const fg = L.fig;
        const v = rollValue(tf, L.figAt, fg.value, { start: fg.start, dur: fg.start === undefined ? 0.6 : 1.4, decimals: fg.decimals });
        figBox = drawFigure(c, v, { x: behindCut || P.monument ? W / 2 : SAFE.left - 6, align: behindCut || P.monument ? 'center' : 'left', surface: this.surface(), t: tf, y: L.figY, size: L.figSize, decimals: fg.decimals, unit: fg.unit, target: fg.value, on, accent: !P.emphasis?.length, style: fg.drums ? 'drums' : 'flat' });
      }
      // the subject in front of them: on a photo its own pixels, dimmed as the ground dims them; on a sheet the die-cut
      if (photoCut && this.photo) {
        const sc = Math.max(W / this.photo.w, H / this.photo.h), w = this.photo.w * sc, h = this.photo.h * sc;
        c.save(); c.filter = 'brightness(0.78)'; c.drawImage(this.cut!, (W - w) / 2, (H - h) / 2, w, h); c.restore();
      } else if (this.cut) this.dieCut(c, tf);
      // in front: the kicker on its rule with its note, the line's other words, the tag, the sticker
      if (L.kicker && L.kStyle) {
        drawStatement(c, L.kicker, tf, L.kStyle);
        const k = ease.outCubic(clamp((tf - L.kicker.start) / 0.6));
        c.save();
        c.fillStyle = sw.rule(on === 'bone' ? 0.8 : 0.9);
        c.fillRect(SAFE.left, L.ruleY, (SAFE.right - SAFE.left) * k, 2);
        // (its end ticks arrive last)
        const tk = clamp((tf - L.kicker.start - 0.45) / 0.2);
        if (tk > 0) { c.fillRect(SAFE.left, L.ruleY - 8 * tk, 2, 18 * tk); c.fillRect(SAFE.right - 2, L.ruleY - 8 * tk, 2, 18 * tk); }
        c.restore();
        if (P.note) drawStatement(c, keyWords(String(P.note), L.kicker.start + 0.2), tf, { family: TYPE.label, size: 40, x: SAFE.right, y: SAFE.top, maxWidth: 420, align: 'right', on, shadow: L.kStyle.shadow, unsaid: 'hidden', mode: 'snap' });
      }
      const claimBox = L.claim && L.cStyle ? drawStatement(c, L.claim, tf, L.cStyle) : null;
      // the tag and the sticker on what they tag: the figure once it is up, else the stressed word (or the line)
      const anchor = figBox && tf >= L.figAt ? figBox : keyBox ?? claimBox;
      if (anchor && P.tag) {
        // the tag tucked under the right end of what it tags, its top over that one's foot (a figure's drums reach 0.22 of its size under its baseline)
        const style = (P.tag.style ?? 'script') as TagStyle, size = style === 'hand' ? 96 : 92;
        const w = style === 'hand' ? String(P.tag.text).length * size * 0.42 : layout(String(P.tag.text), TYPE.tag, size).width;
        const foot = anchor === figBox ? L.figY + L.figSize * (L.fig?.drums ? 0.22 : 0.06) : anchor[3];
        // (a die-cut standing over the figure's right end takes the tag to its left end)
        const tx = this.cut && !photoCut ? anchor[0] + 30 : Math.min(SAFE.right - w, anchor[2] - w * 0.85);
        typeTag(c, String(P.tag.text), tx, Math.min(READ_FOOT - 30, foot + size * 0.5), tf, L.tagAt, { style, size, on, keyline: !!P.colour });
      }
      // the sticker on the top right corner of what it tags, half on it (a wide frame's figure is narrower than the pill is long: it stands at the figure's right, never over its last digit)
      if (anchor && P.sticker) typeTag(c, String(P.sticker.text), W > H ? anchor[2] + 10 : Math.min(SAFE.right - 120, anchor[2] - 150), anchor[1] + 40, tf, L.stickerAt, { style: 'sticker', size: 40, on });
      c.restore();
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, out, this.cam.smear(f.t, tf));
    // (no glow: type sits on the page, crisp)
    return this.sheet === 'photo' ? { bloom: 0.1, bloomThreshold: 1.6, halation: 0 } : { bloom: 0.05, bloomThreshold: 1.6, halation: 0, ca: 0 };
  }

  /** The die-cut on its word: dropped onto the page in 0.25 s under a contact shadow, its drafted comparison under the captions. */
  private dieCut(c: CanvasRenderingContext2D, t: number) {
    const L = this.L, [x, y, w, h] = this.cutBox, u = t - L.subjectAt;
    if (u < 0 || !this.cut) return;
    const k = ease.outCubic(clamp(u / 0.25)), sc = 1.12 - 0.12 * k;
    c.save();
    c.translate(x + w / 2, y + h);
    c.rotate(0.035 * (1 - k) - 0.02);
    c.scale(sc, sc);
    c.globalAlpha = clamp(u / 0.08);
    shadowStyle(c, { height: 0.6 + 0.8 * (1 - k) }); // (lifted as it lands, then laid on the ground: PIC-S2)
    c.drawImage(this.cut, -w / 2, -h, w, h);
    c.restore();
    if (this.inset) this.drawInset(c, t);
  }

  /**
   * The drafted comparison in the picture's run under the captions, in the sheet's own line: the subject's outline in
   * the accent beside its rival's at `compare.ratio` of its height, on one ground line, a level line off each tip and
   * a bracket between them; drawn up from the ground on the figure's word (or the cut-out's).
   */
  private drawInset(c: CanvasRenderingContext2D, t: number) {
    const I = this.inset!, L = this.L, k = ease.outCubic(clamp((t - (L.fig ? L.figAt : L.subjectAt + 0.3)) / 0.9)), [x1, foot] = INSET;
    // (on a landscape frame, right of the words' column)
    const x0 = W > H ? SAFE.left + this.col + 40 : x1;
    if (k <= 0) return;
    const line = 'rgba(243,235,216,0.85)', rx = x0 + 20, sx = rx + I.rival.width + 34, right = sx + I.subj.width + 40;
    c.save();
    // (drawn up from the ground)
    c.beginPath(); c.rect(x0 - 20, foot - (INSET_H + 60) * k, right - x0 + 60, (INSET_H + 80) * k); c.clip();
    c.drawImage(I.rival, rx - 4, foot - I.rival.height + 4);
    c.drawImage(I.subj, sx - 4, foot - I.subj.height + 4);
    c.fillStyle = line;
    c.fillRect(x0, foot, right - x0, 2);
    // the level lines off both tips, dashed, and the bracket of the difference
    const tipR = foot - INSET_H * I.ratio, tipS = foot - INSET_H;
    c.strokeStyle = line; c.lineWidth = 2; c.setLineDash([8, 7]);
    c.beginPath(); c.moveTo(x0, tipR); c.lineTo(right, tipR); c.stroke();
    c.strokeStyle = swatch(this.on).accent(1);
    c.beginPath(); c.moveTo(x0, tipS); c.lineTo(right, tipS); c.stroke();
    c.setLineDash([]);
    c.fillStyle = swatch(this.on).accent(1);
    c.fillRect(right - 2, tipS, 3, Math.max(3, tipR - tipS)); c.fillRect(right - 12, tipS - 1, 22, 3); c.fillRect(right - 12, tipR - 1, 22, 3);
    // (crop corners round the drawing)
    c.strokeStyle = 'rgba(243,235,216,0.6)';
    for (const [mx, my, ax, ay] of [[x0 - 20, foot - INSET_H - 50, 1, 1], [right + 30, foot - INSET_H - 50, -1, 1], [x0 - 20, foot + 24, 1, -1], [right + 30, foot + 24, -1, -1]] as const) { c.beginPath(); c.moveTo(mx, my + 30 * ay); c.lineTo(mx, my); c.lineTo(mx + 30 * ax, my); c.stroke(); }
    c.restore();
  }
}

/** The drafted comparison's height (px) and its box's left foot. */
const INSET_H = 340, INSET: [number, number] = [SAFE.left + 10, FLOOR - 40];

/** The subject's silhouette (the lift gate's cut, cropped to its box) as an outline `h` px tall in `col`, 3 px wide. */
function outlineOf(cut: HTMLCanvasElement, [bx, by, bw, bh]: Box, h: number, col: string) {
  const w = Math.max(1, Math.round((bw / bh) * h)), cv = document.createElement('canvas');
  cv.width = w + 8; cv.height = Math.round(h) + 8;
  const c = cv.getContext('2d')!, sil = document.createElement('canvas');
  sil.width = cv.width; sil.height = cv.height;
  const s = sil.getContext('2d')!;
  s.drawImage(cut, bx, by, bw, bh, 4, 4, w, h);
  s.globalCompositeOperation = 'source-in'; s.fillStyle = col; s.fillRect(0, 0, sil.width, sil.height);
  for (let i = 0; i < 12; i++) c.drawImage(sil, Math.cos((i / 12) * Math.PI * 2) * 3, Math.sin((i / 12) * Math.PI * 2) * 3);
  c.globalCompositeOperation = 'destination-out'; c.drawImage(sil, 0, 0);
  return cv;
}

/** How wide drawFigure sets the figure at `size` (its digits, drums or flat, and its unit). */
function figWidth(f: Fig, size: number) {
  const dec = f.decimals ?? 0, n = Math.abs(f.value).toFixed(dec).replace('.', '').length, dw = layout('0', TYPE.claim, size).width * (f.drums ? 1.22 : 1.02);
  const unit = !f.unit ? 0 : f.unit === '%' ? layout('%', TYPE.claim, size * 0.6).width + size * 0.02 : layout(f.unit, TYPE.label, size * 0.35).width + size * 0.12;
  return n * dw + unit + (dec ? layout('.', TYPE.claim, size).width * 0.9 : 0);
}

/**
 * The photo read on the screen's 20 px grid (cover-fit, as the photo ground draws it), one value a row: with a cut-out
 * (`matte`), the share of the row its subject covers; without one, the row's detail (mean luminance step to the next cell).
 */
function coverRows(img: HTMLCanvasElement, matte: boolean) {
  const cv = document.createElement('canvas');
  cv.width = GX; cv.height = GY;
  const c = cv.getContext('2d')!, sc = Math.max(W / img.width, H / img.height) / CELL;
  c.drawImage(img, (GX - img.width * sc) / 2, (GY - img.height * sc) / 2, img.width * sc, img.height * sc);
  const d = c.getImageData(0, 0, GX, GY).data, rows = new Float32Array(GY);
  const lum = (i: number) => (0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!) / 255;
  for (let y = 0; y < GY; y++) {
    let a = 0;
    for (let x = 0; x < GX; x++) {
      const i = (y * GX + x) * 4;
      a += matte ? d[i + 3]! / 255 : x + 1 < GX ? Math.abs(lum(i) - lum(i + 4)) + (y + 1 < GY ? Math.abs(lum(i) - lum(i + GX * 4)) : 0) : 0;
    }
    rows[y] = a / GX;
  }
  return rows;
}

/**
 * The top (px) of the band `h` tall, between `lo` and `hi`, to set the behind block in: with a subject in front
 * (`behind`) the band whose mean cover is nearest IN_FRONT (it stands across the word, never hiding it); without
 * one, the band with the least detail (the photo's emptiest).
 */
function bestBand(rows: Float32Array, lo: number, hi: number, h: number, behind: boolean) {
  let best = lo, score = Infinity;
  for (let y = lo; y <= hi; y += CELL) {
    let a = 0, n = 0;
    for (let r = Math.floor(y / CELL); r < Math.min(GY, Math.ceil((y + h) / CELL)); r++) { a += rows[r]!; n++; }
    const m = n ? a / n : 0, sc = behind ? Math.abs(m - IN_FRONT) + (m < 0.02 ? 1 : 0) : m;
    if (sc < score - 1e-6) { score = sc; best = y; }
  }
  return best;
}

/** The subject cut out of its photo (the lift gate's cut, cropped to its box) on a die-cut sticker's paper rim. */
function dieCut(cut: HTMLCanvasElement, [bx, by, bw, bh]: Box) {
  const rim = Math.round(Math.max(bw, bh) * 0.012) + 6, cv = document.createElement('canvas');
  cv.width = bw + rim * 2; cv.height = bh + rim * 2;
  const c = cv.getContext('2d')!, sil = document.createElement('canvas');
  sil.width = cv.width; sil.height = cv.height;
  const s = sil.getContext('2d')!;
  s.drawImage(cut, bx, by, bw, bh, rim, rim, bw, bh);
  s.globalCompositeOperation = 'source-in'; s.fillStyle = '#FBF8F1'; s.fillRect(0, 0, sil.width, sil.height);
  // (the rim: the silhouette stamped round a ring of its own width)
  for (let a = 0; a < 24; a++) c.drawImage(sil, Math.cos((a / 24) * Math.PI * 2) * rim, Math.sin((a / 24) * Math.PI * 2) * rim);
  c.drawImage(cut, bx, by, bw, bh, rim, rim, bw, bh);
  return cv;
}
