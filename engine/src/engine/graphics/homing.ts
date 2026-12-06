// Homing: one real picture (a capture, a post, a chat thread, a chart, a logo on a flat ground) told by its own pieces
// flying home. The pieces are found in the picture's pixels (each blob of ink on its flat ground: a bubble, a line of
// text, a bar, a figure, an icon), cut out with their ground made clear, and the hole each leaves is painted in the
// ground round it, so every frame where all pieces are home is the picture itself. Four moves, all ending on the
// source:
//   stream   the pieces launch one after another from one point and arc home, turning and shrinking in flight, each
//            landing with a small settle, the hero last: a chain you can follow across the frame
//   arrive   each piece, in reading order, slides up into its place with a pop, as messages arrive in a thread
//   apart    the picture parts along its height into its pieces with the ground showing between them, the hero pulled
//            out a little further, then closes again
//   grow     a chart: its bars (the pieces standing on one baseline) rise out of the baseline in a wave, their value
//            labels riding their tops and a light on each growing top, the hero bar turning the accent as it lands;
//            a chart with no bars it can tell apart (lines, areas, dense bars) is drawn on behind a front, the plot
//            right of it its bare paper still to come, a light where the front meets the data, the front tagged
//            with the x it stands over
// Once the hero lands it is underlined in the accent and may carry a note. Everything is drawn on one Canvas2D layer
// (Homing.draw) once a frame and crisp: a piece in flight is read as itself, its lifted shadow showing it moves (text
// blurred on the shutter reads as a ghost of itself).
//
//   const pic = await loadImage('media/thread.png', { canvas: true });                     // in init()
//   this.home = new Homing(pic, { mode: 'stream', t0: this.said('arrived') ?? start + 0.4, land: this.said('link') });
//   render: const tb = layer.at(f); if (layer.stale(tb)) { layer.clear(); this.home.draw(layer.ctx, tb); layer.upload(); }
import { clamp, lerp, hash, smoothstep } from '../util';
import { EASE, DUR, spring } from '../motion';
import { mediaCanvas, type Media } from '../media';
import { READ_FOOT, SAFE } from '../spoken';
import { logEnter } from '../motionlog';
import { HEX } from '../palette';
import { TYPE } from '../../look';
import { font } from '../type';
import { W, H } from '../gl';
import { underline } from './source';
import { castShadow } from './shadow';

/** RGBA pixels, row by row (ImageData's layout). */
export interface HomePx { data: ArrayLike<number>; width: number; height: number }
export type HomeBox = [number, number, number, number];
export type RGB = [number, number, number];
export type HomingMode = 'stream' | 'arrive' | 'apart' | 'grow';

/**
 * A piece of the picture: its box (source px), the ground round it (its hole's colour) and its ink area (px); a found
 * piece also has its `mask` over its box: 2 its own ink, 1 the ground it was joined across, 3 another piece's (a box
 * can reach over a neighbour's ink, which is never cut with it), 0 the ground.
 */
export interface Piece { box: HomeBox; ground: RGB; area: number; mask?: Uint8Array }

const idx = (px: HomePx, x: number, y: number) => (y * px.width + x) * 4;
/** The largest channel difference between a pixel and a colour (0..255). */
const diffAt = (px: HomePx, i: number, c: RGB) => Math.max(Math.abs(px.data[i]! - c[0]), Math.abs(px.data[i + 1]! - c[1]), Math.abs(px.data[i + 2]! - c[2]));

/**
 * The colour a picture's ground is: the commonest colour (in buckets of 8 levels a channel, then averaged) on a ring
 * `ring` px wide just inside `box` (the whole picture by default), or just outside it with `outside`, or over all of it
 * (every third pixel) with `all`: a panel's own paper, whatever its edge crosses.
 * @internal
 */
export function groundOf(px: HomePx, box: HomeBox = [0, 0, px.width, px.height], { ring = 2, outside = false, all = false } = {}): RGB {
  const [bx, by, bw, bh] = box, x0 = Math.round(bx) - (outside ? ring : 0), y0 = Math.round(by) - (outside ? ring : 0);
  const x1 = Math.round(bx + bw) + (outside ? ring : 0), y1 = Math.round(by + bh) + (outside ? ring : 0);
  const sums = new Map<number, [number, number, number, number]>();
  const take = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= px.width || y >= px.height) return;
    const i = idx(px, x, y), r = px.data[i]!, g = px.data[i + 1]!, b = px.data[i + 2]!, k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const s = sums.get(k) ?? [0, 0, 0, 0];
    s[0] += r; s[1] += g; s[2] += b; s[3]++;
    sums.set(k, s);
  };
  if (all) for (let y = y0; y < y1; y += 3) for (let x = x0; x < x1; x += 3) take(x, y);
  else for (let d = 0; d < ring; d++) {
    for (let x = x0; x < x1; x++) { take(x, y0 + d); take(x, y1 - 1 - d); }
    for (let y = y0 + ring; y < y1 - ring; y++) { take(x0 + d, y); take(x1 - 1 - d, y); }
  }
  let best: [number, number, number, number] | null = null;
  for (const s of sums.values()) if (!best || s[3] > best[3]) best = s;
  return best ? [best[0] / best[3], best[1] / best[3], best[2] / best[3]].map(Math.round) as RGB : [255, 255, 255];
}

/**
 * The pieces of a picture on a flat ground: every pixel off `ground` by more than `tol` (largest channel difference) is
 * ink; thin straight rules (gridlines, dashed or not, dividers, an axis: ink mostly at most `rule` px thick and 12 times as
 * long) are taken as ground; ink closer than `join` [x, y] px is one piece. Inside `region` (the whole picture by default), each piece's
 * box tight on its ink, padded `pad` px; pieces of under `minArea` px of ink are dropped. Reading order (rows top to
 * bottom, left to right in a row).
 * @internal
 */
export function findPieces(px: HomePx, o: { ground?: RGB; tol?: number; join?: [number, number]; region?: HomeBox; rule?: number; dash?: number; long?: number; minArea?: number; pad?: number } = {}): Piece[] {
  const [rx, ry, rw, rh] = (o.region ?? [0, 0, px.width, px.height]).map(Math.round) as HomeBox;
  const ground = o.ground ?? groundOf(px, [rx, ry, rw, rh]), tol = o.tol ?? 18, rule = o.rule ?? 4, pad = o.pad ?? 2;
  const join = o.join ?? [Math.max(4, rw * 0.024), Math.max(2, rh * 0.004)];
  const ink = new Uint8Array(rw * rh);
  for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) if (diffAt(px, idx(px, rx + x, ry + y), ground) > tol) ink[y * rw + x] = 1;
  // (a rule is a line of ink, dashed or not (gaps up to `dash` px), at least `long` px: its thin pixels (at most `rule` px
  // across) stay on the ground. It runs on through thick ink, so an axis or a threshold crossing a row of bars is a rule
  // between them and the bars stay apart; a thin stroke of a letter goes too, which only loosens the type it joins)
  const dash = o.dash ?? 12, long = o.long ?? Math.max(24, rule * 12);
  const runs = (along: 'x' | 'y') => {
    const [n, m] = along === 'x' ? [rh, rw] : [rw, rh];
    const at = (a: number, b: number) => (along === 'x' ? a * rw + b : b * rw + a);
    const thin = (a: number, q: number) => {
      let thick = 1;
      for (let s = 1; s <= rule && a - s >= 0 && ink[at(a - s, q)]; s++) thick++;
      for (let s = 1; s <= rule && a + s < n && ink[at(a + s, q)]; s++) thick++;
      return thick <= rule;
    };
    const kill: number[] = [];
    for (let a = 0; a < n; a++) {
      let start = -1, last = -1, gap = 0, thins: number[] = [];
      const end = () => { if (start >= 0 && last - start + 1 >= long) kill.push(...thins); thins = []; start = -1; gap = 0; };
      for (let q = 0; q < m; q++) {
        if (!ink[at(a, q)]) { if (start >= 0 && ++gap > dash) end(); continue; }
        if (start < 0) start = q;
        last = q; gap = 0;
        if (thin(a, q)) thins.push(at(a, q));
      }
      end();
    }
    return kill;
  };
  for (const i of [...runs('x'), ...runs('y')]) ink[i] = 0;
  // join: ink dilated by half the join each way (box max, separable), then 4-connected labels
  const jx = Math.max(0, Math.round(join[0] / 2)), jy = Math.max(0, Math.round(join[1] / 2));
  const wide = new Uint8Array(rw * rh), grown = new Uint8Array(rw * rh);
  for (let y = 0; y < rh; y++) {
    let last = -1e9;
    for (let x = 0; x < rw; x++) { if (ink[y * rw + x]) last = x; if (x - last <= jx) wide[y * rw + x] = 1; }
    last = 1e9;
    for (let x = rw - 1; x >= 0; x--) { if (ink[y * rw + x]) last = x; if (last - x <= jx) wide[y * rw + x] = 1; }
  }
  for (let x = 0; x < rw; x++) {
    let last = -1e9;
    for (let y = 0; y < rh; y++) { if (wide[y * rw + x]) last = y; if (y - last <= jy) grown[y * rw + x] = 1; }
    last = 1e9;
    for (let y = rh - 1; y >= 0; y--) { if (wide[y * rw + x]) last = y; if (last - y <= jy) grown[y * rw + x] = 1; }
  }
  const label = new Int32Array(rw * rh).fill(-1), stack: number[] = [], found: { x0: number; y0: number; x1: number; y1: number; area: number }[] = [];
  for (let s = 0; s < rw * rh; s++) {
    if (!grown[s] || label[s] >= 0) continue;
    const id = found.length, b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, area: 0 };
    found.push(b);
    label[s] = id;
    stack.push(s);
    while (stack.length) {
      const i = stack.pop()!, x = i % rw, y = (i - x) / rw;
      if (ink[i]) { b.area++; if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y; }
      for (const j of [x > 0 ? i - 1 : -1, x < rw - 1 ? i + 1 : -1, y > 0 ? i - rw : -1, y < rh - 1 ? i + rw : -1]) if (j >= 0 && grown[j] && label[j] < 0) { label[j] = id; stack.push(j); }
    }
  }
  const minArea = o.minArea ?? Math.max(24, rw * rh * 0.00015);
  const pieces = found.map((b, id) => ({ b, id })).filter(({ b }) => b.area >= minArea).map(({ b, id }): Piece => {
    const x = Math.max(rx, rx + b.x0 - pad), y = Math.max(ry, ry + b.y0 - pad);
    const box: HomeBox = [x, y, Math.min(rx + rw, rx + b.x1 + 1 + pad) - x, Math.min(ry + rh, ry + b.y1 + 1 + pad) - y];
    const mask = new Uint8Array(box[2] * box[3]);
    for (let yy = 0; yy < box[3]; yy++) for (let xx = 0; xx < box[2]; xx++) {
      const s = (box[1] - ry + yy) * rw + (box[0] - rx + xx), l = label[s]!;
      mask[yy * box[2] + xx] = l < 0 ? 0 : l !== id ? 3 : ink[s] ? 2 : 1;
    }
    return { box, ground: groundOf(px, box, { ring: 2, outside: true }), area: b.area, mask };
  });
  return pieceOrder(pieces);
}

