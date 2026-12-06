/**
 * Which pixels of a film are pinned chrome: a label, a bar, a border or a header that stays on the same spot
 * across scene cuts, as the picture beneath it changes. The renderer's sidecar knows only what a kit declares and a
 * hand-written scene declares nothing, so the mask is read from the pixels: the frames 2 before and 2 after each cut
 * (the sidecar's timeline entries when the film has them, else the cuts the frames show), at filmCheck's tile scale. A
 * tile is pinned at a cut when it holds structure (it is not a flat ground: a flat ground is unchanged at every cut)
 * and its mean luma is the same either side; it is pinned when that holds at 3 or more cuts and at most of them, then
 * closed (a gap of a tile in a bar is no gap) and cut into boxes.
 * Readers: filmCheck's dead area (chrome is no picture), pinnedNotes (the chrome budget), editRead and the type collision check (a bar).
 */
const { ffmpegBytes } = require("./util/media");
const { frameOf } = require("./frame");

const F = frameOf();
const AW = Math.round(F.w / 10), AH = Math.round(F.h / 10), TILE = 6, FPS = 30;
const TX = Math.floor(AW / TILE), TY = Math.floor(AH / TILE);
/** A tile with structure: its luma varies by this much (standard deviation, 0-255) at the cut's later frame. */
const STRUCTURE = 5;
/** A tile is unchanged across a cut within this mean luma. */
const SAME = 2.5;
/** A cut changes this much of the frame (mean abs luma) when it is a cut, and a tile near it by more. */
const CUT = 20;
/** The cuts a tile must hold across, and the share of the cuts it must hold across. */
const MIN_CUTS = 3;
const SHARE = 0.6;
/** A box under this many tiles is a speck, not an element. */
const MIN_TILES = 2;

const tileMean = (g, i, j) => { let s = 0; for (let y = j * TILE; y < (j + 1) * TILE; y++) for (let x = i * TILE; x < (i + 1) * TILE; x++) s += g[y * AW + x]; return s / (TILE * TILE); };
const tileSd = (g, i, j) => { let s = 0, q = 0; for (let y = j * TILE; y < (j + 1) * TILE; y++) for (let x = i * TILE; x < (i + 1) * TILE; x++) { const v = g[y * AW + x]; s += v; q += v * v; } const m = s / (TILE * TILE); return Math.sqrt(Math.max(0, q / (TILE * TILE) - m * m)); };
const meanAbs = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]); return d / a.length; };

/** The frames of `film` at the audit's size, FPS a second, grey: [Uint8Array], or [] when it cannot be read. */
function framesOf(film) {
  let px;
  try { px = ffmpegBytes(["-i", film, "-vf", `fps=${FPS},scale=${AW}:${AH}:flags=area,format=gray`, "-f", "rawvideo", "-"], { timeoutMs: 10 * 60 * 1000, maxBuffer: 1024 * 1024 * 1024 }); } catch { return []; }
  const size = AW * AH;
  return Array.from({ length: Math.floor(px.length / size) }, (_, i) => px.subarray(i * size, (i + 1) * size));
}

/** The frames at which the picture cuts: a jump of CUT or more from the frame before that stands out from its neighbours' steps. */
function cutsIn(frames) {
  const d = frames.map((f, i) => (i ? meanAbs(frames[i - 1], f) : 0));
  return d.flatMap((v, i) => (v >= CUT && v > 2 * Math.max(d[i - 1] ?? 0, d[i + 1] ?? 0) ? [i] : []));
}

/** The boxes of the 8-connected pinned tiles of `mask`: [{x0, y0, x1, y1, tiles}] in px of the film's frame, tallest first. */
function boxesOf(mask) {
  const seen = new Uint8Array(mask.length), boxes = [];
  for (let k0 = 0; k0 < mask.length; k0++) {
    if (!mask[k0] || seen[k0]) continue;
    const stack = [k0], tiles = [];
    seen[k0] = 1;
    while (stack.length) {
      const k = stack.pop();
      tiles.push(k);
      const i = k % TX, j = Math.floor(k / TX);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const x = i + di, y = j + dj, n = y * TX + x;
        if (x >= 0 && x < TX && y >= 0 && y < TY && mask[n] && !seen[n]) { seen[n] = 1; stack.push(n); }
      }
    }
    if (tiles.length < MIN_TILES) continue;
    const xs = tiles.map((k) => k % TX), ys = tiles.map((k) => Math.floor(k / TX));
    boxes.push({ x0: Math.min(...xs) * TILE * 10, y0: Math.min(...ys) * TILE * 10, x1: (Math.max(...xs) + 1) * TILE * 10, y1: (Math.max(...ys) + 1) * TILE * 10, tiles: tiles.length, members: tiles });
  }
  return boxes.sort((a, b) => b.tiles - a.tiles);
}

