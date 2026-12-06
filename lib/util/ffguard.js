#!/usr/bin/env node
/**
 * ffmpeg / ffprobe for the film agent, through a gate (the agent may run only this file, from its real
 * place in the factory, never ffmpeg itself):
 *   node <factory>/lib/util/ffguard.js ffmpeg  <ffmpeg arguments>
 *   node <factory>/lib/util/ffguard.js ffprobe <ffprobe arguments>
 *
 * ffmpeg reads and writes anything it is pointed at: an input of C:\...\.env, a URL (http:, tcp:, data:),
 * a concat list naming files elsewhere, a filter that opens a file (movie=, subtitles=, drawtext=textfile=)
 * or listens on a socket (zmq), an option whose value is read from a file (-/vf, -filter_script), a log
 * or progress file (-progress http://...). So the gate only forwards a command whose every option is on
 * an allow-list, whose filters are on an allow-list, whose inputs are files inside the workspace or the
 * read-only reference library (and media by name and by content), and whose outputs are media files
 * inside the workspace. Every input is opened with -protocol_whitelist file,pipe.
 * The workspace is FACTORY_WORKSPACE (set by the factory for the agent), else the current folder; FACTORY_LIBRARY is the
 * view of the library the run froze (library.freeze: its films' media are hard links, which no link resolves back into the
 * library), read like the library.
 */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

// (as lib/util/paths.js LIBRARY_DIR, without loading config.js in a guard)
const LIBRARY = path.resolve(process.env.FACTORY_LIBRARY_DIR || path.join(__dirname, "../../library"));
const MEDIA = /\.(mp4|m4v|mov|webm|mkv|avi|gif|jpe?g|png|webp|bmp|tiff?|wav|mp3|m4a|aac|flac|ogg|opus)$/i;

// Options and whether they take a value (a stream specifier after ":" is allowed: -c:v, -q:v, -b:a, -filter:v).
const FFMPEG_OPTS = {
  y: false, n: false, hide_banner: false, nostdin: false, nostats: false, stats: false, an: false, vn: false, sn: false, dn: false,
  shortest: false, copyts: false, accurate_seek: false, noaccurate_seek: false, autorotate: false, noautorotate: false, re: false,
  loglevel: true, v: true, ss: true, sseof: true, t: true, to: true, i: true, f: true, c: true, codec: true, vcodec: true, acodec: true,
  vf: true, af: true, filter: true, filter_complex: true, lavfi: true, map: true, r: true, fps_mode: true, vsync: true, frames: true,
  vframes: true, aframes: true, q: true, qscale: true, crf: true, preset: true, tune: true, profile: true, level: true, pix_fmt: true,
  b: true, maxrate: true, minrate: true, bufsize: true, ar: true, ac: true, s: true, aspect: true, movflags: true, start_number: true,
  loop: true, framerate: true, stream_loop: true, g: true, bf: true, threads: true, metadata: true, map_metadata: true, map_chapters: true,
  tag: true, avoid_negative_ts: true, itsoffset: true, fflags: true, analyzeduration: true, probesize: true, update: true, sws_flags: true,
  max_muxing_queue_size: true, strict: true, sample_fmt: true, color_range: true, colorspace: true, color_primaries: true, color_trc: true,
  disposition: true, flags: true, "frames:v": true,
};
const FFPROBE_OPTS = {
  v: true, loglevel: true, hide_banner: false, select_streams: true, show_entries: true, show_streams: false, show_format: false,
  show_frames: false, show_packets: false, count_frames: false, count_packets: false, of: true, print_format: true, i: true,
  read_intervals: true, sexagesimal: false, pretty: false, show_error: false, show_chapters: false, show_programs: false, f: true,
  analyzeduration: true, probesize: true, unit: false, prefix: false,
};
const FORMATS_IN = new Set(["lavfi", "concat", "image2", "mp4", "mov", "webm", "matroska", "gif", "wav", "mp3", "png_pipe", "jpeg_pipe", "webp_pipe"]);
const FORMATS_OUT = new Set(["mp4", "mov", "webm", "matroska", "image2", "gif", "apng", "wav", "mp3", "null", "ipod", "mjpeg"]);
// Filters that work on frames and samples only: none opens a file, a URL or a socket.
const FILTERS = new Set(`scale scale2ref fps tile crop pad setsar setdar format trim atrim setpts asetpts tpad apad fade afade overlay hflip vflip
transpose rotate eq hue colorchannelmixer colorbalance colorlevels curves lut lutrgb lutyuv negate select aselect split asplit concat palettegen
paletteuse null anull aformat aresample volume loudnorm loop aloop zoompan unsharp boxblur gblur avgblur smartblur drawbox drawgrid colorkey
chromakey vignette noise minterpolate reverse areverse settb showinfo xfade acrossfade amix amerge pan atempo framerate yadif thumbnail blend
geq edgedetect colorspace zscale cropdetect mpdecimate fifo afifo setparams premultiply alphaextract alphamerge extractplanes mergeplanes tmix
framestep hqdn3d deflicker normalize chromashift rgbashift swapuv shuffleplanes hstack vstack xstack copy fieldorder setfield
tonemap bwdif idet scdet vidstabdetect vidstabtransform deshake color nullsrc anullsrc sine testsrc testsrc2 smptebars smptehdbars rgbtestsrc aevalsrc`.split(/\s+/));

