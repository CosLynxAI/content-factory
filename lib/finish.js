/**
 * The finish read: the delivered reel.mp4 read by code, no model. The judges see
 * a 16-frame sheet at 270 px: a green cast, mottle, a repeated frame, a one-frame negative or a blocked flat ground is
 * invisible there. This reads the file itself, run by the mix before the reel goes into place:
 *  1. stream: h264, yuv420p, tv, bt709 (matrix, primaries, transfer), 30 fps constant, the frame's size, 48 kHz audio;
 *  2. calibration: the film's palette, the brand's accent, black, white and two greys through the exact picture chain on this
 *     machine, read back as BT.709; a swatch over ΔE 2 (CIE76) is a build that negotiates colour differently;
 *     both of these THROW: a wrong-colour reel must not ship, and never degrades;
 *  3. levels per beat (black p1, white p99.5), against the grade;
 *  4. motion: the sidecar's strobe frames, frames that repeat the one before while the picture moves (3:2 judder), and a
 *     frame or two that are the picture's negative or a white flash (unless cues.json plans one);
 *  5. delivery survival: the reel encoded once at 3.5 Mbit/s, as a platform would, and its flat tiles' SSIM against the
 *     master (blotches and bands show exactly there);
 *  6. three 1:1 crops of that copy (the worst tile, the brightest brand-colour area, the fastest frame): what a phone shows;
 *  7. the film checks (checks): quiet, flat and frozen stretches, a flat loudness range,
 *     turns the sound does not hit, and the camera and cutting against the matched gold reel, each naming its beat and span.
 * Items 3-5 and 7 are notes for the ledger (kind "finish": the final fix gets them with no extra session), item 6 goes beside the reel.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { ffmpeg } = require("./util/media");
const { frameOf } = require("./frame");
const { removeTree } = require("./cleanup");

const SCAN = [108, 192]; // the motion scan's frame: a tenth of a 1080x1920 reel, every frame
const LEVEL = [270, 480]; // the levels' and the crops' frames: a quarter, two a second
// A tile (TILE_PX of the scan) repeats the frame before when its mean step is under REPEAT_STEP while at least two of the
// six frames around it move it by MOVE_STEP or more: a clip held a frame (footage at 24 fps in a 30 fps film, a 10 fps
// recording) or a move that stutters, never a hold, which has no moving neighbour. The share of the tiles that move and
// repeat is over REPEAT_SHARE when the film judders; over REPEAT_CAP the whole film runs at a lower rate on purpose
// (on twos, on threes). On a failing reel 13.8%, its engine film 4.9%, the owner's own good reels 4% to 8%.
const TILE_PX = 12, REPEAT_STEP = 0.3, MOVE_STEP = 1.5, REPEAT_SHARE = 0.12, REPEAT_CAP = 0.4;
const FLASH_MAX = 3; // a negative or white flash lasts at most this many frames
const TILE = 32, FLAT_VAR = 3, SURVIVES = 0.9, BAD_TILES = 0.05; // survival: a flat tile, its worst SSIM, the share of a second's flat tiles under it
const DELTA_E = 2;

const run = (cmd, args, o = {}) => spawnSync(cmd, args, { maxBuffer: 1 << 30, windowsHide: true, ...o });
const hex = (h) => { const n = parseInt(String(h).replace("#", ""), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const isHex = (h) => /^#[0-9a-f]{6}$/i.test(String(h || ""));
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const at = (s) => `${Math.round(s * 10) / 10} s`;

// ---- 1. the stream ---------------------------------------------------------------------------------------------------

/** What is wrong with the file's streams, as lines ([] when it is a reel a phone plays as drawn). */
function streamProblems(file, frame = frameOf()) {
  const r = run("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name,pix_fmt,color_range,color_space,color_primaries,color_transfer,r_frame_rate,avg_frame_rate,width,height,sample_rate", "-of", "json", file], { encoding: "utf8" });
  let streams = [];
  try { streams = JSON.parse(r.stdout || "{}").streams || []; } catch { /* unreadable: said below */ }
  const v = streams.find((s) => s.codec_type === "video"), a = streams.find((s) => s.codec_type === "audio");
  if (!v) return ["it has no video stream ffprobe can read"];
  const want = { codec_name: "h264", pix_fmt: "yuv420p", color_range: "tv", color_space: "bt709", color_primaries: "bt709", color_transfer: "bt709", r_frame_rate: "30/1", avg_frame_rate: "30/1", width: frame.w, height: frame.h };
  const bad = Object.entries(want).filter(([k, x]) => v[k] !== x).map(([k, x]) => `${k} is ${v[k] ?? "unset"}, not ${x}`);
  if (!a) bad.push("it has no audio stream");
  else if (Number(a.sample_rate) !== 48000) bad.push(`audio is ${a.sample_rate} Hz, not 48000`);
  return bad;
}