/** Pieces in reading order: a piece whose vertical middle falls inside an earlier one's span is on its row. @internal */
export function pieceOrder<T extends { box: HomeBox }>(list: T[]): T[] {
  const byTop = [...list].sort((a, b) => a.box[1] - b.box[1]), rows: T[][] = [];
  for (const p of byTop) {
    const mid = p.box[1] + p.box[3] / 2, row = rows.find((r) => r.some((q) => mid > q.box[1] && mid < q.box[1] + q.box[3]));
    if (row) row.push(p); else rows.push([p]);
  }
  return rows.flatMap((r) => r.sort((a, b) => a.box[0] - b.box[0]));
}

/**
 * A piece's alpha over its box: the ground round it made clear wherever it reaches in from the box's edge (a pixel within
 * `tol` of `ground`, connected to the edge), its first ring of ink half clear when it is close to the ground (the
 * anti-aliased edge). Letters on the ground come out as letters; a bubble, a bar or a photo as its whole shape. `tol` is
 * findPieces' own: a pale bubble it found as ink is cut whole, never left on the page round its white letters' holes.
 * @internal
 */
export function pieceAlpha(px: HomePx, box: HomeBox, ground: RGB, tol = 18): Float32Array {
  const [bx, by, bw, bh] = box.map(Math.round), a = new Float32Array(bw * bh).fill(1), seen = new Uint8Array(bw * bh), stack: number[] = [];
  const near = (x: number, y: number) => diffAt(px, idx(px, bx + x, by + y), ground) <= tol;
  for (let x = 0; x < bw; x++) for (const y of [0, bh - 1]) if (near(x, y) && !seen[y * bw + x]) { seen[y * bw + x] = 1; stack.push(y * bw + x); }
  for (let y = 0; y < bh; y++) for (const x of [0, bw - 1]) if (near(x, y) && !seen[y * bw + x]) { seen[y * bw + x] = 1; stack.push(y * bw + x); }
  while (stack.length) {
    const i = stack.pop()!, x = i % bw, y = (i - x) / bw;
    a[i] = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx, ny = y + dy, j = ny * bw + nx;
      if (nx >= 0 && ny >= 0 && nx < bw && ny < bh && !seen[j] && near(nx, ny)) { seen[j] = 1; stack.push(j); }
    }
  }
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const i = y * bw + x;
    if (a[i] === 0 || !((x > 0 && !a[i - 1]) || (x < bw - 1 && !a[i + 1]) || (y > 0 && !a[i - bw]) || (y < bh - 1 && !a[i + bw]))) continue;
    a[i] = clamp(0.5 + diffAt(px, idx(px, bx + x, by + y), ground) / (4 * tol), 0.5, 1);
  }
  return a;
}

/**
 * The launch times of `n` pieces in a chain from `t0`, each flying `dur` s, spaced so the last lands on `land` when it
 * is given (the spacing kept within [min, max]), else spaced `step`.
 * @internal
 */
export function chainTimes(n: number, t0: number, dur: number, o: { land?: number; step?: number; min?: number; max?: number } = {}): number[] {
  const min = o.min ?? 0.05, max = o.max ?? 0.4;
  const step = o.land !== undefined && n > 1 ? clamp((o.land - dur - t0) / (n - 1), min, max) : (o.step ?? 0.12);
  const times = Array.from({ length: n }, (_, i) => t0 + i * step);
  // (the spacing is held to `min`, so a land too close to t0 cannot be met: said with what the chain needs, never silent)
  if (o.land !== undefined && n > 0 && times[n - 1]! + dur > o.land + 0.02) console.warn(`homing: ${n} pieces flying ${dur.toFixed(2)} s cannot land by ${o.land.toFixed(2)} s from ${t0.toFixed(2)} s: the last lands at ${(times[n - 1]! + dur).toFixed(2)} s (it needs ${(((n - 1) * min + dur)).toFixed(2)} s from its start)`);
  return times;
}

/** Where a piece is drawn: offset from home (screen px), turn (rad), scale, opacity and lift (0 resting .. 1 high: its shadow). */
export interface PiecePose { dx: number; dy: number; rot: number; scale: number; alpha: number; lift: number; grow: number }
const HOME: PiecePose = { dx: 0, dy: 0, rot: 0, scale: 1, alpha: 1, lift: 0, grow: 1 };

/**
 * A piece's pose at t in a move. `at` its launch, `dur` its flight, `home` its centre on screen, `from` the stream's
 * origin on screen, `i` its rank (its side of the arc and its turn), `n` the pieces, `apart` [open, close] times and
 * the gap of an apart move.
 * @internal
 */
export function piecePose(mode: HomingMode, t: number, o: { at: number; dur: number; home: [number, number]; from?: [number, number]; i: number; n: number; apart?: { open: number; close: number; gap: number; hero?: boolean; top?: boolean } }): PiecePose {
  const u = (t - o.at) / o.dur, side = o.i % 2 ? 1 : -1, wob = (hash(o.i, 7) - 0.5) * 2;
  if (mode === 'stream') {
    if (u <= 0) return { ...HOME, alpha: 0 };
    if (u >= 1) {
      // (the landing's settle: a spring on scale over a quarter second past touchdown)
      const s = 1 + 0.05 * (1 - spring(t - o.at - o.dur, 0.45, 4));
      return { ...HOME, scale: s };
    }
    // (fast off the launch, a long soft run in: a piece reads as it nears home)
    const k = EASE.enterSoft(u), from = o.from ?? [W / 2, H + 120];
    const mx = (from[0] + o.home[0]) / 2, my = (from[1] + o.home[1]) / 2, len = Math.hypot(o.home[0] - from[0], o.home[1] - from[1]);
    // (a quadratic arc bowed to the piece's side by a third of its run)
    const cx = mx + side * len * 0.33 * ((from[1] - o.home[1]) / Math.max(1, len)), cy = my - side * len * 0.33 * ((o.home[0] - from[0]) / Math.max(1, len)) - len * 0.12;
    const x = (1 - k) ** 2 * from[0] + 2 * (1 - k) * k * cx + k * k * o.home[0], y = (1 - k) ** 2 * from[1] + 2 * (1 - k) * k * cy + k * k * o.home[1];
    return { dx: x - o.home[0], dy: y - o.home[1], rot: side * (0.22 + 0.15 * wob) * (1 - k) ** 1.5, scale: lerp(0.8, 1, k), alpha: clamp(u * 6), lift: Math.sin(Math.PI * Math.min(1, u * 1.1)), grow: 1 };
  }
  if (mode === 'arrive') {
    if (u <= 0) return { ...HOME, alpha: 0 };
    // (it pops in whole, never half seen: its slide and the shadow it settles out of show it arriving)
    const k = spring(t - o.at, 0.62, 2.6);
    return { dx: 0, dy: 70 * (1 - k), rot: 0, scale: lerp(0.92, 1, k), alpha: 1, lift: clamp(1 - u) * 0.6, grow: 1 };
  }
  if (mode === 'apart' && o.apart) {
    // (rows part about the middle, or down from the top row when the room over the picture is taken)
    const { open, close, gap } = o.apart, mid = o.apart.top ? 0 : (o.n - 1) / 2;
    const k = t < close ? EASE.move(clamp((t - open - o.i * 0.02) / DUR.hero)) : 1 - EASE.move(clamp((t - close - (o.n - 1 - o.i) * 0.02) / 0.6));
    // (the hero's row stands out of the stack: pulled aside, larger and lifted; parting from the top it stays in its
    // row as it is about to lift out of it; every row stays whole and opaque, never a ghost of itself)
    const hero = o.apart.hero ? 1 : 0, pull = o.apart.top ? 0 : hero;
    return { dx: pull * 64 * k, dy: (o.i - mid) * gap * k, rot: pull * -0.035 * k, scale: 1 - 0.04 * k + pull * 0.16 * k, alpha: 1, lift: hero ? k : 0.35 * k, grow: 1 };
  }
  // grow: the piece rises out of its baseline
  if (u <= 0) return { ...HOME, grow: 0, alpha: 0 };
  return { ...HOME, grow: EASE.enterSoft(clamp(u)), lift: 0 };
}

/**
 * The bars of a chart among its pieces: the largest group (2 or more) of tall solid pieces (at least `minH` of the
 * region's height, at most a third of its width, ink over half their box: a line's stretch is not a bar) whose bottoms meet one baseline (within 1.5% of the height), left to right;
 * with each bar the pieces riding it (a value label just above it). [] when the chart has no bars.
 * @internal
 */
export function barPieces(pieces: Piece[], region: HomeBox, minH = 0.08): { bar: number; riders: number[] }[] {
  const [, , rw, rh] = region, solid = pieces.map((p, i) => ({ p, i })).filter(({ p }) => p.box[2] <= rw / 3 && p.area >= 0.5 * area(p.box));
  const tall = solid.filter(({ p }) => p.box[3] >= rh * minH);
  const bottom = (p: Piece) => p.box[1] + p.box[3];
  let tallest: { p: Piece; i: number }[] = [];
  for (const a of tall) {
    const g = tall.filter((b) => Math.abs(bottom(b.p) - bottom(a.p)) <= rh * 0.015);
    if (g.length > tallest.length) tallest = g;
  }
  if (tallest.length < 2) return [];
  // (a short bar on that baseline, as wide as the tall ones, is a bar too: a low value rises with the rest)
  const mid = (l: number[]) => [...l].sort((a, b) => a - b)[l.length >> 1]!;
  const base = mid(tallest.map(({ p }) => bottom(p))), wide = mid(tallest.map(({ p }) => p.box[2]));
  const best = solid.filter(({ p }) => Math.abs(bottom(p) - base) <= rh * 0.015 && p.box[2] >= wide * 0.6 && p.box[2] <= wide * 1.6);
  return best.sort((a, b) => a.p.box[0] - b.p.box[0]).map(({ p, i }) => ({
    bar: i,
    riders: ridersOf(pieces, p, (j) => j === i || best.some((b) => b.i === j), rh * 0.08),
  }));
}

/**
 * The pieces riding a bar, bottom up: the solid segments stacked on it (each as wide, its padded box touching the
 * stack so far), then one line of type over the stack (a value label: its glyphs on one baseline, standing at most
 * `reach` px and its own height over the stack), so a whole stack and its label rise with their bar.
 */
