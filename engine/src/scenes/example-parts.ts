// EXAMPLE (a starting point, not a look): ANY CAPTURE OR PHOTO, TAKEN APART INTO ITS OWN PIXELS AND PUT BACK. A capture on a flat ground (a chat
// thread, a checkout page, a chart image) shown whole from frame 0, then taken apart into its own pixels on the line's
// words and put back: every frame where every part is home is the source itself (partsOf, graphics/source.ts).
// params: { show: 'thread' | 'row' | 'chart' | 'photo' (with a lifted photo of the subject, 'photo': the thing itself is
//   the hero; a page's rows or bubbles when the line is about those words), image: 'media/<capture>', crop?: [x, y, w, h]
//   (source px: what the card must show; it is widened to fill the frame, exactly this on a phone), device?: 'phone' (a
//   phone's screen: set in its body, its corners round), label?: string (key words above the card, at most 6: what the
//   subject does, mid-action, a verb in it: 'The small ring trades speed for force', never a topic's name) + labelWord?: string, emphasis?: string[],
//   thread: { region: [x, y, w, h] (the bubbles), join?: number (default 8: each bubble one part, under
//     the gap between two), apartWord?: string (the
//     thread clears), word?: string (the first bubble lands), endWord?: string (the last lands), link?: [x, y] (source
//     px: the bubble that lifts out), liftWord?: string, backWord?: string, note?: string (its tag) },
//   row: { region: [x, y, w, h] (the table's rows, and the lines under them that make room), at: [x, y] (source px: the
//     row that lifts out; on a capture with its parts measured, inside the part that shows HOW the subject works, which
//     lifts whole: the thing the label itself names, so the cut lands on it (a label about the claims points at a
//     claim, one about a layer at that layer's row); a figure of the subject first when the page has one (a diagram, a
//     photo, a table: the page is cropped to it and it fills the width), else the page's own sentence of what it does
//     (a repository's About), a code block, a table's row of figures; never a file in a list, a tab, a button, a
//     heading or a name; a block narrow enough to read large, under about 800 px wide: a paragraph across a whole
//     article lifts too small to read, its photo is the hero then), splitWord?: string (the block lifts out and the
//     page comes apart round it), word?: string (the page closes up behind it: say it 1.2 s or more after
//     splitWord), backWord?: string (it goes home; leave it out to hold it to the line's end), note?: string,
//     retype?: { region: [x, y, w, h], at: [x, y], clearWord?: string, word?: string } },
//   chart: { plot: [x, y, w, h] (the bars, down to the baseline, not the axis), axis?: 'y' | 'x' (upright bars, the
//     default, or bars along x), labels?: [x, y, w, h] (the printed
//     figures above the bars), apartWord?: string (every bar sinks), word?: string (the first grows back), endWord?:
//     string (the last lands: say it 2 s or more after word, so the regrow is seen), value?: number (the last bar's
//     figure as the chart or its page prints it: the counter lands on it with its bar; leave it out when the material
//     does not say it, never a guess), unit?: string, prefix?: string (a currency sign before it), chip?: string, lens?: true (a loupe in the top left corner enlarging the bar that last landed: only for an inspection beat, off by default), step?: [from, to]
//     (bar indices, default first and last: the growth lifted out of the later bar), liftWord?: string,
//     backWord?: string, note?: string },
//   photo: { word?: string (the subject peels off its print), backWord?: string (it drops home), note?: string (what the
//     subject is or does, 1-4 words: its tag, an arrow drawn to the subject itself) }: the lift gate's <photo>.cut.png
//     and .plate.png beside the photo (a photo of the subject itself: the material's lifted photo) }
// A page (row, thread) off a phone is the frame: cut round what it must show, edge to edge, that down to the picture's
// foot (FLOOR, over the caption band) and the page running on under the band to the frame's foot (enlarged up
// to 1.6x), its key words light on a shade over its top. A photo or a phone stands on the material itself, blurred and
// darkened, cut to fill the frame from under the key words to the picture's foot, round what it must show (the
// subject kept whole across), enlarged up to 1.6x: never a small card on a bare ground. A part that lifts out goes home from its backWord
// over the rest of the line (up to 2.4 s): it hangs, then drops, its shadow still offset, so no still is a settled slide.
// Stills (photo, thread): one while the part is up (1.5 s or more after its word, before backWord), one once it is
// home (1.5 s after backWord). Row stills: one while the page is apart (0.4 s or more after splitWord, before word),
// one while the block is up (1.5 s or more after word, before backWord).
// thread: the bubbles leave (bottom first) and come back one by one in their real order, each popping from its own
// corner, then the link's bubble lifts out (to bare ground on a phone, else as the frame's hero, as a row does), its
// recess left in the thread. row: on splitWord the page comes apart along the blank seams between its blocks, the
// other bands parting away from the block's own band (ringed in the accent) over a dark gap, each on its own shadow;
// on word they close up and the named row lifts out of the page as the card it sits on, flying to the middle of the
// frame as its hero (a page with no seams: on word, 2.6 s into the line at the latest). The hero is as large as the safe
// area takes it (its pixels up to 1.6x, never soft), sharp on its own shadow, the page out of focus and
// dimmed under it with the hole it left, pushing in slowly while it is up; a measured block of 2-8 lines (a list, a paragraph) comes apart
// into its lines, each its own layer lifting off in turn into one left-aligned column, going home one after another (a
// line too wide to read large is cut at word spaces into pieces that stack in order; of a block too long to read large,
// the run of pieces round what the label names lifts, the rest staying in the page); the total's
// real figure is erased and types itself back. chart: the chart is the page: set edge to edge on its own paper (the
// colour of the page off its plot), which fills the frame, the label a headline over it; the chart runs down to the
// picture's foot, its counter under the key words (beside it on a wide frame). Every bar sinks into its baseline at once, then they regrow from
// their own pixels left to right (more than six as a wave, about three at once), a hairline and a lit tip in the
// accent riding the bar growing back, at its foot a tag of the x label it is over, each printed figure landing with its
// bar (gridlines and a legend's swatches stay put). A chart of lines or areas plays like a live feed: its front runs
// back to the start, the chart after it held flat at the front's own values, then plays the data forward to its end
// under the hairline and its tag. With `lens`, in the chart's top left corner a lens enlarges the bar that last landed from its own
// pixels, a leader to it, resting on the last; on a played chart it rides the front on the top series, the data read
// as it plays, and rests on its end. With a value, the counter rolls with the bars (with a played chart, the whole
// play) and lands on its frame, large under the key words; then the growth since the first bar lifts out of a copy of the last one (it stays whole, the step
// outlined) and lands on the end of the first, hatched: the difference shown (bars only). Its stills: one while the
// chart comes back (1.5 s or more after word, before endWord) and one once the last part has landed. Its label is
// what this chart itself plots, in its own terms (its title's subject and what its bars show), never a claim it does
// not plot.
// photo: the photo whole, then its subject peels off its own print toward the camera, 10% larger, cut round its body
// (a cord or a strand left printed) with one white die-cut edge and its shadow on the print, the two breathing apart in
// small loops, an arrow drawn by hand from its tag to the subject; from backWord it goes home whole, hanging, then
// dropping into its socket. Every lifted part names itself on its tag.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D, W, H } from '../engine/gl';
import { loadImage, drawMedia, drawShadow, mediaCanvas, lumaUnder, MAX_UPSCALE, type Media, type View } from '../engine/media';
import { READ_FOOT, SAFE } from '../engine/spoken';
import { clamp, DUR, EASE, STAGGER } from '../engine/util';
import { swatch } from '../engine/graphics/swatch';
import { logEnter } from '../engine/motionlog';
import { Ground, subjectOf, peelPhoto, peelMarks, type PeelPose, drawStatement, keyWords, fitKeyWords, statementBox, drawFigure, rollValue, partsOf, barsOf, partAt, arrival, regrowK, assemble, lift, partTag, drawTag, tagW, stepOf, writeBack, regrow, isNum, type Parts, type Part, type LiftPose, type StatementStyle } from '../engine/graphics';
/** This scene's own floor: its words end 24 px over READ_FOOT (the safe area's foot on 9:16, over the caption band). */
const FLOOR = READ_FOOT - 24;

type Rect = [number, number, number, number];
/** The card's width and where the picture may run down to; a phone's body round its screen, and their corners. */
const CARD_W = W - 80, BODY = 18, SCREEN_R = 46;
/** A wide frame sets a chart's counter beside it (left), never over it or under the caption band. */
const WIDE = W > H;
/** On a wide frame, where a chart with a counter starts (its counter in the room to its left). */
const CHART_X = SAFE.left + 440;
/** The depth of the key words' shade over a full-bleed page under their foot, px: the page shows from there down. */
const SHADE = 140;
/** A chart's counter, set over the chart under the key words (beside it on a wide frame). */
const TALL_FIG = 170;
/** The lens a chart's landed bars are enlarged in, inset in the chart's top left corner. */
const ZOOM_R = 150;
/** How far apart a lifted block's lines stand, px. */
const SPREAD = 22;
/** The most a capture or photo is enlarged on its card (a little past MAX_UPSCALE: a photo's grain, still sharp). */
const UP = 1.6;

type RGB = [number, number, number];

/**
 * A chart's paper: the commonest colour (5 bits a channel, then its mean) of the picture off its plot, where only the page
 * and its words are; the picture's border when the plot is nearly all of it. Never the commonest edge colour alone: a
 * dark band run to the picture's edges is the chart's data, not its page.
 */
