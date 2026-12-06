// EXAMPLE (a starting point, not a look): FIGURES COMPARED OR CHANGING OVER TIME, VALUE-TRUE, BUILT AS THEY ARE SAID. One chart, one
// point: the chart's narrative title (what it shows, as a claim: "Building near rivers grew 46%") lands on its word over
// a plot that is the picture, its blocks standing on a thin floor at the frame's foot (they run on under the caption
// band, their words held above it); every mark is a solid block with body (a lit face, a shaded side and top, grain or
// a paper stock, a contact shadow on the ground). A hero first or last and tallest breaks the composition: it stands
// up past the title's foot beside it (the title kept to the other columns) wherever every other block still stands
// clear under the title. Not a dashboard: no tick
// grid, axis words, legend or card; one chart, one point. The hero is the accent and its figure is set big in the film's key face; the rest recede into one
// deep tone, their figures small; each label sits in its block's foot. Each block rises with weight on the word that
// names it (6% past its value and settling, landing on its word; its figure counting up to the true value and stopping there); one
// with no word (the reference) stands from the cut, so the frame opens on the chart. The yardstick is drawn in: a
// known value as a heavy rule (`ref`), and the measured span from it (or from the first bar) to the hero (`span`),
// an architect's dimension beside the hero block carrying its figure.
// The chart's forms, picked by the data given: `bars` (figures compared, a year a bar for a change over time);
// `waterfall` (what is left: the start, its two biggest cuts, what is left); `ranks` (a leaderboard re-sorting on its
// word); a `rescale` (a newcomer shooting up through the frame's top, the scale catching up after).
// also: chart.ref(c, t, v, label, t0) (a known value drawn in as the yardstick); chart.span(c, t, from, to, rect, text, t0)
//   (the measured span between two values beside a block); chart.y(v) (a value's screen spot: pin a callout, a ring, a
//   logo or a cut-out to a data point, or key the camera on it); `fmtFigure(v, {unit, compact, lang})` (a figure set as
//   the chart sets it, outside the chart)
// options: Chart's `rect` (where it stands: a chart in a panel, a corner or a phone's content), `grow` (a block's rise, s)
//   and `wordsAbove` (the y its words keep above).
// params: { ground?: GroundKind (the sheet: default 'paper'), title?: string (at most 6 words), titleWord?: string, emphasis?: string[] (words of the title
//   in the accent), bars?: { label: string, value: number, word?: string (the block lands on it), hero?: boolean, figure?: string, image?: 'media/<file>' (material: the bar
//     is this photo or cut-out, cropped to its height), cap?: 'media/<cut-out>' (the real thing resting on the block's top: a stack of bills, a chip) }[] (2-6),
//   material?: string (the blocks' stock, a paper: card, kraft, newsprint, cream, white or slate, its fibre tinted to each block's tone; default a fine grain), source?: string | null (the facts' source, at most 80 characters, set under the floor; null: an
//     illustration with none; unset is listed in the BROWSER LOG),
//   max?: number (the scale's top; default the tallest block's level; a value below zero pulls the floor up to hold it),
//   unit?: string (a few letters the figures carry: '%', ' GW', '$'),
//   ref?: { value: number, label: string (at most 4 words), word?: string } (the yardstick: a known value drawn in as a heavy rule, its label and figure over its left end),
//   span?: { text: string (at most 8 characters: '+46%', '3x'), word?: string } (the measured span from ref's value, else the first bar's, to the hero's, beside the hero
//     (the hero first or last); default 0.3 s after the hero lands),
//   rescale?: { max: number, word: string } (the scale before it is `max`: the newcomer lands on the word at that scale, shooting out through the frame's top, and
//     0.4 s later the scale catches up to it, the blocks standing crushed small and the newcomer coming back into the frame),
//   ranks?: { after: { [label]: number }, word: string } (the bars as ranked rows instead, re-sorting on the
//     word as their values change: the movers lift, travel and land; a word not said inside the entry is warned and the revision lands mid-entry),
//   waterfall?: { label: string, value: number, word?: string, total?: boolean, hero?: boolean, figure?: string }[]
//     (what is left instead of the bars, 4 steps: the first a total, where it starts; its two biggest cuts, each hanging
//     from the level before on its word in a lighter tone with its figure on it, a rule carrying each level on; the last a
//     total, what is left, standing from the floor (the hero); past 4 steps it warns; an empty list is no waterfall; given
//     with ranks only the first of ranks, waterfall draws, the other warned) }
// The plot runs down to the floor at the frame's foot (BASE): every word (the title, the figures, the labels, the
// yardstick's) stays above y 1340, whatever the camera does (Chart's wordsAbove).
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D, W } from '../engine/gl';
import { SAFE, READ_FOOT } from '../engine/spoken';
import { layout, TYPE } from '../engine/type';
import { H, REEL } from '../format';
import { loadImage, mediaCanvas } from '../engine/media';
import { Cam2D, Ground, type GroundKind, Chart, drawStatement, statementBox, keyWords, fitKeyWords, boolParam, capText, fmtFigure, capSize, type BarDatum, type StatementStyle } from '../engine/graphics';
import type { PaperKind } from '../engine/graphics/props';
// the floor the blocks stand on (sheet px): a thin base at the frame's foot, the blocks the picture above it
const BASE = Math.round(H * 0.94);
// the label size (a figure 1.2 times it, the hero's 2.6): read on a phone
const LAB = 66;
const STOCKS = ['card', 'kraft', 'newsprint', 'cream', 'white', 'slate'];