// ---- 2. calibration --------------------------------------------------------------------------------------------------

const lin = (c) => { const x = c / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
/** CIE76 L*a*b* of an sRGB colour (D65). */
function lab(c) {
  const [r, g, b] = c.map(lin);
  const xyz = [(0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, 0.2126 * r + 0.7152 * g + 0.0722 * b, (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883];
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const [x, y, z] = xyz.map(f);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const deltaE = (a, b) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));

/**
 * The swatches through the picture chain this machine's ffmpeg runs (lib/mix.js pictureGraph: the frame and the
 * BT.709 tags, encoded as the reel is), read back as BT.709 limited: { swatches: [{hex, got, de}], worst }. Throws when one
 * is over ΔE 2. `palette`: #RRGGBB colours (the film's, the brand's); black, white and two greys are always in.
 */
function calibrate({ palette = [] } = {}) {
  const mix = require("./mix");
  const frame = frameOf();
  const hexes = [...new Set([...palette.filter(isHex).map((h) => h.toUpperCase()), "#000000", "#FFFFFF", "#404040", "#808080"])].slice(0, 16);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "factory-colour-"));
  try {
    const h = Math.floor(frame.h / hexes.length / 2) * 2;
    const ins = hexes.flatMap((x) => ["-f", "lavfi", "-i", `color=c=0x${x.slice(1)}:s=${frame.w}x${h}:r=30:d=1`]);
    // (the engine's own film: 4:4:4, BT.709 limited, tagged)
    ffmpeg([...ins, "-filter_complex", `${hexes.map((_, i) => `[${i}:v]`).join("")}vstack=inputs=${hexes.length},pad=${frame.w}:${frame.h}:0:0:black,format=yuv444p,scale=out_color_matrix=bt709:out_range=tv,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709`, "-c:v", "libx264", "-crf", "10", "-pix_fmt", "yuv444p", "-profile:v", "high444", "film.mp4"], { cwd: dir });
    const g = mix.pictureGraph({});
    ffmpeg(["-i", "film.mp4", ...g.inputs, "-filter_complex", g.graph, "-map", `[${g.out}]`, ...mix.PICTURE_ENCODE, "cal.mp4"], { cwd: dir });
    const px = run("ffmpeg", ["-v", "error", "-i", path.join(dir, "cal.mp4"), "-frames:v", "1", "-vf", "scale=in_color_matrix=bt709:in_range=tv:out_range=full,format=rgb24", "-f", "rawvideo", "-"]).stdout;
    const swatches = hexes.map((x, i) => {
      const o = 3 * ((i * h + h / 2) * frame.w + frame.w / 2), got = [px[o], px[o + 1], px[o + 2]];
      return { hex: x, got, de: Math.round(deltaE(hex(x), got) * 10) / 10 };
    });
    const worst = swatches.reduce((m, s) => (s.de > m.de ? s : m), swatches[0]);
    if (worst.de > DELTA_E) throw new Error(`this machine's ffmpeg does not keep colour through the reel's picture chain: ${worst.hex} comes back (${worst.got.join(", ")}), ΔE ${worst.de} (at most ${DELTA_E})`);
    return { swatches, worst };
  } finally {
    removeTree(dir);
  }
}

// ---- 3-6. the picture ------------------------------------------------------------------------------------------------

/** Raw frames of `file` through `vf`: { n, size, data } (`size` bytes a frame). */
function frames(file, vf, size) {
  const r = run("ffmpeg", ["-v", "error", "-i", file, "-an", "-vf", vf, "-f", "rawvideo", "-"]);
  if (r.status !== 0) throw new Error(`ffmpeg could not read ${file}: ${String(r.stderr).slice(-200)}`);
  return { n: Math.floor(r.stdout.length / size), size, data: r.stdout };
}

/**
 * Motion by frame, from the reel at SCAN size: { repeats: {share, spans: [[from, to]]} (the frames that repeat the one before
 * while the picture around them moves), flashes: [{from, to, kind}] (a run of at most FLASH_MAX frames that is the picture's
 * negative, or a white flash, against the frames either side) }, seconds at 30 fps.
 */
