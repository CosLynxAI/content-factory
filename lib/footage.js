/**
 * Web footage cleaned on intake, before a kit, the clip matte (lib/util/clipMatte.js) or the tracker (klt.js) sees it:
 * every clip lib/grab.js keeps passes through clean(). One analysis pass over the stretch (idet, cropdetect, scdet and vidstabdetect together), then
 * one encode that applies what it found:
 *  - HDR (a PQ or HLG transfer) tonemapped to SDR BT.709: phone HDR otherwise reads grey in an SDR reel;
 *  - interlaced fields (old TV, NASA's tapes) deinterlaced with bwdif, judged by idet on the frames, never the tag;
 *  - black bars (letterbox, pillarbox) cropped off, so cut-outs and framing see the real picture;
 *  - a cut inside the stretch: with `oneShot`, the longest shot kept (the matte and the tracker need one continuous
 *    shot), else the shots recorded;
 *  - shake (the frame-to-frame jitter left once the camera's smooth path is taken out, as a share of the width)
 *    stabilised with vidstab past SHAKE, so a steady pan is never "fixed".
 * What was done is returned as plain sentences (`done`) for the material's record, so the agent and the judge know,
 * with each step's milliseconds. Ideas from github.com/kajisho5/ffmpeg-skill (MIT); no code of it.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { ffmpeg, probe } = require("./util/media");
const { removeTree } = require("./cleanup");

const HDR = new Set(["smpte2084", "arib-std-b67"]);
// Jitter (RMS, share of the width) past which a clip is stabilised: a tripod reads under 0.1%, a hand following a
// subject or a VHS tape's wobble 0.2-0.3% (stabilising those changed nothing or made them worse), a shaking hand
// 1-2% (a hand-held beach shot: 1.0% before, 0.48% after).
const SHAKE = 0.0035;
// The shortest shot kept on its own (s); past a cut with no shot this long the stretch is kept whole.
const MIN_SHOT = 1;
// scdet's score (0-100) for a cut, and the frames' long side the shake is measured at.
const CUT_SCORE = 10;
const SHAKE_SIDE = 480;
// The trajectory's smooth path: a moving mean over this many frames either side (a tremor, never a deliberate move).
const SMOOTH = 2;

let filters = null;
/** Whether this ffmpeg has the filter (a build without libvidstab or libzimg lacks some). */
function hasFilter(name) {
  if (!filters) filters = String(spawnSync("ffmpeg", ["-hide_banner", "-filters"], { encoding: "utf8", windowsHide: true }).stdout || "");
  return new RegExp(`^\\s*\\S+\\s+${name}\\s`, "m").test(filters);
}

/** The first video stream's transfer, primaries, matrix and rate. */
function streamOf(src) {
  const r = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=color_transfer,color_primaries,color_space,avg_frame_rate,r_frame_rate:format=duration", "-of", "json", src], { encoding: "utf8", timeout: 30000, windowsHide: true });
  let s = {}, f = {};
  try { const j = JSON.parse(r.stdout || "{}"); s = (j.streams || [])[0] || {}; f = j.format || {}; } catch { /* nothing read */ }
  const rate = (v) => { const [a, b] = String(v || "").split("/").map(Number); return a > 0 && b > 0 ? a / b : 0; };
  return { transfer: s.color_transfer || "", primaries: s.color_primaries || "", matrix: s.color_space || "", fps: rate(s.avg_frame_rate) || rate(s.r_frame_rate) || 25, seconds: Number(f.duration) || 0 };
}