function paperOf(m: Media, plot: Rect): RGB {
  const d = mediaCanvas(m).getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, m.w, m.h).data;
  const [px, py, pw, ph] = plot, off = (x: number, y: number) => x < px || y < py || x >= px + pw || y >= py + ph;
  const tally = (pick: (x: number, y: number) => boolean) => {
    const bins = new Map<number, number[]>();
    let n = 0;
    for (let y = 0; y < m.h; y += 2) for (let x = 0; x < m.w; x += 2) {
      if (!pick(x, y)) continue;
      const o = (y * m.w + x) * 4, k = ((d[o]! >> 3) << 10) | ((d[o + 1]! >> 3) << 5) | (d[o + 2]! >> 3), e = bins.get(k) ?? bins.set(k, [0, 0, 0, 0]).get(k)!;
      e[0]!++; e[1]! += d[o]!; e[2]! += d[o + 1]!; e[3]! += d[o + 2]!; n++;
    }
    return { bins, n };
  };
  let { bins, n } = tally(off);
  if (n < 0.05 * (m.w * m.h) / 4) ({ bins, n } = tally((x, y) => x < 2 || y < 2 || x >= m.w - 2 || y >= m.h - 2));
  const top = [...bins.values()].sort((a, b) => b[0]! - a[0]!)[0] ?? [1, 255, 255, 255];
  return [Math.round(top[1]! / top[0]!), Math.round(top[2]! / top[0]!), Math.round(top[3]! / top[0]!)];
}

/**
 * A series' ink at a pixel: a colour of its own (its channels' spread over 12, never the grey of a rule, an axis or type)
 * well off the page's paper (a tinted paper is no series).
 */
const coloured = (d: Uint8ClampedArray, o: number, bg: RGB) =>
  Math.max(d[o]!, d[o + 1]!, d[o + 2]!) - Math.min(d[o]!, d[o + 1]!, d[o + 2]!) > 12 && Math.max(Math.abs(d[o]! - bg[0]), Math.abs(d[o + 1]! - bg[1]), Math.abs(d[o + 2]! - bg[2])) > 40;

/**
 * The box a line's or an area's data fills in the plot (source px, [x0, y0, x1, y1]): the columns and rows with coloured
 * ink in it (a series, never an axis, its rules or its type), else the plot's own.
 */
function dataBox(m: Media, [px, py, pw, ph]: Rect, bg: RGB): [number, number, number, number] {
  const d = mediaCanvas(m).getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, m.w, m.h).data;
  const X0 = Math.max(0, px), X1 = Math.min(m.w, px + pw), Y0 = Math.max(0, py), Y1 = Math.min(m.h, py + ph);
  const cols = new Uint32Array(X1 - X0), rows = new Uint32Array(Y1 - Y0);
  for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) if (coloured(d, (y * m.w + x) * 4, bg)) { cols[x - X0]!++; rows[y - Y0]!++; }
  const xs = [...cols.keys()].filter((i) => cols[i]! >= Math.max(2, 0.01 * (Y1 - Y0))), ys = [...rows.keys()].filter((i) => rows[i]! >= 2);
  if (!xs.length || !ys.length) return [X0, Y0, X1 - 1, Y1];
  const x0 = X0 + xs[0]!, x1 = X0 + xs[xs.length - 1]!;
  let y0 = Y0 + ys[0]!, y1 = Y0 + ys[ys.length - 1]! + 1;
  // (a grey or black band of the data, no colour of its own, run on from the coloured rows at the data's either end)
  const solid = (x: number, y: number) => { const o = (y * m.w + x) * 4; return Math.max(Math.abs(d[o]! - bg[0]), Math.abs(d[o + 1]! - bg[1]), Math.abs(d[o + 2]! - bg[2])) > 80; };
  for (const x of [Math.min(x0 + 2, x1), Math.max(x1 - 2, x0)]) {
    while (y1 < Y1 && solid(x, y1)) y1++;
    while (y0 > Y0 && solid(x, y0 - 1)) y0--;
  }
  return [x0, y0, x1, y1];
}

/**
 * A line chart's end (source px): the top of the saturated ink (a series' colour, never the grey of its rules and type)
 * in the rightmost column of the plot that has any, the highest series' last value; null when the plot has no colour.
 */
function lineEnd(m: Media, [px, py, pw, ph]: Rect): [number, number] | null {
  const d = mediaCanvas(m).getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, m.w, m.h).data;
  for (let x = Math.min(m.w, px + pw) - 1; x >= Math.max(0, px); x--) for (let y = Math.max(0, py); y < Math.min(m.h, py + ph); y++) {
    const o = (y * m.w + x) * 4;
    if (Math.max(d[o]!, d[o + 1]!, d[o + 2]!) - Math.min(d[o]!, d[o + 1]!, d[o + 2]!) > 60) return [x, y];
  }
  return null;
}

/**
 * A patch of a picture's paper (source px, 5 x 5 inside a flat 7 x 7, so a frame filled from it shows no edge): the one
 * closest in colour to `bg`, the flattest the paper has (flat to 1/255, else to its grain: 3, then 6), else null.
 */
function paperAt(m: Media, bg: RGB): Rect | null {
  const d = mediaCanvas(m).getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, m.w, m.h).data;
  const far = (i: number, c: RGB) => Math.max(Math.abs(d[i * 4]! - c[0]), Math.abs(d[i * 4 + 1]! - c[1]), Math.abs(d[i * 4 + 2]! - c[2]));
  for (const [grain, near] of [[1, 7], [3, 10], [6, 14]] as const) {
    let best: Rect | null = null, bd: number = near;
    for (let y = 3; y < m.h - 3 && bd > 0; y += 3) for (let x = 3; x < m.w - 3 && bd > 0; x += 3) {
      const i = y * m.w + x, e = far(i, bg);
      if (e >= bd) continue;
      const c: RGB = [d[i * 4]!, d[i * 4 + 1]!, d[i * 4 + 2]!];
      let flat = true;
      for (let v = -3; v <= 3 && flat; v++) for (let u = -3; u <= 3 && flat; u++) flat = far(i + v * m.w + u, c) <= grain;
      if (flat) { bd = e; best = [x - 2, y - 2, 5, 5]; }
    }
    if (best) return best;
  }
  return null;
}

/**
 * The labels printed in a strip of a picture (source px, the x axis's years or names under a plot): runs of columns
 * with ink off the paper, joined across gaps of up to 10 px, each its box.
 */
function labelsIn(m: Media, [rx, ry, rw, rh]: Rect, bg: RGB): Rect[] {
  const d = mediaCanvas(m).getContext('2d', { willReadFrequently: true })!.getImageData(rx, ry, rw, rh).data;
  const ink = (x: number, y: number) => { const o = (y * rw + x) * 4; return Math.max(Math.abs(d[o]! - bg[0]), Math.abs(d[o + 1]! - bg[1]), Math.abs(d[o + 2]! - bg[2])) > 48; };
  // (only the first line of type under the plot: a source line or a footer under it is never a label)
  // (a row of type, never a rule run across the plot)
  const row = (y: number) => { let n = 0; for (let x = 0; x < rw; x++) if (ink(x, y)) n++; return n > 0 && n < 0.6 * rw; };
  // (a line of type is 6 px tall at least: a stray pixel or two off the plot's foot is none)
  let top = 0, foot = 0;
  while (top < rh) {
    while (top < rh && !row(top)) top++;
    foot = top;
    while (foot < rh && row(foot)) foot++;
    if (foot - top >= 6) break;
    top = foot;
  }
  const out: Rect[] = [];
  let x0 = -1, x1 = -1, y0 = rh, y1 = -1;
  for (let x = 0; x <= rw; x++) {
    let col = false;
    if (x < rw) for (let y = top; y < foot; y++) if (ink(x, y)) { col = true; y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (col) { if (x0 < 0) x0 = x; x1 = x; continue; }
    if (x0 >= 0 && (x - x1 > 10 || x === rw)) { out.push([rx + x0, ry + y0, x1 - x0 + 1, y1 - y0 + 1]); x0 = -1; y0 = rh; y1 = -1; }
  }
  return out.filter((b) => b[3] >= 6 && b[2] <= 200);
}

/** What of a picture is ink (source px): the box of its pixels off its paper (past its grain), 24 px round it. */
function inkBox(m: Media, bg: RGB): Rect {
  const d = mediaCanvas(m).getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, m.w, m.h).data;
  const at = (x: number, y: number) => (y * m.w + x) * 4;
  let x0 = m.w, y0 = m.h, x1 = -1, y1 = -1;
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    const o = at(x, y);
    if (Math.max(Math.abs(d[o]! - bg[0]!), Math.abs(d[o + 1]! - bg[1]!), Math.abs(d[o + 2]! - bg[2]!)) > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return [0, 0, m.w, m.h];
  const l = Math.max(0, x0 - 24), t = Math.max(0, y0 - 24);
  return [l, t, Math.min(m.w, x1 + 25) - l, Math.min(m.h, y1 + 25) - t];
}

/**
 * The measured block of a capture under a source point (its `<name>.boxes.json`): the largest that holds the point and
 * is under 30% of the page and no icon (a paragraph, a code block, a figure, a table's row, not the column round it).
 */
function blockAt(m: Media, at: unknown): Rect | null {
  if (!Array.isArray(at) || !m.boxes?.length) return null;
  const [x, y] = at.map(Number) as [number, number];
  const hits = m.boxes.filter((b) => b.role !== 'icon' && b.box[2] * b.box[3] < 0.3 * m.w * m.h && x >= b.box[0] && y >= b.box[1] && x <= b.box[0] + b.box[2] && y <= b.box[1] + b.box[3]);
  return hits.sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3])[0]?.box ?? null;
}

