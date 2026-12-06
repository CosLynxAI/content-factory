// ffmpeg and ffprobe as every step runs them: synchronous, with a hard time limit, no console window.
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { diskFull } = require("./disk");

/** Synchronous ffmpeg with a hard time limit, so a bad input can never block the process for good. */
function ffmpeg(args, { cwd, timeoutMs = 15 * 60 * 1000 } = {}) {
  const res = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { cwd, encoding: "utf8", timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024, windowsHide: true });
  if (res.error || res.status !== 0) {
    const why = res.error?.code === "ETIMEDOUT" ? `timed out after ${Math.round(timeoutMs / 1000)}s` : res.error?.message || String(res.stderr).slice(-600);
    // (a full disk is the machine's failure, never the reel's: ENOSPC, like a write node makes itself)
    throw Object.assign(new Error(`ffmpeg failed: ${why}`), diskFull(why) ? { code: "ENOSPC" } : {});
  }
}

/**
 * One frame of `src` at `t` seconds as the JPEG `file` (quality `q`). Throws when none is written: past a clip's
 * last frame some ffmpeg builds write nothing and still exit 0.
 */
function frameAt(src, t, file, { q = 2 } = {}) {
  fs.rmSync(file, { force: true });
  ffmpeg(["-ss", String(t), "-i", src, "-frames:v", "1", "-q:v", String(q), file], { timeoutMs: 60000 });
  if (!fs.existsSync(file)) throw new Error(`no frame at ${t} s (past its last)`);
  return file;
}

/** ffmpeg with its output on stdout ("-"): the bytes, or a thrown error. */
function ffmpegBytes(args, { timeoutMs = 120000, maxBuffer = 256 * 1024 * 1024 } = {}) {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", ...args], { maxBuffer, timeout: timeoutMs, windowsHide: true });
  if (r.error || r.status !== 0) throw new Error(`ffmpeg failed: ${r.error?.message || String(r.stderr).slice(-200)}`);
  return r.stdout;
}

let rubber = null;
/** Whether this machine's ffmpeg has the rubberband filter (a pitch shift that keeps the length), probed once. */
const hasRubberband = () => (rubber ??= /\brubberband\b/.test(spawnSync("ffmpeg", ["-hide_banner", "-filters"], { encoding: "utf8", windowsHide: true, timeout: 20000 }).stdout || ""));

/** {width, height} of the first video stream and the container's seconds; zeros for what cannot be read. */
function probe(file) {
  const out = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", file], { encoding: "utf8", timeout: 30000, windowsHide: true });
  try {
    const j = JSON.parse(out.stdout || "{}");
    const s = (j.streams || [])[0] || {};
    const seconds = Number(j.format?.duration);
    return { width: s.width || 0, height: s.height || 0, seconds: Number.isFinite(seconds) && seconds > 0 ? seconds : 0 };
  } catch {
    return { width: 0, height: 0, seconds: 0 };
  }
}

/** The turn a player applies to the first video stream, in degrees (0-359; a phone clip coded landscape reads 90 or 270): ffmpeg's filters autorotate, so a reader of its frames sizes by the turned picture. 0 when none or unreadable. */
function rotationOf(file) {
  const out = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream_side_data=rotation:stream_tags=rotate", "-of", "json", file], { encoding: "utf8", timeout: 30000, windowsHide: true });
  try {
    const s = (JSON.parse(out.stdout || "{}").streams || [])[0] || {};
    const turn = Number((s.side_data_list || []).find((d) => d.rotation !== undefined)?.rotation ?? s.tags?.rotate) || 0;
    return ((Math.round(turn) % 360) + 360) % 360;
  } catch { return 0; }
}

/** Whether the first video stream carries an alpha channel: ProRes 4444, QuickTime Animation, or a VP9 WebM whose tag says so (ffprobe names its pixel format yuv420p). A JPEG frame cut flattens it. */
function hasAlpha(file) {
  const out = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=pix_fmt:stream_tags=alpha_mode", "-of", "json", file], { encoding: "utf8", timeout: 30000, windowsHide: true });
  try {
    const s = (JSON.parse(out.stdout || "{}").streams || [])[0] || {};
    return /^(yuva|ya\d|gbrap|rgba|bgra|argb|abgr|ayuv)/.test(s.pix_fmt || "") || s.tags?.alpha_mode === "1";
  } catch {
    return false;
  }
}

/**
 * Mono PCM of a file at `sr` Hz, as floats in -1..1: from `start`, `seconds` long (0: to the end),
 * through an ffmpeg audio filter when one is given.
 */
function decodePcm(file, { start = 0, seconds = 0, sr, filter = "" }) {
  const args = [];
  if (start > 0) args.push("-ss", start.toFixed(3));
  args.push("-i", file);
  if (seconds > 0) args.push("-t", seconds.toFixed(3));
  if (filter) args.push("-af", filter);
  args.push("-ac", "1", "-ar", String(sr), "-f", "s16le", "-");
  let buf;
  try { buf = ffmpegBytes(args); } catch (e) { throw new Error(`decode ${path.basename(file)}: ${e.message}`); }
  const x = new Float32Array(Math.floor(buf.length / 2));
  for (let i = 0; i < x.length; i++) x[i] = buf.readInt16LE(i * 2) / 32768;
  return x;
}

/** Loudness of the sounding parts of a file (dBFS RMS over the seconds above -45 dB). */
function activeLevel(file, { start = 0, seconds = 0 } = {}) {
  const sr = 11025;
  const x = decodePcm(file, { start, seconds, sr });
  const win = Math.floor(sr / 2); // whole samples: a fractional start index reads undefined and turns a window's level into NaN
  const levels = [];
  for (let s0 = 0; s0 + win <= x.length; s0 += win) {
    let acc = 0;
    for (let i = s0; i < s0 + win; i++) acc += x[i] * x[i];
    const db = 10 * Math.log10(1e-9 + acc / win);
    if (db > -45) levels.push(db);
  }
  if (!levels.length) return null;
  return 10 * Math.log10(levels.reduce((a, d) => a + 10 ** (d / 10), 0) / levels.length);
}

/** The value at fraction `p` (0..1) of the sorted values, or `empty` when there are none. */
function percentile(values, p, empty = 0) {
  const s = Float64Array.from(values).sort();
  return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : empty;
}

module.exports = { ffmpeg, frameAt, ffmpegBytes, probe, rotationOf, hasAlpha, decodePcm, hasRubberband, percentile, activeLevel };