function motionOf(file) {
  const [w, h] = SCAN, size = w * h;
  const f = frames(file, `scale=${w}:${h}:flags=area,scale=out_range=full,format=gray`, size);
  const px = (i) => f.data.subarray(i * size, (i + 1) * size);
  const mean = new Float64Array(f.n), step = new Float64Array(f.n);
  for (let i = 0; i < f.n; i++) {
    const a = px(i), p = i ? px(i - 1) : a;
    let s = 0, d = 0;
    for (let k = 0; k < size; k++) { s += a[k]; d += Math.abs(a[k] - p[k]); }
    mean[i] = s / size;
    step[i] = d / size;
  }
  // (per tile: the step of every tile of every frame)
  const tx = w / TILE_PX, ty = h / TILE_PX, tiles = tx * ty, tile = new Float32Array(f.n * tiles);
  for (let i = 1; i < f.n; i++) {
    const a = px(i), p = px(i - 1);
    for (let y = 0; y < ty; y++) for (let x = 0; x < tx; x++) {
      let d = 0;
      for (let j = 0; j < TILE_PX; j++) { const o = (y * TILE_PX + j) * w + x * TILE_PX; for (let k = 0; k < TILE_PX; k++) d += Math.abs(a[o + k] - p[o + k]); }
      tile[i * tiles + y * tx + x] = d / (TILE_PX * TILE_PX);
    }
  }
  const spans = [];
  let moving = 0, repeats = 0;
  for (let i = 3; i < f.n - 3; i++) {
    let here = 0;
    for (let t = 0; t < tiles; t++) {
      let big = 0;
      for (const k of [-3, -2, -1, 1, 2, 3]) if (tile[(i + k) * tiles + t] >= MOVE_STEP) big++;
      if (big < 2) continue;
      moving++;
      if (tile[i * tiles + t] < REPEAT_STEP) { repeats++; here++; }
    }
    if (here < tiles * 0.05) continue;
    const last = spans[spans.length - 1];
    if (last && i / 30 - last[1] < 1) last[1] = (i + 1) / 30; else spans.push([i / 30, (i + 1) / 30]);
  }
  // a negative: the pixels of the run correlate against both neighbours; a white flash: its light far over both
  const corr = (a, b) => { let sa = 0, sb = 0; for (let k = 0; k < size; k++) { sa += a[k]; sb += b[k]; } sa /= size; sb /= size; let c = 0, va = 0, vb = 0; for (let k = 0; k < size; k++) { const x = a[k] - sa, y = b[k] - sb; c += x * y; va += x * x; vb += y * y; } return va && vb ? c / Math.sqrt(va * vb) : 1; };
  const flashes = [];
  for (let i = 1; i < f.n - 1; i++) {
    for (let len = 1; len <= FLASH_MAX && i + len < f.n; len++) {
      const before = i - 1, after = i + len;
      if (Math.abs(mean[before] - mean[after]) > 30) continue;
      const kin = Math.max(...[...Array(len).keys()].map((k) => Math.max(corr(px(i + k), px(before)), corr(px(i + k), px(after)))));
      const white = Math.min(...[...Array(len).keys()].map((k) => mean[i + k] - Math.max(mean[before], mean[after])));
      if (kin < -0.3) flashes.push({ from: i / 30, to: (i + len) / 30, kind: "negative" });
      else if (white > 70) flashes.push({ from: i / 30, to: (i + len) / 30, kind: "white flash" });
      else continue;
      i += len;
      break;
    }
  }
  return { repeats: { share: moving ? repeats / moving : 0, moving, spans }, flashes, step, frames: f.n };
}

/** Per-beat black point (p1) and white point (p99.5) at LEVEL size, two frames a second: [{from, to, black, white}]. */
function levelsOf(file, beats) {
  const [w, h] = LEVEL, size = w * h;
  const f = frames(file, `fps=2,scale=${w}:${h}:flags=area,scale=out_range=full,format=gray`, size);
  return beats.map(([from, to]) => {
    const hist = new Uint32Array(256);
    let n = 0;
    for (let i = Math.floor(from * 2); i < Math.min(f.n, Math.max(Math.floor(from * 2) + 1, Math.ceil(to * 2))); i++) for (const v of f.data.subarray(i * size, (i + 1) * size)) { hist[v]++; n++; }
    const at = (p) => { let c = 0; for (let v = 0; v < 256; v++) { c += hist[v]; if (c > p * n) return v; } return 255; };
    return { from, to, black: at(0.01), white: at(0.995) };
  });
}

/** The cuts as beats [[from, to]] (3 s windows with none). */
function beatsOf(cuts, seconds) {
  const t = [0, ...[...(cuts || [])].map(Number).filter((x) => x > 0.5 && x < seconds - 0.5).sort((a, b) => a - b), seconds];
  const beats = t.slice(1).map((x, i) => [t[i], x]).filter(([a, b]) => b - a >= 0.5);
  return beats.length > 1 ? beats : Array.from({ length: Math.ceil(seconds / 3) }, (_, i) => [i * 3, Math.min(seconds, (i + 1) * 3)]);
}