function ridersOf(pieces: Piece[], bar: Piece, skip: (j: number) => boolean, reach: number): number[] {
  const bottom = (q: Piece) => q.box[1] + q.box[3], over = pieces.map((q, j) => ({ q, j }))
    .filter(({ q, j }) => !skip(j) && q.box[0] + q.box[2] / 2 > bar.box[0] && q.box[0] + q.box[2] / 2 < bar.box[0] + bar.box[2] && bottom(q) <= bar.box[1] + 6)
    .sort((a, b) => bottom(b.q) - bottom(a.q));
  const out: number[] = [];
  let top = bar.box[1], label: number | null = null;
  for (const { q, j } of over) {
    const b = bottom(q);
    if (label === null && q.box[2] >= 0.6 * bar.box[2] && solid(q) && b >= top - 3 && b <= top + 6) { out.push(j); top = q.box[1]; continue; }
    if (label === null ? b <= top + 6 && b >= top - Math.min(reach, 1.2 * q.box[3]) : Math.abs(b - label) <= 3) { out.push(j); label ??= b; }
  }
  return out;
}

/** A piece mostly ink across its box less the 2 px it is padded with: a bar or a stacked segment, however thin, not type. */
const solid = (q: Piece) => q.area >= 0.5 * Math.max(1, q.box[2] - 4) * Math.max(1, q.box[3] - 4);

// ---- the kit on a picture ----

export interface HomingOpts {
  mode?: HomingMode;
  /** The move starts (film s). */
  t0: number;
  /** The hero lands (film s): the chain is spaced to it. */
  land?: number;
  /** The hero: words of one of a capture's measured parts, or a box (source px). */
  hero?: string | HomeBox;
  /** The part of the picture shown (source px); default the whole. */
  crop?: HomeBox;
  /** Where the picture sits on screen [x, y, w, h]; default fitted to the frame's width under `top`. */
  rect?: HomeBox;
  /** The picture's top on screen when no rect is given (default: centred between 200 and the safe area's foot). */
  top?: number;
  /** Pieces that move, at most (4-24; default 14): the largest, and the hero. */
  count?: number;
  /** Ink closer than this [x, y] (source px) is one piece. */
  join?: [number, number];
  /** stream: where the pieces launch from (source px; default below the frame's foot). */
  from?: [number, number];
  /** apart: the closing time (film s; default the land, else t0 + 2.2) and the gap between pieces (screen px, 36). */
  close?: number;
  gap?: number;
  /** grow: the sweep's plot (source px) when the chart has no bars, and its x ticks (source px, a label each: the front's tag). */
  plot?: HomeBox;
  ticks?: { x: number; label: string }[];
  /** grow: the front's reading is set large by the caller (reading()), so the front carries no tag of its own. */
  readout?: boolean;
  /** grow: the sweep's shortest run (s, default 2.8; it runs on to `land` when that is later). */
  sweep?: number;
  /** A note tagged beside the hero once it lands. */
  note?: string;
  /**
   * Room on screen [x, y, w, h] the hero lifts into once it has landed, set down there as large as its own pixels stay
   * sharp (at most 2 screen px a source px), a long line cut at its word spaces into up to 4 rows, its slot in the
   * picture left bare and outlined: the line the beat is about read large on its own. Not for grow. stageHeight()
   * tells the room it takes; place() moves the picture and the stage once the caller has laid them out.
   */
  stage?: HomeBox;
  /**
   * grow: the room [top, bottom] (screen px) the chart's plot is pushed into while it plays, as large as stays sharp,
   * its x following the front or the newest bar (as far as its edges let it), nothing of it drawn above `top`;
   * it settles back to its rect as it lands.
   */
  push?: [number, number];
}

/** Homing.of's cache: per picture (a clip's frame is its own Media), then per options. */
const made = new WeakMap<Media, Map<string, Homing>>();
const HOMINGS_KEPT = 4;

interface Placed { box: HomeBox; ground: RGB; sprite: HTMLCanvasElement; at: number; hero: boolean; riders?: number[]; rider?: boolean; tint?: HTMLCanvasElement | boolean; row?: number; stack?: number; mask?: Uint8Array }

/** A picture taken apart into its pieces and told by them flying home (see the header). Build it in init(). */
export class Homing {
  readonly mode: HomingMode;
  rect: HomeBox;
  readonly crop: HomeBox;
  readonly ground: RGB;
  /** The picture with every moving piece's hole painted in its ground. */
  private plate: HTMLCanvasElement;
  private src: HTMLCanvasElement;
  private px: HomePx;
  readonly pieces: Placed[] = [];
  private dur: number;
  private heroAt: number | null = null;
  private sweep: { box: HomeBox; t0: number; t1: number; paper: RGB } | null = null;
  private apart: { open: number; close: number; gap: number } | null = null;
  private rows = 1;
  /** The hero's lift into the stage: when it starts (film s), and its rows: each a span of the hero (source px) and where it is set down (screen px). */
  private lift: { at: number; rows: { span: [number, number]; to: HomeBox }[] } | null = null;
  /** A chart's plot (source px): where its data stands, the push-in's frame. */
  private plotBox: HomeBox | null = null;
  /** When a chart's last bar is up or its front through (film s). */
  private done: number | null = null;
  /** A drawn-on chart's small marks (source px), each shown whole once the front reaches it, and its data's top row by column. */
  private bits: HomeBox[] = [];
  private tops: Map<number, number> | null = null;
  /** The hero's box when it was cut from the writer's box, not found (source px): it owns every pixel in it. */
  private heroCut: HomeBox | null = null;
  /** Where the picture stands until the hero lifts (a lift) or until the chart lands (a push-in), screen px. */
  private pre: HomeBox | null = null;
  /** The page's own picture (its largest solid piece: a photo, a diagram, an infobox) pulled out large beside the lifted hero: its box (source px) and where it is set down (screen px). */
  private shown: { box: HomeBox; to: HomeBox | null } | null = null;

  /**
   * The Homing of this picture and these options, made once and kept: on a clip (Footage.load(dir, { canvas: true }))
   * each frame is its own Media, so call it in render() with `clip.at(t)` and every frame is found from its own
   * pixels, as printOf and partsOf read a clip. Lay it out (place, pushIn) after each call: the instance is shared.
   */
  static of(m: Media, o: HomingOpts): Homing {
    let mm = made.get(m);
    if (!mm) made.set(m, (mm = new Map()));
    const key = JSON.stringify(o);
    let h = mm.get(key);
    if (!h) {
      if (mm.size >= HOMINGS_KEPT) mm.delete(mm.keys().next().value!);
      mm.set(key, (h = new Homing(m, o)));
    }
    return h;
  }