/** The rect round two rects (source px). */
function union(a: Rect, b: Rect): Rect {
  const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]);
  return [x, y, Math.max(a[0] + a[2], b[0] + b[2]) - x, Math.max(a[1] + a[3], b[1] + b[3]) - y];
}

/**
 * A measured block's lines as the page measured them: the boxes inside it (no icon, none round another, under half
 * its height) gathered into rows (a box whose middle is above the row's foot joins it), each row the rect round its
 * boxes. Empty when it holds none.
 */
function rowsIn(m: Media, b: Rect): Rect[] {
  const inside = (q: Rect, o: Rect) => q[0] >= o[0] && q[1] >= o[1] && q[0] + q[2] <= o[0] + o[2] && q[1] + q[3] <= o[1] + o[3];
  // (its leaves under half its height: a list's cell round its items, a header beside them, are not a line)
  const kids = (m.boxes ?? []).filter((q) => q.role !== 'icon').map((q) => q.box as Rect).filter((q) => q[3] < b[3] / 2 && inside(q, b));
  const leaves = kids.filter((q) => !kids.some((o) => o[2] * o[3] < q[2] * q[3] && inside(o, q)));
  const rows: Rect[] = [];
  for (const q of leaves.sort((x, y) => x[1] - y[1])) {
    const last = rows[rows.length - 1];
    if (last && q[1] + q[3] / 2 < last[1] + last[3]) rows[rows.length - 1] = union(last, q);
    else rows.push(q);
  }
  return rows;
}

/**
 * A page's bands: its crop (source px) cut across at blank seams (rows of one colour 8 px or more deep, between its
 * blocks), one band to about 260 screen px of its `tall` (3 to 7), never through `keep` (the block that lifts).
 * Empty when it has fewer than two seams.
 */
function bandsOf(m: Media, crop: Rect, keep: Rect | null, tall: number): [number, number][] {
  const [cx, cy, cw, ch] = crop.map(Math.round) as Rect, d = mediaCanvas(m).getContext('2d', { willReadFrequently: true })!.getImageData(cx, cy, cw, ch).data;
  // (a blank row: the same as the row above it all the way across, a card's edges and a page's ground running on)
  const blank = (y: number) => { if (y < 1) return false; const o = y * cw * 4; for (let x = 0; x < cw; x += 2) { const i = o + x * 4, j = i - cw * 4; if (Math.abs(d[i]! - d[j]!) + Math.abs(d[i + 1]! - d[j + 1]!) + Math.abs(d[i + 2]! - d[j + 2]!) > 9) return false; } return true; };
  const seams: number[] = [];
  for (let y = 0, run = 0; y <= ch; y++) {
    if (y < ch && blank(y)) { run++; continue; }
    const mid = cy + y - run / 2;
    if (run >= 8 && y - run > 0 && y < ch && !(keep && mid > keep[1] - 4 && mid < keep[1] + keep[3] + 4)) seams.push(mid);
    run = 0;
  }
  const n = clamp(Math.round(tall / 260), 3, 7), cuts: number[] = [];
  for (let j = 1; j < n; j++) {
    const at = cy + (ch * j) / n, best = seams.filter((q) => !cuts.includes(q) && Math.abs(q - at) < ch / (2 * n)).sort((a, b) => Math.abs(a - at) - Math.abs(b - at))[0];
    if (best !== undefined) cuts.push(best);
  }
  if (cuts.length < 2) return [];
  const ys = [cy, ...cuts.sort((a, b) => a - b), cy + ch];
  return ys.slice(1).map((y, i) => [ys[i]!, y]);
}

/**
 * A line of words (source px) cut into `n` pieces at its word spaces (its widest blank columns, 4 px or more), each cut
 * the space nearest its share of the width; fewer when it has fewer spaces.
 */
function piecesOf(m: Media, row: Rect, n: number): Rect[] {
  const [x0, y0, w, h] = row.map(Math.round) as Rect;
  if (n < 2 || w < 8 || h < 2) return [row];
  const d = mediaCanvas(m).getContext('2d', { willReadFrequently: true })!.getImageData(x0, y0, w, h).data;
  const blank = (x: number) => { for (let y = 1; y < h; y++) { const i = (y * w + x) * 4, j = x * 4; if (Math.abs(d[i]! - d[j]!) + Math.abs(d[i + 1]! - d[j + 1]!) + Math.abs(d[i + 2]! - d[j + 2]!) > 30) return false; } return true; };
  const runs: [number, number][] = [];
  for (let x = 0, run = 0; x <= w; x++) {
    if (x < w && blank(x)) { run++; continue; }
    if (run && x - run > 0 && x < w) runs.push([x - run / 2, run]);
    run = 0;
  }
  // (a word's space: one of the line's widest gaps, about the tenth widest of its spaces and letter gaps)
  const sorted = runs.map((g) => g[1]).sort((a, b) => a - b), word = Math.max(4, 0.8 * (sorted[Math.floor(0.9 * sorted.length)] ?? 0));
  const gaps = runs.filter((g) => g[1] >= word).map((g) => g[0]);
  const at = [0];
  for (let k = 1; k < n; k++) {
    const g = gaps.filter((x) => x > at[at.length - 1]! + w / (2 * n)).sort((a, b) => Math.abs(a - (k * w) / n) - Math.abs(b - (k * w) / n))[0];
    if (g !== undefined && g < w - w / (2 * n)) at.push(g);
  }
  at.push(w);
  return at.slice(1).map((x, i) => [row[0] + at[i]!, row[1], x - at[i]!, row[3]] as Rect);
}

/** Where this kit's hero stands on screen at rest per view, its room's top and the box its ground covers (tests/heroRoom.test.js). */
export function heroRoom(): Record<string, { hero: [number, number, number, number]; top: number; ground: [number, number, number, number] }> {
  // (a 3:4 photo with no key words, fitted as init fits a card: as large as the room from the safe top to the picture's
  // foot takes it, centred down it, on its own blurred material over the whole frame)
  const cw = 1200, ch = 1600, k = Math.min(CARD_W / cw, (FLOOR - SAFE.top) / ch, UP), w = cw * k, h = ch * k;
  const top = SAFE.top + Math.max(0, (FLOOR - SAFE.top - h) / 2);
  return { photo: { hero: [(W - w) / 2, top, (W + w) / 2, top + h], top: SAFE.top, ground: [0, 0, W, H] } };
}

export default class ExampleParts extends Scene {
  private img!: Media;
  private ground = new Ground();
  private layer = new Layer2D();
  /** A phone's body round its screen, drawn once under the picture (so a lifted part rides over its rim). */
  private shell: Layer2D | null = null;
  private ps!: Parts;
  /** The row mode's figure that types itself back, the chart's printed figures. */
  private second: Parts | null = null;
  /**
   * A line's or an area's chart played forward (source px): `x0`..`x1` its data's columns, `y0`..`y1` its rows;
   * from `back` the front runs back to its start, every column after it held at the front's own values, and from
   * `from` to `to` it plays the data forward again.
   */
  private sweep: { x0: number; x1: number; y0: number; y1: number; back: number; from: number; to: number } | null = null;
  /** The held column's canvas (one px wide, the front's colours). */
  private heldCol: HTMLCanvasElement | null = null;
  /** A chart's x labels under its plot (source px): the regrow's front carries the one it is over in a tag. */
  private ticks: Rect[] = [];
  private named: Part | null = null;
  /** The chart's shorter bar the step is set on. */
  private onto: Part | null = null;
  private retyped: Part | null = null;
  /** A capture's measured block that lifts whole (row mode), source px. */
  private block: Rect | null = null;
  /** Where a lifted row or bubble goes: its travel (screen px) and scale, the frame's hero. */
  private hero: { to: [number, number]; scale: number } | null = null;
  /** A measured block's lines (2 to 8, wide ones cut at word spaces), each lifted as its own layer, one after another, stacked apart. */
  private lines: Part[] = [];
  /** Each line's travel into the hero's column (screen px). */
  private lineGo: [number, number][] = [];
  /** A page off a phone fills the frame edge to edge, its key words on a shade over its top. */
  private bleed = false;
  /** The foot of what stands above the picture (its key words), screen px. */
  private headY = SAFE.top;
  /** A full-bleed page's bands (source px rows [y0, y1] of its crop, cut at the blank seams between its blocks). */
  private bands: [number, number][] = [];
  /** The band that holds the block, as drawn this frame (screen px), and how far apart: it is ringed in the accent. */
  private lit: { rect: Rect; k: number } | null = null;
  private step: Rect | null = null;
  /** A chart's bars: when each leaves and grows back, and how long each takes. */
  private leave: number[] = [];
  private grows: number[] = [];
  private growDur: number = DUR.build;
  /** A chart's page: a pixel of its own paper (source px), the frame filled with it so the chart is the page, not a card on one. */
  private page: Rect | null = null;
  /** A chart's paper colour, and its counter's baseline (the counter set over it under the key words, beside it on a wide frame). */
  private paper: RGB = [255, 255, 255];
  private figY: number | null = null;
  private fit: Rect | null = null;
  /** The backdrop's exposure: the material's own blur held as dark as a dim room (0.03 linear), whatever its light. */
  private dark = 0.3;
  private title: ReturnType<typeof keyWords> | null = null;
  private style: StatementStyle = { size: 80, x: SAFE.left, y: SAFE.top, maxWidth: SAFE.right - SAFE.left, mode: 'wipe', emphasis: this.ctx.params.emphasis, on: 'bone', unsaid: 'hidden' };
  /** The card's rect: as wide as the frame allows, the title and the card centred together on the frame (every card's foot at the picture's, over the caption band). */
  private card: Rect = [60, SAFE.top, CARD_W, 1200];
  /** The chart's lens: the landed bar's own pixels enlarged in a ring (its circle, screen px), its point. */
  private closeups: { at: [number, number]; note: string; x: number; y: number; r: number; t0: number; t1: number }[] = [];