/** SSIM of two TILE x TILE blocks of 8-bit luma (the standard constants). */
function ssim(a, b, n) {
  let ma = 0, mb = 0;
  for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
  ma /= n; mb /= n;
  let va = 0, vb = 0, c = 0;
  for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; va += x * x; vb += y * y; c += x * y; }
  va /= n; vb /= n; c /= n;
  const C1 = 6.5025, C2 = 58.5225;
  return ((2 * ma * mb + C1) * (2 * c + C2)) / ((ma * ma + mb * mb + C1) * (va + vb + C2));
}

/**
 * How the reel's flat ground survives a platform: the file encoded once at 3.5 Mbit/s into `copy`, a frame a second of both
 * compared tile by tile where the master is flat. Returns { seconds: [{t, bad, flat, worst: {x, y, ssim}}] } for the seconds
 * with BAD_TILES of their flat tiles under SURVIVES.
 */
function survival(file, copy, frame = frameOf()) {
  ffmpeg(["-i", file, "-an", "-c:v", "libx264", "-b:v", "3500k", "-maxrate", "3500k", "-bufsize", "7000k", "-preset", "medium", "-pix_fmt", "yuv420p", copy], { timeoutMs: 20 * 60 * 1000 });
  const size = frame.w * frame.h, vf = "fps=1,scale=out_range=full,format=gray";
  const a = frames(file, vf, size), b = frames(copy, vf, size);
  const out = [];
  const ta = new Uint8Array(TILE * TILE), tb = new Uint8Array(TILE * TILE);
  for (let s = 0; s < Math.min(a.n, b.n); s++) {
    let flat = 0, bad = 0, worst = { ssim: 1 };
    for (let y = 0; y + TILE <= frame.h; y += TILE) for (let x = 0; x + TILE <= frame.w; x += TILE) {
      let m = 0, v = 0;
      for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) { const p = a.data[s * size + (y + j) * frame.w + x + i]; ta[j * TILE + i] = p; tb[j * TILE + i] = b.data[s * size + (y + j) * frame.w + x + i]; m += p; }
      m /= TILE * TILE;
      for (let k = 0; k < ta.length; k++) v += (ta[k] - m) ** 2;
      if (v / ta.length >= FLAT_VAR) continue;
      flat++;
      const q = ssim(ta, tb, ta.length);
      if (q < SURVIVES) bad++;
      if (q < worst.ssim) worst = { x, y, ssim: Math.round(q * 100) / 100 };
    }
    if (flat && bad / flat >= BAD_TILES) out.push({ t: s, bad, flat, worst });
  }
  return { seconds: out };
}

/** Joins consecutive whole seconds into [from, to] spans. */
const spansOf = (list) => list.reduce((s, t) => { const l = s[s.length - 1]; if (l && t - l[1] <= 1) l[1] = t + 1; else s.push([t, t + 1]); return s; }, []);

/** A 540 px square crop of `src` at `t` s around (cx, cy) (frame px), into `out` (the frame's short side on a smaller frame: the tests' render scale). */
function crop(src, t, cx, cy, out, frame = frameOf()) {
  const c = Math.min(540, frame.w, frame.h);
  const x = Math.max(0, Math.min(frame.w - c, Math.round(cx - c / 2))), y = Math.max(0, Math.min(frame.h - c, Math.round(cy - c / 2)));
  ffmpeg(["-ss", t.toFixed(3), "-i", src, "-frames:v", "1", "-vf", `crop=${c}:${c}:${x}:${y}`, out], { timeoutMs: 60000 });
  return out;
}

/** Where, in frame px, a quarter-size RGB frame has its most `colour`-like (else most saturated and bright) 135 px window. */
function brandWindow(rgb, colour) {
  const [w, h] = LEVEL, win = 135;
  const near = (i) => {
    const r = rgb[3 * i], g = rgb[3 * i + 1], b = rgb[3 * i + 2];
    if (colour) return Math.hypot(r - colour[0], g - colour[1], b - colour[2]) < 48 ? 1 : 0;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    return mx ? ((mx - mn) / mx) * (mx / 255) : 0;
  };
  const sum = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) sum[(y + 1) * (w + 1) + x + 1] = near(y * w + x) + sum[y * (w + 1) + x + 1] + sum[(y + 1) * (w + 1) + x] - sum[y * (w + 1) + x];
  let best = { v: -1, x: 0, y: 0 };
  for (let y = 0; y + win <= h; y += 15) for (let x = 0; x + win <= w; x += 15) {
    const v = sum[(y + win) * (w + 1) + x + win] - sum[y * (w + 1) + x + win] - sum[(y + win) * (w + 1) + x] + sum[y * (w + 1) + x];
    if (v > best.v) best = { v, x: x + win / 2, y: y + win / 2 };
  }
  return { ...best, x: best.x * 4, y: best.y * 4 };
}