// Filters that read or write a file through an option of their own (vidstab's transforms file, deshake's log): that
// option is refused and every value must be named, since a bare value can be the file (deshake's 11th, vidstab's 1st).
// vidstab then uses transforms.trf in the current folder, which must be inside the workspace (guard).
const FILE_OPTS = { vidstabdetect: /^result$/i, vidstabtransform: /^(input|debug)$/i, deshake: /^$/ };
const fail = (msg) => { const e = new Error(msg); e.refused = true; throw e; };
const low = (p) => (process.platform === "win32" ? p.toLowerCase() : p);
const inside = (p, root) => { const r = path.relative(low(root), low(p)); return r === "" || (!!r && !r.startsWith("..") && !path.isAbsolute(r)); };
const realOr = (p) => { try { return fs.realpathSync.native(p); } catch { return null; } };

/** Splits a string on unquoted, unescaped separators (ffmpeg's filtergraph quoting: '...' and \x). */
function splitTop(s, seps) {
  const out = [];
  let cur = "", q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\\" && i + 1 < s.length) { cur += c + s[++i]; continue; }
    if (c === "'") { q = !q; cur += c; continue; }
    if (!q && seps.includes(c)) { out.push(cur); cur = ""; continue; }
    cur += c;
  }
  if (q) fail("unbalanced quote in a filter graph");
  out.push(cur);
  return out;
}

/** Every filter in a graph must be on the allow-list, and no option of it may name a file. Returns the filters' names. */
function checkGraph(graph) {
  const names = [];
  if (String(graph).length > 20000) fail("filter graph too long");
  for (const chain of splitTop(String(graph), [";"])) {
    for (let f of splitTop(chain, [","])) {
      f = f.trim().replace(/^(\s*\[[^\]]*\]\s*)+/, "").replace(/(\s*\[[^\]]*\]\s*)+$/, "");
      if (!f) continue;
      const m = /^([A-Za-z0-9_]+)(@[A-Za-z0-9_]+)?\s*(?:=([\s\S]*))?$/.exec(f);
      if (!m) fail(`cannot read the filter "${f.slice(0, 60)}"`);
      if (!FILTERS.has(m[1])) fail(`filter "${m[1]}" is not allowed (allowed: ${[...FILTERS].join(", ")})`);
      names.push(m[1]);
      for (const kv of m[3] ? splitTop(m[3], [":"]) : []) {
        const key = kv.includes("=") ? kv.slice(0, kv.indexOf("=")).trim() : "";
        if (/file|^filename$|^url$|^source$/i.test(key)) fail(`filter option "${key}" is not allowed`);
        if (FILE_OPTS[m[1]] && (!key || FILE_OPTS[m[1]].test(key))) fail(`${m[1]}: ${key ? `option "${key}" is not allowed` : "name every option (key=value)"}`);
      }
      if (/[a-z][a-z0-9+.-]*:\/\//i.test(m[3] || "")) fail("a filter may not name a URL");
    }
  }
  return names;
}

/**
 * A local path inside one of the roots (resolved through junctions and links), never a protocol or a share; a relative one
 * is the workspace's (the first root). An output's missing folder is made when its nearest existing folder is in the workspace.
 */
