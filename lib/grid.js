/**
 * The anchor grid: the one coordinate a judge and a fixer share. After Code2Video's A1-F6 anchors
 * (showlab/Code2Video, MIT): its critic sees the rendered frames beside a grid image and an occupancy table in the
 * same coordinates, and names every fix by anchor. Our film agent writes free code, so nothing is placed by anchor:
 * the grid is a vocabulary ("the chip in B1 sits on the bar's label in B2: move it to A1") that the final fix, which
 * is judged again before it posts, reads back as pixels here. The grid finds nothing by itself; the judges' eyes do.
 *  - rows A-F top to bottom and columns 1-4 left to right over the read zone: the reel's frame's SAFE area above
 *    its CAPTIONS band (lib/frame.js, the engine's src/format.ts: where a viewer reads). On 9:16 that is x 90..930
 *    and y 250..1340 of the 1080x1920 frame, cells 210 x 182 px, and the strip right of x 930 is under Instagram's
 *    buttons;
 *  - two named bands, the whole frame's width: TOP (above the read zone: on 9:16 y 0..250, the app's header) and CAP
 *    (under the read zone to the captions' foot, y 1340..1496 on 9:16). Nothing to read sits in either;
 *  - FOOT, the whole frame's width under the safe area (on 9:16 y 1340..1920, under Instagram's caption): picture only,
 *    a dead FOOT is a fix and a lit, textured dark FOOT is not (filmCheck's `dead` measure names it).
 * The renderer measures where every key word stood (the sidecar's typeCells, engine/src/engine/readCheck.ts
 * typeRows) as a box in px: cellsOf names its cells, so CELLS stays this one table (a workspace's engine copy
 * cannot import the factory's lib).
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { ffmpeg } = require("./util/media");
const { ENGINE_FONTS } = require("./filmEngine");
const { removeTree } = require("./cleanup");
const { frameOf } = require("./frame");

const F = frameOf();
const ZONE = { x0: F.safe.left, x1: F.safe.right, y0: F.safe.top, y1: Math.min(F.safe.bottom, F.captions.top) };
const ROWS = "ABCDEF";
const COLS = 4;
const CW = (ZONE.x1 - ZONE.x0) / COLS;
const RH = (ZONE.y1 - ZONE.y0) / ROWS.length;
const BANDS = { TOP: [0, 0, F.w, ZONE.y0], CAP: [0, ZONE.y1, F.w, F.captions.bottom] };
const FOOT = [0, F.safe.bottom, F.w, F.h];

/** Every cell by name, [x0, y0, x1, y1] in whole px of the reel's frame (half-open: x0 <= x < x1). */
const CELLS = Object.freeze({
  TOP: BANDS.TOP,
  ...Object.fromEntries([...ROWS].flatMap((r, i) => Array.from({ length: COLS }, (_, j) => [`${r}${j + 1}`, [ZONE.x0 + j * CW, ZONE.y0 + i * RH, ZONE.x0 + (j + 1) * CW, ZONE.y0 + (i + 1) * RH].map(Math.round)]))),
  CAP: BANDS.CAP,
  FOOT,
});

/** The cell holding point [x, y] (px), or null outside them all (the margins beside the read zone). */
function cellOf([x, y]) {
  return Object.keys(CELLS).find((k) => { const [x0, y0, x1, y1] = CELLS[k]; return x >= x0 && x < x1 && y >= y0 && y < y1; }) ?? null;
}

// A box that reaches into a cell by less than this (px) is not in it: a word's box is its em box, wider than its ink.
const SLACK = 12;
const EPS = 1e-6;

/**
 * The cells a box covers ([x0, y0, x1, y1], px): "B2", or its top-left to bottom-right cell ("B2-C3"), with TOP,
 * CAP or FOOT joined on when it reaches into them ("C1-F2+CAP"); "off" when it lies wholly in the margins or past the frame.
 */
function cellsOf([x0, y0, x1, y1]) {
  const sx = Math.min(SLACK, Math.max(0, x1 - x0) / 2), sy = Math.min(SLACK, Math.max(0, y1 - y0) / 2);
  const [l, t, r, b] = [x0 + sx, y0 + sy, x1 - sx, y1 - sy];
  const rl = Math.max(l, ZONE.x0), rr = Math.min(r, ZONE.x1), rt = Math.max(t, ZONE.y0), rb = Math.min(b, ZONE.y1);
  // (an edge on a cell's far side is not in the next cell: the end corner is taken a hair inside)
  const a = rl <= rr && rt <= rb && rl < ZONE.x1 && rt < ZONE.y1 ? cellOf([rl, rt]) : null;
  const z = a && cellOf([Math.max(rl, rr - EPS), Math.max(rt, rb - EPS)]);
  const read = a && (a === z ? a : `${a}-${z}`);
  return [t < ZONE.y0 && "TOP", read, b > ZONE.y1 && t < BANDS.CAP[3] && "CAP", b > FOOT[1] && "FOOT"].filter(Boolean).join("+") || "off";
}

const VIDEO = /\.(mp4|mov|webm|m4v)$/i;
/**
 * `files` (any sizes) as one numbered contact sheet written to `out`: each at `w`x`h` (letterboxed; 480x270 by default),
 * its number from 1 in its top-left corner, `cols` a row (4). For a judge that sorts many pictures in one look, and for the
 * story strip (frames of the film's shape, its words listed by number). A clip's tile is its most typical early
 * frame. `labels` (one a file: its lines) are set at a tile's foot. Throws when ffmpeg does.
 */
function contactSheet(files, out, { w = 480, h = 270, cols = 4, labels = [] } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "factory-sheet-"));
  // (a label's words reach the filter quoted, so only what drawtext reads plainly is kept)
  const size = Math.round(h / 13);
  const label = (lines = []) => [].concat(lines).map((t, k, all) => `,drawtext=fontfile=Anybody-w1000-700.ttf:text='${String(t).replace(/[^\w .+-]/g, "-").slice(0, 40)}':fontsize=${size}:fontcolor=white:box=1:boxcolor=black@0.7:boxborderw=4:x=8:y=${h - 8 - (all.length - k) * (size + 10)}`).join("");
  try {
    files.forEach((f, i) => ffmpeg(["-i", path.resolve(f), "-vf", `${VIDEO.test(f) ? "thumbnail," : ""}scale=${w}:${h}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${w}:${h}:-1:-1:black,drawtext=fontfile=Anybody-w1000-700.ttf:text=${i + 1}:fontsize=${Math.round(h / 6)}:fontcolor=white:borderw=4:bordercolor=black:x=10:y=8${label(labels[i])},format=yuvj420p`, "-frames:v", "1", "-q:v", "3", path.join(dir, `${String(i + 1).padStart(3, "0")}.jpg`)], { cwd: ENGINE_FONTS, timeoutMs: 60000 }));
    ffmpeg(["-framerate", "1", "-i", path.join(dir, "%03d.jpg"), "-vf", `tile=${Math.min(cols, files.length)}x${Math.ceil(files.length / cols)}`, "-frames:v", "1", "-q:v", "3", path.resolve(out)], { timeoutMs: 60000 });
  } finally {
    removeTree(dir);
  }
  return out;
}

module.exports = { CELLS, cellOf, cellsOf, contactSheet };