/** The 3 crops of the platform-rate copy: the worst flat tile, the brightest brand-colour area, the fastest frame. */
function crops(copy, dir, { worst, step, accent, frame = frameOf() }) {
  const out = [];
  if (worst) out.push(crop(copy, worst.t, worst.x + TILE / 2, worst.y + TILE / 2, path.join(dir, "finish-1-flat.png"), frame));
  const [w, h] = LEVEL, size = 3 * w * h;
  const f = frames(copy, `fps=1,scale=${w}:${h}:flags=area,format=rgb24`, size);
  // (the brand's colour where the film has it, else its most saturated, brightest area)
  const find = (colour) => {
    let best = { v: -1 };
    for (let i = 0; i < f.n; i++) { const c = brandWindow(f.data.subarray(i * size, (i + 1) * size), colour); if (c.v > best.v) best = { ...c, t: i }; }
    return best;
  };
  let best = accent ? find(accent) : { v: 0 };
  if (!(best.v > 0)) best = find(null);
  if (best.v > 0) out.push(crop(copy, best.t, best.x, best.y, path.join(dir, "finish-2-brand.png"), frame));
  if (step?.length) {
    let t = 1;
    for (let i = 1; i < step.length; i++) if (step[i] > step[t]) t = i;
    // shortcut: cropped at the frame's centre, not at the tile that moved most; add its position when a reel moves its subject off-centre
    out.push(crop(copy, t / 30, frame.w / 2, frame.h / 2, path.join(dir, "finish-3-fastest.png"), frame));
  }
  return out;
}

// Floors calibrated on 4 gold reels pooled (chat-payoff, camera-never-stops 16:9; real-app-capture,
// countup 9:16): motion p10 0.43, edges p10 0.68%, LRA 2.2-6.4 LU (p10 2.6; the owner-accepted film 3.4). rise: the golds'
// p75-p90 is 5.2-7.6 dB; 6 passes the one turn hit the judge heard (7.1) and fails the stamps it called unhit (1.1-4.7). frozen: encoder noise on a held frame is under 0.001, a caret blink ~5.
// lra: a warning under 1.8 LU (gold measured 2.2-4.8, median 2.7; take 6, owner-rated, 2.0; 3 flagged most gold: craft/sound-from-gold.md).
const CHECK = { motion: 0.4, edge: 0.7, frozen: 0.02, lra: 1.8, rise: 6 };
// What each finding asks of the beat that owns it.
const FIX = {
  QUIET: "cut to new material, or make the object act out the words",
  FLAT: "push in, or add the second element",
  FROZEN: "only a declared end hold may freeze, with sound under it",
  "SOUND-FLAT": "build an arc: quiet before a turn, a lift after",
  "NO-HIT": "give the turn a voice gap and a louder hit (a music dip under a talking voice barely registers)",
  "MOTION-OFF": "cut or hold still as the gold does, never float the camera to fill",
};

/** The film's motion, frame to frame: the mean absolute change of grey at 192 px wide, 30 a second (the floors are on this scale). */
function motionSeries(file) {
  const { width, height } = require("./util/media").probe(file);
  const w = 192, h = 2 * Math.round((w * height) / (width || 1) / 2), size = w * h;
  const f = frames(file, `fps=30,scale=${w}:${h},format=gray`, size);
  const out = new Float32Array(Math.max(0, f.n - 1));
  for (let i = 1; i < f.n; i++) {
    let d = 0;
    for (let k = i * size, p = k - size, end = k + size; k < end; k++, p++) d += Math.abs(f.data[k] - f.data[p]);
    out[i - 1] = d / size;
  }
  return out;
}

/** The share of the frame on an edge (%), 10 a second, the frame fitted into 640 x 640. */
function edgeSeries(file) {
  const { width, height } = require("./util/media").probe(file);
  const k = 640 / Math.max(width, height, 1), w = 2 * Math.round((width * k) / 2), h = 2 * Math.round((height * k) / 2), size = w * h;
  const f = frames(file, `fps=10,scale=${w}:${h},format=gray,edgedetect`, size);
  return Array.from({ length: f.n }, (_, i) => { let s = 0; for (let j = i * size; j < (i + 1) * size; j++) s += f.data[j]; return s / size / 2.55; });
}