  override async init() {
    const P = this.ctx.params, s = this.ctx.start;
    // (its canvas copy: the parts are read from its pixels once, here)
    this.img = await loadImage(P.image, { canvas: true });
    let head = 0;
    // (a phone on a wide frame stands at the right, its key words in the column to its left, so it stands whole)
    const side = WIDE && P.device === 'phone' && P.show !== 'chart';
    if (side) this.style.maxWidth = (SAFE.right - SAFE.left) * 0.42;
    // (on the material's own darkened blur, the key words are light)
    if (P.show !== 'chart') {
      this.style.on = 'ink';
      this.dark = clamp(0.03 / Math.max(0.01, lumaUnder(this.img, { fit: 'cover' }, [0, 0, W, H]) ?? 0.1), 0.04, 0.5);
    }
    if (P.label) {
      this.title = keyWords(String(P.label), this.said(P.labelWord) ?? s + 0.2);
      // (a chart's headline is set as large as a report's: two lines if it needs them)
      this.style.size = P.show === 'chart' ? fitKeyWords(this.title, this.style, { lines: 2, min: 64, max: 118 }) : fitKeyWords(this.title, this.style, { lines: 2, min: 60, max: 100 });
      head = statementBox(this.title, this.style)[3] - SAFE.top + 40;
    }
    // (a chart given no crop is cut in to its ink: its own margins of paper would only shrink it on the page)
    if (P.show === 'chart') {
      this.paper = paperOf(this.img, P.chart.plot as Rect);
      if (!P.crop) this.fit = inkBox(this.img, this.paper);
      // (the key words and the counter take the paper's ink: light on a dark page)
      const [pr, pg, pb] = this.paper;
      if ((0.2126 * pr + 0.7152 * pg + 0.0722 * pb) / 255 < 0.4) this.style.on = 'ink';
    }
    if (P.show === 'photo') {
      // (the lift gate's files beside the photo: the subject's cut and the plate under it)
      const base = String(P.image).replace(/\.[a-z]+$/i, '');
      const [cut, plate] = await Promise.all([loadImage(`${base}.cut.png`, { canvas: true }), loadImage(`${base}.plate.png`, { canvas: true })]);
      this.ps = subjectOf(this.img, cut, plate);
    }
    // (every card ends at the picture's foot, over the caption band: only the ground runs on under it. A chart's counter
    // stands over it under the key words, or to its left on a wide frame)
    const foot = FLOOR;
    if (P.show === 'chart' && isNum(P.chart.value)) { this.figY = SAFE.top + head + TALL_FIG * 0.8; if (!WIDE) head += TALL_FIG + 30; }
    const besideFig = WIDE && this.figY !== null;
    if (P.show === 'row') this.block = blockAt(this.img, P.row?.at);
    this.bleed = (P.show === 'row' || P.show === 'thread') && !this.body();
    if (this.bleed) {
      // (the page is the frame: what it must show fitted in the room under the key words' shade down to the picture's
      // foot, no more enlarged than UP, running on under the shade above and under the caption band to the frame's foot)
      this.headY = SAFE.top + head - 28;
      const room = foot - this.headY - SHADE / 2;
      this.fit = this.fill(room, W);
      // (a page too short to fill the room at its full width is taken closer, to fill it down to the picture's foot,
      // cut in at its sides round the part that lifts: a page larger than the frame, never a band of it on bare ground)
      let crop = this.crop(), k = Math.min(W / crop[2], room / crop[3], UP);
      const m = this.img, deep = Math.min(UP, (room + SHADE / 2) / Math.min(m.h, crop[3] + crop[1]));
      if (crop[3] * k < room && deep > k) {
        const at = (P.row?.at ?? P.thread?.link) as [number, number] | undefined, w = W / deep, cx = Array.isArray(at) ? Number(at[0]) : crop[0] + crop[2] / 2;
        crop = [clamp(cx - w / 2, 0, m.w - w), crop[1], w, Math.min(m.h - crop[1], room / deep)];
        this.fit = crop;
        k = deep;
      }
      const ch = crop[3] * k;
      // (its top right under the key words' shade, never a field of ground between; the crop grown up the page under
      // the shade, as far as the page goes)
      // (and on down the page under the caption band, as far as the page goes: the band's ground is the page itself)
      const top = Math.min(foot - ch, this.headY + SHADE / 2), up = Math.min(crop[1], top / k), down = Math.min(this.img.h - crop[1] - crop[3], (H - top - ch) / k);
      this.fit = [crop[0], crop[1] - up, crop[2], crop[3] + up + down];
      this.card = [(W - crop[2] * k) / 2, top - up * k, crop[2] * k, ch + (up + down) * k];
    } else {
      if (P.show !== 'chart' && !this.body()) this.fit = this.fill(foot - SAFE.top - head);
      // (beside its words a phone keeps the frame's margin under it too)
      const colX = SAFE.left + (SAFE.right - SAFE.left) * 0.47, below = foot;
      if (side) head = 0;
      const b = this.body(), crop = this.crop(), k = Math.min(((besideFig ? SAFE.right - CHART_X : side ? SAFE.right - colX : P.show === 'chart' ? W : CARD_W) - 2 * b) / crop[2], (below - SAFE.top - head - 2 * b) / crop[3], P.show === 'chart' ? Infinity : UP), h = crop[3] * k;
      // (the key words over the card, the two centred down the frame together, so no field of ground is left under them)
      const top = SAFE.top + Math.max(0, (below - SAFE.top - head - h - 2 * b) / 2);
      this.style.y = top;
      this.card = [besideFig ? CHART_X + (SAFE.right - CHART_X - crop[2] * k) / 2 : side ? colX + (SAFE.right - colX - crop[2] * k) / 2 : (W - crop[2] * k) / 2, top + head + b, crop[2] * k, h];
      if (this.figY !== null) this.figY += top - SAFE.top;
      // (beside the chart, the counter stands at its middle)
      if (besideFig) this.figY = this.card[1] + this.card[3] * 0.45;
      this.headY = this.card[1] - b - 12;
    }
    if (P.show === 'chart') {
      const C = P.chart;
      // (the plot a few px wider and taller than given, never past its baseline: a bar on the box's edge is still a bar)
      const [px, py, pw, ph] = C.plot as Rect, pad = 10, plot: Rect = C.axis === 'x' ? [px, py - pad, pw + pad, ph + 2 * pad] : [px - pad, py - pad, pw + 2 * pad, ph + pad];
      this.ps = barsOf(this.img, plot, { axis: C.axis, bg: this.paper });
      // (a chart of lines or areas plays forward like a live feed: its front runs back to the start, the chart after it
      // held flat at the front's values, then plays the data on to its end. A line's runs read as "bars" too, so bars
      // are only what is solid: two or more parts that fill their boxes, most of the ink between them)
      const area = (q: Part) => q.area, solid = this.ps.parts.filter((q) => q.area >= 0.6 * q.box[2] * q.box[3]);
      if (C.axis !== 'x' && (solid.length < 2 || solid.reduce((n, q) => n + area(q), 0) < 0.8 * this.ps.parts.reduce((n, q) => n + area(q), 0))) {
        const [x0, y0, x1, y1] = dataBox(this.img, [px, py, pw, ph], this.paper), from = this.said(C.word) ?? s + 1.4;
        this.sweep = { x0, x1, y0, y1, back: Math.min(this.said(C.apartWord) ?? s + 0.5, from - 0.3), from, to: Math.max(from + 1, this.said(C.endWord) ?? s + 3) };
        logEnter('chart', 'build', this.sweep.from, this.sweep.to, { via: 'sweep' });
      }
      this.page = paperAt(this.img, this.paper);
      // every bar down together (the plot cleared in under 0.4 s), then back one after another from the word to the end word
      const n = this.ps.parts.length, apart = this.said(C.apartWord) ?? s + 0.5;
      this.leave = this.ps.parts.map((_, i) => apart + i * Math.min(STAGGER.item, 0.4 / Math.max(1, n)));
      this.grows = arrival(this.ps.parts, { t0: this.said(C.word) ?? s + 1.4, t1: this.said(C.endWord) ?? s + 3 });
      // (many bars come back as a wave: about three rising at once, never one bar alone on a bare plot)
      if (!this.sweep && n > 6) this.growDur = Math.max(DUR.build, (3 * (this.grows[n - 1]! - this.grows[0]!)) / (n - 1));
      // (the x axis's labels under the plot, when it prints them: the front's playhead tag)
      const ty = py + ph + 2, th = Math.min(56, this.img.h - ty);
      if (C.axis !== 'x' && th > 12) this.ticks = labelsIn(this.img, [Math.max(0, px - pad), ty, Math.min(this.img.w - Math.max(0, px - pad), pw + 2 * pad), th], this.paper);
      // (the printed figures: the plot's dark words over the bars; tol 0.15 leaves the pale gridlines in the plate)
      if (C.labels) this.second = partsOf(this.img, { region: C.labels, join: 8, tol: 0.15, keep: (p) => p.box[3] < 48 && p.box[2] < 300 });
      const bars = this.ps.parts, [a, b] = (C.step as [number, number] | undefined) ?? [0, bars.length - 1];
      // (a line or an area has no step of its own to lift: the chart plays forward, and that is the move)
      if (!this.sweep) {
        this.named = bars[b] ?? null;
        this.onto = bars[a] ?? null;
        this.step = bars[a] && bars[b] ? stepOf(this.ps, bars[a]!, bars[b]!) : null;
      }
      // the lens: the bar that last landed, its own pixels enlarged (it rides the regrow, a leader to the bar, and rests
      // on the last), inset in the chart's top left corner
      const first = Math.min(...this.grows.filter((x) => Number.isFinite(x))) + this.growDur, r = ZOOM_R;
      // (a line's or an area's lens rides its front from the moment it plays, on its top series, the data read as it is
      // played and resting on its end)
      const at = this.sweep ? lineEnd(this.img, plot) : bars[0] ? this.tipOf(bars[0]) : null;
      const t0 = this.sweep ? this.sweep.from : first;
      // (an inset, never a second hero: the chart is the picture, its rising corner (top left) the emptiest)
      if (C.lens === true && at && Number.isFinite(t0)) this.closeups = [{ at, note: '', x: this.card[0] + 24 + r, y: this.card[1] + 24 + r, r, t0, t1: Infinity }];
    } else if (P.show === 'row') {
      const R = P.row;
      // (a measured block lifts whole; else each line of the table one row: its label and its figure joined across)
      const b = this.block;
      // (a block of several lines is taken apart into them, each its own layer; one line, or more than 8, lifts whole)
      // (its lines: the rows the page measured in it, else its own lines of ink)
      const rows = b ? rowsIn(this.img, b) : [];
      let pieced = false, lines = !b ? null : rows.length >= 2 && rows.length <= 8 ? partsOf(this.img, { region: b, boxes: rows.map((box) => ({ box })), read: 6 }) : partsOf(this.img, { region: b, join: [720, 8], read: 6 });
      // (lines too wide to read large in the frame are cut at word spaces into pieces that stack in order; of a block
      // too long to read large, the run of pieces round what the label names lifts, the rest stay in the page)
      if (lines && lines.parts.length >= 2 && lines.parts.length <= 8) {
        const kc = this.card[2] / this.crop()[2], wide = SAFE.right - SAFE.left - 40, room = FLOOR - (this.headY + 70);
        let cut = lines.parts.flatMap((q) => piecesOf(this.img, q.box, Math.ceil((q.box[2] * kc * 1.1 + 32) / wide)));
        const tall = (q: Rect) => (q[3] * kc + 24) * 1.1 + SPREAD;
        if (cut.reduce((a, q) => a + tall(q), 0) > room + SPREAD) {
          const mid = (q: Rect) => Math.hypot(q[0] + q[2] / 2 - R.at[0], q[1] + q[3] / 2 - R.at[1]);
          let i0 = cut.reduce((bi, q, i) => (mid(q) < mid(cut[bi]!) ? i : bi), 0), i1 = i0 + 1, h = tall(cut[i0]!);
          for (let grew = true; grew; ) {
            grew = false;
            if (i1 < cut.length && h + tall(cut[i1]!) <= room + SPREAD) { h += tall(cut[i1++]!); grew = true; }
            if (i0 > 0 && h + tall(cut[i0 - 1]!) <= room + SPREAD) { h += tall(cut[--i0]!); grew = true; }
          }
          cut = cut.slice(i0, i1);
        }
        if (cut.length !== lines.parts.length || cut.some((q, i) => q !== lines!.parts[i]!.box)) { lines.dispose(); lines = partsOf(this.img, { region: b!, boxes: cut.map((box) => ({ box })), read: 6 }); pieced = true; }
      }
      if (lines && lines.parts.length >= 2 && lines.parts.length <= (pieced ? 16 : 8)) { this.ps = lines; this.lines = lines.parts; }
      else this.ps = partsOf(this.img, b ? { region: union(R.region, b), boxes: [{ box: b }], read: 6 } : { region: R.region, join: [720, 8], read: 6 });
      this.named = this.lines[0] ?? partAt(this.ps, R.at[0], R.at[1]) ?? (b ? this.ps.parts[0] ?? null : null);
      // (nothing named: the lift never runs and the row sits still with no word of why)
      if (!this.named) console.warn(`example-parts: row.at [${R.at[0]}, ${R.at[1]}] lands on no block of the page: nothing is lifted`);
      if (R.retype) {
        this.second = partsOf(this.img, { region: R.retype.region, join: 10, read: 2 });
        this.retyped = partAt(this.second, R.retype.at[0], R.retype.at[1]);
      }
    } else if (P.show === 'thread') {
      const T = P.thread;
      this.ps = partsOf(this.img, { region: T.region, join: T.join ?? 8, read: 8 });
      if (T.link) this.named = partAt(this.ps, T.link[0], T.link[1]);
    }
    if (this.bleed && P.show === 'row') this.bands = bandsOf(this.img, this.crop(), this.block ?? this.named?.box ?? null, this.card[3]);
    if (this.named && P.show !== 'chart' && !this.body()) this.hero = this.lines.length ? this.column() : this.heroOf(this.named.box);
  }
  override dispose() { this.ground.dispose(); this.layer.texture.dispose(); this.shell?.texture.dispose(); this.ps?.dispose(); this.second?.dispose(); }

