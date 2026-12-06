// The cover's title: the film's thumbnail is the frame at its cover moment with the title set over it, a layer in the
// film's own type (the claim face the film is cast in), still. Four words at most (the treatment's cover.title), at one size
// that reads at the profile grid's 360 px tile and inside the grid's 3:4 centre crop (y 240..1680 of a 1920 tall frame, so
// the title is never cut from the grid), clear of the platform's safe zone.
//
//   coverPlace(title, w, h)       where the title sits and how big: { lines, size, x, y, w, h } in logical px
//   drawCoverTitle(c, title, o)   draws it on a 2D context holding the frame (logical px); returns the box drawn, null for no title
//   coverShift(boxes)             how far the frame moves so none of its type touches the crop's edges (the cover's safe margin)
//
// Ink: bone type on a dark ground, ink on a light one (read from the pixels under the title), over a soft scrim only where the
// picture under it is busy (the type holds 4.5:1 on its own ground). No outline, no glow: a cover is a still of the film.
import { TYPE, layout, font } from '../type';
import { W, H, PT, SAFE } from '../../format';

export interface CoverBox { lines: string[]; size: number; x: number; y: number; w: number; h: number }

/** The 3:4 crop of a tall frame (y 240..1680 of 1920), whole frame otherwise. */
const cropOf = (w: number, h: number): [number, number] => (h / w > 1.5 ? [(240 * h) / 1920, (1680 * h) / 1920] : [0, h]);

/** Where `title` sits and how big, in a frame of w x h (the film's own by default): one line when it fits the room, else two.
 * @internal */
export function coverPlace(title: string, w = W, h = H, family: string = TYPE.claim): CoverBox | null {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  const tall = h / w > 1.2, room = (SAFE.right - SAFE.left) * (tall ? 0.9 : 0.62);
  const [top, bottom] = cropOf(w, h);
  const widest = (lines: string[], size: number) => Math.max(...lines.map((l) => layout(l, family, size).width));
  const split = words.length > 1 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [words[0]!];
  let size = tall ? PT(60) : PT(44), lines = [words.join(' ')];
  while (widest(lines, size) > room && size > PT(26)) size *= 0.94;
  if (widest(lines, size) > room && split.length > 1) {
    lines = split;
    size = tall ? PT(60) : PT(44);
    while (widest(lines, size) > room && size > PT(24)) size *= 0.94;
  }
  const lh = size * 1.08, bw = widest(lines, size), bh = lh * lines.length;
  // (tall: centred, in the lower part of the crop where the subject leaves room; wide: lower left on the safe area)
  const x = tall ? (w - bw) / 2 : SAFE.left, y = tall ? top + (bottom - top) * 0.72 - bh / 2 : Math.min(SAFE.bottom, h * 0.9) - bh;
  return { lines, size, x, y, w: bw, h: bh };
}

/** The room type keeps from the grid crop's edges (logical px): a word touching the crop is cut on the grid.
 * @internal */
export const CROP_MARGIN = PT(10);

/**
 * How far the cover moves the frame (logical px, + down) so no type touches the grid's 3:4 crop edges: each box (the frame's
 * type, [x0, y0, x1, y1]) ends whole inside the crop with CROP_MARGIN to spare, or wholly outside it. The smallest move, at most
 * `max`, that leaves the fewest touching and, of those, keeps the most inside the crop (a kicker moved in, never pushed off the grid). `clipped`: the boxes still touching (indices).
 * @internal
 */
export function coverShift(boxes: [number, number, number, number][], w = W, h = H, max = h * 0.06): { dy: number; clipped: number[] } {
  const [top, bottom] = cropOf(w, h);
  if (bottom - top >= h) return { dy: 0, clipped: [] };
  const touching = (dy: number) => boxes.flatMap((b, i) => {
    const y0 = b[1] + dy, y1 = b[3] + dy;
    return (y0 >= top + CROP_MARGIN && y1 <= bottom - CROP_MARGIN) || y1 <= top || y0 >= bottom ? [] : [i];
  });
  // (fewest touching first, then the most kept inside the crop: a word moved in beats one pushed out of the grid; then the least move)
  const inside = (dy: number) => boxes.filter((b) => b[1] + dy >= top && b[3] + dy <= bottom).length;
  let best = { dy: 0, clipped: touching(0) }, kept = inside(0);
  for (let s = 2; s <= max && (best.clipped.length || kept < boxes.length); s += 2) for (const dy of [s, -s]) {
    const c = touching(dy), n = inside(dy);
    if (c.length < best.clipped.length || (c.length === best.clipped.length && n > kept)) { best = { dy, clipped: c }; kept = n; }
  }
  return best;
}

/** Draws the title on `c`, which holds the frame at logical px; returns the box drawn.
 * @internal */
export function drawCoverTitle(c: CanvasRenderingContext2D, title: string, o: { family?: string } = {}): CoverBox | null {
  const family = o.family ?? TYPE.claim, box = coverPlace(title, W, H, family);
  if (!box) return null;
  // the ground under the title: its mean luma and how much it varies
  const px = c.getImageData(Math.max(0, Math.floor(box.x)), Math.max(0, Math.floor(box.y)), Math.max(1, Math.ceil(box.w)), Math.max(1, Math.ceil(box.h))).data;
  let sum = 0, sq = 0, n = 0;
  for (let i = 0; i < px.length; i += 16) { const l = 0.2126 * px[i]! + 0.7152 * px[i + 1]! + 0.0722 * px[i + 2]!; sum += l; sq += l * l; n++; }
  const mean = sum / Math.max(1, n), spread = Math.sqrt(Math.max(0, sq / Math.max(1, n) - mean * mean));
  const dark = mean < 140, ink = dark ? '#F4F1EA' : '#111111';
  c.save();
  if (spread > 38) {
    // a busy picture under the type: a soft band of its own ground's opposite, fading out at its edges
    const pad = box.size * 0.7, g = c.createLinearGradient(0, box.y - pad, 0, box.y + box.h + pad);
    const rgb = dark ? '0,0,0' : '255,255,255';
    g.addColorStop(0, `rgba(${rgb},0)`); g.addColorStop(0.3, `rgba(${rgb},0.5)`); g.addColorStop(0.7, `rgba(${rgb},0.5)`); g.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = g; c.fillRect(0, box.y - pad, W, box.h + 2 * pad);
  }
  c.fillStyle = ink; c.textBaseline = 'alphabetic'; c.font = font(family, box.size);
  box.lines.forEach((line, i) => {
    const L = layout(line, family, box.size);
    c.fillText(line, box.x + (box.w - L.width) / 2, box.y + (i + 1) * box.size * 1.08 - (box.size * 1.08 - L.ascent) / 2 - L.descent);
  });
  c.restore();
  return box;
}
