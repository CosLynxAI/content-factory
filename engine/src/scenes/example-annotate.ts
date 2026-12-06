// EXAMPLE (a starting point, not a look): ANY CAPTURE, PAGE, CHART OR PHOTO, ANNOTATED. The study's own figure (a page, a
// chart, a map, the post) as wide and tall as the frame allows, sharp and in its own colour; the camera
// dives into the region that matters; a highlighter, a circle and callouts land on it as their words are
// said, drawn on twos (cadence(t, 2): a drawing every 2 frames, as a hand draws them). No headline: the marks and the callouts'
// key words carry the beat; an optional label above the source names it.
// params: { image: 'media/<file>', crop?: [x, y, w, h] (source px: exactly the part of the source the beat
//   shows, the panel and nothing of its neighbours, no word cut at its edges; the card takes its shape),
//   focus?: [x, y, w, h] (source px: the region to push into, on `push`),
//   push?: string, line?: [x, y, w, h] + lineWord?: string (highlight), ring?: [x, y, r] + ringWord?: string
//   + ringUntil?: string (the word after which the ring undraws itself: rings never pile up),
//   lines?: { rows: [x, y, w, h][], words: string[] } (source px: a selection travelling down the page's
//     lines, each on its word), redact?: { box: [x, y, w, h], word: string, tag?: string }[] (source px:
//     ink bars over fields as they are named, a mono tag under the last),
//   callouts?: { at: [x, y], text: string, word: string, side?: 'left' | 'right' }[],
//   label?: string (at most 6 words: a place, a figure's name) + labelWord?: string, emphasis?: string[],
//   loupe?: { spot: [x, y] (source px: the detail), word: string, at?: [x, y] (screen px: the lens's centre),
//     size?: number (its radius, 130-190), mag?: number (2.5-5) } (a lens over the page shows the detail
//     closer, from the same capture, the page left in view: two leaders tie it to its spot),
//   drain?: { box: [x, y, w, h] (source px: the hero region), word: string } (the rest of the page drains
//     to dark round it, an accent bracket landing after; the label, the marks and a loupe's lens keep their light) }
// Every mark is placed on the source's own pixels (toScreen), so it stays on the feature as the camera
// moves. The card is the crop, in full and nothing around it, as wide as the frame or as tall as the room
// under the label: a portrait crop (about 2:3, the panel with its own context) runs down to the hero's foot
// (FLOOR, over the caption band: on 9:16 the factory captions the narration in y 1366..1496); a wide one
// sits under the label. The
// label and the callouts' words stay above the band. The highlighter (`line`) is on a layer of its own under
// the marks (markerBlend): multiplied over a light source, its words stay dark under the accent, and screened
// over a dark one, they stay light; drawn alpha-over with the marks it would cover the very words it marks
// (a drain keeps the marked line's light, as it keeps the marks').
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D, W, H } from '../engine/gl';
import { loadImage, drawMedia, drawShadow, toScreen, inset, insetGeom, lumaUnder, MAX_UPSCALE, type Media, type View, type InsetOpts } from '../engine/media';
import { SAFE, CAPTIONS, READ_FOOT, captionShade } from '../engine/spoken';
import { clamp, lerp, cadence, prog, EASE, DUR } from '../engine/util';
import { Ground, drawStatement, statementBox, keyWords, fitKeyWords, highlight, markerBlend, circle, callout, insetMarks, scrim, travel, redact, type StatementStyle } from '../engine/graphics';
/** This scene's own floor: its words end 24 px over READ_FOOT (the safe area's foot on 9:16, over the caption band). */
const FLOOR = READ_FOOT - 24;

type Rect = [number, number, number, number];

export default class ExampleAnnotate extends Scene {
  private img!: Media;
  private ground = new Ground();
  private layer = new Layer2D();
  /** The highlighter's own layer, blended with the source's pixels (markerBlend). */
  private marker = new Layer2D();
  /** A light source (a white page, a pale map): its marker multiplied. */
  private light = true;
  private label: ReturnType<typeof keyWords> | null = null;
  private style: StatementStyle = { size: 88, x: SAFE.left, y: SAFE.top + 6, maxWidth: SAFE.right - SAFE.left, mode: 'wipe', emphasis: this.ctx.params.emphasis, on: 'bone', unsaid: 'hidden' };
  /** The top of the source's card (under the label, if any). */
  private top = SAFE.top + 10;