  /** What stands above the card (its key words, the counter): a lifted part keeps clear of it. */
  private head(): Rect[] { return [[0, 0, W, this.headY]]; }

  /** The phone's body round the screen (px), when the capture is one. */
  private body(): number { return this.ctx.params.device === 'phone' ? BODY : 0; }

  /**
   * A lifted row or bubble (`box`, source px) as the frame's hero: in the middle of the frame
   * between the key words and the picture's foot, as large as the safe area takes its card (its pixels up to UP, room
   * left for its push while up).
   */
  private heroOf(box: Rect): { to: [number, number]; scale: number } {
    const [x0, y0] = this.toCard([box[0], box[1]]), [x1, y1] = this.toCard([box[0] + box[2], box[1] + box[3]]);
    const top = this.headY + 70, bottom = FLOOR, w = x1 - x0 + 32, h = y1 - y0 + 24, room = bottom - top;
    // (as large as it fits, at least 5% up unless that will not fit; one wider than the safe area keeps to the frame)
    const fit = Math.min(Math.max(SAFE.right - SAFE.left - 40, Math.min(W - 60, w)) / (1.05 * w), room / (1.05 * h));
    // (one wider than the frame is set down to fit it whole, never cut at the frame's edge)
    const scale = Math.max(Math.min(1, fit), Math.min(fit, Math.max(1.05, (UP * box[2]) / (x1 - x0)))), sw = w * scale, sh = h * scale;
    // (its middle: the safe area's, or the frame's when it is wider; its top under the key words when it is taller than the room)
    const cx = sw > SAFE.right - SAFE.left - 40 ? W / 2 : (SAFE.left + SAFE.right) / 2, cy = Math.max(top + sh / 2, (top + bottom) / 2 - Math.max(0, sh - (bottom - top)) / 2);
    return { to: [cx - (x0 + x1) / 2, cy - (y0 + y1) / 2], scale };
  }

  /**
   * A lifted block's lines as the hero: one column in their order, left-aligned, SPREAD apart, as large as the room
   * between the key words and the picture's foot takes it (their pixels up to UP), centred in the safe area. Each line's
   * travel is in `lineTo`.
   */
  private column(): { to: [number, number]; scale: number } {
    const kc = this.card[2] / this.crop()[2], ws = this.lines.map((q) => q.box[2] * kc + 32), hs = this.lines.map((q) => q.box[3] * kc + 24), n = this.lines.length;
    const top = this.headY + 70, bottom = FLOOR, cw = Math.max(...ws), chs = hs.reduce((a, v) => a + v, 0);
    const scale = Math.max(0.6, Math.min((SAFE.right - SAFE.left - 40) / cw, (bottom - top - SPREAD * (n - 1)) / chs, UP / kc));
    const x0 = (SAFE.left + SAFE.right) / 2 - (cw * scale) / 2, y0 = Math.max(top, (top + bottom) / 2 - (chs * scale + SPREAD * (n - 1)) / 2);
    let y = y0;
    this.lineGo = this.lines.map((q, i) => {
      const home = this.toCard([q.box[0] + q.box[2] / 2, q.box[1] + q.box[3] / 2]), at: [number, number] = [x0 + (ws[i]! * scale) / 2, y + (hs[i]! * scale) / 2];
      y += hs[i]! * scale + SPREAD;
      return [at[0] - home[0], at[1] - home[1]];
    });
    return { to: this.lineGo[0] ?? [0, 0], scale };
  }

  /** Line `i` of a lifted block: its travel into the hero's column. */
  private lineTo(i: number): [number, number] { return this.lineGo[i] ?? [0, 0]; }

  /** A hero's lift options: its travel and scale, lifted straight off (never torn or pulled), the page dimmed under it. */
  private heroLift() { return this.hero ? { ...this.hero, gesture: 'lift' as const, dim: 0.35 } : {}; }

  /** The page's apart (0..1) at t: from splitWord over 0.5 s, held, closing up behind the hero in 0.4 s on word. */
  private apartK(t: number): number {
    const [a, w] = this.apartSpan();
    return !this.bands.length ? 0 : EASE.enter(clamp((t - a) / 0.5)) * (1 - EASE.move(clamp((t - w) / 0.4)));
  }

  /** The page's apart: from splitWord (else 0.4 s after the key words' word) to word (else 1.4 s on). */
  private apartSpan(): [number, number] {
    const R = this.ctx.params.row ?? {}, a = this.said(R.splitWord) ?? (this.said(this.ctx.params.labelWord) ?? this.ctx.start) + 0.4;
    return [a, this.said(R.word) ?? a + 1.4];
  }