export default class ExampleCharts extends Scene {
  private ground = new Ground({ kind: (this.ctx.params.ground as GroundKind) ?? 'paper' });
  private on = this.ground.on === 'ink' ? 'ink' as const : 'bone' as const;
  private layer = new Layer2D();
  private cam!: Cam2D;
  private chart!: Chart;
  private bars: (BarDatum & { total?: boolean })[] = [];
  private title: ReturnType<typeof keyWords> | null = null;
  private style: StatementStyle = { size: 120, x: SAFE.left, y: SAFE.top + 6, maxWidth: SAFE.right - SAFE.left, mode: 'wipe', emphasis: Array.isArray(this.ctx.params.emphasis) ? this.ctx.params.emphasis.filter((w: unknown): w is string => typeof w === 'string') : [], on: this.on, unsaid: 'hidden' };
  private ranks: { after: Record<string, number>; word: string } | null = null;
  private ranksAt = 0;
  private waterfall = false;
  private axesAt = 0;
  private ref: { value: number; label: string; at: number } | null = null;
  private span: { text: string; at: number | undefined; from: number; side: 'right' | 'left' } | null = null;

  override async init() {
    const P = this.ctx.params, s = this.ctx.start;
    this.axesAt = s + 0.1;
    // the title: hidden until its word (the floor and the reference stand from the cut, the frame opens composed),
    // landing on it; as big as two lines allow
    let top = SAFE.top;
    if (P.title) {
      this.title = keyWords(String(P.title), this.said(P.titleWord) ?? s + 0.3);
      this.style.size = fitKeyWords(this.title, this.style, { lines: 2, min: 72, max: 120 });
      top = statementBox(this.title, this.style)[3];
    }
    // (the camera's 3% creep carries the sheet's edges out: off 9:16 the plot is laid that much inside
    // the safe area, so its words stay in)
    const pad = REEL ? 0 : (W / 2 - SAFE.left) * (1 - 1 / 1.03);
    // (an empty waterfall is no waterfall: the bars beside it still draw)
    this.waterfall = Array.isArray(P.waterfall) && P.waterfall.length > 0;
    const rows = ((this.waterfall ? P.waterfall : Array.isArray(P.bars) ? P.bars : []) as { label: string; value: number; word?: string; hero?: boolean; figure?: string; total?: boolean; image?: string; cap?: string }[]);
    // (a documented boolean is a boolean: the string "false" is truthy and would make a total or a hero)
    rows.forEach((d, i) => { if (d && typeof d === 'object') { boolParam('example-charts', `${this.waterfall ? 'waterfall' : 'bars'}[${i}].total`, d.total ?? undefined); boolParam('example-charts', `${this.waterfall ? 'waterfall' : 'bars'}[${i}].hero`, d.hero ?? undefined); } });
    const data = rows.filter((d) => d && typeof d.label === 'string' && Number.isFinite(d.value));
    // (a malformed row is left out, said out loud: a dropped waterfall step moves every level after it)
    if (rows.length > data.length) console.warn(`example-charts: ${rows.length - data.length} ${this.waterfall ? 'waterfall' : 'bar'} row(s) have no string label or finite value and are left out`);
    if (this.waterfall) for (const d of [data[0], data[data.length - 1]]) if (d && d.total !== true) throw new Error(`example-charts: waterfall row "${d.label}" is a ${d === data[0] ? 'first' : 'last'} row without total: true; the first and last rows are totals`);
    if (data.length > 6) console.warn(`example-charts: ${data.length} rows; past 6 a phone shows slivers: merge the small ones`);
    const pic = async (url: unknown) => { try { return typeof url === 'string' && url ? mediaCanvas(await loadImage(url, { canvas: true })) : null; } catch (e) { console.warn(`example-charts: ${String(url)} could not be loaded (${(e as Error).message})`); return null; } };
    const fills = await Promise.all(data.map((d) => pic(d.image))), caps = await Promise.all(data.map((d) => pic(d.cap)));
    // (a waterfall's scale holds its largest running total, not its largest step)
    let run = 0;
    const levels = data.map((d) => (this.waterfall ? (run = d.total ? d.value : run + d.value) : d.value));
    const base = data.length ? Math.max(...levels) : 1;
    const rr = P.ranks && typeof P.ranks === 'object' ? P.ranks as Record<string, unknown> : null;
    if (rr?.after && typeof rr.after === 'object' && !Array.isArray(rr.after) && typeof rr.word === 'string') {
      const after = Object.fromEntries(Object.entries(rr.after).filter(([, v]) => Number.isFinite(v)).map(([k, v]) => [k, Number(v)]));
      if (Object.keys(after).length) this.ranks = { after, word: rr.word };
    }
    const modes = [this.ranks && 'ranks', this.waterfall && 'waterfall', !this.ranks && Array.isArray(P.bars) && P.bars.length && 'bars'].filter(Boolean);
    if (modes.length > 1) console.warn(`example-charts: ${modes.join(', ')} are alternatives: only ${modes[0]} is drawn, ${modes.slice(1).join(' and ')} ignored`);
    // (a revision's word: unsaid (absent, or not in the narration inside this entry) it lands mid-entry, named, never left unseen)
    const revised = (word: string | undefined, path: string) => this.said(word) ?? (console.warn(`example-charts: ${path} ${word ? `"${word}" is not said inside this entry` : 'is missing'}: the revision lands mid-entry`), s + (this.ctx.end - s) * 0.5);
    if (this.ranks) this.ranksAt = revised(this.ranks.word, 'ranks.word');
    // (a revision above the original peak widens the ranked scale with it: the figure and the block agree)
    const peak = this.ranks ? Math.max(base, ...Object.values(this.ranks.after)) : base;
    if (this.ranks) {
      const seen = new Set<string>(), dup: string[] = [];
      for (const d of data) { if (seen.has(d.label)) { if (!dup.includes(d.label)) dup.push(d.label); } else seen.add(d.label); }
      if (dup.length) console.warn(`example-charts: ranked label(s) used twice (${dup.slice(0, 3).join(', ')}${dup.length > 3 ? ', ...' : ''}): give every row a name of its own`);
    }
    const authored = Number.isFinite(Number(P.max)) && Number(P.max) > 0 ? Number(P.max) : undefined;
    const lowest = Math.min(0, ...levels);
    const max = authored ?? Math.max(peak, 1e-9), yLo = lowest < 0 ? lowest * 1.1 : 0;
    // the yardstick: a known value drawn in from the cut (or on its word)
    const rf = P.ref && typeof P.ref === 'object' && !this.ranks ? P.ref as Record<string, unknown> : null;
    if (rf && Number.isFinite(Number(rf.value)) && typeof rf.label === 'string') this.ref = { value: Number(rf.value), label: capText('example-charts', 'ref.label', rf.label, 32), at: this.said(rf.word as string | undefined) ?? this.axesAt + 0.15 };
    // the plot: under the title, down to the floor; the hero's figure and the blocks' top faces ride in its head room
    // (a hero's cap stands on its top: its figure rides over the cap, so the plot leaves the cap's height under the title)
    const heroCap = caps[data.findIndex((d) => d.hero)];
    let plotTop = top + (this.ranks ? 70 : 190 + (heroCap ? capSize(heroCap, (SAFE.right - SAFE.left) / Math.max(1, data.length))[1] : 0));
    const sp = P.span && typeof P.span === 'object' && !this.ranks && !this.waterfall ? P.span as Record<string, unknown> : null;
    const spanText = sp && typeof sp.text === 'string' ? capText('example-charts', 'span.text', sp.text, 8) : '';
    const hi = data.findIndex((d) => d.hero), side = hi === 0 && data.length > 1 ? 'left' as const : 'right' as const;
    if (spanText && hi > 0 && hi < data.length - 1) console.warn('example-charts: span stands beside the hero: with the hero in the middle it runs over its neighbour; put the hero first or last');
    // (a span stands beside the hero: the plot leaves it a gutter on that side, its figure free to run into the frame's margin)
    const gutter = spanText ? Math.max(0, layout(spanText, TYPE.key, LAB * 1.9).width + 76 - (side === 'right' ? W - 36 - SAFE.right : SAFE.left - 36)) : 0;
    const left = SAFE.left + pad + (side === 'left' ? gutter : 0), right = SAFE.right - pad - (side === 'right' ? gutter : 0);
    const rawR = P.rescale && typeof P.rescale === 'object' ? P.rescale as Record<string, unknown> : null;
    const rMax = Number(rawR?.max), R = rawR && typeof rawR.word === 'string' && Number.isFinite(rMax) && rMax > yLo ? { max: rMax, word: rawR.word } : null;
    // (the newcomer lands on the word at the old scale, out through the frame's top; the scale catches up 0.4 s later)
    const rw = R ? this.said(R.word) : undefined;
    const then = R ? { domain: [yLo, R.max] as [number, number], at: rw === undefined ? undefined : rw + 0.4, dur: 0.8 } : undefined;
    // the hero breaks the composition: first or last and the tallest, its top stands up past the title's foot beside it,
    // the title kept to the other columns, wherever every other block (its figure over it) still stands clear under the
    // title; else the plot stands under the full-width title
    if (this.title && !this.ranks && !this.waterfall && !R && authored === undefined && data.length > 1 && (hi === 0 || hi === data.length - 1) && lowest >= 0 && data[hi]!.value === peak && peak > 0) {
      const n = data.length, slot = (right - left - 12) / n, hx = left + 12 + slot * (hi + 0.5), hero = data[hi]!;
      const figW = Math.min(layout(hero.figure ?? fmtFigure(hero.value, { unit: String(P.unit ?? '') }), TYPE.key, LAB * 2.6).width, slot * 0.96 * 1.5);
      const reach = Math.max(slot / 2, figW / 2) + 40;
      const narrow: StatementStyle = hi === n - 1 ? { ...this.style, maxWidth: hx - reach - this.style.x } : { ...this.style, x: hx + reach, maxWidth: SAFE.right - hx - reach };
      if (narrow.maxWidth > W * 0.3) {
        narrow.size = fitKeyWords(this.title, narrow, { lines: 3, min: 64, max: 120 });
        const foot = statementBox(this.title, narrow)[3];
        const capH = caps[hi] ? capSize(caps[hi]!, slot)[1] : 0;
        const heroTop = SAFE.top + LAB * 2.6 * 0.8 + 50 + capH;
        const clear = data.every((d, i) => i === hi || BASE - (d.value / peak) * (BASE - heroTop) >= foot + LAB * 1.2 + 60 + (caps[i] ? capSize(caps[i]!, slot)[1] : 0));
        if (clear) { this.style = narrow; plotTop = heroTop; }
      }
    }
    const plot: [number, number, number, number] = this.ranks ? [left, plotTop, right - left, Math.max(120, READ_FOOT - 40 - plotTop)] : [left + 12, plotTop, right - left - 12, Math.max(180, BASE - plotTop)];
    // (a block past the scale's top runs out of the plot: a rescale's top counts, the newcomer that forces it arriving after it)
    if (peak > Math.max(max, R?.max ?? -Infinity)) console.warn(`example-charts: the tallest block (${peak}) passes the scale's top (${R?.max ?? max}): raise max or the blocks run past the plot`);
    const material = STOCKS.includes(String(P.material)) ? P.material as PaperKind : undefined;
    if (P.material !== undefined && !material) console.warn(`example-charts: material "${String(P.material)}" is not one of ${STOCKS.join(', ')}: the blocks keep their grain`);
    this.chart = new Chart(this.opts('Chart', { rect: plot, y: { domain: [yLo, max], unit: String(P.unit ?? ''), then }, on: this.on, label: LAB, material, wordsAbove: READ_FOOT - 12, source: P.source === null ? null : typeof P.source === 'string' ? capText('example-charts', 'source', P.source, 80) : undefined }));
    // a block lands on the word that names it (it starts REACH of its rise before); one with no word of its own (the
    // reference) stands from the cut, so the frame opens on the chart, and a hero with none lands 0.7 s in
    const g = this.chart.grow, lead = Chart.REACH * g;
    const t0s = data.map((d, i) => { const w = this.said(d.word); return w !== undefined ? Math.max(this.axesAt, w - lead) : d.hero ? s + 0.7 - lead : this.ranks ? this.axesAt + i * 0.08 : s - g; });
    this.bars = data.map((d, i) => ({ label: d.label, value: d.value, hero: d.hero, figure: d.figure, total: d.total, t0: t0s[i], fill: fills[i] ?? undefined, cap: caps[i] ?? undefined }));
    const hero = this.bars.find((b) => b.hero);
    if (spanText && hero) {
      const from = this.ref?.value ?? this.bars.find((b) => !b.hero)?.value;
      if (from === undefined) console.warn('example-charts: span has no reference to measure from (a ref, or a bar beside the hero): left out');
      else this.span = { text: spanText, at: this.said(sp!.word as string | undefined) ?? (hero.t0 ?? s) + g + 0.3, from, side };
    } else if (spanText) console.warn('example-charts: span needs a hero bar: left out');
    // the camera holds the frame as laid out (the chart fills it: a push would carry its words past the caption band
    // and the title), creeping 3% over the entry
    this.cam = new Cam2D([{ t: s, x: W / 2, y: H / 2, z: 1 }], { creep: 0.03 / Math.max(1, this.ctx.end - s) });
  }

