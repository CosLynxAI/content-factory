/**
 * The banding read: contour steps in a film's smooth gradients, from its encoded pixels, no model. The encoder is what
 * bands a gradient, so it reads the mix output (or the muted render as encoded), one frame a second at full size. A window of
 * 12 x 12 px is banded along x or y when the strip through it (an eighth of the frame's short side long, 64 px at least) is a
 * staircase on most of its 12 lines: it climbs one way only, in steps of 1-2 levels, at least two of them, its plateaus between
 * steps wider than PLATEAU of the short side (a band a viewer sees as a band at phone distance: 27 px on a 1080 px frame).
 * Dither or grain breaks the staircase (it steps both ways), a hard edge is no ramp (a step over 2 levels), a flat ground has
 * no steps: none of them is banding.
 *   bandingOf(film) -> [{ from, to, share, box: [x, y, w, h] (shares of the frame) }]: the runs of seconds with at least HOLD of
 *                      the frame's windows banded
 *   bandingNotes(hits) -> the ledger notes ("12-14 s: ...")
 */
const { ffmpegBytes, probe } = require("./util/media");

const WIN = 12;
// The staircase's plateau, as a share of the frame's short side, and the most a step may climb.
const PLATEAU = 0.025, STEP = 2;
// Calibrated on 27 gold films as delivered (their widest banded share over 8 frames each: median 0.07, p90 0.21,
// max 0.27, the dark fall-off of a glow and the slow ramp of a white ground the platform's encode stepped) and on planted
// undithered ramps encoded at crf 18 (a straight ramp over a 1080 x 1920 frame 0.93, a radial one 0.41; the same ramp with
// grain 0): the hold sits over the gold's widest. Shortcut: a glow whose shallow fall-off covers under HOLD of the frame
// is not told; read a colour channel too if the lit gradients the engine draws are seen banding under it.
const HOLD = 0.3;
const CHUNK_S = 4;

/** One line of a strip: { steps, plateau (the median plateau between two steps, px) } for a staircase, else null. */
function line(at, len) {
  let up = 0, down = 0, run = 1;
  const runs = [];
  for (let k = 1; k < len; k++) {
    const d = at(k) - at(k - 1);
    if (d === 0) { run++; continue; }
    if (Math.abs(d) > STEP) return null;
    if (d > 0) up++; else down++;
    runs.push(run);
    run = 1;
  }
  const steps = up + down;
  if (steps < 2 || (up && down)) return null;
  const inner = runs.slice(1).sort((a, b) => a - b);
  return { steps, plateau: inner[inner.length >> 1] };
}

/**
 * Whether the window at (wx, wy) of the gray frame `g` (w x h) is banded along `dir` ('x' | 'y'): null when its strip leaves
 * the frame, else { banded, plateau (the median of its staircase lines', px), lines (how many of its 12 are staircases, counted to the line it gave up on) }.
 */
function windowRead(g, w, h, wx, wy, dir) {
  const len = Math.max(64, Math.round(Math.min(w, h) / 8));
  const x0 = dir === "x" ? wx - ((len - WIN) >> 1) : wx, y0 = dir === "y" ? wy - ((len - WIN) >> 1) : wy;
  if (x0 < 0 || y0 < 0 || x0 + (dir === "x" ? len : WIN) > w || y0 + (dir === "y" ? len : WIN) > h) return null;
  const plateaus = [];
  for (let j = 0; j < WIN; j++) {
    const s = line(dir === "x" ? (k) => g[(y0 + j) * w + x0 + k] : (k) => g[(y0 + k) * w + x0 + j], len);
    if (s) plateaus.push(s.plateau);
    // (once more than a quarter of the lines are no staircase it cannot be banded: no need to read the rest)
    else if (j + 1 - plateaus.length > WIN * 0.25) return { banded: false, plateau: 0, lines: plateaus.length };
  }
  const plateau = plateaus.length ? plateaus.sort((a, b) => a - b)[plateaus.length >> 1] : 0;
  return { banded: plateaus.length >= WIN * 0.75 && plateau > PLATEAU * Math.min(w, h), plateau, lines: plateaus.length };
}

/** The banded windows of one gray frame: { share (of all windows), box: [x, y, w, h] in px or null }. */
function frameRead(g, w, h) {
  let all = 0, hit = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let wy = 0; wy + WIN <= h; wy += WIN) for (let wx = 0; wx + WIN <= w; wx += WIN) {
    all++;
    if (!windowRead(g, w, h, wx, wy, "x")?.banded && !windowRead(g, w, h, wx, wy, "y")?.banded) continue;
    hit++;
    x0 = Math.min(x0, wx); y0 = Math.min(y0, wy); x1 = Math.max(x1, wx + WIN); y1 = Math.max(y1, wy + WIN);
  }
  return { share: all ? hit / all : 0, box: hit ? [x0, y0, x1 - x0, y1 - y0] : null };
}

/** The runs of seconds of `film` with at least HOLD of the frame banded: [{ from, to, share, box }] (the box as shares of the frame). */
function bandingOf(film) {
  const { width, height, seconds } = probe(film);
  if (!width || !height) return [];
  const size = width * height, hits = [];
  for (let s = 0, sec = 0; s < seconds; s += CHUNK_S) {
    const raw = ffmpegBytes(["-ss", String(s), "-t", String(CHUNK_S), "-i", film, "-an", "-vf", "fps=1,format=gray", "-f", "rawvideo", "-"], { timeoutMs: 240000 });
    for (let k = 0; k < Math.floor(raw.length / size); k++, sec++) {
      const r = frameRead(raw.subarray(k * size, (k + 1) * size), width, height);
      if (r.share < HOLD) continue;
      const box = r.box.map((v, i) => Math.round((v / (i % 2 ? height : width)) * 1000) / 1000), last = hits[hits.length - 1];
      if (last && sec - last.to <= 1) { last.to = sec + 1; last.share = Math.max(last.share, r.share); } else hits.push({ from: sec, to: sec + 1, share: r.share, box });
    }
  }
  return hits.map((x) => ({ ...x, share: Math.round(x.share * 1000) / 1000 }));
}

/** The ledger notes of `hits`: one a run, the widest first (at most `max`). */
function bandingNotes(hits, { max = 3 } = {}) {
  return [...hits].sort((a, b) => b.share - a.share).slice(0, max).sort((a, b) => a.from - b.from)
    .map((x) => `${x.from}-${x.to} s: ${Math.round(x.share * 1000) / 10}% of the frame is a gradient the encoder turned into contour steps (bands wider than ${Math.round(PLATEAU * 1000) / 10}% of the frame with nothing to break them): dither or grain it, or draw it with the engine's lightField, not a smooth fill over a wide area`);
}

module.exports = { bandingOf, bandingNotes, frameRead, HOLD };