  constructor(m: Media, private o: HomingOpts) {
    // (a hero lifted large reads by itself: a tag beside it would only say its words again in a third face)
    if (o.stage) this.o = { ...o, note: undefined };
    this.src = mediaCanvas(m);
    const g = this.src.getContext('2d', { willReadFrequently: true })!;
    const img = g.getImageData(0, 0, m.w, m.h);
    this.px = img;
    this.mode = o.mode ?? 'stream';
    this.crop = o.crop ?? [0, 0, m.w, m.h];
    // (the paper is the commonest colour over the whole picture: a ring at its edge can be a frame drawn round it)
    this.ground = groundOf(img, this.crop, { all: true });
    this.rect = o.rect ?? fitRect(this.crop, o.top);
    this.dur = this.mode === 'stream' ? 0.85 : this.mode === 'arrive' ? 0.5 : this.mode === 'grow' ? DUR.build + 0.15 : DUR.hero;
    // (a chart's bars stand 2-3 px apart: joined at all, a row of them is one blob and nothing can rise; a value label's
    // glyphs are pieces of their own, kept however small, so each rides its bar)
    // (on a chart only a line across most of the plot is a gridline: a data line's short straight stretch is data)
    const grow = this.mode === 'grow', join = o.join ?? (grow ? [0, 0] as [number, number] : undefined), minArea = grow ? 4 : undefined;
    const long = grow ? Math.max(48, 0.2 * Math.min(this.crop[2], this.crop[3])) : undefined;
    const found = findPieces(img, { ground: this.ground, region: this.crop, join, minArea, long });
    // (a piece over 45% of the shown picture is a ground of its own, a card or a plot: its pieces are found inside it,
    // on its own paper, any thin line between them (a gridline or a threshold crossing a row of bars) taken as ground)
    const crop = this.crop, shown = crop[2] * crop[3];
    const inner = (list: Piece[], depth: number): Piece[] => list.flatMap((p) => (area(p.box) < shown * 0.45 ? [p] : depth < 2 && p.box[2] > 24 && p.box[3] > 24
      ? inner(findPieces(img, { region: p.box, ground: groundOf(img, p.box, { all: true }), join, minArea, rule: 5, long: 10 }), depth + 1) : []));
    const usable = inner(found, 0);
    let chosen: Piece[] = [];
    let hero: Piece | null = null;
    const heroBox = typeof o.hero === 'string' ? boxOfWords(m, o.hero) : o.hero ?? null;
    if (typeof o.hero === 'string' && !heroBox) console.warn(`homing: hero '${o.hero}' matches none of the picture's measured parts (${(m.boxes ?? []).slice(0, 12).map((b) => `'${b.text}'`).join(', ') || 'it has none'}): no hero is singled out`);
    if (heroBox) {
      // (a found piece is the hero when the two are nearly the same box; else the hero's box is cut as a piece of its own)
      const inside = usable.find((p) => overlap(p.box, heroBox) > 0.6 * area(p.box) && overlap(p.box, heroBox) > 0.6 * area(heroBox));
      if (inside) hero = inside;
      else {
        const ground = groundOf(img, heroBox, { outside: true }), box = this.mode === 'grow' ? heroBox : wholeWords(img, heroBox, ground, this.crop);
        hero = { box, ground, area: area(box) };
        if (this.mode !== 'grow') this.heroCut = box.map(Math.round) as HomeBox;
      }
    }
    if (this.mode === 'grow') {
      const bars = barPieces(usable, crop);
      if (bars.length) {
        const heroBar = hero ? bars.reduce((b, x) => (overlap(usable[x.bar]!.box, hero!.box) > overlap(usable[b.bar]!.box, hero!.box) ? x : b), bars[bars.length - 1]!) : bars[bars.length - 1]!;
        const times = chainTimes(bars.length, o.t0, this.dur, { land: o.land, step: 0.2, min: 0.04, max: 0.35 });
        this.done = times[times.length - 1]! + this.dur;
        bars.forEach((b, k) => {
          const p = usable[b.bar]!, at = times[k]!, isHero = b === heroBar;
          const riders = b.riders.map((j) => { const q = usable[j]!; this.pieces.push(this.cut(q, at, false, { rider: true })); return this.pieces.length - 1; });
          // (the bar's value is its stack's height (less the 2 px its boxes are padded with at each end): the bar and
          // its solid segments, never the label over them)
          const top = Math.min(p.box[1], ...b.riders.map((j) => usable[j]!).filter((q) => q.box[2] >= 0.6 * p.box[2] && solid(q)).map((q) => q.box[1]));
          this.pieces.push({ ...this.cut(p, at, isHero, { riders, tint: isHero }), stack: p.box[1] + p.box[3] - top - 4 });
          if (isHero) this.heroAt = at + this.dur;
        });
        logEnter('bar', 'build', o.t0, times[times.length - 1]! + this.dur, { via: 'homing', bars: bars.length });
        // (the plot is the bars' span, from the tallest's top (its label over it) to their baseline)
        const bs = bars.map((b) => usable[b.bar]!.box), top = Math.min(...bars.flatMap((b) => [b.bar, ...b.riders].map((j) => usable[j]!.box[1])));
        this.plotBox = [bs[0]![0], top, bs[bs.length - 1]![0] + bs[bs.length - 1]![2] - bs[0]![0], Math.max(...bs.map((q) => q[1] + q[3])) - top];
        this.plate = this.platePainted();
      } else {
        // (the plot is the picture's largest blob as first found, before any panel was searched inside)
        const big = found.reduce<Piece | null>((b, p) => (!b || area(p.box) > area(b.box) ? p : b), null);
        const box = o.plot ?? big?.box ?? crop, [x0, y0, w0, h0] = box;
        // (never faster than `sweep`: a front that is past before the line is half said reads as a slide)
        this.sweep = { box, t0: o.t0, t1: Math.max(o.land ?? 0, o.t0 + (o.sweep ?? 2.8)), paper: this.ground };
        this.heroAt = this.done = this.sweep.t1;
        logEnter('chart', 'build', this.sweep.t0, this.sweep.t1, { via: 'homing sweep' });
        // (the data still to come: the plot's large marks (its lines, areas, bands), and the small ones in their band
        // (points, a line's labels and values, a legend right of the plot), each shown whole once the front reaches it;
        // the chart's frame (its title over the band, the axes' labels under it, notes, a logo) and its gridlines stand
        // whole from the start, never cut by the front)
        const inPlot = found.filter((p) => overlap(p.box, box) >= 0.6 * area(p.box));
        const core = inPlot.filter((p) => p.box[2] >= 0.2 * w0 || p.box[3] >= 0.3 * h0), marks = core.length ? core : inPlot;
        const b0 = marks.length ? Math.min(...marks.map((p) => p.box[1])) : y0, b1 = marks.length ? Math.max(...marks.map((p) => p.box[1] + p.box[3])) : y0 + h0;
        const inBand = (p: Piece) => { const m = p.box[1] + p.box[3] / 2; return m > b0 - 0.04 * h0 && m < b1; };
        const bits = found.filter((p) => !marks.includes(p) && inBand(p) && (inPlot.includes(p) || p.box[0] + p.box[2] / 2 > x0 + w0 * 0.97));
        this.bits = lineBoxes(bits.map((p) => p.box));
        this.plotBox = [x0, b0, w0, b1 - b0];
        // (where the data stands in each column: the front's mark sits on it)
        this.tops = new Map();
        for (const p of marks) p.mask?.forEach((v, j) => {
          if (v !== 2) return;
          const x = p.box[0] + (j % p.box[2]), y = p.box[1] + Math.floor(j / p.box[2]);
          if (y < (this.tops!.get(x) ?? Infinity)) this.tops!.set(x, y);
        });
        // (the plot's paper under its data, read from its own rows and columns: the data and the small marks off it,
        // its gridlines and axis whole; the data's own boxes reaching past the plot in it too)
        const reach = marks.reduce<HomeBox>((u, p) => union(u, p.box), [x0, b0, w0, b1 - b0]);
        this.plate = this.barePlate(marks, this.bits, clipBox(reach, crop));
      }
      if (o.push) this.pushIn(o.push);
      return;
    }
    const t0 = o.t0;
    // (apart and arrive move the whole picture, row by row or in reading order; stream the largest pieces)
    // (a stream flies its pieces one after another, three or four in the air at once: a chain the eye follows across
    // the frame, each piece whole and read as it flies; as many as the line leaves time for)
    const room = o.land !== undefined ? Math.floor((o.land - o.t0 - this.dur) / (this.dur * 0.25)) + 1 : 24;
    const n = this.mode === 'stream' ? clamp(Math.min(Math.round(o.count ?? 14), room), 4, 24) : o.count === undefined ? 80 : clamp(Math.round(o.count), 4, 24);
    chosen = [...usable].filter((p) => !hero || overlap(p.box, hero.box) < 0.3 * Math.min(area(p.box), area(hero.box)))
      .sort((a, b) => b.area - a.area).slice(0, hero ? n - 1 : n);
    chosen = pieceOrder(chosen);
    if (hero) chosen.push(hero);
    // (arriving, the page fills in over the whole line in reading order, its hero last on its word: caught at any
    // point the thread is partway in, never a still page waiting on one empty slot)
    const times = this.mode === 'apart' ? chosen.map(() => t0)
      : chainTimes(chosen.length, t0, this.dur, this.mode === 'arrive' ? { land: o.land, step: 0.22, max: 0.6 } : { land: o.land, step: this.dur * 0.3, min: this.dur * 0.25, max: this.dur * 0.6 });
    chosen.forEach((p, k) => this.pieces.push(this.cut(p, times[k]!, p === hero)));
    if (this.mode === 'apart') {
      // (the pieces part by rows, top to bottom: a row is the pieces whose middles fall in its first piece's span)
      const spans: [number, number][] = [];
      for (const p of [...this.pieces].sort((a, b) => a.box[1] - b.box[1])) {
        const mid = p.box[1] + p.box[3] / 2, r = spans.findIndex(([a, b]) => mid > a && mid < b);
        p.row = r >= 0 ? r : spans.push([p.box[1], p.box[1] + p.box[3]]) - 1;
      }
      this.rows = spans.length;
      const close = Math.max(o.close ?? o.land ?? t0 + 2.2, t0 + DUR.hero + 0.4);
      this.apart = { open: t0, close, gap: o.gap ?? (o.stage && hero ? 20 : 36) };
      this.heroAt = close + 0.6;
      logEnter('parts', 'move', t0, t0 + DUR.hero, { via: 'homing apart' });
    } else {
      const last = times.length ? times[times.length - 1]! + this.dur : t0;
      this.heroAt = hero ? last : null;
      logEnter('parts', this.mode === 'arrive' ? 'pop' : 'move', t0, last, { via: `homing ${this.mode}`, pieces: chosen.length });
    }
    if (hero && o.stage && this.heroAt !== null) {
      // (once the hero is home it lifts out into the stage, the picture under it sliding down out of the stage's way)
      this.lift = { at: this.heroAt + (this.apart ? 0 : 0.25), rows: [] };
      // (and the page's own picture comes out with it, the thing itself beside the words about it)
      const hb = hero.box, own = usable.filter((p) => p.box[2] >= 100 && p.box[3] >= 100 && p.area >= 0.45 * area(p.box) && p.box[3] <= 2.5 * p.box[2] && p.box[2] <= 3 * p.box[3] && overlap(p.box, hb) === 0)
        .reduce<Piece | null>((b, p) => (!b || area(p.box) > area(b.box) ? p : b), null);
      if (own) this.shown = { box: own.box.map(Math.round) as HomeBox, to: null };
      this.place(this.rect, o.stage);
      logEnter('parts', 'move', this.lift.at, this.lift.at + LIFT, { via: 'homing lift' });
      this.heroAt = this.lift.at + LIFT;
    }
    this.plate = this.platePainted();
  }