  override dispose() { this.ground.dispose(); this.layer.texture.dispose(); }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer;
    this.ground.render(r, out, { t: f.t, cam: this.cam, light: [W / 2, (H * 1000) / 1920, 1000] });
    if (this.layer.stale(this.layer.at(f))) {
      const tf = this.layer.at(f), c = this.layer.ctx;
      this.layer.clear();
      if (this.title) drawStatement(c, this.title, tf, this.style);
      c.save();
      this.cam.apply(c, tf);
      if (this.ranks) this.chart.ranks(c, tf, this.bars, { after: this.ranks.after, at: this.ranksAt });
      else {
        this.chart.axes(c, tf, this.axesAt);
        if (this.ref) this.chart.ref(c, tf, this.ref.value, this.ref.label, this.ref.at);
        if (this.waterfall) this.chart.waterfall(c, tf, this.bars);
        else {
          const rects = this.chart.bars(c, tf, this.bars), i = this.bars.findIndex((b) => b.hero);
          if (this.span && i >= 0) this.chart.span(c, tf, this.span.from, this.bars[i]!.value, rects[i]!, this.span.text, this.span.at, { side: this.span.side });
        }
      }
      c.restore();
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, out);
    // (no glow: a page is lit, it does not shine)
    if (this.on === 'bone') return { ca: 0 };
  }
}