  override async init() {
    const P = this.ctx.params;
    this.img = await loadImage(P.image);
    if (P.label) {
      this.label = keyWords(String(P.label), this.said(P.labelWord) ?? this.ctx.start + 0.2);
      this.style.size = fitKeyWords(this.label, this.style, { lines: 1, min: 64, max: 96 });
      this.top = statementBox(this.label, this.style)[3] + 30;
    }
    // (the source's mean light on its card, as the beat opens)
    const [x, y, w, h] = this.view(this.ctx.start).rect!;
    this.light = (lumaUnder(this.img, this.view(this.ctx.start), [x, y, x + w, y + h]) ?? 1) > 0.35;
    // (an anchor word that resolves nowhere removes its mark: said out loud once, at the top)
    const anchors: [string, unknown][] = [
      ['labelWord', P.labelWord], ['push', P.push], ['loupe.word', (P.loupe as { word?: unknown } | undefined)?.word],
      ['drain.word', (P.drain as { word?: unknown } | undefined)?.word], ['lineWord', P.lineWord],
      ['ringWord', P.ringWord], ['ringUntil', P.ringUntil],
    ];
    for (const [path, w] of anchors) if (typeof w === 'string' && w && this.said(w) === undefined) console.warn(`example-annotate: ${path} '${w.slice(0, 40)}' is not said: its mark never shows`);
    ((P.lines as { words?: unknown } | undefined)?.words as unknown[])?.forEach?.((w, i) => { if (typeof w === 'string' && w && this.said(w) === undefined) console.warn(`example-annotate: lines.words[${i}] '${w.slice(0, 40)}' is not said: its line is never travelled`); });
    (Array.isArray(P.redact) ? P.redact : []).forEach((d: { word?: unknown }, i: number) => { if (typeof d?.word === 'string' && (d.word as string) && this.said(d.word as string) === undefined) console.warn(`example-annotate: redact[${i}].word '${String(d.word).slice(0, 40)}' is not said: its redaction never lands`); });
  }
  override dispose() { this.ground.dispose(); this.layer.texture.dispose(); this.marker.texture.dispose(); }

  /**
   * The crop under the label, in full and nothing of the source around it (a crop frames exactly what the
   * beat shows), as wide as the frame (40 px margins) or as tall as the room down to FLOOR allows.
   */
  private view(t: number): View {
    const m = this.img, P = this.ctx.params, top = this.top;
    const crop = P.crop as [number, number, number, number] | undefined;
    const [cw, ch] = crop ? [crop[2], crop[3]] : [m.w, m.h];
    const s = Math.min((W - 80) / cw, (FLOOR - top) / ch);
    const w = cw * s, h = ch * s;
    const rect: [number, number, number, number] = [(W - w) / 2, top, w, h];
    const focus = P.focus as [number, number, number, number] | undefined;
    // a slow creep, then a dive into the region that matters: 0.5 s after its word (the eye goes there
    // first), over DUR.dive on EASE.enterSoft, held at least DUR.dwell (no room for that before the cut:
    // it creeps on instead)
    const at = (this.said(P.push) ?? this.ctx.start + 1.2) + 0.5;
    const k = at + DUR.dive + DUR.dwell <= this.ctx.end ? prog(t, at, at + DUR.dive, EASE.enterSoft) : 0;
    // (never enlarged past MAX_UPSCALE: a source the card already enlarges dives less, and stays sharp)
    const most = Math.max(1, MAX_UPSCALE / s);
    const zoom = Math.min(most, lerp(1.0 + 0.02 * (t - this.ctx.start), focus ? Math.min(1.5, Math.max(1, (cw / focus[2]) * 0.8)) : 1.15, k));
    const [x0, y0] = crop ? [crop[0], crop[1]] : [0, 0], c0: [number, number] = [x0 + cw / 2, y0 + ch / 2];
    // (the window the dive moves stays inside the crop: the beat shows the crop, never its neighbours)
    const hw = cw / zoom / 2, hh = ch / zoom / 2;
    return { rect, fit: 'contain', crop, zoom, focus: focus ? [clamp(lerp(c0[0], focus[0] + focus[2] / 2, k), x0 + hw, x0 + cw - hw), clamp(lerp(c0[1], focus[1] + focus[3] / 2, k), y0 + hh, y0 + ch - hh)] : undefined, radius: 10 };
  }