/** The global motion of each frame in an ascii vidstab file: the median of its local vectors (dx, dy), or null. */
function motions(trf) {
  const med = (v) => { const s = [...v].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };
  return trf.split("\n").filter((l) => l.startsWith("Frame ")).map((l) => {
    const v = [...l.matchAll(/\(LM (-?\d+) (-?\d+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    return v.length ? [med(v.map((x) => x[0])), med(v.map((x) => x[1]))] : null;
  });
}

/** Jitter of frames [a, b) as a share of `width`: RMS of the camera path off its moving mean (SMOOTH frames either side). */
function jitter(moves, width, a = 0, b = moves.length) {
  const path_ = [];
  let x = 0, y = 0;
  // (a frame vidstab found nothing to match on holds the last frame's motion)
  let last = [0, 0];
  for (let i = a; i < b; i++) { const m = moves[i] || last; last = m; x += m[0]; y += m[1]; path_.push([x, y]); }
  if (path_.length < 2 * SMOOTH + 2) return 0;
  let acc = 0, n = 0;
  for (let i = SMOOTH; i < path_.length - SMOOTH; i++) {
    let mx = 0, my = 0;
    for (let k = i - SMOOTH; k <= i + SMOOTH; k++) { mx += path_[k][0]; my += path_[k][1]; }
    const d = 2 * SMOOTH + 1;
    acc += (path_[i][0] - mx / d) ** 2 + (path_[i][1] - my / d) ** 2;
    n++;
  }
  return Math.sqrt(acc / n) / width;
}

/** The shots between `cuts` (s, into a stretch `seconds` long), as [start, end] pairs. */
function shotsOf(cuts, seconds) {
  const edges = [0, ...cuts.filter((t) => t > 0.05 && t < seconds - 0.05), seconds];
  return edges.slice(0, -1).map((t, i) => [t, edges[i + 1]]);
}

/** What idet, cropdetect and scdet logged, and the frames' motion (null without vidstab): one decode of the stretch. */
function analyse(src, span, input, tmp, { width, height }, stabilise = true) {
  const stab = stabilise && hasFilter("vidstabdetect");
  const side = width >= height ? `${SHAKE_SIDE}:-2` : `-2:${SHAKE_SIDE}`;
  const vf = [`idet`, `cropdetect=limit=0.094:round=2:reset=0`, `scdet=threshold=${CUT_SCORE}`, ...(stab ? [`scale=${side}`, `vidstabdetect=result=shake.trf:shakiness=5:show=0:fileformat=1`] : [])].join(",");
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-loglevel", "info", "-nostdin", ...input, ...span, "-i", src, "-an", "-sn", "-dn", "-vf", vf, "-f", "null", "-"], { cwd: tmp, encoding: "utf8", timeout: 180000, maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  if (r.error || r.status !== 0) throw new Error(`footage analysis failed: ${r.error?.message || String(r.stderr).slice(-300)}`);
  const log = String(r.stderr);
  // (idet says its counts again when the graph is torn down: the last line holds them all)
  const idet = [...log.matchAll(/Multi frame detection: TFF:\s*(\d+)\s+BFF:\s*(\d+)\s+Progressive:\s*(\d+)/g)].pop();
  const crops = [...log.matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)];
  const last = crops[crops.length - 1];
  let trf = "";
  try { trf = fs.readFileSync(path.join(tmp, "shake.trf"), "utf8"); } catch { /* no vidstab */ }
  return {
    fields: idet ? { tff: Number(idet[1]), bff: Number(idet[2]), progressive: Number(idet[3]) } : null,
    crop: last ? last.slice(1, 5).map(Number) : null,
    cuts: [...log.matchAll(/lavfi\.scd\.time:\s*([\d.]+)/g)].map((m) => Number(m[1])),
    moves: stab ? motions(trf) : null,
    shakeWidth: Number(side.split(":")[0]) > 0 ? SHAKE_SIDE : Math.round((SHAKE_SIDE * width) / height),
  };
}

/** Interlaced: one field order on 70% of the frames idet judged, the other on hardly any (sharp lines fool it both ways). */
const interlaced = (f) => !!f && f.tff + f.bff > 0 && Math.max(f.tff, f.bff) >= 0.7 * (f.tff + f.bff + f.progressive) && Math.min(f.tff, f.bff) <= 0.1 * Math.max(f.tff, f.bff);

/**
 * Bars worth cropping: a pair the same either side (a dark sky or space at one edge is picture, not a bar), at least 2%
 * of the frame together, leaving at least a quarter of it.
 */
function barsOf(crop, width, height) {
  if (!crop) return null;
  const even = (a, b, n) => Math.abs(a - b) <= 0.02 * n + 2;
  const [cw, ch, cx, cy] = crop;
  const [w, x] = even(cx, width - cw - cx, width) ? [cw, cx] : [width, 0];
  const [h, y] = even(cy, height - ch - cy, height) ? [ch, cy] : [height, 0];
  if (w * h < 0.25 * width * height || (width - w < 0.02 * width && height - h < 0.02 * height)) return null;
  return [w & ~1, h & ~1, x & ~1, y & ~1];
}

/**
 * `src` (`seconds` from `at`; 0 seconds: to its end) cleaned into `out`, through the caller's own `vf` (its scale) and
 * `encode` arguments; `input` goes before the -i (the media gate's pinned demuxer). `stabilise` false leaves shake alone,
 * `audio` keeps the sound (the caller's `encode` says how), and `always` false writes no `out` when nothing needs fixing.
 * Returns { at, seconds } of what was kept (in the source), `done` (short phrases, empty when nothing was wrong),
 * `shots` ([start, end] in the source, when the stretch has a cut), `encoded` and `ms` per step. A failed analysis is
 * said in `done` and the clip encoded as asked.
 */
function clean(src, out, { at = 0, seconds = 0, vf = "", encode = [], input = [], oneShot = true, stabilise = true, audio = false, always = true } = {}) {
  const t0 = Date.now(), ms = {};
  src = path.resolve(src); out = path.resolve(out);
  const s = streamOf(src);
  const sz = probe(src);
  const span = (a, n) => [...(a > 0 ? ["-ss", a.toFixed(3)] : []), ...(n > 0 ? ["-t", n.toFixed(3)] : [])];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "footage-"));
  const done = [], pre = [];
  let shots = null, cwd;
  try {
    let a = null;
    try { a = analyse(src, span(at, seconds), input, tmp, sz, stabilise); } catch (e) { done.push(`not checked (${e.message.slice(0, 160)})`); }
    ms.analyse = Date.now() - t0;
    const length = seconds > 0 ? seconds : Math.max(0, (s.seconds || 0) - at);
    if (a && a.cuts.length && length) {
      const parts = shotsOf(a.cuts, length);
      if (parts.length > 1) {
        shots = parts.map(([p, q]) => [Number((at + p).toFixed(2)), Number((at + q).toFixed(2))]);
        const best = parts.reduce((m, p) => (p[1] - p[0] > m[1] - m[0] ? p : m));
        // (the shake is measured on one shot: a cut is a jump, never a shake)
        if (a.moves) { const f = Math.round(best[0] * s.fps); a.moves = a.moves.slice(f, f + Math.round((best[1] - best[0]) * s.fps)); }
        if (oneShot && best[1] - best[0] >= MIN_SHOT) {
          // (half a frame short of the next cut: its first frame never leaks in)
          const from = at + best[0], n = best[1] - best[0] - 0.5 / s.fps;
          done.push(`longest of ${parts.length} shots kept (${from.toFixed(2)}-${(from + n).toFixed(2)} s in the source)`);
          at = from; seconds = n;
        } else done.push(`${parts.length} shots, left whole (cuts at ${shots.slice(1, 13).map((p) => p[0]).join(", ")}${parts.length > 13 ? ", ..." : ""} s in the source)`);
      }
    }
    if (a && interlaced(a.fields)) {
      pre.push("bwdif=mode=send_frame:parity=auto:deint=all");
      done.push(`deinterlaced (${a.fields.tff + a.fields.bff} of ${a.fields.tff + a.fields.bff + a.fields.progressive} frames interlaced)`);
    }
    if (HDR.has(s.transfer) && !(hasFilter("zscale") && hasFilter("tonemap"))) done.push(`HDR (${s.transfer}) left as it came (no zscale or tonemap in this ffmpeg)`);
    else if (HDR.has(s.transfer)) {
      // (mobius: a PQ clip reads as its scene, an HLG one keeps its brightness; hable dims HLG by a fifth)
      const pin = s.primaries && s.primaries !== "unknown" ? s.primaries : "bt2020", min = s.matrix && s.matrix !== "unknown" ? s.matrix : "bt2020nc";
      pre.push(`zscale=tin=${s.transfer}:pin=${pin}:min=${min}:t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=mobius:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p`);
      done.push(`tonemapped from ${s.transfer === "smpte2084" ? "PQ" : "HLG"} HDR to SDR`);
    }
    const bars = a && barsOf(a.crop, sz.width, sz.height);
    if (bars) {
      pre.push(`crop=${bars.join(":")}`);
      done.push(`black bars cropped (${sz.width}x${sz.height} to ${bars[0]}x${bars[1]})`);
    }
    const shake = a?.moves ? jitter(a.moves, a.shakeWidth) : null;
    if (stabilise && shake !== null && shake > SHAKE) {
      // detected again on the frames as they will be encoded, so the transforms are in their pixels
      const t1 = Date.now();
      ffmpeg([...input, ...span(at, seconds), "-i", src, "-an", "-vf", [...pre, "vidstabdetect=result=stab.trf:shakiness=8:show=0"].join(","), "-f", "null", "-"], { cwd: tmp, timeoutMs: 300000 });
      // (a correction held to 4% of the width and 3 degrees: a deliberate pan is never chased off the frame, whose
      // borders would fill with old frames' smear; bilinear, no sharpening: bicubic and unsharp cost 4x the encode)
      // (`copy` first: vidstabtransform draws into the frame it is given, which a VP9 or H.264 decoder still holds as
      // a reference, smearing every frame after it)
      pre.push(`copy,vidstabtransform=input=stab.trf:smoothing=15:optzoom=1:maxshift=${Math.round(0.04 * (bars ? bars[0] : sz.width))}:maxangle=0.05`);
      cwd = tmp;
      ms.stabilise = Date.now() - t1;
      done.push(`stabilised (shake ${(shake * 100).toFixed(2)}% of the width)`);
    }
    if (!always && !pre.length) return { at, seconds, done, ...(shots ? { shots } : {}), encoded: false, ms: { ...ms, total: Date.now() - t0 } };
    const t2 = Date.now();
    ffmpeg([...input, ...span(at, seconds), "-i", src, ...(audio ? [] : ["-an"]), ...([...pre, vf].filter(Boolean).length ? ["-vf", [...pre, vf].filter(Boolean).join(",")] : []), ...encode, out], { cwd, timeoutMs: 300000 });
    ms.encode = Date.now() - t2;
    ms.total = Date.now() - t0;
    return { at, seconds, done, ...(shots ? { shots } : {}), encoded: true, ...(shake !== null ? { shake: Number((shake * 100).toFixed(3)) } : {}), ms };
  } finally {
    removeTree(tmp);
  }
}

module.exports = { clean, motions, jitter, shotsOf, interlaced, barsOf, SHAKE };