const smoothed = (a, w) => Array.from(a, (_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - (w >> 1)); j <= Math.min(a.length - 1, i + (w >> 1)); j++) { s += a[j]; n++; } return s / n; });
const meanOf = (a) => (a.length ? a.reduce((p, q) => p + q, 0) / a.length : 0);

/** The longest stretch of `file` whose 0.5 s motion stays under the QUIET floor, in seconds. */
const longestQuiet = (file) => { let cur = 0, most = 0; for (const v of smoothed(motionSeries(file), 15)) { cur = v < CHECK.motion ? cur + 1 : 0; most = Math.max(most, cur); } return most / 30; };

/**
 * The film checks of `file` (its own sound): { findings: [{ kind, from, to, beat, note, change }],
 * lines (one a finding, its `line`: "KIND from-to s (beat): note"), stats }. Each finding names the beat that owns it (`beats`: [{ id, at }],
 * the slot starts; "the film" when it spans most of them) and its span:
 *  - QUIET: motion under CHECK.motion for longer than the matched gold's longest such hold + 1 s (1 s with no gold);
 *  - FLAT: under CHECK.edge % of the frame on an edge for over 1 s (a near-empty frame);
 *  - FROZEN: no change for over 0.8 s outside a sounding end hold (`endHold`, s);
 *  - SOUND-FLAT: a loudness range under CHECK.lra LU;
 *  - NO-HIT: a turn (`turns`: [{ at, cue }] or seconds) where the sound rises under CHECK.rise dB;
 *  - MOTION-OFF: with `match` (the gold reel's file), its still, drift or travel share or its cut rate off the gold's
 *    (lib/motionPrint.js offGold), and QUIET held to the gold's longest hold.
 * A measure that cannot be read is a CHECKS-SKIPPED line, never a throw: the checks warn, they never stop a film.
 */