  /**
   * When the block lifts: on word, as the page's bands close round it (the page apart first, then the block up); with
   * no bands, on word but never after 2.6 s into the line, so it is up and off its slot whatever the cue words say.
   */
  private liftAt(): number {
    const s = this.ctx.start;
    return this.bands.length ? this.apartSpan()[1] : Math.min(s + 2.6, this.said(this.ctx.params.row?.word) ?? s + 0.9);
  }

  /** When the lifted block goes home: on backWord, else held to 0.6 s before the line's end (never before 1.5 s up). */
  private homeAt(): number {
    const b = this.said(this.ctx.params.row?.backWord);
    return Math.max(this.liftAt() + 1.5, b ?? this.ctx.end - 0.6);
  }

  /**
   * The page in its bands, `k` of the way apart round the band that holds the block (it stays where it is, the block's
   * hole in it): the others part away from it over a dark gap, each on its shadow, turned a little; the block's band
   * ringed. `focus` (0..1) takes them out of focus and down in light behind the hero.
   */
  private drawBands(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View, k: number, focus: number) {
    const crop = this.crop(), [X, Y, Wc, Hc] = this.card, sc = Wc / crop[2], z = view.zoom ?? 1, c: [number, number] = [X + Wc / 2, Y + Hc / 2];
    const keep = this.block ?? this.named?.box, home = Math.max(0, this.bands.findIndex(([y0, y1]) => !!keep && keep[1] < y1 && keep[1] + keep[3] > y0));
    this.lit = null;
    drawShadow(r, out, [-100, -100, W + 200, H + 200], { soft: 0, opacity: 0.86 * k, offset: [0, 0] });
    this.bands.forEach(([y0, y1], i) => {
      const d = i - home, off = Math.sign(d) * (40 + 30 * Math.abs(d)) * k, dx = d ? (i % 2 ? 1 : -1) * 30 * k : 0, y = Y + (y0 - crop[1]) * sc;
      const rect: Rect = [c[0] + (X - c[0]) * z + dx, c[1] + (y - c[1]) * z + off, Wc * z, (y1 - y0) * sc * z];
      drawShadow(r, out, rect, { soft: 34, opacity: 0.6 * k, offset: [0, 16 * k] });
      drawMedia(r, out, this.img, { rect, fit: 'contain', crop: [crop[0], y0, crop[2], y1 - y0], blur: 2.6 * focus, grade: { exposure: 1 - 0.45 * focus } });
      if (i === home && keep) this.lit = { rect, k };
    });
  }

  /** How far the hero is up at t (0..1): in over its lift, out as its last line lands home. */
  private heroUp(t: number): number {
    const P = this.ctx.params, s = this.ctx.start, R = P.row ?? {}, T = P.thread ?? {};
    if (!this.hero || !this.named) return 0;
    const [t0, t1] = P.show === 'row' ? [this.liftAt(), this.homeAt()] : [this.said(T.liftWord) ?? s + 3.8, this.said(T.backWord) ?? s + 5.6];
    const end = t1 + clamp(this.ctx.end - t1 - 0.1, 0.45, 2.4);
    return EASE.enter(clamp((t - t0) / 0.5)) * (1 - EASE.move(clamp((t - t1) / Math.max(0.3, end - t1))));
  }

  private crop(): Rect { const m = this.img; return this.fit ?? (this.ctx.params.crop as Rect | undefined) ?? [0, 0, m.w, m.h]; }

  /**
   * The card's crop (source px) that fills the frame's room (`room` px tall under the key words, CARD_W wide): tall
   * enough for what it must show and no more enlarged than UP, round its middle. A page keeps what it must show whole
   * across (its words); a photo's subject may run off its sides (the frame cuts it, as a print does).
   */
  private fill(room: number, wide = CARD_W): Rect {
    const P = this.ctx.params, m = this.img, aspect = wide / room;
    const given = (P.show === 'photo' ? this.ps.parts[0]?.box : P.crop ?? (P.show === 'row' ? P.row?.region : P.thread?.region)) as Rect | undefined;
    const ok: Rect = Array.isArray(given) && given.length === 4 && given.every(isNum) ? (given.map(Number) as Rect) : [0, 0, m.w, m.h];
    // (a block that lifts as the hero: the page round it is its backdrop, its whole height round the block, so the page
    // reads as itself and the block leaves it for twice its size)
    const must = this.block ?? ok, figure = !!this.block && (m.boxes ?? []).some((q) => q.role === 'image' && q.box[0] >= must[0] - 2 && q.box[1] >= must[1] - 2 && q.box[0] + q.box[2] <= must[0] + must[2] + 2 && q.box[1] + q.box[3] <= must[1] + must[3] + 2);
    // (a page's words keep a margin from the frame's edges: 6% of their width each side, as far as the page goes)
    const across = P.show === 'photo' ? must[2] : must[2] * 1.12;
    // (a block of words keeps its whole page round it; a figure is cropped to, filling the width)
    let h = this.block && !figure ? m.h : Math.min(m.h, Math.max(must[3], wide / UP / aspect)), w = Math.min(m.w, h * aspect);
    // (a full-bleed page is as wide as its words: a region taller than the room is cut round the part that lifts, so
    // its words are never shrunk to fit)
    if (this.bleed && (!this.block || figure)) { w = Math.min(m.w, Math.max(across, wide / UP)); h = Math.min(m.h, w / aspect); }
    else if (w < across) { w = Math.min(m.w, across); h = Math.min(m.h, w / aspect); }
    const at = P.row?.at ?? P.thread?.link, cy = h < must[3] && Array.isArray(at) && isNum(at[1]) ? Number(at[1]) : must[1] + must[3] / 2;
    return [clamp(must[0] + must[2] / 2 - w / 2, 0, m.w - w), clamp(cy - h / 2, 0, m.h - h), w, h];
  }

  /** A close-up's size at t (0..1): popping on one after another while the photo reads whole, going as the subject lands back. */
  private pop(t: number, q: { t0: number; t1: number }) {
    const k = EASE.pop(clamp((t - q.t0) / 0.35)) * (1 - EASE.move(clamp((t - q.t1 - 0.2) / 0.35)));
    return k < 0.01 ? 0 : k;
  }

  /** Each close-up's white ring, the leader from it to its part on the print (a dot there) and its name on its tag. */
  private closeupMarks(c: CanvasRenderingContext2D, t: number) {
    const crop = this.crop(), k = this.card[2] / crop[2];
    this.closeups.forEach((q) => {
      const a = this.pop(t, q), rr = q.r * a;
      if (a <= 0) return;
      const px = this.card[0] + (q.at[0] - crop[0]) * k, py = this.card[1] + (q.at[1] - crop[1]) * k, ang = Math.atan2(py - q.y, px - q.x);
      c.save();
      c.globalAlpha = Math.min(1, a);
      // (a white ring on a print; on a chart's own page its ink, as the chart draws its rules)
      const ink = this.page ? swatch(this.style.on ?? 'bone').type(0.85) : '#F4F1EA';
      c.strokeStyle = ink; c.lineWidth = this.page ? 5 : 9;
      c.beginPath(); c.arc(q.x, q.y, rr + 3, 0, Math.PI * 2); c.stroke();
      c.lineWidth = 3;
      c.beginPath(); c.moveTo(q.x + Math.cos(ang) * (rr + 8), q.y + Math.sin(ang) * (rr + 8)); c.lineTo(px, py); c.stroke();
      c.fillStyle = ink; c.beginPath(); c.arc(px, py, 7, 0, Math.PI * 2); c.fill();
      c.restore();
      if (a >= 1 && q.note) drawTag(c, q.note, q.x - tagW(q.note) / 2, q.y + q.r + 16);
    });
  }

  /** The regrow's front: a hairline down the plot at the bar growing back, its tip lit in the accent as it rises. */
  private front(c: CanvasRenderingContext2D, t: number) {
    const sw = swatch(this.style.on ?? 'bone');
    if (this.sweep) {
      // (a played chart: the hairline down the plot at its front, from the run back until the data is played to its end)
      const w = this.sweep, x = this.sweepX(t);
      if (t < w.back || t >= w.to) return;
      const a = this.toCard([x, w.y0 - 12]), b = this.toCard([x, w.y1]);
      c.save(); c.strokeStyle = sw.accent(0.85); c.lineWidth = 3;
      c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
      c.restore();
      this.playhead(c, x, b, sw);
      return;
    }
    const g = this.growing(t);
    if (!g) return;
    const [bx, by, bw, bh] = g.part.box, along = this.ctx.params.chart?.axis === 'x';
    const tip = this.toCard(along ? [bx + bw * g.k, by + bh / 2] : [bx + bw / 2, by + bh * (1 - g.k)]);
    const [a, b] = along ? [this.toCard([bx, by - 30]), this.toCard([bx, by + bh + 30])] : [this.toCard([bx + bw / 2, by - 30]), this.toCard([bx + bw / 2, by + bh])];
    c.save();
    c.strokeStyle = sw.accent(0.85); c.lineWidth = 3;
    c.beginPath();
    if (along) { c.moveTo(tip[0], a[1]); c.lineTo(tip[0], b[1]); } else { c.moveTo(a[0], Math.min(a[1], tip[1] - 40)); c.lineTo(b[0], b[1]); }
    c.stroke();
    const glow = c.createRadialGradient(tip[0], tip[1], 0, tip[0], tip[1], 34);
    glow.addColorStop(0, sw.accent(0.9)); glow.addColorStop(1, sw.accent(0));
    c.fillStyle = glow; c.beginPath(); c.arc(tip[0], tip[1], 34, 0, Math.PI * 2); c.fill();
    c.fillStyle = sw.accent(1); c.beginPath(); c.arc(tip[0], tip[1], 9, 0, Math.PI * 2); c.fill();
    c.restore();
    if (!along) this.playhead(c, bx + bw / 2, b, sw);
  }