function checkPath(raw, roots, { output = false, kind = "input" } = {}) {
  const p = String(raw);
  if (!p || /\0/.test(p) || p.includes("|")) fail(`bad ${kind} path`);
  if (/^[a-z][a-z0-9+.-]*:/i.test(p) && !/^[a-z]:[\\/]/i.test(p)) fail(`${kind} "${p.slice(0, 80)}" is a URL or a protocol; only files in the workspace${output ? "" : " or the library"}`);
  if (/^[\\/]{2}/.test(p)) fail(`${kind} "${p.slice(0, 80)}" is a network path`);
  if (p.slice(2).includes(":")) fail(`${kind} "${p.slice(0, 80)}" has a ":" (alternate stream)`);
  const abs = path.resolve(roots[0], p);
  const base = path.basename(abs);
  if (/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i.test(base)) fail(`${kind} "${base}" is a device name`);
  const seq = /%0?\d*d/.test(base);
  // an image sequence or a file still to be written: its folder must exist inside a root
  const target = output || seq ? null : realOr(abs);
  if (output && !realOr(path.dirname(abs))) {
    let up = path.dirname(abs);
    while (!realOr(up) && path.dirname(up) !== up) up = path.dirname(up);
    if (inside(realOr(up) || "", roots[0])) fs.mkdirSync(path.dirname(abs), { recursive: true });
  }
  const dir = realOr(path.dirname(abs));
  if (!output && !seq && !target) fail(`${kind} "${p.slice(0, 80)}" does not exist`);
  if ((output || seq) && !dir) fail(`the folder of ${kind} "${p.slice(0, 80)}" does not exist`);
  const where = target || (dir && path.join(dir, base));
  if (!where || !roots.some((r) => inside(where, r))) fail(`${kind} "${p.slice(0, 80)}" is outside the workspace${output ? "" : " and the library"}`);
  if (output && fs.existsSync(abs) && !roots.some((r) => inside(realOr(abs) || "", r))) fail(`${kind} "${p.slice(0, 80)}" points outside the workspace`);
  return where;
}