/**
 * The pinned chrome of `film`: { mask (Uint8Array, TX x TY tiles), tx, ty, cuts (seconds), boxes: [{x0, y0, x1, y1, tiles,
 * from, to, cuts}] } (px of the film's frame; from and to the first and last cut it was pinned across, `cuts` how many),
 * or null when the film cannot be read. `cuts` are the film's scene cuts in seconds when the caller has them (the
 * sidecar's timeline entries); else the frames' own.
 */
function pinnedMask(film, { cuts = null } = {}) {
  const frames = framesOf(film);
  if (frames.length < 5) return null;
  const at = (Array.isArray(cuts) ? cuts.map((t) => Math.round(Number(t) * FPS)).filter((c) => Number.isFinite(c)) : cutsIn(frames)).filter((c) => c >= 2 && c + 2 < frames.length);
  const votes = new Uint16Array(TX * TY), held = [];
  let used = 0;
  for (const c of at) {
    const a = frames[c - 2], b = frames[c + 2];
    // (a real cut: most of the frame changes across it)
    let changed = 0;
    const own = new Uint8Array(TX * TY);
    for (let j = 0; j < TY; j++) for (let i = 0; i < TX; i++) {
      const k = j * TX + i;
      if (Math.abs(tileMean(a, i, j) - tileMean(b, i, j)) >= SAME) changed++;
      else if (tileSd(b, i, j) >= STRUCTURE) own[k] = 1;
    }
    if (changed < 0.3 * TX * TY) continue;
    used++;
    own.forEach((v, k) => { if (v) votes[k]++; });
    held.push({ c, own });
  }
  const need = Math.max(MIN_CUTS, Math.ceil(SHARE * used));
  let mask = Uint8Array.from(votes, (v) => (used >= MIN_CUTS && v >= need ? 1 : 0));
  // (closed: a dilation then an erosion over the 3x3 round each tile, so a gap of one tile in a bar is no gap)
  const sweep = (m, keep) => Uint8Array.from(m, (_, k) => { const i = k % TX, j = Math.floor(k / TX); let n = 0, t = 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const x = i + di, y = j + dj; if (x >= 0 && x < TX && y >= 0 && y < TY) { t++; n += m[y * TX + x]; } } return keep ? (n === t ? 1 : 0) : (n > 0 ? 1 : 0); });
  mask = sweep(sweep(mask, false), true);
  const boxes = boxesOf(mask).map(({ members, ...b }) => {
    const on = held.filter((h) => members.filter((k) => h.own[k]).length >= members.length / 2).map((h) => h.c / FPS);
    return { ...b, from: on.length ? Math.min(...on) : 0, to: on.length ? Math.max(...on) : 0, cuts: on.length };
  });
  return { mask, tx: TX, ty: TY, cuts: held.map((h) => h.c / FPS), boxes };
}

/**
 * The notes of the pinned elements over the film's chrome budget (`budget` boxes may stay: usually 0-1): one note a box, the largest `budget` boxes spared, each as "{from}-{to} s: ..." with its cells.
 */
function pinnedNotes(pin, { budget = 1 } = {}) {
  if (!pin) return [];
  const cells = require("./grid").cellsOf;
  return pin.boxes.slice(budget).map((b) => `${Math.round(b.from)}-${Math.round(b.to)} s: an element stays on the same spot across ${b.cuts} cuts (${cells([b.x0, b.y0, b.x1, b.y1])}: a held label, bar or border): the film's chrome budget is ${budget}; let it move with the story or drop it`);
}

module.exports = { pinnedMask, pinnedNotes };