  /**
   * The front's playhead tag at the foot of its hairline (`foot`, screen px): the x label the front is over (or last
   * passed), its own printed pixels enlarged in a box of the page's paper, edged in the accent.
   */
  private playhead(c: CanvasRenderingContext2D, fx: number, foot: [number, number], sw: ReturnType<typeof swatch>) {
    const near = this.ticks.reduce<Rect | null>((m, q) => (Math.abs(q[0] + q[2] / 2 - fx) < (m ? Math.abs(m[0] + m[2] / 2 - fx) : Infinity) ? q : m), null);
    if (!near) return;
    const k = (this.card[2] / this.crop()[2]) * 1.3, [lx, ly, lw, lh] = near, w = lw * k + 20, h = lh * k + 14, x = foot[0] - w / 2, y = foot[1] + 6;
    c.save();
    c.fillStyle = `rgb(${this.paper.join(',')})`; c.strokeStyle = sw.accent(1); c.lineWidth = 2.5;
    c.beginPath(); c.roundRect(x, y, w, h, 6); c.fill(); c.stroke();
    c.drawImage(mediaCanvas(this.img), lx, ly, lw, lh, x + 10, y + 7, lw * k, lh * k);
    c.restore();
  }

  /** When the chart's last bar lands, so its counter starts rolling with it. */
  private counterAt() {
    return this.sweep ? this.sweep.to - this.growDur : this.grows[this.grows.length - 1] ?? this.ctx.start + 3;
  }

  /** Where a played chart's front is at t (source px): at its end while the chart reads whole, run back, then played on. */
  private sweepX(t: number): number {
    const { x0, x1, back, from, to } = this.sweep!;
    const k = t < back ? 1 : t < from ? 1 - EASE.move(clamp((t - back) / Math.min(0.45, from - back))) : EASE.move(clamp((t - from) / (to - from)));
    return x0 + (x1 - x0) * k;
  }

  /**
   * A played chart after its front: each row held at the front's own colour (its coloured ink; a rule, an axis or type
   * there the paper), the data not yet played flat ahead of it.
   */
  private held(c: CanvasRenderingContext2D, t: number) {
    const w = this.sweep!, x = clamp(Math.round(this.sweepX(t)), w.x0 + 2, w.x1), h = w.y1 - w.y0;
    if (this.sweepX(t) >= w.x1 || h <= 0) return;
    const src = mediaCanvas(this.img).getContext('2d', { willReadFrequently: true })!.getImageData(x, w.y0, 1, h), d = src.data;
    // (a series' ink stays: its colour, or a grey band's solid run 8 px or more down the column; a rule or type the paper)
    const bg = this.paper, off = (y: number) => Math.max(Math.abs(d[y * 4]! - bg[0]), Math.abs(d[y * 4 + 1]! - bg[1]), Math.abs(d[y * 4 + 2]! - bg[2])) > 80;
    const keep = new Uint8Array(h);
    for (let y = 0; y < h; ) {
      let e = y;
      while (e < h && off(e)) e++;
      if (e - y >= 8) keep.fill(1, y, e);
      y = Math.max(e, y + 1);
    }
    for (let y = 0; y < h; y++) if (!keep[y] && !coloured(d, y * 4, bg)) { d.set(bg, y * 4); d[y * 4 + 3] = 255; }
    const col = (this.heldCol ??= document.createElement('canvas'));
    col.width = 1; col.height = h;
    col.getContext('2d')!.putImageData(src, 0, 0);
    const a = this.toCard([x, w.y0]), b = this.toCard([w.x1 + 1, w.y1]);
    c.drawImage(col, 0, 0, 1, h, a[0], a[1], b[0] - a[0], b[1] - a[1]);
  }

  /** How far a lens enlarges its source: as far as the pixels stay sharp. */
  private lensScale() {
    return Math.min(MAX_UPSCALE, (2.2 * this.card[2]) / this.crop()[2]);
  }

  /** A played chart's top series at a column (source px): the first coloured ink down it, over 5 columns, else the data's middle. */
  private topAt(x: number): number {
    const w = this.sweep!, x0 = clamp(Math.round(x) - 2, 0, this.img.w - 5), d = mediaCanvas(this.img).getContext('2d', { willReadFrequently: true })!.getImageData(x0, w.y0, 5, w.y1 - w.y0).data;
    const tops: number[] = [];
    for (let i = 0; i < 5; i++) for (let y = 0; y < w.y1 - w.y0; y++) if (coloured(d, (y * 5 + i) * 4, this.paper)) { tops.push(w.y0 + y); break; }
    return tops.length ? tops.reduce((a, b) => a + b, 0) / tops.length : (w.y0 + w.y1) / 2;
  }

  /**
   * A played chart's lens at t: it rides the front on its top series, the played pixels left of it and the held column
   * after it enlarged, as the chart shows them; resting on the data's end once played.
   */
  private playedLens(c: CanvasRenderingContext2D, q: (typeof this.closeups)[number], t: number) {
    const k = this.pop(t, q), rr = q.r * k, w = this.sweep!;
    if (k <= 0) return;
    const x = clamp(this.sweepX(t), w.x0 + 2, w.x1);
    const rs = q.r / this.lensScale();
    // (a little under the top series: the window mostly the data, its top edge in the upper part)
    q.at = [x, Math.min(this.topAt(x) + 0.35 * rs, w.y1)];
    const sc = this.lensScale() * k, [sx, sy] = [q.at[0] - rs, q.at[1] - rs], img = mediaCanvas(this.img);
    c.save();
    c.beginPath(); c.arc(q.x, q.y, rr, 0, Math.PI * 2); c.clip();
    c.fillStyle = `rgb(${this.paper.join(',')})`; c.fillRect(q.x - rr, q.y - rr, 2 * rr, 2 * rr);
    c.drawImage(img, sx, sy, 2 * rs, 2 * rs, q.x - rr, q.y - rr, 2 * rr, 2 * rr);
    // (after the front, the held column over the data's rows: the data not yet played, flat)
    const fx = Math.round(this.sweepX(t)), ya = Math.max(sy, w.y0), yb = Math.min(sy + 2 * rs, w.y1);
    if (this.heldCol && fx < w.x1 && yb > ya) {
      const dx = q.x - rr + (fx - sx) * sc, ex = q.x - rr + (w.x1 + 1 - sx) * sc;
      c.drawImage(this.heldCol, 0, ya - w.y0, 1, yb - ya, dx, q.y - rr + (ya - sy) * sc, ex - dx, (yb - ya) * sc);
    }
    c.restore();
  }

  /** The card: the crop in full, creeping 0.6% a second; a chart's page held still, edge to edge, its marks registered to it. */
  private view(t: number): View {
    if (this.page) return { rect: this.card, fit: 'contain', crop: this.crop() };
    return { rect: this.card, fit: 'contain', crop: this.crop(), zoom: 1 + 0.006 * Math.max(0, t - this.ctx.start), radius: this.body() ? SCREEN_R : this.bleed ? 0 : 18 };
  }

  /** A bar's tip (source px): the top middle of an upright bar or strip, the end of one along x. */
  private tipOf(q: Part): [number, number] {
    return this.ctx.params.chart?.axis === 'x' ? [q.box[0] + q.box[2] - Math.min(q.box[2] / 2, 24), q.box[1] + q.box[3] / 2] : [q.box[0] + q.box[2] / 2, q.box[1] + Math.min(q.box[3] / 2, 24)];
  }

  /** A source point on screen (a chart's page is held still: no creep to follow). */
  private toCard([x, y]: [number, number]): [number, number] {
    const c = this.crop(), k = this.card[2] / c[2];
    return [this.card[0] + (x - c[0]) * k, this.card[1] + (y - c[1]) * k];
  }