/** Text playlists and lists open other files on their own (hls, ffconcat, dash, smil, subtitles). */
function checkContent(file) {
  let head = "";
  try { const fd = fs.openSync(file, "r"); const b = Buffer.alloc(512); const n = fs.readSync(fd, b, 0, 512, 0); fs.closeSync(fd); head = b.subarray(0, n).toString("latin1"); } catch { return; }
  if (/^\s*(#EXTM3U|#EXTINF|ffconcat|<\?xml|<smil|<MPD|\[Script Info\]|WEBVTT|\d+\s*\r?\n\d\d:\d\d)/i.test(head)) fail(`${path.basename(file)} is a playlist or text file, not media`);
}

/** A concat list: only "file", "duration", "inpoint", "outpoint" lines, each file inside the roots. */
function checkConcat(list, roots) {
  const dir = path.dirname(list);
  for (const line of fs.readFileSync(list, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#") || /^ffconcat\s+version\s+1\.0$/i.test(t) || /^(duration|inpoint|outpoint)\s+[\d.:]+$/i.test(t)) continue;
    const m = /^file\s+(?:'((?:[^'\\]|\\.|'\\'')*)'|(\S+))$/i.exec(t);
    if (!m) fail(`concat list line "${t.slice(0, 60)}" is not allowed`);
    const name = (m[1] ?? m[2]).replace(/'\\''/g, "'").replace(/\\(.)/g, "$1");
    const f = checkPath(path.isAbsolute(name) ? name : path.join(dir, name), roots, { kind: "concat entry" });
    if (!MEDIA.test(f)) fail(`concat entry ${path.basename(f)} is not a media file`);
    checkContent(f);
  }
}

/** Checks the argument list; returns the arguments to run (inputs pinned to local files). */
function guard(tool, args, { workspace = process.env.FACTORY_WORKSPACE || process.cwd(), library = LIBRARY, view = process.env.FACTORY_LIBRARY || "" } = {}) {
  if (tool !== "ffmpeg" && tool !== "ffprobe") fail("usage: node ffguard.js ffmpeg|ffprobe <arguments>");
  const ws = realOr(workspace);
  if (!ws) fail("no workspace");
  const readRoots = [ws, ...[library, view].filter(Boolean).map(realOr).filter(Boolean)];
  const table = tool === "ffmpeg" ? FFMPEG_OPTS : FFPROBE_OPTS;
  const out = [];
  let format = null;
  let sawInput = false;
  const graph = (g) => { if (checkGraph(g).some((n) => n.startsWith("vidstab")) && !inside(realOr(process.cwd()) || "", ws)) fail("vidstab writes and reads transforms.trf in the current folder: run it from inside the workspace"); };
  const input = (raw) => {
    sawInput = true;
    if (format === "lavfi") { graph(raw); out.push("-protocol_whitelist", "file,pipe", "-f", "lavfi", "-i", raw); format = null; return; }
    const f = checkPath(raw, readRoots, { kind: "input" });
    if (format === "concat") {
      if (!/\.(txt|ffconcat)$/i.test(f)) fail("a concat list is a .txt file");
      checkConcat(f, readRoots);
    } else {
      if (!/%0?\d*d/.test(path.basename(f)) && !MEDIA.test(f)) fail(`input ${path.basename(f)} is not a media file`);
      if (!/%0?\d*d/.test(path.basename(f))) checkContent(f);
    }
    out.push("-protocol_whitelist", "file,pipe", ...(format ? ["-f", format] : []), "-i", raw);
    format = null;
  };
  for (let i = 0; i < args.length; i++) {
    const a = String(args[i]);
    if (a.startsWith("-/")) fail(`${a}: an option read from a file is not allowed`);
    if (a.startsWith("-") && a !== "-") {
      const name = a.slice(1);
      const base = Object.hasOwn(table, name) ? name : name.split(":")[0];
      if (!Object.hasOwn(table, base)) fail(`${tool} option ${a} is not allowed (allowed: ${Object.keys(table).map((k) => `-${k}`).join(" ")})`);
      if (!table[base]) { out.push(a); continue; }
      if (i + 1 >= args.length) fail(`${a} needs a value`);
      const v = String(args[++i]);
      if (base === "i") { input(v); continue; }
      if (base === "f") {
        if (!(FORMATS_IN.has(v) || FORMATS_OUT.has(v))) fail(`format ${v} is not allowed`);
        format = v;
        continue;
      }
      if (["vf", "af", "filter", "filter_complex", "lavfi"].includes(base)) graph(v);
      if (["of", "print_format"].includes(base) && !/^(csv|json|flat|ini|default|compact|xml)(=[\w:=.,-]*)?$/i.test(v)) fail(`writer ${v} is not allowed`);
      out.push(a, v);
      continue;
    }
    // a bare argument: ffprobe's input, ffmpeg's output
    if (tool === "ffprobe") { input(a); continue; }
    if (a === "-") { if (format !== "null") fail("output to a pipe only with -f null"); out.push("-f", "null", "-"); format = null; continue; }
    if (format && !FORMATS_OUT.has(format)) fail(`output format ${format} is not allowed`);
    const f = checkPath(a, [ws], { output: true, kind: "output" });
    if (!MEDIA.test(f.replace(/%0?\d*d/, "1"))) fail(`output ${path.basename(f)} must be a media file (mp4, mov, webm, jpg, png, wav, ...)`);
    out.push(...(format ? ["-f", format] : []), a);
    format = null;
  }
  if (!sawInput) fail("no input");
  if (format) fail(`-f ${format} must come before an input or an output`);
  return out;
}

function main() {
  const [tool, ...args] = process.argv.slice(2);
  // (every relative path is the workspace's, and vidstab's transforms.trf lands in it)
  process.chdir(process.env.FACTORY_WORKSPACE || process.cwd());
  let forwarded;
  try {
    forwarded = guard(tool, args);
  } catch (e) {
    console.error(`ffguard refused: ${e.message}`);
    process.exit(2);
  }
  if (tool === "ffmpeg") clearFrames(args);
  const r = spawnSync(tool, tool === "ffmpeg" ? ["-nostdin", ...forwarded] : forwarded, { stdio: "inherit", windowsHide: true });
  if (r.error) { console.error(`ffguard: ${tool} did not start (${r.error.message})`); process.exit(1); }
  if (tool !== "ffmpeg" || r.status !== 0) process.exit(r.status ?? 1);
  clipStills(args).then(() => process.exit(0));
}

/**
 * The frame rate a cut into a frame sequence writes: its filter's (fps=, minterpolate=fps=, framerate=), else its
 * output -r, else the input's own rate (`probe`: ffprobe's r_frame_rate of the input, "30000/1001"), else null.
 */
function cutRate(args, probe = probeRate) {
  const num = (v) => { const [a, b] = String(v).split("/").map(Number); const r = b ? a / b : a; return r > 0 && Number.isFinite(r) ? Math.round(r * 1000) / 1000 : null; };
  for (let i = 0; i < args.length - 1; i++) {
    if (!/^-(vf|filter:v|filter_complex|lavfi)$/.test(args[i])) continue;
    // (the last rate in the chain is the one written)
    const m = [...String(args[i + 1]).matchAll(/(?:^|[,;\]])\s*(?:fps|minterpolate|framerate)=(?:fps=)?([\d./]+)/g)].pop();
    if (m) return num(m[1]);
  }
  const r = args.lastIndexOf("-r");
  // (an output rate may carry its stream specifier: -r:v 60 sets the video rate like -r 60 does)
  let streamR = -1;
  for (let i = 0; i < args.length - 1; i++) if (/^-r(:v(:\d+)?)?$/.test(args[i]) && args.indexOf("-i") < i) streamR = i;
  const at = Math.max(r >= 0 && args.indexOf("-i") < r ? r : -1, streamR);
  if (at >= 0) return num(args[at + 1]);
  const input = args[args.indexOf("-i") + 1];
  return input && args.includes("-i") ? num(probe(input)) : null;
}

/** ffprobe's r_frame_rate of a file's first video stream ("" when it cannot say). */
function probeRate(file) {
  const r = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=r_frame_rate", "-of", "csv=p=0", file], { encoding: "utf8", windowsHide: true });
  return String(r.stdout || "").trim();
}

/** The numbered-frame outputs (%d patterns) of this ffmpeg run that land straight in public/media/<folder>/: [{ dir, name }]. */
function frameOuts(args, workspace) {
  const media = path.join(path.resolve(workspace), "public", "media");
  return args.filter((a, i) => /%0?\d*d/.test(path.basename(String(a))) && args[i - 1] !== "-i" && !String(a).startsWith("-"))
    .map((a) => ({ dir: path.dirname(path.resolve(workspace, String(a))), name: path.basename(String(a)) })).filter((o) => path.dirname(o.dir) === media);
}

/**
 * Before a cut writes frames into a folder, the frames an earlier cut left there under the same pattern go: Footage.load plays
 * every image in the folder, so a shorter recut would keep the old cut's tail. A cut that reads from that folder is left alone.
 */
function clearFrames(args, workspace = process.env.FACTORY_WORKSPACE || process.cwd()) {
  const inputs = args.map((a, i) => (args[i - 1] === "-i" ? path.dirname(path.resolve(workspace, String(a))) : null)).filter(Boolean);
  for (const { dir, name } of frameOuts(args, workspace)) {
    if (inputs.includes(dir)) continue;
    const [pre, post] = name.split(/%0?\d*d/);
    const old = (f) => f.startsWith(pre) && f.endsWith(post) && /^\d+$/.test(f.slice(pre.length, f.length - post.length));
    for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) if (old(f)) fs.rmSync(path.join(dir, f), { force: true });
  }
}

/**
 * Each folder of frames this ffmpeg run cut into public/media/<folder>/ gets the rate it was cut at in an fps.txt
 * (Footage.load plays it at that rate: a clip keeps its own, never forced to the film's), and its
 * still and depth map beside it (liftguard's clipStill), so a clip engraved in the film is drawn from its sharpest
 * frame, as in the plates. A still that cannot be made is said, never a failed cut.
 */
async function clipStills(args, workspace = process.env.FACTORY_WORKSPACE || process.cwd(), { probe = probeRate, still = (dir) => require("./liftguard").clipStill(dir) } = {}) {
  for (const dir of new Set(frameOuts(args, workspace).map((o) => o.dir))) {
    const rate = cutRate(args, (f) => probe(path.resolve(workspace, f)));
    if (rate) fs.writeFileSync(path.join(dir, "fps.txt"), String(rate));
    coverInto(args, dir, workspace);
    try { await still(dir); } catch (e) { console.error(`ffguard: no still of ${path.basename(dir)} (${String(e.message).slice(0, 160)})`); }
  }
}

/**
 * A vault transition clip's measures (its <input>.cover.json, lib/vault.js) carried into the frames' folder as cover.json,
 * its peak moved by the cut's -ss, so Footage.load knows where the clip covers most (clipCut's default swap).
 */
function coverInto(args, dir, workspace) {
  // (an earlier cut's peak is not this one's: the folder holds none unless this cut's input names one)
  fs.rmSync(path.join(dir, "cover.json"), { force: true });
  const i = args.indexOf("-i"), input = i >= 0 ? path.resolve(workspace, String(args[i + 1])) : "";
  let c;
  try { c = JSON.parse(fs.readFileSync(`${input}.cover.json`, "utf8")); } catch { return; }
  const s = args.indexOf("-ss"), from = s >= 0 && s < i ? Number(args[s + 1]) || 0 : 0;
  if (!(Number(c.peak) >= from)) return;
  fs.writeFileSync(path.join(dir, "cover.json"), JSON.stringify({ ...c, peak: Math.round((c.peak - from) * 1000) / 1000 }));
}

if (require.main === module) main();

module.exports = { main, guard, checkGraph, clipStills, clearFrames, cutRate, coverInto };