  /** A piece cut out: its sprite (its own pixels, its ground clear). */
  private cut(p: Piece, at: number, hero: boolean, extra: { riders?: number[]; rider?: boolean; tint?: boolean } = {}): Placed {
    const [bx, by, bw, bh] = p.box.map(Math.round) as HomeBox, a = pieceAlpha(this.px, [bx, by, bw, bh], p.ground);
    // (a neighbour's ink inside the box stays with the neighbour, and a hero cut from a box owns all of it: no line is
    // ever carried by two pieces, so none is seen twice)
    if (p.mask && p.mask.length === a.length) for (let i = 0; i < a.length; i++) if (p.mask[i] === 3) a[i] = 0;
    const own = this.heroCut;
    if (!hero && own) for (let y = Math.max(0, own[1] - by); y < Math.min(bh, own[1] + own[3] - by); y++) for (let x = Math.max(0, own[0] - bx); x < Math.min(bw, own[0] + own[2] - bx); x++) a[y * bw + x] = 0;
    const cv = document.createElement('canvas');
    cv.width = bw; cv.height = bh;
    const c = cv.getContext('2d')!, img = c.createImageData(bw, bh);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      const s = idx(this.px, bx + x, by + y), d = (y * bw + x) * 4;
      img.data[d] = this.px.data[s]!; img.data[d + 1] = this.px.data[s + 1]!; img.data[d + 2] = this.px.data[s + 2]!; img.data[d + 3] = Math.round(255 * a[y * bw + x]!);
    }
    c.putImageData(img, 0, 0);
    // (the hero bar's accent: its own shape filled in the signal colour, on a canvas of its own)
    let tint: HTMLCanvasElement | undefined;
    if (extra.tint) {
      tint = document.createElement('canvas');
      tint.width = bw; tint.height = bh;
      const k = tint.getContext('2d')!;
      k.drawImage(cv, 0, 0);
      k.globalCompositeOperation = 'source-atop';
      k.globalAlpha = 0.9;
      k.fillStyle = HEX.signal;
      k.fillRect(0, 0, bw, bh);
    }
    return { box: [bx, by, bw, bh], ground: p.ground, sprite: cv, at, hero, ...extra, tint, mask: p.mask?.length === bw * bh ? p.mask : undefined };
  }

  /** The picture with each moving piece's hole painted in its ground (a bar's hole row by row, so gridlines run on behind it). */
  private platePainted(): HTMLCanvasElement {
    const [cx, , cw] = this.crop.map(Math.round), cv = document.createElement('canvas');
    cv.width = this.px.width; cv.height = this.px.height;
    const c = cv.getContext('2d')!;
    c.drawImage(this.src, 0, 0);
    const img = c.getImageData(0, 0, cv.width, cv.height), d = img.data;
    for (const p of this.pieces) {
      const [bx, by, bw, bh] = p.box, a = p.sprite.getContext('2d')!.getImageData(0, 0, bw, bh).data;
      for (let y = 0; y < bh; y++) {
        // (a bar's row is read at its box's own edges, the 2 px of ground its box is padded with: its neighbours stand
        // only 2-3 px off, so any further out is their ink)
        const yy = by + y, l = idx(this.px, clamp(bx, cx, cx + cw - 1), yy), r = idx(this.px, clamp(bx + bw - 1, cx, cx + cw - 1), yy);
        for (let x = 0; x < bw; x++) {
          // (the hole reaches a px past the piece: its faint anti-aliased rim, too close to the ground to be cut with
          // it, would stay behind as an outline; another piece's ink is never painted over)
          let rim = false;
          for (let dy = -1; dy <= 1 && !rim; dy++) for (let dx = -1; dx <= 1 && !rim; dx++) { const yy2 = y + dy, xx = x + dx; rim = yy2 >= 0 && xx >= 0 && yy2 < bh && xx < bw && a[(yy2 * bw + xx) * 4 + 3]! > 0; }
          if (!rim || p.mask?.[y * bw + x] === 3) continue;
          const i = idx(this.px, bx + x, yy), u = (x + 0.5) / bw;
          for (let q = 0; q < 3; q++) {
            // (a bar's ground is its row's, across it; anything else takes the ground round it)
            // (the whole hole, its glyphs' soft edges too: no ghost of the piece stays behind while it flies)
            d[i + q] = Math.round(this.mode === 'grow' ? lerp(this.px.data[l + q]!, this.px.data[r + q]!, u) : p.ground[q]!);
          }
        }
      }
    }
    c.putImageData(img, 0, 0);
    return cv;
  }

  /**
   * The chart with its data still to come taken off: the plot (`paper`, source px) repainted as its own bare paper
   * (plotPaper), each data piece's ink outside it and its soft edge painted in the ground round it, its gridlines left
   * standing.
   */
  private barePlate(data: Piece[], lines: HomeBox[] = [], paper?: HomeBox): HTMLCanvasElement {
    const cv = document.createElement('canvas');
    cv.width = this.px.width; cv.height = this.px.height;
    const c = cv.getContext('2d')!;
    c.drawImage(this.src, 0, 0);
    const img = c.getImageData(0, 0, cv.width, cv.height), d = img.data;
    for (const p of data) {
      const [bx, by, bw, bh] = p.box, m = p.mask;
      if (!m) continue;
      // (its ink and a pixel round it, the anti-aliased edge that is too faint to count as ink, so no outline is left)
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
        let near = false;
        for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1 && !near; dx++) { const yy = y + dy, xx = x + dx; near = yy >= 0 && xx >= 0 && yy < bh && xx < bw && m[yy * bw + xx] === 2; }
        if (!near || m[y * bw + x] === 3) continue;
        const i = idx(this.px, bx + x, by + y);
        d[i] = p.ground[0]; d[i + 1] = p.ground[1]; d[i + 2] = p.ground[2];
      }
    }
    // (a line of type goes whole, its box and a px round it: specks of its glyphs too small to be pieces stay with it)
    c.putImageData(img, 0, 0);
    c.fillStyle = `rgb(${this.ground.join(',')})`;
    for (const [x, y, w, h] of lines) c.fillRect(x - 1, y - 1, w + 2, h + 2);
    if (paper) {
      const [px0, py0, pw, ph] = paper.map(Math.round) as HomeBox;
      if (pw > 0 && ph > 0) c.putImageData(new ImageData(plotPaper(this.px, [px0, py0, pw, ph]), pw, ph), px0, py0);
    }
    return cv;
  }

  /**
   * Sets the picture's rect and the stage the hero lifts into (screen px): the hero's rows set as large as fits (at most
   * 2 screen px a source px and 4 rows), centred across the stage, from its top. `pre` is where the picture stands
   * until the hero lifts (by default at the stage's top, so the frame has no empty stage waiting), or a chart's rect
   * pushed in while it plays (its x following the front; see HomingOpts.push).
   */
  place(rect: HomeBox, stage?: HomeBox, pre?: HomeBox) {
    this.rect = rect;
    if (this.mode === 'grow') { this.pre = pre ?? this.pre; return; }
    const hero = this.pieces.find((p) => p.hero);
    if (!this.lift || !hero || !stage) return;
    const [sx, sy, sw, sh] = stage, room = sh - (this.o.note ? 84 : 0), [, , hw, hh] = hero.box;
    const alpha = hero.sprite.getContext('2d')!.getImageData(0, 0, hw, hh).data;
    const empty = (x: number) => { for (let y = 0; y < hh; y++) if (alpha[(y * hw + x) * 4 + 3]) return false; return true; };
    let rows: [number, number][] = [[0, hw]], k = Math.min(sw / hw, room / hh, 2);
    for (let z = 2; z >= 0.5; z -= 0.05) {
      const split = wordRows(hw, hh, sw / z, empty), h = (split.length * 1.4 - 0.4) * hh * z;
      if (split.length <= 4 && h <= room && Math.max(...split.map(([a, b]) => b - a)) * z <= sw) { rows = split; k = z; break; }
    }
    const lead = hh * k * 0.4, widest = Math.max(...rows.map(([a, b]) => b - a)) * k, x0 = sx + (sw - widest) / 2;
    this.lift.rows = rows.map(([a, b], i) => ({ span: [a, b], to: [x0, sy + i * (hh * k + lead), (b - a) * k, hh * k] }));
    if (this.shown) {
      // (the picture set down large at the frame's lower right, at most 2 screen px a source px, over the page's edge)
      const [, , bw, bh] = this.shown.box;
      let w = Math.min(W * 0.46, 2 * bw), h = (w * bh) / bw;
      if (h > 540) { h = 540; w = (h * bw) / bh; }
      this.shown.to = [W - 40 - w, Math.max(sy + sh + 40, SAFE.bottom - 60 - h), w, h];
    }
    this.pre = pre ?? [rect[0], Math.min(rect[1], sy), rect[2], rect[3]];
  }

  /**
   * A chart pushed in while it plays (see HomingOpts.push): the plot from just under the key words down to the frame's
   * foot, as large as its pixels stay sharp (1.5 screen px a source px); the chart's own title, above the plot, waits
   * out of the frame. Call it again once laid out to move the room.
   */
  pushIn(push: [number, number]) {
    this.o.push = push;
    this.pre = null;
    if (!this.plotBox) return;
    const [, py, , ph] = this.plotBox, crop = this.crop, s0 = this.rect[2] / crop[2], s = Math.min(1.5, (push[1] - push[0]) / (ph * 1.25));
    if (s > s0 * 1.08) this.pre = [0, push[0] + 0.05 * ph * s - (py - crop[1]) * s, crop[2] * s, crop[3] * s];
  }

  /** The room the lifted hero takes in the stage (screen px, its note's included), 0 when it does not lift. */
  stageHeight(): number {
    const rows = this.lift?.rows ?? [];
    if (!rows.length) return 0;
    const last = rows[rows.length - 1]!.to, first = rows[0]!.to;
    return last[1] + last[3] - first[1] + (this.o.note ? 84 : 0);
  }

  /** Where the picture stands at t (screen px): `pre` till the hero lifts or the chart lands, easing to its rect then. */
  private viewAt(t: number): HomeBox {
    const pre = this.pre;
    if (!pre) return this.rect;
    if (this.lift) return lerpBox(pre, this.rect, EASE.move(clamp((t - this.lift.at) / LIFT)));
    // (pushed in, the chart's focus held a little right of the middle, as far as its edges let it; settling as it lands)
    const s = pre[2] / this.crop[2], x = clamp(W * 0.58 - (this.focus(t) - this.crop[0]) * s, Math.min(0, W - pre[2]), 0);
    return lerpBox([x, pre[1], pre[2], pre[3]], this.rect, EASE.move(clamp((t - (this.done ?? this.heroAt ?? this.o.t0)) / SETTLE)));
  }

  /** The source x a chart's move is at: its front, or its newest bar rising (between two bars, the run from one to the next). */
  private focus(t: number): number {
    if (this.sweep) { const [bx, , bw] = this.sweep.box; return bx + bw * EASE.move(clamp((t - this.sweep.t0) / (this.sweep.t1 - this.sweep.t0))); }
    const bars = this.pieces.filter((p) => !p.rider), n = bars.length;
    if (!n) return this.crop[0] + this.crop[2] / 2;
    const first = bars[0]!.at, last = bars[n - 1]!.at, f = n > 1 && last > first ? clamp((t - first) / (last - first)) * (n - 1) : n - 1;
    const i = Math.floor(f), mid = (p: Placed) => p.box[0] + p.box[2] / 2;
    return lerp(mid(bars[i]!), mid(bars[Math.min(n - 1, i + 1)]!), f - i);
  }

  /**
   * A chart's figure at t as a share of its value, read off the bars on their one scale from the baseline: the bar the
   * wave last brought (nearly) up (its stack's height against the hero's), then the hero as it rises, so at any frame the figure is
   * what a bar on screen reads; a drawn-on chart's 1 once its front is through. null while there is nothing to read.
   */
  figureShare(t: number): number | null {
    if (this.sweep) return t >= this.sweep.t1 ? 1 : null;
    const bars = this.pieces.filter((p) => !p.rider), hero = bars.find((p) => p.hero);
    if (!hero?.stack) return null;
    const rise = EASE.enterSoft(clamp((t - hero.at) / this.dur)), last = bars.filter((p) => t >= p.at + this.dur * 0.6).pop();
    if (t >= hero.at + this.dur) return 1;
    const share = Math.max(t >= hero.at ? rise : 0, last?.stack ? last.stack / hero.stack : 0);
    return share > 0 ? share : null;
  }

  /** Screen px of a source point. */
  toScreen(x: number, y: number): [number, number] {
    const [cx, cy, cw, ch] = this.crop, [rx, ry, rw, rh] = this.rect;
    return [rx + ((x - cx) / cw) * rw, ry + ((y - cy) / ch) * rh];
  }
  private screenBox([x, y, w, h]: HomeBox): HomeBox {
    const [a, b] = this.toScreen(x, y), [c, d] = this.toScreen(x + w, y + h);
    return [a, b, c - a, d - b];
  }

  /** Every piece home (and no sweep under way): the frame is the picture itself. */
  home(t: number): boolean {
    if (this.sweep) return t >= this.sweep.t1;
    if (this.apart) return t < this.apart.open || t >= this.apart.close + 0.6 + 0.02 * this.pieces.length;
    return this.pieces.every((p) => t >= p.at + this.dur + 0.4);
  }

  /** When the hero has landed (film s), or null with no hero. */
  landed(): number | null { return this.heroAt; }

  /** The hero's box in the picture (source px), or null. */
  heroSource(): HomeBox | null { return this.pieces.find((p) => p.hero)?.box ?? null; }

  /** A drawn-on chart's reading at t: the x its front stands over, read off its ticks; null before it starts or with none. */
  reading(t: number): string | null {
    const sw = this.sweep;
    if (!sw || !this.o.ticks?.length || t < sw.t0) return null;
    return tickAt(this.o.ticks, sw.box[0] + sw.box[2] * EASE.move(clamp((t - sw.t0) / (sw.t1 - sw.t0))));
  }

  /** A chart drawn on behind a front (no bars to raise). */
  get drawnOn(): boolean { return !!this.sweep; }

  /** The hero's box on screen where it ends (in the stage when it lifts), or null. */
  heroRect(): HomeBox | null {
    const h = this.pieces.find((p) => p.hero), rows = this.lift?.rows.map((r) => r.to);
    if (!rows?.length) return h ? this.screenBox(h.box) : null;
    const x0 = Math.min(...rows.map((r) => r[0])), y0 = rows[0]![1], x1 = Math.max(...rows.map((r) => r[0] + r[2])), y1 = rows[rows.length - 1]![1] + rows[rows.length - 1]![3];
    return [x0, y0, x1 - x0, y1 - y0];
  }

  /** Draws the picture and its pieces at t: the ground round the picture is the caller's (the frame's own ground, or a backdrop). */
  draw(c: CanvasRenderingContext2D, t: number, o: { shadow?: boolean } = {}) {
    // (the picture where it stands at t: before a lift, or pushed in while a chart plays)
    const rest = this.rect;
    this.rect = this.viewAt(t);
    try { this.drawAt(c, t, o); } finally { this.rect = rest; }
    // (pushed in, the plot is seen through a window: its edges fade into the paper, so a label the window crosses
    // is never read cut mid-word; the fade goes as the chart settles back whole)
    if (this.mode === 'grow' && this.pre && this.o.push) {
      const k = 1 - EASE.move(clamp((t - (this.done ?? this.heroAt ?? this.o.t0)) / SETTLE));
      if (k > 0.01) {
        const paper = (a: number) => `rgba(${this.ground.join(',')},${a})`, top = this.o.push[0] - 6, edge = 130;
        const fade = (x0: number, y0: number, x1: number, y1: number, rect: HomeBox) => {
          const g = c.createLinearGradient(x0, y0, x1, y1);
          g.addColorStop(0, paper(k)); g.addColorStop(1, paper(0));
          c.fillStyle = g; c.fillRect(...rect);
        };
        c.save();
        fade(0, top, 0, top + edge, [0, top, W, edge]);
        fade(0, 0, edge, 0, [0, top, edge, H - top]);
        fade(W, 0, W - edge, 0, [W - edge, top, edge, H - top]);
        c.restore();
      }
    }
  }

  private drawAt(c: CanvasRenderingContext2D, t: number, o: { shadow?: boolean }) {
    const [cx, cy, cw, ch] = this.crop, [rx, ry, rw, rh] = this.rect;
    c.save();
    c.imageSmoothingQuality = 'high';
    if (this.o.push) { c.beginPath(); c.rect(0, this.o.push[0] - 6, W, H); c.clip(); }
    const part = this.notePart(c, t);
    if (this.home(t)) {
      if (part) {
        // (the page parted under the hero line: the rows under it drawn lower, its paper showing in the gap)
        const [py, d] = part, sy = cy + ((py - ry) * ch) / rh;
        c.drawImage(this.src, cx, cy, cw, sy - cy, rx, ry, rw, py - ry);
        c.save();
        c.beginPath(); c.rect(rx, py, rw, ry + rh - py); c.clip();
        c.fillStyle = `rgb(${this.ground.join(',')})`; c.fillRect(rx, py, rw, d);
        c.drawImage(this.src, cx, sy, cw, cy + ch - sy, rx, py + d, rw, ry + rh - py);
        // (the line pushed past the picture's foot fades into its paper, never read cut mid-height)
        const g = c.createLinearGradient(0, ry + rh - d, 0, ry + rh);
        g.addColorStop(0, `rgba(${this.ground.join(',')},0)`); g.addColorStop(1, `rgb(${this.ground.join(',')})`);
        c.fillStyle = g; c.fillRect(rx, ry + rh - d, rw, d);
        c.restore();
      } else c.drawImage(this.src, cx, cy, cw, ch, rx, ry, rw, rh);
      const lit = this.pieces.find((p) => p.tint instanceof HTMLCanvasElement);
      if (lit) this.tinted(c, lit, this.screenBox(lit.box), 0, t);
      this.edgeFade(c);
      this.lifted(c, t);
      this.heroMarks(c, t);
      c.restore();
      return;
    }
    c.drawImage(this.plate, cx, cy, cw, ch, rx, ry, rw, rh);
    if (this.sweep) { this.drawSweep(c, t); c.restore(); return; }
    const sx = rw / cw;
    const poses = this.pieces.map((p, i) => {
      const hb = this.screenBox(p.box), home: [number, number] = [hb[0] + hb[2] / 2, hb[1] + hb[3] / 2];
      const from = this.o.from ? this.toScreen(...this.o.from) : undefined;
      const owner = p.rider ? this.pieces.find((q) => q.riders?.includes(i)) : undefined;
      const pose = piecePose(this.mode, t, { at: p.at, dur: this.dur, home, from, i: p.row ?? i, n: p.row !== undefined ? this.rows : this.pieces.length, apart: this.apart ? { ...this.apart, hero: p.hero, top: !!this.lift } : undefined });
      if (part && home[1] > part[0]) pose.dy += part[1];
      return { p, hb, pose, owner };
    });
    if (this.mode === 'stream' || this.mode === 'arrive') {
      // (while the chain runs the page stands back under a veil of its own paper, so a piece in flight reads on top of
      // it, never as type over type; each piece lands crisp, and the veil lifts as the last one is home)
      const rest = this.pieces.filter((p) => !p.hero || this.pieces.length === 1), last = Math.max(...rest.map((p) => p.at + this.dur)), veil = 0.62 * smoothstep(this.o.t0 - 0.05, this.o.t0 + 0.3, t) * (1 - smoothstep(last, last + 0.45, t));
      c.save();
      // (a slot still waiting is bare paper: a shaded block there reads as a placeholder bar)
      if (veil > 0.01) { c.fillStyle = `rgba(${this.ground.join(',')},${veil})`; c.fillRect(rx, ry, rw, rh); }
      c.restore();
    }
    // (lifted pieces over resting ones; a rider over its bar)
    const order = [...poses].sort((a, b) => a.pose.lift - b.pose.lift);
    for (const { p, hb, pose, owner } of order) {
      if (pose.alpha <= 0 || (p.hero && this.lift && t >= this.lift.at)) continue;
      const [x, y, w, h] = hb;
      c.save();
      c.globalAlpha = pose.alpha;
      if (this.mode === 'grow') {
        // a bar rises out of its baseline, clipped to its home; its rider sits on its top
        const ownerPose = owner ? piecePose('grow', t, { at: owner.at, dur: this.dur, home: [0, 0], i: 0, n: 1 }) : null;
        const rise = owner ? this.screenBox(owner.box)[3] * (1 - (ownerPose!.grow)) : h * (1 - pose.grow);
        if (owner && ownerPose!.alpha <= 0) { c.restore(); continue; }
        if (!owner) { c.beginPath(); c.rect(x - 2, y - 2, w + 4, h + 2); c.clip(); }
        c.drawImage(p.sprite, x, y + rise, w, h);
        if (p.tint && pose.grow > 0.98) this.tinted(c, p, hb, rise, t);
        if (!owner && pose.grow < 1 && lum(this.ground) < 0.45) glow(c, x + w / 2, y + rise, Math.max(w * 0.6, 26 * sx), 1 - pose.grow);
        c.restore();
        continue;
      }
      const s = pose.scale, cxp = x + w / 2 + pose.dx, cyp = y + h / 2 + pose.dy;
      c.translate(cxp, cyp);
      c.rotate(pose.rot);
      c.scale(s, s);
      if (o.shadow !== false && pose.lift > 0.02) {
        // (a piece in flight carries its own paper: it covers what it passes over, one whole cut-out, never text on text)
        const paper = () => { roundRect(c, -w / 2 - 10, -h / 2 - 10, w + 20, h + 20, 8); c.fill(); };
        castShadow(c, paper, { height: 0.2 + 1.3 * pose.lift, on: `rgb(${p.ground.join(',')})` });
        c.save();
        c.fillStyle = `rgb(${p.ground.join(',')})`;
        paper();
        c.restore();
      }
      c.drawImage(p.sprite, -w / 2, -h / 2, w, h);
      c.restore();
    }
    this.edgeFade(c);
    this.lifted(c, t);
    this.heroMarks(c, t);
    c.restore();
  }

  /** A page wider than the frame fades into its own paper where the frame cuts it: a line it crosses is never read cut mid-word. */
  private edgeFade(c: CanvasRenderingContext2D) {
    if (this.mode === 'grow') return;
    const [rx, ry, rw, rh] = this.rect, paper = (a: number) => `rgba(${this.ground.join(',')},${a})`, edge = 120;
    for (const [cut, x0, x1] of [[rx + rw > W + 2, W - edge, W], [rx < -2, edge, 0]] as const) {
      if (!cut) continue;
      const g = c.createLinearGradient(x0, 0, x1, 0);
      g.addColorStop(0, paper(0)); g.addColorStop(1, paper(1));
      c.fillStyle = g;
      c.fillRect(Math.min(x0, x1), ry, edge, rh);
    }
  }

  /** The hero lifting from its slot into the stage, each of its rows on one straight path, its slot bare and outlined behind it. */
  private lifted(c: CanvasRenderingContext2D, t: number) {
    const hero = this.pieces.find((p) => p.hero);
    if (!this.lift?.rows.length || !hero || t < this.lift.at) return;
    const [hx, hy, hw, hh] = this.screenBox(hero.box), s = hw / hero.box[2];
    c.save();
    c.fillStyle = `rgb(${hero.ground.join(',')})`;
    c.fillRect(hx, hy, hw, hh);
    c.strokeStyle = hexA(HEX.signal, 0.9 * smoothstep(0, 0.3, (t - this.lift.at) / LIFT));
    c.lineWidth = 3;
    c.setLineDash([12, 9]);
    c.strokeRect(hx - 6, hy - 6, hw + 12, hh + 12);
    c.restore();
    // (each row travels as the strip cut from the page: its own paper under it, a shadow that rises with it and settles)
    this.lift.rows.forEach(({ span: [a, b], to: [tx, ty, tw, th] }, i) => {
      const k = EASE.move(clamp((t - this.lift!.at - i * 0.08) / LIFT)), high = Math.sin(Math.PI * k), pad = 12;
      const x = lerp(hx + a * s, tx, k), y = lerp(hy, ty, k), w = lerp((b - a) * s, tw, k), h = lerp(hh, th, k);
      const strip = () => { roundRect(c, x - pad, y - pad, w + 2 * pad, h + 2 * pad, 10); c.fill(); };
      castShadow(c, strip, { height: 0.6 + 1.2 * high, on: `rgb(${hero.ground.join(',')})` });
      c.save();
      c.fillStyle = `rgb(${hero.ground.join(',')})`;
      strip();
      c.restore();
      c.drawImage(hero.sprite, a, 0, b - a, hero.box[3], x, y, w, h);
    });
    const sh = this.shown;
    if (!sh?.to) return;
    // (the page's picture: its slot bare and outlined, the picture carried out on its own paper, turned a touch)
    const k = EASE.move(clamp((t - this.lift.at - 0.2) / LIFT));
    if (k <= 0) return;
    const [fx, fy, fw, fh] = this.screenBox(sh.box), [tx, ty, tw, th] = sh.to, high = Math.sin(Math.PI * k), pad = 14;
    c.save();
    c.fillStyle = `rgb(${this.ground.join(',')})`;
    c.fillRect(fx, fy, fw, fh);
    c.strokeStyle = hexA(HEX.signal, 0.9 * k);
    c.lineWidth = 3;
    c.setLineDash([12, 9]);
    c.strokeRect(fx - 6, fy - 6, fw + 12, fh + 12);
    c.restore();
    const x = lerp(fx, tx, k), y = lerp(fy, ty, k), w = lerp(fw, tw, k), h = lerp(fh, th, k);
    c.save();
    c.translate(x + w / 2, y + h / 2);
    c.rotate(0.025 * k);
    castShadow(c, () => c.fillRect(-w / 2 - pad, -h / 2 - pad, w + 2 * pad, h + 2 * pad), { height: 0.8 + 1.2 * high, on: `rgb(${this.ground.join(',')})` });
    c.fillStyle = '#fff';
    c.fillRect(-w / 2 - pad, -h / 2 - pad, w + 2 * pad, h + 2 * pad);
    c.drawImage(this.src, sh.box[0], sh.box[1], sh.box[2], sh.box[3], -w / 2, -h / 2, w, h);
    c.restore();
  }

  /** The hero bar turning the accent as it lands (over 0.25 s). */
  private tinted(c: CanvasRenderingContext2D, p: Placed, [x, y, w, h]: HomeBox, rise: number, t: number) {
    if (!(p.tint instanceof HTMLCanvasElement)) return;
    c.save();
    c.globalAlpha = smoothstep(0, 0.25, t - (p.at + this.dur));
    c.drawImage(p.tint, x, y + rise, w, h);
    c.restore();
  }

  /**
   * The chart played forward over its bare plate (drawn under this): the source left of the front, the plot right of it
   * still its gridlines and paper, a mark where the front meets the data and the front's tag riding over it.
   */
  private drawSweep(c: CanvasRenderingContext2D, t: number) {
    const sw = this.sweep!, [bx, by, bw, bh] = sw.box, k = EASE.move(clamp((t - sw.t0) / (sw.t1 - sw.t0)));
    const [cx, cy, cw, ch] = this.crop, [rx, ry, rw, rh] = this.rect;
    const [, py, , ph] = this.plotBox ?? sw.box, fx = t < sw.t0 ? bx : bx + Math.max(1, bw * k), [, sy0] = this.toScreen(bx, py), [front, sy1] = this.toScreen(fx, py + ph);
    const dark = lum(sw.paper) < 0.45;
    c.save();
    c.beginPath(); c.rect(rx, ry, front - rx, rh); c.clip();
    c.drawImage(this.src, cx, cy, cw, ch, rx, ry, rw, rh);
    c.restore();
    // (a small mark or a line of type the front has reached shows whole: a label is never cut mid-word)
    for (const b of this.bits) if (b[0] < fx && b[0] + b[2] > fx) { const [x, y, w, h] = this.screenBox(b); c.drawImage(this.src, b[0], b[1], b[2], b[3], x, y, w, h); }
    c.save();
    c.strokeStyle = dark ? 'rgba(255,255,255,0.85)' : 'rgba(20,20,22,0.8)';
    c.lineWidth = 2;
    c.beginPath(); c.moveTo(front, sy0); c.lineTo(front, sy1); c.stroke();
    let top: number | null = null;
    for (let x = Math.round(fx) - 1; x >= Math.round(fx) - 6 && top === null; x--) top = this.tops?.get(x) ?? null;
    const my = top === null ? null : this.toScreen(0, top)[1], on = 1 - smoothstep(sw.t1, sw.t1 + 0.3, t);
    if (my !== null && t >= sw.t0 && on > 0) {
      // (a light on a dark plot; on paper a crisp accent dot, ringed in the paper: a glow there is a smudge)
      if (dark) glow(c, front, my, 34, on);
      else { c.globalAlpha = on; c.fillStyle = `rgb(${sw.paper.join(',')})`; c.beginPath(); c.arc(front, my, 13, 0, Math.PI * 2); c.fill(); c.fillStyle = HEX.signal; c.beginPath(); c.arc(front, my, 9, 0, Math.PI * 2); c.fill(); c.globalAlpha = 1; }
    }
    // (the tag rides the front over the data, or under it where the data stands high, clear of the axis' own labels)
    const tag = this.o.readout ? null : tickAt(this.o.ticks ?? [], fx);
    if (tag) chip(c, tag, front, my === null ? sy0 + 8 : my - 74 >= sy0 ? my - 74 : Math.min(sy1 - 54, my + 30), dark);
    c.restore();
  }

  /**
   * Where the note's chip goes beside the hero (its left, top and width; it is 56 px tall), and whether the page
   * parts for it: a bar's over its top, clear of its neighbours; anything else beside the hero where the frame has
   * room, else under it (a page parting under a line of text there, so the chip never covers the next line), else
   * over it.
   */
  private notePlace(c: CanvasRenderingContext2D): { tx: number; ty: number; tw: number; parts: boolean } | null {
    const hb = this.heroRect();
    if (!this.o.note || !hb) return null;
    const [x, y, w, h] = hb, below = y + h + 70 < READ_FOOT - 64;
    c.save();
    c.font = font(TYPE.label, 40);
    const tw = c.measureText(this.o.note).width + 36;
    c.restore();
    const bar = this.mode === 'grow', right = !bar && x + w + 24 + tw < W - 24;
    const tx = bar ? clamp(x + w / 2 - tw / 2, 24, W - tw - 24) : right ? x + w + 24 : clamp(x, 24, W - tw - 24), ty = bar ? y - 74 : right ? y + h / 2 - 28 : below ? y + h + 34 : y - 70;
    return { tx, ty, tw, parts: !bar && !right && below && !this.lift && !this.sweep };
  }

  /** The page parting under the hero line for its note at t: [the screen y it parts at, the px open], or null. */
  private notePart(c: CanvasRenderingContext2D, t: number): [number, number] | null {
    const at = this.heroAt, hb = this.heroRect(), n = at !== null && t >= at ? this.notePlace(c) : null;
    return n?.parts && hb ? [hb[1] + hb[3] + 6, 96 * EASE.move(clamp((t - at! - 0.05) / 0.35))] : null;
  }

  /** The hero, landed: the accent underline drawn under it and its note. */
  private heroMarks(c: CanvasRenderingContext2D, t: number) {
    const hb = this.heroRect(), at = this.heroAt;
    if (!hb || at === null || this.sweep) return;
    // (a bar is marked by its accent: no underline under the baseline)
    const rows = this.lift?.rows.length ? this.lift.rows.map((r) => r.to) : [hb];
    if (this.mode !== 'grow') rows.forEach(([rx, ry, rw, rh], i) => underline(c, rx, rx + rw, ry + rh + 10, t, at + 0.05 + i * 0.2, { dur: 0.35, width: 9 }));
    if (this.o.note && t >= at + 0.25) {
      const k = EASE.pop(clamp((t - at - 0.25) / DUR.move)), { tx, ty, tw } = this.notePlace(c)!;
      c.save();
      c.font = font(TYPE.label, 40);
      c.translate(tx + tw / 2, ty + 28);
      c.rotate(-0.04);
      c.scale(k, k);
      castShadow(c, () => { roundRect(c, -tw / 2, -28, tw, 56, 28); c.fill(); }, { height: 0.4 });
      c.fillStyle = HEX.signal;
      roundRect(c, -tw / 2, -28, tw, 56, 28);
      c.fill();
      c.fillStyle = '#fff';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(this.o.note, 0, 2);
      c.restore();
    }
  }
}