  /** The bar growing back at t (the latest started, not yet landed) and how far up it is, or null. */
  private growing(t: number): { part: Part; k: number } | null {
    let i = -1;
    this.grows.forEach((a, j) => { if (t >= a && t < a + this.growDur && (i < 0 || a >= this.grows[i]!)) i = j; });
    if (i < 0) return null;
    const a = this.grows[i]!;
    return { part: this.ps.parts[i]!, k: regrowK(t, a, this.growDur) };
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, P = this.ctx.params, s = this.ctx.start, view = this.view(f.t);
    // (a chart is its own page; anything else stands on its own material, blurred and darkened, drifting in)
    if (P.show === 'chart') this.ground.render(r, out, { t: f.t, light: [W / 2, view.rect![1] + view.rect![3] / 2, 1100] });
    // (round a full-bleed page that does not reach the frame's edges, its blur at its own light: the page running on)
    else drawMedia(r, out, this.img, { fit: 'cover', blur: 5, zoom: 1.12 + 0.012 * Math.max(0, f.t - s), grade: { exposure: this.bleed ? 0.8 : this.dark, sat: 0.8 } });
    // (a part sent home takes the rest of the line, or up to the next move, at most 1.2 s: it hangs, then drops, home by
    // the still 1.5 s after its backWord, so the two stills show it up and the picture whole again)
    const home = (t1: number, next = this.ctx.end) => clamp(next - t1 - 0.1, 0.45, 1.2);
    const b = this.body(), c0 = this.card, shell: Rect = [c0[0] - b, c0[1] - b, c0[2] + 2 * b, c0[3] + 2 * b];
    if (!this.page) drawShadow(r, out, shell, { radius: (view.radius ?? 0) + b, soft: 70, opacity: 0.7 });
    // (a chart's page: the frame filled with a pixel of its own paper, drawn as the chart is, so the two meet unseen)
    if (this.page) drawMedia(r, out, this.img, { rect: [0, 0, W, H], fit: 'cover', crop: this.page });
    // (a phone's body: near black, its rim lit)
    if (b && !this.shell) {
      this.shell = new Layer2D();
      const c = this.shell.ctx, [x, y, w, h] = shell;
      this.shell.clear();
      c.fillStyle = '#060607'; c.beginPath(); c.roundRect(x, y, w, h, SCREEN_R + b); c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.16)'; c.lineWidth = 2;
      c.beginPath(); c.roundRect(x + 1, y + 1, w - 2, h - 2, SCREEN_R + b - 1); c.stroke();
      this.shell.upload();
    }
    if (this.shell) this.ctx.comp.draw(r, this.shell.texture, out);
    // (a photo's peel draws the photo itself at rest)
    // (while the hero is up, the page behind it goes out of focus and down in light: the hero the one sharp thing)
    const apart = this.apartK(f.t), focus = this.heroUp(f.t);
    if (apart <= 0) this.lit = null;
    if (apart > 0) this.drawBands(r, out, view, apart, focus);
    else if (P.show !== 'photo') drawMedia(r, out, this.img, view);
    if (focus > 0 && apart <= 0) drawMedia(r, out, this.img, { ...view, blur: 2.6, opacity: focus, grade: { exposure: 0.55 } });
    // (a full-bleed page: a shade over its top, the key words light on it)
    if (this.bleed && this.title) drawShadow(r, out, [-200, -400, W + 400, this.headY + 520], { soft: 200, opacity: 1, offset: [0, 0] });
    // the kit draws in GL every sub-frame, so its moves blur as the picture's do; at rest it draws nothing
    let pose: LiftPose | null = null, peeled: PeelPose | null = null;
    if (P.show === 'photo') {
      const Ph = P.photo ?? {};
      const t0 = this.said(Ph.word) ?? s + 1.2, t1 = this.said(Ph.backWord) ?? s + 5.6;
      peeled = peelPhoto(r, out, this.ps, view, f.t, { t0, t1, back: home(t1), note: Ph.note, avoid: this.head() });
    } else if (P.show === 'thread') {
      const T = P.thread, n = this.ps.parts.length;
      const leave = this.said(T.apartWord) ?? s + 0.5;
      // (bottom first, a set's stagger apart: the thread un-sends itself)
      assemble(r, out, this.ps, view, f.t, {
        from: 'pop', dur: 0.42,
        leave: this.ps.parts.map((_, i) => leave + (n - 1 - i) * STAGGER.set(n)),
        at: arrival(this.ps.parts, { t0: this.said(T.word) ?? s + 1.2, t1: this.said(T.endWord) ?? s + 3 }),
      });
      const t1 = this.said(T.backWord) ?? s + 5.6;
      if (this.named) pose = lift(r, out, this.ps, this.named, view, f.t, { t0: this.said(T.liftWord) ?? s + 3.8, t1, back: home(t1), note: T.note, avoid: this.head(), scroll: !!this.body(), ...this.heroLift() });
    } else if (P.show === 'row') {
      const R = P.row;
      const t1 = this.homeAt(), clear = this.said(R.retype?.clearWord) ?? s + 3.6;
      const t0 = this.liftAt(), back = home(t1, this.retyped ? clear : undefined);
      // (a block's lines: off one after another (0.07 s apart), home in turn (0.12 s apart), the tag on the first)
      if (this.lines.length) this.lines.forEach((q, i) => {
        const p = lift(r, out, this.ps, q, view, f.t, { t0: t0 + 0.07 * i, t1: t1 + 0.12 * i, back: Math.max(0.45, back - 0.12 * i), note: i ? undefined : R.note, avoid: this.head(), ...this.heroLift(), to: this.lineTo(i), dim: i ? 0 : 0.5 });
        if (!i) pose = p;
      });
      else if (this.named) pose = lift(r, out, this.ps, this.named, view, f.t, { t0, t1, back, note: R.note, avoid: this.head(), scroll: !!this.body(), ...this.heroLift() });
      if (this.retyped && this.second) {
        const at = this.said(R.retype.word) ?? s + 4;
        writeBack(r, out, this.second, this.retyped, view, f.t, [at, at + 0.9], { clear });
      }
    } else {
      const C = P.chart;
      if (!this.sweep) regrow(r, out, this.ps, view, f.t, { leave: this.leave, at: this.grows, dur: this.growDur, labels: this.second ?? undefined });
      // the lens rides the regrow: gliding (0.3 s) on to each bar as it lands, resting on the last; never a cut from one
      // bar to the next (a still taken on the cut would show both figures at once)
      const lens = this.closeups[0];
      if (lens && !this.sweep) {
        const landed = this.grows.map((a, i) => [a + this.growDur, i] as const).filter(([e]) => f.t >= e).sort((x, y) => x[0] - y[0]);
        const [e, j] = landed[landed.length - 1] ?? [0, 0], i0 = landed[landed.length - 2]?.[1] ?? j;
        const k = EASE.move(clamp((f.t - e) / 0.3)), A = this.tipOf(this.ps.parts[i0]!), B = this.tipOf(this.ps.parts[j]!);
        lens.at = [A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k];
      }
      if (this.named && this.step) pose = lift(r, out, this.ps, this.named, view, f.t, { t0: this.said(C.liftWord) ?? s + 3.7, t1: this.said(C.backWord) ?? s + 5.8, slice: this.step, note: C.note, avoid: this.head(), onto: this.onto ?? undefined, dim: this.page ? 0 : undefined });
    }
    this.closeups.forEach((q) => {
      const k = this.pop(f.t, q), rr = q.r * k;
      if (k <= 0) return;
      // the source's own pixels round the part, enlarged as far as they stay sharp, in a round window on its shadow (a
      // played chart's in the layer: its played pixels and its held column, as the chart shows them)
      const rs = q.r / this.lensScale();
      drawShadow(r, out, [q.x - rr, q.y - rr, 2 * rr, 2 * rr], { radius: rr, soft: 30, opacity: 0.55 * k, offset: [0, 12] });
      if (!this.sweep) drawMedia(r, out, this.img, { rect: [q.x - rr, q.y - rr, 2 * rr, 2 * rr], fit: 'cover', crop: [q.at[0] - rs, q.at[1] - rs, 2 * rs, 2 * rs], clip: { circle: [q.x, q.y, rr] } });
    });
    if (this.layer.stale(this.layer.at(f))) {
      const tf = this.layer.at(f), c = this.layer.ctx, v = this.view(tf);
      this.layer.clear();
      if (this.sweep) this.held(c, tf);
      if (this.title) drawStatement(c, this.title, tf, this.style);
      // (the band the block lifts from: ringed in the accent while the page is apart)
      if (this.lit) { const [x, y, w, h] = this.lit.rect; c.save(); c.globalAlpha = this.lit.k; c.strokeStyle = swatch('ink').accent(1); c.lineWidth = 6; c.beginPath(); c.roundRect(Math.max(3, x), y - 3, Math.min(W - 3, x + w) - Math.max(3, x), h + 6, 6); c.stroke(); c.restore(); }
      partTag(c, pose);
      peelMarks(c, peeled, tf);
      if (this.sweep) this.closeups.forEach((q) => this.playedLens(c, q, tf));
      if (this.closeups.length) this.closeupMarks(c, tf);
      if (P.show === 'chart') this.front(c, tf);
      if (P.show === 'chart' && isNum(P.chart.value)) {
        // the counter: the treatment's figure, rolling with the last bar from 0 and landing on its frame; its chip under it
        // (the counter, over the chart under the key words, rolls the whole way back from the first part: never an empty band)
        const C = P.chart, last = this.counterAt(), roll = this.sweep ? this.sweep.from : Math.min(last, ...this.grows.filter((x) => Number.isFinite(x)));
        const dec = (String(C.value).split('.')[1] ?? '').length, whole = String(Math.round(Math.abs(Number(C.value))));
        // (as large as the frame's width takes the figure at its longest: about 0.62 em a character)
        const chars = String(C.prefix ?? '').length + whole.length + Math.floor((whole.length - 1) / 3) + (dec ? dec + 1 : 0) + String(C.unit ?? '').length;
        const x = SAFE.left, room = (WIDE ? CHART_X - 40 : W - 60) - x;
        const size = Math.min(TALL_FIG, room / (0.62 * Math.max(1, chars))), base = this.figY!;
        drawFigure(c, rollValue(tf, roll, Number(C.value), { from: 0, dur: last + this.growDur - roll }), { x, y: base, size, unit: C.unit, prefix: C.prefix, commas: Math.abs(Number(C.value)) >= 1000, decimals: dec, on: this.style.on ?? 'bone', target: Number(C.value) });
        // (its chip in the lifted parts' own tag, dropping in 0.25 s after the counter lands)
        const t0 = last + this.growDur + 0.15, k = EASE.enter(clamp((tf - t0) / 0.25));
        if (C.chip) logEnter('chip', 'move', t0, t0 + 0.25, { text: C.chip });
        if (C.chip && tf >= t0) drawTag(c, String(C.chip), x, base + 24 - (1 - k) * 20, { alpha: k });
      }
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, out);
    // (no colour fringe or halation: the capture's type and the key words stay clean)
    return { bloom: 0.12, bloomThreshold: 1.6, ca: 0, halation: 0 };
  }
}