function checks(file, { match = null, turns = [], endHold = 0, beats = [] } = {}) {
  const findings = [], skipped = [];
  const attempt = (what, fn, fallback) => { try { return fn(); } catch (e) { skipped.push(`${what} (${String(e?.message || e).slice(0, 120)})`); return fallback; } };
  const mo = attempt("motion", () => motionSeries(file), new Float32Array(0));
  const ed = attempt("edges", () => edgeSeries(file), []);
  const dur = mo.length / 30 || require("./util/media").probe(file).seconds;
  // (the sound as 10-ms block powers, prefix-summed: a level over any span in O(1))
  const pw = attempt("sound", () => { const x = require("./util/media").decodePcm(file, { sr: 16000 }); const p = [0]; for (let i = 0; i * 160 < x.length; i++) { let s = 0; for (let j = i * 160; j < Math.min(x.length, i * 160 + 160); j++) s += x[j] * x[j]; p.push(p[i] + s / 160); } return p; }, null);
  const lvl = (a, b) => { if (!pw) return -60; a = Math.max(0, a); b = Math.min(pw.length - 1, b); return b > a ? Math.max(-60, 10 * Math.log10((pw[b] - pw[a]) / (b - a) + 1e-12)) : -60; };
  // rise at t: the best "next 0.1 s against the 0.5 s before" within 0.15 s of t, in dB
  const rise = (t) => { let r = -60; for (let i = Math.round((t - 0.15) * 100); i <= Math.round((t + 0.15) * 100); i++) r = Math.max(r, lvl(i, i + 10) - lvl(i - 50, i)); return r; };
  const held = (t) => endHold > 0 && t >= dur - endHold && lvl(Math.round(t * 100) - 40, Math.round(t * 100)) > -45; // a declared end hold, while it sounds
  const starts = [...beats].filter((b) => b && Number.isFinite(Number(b.at))).sort((a, b) => a.at - b.at);
  const owner = (a, b) => {
    const ids = starts.filter((x, i) => x.at < Math.max(b, a + 1e-6) && (starts[i + 1]?.at ?? Infinity) > a).map((x) => x.id);
    return !ids.length || ids.length > 3 ? "the film" : ids.join(" + ");
  };
  const add = (kind, from, to, note) => findings.push({ kind, from: +from.toFixed(2), to: +to.toFixed(2), beat: owner(from, to), note, change: FIX[kind] });
  let quietMin = 1, gold = null;
  if (match) {
    attempt("the matched gold", () => {
      if (!fs.existsSync(match)) throw new Error(`no file ${match}`);
      const motionPrint = require("./motionPrint");
      const pg = motionPrint.printOf(match), po = motionPrint.printOf(file);
      if (!pg || !po) throw new Error(`no motion print of ${!pg ? match : file}`);
      gold = { file: match, longestHoldS: +longestQuiet(match).toFixed(2) };
      quietMin = gold.longestHoldS + 1;
      for (const x of motionPrint.offGold(po, pg)) add("MOTION-OFF", 0, dur, x.note);
    });
  } else skipped.push("the gold match (none given: QUIET holds to the fixed 1 s, nothing compares the motion with a gold)");
  const runs = (a, rate, bad, min, kind, note) => { // stretches longer than min s where bad(value, t) holds
    let s = -1;
    for (let i = 0; i <= a.length; i++) {
      if (i < a.length && bad(a[i], i / rate)) { if (s < 0) s = i; continue; }
      if (s >= 0 && (i - s) / rate > min) add(kind, s / rate, i / rate, note(Array.from(a.slice(s, i)), i / rate));
      s = -1;
    }
  };
  const ms = smoothed(mo, 15), es = smoothed(ed, 5); // 0.5-s means: frame-rate duplicates and single blinks don't count
  runs(ms, 30, (v, t) => v < CHECK.motion && !held(t), quietMin, "QUIET", (r) => `motion ${meanOf(r).toFixed(2)} (floor ${CHECK.motion}${gold ? `; longer than the gold's longest hold ${gold.longestHoldS.toFixed(1)} s + 1` : ""})`);
  runs(es, 10, (v, t) => v < CHECK.edge && !held(t), 1, "FLAT", (r) => `edges ${meanOf(r).toFixed(2)}% of the frame (floor ${CHECK.edge}%)`);
  runs(mo, 30, (v, t) => v < CHECK.frozen && !held(t), 0.8, "FROZEN", (r, end) => (!endHold ? "nothing changes (no end hold declared)" : end > dur - endHold ? "the end hold is silent: keep a music tail under it" : "nothing changes, before the end hold"));
  const loud = pw ? attempt("loudness range", () => require("./soundRead").master(file), null) : null;
  if (loud && Number.isFinite(loud.LRA) && loud.LRA < CHECK.lra) add("SOUND-FLAT", 0, dur, `loudness range ${loud.LRA} LU (floor ${CHECK.lra})`);
  if (pw) for (const c of turns) {
    const at = Number(typeof c === "object" ? c?.at : c), name = (typeof c === "object" && c?.cue) || `the turn at ${at} s`;
    if (!Number.isFinite(at)) continue;
    const r = rise(at);
    if (r < CHECK.rise) add("NO-HIT", at, at, `${name}: sound rises ${r.toFixed(1)} dB (needs ${CHECK.rise})`);
  }
  findings.sort((p, q) => p.from - q.from);
  const span = (f) => (f.from === f.to ? `${f.from.toFixed(2)} s` : `${f.from.toFixed(2)}-${f.to.toFixed(2)} s`);
  for (const f of findings) f.line = `${f.kind.padEnd(10)} ${span(f)} (${f.beat}): ${f.note}`;
  const lines = [...findings.map((f) => f.line), ...skipped.map((s) => `CHECKS-SKIPPED ${s}`)];
  return { findings, lines, stats: { seconds: +dur.toFixed(2), lra: loud?.LRA ?? null, gold } };
}

const note = (seconds, see, change) => ({ seconds: Math.round(seconds * 10) / 10, see, change, kind: "finish" });

/**
 * Reads the delivered file `file` and returns { notes (ledger notes, kind "finish"), crops (files in `dir`), stats }. Throws
 * when its streams are not a reel a phone plays as drawn or this machine's chain does not keep colour (items 1 and 2).
 * `palette`: the film's colours; `accent` the brand's; `grade`: { white, black } hex the film's grade asks for; `cues`: the
 * film's cues.json (a flash it plans is no fault); `strobe`: the render sidecar's [{t, tiles}]; `cuts`: the film's cut times.
 * The film checks (item 7: checks) run with `match` (the gold reel's file; THE TARGET's video when not given), `turns`,
 * `endHold` and `beats` (each beat's start: [{ id, at }]; the cuts' spans, numbered, when not given); their notes come after the
 * others, and their lines come back as `checks`.
 */
function read(file, { dir = path.dirname(file), palette = [], accent = "", grade = null, cues = {}, strobe = [], cuts = [], seconds = 0, match = undefined, turns = [], endHold = 0, beats = [] } = {}) {
  const frame = frameOf();
  const bad = streamProblems(file, frame);
  if (bad.length) throw new Error(`the delivered reel is not what a phone plays as drawn: ${bad.join("; ")}`);
  calibrate({ palette: [...palette, accent] });
  const notes = [];
  const motion = motionOf(file);
  const planned = (t) => [].concat(cues?.flashes || cues?.effects || []).some((e) => Math.abs(Number(e?.t ?? e?.at ?? e?.from) - t) < 0.3);
  // 3. levels
  const wants = grade?.white && isHex(grade.white) ? lum(hex(grade.white)) : 0; // (a neutral grade asks for nothing in particular)
  const levels = levelsOf(file, beatsOf(cuts, seconds || motion.frames / 30));
  const blacks = levels.map((l) => l.black).sort((a, b) => a - b), median = blacks[Math.floor(blacks.length / 2)];
  for (const l of levels) {
    if (wants > 235 && l.white <= 235) notes.push(note(l.from, `${at(l.from)}-${at(l.to)}: the brightest it gets is ${l.white} of 255 (the grade asks for white)`, "lift the whites in this beat to the grade's white, or the grade's white to what the beats reach"));
    if (Math.abs(l.black - median) >= 12) notes.push(note(l.from, `${at(l.from)}-${at(l.to)}: its black point sits at ${l.black}, ${Math.abs(l.black - median)} levels off the film's ${median}`, "bring this beat's blacks to the film's black (the grade)"));
  }
  // 4. motion
  for (const s of [].concat(strobe || [])) notes.push(note(s.t, `${at(s.t)}: ${s.tiles} tiles jump with no motion blur`, "draw the mover through layer.at(f) so it is blurred"));
  if (motion.repeats.share >= REPEAT_SHARE && motion.repeats.share <= REPEAT_CAP) notes.push(note(motion.repeats.spans[0]?.[0] ?? 0, `${Math.round(motion.repeats.share * 1000) / 10}% of the picture that moves repeats the frame before (at ${motion.repeats.spans.slice(0, 4).map(([a, b]) => `${at(a)}-${at(b)}`).join(", ")}${motion.repeats.spans.length > 4 ? ` and ${motion.repeats.spans.length - 4} more span(s)` : ""}): it judders`, "render at the film's own rate and sample footage at its own, no frame doubled during a move"));
  const unplanned = motion.flashes.filter((x) => !planned(x.from));
  for (const x of unplanned.slice(0, 4)) notes.push(note(x.from, `${at(x.from)}-${at(x.to)}: ${Math.round((x.to - x.from) * 30)} frame(s) of ${x.kind} between two frames that agree: it reads as a glitch`, `take the ${x.kind} out, or plan it as a cut effect in out/cues.json`));
  if (unplanned.length > 4) notes.push(note(unplanned[4].from, `${unplanned.length - 4} more unplanned flash(es) after the four listed: the same fix covers them all`, `take them out, or plan each as a cut effect in out/cues.json`));
  // 5-6. delivery survival and the crops
  const copy = path.join(dir, "finish-3500k.mp4");
  let made = [];
  try {
    const s = survival(file, copy, frame);
    for (const [a, b] of spansOf(s.seconds.map((x) => x.t))) {
      const hit = s.seconds.find((x) => x.t === a);
      notes.push(note(a, `${at(a)}-${at(b)}: at a platform's 3.5 Mbit/s its flat ground blocks (${hit.bad} of ${hit.flat} flat tiles under SSIM ${SURVIVES}, worst ${hit.worst.ssim})`, "give the flat ground a texture (paper, print, a held grain, a gradient the encoder keeps) or a smoother field"));
    }
    made = crops(copy, dir, { worst: s.seconds.length ? { ...s.seconds.reduce((m, x) => (x.worst.ssim < m.worst.ssim ? x : m)).worst, t: s.seconds.reduce((m, x) => (x.worst.ssim < m.worst.ssim ? x : m)).t } : null, step: motion.step, accent: isHex(accent) ? hex(accent) : null, frame });
  } finally {
    fs.rmSync(copy, { force: true });
  }
  // 7. the film checks, each note naming its beat and span
  const gold = match !== undefined ? match : (() => { try { return require("./library").film(require("./filmBar").target()?.slug)?.video || null; } catch { return null; } })();
  const slots = beats.length ? beats : [...new Set([0, ...[].concat(cuts || []).map(Number).filter((x) => x > 0)])].sort((a, b) => a - b).map((t, i) => ({ id: `beat ${i + 1}`, at: t }));
  const film = checks(file, { match: gold, turns, endHold, beats: slots });
  const checked = film.findings.map((f) => note(f.from, f.line.replace(/ {2,}/, " "), f.change));
  return { notes: [...notes, ...checked], crops: made, checks: film.lines, stats: { repeatShare: motion.repeats.share, flashes: motion.flashes, levels, film: film.stats } };
}

module.exports = { read, checks, calibrate, motionOf, streamProblems, deltaE, ssim };