/**
 * Where a picture's ink stands inside `crop` (source px): its empty margins trimmed off each side, a frame line drawn
 * round it (a row or column of ink across 90% of it) taken as margin, padded `pad` px. The crop when it has no ink.
 * @internal
 */
export function inkBounds(px: HomePx, crop: HomeBox, pad = 16): HomeBox {
  const [cx, cy, cw, ch] = crop.map(Math.round) as HomeBox, g = groundOf(px, crop, { all: true });
  const ink = (x: number, y: number) => diffAt(px, idx(px, cx + x, cy + y), g) > 18;
  const cols = new Int32Array(cw), rows = new Int32Array(ch), ruleX = new Uint8Array(cw), ruleY = new Uint8Array(ch);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if (ink(x, y)) { cols[x]++; rows[y]++; }
  // (a frame line's rows and columns are left out of the counts, so the margin it crosses reads empty)
  cols.forEach((n, x) => { ruleX[x] = n > 0.9 * ch ? 1 : 0; });
  rows.forEach((n, y) => { ruleY[y] = n > 0.9 * cw ? 1 : 0; });
  cols.fill(0); rows.fill(0);
  for (let y = 0; y < ch; y++) if (!ruleY[y]) for (let x = 0; x < cw; x++) if (!ruleX[x] && ink(x, y)) { cols[x]++; rows[y]++; }
  const bare = (n: number) => n < 2;
  let x0 = 0, x1 = cw - 1, y0 = 0, y1 = ch - 1;
  while (x0 < x1 && bare(cols[x0]!)) x0++;
  while (x1 > x0 && bare(cols[x1]!)) x1--;
  while (y0 < y1 && bare(rows[y0]!)) y0++;
  while (y1 > y0 && bare(rows[y1]!)) y1--;
  if (x1 - x0 < 8 || y1 - y0 < 8) return crop;
  const a = Math.max(cx, cx + x0 - pad), b = Math.max(cy, cy + y0 - pad);
  return [a, b, Math.min(cx + cw, cx + x1 + 1 + pad) - a, Math.min(cy + ch, cy + y1 + 1 + pad) - b];
}

