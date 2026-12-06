/**
 * The stroke floor's measure (engine/src/engine/stroke.ts STROKE_FLOOR): how much of a thin line's contrast a
 * platform's 3.5 Mbit/s copy keeps. A card of horizontal strokes (a colour and a width each, drawn with exact pixel
 * coverage) on a busy ground (grain and blocks, the bits a real frame spends elsewhere) drifts down a fraction of a pixel a frame,
 * is encoded as lib/finish.js encodes the delivered copy (x264, yuv420p, the rate scaled to the card's area) and read back.
 * A stroke's retention is the peak colour distance at its line in the copy over the same in the render (the floor: 0.70);
 * its shimmer is how much that peak varies frame to frame as the line crawls (the floor: 0.08).
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { ffmpeg, ffmpegBytes } = require("../lib/util/media");
const { removeTree } = require("../lib/cleanup");

const W = 1080, H = 360, FRAMES = 24, SETTLE = 4, DRIFT = 0.37, PITCH = 11, X0 = 60, X1 = 640;
/** The least retention a stroke may keep, and the most its peak may vary a frame to the next (as a share of its mean). */
const KEEPS = 0.7, SHIMMER = 0.08;

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/** A small seeded generator (mulberry32), so the card is the same on every run. */
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * Retention and shimmer of each stroke of `strokes` ([{ colour: "#RRGGBB", width: px }]) on `ground` ("#RRGGBB") at `mbit`
 * (the platform copy is 3.5): [{ colour, width, retention, shimmer }]. At most (H - 40) / PITCH strokes a card.
 */
function measure({ ground, strokes, mbit = 3.5 }) {
  if (strokes.length > Math.floor((H - 40) / PITCH)) throw new Error(`strokeFloor: at most ${Math.floor((H - 40) / PITCH)} strokes a card`);
  const g = hex(ground), rand = rng(7);
  const base = Buffer.alloc(W * H * 3);
  // (grain, and blocks of random colour to the right of the strokes: the detail a real frame's bits go to)
  for (let i = 0; i < W * H; i++) { const n = (rand() + rand() + rand() - 1.5) * 14; for (let c = 0; c < 3; c++) base[i * 3 + c] = Math.max(0, Math.min(255, g[c] + n)); }
  for (let k = 0; k < 260; k++) {
    const x = Math.floor(700 + rand() * 360), y = Math.floor(rand() * (H - 40)), w = 4 + Math.floor(rand() * 30), h = 4 + Math.floor(rand() * 30), col = [rand() * 255, rand() * 255, rand() * 255];
    for (let j = y; j < Math.min(H, y + h); j++) for (let i = x; i < Math.min(W, x + w); i++) for (let c = 0; c < 3; c++) base[(j * W + i) * 3 + c] = col[c];
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "stroke-floor-"));
  try {
    const raw = path.join(dir, "card.rgb"), video = path.join(dir, "card.mp4");
    const fd = fs.openSync(raw, "w");
    const peaks = strokes.map(() => []), frame = Buffer.alloc(W * H * 3);
    for (let f = 0; f < FRAMES; f++) {
      base.copy(frame);
      strokes.forEach((s, k) => {
        const [r, gg, b] = hex(s.colour), c = [r, gg, b], mid = 20 + k * PITCH + f * DRIFT;
        // (exact coverage: the share of each pixel row the stroke covers)
        for (let row = Math.floor(mid - s.width / 2 - 1); row <= Math.ceil(mid + s.width / 2 + 1); row++) {
          const cov = Math.max(0, Math.min(row + 1, mid + s.width / 2) - Math.max(row, mid - s.width / 2));
          if (cov <= 0) continue;
          for (let x = X0; x < X1; x++) for (let ch = 0; ch < 3; ch++) { const o = (row * W + x) * 3 + ch; frame[o] = frame[o] * (1 - cov) + c[ch] * cov; }
        }
      });
      fs.writeSync(fd, frame);
      peaks.forEach((p, k) => p.push(rowPeak(frame, 20 + k * PITCH + f * DRIFT, strokes[k].width, g).peak));
    }
    fs.closeSync(fd);
    // (the rate of the platform's 3.5 Mbit/s at 1080 x 1920, scaled to this card's area)
    const rate = Math.round((mbit * 1000 * W * H) / (1080 * 1920));
    ffmpeg(["-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${W}x${H}`, "-r", "30", "-i", raw, "-an", "-c:v", "libx264", "-b:v", `${rate}k`, "-maxrate", `${rate}k`, "-bufsize", `${rate * 2}k`, "-preset", "medium", "-pix_fmt", "yuv420p", video]);
    const out = ffmpegBytes(["-i", video, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { timeoutMs: 120000 });
    return strokes.map((s, k) => {
      const got = [];
      for (let f = SETTLE; f < FRAMES; f++) got.push(rowPeak(out.subarray(f * W * H * 3, (f + 1) * W * H * 3), 20 + k * PITCH + f * DRIFT, s.width, g).peak / Math.max(1e-6, peaks[k][f]));
      const mean = got.reduce((a, v) => a + v, 0) / got.length;
      const sd = Math.sqrt(got.reduce((a, v) => a + (v - mean) ** 2, 0) / got.length);
      return { colour: s.colour, width: s.width, retention: Math.round(mean * 100) / 100, shimmer: Math.round((sd / Math.max(1e-6, mean)) * 100) / 100 };
    });
  } finally {
    removeTree(dir);
  }
}

/** The largest colour distance from `g` of a row's mean over the stroke's x span, among the rows round the line's centre. */
function rowPeak(frame, mid, width, g) {
  let peak = 0;
  for (let row = Math.max(0, Math.round(mid) - 3); row <= Math.round(mid) + 3 && row < H; row++) {
    const m = [0, 0, 0];
    for (let x = X0 + 40; x < X1 - 40; x++) for (let c = 0; c < 3; c++) m[c] += frame[(row * W + x) * 3 + c];
    const n = X1 - X0 - 80;
    peak = Math.max(peak, Math.hypot(m[0] / n - g[0], m[1] / n - g[1], m[2] / n - g[2]));
  }
  return { peak, width };
}

module.exports = { measure, KEEPS, SHIMMER };