  /** The loupe at t: clear of its spot, toward the frame's middle (below a spot high on the page, above a low one), above the caption band. */
  private loupe(v: View, t: number): InsetOpts {
    const L = this.ctx.params.loupe, size = L.size ?? 170, [sx, sy] = toScreen(this.img, v, L.spot);
    const at: [number, number] = L.at ?? [clamp(sx + (sx < W / 2 ? 1 : -1) * 280, SAFE.left + size, SAFE.right - size), clamp(sy + (sy < (H * 760) / 1920 ? 1 : -1) * (size + 200), SAFE.top + size, READ_FOOT - size - 30)];
    return { spot: L.spot, at, size, mag: L.mag ?? 3, t, t0: this.said(L.word) };
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, P = this.ctx.params, m = this.img;
    const view = this.view(f.t);
    this.ground.render(r, out, { t: f.t, light: [W / 2, view.rect![1] + view.rect![3] / 2, 1100] });
    drawShadow(r, out, view.rect!, { radius: 10, soft: 70, opacity: 0.75 });
    drawMedia(r, out, m, view);
    // the loupe's lens over the page (its ring and leaders go on the layer)
    if (P.loupe) inset(r, out, m, view, this.loupe(view, f.t));
    if (this.layer.stale(this.layer.at(f))) {
      const tf = this.layer.at(f), c = this.layer.ctx, v = this.view(tf);
      // the marks are drawn on twos: their time steps at 12 fps while the camera moves at the film's rate
      const tm = cadence(tf, 2);
      // the loupe at the frame's own time (its lens is drawn under the layer, its ring and leaders on it)
      const lens = P.loupe ? insetGeom(m, v, this.loupe(v, tf)) : null;
      this.layer.clear();
      const S = (x: number, y: number) => toScreen(m, v, [x, y]);
      const box = ([x, y, w, h]: number[]): Rect => { const [a, b] = [S(x!, y!), S(x! + w!, y! + h!)]; return [a[0], a[1], b[0] - a[0], b[1] - a[1]]; };
      // the highlighted line on the screen (its marker goes on a layer of its own, under this one)
      const line = P.line ? box(P.line as number[]) : null;
      // the drain first: the rest of the page darkens round the hero region, and everything drawn after it (the
      // label, the marks, the callouts) keeps its light; the loupe's lens is kept out of it (2 px: under its rim),
      // and so is the highlighted line (its marker is under this layer: the drain would dim it)
      if (P.drain) {
        const [x, y, w, h] = P.drain.box as number[], [a, b] = [toScreen(m, v, [x!, y!]), toScreen(m, v, [x! + w!, y! + h!])];
        const keep: ([number, number, number] | Rect)[] = lens ? [[lens.at[0], lens.at[1], lens.r + 2]] : [];
        if (line) keep.push([line[0] - 8, line[1] - 4, line[2] + 16, line[3] + 8]);
        scrim(c, [a[0], a[1], b[0] - a[0], b[1] - a[1]], tf, this.said(P.drain.word), { radius: 6, keep });
      }
      if (this.label) drawStatement(c, this.label, tf, this.style);
      // the marks, on the source's pixels, kept on the card
      c.save();
      c.beginPath(); c.rect(...v.rect!); c.clip();
      // the source's own words under the captions are shaded (the marks go over the shade)
      if (v.rect![1] + v.rect![3] > CAPTIONS.top) captionShade(c, v.rect![0], v.rect![0] + v.rect![2]);
      // the highlighter on its own layer, kept on the card (composited under this one, blended with the source)
      this.marker.clear();
      if (line) {
        const mc = this.marker.ctx;
        mc.save(); mc.beginPath(); mc.rect(...v.rect!); mc.clip();
        highlight(mc, line, tm, this.said(P.lineWord));
        mc.restore();
      }
      this.marker.upload();
      if (P.ring) {
        const [x, y, rr] = P.ring as number[];
        const [cx, cy] = S(x!, y!), [ex] = S(x! + rr!, y!);
        circle(c, cx, cy, (ex - cx) * 1.25, (ex - cx) * 0.9, tm, this.said(P.ringWord), { until: this.said(P.ringUntil) });
      }
      // a selection travelling down the page's lines, each on its word
      if (P.lines) {
        const rows = (P.lines.rows as [number, number, number, number][]).map(([x, y, w, h]): [number, number, number, number] => {
          const [a, b] = [S(x, y), S(x + w, y + h)];
          return [a[0], a[1], b[0] - a[0], b[1] - a[1]];
        });
        travel(c, rows, (P.lines.words as string[]).map((w) => this.said(w)), tf, { on: 'bone' });
      }
      // ink bars over the fields as they are named (the bars ride the page with no lag: drawn at the frame's time)
      for (const [i, d] of ((P.redact ?? []) as { box: number[]; word: string; tag?: string }[]).entries()) {
        const [x, y, w, h] = d.box, [a, b] = [S(x!, y!), S(x! + w!, y! + h!)];
        // (the tag set for a light page, like the travelling selection: a dark page passes 'ink')
        redact(c, [a[0], a[1], b[0] - a[0], b[1] - a[1]], tf, this.said(d.word), { tag: i === P.redact.length - 1 ? d.tag : undefined, on: 'bone' });
      }
      c.restore();
      for (const co of (P.callouts ?? []) as { at: [number, number]; text: string; word: string; side?: string }[]) {
        const at = S(...co.at);
        const right = co.side ? co.side === 'right' : at[0] < W / 2;
        callout(c, at, [right ? Math.min(SAFE.right - 20, at[0] + 220) : Math.max(SAFE.left + 20, at[0] - 220), Math.min(READ_FOOT - 60, Math.max(v.rect![1] + 40, at[1] - 120))], co.text, tm, this.said(co.word));
      }
      // (the loupe's ring and leaders at the frame's own time, so they sit on the lens as it opens)
      if (lens) insetMarks(c, lens, tf);
      this.layer.upload();
    }
    if (P.line) this.ctx.comp.draw(r, this.marker.texture, out, markerBlend(this.light));
    this.ctx.comp.draw(r, this.layer.texture, out);
    return { bloom: 0.45 };
  }
}