/**
 * A plot's bare paper inside `box` (source px), its data taken off and its rules kept, read from its own pixels: each
 * row is the colour it mostly is across the box (the paper, or its gridline's own shade), and a column mostly one colour
 * other than its rows' (a vertical gridline, an axis) keeps that colour down its length. RGBA, row by row.
 */
function plotPaper(px: HomePx, box: HomeBox): Uint8ClampedArray<ArrayBuffer> {
  const [bx, by, bw, bh] = box, out = new Uint8ClampedArray(bw * bh * 4);
  // (the commonest colour of a run of pixels, in buckets of 8 levels a channel, then averaged, and how many it had)
  const commonest = (at: (k: number) => number, n: number): [RGB, number] => {
    const sums = new Map<number, [number, number, number, number]>();
    for (let k = 0; k < n; k++) {
      const i = at(k), r = px.data[i]!, g = px.data[i + 1]!, b = px.data[i + 2]!, key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      const s = sums.get(key) ?? [0, 0, 0, 0];
      s[0] += r; s[1] += g; s[2] += b; s[3]++;
      sums.set(key, s);
    }
    let best: [number, number, number, number] = [255, 255, 255, 0];
    for (const s of sums.values()) if (s[3] > best[3]) best = s;
    return [[best[0] / Math.max(1, best[3]), best[1] / Math.max(1, best[3]), best[2] / Math.max(1, best[3])], best[3]];
  };
  const rows = Array.from({ length: bh }, (_, y) => commonest((k) => idx(px, bx + k, by + y), bw)[0]);
  const cols = Array.from({ length: bw }, (_, x) => {
    const off: number[] = [];
    for (let y = 0; y < bh; y++) { const i = idx(px, bx + x, by + y); if (diffAt(px, i, rows[y]!) > 18) off.push(i); }
    if (off.length < bh * 0.5) return null;
    const [c, n] = commonest((k) => off[k]!, off.length);
    return n >= bh * 0.4 ? c : null;
  });
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const c = cols[x] ?? rows[y]!, o = (y * bw + x) * 4;
    out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255;
  }
  return out;
}

const union = (a: HomeBox, b: HomeBox): HomeBox => {
  const x0 = Math.min(a[0], b[0]), y0 = Math.min(a[1], b[1]);
  return [x0, y0, Math.max(a[0] + a[2], b[0] + b[2]) - x0, Math.max(a[1] + a[3], b[1] + b[3]) - y0];
};
const clipBox = (a: HomeBox, to: HomeBox): HomeBox => {
  const x0 = Math.max(a[0], to[0]), y0 = Math.max(a[1], to[1]);
  return [x0, y0, Math.max(0, Math.min(a[0] + a[2], to[0] + to[2]) - x0), Math.max(0, Math.min(a[1] + a[3], to[1] + to[3]) - y0)];
};

/** The screen rect a crop fits: the frame's width less 48 px a side, or its height between `top` (default the safe top) and the safe area's foot. @internal */
export function fitRect([, , cw, ch]: HomeBox, top?: number): HomeBox {
  const y0 = top ?? SAFE.top, room = SAFE.bottom - y0, w = Math.min(W - 96, (room * cw) / ch), h = (w * ch) / cw;
  return [(W - w) / 2, top !== undefined ? y0 : y0 + (room - h) / 2, w, h];
}

/**
 * The scale a tall picture is set at to fill the frame's width less 48 px a side and run on off its foot: never under
 * `fit` (its scale fitted whole), smaller than the width only as far as its hero's foot (`heroFoot`, source px) must
 * stand at most `room` px under the picture's top.
 * @internal
 */
export function fillScale([, cy, cw]: HomeBox, fit: number, heroFoot: number | null, room: number): number {
  return Math.max(fit, Math.min((W - 96) / cw, heroFoot === null ? Infinity : room / (heroFoot - cy)));
}

/** The smallest of a capture's measured parts whose words hold `q` (case and spacing aside), as a box; null when none. */
function boxOfWords(m: Media, q: string): HomeBox | null {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim(), want = norm(q);
  const hits = (m.boxes ?? []).filter((b) => norm(b.text).includes(want));
  return hits.length ? hits.reduce((a, b) => (area(b.box) < area(a.box) ? b : a)).box : null;
}

/**
 * A line `w` px long cut at its word spaces (runs of empty columns at least an eighth of its height `h`) into as few
 * rows of at most `max` px as it can, balanced (each cut at the space nearest an even share): [start, end] spans. A
 * line with no space to cut at stays one row, however long.
 * @internal
 */
export function wordRows(w: number, h: number, max: number, empty: (x: number) => boolean): [number, number][] {
  const runs: [number, number][] = [];
  for (let x = 0, run = 0; x <= w; x++) {
    if (x < w && empty(x)) { run++; continue; }
    if (run && x - run > 0 && x < w) runs.push([x - run, x]);
    run = 0;
  }
  const need = spaceWidth(runs.map(([a, b]) => b - a), h), gaps = runs.filter(([a, b]) => b - a >= need);
  let rows: [number, number][] = [[0, w]];
  for (let n = Math.ceil(w / max); n > 1 && n <= gaps.length + 1; n++) {
    rows = [];
    let start = 0;
    for (let i = 1; i < n; i++) {
      const at = (w * i) / n, cut = gaps.filter(([a]) => a > start).reduce<[number, number] | null>((b, g) => (!b || Math.abs(g[0] - at) < Math.abs(b[0] - at) ? g : b), null);
      if (!cut) break;
      rows.push([start, cut[0]]);
      start = cut[1];
    }
    rows.push([start, w]);
    if (rows.every(([a, b]) => b - a <= max)) break;
  }
  return rows;
}

/**
 * The narrowest word space among a line's gaps (runs of empty columns, px; `h` the line's height): the gaps split in two
 * kinds where they differ most (Otsu's split), the wide kind the spaces when it is clearly wider; gaps all of one kind
 * are spaces when they are wide (an eighth of the line's height), else the line has none (Infinity). A gap between two
 * letters of a word is never taken for a space, however wide a pair sets it.
 * @internal
 */
export function spaceWidth(gaps: number[], h: number): number {
  const s = [...gaps].sort((a, b) => a - b), floor = Math.max(3, Math.round(h / 8)), mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
  let best = 0, thr = 0, lo = 0, hi = 0;
  for (let i = 1; i < s.length; i++) {
    if (s[i] === s[i - 1]) continue;
    const m0 = mean(s.slice(0, i)), m1 = mean(s.slice(i)), v = i * (s.length - i) * (m1 - m0) ** 2;
    if (v > best) { best = v; thr = s[i]!; lo = m0; hi = m1; }
  }
  if (thr && hi >= 1.6 * lo && hi - lo >= 2) return Math.max(3, thr);
  return s.length && s[0]! >= floor ? s[0]! : Infinity;
}

/**
 * A box of type (source px) widened at an edge that cuts through a word to that word's end (the next word space beyond
 * it, at most a long word further and inside `limit`): a line lifted out never starts or ends on half a word.
 * @internal
 */
export function wholeWords(px: HomePx, box: HomeBox, ground: RGB, limit: HomeBox): HomeBox {
  const [x0, y0, w, h] = box.map(Math.round) as HomeBox;
  const col = (x: number) => { for (let y = Math.max(0, y0); y < Math.min(px.height, y0 + h); y++) if (diffAt(px, idx(px, x, y), ground) > 24) return true; return false; };
  const runs: number[] = [];
  for (let x = x0, r = 0; x <= x0 + w; x++) { if (x < x0 + w && !col(x)) { r++; continue; } if (r && x - r > x0 && x < x0 + w) runs.push(r); r = 0; }
  const thr = spaceWidth(runs, h);
  if (!Number.isFinite(thr)) return box;
  // (an edge cuts a word when ink stands on both sides of it; it runs on at most a long word, 6 line heights)
  let a = x0, b = x0 + w;
  const far = Math.max(w * 0.2, h * 6);
  if (col(b - 1) && col(b)) { let x = b, r = 0; const end = Math.min(limit[0] + limit[2], b + far); while (x < end && r < thr) { r = col(x) ? 0 : r + 1; x++; } if (r >= thr) b = x - r + 1; }
  if (col(a) && col(a - 1)) { let x = a - 1, r = 0; const end = Math.max(limit[0], a - far); while (x >= end && r < thr) { r = col(x) ? 0 : r + 1; x--; } if (r >= thr) a = x + r; }
  return [a, y0, b - a, h];
}

/**
 * Small boxes joined into lines: two on one line (their spans overlap by half the shorter's height) and closer than
 * that height across are one box, so a label's glyphs show together.
 * @internal
 */
export function lineBoxes(boxes: HomeBox[]): HomeBox[] {
  const out = boxes.map((b) => [...b] as HomeBox);
  for (let merged = true; merged;) {
    merged = false;
    for (let i = 0; i < out.length && !merged; i++) for (let j = i + 1; j < out.length && !merged; j++) {
      const a = out[i]!, b = out[j]!, h = Math.min(a[3], b[3]);
      const across = Math.max(a[0], b[0]) - Math.min(a[0] + a[2], b[0] + b[2]), down = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
      if (down >= h * 0.5 && across <= h) {
        const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]);
        out[i] = [x, y, Math.max(a[0] + a[2], b[0] + b[2]) - x, Math.max(a[1] + a[3], b[1] + b[3]) - y];
        out.splice(j, 1);
        merged = true;
      }
    }
  }
  return out;
}

/** The hero's lift into the stage (s). */
const LIFT = 0.7;
/** A pushed-in chart's settle back to its rect as it lands (s). */
const SETTLE = 0.8;
const lerpBox = (a: HomeBox, b: HomeBox, k: number): HomeBox => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k), lerp(a[3], b[3], k)];
const area = (b: HomeBox) => Math.max(0, b[2]) * Math.max(0, b[3]);
function overlap(a: HomeBox, b: HomeBox) {
  const w = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]), h = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
  return w > 0 && h > 0 ? w * h : 0;
}
const lum = ([r, g, b]: RGB) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

/** A soft light on a moving top or front: the accent's warm core in a wide halo. */
function glow(c: CanvasRenderingContext2D, x: number, y: number, r: number, k: number) {
  if (k <= 0) return;
  c.save();
  c.globalCompositeOperation = 'lighter';
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(255,255,255,${0.95 * k})`);
  g.addColorStop(0.25, hexA(HEX.ember, 0.7 * k));
  g.addColorStop(1, hexA(HEX.signal, 0));
  c.fillStyle = g;
  c.fillRect(x - r, y - r, 2 * r, 2 * r);
  c.restore();
}

/**
 * The label for source x among `ticks`: between two ticks whose labels read as one number in the same words ("Year 25",
 * "Year 50") the number at x (whole when both are), else the nearest tick's label; null with no ticks.
 * @internal
 */
export function tickAt(ticks: { x: number; label: string }[], x: number): string | null {
  const list = [...ticks].sort((a, b) => a.x - b.x);
  if (!list.length) return null;
  const hi = list.findIndex((q) => q.x >= x), a = list[Math.max(0, hi < 0 ? list.length - 1 : hi - 1)]!, b = list[hi < 0 ? list.length - 1 : hi]!;
  const num = (s: string) => s.match(/^(\D*?)(-?\d[\d,]*(?:\.\d+)?)(\D*)$/);
  const ma = num(a.label), mb = num(b.label);
  if (a !== b && ma && mb && ma[1] === mb[1] && ma[3] === mb[3]) {
    const va = Number(ma[2]!.replace(/,/g, '')), vb = Number(mb[2]!.replace(/,/g, '')), u = clamp((x - a.x) / (b.x - a.x));
    const v = lerp(va, vb, u), whole = Number.isInteger(va) && Number.isInteger(vb);
    return `${ma[1]}${whole ? Math.round(v) : v.toFixed(1)}${ma[3]}`;
  }
  return Math.abs(x - a.x) <= Math.abs(b.x - x) ? a.label : b.label;
}

/** The front's tag: a small rounded chip with the x it stands over. */
function chip(c: CanvasRenderingContext2D, text: string, x: number, y: number, dark: boolean) {
  c.save();
  c.font = font(TYPE.label, 38);
  const w = c.measureText(text).width + 32;
  c.fillStyle = dark ? 'rgba(255,255,255,0.92)' : 'rgba(20,20,22,0.88)';
  roundRect(c, x - w / 2, y, w, 54, 12);
  c.fill();
  c.fillStyle = dark ? '#111' : '#fff';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, x, y + 28);
  c.restore();
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function hexA(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${clamp(a)})`;
}
